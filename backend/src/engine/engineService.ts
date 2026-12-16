import { randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { rollDice } from './dice/roller.js';
import { runCharacterCheck } from './checks/checkRunner.js';
import { RulesValidationError, type CheckInput, type CheckResult, type GameRollRecord, type RollInput, type RulesAdapter } from './types.js';
import { resolveRulesAdapter } from './rules/adapterRegistry.js';
import type { RuleCheckOptions } from './types.js';

export interface RollPagination {
  limit: number;
  offset: number;
}

export interface RollPage {
  items: GameRollRecord[];
  pagination: RollPagination & { total: number };
}

export interface RpgEngineService {
  roll(campaignId: string, userId: string, input: RollInput): Promise<{ roll: GameRollRecord }>;
  check(campaignId: string, userId: string, input: CheckInput): Promise<{ check: CheckResult; roll: GameRollRecord }>;
  getCheckAvailability(campaignId: string): Promise<{
    available: boolean;
    adapterId: string | null;
    experimental: boolean;
    options: RuleCheckOptions | null;
  }>;
  listRolls(campaignId: string, pagination: RollPagination): Promise<RollPage>;
}

interface CampaignRow {
  id: string;
  game_system_id: string;
  ruleset_version_id: string;
}

interface CampaignCharacterRow {
  id: string;
  campaign_id: string;
  name: string;
  level: number | null;
  attributes: Record<string, unknown>;
}

interface GameSystemRow {
  slug: string;
  is_published: boolean;
}

interface RulesetVersionRow {
  version_key: string;
  system_data: Record<string, unknown>;
  status: string;
}

interface GameRollRow {
  id: string;
  campaign_id: string;
  character_id: string | null;
  user_id: string;
  user_display_name: string;
  ruleset_version_id: string | null;
  roll_type: 'roll' | 'check';
  expression: string;
  individual_results: number[];
  modifier: number;
  total: number;
  difficulty: number | null;
  outcome: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

const rollColumns =
  'id,campaign_id,character_id,user_id,user_display_name,ruleset_version_id,roll_type,expression,individual_results,modifier,total,difficulty,outcome,metadata,created_at';

function toGameRollRecord(row: GameRollRow): GameRollRecord {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    characterId: row.character_id,
    userId: row.user_id,
    userDisplayName: row.user_display_name,
    rulesetVersionId: row.ruleset_version_id,
    rollType: row.roll_type,
    expression: row.expression,
    individualResults: row.individual_results,
    modifier: row.modifier,
    total: row.total,
    difficulty: row.difficulty,
    outcome: row.outcome,
    metadata: row.metadata,
    createdAt: row.created_at
  };
}

function databaseFailure(operation: string, error: { code?: string }) {
  throw new Error(`Falha na operação de banco "${operation}" (${error.code ?? 'unknown'}).`);
}

export function createRpgEngineService(
  userClient: SupabaseClient,
  writerClient: SupabaseClient,
  adapters: RulesAdapter[] = [],
  random: () => number = () => randomInt(0, 0x1_0000_0000) / 0x1_0000_0000
): RpgEngineService {
  async function getCampaign(campaignId: string) {
    const { data, error } = await userClient.from('campaigns')
      .select('id,game_system_id,ruleset_version_id')
      .eq('id', campaignId)
      .maybeSingle();
    if (error) databaseFailure('load campaign for game engine', error);
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    return data as CampaignRow;
  }

  async function getAdapter(campaign: CampaignRow, campaignRuleVersionId?: string) {
    const injected = adapters.find((candidate) =>
      candidate.systemId === campaign.game_system_id
      && candidate.rulesetVersionId === campaign.ruleset_version_id
    );
    if (injected) return injected;

    const [{ data: system, error: systemError }, { data: version, error: versionError }] = await Promise.all([
      userClient.from('game_systems')
        .select('slug,is_published')
        .eq('id', campaign.game_system_id)
        .maybeSingle(),
      userClient.from('ruleset_versions')
        .select('version_key,system_data,status')
        .eq('id', campaign.ruleset_version_id)
        .eq('game_system_id', campaign.game_system_id)
        .maybeSingle()
    ]);
    if (systemError) databaseFailure('load campaign game system', systemError);
    if (versionError) databaseFailure('load campaign ruleset version', versionError);
    if (!system || !version || !system.is_published || version.status !== 'published') return null;

    try {
      let systemData = (version as RulesetVersionRow).system_data;
      if ((system as GameSystemRow).slug === 'sistema-proprio-rpg') {
        let query = userClient.from('campaign_rule_versions')
          .select('id,rules')
          .eq('campaign_id', campaign.id);
        query = campaignRuleVersionId
          ? query.eq('id', campaignRuleVersionId)
          : query.order('version', { ascending: false }).limit(1);
        const { data: ruleVersion, error: ruleVersionError } = await query.maybeSingle();
        if (ruleVersionError) databaseFailure('load campaign rule snapshot for game check', ruleVersionError);
        if (!ruleVersion) {
          throw new ApiError(
            campaignRuleVersionId ? 422 : 409,
            campaignRuleVersionId
              ? 'A versão de regras da ficha não pertence a esta campanha.'
              : 'A campanha não possui uma versão válida das regras próprias.'
          );
        }
        systemData = { ...systemData, campaignRules: ruleVersion.rules };
      }
      return resolveRulesAdapter({
        gameSystemId: campaign.game_system_id,
        gameSystemSlug: (system as GameSystemRow).slug,
        rulesetVersionId: campaign.ruleset_version_id,
        versionKey: (version as RulesetVersionRow).version_key,
        systemData
      });
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
  }

  async function getActor(userId: string) {
    const { data, error } = await userClient.from('profiles')
      .select('display_name')
      .eq('id', userId)
      .maybeSingle();
    if (error) databaseFailure('load game roll actor', error);
    return data?.display_name ?? 'Aventureiro';
  }

  async function saveRoll(values: {
    campaign: CampaignRow;
    characterId: string | null;
    userId: string;
    expression: string;
    individualResults: number[];
    modifier: number;
    total: number;
    difficulty: number | null;
    outcome: string | null;
    rollType: 'roll' | 'check';
    metadata: Record<string, unknown>;
  }) {
    const userDisplayName = await getActor(values.userId);
    const { data, error } = await writerClient.from('game_rolls').insert({
      campaign_id: values.campaign.id,
      character_id: values.characterId,
      user_id: values.userId,
      user_display_name: userDisplayName,
      ruleset_version_id: values.rollType === 'check' ? values.campaign.ruleset_version_id : null,
      roll_type: values.rollType,
      expression: values.expression,
      individual_results: values.individualResults,
      modifier: values.modifier,
      total: values.total,
      difficulty: values.difficulty,
      outcome: values.outcome,
      metadata: values.metadata
    }).select(rollColumns).single();
    if (error) databaseFailure('record game roll', error);
    return toGameRollRecord(data as GameRollRow);
  }

  return {
    async roll(campaignId, userId, input) {
      const campaign = await getCampaign(campaignId);
      const result = rollDice(input.expression, random);
      const record = await saveRoll({
        campaign,
        characterId: null,
        userId,
        expression: result.expression,
        individualResults: result.rolls,
        modifier: result.modifier,
        total: result.total,
        difficulty: null,
        outcome: null,
        rollType: 'roll',
        metadata: {}
      });
      return { roll: record };
    },

    async check(campaignId, userId, input) {
      const campaign = await getCampaign(campaignId);
      const { data: character, error } = await userClient.from('campaign_characters')
        .select('id,campaign_id,name,level,attributes')
        .eq('campaign_id', campaignId)
        .eq('id', input.characterId)
        .maybeSingle();
      if (error) databaseFailure('load campaign character for game check', error);
      if (!character) throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');

      const actor = character as CampaignCharacterRow;
      const characterEngine = actor.attributes.engine;
      const engineRecord = typeof characterEngine === 'object' && characterEngine !== null && !Array.isArray(characterEngine)
        ? characterEngine as Record<string, unknown>
        : null;
      const campaignRuleVersionId = typeof characterEngine === 'object' && characterEngine !== null
        && !Array.isArray(characterEngine)
        && typeof engineRecord?.campaignRuleVersionId === 'string'
        ? engineRecord.campaignRuleVersionId
        : undefined;
      const adapter = await getAdapter(campaign, campaignRuleVersionId);
      if (!adapter) {
        throw new ApiError(422, 'Testes automáticos de regras estão indisponíveis para o ruleset desta campanha.');
      }

      let check: CheckResult;
      try {
        check = runCharacterCheck(adapter, {
          characterId: actor.id,
          level: actor.level,
          kind: input.kind ?? 'attribute',
          attribute: input.attribute,
          attributes: actor.attributes,
          difficulty: input.difficulty,
          ...(input.diceExpression ? { diceExpression: input.diceExpression } : {}),
          rulesetVersionId: campaign.ruleset_version_id
        }, random);
      } catch (error) {
        if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
        throw error;
      }
      const record = await saveRoll({
        campaign,
        characterId: actor.id,
        userId,
        expression: check.dice.expression,
        individualResults: check.dice.rolls,
        modifier: check.dice.modifier + check.modifiers,
        total: check.finalResult,
        difficulty: check.difficulty,
        outcome: check.outcome,
        rollType: 'check',
        metadata: {
          adapterId: adapter.adapterId,
          experimental: adapter.experimental,
          characterName: actor.name,
          checkKind: check.kind,
          attribute: check.attribute,
          baseValue: check.baseValue,
          modifiers: check.modifiers,
          modifierBreakdown: check.modifierBreakdown,
          targetLabel: check.targetLabel,
          governingAttribute: check.governingAttribute,
          diceTotal: check.dice.total,
          margin: check.margin,
          success: check.success
        }
      });
      return { check, roll: record };
    },

    async getCheckAvailability(campaignId) {
      const campaign = await getCampaign(campaignId);
      const adapter = await getAdapter(campaign);
      return adapter
        ? {
          available: true,
          adapterId: adapter.adapterId,
          experimental: adapter.experimental,
          options: adapter.getCheckOptions()
        }
        : { available: false, adapterId: null, experimental: false, options: null };
    },

    async listRolls(campaignId, pagination) {
      await getCampaign(campaignId);
      const { data, error, count } = await userClient.from('game_rolls')
        .select(rollColumns, { count: 'exact' })
        .eq('campaign_id', campaignId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pagination.offset, pagination.offset + pagination.limit - 1);
      if (error) databaseFailure('list campaign game rolls', error);
      return {
        items: (data ?? []).map((row) => toGameRollRecord(row as GameRollRow)),
        pagination: { ...pagination, total: count ?? 0 }
      };
    }
  };
}
