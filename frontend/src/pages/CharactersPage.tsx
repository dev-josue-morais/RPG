import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { CampaignCharacterStatusBadge } from '../components/CampaignCharacterStatusBadge';
import { CharacterInventoryPanel } from '../components/CharacterInventoryPanel';
import {
  rpgApi,
  type CampaignCharacter,
  type CampaignCharacterStatus,
  type CharacterCreationDependency,
  type CharacterCreationField,
  type CharacterCreationOption,
  type CharacterPointBudget,
  type CharacterCreationSchema,
  type CharacterFields,
  type CharacterTemplate,
  type GameSystem,
  type RulesetVersion
} from '../lib/api';

const pageSize = 20;

interface CharacterFormValues {
  name: string;
  description: string;
  appearance: string;
  background: string;
  race: string;
  characterClass: string;
  level: string;
  attributes: string;
  currentHp: string;
  maximumHp: string;
  defense: string;
  experience: string;
  notes: string;
  status: CampaignCharacterStatus;
}

const emptyForm: CharacterFormValues = {
  name: '',
  description: '',
  appearance: '',
  background: '',
  race: '',
  characterClass: '',
  level: '',
  attributes: '{}',
  currentHp: '',
  maximumHp: '',
  defense: '',
  experience: '',
  notes: '',
  status: 'active'
};

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

function numberValue(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error('Use números inteiros válidos nos campos numéricos.');
  return parsed;
}

function readAttributes(value: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Atributos deve conter um objeto JSON válido.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Atributos deve ser um objeto JSON, por exemplo: {"vigor": 10}.');
  }
  const attributes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) attributes[key] = value;
  return attributes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dependencyMatches(dependency: CharacterCreationDependency, values: Record<string, unknown>) {
  const actual = values[dependency.fieldId];
  switch (dependency.operator) {
    case 'equals':
      return actual === dependency.value;
    case 'not-equals':
      return actual !== dependency.value;
    case 'includes':
      return Array.isArray(actual) && actual.includes(dependency.value);
    case 'is-set':
      return (actual !== undefined && actual !== null && actual !== '') === dependency.value;
  }
}

function isCreationItemVisible(
  dependencies: CharacterCreationDependency[] | undefined,
  values: Record<string, unknown>
) {
  return !dependencies || dependencies.every((dependency) => dependencyMatches(dependency, values));
}

function availableCreationOptions(
  field: Extract<CharacterCreationField, { type: 'single-select' | 'multi-select' }>,
  values: Record<string, unknown>
): CharacterCreationOption[] {
  return field.options.filter((option) => isCreationItemVisible(option.dependsOn, values));
}

function creationChoicesForSubmit(schema: CharacterCreationSchema, values: Record<string, unknown>) {
  const choices: Record<string, unknown> = {};
  for (const step of schema.steps) {
    for (const field of step.fields) {
      const value = values[field.id];
      if (!isCreationItemVisible(field.dependsOn, values) || value === undefined || value === '') continue;
      if (field.type === 'single-select' || field.type === 'multi-select') {
        const options = availableCreationOptions(field, values);
        if (field.type === 'single-select') {
          if (typeof value === 'string' && options.some((option) => option.id === value)) choices[field.id] = value;
        } else if (Array.isArray(value)) {
          choices[field.id] = value.filter((optionId) =>
            typeof optionId === 'string' && options.some((option) => option.id === optionId)
          );
        }
      } else if (field.type === 'number' && typeof value === 'string') {
        choices[field.id] = Number(value);
      } else {
        choices[field.id] = value;
      }
    }
  }
  if (schema.pointBudget && isRecord(values.pointBudget)) {
    const allowedKeys = new Set(schema.pointBudget.costs.map((cost) => cost.key));
    const pointChoices = Object.fromEntries(
      Object.entries(values.pointBudget).filter(([key, value]) => allowedKeys.has(key) && typeof value === 'number')
    );
    choices.pointBudget = pointChoices;
  }
  return choices;
}

function pointBudgetTotals(budget: CharacterPointBudget, values: Record<string, unknown>) {
  const selections = isRecord(values.pointBudget) ? values.pointBudget : {};
  let spent = 0;
  let credits = 0;
  let valid = true;
  for (const cost of budget.costs) {
    const amount = selections[cost.key] ?? 0;
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount)
      || amount < (cost.minimum ?? 0)
      || (cost.maximum !== undefined && amount > cost.maximum)
      || amount > 0 && !isCreationItemVisible(cost.dependsOn, values)) {
      valid = false;
      continue;
    }
    if (cost.category === 'disadvantage') credits += (cost.credit ?? 0) * amount;
    else spent += cost.cost * amount;
  }
  const remaining = budget.initialPoints - spent + credits;
  if (remaining < budget.minimumRemaining
    || (budget.maximumRemaining !== undefined && remaining > budget.maximumRemaining)) valid = false;
  return { spent, credits, remaining, valid };
}

function validateCreationStep(
  fields: CharacterCreationField[],
  values: Record<string, unknown>
): string | null {
  for (const field of fields) {
    if (!isCreationItemVisible(field.dependsOn, values)) continue;
    const value = values[field.id];
    const missing = value === undefined || value === null || value === '';
    if (missing && field.required) return `Preencha o campo obrigatório "${field.label}".`;
    if (missing) continue;

    if (field.type === 'text') {
      if (typeof value !== 'string'
        || (field.required && !value.trim())
        || (field.minLength !== undefined && value.length < field.minLength)
        || (field.maxLength !== undefined && value.length > field.maxLength)) {
        return `O valor de "${field.label}" não é válido.`;
      }
    } else if (field.type === 'number') {
      const number = typeof value === 'string' ? Number(value) : value;
      if (typeof number !== 'number' || !Number.isFinite(number)
        || (field.integer && !Number.isSafeInteger(number))
        || (field.minimum !== undefined && number < field.minimum)
        || (field.maximum !== undefined && number > field.maximum)) {
        return `O valor de "${field.label}" não é válido.`;
      }
    } else if (field.type === 'boolean') {
      if (typeof value !== 'boolean') return `O valor de "${field.label}" não é válido.`;
    } else if (field.type === 'single-select') {
      if (typeof value !== 'string'
        || !availableCreationOptions(field, values).some((option) => option.id === value)) {
        return `Selecione uma opção válida em "${field.label}".`;
      }
    } else if (field.type === 'multi-select') {
      const options = availableCreationOptions(field, values);
      const selected = Array.isArray(value) ? value : [];
      const minimum = field.minimumSelections ?? (field.required ? 1 : 0);
      if (selected.some((optionId) => typeof optionId !== 'string'
          || !options.some((option) => option.id === optionId))
        || selected.length < minimum
        || (field.maximumSelections !== undefined && selected.length > field.maximumSelections)) {
        return `Revise as opções selecionadas em "${field.label}".`;
      }
    }
  }
  return null;
}

