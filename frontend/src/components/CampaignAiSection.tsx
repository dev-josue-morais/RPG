import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import {
  rpgApi,
  type CampaignAiMessage,
  type CampaignCharacter,
  type ExplorationConnection,
  type ExplorationState
} from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignAiSection({ campaignId }: { campaignId: string }) {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CampaignCharacter[]>([]);
  const [characterId, setCharacterId] = useState('');
  const [messages, setMessages] = useState<CampaignAiMessage[]>([]);
  const [exploration, setExploration] = useState<ExplorationState | null>(null);
  const [content, setContent] = useState('');
  const [pendingExploration, setPendingExploration] = useState<{ intent: string; requestId: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [explorationLoading, setExplorationLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    void Promise.all([
      rpgApi.listCampaignCharacters(session.access_token, campaignId, { limit: 50, offset: 0 }),
      rpgApi.listCampaignAiMessages(session.access_token, campaignId, { limit: 50, offset: 0 })
    ])
      .then(([characterPage, messagePage]) => {
        if (!active) return;
        const ownedCharacters = characterPage.items.filter((character) => character.ownerId === session.user.id);
        setCharacters(ownedCharacters);
        setMessages(messagePage.items);
        if (!characterId && ownedCharacters.length > 0) setCharacterId(ownedCharacters[0].id);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId]);

  useEffect(() => {
    let active = true;
    if (!session || !characterId) {
      setExploration(null);
      return;
    }
    setExplorationLoading(true);
    void rpgApi.getCampaignExploration(session.access_token, campaignId, characterId)
      .then(({ state }) => {
        if (active) setExploration(state);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setExplorationLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId, characterId]);

  async function submitExplorationIntent(intent: string) {
    const normalizedIntent = intent.trim();
    if (!session || !characterId || !normalizedIntent) return;
    const requestId = pendingExploration?.intent === normalizedIntent
      ? pendingExploration.requestId
      : crypto.randomUUID();
    setPendingExploration({ intent: normalizedIntent, requestId });
    setSending(true);
    setError('');
    try {
      const { exploration: result } = await rpgApi.exploreCampaign(session.access_token, campaignId, {
        characterId,
        requestId,
        intent: normalizedIntent
      });
      setExploration(result.state);
      setContent('');
      setPendingExploration(null);
      const page = await rpgApi.listCampaignAiMessages(session.access_token, campaignId, { limit: 50, offset: 0 });
      setMessages(page.items);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSending(false);
    }
  }

  function followConnection(connection: ExplorationConnection) {
    if (!exploration?.currentZone) return;
    const destinationId = connection.fromZoneId === exploration.currentZone.id
      ? connection.toZoneId
      : connection.fromZoneId;
    const destination = exploration.knownZones.find((zone) => zone.id === destinationId);
    if (!destination) return;
    void submitExplorationIntent(`Quero seguir ${connection.name} até ${destination.name}.`);
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!session || !characterId || !content.trim()) return;
    setSending(true);
    setError('');
    try {
      await rpgApi.sendCampaignAiMessage(session.access_token, campaignId, characterId, content.trim());
      setContent('');
      const page = await rpgApi.listCampaignAiMessages(session.access_token, campaignId, { limit: 50, offset: 0 });
      setMessages(page.items);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="ai-section" aria-labelledby="ai-heading">
      <div className="section-heading">
        <div><p className="eyebrow">NARRAÇÃO ASSISTIDA</p><h2 id="ai-heading">Mestre IA</h2></div>
        <span className="count-badge">{messages.length}</span>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando conversa...</p> : (
        <>
          {characters.length === 0 ? (
            <p className="notice">Adicione ou selecione uma ficha nesta campanha para conversar com o Mestre IA.</p>
          ) : (
            <label className="ai-character-picker" htmlFor={`ai-character-${campaignId}`}>
              Personagem selecionado
              <select id={`ai-character-${campaignId}`} value={characterId} onChange={(event) => {
                setCharacterId(event.target.value);
                setPendingExploration(null);
              }} disabled={sending}>
                {characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
              </select>
            </label>
          )}
          <section className="exploration-overview" aria-labelledby={`exploration-heading-${campaignId}`}>
            <div className="section-heading">
              <div><p className="eyebrow">MUNDO DESCOBERTO</p><h3 id={`exploration-heading-${campaignId}`}>Exploração</h3></div>
              {exploration?.currentRegion && <span className="count-badge">{exploration.currentRegion.name}</span>}
            </div>
            {explorationLoading ? <p className="notice" role="status">Carregando exploração...</p> : (
              <>
                <div className="exploration-location">
                  <article>
                    <strong>{exploration?.currentZone?.name ?? 'Localização ainda não descoberta'}</strong>
                    <p>{exploration?.currentZone?.description ?? 'Descreva uma intenção para o Mestre IA descobrir o primeiro lugar.'}</p>
                    {exploration?.currentPlace && <p>Local atual: {exploration.currentPlace.name}</p>}
                  </article>
                  <div>
                    <strong>Locais conhecidos</strong>
                    {(exploration?.knownPlaces.filter((place) => place.zoneId === exploration.currentZone?.id) ?? []).length === 0
                      ? <p>Nenhum local registrado nesta zona.</p>
                      : (exploration?.knownPlaces.filter((place) => place.zoneId === exploration.currentZone?.id) ?? [])
                        .map((place) => <p key={place.id}><b>{place.name}</b> — {place.description}</p>)}
                  </div>
                </div>
                <div className="exploration-paths">
                  <strong>Caminhos conhecidos</strong>
                  {!exploration?.currentZone || exploration.knownConnections.filter((connection) =>
                    connection.fromZoneId === exploration.currentZone?.id
                    || connection.toZoneId === exploration.currentZone?.id
                  ).length === 0
                    ? <p>Nenhum caminho descoberto a partir daqui.</p>
                    : exploration.knownConnections
                      .filter((connection) =>
                        connection.fromZoneId === exploration.currentZone?.id
                        || connection.toZoneId === exploration.currentZone?.id
                      )
                      .map((connection) => {
                        const destinationId = connection.fromZoneId === exploration.currentZone?.id
                          ? connection.toZoneId
                          : connection.fromZoneId;
                        const destination = exploration.knownZones.find((zone) => zone.id === destinationId);
                        return (
                          <article key={connection.id}>
                            <span><b>{connection.name}</b> · {destination?.name ?? 'Zona conhecida'} · {connection.connectionType}</span>
                            <button
                              className="button button-secondary"
                              type="button"
                              disabled={sending || !destination}
                              onClick={() => followConnection(connection)}
                            >
                              Seguir caminho
                            </button>
                          </article>
                        );
                      })}
                </div>
                <details className="exploration-discoveries">
                  <summary>Regiões e zonas descobertas ({exploration?.knownZones.length ?? 0})</summary>
                  <ul>
                    {(exploration?.knownZones ?? []).map((zone) => {
                      const region = exploration?.knownRegions.find((item) => item.id === zone.regionId);
                      return <li key={zone.id}>{zone.name}{region ? ` · ${region.name}` : ''}</li>;
                    })}
                  </ul>
                </details>
                {exploration?.memorySummary && (
                  <p className="exploration-memory"><strong>Memória da exploração:</strong> {exploration.memorySummary}</p>
                )}
                {(exploration?.recentEvents ?? []).length > 0 && (
                  <div className="exploration-events" aria-label="Histórico recente de exploração">
                    <strong>Descobertas recentes</strong>
                    {exploration?.recentEvents.slice(-5).map((event) => <p key={event.id}>{event.summary}</p>)}
                  </div>
                )}
              </>
            )}
          </section>
          <div className="ai-history" aria-live="polite">
            {messages.length === 0 ? <p className="notice">A conversa desta campanha começará aqui.</p> : messages.map((message) => (
              <article className={`ai-message ai-message-${message.authorType}`} key={message.id}>
                <strong>{message.authorType === 'assistant' ? 'Mestre IA' : 'Você'}</strong>
                {message.authorType === 'assistant' && !message.isTrusted && (
                  <p className="form-hint">Mensagem antiga não verificada; não é enviada ao contexto da IA.</p>
                )}
                <p>{message.content}</p>
              </article>
            ))}
          </div>
          <form className="ai-composer" onSubmit={(event) => void sendMessage(event)}>
            <label htmlFor={`ai-message-${campaignId}`}>Sua ação ou pergunta</label>
            <textarea
              id={`ai-message-${campaignId}`}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={4000}
              rows={4}
              disabled={sending || !characterId}
              placeholder="Descreva o que seu personagem faz..."
            />
            <div className="ai-composer-actions">
              <span>{content.length}/4000</span>
              <div className="ai-composer-buttons">
                <button className="button button-secondary" type="button" disabled={sending || !characterId || !content.trim()} onClick={() => void submitExplorationIntent(content)}>
                  Explorar
                </button>
                <button className="button button-primary" type="submit" disabled={sending || !characterId || !content.trim()}>
                  {sending ? 'O Mestre está pensando...' : 'Enviar'}
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
