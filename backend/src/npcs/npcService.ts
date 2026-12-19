import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ZodError } from 'zod';
import type { AiProvider } from '../ai/provider.js';
import { ApiError } from '../errors/ApiError.js';
import { npcDraftSchema, parseNpcDraft, parseNpcProposal } from './proposalSchema.js';
import type {
  NpcDetails,
  NpcDraft,
  NpcEvent,
  NpcInformationAudience,
  NpcInstance,
  NpcLocation,
  NpcMemory,
  NpcMotivation,
  NpcProposal,
  NpcRelation,
  NpcSceneContext,
  NpcSecretAiPolicy,
  NpcTemplate,
  NpcTemplateScope,
  NpcVisibility
} from './types.js';

export interface NpcWriteOptions {
  status?: string;
  visibility?: NpcVisibility;
  aiContextPolicy?: 'never' | 'at_scene';
  currentState?: Record<string, unknown>;
  location?: { regionId?: string | null; zoneId?: string | null; placeId?: string | null };
}

export interface CampaignNpcService {
  list(campaignId: string, userId: string): Promise<NpcInstance[]>;
  getDetails(campaignId: string, npcId: string, userId: string): Promise<NpcDetails>;
  listLocations(campaignId: string, userId: string): Promise<NpcLocation[]>;
  create(campaignId: string, userId: string, requestId: string, draft: NpcDraft, options?: NpcWriteOptions): Promise<{ npcId: string }>;
  createFromTemplate(
    campaignId: string,
    userId: string,
    requestId: string,
    templateId: string,
    version: number,
    options?: NpcWriteOptions & { name?: string }
  ): Promise<{ npcId: string }>;
  update(
    campaignId: string,
    userId: string,
    requestId: string,
    npcId: string,
    input: Partial<NpcDraft> & NpcWriteOptions & {
      mechanics?: Record<string, unknown>;
      currentState?: Record<string, unknown>;
    }
  ): Promise<{ npcId: string }>;
  setSecret(
    campaignId: string,
    userId: string,
    requestId: string,
    npcId: string,
    input: { content: string; aiPolicy: NpcSecretAiPolicy; disclosureGuidance: string | null }
  ): Promise<{ npcId: string }>;
  addMemory(
    campaignId: string,
    userId: string,
    requestId: string,
    npcId: string,
    input: { content: string; audience: NpcInformationAudience; zoneId: string | null }
  ): Promise<{ memoryId: string }>;
  setRelation(
    campaignId: string,
    userId: string,
    requestId: string,
    npcId: string,
    input: {
      targetType: 'character' | 'npc';
      targetCharacterId: string | null;
      targetNpcId: string | null;
      label: string;
      notes: string;
      audience: NpcInformationAudience;
    }
  ): Promise<{ relationId: string }>;
  addMotivation(
    campaignId: string,
    userId: string,
    requestId: string,
    npcId: string,
    input: { title: string; description: string; audience: NpcInformationAudience }
  ): Promise<{ motivationId: string }>;
  listProposals(campaignId: string, userId: string): Promise<NpcProposal[]>;
  generateProposal(
    campaignId: string,
    userId: string,
    requestId: string,
    intent: string,
    zoneId: string | null
  ): Promise<{ proposalId: string; status: 'pending'; draft: NpcDraft }>;
  approveProposal(
    campaignId: string,
    userId: string,
    requestId: string,
    proposalId: string,
    input: { draft?: NpcDraft; options?: NpcWriteOptions }
  ): Promise<{ npcId: string }>;
  rejectProposal(campaignId: string, userId: string, requestId: string, proposalId: string): Promise<void>;
  listTemplates(campaignId: string, userId: string): Promise<NpcTemplate[]>;
  createTemplate(
    userId: string,
    requestId: string,
    scope: NpcTemplateScope,
    campaignId: string | null,
    draft: NpcDraft
  ): Promise<{ templateId: string; version: number }>;
  saveTemplateVersion(
    userId: string,
    requestId: string,
    templateId: string,
    expectedVersion: number,
    draft: NpcDraft
  ): Promise<{ templateId: string; version: number }>;
  getNarrativeContext(
    campaignId: string,
    userId: string,
    characterId: string,
    zoneId: string,
    placeId: string | null
  ): Promise<NpcSceneContext>;
}

