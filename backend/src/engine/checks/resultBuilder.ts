import type { CheckRequest, CheckResult, DiceResult, RulesAdapter } from '../types.js';

export function buildCheckResult(
  adapter: RulesAdapter,
  request: CheckRequest,
  dice: DiceResult,
  targetLabel: string,
  governingAttribute: string | null,
  baseValue: number,
  modifierBreakdown: Array<{ label: string; value: number }>
): CheckResult {
  const modifiers = modifierBreakdown.reduce((total, modifier) => total + modifier.value, 0);
  const result: CheckResult = {
    characterId: request.characterId,
    kind: request.kind,
    attribute: request.attribute,
    targetLabel,
    governingAttribute,
    dice,
    baseValue,
    modifiers,
    modifierBreakdown,
    finalResult: dice.total + baseValue + modifiers,
    difficulty: request.difficulty,
    success: false,
    margin: 0,
    outcome: 'failure',
    rulesetVersionId: request.rulesetVersionId
  };
  return { ...result, ...adapter.interpretResult(result) };
}
