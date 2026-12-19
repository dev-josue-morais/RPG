import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, it } from 'node:test';
import { ApiError } from '../errors/ApiError.js';
import { createCombatService } from './combatService.js';

const campaignId = 'c0000000-0000-4000-8000-000000000001';
const actorId = 'c0000000-0000-4000-8000-000000000002';
const requestId = 'c0000000-0000-4000-8000-000000000003';
const encounterId = 'c0000000-0000-4000-8000-000000000004';
const participantId = 'c0000000-0000-4000-8000-000000000005';

function createClients(options: {
  campaignVisible?: boolean;
  rpcError?: { code: string };
  rpcResult?: Record<string, unknown>;
} = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      return { data: options.campaignVisible === false ? null : { id: campaignId }, error: null };
    }
  };
  const userClient = {
    from() { return query; }
  } as unknown as SupabaseClient;
  const writerClient = {
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      if (options.rpcError) return { data: null, error: options.rpcError };
      return {
        data: options.rpcResult ?? { encounterId, command: args.p_command },
        error: null
      };
    }
  } as unknown as SupabaseClient;
  return { userClient, writerClient, calls };
}

describe('combat service', () => {
  it('sends an encounter creation command with the authenticated actor and campaign scope', async () => {
    const fixture = createClients();
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    const result = await service.createEncounter(campaignId, actorId, requestId, {
      regionId: null,
      zoneId: null,
      placeId: null
    });

    assert.equal(result.encounterId, encounterId);
    assert.deepEqual(fixture.calls, [{
      name: 'apply_campaign_combat_command',
      args: {
        p_campaign_id: campaignId,
        p_actor_id: actorId,
        p_request_id: requestId,
        p_command: 'create_encounter',
        p_payload: { regionId: null, zoneId: null, placeId: null }
      }
    }]);
  });

  it('registers manual initiative without selecting a game-system formula', async () => {
    const fixture = createClients();
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    await service.registerInitiative(campaignId, encounterId, actorId, requestId, participantId, 17);

    assert.equal(fixture.calls[0].args.p_command, 'register_initiative');
    assert.deepEqual(fixture.calls[0].args.p_payload, {
      encounterId,
      participantId,
      score: 17
    });
  });

  it('adds a campaign NPC through the dedicated trusted combat adapter', async () => {
    const fixture = createClients({
      rpcResult: { encounterId, command: 'add_npc_participant', participantId }
    });
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    await service.addNpcParticipant(campaignId, encounterId, actorId, requestId, participantId);

    assert.deepEqual(fixture.calls, [{
      name: 'add_campaign_npc_combat_participant',
      args: {
        p_campaign_id: campaignId,
        p_encounter_id: encounterId,
        p_actor_id: actorId,
        p_request_id: requestId,
        p_npc_id: participantId
      }
    }]);
  });

  it('reports initiative calculation as pending until a campaign rule is configured', async () => {
    const fixture = createClients();
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    await assert.rejects(
      service.calculateInitiative(campaignId, encounterId, actorId, requestId, participantId),
      (error: unknown) => error instanceof ApiError
        && error.statusCode === 422
        && /ainda não foi configurado/.test(error.message)
    );
    assert.deepEqual(fixture.calls, []);
  });

  it('rejects inaccessible campaigns before calling the trusted writer', async () => {
    const fixture = createClients({ campaignVisible: false });
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    await assert.rejects(
      service.createEncounter(campaignId, actorId, requestId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
    assert.deepEqual(fixture.calls, []);
  });

  it('maps rejected state transitions to a conflict for clients', async () => {
    const fixture = createClients({ rpcError: { code: '55000' } });
    const service = createCombatService(fixture.userClient, fixture.writerClient);

    await assert.rejects(
      service.startEncounter(campaignId, encounterId, actorId, requestId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
  });
});
