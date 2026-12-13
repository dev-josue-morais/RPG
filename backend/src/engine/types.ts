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
  level: number | null;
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
  targetLabel: string;
  governingAttribute: string | null;
  dice: DiceResult;
  baseValue: number;
  modifiers: number;
  modifierBreakdown: Array<{ label: string; value: number }>;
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
  validateCharacterSheet(attributes: Readonly<Record<string, unknown>>, level: number | null): void;
  validateAction(action: { kind: CheckKind; attribute: string; difficulty: number; diceExpression?: string }): void;
  getCheckOptions(): RuleCheckOptions;
  executeCheck(
    request: CheckRequest,
    roll: (expression: string) => DiceResult
  ): CheckResult;
  interpretResult(result: CheckResult): { success: boolean; margin: number; outcome: 'success' | 'failure' };
}

export interface RuleCheckOption {
  key: string;
  label: string;
  attributeKey?: string;
}

export interface RuleCheckOptions {
  attributes: RuleCheckOption[];
  skills: RuleCheckOption[];
  resistances: RuleCheckOption[];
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
