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
  getCharacterCreationSchema?(): CharacterCreationSchema;
  validateCharacterCreationChoices?(choices: CharacterCreationChoices): void;
  calculateDerivedCharacterValues?(choices: CharacterCreationChoices): Record<string, unknown>;
  prepareCharacterSheet?(
    choices: CharacterCreationChoices,
    derivedValues: Readonly<Record<string, unknown>>
  ): PreparedCharacterSheet;
  executeCheck(
    request: CheckRequest,
    roll: (expression: string) => DiceResult
  ): CheckResult;
  interpretResult(result: CheckResult): { success: boolean; margin: number; outcome: 'success' | 'failure' };
}

export interface CharacterCreationAdapter extends RulesAdapter {
  getCharacterCreationSchema(): CharacterCreationSchema;
  validateCharacterCreationChoices(choices: CharacterCreationChoices): void;
  calculateDerivedCharacterValues(choices: CharacterCreationChoices): Record<string, unknown>;
  prepareCharacterSheet(
    choices: CharacterCreationChoices,
    derivedValues: Readonly<Record<string, unknown>>
  ): PreparedCharacterSheet;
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

export type CharacterCreationScalar = string | number | boolean;

export interface CharacterCreationDependency {
  fieldId: string;
  operator: 'equals' | 'not-equals' | 'includes' | 'is-set';
  value?: CharacterCreationScalar;
}

export interface CharacterCreationOption {
  id: string;
  label: string;
  description?: string;
  dependsOn?: CharacterCreationDependency[];
}

interface CharacterCreationFieldBase {
  id: string;
  label: string;
  description?: string;
  guidance?: string;
  required: boolean;
  dependsOn?: CharacterCreationDependency[];
}

export type CharacterCreationField =
  | (CharacterCreationFieldBase & {
      type: 'text';
      minLength?: number;
      maxLength?: number;
    })
  | (CharacterCreationFieldBase & {
      type: 'number';
      minimum?: number;
      maximum?: number;
      integer?: boolean;
    })
  | (CharacterCreationFieldBase & {
      type: 'boolean';
    })
  | (CharacterCreationFieldBase & {
      type: 'single-select';
      options: CharacterCreationOption[];
    })
  | (CharacterCreationFieldBase & {
      type: 'multi-select';
      options: CharacterCreationOption[];
      minimumSelections?: number;
      maximumSelections?: number;
    });

export interface CharacterCreationStep {
  id: string;
  title: string;
  description?: string;
  guidance?: string;
  fields: CharacterCreationField[];
}

export interface CharacterCreationSchema {
  rulesetVersionId: string;
  schemaVersion: number;
  availability: {
    status: 'available' | 'incomplete';
    reason?: string;
  };
  steps: CharacterCreationStep[];
  pointBudget?: CharacterPointBudget;
}

export type CharacterCreationChoices = Record<string, unknown>;

export interface CharacterPointCost {
  key: string;
  label: string;
  cost: number;
  credit?: number;
  minimum?: number;
  maximum?: number;
  category: 'attribute' | 'skill' | 'advantage' | 'disadvantage' | 'other';
  dependsOn?: CharacterCreationDependency[];
  effects?: Record<string, unknown>;
  officialRule?: boolean;
}

export interface CharacterPointBudget {
  mode: 'point-buy';
  initialPoints: number;
  minimumRemaining: number;
  maximumRemaining?: number;
  costs: CharacterPointCost[];
  official: boolean;
  sourceStatus: 'verified' | 'unverified' | 'custom';
  sourceNote?: string;
}

export interface PreparedCharacterSheet {
  attributes: Record<string, unknown>;
  level?: number | null;
  race?: string | null;
  characterClass?: string | null;
  currentHp?: number | null;
  maximumHp?: number | null;
  defense?: number | null;
  experience?: number | null;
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
