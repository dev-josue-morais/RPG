import { isValidDiceExpression } from '../dice/roller.js';
import { buildCheckResult } from '../checks/resultBuilder.js';
import { readCharacterRuleSheet } from '../characters/characterSheet.js';
import {
  calculateOwnRpgBudget,
  defaultOwnRpgRules,
  ownRpgRulesetVersionKey,
  validateOwnRpgChoices,
  validateOwnRpgRules,
  type OwnRpgChoices,
  type OwnRpgEffect,
  type OwnRpgRules
} from './ownRpgRules.js';
import {
  RulesValidationError,
  type CharacterCreationChoices,
  type CharacterCreationSchema,
  type CheckRequest,
  type CheckResult,
  type DiceResult,
  type PreparedCharacterSheet,
  type RuleCheckOptions,
  type RulesAdapter
} from '../types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ruleConfiguration(systemData: Readonly<Record<string, unknown>>) {
  try {
    return validateOwnRpgRules(systemData.campaignRules ?? defaultOwnRpgRules);
  } catch (error) {
    if (error instanceof RulesValidationError) throw error;
    throw new RulesValidationError('A configuração publicada do Sistema Próprio — RPG está inválida.');
  }
}

export class OwnRpgAdapter implements RulesAdapter {
  readonly adapterId = 'own-rpg';
  readonly experimental = false;
  readonly rules: OwnRpgRules;

  constructor(
    readonly systemId: string,
    readonly rulesetVersionId: string,
    systemData: Readonly<Record<string, unknown>> = {}
  ) {
    this.rules = ruleConfiguration(systemData);
  }

  getCheckOptions(): RuleCheckOptions {
    return {
      attributes: this.rules.attributes.filter((entry) => entry.enabled)
        .map(({ key, label }) => ({ key, label })),
      skills: this.rules.skills.filter((entry) => entry.enabled)
        .map(({ key, label, attributeKey }) => ({ key, label, attributeKey })),
      resistances: []
    };
  }

  getCharacterCreationSchema(): CharacterCreationSchema {
    const fields = [
      ...this.rules.attributes.filter((entry) => entry.enabled).map((entry) => ({
        id: entry.key, type: 'number' as const, label: entry.label, description: entry.description,
        required: true, integer: true, minimum: entry.minimum, maximum: entry.maximum
      })),
      ...this.rules.skills.filter((entry) => entry.enabled).map((entry) => ({
        id: entry.key, type: 'number' as const, label: entry.label, description: entry.description,
        required: false, integer: true, minimum: 0, maximum: entry.maximumRank
      })),
      ...this.rules.advantages.filter((entry) => entry.enabled).map((entry) => ({
        id: entry.key, type: 'number' as const, label: entry.label, description: entry.description,
        required: false, integer: true, minimum: 0, maximum: entry.maximumRank
      })),
      ...this.rules.disadvantages.filter((entry) => entry.enabled).map((entry) => ({
        id: entry.key, type: 'number' as const, label: entry.label, description: entry.description,
        required: false, integer: true, minimum: 0, maximum: entry.maximumRank
      }))
    ];
    const costs = [
      ...this.rules.attributes.filter((entry) => entry.enabled).map((entry) => ({
        key: entry.key, label: entry.label, cost: entry.costPerRank, minimum: entry.minimum,
        maximum: entry.maximum, category: 'attribute' as const
      })),
      ...this.rules.skills.filter((entry) => entry.enabled).map((entry) => ({
        key: entry.key, label: entry.label, cost: entry.costPerRank, minimum: 0,
        maximum: entry.maximumRank, category: 'skill' as const
      })),
      ...this.rules.advantages.filter((entry) => entry.enabled).map((entry) => ({
        key: entry.key, label: entry.label, cost: entry.cost, minimum: 0,
        maximum: entry.maximumRank, category: 'advantage' as const
      })),
      ...this.rules.disadvantages.filter((entry) => entry.enabled).map((entry) => ({
        key: entry.key, label: entry.label, cost: 0, credit: entry.credit, minimum: 0,
        maximum: entry.maximumRank, category: 'disadvantage' as const
      }))
    ];
    return {
      rulesetVersionId: this.rulesetVersionId,
      schemaVersion: 1,
      availability: { status: 'available' },
      steps: [{ id: 'choices', title: 'Características', fields }],
      pointBudget: {
        mode: 'point-buy',
        initialPoints: this.rules.startingPoints,
        minimumRemaining: 0,
        maximumRemaining: this.rules.startingPoints + this.rules.maximumDisadvantageCredits,
        costs,
        official: false,
        sourceStatus: 'custom',
        sourceNote: 'Configuração autoral do Sistema Próprio — RPG.'
      }
    };
  }

  validateCharacterCreationChoices(choices: CharacterCreationChoices) {
    const flat = isRecord(choices.pointBudget) ? choices.pointBudget : choices;
    const mapped: OwnRpgChoices = {
      attributes: {}, skills: {}, advantages: {}, disadvantages: {}
    };
    for (const [key, value] of Object.entries(flat)) {
      if (typeof value !== 'number') continue;
      if (this.rules.attributes.some((entry) => entry.key === key)) mapped.attributes[key] = value;
      else if (this.rules.skills.some((entry) => entry.key === key)) mapped.skills[key] = value;
      else if (this.rules.advantages.some((entry) => entry.key === key)) mapped.advantages[key] = value;
      else if (this.rules.disadvantages.some((entry) => entry.key === key)) mapped.disadvantages[key] = value;
    }
    validateOwnRpgChoices(this.rules, mapped);
  }

