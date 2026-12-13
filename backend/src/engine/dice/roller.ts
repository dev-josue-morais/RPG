import type { DiceResult, DieFaces } from '../types.js';

const MAX_DICE = 100;
const MAX_MODIFIER = 100_000;
const expressionPattern = /^(\d{1,3})d(4|6|8|10|12|20|100)([+-]\d{1,6})?$/i;

export class DiceExpressionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiceExpressionError';
  }
}

export function isValidDiceExpression(expression: string): boolean {
  try {
    parseDiceExpression(expression);
    return true;
  } catch {
    return false;
  }
}

export function parseDiceExpression(expression: string): {
  expression: string;
  count: number;
  faces: DieFaces;
  modifier: number;
} {
  const normalized = expression.trim();
  const match = expressionPattern.exec(normalized);
  if (!match) {
    throw new DiceExpressionError('Use uma expressão como 1d20, 2d6+3 ou 1d20-2.');
  }

  const count = Number(match[1]);
  const faces = Number(match[2]) as DieFaces;
  const modifier = match[3] ? Number(match[3]) : 0;
  if (count < 1 || count > MAX_DICE) {
    throw new DiceExpressionError(`A quantidade de dados deve ficar entre 1 e ${MAX_DICE}.`);
  }
  if (Math.abs(modifier) > MAX_MODIFIER) {
    throw new DiceExpressionError('O modificador está fora do limite permitido.');
  }

  return { expression: normalized, count, faces, modifier };
}

export function rollDice(expression: string, random: () => number = Math.random): DiceResult {
  const parsed = parseDiceExpression(expression);
  const rolls = Array.from({ length: parsed.count }, () => {
    const sample = random();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError('A fonte aleatória deve retornar um valor finito no intervalo [0, 1).');
    }
    return Math.floor(sample * parsed.faces) + 1;
  });
  return {
    expression: parsed.expression,
    rolls,
    modifier: parsed.modifier,
    total: rolls.reduce((sum, value) => sum + value, parsed.modifier)
  };
}
