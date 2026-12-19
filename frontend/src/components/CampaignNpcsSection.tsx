import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import {
  rpgApi,
  type CampaignNpc,
  type CampaignNpcDetails,
  type CampaignNpcProposal,
  type NpcDraft,
  type NpcLocation,
  type NpcTemplate
} from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

function parseMechanics(value: string): NpcDraft['mechanics'] {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Os dados mecânicos precisam ser um objeto JSON.');
  }
  const entries = Object.entries(parsed);
  if (entries.some(([, item]) =>
    item !== null && typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean'
  )) {
    throw new Error('Os campos mecânicos devem usar valores simples: texto, número, booleano ou null.');
  }
  return Object.fromEntries(entries) as NpcDraft['mechanics'];
}

function parseState(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('O estado atual precisa ser um objeto JSON.');
  }
  return parsed as Record<string, unknown>;
}

function makeDraft(name: string, category: string, description: string, traits: string, mechanics: string, motivations: string): NpcDraft {
  return {
    name: name.trim(),
    category: category.trim(),
    description: description.trim(),
    narrativeTraits: traits.split('\n').map((item) => item.trim()).filter(Boolean),
    mechanics: parseMechanics(mechanics),
    motivations: motivations.split('\n')
      .map((item) => item.split('|').map((part) => part.trim()))
      .filter((parts) => parts[0] && parts[1])
      .map(([title, detail]) => ({ title, description: detail }))
  };
}

function locationKey(location: NpcLocation) {
  if (location.placeId) return `place:${location.placeId}`;
  if (location.zoneId) return `zone:${location.zoneId}`;
  if (location.regionId) return `region:${location.regionId}`;
  return '';
}

function locationValue(location: NpcLocation | undefined) {
  return {
    regionId: location?.regionId ?? null,
    zoneId: location?.zoneId ?? null,
    placeId: location?.placeId ?? null
  };
}

function locationLabel(location: NpcLocation) {
  return [location.regionName, location.zoneName, location.placeName].filter(Boolean).join(' · ');
}

