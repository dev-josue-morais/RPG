import {
  RulesValidationError,
  type CharacterCreationChoices,
  type CharacterCreationDependency,
  type CharacterCreationField,
  type CharacterCreationSchema
} from '../types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSet(value: unknown) {
  return value !== undefined && value !== null && value !== '';
}

function dependencyMatches(dependency: CharacterCreationDependency, choices: CharacterCreationChoices) {
  const actual = choices[dependency.fieldId];
  switch (dependency.operator) {
    case 'equals':
      return actual === dependency.value;
    case 'not-equals':
      return actual !== dependency.value;
    case 'includes':
      return Array.isArray(actual) && actual.includes(dependency.value);
    case 'is-set':
      return isSet(actual) === dependency.value;
  }
}

function matchesDependencies(
  dependencies: CharacterCreationDependency[] | undefined,
  choices: CharacterCreationChoices
) {
  return !dependencies || dependencies.every((dependency) => dependencyMatches(dependency, choices));
}

function allFields(schema: CharacterCreationSchema) {
  return schema.steps.flatMap((step) => step.fields);
}

function validateDependencies(
  dependencies: CharacterCreationDependency[] | undefined,
  fieldIndexes: ReadonlyMap<string, number>,
  sourceId: string,
  sourceIndex: number
) {
  for (const dependency of dependencies ?? []) {
    const dependencyIndex = fieldIndexes.get(dependency.fieldId);
    if (dependencyIndex === undefined || dependencyIndex >= sourceIndex) {
      throw new RulesValidationError(`A dependência declarada em "${sourceId}" não é válida.`);
    }
    if (dependency.operator === 'is-set' && typeof dependency.value !== 'boolean') {
      throw new RulesValidationError(`A dependência declarada em "${sourceId}" precisa de um valor booleano.`);
    }
    if (dependency.operator !== 'is-set' && dependency.value === undefined) {
      throw new RulesValidationError(`A dependência declarada em "${sourceId}" precisa de um valor.`);
    }
  }
}

export function validateCharacterCreationSchema(
  schema: CharacterCreationSchema,
  expectedRulesetVersionId: string
) {
  if (schema.rulesetVersionId !== expectedRulesetVersionId
    || !Number.isSafeInteger(schema.schemaVersion) || schema.schemaVersion < 1) {
    throw new RulesValidationError('O esquema de criação não corresponde à versão de regras solicitada.');
  }
  if (schema.availability.status === 'incomplete' && !schema.availability.reason?.trim()) {
    throw new RulesValidationError('Um esquema incompleto precisa explicar o que falta.');
  }
  if (schema.availability.status === 'available' && schema.steps.length === 0) {
    throw new RulesValidationError('Um esquema disponível precisa conter etapas de criação.');
  }

  const fields = allFields(schema);
  const fieldIndexes = new Map<string, number>();
  const stepIds = new Set<string>();
  let fieldIndex = 0;
  for (const step of schema.steps) {
    if (!step.id.trim() || stepIds.has(step.id) || !step.title.trim()) {
      throw new RulesValidationError('O esquema contém uma etapa sem identificador ou título único.');
    }
    if (schema.availability.status === 'available' && step.fields.length === 0) {
      throw new RulesValidationError('Um esquema disponível não pode conter etapas sem campos.');
    }
    stepIds.add(step.id);
    for (const field of step.fields) {
      if (!field.id.trim() || fieldIndexes.has(field.id) || !field.label.trim()) {
        throw new RulesValidationError('O esquema contém um campo sem identificador ou rótulo único.');
      }
      fieldIndexes.set(field.id, fieldIndex++);
      if (field.type === 'text'
        && (field.minLength !== undefined && (!Number.isSafeInteger(field.minLength) || field.minLength < 0)
          || field.maxLength !== undefined && (!Number.isSafeInteger(field.maxLength) || field.maxLength < 0)
          || field.minLength !== undefined && field.maxLength !== undefined && field.minLength > field.maxLength)) {
        throw new RulesValidationError(`Os limites do campo "${field.id}" são inválidos.`);
      }
      if (field.type === 'number'
        && (field.minimum !== undefined && !Number.isFinite(field.minimum)
          || field.maximum !== undefined && !Number.isFinite(field.maximum)
          || field.minimum !== undefined && field.maximum !== undefined && field.minimum > field.maximum)) {
        throw new RulesValidationError(`Os limites do campo "${field.id}" são inválidos.`);
      }
      if (field.type === 'multi-select'
        && (field.minimumSelections !== undefined
            && (!Number.isSafeInteger(field.minimumSelections) || field.minimumSelections < 0)
          || field.maximumSelections !== undefined
            && (!Number.isSafeInteger(field.maximumSelections) || field.maximumSelections < 0)
          || field.minimumSelections !== undefined && field.maximumSelections !== undefined
            && field.minimumSelections > field.maximumSelections
          || field.minimumSelections !== undefined && field.minimumSelections > field.options.length)) {
        throw new RulesValidationError(`Os limites de seleção do campo "${field.id}" são inválidos.`);
      }
      const optionIds = new Set<string>();
      const options = field.type === 'single-select' || field.type === 'multi-select' ? field.options : [];
      if (schema.availability.status === 'available'
        && (field.type === 'single-select' || field.type === 'multi-select')
        && options.length === 0) {
        throw new RulesValidationError(`O campo "${field.id}" não possui opções disponíveis.`);
      }
      for (const option of options) {
        if (!option.id.trim() || !option.label.trim() || optionIds.has(option.id)) {
          throw new RulesValidationError(`O campo "${field.id}" contém opções inválidas ou duplicadas.`);
        }
        optionIds.add(option.id);
      }
    }
  }

  for (const field of fields) {
    const fieldIndex = fieldIndexes.get(field.id);
    if (fieldIndex === undefined) throw new RulesValidationError(`O campo "${field.id}" não está indexado.`);
    validateDependencies(field.dependsOn, fieldIndexes, field.id, fieldIndex);
    for (const option of field.type === 'single-select' || field.type === 'multi-select' ? field.options : []) {
      validateDependencies(option.dependsOn, fieldIndexes, `${field.id}.${option.id}`, fieldIndex);
    }
  }
}

