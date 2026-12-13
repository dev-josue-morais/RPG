import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type CampaignCharacter, type CharacterCheck, type CheckAvailability, type GameRoll } from '../lib/api';

const pageSize = 20;

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getCharacterStats(character: CampaignCharacter | undefined) {
  if (!character) return [];
  const engine = character.attributes.engine;
  const source = isRecord(engine) && isRecord(engine.stats)
    ? engine.stats
    : character.attributes;
  return Object.entries(source)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isSafeInteger(entry[1]));
}

function getTrainedKeys(character: CampaignCharacter | undefined, kind: 'attribute' | 'skill' | 'resistance') {
  if (!character || kind === 'attribute') return [];
  const engine = character.attributes.engine;
  const field = kind === 'skill' ? 'trainedSkills' : 'trainedResistances';
  if (!isRecord(engine) || !Array.isArray(engine[field])) return [];
  return engine[field].filter((key): key is string => typeof key === 'string');
}

function CheckSummary({ check }: { check: CharacterCheck }) {
  return (
    <div className="rpg-card dice-result" role="status">
      <h3>{check.success ? 'Sucesso' : 'Falha'}</h3>
      <p>{check.kind === 'attribute' ? 'Atributo' : check.kind === 'skill' ? 'Perícia' : 'Resistência'}: {check.targetLabel}</p>
      <p>Dados: [{check.dice.rolls.join(', ')}] · Base: {check.baseValue}</p>
      <p>Modificadores: {check.modifierBreakdown.map(({ label, value }) => `${label} ${value >= 0 ? '+' : ''}${value}`).join(', ') || 'nenhum'}</p>
      <p>Resultado {check.finalResult} contra dificuldade {check.difficulty}</p>
      <strong>Margem: {check.margin > 0 ? `+${check.margin}` : check.margin}</strong>
    </div>
  );
}

