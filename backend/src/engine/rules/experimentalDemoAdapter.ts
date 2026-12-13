import { isValidDiceExpression } from '../dice/roller.js';
import { RulesValidationError, type CheckRequest, type CheckResult, type DiceResult, type RulesAdapter } from '../types.js';
import { buildCheckResult } from '../checks/resultBuilder.js';
import { readCharacterRuleSheet } from '../characters/characterSheet.js';

export class ExperimentalDemoRulesAdapter implements RulesAdapter {
  readonly adapterId = 'experimental-demo';
  readonly experimental = true;

  constructor(
    readonly systemId: string,
    readonly rulesetVersionId: string
  ) {}

  validateAttributes(attributes: Readonly<Record<string, unknown>>) {
    readCharacterRuleSheet(attributes);
  }

  validateCharacterSheet(attributes: Readonly<Record<string, unknown>>) {
    this.validateAttributes(attributes);
  }

  getCheckOptions() {
    return {
      attributes: [],
      skills: [],
      resistances: []
    };
  }

  validateAction(action: { kind: 'attribute' | 'skill' | 'resistance'; attribute: string; difficulty: number; diceExpression?: string }) {
    if (!action.attribute || typeof action.attribute !== 'string') {
      throw new RulesValidationError('Selecione um atributo numérico do personagem.');
    }
    if (!Number.isSafeInteger(action.difficulty) || action.difficulty < 0 || action.difficulty > 1_000_000) {
      throw new RulesValidationError('A dificuldade deve ser um inteiro entre 0 e 1000000.');
    }
    if (action.diceExpression && !isValidDiceExpression(action.diceExpression)) {
      throw new RulesValidationError('A expressão de dados é inválida.');
    }
  }

  executeCheck(request: CheckRequest, roll: (expression: string) => DiceResult): CheckResult {
    const sheet = readCharacterRuleSheet(request.attributes);
    const baseValue = sheet.stats[request.attribute];
    if (typeof baseValue !== 'number' || !Number.isSafeInteger(baseValue)) {
      throw new RulesValidationError('O atributo solicitado não existe ou não possui um valor inteiro.');
    }
    const storedModifier = request.attributes.modifier;
    const modifiers = typeof storedModifier === 'number' && Number.isSafeInteger(storedModifier)
      ? storedModifier
      : 0;
    const dice = roll(request.diceExpression ?? '1d20');
    const result = buildCheckResult(
      this,
      request,
      dice,
      request.attribute,
      null,
      baseValue,
      [{ label: 'Modificador', value: modifiers }]
    );
    return result;
  }

  interpretResult(result: CheckResult) {
    const margin = result.finalResult - result.difficulty;
    const success = margin >= 0;
    return { success, margin, outcome: success ? 'success' as const : 'failure' as const };
  }
}
