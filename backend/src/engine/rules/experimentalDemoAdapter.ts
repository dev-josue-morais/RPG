import { isValidDiceExpression } from '../dice/roller.js';
import { RulesValidationError, type CheckRequest, type CheckResult, type DiceResult, type RulesAdapter } from '../types.js';

export class ExperimentalDemoRulesAdapter implements RulesAdapter {
  readonly adapterId = 'experimental-demo';
  readonly experimental = true;

  constructor(
    readonly systemId: string,
    readonly rulesetVersionId: string
  ) {}

  validateAttributes(attributes: Readonly<Record<string, unknown>>) {
    for (const [key, value] of Object.entries(attributes)) {
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new RulesValidationError(`O atributo "${key}" possui um valor inválido.`);
      }
    }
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
    const baseValue = request.attributes[request.attribute];
    if (typeof baseValue !== 'number' || !Number.isSafeInteger(baseValue)) {
      throw new RulesValidationError('O atributo solicitado não existe ou não possui um valor inteiro.');
    }
    const storedModifier = request.attributes.modifier;
    const modifiers = typeof storedModifier === 'number' && Number.isSafeInteger(storedModifier)
      ? storedModifier
      : 0;
    const dice = roll(request.diceExpression ?? '1d20');
    const finalResult = dice.total + baseValue + modifiers;
    const preliminary: CheckResult = {
      characterId: request.characterId,
      kind: request.kind,
      attribute: request.attribute,
      dice,
      baseValue,
      modifiers,
      finalResult,
      difficulty: request.difficulty,
      success: false,
      margin: 0,
      outcome: 'failure',
      rulesetVersionId: request.rulesetVersionId
    };
    const interpreted = this.interpretResult(preliminary);
    return { ...preliminary, ...interpreted };
  }

  interpretResult(result: CheckResult) {
    const margin = result.finalResult - result.difficulty;
    const success = margin >= 0;
    return { success, margin, outcome: success ? 'success' as const : 'failure' as const };
  }
}
