import { readCharacterRuleSheet, validateCharacterRulesetMetadata } from '../characters/characterSheet.js';
import { buildCheckResult } from '../checks/resultBuilder.js';
import { isValidDiceExpression } from '../dice/roller.js';
import {
  RulesValidationError,
  type CharacterCreationSchema,
  type CheckRequest,
  type CheckResult,
  type DiceResult,
  type RuleCheckOptions,
  type RulesAdapter
} from '../types.js';

export const dnd5e2014VersionKey = '2014-srd-5.1';

const abilities = [
  { key: 'strength', label: 'Força' },
  { key: 'dexterity', label: 'Destreza' },
  { key: 'constitution', label: 'Constituição' },
  { key: 'intelligence', label: 'Inteligência' },
  { key: 'wisdom', label: 'Sabedoria' },
  { key: 'charisma', label: 'Carisma' }
] as const;

const skills = [
  { key: 'acrobatics', label: 'Acrobacia', attributeKey: 'dexterity' },
  { key: 'animal-handling', label: 'Lidar com Animais', attributeKey: 'wisdom' },
  { key: 'arcana', label: 'Arcanismo', attributeKey: 'intelligence' },
  { key: 'athletics', label: 'Atletismo', attributeKey: 'strength' },
  { key: 'deception', label: 'Enganação', attributeKey: 'charisma' },
  { key: 'history', label: 'História', attributeKey: 'intelligence' },
  { key: 'insight', label: 'Intuição', attributeKey: 'wisdom' },
  { key: 'intimidation', label: 'Intimidação', attributeKey: 'charisma' },
  { key: 'investigation', label: 'Investigação', attributeKey: 'intelligence' },
  { key: 'medicine', label: 'Medicina', attributeKey: 'wisdom' },
  { key: 'nature', label: 'Natureza', attributeKey: 'intelligence' },
  { key: 'perception', label: 'Percepção', attributeKey: 'wisdom' },
  { key: 'performance', label: 'Atuação', attributeKey: 'charisma' },
  { key: 'persuasion', label: 'Persuasão', attributeKey: 'charisma' },
  { key: 'sleight-of-hand', label: 'Prestidigitação', attributeKey: 'dexterity' },
  { key: 'religion', label: 'Religião', attributeKey: 'intelligence' },
  { key: 'stealth', label: 'Furtividade', attributeKey: 'dexterity' },
  { key: 'survival', label: 'Sobrevivência', attributeKey: 'wisdom' }
] as const;

const abilityLabels = new Map<string, string>(abilities.map(({ key, label }) => [key, label]));
const skillByKey = new Map<string, (typeof skills)[number]>(skills.map((skill) => [skill.key, skill]));
const optionList: RuleCheckOptions = {
  attributes: abilities.map(({ key, label }) => ({ key, label })),
  skills: skills.map((skill) => ({ ...skill })),
  resistances: abilities.map(({ key, label }) => ({ key, label, attributeKey: key }))
};

function proficiencyBonus(level: number) {
  return Math.floor((level - 1) / 4) + 2;
}

function validateDifficulty(difficulty: number) {
  if (!Number.isSafeInteger(difficulty) || difficulty < 0 || difficulty > 1_000_000) {
    throw new RulesValidationError('A dificuldade deve ser um inteiro entre 0 e 1000000.');
  }
}

export class Dnd5e2014Adapter implements RulesAdapter {
  readonly adapterId = 'dnd-5e-2014-srd-5.1';
  readonly experimental = false;

  constructor(
    readonly systemId: string,
    readonly rulesetVersionId: string
  ) {}

  validateAttributes(attributes: Readonly<Record<string, unknown>>) {
    validateCharacterRulesetMetadata(attributes, this.systemId, this.rulesetVersionId);
    const sheet = readCharacterRuleSheet(attributes);
    for (const [key, score] of Object.entries(sheet.stats)) {
      if (abilityLabels.has(key) && (score < 1 || score > 30)) {
        throw new RulesValidationError(`O valor do atributo "${key}" deve estar entre 1 e 30.`);
      }
    }
    if (sheet.trainedSkills.some((key) => !skillByKey.has(key))) {
      throw new RulesValidationError('A ficha contém uma perícia treinada que não pertence ao SRD 5.1.');
    }
    if (sheet.trainedResistances.some((key) => !abilityLabels.has(key))) {
      throw new RulesValidationError('A ficha contém uma resistência inválida para o SRD 5.1.');
    }
    if (attributes.level !== undefined && attributes.level !== null
      && (!Number.isSafeInteger(attributes.level) || Number(attributes.level) < 1 || Number(attributes.level) > 20)) {
      throw new RulesValidationError('O nível do personagem deve estar entre 1 e 20.');
    }
  }

