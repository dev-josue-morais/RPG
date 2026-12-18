import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../errors/ApiError.js';
import { defaultOwnRpgRules, type OwnRpgRules } from '../engine/rules/ownRpgRules.js';
import { createCharacterService } from './characterService.js';

const campaignId = '50000000-0000-4000-8000-000000000001';
const characterId = '50000000-0000-4000-8000-000000000002';
const ownerId = '50000000-0000-4000-8000-000000000003';
const systemId = '50000000-0000-4000-8000-000000000004';
const rulesetId = '50000000-0000-4000-8000-000000000005';
const ruleVersionId = '50000000-0000-4000-8000-000000000006';
const changedRuleVersionId = '50000000-0000-4000-8000-000000000007';

interface TestEngineData extends Record<string, unknown> {
  schemaVersion: number;
  profile: string;
  campaignRuleVersionId: string;
  stats: Record<string, number>;
  skills: Record<string, number>;
  advantages: Record<string, number>;
  disadvantages: Record<string, number>;
  points: Record<string, number>;
}

interface TestCharacterAttributes extends Record<string, unknown> {
  engine: TestEngineData;
}

function baseAttributes(ruleId = ruleVersionId): TestCharacterAttributes {
  return {
    engine: {
      schemaVersion: 1,
      profile: 'own-rpg-v1',
      campaignRuleVersionId: ruleId,
      stats: { strength: 2 },
      skills: { athletics: 1 },
      advantages: { fieldwise: 1 },
      disadvantages: { frail: 1 },
      points: {
        spent: 5, credits: 2, attributesSpent: 2, skillsSpent: 1,
        advantagesChosen: 1, disadvantagesChosen: 1, remaining: 17
      }
    }
  };
}

class CharacterQuery {
  private readonly filters = new Map<string, unknown>();
  private patch: Record<string, unknown> | null = null;

  constructor(
    private readonly table: string,
    private readonly fixture: CharacterFixture
  ) {}

  select() { return this; }
  eq(column: string, value: unknown) { this.filters.set(column, value); return this; }
  order() { return this; }
  limit() { return this; }
  update(value: Record<string, unknown>) { this.patch = value; return this; }

  async maybeSingle() {
    return { data: this.result(), error: null };
  }

  private result() {
    if (this.table === 'campaigns') {
      return {
        id: campaignId, game_system_id: systemId, ruleset_version_id: rulesetId
      };
    }
    if (this.table === 'campaign_characters') {
      if (this.filters.get('id') !== characterId) return null;
      if (this.patch) {
        this.fixture.persisted = { ...this.fixture.current, ...this.patch };
        return this.fixture.persisted;
      }
      return this.fixture.current;
    }
    if (this.table === 'ruleset_versions') {
      return {
        id: rulesetId, game_system_id: systemId, status: 'published',
        version_key: '1.0', system_data: {}
      };
    }
    if (this.table === 'game_systems') return { id: systemId, slug: 'sistema-proprio-rpg', is_published: true };
    if (this.table === 'campaign_rule_versions') {
      if (this.filters.get('campaign_id') !== campaignId
        || this.filters.get('id') !== ruleVersionId) return null;
      return { id: ruleVersionId, rules: this.fixture.rules };
    }
    return null;
  }
}

interface CharacterFixture {
  rules: OwnRpgRules;
  current: Record<string, unknown>;
  persisted: Record<string, unknown> | null;
  service: ReturnType<typeof createCharacterService>;
}

function createFixture(rules = structuredClone(defaultOwnRpgRules)): CharacterFixture {
  const fixture = {
    rules,
    current: {
      id: characterId,
      campaign_id: campaignId,
      owner_id: ownerId,
      level: 1,
      attributes: baseAttributes()
    },
    persisted: null as Record<string, unknown> | null,
    service: null as unknown as ReturnType<typeof createCharacterService>
  };
  const client = {
    from(table: string) {
      return new CharacterQuery(table, fixture);
    }
  } as unknown as SupabaseClient;
  fixture.service = createCharacterService(client);
  return fixture;
}

