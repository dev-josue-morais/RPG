import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import {
  validateCharacterCreationChoices,
  validateCharacterCreationSchema,
} from '../engine/characters/creationSchema.js';
import { resolveRulesAdapter } from '../engine/rules/adapterRegistry.js';
import {
  calculateOwnRpgBudget,
  ownRpgSystemSlug,
  validateOwnRpgChoices,
  validateOwnRpgRules
} from '../engine/rules/ownRpgRules.js';
import { OwnRpgAdapter } from '../engine/rules/ownRpgAdapter.js';
import {
  RulesValidationError,
  type CharacterCreationChoices,
  type CharacterCreationAdapter,
  type CharacterCreationSchema,
  type RulesAdapter
} from '../engine/types.js';
import type { Page, Pagination } from './rpgService.js';

export interface CharacterFields {
  name: string;
  description: string | null;
  appearance: string | null;
  background: string | null;
  race: string | null;
  characterClass: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  currentHp: number | null;
  maximumHp: number | null;
  defense: number | null;
  experience: number | null;
}

export type CharacterTemplateInput = CharacterFields & { rulesetVersionId?: string | null };
export type CharacterTemplatePatch = Partial<CharacterFields> & { rulesetVersionId?: string | null };

export interface CharacterCreationTemplateInput {
  name: string;
  description: string | null;
  appearance: string | null;
  background: string | null;
  rulesetVersionId: string;
  choices: CharacterCreationChoices;
}

export interface CharacterTemplateRecord extends CharacterFields {
  id: string;
  createdAt: string;
  updatedAt: string;
  campaignCount: number;
}

export interface CharacterCampaignUsage {
  campaignId: string;
  campaignName: string;
  characterId: string;
  characterName: string;
  status: CampaignCharacterStatus;
}

export interface CharacterTemplateDetails {
  character: CharacterTemplateRecord;
  campaigns: CharacterCampaignUsage[];
}

export type CampaignCharacterStatus = 'active' | 'inactive' | 'retired';

export interface CampaignCharacterRecord extends Omit<CharacterFields, 'description' | 'appearance' | 'background'> {
  id: string;
  campaignId: string;
  ownerId: string;
  templateId: string | null;
  notes: string | null;
  status: CampaignCharacterStatus;
  createdAt: string;
  updatedAt: string;
}

export type CampaignCharacterInput = Omit<CharacterFields, 'description' | 'appearance' | 'background'> & {
  notes: string | null;
  status: CampaignCharacterStatus;
};

export type CampaignCharacterCreateInput =
  | { templateId: string }
  | CampaignCharacterInput;

export type CampaignCharacterPatch = Partial<CampaignCharacterInput>;

export interface CharacterService {
  listTemplates(pagination: Pagination): Promise<Page<CharacterTemplateRecord>>;
  getTemplate(id: string): Promise<CharacterTemplateDetails | null>;
  getCharacterCreationSchema(rulesetVersionId: string): Promise<CharacterCreationSchema>;
  createTemplate(ownerId: string, input: CharacterTemplateInput): Promise<CharacterTemplateRecord>;
  createTemplateFromRuleset(ownerId: string, input: CharacterCreationTemplateInput): Promise<CharacterTemplateRecord>;
  updateTemplate(id: string, input: CharacterTemplatePatch): Promise<CharacterTemplateRecord | null>;
  deleteTemplate(id: string): Promise<boolean>;
  listCampaignCharacters(campaignId: string, pagination: Pagination): Promise<Page<CampaignCharacterRecord> | null>;
  getCampaignCharacter(campaignId: string, characterId: string): Promise<CampaignCharacterRecord | null>;
  createCampaignCharacter(
    campaignId: string,
    ownerId: string,
    input: CampaignCharacterCreateInput
  ): Promise<CampaignCharacterRecord>;
  updateCampaignCharacter(
    campaignId: string,
    characterId: string,
    input: CampaignCharacterPatch
  ): Promise<CampaignCharacterRecord | null>;
  deleteCampaignCharacter(campaignId: string, characterId: string): Promise<boolean | null>;
}

interface TemplateRow {
  id: string;
  name: string;
  description: string | null;
  appearance: string | null;
  background: string | null;
  race: string | null;
  character_class: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  current_hp: number | null;
  maximum_hp: number | null;
  defense: number | null;
  experience: number | null;
  created_at: string;
  updated_at: string;
}

