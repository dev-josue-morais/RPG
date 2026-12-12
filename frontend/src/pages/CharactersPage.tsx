import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { CampaignCharacterStatusBadge } from '../components/CampaignCharacterStatusBadge';
import {
  rpgApi,
  type CampaignCharacter,
  type CampaignCharacterStatus,
  type CharacterFields,
  type CharacterTemplate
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
          <p className="page-intro">Crie modelos reutilizáveis. Cada uso em uma campanha gera uma ficha separada, sem regras ou cálculos automáticos.</p>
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
            {characters.map((character) => (
              <article className="rpg-card character-card" key={character.id}>
                <div className="card-title-row">
                  <h2>{character.name}</h2>
                  <span className="count-badge">{character.campaignCount} {character.campaignCount === 1 ? 'campanha' : 'campanhas'}</span>
                </div>
                <p className="card-meta">
                  {[character.race, character.characterClass, character.level === null ? null : `Nível ${character.level}`]
                    .filter(Boolean).join(' · ') || 'Ficha sem campos opcionais preenchidos'}
                </p>
                <p>{character.description || 'Modelo independente pronto para ser usado em uma campanha.'}</p>
                <div className="character-card-actions">
                  <Link className="card-link" to={`/personagens/${character.id}`}>Ver ficha <span aria-hidden="true">→</span></Link>
                  <button className="text-button character-delete" disabled={deletingId === character.id} onClick={() => void deleteCharacter(character)}>
                    {deletingId === character.id ? 'Excluindo...' : 'Excluir'}
                  </button>
                </div>
              </article>
            ))}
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
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session || !editing) return;
    const load = isCampaignCharacter && campaignCharacterId
      ? rpgApi.getCampaignCharacter(session.access_token, campaignId, campaignCharacterId)
          .then(({ character }) => ({ values: campaignValues(character) }))
      : characterId
        ? rpgApi.getCharacter(session.access_token, characterId)
            .then(({ character }) => ({ values: templateValues(character) }))
        : Promise.reject(new Error('Personagem não encontrado.'));
    void load
      .then(({ values }) => {
        if (active) setForm(values);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, editing, isCampaignCharacter, campaignId, campaignCharacterId, characterId]);

  function setField(field: keyof CharacterFormValues, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setSaving(true);
    setError('');
    try {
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
        const input: CharacterFields = {
          ...common,
          description: form.description.trim() || null,
          appearance: form.appearance.trim() || null,
          background: form.background.trim() || null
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
        <div className="form-columns">
          <div>
            <label htmlFor="character-race">Raça / origem</label>
            <input id="character-race" value={form.race} onChange={(event) => setField('race', event.target.value)} maxLength={100} />
          </div>
          <div>
            <label htmlFor="character-class">Classe / ocupação</label>
            <input id="character-class" value={form.characterClass} onChange={(event) => setField('characterClass', event.target.value)} maxLength={100} />
          </div>
        </div>
        <label htmlFor="character-level">Nível (opcional)</label>
        <input id="character-level" type="number" step="1" value={form.level} onChange={(event) => setField('level', event.target.value)} />
        <label htmlFor="character-attributes">Atributos (objeto JSON)</label>
        <textarea id="character-attributes" value={form.attributes} onChange={(event) => setField('attributes', event.target.value)} rows={5} spellCheck={false} />
        <p className="form-hint">Os campos são armazenados como informados. Nenhum cálculo de regras é aplicado.</p>
        <div className="form-columns">
          <div><label htmlFor="character-current-hp">Vida atual (opcional)</label><input id="character-current-hp" type="number" step="1" value={form.currentHp} onChange={(event) => setField('currentHp', event.target.value)} /></div>
          <div><label htmlFor="character-maximum-hp">Vida máxima (opcional)</label><input id="character-maximum-hp" type="number" step="1" value={form.maximumHp} onChange={(event) => setField('maximumHp', event.target.value)} /></div>
        </div>
        <div className="form-columns">
          <div><label htmlFor="character-defense">Defesa (opcional)</label><input id="character-defense" type="number" step="1" value={form.defense} onChange={(event) => setField('defense', event.target.value)} /></div>
          <div><label htmlFor="character-experience">Experiência (opcional)</label><input id="character-experience" type="number" step="1" value={form.experience} onChange={(event) => setField('experience', event.target.value)} /></div>
        </div>
        {isCampaignCharacter && <>
          <label htmlFor="character-status">Status</label>
          <select id="character-status" value={form.status} onChange={(event) => setField('status', event.target.value)}>
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
            <option value="retired">Afastado</option>
          </select>
          <label htmlFor="character-notes">Observações da campanha</label>
          <textarea id="character-notes" value={form.notes} onChange={(event) => setField('notes', event.target.value)} maxLength={10000} rows={4} />
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <Link className="button button-secondary" to={cancelPath}>Cancelar</Link>
          <button className="button button-primary" type="submit" disabled={saving}>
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
      <article className="rpg-card lore-card"><h2>Atributos registrados</h2><pre className="character-attributes">{JSON.stringify(character.attributes, null, 2)}</pre></article>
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
      {character.notes && <article className="rpg-card lore-card"><h2>Observações</h2><p>{character.notes}</p></article>}
      <article className="rpg-card lore-card"><h2>Atributos registrados</h2><pre className="character-attributes">{JSON.stringify(character.attributes, null, 2)}</pre></article>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="campaign-actions">
        <Link className="button button-secondary" to={`/campanhas/${campaignId}/personagens/${character.id}/editar`}>Editar ficha</Link>
        {character.templateId && <Link className="button button-secondary" to={`/personagens/${character.templateId}`}>Ver modelo de origem</Link>}
        <button className="button button-danger" disabled={deleting} onClick={() => void deleteCharacter()}>{deleting ? 'Removendo...' : 'Remover da campanha'}</button>
      </div>
    </section>
  );
}

