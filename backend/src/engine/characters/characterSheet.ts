import { RulesValidationError } from '../types.js';

export interface CharacterRuleSheet {
  stats: Record<string, number>;
  trainedSkills: string[];
  trainedResistances: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStats(value: unknown): Record<string, number> {
  if (!isRecord(value)) throw new RulesValidationError('A ficha de regras precisa conter um objeto "stats".');
  const stats: Record<string, number> = {};
  for (const [key, stat] of Object.entries(value)) {
    if (!key.trim() || !Number.isSafeInteger(stat)) {
      throw new RulesValidationError(`O valor do atributo "${key}" deve ser um inteiro.`);
    }
    stats[key] = stat as number;
  }
  return stats;
}

function readKeys(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string' || !entry.trim())) {
    throw new RulesValidationError(`"${field}" deve ser uma lista de identificadores.`);
  }
  return [...new Set(value as string[])];
}

export function readCharacterRuleSheet(attributes: Readonly<Record<string, unknown>>): CharacterRuleSheet {
  const rawSheet = attributes.engine;
  if (rawSheet === undefined) {
    const stats = Object.fromEntries(
      Object.entries(attributes).filter(([key, value]) => key !== 'modifier' && Number.isSafeInteger(value))
    ) as Record<string, number>;
    return {
      stats,
      trainedSkills: [],
      trainedResistances: []
    };
  }

  if (!isRecord(rawSheet)) {
    throw new RulesValidationError('A propriedade "engine" da ficha deve ser um objeto.');
  }
  if (rawSheet.schemaVersion !== undefined && rawSheet.schemaVersion !== 1) {
    throw new RulesValidationError('A versão dos dados de regras da ficha não é compatível.');
  }
  return {
    stats: readStats(rawSheet.stats),
    trainedSkills: readKeys(rawSheet.trainedSkills, 'trainedSkills'),
    trainedResistances: readKeys(rawSheet.trainedResistances, 'trainedResistances')
  };
}

export function validateCharacterRulesetMetadata(
  attributes: Readonly<Record<string, unknown>>,
  systemId: string,
  rulesetVersionId: string
) {
  const engine = attributes.engine;
  if (!isRecord(engine)) return;
  if (engine.gameSystemId !== undefined && engine.gameSystemId !== systemId) {
    throw new RulesValidationError('A ficha pertence a outro sistema de RPG.');
  }
  if (engine.rulesetVersionId !== undefined && engine.rulesetVersionId !== rulesetVersionId) {
    throw new RulesValidationError('A ficha pertence a outra versão de regras.');
  }
}