interface CampaignCharacterRow {
  id: string;
  campaign_id: string;
  owner_id: string;
  template_id: string | null;
  name: string;
  race: string | null;
  character_class: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  current_hp: number | null;
  maximum_hp: number | null;
  defense: number | null;
  experience: number | null;
  notes: string | null;
  status: CampaignCharacterStatus;
  created_at: string;
  updated_at: string;
}

interface RuleSystemRow {
  id: string;
  slug: string;
  is_published: boolean;
}

interface RulesetRow {
  id: string;
  game_system_id: string;
  version_key: string;
  status: string;
  system_data: Record<string, unknown>;
}

interface CampaignRulesRow {
  id: string;
  game_system_id: string;
  ruleset_version_id: string;
}

const templateColumns =
  'id,name,description,appearance,background,race,character_class,level,attributes,current_hp,maximum_hp,defense,experience,created_at,updated_at';
const campaignCharacterColumns =
  'id,campaign_id,owner_id,template_id,name,race,character_class,level,attributes,current_hp,maximum_hp,defense,experience,notes,status,created_at,updated_at';

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '23505') throw new ApiError(409, 'Já existe um registro com esses dados.');
  if (error.code === '23514') throw new ApiError(422, 'Os dados do personagem ou a relação selecionada são inválidos.');
  if (error.code === '23503') throw new ApiError(409, 'Uma relação necessária não está mais disponível.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function toTemplateRecord(row: TemplateRow, campaignCount = 0): CharacterTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    appearance: row.appearance,
    background: row.background,
    race: row.race,
    characterClass: row.character_class,
    level: row.level,
    attributes: row.attributes,
    currentHp: row.current_hp,
    maximumHp: row.maximum_hp,
    defense: row.defense,
    experience: row.experience,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    campaignCount
  };
}

