import { RulesValidationError } from '../types.js';

export type OwnRpgChoiceKind = 'attribute' | 'skill' | 'advantage' | 'disadvantage';
export type OwnRpgCheckTarget = 'attribute' | 'skill';

export interface OwnRpgRequirement {
  kind: OwnRpgChoiceKind;
  key: string;
  minimum: number;
}

export interface OwnRpgEffect {
  type: 'check_modifier';
  target: OwnRpgCheckTarget;
  key: string;
  value: number;
}

export interface OwnRpgAttribute {
  key: string;
  label: string;
  description: string;
  minimum: number;
  maximum: number;
  costPerRank: number;
  enabled: boolean;
}

export interface OwnRpgSkill {
  key: string;
  label: string;
  description: string;
  category: string;
  attributeKey: string;
  maximumRank: number;
  costPerRank: number;
  enabled: boolean;
  requirements: OwnRpgRequirement[];
  incompatibleWith: OwnRpgRequirement[];
  effects: OwnRpgEffect[];
}

export interface OwnRpgFeature {
  key: string;
  label: string;
  description: string;
  cost: number;
  credit: number;
  maximumRank: number;
  enabled: boolean;
  requirements: OwnRpgRequirement[];
  incompatibleWith: OwnRpgRequirement[];
  effects: OwnRpgEffect[];
}

export interface OwnRpgRules {
  version: 1;
  startingPoints: number;
  maximumDisadvantageCredits: number;
  maximumAttributePoints: number;
  maximumSkillPoints: number;
  maximumAdvantages: number;
  maximumDisadvantages: number;
  attributes: OwnRpgAttribute[];
  skills: OwnRpgSkill[];
  advantages: OwnRpgFeature[];
  disadvantages: OwnRpgFeature[];
}

export interface OwnRpgChoices {
  attributes: Record<string, number>;
  skills: Record<string, number>;
  advantages: Record<string, number>;
  disadvantages: Record<string, number>;
}

export const ownRpgSystemSlug = 'sistema-proprio-rpg';
export const ownRpgRulesetVersionKey = '1.0';

const effect = (
  target: OwnRpgCheckTarget,
  key: string,
  value: number
): OwnRpgEffect => ({ type: 'check_modifier', target, key, value });

