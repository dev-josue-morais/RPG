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
  ownerId: string;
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

export interface OwnRpgRequirement {
  kind: 'attribute' | 'skill' | 'advantage' | 'disadvantage';
  key: string;
  minimum: number;
}

export interface OwnRpgEffect {
  type: 'check_modifier';
  target: 'attribute' | 'skill';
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

export interface CampaignRuleVersion {
  id: string;
  campaignId: string;
  version: number;
  rules: OwnRpgRules;
  createdAt: string;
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
  pointBudget?: CharacterPointBudget;
}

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
  ownerId: string;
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

export interface CampaignAiMessage {
  id: string;
  campaignId: string;
  characterId: string | null;
  authorType: 'player' | 'assistant';
  isTrusted: boolean;
  content: string;
  createdAt: string;
}

export interface CampaignAiPage {
  items: CampaignAiMessage[];
  pagination: { limit: number; offset: number; total: number };
}

export interface NpcDraft {
  name: string;
  category: string;
  description: string;
  narrativeTraits: string[];
  mechanics: Record<string, string | number | boolean | null>;
  motivations: Array<{ title: string; description: string }>;
}

export interface NpcLocation {
  regionId: string | null;
  zoneId: string | null;
  placeId: string | null;
  regionName: string | null;
  zoneName: string | null;
  placeName: string | null;
}

export interface CampaignNpc {
  id: string;
  campaignId: string;
  sourceTemplateId: string | null;
  sourceVersion: number | null;
  name: string;
  category: string;
  description: string;
  narrativeTraits: string[];
  status: string;
  visibility: 'gm_only' | 'campaign';
  location: NpcLocation;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignNpcDetails {
  npc: CampaignNpc;
  aiContextPolicy: 'never' | 'at_scene' | null;
  mechanics: Record<string, unknown> | null;
  currentState: Record<string, unknown> | null;
  secrets: { content: string; aiPolicy: 'never' | 'at_scene'; disclosureGuidance: string | null } | null;
  memories: Array<{ id: string; npcId: string; content: string; audience: 'gm_only' | 'players'; zoneId: string | null; occurredAt: string }>;
  relations: Array<{ id: string; npcId: string; targetType: 'character' | 'npc'; targetId: string; label: string; notes: string; audience: 'gm_only' | 'players' }>;
  motivations: Array<{ id: string; npcId: string; title: string; description: string; status: 'active' | 'fulfilled' | 'abandoned'; audience: 'gm_only' | 'players' }>;
  events: Array<{ id: string; npcId: string; eventType: string; summary: string; audience: 'gm_only' | 'players'; zoneId: string | null; occurredAt: string }>;
}

export interface CampaignNpcProposal {
  id: string;
  campaignId: string;
  status: 'pending' | 'approved' | 'rejected';
  draft: NpcDraft;
  createdAt: string;
  npcId: string | null;
}

export interface NpcTemplate {
  id: string;
  ownerId: string;
  campaignId: string | null;
  scope: 'private' | 'campaign' | 'public';
  currentVersion: number;
  currentDraft: NpcDraft;
  createdAt: string;
  updatedAt: string;
}

export interface ExplorationRegion {
  id: string;
  campaignId: string;
  name: string;
  description: string;
  discoveredAt: string;
}

export interface ExplorationZone {
  id: string;
  campaignId: string;
  regionId: string;
  name: string;
  description: string;
  zoneType: string;
  discoveredAt: string;
}

export interface ExplorationPlace {
  id: string;
  campaignId: string;
  zoneId: string;
  name: string;
  description: string;
  discoveredAt: string;
}

export interface ExplorationConnection {
  id: string;
  campaignId: string;
  fromZoneId: string;
  toZoneId: string;
  name: string;
  connectionType: string;
  travelNotes: string | null;
  discoveredAt: string;
}

export interface ExplorationEvent {
  id: string;
  campaignId: string;
  characterId: string | null;
  eventType: string;
  regionId: string | null;
  zoneId: string | null;
  placeId: string | null;
  connectionId: string | null;
  summary: string;
  occurredAt: string;
}

export interface ExplorationState {
  currentRegion: ExplorationRegion | null;
  currentZone: ExplorationZone | null;
  currentPlace: ExplorationPlace | null;
  knownRegions: ExplorationRegion[];
  knownZones: ExplorationZone[];
  knownPlaces: ExplorationPlace[];
  knownConnections: ExplorationConnection[];
  characterPositions: Array<{
    campaignId: string;
    characterId: string;
    zoneId: string;
    placeId: string | null;
    updatedAt: string;
  }>;
  recentEvents: ExplorationEvent[];
  temporaryNarrativeContext: string | null;
  memorySummary: string;
}

export interface CampaignExplorationResult {
  proposal: unknown;
  result: {
    status: 'applied';
    kind: 'region' | 'zone' | 'place' | 'connection' | 'travel';
    created: boolean;
    regionId?: string;
    zoneId?: string;
    placeId?: string;
    connectionId?: string | null;
    fromZoneId?: string;
    toZoneId?: string;
    positionChanged?: boolean;
    name: string;
  } | null;
  state: ExplorationState;
  message: CampaignAiMessage;
}

export type InventoryLocation = 'equipped' | 'carried' | 'stored';
export type InventoryEquipmentType = 'none' | 'weapon' | 'armor' | 'tool' | 'backpack' | 'consumable' | 'currency' | 'survival' | 'special';

export interface InventoryCatalogItem {
  id: string;
  campaignId: string;
  rulesetVersionId: string;
  compendiumEntryId: string | null;
  name: string;
  description: string | null;
  category: string;
  equipmentType: InventoryEquipmentType;
  consumable: boolean;
  weight: number | null;
  value: number | null;
  maxInitialQuantity: number | null;
  isAuthorized: boolean;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  campaignId: string;
  characterId: string;
  catalogItemId: string | null;
  name: string;
  description: string | null;
  category: string;
  equipmentType: InventoryEquipmentType;
  consumable: boolean;
  weight: number | null;
  value: number | null;
  quantity: number;
  location: InventoryLocation;
  state: string;
  createdAt: string;
  updatedAt: string;
}

export type InventoryEventType =
  | 'item_adquirido' | 'item_consumido' | 'item_descartado' | 'item_equipado'
  | 'item_desequipado' | 'quantidade_alterada' | 'item_transferido' | 'item_guardado';

export interface InventoryEvent {
  id: string;
  campaignId: string;
  characterId: string;
  itemId: string | null;
  catalogItemId: string | null;
  eventType: InventoryEventType;
  quantity: number;
  fromLocation: string | null;
  toLocation: string | null;
  origin: string;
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
  getCampaignRules(accessToken: string, campaignId: string) {
    return request<{ version: CampaignRuleVersion }>(
      `/campaigns/${encodeURIComponent(campaignId)}/rules`,
      accessToken
    );
  },
  getCampaignRuleVersion(accessToken: string, campaignId: string, versionId: string) {
    return request<{ version: CampaignRuleVersion }>(
      `/campaigns/${encodeURIComponent(campaignId)}/rules/${encodeURIComponent(versionId)}`,
      accessToken
    );
  },
  createCampaignRuleVersion(accessToken: string, campaignId: string, rules: OwnRpgRules) {
    return request<{ version: CampaignRuleVersion }>(
      `/campaigns/${encodeURIComponent(campaignId)}/rules`,
      accessToken,
      { method: 'PUT', body: { rules } }
    );
  },
  createCampaignCharacterFromRules(
    accessToken: string,
    campaignId: string,
    input: {
      name: string;
      description: string | null;
      appearance: string | null;
      background: string | null;
      rulesVersionId: string;
      choices: {
        attributes: Record<string, number>;
        skills: Record<string, number>;
        advantages: Record<string, number>;
        disadvantages: Record<string, number>;
        equipment: Array<{ catalogItemId: string; quantity: number }>;
      };
    }
  ) {
    return request<{ character: CampaignCharacter }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/from-rules`,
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
  },
  listCampaignAiMessages(accessToken: string, campaignId: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<CampaignAiPage>(
      `/campaigns/${encodeURIComponent(campaignId)}/ai/messages?${query}`,
      accessToken
    );
  },
  sendCampaignAiMessage(accessToken: string, campaignId: string, characterId: string, content: string) {
    return request<{ message: CampaignAiMessage }>(
      `/campaigns/${encodeURIComponent(campaignId)}/ai/messages`,
      accessToken,
      { method: 'POST', body: { characterId, content } }
    );
  },
  getCampaignExploration(accessToken: string, campaignId: string, characterId: string) {
    const query = new URLSearchParams({ characterId });
    return request<{ state: ExplorationState }>(
      `/campaigns/${encodeURIComponent(campaignId)}/exploration?${query}`,
      accessToken
    );
  },
  exploreCampaign(accessToken: string, campaignId: string, input: {
    characterId: string;
    requestId: string;
    intent: string;
  }) {
    return request<{ exploration: CampaignExplorationResult }>(
      `/campaigns/${encodeURIComponent(campaignId)}/exploration`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  listCampaignNpcs(accessToken: string, campaignId: string) {
    return request<{ items: CampaignNpc[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs`,
      accessToken
    );
  },
  getCampaignNpcLocations(accessToken: string, campaignId: string) {
    return request<{ items: NpcLocation[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/locations`,
      accessToken
    );
  },
  getCampaignNpc(accessToken: string, campaignId: string, npcId: string) {
    return request<{ details: CampaignNpcDetails }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}`,
      accessToken
    );
  },
  createCampaignNpc(accessToken: string, campaignId: string, input: {
    requestId: string;
    draft: NpcDraft;
    status?: string;
    visibility?: 'gm_only' | 'campaign';
    aiContextPolicy?: 'never' | 'at_scene';
    currentState?: Record<string, unknown>;
    location?: { regionId?: string | null; zoneId?: string | null; placeId?: string | null };
  }) {
    return request<{ npc: { npcId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  createCampaignNpcFromTemplate(accessToken: string, campaignId: string, input: {
    requestId: string;
    templateId: string;
    version: number;
    name?: string;
    status?: string;
    visibility?: 'gm_only' | 'campaign';
    aiContextPolicy?: 'never' | 'at_scene';
    currentState?: Record<string, unknown>;
    location?: { regionId?: string | null; zoneId?: string | null; placeId?: string | null };
  }) {
    return request<{ npc: { npcId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/from-template`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  updateCampaignNpc(accessToken: string, campaignId: string, npcId: string, input: {
    requestId: string;
    name?: string;
    category?: string;
    description?: string;
    narrativeTraits?: string[];
    mechanics?: Record<string, string | number | boolean | null>;
    currentState?: Record<string, unknown>;
    motivations?: Array<{ title: string; description: string }>;
    status?: string;
    visibility?: 'gm_only' | 'campaign';
    aiContextPolicy?: 'never' | 'at_scene';
    location?: { regionId?: string | null; zoneId?: string | null; placeId?: string | null };
  }) {
    return request<{ npc: { npcId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}`,
      accessToken,
      { method: 'PATCH', body: input }
    );
  },
  setCampaignNpcSecret(accessToken: string, campaignId: string, npcId: string, input: {
    requestId: string;
    content: string;
    aiPolicy: 'never' | 'at_scene';
    disclosureGuidance: string | null;
  }) {
    return request<{ secret: { npcId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}/secret`,
      accessToken,
      { method: 'PUT', body: input }
    );
  },
  addCampaignNpcMemory(accessToken: string, campaignId: string, npcId: string, input: {
    requestId: string;
    content: string;
    audience: 'gm_only' | 'players';
    zoneId: string | null;
  }) {
    return request<{ memory: { memoryId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}/memories`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  setCampaignNpcRelation(accessToken: string, campaignId: string, npcId: string, input: {
    requestId: string;
    targetType: 'character' | 'npc';
    targetCharacterId?: string | null;
    targetNpcId?: string | null;
    label: string;
    notes: string;
    audience: 'gm_only' | 'players';
  }) {
    return request<{ relation: { relationId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}/relations`,
      accessToken,
      { method: 'PUT', body: input }
    );
  },
  addCampaignNpcMotivation(accessToken: string, campaignId: string, npcId: string, input: {
    requestId: string;
    title: string;
    description: string;
    audience: 'gm_only' | 'players';
  }) {
    return request<{ motivation: { motivationId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npcs/${encodeURIComponent(npcId)}/motivations`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  listCampaignNpcProposals(accessToken: string, campaignId: string) {
    return request<{ items: CampaignNpcProposal[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-proposals`,
      accessToken
    );
  },
  generateCampaignNpcProposal(accessToken: string, campaignId: string, input: {
    requestId: string;
    intent: string;
    zoneId: string | null;
  }) {
    return request<{ proposal: { proposalId: string; status: 'pending'; draft: NpcDraft } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-proposals`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  approveCampaignNpcProposal(accessToken: string, campaignId: string, proposalId: string, input: {
    requestId: string;
    draft?: NpcDraft;
    status?: string;
    visibility?: 'gm_only' | 'campaign';
    aiContextPolicy?: 'never' | 'at_scene';
    currentState?: Record<string, unknown>;
    location?: { regionId?: string | null; zoneId?: string | null; placeId?: string | null };
  }) {
    return request<{ npc: { npcId: string } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-proposals/${encodeURIComponent(proposalId)}/approve`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  rejectCampaignNpcProposal(accessToken: string, campaignId: string, proposalId: string, requestId: string) {
    return request<null>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-proposals/${encodeURIComponent(proposalId)}/reject`,
      accessToken,
      { method: 'POST', body: { requestId } }
    );
  },
  listCampaignNpcTemplates(accessToken: string, campaignId: string) {
    return request<{ items: NpcTemplate[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-templates`,
      accessToken
    );
  },
  createCampaignNpcTemplate(accessToken: string, campaignId: string, input: {
    requestId: string;
    scope: 'private' | 'campaign' | 'public';
    draft: NpcDraft;
  }) {
    return request<{ template: { templateId: string; version: number } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-templates`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  saveCampaignNpcTemplateVersion(accessToken: string, campaignId: string, templateId: string, input: {
    requestId: string;
    expectedVersion: number;
    draft: NpcDraft;
  }) {
    return request<{ template: { templateId: string; version: number } }>(
      `/campaigns/${encodeURIComponent(campaignId)}/npc-templates/${encodeURIComponent(templateId)}/versions`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  listInventoryCatalog(accessToken: string, campaignId: string) {
    return request<{ items: InventoryCatalogItem[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/inventory/catalog`,
      accessToken
    );
  },
  configureInventoryCatalog(accessToken: string, campaignId: string, input: Omit<InventoryCatalogItem, 'id'|'campaignId'|'createdAt'>) {
    return request<{ item: InventoryCatalogItem }>(
      `/campaigns/${encodeURIComponent(campaignId)}/inventory/catalog`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  listCharacterInventory(accessToken: string, campaignId: string, characterId: string) {
    return request<{ items: InventoryItem[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}/inventory`,
      accessToken
    );
  },
  listCharacterInventoryEvents(accessToken: string, campaignId: string, characterId: string) {
    return request<{ items: InventoryEvent[] }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}/inventory/events`,
      accessToken
    );
  },
  acquireInventoryItem(accessToken: string, campaignId: string, characterId: string, input: {
    catalogItemId: string;
    quantity: number;
    idempotencyKey?: string;
  }) {
    return request<{ item: InventoryItem }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}/inventory/acquire`,
      accessToken,
      { method: 'POST', body: input }
    );
  },
  mutateInventoryItem(accessToken: string, campaignId: string, characterId: string, itemId: string, input: {
    action: 'consume'|'equip'|'unequip'|'store'|'discard';
    quantity?: number;
    idempotencyKey?: string;
  }) {
    return request<{ item: InventoryItem }>(
      `/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(characterId)}/inventory/${encodeURIComponent(itemId)}/actions`,
      accessToken,
      { method: 'POST', body: input }
    );
  }
};
