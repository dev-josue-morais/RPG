export interface Pagination {
  limit: number;
  offset: number;
  total: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

export interface World {
  id: string;
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
  createdAt: string;
  updatedAt: string;
  campaignCount: number;
}

export interface WorldInput {
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
}

export type WorldDetails = {
  world: World;
  campaigns: Campaign[];
};

export type CampaignStatus = 'preparation' | 'active' | 'paused' | 'completed';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'deadly';

export interface Campaign {
  id: string;
  worldId: string;
  worldName: string | null;
  name: string;
  description: string | null;
  gameSystemId: string;
  gameSystemName: string | null;
  gameSystemSlug: string | null;
  rulesetVersionId: string;
  rulesetVersion: string | null;
  openingScene: string | null;
  narrativeStyle: string;
  difficulty: Difficulty;
  language: string;
  status: CampaignStatus;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignInput {
  worldId: string;
  name: string;
  description: string | null;
  gameSystemId: string;
  rulesetVersionId: string;
  openingScene: string | null;
  narrativeStyle: string;
  difficulty: Difficulty;
  language: string;
}

export type CampaignPatch = Partial<Omit<CampaignInput, 'worldId'>> & {
  status?: CampaignStatus;
};

export interface GameSystem {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface RulesetVersion {
  id: string;
  versionKey: string;
  adapterId: string | null;
  options: CheckAvailability['options'];
}

export interface CharacterFields {
  name: string;
  description: string | null;
  appearance: string | null;
  background: string | null;
  race: string | null;
  characterClass: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  currentHp: number | null;
  maximumHp: number | null;
  defense: number | null;
  experience: number | null;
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
  | (CharacterCreationFieldBase & { type: 'text'; minLength?: number; maxLength?: number })
  | (CharacterCreationFieldBase & { type: 'number'; minimum?: number; maximum?: number; integer?: boolean })
  | (CharacterCreationFieldBase & { type: 'boolean' })
  | (CharacterCreationFieldBase & { type: 'single-select'; options: CharacterCreationOption[] })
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
}

export interface CharacterTemplate extends CharacterFields {
  id: string;
  createdAt: string;
  updatedAt: string;
  campaignCount: number;
}

export interface CharacterCampaignUsage {
  campaignId: string;
  campaignName: string;
  characterId: string;
  characterName: string;
  status: CampaignCharacterStatus;
}

export interface CharacterTemplateDetails {
  character: CharacterTemplate;
  campaigns: CharacterCampaignUsage[];
}

export type CampaignCharacterStatus = 'active' | 'inactive' | 'retired';

export interface CampaignCharacter {
  id: string;
  campaignId: string;
  templateId: string | null;
  name: string;
  race: string | null;
  characterClass: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  currentHp: number | null;
  maximumHp: number | null;
  defense: number | null;
  experience: number | null;
  notes: string | null;
  status: CampaignCharacterStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignCharacterInput {
  name: string;
  race: string | null;
  characterClass: string | null;
  level: number | null;
  attributes: Record<string, unknown>;
  currentHp: number | null;
  maximumHp: number | null;
  defense: number | null;
  experience: number | null;
  notes: string | null;
  status: CampaignCharacterStatus;
}

export interface GameRoll {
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
  outcome: 'success' | 'failure' | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CharacterCheck {
  characterId: string;
  kind: 'attribute' | 'skill' | 'resistance';
  attribute: string;
  targetLabel: string;
  governingAttribute: string | null;
  dice: { expression: string; rolls: number[]; modifier: number; total: number };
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

export interface CheckAvailability {
  available: boolean;
  adapterId: string | null;
  experimental: boolean;
  options: {
    attributes: Array<{ key: string; label: string; attributeKey?: string }>;
    skills: Array<{ key: string; label: string; attributeKey?: string }>;
    resistances: Array<{ key: string; label: string; attributeKey?: string }>;
  } | null;
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/+$/, '');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function request<T>(
  path: string,
  accessToken: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const response = await fetch(`${apiBaseUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });

  const payload: unknown = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'Não foi possível concluir a solicitação.';
    throw new ApiRequestError(message, response.status);
  }
  return payload as T;
}

export const rpgApi = {
  listWorlds(accessToken: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<Page<World>>(`/worlds?${query}`, accessToken);
  },
  getWorld(accessToken: string, id: string) {
    return request<WorldDetails>(`/worlds/${encodeURIComponent(id)}`, accessToken);
  },
  createWorld(accessToken: string, input: WorldInput) {
    return request<{ world: World }>('/worlds', accessToken, { method: 'POST', body: input });
  },
  updateWorld(accessToken: string, id: string, input: Partial<WorldInput>) {
    return request<{ world: World }>(`/worlds/${encodeURIComponent(id)}`, accessToken, { method: 'PATCH', body: input });
  },
  deleteWorld(accessToken: string, id: string) {
    return request<void>(`/worlds/${encodeURIComponent(id)}`, accessToken, { method: 'DELETE' });
  },
  listCampaigns(accessToken: string, pagination: { limit: number; offset: number }, worldId?: string) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    if (worldId) query.set('worldId', worldId);
    return request<Page<Campaign>>(`/campaigns?${query}`, accessToken);
  },
  getCampaign(accessToken: string, id: string) {
    return request<{ campaign: Campaign }>(`/campaigns/${encodeURIComponent(id)}`, accessToken);
  },
  createCampaign(accessToken: string, input: CampaignInput) {
    return request<{ campaign: Campaign }>('/campaigns', accessToken, { method: 'POST', body: input });
  },
  updateCampaign(accessToken: string, id: string, input: CampaignPatch) {
    return request<{ campaign: Campaign }>(`/campaigns/${encodeURIComponent(id)}`, accessToken, { method: 'PATCH', body: input });
  },
  deleteCampaign(accessToken: string, id: string) {
    return request<void>(`/campaigns/${encodeURIComponent(id)}`, accessToken, { method: 'DELETE' });
  },
  listGameSystems(accessToken: string) {
    return request<{ items: GameSystem[] }>('/game-systems', accessToken);
  },
  listRulesets(accessToken: string, gameSystemId: string) {
    return request<{ items: RulesetVersion[] }>(
      `/game-systems/${encodeURIComponent(gameSystemId)}/rulesets`,
      accessToken
    );
  },
  listCharacters(accessToken: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<Page<CharacterTemplate>>(`/characters?${query}`, accessToken);
  },
  getCharacter(accessToken: string, id: string) {
    return request<CharacterTemplateDetails>(`/characters/${encodeURIComponent(id)}`, accessToken);
  },
  getCharacterCreationSchema(accessToken: string, rulesetVersionId: string) {
    return request<{ schema: CharacterCreationSchema }>(
      `/rulesets/${encodeURIComponent(rulesetVersionId)}/character-creation-schema`,
      accessToken
    );
  },
  createCharacterFromRuleset(
    accessToken: string,
    input: {
      name: string;
      description: string | null;
      appearance: string | null;
      background: string | null;
      rulesetVersionId: string;
      choices: Record<string, unknown>;
    }
  ) {
    return request<{ character: CharacterTemplate }>('/characters/from-ruleset', accessToken, {
      method: 'POST',
      body: input
    });
  },
  createCharacter(accessToken: string, input: CharacterFields & { rulesetVersionId?: string | null }) {
    return request<{ character: CharacterTemplate }>('/characters', accessToken, { method: 'POST', body: input });
  },
  updateCharacter(accessToken: string, id: string, input: Partial<CharacterFields> & { rulesetVersionId?: string | null }) {
    return request<{ character: CharacterTemplate }>(`/characters/${encodeURIComponent(id)}`, accessToken, {
      method: 'PATCH',
      body: input
    });
  },
  deleteCharacter(accessToken: string, id: string) {
    return request<void>(`/characters/${encodeURIComponent(id)}`, accessToken, { method: 'DELETE' });
  },
  listCampaignCharacters(accessToken: string, campaignId: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<Page<CampaignCharacter>>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters?${query}`,
      accessToken
    );
  },
  getCampaignCharacter(accessToken: string, campaignId: string, characterId: string) {
    return request<{ character: CampaignCharacter }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}`,
      accessToken
    );
  },
  createCampaignCharacter(
    accessToken: string,
    campaignId: string,
    input: { templateId: string } | CampaignCharacterInput
  ) {
    return request<{ character: CampaignCharacter }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  updateCampaignCharacter(
    accessToken: string,
    campaignId: string,
    characterId: string,
    input: Partial<CampaignCharacterInput>
  ) {
    return request<{ character: CampaignCharacter }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}`,
      accessToken,
      { method: 'PATCH', body: input }
    );
  },
  deleteCampaignCharacter(accessToken: string, campaignId: string, characterId: string) {
    return request<void>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}`,
      accessToken,
      { method: 'DELETE' }
    );
  },
  rollDice(accessToken: string, campaignId: string, expression: string) {
    return request<{ roll: GameRoll }>(
      `/campaigns/${encodeURIComponent(campaignId)}/rolls`,
      accessToken,
      { method: 'POST', body: { expression } }
    );
  },
  checkAvailability(accessToken: string, campaignId: string) {
    return request<CheckAvailability>(
      `/campaigns/${encodeURIComponent(campaignId)}/checks/availability`,
      accessToken
    );
  },
  runCharacterCheck(
    accessToken: string,
    campaignId: string,
    input: {
      characterId: string;
      kind?: 'attribute' | 'skill' | 'resistance';
      attribute: string;
      difficulty: number;
      diceExpression?: string;
    }
  ) {
    return request<{ check: CharacterCheck; roll: GameRoll }>(
      `/campaigns/${encodeURIComponent(campaignId)}/checks`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  listGameRolls(accessToken: string, campaignId: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<Page<GameRoll>>(
      `/campaigns/${encodeURIComponent(campaignId)}/rolls?${query}`,
      accessToken
    );
  }
};