export function CampaignNpcsSection({ campaignId, ownerId }: { campaignId: string; ownerId: string }) {
  const { session } = useAuth();
  const isOwner = session?.user.id === ownerId;
  const [npcs, setNpcs] = useState<CampaignNpc[]>([]);
  const [locations, setLocations] = useState<NpcLocation[]>([]);
  const [proposals, setProposals] = useState<CampaignNpcProposal[]>([]);
  const [templates, setTemplates] = useState<NpcTemplate[]>([]);
  const [details, setDetails] = useState<CampaignNpcDetails | null>(null);
  const [selectedLocation, setSelectedLocation] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateNpcName, setTemplateNpcName] = useState('');
  const [templateScope, setTemplateScope] = useState<'private' | 'campaign' | 'public'>('campaign');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('npc');
  const [description, setDescription] = useState('');
  const [traits, setTraits] = useState('');
  const [mechanics, setMechanics] = useState('{}');
  const [currentState, setCurrentState] = useState('{}');
  const [motivations, setMotivations] = useState('');
  const [status, setStatus] = useState('active');
  const [visibility, setVisibility] = useState<'gm_only' | 'campaign'>('gm_only');
  const [aiContextPolicy, setAiContextPolicy] = useState<'never' | 'at_scene'>('at_scene');
  const [proposalIntent, setProposalIntent] = useState('');
  const [proposalEdits, setProposalEdits] = useState<Record<string, string>>({});
  const [secretContent, setSecretContent] = useState('');
  const [secretGuidance, setSecretGuidance] = useState('');
  const [secretAiPolicy, setSecretAiPolicy] = useState<'never' | 'at_scene'>('never');
  const [memoryContent, setMemoryContent] = useState('');
  const [memoryAudience, setMemoryAudience] = useState<'gm_only' | 'players'>('gm_only');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const chosenLocation = useMemo(
    () => locations.find((location) => locationKey(location) === selectedLocation),
    [locations, selectedLocation]
  );
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);

  function fillFromDetails(next: CampaignNpcDetails) {
    setDetails(next);
    setName(next.npc.name);
    setCategory(next.npc.category);
    setDescription(next.npc.description);
    setTraits(next.npc.narrativeTraits.join('\n'));
    setMechanics(JSON.stringify(next.mechanics ?? {}, null, 2));
    setCurrentState(JSON.stringify(next.currentState ?? {}, null, 2));
    setMotivations(next.motivations.map((item) => `${item.title} | ${item.description}`).join('\n'));
    setStatus(next.npc.status);
    setVisibility(next.npc.visibility);
    setAiContextPolicy(next.aiContextPolicy ?? 'at_scene');
    setSelectedLocation(locationKey(next.npc.location));
    setSecretContent(next.secrets?.content ?? '');
    setSecretGuidance(next.secrets?.disclosureGuidance ?? '');
    setSecretAiPolicy(next.secrets?.aiPolicy ?? 'never');
  }

  async function load(selectedNpcId = details?.npc.id) {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      const [npcResult, locationResult, templateResult, proposalResult] = await Promise.all([
        rpgApi.listCampaignNpcs(session.access_token, campaignId),
        rpgApi.getCampaignNpcLocations(session.access_token, campaignId),
        isOwner ? rpgApi.listCampaignNpcTemplates(session.access_token, campaignId) : Promise.resolve({ items: [] }),
        isOwner ? rpgApi.listCampaignNpcProposals(session.access_token, campaignId) : Promise.resolve({ items: [] })
      ]);
      setNpcs(npcResult.items);
      setLocations(locationResult.items);
      setTemplates(templateResult.items);
      setProposals(proposalResult.items);
      const nextId = selectedNpcId && npcResult.items.some((npc) => npc.id === selectedNpcId)
        ? selectedNpcId
        : npcResult.items[0]?.id;
      if (nextId) {
        const detailResult = await rpgApi.getCampaignNpc(session.access_token, campaignId, nextId);
        fillFromDetails(detailResult.details);
      } else {
        setDetails(null);
      }
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session) void load();
  }, [session, campaignId, isOwner]);

  async function selectNpc(npc: CampaignNpc) {
    if (!session) return;
    setError('');
    try {
      const { details: next } = await rpgApi.getCampaignNpc(session.access_token, campaignId, npc.id);
      setSelectedTemplateId('');
      fillFromDetails(next);
    } catch (reason) {
      setError(messageFrom(reason));
    }
  }

  async function saveNpc(event: FormEvent) {
    event.preventDefault();
    if (!session || !isOwner) return;
    setSaving(true);
    setError('');
    try {
      const draft = makeDraft(name, category, description, traits, mechanics, motivations);
      const location = locationValue(chosenLocation);
      if (details) {
        await rpgApi.updateCampaignNpc(session.access_token, campaignId, details.npc.id, {
          requestId: crypto.randomUUID(),
          ...draft,
          currentState: parseState(currentState),
          status,
          visibility,
          aiContextPolicy,
          location
        });
      } else {
        await rpgApi.createCampaignNpc(session.access_token, campaignId, {
          requestId: crypto.randomUUID(),
          draft,
          currentState: parseState(currentState),
          status,
          visibility,
          aiContextPolicy,
          location
        });
      }
      await load(details?.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function saveTemplate() {
    if (!session || !isOwner) return;
    setSaving(true);
    setError('');
    try {
      const draft = makeDraft(name, category, description, traits, mechanics, motivations);
      if (selectedTemplate) {
        await rpgApi.saveCampaignNpcTemplateVersion(session.access_token, campaignId, selectedTemplate.id, {
          requestId: crypto.randomUUID(),
          expectedVersion: selectedTemplate.currentVersion,
          draft
        });
      } else {
        await rpgApi.createCampaignNpcTemplate(session.access_token, campaignId, {
          requestId: crypto.randomUUID(),
          scope: templateScope,
          draft
        });
      }
      await load(details?.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function createFromTemplate() {
    if (!session || !isOwner || !selectedTemplate) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.createCampaignNpcFromTemplate(session.access_token, campaignId, {
        requestId: crypto.randomUUID(),
        templateId: selectedTemplate.id,
        version: selectedTemplate.currentVersion,
        name: templateNpcName.trim() || undefined,
        status,
        visibility,
        aiContextPolicy,
        currentState: parseState(currentState),
        location: locationValue(chosenLocation)
      });
      await load();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function generateProposal(event: FormEvent) {
    event.preventDefault();
    if (!session || !isOwner || !proposalIntent.trim()) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.generateCampaignNpcProposal(session.access_token, campaignId, {
        requestId: crypto.randomUUID(),
        intent: proposalIntent.trim(),
        zoneId: chosenLocation?.zoneId ?? null
      });
      setProposalIntent('');
      await load(details?.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function approveProposal(proposal: CampaignNpcProposal) {
    if (!session || !isOwner) return;
    setSaving(true);
    setError('');
    try {
      const edited = proposalEdits[proposal.id];
      const draft = edited ? JSON.parse(edited) as NpcDraft : undefined;
      await rpgApi.approveCampaignNpcProposal(session.access_token, campaignId, proposal.id, {
        requestId: crypto.randomUUID(),
        draft,
        status,
        visibility,
        aiContextPolicy,
        currentState: parseState(currentState),
        location: locationValue(chosenLocation)
      });
      await load();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function rejectProposal(proposalId: string) {
    if (!session || !isOwner) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.rejectCampaignNpcProposal(session.access_token, campaignId, proposalId, crypto.randomUUID());
      await load(details?.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function saveSecret(event: FormEvent) {
    event.preventDefault();
    if (!session || !isOwner || !details) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.setCampaignNpcSecret(session.access_token, campaignId, details.npc.id, {
        requestId: crypto.randomUUID(),
        content: secretContent,
        aiPolicy: secretAiPolicy,
        disclosureGuidance: secretGuidance.trim() || null
      });
      await load(details.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function saveMemory(event: FormEvent) {
    event.preventDefault();
    if (!session || !isOwner || !details || !memoryContent.trim()) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.addCampaignNpcMemory(session.access_token, campaignId, details.npc.id, {
        requestId: crypto.randomUUID(),
        content: memoryContent.trim(),
        audience: memoryAudience,
        zoneId: chosenLocation?.zoneId ?? null
      });
      setMemoryContent('');
      await load(details.npc.id);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  function startBlankNpc() {
    setDetails(null);
    setSelectedTemplateId('');
    setTemplateNpcName('');
    setName('');
    setCategory('npc');
    setDescription('');
    setTraits('');
    setMechanics('{}');
    setCurrentState('{}');
    setMotivations('');
    setStatus('active');
    setVisibility('gm_only');
    setAiContextPolicy('at_scene');
    setSelectedLocation('');
  }

  function selectTemplate(id: string) {
    setSelectedTemplateId(id);
    setTemplateNpcName('');
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    setDetails(null);
    setName(template.currentDraft.name);
    setCategory(template.currentDraft.category);
    setDescription(template.currentDraft.description);
    setTraits(template.currentDraft.narrativeTraits.join('\n'));
    setMechanics(JSON.stringify(template.currentDraft.mechanics, null, 2));
    setCurrentState('{}');
    setMotivations(template.currentDraft.motivations.map((item) => `${item.title} | ${item.description}`).join('\n'));
  }

  return (
    <section className="campaign-npc-section">
      <div className="section-heading">
        <div><p className="eyebrow">ENTIDADES DA CAMPANHA</p><h2>NPCs e criaturas</h2></div>
        <span className="count-badge">{npcs.length}</span>
      </div>
      <p className="form-hint">Instâncias persistidas por campanha. Modelos são versionados; alterações futuras não mudam as entidades já criadas.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando NPCs...</p> : (
        <div className="npc-layout">
          <div className="npc-list">
            {npcs.length === 0
              ? <div className="empty-state compact-empty"><h2>Nenhuma entidade conhecida</h2><p>O mestre pode criar uma entidade única ou propor uma usando o Mestre IA.</p></div>
              : npcs.map((npc) => (
                <button className={`npc-list-item${details?.npc.id === npc.id ? ' is-selected' : ''}`} key={npc.id} onClick={() => void selectNpc(npc)}>
                  <strong>{npc.name}</strong>
                  <span>{npc.category} · {npc.status}</span>
                  <small>{locationLabel(npc.location) || 'Localização não definida'}</small>
                </button>
              ))}
            {isOwner && <button className="button button-secondary" onClick={startBlankNpc}>Criar entidade única</button>}
          </div>

          {isOwner && (
            <div className="npc-manager">
              <form className="rpg-form npc-form" onSubmit={(event) => void saveNpc(event)}>
                <h3>{details ? `Editar ${details.npc.name}` : 'Nova entidade'}</h3>
                <label>Nome<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} /></label>
                <label>Categoria<input value={category} onChange={(event) => setCategory(event.target.value)} required maxLength={60} placeholder="npc, criatura, monstro..." /></label>
                <label>Descrição<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={3000} /></label>
                <label>Características narrativas<textarea value={traits} onChange={(event) => setTraits(event.target.value)} rows={3} placeholder="Uma característica por linha" /></label>
                <label>Dados mecânicos configuráveis<textarea value={mechanics} onChange={(event) => setMechanics(event.target.value)} rows={3} spellCheck={false} /></label>
                <label>Estado mecânico atual<textarea value={currentState} onChange={(event) => setCurrentState(event.target.value)} rows={3} spellCheck={false} /></label>
                <label>Motivações<textarea value={motivations} onChange={(event) => setMotivations(event.target.value)} rows={2} placeholder="Título | descrição, uma por linha" /></label>
                <label>Situação<input value={status} onChange={(event) => setStatus(event.target.value)} maxLength={80} /></label>
                <label>Visibilidade
                  <select value={visibility} onChange={(event) => setVisibility(event.target.value as 'gm_only' | 'campaign')}>
                    <option value="gm_only">Somente mestre</option>
                    <option value="campaign">Visível à campanha</option>
                  </select>
                </label>
                <label>Contexto automático da IA
                  <select value={aiContextPolicy} onChange={(event) => setAiContextPolicy(event.target.value as 'never' | 'at_scene')}>
                    <option value="at_scene">Incluir quando estiver na cena</option>
                    <option value="never">Não incluir automaticamente</option>
                  </select>
                </label>
                <label>Localização
                  <select value={selectedLocation} onChange={(event) => setSelectedLocation(event.target.value)}>
                    <option value="">Sem localização</option>
                    {locations.map((location) => (
                      <option key={locationKey(location)} value={locationKey(location)}>{locationLabel(location)}</option>
                    ))}
                  </select>
                </label>
                <div className="form-actions">
                  <button className="button button-primary" disabled={saving}>{saving ? 'Salvando...' : details ? 'Salvar alterações' : 'Criar NPC'}</button>
                </div>
              </form>

              <form className="rpg-form npc-form" onSubmit={(event) => void generateProposal(event)}>
                <h3>Proposta do Mestre IA</h3>
                <p className="form-hint">A IA sugere somente dados narrativos e campos mecânicos descritivos. A proposta não cria a entidade até aprovação do mestre.</p>
                <label>Intenção<textarea value={proposalIntent} onChange={(event) => setProposalIntent(event.target.value)} required maxLength={4000} rows={3} placeholder="Descreva o papel da entidade na cena..." /></label>
                <button className="button button-secondary" disabled={saving || !proposalIntent.trim()}>{saving ? 'Gerando...' : 'Gerar proposta'}</button>
              </form>

              <div className="rpg-form npc-form">
                <h3>Modelos e versões</h3>
                <label>Modelo
                  <select value={selectedTemplateId} onChange={(event) => selectTemplate(event.target.value)}>
                    <option value="">Selecione um modelo</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>{template.currentDraft.name} · v{template.currentVersion} · {template.scope}</option>
                    ))}
                  </select>
                </label>
                <label>Escopo de novo modelo
                  <select value={templateScope} onChange={(event) => setTemplateScope(event.target.value as typeof templateScope)}>
                    <option value="campaign">Campanha</option>
                    <option value="private">Privado</option>
                    <option value="public">Público</option>
                  </select>
                </label>
                {selectedTemplate && (
                  <label>Nome da nova instância (opcional)
                    <input value={templateNpcName} onChange={(event) => setTemplateNpcName(event.target.value)} maxLength={120} />
                  </label>
                )}
                <div className="form-actions">
                  <button type="button" className="button button-secondary" disabled={saving} onClick={() => void saveTemplate()}>
                    {selectedTemplate ? `Salvar versão seguinte` : 'Salvar rascunho como modelo'}
                  </button>
                  {selectedTemplate && (
                    <button type="button" className="button button-secondary" disabled={saving} onClick={() => void createFromTemplate()}>
                      Criar instância do modelo
                    </button>
                  )}
                </div>
              </div>

              {proposals.some((proposal) => proposal.status === 'pending') && (
                <div className="npc-proposals">
                  <h3>Propostas aguardando decisão</h3>
                  {proposals.filter((proposal) => proposal.status === 'pending').map((proposal) => (
                    <article className="rpg-card" key={proposal.id}>
                      <strong>{proposal.draft.name}</strong>
                      <p>{proposal.draft.category} · {proposal.draft.description}</p>
                      <label>Editar proposta antes de aprovar
                        <textarea
                          value={proposalEdits[proposal.id] ?? JSON.stringify(proposal.draft, null, 2)}
                          onChange={(event) => setProposalEdits((current) => ({ ...current, [proposal.id]: event.target.value }))}
                          rows={8}
                          spellCheck={false}
                        />
                      </label>
                      <div className="form-actions">
                        <button className="button button-primary" disabled={saving} onClick={() => void approveProposal(proposal)}>Aprovar e criar</button>
                        <button className="button button-danger" disabled={saving} onClick={() => void rejectProposal(proposal.id)}>Rejeitar</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {details && (
            <article className="rpg-card npc-details">
              <div className="card-title-row"><h3>{details.npc.name}</h3><span className="status-badge">{details.npc.status}</span></div>
              <p className="card-meta">{details.npc.category} · {locationLabel(details.npc.location) || 'Localização não definida'}</p>
              <p>{details.npc.description || 'Sem descrição.'}</p>
              {details.npc.narrativeTraits.length > 0 && <p><strong>Características:</strong> {details.npc.narrativeTraits.join(' · ')}</p>}
              {details.mechanics && <p><strong>Dados mecânicos (privados):</strong> <code>{JSON.stringify(details.mechanics)}</code></p>}
              {details.currentState && <p><strong>Estado atual (privado):</strong> <code>{JSON.stringify(details.currentState)}</code></p>}
              {details.secrets?.content && <p><strong>Segredo (privado):</strong> {details.secrets.content}</p>}
              {details.relations.length > 0 && <div><h4>Relações</h4>{details.relations.map((relation) => <p key={relation.id}>{relation.label}: {relation.notes || 'sem observações'}</p>)}</div>}
              {details.motivations.length > 0 && <div><h4>Objetivos e motivações</h4>{details.motivations.map((item) => <p key={item.id}><strong>{item.title}:</strong> {item.description} · {item.status}</p>)}</div>}
              {details.memories.length > 0 && <div><h4>Memórias</h4>{details.memories.map((item) => <p key={item.id}>{item.content}</p>)}</div>}
              {details.events.length > 0 && <div><h4>Histórico</h4>{details.events.map((item) => <p key={item.id}>{item.summary}</p>)}</div>}
              {isOwner && (
                <>
                  <form className="npc-inline-form" onSubmit={(event) => void saveSecret(event)}>
                    <h4>Informação privada</h4>
                    <label>Segredo<textarea value={secretContent} onChange={(event) => setSecretContent(event.target.value)} rows={3} maxLength={10000} /></label>
                    <label>Uso pela IA
                      <select value={secretAiPolicy} onChange={(event) => setSecretAiPolicy(event.target.value as 'never' | 'at_scene')}>
                        <option value="never">Nunca enviar à IA</option>
                        <option value="at_scene">Enviar à IA somente nesta cena</option>
                      </select>
                    </label>
                    <label>Orientação para divulgação<textarea value={secretGuidance} onChange={(event) => setSecretGuidance(event.target.value)} rows={2} maxLength={2000} /></label>
                    <button className="button button-secondary" disabled={saving}>Salvar informação privada</button>
                  </form>
                  <form className="npc-inline-form" onSubmit={(event) => void saveMemory(event)}>
                    <h4>Registrar memória</h4>
                    <label>Memória<textarea value={memoryContent} onChange={(event) => setMemoryContent(event.target.value)} rows={2} maxLength={3000} required /></label>
                    <label>Visibilidade
                      <select value={memoryAudience} onChange={(event) => setMemoryAudience(event.target.value as 'gm_only' | 'players')}>
                        <option value="gm_only">Somente mestre</option>
                        <option value="players">Conhecida pelos jogadores</option>
                      </select>
                    </label>
                    <button className="button button-secondary" disabled={saving}>Adicionar memória</button>
                  </form>
                </>
              )}
            </article>
          )}
        </div>
      )}
    </section>
  );
}