  calculateDerivedCharacterValues(choices: CharacterCreationChoices) {
    const pointChoices = isRecord(choices.pointBudget) ? choices.pointBudget : choices;
    const mapped: OwnRpgChoices = { attributes: {}, skills: {}, advantages: {}, disadvantages: {} };
    for (const [key, value] of Object.entries(pointChoices)) {
      if (typeof value !== 'number') continue;
      if (this.rules.attributes.some((entry) => entry.key === key)) mapped.attributes[key] = value;
      else if (this.rules.skills.some((entry) => entry.key === key)) mapped.skills[key] = value;
      else if (this.rules.advantages.some((entry) => entry.key === key)) mapped.advantages[key] = value;
      else if (this.rules.disadvantages.some((entry) => entry.key === key)) mapped.disadvantages[key] = value;
    }
    const totals = calculateOwnRpgBudget(this.rules, mapped);
    return { pointChoices: mapped, pointsSpent: totals.spent, disadvantageCredits: totals.credits, remainingPoints: totals.remaining };
  }

  prepareCharacterSheet(
    _choices: CharacterCreationChoices,
    derivedValues: Readonly<Record<string, unknown>>
  ): PreparedCharacterSheet {
    const choices = derivedValues.pointChoices as OwnRpgChoices;
    return {
      attributes: {
        engine: {
          schemaVersion: 1,
          profile: 'own-rpg-v1',
          stats: choices.attributes,
          skills: choices.skills,
          advantages: choices.advantages,
          disadvantages: choices.disadvantages,
          rulesetVersionKey: ownRpgRulesetVersionKey
        }
      }
    };
  }

  validateAttributes(attributes: Readonly<Record<string, unknown>>) {
    this.validateCharacterSheet(attributes);
  }

  validateCharacterSheet(attributes: Readonly<Record<string, unknown>>) {
    const raw = attributes.engine;
    if (!isRecord(raw) || raw.profile !== 'own-rpg-v1') {
      throw new RulesValidationError('A ficha não utiliza o formato do Sistema Próprio — RPG.');
    }
    const choices = {
      attributes: raw.stats,
      skills: raw.skills,
      advantages: raw.advantages,
      disadvantages: raw.disadvantages
    };
    validateOwnRpgChoices(this.rules, choices);
  }

  validateAction(action: { kind: 'attribute' | 'skill' | 'resistance'; attribute: string; difficulty: number; diceExpression?: string }) {
    if (!Number.isSafeInteger(action.difficulty) || action.difficulty < 0 || action.difficulty > 1_000_000) {
      throw new RulesValidationError('A dificuldade deve ser um inteiro entre 0 e 1000000.');
    }
    if (action.diceExpression && !isValidDiceExpression(action.diceExpression)) {
      throw new RulesValidationError('A expressão de dados é inválida.');
    }
    if (action.kind === 'resistance') {
      throw new RulesValidationError('Esta versão ainda não define testes de resistência separados.');
    }
    const targets = action.kind === 'skill' ? this.rules.skills : this.rules.attributes;
    if (!targets.some((entry) => entry.key === action.attribute && entry.enabled)) {
      throw new RulesValidationError('A característica selecionada não está disponível nesta campanha.');
    }
  }

  executeCheck(request: CheckRequest, roll: (expression: string) => DiceResult): CheckResult {
    const engine = request.attributes.engine as Record<string, unknown>;
    const sheet = readCharacterRuleSheet(request.attributes);
    const skill = request.kind === 'skill'
      ? this.rules.skills.find((entry) => entry.key === request.attribute)
      : undefined;
    const governingAttribute = skill?.attributeKey ?? request.attribute;
    const baseValue = sheet.stats[governingAttribute];
    if (typeof baseValue !== 'number') throw new RulesValidationError('O atributo solicitado não existe na ficha.');
    const modifiers: Array<{ label: string; value: number }> = [];
    if (skill) {
      const ranks = isRecord(engine.skills) ? engine.skills[skill.key] : undefined;
      if (typeof ranks !== 'number') throw new RulesValidationError('O nível da perícia não existe na ficha.');
      modifiers.push({ label: `${skill.label} (treinamento)`, value: ranks });
    }
    const selectedAdvantages = isRecord(engine.advantages) ? engine.advantages : {};
    const selectedDisadvantages = isRecord(engine.disadvantages) ? engine.disadvantages : {};
    const featureEntries = [
      ...this.rules.advantages.map((entry) => ({ entry, rank: selectedAdvantages[entry.key] })),
      ...this.rules.disadvantages.map((entry) => ({ entry, rank: selectedDisadvantages[entry.key] }))
    ];
    const targetKind = skill ? 'skill' : 'attribute';
    for (const { entry, rank } of featureEntries) {
      if (typeof rank !== 'number' || rank < 1) continue;
      for (const mechanicalEffect of entry.effects as OwnRpgEffect[]) {
        if (mechanicalEffect.target === targetKind && mechanicalEffect.key === request.attribute) {
          modifiers.push({ label: entry.label, value: mechanicalEffect.value * rank });
        }
      }
    }
    const dice = roll(request.diceExpression ?? '1d20');
    return buildCheckResult(this, request, dice, skill?.label ?? request.attribute, skill?.attributeKey ?? null, baseValue, modifiers);
  }

  interpretResult(result: CheckResult) {
    const margin = result.finalResult - result.difficulty;
    const success = margin >= 0;
    return { success, margin, outcome: success ? 'success' as const : 'failure' as const };
  }
}
