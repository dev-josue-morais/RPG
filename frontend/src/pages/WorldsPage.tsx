import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type World, type WorldInput } from '../lib/api';

const pageSize = 20;

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function WorldsPage() {
  const { session } = useAuth();
  const [worlds, setWorlds] = useState<World[]>([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void rpgApi.listWorlds(session.access_token, { limit: pageSize, offset })
      .then((page) => {
        if (!active) return;
        setWorlds(page.items);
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

  return (
    <section className="rpg-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SEUS UNIVERSOS</p>
          <h1>Meus Mundos</h1>
          <p className="page-intro">Crie universos próprios e organize neles as histórias que deseja jogar.</p>
        </div>
        <Link className="button button-primary" to="/mundos/novo">Criar mundo</Link>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando seus mundos...</p> : worlds.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden="true">✧</span>
          <h2>Seu primeiro universo começa aqui</h2>
          <p>Crie um mundo para definir a ambientação, a história e o gênero das suas campanhas.</p>
          <Link className="button button-primary" to="/mundos/novo">Criar meu primeiro mundo</Link>
        </div>
      ) : (
        <>
          <div className="rpg-card-grid">
            {worlds.map((world) => (
              <article className="rpg-card world-card" key={world.id}>
                <div className="card-title-row">
                  <h2>{world.name}</h2>
                  <span className="count-badge">{world.campaignCount} {world.campaignCount === 1 ? 'campanha' : 'campanhas'}</span>
                </div>
                <p>{world.description || 'Um universo pronto para receber novas histórias.'}</p>
                {(world.ambience || world.genre) && (
                  <p className="card-meta">{[world.ambience, world.genre].filter(Boolean).join(' · ')}</p>
                )}
                <Link className="card-link" to={`/mundos/${world.id}`}>Abrir mundo <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
          <div className="pagination">
            <button className="button button-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Anterior</button>
            <span>{offset + 1}–{Math.min(offset + worlds.length, total)} de {total}</span>
            <button className="button button-secondary" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Próxima</button>
          </div>
        </>
      )}
    </section>
  );
}

export function WorldDetailPage() {
  const { worldId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [world, setWorld] = useState<World | null>(null);
  const [campaigns, setCampaigns] = useState<Awaited<ReturnType<typeof rpgApi.getWorld>>['campaigns']>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    void rpgApi.getWorld(session.access_token, worldId)
      .then((result) => {
        if (!active) return;
        setWorld(result.world);
        setCampaigns(result.campaigns);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, worldId]);

  async function handleDelete() {
    if (!session || !world) return;
    if (!window.confirm(`Excluir o mundo "${world.name}"? Esta ação não pode ser desfeita.`)) return;
    setDeleting(true);
    setError('');
    try {
      await rpgApi.deleteWorld(session.access_token, world.id);
      navigate('/mundos', { replace: true });
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando mundo...</p>;
  if (!world) {
    return (
      <section className="rpg-page">
        <p className="form-error" role="alert">{error || 'Mundo não encontrado.'}</p>
        <Link className="button button-secondary" to="/mundos">Voltar aos mundos</Link>
      </section>
    );
  }

  return (
    <section className="rpg-page">
      <Link className="back-link" to="/mundos">← Meus Mundos</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">UNIVERSO</p>
          <h1>{world.name}</h1>
          <p className="page-intro">{world.description || 'Este mundo ainda não tem uma descrição.'}</p>
        </div>
        <div className="heading-actions">
          <Link className="button button-secondary" to={`/mundos/${world.id}/editar`}>Editar mundo</Link>
          <Link className="button button-primary" to={`/mundos/${world.id}/campanhas/nova`}>Criar campanha</Link>
        </div>
      </div>
      <div className="world-facts">
        {world.ambience && <div><span>Ambientação</span><strong>{world.ambience}</strong></div>}
        {world.genre && <div><span>Gênero</span><strong>{world.genre}</strong></div>}
        <div><span>Criado em</span><strong>{new Date(world.createdAt).toLocaleDateString('pt-BR')}</strong></div>
      </div>
      {world.lore && <article className="rpg-card lore-card"><h2>História e contexto</h2><p>{world.lore}</p></article>}
      <div className="section-heading">
        <div><p className="eyebrow">AVENTURAS NESTE UNIVERSO</p><h2>Campanhas</h2></div>
        <span className="count-badge">{world.campaignCount}</span>
      </div>
      {campaigns.length === 0 ? (
        <div className="empty-state compact-empty">
          <h2>Nenhuma campanha neste mundo</h2>
          <p>As campanhas são histórias independentes que acontecem neste universo.</p>
          <Link className="button button-primary" to={`/mundos/${world.id}/campanhas/nova`}>Criar campanha</Link>
        </div>
      ) : (
        <>
          <div className="rpg-card-grid">
            {campaigns.map((campaign) => (
              <article className="rpg-card" key={campaign.id}>
                <div className="card-title-row"><h2>{campaign.name}</h2><span className={`status-badge status-${campaign.status}`}>{campaignStatusLabel(campaign.status)}</span></div>
                <p>{campaign.description || 'Uma nova aventura neste universo.'}</p>
                <p className="card-meta">{campaign.gameSystemName} · {campaign.rulesetVersion}</p>
                <Link className="card-link" to={`/campanhas/${campaign.id}`}>Ver campanha <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
          {world.campaignCount > campaigns.length && (
            <Link className="button button-secondary" to={`/campanhas?worldId=${world.id}`}>Ver todas as campanhas deste mundo</Link>
          )}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="danger-zone">
        <div><strong>Excluir este mundo</strong><p>Um mundo com campanhas vinculadas não pode ser excluído.</p></div>
        <button className="button button-danger" disabled={deleting} onClick={handleDelete}>{deleting ? 'Excluindo...' : 'Excluir mundo'}</button>
      </div>
    </section>
  );
}

export function WorldFormPage() {
  const { worldId } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const editing = Boolean(worldId);
  const [form, setForm] = useState<WorldInput>({
    name: '',
    description: null,
    lore: null,
    ambience: null,
    genre: null
  });
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!editing || !session || !worldId) return;
    void rpgApi.getWorld(session.access_token, worldId)
      .then(({ world }) => {
        if (active) setForm({
          name: world.name,
          description: world.description,
          lore: world.lore,
          ambience: world.ambience,
          genre: world.genre
        });
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [editing, session, worldId]);

  function setField(field: keyof WorldInput, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setSaving(true);
    setError('');
    const input: WorldInput = {
      name: form.name.trim(),
      description: form.description?.trim() || null,
      lore: form.lore?.trim() || null,
      ambience: form.ambience?.trim() || null,
      genre: form.genre?.trim() || null
    };
    try {
      const { world } = editing && worldId
        ? await rpgApi.updateWorld(session.access_token, worldId, input)
        : await rpgApi.createWorld(session.access_token, input);
      navigate(`/mundos/${world.id}`, { replace: true });
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando mundo...</p>;

  return (
    <section className="rpg-page">
      <Link className="back-link" to={editing && worldId ? `/mundos/${worldId}` : '/mundos'}>← Voltar</Link>
      <p className="eyebrow">{editing ? 'ATUALIZE SEU UNIVERSO' : 'CRIE UM UNIVERSO'}</p>
      <h1>{editing ? 'Editar mundo' : 'Novo mundo'}</h1>
      <p className="page-intro">As informações do mundo são compartilhadas pelas campanhas que acontecem nele.</p>
      <form className="rpg-form" onSubmit={handleSubmit}>
        <label htmlFor="world-name">Nome do mundo</label>
        <input id="world-name" value={form.name} onChange={(event) => setField('name', event.target.value)} minLength={1} maxLength={120} required />
        <label htmlFor="world-description">Descrição</label>
        <textarea id="world-description" value={form.description ?? ''} onChange={(event) => setField('description', event.target.value)} maxLength={2000} rows={3} />
        <label htmlFor="world-lore">História e contexto do universo</label>
        <textarea id="world-lore" value={form.lore ?? ''} onChange={(event) => setField('lore', event.target.value)} maxLength={20000} rows={6} />
        <div className="form-columns">
          <div><label htmlFor="world-ambience">Ambientação</label><input id="world-ambience" value={form.ambience ?? ''} onChange={(event) => setField('ambience', event.target.value)} maxLength={120} placeholder="Ex.: fantasia medieval" /></div>
          <div><label htmlFor="world-genre">Gênero</label><input id="world-genre" value={form.genre ?? ''} onChange={(event) => setField('genre', event.target.value)} maxLength={120} placeholder="Ex.: aventura épica" /></div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <Link className="button button-secondary" to={editing && worldId ? `/mundos/${worldId}` : '/mundos'}>Cancelar</Link>
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Criar mundo'}</button>
        </div>
      </form>
    </section>
  );
}

export function campaignStatusLabel(status: string) {
  const labels: Record<string, string> = {
    preparation: 'Preparação',
    active: 'Ativa',
    paused: 'Pausada',
    completed: 'Concluída'
  };
  return labels[status] ?? status;
}
