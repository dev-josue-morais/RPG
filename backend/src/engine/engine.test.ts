import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  validateCharacterCreationChoices,
  validateCharacterCreationSchema,
  validateCharacterPointBudget
} from './characters/creationSchema.js';
import { readCharacterRuleSheet } from './characters/characterSheet.js';
import { runCharacterCheck } from './checks/checkRunner.js';
import { DiceExpressionError, parseDiceExpression, rollDice } from './dice/roller.js';
import { ExperimentalDemoRulesAdapter } from './rules/experimentalDemoAdapter.js';
import { Dnd5e2014Adapter } from './rules/dnd5e2014Adapter.js';
import { resolveRulesAdapter } from './rules/adapterRegistry.js';
import { Tormenta20Jda2022Adapter } from './rules/tormenta20Jda2022Adapter.js';
import { OwnRpgAdapter } from './rules/ownRpgAdapter.js';
import {
  calculateOwnRpgBudget,
  defaultOwnRpgRules,
  validateOwnRpgChoices
} from './rules/ownRpgRules.js';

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

  it('valida orçamento genérico de pontos sem habilitar regras oficiais inexistentes', () => {
    const customPointSchema = {
      ...schema,
      pointBudget: {
        mode: 'point-buy' as const,
        initialPoints: 10,
        minimumRemaining: 0,
        maximumRemaining: 10,
        official: false,
        sourceStatus: 'custom' as const,
        sourceNote: 'Configuração própria do projeto.',
        costs: [
          { key: 'strength', label: 'Força', cost: 2, minimum: 0, maximum: 3, category: 'attribute' as const }
        ]
      }
    };
    const validChoices = {
      origin: 'city',
      path: 'scribe',
      tags: ['lore'],
      pointBudget: { strength: 3 }
    };
    validateCharacterCreationChoices(customPointSchema, validChoices);
    validateCharacterPointBudget(customPointSchema, validChoices);
    assert.throws(
      () => validateCharacterCreationChoices(customPointSchema, {
        ...validChoices,
        pointBudget: { strength: 4 }
      }),
      /fora dos limites/
    );
  });

  it('aplica créditos, dependências e mínimos do orçamento no backend', () => {
    const pointSchema = {
      ...schema,
      pointBudget: {
        mode: 'point-buy' as const,
        initialPoints: 8,
        minimumRemaining: 0,
        official: false,
        sourceStatus: 'custom' as const,
        costs: [
          { key: 'might', label: 'Potência', cost: 2, minimum: 1, maximum: 3, category: 'attribute' as const },
          {
            key: 'flaw',
            label: 'Limitação',
            cost: 0,
            credit: 1,
            maximum: 2,
            category: 'disadvantage' as const,
            dependsOn: [{ fieldId: 'origin', operator: 'equals' as const, value: 'city' }]
          }
        ]
      }
    };
    validateCharacterCreationChoices(pointSchema, {
      origin: 'city', path: 'scribe', tags: ['lore'], pointBudget: { might: 3, flaw: 2 }
    });
    assert.throws(() => validateCharacterCreationChoices(pointSchema, {
      origin: 'city', path: 'scribe', tags: ['lore'], pointBudget: { might: 4 }
    }), /fora dos limites/);
    assert.throws(() => validateCharacterCreationChoices(pointSchema, {
      origin: 'wild', path: 'tracker', tags: ['tracking'], pointBudget: { might: 1, flaw: 1 }
    }), /requisitos/);
    assert.throws(() => validateCharacterCreationChoices(pointSchema, {
      origin: 'city', path: 'scribe', tags: ['lore'], pointBudget: {}
    }), /fora dos limites/);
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

describe('Sistema Próprio — RPG', () => {
  it('recalcula gastos, créditos, limites e requisitos no backend', () => {
    const choices = {
      attributes: { strength: 3 },
      skills: { athletics: 2 },
      advantages: { fieldwise: 1 },
      disadvantages: { frail: 1 }
    };
    assert.deepEqual(calculateOwnRpgBudget(defaultOwnRpgRules, choices), {
      spent: 7,
      credits: 2,
      attributesSpent: 3,
      skillsSpent: 2,
      advantagesChosen: 1,
      disadvantagesChosen: 1,
      remaining: 15
    });
    validateOwnRpgChoices(defaultOwnRpgRules, choices);

    const categoryLimit = structuredClone(defaultOwnRpgRules);
    assert.throws(() => validateOwnRpgChoices(categoryLimit, {
      attributes: { strength: 5, agility: 5, vigor: 5, intellect: 5 },
      skills: {}, advantages: {}, disadvantages: {}
    }), /categoria/);

    const negativeBudget = structuredClone(defaultOwnRpgRules);
    negativeBudget.maximumAttributePoints = 100;
    assert.throws(() => validateOwnRpgChoices(negativeBudget, {
      attributes: { strength: 5, agility: 5, vigor: 5, intellect: 5, perception: 5, presence: 5 },
      skills: {}, advantages: {}, disadvantages: {}
    }), /orçamento/);

    const creditLimit = structuredClone(defaultOwnRpgRules);
    creditLimit.maximumDisadvantageCredits = 1;
    assert.throws(() => validateOwnRpgChoices(creditLimit, {
      attributes: {}, skills: {}, advantages: {}, disadvantages: { frail: 1 }
    }), /créditos/);
  });

  it('rejeita orçamento negativo, escolhas fora dos limites e valores de orçamento enviados pelo cliente', () => {
    const emptyChoices = {
      attributes: {}, skills: {}, advantages: {}, disadvantages: {}
    };
    const noBudget = structuredClone(defaultOwnRpgRules);
    noBudget.startingPoints = 0;
    noBudget.maximumAttributePoints = 100;
    assert.throws(() => validateOwnRpgChoices(noBudget, {
      ...emptyChoices, attributes: { strength: 1 }
    }), /orçamento/);

    assert.throws(() => validateOwnRpgChoices(defaultOwnRpgRules, {
      ...emptyChoices, attributes: { strength: 6 }
    }), /atributo/);

    const positiveMinimum = structuredClone(defaultOwnRpgRules);
    positiveMinimum.attributes[0].minimum = 1;
    assert.throws(() => validateOwnRpgChoices(positiveMinimum, {
      ...emptyChoices, attributes: { strength: 0 }
    }), /atributo/);

    assert.throws(() => validateOwnRpgChoices(defaultOwnRpgRules, {
      ...emptyChoices, skills: { athletics: 4 }
    }), /perícia/);

    const disabledAdvantage = structuredClone(defaultOwnRpgRules);
    disabledAdvantage.advantages[0].enabled = false;
    assert.throws(() => validateOwnRpgChoices(disabledAdvantage, {
      ...emptyChoices, advantages: { quick_reflexes: 1 }
    }), /desabilitada/);

    const disabledDisadvantage = structuredClone(defaultOwnRpgRules);
    disabledDisadvantage.disadvantages[0].enabled = false;
    assert.throws(() => validateOwnRpgChoices(disabledDisadvantage, {
      ...emptyChoices, disadvantages: { frail: 1 }
    }), /desabilitada/);

    for (const forged of [
      { ...emptyChoices, pointsSpent: 0 },
      { ...emptyChoices, remainingPoints: 999 },
      { ...emptyChoices, clientCosts: { strength: 0 } }
    ]) {
      assert.throws(() => validateOwnRpgChoices(defaultOwnRpgRules, forged), /escolha/);
    }
  });

  it('permite desabilitar atributos com mínimo positivo e rejeita custos ou créditos ignorados', () => {
    const disabledAttribute = structuredClone(defaultOwnRpgRules);
    disabledAttribute.attributes[0].enabled = false;
    disabledAttribute.attributes[0].minimum = 2;
    assert.doesNotThrow(() => validateOwnRpgChoices(disabledAttribute, {
      attributes: {}, skills: {}, advantages: {}, disadvantages: {}
    }));

    const advantageCredit = structuredClone(defaultOwnRpgRules);
    advantageCredit.advantages[0].credit = 1;
    assert.throws(() => validateOwnRpgChoices(advantageCredit, {
      attributes: {}, skills: {}, advantages: {}, disadvantages: {}
    }), /Custo ou crédito incompatível/);

    const disadvantageCost = structuredClone(defaultOwnRpgRules);
    disadvantageCost.disadvantages[0].cost = 1;
    assert.throws(() => validateOwnRpgChoices(disadvantageCost, {
      attributes: {}, skills: {}, advantages: {}, disadvantages: {}
    }), /Custo ou crédito incompatível/);
  });

  it('aplica limites de gastos e quantidades de cada categoria', () => {
    const skillLimit = structuredClone(defaultOwnRpgRules);
    skillLimit.maximumSkillPoints = 1;
    assert.throws(() => validateOwnRpgChoices(skillLimit, {
      attributes: {}, skills: { athletics: 2 }, advantages: {}, disadvantages: {}
    }), /categoria/);

    const advantageLimit = structuredClone(defaultOwnRpgRules);
    advantageLimit.maximumAdvantages = 0;
    assert.throws(() => validateOwnRpgChoices(advantageLimit, {
      attributes: {}, skills: {}, advantages: { quick_reflexes: 1 }, disadvantages: {}
    }), /categoria/);

    const disadvantageLimit = structuredClone(defaultOwnRpgRules);
    disadvantageLimit.maximumDisadvantages = 0;
    assert.throws(() => validateOwnRpgChoices(disadvantageLimit, {
      attributes: {}, skills: {}, advantages: {}, disadvantages: { frail: 1 }
    }), /categoria/);
  });

  it('aplica requisitos, incompatibilidades e modificadores estruturados nos testes', () => {
    const rules = structuredClone(defaultOwnRpgRules);
    rules.skills[0].requirements = [{ kind: 'attribute', key: 'strength', minimum: 2 }];
    rules.advantages[0].incompatibleWith = [{ kind: 'skill', key: 'athletics', minimum: 1 }];
    assert.throws(() => validateOwnRpgChoices(rules, {
      attributes: { strength: 1 }, skills: { athletics: 1 }, advantages: {}, disadvantages: {}
    }), /requisitos/);
    assert.throws(() => validateOwnRpgChoices(rules, {
      attributes: { strength: 2 }, skills: { athletics: 1 },
      advantages: { quick_reflexes: 1 }, disadvantages: {}
    }), /incompatível/);

    const adapter = new OwnRpgAdapter('own-system', 'own-ruleset');
    const result = runCharacterCheck(adapter, {
      characterId: 'own-character',
      level: null,
      kind: 'skill',
      attribute: 'survival',
      attributes: {
        engine: {
          profile: 'own-rpg-v1',
          stats: { perception: 1 },
          skills: { survival: 1 },
          advantages: { fieldwise: 1 },
          disadvantages: {}
        }
      },
      difficulty: 10,
      rulesetVersionId: 'own-ruleset'
    }, () => 0.5);
    assert.equal(result.finalResult, 14);
    assert.equal(result.governingAttribute, 'perception');
    assert.throws(() => runCharacterCheck(adapter, {
      characterId: 'own-character',
      level: null,
      kind: 'resistance',
      attribute: 'strength',
      attributes: { engine: { profile: 'own-rpg-v1', stats: { strength: 2 }, skills: {}, advantages: {}, disadvantages: {} } },
      difficulty: 10,
      rulesetVersionId: 'own-ruleset'
    }), /resistência/);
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
