import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type CampaignCharacter, type CharacterTemplate } from '../lib/api';
import { CampaignCharacterStatusBadge } from './CampaignCharacterStatusBadge';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignCharactersSection({ campaignId }: { campaignId: string }) {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CampaignCharacter[]>([]);
  const [characterOffset, setCharacterOffset] = useState(0);
  const [characterTotal, setCharacterTotal] = useState(0);
  const [templates, setTemplates] = useState<CharacterTemplate[]>([]);
  const [templateOffset, setTemplateOffset] = useState(0);
  const [templateTotal, setTemplateTotal] = useState(0);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    setError('');
    void Promise.all([
      rpgApi.listCampaignCharacters(session.access_token, campaignId, { limit: 20, offset: characterOffset }),
      rpgApi.listCharacters(session.access_token, { limit: 50, offset: templateOffset })
    ])
      .then(([campaignPage, templatePage]) => {
        if (!active) return;
        setCharacters(campaignPage.items);
        setCharacterTotal(campaignPage.pagination.total);
        setTemplates(templatePage.items);
        setTemplateTotal(templatePage.pagination.total);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId, refresh, characterOffset, templateOffset]);

  async function addSelectedTemplate() {
    if (!session || !selectedTemplateId) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.createCampaignCharacter(session.access_token, campaignId, { templateId: selectedTemplateId });
      setSelectedTemplateId('');
      setCharacterOffset(Math.floor(characterTotal / 20) * 20);
      setRefresh((current) => current + 1);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="campaign-character-section">
      <div className="section-heading">
        <div><p className="eyebrow">FICHAS DESTA AVENTURA</p><h2>Personagens</h2></div>
        <span className="count-badge">{characterTotal}</span>
      </div>
      <p className="form-hint">Cada personagem listado é uma instância própria da campanha. Alterações aqui não modificam o modelo independente.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando personagens da campanha...</p> : characters.length === 0 ? (
        <div className="empty-state compact-empty">
          <h2>Nenhum personagem nesta campanha</h2>
          <p>Use um dos seus modelos ou crie uma ficha diretamente para esta campanha.</p>
        </div>
      ) : (
        <>
          <div className="rpg-card-grid">
            {characters.map((character) => (
              <article className="rpg-card" key={character.id}>
                <div className="card-title-row">
                  <h2>{character.name}</h2>
                  <CampaignCharacterStatusBadge status={character.status} />
                </div>
                <p className="card-meta">
                  {[character.race, character.characterClass, character.level === null ? null : `Nível ${character.level}`]
                    .filter(Boolean).join(' · ') || 'Ficha sem campos opcionais preenchidos'}
                </p>
                <Link className="card-link" to={`/campanhas/${campaignId}/personagens/${character.id}`}>Abrir ficha <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
          <div className="pagination">
            <button className="button button-secondary" disabled={characterOffset === 0} onClick={() => setCharacterOffset(Math.max(0, characterOffset - 20))}>Anterior</button>
            <span>{characterOffset + 1}–{Math.min(characterOffset + characters.length, characterTotal)} de {characterTotal}</span>
            <button className="button button-secondary" disabled={characterOffset + 20 >= characterTotal} onClick={() => setCharacterOffset(characterOffset + 20)}>Próxima</button>
          </div>
        </>
      )}
      {!loading && (
        <div className="campaign-character-actions">
          {templateTotal > 0 && (
            <div className="template-picker">
              <label htmlFor={`character-template-${campaignId}`}>Adicionar modelo existente</label>
              <select
                id={`character-template-${campaignId}`}
                value={selectedTemplateId}
                onChange={(event) => setSelectedTemplateId(event.target.value)}
              >
                <option value="">Selecione um personagem</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
              <button className="button button-secondary" disabled={!selectedTemplateId || saving} onClick={() => void addSelectedTemplate()}>
                {saving ? 'Adicionando...' : 'Usar modelo na campanha'}
              </button>
              {templateTotal > 50 && (
                <div className="pagination">
                  <button className="button button-secondary" disabled={templateOffset === 0} onClick={() => setTemplateOffset(Math.max(0, templateOffset - 50))}>Modelos anteriores</button>
                  <span>{templateOffset + 1}–{Math.min(templateOffset + templates.length, templateTotal)} de {templateTotal}</span>
                  <button className="button button-secondary" disabled={templateOffset + 50 >= templateTotal} onClick={() => setTemplateOffset(templateOffset + 50)}>Mais modelos</button>
                </div>
              )}
            </div>
          )}
          {templateTotal === 0 && (
            <p className="form-hint">Você ainda não tem modelos independentes. <Link to="/personagens/novo">Criar um modelo</Link> ou adicione uma ficha diretamente.</p>
          )}
          <Link className="button button-primary" to={`/campanhas/${campaignId}/personagens/novo`}>Criar ficha para esta campanha</Link>
        </div>
      )}
    </section>
  );
}