  validateCharacterSheet(attributes: Readonly<Record<string, unknown>>, level: number | null) {
    this.validateAttributes(attributes);
    const sheet = readCharacterRuleSheet(attributes);
    if (abilities.some(({ key }) => sheet.stats[key] === undefined)) {
      throw new RulesValidationError('Preencha os seis atributos de D&D 5e antes de salvar a ficha.');
    }
    if (level === null || !Number.isSafeInteger(level) || level < 1 || level > 20) {
      throw new RulesValidationError('O nível de D&D 5e deve estar entre 1 e 20.');
    }
  }

  validateAction(action: { kind: 'attribute' | 'skill' | 'resistance'; attribute: string; difficulty: number; diceExpression?: string }) {
    validateDifficulty(action.difficulty);
    const known = action.kind === 'attribute'
      ? abilityLabels.has(action.attribute)
      : action.kind === 'skill'
        ? skillByKey.has(action.attribute)
        : abilityLabels.has(action.attribute);
    if (!known) throw new RulesValidationError('O teste selecionado não pertence ao ruleset SRD 5.1.');
    if (action.diceExpression !== undefined && action.diceExpression !== '1d20') {
      throw new RulesValidationError('O SRD 5.1 usa d20 para este tipo de teste; a expressão não pode ser alterada.');
    }
    if (action.diceExpression !== undefined && !isValidDiceExpression(action.diceExpression)) {
      throw new RulesValidationError('A expressão de dados é inválida.');
    }
  }

  getCheckOptions() {
    return optionList;
  }

  getCharacterCreationSchema(): CharacterCreationSchema {
    return {
      rulesetVersionId: this.rulesetVersionId,
      schemaVersion: 1,
      availability: {
        status: 'incomplete',
        reason: 'Este adaptador possui opções para testes, mas ainda não possui um esquema validado de criação de ficha completo.'
      },
      steps: []
    };
  }

  executeCheck(request: CheckRequest, roll: (expression: string) => DiceResult): CheckResult {
    const sheet = readCharacterRuleSheet(request.attributes);
    if (request.level !== null
      && (!Number.isSafeInteger(request.level) || request.level < 1 || request.level > 20)) {
      throw new RulesValidationError('O nível do personagem deve estar entre 1 e 20.');
    }
    const skill = request.kind === 'skill' ? skillByKey.get(request.attribute) : undefined;
    const governingAttribute = skill?.attributeKey ?? request.attribute;
    const score = sheet.stats[governingAttribute];
    if (score === undefined || !abilityLabels.has(governingAttribute)) {
      throw new RulesValidationError(`A ficha não possui o valor de "${abilityLabels.get(governingAttribute) ?? governingAttribute}".`);
    }

    const baseValue = Math.floor((score - 10) / 2);
    const trained = request.kind === 'skill'
      ? sheet.trainedSkills.includes(request.attribute)
      : request.kind === 'resistance' && sheet.trainedResistances.includes(request.attribute);
    if (trained && request.level === null) {
      throw new RulesValidationError('Informe o nível para calcular o bônus de proficiência.');
    }
    const training = trained ? proficiencyBonus(request.level!) : 0;
    const label = request.kind === 'skill'
      ? skill?.label ?? request.attribute
      : request.kind === 'resistance'
        ? `${abilityLabels.get(request.attribute) ?? request.attribute} (resistência)`
        : abilityLabels.get(request.attribute) ?? request.attribute;

    return buildCheckResult(
      this,
      request,
      roll('1d20'),
      label,
      governingAttribute,
      baseValue,
      training === 0 ? [] : [{ label: 'Proficiência', value: training }]
    );
  }

  interpretResult(result: CheckResult) {
    const margin = result.finalResult - result.difficulty;
    const success = margin >= 0;
    return { success, margin, outcome: success ? 'success' as const : 'failure' as const };
  }
}
