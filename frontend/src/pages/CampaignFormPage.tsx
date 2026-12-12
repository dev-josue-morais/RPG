import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import {
  rpgApi,
  type Campaign,
  type CampaignInput,
  type Difficulty,
  type GameSystem,
  type RulesetVersion
} from '../lib/api';

interface CampaignFormValues {
  name: string;
  description: string;
  gameSystemId: string;
  rulesetVersionId: string;
  openingScene: string;
  narrativeStyle: string;
  difficulty: Difficulty;
  language: string;
}

const initialForm: CampaignFormValues = {
  name: '',
  description: '',
  gameSystemId: '',
  rulesetVersionId: '',
  openingScene: '',
  narrativeStyle: 'Aventureiro',
  difficulty: 'normal',
  language: 'pt-BR'
};

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignFormPage() {
  const { worldId, campaignId } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const editing = Boolean(campaignId);
  const [form, setForm] = useState<CampaignFormValues>(initialForm);
  const [systems, setSystems] = useState<GameSystem[]>([]);
  const [rulesets, setRulesets] = useState<RulesetVersion[]>([]);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [worldName, setWorldName] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingRulesets, setLoadingRulesets] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [rulesetError, setRulesetError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    const loadPage = async () => {
      const [systemsResult, campaignResult, worldResult] = await Promise.all([
        rpgApi.listGameSystems(session.access_token),
        campaignId ? rpgApi.getCampaign(session.access_token, campaignId) : Promise.resolve(null),
        worldId ? rpgApi.getWorld(session.access_token, worldId) : Promise.resolve(null)
      ]);
      if (!active) return;
      setSystems(systemsResult.items);
      if (campaignResult) {
        const current = campaignResult.campaign;
        setCampaign(current);
        setWorldName(current.worldName ?? '');
        setForm({
          name: current.name,
          description: current.description ?? '',
          gameSystemId: current.gameSystemId,
          rulesetVersionId: current.rulesetVersionId,
          openingScene: current.openingScene ?? '',
          narrativeStyle: current.narrativeStyle,
          difficulty: current.difficulty,
          language: current.language
        });
      } else if (worldResult) {
        setWorldName(worldResult.world.name);
      }
    };
    void loadPage()
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, worldId, campaignId]);

  useEffect(() => {
    let active = true;
    if (!session || !form.gameSystemId) {
      setRulesets([]);
      return;
    }
    setLoadingRulesets(true);
    setRulesetError('');
    void rpgApi.listRulesets(session.access_token, form.gameSystemId)
      .then(({ items }) => {
        if (!active) return;
        setRulesets(items);
        if (!items.some((item) => item.id === form.rulesetVersionId) && !campaign?.startedAt) {
          setForm((current) => ({ ...current, rulesetVersionId: items[0]?.id ?? '' }));
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setRulesets([]);
          setRulesetError(messageFrom(reason));
        }
      })
      .finally(() => {
        if (active) setLoadingRulesets(false);
      });
    return () => { active = false; };
  }, [session, form.gameSystemId, campaign?.startedAt]);

  const selectedSystem = useMemo(
    () => systems.find((system) => system.id === form.gameSystemId),
    [systems, form.gameSystemId]
  );
  const returnPath = editing && campaignId
    ? `/campanhas/${campaignId}`
    : worldId ? `/mundos/${worldId}` : '/mundos';
  const isStarted = Boolean(campaign?.startedAt);
  const noPlayableRuleset = Boolean(selectedSystem && !loadingRulesets && rulesets.length === 0);

  function setField<K extends keyof CampaignFormValues>(field: K, value: CampaignFormValues[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setError('');
    setSaving(true);
    try {
      if (editing && campaignId) {
        const { campaign: updated } = await rpgApi.updateCampaign(session.access_token, campaignId, {
          name: form.name.trim(),
          description: form.description.trim() || null,
          gameSystemId: form.gameSystemId,
          rulesetVersionId: form.rulesetVersionId,
          openingScene: form.openingScene.trim() || null,
          narrativeStyle: form.narrativeStyle.trim(),
          difficulty: form.difficulty,
          language: form.language.trim()
        });
        navigate(`/campanhas/${updated.id}`, { replace: true });
        return;
      }

      if (!worldId) {
        setError('Não foi possível identificar o mundo desta campanha.');
        return;
      }
      const input: CampaignInput = {
        worldId,
        name: form.name.trim(),
        description: form.description.trim() || null,
        gameSystemId: form.gameSystemId,
        rulesetVersionId: form.rulesetVersionId,
        openingScene: form.openingScene.trim() || null,
        narrativeStyle: form.narrativeStyle.trim(),
        difficulty: form.difficulty,
        language: form.language.trim()
      };
      const { campaign: created } = await rpgApi.createCampaign(session.access_token, input);
      navigate(`/campanhas/${created.id}`, { replace: true });
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando configurações...</p>;

  return (
    <section className="rpg-page">
      <Link className="back-link" to={returnPath}>← Voltar</Link>
      <p className="eyebrow">{editing ? 'CONFIGURAÇÕES DA AVENTURA' : 'NOVA AVENTURA'}</p>
      <h1>{editing ? 'Editar campanha' : 'Criar campanha'}</h1>
      {worldName && <p className="page-intro">Mundo: <strong>{worldName}</strong></p>}
      {isStarted && <p className="notice">A campanha já foi iniciada. O sistema e o ruleset estão bloqueados para preservar a continuidade.</p>}

      {systems.length === 0 ? (
        <div className="empty-state compact-empty">
          <h2>Nenhum sistema publicado</h2>
          <p>Não há sistemas de RPG publicados para criar uma campanha neste momento.</p>
        </div>
      ) : (
        <form className="rpg-form" onSubmit={handleSubmit}>
          <label htmlFor="campaign-name">Nome da campanha</label>
          <input id="campaign-name" value={form.name} onChange={(event) => setField('name', event.target.value)} minLength={1} maxLength={120} required />
          <label htmlFor="campaign-description">Descrição</label>
          <textarea id="campaign-description" value={form.description} onChange={(event) => setField('description', event.target.value)} maxLength={2000} rows={3} />

          <div className="form-columns">
            <div>
              <label htmlFor="campaign-system">Sistema de RPG</label>
              <select id="campaign-system" value={form.gameSystemId} onChange={(event) => {
                setField('gameSystemId', event.target.value);
                setField('rulesetVersionId', '');
              }} required disabled={isStarted}>
                <option value="" disabled>Selecione um sistema</option>
                {systems.map((system) => <option value={system.id} key={system.id}>{system.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="campaign-ruleset">Versão do ruleset</label>
              <select id="campaign-ruleset" value={form.rulesetVersionId} onChange={(event) => setField('rulesetVersionId', event.target.value)} required disabled={isStarted || loadingRulesets || rulesets.length === 0}>
                <option value="" disabled>Selecione uma versão publicada</option>
                {rulesets.map((ruleset) => <option value={ruleset.id} key={ruleset.id}>{ruleset.versionKey}</option>)}
                {isStarted && campaign?.rulesetVersion && !rulesets.some((item) => item.id === campaign.rulesetVersionId) && (
                  <option value={campaign.rulesetVersionId}>{campaign.rulesetVersion}</option>
                )}
              </select>
            </div>
          </div>
          {loadingRulesets && <p className="form-hint" role="status">Carregando versões publicadas...</p>}
          {rulesetError && <p className="form-error" role="alert">{rulesetError}</p>}
          {noPlayableRuleset && (
            <p className="notice" role="status">
              {selectedSystem?.name} está cadastrado, mas ainda não possui uma versão jogável publicada.
            </p>
          )}

          <label htmlFor="campaign-opening">Cenário inicial</label>
          <textarea id="campaign-opening" value={form.openingScene} onChange={(event) => setField('openingScene', event.target.value)} maxLength={10000} rows={4} placeholder="Descreva onde e como a história começa." />
          <label htmlFor="campaign-style">Estilo narrativo</label>
          <input id="campaign-style" value={form.narrativeStyle} onChange={(event) => setField('narrativeStyle', event.target.value)} maxLength={80} required placeholder="Ex.: heroico, sombrio, investigativo" />
          <div className="form-columns">
            <div>
              <label htmlFor="campaign-difficulty">Dificuldade</label>
              <select id="campaign-difficulty" value={form.difficulty} onChange={(event) => setField('difficulty', event.target.value as Difficulty)}>
                <option value="easy">Leve</option>
                <option value="normal">Normal</option>
                <option value="hard">Difícil</option>
                <option value="deadly">Mortal</option>
              </select>
            </div>
            <div>
              <label htmlFor="campaign-language">Idioma</label>
              <select id="campaign-language" value={form.language} onChange={(event) => setField('language', event.target.value)}>
                <option value="pt-BR">Português (Brasil)</option>
                <option value="en-US">English (US)</option>
                <option value="es-ES">Español</option>
              </select>
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <Link className="button button-secondary" to={returnPath}>Cancelar</Link>
            <button className="button button-primary" type="submit" disabled={
              saving || loadingRulesets || !form.gameSystemId || !form.rulesetVersionId || (!editing && noPlayableRuleset)
            }>
              {saving ? 'Salvando...' : editing ? 'Salvar campanha' : 'Criar campanha'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
