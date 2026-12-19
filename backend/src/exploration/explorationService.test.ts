import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { createExplorationService } from './explorationService.js';
import type { ExplorationProposal } from './proposalSchema.js';

const campaignId = '53000000-0000-4000-8000-000000000001';
const characterId = '53000000-0000-4000-8000-000000000002';
const userId = '53000000-0000-4000-8000-000000000003';
const requestId = '53000000-0000-4000-8000-000000000004';
const regionId = '53000000-0000-4000-8000-000000000005';

class FixtureQuery {
  private readonly filters = new Map<string, unknown>();

  constructor(
    private readonly table: string,
    private readonly actorId: string,
    private readonly campaignAvailable: boolean,
    private readonly characterOwnerId: string
  ) {}

  select() { return this; }

  eq(column: string, value: unknown) {
    this.filters.set(column, value);
    return this;
  }

  order() { return this; }
  range() { return this; }
  limit() { return this; }

  async maybeSingle() {
    if (this.table === 'campaigns') {
      return {
        data: this.campaignAvailable && this.filters.get('id') === campaignId ? { id: campaignId } : null,
        error: null
      };
    }
    if (this.table === 'campaign_characters') {
      const visible = this.campaignAvailable
        && this.filters.get('id') === characterId
        && this.filters.get('campaign_id') === campaignId;
      return {
        data: visible
          ? { id: characterId, campaign_id: campaignId, owner_id: this.characterOwnerId }
          : null,
        error: null
      };
    }
    return { data: null, error: null };
  }

  then<TResult1 = { data: unknown[]; error: null }, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve({ data: [], error: null }).then(onfulfilled, onrejected);
  }
}

function createFixture(options: {
  campaignAvailable?: boolean;
  characterOwnerId?: string;
  rpcError?: string;
} = {}) {
  let rpcArgs: Record<string, unknown> | null = null;
  const result = {
    status: 'applied',
    kind: 'region',
    created: true,
    regionId,
    name: 'Reino de Valdoria'
  };
  const userClient = {
    from: (table: string) => new FixtureQuery(
      table,
      userId,
      options.campaignAvailable ?? true,
      options.characterOwnerId ?? userId
    )
  } as unknown as SupabaseClient;
  const writerClient = {
    rpc: async (_name: string, args: Record<string, unknown>) => {
      rpcArgs = args;
      return options.rpcError
        ? { data: null, error: { code: options.rpcError, message: 'database failure' } }
        : { data: result, error: null };
    }
  } as unknown as SupabaseClient;

  return {
    service: createExplorationService(userClient, writerClient),
    get rpcArgs() { return rpcArgs; }
  };
}

const validProposal: ExplorationProposal = {
  status: 'proposal',
  discovery: {
    kind: 'region',
    name: 'Reino de Valdoria',
    description: 'Um reino entre montanhas e rios.'
  }
};

describe('campaign exploration service', () => {
  it('uses the authenticated actor and validated proposal for the trusted atomic RPC', async () => {
    const fixture = createFixture();

    const result = await fixture.service.applyProposal(
      campaignId, userId, characterId, requestId, validProposal
    );

    assert.equal(result.regionId, regionId);
    assert.equal(fixture.rpcArgs?.p_actor_id, userId);
    assert.equal(fixture.rpcArgs?.p_character_id, characterId);
    assert.equal(fixture.rpcArgs?.p_request_id, requestId);
    assert.deepEqual(fixture.rpcArgs?.p_proposal, validProposal);
  });

  it('rejects a character owned by another user before invoking the writer', async () => {
    const fixture = createFixture({ characterOwnerId: '53000000-0000-4000-8000-000000000099' });

    await assert.rejects(
      fixture.service.applyProposal(campaignId, userId, characterId, requestId, validProposal),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
    assert.equal(fixture.rpcArgs, null);
  });

  it('rejects a campaign the user cannot read', async () => {
    const fixture = createFixture({ campaignAvailable: false });

    await assert.rejects(
      fixture.service.getState(campaignId, userId, characterId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
  });

  it('recovers an empty persisted state for a member-owned character', async () => {
    const fixture = createFixture();

    const state = await fixture.service.getState(campaignId, userId, characterId);

    assert.equal(state.currentRegion, null);
    assert.equal(state.currentZone, null);
    assert.deepEqual(state.knownRegions, []);
    assert.deepEqual(state.knownZones, []);
    assert.deepEqual(state.knownPlaces, []);
    assert.deepEqual(state.knownConnections, []);
    assert.deepEqual(state.recentEvents, []);
    assert.equal(state.memorySummary, '');
  });

  it('does not send clarification responses to the persistence RPC', async () => {
    const fixture = createFixture();
    const proposal: ExplorationProposal = {
      status: 'clarification_required',
      question: 'Qual caminho você quer seguir?'
    };

    await assert.rejects(
      fixture.service.applyProposal(campaignId, userId, characterId, requestId, proposal),
      (error: unknown) => error instanceof ApiError && error.statusCode === 422
    );
    assert.equal(fixture.rpcArgs, null);
  });

  it('maps stale or cross-campaign state rejection to a conflict', async () => {
    const fixture = createFixture({ rpcError: '22023' });

    await assert.rejects(
      fixture.service.applyProposal(campaignId, userId, characterId, requestId, validProposal),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
  });
});