export function CampaignDiceSection({ campaignId }: { campaignId: string }) {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CampaignCharacter[]>([]);
  const [history, setHistory] = useState<GameRoll[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [expression, setExpression] = useState('1d20');
  const [characterId, setCharacterId] = useState('');
  const [checkKind, setCheckKind] = useState<'attribute' | 'skill' | 'resistance'>('attribute');
  const [attribute, setAttribute] = useState('');
  const [difficulty, setDifficulty] = useState('10');
  const [availability, setAvailability] = useState<CheckAvailability | null>(null);
  const [lastRoll, setLastRoll] = useState<GameRoll | null>(null);
  const [lastCheck, setLastCheck] = useState<CharacterCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void Promise.all([
      rpgApi.listCampaignCharacters(session.access_token, campaignId, { limit: 50, offset: 0 }),
      rpgApi.listGameRolls(session.access_token, campaignId, { limit: pageSize, offset }),
      rpgApi.checkAvailability(session.access_token, campaignId)
    ])
      .then(([charactersPage, historyPage, checkInfo]) => {
        if (!active) return;
        setCharacters(charactersPage.items);
        setHistory(historyPage.items);
        setTotal(historyPage.pagination.total);
        setAvailability(checkInfo);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId, offset, refresh]);

  const selectedCharacter = characters.find((character) => character.id === characterId);
  const characterStats = useMemo(() => getCharacterStats(selectedCharacter), [selectedCharacter]);
  const optionGroup = checkKind === 'attribute' ? 'attributes' : checkKind === 'skill' ? 'skills' : 'resistances';
  const checkOptions = useMemo(() => availability?.options?.[optionGroup] ?? [], [availability, optionGroup]);
  const trainedKeys = getTrainedKeys(selectedCharacter, checkKind);

  useEffect(() => {
    if (!checkOptions.some((option) => option.key === attribute)) {
      setAttribute(checkOptions[0]?.key ?? '');
    }
  }, [checkOptions, attribute]);

  async function submitRoll() {
    if (!session) return;
    setBusy(true);
    setError('');
    setLastCheck(null);
    try {
      const { roll } = await rpgApi.rollDice(session.access_token, campaignId, expression);
      setLastRoll(roll);
      setOffset(0);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  }

  async function submitCheck() {
    if (!session || !characterId || !attribute) return;
    setBusy(true);
    setError('');
    setLastRoll(null);
    try {
      const { check } = await rpgApi.runCharacterCheck(session.access_token, campaignId, {
        characterId,
        kind: checkKind,
        attribute,
        difficulty: Number(difficulty)
      });
      setLastCheck(check);
      setOffset(0);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="campaign-character-section" aria-labelledby="campaign-dice-heading">
      <div className="section-heading">
        <div><p className="eyebrow">MOTOR DE JOGO</p><h2 id="campaign-dice-heading">Dados e Testes</h2></div>
      </div>
      <div className="dice-tools-grid">
        <form className="rpg-form dice-form" onSubmit={(event) => { event.preventDefault(); void submitRoll(); }}>
          <h3>Rolagem de dados</h3>
          <label htmlFor={`roll-expression-${campaignId}`}>Expressão</label>
          <input
            id={`roll-expression-${campaignId}`}
            value={expression}
            maxLength={32}
            onChange={(event) => setExpression(event.target.value)}
            placeholder="Ex.: 1d20+5"
          />
          <button className="button button-primary" disabled={busy || !expression.trim()}>Rolar dados</button>
        </form>

        <form className="rpg-form dice-form" onSubmit={(event) => { event.preventDefault(); void submitCheck(); }}>
          <h3>Teste de personagem</h3>
          {availability?.experimental && (
            <p className="form-hint">Adaptador experimental: não representa regras oficiais.</p>
          )}
          {!availability?.available && (
            <p className="form-hint" role="status">
              Testes automáticos de regras estão indisponíveis: esta campanha ainda não possui um adaptador publicado.
            </p>
          )}
          <label htmlFor={`check-character-${campaignId}`}>Personagem</label>
          <select
            id={`check-character-${campaignId}`}
            value={characterId}
            onChange={(event) => setCharacterId(event.target.value)}
          >
            <option value="">Selecione um personagem</option>
            {characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
          </select>
          {selectedCharacter && (
            <Link className="card-link" to={`/campanhas/${campaignId}/personagens/${selectedCharacter.id}`}>
              Abrir ficha de {selectedCharacter.name}
            </Link>
          )}
          <label htmlFor={`check-kind-${campaignId}`}>Tipo de teste</label>
          <select
            id={`check-kind-${campaignId}`}
            value={checkKind}
            onChange={(event) => setCheckKind(event.target.value as 'attribute' | 'skill' | 'resistance')}
          >
            <option value="attribute">Atributo</option>
            <option value="skill">Perícia</option>
            <option value="resistance">Resistência</option>
          </select>
          <label htmlFor={`check-attribute-${campaignId}`}>Atributo, perícia ou resistência</label>
          <select
            id={`check-attribute-${campaignId}`}
            value={attribute}
            onChange={(event) => setAttribute(event.target.value)}
            disabled={checkOptions.length === 0}
          >
            {checkOptions.length === 0
              ? <option value="">Nenhuma opção disponível</option>
              : checkOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}{trainedKeys.includes(option.key) ? ' · treinado' : ''}
                </option>
              ))}
          </select>
          {selectedCharacter && (
            <div className="form-hint" aria-live="polite">
              <strong>Atributos da ficha</strong>
              {characterStats.length
                ? <p>{characterStats.map(([key, value]) => `${key}: ${value}`).join(' · ')}</p>
                : <p>A ficha ainda não possui atributos tipados para este teste.</p>}
            </div>
          )}
          <label htmlFor={`check-difficulty-${campaignId}`}>Dificuldade</label>
          <input
            id={`check-difficulty-${campaignId}`}
            type="number"
            min="0"
            max="1000000"
            step="1"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
          />
          <button
            className="button button-primary"
            disabled={busy || !availability?.available || !characterId || !attribute || difficulty === ''}
          >
            Executar teste
          </button>
        </form>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {lastRoll && (
        <div className="rpg-card dice-result" role="status">
          <h3>Resultado da rolagem</h3>
          <p>Expressão: {lastRoll.expression}</p>
          <p>Dados individuais: [{lastRoll.individualResults.join(', ')}]</p>
          <p>Modificador: {lastRoll.modifier}</p>
          <strong>Total: {lastRoll.total}</strong>
        </div>
      )}
      {lastCheck && <CheckSummary check={lastCheck} />}

      <div>
        <div className="section-heading">
          <div><p className="eyebrow">REGISTROS DA CAMPANHA</p><h3>Histórico</h3></div>
          <span className="count-badge">{total}</span>
        </div>
        {loading ? <p className="notice" role="status">Carregando histórico...</p> : history.length === 0 ? (
          <p className="form-hint">Nenhuma rolagem registrada nesta campanha.</p>
        ) : (
          <div className="roll-history">
            {history.map((roll) => (
              <article className="rpg-card roll-history-item" key={roll.id}>
                <div>
                  <strong>{roll.expression}</strong>
                  {typeof roll.metadata.characterName === 'string' && <span> · {roll.metadata.characterName}</span>}
                  {typeof roll.metadata.targetLabel === 'string' && <span> · {roll.metadata.targetLabel}</span>}
                </div>
                <p>Dados [{roll.individualResults.join(', ')}] · Modificador {roll.modifier} · Total {roll.total}</p>
                {roll.difficulty !== null && (
                  <p>{roll.outcome === 'success' ? 'Sucesso' : 'Falha'} contra {roll.difficulty}</p>
                )}
                <p className="form-hint">
                  Por {roll.userDisplayName} · ID de conta {roll.userId} · {new Date(roll.createdAt).toLocaleString()}
                </p>
              </article>
            ))}
          </div>
        )}
        {total > pageSize && (
          <div className="pagination">
            <button className="button button-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Anterior</button>
            <span>{offset + 1}–{Math.min(offset + history.length, total)} de {total}</span>
            <button className="button button-secondary" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Próxima</button>
          </div>
        )}
      </div>
    </section>
  );
}
