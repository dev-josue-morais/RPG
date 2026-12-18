import { randomUUID } from 'node:crypto';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import {
  calculateOwnRpgBudget,
  validateOwnRpgChoices,
  validateOwnRpgRules,
  type OwnRpgChoices,
  type OwnRpgRules
} from '../engine/rules/ownRpgRules.js';
import { RulesValidationError } from '../engine/types.js';

export interface CampaignRuleVersion {
  id: string;
  campaignId: string;
  version: number;
  rules: OwnRpgRules;
  createdAt: string;
}

export interface CampaignRuleCharacterInput {
  name: string;
  description: string | null;
  appearance: string | null;
  background: string | null;
  rulesVersionId: string;
  choices: OwnRpgChoices & {
    equipment?: Array<{ catalogItemId: string; quantity: number }>;
  };
}

export interface CampaignRulesService {
  getCurrent(campaignId: string): Promise<CampaignRuleVersion>;
  getVersion(campaignId: string, versionId: string): Promise<CampaignRuleVersion>;
  createVersion(campaignId: string, ownerId: string, rules: unknown): Promise<CampaignRuleVersion>;
  createCharacter(campaignId: string, ownerId: string, input: CampaignRuleCharacterInput): Promise<Record<string, unknown>>;
}

interface RuleVersionRow {
  id: string;
  campaign_id: string;
  version: number;
  rules: unknown;
  created_at: string;
}

function toCampaignCharacter(row: Record<string, unknown>) {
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

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '23505') throw new ApiError(409, 'Uma versão de regras equivalente já foi registrada.');
  if (error.code === '23514') throw new ApiError(422, 'A configuração de regras não passou pelas restrições do banco.');
  if (error.code === '23503') throw new ApiError(409, 'Uma relação necessária não está mais disponível.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function toVersion(row: RuleVersionRow): CampaignRuleVersion {
  try {
    return {
      id: row.id,
      campaignId: row.campaign_id,
      version: row.version,
      rules: validateOwnRpgRules(row.rules),
      createdAt: row.created_at
    };
  } catch (error) {
    if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
    throw error;
  }
}