interface NpcRow {
  id: string;
  campaign_id: string;
  source_template_id: string | null;
  source_version: number | null;
  name: string;
  category: string;
  description: string;
  narrative_traits: unknown;
  status: string;
  visibility: NpcVisibility;
  ai_context_policy: NpcSecretAiPolicy;
  region_id: string | null;
  zone_id: string | null;
  place_id: string | null;
  created_at: string;
  updated_at: string;
}

interface NpcDraftRow {
  id: string;
  campaign_id: string;
  status: NpcProposal['status'];
  draft: unknown;
  created_at: string;
  npc_id: string | null;
}

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '42501') throw new ApiError(403, 'Somente o mestre da campanha pode alterar estes dados.');
  if (error.code === '23505') throw new ApiError(409, 'Já existe um registro equivalente ou a chave de operação foi reutilizada.');
  if (error.code === '23503') throw new ApiError(409, 'Uma referência não pertence a esta campanha.');
  if (error.code === '23502' || error.code === '23514') throw new ApiError(422, 'Os dados da operação de NPC são inválidos.');
  if (error.code === '40001') throw new ApiError(409, 'O registro mudou ou não está mais disponível.');
  if (error.code === 'P0002') throw new ApiError(404, 'NPC não encontrado.');
  if (error.code === '22023') throw new ApiError(422, 'Os dados da operação de NPC são inválidos.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function toNpc(row: NpcRow, names: { regionName?: string | null; zoneName?: string | null; placeName?: string | null } = {}): NpcInstance {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    sourceTemplateId: row.source_template_id,
    sourceVersion: row.source_version,
    name: row.name,
    category: row.category,
    description: row.description,
    narrativeTraits: stringArray(row.narrative_traits),
    status: row.status,
    visibility: row.visibility,
    location: {
      regionId: row.region_id,
      zoneId: row.zone_id,
      placeId: row.place_id,
      regionName: names.regionName ?? null,
      zoneName: names.zoneName ?? null,
      placeName: names.placeName ?? null
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function asAudience(value: unknown): NpcInformationAudience {
  return value === 'players' ? 'players' : 'gm_only';
}

function parseDraft(value: unknown): NpcDraft {
  try {
    return parseNpcDraft(value);
  } catch (error) {
    if (error instanceof ZodError) throw new ApiError(422, 'Os dados do NPC não passaram pela validação.');
    throw error;
  }
}

function mapMemory(row: Record<string, unknown>): NpcMemory {
  return {
    id: String(row.id),
    npcId: String(row.npc_id),
    content: String(row.content),
    audience: asAudience(row.audience),
    zoneId: typeof row.zone_id === 'string' ? row.zone_id : null,
    occurredAt: String(row.occurred_at)
  };
}

function mapRelation(row: Record<string, unknown>): NpcRelation {
  const targetType = row.target_type === 'npc' ? 'npc' : 'character';
  return {
    id: String(row.id),
    npcId: String(row.npc_id),
    targetType,
    targetId: String(targetType === 'npc' ? row.target_npc_id : row.target_character_id),
    label: String(row.label),
    notes: String(row.notes ?? ''),
    audience: asAudience(row.audience)
  };
}

function mapMotivation(row: Record<string, unknown>): NpcMotivation {
  return {
    id: String(row.id),
    npcId: String(row.npc_id),
    title: String(row.title),
    description: String(row.description),
    status: row.status === 'fulfilled' || row.status === 'abandoned' ? row.status : 'active',
    audience: asAudience(row.audience)
  };
}

function mapEvent(row: Record<string, unknown>): NpcEvent {
  return {
    id: String(row.id),
    npcId: String(row.npc_id),
    eventType: String(row.event_type),
    summary: String(row.summary),
    audience: asAudience(row.audience),
    zoneId: typeof row.zone_id === 'string' ? row.zone_id : null,
    occurredAt: String(row.occurred_at)
  };
}

export function createCampaignNpcService(
  client: SupabaseClient,
  writer: SupabaseClient,
  provider: AiProvider | null
): CampaignNpcService {
  async function getCampaignRole(campaignId: string, userId: string) {
    const { data, error } = await client.from('campaigns').select('owner_id').eq('id', campaignId).maybeSingle();
    if (error) throwDatabaseError(error, 'check campaign membership');
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    return { isOwner: data.owner_id === userId };
  }

  async function requireOwner(campaignId: string, userId: string) {
    const role = await getCampaignRole(campaignId, userId);
    if (!role.isOwner) throw new ApiError(403, 'Somente o mestre da campanha pode gerenciar NPCs.');
  }

  async function campaignCommand(
    campaignId: string,
    userId: string,
    requestId: string,
    command: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const { data, error } = await writer.rpc('apply_campaign_npc_command', {
      p_campaign_id: campaignId,
      p_actor_id: userId,
      p_request_id: requestId,
      p_command: command,
      p_payload: payload
    });
    if (error) throwDatabaseError(error, `campaign NPC ${command}`);
    return record(data);
  }

  async function templateCommand(
    userId: string,
    requestId: string,
    command: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const { data, error } = await writer.rpc('apply_npc_template_command', {
      p_actor_id: userId,
      p_request_id: requestId,
      p_command: command,
      p_payload: payload
    });
    if (error) throwDatabaseError(error, `NPC template ${command}`);
    return record(data);
  }

  async function fetchNpc(campaignId: string, npcId: string) {
    const { data, error } = await client.from('campaign_npcs')
      .select('id,campaign_id,source_template_id,source_version,name,category,description,narrative_traits,status,visibility,ai_context_policy,region_id,zone_id,place_id,created_at,updated_at')
      .eq('campaign_id', campaignId).eq('id', npcId).maybeSingle();
    if (error) throwDatabaseError(error, 'load NPC');
    if (!data) throw new ApiError(404, 'NPC não encontrado ou sem acesso.');
    return data as unknown as NpcRow;
  }

  async function locationNames(campaignId: string, rows: NpcRow[]) {
    const regionIds = [...new Set(rows.map((row) => row.region_id).filter((id): id is string => Boolean(id)))];
    const zoneIds = [...new Set(rows.map((row) => row.zone_id).filter((id): id is string => Boolean(id)))];
    const placeIds = [...new Set(rows.map((row) => row.place_id).filter((id): id is string => Boolean(id)))];
    const [regions, zones, places] = await Promise.all([
      regionIds.length ? client.from('campaign_exploration_regions').select('id,name').eq('campaign_id', campaignId).in('id', regionIds) : Promise.resolve({ data: [], error: null }),
      zoneIds.length ? client.from('campaign_exploration_zones').select('id,name').eq('campaign_id', campaignId).in('id', zoneIds) : Promise.resolve({ data: [], error: null }),
      placeIds.length ? client.from('campaign_exploration_places').select('id,name').eq('campaign_id', campaignId).in('id', placeIds) : Promise.resolve({ data: [], error: null })
    ]);
    if (regions.error) throwDatabaseError(regions.error, 'load NPC regions');
    if (zones.error) throwDatabaseError(zones.error, 'load NPC zones');
    if (places.error) throwDatabaseError(places.error, 'load NPC places');
    const regionMap = new Map((regions.data ?? []).map((row) => [row.id, row.name]));
    const zoneMap = new Map((zones.data ?? []).map((row) => [row.id, row.name]));
    const placeMap = new Map((places.data ?? []).map((row) => [row.id, row.name]));
    return rows.map((row) => toNpc(row, {
      regionName: row.region_id ? regionMap.get(row.region_id) ?? null : null,
      zoneName: row.zone_id ? zoneMap.get(row.zone_id) ?? null : null,
      placeName: row.place_id ? placeMap.get(row.place_id) ?? null : null
    }));
  }

  return {
    async list(campaignId, userId) {
      await getCampaignRole(campaignId, userId);
      const { data, error } = await client.from('campaign_npcs')
        .select('id,campaign_id,source_template_id,source_version,name,category,description,narrative_traits,status,visibility,region_id,zone_id,place_id,created_at,updated_at')
        .eq('campaign_id', campaignId).order('name', { ascending: true }).limit(200);
      if (error) throwDatabaseError(error, 'list campaign NPCs');
      return locationNames(campaignId, (data ?? []) as unknown as NpcRow[]);
    },

    async getDetails(campaignId, npcId, userId) {
      const role = await getCampaignRole(campaignId, userId);
      const npcRow = await fetchNpc(campaignId, npcId);
      const [memoryResult, relationResult, motivationResult, eventResult] = await Promise.all([
        client.from('campaign_npc_memories')
          .select('id,npc_id,content,audience,zone_id,occurred_at')
          .eq('campaign_id', campaignId).eq('npc_id', npcId).order('occurred_at', { ascending: false }).limit(50),
        client.from('campaign_npc_relations')
          .select('id,npc_id,target_type,target_character_id,target_npc_id,label,notes,audience')
          .eq('campaign_id', campaignId).eq('npc_id', npcId).order('created_at', { ascending: true }).limit(100),
        client.from('campaign_npc_motivations')
          .select('id,npc_id,title,description,status,audience')
          .eq('campaign_id', campaignId).eq('npc_id', npcId).order('created_at', { ascending: true }).limit(100),
        client.from('campaign_npc_events')
          .select('id,npc_id,event_type,summary,audience,zone_id,occurred_at')
          .eq('campaign_id', campaignId).eq('npc_id', npcId).order('occurred_at', { ascending: false }).limit(50)
      ]);
      for (const [result, operation] of [
        [memoryResult, 'load NPC memories'],
        [relationResult, 'load NPC relationships'],
        [motivationResult, 'load NPC motivations'],
        [eventResult, 'load NPC events']
      ] as const) {
        if (result.error) throwDatabaseError(result.error, operation);
      }

      let mechanics: Record<string, unknown> | null = null;
      let currentState: Record<string, unknown> | null = null;
      let secrets: NpcDetails['secrets'] = null;
      if (role.isOwner) {
        const [mechanicsResult, secretResult] = await Promise.all([
          writer.from('campaign_npc_mechanics').select('mechanical_data,current_state').eq('campaign_id', campaignId).eq('npc_id', npcId).maybeSingle(),
          writer.from('campaign_npc_secrets').select('secret_content,ai_policy,disclosure_guidance').eq('campaign_id', campaignId).eq('npc_id', npcId).maybeSingle()
        ]);
        if (mechanicsResult.error) throwDatabaseError(mechanicsResult.error, 'load NPC mechanics');
        if (secretResult.error) throwDatabaseError(secretResult.error, 'load NPC secrets');
        mechanics = mechanicsResult.data ? record(mechanicsResult.data.mechanical_data) : {};
        currentState = mechanicsResult.data ? record(mechanicsResult.data.current_state) : {};
        secrets = secretResult.data ? {
          content: secretResult.data.secret_content,
          aiPolicy: secretResult.data.ai_policy as NpcSecretAiPolicy,
          disclosureGuidance: secretResult.data.disclosure_guidance
        } : null;
      }
      const [npc] = await locationNames(campaignId, [npcRow]);
      return {
        npc,
        mechanics,
        currentState,
        aiContextPolicy: role.isOwner ? npcRow.ai_context_policy : null,
        secrets,
        memories: (memoryResult.data ?? []).map((row) => mapMemory(row as Record<string, unknown>)),
        relations: (relationResult.data ?? []).map((row) => mapRelation(row as Record<string, unknown>)),
        motivations: (motivationResult.data ?? []).map((row) => mapMotivation(row as Record<string, unknown>)),
        events: (eventResult.data ?? []).map((row) => mapEvent(row as Record<string, unknown>))
      };
    },

    async listLocations(campaignId, userId) {
      await getCampaignRole(campaignId, userId);
      const [regionResult, zoneResult, placeResult] = await Promise.all([
        client.from('campaign_exploration_regions').select('id,name').eq('campaign_id', campaignId).order('name'),
        client.from('campaign_exploration_zones').select('id,region_id,name').eq('campaign_id', campaignId).order('name'),
        client.from('campaign_exploration_places').select('id,zone_id,name').eq('campaign_id', campaignId).order('name')
      ]);
      if (regionResult.error) throwDatabaseError(regionResult.error, 'list NPC location regions');
      if (zoneResult.error) throwDatabaseError(zoneResult.error, 'list NPC location zones');
      if (placeResult.error) throwDatabaseError(placeResult.error, 'list NPC location places');
      const regionNames = new Map((regionResult.data ?? []).map((row) => [row.id, row.name]));
      const zoneNames = new Map((zoneResult.data ?? []).map((row) => [row.id, row.name]));
      const locations: NpcLocation[] = [];
      for (const region of regionResult.data ?? []) {
        locations.push({ regionId: region.id, zoneId: null, placeId: null, regionName: region.name, zoneName: null, placeName: null });
      }
      for (const zone of zoneResult.data ?? []) {
        locations.push({ regionId: zone.region_id, zoneId: zone.id, placeId: null, regionName: regionNames.get(zone.region_id) ?? null, zoneName: zone.name, placeName: null });
      }
      for (const place of placeResult.data ?? []) {
        const zone = (zoneResult.data ?? []).find((item) => item.id === place.zone_id);
        locations.push({
          regionId: zone?.region_id ?? null,
          zoneId: place.zone_id,
          placeId: place.id,
          regionName: zone ? regionNames.get(zone.region_id) ?? null : null,
          zoneName: zoneNames.get(place.zone_id) ?? null,
          placeName: place.name
        });
      }
      return locations;
    },

    async create(campaignId, userId, requestId, draftInput, options = {}) {
      await requireOwner(campaignId, userId);
      const draft = parseDraft(draftInput);
      const result = await campaignCommand(campaignId, userId, requestId, 'create_npc', {
        draft,
        status: options.status ?? 'active',
        visibility: options.visibility ?? 'gm_only',
        aiContextPolicy: options.aiContextPolicy ?? 'at_scene',
        currentState: options.currentState ?? {},
        location: options.location ?? {}
      });
      if (typeof result.npcId !== 'string') throw new Error('NPC creation returned no entity ID.');
      return { npcId: result.npcId };
    },

    async createFromTemplate(campaignId, userId, requestId, templateId, version, options = {}) {
      await requireOwner(campaignId, userId);
      const result = await campaignCommand(campaignId, userId, requestId, 'create_npc', {
        sourceTemplateId: templateId,
        sourceVersion: version,
        name: options.name,
        status: options.status ?? 'active',
        visibility: options.visibility ?? 'gm_only',
        aiContextPolicy: options.aiContextPolicy ?? 'at_scene',
        currentState: options.currentState ?? {},
        location: options.location ?? {}
      });
      if (typeof result.npcId !== 'string') throw new Error('NPC creation returned no entity ID.');
      return { npcId: result.npcId };
    },

    async update(campaignId, userId, requestId, npcId, input) {
      await requireOwner(campaignId, userId);
      const previous = await this.getDetails(campaignId, npcId, userId);
      const mergedDraft = parseDraft({
        name: input.name ?? previous.npc.name,
        category: input.category ?? previous.npc.category,
        description: input.description ?? previous.npc.description,
        narrativeTraits: input.narrativeTraits ?? previous.npc.narrativeTraits,
        mechanics: input.mechanics ?? previous.mechanics ?? {},
        motivations: input.motivations ?? previous.motivations.map(({ title, description }) => ({ title, description }))
      });
      const location = {
        regionId: input.location?.regionId !== undefined ? input.location.regionId : previous.npc.location.regionId,
        zoneId: input.location?.zoneId !== undefined ? input.location.zoneId : previous.npc.location.zoneId,
        placeId: input.location?.placeId !== undefined ? input.location.placeId : previous.npc.location.placeId
      };
      const result = await campaignCommand(campaignId, userId, requestId, 'update_npc', {
        npcId,
        name: mergedDraft.name,
        category: mergedDraft.category,
        description: mergedDraft.description,
        narrativeTraits: mergedDraft.narrativeTraits,
        mechanics: mergedDraft.mechanics,
        currentState: record(input.currentState ?? previous.currentState),
        status: input.status ?? previous.npc.status,
        visibility: input.visibility ?? previous.npc.visibility,
        aiContextPolicy: input.aiContextPolicy ?? previous.aiContextPolicy ?? 'at_scene',
        location: {
          regionId: location.regionId,
          zoneId: location.zoneId,
          placeId: location.placeId
        }
      });
      if (typeof result.npcId !== 'string') throw new Error('NPC update returned no entity ID.');
      return { npcId: result.npcId };
    },

    async setSecret(campaignId, userId, requestId, npcId, input) {
      await requireOwner(campaignId, userId);
      const result = await campaignCommand(campaignId, userId, requestId, 'set_secret', { npcId, ...input });
      if (typeof result.npcId !== 'string') throw new Error('NPC secret update returned no entity ID.');
      return { npcId: result.npcId };
    },

    async addMemory(campaignId, userId, requestId, npcId, input) {
      await requireOwner(campaignId, userId);
      const result = await campaignCommand(campaignId, userId, requestId, 'add_memory', { npcId, ...input });
      if (typeof result.memoryId !== 'string') throw new Error('NPC memory creation returned no ID.');
      return { memoryId: result.memoryId };
    },

    async setRelation(campaignId, userId, requestId, npcId, input) {
      await requireOwner(campaignId, userId);
      const result = await campaignCommand(campaignId, userId, requestId, 'set_relation', { npcId, ...input });
      if (typeof result.relationId !== 'string') throw new Error('NPC relationship update returned no ID.');
      return { relationId: result.relationId };
    },

    async addMotivation(campaignId, userId, requestId, npcId, input) {
      await requireOwner(campaignId, userId);
      const result = await campaignCommand(campaignId, userId, requestId, 'add_motivation', { npcId, ...input });
      if (typeof result.motivationId !== 'string') throw new Error('NPC motivation creation returned no ID.');
      return { motivationId: result.motivationId };
    },

    async listProposals(campaignId, userId) {
      await requireOwner(campaignId, userId);
      const { data, error } = await client.from('campaign_npc_proposals')
        .select('id,campaign_id,status,draft,created_at,npc_id')
        .eq('campaign_id', campaignId).order('created_at', { ascending: false }).limit(50);
      if (error) throwDatabaseError(error, 'list NPC proposals');
      return (data ?? []).map((row) => ({
        id: row.id,
        campaignId: row.campaign_id,
        status: row.status as NpcProposal['status'],
        draft: parseDraft(row.draft),
        createdAt: row.created_at,
        npcId: row.npc_id
      }));
    },

    async generateProposal(campaignId, userId, requestId, intent, zoneId) {
      await requireOwner(campaignId, userId);
      if (!provider) throw new ApiError(503, 'O Mestre IA ainda não está configurado.');
      let locationContext = 'Nenhuma zona foi indicada.';
      if (zoneId) {
        const { data: zone, error } = await client.from('campaign_exploration_zones')
          .select('id,name,description,region_id').eq('campaign_id', campaignId).eq('id', zoneId).maybeSingle();
        if (error) throwDatabaseError(error, 'load NPC proposal location');
        if (!zone) throw new ApiError(404, 'Zona não encontrada nesta campanha.');
        locationContext = `${zone.name}: ${zone.description}`;
      }
      const { data: existing, error: existingError } = await writer.from('campaign_npcs')
        .select('name,category,description').eq('campaign_id', campaignId).limit(100);
      if (existingError) throwDatabaseError(existingError, 'load NPC proposal comparison');
      let raw: string;
      try {
        raw = provider.generateJson
          ? await provider.generateJson([
            {
              role: 'system',
              content: [
                'Proponha uma única entidade NPC/ criatura em JSON válido, sem markdown.',
                'Formato obrigatório: {"npc":{"name":"...","category":"...","description":"...","narrativeTraits":["..."],"mechanics":{},"motivations":[{"title":"...","description":"..."}]}}.',
                'Não inclua IDs, localização, permissões, visibilidade, status, HP, ataque, defesa, dano, iniciativa ou fórmulas.',
                'Dados mecânicos são apenas campos descritivos configuráveis, sem cálculos ou fórmulas.',
                'Não altere entidades existentes; proponha uma ideia compatível com a campanha.'
              ].join(' ')
            },
            {
              role: 'user',
              content: `Intenção do mestre: ${intent}\nLocal de referência: ${locationContext}\nNPCs existentes: ${JSON.stringify(existing ?? [])}`
            }
          ])
          : await provider.generate([
            {
              role: 'system',
              content: 'Retorne somente JSON no formato {"npc":{"name":"...","category":"...","description":"...","narrativeTraits":[],"mechanics":{},"motivations":[]}}. Não inclua IDs, localização, permissões, status, fórmulas nem cálculos.'
            },
            { role: 'user', content: `${intent}\nLocal: ${locationContext}` }
          ]);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(502, 'O provedor de IA falhou ao propor um NPC.');
      }
      let proposalValue: unknown;
      try {
        proposalValue = JSON.parse(raw);
      } catch {
        throw new ApiError(502, 'O provedor de IA retornou uma proposta que não é JSON válido.');
      }
      let draft: NpcDraft;
      try {
        draft = parseNpcProposal(proposalValue);
      } catch (error) {
        if (error instanceof ZodError) throw new ApiError(502, 'A proposta do Mestre IA não passou pela validação.');
        throw error;
      }
      const normalizedName = draft.name.trim().toLocaleLowerCase();
      if ((existing ?? []).some((row) => row.name.trim().toLocaleLowerCase() === normalizedName)) {
        throw new ApiError(409, 'Já existe uma entidade com esse nome nesta campanha.');
      }
      const result = await campaignCommand(campaignId, userId, requestId, 'create_proposal', { draft });
      if (typeof result.proposalId !== 'string') throw new Error('NPC proposal creation returned no ID.');
      return { proposalId: result.proposalId, status: 'pending', draft };
    },

    async approveProposal(campaignId, userId, requestId, proposalId, input) {
      await requireOwner(campaignId, userId);
      const draft = input.draft ? parseDraft(input.draft) : undefined;
      const options = input.options ?? {};
      const result = await campaignCommand(campaignId, userId, requestId, 'approve_proposal', {
        proposalId,
        ...(draft ? { draft } : {}),
        status: options.status ?? 'active',
        visibility: options.visibility ?? 'gm_only',
        aiContextPolicy: options.aiContextPolicy ?? 'at_scene',
        currentState: options.currentState ?? {},
        location: options.location ?? {}
      });
      if (typeof result.npcId !== 'string') throw new Error('NPC approval returned no entity ID.');
      return { npcId: result.npcId };
    },

    async rejectProposal(campaignId, userId, requestId, proposalId) {
      await requireOwner(campaignId, userId);
      await campaignCommand(campaignId, userId, requestId, 'reject_proposal', { proposalId });
    },

    async listTemplates(campaignId, userId) {
      await getCampaignRole(campaignId, userId);
      const { data, error } = await client.from('npc_templates')
        .select('id,owner_id,campaign_id,scope,current_version,created_at,updated_at')
        .or(`owner_id.eq.${userId},scope.eq.public,and(scope.eq.campaign,campaign_id.eq.${campaignId})`)
        .order('updated_at', { ascending: false }).limit(100);
      if (error) throwDatabaseError(error, 'list NPC templates');
      const templates = data ?? [];
      if (templates.length === 0) return [];
      const { data: versions, error: versionsError } = await client.from('npc_template_versions')
        .select('template_id,version,version_data')
        .in('template_id', templates.map((row) => row.id));
      if (versionsError) throwDatabaseError(versionsError, 'load NPC template versions');
      const byVersion = new Map((versions ?? []).map((row) => [`${row.template_id}:${row.version}`, row.version_data]));
      return templates.map((row) => ({
        id: row.id,
        ownerId: row.owner_id,
        campaignId: row.campaign_id,
        scope: row.scope as NpcTemplateScope,
        currentVersion: row.current_version,
        currentDraft: parseDraft(byVersion.get(`${row.id}:${row.current_version}`)),
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }));
    },

    async createTemplate(userId, requestId, scope, campaignId, draftInput) {
      const draft = parseDraft(draftInput);
      if (scope === 'campaign') {
        if (!campaignId) throw new ApiError(422, 'Informe a campanha do template.');
        await requireOwner(campaignId, userId);
      }
      const result = await templateCommand(userId, requestId, 'create_template', {
        scope,
        campaignId,
        draft
      });
      if (typeof result.templateId !== 'string' || typeof result.version !== 'number') {
        throw new Error('NPC template creation returned an incompatible result.');
      }
      return { templateId: result.templateId, version: result.version };
    },

    async saveTemplateVersion(userId, requestId, templateId, expectedVersion, draftInput) {
      const draft = parseDraft(draftInput);
      const result = await templateCommand(userId, requestId, 'save_template_version', {
        templateId,
        expectedVersion,
        draft
      });
      if (typeof result.templateId !== 'string' || typeof result.version !== 'number') {
        throw new Error('NPC template version creation returned an incompatible result.');
      }
      return { templateId: result.templateId, version: result.version };
    },

    async getNarrativeContext(campaignId, userId, characterId, zoneId, placeId): Promise<NpcSceneContext> {
      const role = await getCampaignRole(campaignId, userId);
      const { data: npcRows, error: npcError } = await writer.from('campaign_npcs')
        .select('id,name,category,description,narrative_traits,status,place_id')
        .eq('campaign_id', campaignId).eq('zone_id', zoneId).eq('ai_context_policy', 'at_scene')
        .order('name', { ascending: true }).limit(8);
      if (npcError) throwDatabaseError(npcError, 'load NPC scene context');
      const sceneRows = (npcRows ?? []).filter((row) => row.place_id === null || row.place_id === placeId);
      if (sceneRows.length === 0) return { npcs: [] };
      const npcIds = sceneRows.map((row) => row.id);
      const [memoryResult, motivationResult, relationResult, secretResult] = await Promise.all([
        writer.from('campaign_npc_memories')
          .select('npc_id,content,audience,zone_id,occurred_at')
          .eq('campaign_id', campaignId).in('npc_id', npcIds)
          .in('audience', role.isOwner ? ['players', 'gm_only'] : ['players'])
          .or(`zone_id.is.null,zone_id.eq.${zoneId}`)
          .order('occurred_at', { ascending: false }).limit(40),
        writer.from('campaign_npc_motivations')
          .select('npc_id,title,description,audience')
          .eq('campaign_id', campaignId).in('npc_id', npcIds)
          .in('audience', role.isOwner ? ['players', 'gm_only'] : ['players']).limit(40),
        writer.from('campaign_npc_relations')
          .select('npc_id,label,notes,audience')
          .eq('campaign_id', campaignId).in('npc_id', npcIds)
          .eq('target_type', 'character').eq('target_character_id', characterId)
          .in('audience', role.isOwner ? ['players', 'gm_only'] : ['players']).limit(20),
        writer.from('campaign_npc_secrets')
          .select('npc_id,secret_content,disclosure_guidance')
          .eq('campaign_id', campaignId).in('npc_id', npcIds).eq('ai_policy', 'at_scene')
      ]);
      for (const [result, operation] of [
        [memoryResult, 'load NPC scene memories'],
        [motivationResult, 'load NPC scene motivations'],
        [relationResult, 'load NPC scene relationships'],
        [secretResult, 'load authorized NPC scene secrets']
      ] as const) {
        if (result.error) throwDatabaseError(result.error, operation);
      }
      const memoriesByNpc = new Map<string, string[]>();
      for (const memory of memoryResult.data ?? []) {
        const values = memoriesByNpc.get(memory.npc_id) ?? [];
        if (values.length < 5) values.push(memory.content);
        memoriesByNpc.set(memory.npc_id, values);
      }
      return {
        npcs: sceneRows.map((row) => ({
          name: row.name,
          category: row.category,
          description: row.description,
          narrativeTraits: stringArray(row.narrative_traits),
          status: row.status,
          memories: memoriesByNpc.get(row.id) ?? [],
          motivations: (motivationResult.data ?? [])
            .filter((item) => item.npc_id === row.id)
            .slice(0, 5)
            .map((item) => ({ title: item.title, description: item.description })),
          relationship: (relationResult.data ?? [])
            .filter((item) => item.npc_id === row.id)
            .map((item) => ({ label: item.label, notes: item.notes }))[0] ?? null,
          secretGuidance: (secretResult.data ?? [])
            .filter((item) => item.npc_id === row.id)
            .map((item) => ({
              content: item.secret_content,
              disclosureGuidance: item.disclosure_guidance
            }))
        }))
      };
    }
  };
}
