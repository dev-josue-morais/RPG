import { readCharacterRuleSheet, validateCharacterRulesetMetadata } from '../characters/characterSheet.js';
import { buildCheckResult } from '../checks/resultBuilder.js';
import { isValidDiceExpression } from '../dice/roller.js';
import { RulesValidationError, type CheckRequest, type CheckResult, type DiceResult, type RuleCheckOption, type RuleCheckOptions, type RulesAdapter } from '../types.js';

export const tormenta20Jda2022VersionKey = 'jogo-do-ano-2022';
const expectedCheckFormula = 'd20+attribute+trainingBonusIfTrained';

interface T20Option extends RuleCheckOption {
  attributeKey: string;
}

interface Tormenta20JdaRules {
  profile: 'tormenta20-jda-2022';
  checkFormula: typeof expectedCheckFormula;
  attributes: Record<string, string>;
  skills: Record<string, T20Option>;
  resistances: Record<string, T20Option>;
  trainingBonusByLevel: Array<{ minLevel: number; bonus: number }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptions(value: unknown, field: string): Record<string, T20Option> {
  if (!isRecord(value)) throw new RulesValidationError(`A configuração Tormenta20 precisa declarar "${field}".`);
  const options: Record<string, T20Option> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isRecord(raw)
      || typeof raw.label !== 'string' || !raw.label.trim()
      || typeof raw.attributeKey !== 'string' || !raw.attributeKey.trim()
      || !key.trim()) {
      throw new RulesValidationError(`A opção "${key}" de "${field}" é inválida.`);
    }
    options[key] = { key, label: raw.label, attributeKey: raw.attributeKey };
  }
  return options;
}

function readRules(systemData: Readonly<Record<string, unknown>>): Tormenta20JdaRules {
  const raw = systemData.engine;
  if (!isRecord(raw) || raw.profile !== 'tormenta20-jda-2022') {
    throw new RulesValidationError('A versão Jogo do Ano precisa publicar o perfil engine Tormenta20 JdA 2022.');
  }
  if (raw.checkFormula !== expectedCheckFormula) {
    throw new RulesValidationError('A fórmula de teste publicada para Tormenta20 JdA não é compatível.');
  }
  if (!isRecord(raw.attributes) || Object.keys(raw.attributes).length === 0 || Object.entries(raw.attributes).some(([key, label]) =>
    !key.trim() || typeof label !== 'string' || !label.trim()
  )) {
    throw new RulesValidationError('A configuração Tormenta20 precisa declarar nomes de atributos válidos.');
  }
  const trainingBonusByLevel = raw.trainingBonusByLevel;
  if (!Array.isArray(trainingBonusByLevel) || trainingBonusByLevel.length === 0) {
    throw new RulesValidationError('A configuração Tormenta20 precisa declarar a progressão de treinamento.');
  }
  const progression = trainingBonusByLevel.map((entry) => {
    if (!isRecord(entry) || !Number.isSafeInteger(entry.minLevel) || !Number.isSafeInteger(entry.bonus)) {
      throw new RulesValidationError('A progressão de treinamento Tormenta20 é inválida.');
    }
    return { minLevel: entry.minLevel as number, bonus: entry.bonus as number };
  });
  if (progression[0].minLevel !== 1
    || progression.some((entry, index) =>
      entry.minLevel < 1 || entry.minLevel > 20 || entry.bonus < 0 || entry.bonus > 100
      || (index > 0 && entry.minLevel <= progression[index - 1].minLevel)
    )) {
    throw new RulesValidationError('A progressão de treinamento deve ser ordenada e cobrir níveis de 1 a 20.');
  }
  const skills = readOptions(raw.skills, 'skills');
  const resistances = readOptions(raw.resistances, 'resistances');
  const attributeKeys = new Set(Object.keys(raw.attributes));
  for (const option of [...Object.values(skills), ...Object.values(resistances)]) {
    if (!attributeKeys.has(option.attributeKey)) {
      throw new RulesValidationError(`O atributo "${option.attributeKey}" não foi definido no ruleset Tormenta20.`);
    }
  }
  return {
    profile: 'tormenta20-jda-2022',
    checkFormula: expectedCheckFormula,
    attributes: raw.attributes as Record<string, string>,
    skills,
    resistances,
    trainingBonusByLevel: progression
  };
}

function validateDifficulty(difficulty: number) {
  if (!Number.isSafeInteger(difficulty) || difficulty < 0 || difficulty > 1_000_000) {
    throw new RulesValidationError('A dificuldade deve ser um inteiro entre 0 e 1000000.');
  }
}

export class Tormenta20Jda2022Adapter implements RulesAdapter {
  readonly adapterId = 'tormenta20-jda-2022';
  readonly experimental = false;
  private readonly rules: Tormenta20JdaRules;
  private readonly options: RuleCheckOptions;

