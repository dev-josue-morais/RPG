import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateCharacterCreationChoices, validateCharacterCreationSchema } from './characters/creationSchema.js';
import { readCharacterRuleSheet } from './characters/characterSheet.js';
import { runCharacterCheck } from './checks/checkRunner.js';
import { DiceExpressionError, parseDiceExpression, rollDice } from './dice/roller.js';
import { ExperimentalDemoRulesAdapter } from './rules/experimentalDemoAdapter.js';
import { Dnd5e2014Adapter } from './rules/dnd5e2014Adapter.js';
import { resolveRulesAdapter } from './rules/adapterRegistry.js';
import { Tormenta20Jda2022Adapter } from './rules/tormenta20Jda2022Adapter.js';

describe('dynamic character creation schemas', () => {
  const schema = {
    rulesetVersionId: 'creation-ruleset',
    schemaVersion: 1,
    availability: { status: 'available' as const },
    steps: [{
      id: 'choices',
      title: 'Choices',
      fields: [
        {
          id: 'origin',
          type: 'single-select' as const,
          label: 'Origin',
          required: true,
          options: [{ id: 'city', label: 'City' }, { id: 'wild', label: 'Wilds' }]
        },
        {
          id: 'path',
          type: 'single-select' as const,
          label: 'Path',
          required: true,
          dependsOn: [{ fieldId: 'origin', operator: 'is-set' as const, value: true }],
          options: [
            { id: 'scribe', label: 'Scribe', dependsOn: [{ fieldId: 'origin', operator: 'equals' as const, value: 'city' }] },
            { id: 'tracker', label: 'Tracker', dependsOn: [{ fieldId: 'origin', operator: 'equals' as const, value: 'wild' }] }
          ]
        },
        {
          id: 'tags',
          type: 'multi-select' as const,
          label: 'Tags',
          required: true,
          minimumSelections: 1,
          maximumSelections: 1,
          options: [
            { id: 'lore', label: 'Lore', dependsOn: [{ fieldId: 'origin', operator: 'equals' as const, value: 'city' }] },
            { id: 'tracking', label: 'Tracking', dependsOn: [{ fieldId: 'origin', operator: 'equals' as const, value: 'wild' }] }
          ]
        }
      ]
    }]
  };

  it('validates option IDs, dependencies, limits, and ruleset identity', () => {
    validateCharacterCreationSchema(schema, 'creation-ruleset');
    validateCharacterCreationChoices(schema, { origin: 'city', path: 'scribe', tags: ['lore'] });
    assert.throws(
      () => validateCharacterCreationChoices(schema, { origin: 'city', path: 'tracker', tags: ['lore'] }),
      /não é válida/
    );
    assert.throws(
      () => validateCharacterCreationChoices(schema, { origin: 'city', path: 'scribe', tags: ['unknown'] }),
      /não são válidas/
    );
    assert.throws(
      () => validateCharacterCreationChoices(schema, { origin: 'city', path: 'scribe', tags: ['lore', 'unknown'] }),
      /quantidade ou as opções/
    );
    assert.throws(() => validateCharacterCreationSchema(schema, 'other-ruleset'), /não corresponde/);

    const forwardDependency = {
      ...schema,
      steps: [{
        ...schema.steps[0],
        fields: [schema.steps[0].fields[1], schema.steps[0].fields[0]]
      }]
    };
    assert.throws(() => validateCharacterCreationSchema(forwardDependency, 'creation-ruleset'), /dependência declarada/);
  });

  it('blocks incomplete schemas and continues to read unversioned legacy sheets', () => {
    const incomplete = {
      rulesetVersionId: 'creation-ruleset',
      schemaVersion: 1,
      availability: { status: 'incomplete' as const, reason: 'Missing validated data.' },
      steps: []
    };
    assert.throws(() => validateCharacterCreationChoices(incomplete, {}), /Missing validated data/);
    assert.deepEqual(readCharacterRuleSheet({ strength: 12, modifier: 2 }), {
      stats: { strength: 12 },
      trainedSkills: [],
      trainedResistances: []
    });
  });
});

