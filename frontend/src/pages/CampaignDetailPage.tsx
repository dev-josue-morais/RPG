import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type Campaign, type CampaignStatus } from '../lib/api';
import { campaignStatusLabel } from './WorldsPage';
import { CampaignCharactersSection } from '../components/CampaignCharactersSection';
import { CampaignDiceSection } from '../components/CampaignDiceSection';
import { CampaignAiSection } from '../components/CampaignAiSection';
import { CampaignInventorySection } from '../components/CampaignInventorySection';
import { CampaignRulesSection } from '../components/CampaignRulesSection';
import { CampaignNpcsSection } from '../components/CampaignNpcsSection';

function difficultyLabel(difficulty: Campaign['difficulty']) {
  const labels: Record<Campaign['difficulty'], string> = {
    easy: 'Leve',
    normal: 'Normal',
    hard: 'Difícil',
    deadly: 'Mortal'
  };
  return labels[difficulty];
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignDetailPage() {
  const { campaignId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    void rpgApi.getCampaign(session.access_token, campaignId)
      .then(({ campaign: result }) => {
        if (active) setCampaign(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId]);

  async function changeStatus(status: CampaignStatus) {
    if (!session || !campaign) return;
    setBusy(true);
    setError('');
    try {
      const { campaign: updated } = await rpgApi.updateCampaign(session.access_token, campaign.id, { status });
      setCampaign(updated);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deleteCampaign() {
    if (!session || !campaign) return;
    if (!window.confirm(`Excluir a campanha "${campaign.name}"? Esta ação não pode ser desfeita.`)) return;
    setBusy(true);
    setError('');
    try {
      await rpgApi.deleteCampaign(session.access_token, campaign.id);
      navigate('/campanhas', { replace: true });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando campanha...</p>;
  if (!campaign) {
    return (
      <section className="rpg-page">
        <p className="form-error" role="alert">{error || 'Campanha não encontrada.'}</p>
        <Link className="button button-secondary" to="/campanhas">Voltar às campanhas</Link>
      </section>
    );
  }

  return (
    <section className="rpg-page">
      <Link className="back-link" to="/campanhas">← Campanhas</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{campaign.worldName || 'MUNDO'}</p>
          <h1>{campaign.name}</h1>
          <p className="page-intro">{campaign.description || 'Uma nova história está sendo preparada.'}</p>
        </div>
        <span className={`status-badge status-${campaign.status}`}>{campaignStatusLabel(campaign.status)}</span>
      </div>

      <div className="world-facts">
        <div><span>Sistema</span><strong>{campaign.gameSystemName || 'Indisponível'}</strong></div>
        <div><span>Versão do ruleset</span><strong>{campaign.rulesetVersion || 'Indisponível'}</strong></div>
        <div><span>Dificuldade</span><strong>{difficultyLabel(campaign.difficulty)}</strong></div>
        <div><span>Idioma</span><strong>{campaign.language}</strong></div>
        <div><span>Estilo narrativo</span><strong>{campaign.narrativeStyle}</strong></div>
      </div>

      {campaign.openingScene && (
        <article className="rpg-card lore-card">
          <h2>Cenário inicial</h2>
          <p>{campaign.openingScene}</p>
        </article>
      )}
      {campaign.gameSystemSlug === 'sistema-proprio-rpg' && (
        <CampaignRulesSection
          campaignId={campaign.id}
          ownerId={campaign.ownerId}
          editable
        />
      )}
      <CampaignCharactersSection campaignId={campaign.id} />
      <CampaignDiceSection campaignId={campaign.id} />
      <CampaignInventorySection campaignId={campaign.id} />
      <CampaignNpcsSection campaignId={campaign.id} ownerId={campaign.ownerId} />
      <CampaignAiSection campaignId={campaign.id} />
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="campaign-actions">
        <Link className="button button-secondary" to={`/mundos/${campaign.worldId}`}>Ver mundo</Link>
        <Link className="button button-secondary" to={`/campanhas/${campaign.id}/editar`}>Editar campanha</Link>
        {campaign.status === 'preparation' && (
          <button className="button button-primary" disabled={busy} onClick={() => void changeStatus('active')}>
            {busy ? 'Atualizando...' : 'Iniciar campanha'}
          </button>
        )}
        {campaign.status === 'active' && (
          <>
            <button className="button button-secondary" disabled={busy} onClick={() => void changeStatus('paused')}>Pausar</button>
            <button className="button button-primary" disabled={busy} onClick={() => void changeStatus('completed')}>Concluir campanha</button>
          </>
        )}
        {campaign.status === 'paused' && (
          <>
            <button className="button button-primary" disabled={busy} onClick={() => void changeStatus('active')}>Retomar campanha</button>
            <button className="button button-secondary" disabled={busy} onClick={() => void changeStatus('completed')}>Concluir campanha</button>
          </>
        )}
        <button className="button button-danger" disabled={busy} onClick={() => void deleteCampaign()}>{busy ? 'Aguarde...' : 'Excluir campanha'}</button>
      </div>
    </section>
  );
}