  constructor(
    readonly systemId: string,
    readonly rulesetVersionId: string,
    systemData: Readonly<Record<string, unknown>>
  ) {
    this.rules = readRules(systemData);
    this.options = {
      attributes: Object.entries(this.rules.attributes).map(([key, label]) => ({ key, label })),
      skills: Object.values(this.rules.skills),
      resistances: Object.values(this.rules.resistances)
    };
  }

  validateAttributes(attributes: Readonly<Record<string, unknown>>) {
    validateCharacterRulesetMetadata(attributes, this.systemId, this.rulesetVersionId);
    const sheet = readCharacterRuleSheet(attributes);
    if (Object.keys(sheet.stats).some((key) => !Object.hasOwn(this.rules.attributes, key))) {
      throw new RulesValidationError('A ficha contém atributos ausentes no ruleset Tormenta20.');
    }
    if (sheet.trainedSkills.some((key) => !this.rules.skills[key])) {
      throw new RulesValidationError('A ficha contém perícias de treinamento ausentes no ruleset Tormenta20.');
    }
    if (sheet.trainedResistances.some((key) => !this.rules.resistances[key])) {
      throw new RulesValidationError('A ficha contém resistências ausentes no ruleset Tormenta20.');
    }
  }

  validateCharacterSheet(attributes: Readonly<Record<string, unknown>>, level: number | null) {
    this.validateAttributes(attributes);
    const sheet = readCharacterRuleSheet(attributes);
    if (Object.keys(this.rules.attributes).some((key) => sheet.stats[key] === undefined)) {
      throw new RulesValidationError('Preencha todos os atributos definidos nesta versão de Tormenta20.');
    }
    if (level === null || !Number.isSafeInteger(level) || level < 1 || level > 20) {
      throw new RulesValidationError('O nível da ficha deve estar entre 1 e 20.');
    }
  }

  validateAction(action: { kind: 'attribute' | 'skill' | 'resistance'; attribute: string; difficulty: number; diceExpression?: string }) {
    validateDifficulty(action.difficulty);
    const option = action.kind === 'attribute'
      ? this.rules.attributes[action.attribute]
      : action.kind === 'skill'
        ? this.rules.skills[action.attribute]
        : this.rules.resistances[action.attribute];
    if (!option) throw new RulesValidationError('O teste selecionado não pertence ao ruleset Tormenta20 Jogo do Ano.');
    if (action.diceExpression !== undefined && action.diceExpression !== '1d20') {
      throw new RulesValidationError('Este perfil Tormenta20 usa a expressão d20 definida pelo ruleset.');
    }
    if (action.diceExpression !== undefined && !isValidDiceExpression(action.diceExpression)) {
      throw new RulesValidationError('A expressão de dados é inválida.');
    }
  }

  getCheckOptions() {
    return this.options;
  }

  executeCheck(request: CheckRequest, roll: (expression: string) => DiceResult): CheckResult {
    const sheet = readCharacterRuleSheet(request.attributes);
    if (request.level !== null
      && (!Number.isSafeInteger(request.level) || request.level < 1 || request.level > 20)) {
      throw new RulesValidationError('O nível do personagem deve estar entre 1 e 20.');
    }
    const option = request.kind === 'attribute'
      ? { key: request.attribute, label: this.rules.attributes[request.attribute], attributeKey: request.attribute }
      : request.kind === 'skill'
        ? this.rules.skills[request.attribute]
        : this.rules.resistances[request.attribute];
    if (!option) throw new RulesValidationError('O teste não está definido nesta versão de Tormenta20.');
    const baseValue = sheet.stats[option.attributeKey];
    if (baseValue === undefined) {
      throw new RulesValidationError(`A ficha não possui o atributo "${this.rules.attributes[option.attributeKey] ?? option.attributeKey}".`);
    }
    const trained = request.kind === 'skill'
      ? sheet.trainedSkills.includes(request.attribute)
      : request.kind === 'resistance' && sheet.trainedResistances.includes(request.attribute);
    if (trained && request.level === null) {
      throw new RulesValidationError('Informe o nível para calcular o bônus de treinamento.');
    }
    const training = trained
      ? [...this.rules.trainingBonusByLevel].reverse().find((entry) => entry.minLevel <= request.level!)?.bonus ?? 0
      : 0;
    return buildCheckResult(
      this,
      request,
      roll('1d20'),
      option.label,
      option.attributeKey,
      baseValue,
      training === 0 ? [] : [{ label: 'Treinamento', value: training }]
    );
  }

  interpretResult(result: CheckResult) {
    const margin = result.finalResult - result.difficulty;
    const success = margin >= 0;
    return { success, margin, outcome: success ? 'success' as const : 'failure' as const };
  }
}