function toCampaignCharacterRecord(row: CampaignCharacterRow): CampaignCharacterRecord {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    ownerId: row.owner_id,
    templateId: row.template_id,
    name: row.name,
    race: row.race,
    characterClass: row.character_class,
    level: row.level,
    attributes: row.attributes,
    currentHp: row.current_hp,
    maximumHp: row.maximum_hp,
    defense: row.defense,
    experience: row.experience,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizeText(value: string | null | undefined) {
  return value?.trim() || null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasRuleSheet(attributes: Readonly<Record<string, unknown>>) {
  return attributes.engine !== undefined;
}

function sameJson(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function supportsCharacterCreation(adapter: RulesAdapter | null): adapter is CharacterCreationAdapter {
  return adapter !== null
    && typeof adapter.getCharacterCreationSchema === 'function'
    && typeof adapter.validateCharacterCreationChoices === 'function'
    && typeof adapter.calculateDerivedCharacterValues === 'function'
    && typeof adapter.prepareCharacterSheet === 'function';
}

export function createCharacterService(client: SupabaseClient): CharacterService {
  async function getRulesetAdapter(rulesetVersionId: string): Promise<{
    adapter: RulesAdapter | null;
    system: RuleSystemRow;
    ruleset: RulesetRow;
  } | null> {
    const { data: ruleset, error: rulesetError } = await client.from('ruleset_versions')
      .select('id,game_system_id,version_key,status,system_data')
      .eq('id', rulesetVersionId)
      .maybeSingle();
    if (rulesetError) throwDatabaseError(rulesetError, 'load character ruleset');
    if (!ruleset || ruleset.status !== 'published') return null;

    const { data: system, error: systemError } = await client.from('game_systems')
      .select('id,slug,is_published')
      .eq('id', ruleset.game_system_id)
      .maybeSingle();
    if (systemError) throwDatabaseError(systemError, 'load character game system');
    if (!system || !system.is_published) return null;

    const systemRow = system as RuleSystemRow;
    const rulesetRow = ruleset as RulesetRow;
    try {
      return {
        system: systemRow,
        ruleset: rulesetRow,
        adapter: resolveRulesAdapter({
        gameSystemId: systemRow.id,
        gameSystemSlug: systemRow.slug,
        rulesetVersionId: rulesetRow.id,
        versionKey: rulesetRow.version_key,
        systemData: rulesetRow.system_data
        })
      };
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
  }

  async function validateTypedSheet(
    attributes: Record<string, unknown>,
    level: number | null,
    rulesetVersionId: string | null | undefined
  ) {
    if (!hasRuleSheet(attributes) && !rulesetVersionId) return attributes;
    const engine = isRecord(attributes.engine) ? attributes.engine : {};
    const selectedRulesetId = rulesetVersionId ?? (
      typeof engine.rulesetVersionId === 'string' ? engine.rulesetVersionId : null
    );
    if (!selectedRulesetId) {
      throw new ApiError(422, 'Selecione uma versão publicada compatível para validar a ficha.');
    }

    const context = await getRulesetAdapter(selectedRulesetId);
    if (!context?.adapter) {
      throw new ApiError(422, 'Esta versão não possui um adaptador de ficha publicado.');
    }
    try {
      context.adapter.validateCharacterSheet(attributes, level);
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
    return {
      ...attributes,
      engine: {
        ...engine,
        schemaVersion: 1,
        gameSystemId: context.system.id,
        gameSystemSlug: context.system.slug,
        rulesetVersionId: context.ruleset.id,
        rulesetVersionKey: context.ruleset.version_key
      }
    };
  }

  async function getCreationContext(rulesetVersionId: string) {
    const context = await getRulesetAdapter(rulesetVersionId);
    if (!context) throw new ApiError(404, 'Ruleset não encontrado ou não publicado.');
    if (context.system.slug !== ownRpgSystemSlug) {
      throw new ApiError(409, 'Novos personagens usam exclusivamente o Sistema Próprio — RPG. Fichas legadas continuam disponíveis para edição.');
    }
    if (!context.adapter || typeof context.adapter.getCharacterCreationSchema !== 'function') {
      throw new ApiError(409, 'Esta versão não possui um adaptador de criação de personagens.');
    }

    const schema = context.adapter.getCharacterCreationSchema();
    try {
      validateCharacterCreationSchema(schema, rulesetVersionId);
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
    return { ...context, schema };
  }

  function addRulesetMetadata(
    attributes: Record<string, unknown>,
    context: NonNullable<Awaited<ReturnType<typeof getRulesetAdapter>>>
  ) {
    if (!context.adapter) throw new ApiError(409, 'O adaptador do ruleset não está disponível.');
    const engine = isRecord(attributes.engine) ? attributes.engine : {};
    return {
      ...attributes,
      engine: {
        ...engine,
        schemaVersion: 1,
        gameSystemId: context.system.id,
        gameSystemSlug: context.system.slug,
        rulesetVersionId: context.ruleset.id,
        rulesetVersionKey: context.ruleset.version_key
      }
    };
  }

  async function campaignAdapter(campaignId: string): Promise<{
    campaign: CampaignRulesRow;
    adapter: RulesAdapter | null;
    context: NonNullable<Awaited<ReturnType<typeof getRulesetAdapter>>> | null;
  }> {
    const { data: campaign, error: campaignError } = await client.from('campaigns')
      .select('id,game_system_id,ruleset_version_id')
      .eq('id', campaignId)
      .maybeSingle();
    if (campaignError) throwDatabaseError(campaignError, 'load campaign rules for character');
    if (!campaign) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');

    const context = await getRulesetAdapter(campaign.ruleset_version_id);
    if (!context || context.system.id !== campaign.game_system_id) {
      return { campaign: campaign as CampaignRulesRow, adapter: null, context: null };
    }
    return { campaign: campaign as CampaignRulesRow, adapter: context.adapter, context };
  }

  async function validateCampaignSheet(
    campaignId: string,
    attributes: Record<string, unknown>,
    level: number | null,
    pinnedRuleVersionId?: string
  ) {
    const { campaign, adapter: publishedAdapter, context } = await campaignAdapter(campaignId);
    let adapter = publishedAdapter;
    if (!adapter) {
      if (!hasRuleSheet(attributes)) return attributes;
      throw new ApiError(422, 'O ruleset da campanha não possui um adaptador de ficha publicado.');
    }
    let campaignRuleVersionId: string | null = null;
    let points: ReturnType<typeof calculateOwnRpgBudget> | null = null;
    if (context?.system.slug === ownRpgSystemSlug) {
      const currentEngine = isRecord(attributes.engine) ? attributes.engine : {};
      let versionQuery = client.from('campaign_rule_versions')
        .select('id,rules')
        .eq('campaign_id', campaignId);
      const selectedRuleVersionId = pinnedRuleVersionId
        ?? (typeof currentEngine.campaignRuleVersionId === 'string'
          ? currentEngine.campaignRuleVersionId
          : undefined);
      versionQuery = selectedRuleVersionId
        ? versionQuery.eq('id', selectedRuleVersionId)
        : versionQuery.order('version', { ascending: false }).limit(1);
      const { data: ruleVersion, error } = await versionQuery.maybeSingle();
      if (error) throwDatabaseError(error, 'load campaign rules for character sheet');
      if (!ruleVersion) throw new ApiError(409, 'A campanha não possui uma versão válida das regras próprias.');
      let rules: ReturnType<typeof validateOwnRpgRules>;
      try {
        rules = validateOwnRpgRules(ruleVersion.rules);
      } catch (validationError) {
        if (validationError instanceof RulesValidationError) throw new ApiError(422, validationError.message);
        throw validationError;
      }
      adapter = new OwnRpgAdapter(campaign.game_system_id, campaign.ruleset_version_id, {
        ...context.ruleset.system_data,
        campaignRules: rules
      });
      try {
        const choices = validateOwnRpgChoices(rules, {
          attributes: currentEngine.stats,
          skills: currentEngine.skills,
          advantages: currentEngine.advantages,
          disadvantages: currentEngine.disadvantages
        });
        points = calculateOwnRpgBudget(rules, choices);
      } catch (validationError) {
        if (validationError instanceof RulesValidationError) throw new ApiError(422, validationError.message);
        throw validationError;
      }
      campaignRuleVersionId = ruleVersion.id;
    }
    try {
      adapter.validateCharacterSheet(attributes, level);
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
    const systemResult = await client.from('game_systems')
      .select('slug')
      .eq('id', campaign.game_system_id)
      .maybeSingle();
    if (systemResult.error) throwDatabaseError(systemResult.error, 'load campaign system for character');
    if (!systemResult.data) throw new ApiError(422, 'O sistema da campanha não está publicado.');
    const versionResult = await client.from('ruleset_versions')
      .select('version_key')
      .eq('id', campaign.ruleset_version_id)
      .maybeSingle();
    if (versionResult.error) throwDatabaseError(versionResult.error, 'load campaign ruleset for character');
    if (!versionResult.data) throw new ApiError(422, 'A versão de regras da campanha não está publicada.');
    const engine = isRecord(attributes.engine) ? attributes.engine : {};
    return {
      ...attributes,
      engine: {
        ...engine,
        schemaVersion: 1,
        gameSystemId: campaign.game_system_id,
        gameSystemSlug: systemResult.data.slug,
        rulesetVersionId: campaign.ruleset_version_id,
        rulesetVersionKey: versionResult.data.version_key,
        ...(campaignRuleVersionId ? { campaignRuleVersionId } : {}),
        ...(points ? { points } : {})
      }
    };
  }

  async function getTemplateUsage(templateIds: string[]) {
    if (templateIds.length === 0) return new Map<string, CharacterCampaignUsage[]>();

    const { data: instances, error: instanceError } = await client.from('campaign_characters')
      .select('id,template_id,campaign_id,name,status')
      .in('template_id', templateIds);
    if (instanceError) throwDatabaseError(instanceError, 'load character campaign usage');

    const rows = instances ?? [];
    const campaignIds = [...new Set(rows.map((row) => row.campaign_id))];
    const { data: campaigns, error: campaignError } = campaignIds.length
      ? await client.from('campaigns').select('id,name').in('id', campaignIds)
      : { data: [], error: null };
    if (campaignError) throwDatabaseError(campaignError, 'load character campaigns');

    const campaignNames = new Map((campaigns ?? []).map((campaign) => [campaign.id, campaign.name]));
    const usage = new Map<string, CharacterCampaignUsage[]>();
    for (const row of rows) {
      if (!row.template_id) continue;
      const current = usage.get(row.template_id) ?? [];
      current.push({
        campaignId: row.campaign_id,
        campaignName: campaignNames.get(row.campaign_id) ?? 'Campanha',
        characterId: row.id,
        characterName: row.name,
        status: row.status as CampaignCharacterStatus
      });
      usage.set(row.template_id, current);
    }
    return usage;
  }

  async function ensureCampaignMember(campaignId: string) {
    const { data, error } = await client.from('campaigns').select('id').eq('id', campaignId).maybeSingle();
    if (error) throwDatabaseError(error, 'check campaign membership');
    return Boolean(data);
  }

  return {
    async listTemplates(pagination) {
      const { data, error, count } = await client.from('character_templates')
        .select(templateColumns, { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pagination.offset, pagination.offset + pagination.limit - 1);
      if (error) throwDatabaseError(error, 'list character templates');

      const rows = (data ?? []) as TemplateRow[];
      const usage = await getTemplateUsage(rows.map((row) => row.id));
      return {
        items: rows.map((row) => toTemplateRecord(row, usage.get(row.id)?.length ?? 0)),
        pagination: { ...pagination, total: count ?? 0 }
      };
    },

    async getTemplate(id) {
      const { data, error } = await client.from('character_templates')
        .select(templateColumns)
        .eq('id', id)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'get character template');
      if (!data) return null;

      const row = data as TemplateRow;
      const usage = await getTemplateUsage([id]);
      const campaigns = usage.get(id) ?? [];
      return {
        character: toTemplateRecord(row, campaigns.length),
        campaigns
      };
    },

    async getCharacterCreationSchema(rulesetVersionId) {
      const { schema } = await getCreationContext(rulesetVersionId);
      return schema;
    },

    async createTemplate(ownerId, input) {
      if (input.rulesetVersionId || hasRuleSheet(input.attributes)) {
        throw new ApiError(422, 'Fichas vinculadas a um ruleset devem ser criadas pelo esquema validado dessa versão.');
      }
      const attributes = await validateTypedSheet(
        input.attributes,
        input.level,
        undefined
      );
      const { data, error } = await client.from('character_templates').insert({
        owner_id: ownerId,
        name: input.name,
        description: normalizeText(input.description),
        appearance: normalizeText(input.appearance),
        background: normalizeText(input.background),
        race: normalizeText(input.race),
        character_class: normalizeText(input.characterClass),
        level: input.level,
        attributes,
        current_hp: input.currentHp,
        maximum_hp: input.maximumHp,
        defense: input.defense,
        experience: input.experience
      }).select(templateColumns).single();
      if (error) throwDatabaseError(error, 'create character template');
      return toTemplateRecord(data as TemplateRow);
    },

    async createTemplateFromRuleset(ownerId, input) {
      const context = await getCreationContext(input.rulesetVersionId);
      const adapter = context.adapter;
      if (context.schema.availability.status !== 'available' || !supportsCharacterCreation(adapter)) {
        throw new ApiError(
          422,
          context.schema.availability.reason ?? 'A criação ainda não está completa para este ruleset.'
        );
      }

      try {
        validateCharacterCreationChoices(context.schema, input.choices);
        adapter.validateCharacterCreationChoices(input.choices);
        const derivedValues = adapter.calculateDerivedCharacterValues(input.choices);
        const preparedSheet = adapter.prepareCharacterSheet(input.choices, derivedValues);
        adapter.validateCharacterSheet(preparedSheet.attributes, preparedSheet.level ?? null);
        const attributes = addRulesetMetadata(preparedSheet.attributes, context);

        const { data, error } = await client.from('character_templates').insert({
          owner_id: ownerId,
          name: input.name,
          description: normalizeText(input.description),
          appearance: normalizeText(input.appearance),
          background: normalizeText(input.background),
          race: normalizeText(preparedSheet.race),
          character_class: normalizeText(preparedSheet.characterClass),
          level: preparedSheet.level ?? null,
          attributes,
          current_hp: preparedSheet.currentHp ?? null,
          maximum_hp: preparedSheet.maximumHp ?? null,
          defense: preparedSheet.defense ?? null,
          experience: preparedSheet.experience ?? null
        }).select(templateColumns).single();
        if (error) throwDatabaseError(error, 'create character from ruleset');
        return toTemplateRecord(data as TemplateRow);
      } catch (error) {
        if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
        throw error;
      }
    },

    async updateTemplate(id, input) {
      let attributes = input.attributes;
      if (input.attributes !== undefined || input.level !== undefined || input.rulesetVersionId !== undefined) {
        const { data: current, error: currentError } = await client.from('character_templates')
          .select('attributes,level')
          .eq('id', id)
          .maybeSingle();
        if (currentError) throwDatabaseError(currentError, 'load character template before update');
        if (!current) return null;
        const currentAttributes = current.attributes as Record<string, unknown>;
        const effectiveAttributes = input.attributes ?? currentAttributes;
        const effectiveLevel = input.level !== undefined ? input.level : current.level;
        const currentEngine = isRecord(currentAttributes.engine) ? currentAttributes.engine : {};
        const currentRulesetId = typeof currentEngine.rulesetVersionId === 'string'
          ? currentEngine.rulesetVersionId
          : null;
        const requestedRulesetId = input.rulesetVersionId ?? currentRulesetId;
        attributes = sameJson(effectiveAttributes, currentAttributes) && effectiveLevel === current.level
          && requestedRulesetId === currentRulesetId
          ? currentAttributes
          : await validateTypedSheet(effectiveAttributes, effectiveLevel, requestedRulesetId);
      }
      const values = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: normalizeText(input.description) } : {}),
        ...(input.appearance !== undefined ? { appearance: normalizeText(input.appearance) } : {}),
        ...(input.background !== undefined ? { background: normalizeText(input.background) } : {}),
        ...(input.race !== undefined ? { race: normalizeText(input.race) } : {}),
        ...(input.characterClass !== undefined ? { character_class: normalizeText(input.characterClass) } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(attributes !== undefined ? { attributes } : {}),
        ...(input.currentHp !== undefined ? { current_hp: input.currentHp } : {}),
        ...(input.maximumHp !== undefined ? { maximum_hp: input.maximumHp } : {}),
        ...(input.defense !== undefined ? { defense: input.defense } : {}),
        ...(input.experience !== undefined ? { experience: input.experience } : {})
      };
      const { data, error } = await client.from('character_templates').update(values)
        .eq('id', id)
        .select(templateColumns)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'update character template');
      if (!data) return null;
      const usage = await getTemplateUsage([id]);
      return toTemplateRecord(data as TemplateRow, usage.get(id)?.length ?? 0);
    },

    async deleteTemplate(id) {
      const { data, error } = await client.from('character_templates').delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'delete character template');
      return Boolean(data);
    },

    async listCampaignCharacters(campaignId, pagination) {
      if (!await ensureCampaignMember(campaignId)) return null;
      const { data, error, count } = await client.from('campaign_characters')
        .select(campaignCharacterColumns, { count: 'exact' })
        .eq('campaign_id', campaignId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(pagination.offset, pagination.offset + pagination.limit - 1);
      if (error) throwDatabaseError(error, 'list campaign characters');
      return {
        items: (data ?? []).map((row) => toCampaignCharacterRecord(row as CampaignCharacterRow)),
        pagination: { ...pagination, total: count ?? 0 }
      };
    },

    async getCampaignCharacter(campaignId, characterId) {
      if (!await ensureCampaignMember(campaignId)) return null;
      const { data, error } = await client.from('campaign_characters')
        .select(campaignCharacterColumns)
        .eq('campaign_id', campaignId)
        .eq('id', characterId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'get campaign character');
      return data ? toCampaignCharacterRecord(data as CampaignCharacterRow) : null;
    },

    async createCampaignCharacter(campaignId, ownerId, input) {
      if (!await ensureCampaignMember(campaignId)) {
        throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
      }

      let values: Record<string, unknown>;
      if ('templateId' in input) {
        const { data: template, error: templateError } = await client.from('character_templates')
          .select('id,name,race,character_class,level,attributes,current_hp,maximum_hp,defense,experience')
          .eq('id', input.templateId)
          .maybeSingle();
        if (templateError) throwDatabaseError(templateError, 'load character template');
        if (!template) throw new ApiError(404, 'Modelo de personagem não encontrado.');
        const attributes = await validateCampaignSheet(
          campaignId,
          template.attributes as Record<string, unknown>,
          template.level
        );
        values = {
          campaign_id: campaignId,
          template_id: template.id,
          owner_id: ownerId,
          name: template.name,
          race: template.race,
          character_class: template.character_class,
          level: template.level,
          attributes,
          current_hp: template.current_hp,
          maximum_hp: template.maximum_hp,
          defense: template.defense,
          experience: template.experience,
          status: 'active'
        };
      } else {
        const attributes = await validateCampaignSheet(campaignId, input.attributes, input.level);
        values = {
          campaign_id: campaignId,
          template_id: null,
          owner_id: ownerId,
          name: input.name,
          race: normalizeText(input.race),
          character_class: normalizeText(input.characterClass),
          level: input.level,
          attributes,
          current_hp: input.currentHp,
          maximum_hp: input.maximumHp,
          defense: input.defense,
          experience: input.experience,
          notes: normalizeText(input.notes),
          status: input.status
        };
      }

      const { data, error } = await client.from('campaign_characters').insert(values)
        .select(campaignCharacterColumns)
        .single();
      if (error) throwDatabaseError(error, 'create campaign character');
      return toCampaignCharacterRecord(data as CampaignCharacterRow);
    },

    async updateCampaignCharacter(campaignId, characterId, input) {
      if (!await ensureCampaignMember(campaignId)) return null;
      const { data: current, error: currentError } = await client.from('campaign_characters')
        .select('attributes,level')
        .eq('campaign_id', campaignId)
        .eq('id', characterId)
        .maybeSingle();
      if (currentError) throwDatabaseError(currentError, 'load campaign character before update');
      if (!current) return null;
      const currentAttributes = current.attributes as Record<string, unknown>;
      const effectiveAttributes = input.attributes ?? currentAttributes;
      const effectiveLevel = input.level !== undefined ? input.level : current.level;
      const currentEngine = isRecord(currentAttributes.engine) ? currentAttributes.engine : {};
      const currentRuleVersionId = typeof currentEngine.campaignRuleVersionId === 'string'
        ? currentEngine.campaignRuleVersionId
        : undefined;
      const isOwnRpgSheet = currentEngine.profile === 'own-rpg-v1'
        || input.attributes !== undefined
        || input.level !== undefined;
      let attributes: Record<string, unknown> | undefined;
      if (isOwnRpgSheet) {
        const requestedEngine = isRecord(effectiveAttributes.engine) ? effectiveAttributes.engine : {};
        const {
          campaignRuleVersionId: _untrustedRuleVersionId,
          ...otherEngineData
        } = requestedEngine;
        const pinnedAttributes = currentRuleVersionId
          ? {
            ...effectiveAttributes,
            engine: { ...otherEngineData, campaignRuleVersionId: currentRuleVersionId }
          }
          : effectiveAttributes.engine === undefined
            ? effectiveAttributes
            : { ...effectiveAttributes, engine: otherEngineData };
        attributes = sameJson(effectiveAttributes, currentAttributes) && effectiveLevel === current.level
          && currentEngine.profile !== 'own-rpg-v1'
          ? currentAttributes
          : await validateCampaignSheet(campaignId, pinnedAttributes, effectiveLevel, currentRuleVersionId);
      }
      const values = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.race !== undefined ? { race: normalizeText(input.race) } : {}),
        ...(input.characterClass !== undefined ? { character_class: normalizeText(input.characterClass) } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(attributes !== undefined ? { attributes } : {}),
        ...(input.currentHp !== undefined ? { current_hp: input.currentHp } : {}),
        ...(input.maximumHp !== undefined ? { maximum_hp: input.maximumHp } : {}),
        ...(input.defense !== undefined ? { defense: input.defense } : {}),
        ...(input.experience !== undefined ? { experience: input.experience } : {}),
        ...(input.notes !== undefined ? { notes: normalizeText(input.notes) } : {}),
        ...(input.status !== undefined ? { status: input.status } : {})
      };
      const { data, error } = await client.from('campaign_characters').update(values)
        .eq('campaign_id', campaignId)
        .eq('id', characterId)
        .select(campaignCharacterColumns)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'update campaign character');
      return data ? toCampaignCharacterRecord(data as CampaignCharacterRow) : null;
    },

    async deleteCampaignCharacter(campaignId, characterId) {
      if (!await ensureCampaignMember(campaignId)) return null;
      const { data, error } = await client.from('campaign_characters').delete()
        .eq('campaign_id', campaignId)
        .eq('id', characterId)
        .select('id')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'delete campaign character');
      return Boolean(data);
    }
  };
}
