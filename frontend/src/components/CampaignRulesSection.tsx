import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type CampaignRuleVersion } from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignRulesSection({
  campaignId,
  ownerId,
  editable
}: {
  campaignId: string;
  ownerId: string;
  editable: boolean;
}) {
  const { session } = useAuth();
  const [version, setVersion] = useState<CampaignRuleVersion | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isOwner = session?.user.id === ownerId;

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void rpgApi.getCampaignRules(session.access_token, campaignId)
      .then(({ version: current }) => {
        if (!active) return;
        setVersion(current);
        setDraft(JSON.stringify(current.rules, null, 2));
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId]);

  async function saveRules() {
    if (!session) return;
    let rules;
    try {
      rules = JSON.parse(draft);
      if (typeof rules !== 'object' || rules === null || Array.isArray(rules)) {
        throw new Error('A configuração precisa ser um objeto JSON.');
      }
    } catch (reason) {
      setError(messageFrom(reason));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { version: next } = await rpgApi.createCampaignRuleVersion(session.access_token, campaignId, rules);
      setVersion(next);
      setDraft(JSON.stringify(next.rules, null, 2));
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="campaign-rules-section">
      <div className="section-heading">
        <div><p className="eyebrow">CONFIGURAÇÃO DA CAMPANHA</p><h2>Regras da campanha</h2></div>
        {version && <span className="count-badge">Versão {version.version}</span>}
      </div>
      <p className="form-hint">
        Cada salvamento cria um snapshot imutável. As fichas existentes continuam vinculadas à versão em que foram criadas.
        Efeitos mecânicos são dados estruturados validados pelo backend; código ou expressões executáveis não são aceitos.
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando regras da campanha...</p> : (
        <>
          {version && (
            <div className="world-facts">
              <div><span>Pontos iniciais</span><strong>{version.rules.startingPoints}</strong></div>
              <div><span>Créditos máximos por desvantagens</span><strong>{version.rules.maximumDisadvantageCredits}</strong></div>
              <div><span>Atributos ativos</span><strong>{version.rules.attributes.filter((item) => item.enabled).length}</strong></div>
              <div><span>Perícias ativas</span><strong>{version.rules.skills.filter((item) => item.enabled).length}</strong></div>
              <div><span>Vantagens / desvantagens</span><strong>{version.rules.advantages.filter((item) => item.enabled).length} / {version.rules.disadvantages.filter((item) => item.enabled).length}</strong></div>
            </div>
          )}
          {isOwner && editable ? (
            <div className="rpg-form">
              <label htmlFor={`campaign-rules-json-${campaignId}`}>Configuração estruturada</label>
              <textarea
                id={`campaign-rules-json-${campaignId}`}
                className="rules-json-editor"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={24}
                spellCheck={false}
                aria-describedby={`campaign-rules-help-${campaignId}`}
              />
              <p className="form-hint" id={`campaign-rules-help-${campaignId}`}>
                Edite os atributos, perícias, custos, limites, requisitos, incompatibilidades e efeitos nesta configuração JSON.
                Use apenas `check_modifier` para efeitos mecânicos; todos os identificadores e referências são validados no servidor.
              </p>
              <div className="form-actions">
                <button className="button button-primary" disabled={saving || !draft.trim()} onClick={() => void saveRules()}>
                  {saving ? 'Salvando versão...' : 'Salvar como nova versão'}
                </button>
              </div>
            </div>
          ) : !isOwner ? (
            <p className="notice">As regras são somente leitura para participantes. O proprietário da campanha pode criar uma nova versão.</p>
          ) : (
            <p className="notice">Apenas o proprietário pode criar novas versões das regras desta campanha.</p>
          )}
        </>
      )}
    </section>
  );
}