function patch(attributes: Record<string, unknown>) {
  return { attributes };
}

describe('campaign own-rules character editing', () => {
  it('recalculates and persists the budget instead of trusting client totals', async () => {
    const fixture = createFixture();
    const attributes = baseAttributes();
    const engine = attributes.engine;
    engine.points = {
      spent: 0, credits: 999, attributesSpent: 0, skillsSpent: 0,
      advantagesChosen: 0, disadvantagesChosen: 0, remaining: 999
    };

    await fixture.service.updateCampaignCharacter(campaignId, characterId, patch(attributes));

    const savedEngine = (fixture.persisted?.attributes as typeof attributes).engine;
    assert.deepEqual(savedEngine.points, {
      spent: 5,
      credits: 2,
      attributesSpent: 2,
      skillsSpent: 1,
      advantagesChosen: 1,
      disadvantagesChosen: 1,
      remaining: 17
    });
    assert.equal(savedEngine.campaignRuleVersionId, ruleVersionId);
  });

  it('recalculates the saved balance when other character fields are edited', async () => {
    const fixture = createFixture();
    fixture.current.attributes = {
      ...baseAttributes(),
      engine: {
        ...baseAttributes().engine,
        points: {
          spent: 0, credits: 0, attributesSpent: 0, skillsSpent: 0,
          advantagesChosen: 0, disadvantagesChosen: 0, remaining: 1000
        }
      }
    };

    await fixture.service.updateCampaignCharacter(campaignId, characterId, { name: 'Nome atualizado' });

    const savedEngine = (fixture.persisted?.attributes as TestCharacterAttributes).engine;
    assert.equal(savedEngine.points.remaining, 17);
    assert.equal(fixture.persisted?.name, 'Nome atualizado');
  });

  it('rejects edits that exceed the budget and does not persist them', async () => {
    const rules = structuredClone(defaultOwnRpgRules);
    rules.startingPoints = 3;
    rules.maximumAttributePoints = 100;
    const fixture = createFixture(rules);
    const attributes = baseAttributes();
    attributes.engine.stats = { strength: 5 };
    attributes.engine.campaignRuleVersionId = changedRuleVersionId;

    await assert.rejects(
      fixture.service.updateCampaignCharacter(campaignId, characterId, patch(attributes)),
      (error: unknown) => error instanceof ApiError && error.statusCode === 422
    );
    assert.equal(fixture.persisted, null);
  });

  it('preserves the stored rule version and rejects unknown choices for that snapshot', async () => {
    const fixture = createFixture();
    const attributes = baseAttributes(changedRuleVersionId);

    await fixture.service.updateCampaignCharacter(campaignId, characterId, patch(attributes));
    const savedEngine = (fixture.persisted?.attributes as typeof attributes).engine;
    assert.equal(savedEngine.campaignRuleVersionId, ruleVersionId);

    const invalid = baseAttributes();
    invalid.engine.stats = { strength: 2, resolve: 1 };
    fixture.persisted = null;
    await assert.rejects(
      fixture.service.updateCampaignCharacter(campaignId, characterId, patch(invalid)),
      (error: unknown) => error instanceof ApiError && error.statusCode === 422
    );
    assert.equal(fixture.persisted, null);
  });

  it('validates and stores attributes added by the character’s custom campaign rules', async () => {
    const rules = structuredClone(defaultOwnRpgRules);
    rules.attributes.push({
      key: 'resolve',
      label: 'Determinação',
      description: 'Firmeza diante de dificuldades.',
      minimum: 0,
      maximum: 3,
      costPerRank: 2,
      enabled: true
    });
    const fixture = createFixture(rules);
    const attributes = baseAttributes();
    attributes.engine.stats = { strength: 2, resolve: 2 };

    await fixture.service.updateCampaignCharacter(campaignId, characterId, patch(attributes));

    const savedEngine = (fixture.persisted?.attributes as typeof attributes).engine;
    assert.deepEqual(savedEngine.stats, { strength: 2, resolve: 2 });
    assert.equal(savedEngine.points.remaining, 13);
  });
});
