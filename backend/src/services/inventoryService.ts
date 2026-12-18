import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';

export type InventoryLocation = 'equipped' | 'carried' | 'stored';
export type InventoryEquipmentType = 'none' | 'weapon' | 'armor' | 'tool' | 'backpack' | 'consumable' | 'currency' | 'survival' | 'special';
export type InventoryEventType =
  | 'item_adquirido' | 'item_consumido' | 'item_descartado' | 'item_equipado'
  | 'item_desequipado' | 'quantidade_alterada' | 'item_transferido' | 'item_guardado';

export interface InventoryCatalogItem {
  id: string;
  campaignId: string;
  rulesetVersionId: string;
  compendiumEntryId: string | null;
  name: string;
  description: string | null;
  category: string;
  equipmentType: InventoryEquipmentType;
  consumable: boolean;
  weight: number | null;
  value: number | null;
  maxInitialQuantity: number | null;
  isAuthorized: boolean;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  campaignId: string;
  characterId: string;
  catalogItemId: string | null;
  name: string;
  description: string | null;
  category: string;
  equipmentType: InventoryEquipmentType;
  consumable: boolean;
  weight: number | null;
  value: number | null;
  quantity: number;
  location: InventoryLocation;
  state: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryEvent {
  id: string;
  campaignId: string;
  characterId: string;
  itemId: string | null;
  catalogItemId: string | null;
  eventType: InventoryEventType;
  quantity: number;
  fromLocation: string | null;
  toLocation: string | null;
  origin: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface InventoryService {
  listCatalog(campaignId: string): Promise<InventoryCatalogItem[]>;
  configureCatalog(campaignId: string, ownerId: string, input: Omit<InventoryCatalogItem, 'id'|'campaignId'|'createdAt'>): Promise<InventoryCatalogItem>;
  listItems(campaignId: string, characterId: string): Promise<InventoryItem[]>;
  listEvents(campaignId: string, characterId: string): Promise<InventoryEvent[]>;
  acquire(campaignId: string, characterId: string, actorId: string, catalogItemId: string, quantity: number, idempotencyKey?: string): Promise<InventoryItem>;
  mutate(campaignId: string, characterId: string, actorId: string, itemId: string, action: 'consume'|'equip'|'unequip'|'store'|'discard', quantity?: number, idempotencyKey?: string): Promise<InventoryItem>;
}

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '23505') throw new ApiError(409, 'Esta operação de inventário já foi registrada.');
  if (error.code === '23514') throw new ApiError(422, 'A operação de inventário não passou pela validação.');
  if (error.code === 'P0002') throw new ApiError(404, 'Personagem ou item de inventário não encontrado.');
  if (error.code === '55000') throw new ApiError(409, 'A operação não está disponível no estado atual da campanha.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function catalogRow(row: Record<string, unknown>): InventoryCatalogItem {
  return {
    id: row.id as string,
    campaignId: row.campaign_id as string,
    rulesetVersionId: row.ruleset_version_id as string,
    compendiumEntryId: row.compendium_entry_id as string|null,
    name: row.name as string,
    description: row.description as string|null,
    category: row.category as string,
    equipmentType: row.equipment_type as InventoryEquipmentType,
    consumable: row.consumable as boolean,
    weight: row.weight === null ? null : Number(row.weight),
    value: row.value === null ? null : Number(row.value),
    maxInitialQuantity: row.max_initial_quantity as number|null,
    isAuthorized: row.is_authorized as boolean,
    createdAt: row.created_at as string
  };
}

function itemRow(row: Record<string, unknown>): InventoryItem {
  return {
    id: row.id as string,
    campaignId: row.campaign_id as string,
    characterId: row.character_id as string,
    catalogItemId: row.catalog_item_id as string|null,
    name: row.name as string,
    description: row.description as string|null,
    category: row.category as string,
    equipmentType: row.equipment_type as InventoryEquipmentType,
    consumable: row.consumable as boolean,
    weight: row.weight === null ? null : Number(row.weight),
    value: row.value === null ? null : Number(row.value),
    quantity: row.quantity as number,
    location: row.location as InventoryLocation,
    state: row.state as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string
  };
}

export function createInventoryService(client: SupabaseClient, writer: SupabaseClient): InventoryService {
  async function ensureMember(campaignId: string) {
    const { data, error } = await client.from('campaigns')
      .select('id,owner_id,ruleset_version_id,status').eq('id', campaignId).maybeSingle();
    if (error) throwDatabaseError(error, 'check campaign inventory membership');
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    return data;
  }

  async function ensureOwner(campaignId: string, ownerId: string) {
    const campaign = await ensureMember(campaignId);
    if (campaign.owner_id !== ownerId) throw new ApiError(403, 'Somente o proprietário pode configurar os recursos iniciais.');
    if (campaign.status !== 'preparation') {
      throw new ApiError(409, 'Os recursos iniciais só podem ser configurados antes de iniciar a campanha.');
    }
    return campaign;
  }

  async function ensureCharacter(campaignId: string, characterId: string, ownerId?: string) {
    let query = client.from('campaign_characters').select('id,owner_id,campaign_id')
      .eq('campaign_id', campaignId).eq('id', characterId);
    const { data, error } = await query.maybeSingle();
    if (error) throwDatabaseError(error, 'check inventory character');
    if (!data || (ownerId && data.owner_id !== ownerId)) {
      throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
    }
    return data;
  }

  function inventoryResult(value: unknown, operation: string) {
    if (!isRecord(value)) throw new Error(`Resposta inválida do banco na operação "${operation}".`);
    return itemRow(value);
  }

  return {
    async listCatalog(campaignId) {
      await ensureMember(campaignId);
      const { data, error } = await client.from('campaign_inventory_catalog')
        .select('*').eq('campaign_id', campaignId).order('name');
      if (error) throwDatabaseError(error, 'list inventory catalog');
      return (data ?? []).map(catalogRow);
    },
    async configureCatalog(campaignId, ownerId, input) {
      await ensureOwner(campaignId, ownerId);
      const campaign = await ensureMember(campaignId);
      if (input.rulesetVersionId !== campaign.ruleset_version_id) {
        throw new ApiError(422, 'O catálogo deve usar o ruleset da campanha.');
      }
      if (input.compendiumEntryId) {
        const entry = await client.from('compendium_entries')
          .select('id,ruleset_version_id').eq('id', input.compendiumEntryId).maybeSingle();
        if (entry.error) throwDatabaseError(entry.error, 'validate inventory compendium item');
        if (!entry.data || entry.data.ruleset_version_id !== input.rulesetVersionId) {
          throw new ApiError(422, 'O item do compêndio não pertence ao ruleset da campanha.');
        }
      }
      const { data, error } = await writer.from('campaign_inventory_catalog').insert({
        campaign_id: campaignId,
        ruleset_version_id: input.rulesetVersionId,
        compendium_entry_id: input.compendiumEntryId,
        name: input.name,
        description: input.description,
        category: input.category,
        equipment_type: input.equipmentType,
        consumable: input.consumable,
        weight: input.weight,
        value: input.value,
        max_initial_quantity: input.maxInitialQuantity,
        is_authorized: input.isAuthorized
      }).select('*').single();
      if (error) throwDatabaseError(error, 'configure inventory catalog');
      return catalogRow(data);
    },
    async listItems(campaignId, characterId) {
      await ensureMember(campaignId);
      await ensureCharacter(campaignId, characterId);
      const { data, error } = await client.from('character_inventory_items')
        .select('*').eq('campaign_id', campaignId).eq('character_id', characterId).order('name');
      if (error) throwDatabaseError(error, 'list character inventory');
      return (data ?? []).map(itemRow);
    },
    async listEvents(campaignId, characterId) {
      await ensureMember(campaignId);
      await ensureCharacter(campaignId, characterId);
      const { data, error } = await client.from('character_inventory_events')
        .select('*').eq('campaign_id', campaignId).eq('character_id', characterId).order('created_at', { ascending: false });
      if (error) throwDatabaseError(error, 'list character inventory events');
      return (data ?? []).map((row) => ({
        id: row.id,
        campaignId: row.campaign_id,
        characterId: row.character_id,
        itemId: row.item_id,
        catalogItemId: row.catalog_item_id,
        eventType: row.event_type,
        quantity: row.quantity,
        fromLocation: row.from_location,
        toLocation: row.to_location,
        origin: row.origin,
        metadata: row.metadata as Record<string, unknown>,
        createdAt: row.created_at
      }));
    },
    async acquire(campaignId, characterId, actorId, catalogItemId, quantity, idempotencyKey) {
      const campaign = await ensureMember(campaignId);
      if (campaign.status !== 'preparation') {
        throw new ApiError(409, 'A seleção de recursos iniciais terminou quando a campanha foi iniciada.');
      }
      await ensureCharacter(campaignId, characterId, actorId);
      if (!Number.isSafeInteger(quantity) || quantity < 1) throw new ApiError(422, 'A quantidade adquirida deve ser positiva.');
      const catalog = await client.from('campaign_inventory_catalog')
        .select('*').eq('campaign_id', campaignId).eq('id', catalogItemId).maybeSingle();
      if (catalog.error) throwDatabaseError(catalog.error, 'load authorized inventory item');
      if (!catalog.data || !catalog.data.is_authorized) throw new ApiError(422, 'Este item não está autorizado na campanha.');
      if (catalog.data.max_initial_quantity !== null && quantity > catalog.data.max_initial_quantity) {
        throw new ApiError(422, 'A quantidade excede o limite inicial autorizado.');
      }
      const { data, error } = await writer.rpc('acquire_campaign_inventory_item', {
        p_campaign_id: campaignId,
        p_character_id: characterId,
        p_actor_id: actorId,
        p_catalog_item_id: catalogItemId,
        p_quantity: quantity,
        p_idempotency_key: idempotencyKey ?? null
      });
      if (error) throwDatabaseError(error, 'acquire inventory item atomically');
      return inventoryResult(data, 'acquire inventory item atomically');
    },
    async mutate(campaignId, characterId, actorId, itemId, action, quantity = 1, idempotencyKey) {
      await ensureMember(campaignId);
      await ensureCharacter(campaignId, characterId, actorId);
      if (!Number.isSafeInteger(quantity) || quantity < 1) throw new ApiError(422, 'A quantidade deve ser positiva.');
      const { data, error } = await writer.rpc('mutate_campaign_inventory_item', {
        p_campaign_id: campaignId,
        p_character_id: characterId,
        p_actor_id: actorId,
        p_item_id: itemId,
        p_action: action,
        p_quantity: quantity,
        p_idempotency_key: idempotencyKey ?? null
      });
      if (error) throwDatabaseError(error, 'mutate inventory item atomically');
      return inventoryResult(data, 'mutate inventory item atomically');
    }
  };
}
