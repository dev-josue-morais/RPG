import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type CampaignAiMessage, type CampaignCharacter } from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignAiSection({ campaignId }: { campaignId: string }) {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CampaignCharacter[]>([]);
  const [characterId, setCharacterId] = useState('');
  const [messages, setMessages] = useState<CampaignAiMessage[]>([]);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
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
              <select id={`ai-character-${campaignId}`} value={characterId} onChange={(event) => setCharacterId(event.target.value)} disabled={sending}>
                {characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
              </select>
            </label>
          )}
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
              <button className="button button-primary" type="submit" disabled={sending || !characterId || !content.trim()}>
                {sending ? 'O Mestre está pensando...' : 'Enviar'}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