function ruleSheetDraft(attributes: Record<string, unknown>) {
  const engine = isRecord(attributes.engine) ? attributes.engine : {};
  const stats = isRecord(engine.stats) ? engine.stats : attributes;
  return {
    stats: Object.fromEntries(
      Object.entries(stats)
        .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isSafeInteger(entry[1]))
        .map(([key, value]) => [key, String(value)])
    ),
    trainedSkills: Array.isArray(engine.trainedSkills)
      ? engine.trainedSkills.filter((key): key is string => typeof key === 'string')
      : [],
    trainedResistances: Array.isArray(engine.trainedResistances)
      ? engine.trainedResistances.filter((key): key is string => typeof key === 'string')
      : [],
    details: JSON.stringify(isRecord(engine.details) ? engine.details : {}, null, 2)
  };
}

function engineMetadata(attributes: Record<string, unknown>) {
  return isRecord(attributes.engine) ? attributes.engine : {};
}

function CharacterRuleSheet({ attributes }: { attributes: Record<string, unknown> }) {
  const draft = ruleSheetDraft(attributes);
  const engine = engineMetadata(attributes);
  const entries = Object.entries(draft.stats);
  if (entries.length === 0 && draft.trainedSkills.length === 0 && draft.trainedResistances.length === 0) {
    return <pre className="character-attributes">{JSON.stringify(attributes, null, 2)}</pre>;
  }
  const details = readAttributes(draft.details);
  const labels = isRecord(engine.labels) ? engine.labels : {};
  const attributeLabels = isRecord(labels.attributes) ? labels.attributes : {};
  const skillLabels = isRecord(labels.skills) ? labels.skills : {};
  const advantageLabels = isRecord(labels.advantages) ? labels.advantages : {};
  const disadvantageLabels = isRecord(labels.disadvantages) ? labels.disadvantages : {};
  const skills = isRecord(engine.skills) ? engine.skills : {};
  const advantages = isRecord(engine.advantages) ? engine.advantages : {};
  const disadvantages = isRecord(engine.disadvantages) ? engine.disadvantages : {};
  const profile = isRecord(engine.characterProfile) ? engine.characterProfile : {};
  const points = isRecord(engine.points) ? engine.points : {};
  return (
    <>
      {typeof engine.gameSystemSlug === 'string' && (
        <p className="card-meta">
          {engine.gameSystemSlug}{typeof engine.rulesetVersionKey === 'string' ? ` · ${engine.rulesetVersionKey}` : ''}
        </p>
      )}
      <div className="world-facts">
        {entries.map(([key, value]) => <div key={key}><span>{typeof attributeLabels[key] === 'string' ? attributeLabels[key] : key}</span><strong>{value}</strong></div>)}
      </div>
      {draft.trainedSkills.length > 0 && <p><strong>Perícias treinadas:</strong> {draft.trainedSkills.join(', ')}</p>}
      {draft.trainedResistances.length > 0 && <p><strong>Resistências treinadas:</strong> {draft.trainedResistances.join(', ')}</p>}
      {typeof points.remaining === 'number' && <p><strong>Saldo de pontos:</strong> {points.remaining}</p>}
      {Object.entries(skills).some(([, rank]) => typeof rank === 'number' && rank > 0) && (
        <p><strong>Perícias:</strong> {Object.entries(skills)
          .filter(([, rank]) => typeof rank === 'number' && rank > 0)
          .map(([key, rank]) => `${typeof skillLabels[key] === 'string' ? skillLabels[key] : key} ${rank}`)
          .join(', ')}</p>
      )}
      {Object.entries(advantages).some(([, rank]) => typeof rank === 'number' && rank > 0) && (
        <p><strong>Vantagens:</strong> {Object.entries(advantages)
          .filter(([, rank]) => typeof rank === 'number' && rank > 0)
          .map(([key]) => typeof advantageLabels[key] === 'string' ? advantageLabels[key] : key)
          .join(', ')}</p>
      )}
      {Object.entries(disadvantages).some(([, rank]) => typeof rank === 'number' && rank > 0) && (
        <p><strong>Desvantagens:</strong> {Object.entries(disadvantages)
          .filter(([, rank]) => typeof rank === 'number' && rank > 0)
          .map(([key]) => typeof disadvantageLabels[key] === 'string' ? disadvantageLabels[key] : key)
          .join(', ')}</p>
      )}
      {typeof profile.description === 'string' && profile.description && <p><strong>Conceito:</strong> {profile.description}</p>}
      {typeof profile.appearance === 'string' && profile.appearance && <p><strong>Aparência:</strong> {profile.appearance}</p>}
      {typeof profile.background === 'string' && profile.background && <p><strong>História e objetivos:</strong> {profile.background}</p>}
      {Object.keys(details).length > 0 && <pre className="character-attributes">{JSON.stringify(details, null, 2)}</pre>}
    </>
  );
}

