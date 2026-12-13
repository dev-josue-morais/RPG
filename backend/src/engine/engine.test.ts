import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCharacterCheck } from './checks/checkRunner.js';
import { DiceExpressionError, parseDiceExpression, rollDice } from './dice/roller.js';
import { ExperimentalDemoRulesAdapter } from './rules/experimentalDemoAdapter.js';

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
      kind: 'attribute',
      attribute: 'strength',
      attributes: {},
      difficulty: 10,
      rulesetVersionId: 'demo-ruleset'
    }));
    assert.throws(() => runCharacterCheck(adapter, {
      characterId: 'character',
      kind: 'attribute',
      attribute: 'strength',
      attributes: { strength: 3 },
      difficulty: 10,
      rulesetVersionId: 'another-ruleset'
    }), /não corresponde/);
  });
});