describe('dice roller', () => {
  it('accepts supported dice and returns individual reproducible results', () => {
    const supported = [
      ['1d4', 3],
      ['1d6', 4],
      ['1d8', 5],
      ['1d10', 6],
      ['1d12', 7],
      ['1d20', 11],
      ['1d100', 51]
    ] as const;
    for (const [expression, expected] of supported) {
      assert.deepEqual(rollDice(expression, () => 0.5), {
        expression,
        rolls: [expected],
        modifier: 0,
        total: expected
      });
    }
  });

  it('supports multiple dice and signed modifiers', () => {
    assert.deepEqual(rollDice(' 2d6+3 ', () => 0.5), {
      expression: '2d6+3',
      rolls: [4, 4],
      modifier: 3,
      total: 11
    });
    assert.deepEqual(rollDice('1d20-2', () => 0.5), {
      expression: '1d20-2',
      rolls: [11],
      modifier: -2,
      total: 9
    });
    assert.equal(parseDiceExpression('4d6').count, 4);
  });

  it('rejects malformed expressions, unsupported dice, excessive counts and modifiers', () => {
    for (const expression of ['0d6', '1d3', '101d6', '1d20+100001', '1d20+1+2', 'd20', '1d20/2']) {
      assert.throws(() => rollDice(expression), DiceExpressionError, expression);
    }
  });

  it('rejects invalid random-source values', () => {
    assert.throws(() => rollDice('1d6', () => 1), RangeError);
    assert.throws(() => rollDice('1d6', () => Number.NaN), RangeError);
  });
});

describe('generic character checks', () => {
  const adapter = new ExperimentalDemoRulesAdapter('demo-system', 'demo-ruleset');

  it('uses the injected adapter formula and reports positive and negative margins', () => {
    const success = runCharacterCheck(adapter, {
      characterId: 'character',
      level: null,
      kind: 'attribute',
      attribute: 'strength',
      attributes: { strength: 3, modifier: 2 },
      difficulty: 6,
      diceExpression: '1d4',
      rulesetVersionId: 'demo-ruleset'
    }, () => 0);
    assert.equal(success.baseValue, 3);
    assert.equal(success.modifiers, 2);
    assert.equal(success.finalResult, 6);
    assert.equal(success.success, true);
    assert.equal(success.margin, 0);

    const failure = runCharacterCheck(adapter, {
      characterId: 'character',
      level: null,
      kind: 'attribute',
      attribute: 'strength',
      attributes: { strength: 3, modifier: 2 },
      difficulty: 7,
      diceExpression: '1d4',
      rulesetVersionId: 'demo-ruleset'
    }, () => 0);
    assert.equal(failure.outcome, 'failure');
    assert.equal(failure.margin, -1);
  });

  it('rejects attributes without stored numeric values and mismatched ruleset versions', () => {
    assert.throws(() => runCharacterCheck(adapter, {
      characterId: 'character',
      level: null,
      kind: 'attribute',
      attribute: 'strength',
      attributes: {},
      difficulty: 10,
      rulesetVersionId: 'demo-ruleset'
    }));
    assert.throws(() => runCharacterCheck(adapter, {
      characterId: 'character',
      level: null,
      kind: 'attribute',
      attribute: 'strength',
      attributes: { strength: 3 },
      difficulty: 10,
      rulesetVersionId: 'another-ruleset'
    }), /não corresponde/);
  });
});