function validateField(field: CharacterCreationField, value: unknown, choices: CharacterCreationChoices) {
  if (!matchesDependencies(field.dependsOn, choices)) {
    if (isSet(value)) throw new RulesValidationError(`O campo "${field.label}" não está disponível para as escolhas atuais.`);
    return;
  }

  const missing = value === undefined || value === null || value === '';
  if (missing) {
    if (field.required) throw new RulesValidationError(`Preencha o campo obrigatório "${field.label}".`);
    return;
  }

  switch (field.type) {
    case 'text': {
      if (typeof value !== 'string') throw new RulesValidationError(`O campo "${field.label}" deve ser texto.`);
      if (field.required && !value.trim()) throw new RulesValidationError(`Preencha o campo obrigatório "${field.label}".`);
      if (field.minLength !== undefined && value.length < field.minLength
        || field.maxLength !== undefined && value.length > field.maxLength) {
        throw new RulesValidationError(`O texto do campo "${field.label}" está fora dos limites permitidos.`);
      }
      return;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)
        || (field.integer && !Number.isSafeInteger(value))
        || (field.minimum !== undefined && value < field.minimum)
        || (field.maximum !== undefined && value > field.maximum)) {
        throw new RulesValidationError(`O valor do campo "${field.label}" está fora dos limites permitidos.`);
      }
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean') throw new RulesValidationError(`O campo "${field.label}" deve ser verdadeiro ou falso.`);
      return;
    case 'single-select': {
      const option = typeof value === 'string' ? field.options.find((item) => item.id === value) : undefined;
      if (!option || !matchesDependencies(option.dependsOn, choices)) {
        throw new RulesValidationError(`A opção selecionada em "${field.label}" não é válida.`);
      }
      return;
    }
    case 'multi-select': {
      if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')
        || new Set(value).size !== value.length) {
        throw new RulesValidationError(`As opções selecionadas em "${field.label}" não são válidas.`);
      }
      const visibleOptionIds = new Set(field.options
        .filter((option) => matchesDependencies(option.dependsOn, choices))
        .map((option) => option.id));
      const minimum = field.minimumSelections ?? (field.required ? 1 : 0);
      if (value.length < minimum
        || (field.maximumSelections !== undefined && value.length > field.maximumSelections)
        || value.some((entry) => !visibleOptionIds.has(entry))) {
        throw new RulesValidationError(`A quantidade ou as opções selecionadas em "${field.label}" não são válidas.`);
      }
    }
  }
}

