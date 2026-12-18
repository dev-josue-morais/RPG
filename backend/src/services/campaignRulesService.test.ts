import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { defaultOwnRpgRules } from '../engine/rules/ownRpgRules.js';
import { createCampaignRulesService } from './campaignRulesService.js';

const campaignId = '30000000-0000-4000-8000-000000000001';
const ownerId = '30000000-0000-4000-8000-000000000002';
const systemId = '30000000-0000-4000-8000-000000000003';
const rulesetId = '30000000-0000-4000-8000-000000000004';
const campaignRuleVersionId = '30000000-0000-4000-8000-000000000005';

class RulesQuery {
  private readonly filters = new Map<string, unknown>();
  private inserted: Record<string, unknown> | null = null;

  constructor(
    private readonly table: string,
    private readonly insertCharacter: (values: Record<string, unknown>) => Record<string, unknown>
  ) {}

  select() { return this; }
  eq(column: string, value: unknown) { this.filters.set(column, value); return this; }
  order() { return this; }
  limit() { return this; }
  in() { return this; }
  insert(values: Record<string, unknown>) {
    this.inserted = values;
    return this;
  }

  private result() {
    if (this.table === 'campaigns' && this.filters.get('id') === campaignId) {
      return {
        id: campaignId, owner_id: ownerId, game_system_id: systemId,
        ruleset_version_id: rulesetId, status: 'preparation'
      };
    }
    if (this.table === 'game_systems') return { slug: 'sistema-proprio-rpg' };
    if (this.table === 'ruleset_versions') return { version_key: '1.0' };
    if (this.table === 'campaign_rule_versions') {
      if (this.filters.get('id') && this.filters.get('id') !== campaignRuleVersionId) return null;
      return {
        id: campaignRuleVersionId,
        campaign_id: campaignId,
        version: 1,
        rules: structuredClone(defaultOwnRpgRules),
        created_at: '2026-12-18T00:00:00.000Z'
      };
    }
    if (this.table === 'campaign_characters' && this.inserted) {
      return this.insertCharacter(this.inserted);
    }
    return null;
  }

  async maybeSingle() {
    return { data: this.result(), error: null };
  }

  async single() {
    return { data: this.result(), error: null };
  }
}

function createServiceFixture() {
  let insertedCharacter: Record<string, unknown> | null = null;
  const client = {
    from(table: string) {
      return new RulesQuery(table, (values) => {
        insertedCharacter = {
          id: '30000000-0000-4000-8000-000000000006',
          ...values,
          created_at: '2026-12-18T00:00:00.000Z',
          updated_at: '2026-12-18T00:00:00.000Z'
        };
        return insertedCharacter;
      });
    }
  } as unknown as SupabaseClient;
  return {
    service: createCampaignRulesService(client, client),
    get insertedCharacter() { return insertedCharacter; }
  };
}

function validInput(rulesVersionId = campaignRuleVersionId) {
  return {
    name: 'Aventureira',
    description: 'Exploradora',
    appearance: null,
    background: null,
    rulesVersionId,
    choices: {
      attributes: { strength: 2 },
      skills: { athletics: 1 },
      advantages: { fieldwise: 1 },
      disadvantages: { frail: 1 }
    }
  };
}

describe('campaign own-rules character creation service', () => {
  it('loads the requested immutable campaign rules version', async () => {
    const fixture = createServiceFixture();
    const version = await fixture.service.getVersion(campaignId, campaignRuleVersionId);

    assert.equal(version.id, campaignRuleVersionId);
    assert.equal(version.version, 1);
    assert.deepEqual(version.rules, defaultOwnRpgRules);
    await assert.rejects(
      fixture.service.getVersion(campaignId, '30000000-0000-4000-8000-000000000099'),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
  });

  it('uses the campaign snapshot and calculates the saved budget on the server', async () => {
    const fixture = createServiceFixture();
    const character = await fixture.service.createCharacter(campaignId, ownerId, validInput());
    const attributes = character.attributes as {
      engine: { campaignRuleVersionId: string; points: { spent: number; credits: number; remaining: number } }
    };

    assert.equal(attributes.engine.campaignRuleVersionId, campaignRuleVersionId);
    assert.deepEqual(attributes.engine.points, {
      spent: 5,
      credits: 2,
      attributesSpent: 2,
      skillsSpent: 1,
      advantagesChosen: 1,
      disadvantagesChosen: 1,
      remaining: 17
    });
    assert.equal(fixture.insertedCharacter?.campaign_id, campaignId);
  });

  it('rejects a rule-version ID from another campaign before saving', async () => {
    const fixture = createServiceFixture();

    await assert.rejects(
      fixture.service.createCharacter(campaignId, ownerId, validInput('30000000-0000-4000-8000-000000000099')),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
    assert.equal(fixture.insertedCharacter, null);
  });

  it('allows only the campaign owner to publish the next rule version', async () => {
    const fixture = createServiceFixture();

    await assert.rejects(
      fixture.service.createVersion(campaignId, '30000000-0000-4000-8000-000000000099', defaultOwnRpgRules),
      (error: unknown) => error instanceof ApiError && error.statusCode === 403
    );
  });

  it('rejects client-supplied costs and balance instead of trusting them', async () => {
    const fixture = createServiceFixture();
    const forgedChoices = {
      ...validInput().choices,
      pointsSpent: 0,
      remainingPoints: 999
    };

    await assert.rejects(
      fixture.service.createCharacter(campaignId, ownerId, {
        ...validInput(),
        choices: forgedChoices
      }),
      (error: unknown) => error instanceof ApiError && error.statusCode === 422
    );
    assert.equal(fixture.insertedCharacter, null);
  });
});