export function createCampaignRulesService(client: SupabaseClient, writer: SupabaseClient): CampaignRulesService {
  async function getCampaign(campaignId: string) {
    const { data, error } = await client.from('campaigns')
      .select('id,owner_id,game_system_id,ruleset_version_id,status')
      .eq('id', campaignId).maybeSingle();
    if (error) throwDatabaseError(error, 'load campaign rules');
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    const { data: system, error: systemError } = await client.from('game_systems')
      .select('slug').eq('id', data.game_system_id).maybeSingle();
    if (systemError) throwDatabaseError(systemError, 'validate campaign rule system');
    if (system?.slug !== 'sistema-proprio-rpg') {
      throw new ApiError(409, 'A configuração do Sistema Próprio — RPG não se aplica a campanhas legadas.');
    }
    const { data: ruleset, error: rulesetError } = await client.from('ruleset_versions')
      .select('version_key')
      .eq('id', data.ruleset_version_id)
      .eq('game_system_id', data.game_system_id)
      .maybeSingle();
    if (rulesetError) throwDatabaseError(rulesetError, 'load campaign ruleset version');
    if (!ruleset) throw new ApiError(409, 'A versão de regras da campanha não está mais disponível.');
    return { ...data, ruleset_version_key: ruleset.version_key };
  }

  async function latestVersion(campaignId: string) {
    const { data, error } = await client.from('campaign_rule_versions')
      .select('id,campaign_id,version,rules,created_at')
      .eq('campaign_id', campaignId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throwDatabaseError(error, 'load campaign rule version');
    if (!data) throw new ApiError(409, 'A campanha ainda não possui uma versão inicial das regras. Verifique a migration do Sistema Próprio — RPG.');
    return toVersion(data as RuleVersionRow);
  }

  async function getVersion(campaignId: string, versionId: string) {
    await getCampaign(campaignId);
    const { data, error } = await client.from('campaign_rule_versions')
      .select('id,campaign_id,version,rules,created_at')
      .eq('campaign_id', campaignId)
      .eq('id', versionId)
      .maybeSingle();
    if (error) throwDatabaseError(error, 'load campaign rule version');
    if (!data) throw new ApiError(404, 'Versão de regras não encontrada nesta campanha.');
    return toVersion(data as RuleVersionRow);
  }

  return {
    async getCurrent(campaignId) {
      await getCampaign(campaignId);
      return latestVersion(campaignId);
    },

    getVersion,

    async createVersion(campaignId, ownerId, input) {
      const campaign = await getCampaign(campaignId);
      if (campaign.owner_id !== ownerId) throw new ApiError(403, 'Somente o proprietário pode editar as regras da campanha.');
      let rules: OwnRpgRules;
      try {
        rules = validateOwnRpgRules(input);
      } catch (error) {
        if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
        throw error;
      }
      const current = await latestVersion(campaignId);
      const { data, error } = await writer.from('campaign_rule_versions').insert({
        campaign_id: campaignId,
        version: current.version + 1,
        rules,
        created_by: ownerId
      }).select('id,campaign_id,version,rules,created_at').single();
      if (error) throwDatabaseError(error, 'create campaign rule version');
      return toVersion(data as RuleVersionRow);
    },

    async createCharacter(campaignId, ownerId, input) {
      const campaign = await getCampaign(campaignId);
      const version = await latestVersion(campaignId);
      if (version.id !== input.rulesVersionId) {
        throw new ApiError(409, 'As regras foram atualizadas durante a criação. Recarregue o formulário para usar a nova versão.');
      }
      let choices: OwnRpgChoices;
      try {
        choices = validateOwnRpgChoices(version.rules, input.choices);
      } catch (error) {
        if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
        throw error;
      }

      const equipment = input.choices.equipment ?? [];
      if (!Array.isArray(equipment) || equipment.length > 100) {
        throw new ApiError(422, 'A lista de equipamentos iniciais é inválida.');
      }
      const equipmentQuantities = new Map<string, number>();
      const catalogRows = new Map<string, Record<string, unknown>>();
      for (const selected of equipment) {
        if (!selected || typeof selected.catalogItemId !== 'string'
          || !Number.isSafeInteger(selected.quantity) || selected.quantity < 1 || selected.quantity > 100000) {
          throw new ApiError(422, 'Cada equipamento precisa ter uma quantidade inteira positiva.');
        }
        equipmentQuantities.set(
          selected.catalogItemId,
          (equipmentQuantities.get(selected.catalogItemId) ?? 0) + selected.quantity
        );
      }

      if (equipmentQuantities.size > 0) {
        if (campaign.status !== 'preparation') {
          throw new ApiError(409, 'Equipamentos iniciais só podem ser escolhidos durante a preparação da campanha.');
        }
        const { data: catalog, error } = await client.from('campaign_inventory_catalog')
          .select('id,name,description,category,equipment_type,consumable,weight,value,max_initial_quantity,is_authorized')
          .eq('campaign_id', campaignId)
          .in('id', [...equipmentQuantities.keys()]);
        if (error) throwDatabaseError(error, 'validate initial campaign equipment');
        for (const item of catalog ?? []) catalogRows.set(item.id, item as Record<string, unknown>);
        for (const [catalogItemId, quantity] of equipmentQuantities) {
          const item = catalogRows.get(catalogItemId);
          if (!item || !item.is_authorized) {
            throw new ApiError(422, 'Um dos equipamentos selecionados não está autorizado nesta campanha.');
          }
          if (typeof item.max_initial_quantity === 'number' && quantity > item.max_initial_quantity) {
            throw new ApiError(422, `A quantidade inicial de "${item.name}" excede o limite autorizado.`);
          }
        }
      }

      const totals = calculateOwnRpgBudget(version.rules, choices);
      const attributes = {
        engine: {
          schemaVersion: 1,
          profile: 'own-rpg-v1',
          gameSystemId: campaign.game_system_id,
          rulesetVersionId: campaign.ruleset_version_id,
          rulesetVersionKey: campaign.ruleset_version_key,
          campaignRuleVersionId: version.id,
          stats: choices.attributes,
          skills: choices.skills,
          advantages: choices.advantages,
          disadvantages: choices.disadvantages,
          labels: {
            attributes: Object.fromEntries(version.rules.attributes.map((item) => [item.key, item.label])),
            skills: Object.fromEntries(version.rules.skills.map((item) => [item.key, item.label])),
            advantages: Object.fromEntries(version.rules.advantages.map((item) => [item.key, item.label])),
            disadvantages: Object.fromEntries(version.rules.disadvantages.map((item) => [item.key, item.label]))
          },
          points: totals,
          characterProfile: {
            description: input.description,
            appearance: input.appearance,
            background: input.background
          }
        }
      };
      const { data: created, error: createError } = await client.from('campaign_characters').insert({
        campaign_id: campaignId,
        template_id: null,
        owner_id: ownerId,
        name: input.name,
        race: null,
        character_class: null,
        level: null,
        attributes,
        current_hp: null,
        maximum_hp: null,
        defense: null,
        experience: null,
        notes: null,
        status: 'active'
      }).select('*').single();
      if (createError) throwDatabaseError(createError, 'create campaign character from own rules');
      if (equipmentQuantities.size === 0) return toCampaignCharacter(created as Record<string, unknown>);

      try {
        const itemRows = [...equipmentQuantities.entries()].map(([catalogItemId, quantity]) => {
          const item = catalogRows.get(catalogItemId);
          if (!item) throw new ApiError(409, 'Um item autorizado deixou de estar disponível.');
          return {
            campaign_id: campaignId,
            character_id: created.id,
            owner_id: ownerId,
            catalog_item_id: catalogItemId,
            name: item.name,
            description: item.description,
            category: item.category,
            equipment_type: item.equipment_type,
            consumable: item.consumable,
            weight: item.weight,
            value: item.value,
            quantity,
            location: 'carried',
            state: 'normal'
          };
        });
        const { data: savedItems, error: itemError } = await writer.from('character_inventory_items')
          .insert(itemRows).select('id,catalog_item_id,name,quantity');
        if (itemError) throwDatabaseError(itemError, 'create starting campaign equipment');
        const events = (savedItems ?? []).map((item) => ({
          campaign_id: campaignId,
          character_id: created.id,
          actor_id: ownerId,
          item_id: item.id,
          catalog_item_id: item.catalog_item_id,
          event_type: 'item_adquirido',
          quantity: item.quantity,
          from_location: null,
          to_location: 'carried',
          origin: 'criação de personagem',
          metadata: { itemName: item.name },
          idempotency_key: randomUUID()
        }));
        const { error: eventError } = await writer.from('character_inventory_events').insert(events);
        if (eventError) throwDatabaseError(eventError, 'record starting campaign equipment');
      } catch (error) {
        const { error: cleanupError } = await client.from('campaign_characters')
          .delete().eq('campaign_id', campaignId).eq('id', created.id);
        if (cleanupError) {
          throw new ApiError(500, 'Falha ao finalizar os equipamentos iniciais e não foi possível limpar a ficha incompleta.');
        }
        throw error;
      }
      return toCampaignCharacter(created as Record<string, unknown>);
    }
  };
}
