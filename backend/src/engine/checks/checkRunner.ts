import { RulesValidationError, type CheckRequest, type CheckResult, type RulesAdapter } from '../types.js';
import { rollDice } from '../dice/roller.js';

export function runCharacterCheck(
  adapter: RulesAdapter,
  request: CheckRequest,
  random: () => number = Math.random
): CheckResult {
  if (request.rulesetVersionId !== adapter.rulesetVersionId) {
    throw new RulesValidationError('O adaptador não corresponde à versão de regras da campanha.');
  }
  adapter.validateAttributes(request.attributes);
  adapter.validateAction({
    attribute: request.attribute,
    kind: request.kind,
    difficulty: request.difficulty,
    diceExpression: request.diceExpression
  });
  return adapter.executeCheck(request, (expression) => rollDice(expression, random));
}