export function validateCharacterCreationChoices(
  schema: CharacterCreationSchema,
  choices: CharacterCreationChoices
) {
  validateCharacterCreationSchema(schema, schema.rulesetVersionId);
  if (schema.availability.status !== 'available') {
    throw new RulesValidationError(schema.availability.reason ?? 'A criação ainda não está disponível para este ruleset.');
  }
  if (!isRecord(choices)) throw new RulesValidationError('As escolhas de criação devem ser um objeto.');

  const fields = allFields(schema);
  const fieldIds = new Set(fields.map((field) => field.id));
  for (const key of Object.keys(choices)) {
    if (key === 'pointBudget' && schema.pointBudget) continue;
    if (!fieldIds.has(key)) throw new RulesValidationError(`O campo "${key}" não existe neste esquema de criação.`);
  }
  for (const field of fields) validateField(field, choices[field.id], choices);
  validateCharacterPointBudget(schema, choices);
}

export function validateCharacterPointBudget(
  schema: CharacterCreationSchema,
  choices: CharacterCreationChoices
) {
  const budget = schema.pointBudget;
  if (!budget) return;
  if (!Number.isSafeInteger(budget.initialPoints) || budget.initialPoints < 0
    || !Number.isSafeInteger(budget.minimumRemaining) || budget.minimumRemaining < 0
    || budget.maximumRemaining !== undefined
    && (!Number.isSafeInteger(budget.maximumRemaining) || budget.maximumRemaining < budget.minimumRemaining)) {
    throw new RulesValidationError('O orçamento de pontos contém limites inválidos.');
  }
  if ((budget.sourceStatus === 'verified') !== budget.official) {
    throw new RulesValidationError('Orçamento marcado como verificado deve declarar a regra oficial.');
  }

  const selected = isRecord(choices.pointBudget) ? choices.pointBudget : {};
  let used = 0;
  let remaining = budget.initialPoints;
  const keys = new Set<string>();
  for (const cost of budget.costs) {
    if (!cost.key.trim() || keys.has(cost.key) || !cost.label.trim()) {
      throw new RulesValidationError('O orçamento contém custos inválidos ou duplicados.');
    }
    keys.add(cost.key);
    if (!Number.isFinite(cost.cost) || cost.cost < 0
      || cost.credit !== undefined && (!Number.isFinite(cost.credit) || cost.credit < 0)
      || cost.category === 'disadvantage' && cost.credit === undefined
      || cost.minimum !== undefined && (!Number.isSafeInteger(cost.minimum) || cost.minimum < 0)
      || cost.maximum !== undefined && (!Number.isSafeInteger(cost.maximum) || cost.maximum < 0)
      || cost.minimum !== undefined && cost.maximum !== undefined && cost.minimum > cost.maximum) {
      throw new RulesValidationError(`O custo de "${cost.label}" é inválido.`);
    }
    const value = selected[cost.key] ?? 0;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (cost.minimum ?? 0)
      || (cost.maximum !== undefined && value > cost.maximum)) {
      throw new RulesValidationError(`O valor de "${cost.label}" está fora dos limites permitidos.`);
    }
    const dependencies = cost.dependsOn ?? [];
    if (value > 0 && !matchesDependencies(dependencies, choices)) {
      throw new RulesValidationError(`Os requisitos de "${cost.label}" não foram atendidos.`);
    }
    const quantity = cost.category === 'disadvantage'
      ? -(cost.credit ?? 0) * value
      : cost.cost * value;
    used += quantity;
  }
  for (const key of Object.keys(selected)) {
    if (!keys.has(key)) throw new RulesValidationError(`A característica "${key}" não pertence ao orçamento disponível.`);
  }
  remaining = budget.initialPoints - used;
  if (remaining < budget.minimumRemaining
    || (budget.maximumRemaining !== undefined && remaining > budget.maximumRemaining)) {
    throw new RulesValidationError('O orçamento de pontos ficou fora dos limites permitidos.');
  }
}
