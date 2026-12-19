import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiProvider } from '../ai/provider.js';
import { ApiError } from '../errors/ApiError.js';
import { createCampaignNpcService } from './npcService.js';

function queryResult(data: unknown) {
  const result = { data, error: null };
  const query = {
    select: () => query,
    eq: () => query,
    limit: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result)
  };
  return query;
}

function makeClient(options: {
  ownerId?: string;
  existing?: Array<{ name: string; category: string; description: string }>;
  commandResult?: Record<string, unknown>;
}) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      if (table === 'campaigns') return queryResult(options.ownerId ? { owner_id: options.ownerId } : null);
      if (table === 'campaign_npcs') return queryResult(options.existing ?? []);
      throw new Error(`Unexpected table: ${table}`);
    },
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      return { data: options.commandResult ?? { proposalId: '55000000-0000-4000-8000-000000000001' }, error: null };
    }
  };
  return { client: client as unknown as SupabaseClient, rpcCalls };
}

const validProposal = {
  npc: {
    name: 'Saira',
    category: 'merchant',
    description: 'Uma comerciante cautelosa.',
    narrativeTraits: ['Observadora'],
    mechanics: { barterStyle: 'prefers favors' },
    motivations: [{ title: 'Find the caravan', description: 'Discover what happened to the missing traders.' }]
  }
};

describe('campaign NPC proposals', () => {
  it('rejects invalid model output without persisting it', async () => {
    const userId = '55000000-0000-4000-8000-000000000002';
    const { client, rpcCalls } = makeClient({ ownerId: userId });
    const provider: AiProvider = {
      name: 'test',
      generate: async () => JSON.stringify({ ...validProposal, npc: { ...validProposal.npc, id: '55000000-0000-4000-8000-000000000003' } }),
      generateJson: async () => JSON.stringify({ ...validProposal, npc: { ...validProposal.npc, id: '55000000-0000-4000-8000-000000000003' } })
    };
    const service = createCampaignNpcService(client, client, provider);

    await assert.rejects(
      service.generateProposal('55000000-0000-4000-8000-000000000004', userId, '55000000-0000-4000-8000-000000000005', 'Create a merchant', null),
      (error: unknown) => error instanceof ApiError && error.statusCode === 502
    );
    assert.equal(rpcCalls.length, 0);
  });

  it('authorizes the campaign owner and persists only the validated proposal', async () => {
    const userId = '55000000-0000-4000-8000-000000000012';
    const { client, rpcCalls } = makeClient({ ownerId: userId });
    const provider: AiProvider = {
      name: 'test',
      generate: async () => JSON.stringify(validProposal),
      generateJson: async () => JSON.stringify(validProposal)
    };
    const service = createCampaignNpcService(client, client, provider);

    const result = await service.generateProposal(
      '55000000-0000-4000-8000-000000000014',
      userId,
      '55000000-0000-4000-8000-000000000015',
      'Create a merchant',
      null
    );

    assert.equal(result.status, 'pending');
    assert.equal(result.draft.name, 'Saira');
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].name, 'apply_campaign_npc_command');
    assert.deepEqual((rpcCalls[0].args.p_payload as Record<string, unknown>).draft, validProposal.npc);
  });

  it('rejects an equivalent NPC already present before saving a proposal', async () => {
    const userId = '55000000-0000-4000-8000-000000000022';
    const { client, rpcCalls } = makeClient({
      ownerId: userId,
      existing: [{ name: 'saira', category: 'merchant', description: 'Already discovered.' }]
    });
    const provider: AiProvider = {
      name: 'test',
      generate: async () => JSON.stringify(validProposal),
      generateJson: async () => JSON.stringify(validProposal)
    };
    const service = createCampaignNpcService(client, client, provider);

    await assert.rejects(
      service.generateProposal('55000000-0000-4000-8000-000000000024', userId, '55000000-0000-4000-8000-000000000025', 'Create a merchant', null),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
    assert.equal(rpcCalls.length, 0);
  });

  it('blocks proposal generation for campaign members who are not the master', async () => {
    const userId = '55000000-0000-4000-8000-000000000032';
    const { client, rpcCalls } = makeClient({ ownerId: '55000000-0000-4000-8000-000000000033' });
    const provider: AiProvider = {
      name: 'test',
      generate: async () => JSON.stringify(validProposal),
      generateJson: async () => JSON.stringify(validProposal)
    };
    const service = createCampaignNpcService(client, client, provider);

    await assert.rejects(
      service.generateProposal('55000000-0000-4000-8000-000000000034', userId, '55000000-0000-4000-8000-000000000035', 'Create a merchant', null),
      (error: unknown) => error instanceof ApiError && error.statusCode === 403
    );
    assert.equal(rpcCalls.length, 0);
  });
});