export const defaultOwnRpgRules: OwnRpgRules = {
  version: 1,
  startingPoints: 20,
  maximumDisadvantageCredits: 4,
  maximumAttributePoints: 18,
  maximumSkillPoints: 8,
  maximumAdvantages: 2,
  maximumDisadvantages: 2,
  attributes: [
    { key: 'strength', label: 'Força', description: 'Potência física, esforço e impacto.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true },
    { key: 'agility', label: 'Agilidade', description: 'Coordenação, equilíbrio e rapidez.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true },
    { key: 'vigor', label: 'Vigor', description: 'Resistência, saúde e persistência.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true },
    { key: 'intellect', label: 'Intelecto', description: 'Raciocínio, memória e conhecimento.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true },
    { key: 'perception', label: 'Percepção', description: 'Atenção, sentidos e leitura do ambiente.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true },
    { key: 'presence', label: 'Presença', description: 'Comunicação, empatia e influência.', minimum: 0, maximum: 5, costPerRank: 1, enabled: true }
  ],
  skills: [
    { key: 'athletics', label: 'Atletismo', description: 'Escalar, saltar e realizar esforço físico.', category: 'Físicas', attributeKey: 'strength', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'acrobatics', label: 'Acrobacia', description: 'Equilíbrio, quedas e movimentos precisos.', category: 'Físicas', attributeKey: 'agility', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'stealth', label: 'Furtividade', description: 'Mover-se sem chamar atenção.', category: 'Físicas', attributeKey: 'agility', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'endurance', label: 'Resistência', description: 'Suportar esforço, fadiga e condições adversas.', category: 'Físicas', attributeKey: 'vigor', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'research', label: 'Investigação', description: 'Encontrar pistas e relacionar informações.', category: 'Conhecimento', attributeKey: 'intellect', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'craft', label: 'Ofício', description: 'Construir, reparar ou avaliar objetos.', category: 'Conhecimento', attributeKey: 'intellect', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'medicine', label: 'Medicina', description: 'Reconhecer doenças e prestar cuidados.', category: 'Conhecimento', attributeKey: 'intellect', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'observation', label: 'Observação', description: 'Notar detalhes, mudanças e ameaças.', category: 'Percepção', attributeKey: 'perception', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'survival', label: 'Sobrevivência', description: 'Orientar-se e encontrar recursos no ambiente.', category: 'Percepção', attributeKey: 'perception', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'insight', label: 'Intuição', description: 'Interpretar comportamentos e intenções.', category: 'Percepção', attributeKey: 'perception', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'persuasion', label: 'Persuasão', description: 'Apresentar argumentos e negociar.', category: 'Social', attributeKey: 'presence', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] },
    { key: 'performance', label: 'Expressão', description: 'Comunicar ideias por meio de atuação ou arte.', category: 'Social', attributeKey: 'presence', maximumRank: 3, costPerRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [] }
  ],
  advantages: [
    { key: 'quick_reflexes', label: 'Reflexos rápidos', description: 'Reage com agilidade a mudanças súbitas.', cost: 2, credit: 0, maximumRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [effect('attribute', 'agility', 1)] },
    { key: 'keen_observer', label: 'Olhar atento', description: 'Percebe detalhes que passariam despercebidos.', cost: 2, credit: 0, maximumRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [effect('attribute', 'perception', 1)] },
    { key: 'fieldwise', label: 'Vivência do campo', description: 'Conhecimento prático de ambientes naturais.', cost: 2, credit: 0, maximumRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [effect('skill', 'survival', 1)] }
  ],
  disadvantages: [
    { key: 'frail', label: 'Constituição frágil', description: 'Tem mais dificuldade para resistir a esforço físico prolongado.', cost: 0, credit: 2, maximumRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [effect('attribute', 'vigor', -1)] },
    { key: 'socially_awkward', label: 'Jeito reservado', description: 'Encontra dificuldade adicional em interações sociais diretas.', cost: 0, credit: 2, maximumRank: 1, enabled: true, requirements: [], incompatibleWith: [], effects: [effect('attribute', 'presence', -1)] }
  ]
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number) {
  return Number.isSafeInteger(value) && Number(value) >= minimum && Number(value) <= maximum;
}

function validateRequirement(
  value: unknown,
  rules: OwnRpgRules,
  source: string
): value is OwnRpgRequirement {
  if (!isRecord(value) || !['attribute', 'skill', 'advantage', 'disadvantage'].includes(String(value.kind))
    || !hasOnlyKeys(value, ['kind', 'key', 'minimum'])
    || typeof value.key !== 'string' || !isIntegerInRange(value.minimum, 0, 100)) {
    throw new RulesValidationError(`Requisito inválido em "${source}".`);
  }
  const entries = rules[`${value.kind}s` as 'attributes' | 'skills' | 'advantages' | 'disadvantages'];
  if (!entries.some((entry) => entry.key === value.key && entry.enabled)) {
    throw new RulesValidationError(`Requisito desconhecido em "${source}".`);
  }
  return true;
}

function validateEffect(value: unknown, rules: OwnRpgRules, source: string): value is OwnRpgEffect {
  if (!isRecord(value) || value.type !== 'check_modifier'
    || !hasOnlyKeys(value, ['type', 'target', 'key', 'value'])
    || !['attribute', 'skill'].includes(String(value.target))
    || typeof value.key !== 'string' || !isIntegerInRange(value.value, -5, 5) || value.value === 0) {
    throw new RulesValidationError(`Efeito mecânico não permitido em "${source}".`);
  }
  const entries = value.target === 'attribute' ? rules.attributes : rules.skills;
  if (!entries.some((entry) => entry.key === value.key && entry.enabled)) {
    throw new RulesValidationError(`O efeito de "${source}" aponta para uma característica inexistente.`);
  }
  return true;
}

export function validateOwnRpgRules(value: unknown): OwnRpgRules {
  if (!isRecord(value) || value.version !== 1
    || !hasOnlyKeys(value, [
      'version', 'startingPoints', 'maximumDisadvantageCredits', 'maximumAttributePoints',
      'maximumSkillPoints', 'maximumAdvantages', 'maximumDisadvantages',
      'attributes', 'skills', 'advantages', 'disadvantages'
    ])
    || !isIntegerInRange(value.startingPoints, 0, 1000)
    || !isIntegerInRange(value.maximumDisadvantageCredits, 0, 1000)
    || !isIntegerInRange(value.maximumAttributePoints, 0, 1000)
    || !isIntegerInRange(value.maximumSkillPoints, 0, 1000)
    || !isIntegerInRange(value.maximumAdvantages, 0, 100)
    || !isIntegerInRange(value.maximumDisadvantages, 0, 100)
    || !Array.isArray(value.attributes) || !Array.isArray(value.skills)
    || !Array.isArray(value.advantages) || !Array.isArray(value.disadvantages)) {
    throw new RulesValidationError('A configuração do Sistema Próprio — RPG não é válida.');
  }
  const rules = value as unknown as OwnRpgRules;
  const allEntries = [...rules.attributes, ...rules.skills, ...rules.advantages, ...rules.disadvantages];
  const keys = new Set<string>();
  for (const entry of allEntries) {
    if (!isRecord(entry) || typeof entry.key !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(entry.key)
      || typeof entry.label !== 'string' || !entry.label.trim() || entry.label.length > 100
      || typeof entry.description !== 'string' || entry.description.length > 2000
      || typeof entry.enabled !== 'boolean' || keys.has(entry.key)) {
      throw new RulesValidationError('A configuração possui identificadores, rótulos ou descrições inválidos.');
    }
    const allowed = 'attributeKey' in entry
      ? ['key', 'label', 'description', 'category', 'attributeKey', 'maximumRank', 'costPerRank', 'enabled', 'requirements', 'incompatibleWith', 'effects']
      : 'cost' in entry
        ? ['key', 'label', 'description', 'cost', 'credit', 'maximumRank', 'enabled', 'requirements', 'incompatibleWith', 'effects']
        : ['key', 'label', 'description', 'minimum', 'maximum', 'costPerRank', 'enabled'];
    if (!hasOnlyKeys(entry, allowed)) {
      throw new RulesValidationError(`A característica "${entry.label}" contém propriedades não permitidas.`);
    }
    keys.add(entry.key);
  }
  if (rules.attributes.length === 0 || !rules.attributes.some((entry) => entry.enabled)) {
    throw new RulesValidationError('A configuração precisa oferecer ao menos um atributo.');
  }
  for (const attribute of rules.attributes) {
    if (!isIntegerInRange(attribute.minimum, 0, 100)
      || !isIntegerInRange(attribute.maximum, attribute.minimum, 100)
      || !isIntegerInRange(attribute.costPerRank, 0, 100)) {
      throw new RulesValidationError(`Limites ou custo inválidos para "${attribute.label}".`);
    }
  }
  for (const skill of rules.skills) {
    if (typeof skill.category !== 'string' || !skill.category.trim()
      || !rules.attributes.some((attribute) => attribute.key === skill.attributeKey)
      || !isIntegerInRange(skill.maximumRank, 0, 100)
      || !isIntegerInRange(skill.costPerRank, 0, 100)) {
      throw new RulesValidationError(`Configuração inválida para a perícia "${skill.label}".`);
    }
  }
  for (const [kind, features] of [
    ['advantage', rules.advantages],
    ['disadvantage', rules.disadvantages]
  ] as const) {
    for (const feature of features) {
      if (!isIntegerInRange(feature.maximumRank, 0, 100)
        || !isIntegerInRange(feature.cost, 0, 1000)
        || !isIntegerInRange(feature.credit, 0, 1000)
        || !Array.isArray(feature.effects) || feature.effects.length === 0
        || !Array.isArray(feature.requirements) || !Array.isArray(feature.incompatibleWith)
        || feature.requirements.length > 20 || feature.incompatibleWith.length > 20) {
        throw new RulesValidationError(`Configuração incompleta para "${feature.label}".`);
      }
      if (kind === 'advantage' && feature.credit !== 0
        || kind === 'disadvantage' && feature.cost !== 0) {
        throw new RulesValidationError(`Custo ou crédito incompatível para "${feature.label}".`);
      }
      for (const requirement of [...feature.requirements, ...feature.incompatibleWith]) {
        validateRequirement(requirement, rules, feature.label);
      }
      for (const mechanicalEffect of feature.effects) validateEffect(mechanicalEffect, rules, feature.label);
    }
  }
  for (const skill of rules.skills) {
    if (!Array.isArray(skill.requirements) || !Array.isArray(skill.incompatibleWith) || !Array.isArray(skill.effects)) {
      throw new RulesValidationError(`Requisitos e efeitos inválidos para a perícia "${skill.label}".`);
    }
    for (const requirement of [...skill.requirements, ...skill.incompatibleWith]) {
      validateRequirement(requirement, rules, skill.label);
    }
    for (const mechanicalEffect of skill.effects) validateEffect(mechanicalEffect, rules, skill.label);
  }
  return rules;
}

function selectedValue(choices: OwnRpgChoices, requirement: OwnRpgRequirement) {
  return choices[`${requirement.kind}s` as keyof OwnRpgChoices][requirement.key] ?? 0;
}

function meetsRequirements(requirements: OwnRpgRequirement[], choices: OwnRpgChoices) {
  return requirements.every((requirement) => selectedValue(choices, requirement) >= requirement.minimum);
}

export function calculateOwnRpgBudget(rules: OwnRpgRules, choices: OwnRpgChoices) {
  let spent = 0;
  let credits = 0;
  let attributesSpent = 0;
  let skillsSpent = 0;
  let advantagesChosen = 0;
  let disadvantagesChosen = 0;
  for (const attribute of rules.attributes.filter((entry) => entry.enabled)) {
    const rank = choices.attributes[attribute.key] ?? 0;
    const cost = rank * attribute.costPerRank;
    attributesSpent += cost;
    spent += cost;
  }
  for (const skill of rules.skills.filter((entry) => entry.enabled)) {
    const rank = choices.skills[skill.key] ?? 0;
    const cost = rank * skill.costPerRank;
    skillsSpent += cost;
    spent += cost;
  }
  for (const feature of rules.advantages.filter((entry) => entry.enabled)) {
    const rank = choices.advantages[feature.key] ?? 0;
    advantagesChosen += rank;
    spent += rank * feature.cost;
  }
  for (const feature of rules.disadvantages.filter((entry) => entry.enabled)) {
    const rank = choices.disadvantages[feature.key] ?? 0;
    disadvantagesChosen += rank;
    credits += rank * feature.credit;
  }
  return {
    spent, credits, attributesSpent, skillsSpent, advantagesChosen, disadvantagesChosen,
    remaining: rules.startingPoints + credits - spent
  };
}

export function validateOwnRpgChoices(rulesInput: unknown, value: unknown): OwnRpgChoices {
  const rules = validateOwnRpgRules(rulesInput);
  if (!isRecord(value)) throw new RulesValidationError('As escolhas do personagem devem formar um objeto.');
  const choices = value as unknown as OwnRpgChoices;
  for (const key of Object.keys(value)) {
    if (!['attributes', 'skills', 'advantages', 'disadvantages', 'equipment'].includes(key)) {
      throw new RulesValidationError(`A escolha "${key}" não existe nesta versão das regras.`);
    }
  }
  for (const [kind, entries, selections] of [
    ['attribute', rules.attributes, choices.attributes],
    ['skill', rules.skills, choices.skills],
    ['advantage', rules.advantages, choices.advantages],
    ['disadvantage', rules.disadvantages, choices.disadvantages]
  ] as const) {
    if (!isRecord(selections)) throw new RulesValidationError(`As escolhas de ${kind} devem ser um objeto.`);
    for (const key of Object.keys(selections)) {
      if (!entries.some((entry) => entry.key === key && entry.enabled)) {
        throw new RulesValidationError(`A escolha "${key}" está desabilitada ou não existe.`);
      }
    }
  }
  for (const attribute of rules.attributes) {
    const rank = choices.attributes[attribute.key] ?? 0;
    if (!attribute.enabled) continue;
    if (!isIntegerInRange(rank, attribute.minimum, attribute.maximum)) {
      throw new RulesValidationError(`O valor do atributo "${attribute.label}" está fora dos limites.`);
    }
  }
  for (const skill of rules.skills) {
    const rank = choices.skills[skill.key] ?? 0;
    if (!skill.enabled && rank > 0 || !isIntegerInRange(rank, 0, skill.maximumRank)) {
      throw new RulesValidationError(`O nível da perícia "${skill.label}" está fora dos limites.`);
    }
    if (rank > 0 && !meetsRequirements(skill.requirements, choices)) {
      throw new RulesValidationError(`Os requisitos da perícia "${skill.label}" não foram atendidos.`);
    }
    if (rank > 0 && skill.incompatibleWith.some((requirement) =>
      selectedValue(choices, requirement) >= requirement.minimum
    )) {
      throw new RulesValidationError(`A perícia "${skill.label}" é incompatível com outra escolha.`);
    }
  }
  for (const [featureKind, entries, selections] of [
    ['advantage', rules.advantages, choices.advantages],
    ['disadvantage', rules.disadvantages, choices.disadvantages]
  ] as const) {
    for (const feature of entries) {
      const rank = selections[feature.key] ?? 0;
      if (!feature.enabled && rank > 0 || !isIntegerInRange(rank, 0, feature.maximumRank)) {
        throw new RulesValidationError(`A quantidade de "${feature.label}" está fora dos limites.`);
      }
      if (rank > 0 && !meetsRequirements(feature.requirements, choices)) {
        throw new RulesValidationError(`Os requisitos de "${feature.label}" não foram atendidos.`);
      }
      if (rank > 0 && feature.incompatibleWith.some((requirement) =>
        selectedValue(choices, requirement) >= requirement.minimum
      )) {
        throw new RulesValidationError(`"${feature.label}" é incompatível com outra escolha.`);
      }
    }
    if (featureKind === 'disadvantage') {
      const credits = entries.reduce((sum, feature) =>
        sum + (selections[feature.key] ?? 0) * feature.credit, 0);
      if (credits > rules.maximumDisadvantageCredits) {
        throw new RulesValidationError('Os créditos por desvantagens excedem o limite da campanha.');
      }
    }
  }
  const totals = calculateOwnRpgBudget(rules, choices);
  if (totals.attributesSpent > rules.maximumAttributePoints
    || totals.skillsSpent > rules.maximumSkillPoints
    || totals.advantagesChosen > rules.maximumAdvantages
    || totals.disadvantagesChosen > rules.maximumDisadvantages) {
    throw new RulesValidationError('Uma das categorias excede o limite definido para a campanha.');
  }
  if (totals.remaining < 0) throw new RulesValidationError('O personagem excede o orçamento de pontos disponível.');
  return choices;
}
