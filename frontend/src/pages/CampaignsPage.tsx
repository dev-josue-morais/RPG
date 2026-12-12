import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type Campaign } from '../lib/api';
import { campaignStatusLabel } from './WorldsPage';

const pageSize = 20;

export function CampaignsPage() {
  const { session } = useAuth();
  const [searchParams] = useSearchParams();
  const worldId = searchParams.get('worldId') ?? undefined;
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void rpgApi.listCampaigns(session.access_token, { limit: pageSize, offset }, worldId)
      .then((page) => {
        if (!active) return;
        setCampaigns(page.items);
        setTotal(page.pagination.total);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as campanhas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, offset, worldId]);

  return (
    <section className="rpg-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SUAS HISTÓRIAS</p>
          <h1>{worldId ? 'Campanhas do mundo' : 'Campanhas'}</h1>
          <p className="page-intro">{worldId ? 'Aventuras independentes organizadas neste mundo.' : 'Cada campanha é uma aventura independente dentro de um dos seus mundos.'}</p>
        </div>
        <Link className="button button-primary" to="/mundos">{worldId ? 'Meus mundos' : 'Escolher um mundo'}</Link>
      </div>
      {worldId && <Link className="back-link" to="/campanhas">Ver todas as campanhas</Link>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando campanhas...</p> : campaigns.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden="true">✧</span>
          <h2>Sua primeira aventura ainda vai começar</h2>
          <p>{worldId ? 'Este mundo ainda não tem campanhas.' : 'Abra um mundo e crie uma campanha para começar a organizar sua história.'}</p>
          <Link className="button button-primary" to="/mundos">Ver meus mundos</Link>
        </div>
      ) : (
        <>
          <div className="rpg-card-grid">
            {campaigns.map((campaign) => (
              <article className="rpg-card" key={campaign.id}>
                <div className="card-title-row">
                  <h2>{campaign.name}</h2>
                  <span className={`status-badge status-${campaign.status}`}>{campaignStatusLabel(campaign.status)}</span>
                </div>
                <p>{campaign.description || 'Uma nova aventura aguarda.'}</p>
                <p className="card-meta">{campaign.worldName || 'Mundo'} · {campaign.gameSystemName || 'Sistema'} · {campaign.rulesetVersion || 'Ruleset'}</p>
                <Link className="card-link" to={`/campanhas/${campaign.id}`}>Abrir campanha <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
          <div className="pagination">
            <button className="button button-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Anterior</button>
            <span>{offset + 1}–{Math.min(offset + campaigns.length, total)} de {total}</span>
            <button className="button button-secondary" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Próxima</button>
          </div>
        </>
      )}
    </section>
  );
}
