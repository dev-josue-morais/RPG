import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { createInventoryService } from './inventoryService.js';

const campaignId = '40000000-0000-4000-8000-000000000001';
const characterId = '40000000-0000-4000-8000-000000000002';
const actorId = '40000000-0000-4000-8000-000000000003';
const catalogItemId = '40000000-0000-4000-8000-000000000004';
const itemId = '40000000-0000-4000-8000-000000000005';

const catalogRow = {
  id: catalogItemId,
  campaign_id: campaignId,
  name: 'Poção',
  description: null,
  category: 'consumível',
  equipment_type: 'consumable',
  consumable: true,
  weight: null,
  value: null,
  max_initial_quantity: 3,
  is_authorized: true
};

const inventoryRow = {
  id: itemId,
  campaign_id: campaignId,
  character_id: characterId,
  owner_id: actorId,
  catalog_item_id: catalogItemId,
  name: 'Poção',
  description: null,
  category: 'consumível',
  equipment_type: 'consumable',
  consumable: true,
  weight: null,
  value: null,
  quantity: 2,
  location: 'carried',
  state: 'normal',
  created_at: '2026-12-18T00:00:00.000Z',
  updated_at: '2026-12-18T00:00:00.000Z'
};

class InventoryQuery {
  private readonly filters = new Map<string, unknown>();

  constructor(private readonly table: string) {}

  select() { return this; }
  eq(column: string, value: unknown) { this.filters.set(column, value); return this; }
  order() { return this; }

  async maybeSingle() {
    if (this.table === 'campaigns' && this.filters.get('id') === campaignId) {
      return {
        data: {
          id: campaignId,
          owner_id: actorId,
          ruleset_version_id: '40000000-0000-4000-8000-000000000006',
          status: 'preparation'
        },
        error: null
      };
    }
    if (this.table === 'campaign_characters' && this.filters.get('id') === characterId) {
      return { data: { id: characterId, owner_id: actorId, campaign_id: campaignId }, error: null };
    }
    if (this.table === 'campaign_inventory_catalog' && this.filters.get('id') === catalogItemId) {
      return { data: catalogRow, error: null };
    }
    return { data: null, error: null };
  }
}

function createServiceFixture(rpcError: { code: string } | null = null) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    from(table: string) { return new InventoryQuery(table); }
  } as unknown as SupabaseClient;
  const writer = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return {
        data: rpcError ? null : inventoryRow,
        error: rpcError
      };
    }
  } as unknown as SupabaseClient;
  return { service: createInventoryService(client, writer), rpcCalls };
}

describe('inventory service atomic operations', () => {
  it('uses the database transaction for acquisition and sends the idempotency key', async () => {
    const fixture = createServiceFixture();
    const item = await fixture.service.acquire(
      campaignId, characterId, actorId, catalogItemId, 1, 'acquire-once'
    );

    assert.equal(item.id, itemId);
    assert.equal(fixture.rpcCalls.length, 1);
    assert.deepEqual(fixture.rpcCalls[0], {
      name: 'acquire_campaign_inventory_item',
      args: {
        p_campaign_id: campaignId,
        p_character_id: characterId,
        p_actor_id: actorId,
        p_catalog_item_id: catalogItemId,
        p_quantity: 1,
        p_idempotency_key: 'acquire-once'
      }
    });
  });

  it('uses the same atomic path for item changes and exposes duplicate operations as conflicts', async () => {
    const fixture = createServiceFixture({ code: '23505' });

    await assert.rejects(
      fixture.service.mutate(campaignId, characterId, actorId, itemId, 'consume', 1, 'consume-once'),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
    assert.deepEqual(fixture.rpcCalls, [{
      name: 'mutate_campaign_inventory_item',
      args: {
        p_campaign_id: campaignId,
        p_character_id: characterId,
        p_actor_id: actorId,
        p_item_id: itemId,
        p_action: 'consume',
        p_quantity: 1,
        p_idempotency_key: 'consume-once'
      }
    }]);
  });
});