function CharacterCreationStepFields({
  fields,
  values,
  onChange
}: {
  fields: CharacterCreationField[];
  values: Record<string, unknown>;
  onChange: (fieldId: string, value: unknown) => void;
}) {
  return (
    <>
      {fields.filter((field) => isCreationItemVisible(field.dependsOn, values)).map((field) => {
        const id = `creation-field-${field.id}`;
        const value = values[field.id];
        const options = field.type === 'single-select' || field.type === 'multi-select'
          ? availableCreationOptions(field, values)
          : [];
        return (
          <div className="creation-field" key={field.id}>
            <label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</label>
            {field.description && <p className="form-hint">{field.description}</p>}
            {field.guidance && <p className="form-hint">{field.guidance}</p>}
            {field.type === 'text' && (
              <input
                id={id}
                type="text"
                value={typeof value === 'string' ? value : ''}
                minLength={field.minLength}
                maxLength={field.maxLength}
                required={field.required}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            )}
            {field.type === 'number' && (
              <input
                id={id}
                type="number"
                value={typeof value === 'string' || typeof value === 'number' ? value : ''}
                min={field.minimum}
                max={field.maximum}
                step={field.integer ? 1 : 'any'}
                required={field.required}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            )}
            {field.type === 'boolean' && (
              <input
                id={id}
                type="checkbox"
                checked={typeof value === 'boolean' ? value : false}
                onChange={(event) => onChange(field.id, event.target.checked)}
              />
            )}
            {field.type === 'single-select' && (
              <select
                id={id}
                value={typeof value === 'string' ? value : ''}
                required={field.required}
                onChange={(event) => onChange(field.id, event.target.value || undefined)}
              >
                <option value="">Selecione</option>
                {options.map((option) => (
                  <option key={option.id} value={option.id} title={option.description}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
            {field.type === 'multi-select' && (
              <div className="character-training-list">
                {options.map((option) => {
                  const selected = Array.isArray(value) && value.includes(option.id);
                  const reachedLimit = field.maximumSelections !== undefined
                    && Array.isArray(value) && value.length >= field.maximumSelections && !selected;
                  return (
                    <label key={option.id} title={option.description}>
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={reachedLimit}
                        onChange={(event) => {
                          const current = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
                          onChange(field.id, event.target.checked
                            ? [...current, option.id]
                            : current.filter((entry) => entry !== option.id));
                        }}
                      />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function CharacterPointBudgetSection({
  budget,
  values,
  onChange
}: {
  budget: CharacterPointBudget;
  values: Record<string, unknown>;
  onChange: (values: Record<string, number>) => void;
}) {
  const selections = isRecord(values.pointBudget) ? values.pointBudget : {};
  const totals = pointBudgetTotals(budget, values);
  return (
    <section className="point-budget" aria-labelledby="point-budget-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">ORÇAMENTO DO RULESET</p>
          <h2 id="point-budget-heading">Distribuição de pontos</h2>
        </div>
        <span className={`status-badge ${totals.valid ? 'status-active' : 'status-paused'}`}>
          Saldo: {totals.remaining}
        </span>
      </div>
      <p className="form-hint">
        Pontuação inicial: {budget.initialPoints} · Utilizados: {totals.spent} · Créditos: {totals.credits}
        {' · '}Saldo permitido: {budget.minimumRemaining}
        {budget.maximumRemaining === undefined ? '+' : `–${budget.maximumRemaining}`}
      </p>
      <p className="form-hint">
        {budget.sourceStatus === 'custom' ? 'Configuração personalizada do ruleset.' :
          budget.sourceStatus === 'verified' ? 'Custos identificados como verificados para este ruleset.' :
            'Custos ainda não verificados; não devem ser tratados como regras oficiais.'}
        {budget.sourceNote ? ` ${budget.sourceNote}` : ''}
      </p>
      <div className="point-budget-options">
        {budget.costs.map((cost) => {
          const visible = isCreationItemVisible(cost.dependsOn, values);
          const selected = typeof selections[cost.key] === 'number' ? selections[cost.key] as number : 0;
          return (
            <label className="point-budget-option" key={cost.key}>
              <span>
                <strong>{cost.label}</strong>
                <small>
                  {cost.category === 'disadvantage'
                    ? `Crédito por escolha: ${cost.credit}`
                    : `Custo por nível: ${cost.cost}`}
                  {cost.minimum !== undefined || cost.maximum !== undefined
                    ? ` · Limites: ${cost.minimum ?? 0}–${cost.maximum ?? 'sem máximo cadastrado'}` : ''}
                  {cost.officialRule === false ? ' · personalizado/não oficial' : ''}
                </small>
              </span>
              <input
                type="number"
                step="1"
                min={cost.minimum ?? 0}
                max={cost.maximum}
                value={selected}
                disabled={!visible}
                aria-label={`Quantidade de ${cost.label}`}
                onChange={(event) => {
                  const amount = event.target.value === '' ? 0 : Number(event.target.value);
                  onChange({
                    ...Object.fromEntries(Object.entries(selections).filter((entry): entry is [string, number] =>
                      typeof entry[1] === 'number'
                    )),
                    [cost.key]: amount
                  });
                }}
              />
            </label>
          );
        })}
      </div>
      {!totals.valid && <p className="form-error" role="alert">Ajuste os valores e requisitos para respeitar o orçamento antes de finalizar.</p>}
    </section>
  );
}

function templateValues(character: CharacterTemplate): CharacterFormValues {
  return {
    ...emptyForm,
    name: character.name,
    description: character.description ?? '',
    appearance: character.appearance ?? '',
    background: character.background ?? '',
    race: character.race ?? '',
    characterClass: character.characterClass ?? '',
    level: character.level?.toString() ?? '',
    attributes: JSON.stringify(character.attributes, null, 2),
    currentHp: character.currentHp?.toString() ?? '',
    maximumHp: character.maximumHp?.toString() ?? '',
    defense: character.defense?.toString() ?? '',
    experience: character.experience?.toString() ?? ''
  };
}

function campaignValues(character: CampaignCharacter): CharacterFormValues {
  return {
    ...emptyForm,
    name: character.name,
    race: character.race ?? '',
    characterClass: character.characterClass ?? '',
    level: character.level?.toString() ?? '',
    attributes: JSON.stringify(character.attributes, null, 2),
    currentHp: character.currentHp?.toString() ?? '',
    maximumHp: character.maximumHp?.toString() ?? '',
    defense: character.defense?.toString() ?? '',
    experience: character.experience?.toString() ?? '',
    notes: character.notes ?? '',
    status: character.status
  };
}

export function CharactersPage() {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CharacterTemplate[]>([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void rpgApi.listCharacters(session.access_token, { limit: pageSize, offset })
      .then((page) => {
        if (!active) return;
        setCharacters(page.items);
        setTotal(page.pagination.total);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, offset]);

  async function deleteCharacter(character: CharacterTemplate) {
    if (!session) return;
    if (!window.confirm(`Excluir o modelo "${character.name}"? As fichas já usadas em campanhas permanecerão independentes.`)) return;
    setDeletingId(character.id);
    setError('');
    try {
      await rpgApi.deleteCharacter(session.access_token, character.id);
      setCharacters((current) => current.filter((entry) => entry.id !== character.id));
      setTotal((current) => Math.max(0, current - 1));
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setDeletingId('');
    }
  }

  return (
    <section className="rpg-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">FICHAS INDEPENDENTES</p>
          <h1>Meus Personagens</h1>
          <p className="page-intro">Crie modelos reutilizáveis com campos do ruleset publicado. Cada uso em uma campanha gera uma cópia independente.</p>
        </div>
        <Link className="button button-primary" to="/personagens/novo">Criar personagem</Link>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando seus personagens...</p> : characters.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden="true">♙</span>
          <h2>Nenhum personagem por enquanto</h2>
          <p>Crie um modelo independente para manter suas fichas organizadas e usá-las em campanhas.</p>
          <Link className="button button-primary" to="/personagens/novo">Criar primeiro personagem</Link>
        </div>
      ) : (
        <>
          <div className="rpg-card-grid">
            {characters.map((character) => {
              const engine = engineMetadata(character.attributes);
              return (
                <article className="rpg-card character-card" key={character.id}>
                <div className="card-title-row">
                  <h2>{character.name}</h2>
                  <span className="count-badge">{character.campaignCount} {character.campaignCount === 1 ? 'campanha' : 'campanhas'}</span>
                </div>
                <p className="card-meta">
                  {[character.race, character.characterClass, character.level === null ? null : `Nível ${character.level}`]
                    .filter(Boolean).join(' · ') || 'Ficha sem campos opcionais preenchidos'}
                </p>
                {typeof engine.gameSystemSlug === 'string' && (
                  <p className="card-meta">{engine.gameSystemSlug}{typeof engine.rulesetVersionKey === 'string' ? ` · ${engine.rulesetVersionKey}` : ''}</p>
                )}
                <p>{character.description || 'Modelo independente pronto para ser usado em uma campanha.'}</p>
                <div className="character-card-actions">
                  <Link className="card-link" to={`/personagens/${character.id}`}>Ver ficha <span aria-hidden="true">→</span></Link>
                  <button className="text-button character-delete" disabled={deletingId === character.id} onClick={() => void deleteCharacter(character)}>
                    {deletingId === character.id ? 'Excluindo...' : 'Excluir'}
                  </button>
                </div>
                </article>
              );
            })}
          </div>
          <div className="pagination">
            <button className="button button-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Anterior</button>
            <span>{offset + 1}–{Math.min(offset + characters.length, total)} de {total}</span>
            <button className="button button-secondary" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Próxima</button>
          </div>
        </>
      )}
    </section>
  );
}

export function CharacterFormPage() {
  const { characterId, campaignId = '', campaignCharacterId } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const isCampaignCharacter = Boolean(campaignId);
  const editing = isCampaignCharacter ? Boolean(campaignCharacterId) : Boolean(characterId);
  const [form, setForm] = useState<CharacterFormValues>(emptyForm);
  const [gameSystems, setGameSystems] = useState<GameSystem[]>([]);
  const [rulesets, setRulesets] = useState<RulesetVersion[]>([]);
  const [gameSystemId, setGameSystemId] = useState('');
  const [rulesetVersionId, setRulesetVersionId] = useState('');
  const [legacyRulesLabel, setLegacyRulesLabel] = useState('');
  const [creationSchema, setCreationSchema] = useState<CharacterCreationSchema | null>(null);
  const [creationSchemaError, setCreationSchemaError] = useState('');
  const [creationSchemaLoading, setCreationSchemaLoading] = useState(false);
  const [creationChoices, setCreationChoices] = useState<Record<string, unknown>>({});
  const [creationStepIndex, setCreationStepIndex] = useState(0);
  const [stats, setStats] = useState<Record<string, string>>({});
  const [trainedSkills, setTrainedSkills] = useState<string[]>([]);
  const [trainedResistances, setTrainedResistances] = useState<string[]>([]);
  const [details, setDetails] = useState('{}');
  const [rulesLoading, setRulesLoading] = useState(false);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session || !editing) return;
    const load = isCampaignCharacter && campaignCharacterId
      ? rpgApi.getCampaignCharacter(session.access_token, campaignId, campaignCharacterId)
          .then(({ character }) => ({ values: campaignValues(character), attributes: character.attributes }))
      : characterId
        ? rpgApi.getCharacter(session.access_token, characterId)
            .then(({ character }) => ({ values: templateValues(character), attributes: character.attributes }))
        : Promise.reject(new Error('Personagem não encontrado.'));
    void load
      .then(({ values, attributes }) => {
        if (!active) return;
        setForm(values);
        const draft = ruleSheetDraft(attributes);
        setStats(draft.stats);
        setTrainedSkills(draft.trainedSkills);
        setTrainedResistances(draft.trainedResistances);
        setDetails(draft.details);
        if (!isCampaignCharacter) {
          const engine = engineMetadata(attributes);
          setGameSystemId(typeof engine.gameSystemId === 'string' ? engine.gameSystemId : '');
          setRulesetVersionId(typeof engine.rulesetVersionId === 'string' ? engine.rulesetVersionId : '');
          if (typeof engine.gameSystemSlug === 'string' && engine.gameSystemSlug !== 'sistema-proprio-rpg') {
            setLegacyRulesLabel(`${engine.gameSystemSlug}${typeof engine.rulesetVersionKey === 'string' ? ` · ${engine.rulesetVersionKey}` : ''}`);
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, editing, isCampaignCharacter, campaignId, campaignCharacterId, characterId]);

  useEffect(() => {
    let active = true;
    if (!session) return;
    void Promise.all([
      rpgApi.listGameSystems(session.access_token),
      isCampaignCharacter ? rpgApi.getCampaign(session.access_token, campaignId) : Promise.resolve(null)
    ])
      .then(([systemsResult, campaignResult]) => {
        if (!active) return;
        setGameSystems(systemsResult.items);
        if (!isCampaignCharacter && !editing) {
          const ownSystem = systemsResult.items.find((system) => system.slug === 'sistema-proprio-rpg');
          if (ownSystem) setGameSystemId(ownSystem.id);
        }
        if (campaignResult) {
          setGameSystemId(campaignResult.campaign.gameSystemId);
          setRulesetVersionId(campaignResult.campaign.rulesetVersionId);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      });
    return () => { active = false; };
  }, [session, isCampaignCharacter, campaignId, editing]);

  useEffect(() => {
    let active = true;
    if (!session || !gameSystemId) {
      setRulesets([]);
      setRulesLoading(false);
      return () => { active = false; };
    }
    setRulesLoading(true);
    void rpgApi.listRulesets(session.access_token, gameSystemId)
      .then(({ items }) => {
        if (!active) return;
        setRulesets(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setRulesLoading(false);
      });
    return () => { active = false; };
  }, [session, gameSystemId]);

  useEffect(() => {
    let active = true;
    if (!session || isCampaignCharacter || editing || !rulesetVersionId) {
      setCreationSchema(null);
      setCreationSchemaError('');
      setCreationSchemaLoading(false);
      return () => { active = false; };
    }

    setCreationSchema(null);
    setCreationSchemaError('');
    setCreationSchemaLoading(true);
    void rpgApi.getCharacterCreationSchema(session.access_token, rulesetVersionId)
      .then(({ schema }) => {
        if (active) setCreationSchema(schema);
      })
      .catch((reason: unknown) => {
        if (active) setCreationSchemaError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setCreationSchemaLoading(false);
      });
    return () => { active = false; };
  }, [session, isCampaignCharacter, editing, rulesetVersionId]);

  function setField(field: keyof CharacterFormValues, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function changeRulesetVersion(id: string) {
    setRulesetVersionId(id);
    setCreationSchema(null);
    setCreationSchemaError('');
    setCreationChoices({});
    setCreationStepIndex(0);
    setStats({});
    setTrainedSkills([]);
    setTrainedResistances([]);
    setDetails('{}');
  }

  function toggleTraining(current: string[], key: string, checked: boolean) {
    return checked ? [...new Set([...current, key])] : current.filter((entry) => entry !== key);
  }

  function advanceCreationStep() {
    if (!creationSchema) return;
    const step = creationSchema.steps[creationStepIndex];
    if (!step) return;
    const choices = creationChoicesForSubmit(creationSchema, creationChoices);
    const validationError = validateCreationStep(step.fields, choices);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setCreationStepIndex((current) => Math.min(current + 1, creationSchema.steps.length - 1));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setSaving(true);
    setError('');
    try {
      if (!isCampaignCharacter && !editing) {
        if (!creationSchema || creationSchema.availability.status !== 'available' || !rulesetVersionId) {
          throw new Error(creationSchema?.availability.reason
            ?? creationSchemaError
            ?? 'A criação ainda não está disponível para esta versão.');
        }
        const choices = creationChoicesForSubmit(creationSchema, creationChoices);
        if (creationSchema.pointBudget && !pointBudgetTotals(creationSchema.pointBudget, choices).valid) {
          throw new Error('Ajuste o orçamento de pontos e seus requisitos antes de finalizar.');
        }
        for (const [stepIndex, step] of creationSchema.steps.entries()) {
          const validationError = validateCreationStep(step.fields, choices);
          if (validationError) setCreationStepIndex(stepIndex);
          if (validationError) throw new Error(validationError);
        }
        const { character } = await rpgApi.createCharacterFromRuleset(session.access_token, {
          name: form.name.trim(),
          description: form.description.trim() || null,
          appearance: form.appearance.trim() || null,
          background: form.background.trim() || null,
          rulesetVersionId,
          choices
        });
        navigate(`/personagens/${character.id}`, { replace: true });
        return;
      }

      const common = {
        name: form.name.trim(),
        race: form.race.trim() || null,
        characterClass: form.characterClass.trim() || null,
        level: numberValue(form.level),
        attributes: readAttributes(form.attributes),
        currentHp: numberValue(form.currentHp),
        maximumHp: numberValue(form.maximumHp),
        defense: numberValue(form.defense),
        experience: numberValue(form.experience)
      };
      const selectedRuleset = rulesets.find((ruleset) => ruleset.id === rulesetVersionId);
      if (selectedRuleset?.options) {
        const typedStats: Record<string, number> = {};
        for (const option of selectedRuleset.options.attributes) {
          const value = stats[option.key];
          if (!value?.trim()) throw new Error(`Preencha o atributo ${option.label}.`);
          const parsed = Number(value);
          if (!Number.isSafeInteger(parsed)) throw new Error(`${option.label} deve ser um número inteiro.`);
          typedStats[option.key] = parsed;
        }
        const parsedDetails = readAttributes(details);
        const existingEngine = engineMetadata(common.attributes);
        const {
          gameSystemId: _oldSystemId,
          gameSystemSlug: _oldSystemSlug,
          rulesetVersionId: _oldRulesetVersionId,
          rulesetVersionKey: _oldRulesetVersionKey,
          ...otherEngineData
        } = existingEngine;
        common.attributes = {
          ...common.attributes,
          engine: {
            ...otherEngineData,
            schemaVersion: 1,
            stats: typedStats,
            trainedSkills,
            trainedResistances,
            details: parsedDetails
          }
        };
      }
      if (isCampaignCharacter) {
        const input = {
          ...common,
          notes: form.notes.trim() || null,
          status: form.status
        };
        if (editing && campaignCharacterId) {
          await rpgApi.updateCampaignCharacter(session.access_token, campaignId, campaignCharacterId, input);
          navigate(`/campanhas/${campaignId}/personagens/${campaignCharacterId}`, { replace: true });
        } else {
          const { character } = await rpgApi.createCampaignCharacter(session.access_token, campaignId, input);
          navigate(`/campanhas/${campaignId}/personagens/${character.id}`, { replace: true });
        }
      } else {
        const input: CharacterFields & { rulesetVersionId: string | null } = {
          ...common,
          description: form.description.trim() || null,
          appearance: form.appearance.trim() || null,
          background: form.background.trim() || null,
          rulesetVersionId: rulesetVersionId || null
        };
        const { character } = editing && characterId
          ? await rpgApi.updateCharacter(session.access_token, characterId, input)
          : await rpgApi.createCharacter(session.access_token, input);
        navigate(`/personagens/${character.id}`, { replace: true });
      }
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  const cancelPath = isCampaignCharacter
    ? campaignCharacterId ? `/campanhas/${campaignId}/personagens/${campaignCharacterId}` : `/campanhas/${campaignId}`
    : characterId ? `/personagens/${characterId}` : '/personagens';

  if (loading) return <p className="notice" role="status">Carregando ficha...</p>;
  const selectedSystem = gameSystems.find((system) => system.id === gameSystemId);
  const selectedRuleset = rulesets.find((ruleset) => ruleset.id === rulesetVersionId);
  const ruleOptions = selectedRuleset?.options ?? null;
  const creationAvailable = creationSchema?.availability.status === 'available';
  const activeCreationStep = creationSchema?.steps[creationStepIndex];
  const pointBudgetValid = !creationSchema?.pointBudget
    || pointBudgetTotals(creationSchema.pointBudget, creationChoices).valid;
  const missingNewModelRules = !isCampaignCharacter && !editing
    && (!rulesetVersionId || creationSchemaLoading || !creationAvailable || !pointBudgetValid);

  return (
    <section className="rpg-page">
      <Link className="back-link" to={cancelPath}>← Voltar</Link>
      <div>
        <p className="eyebrow">{isCampaignCharacter ? 'FICHA DA CAMPANHA' : 'MODELO INDEPENDENTE'}</p>
        <h1>{editing ? 'Editar personagem' : 'Novo personagem'}</h1>
        {isCampaignCharacter && <p className="page-intro">Esta ficha é uma instância própria da campanha e não altera o modelo independente.</p>}
      </div>
      <form className="rpg-form character-form" onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="character-name">Nome</label>
        <input id="character-name" value={form.name} onChange={(event) => setField('name', event.target.value)} maxLength={120} required />
        {!isCampaignCharacter && <>
          <label htmlFor="character-description">Descrição</label>
          <textarea id="character-description" value={form.description} onChange={(event) => setField('description', event.target.value)} maxLength={2000} rows={3} />
          <label htmlFor="character-appearance">Aparência</label>
          <textarea id="character-appearance" value={form.appearance} onChange={(event) => setField('appearance', event.target.value)} maxLength={5000} rows={3} />
          <label htmlFor="character-background">História e antecedentes</label>
          <textarea id="character-background" value={form.background} onChange={(event) => setField('background', event.target.value)} maxLength={10000} rows={5} />
        </>}
        <fieldset className="character-sheet-section">
          <legend>Sistema e versão</legend>
          {isCampaignCharacter ? (
            <p className="form-hint">
              {selectedSystem?.name ?? 'Sistema da campanha'} · {selectedRuleset?.versionKey ?? 'Versão definida pela campanha'}
            </p>
          ) : (
            <>
              {legacyRulesLabel ? (
                <p className="read-only-field">Sistema e versão legados preservados: {legacyRulesLabel}</p>
              ) : (
                <>
                  <label htmlFor="character-game-system">Sistema de RPG</label>
                  <p className="read-only-field">{gameSystems.find((system) => system.id === gameSystemId)?.name || 'Sistema Próprio — RPG'}</p>
                  <label htmlFor="character-ruleset-version">Versão publicada</label>
                  <select
                    id="character-ruleset-version"
                    value={rulesetVersionId}
                    onChange={(event) => changeRulesetVersion(event.target.value)}
                    disabled={!gameSystemId || rulesLoading}
                  >
                    <option value="">Selecione uma versão</option>
                    {rulesets.map((ruleset) => (
                      <option key={ruleset.id} value={ruleset.id}>
                        {ruleset.versionKey}{ruleset.options ? '' : ' · ficha automática indisponível'}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </>
          )}
          {rulesLoading && <p className="form-hint" role="status">Carregando versões do ruleset...</p>}
          {!isCampaignCharacter && !editing ? (
            <>
              {creationSchemaLoading && <p className="form-hint" role="status">Carregando esquema de criação...</p>}
              {creationSchema?.availability.status === 'incomplete' && (
                <p className="notice" role="status">{creationSchema.availability.reason}</p>
              )}
              {creationSchemaError && <p className="notice" role="status">{creationSchemaError}</p>}
              {creationSchema?.availability.status === 'available' && activeCreationStep && (
                <section className="character-creation-step" aria-live="polite">
                  <p className="card-meta">Etapa {creationStepIndex + 1} de {creationSchema.steps.length}</p>
                  <h2>{activeCreationStep.title}</h2>
                  {activeCreationStep.description && <p>{activeCreationStep.description}</p>}
                  {activeCreationStep.guidance && <p className="form-hint">{activeCreationStep.guidance}</p>}
                  <CharacterCreationStepFields
                    fields={activeCreationStep.fields}
                    values={creationChoices}
                    onChange={(fieldId, value) => setCreationChoices((current) => ({ ...current, [fieldId]: value }))}
                  />
                  <div className="form-actions">
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={creationStepIndex === 0}
                      onClick={() => setCreationStepIndex((current) => Math.max(0, current - 1))}
                    >Voltar etapa</button>
                    {creationStepIndex < creationSchema.steps.length - 1 && (
                      <button className="button button-secondary" type="button" onClick={advanceCreationStep}>
                        Próxima etapa
                      </button>
                    )}
                  </div>
                </section>
              )}
              {creationSchema?.availability.status === 'available' && creationSchema.pointBudget && (
                <CharacterPointBudgetSection
                  budget={creationSchema.pointBudget}
                  values={creationChoices}
                  onChange={(pointBudget) => setCreationChoices((current) => ({ ...current, pointBudget }))}
                />
              )}
              {creationSchema?.availability.status === 'available' && !creationSchema.pointBudget && (
                <p className="notice" role="status">
                  Este ruleset não fornece um orçamento de pontos verificado. A criação por pontos permanece indisponível; nenhum custo ou limite foi presumido.
                </p>
              )}
              {rulesetVersionId && !creationSchemaLoading && !creationSchema && !creationSchemaError && (
                <p className="notice" role="status">O esquema de criação não está disponível para esta versão.</p>
              )}
            </>
          ) : ruleOptions ? (
            <>
              <h2>Atributos</h2>
              <div className="world-facts">
                {ruleOptions.attributes.map((option) => (
                  <div key={option.key}><span>{option.label}</span><strong>{stats[option.key] || '—'}</strong></div>
                ))}
              </div>
              <div className="form-columns">
                {ruleOptions.attributes.map((option) => (
                  <div key={option.key}>
                    <label htmlFor={`sheet-stat-${option.key}`}>{option.label}</label>
                    <input
                      id={`sheet-stat-${option.key}`}
                      type="number"
                      step="1"
                      value={stats[option.key] ?? ''}
                      onChange={(event) => setStats((current) => ({ ...current, [option.key]: event.target.value }))}
                      required
                    />
                  </div>
                ))}
              </div>
              <h2>Perícias treinadas</h2>
              <div className="character-training-list">
                {ruleOptions.skills.map((option) => (
                  <label key={option.key}>
                    <input
                      type="checkbox"
                      checked={trainedSkills.includes(option.key)}
                      onChange={(event) => setTrainedSkills((current) => toggleTraining(current, option.key, event.target.checked))}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              <h2>Resistências treinadas</h2>
              <div className="character-training-list">
                {ruleOptions.resistances.map((option) => (
                  <label key={option.key}>
                    <input
                      type="checkbox"
                      checked={trainedResistances.includes(option.key)}
                      onChange={(event) => setTrainedResistances((current) => toggleTraining(current, option.key, event.target.checked))}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              <label htmlFor="character-system-details">Informações adicionais da ficha (JSON)</label>
              <textarea
                id="character-system-details"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                rows={4}
                spellCheck={false}
              />
            </>
          ) : (
            <>
              <p className="form-hint">Dados da ficha legada. O conteúdo existente será preservado.</p>
              <label htmlFor="character-attributes">Dados da ficha (JSON)</label>
              <textarea id="character-attributes" value={form.attributes} onChange={(event) => setField('attributes', event.target.value)} rows={6} spellCheck={false} />
            </>
          )}
        </fieldset>
        {(isCampaignCharacter || editing) && <div className="form-columns">
          <div>
            <label htmlFor="character-race">Raça / origem</label>
            <input id="character-race" value={form.race} onChange={(event) => setField('race', event.target.value)} maxLength={100} />
          </div>
          <div>
            <label htmlFor="character-class">Classe / ocupação</label>
            <input id="character-class" value={form.characterClass} onChange={(event) => setField('characterClass', event.target.value)} maxLength={100} />
          </div>
        </div>}
        {(isCampaignCharacter || editing) && <>
          <label htmlFor="character-level">Nível {ruleOptions ? '' : '(opcional)'}</label>
          <input
          id="character-level"
          type="number"
          step="1"
          min={ruleOptions ? 1 : undefined}
          max={ruleOptions ? 20 : undefined}
          value={form.level}
          onChange={(event) => setField('level', event.target.value)}
          required={Boolean(ruleOptions)}
          />
        <div className="form-columns">
          <div><label htmlFor="character-current-hp">Vida atual (opcional)</label><input id="character-current-hp" type="number" step="1" value={form.currentHp} onChange={(event) => setField('currentHp', event.target.value)} /></div>
          <div><label htmlFor="character-maximum-hp">Vida máxima (opcional)</label><input id="character-maximum-hp" type="number" step="1" value={form.maximumHp} onChange={(event) => setField('maximumHp', event.target.value)} /></div>
        </div>
        <div className="form-columns">
          <div><label htmlFor="character-defense">Defesa (opcional)</label><input id="character-defense" type="number" step="1" value={form.defense} onChange={(event) => setField('defense', event.target.value)} /></div>
          <div><label htmlFor="character-experience">Experiência (opcional)</label><input id="character-experience" type="number" step="1" value={form.experience} onChange={(event) => setField('experience', event.target.value)} /></div>
        </div>
        </>}
        {isCampaignCharacter && <>
          <label htmlFor="character-status">Status</label>
          <select id="character-status" value={form.status} onChange={(event) => setField('status', event.target.value)}>
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
            <option value="retired">Afastado</option>
          </select>
          <label htmlFor="character-notes">Descrição e observações da campanha</label>
          <textarea id="character-notes" value={form.notes} onChange={(event) => setField('notes', event.target.value)} maxLength={10000} rows={4} />
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <Link className="button button-secondary" to={cancelPath}>Cancelar</Link>
          <button
            className="button button-primary"
            type="submit"
            disabled={saving || missingNewModelRules}
          >
            {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Criar personagem'}
          </button>
        </div>
      </form>
    </section>
  );
}

export function CharacterDetailPage() {
  const { characterId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [character, setCharacter] = useState<CharacterTemplate | null>(null);
  const [campaigns, setCampaigns] = useState<Awaited<ReturnType<typeof rpgApi.getCharacter>>['campaigns']>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    void rpgApi.getCharacter(session.access_token, characterId)
      .then((result) => {
        if (!active) return;
        setCharacter(result.character);
        setCampaigns(result.campaigns);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, characterId]);

  async function deleteCharacter() {
    if (!session || !character) return;
    if (!window.confirm(`Excluir o modelo "${character.name}"? Fichas já criadas em campanhas continuarão independentes.`)) return;
    setDeleting(true);
    setError('');
    try {
      await rpgApi.deleteCharacter(session.access_token, character.id);
      navigate('/personagens', { replace: true });
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando personagem...</p>;
  if (!character) {
    return <section className="rpg-page"><p className="form-error" role="alert">{error || 'Personagem não encontrado.'}</p><Link className="button button-secondary" to="/personagens">Meus personagens</Link></section>;
  }
  return (
    <section className="rpg-page">
      <Link className="back-link" to="/personagens">← Meus Personagens</Link>
      <div className="page-heading">
        <div><p className="eyebrow">MODELO INDEPENDENTE</p><h1>{character.name}</h1><p className="page-intro">{character.description || 'Ficha base reutilizável em campanhas.'}</p></div>
        <Link className="button button-primary" to={`/personagens/${character.id}/editar`}>Editar personagem</Link>
      </div>
      <div className="world-facts">
        <div><span>Raça / origem</span><strong>{character.race || '—'}</strong></div>
        <div><span>Classe / ocupação</span><strong>{character.characterClass || '—'}</strong></div>
        <div><span>Nível</span><strong>{character.level ?? '—'}</strong></div>
        <div><span>Vida atual / máxima</span><strong>{character.currentHp ?? '—'} / {character.maximumHp ?? '—'}</strong></div>
        <div><span>Defesa</span><strong>{character.defense ?? '—'}</strong></div>
        <div><span>Experiência</span><strong>{character.experience ?? '—'}</strong></div>
      </div>
      {character.appearance && <article className="rpg-card lore-card"><h2>Aparência</h2><p>{character.appearance}</p></article>}
      {character.background && <article className="rpg-card lore-card"><h2>História e antecedentes</h2><p>{character.background}</p></article>}
      <article className="rpg-card lore-card"><h2>Ficha</h2><CharacterRuleSheet attributes={character.attributes} /></article>
      <div className="section-heading"><div><p className="eyebrow">FICHAS SEPARADAS DO MODELO</p><h2>Campanhas em uso</h2></div><span className="count-badge">{campaigns.length}</span></div>
      {campaigns.length === 0 ? <p className="form-hint">Este modelo ainda não foi usado em campanhas.</p> : (
        <div className="rpg-card-grid">
          {campaigns.map((usage) => (
            <article className="rpg-card" key={usage.characterId}>
              <div className="card-title-row"><h2>{usage.characterName}</h2><CampaignCharacterStatusBadge status={usage.status} /></div>
              <p>{usage.campaignName}</p>
              <Link className="card-link" to={`/campanhas/${usage.campaignId}/personagens/${usage.characterId}`}>Abrir ficha da campanha <span aria-hidden="true">→</span></Link>
            </article>
          ))}
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="danger-zone"><div><strong>Excluir modelo</strong><p>As fichas já criadas em campanhas mantêm seus dados próprios.</p></div><button className="button button-danger" disabled={deleting} onClick={() => void deleteCharacter()}>{deleting ? 'Excluindo...' : 'Excluir personagem'}</button></div>
    </section>
  );
}

export function CampaignCharacterDetailPage() {
  const { campaignId = '', campaignCharacterId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [character, setCharacter] = useState<CampaignCharacter | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    void rpgApi.getCampaignCharacter(session.access_token, campaignId, campaignCharacterId)
      .then(({ character: result }) => {
        if (active) setCharacter(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId, campaignCharacterId]);

  async function deleteCharacter() {
    if (!session || !character) return;
    if (!window.confirm(`Remover ${character.name} desta campanha?`)) return;
    setDeleting(true);
    setError('');
    try {
      await rpgApi.deleteCampaignCharacter(session.access_token, campaignId, character.id);
      navigate(`/campanhas/${campaignId}`, { replace: true });
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando ficha da campanha...</p>;
  if (!character) {
    return <section className="rpg-page"><p className="form-error" role="alert">{error || 'Personagem da campanha não encontrado.'}</p><Link className="button button-secondary" to={`/campanhas/${campaignId}`}>Voltar à campanha</Link></section>;
  }
  return (
    <section className="rpg-page">
      <Link className="back-link" to={`/campanhas/${campaignId}`}>← Voltar à campanha</Link>
      <div className="page-heading">
        <div><p className="eyebrow">PERSONAGEM DA CAMPANHA</p><h1>{character.name}</h1><p className="page-intro">Esta é a ficha independente usada nesta campanha.</p></div>
        <CampaignCharacterStatusBadge status={character.status} />
      </div>
      <div className="world-facts">
        <div><span>Raça / origem</span><strong>{character.race || '—'}</strong></div>
        <div><span>Classe / ocupação</span><strong>{character.characterClass || '—'}</strong></div>
        <div><span>Nível</span><strong>{character.level ?? '—'}</strong></div>
        <div><span>Vida atual / máxima</span><strong>{character.currentHp ?? '—'} / {character.maximumHp ?? '—'}</strong></div>
        <div><span>Defesa</span><strong>{character.defense ?? '—'}</strong></div>
        <div><span>Experiência</span><strong>{character.experience ?? '—'}</strong></div>
      </div>
      {character.notes && <article className="rpg-card lore-card"><h2>Descrição e observações</h2><p>{character.notes}</p></article>}
      <article className="rpg-card lore-card"><h2>Ficha</h2><CharacterRuleSheet attributes={character.attributes} /></article>
      <CharacterInventoryPanel campaignId={campaignId} characterId={character.id} ownerId={character.ownerId} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="campaign-actions">
        <Link className="button button-secondary" to={`/campanhas/${campaignId}/personagens/${character.id}/editar`}>Editar ficha</Link>
        <Link className="button button-secondary" to={`/campanhas/${campaignId}#campaign-dice-heading`}>Ir para dados e testes</Link>
        {character.templateId && <Link className="button button-secondary" to={`/personagens/${character.templateId}`}>Ver modelo de origem</Link>}
        <button className="button button-danger" disabled={deleting} onClick={() => void deleteCharacter()}>{deleting ? 'Removendo...' : 'Remover da campanha'}</button>
      </div>
    </section>
  );
}

