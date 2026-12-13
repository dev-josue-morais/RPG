export type DieFaces = 4 | 6 | 8 | 10 | 12 | 20 | 100;
export type CheckKind = 'attribute' | 'skill' | 'resistance';

export interface DiceResult {
  expression: string;
  rolls: number[];
  modifier: number;
  total: number;
}

export interface CheckRequest {
  characterId: string;
  kind: CheckKind;
  attribute: string;
  attributes: Readonly<Record<string, unknown>>;
  difficulty: number;
  diceExpression?: string;
  rulesetVersionId: string;
}

export interface CheckResult {
  characterId: string;
  kind: CheckKind;
  attribute: string;
  dice: DiceResult;
  baseValue: number;
  modifiers: number;
  finalResult: number;
  difficulty: number;
  success: boolean;
  margin: number;
  outcome: 'success' | 'failure';
  rulesetVersionId: string;
}

export interface RulesAdapter {
  readonly systemId: string;
  readonly rulesetVersionId: string;
  readonly adapterId: string;
  readonly experimental: boolean;
  validateAttributes(attributes: Readonly<Record<string, unknown>>): void;
  validateAction(action: { kind: CheckKind; attribute: string; difficulty: number; diceExpression?: string }): void;
  executeCheck(
    request: CheckRequest,
    roll: (expression: string) => DiceResult
  ): CheckResult;
  interpretResult(result: CheckResult): { success: boolean; margin: number; outcome: 'success' | 'failure' };
}

export interface GameRollRecord {
  id: string;
  campaignId: string;
  characterId: string | null;
  userId: string;
  userDisplayName: string;
  rulesetVersionId: string | null;
  rollType: 'roll' | 'check';
  expression: string;
  individualResults: number[];
  modifier: number;
  total: number;
  difficulty: number | null;
  outcome: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface RollInput {
  expression: string;
}

export interface CheckInput {
  characterId: string;
  kind?: CheckKind;
  attribute: string;
  difficulty: number;
  diceExpression?: string;
}

export class RulesValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RulesValidationError';
  }
}