describe('D&D 5e 2014 / SRD 5.1 adapter', () => {
  const adapter = new Dnd5e2014Adapter('dnd-id', 'dnd-ruleset');
  const stats = {
    engine: {
      schemaVersion: 1,
      stats: { strength: 15, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 8, charisma: 13 },
      trainedSkills: ['athletics'],
      trainedResistances: ['strength']
    }
  };

  it('selects by the exact published version and marks creation incomplete', () => {
    const selected = resolveRulesAdapter({
      gameSystemId: 'dnd-id',
      gameSystemSlug: 'dnd-5e',
      rulesetVersionId: 'dnd-ruleset',
      versionKey: '2014-srd-5.1',
      systemData: {}
    });
    assert.equal(selected?.adapterId, adapter.adapterId);
    assert.equal(adapter.getCharacterCreationSchema()?.availability.status, 'incomplete');
    assert.equal(resolveRulesAdapter({
      gameSystemId: 'dnd-id',
      gameSystemSlug: 'dnd-5e',
      rulesetVersionId: 'dnd-2024-ruleset',
      versionKey: '2024-srd',
      systemData: {}
    }), null);
  });

  it('calculates ability modifiers, skill proficiency, saving throw proficiency and margins', () => {
    const skill = runCharacterCheck(adapter, {
      characterId: 'character',
      level: 5,
      kind: 'skill',
      attribute: 'athletics',
      attributes: stats,
      difficulty: 15,
      rulesetVersionId: 'dnd-ruleset'
    }, () => 0.45);
    assert.equal(skill.baseValue, 2);
    assert.deepEqual(skill.modifierBreakdown, [{ label: 'Proficiência', value: 3 }]);
    assert.equal(skill.finalResult, 15);
    assert.equal(skill.success, true);
    assert.equal(skill.margin, 0);

    const resistance = runCharacterCheck(adapter, {
      characterId: 'character',
      level: 5,
      kind: 'resistance',
      attribute: 'strength',
      attributes: stats,
      difficulty: 16,
      rulesetVersionId: 'dnd-ruleset'
    }, () => 0.45);
    assert.equal(resistance.finalResult, 15);
    assert.equal(resistance.margin, -1);
    assert.equal(resistance.success, false);
  });

  it('rejects unknown check keys, client-controlled formulas and invalid stored training', () => {
    assert.throws(() => runCharacterCheck(adapter, {
      characterId: 'character',
      level: 1,
      kind: 'attribute',
      attribute: 'made-up',
      attributes: stats,
      difficulty: 10,
      diceExpression: '1d20+99',
      rulesetVersionId: 'dnd-ruleset'
    }), /não pertence/);
    assert.throws(() => adapter.validateAttributes({
      engine: { stats: { strength: 15 }, trainedSkills: ['invented-skill'] }
    }), /não pertence/);
  });

  it('requires a complete, correctly versioned playable sheet before persistence', () => {
    assert.doesNotThrow(() => adapter.validateCharacterSheet(stats, 1));
    assert.throws(() => adapter.validateCharacterSheet({
      engine: { stats: { strength: 15 }, trainedSkills: [] }
    }, 1), /seis atributos/);
    assert.throws(() => adapter.validateCharacterSheet(stats, null), /nível/);
    assert.throws(() => adapter.validateCharacterSheet({
      engine: {
        ...stats.engine,
        gameSystemId: 'other-system',
        rulesetVersionId: 'dnd-ruleset'
      }
    }, 5), /outro sistema/);
  });
});

describe('Tormenta20 Jogo do Ano 2022 adapter', () => {
  const rulesData = {
    engine: {
      profile: 'tormenta20-jda-2022',
      checkFormula: 'd20+attribute+trainingBonusIfTrained',
      attributes: { might: 'Força', agility: 'Destreza' },
      skills: {
        athletics: { label: 'Atletismo', attributeKey: 'might' }
      },
      resistances: {
        fortitude: { label: 'Fortitude', attributeKey: 'might' }
      },
      trainingBonusByLevel: [{ minLevel: 1, bonus: 2 }, { minLevel: 5, bonus: 4 }]
    }
  };
  const adapter = new Tormenta20Jda2022Adapter('t20-id', 't20-ruleset', rulesData);

  it('uses the exact version configuration for a trained check', () => {
    const result = runCharacterCheck(adapter, {
      characterId: 'character',
      level: 5,
      kind: 'skill',
      attribute: 'athletics',
      attributes: {
        engine: {
          schemaVersion: 1,
          stats: { might: 4, agility: 2 },
          trainedSkills: ['athletics']
        }
      },
      difficulty: 17,
      rulesetVersionId: 't20-ruleset'
    }, () => 0.45);
    assert.equal(result.baseValue, 4);
    assert.deepEqual(result.modifierBreakdown, [{ label: 'Treinamento', value: 4 }]);
    assert.equal(result.finalResult, 18);
    assert.equal(result.margin, 1);
    assert.equal(result.success, true);
  });

  it('remains unavailable without a profile and rejects unknown attributes or formulas', () => {
    assert.equal(resolveRulesAdapter({
      gameSystemId: 't20-id',
      gameSystemSlug: 'tormenta-20',
      rulesetVersionId: 'empty',
      versionKey: 'jogo-do-ano-2022',
      systemData: {}
    }), null);
    assert.throws(() => adapter.validateAttributes({
      engine: { stats: { strength: 4 } }
    }), /atributos ausentes/);
    assert.throws(() => new Tormenta20Jda2022Adapter('t20-id', 'bad', {
      engine: { ...rulesData.engine, checkFormula: 'other' }
    }), /fórmula/);
  });

  it('requires the complete version-defined attribute set for a playable sheet', () => {
    assert.doesNotThrow(() => adapter.validateCharacterSheet({
      engine: { stats: { might: 4, agility: 2 }, trainedSkills: [] }
    }, 1));
    assert.throws(() => adapter.validateCharacterSheet({
      engine: { stats: { might: 4 }, trainedSkills: [] }
    }, 1), /todos os atributos/);
  });
});
