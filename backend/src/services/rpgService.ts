import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { resolveRulesAdapter } from '../engine/rules/adapterRegistry.js';
import { ownRpgSystemSlug } from '../engine/rules/ownRpgRules.js';
import { RulesValidationError, type RuleCheckOptions } from '../engine/types.js';

export interface Pagination {
  limit: number;
  offset: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination & { total: number };
}

export interface WorldInput {
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
}

export type WorldPatch = Partial<WorldInput>;

export interface WorldRecord extends WorldInput {
  id: string;
  createdAt: string;
  updatedAt: string;
  campaignCount: number;
}

export interface CampaignInput {
  worldId: string;
  name: string;
  description: string | null;
  gameSystemId: string;
  rulesetVersionId: string;
  openingScene: string | null;
  narrativeStyle: string;
  difficulty: 'easy' | 'normal' | 'hard' | 'deadly';
  language: string;
}

export type CampaignStatus = 'preparation' | 'active' | 'paused' | 'completed';
export type CampaignPatch = Partial<Omit<CampaignInput, 'worldId'>> & {
  status?: CampaignStatus;
};

export interface CampaignRecord extends Omit<CampaignInput, 'worldId' | 'gameSystemId' | 'rulesetVersionId'> {
  id: string;
  ownerId: string;
  worldId: string;
  worldName: string | null;
  gameSystemId: string;
  gameSystemName: string | null;
  gameSystemSlug: string | null;
  rulesetVersionId: string;
  rulesetVersion: string | null;
  status: CampaignStatus;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GameSystemRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface RulesetRecord {
  id: string;
  versionKey: string;
  adapterId: string | null;
  options: RuleCheckOptions | null;
}

export interface WorldDetails {
  world: WorldRecord;
  campaigns: CampaignRecord[];
}

export interface RpgService {
  listWorlds(pagination: Pagination): Promise<Page<WorldRecord>>;
  getWorld(id: string): Promise<WorldDetails | null>;
  createWorld(ownerId: string, input: WorldInput): Promise<WorldRecord>;
  updateWorld(id: string, input: WorldPatch): Promise<WorldRecord | null>;
  deleteWorld(id: string): Promise<'deleted' | 'not_found' | 'has_campaigns'>;
  listCampaigns(pagination: Pagination, worldId?: string): Promise<Page<CampaignRecord>>;
  getCampaign(id: string): Promise<CampaignRecord | null>;
  createCampaign(ownerId: string, input: CampaignInput): Promise<CampaignRecord>;
  updateCampaign(id: string, input: CampaignPatch): Promise<CampaignRecord | null>;
  deleteCampaign(id: string): Promise<boolean>;
  listGameSystems(): Promise<GameSystemRecord[]>;
  listPublishedRulesets(gameSystemId: string): Promise<RulesetRecord[] | null>;
}

interface WorldRow {
  id: string;
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
  created_at: string;
  updated_at: string;
  campaigns?: Array<{ count: number }>;
}

interface CampaignRow {
  id: string;
  owner_id: string;
  world_id: string;
  name: string;
  description: string | null;
  game_system_id: string;
  ruleset_version_id: string;
  opening_scene: string | null;
  narrative_style: string;
  difficulty: CampaignRecord['difficulty'];
  language: string;
  status: CampaignStatus;
  started_at: string | null;
  created_at: string;
  updated_at: string;
}

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '23505') {
    throw new ApiError(409, 'Já existe um registro com esses dados.');
  }
  if (error.code === '23514') {
    throw new ApiError(422, 'A configuração selecionada não é válida ou não está mais disponível.');
  }
  if (error.code === '23503') {
    throw new ApiError(409, 'Uma relação necessária não está mais disponível.');
  }
  if (error.code === '55000') {
    throw new ApiError(409, 'Esta alteração não é permitida no estado atual da campanha.');
  }
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function toWorldRecord(row: WorldRow, campaignCount = 0): WorldRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    lore: row.lore,
    ambience: row.ambience,
    genre: row.genre,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    campaignCount
  };
}

function toCampaignRecord(
  row: CampaignRow,
  related: {
    worldName?: string;
    gameSystemName?: string;
    gameSystemSlug?: string;
    rulesetVersion?: string;
  } = {}
): CampaignRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    worldId: row.world_id,
    worldName: related.worldName ?? null,
    name: row.name,
    description: row.description,
    gameSystemId: row.game_system_id,
    gameSystemName: related.gameSystemName ?? null,
    gameSystemSlug: related.gameSystemSlug ?? null,
    rulesetVersionId: row.ruleset_version_id,
    rulesetVersion: related.rulesetVersion ?? null,
    openingScene: row.opening_scene,
    narrativeStyle: row.narrative_style,
    difficulty: row.difficulty,
    language: row.language,
    status: row.status,
    startedAt: row.started_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizeOptionalText(value: string | null | undefined) {
  return value?.trim() || null;
}

export function createRpgService(client: SupabaseClient): RpgService {
  async function getCampaignRelations(rows: CampaignRow[]): Promise<CampaignRecord[]> {
    if (rows.length === 0) return [];

    const worldIds = [...new Set(rows.map((row) => row.world_id))];
    const systemIds = [...new Set(rows.map((row) => row.game_system_id))];
    const rulesetIds = [...new Set(rows.map((row) => row.ruleset_version_id))];
    const [worldsResult, systemsResult, rulesetsResult] = await Promise.all([
      client.from('worlds').select('id,name').in('id', worldIds),
      client.from('game_systems').select('id,name,slug').in('id', systemIds),
      client.from('ruleset_versions').select('id,version_key').in('id', rulesetIds)
    ]);

    if (worldsResult.error) throwDatabaseError(worldsResult.error, 'load campaign worlds');
    if (systemsResult.error) throwDatabaseError(systemsResult.error, 'load campaign game systems');
    if (rulesetsResult.error) throwDatabaseError(rulesetsResult.error, 'load campaign rulesets');

    const worlds = new Map((worldsResult.data ?? []).map((row) => [row.id, row.name]));
    const systems = new Map((systemsResult.data ?? []).map((row) => [row.id, row]));
    const rulesets = new Map((rulesetsResult.data ?? []).map((row) => [row.id, row.version_key]));

    return rows.map((row) => {
      const system = systems.get(row.game_system_id);
      return toCampaignRecord(row, {
        worldName: worlds.get(row.world_id),
        gameSystemName: system?.name,
        gameSystemSlug: system?.slug,
        rulesetVersion: rulesets.get(row.ruleset_version_id)
      });
    });
  }

  async function loadCampaignPage(pagination: Pagination, worldId?: string) {
    let query = client.from('campaigns')
      .select('id,owner_id,world_id,name,description,game_system_id,ruleset_version_id,opening_scene,narrative_style,difficulty,language,status,started_at,created_at,updated_at', { count: 'exact' });

    if (worldId) query = query.eq('world_id', worldId);

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1);
    if (error) throwDatabaseError(error, 'list campaigns');

    return {
      rows: (data ?? []) as CampaignRow[],
      total: count ?? 0
    };
  }

  async function ensurePublishedRuleset(gameSystemId: string, rulesetVersionId: string) {
    const { data: system, error: systemError } = await client.from('game_systems')
      .select('id')
      .eq('id', gameSystemId)
      .eq('is_published', true)
      .maybeSingle();
    if (systemError) throwDatabaseError(systemError, 'validate game system');
    if (!system) {
      throw new ApiError(422, 'O sistema de RPG selecionado não está publicado ou não existe.');
    }

    const { data: selectedVersion, error: selectedVersionError } = await client.from('ruleset_versions')
      .select('id')
      .eq('id', rulesetVersionId)
      .eq('game_system_id', gameSystemId)
      .eq('status', 'published')
      .maybeSingle();
    if (selectedVersionError) throwDatabaseError(selectedVersionError, 'validate ruleset version');
    if (selectedVersion) return;

    const { data: availableVersions, error: availableVersionsError } = await client.from('ruleset_versions')
      .select('id')
      .eq('game_system_id', gameSystemId)
      .eq('status', 'published')
      .limit(1);
    if (availableVersionsError) throwDatabaseError(availableVersionsError, 'check published rulesets');
    if (!availableVersions?.length) {
      throw new ApiError(422, 'Este sistema está cadastrado, mas ainda não possui uma versão jogável disponível.');
    }
    throw new ApiError(422, 'Selecione uma versão publicada do sistema de RPG escolhido.');
  }

  async function ensureOwnRpgSystem(gameSystemId: string) {
    const { data, error } = await client.from('game_systems')
      .select('slug').eq('id', gameSystemId).maybeSingle();
    if (error) throwDatabaseError(error, 'validate own RPG system');
    if (data?.slug !== ownRpgSystemSlug) {
      throw new ApiError(422, 'Novas campanhas utilizam exclusivamente o Sistema Próprio — RPG.');
    }
  }

  async function createCampaignRecord(ownerId: string, input: CampaignInput) {
    const { data: world, error: worldError } = await client.from('worlds')
      .select('id')
      .eq('id', input.worldId)
      .maybeSingle();
    if (worldError) throwDatabaseError(worldError, 'validate campaign world');
    if (!world) throw new ApiError(404, 'Mundo não encontrado.');

    await ensurePublishedRuleset(input.gameSystemId, input.rulesetVersionId);
    await ensureOwnRpgSystem(input.gameSystemId);

    const { data, error } = await client.from('campaigns').insert({
      world_id: input.worldId,
      owner_id: ownerId,
      name: input.name,
      description: normalizeOptionalText(input.description),
      game_system_id: input.gameSystemId,
      ruleset_version_id: input.rulesetVersionId,
      opening_scene: normalizeOptionalText(input.openingScene),
      narrative_style: input.narrativeStyle,
      difficulty: input.difficulty,
      language: input.language
    }).select('id,owner_id,world_id,name,description,game_system_id,ruleset_version_id,opening_scene,narrative_style,difficulty,language,status,started_at,created_at,updated_at')
      .single();
    if (error) throwDatabaseError(error, 'create campaign');

    const [campaign] = await getCampaignRelations([data as CampaignRow]);
    return campaign;
  }

  return {
    async listWorlds(pagination) {
      const { data, error, count } = await client.from('worlds')
        .select('id,name,description,lore,ambience,genre,created_at,updated_at,campaigns(count)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pagination.offset, pagination.offset + pagination.limit - 1);
      if (error) throwDatabaseError(error, 'list worlds');

      const rows = (data ?? []) as WorldRow[];
      return {
        items: rows.map((row) => toWorldRecord(row, row.campaigns?.[0]?.count ?? 0)),
        pagination: { ...pagination, total: count ?? 0 }
      };
    },

    async getWorld(id) {
      const { data, error } = await client.from('worlds')
        .select('id,name,description,lore,ambience,genre,created_at,updated_at')
        .eq('id', id)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'get world');
      if (!data) return null;

      const page = await loadCampaignPage({ limit: 50, offset: 0 }, id);
      const campaigns = await getCampaignRelations(page.rows);
      return {
        world: toWorldRecord(data as WorldRow, page.total),
        campaigns
      };
    },

    async createWorld(ownerId, input) {
      const { data, error } = await client.from('worlds').insert({
        owner_id: ownerId,
        name: input.name,
        description: normalizeOptionalText(input.description),
        lore: normalizeOptionalText(input.lore),
        ambience: normalizeOptionalText(input.ambience),
        genre: normalizeOptionalText(input.genre)
      }).select('id,name,description,lore,ambience,genre,created_at,updated_at')
        .single();
      if (error) throwDatabaseError(error, 'create world');
      return toWorldRecord(data as WorldRow);
    },

    async updateWorld(id, input) {
      const values = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: normalizeOptionalText(input.description) } : {}),
        ...(input.lore !== undefined ? { lore: normalizeOptionalText(input.lore) } : {}),
        ...(input.ambience !== undefined ? { ambience: normalizeOptionalText(input.ambience) } : {}),
        ...(input.genre !== undefined ? { genre: normalizeOptionalText(input.genre) } : {})
      };
      const { data, error } = await client.from('worlds').update(values)
        .eq('id', id)
        .select('id,name,description,lore,ambience,genre,created_at,updated_at')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'update world');
      return data ? toWorldRecord(data as WorldRow) : null;
    },

    async deleteWorld(id) {
      const { count, error: countError } = await client.from('campaigns')
        .select('id', { count: 'exact', head: true })
        .eq('world_id', id);
      if (countError) throwDatabaseError(countError, 'check world campaigns');
      if ((count ?? 0) > 0) return 'has_campaigns';

      const { data, error } = await client.from('worlds').delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error?.code === '23503') return 'has_campaigns';
      if (error) throwDatabaseError(error, 'delete world');
      return data ? 'deleted' : 'not_found';
    },

    async listCampaigns(pagination, worldId) {
      const page = await loadCampaignPage(pagination, worldId);
      return {
        items: await getCampaignRelations(page.rows),
        pagination: { ...pagination, total: page.total }
      };
    },

    async getCampaign(id) {
      const { data, error } = await client.from('campaigns')
        .select('id,owner_id,world_id,name,description,game_system_id,ruleset_version_id,opening_scene,narrative_style,difficulty,language,status,started_at,created_at,updated_at')
        .eq('id', id)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'get campaign');
      if (!data) return null;
      const [campaign] = await getCampaignRelations([data as CampaignRow]);
      return campaign;
    },

    createCampaign: createCampaignRecord,

    async updateCampaign(id, input) {
      const { data: current, error: currentError } = await client.from('campaigns')
        .select('id,game_system_id,ruleset_version_id,status,started_at')
        .eq('id', id)
        .maybeSingle();
      if (currentError) throwDatabaseError(currentError, 'check campaign update');
      if (!current) return null;

      const rulesetChanged =
        (input.gameSystemId !== undefined && input.gameSystemId !== current.game_system_id)
        || (input.rulesetVersionId !== undefined && input.rulesetVersionId !== current.ruleset_version_id);
      if (current.started_at && rulesetChanged) {
        throw new ApiError(409, 'O ruleset não pode ser alterado depois que a campanha foi iniciada.');
      }
      if (current.started_at && input.status === 'preparation') {
        throw new ApiError(409, 'Uma campanha iniciada não pode voltar para preparação.');
      }
      if (!current.started_at && (input.status === 'paused' || input.status === 'completed')) {
        throw new ApiError(409, 'Inicie a campanha antes de pausar ou concluir.');
      }

      const gameSystemId = input.gameSystemId ?? current.game_system_id;
      const rulesetVersionId = input.rulesetVersionId ?? current.ruleset_version_id;
      if (rulesetChanged) {
        await ensurePublishedRuleset(gameSystemId, rulesetVersionId);
        await ensureOwnRpgSystem(gameSystemId);
      }

      const values = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: normalizeOptionalText(input.description) } : {}),
        ...(input.gameSystemId !== undefined ? { game_system_id: input.gameSystemId } : {}),
        ...(input.rulesetVersionId !== undefined ? { ruleset_version_id: input.rulesetVersionId } : {}),
        ...(input.openingScene !== undefined ? { opening_scene: normalizeOptionalText(input.openingScene) } : {}),
        ...(input.narrativeStyle !== undefined ? { narrative_style: input.narrativeStyle } : {}),
        ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.status !== undefined ? { status: input.status } : {})
      };
      const { data, error } = await client.from('campaigns').update(values)
        .eq('id', id)
        .select('id,owner_id,world_id,name,description,game_system_id,ruleset_version_id,opening_scene,narrative_style,difficulty,language,status,started_at,created_at,updated_at')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'update campaign');
      if (!data) return null;
      const [campaign] = await getCampaignRelations([data as CampaignRow]);
      return campaign;
    },

    async deleteCampaign(id) {
      const { data, error } = await client.from('campaigns').delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'delete campaign');
      return Boolean(data);
    },

    async listGameSystems() {
      const { data, error } = await client.from('game_systems')
        .select('id,slug,name,description')
        .eq('is_published', true)
        .eq('slug', ownRpgSystemSlug)
        .order('name', { ascending: true });
      if (error) throwDatabaseError(error, 'list game systems');
      return (data ?? []) as GameSystemRecord[];
    },

    async listPublishedRulesets(gameSystemId) {
      const { data: system, error: systemError } = await client.from('game_systems')
        .select('id,slug')
        .eq('id', gameSystemId)
        .eq('is_published', true)
        .maybeSingle();
      if (systemError) throwDatabaseError(systemError, 'check ruleset system');
      if (!system) return null;

      const { data, error } = await client.from('ruleset_versions')
        .select('id,version_key,system_data')
        .eq('game_system_id', gameSystemId)
        .eq('status', 'published')
        .order('version_key', { ascending: true });
      if (error) throwDatabaseError(error, 'list published rulesets');
      return (data ?? []).map((row) => {
        try {
          const adapter = resolveRulesAdapter({
            gameSystemId,
            gameSystemSlug: system.slug,
            rulesetVersionId: row.id,
            versionKey: row.version_key,
            systemData: row.system_data
          });
          return {
            id: row.id,
            versionKey: row.version_key,
            adapterId: adapter?.adapterId ?? null,
            options: adapter?.getCheckOptions() ?? null
          };
        } catch (error) {
          if (error instanceof RulesValidationError) {
            throw new ApiError(422, error.message);
          }
          throw error;
        }
      });
    }
  };
}
