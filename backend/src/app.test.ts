import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from './app.js';
import { ApiError } from './errors/ApiError.js';
import { validateCharacterCreationChoices } from './engine/characters/creationSchema.js';
import { rollDice } from './engine/dice/roller.js';
import type { RpgEngineService, RollPagination } from './engine/engineService.js';
import { RulesValidationError } from './engine/types.js';
import type { CharacterCreationSchema, CheckInput, GameRollRecord, RollInput } from './engine/types.js';
import type {
  CampaignCharacterCreateInput,
  CampaignCharacterInput,
  CampaignCharacterPatch,
  CampaignCharacterRecord,
  CharacterCreationTemplateInput,
  CharacterService,
  CharacterTemplateDetails,
  CharacterTemplateInput,
  CharacterTemplatePatch,
  CharacterTemplateRecord
} from './services/characterService.js';
import type {
  CampaignInput,
  CampaignPatch,
  CampaignRecord,
  GameSystemRecord,
  Page,
  Pagination,
  RpgService,
  RulesetRecord,
  WorldDetails,
  WorldInput,
  WorldPatch,
  WorldRecord
} from './services/rpgService.js';
import type { CampaignAiMessage, CampaignAiService } from './services/campaignAiService.js';
import type { ExplorationState } from './exploration/types.js';
import type { InventoryItem, InventoryService } from './services/inventoryService.js';
import type { CombatService } from './combat/combatService.js';
import type { CombatActionDescription, CombatCommandResult, CombatDistance, CombatState } from './combat/types.js';

const playerId = '00000000-0000-4000-8000-000000000001';
const otherPlayerId = '00000000-0000-4000-8000-000000000002';
const systemId = '10000000-0000-4000-8000-000000000001';
const systemWithoutRulesetId = '10000000-0000-4000-8000-000000000002';
const rulesetId = '20000000-0000-4000-8000-000000000001';
const otherRulesetId = '20000000-0000-4000-8000-000000000002';
const noAdapterRulesetId = '20000000-0000-4000-8000-000000000003';
const testCharacterCreationSchema: CharacterCreationSchema = {
  rulesetVersionId: rulesetId,
  schemaVersion: 1,
  availability: { status: 'available' },
  steps: [{
    id: 'choices',
    title: 'Escolhas',
    fields: [
      {
        id: 'origin',
        type: 'single-select',
        label: 'Origem',
        required: true,
        options: [
          { id: 'city', label: 'Cidade' },
          { id: 'forest', label: 'Floresta' }
        ]
      },
      {
        id: 'role',
        type: 'single-select',
        label: 'Papel',
        required: true,
        dependsOn: [{ fieldId: 'origin', operator: 'is-set', value: true }],
        options: [
          { id: 'archivist', label: 'Arquivista', dependsOn: [{ fieldId: 'origin', operator: 'equals', value: 'city' }] },
          { id: 'scout', label: 'Batedor', dependsOn: [{ fieldId: 'origin', operator: 'equals', value: 'forest' }] }
        ]
      },
      {
        id: 'training',
        type: 'multi-select',
        label: 'Treinamento',
        required: true,
        minimumSelections: 1,
        maximumSelections: 1,
        options: [
          { id: 'research', label: 'Pesquisa', dependsOn: [{ fieldId: 'origin', operator: 'equals', value: 'city' }] },
          { id: 'tracking', label: 'Rastreamento', dependsOn: [{ fieldId: 'origin', operator: 'equals', value: 'forest' }] }
        ]
      }
    ]
  }]
};
const incompleteCharacterCreationSchema: CharacterCreationSchema = {
  rulesetVersionId: otherRulesetId,
  schemaVersion: 1,
  availability: { status: 'incomplete', reason: 'Ainda faltam opções verificadas.' },
  steps: []
};
const testSystems: GameSystemRecord[] = [
  { id: systemId, slug: 'test-system', name: 'Sistema de teste', description: null },
  { id: systemWithoutRulesetId, slug: 'system-without-ruleset', name: 'Sem versão jogável', description: null }
];
const testRulesets: RulesetRecord[] = [{
  id: rulesetId,
  versionKey: 'test-version',
  adapterId: null,
  options: null
}];

class FakeRpgService implements RpgService {
  constructor(
    private readonly userId: string,
    private readonly worlds: Map<string, { record: WorldRecord; ownerId: string }>,
    private readonly campaigns: Map<string, { record: CampaignRecord; ownerId: string }>,
    private readonly memberships: Set<string>
  ) {}

  async listWorlds(pagination: Pagination): Promise<Page<WorldRecord>> {
    const records = [...this.worlds.values()]
      .filter((world) => world.ownerId === this.userId)
      .map(({ record }) => ({
        ...record,
        campaignCount: [...this.campaigns.values()].filter((campaign) => campaign.record.worldId === record.id).length
      }));
    return {
      items: records.slice(pagination.offset, pagination.offset + pagination.limit),
      pagination: { ...pagination, total: records.length }
    };
  }

  async getWorld(id: string): Promise<WorldDetails | null> {
    const world = this.worlds.get(id);
    if (!world || world.ownerId !== this.userId) return null;
    const campaigns = [...this.campaigns.values()]
      .filter((campaign) => campaign.record.worldId === id)
      .map(({ record }) => ({ ...record }));
    return { world: { ...world.record, campaignCount: campaigns.length }, campaigns };
  }

  async createWorld(ownerId: string, input: WorldInput): Promise<WorldRecord> {
    const now = new Date().toISOString();
    const record: WorldRecord = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
      campaignCount: 0
    };
    this.worlds.set(record.id, { record, ownerId });
    return { ...record };
  }

  async updateWorld(id: string, input: WorldPatch): Promise<WorldRecord | null> {
    const stored = this.worlds.get(id);
    if (!stored || stored.ownerId !== this.userId) return null;
    stored.record = { ...stored.record, ...input, updatedAt: new Date().toISOString() };
    return { ...stored.record };
  }

  async deleteWorld(id: string): Promise<'deleted' | 'not_found' | 'has_campaigns'> {
    const stored = this.worlds.get(id);
    if (!stored || stored.ownerId !== this.userId) return 'not_found';
    if ([...this.campaigns.values()].some((campaign) => campaign.record.worldId === id)) return 'has_campaigns';
    this.worlds.delete(id);
    return 'deleted';
  }

  async listCampaigns(pagination: Pagination, worldId?: string): Promise<Page<CampaignRecord>> {
    const records = [...this.campaigns.values()]
      .filter((campaign) => campaign.ownerId === this.userId && (!worldId || campaign.record.worldId === worldId))
      .map(({ record }) => ({ ...record }));
    return {
      items: records.slice(pagination.offset, pagination.offset + pagination.limit),
      pagination: { ...pagination, total: records.length }
    };
  }

  async getCampaign(id: string): Promise<CampaignRecord | null> {
    const campaign = this.campaigns.get(id);
    return campaign?.ownerId === this.userId ? { ...campaign.record } : null;
  }

  async createCampaign(ownerId: string, input: CampaignInput): Promise<CampaignRecord> {
    const world = this.worlds.get(input.worldId);
    if (!world || world.ownerId !== this.userId) throw new ApiError(404, 'Mundo não encontrado.');
    const system = testSystems.find((candidate) => candidate.id === input.gameSystemId);
    if (!system) throw new ApiError(422, 'O sistema de RPG selecionado não está publicado ou não existe.');
    const versions = input.gameSystemId === systemWithoutRulesetId ? [] : testRulesets;
    if (versions.length === 0) {
      throw new ApiError(422, 'Este sistema está cadastrado, mas ainda não possui uma versão jogável disponível.');
    }
    if (!versions.some((version) => version.id === input.rulesetVersionId)) {
      throw new ApiError(422, 'Selecione uma versão publicada do sistema de RPG escolhido.');
    }

    const now = new Date().toISOString();
    const record: CampaignRecord = {
      id: crypto.randomUUID(),
      ownerId,
      worldId: input.worldId,
      worldName: world.record.name,
      name: input.name,
      description: input.description,
      gameSystemId: input.gameSystemId,
      gameSystemName: system.name,
      gameSystemSlug: system.slug,
      rulesetVersionId: input.rulesetVersionId,
      rulesetVersion: versions[0].versionKey,
      openingScene: input.openingScene,
      narrativeStyle: input.narrativeStyle,
      difficulty: input.difficulty,
      language: input.language,
      status: 'preparation',
      startedAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.campaigns.set(record.id, { record, ownerId });
    this.memberships.add(`${record.id}:${ownerId}`);
    return { ...record };
  }

  async updateCampaign(id: string, input: CampaignPatch): Promise<CampaignRecord | null> {
    const stored = this.campaigns.get(id);
    if (!stored || stored.ownerId !== this.userId) return null;
    const rulesetChanged =
      (input.gameSystemId !== undefined && input.gameSystemId !== stored.record.gameSystemId)
      || (input.rulesetVersionId !== undefined && input.rulesetVersionId !== stored.record.rulesetVersionId);
    if (stored.record.startedAt && rulesetChanged) {
      throw new ApiError(409, 'O ruleset não pode ser alterado depois que a campanha foi iniciada.');
    }
    if (stored.record.startedAt && input.status === 'preparation') {
      throw new ApiError(409, 'Uma campanha iniciada não pode voltar para preparação.');
    }
    if (!stored.record.startedAt && (input.status === 'paused' || input.status === 'completed')) {
      throw new ApiError(409, 'Inicie a campanha antes de pausar ou concluir.');
    }
    stored.record = {
      ...stored.record,
      ...input,
      startedAt: stored.record.startedAt ?? (input.status === 'active' ? new Date().toISOString() : null),
      updatedAt: new Date().toISOString()
    };
    return { ...stored.record };
  }

  async deleteCampaign(id: string): Promise<boolean> {
    const stored = this.campaigns.get(id);
    if (!stored || stored.ownerId !== this.userId) return false;
    this.campaigns.delete(id);
    for (const membership of this.memberships) {
      if (membership.startsWith(`${id}:`)) this.memberships.delete(membership);
    }
    return true;
  }

  async listGameSystems(): Promise<GameSystemRecord[]> {
    return testSystems.map((system) => ({ ...system }));
  }

  async listPublishedRulesets(gameSystemId: string): Promise<RulesetRecord[] | null> {
    if (!testSystems.some((system) => system.id === gameSystemId)) return null;
    return gameSystemId === systemWithoutRulesetId ? [] : testRulesets.map((ruleset) => ({ ...ruleset }));
  }

  hasOwnerMembership(campaignId: string, ownerId: string) {
    return this.memberships.has(`${campaignId}:${ownerId}`);
  }
}

const worlds = new Map<string, { record: WorldRecord; ownerId: string }>();
const campaigns = new Map<string, { record: CampaignRecord; ownerId: string }>();
const memberships = new Set<string>();
const templates = new Map<string, { record: CharacterTemplateRecord; ownerId: string }>();
const campaignCharacters = new Map<string, { record: CampaignCharacterRecord; ownerId: string }>();
const gameRolls = new Map<string, GameRollRecord[]>();
const aiMessages = new Map<string, CampaignAiMessage[]>();
const inventoryMutationActors: string[] = [];
const combatMutationActors: string[] = [];

const inventoryTestService: InventoryService = {
  async listCatalog() { return []; },
  async configureCatalog() { throw new Error('Not used in this test.'); },
  async listItems() { return []; },
  async listEvents() { return []; },
  async acquire() { throw new Error('Not used in this test.'); },
  async mutate(campaignId, characterId, actorId, itemId) {
    inventoryMutationActors.push(actorId);
    const now = new Date().toISOString();
    const item: InventoryItem = {
      id: itemId,
      campaignId,
      characterId,
      catalogItemId: null,
      name: 'Item de teste',
      description: null,
      category: 'geral',
      equipmentType: 'none',
      consumable: false,
      weight: null,
      value: null,
      quantity: 1,
      location: 'stored',
      state: 'normal',
      createdAt: now,
      updatedAt: now
    };

    return item;
  }
};

const combatTestService: CombatService = {
  async createEncounter(campaignId, userId) {
    if (!memberships.has(`${campaignId}:${userId}`)) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    combatMutationActors.push(userId);
    return { encounterId: crypto.randomUUID(), command: 'create_encounter' };
  },
  async listEncounters() { return []; },
  async getState(): Promise<CombatState> { throw new Error('Not used in this test.'); },
  async addParticipant(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async addNpcParticipant(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async registerInitiative(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async calculateInitiative(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async setDistance(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async configureMovement(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async configureReactions(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async setParticipantStatus(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async startEncounter(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async advanceTurn(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async endRound(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async useAction(
    _campaignId: string, _encounterId: string, _userId: string, _requestId: string,
    _participantId: string, _action: CombatActionDescription
  ): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async move(
    _campaignId: string, _encounterId: string, _userId: string, _requestId: string,
    _participantId: string, _targetParticipantId: string, _expectedDistance: CombatDistance,
    _distance: CombatDistance
  ): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async useReaction(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); },
  async endEncounter(): Promise<CombatCommandResult> { throw new Error('Not used in this test.'); }
};

class FakeCharacterService implements CharacterService {
  constructor(private readonly userId: string) {}

  async listTemplates(pagination: Pagination): Promise<Page<CharacterTemplateRecord>> {
    const records = [...templates.values()]
      .filter((template) => template.ownerId === this.userId)
      .map(({ record }) => ({
        ...record,
        campaignCount: [...campaignCharacters.values()].filter((character) =>
          character.ownerId === this.userId && character.record.templateId === record.id
        ).length
      }));
    return {
      items: records.slice(pagination.offset, pagination.offset + pagination.limit),
      pagination: { ...pagination, total: records.length }
    };
  }

  async getTemplate(id: string): Promise<CharacterTemplateDetails | null> {
    const stored = templates.get(id);
    if (!stored || stored.ownerId !== this.userId) return null;
    const usedCharacters = [...campaignCharacters.values()].filter((entry) =>
      entry.ownerId === this.userId && entry.record.templateId === id
        && memberships.has(`${entry.record.campaignId}:${this.userId}`)
    );
    const campaignsInUse = usedCharacters.map(({ record }) => ({
      campaignId: record.campaignId,
      campaignName: campaigns.get(record.campaignId)?.record.name ?? 'Campanha',
      characterId: record.id,
      characterName: record.name,
      status: record.status
    }));
    return {
      character: { ...stored.record, campaignCount: campaignsInUse.length },
      campaigns: campaignsInUse
    };
  }

  async getCharacterCreationSchema(rulesetVersionId: string): Promise<CharacterCreationSchema> {
    if (rulesetVersionId === rulesetId) return testCharacterCreationSchema;
    if (rulesetVersionId === otherRulesetId) return incompleteCharacterCreationSchema;
    throw new ApiError(409, 'Esta versão não possui um adaptador de criação de personagens.');
  }

  async createTemplate(ownerId: string, input: CharacterTemplateInput): Promise<CharacterTemplateRecord> {
    if (input.rulesetVersionId || Object.hasOwn(input.attributes, 'engine')) {
      throw new ApiError(422, 'Fichas vinculadas a um ruleset devem ser criadas pelo esquema validado dessa versão.');
    }
    const now = new Date().toISOString();
    const record: CharacterTemplateRecord = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
      campaignCount: 0
    };
    templates.set(record.id, { record, ownerId });
    return { ...record };
  }

  async createTemplateFromRuleset(
    ownerId: string,
    input: CharacterCreationTemplateInput
  ): Promise<CharacterTemplateRecord> {
    const schema = await this.getCharacterCreationSchema(input.rulesetVersionId);
    if (schema.availability.status !== 'available') {
      throw new ApiError(422, schema.availability.reason ?? 'A criação não está disponível.');
    }
    try {
      validateCharacterCreationChoices(schema, input.choices);
    } catch (error) {
      if (error instanceof RulesValidationError) throw new ApiError(422, error.message);
      throw error;
    }
    const now = new Date().toISOString();
    const record: CharacterTemplateRecord = {
      id: crypto.randomUUID(),
      name: input.name,
      description: input.description,
      appearance: input.appearance,
      background: input.background,
      race: null,
      characterClass: null,
      level: null,
      attributes: {
        engine: {
          rulesetVersionId: input.rulesetVersionId,
          choices: input.choices
        }
      },
      currentHp: null,
      maximumHp: null,
      defense: null,
      experience: null,
      createdAt: now,
      updatedAt: now,
      campaignCount: 0
    };
    templates.set(record.id, { record, ownerId });
    return { ...record };
  }

  async updateTemplate(id: string, input: CharacterTemplatePatch): Promise<CharacterTemplateRecord | null> {
    const stored = templates.get(id);
    if (!stored || stored.ownerId !== this.userId) return null;
    stored.record = { ...stored.record, ...input, updatedAt: new Date().toISOString() };
    return { ...stored.record };
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const stored = templates.get(id);
    if (!stored || stored.ownerId !== this.userId) return false;
    templates.delete(id);
    for (const entry of campaignCharacters.values()) {
      if (entry.record.templateId === id) entry.record = { ...entry.record, templateId: null };
    }
    return true;
  }

  async listCampaignCharacters(campaignId: string, pagination: Pagination): Promise<Page<CampaignCharacterRecord> | null> {
    if (!memberships.has(`${campaignId}:${this.userId}`)) return null;
    const records = [...campaignCharacters.values()]
      .filter((entry) => entry.record.campaignId === campaignId)
      .map(({ record }) => ({ ...record }));
    return {
      items: records.slice(pagination.offset, pagination.offset + pagination.limit),
      pagination: { ...pagination, total: records.length }
    };
  }

  async getCampaignCharacter(campaignId: string, characterId: string): Promise<CampaignCharacterRecord | null> {
    if (!memberships.has(`${campaignId}:${this.userId}`)) return null;
    const stored = campaignCharacters.get(characterId);
    return stored?.record.campaignId === campaignId ? { ...stored.record } : null;
  }

  async createCampaignCharacter(
    campaignId: string,
    ownerId: string,
    input: CampaignCharacterCreateInput
  ): Promise<CampaignCharacterRecord> {
    if (!memberships.has(`${campaignId}:${this.userId}`)) {
      throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    }
    const now = new Date().toISOString();
    let fields: Omit<CampaignCharacterRecord, 'id' | 'campaignId' | 'ownerId' | 'templateId' | 'createdAt' | 'updatedAt'>;
    let templateId: string | null = null;
    if ('templateId' in input) {
      const template = templates.get(input.templateId);
      if (!template || template.ownerId !== this.userId) throw new ApiError(404, 'Modelo de personagem não encontrado.');
      templateId = input.templateId;
      fields = {
        name: template.record.name,
        race: template.record.race,
        characterClass: template.record.characterClass,
        level: template.record.level,
        attributes: { ...template.record.attributes },
        currentHp: template.record.currentHp,
        maximumHp: template.record.maximumHp,
        defense: template.record.defense,
        experience: template.record.experience,
        notes: null,
        status: 'active'
      };
    } else {
      const characterInput = input as CampaignCharacterInput;
      fields = {
        name: characterInput.name,
        race: characterInput.race,
        characterClass: characterInput.characterClass,
        level: characterInput.level,
        attributes: characterInput.attributes,
        currentHp: characterInput.currentHp,
        maximumHp: characterInput.maximumHp,
        defense: characterInput.defense,
        experience: characterInput.experience,
        notes: characterInput.notes,
        status: characterInput.status
      };
    }

    const record: CampaignCharacterRecord = {
      id: crypto.randomUUID(),
      campaignId,
      ownerId,
      templateId,
      ...fields,
      createdAt: now,
      updatedAt: now
    };
    campaignCharacters.set(record.id, { record, ownerId });
    return { ...record };
  }

  async updateCampaignCharacter(
    campaignId: string,
    characterId: string,
    input: CampaignCharacterPatch
  ): Promise<CampaignCharacterRecord | null> {
    if (!memberships.has(`${campaignId}:${this.userId}`)) return null;
    const stored = campaignCharacters.get(characterId);
    if (!stored || stored.ownerId !== this.userId || stored.record.campaignId !== campaignId) return null;
    stored.record = { ...stored.record, ...input, updatedAt: new Date().toISOString() };
    return { ...stored.record };
  }

  async deleteCampaignCharacter(campaignId: string, characterId: string): Promise<boolean | null> {
    if (!memberships.has(`${campaignId}:${this.userId}`)) return null;
    const stored = campaignCharacters.get(characterId);
    if (!stored || stored.ownerId !== this.userId || stored.record.campaignId !== campaignId) return false;
    campaignCharacters.delete(characterId);
    return true;
  }
}

const app = createApp(async (token) => {
  if (token === 'valid-test-token') return { id: playerId, email: 'player@example.test' };
  if (token === 'other-test-token') return { id: otherPlayerId, email: 'other@example.test' };
  return null;
}, 'http://localhost:5173', (token) => new FakeRpgService(
  token === 'other-test-token' ? otherPlayerId : playerId,
  worlds,
  campaigns,
  memberships
), (token) => new FakeCharacterService(token === 'other-test-token' ? otherPlayerId : playerId), (token) => {
  const userId = token === 'other-test-token' ? otherPlayerId : playerId;
  const requireMembership = (campaignId: string) => {
    if (!memberships.has(`${campaignId}:${userId}`)) {
      throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    }
  };
  const service: RpgEngineService = {
    async roll(campaignId: string, actorId: string, input: RollInput) {
      requireMembership(campaignId);
      const result = rollDice(input.expression, () => 0.5);
      const record: GameRollRecord = {
        id: crypto.randomUUID(),
        campaignId,
        characterId: null,
        userId: actorId,
        userDisplayName: actorId === playerId ? 'Jogador' : 'Outro jogador',
        rulesetVersionId: null,
        rollType: 'roll',
        expression: result.expression,
        individualResults: result.rolls,
        modifier: result.modifier,
        total: result.total,
        difficulty: null,
        outcome: null,
        metadata: {},
        createdAt: new Date().toISOString()
      };
      gameRolls.set(campaignId, [record, ...(gameRolls.get(campaignId) ?? [])]);
      return { roll: record };
    },
    async check(campaignId: string, _actorId: string, input: CheckInput) {
      requireMembership(campaignId);
      if (![...campaignCharacters.values()].some((entry) =>
        entry.record.id === input.characterId && entry.record.campaignId === campaignId
      )) {
        throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
      }
      throw new ApiError(422, 'Testes automáticos de regras estão indisponíveis para o ruleset desta campanha.');
    },
    async getCheckAvailability(campaignId: string) {
      requireMembership(campaignId);
      return { available: false, adapterId: null, experimental: false, options: null };
    },
    async listRolls(campaignId: string, pagination: RollPagination) {
      requireMembership(campaignId);
      const records = gameRolls.get(campaignId) ?? [];
      return {
        items: records.slice(pagination.offset, pagination.offset + pagination.limit),
        pagination: { ...pagination, total: records.length }
      };
    }
  };
  return service;
}, (token) => {
  const userId = token === 'other-test-token' ? otherPlayerId : playerId;
  const aiService: CampaignAiService = {
    async getExplorationState(campaignId, actorId, characterId) {
      if (!memberships.has(`${campaignId}:${actorId}`)) {
        throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
      }
      const character = [...campaignCharacters.values()].find((entry) =>
        entry.record.id === characterId
        && entry.record.campaignId === campaignId
        && entry.ownerId === actorId
      );
      if (!character) throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
      const state: ExplorationState = {
        currentRegion: null,
        currentZone: null,
        currentPlace: null,
        knownRegions: [],
        knownZones: [],
        knownPlaces: [],
        knownConnections: [],
        characterPositions: [],
        recentEvents: [],
        temporaryNarrativeContext: null,
        memorySummary: ''
      };
      return state;
    },
    async explore(campaignId, actorId, characterId, _requestId, intent) {
      if (actorId !== playerId) throw new ApiError(403, 'Ator de teste inválido.');
      if (!memberships.has(`${campaignId}:${actorId}`)) {
        throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
      }
      const character = [...campaignCharacters.values()].find((entry) =>
        entry.record.id === characterId
        && entry.record.campaignId === campaignId
        && entry.ownerId === actorId
      );
      if (!character) throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
      const message: CampaignAiMessage = {
        id: crypto.randomUUID(),
        campaignId,
        characterId,
        authorType: 'assistant',
        isTrusted: true,
        content: `Esclarecimento sobre: ${intent}`,
        createdAt: new Date().toISOString()
      };
      return {
        proposal: { status: 'clarification_required', question: message.content },
        result: null,
        state: await this.getExplorationState(campaignId, actorId, characterId),
        message
      };
    },
    async listMessages(campaignId, pagination) {
      if (!memberships.has(`${campaignId}:${userId}`)) {
        throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
      }
      const records = aiMessages.get(campaignId) ?? [];
      return {
        items: records.slice(pagination.offset, pagination.offset + pagination.limit),
        pagination: { ...pagination, total: records.length }
      };
    },
    async sendMessage(campaignId, actorId, characterId, content) {
      if (!memberships.has(`${campaignId}:${userId}`)) {
        throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
      }
      const character = [...campaignCharacters.values()].find((entry) =>
        entry.record.id === characterId
        && entry.record.campaignId === campaignId
        && entry.ownerId === actorId
      );
      if (!character) throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
      if (content === 'falha-provador') throw new ApiError(502, 'Falha no provedor de IA.');
      const now = new Date().toISOString();
      const reply: CampaignAiMessage = {
        id: crypto.randomUUID(),
        campaignId,
        characterId,
        authorType: 'assistant',
        isTrusted: true,
        content: `Narrativa de teste para: ${content}`,
        createdAt: now
      };
      aiMessages.set(campaignId, [...(aiMessages.get(campaignId) ?? []), reply]);
      return reply;
    }
  };
  return aiService;
}, () => inventoryTestService, undefined, () => combatTestService);

async function createTestCampaign() {
  const worldResponse = await request(app)
    .post('/api/v1/worlds')
    .set('Authorization', 'Bearer valid-test-token')
    .send({ name: 'Mundo dos personagens' });
  return request(app)
    .post('/api/v1/campaigns')
    .set('Authorization', 'Bearer valid-test-token')
    .send({
      worldId: worldResponse.body.world.id,
      name: 'Campanha dos personagens',
      gameSystemId: systemId,
      rulesetVersionId: rulesetId,
      narrativeStyle: 'Aventura'
    });
}

describe('API v1', () => {
  beforeEach(() => {
    worlds.clear();
    campaigns.clear();
    memberships.clear();
    templates.clear();
    campaignCharacters.clear();
    gameRolls.clear();
    aiMessages.clear();
    inventoryMutationActors.length = 0;
    combatMutationActors.length = 0;
  });

  it('responde ao health check sem autenticação', async () => {
    const response = await request(app).get('/api/v1/health');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it('protege /me contra requisições sem token', async () => {
    const response = await request(app).get('/api/v1/me');
    assert.equal(response.status, 401);
  });

  it('obtém o ator do inventário da sessão e rejeita actorId no corpo', async () => {
    const route = '/api/v1/campaigns/30000000-0000-4000-8000-000000000001/characters/30000000-0000-4000-8000-000000000002/inventory/30000000-0000-4000-8000-000000000003/actions';
    const authorization = 'Bearer valid-test-token';

    const validRequest = await request(app)
      .post(route)
      .set('Authorization', authorization)
      .send({ action: 'store', idempotencyKey: 'store-from-session' });

    assert.equal(validRequest.status, 200);
    assert.deepEqual(inventoryMutationActors, [playerId]);

    const forgedRequest = await request(app)
      .post(route)
      .set('Authorization', authorization)
      .send({ action: 'store', actorId: otherPlayerId, idempotencyKey: 'forged-actor' });

    assert.equal(forgedRequest.status, 400);
    assert.deepEqual(inventoryMutationActors, [playerId]);
  });

  it('obtém o ator do combate da sessão e rejeita actorId no corpo', async () => {
    const campaign = await createTestCampaign();
    const route = `/api/v1/campaigns/${campaign.body.campaign.id}/combat/encounters`;
    const requestId = crypto.randomUUID();

    const validRequest = await request(app)
      .post(route)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ requestId });

    assert.equal(validRequest.status, 201);
    assert.deepEqual(combatMutationActors, [playerId]);

    const forgedRequest = await request(app)
      .post(route)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ requestId: crypto.randomUUID(), actorId: otherPlayerId });

    assert.equal(forgedRequest.status, 400);
    assert.deepEqual(combatMutationActors, [playerId]);
  });

  it('rejeita tokens inválidos', async () => {
    const response = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer invalid-token');
    assert.equal(response.status, 401);
  });

  it('retorna somente a identidade validada em /me', async () => {
    const response = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      id: playerId,
      email: 'player@example.test'
    });
  });

  describe('campaign owner RLS policy', () => {
    it('keeps the authenticated owner read policy in the corrective migration', async () => {
      const migration = await readFile(
        new URL('../../supabase/migrations/20261213202812_allow_campaign_owners_to_read_campaigns.sql', import.meta.url),
        'utf8'
      );
      assert.match(migration, /create policy "Campaign owners can read their campaigns"/i);
      assert.match(
        migration,
        /on public\.campaigns for select\s+to authenticated\s+using\s*\(owner_id\s*=\s*\(select auth\.uid\(\)\)\)/i
      );
    });
  });

  it('responde com 404 para rotas não registradas', async () => {
    const response = await request(app).get('/api/v1/not-found');
    assert.equal(response.status, 404);
  });

  it('exige autenticação para os mundos', async () => {
    const response = await request(app).get('/api/v1/worlds');
    assert.equal(response.status, 401);
  });

  it('cria, lista e edita mundos somente para o proprietário autenticado', async () => {
    const createResponse = await request(app)
      .post('/api/v1/worlds')
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        name: 'As Terras Antigas',
        description: 'Um universo de fantasia',
        lore: 'A'.repeat(12000),
        ambience: 'Medieval',
        genre: 'Fantasia'
      });
    assert.equal(createResponse.status, 201);
    const worldId = createResponse.body.world.id as string;
    assert.equal(createResponse.body.world.ownerId, undefined);

    const listResponse = await request(app)
      .get('/api/v1/worlds')
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(listResponse.status, 200);
    assert.equal(listResponse.body.items.length, 1);
    assert.equal(listResponse.body.items[0].name, 'As Terras Antigas');

    const updateResponse = await request(app)
      .patch(`/api/v1/worlds/${worldId}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'As Terras Renovadas' });
    assert.equal(updateResponse.status, 200);
    assert.equal(updateResponse.body.world.name, 'As Terras Renovadas');

    const thirdPartyList = await request(app)
      .get('/api/v1/worlds')
      .set('Authorization', 'Bearer other-test-token');
    assert.deepEqual(thirdPartyList.body.items, []);

    const thirdPartyDetail = await request(app)
      .get(`/api/v1/worlds/${worldId}`)
      .set('Authorization', 'Bearer other-test-token');
    assert.equal(thirdPartyDetail.status, 404);

    const forgedOwner = await request(app)
      .post('/api/v1/worlds')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Mundo forjado', ownerId: otherPlayerId });
    assert.equal(forgedOwner.status, 400);
  });

  it('vincula campanha ao mundo, valida ruleset publicado e cria o membro proprietário', async () => {
    const worldResponse = await request(app)
      .post('/api/v1/worlds')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Mundo da campanha' });
    const worldId = worldResponse.body.world.id as string;

    const invalidRuleset = await request(app)
      .post('/api/v1/campaigns')
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        worldId,
        name: 'Campanha de teste',
        gameSystemId: systemId,
        rulesetVersionId: otherRulesetId,
        narrativeStyle: 'Aventureiro'
      });
    assert.equal(invalidRuleset.status, 422);

    const createResponse = await request(app)
      .post('/api/v1/campaigns')
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        worldId,
        name: 'Campanha de teste',
        gameSystemId: systemId,
        rulesetVersionId: rulesetId,
        narrativeStyle: 'Aventureiro'
      });
    assert.equal(createResponse.status, 201);
    assert.equal(createResponse.body.campaign.worldId, worldId);
    assert.equal(createResponse.body.campaign.status, 'preparation');

    const createdCampaign = createResponse.body.campaign as CampaignRecord;
    const campaignList = await request(app)
      .get(`/api/v1/campaigns?worldId=${worldId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(campaignList.status, 200);
    assert.equal(campaignList.body.items.length, 1);
    assert.equal(campaignList.body.items[0].worldId, worldId);

    const rulesetList = await request(app)
      .get(`/api/v1/game-systems/${systemId}/rulesets`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(rulesetList.status, 200);
    assert.equal(rulesetList.body.items[0].id, rulesetId);

    const service = new FakeRpgService(playerId, worlds, campaigns, memberships);
    assert.equal(service.hasOwnerMembership(createdCampaign.id, playerId), true);

    const worldDelete = await request(app)
      .delete(`/api/v1/worlds/${worldId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(worldDelete.status, 409);

    const thirdPartyCampaign = await request(app)
      .get(`/api/v1/campaigns/${createdCampaign.id}`)
      .set('Authorization', 'Bearer other-test-token');
    assert.equal(thirdPartyCampaign.status, 404);

    const started = await request(app)
      .patch(`/api/v1/campaigns/${createdCampaign.id}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ status: 'active' });
    assert.equal(started.status, 200);
    assert.equal(started.body.campaign.status, 'active');
    assert.ok(started.body.campaign.startedAt);

    const changedRuleset = await request(app)
      .patch(`/api/v1/campaigns/${createdCampaign.id}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ rulesetVersionId: otherRulesetId });
    assert.equal(changedRuleset.status, 409);

    const resetToPreparation = await request(app)
      .patch(`/api/v1/campaigns/${createdCampaign.id}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ status: 'preparation' });
    assert.equal(resetToPreparation.status, 409);
  });

  it('informa quando um sistema publicado ainda não possui ruleset jogável', async () => {
    const worldResponse = await request(app)
      .post('/api/v1/worlds')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Outro mundo' });
    const response = await request(app)
      .post('/api/v1/campaigns')
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        worldId: worldResponse.body.world.id,
        name: 'Campanha sem versão',
        gameSystemId: systemWithoutRulesetId,
        rulesetVersionId: rulesetId,
        narrativeStyle: 'Aventureiro'
      });
    assert.equal(response.status, 422);
    assert.match(response.body.error, /ainda não possui uma versão jogável disponível/);
  });

  it('rejeita status de campanha fora dos valores permitidos', async () => {
    const response = await request(app)
      .patch('/api/v1/campaigns/00000000-0000-4000-8000-000000000099')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ status: 'draft' });
    assert.equal(response.status, 400);
  });

  it('cria, lista, consulta, edita e exclui modelos de personagem autenticados', async () => {
    const unauthenticated = await request(app).get('/api/v1/characters');
    assert.equal(unauthenticated.status, 401);

    const forgedOwner = await request(app)
      .post('/api/v1/characters')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Personagem forjado', ownerId: otherPlayerId });
    assert.equal(forgedOwner.status, 400);

    const created = await request(app)
      .post('/api/v1/characters')
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        name: 'Lia',
        description: 'Modelo independente',
        race: 'Livre',
        characterClass: 'Exploradora',
        level: 2,
        attributes: { vigor: 12 },
        currentHp: 8,
        maximumHp: 10
      });
    assert.equal(created.status, 201);
    const characterId = created.body.character.id as string;
    assert.equal(created.body.character.ownerId, undefined);
    assert.deepEqual(created.body.character.attributes, { vigor: 12 });

    const list = await request(app)
      .get('/api/v1/characters?limit=10&offset=0')
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(list.status, 200);
    assert.equal(list.body.pagination.total, 1);
    assert.equal(list.body.items[0].name, 'Lia');

    const details = await request(app)
      .get(`/api/v1/characters/${characterId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(details.status, 200);
    assert.deepEqual(details.body.campaigns, []);

    const updated = await request(app)
      .patch(`/api/v1/characters/${characterId}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Lia atualizada', maximumHp: 12 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.character.name, 'Lia atualizada');

    const thirdParty = await request(app)
      .get(`/api/v1/characters/${characterId}`)
      .set('Authorization', 'Bearer other-test-token');
    assert.equal(thirdParty.status, 404);
    const thirdPartyEdit = await request(app)
      .patch(`/api/v1/characters/${characterId}`)
      .set('Authorization', 'Bearer other-test-token')
      .send({ name: 'Alteração não autorizada' });
    assert.equal(thirdPartyEdit.status, 404);

    const invalid = await request(app)
      .post('/api/v1/characters')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: ' ', attributes: [] });
    assert.equal(invalid.status, 400);

    const deleted = await request(app)
      .delete(`/api/v1/characters/${characterId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(deleted.status, 204);
  });

  it('serve esquema autenticado e valida escolhas contra versão e dependências', async () => {
    const headers = { Authorization: 'Bearer valid-test-token' };
    const unauthenticated = await request(app)
      .get(`/api/v1/rulesets/${rulesetId}/character-creation-schema`);
    assert.equal(unauthenticated.status, 401);

    const schemaResponse = await request(app)
      .get(`/api/v1/rulesets/${rulesetId}/character-creation-schema`)
      .set(headers);
    assert.equal(schemaResponse.status, 200);
    assert.equal(schemaResponse.body.schema.rulesetVersionId, rulesetId);
    assert.equal(schemaResponse.body.schema.steps[0].fields[1].dependsOn[0].fieldId, 'origin');

    const noAdapter = await request(app)
      .get(`/api/v1/rulesets/${noAdapterRulesetId}/character-creation-schema`)
      .set(headers);
    assert.equal(noAdapter.status, 409);

    const choices = {
      origin: 'city',
      role: 'scout',
      training: ['research']
    };
    const invalidDependency = await request(app)
      .post('/api/v1/characters/from-ruleset')
      .set(headers)
      .send({
        name: 'Teste',
        rulesetVersionId: rulesetId,
        choices
      });
    assert.equal(invalidDependency.status, 422);

    const valid = await request(app)
      .post('/api/v1/characters/from-ruleset')
      .set(headers)
      .send({
        name: 'Teste válido',
        rulesetVersionId: rulesetId,
        choices: { origin: 'city', role: 'archivist', training: ['research'] }
      });
    assert.equal(valid.status, 201);
    assert.equal(valid.body.character.attributes.engine.rulesetVersionId, rulesetId);

    const incompleteSchema = await request(app)
      .get(`/api/v1/rulesets/${otherRulesetId}/character-creation-schema`)
      .set(headers);
    assert.equal(incompleteSchema.status, 200);
    assert.equal(incompleteSchema.body.schema.availability.status, 'incomplete');

    const incompleteCreation = await request(app)
      .post('/api/v1/characters/from-ruleset')
      .set(headers)
      .send({
        name: 'Não deve criar',
        rulesetVersionId: otherRulesetId,
        choices: {}
      });
    assert.equal(incompleteCreation.status, 422);

    const bypass = await request(app)
      .post('/api/v1/characters')
      .set(headers)
      .send({
        name: 'Bypass',
        rulesetVersionId: rulesetId,
        attributes: { engine: { stats: {} } }
      });
    assert.equal(bypass.status, 422);
  });

  it('vincula modelo como instância independente e bloqueia acesso fora da campanha', async () => {
    const campaignResponse = await createTestCampaign();
    assert.equal(campaignResponse.status, 201);
    const campaignId = campaignResponse.body.campaign.id as string;
    const templateResponse = await request(app)
      .post('/api/v1/characters')
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Nilo', attributes: { foco: 10 }, level: 1 });
    const templateId = templateResponse.body.character.id as string;

    const linked = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ templateId });
    assert.equal(linked.status, 201);
    const instanceId = linked.body.character.id as string;
    assert.equal(linked.body.character.templateId, templateId);

    const changedInstanceSheet = await request(app)
      .patch(`/api/v1/campaigns/${campaignId}/characters/${instanceId}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ attributes: { foco: 4 } });
    assert.equal(changedInstanceSheet.status, 200);
    const unchangedTemplate = await request(app)
      .get(`/api/v1/characters/${templateId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.deepEqual(unchangedTemplate.body.character.attributes, { foco: 10 });

    const templateDetails = await request(app)
      .get(`/api/v1/characters/${templateId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(templateDetails.body.campaigns.length, 1);

    await request(app)
      .patch(`/api/v1/characters/${templateId}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Nilo modelo revisado' });

    const instance = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/characters/${instanceId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(instance.status, 200);
    assert.equal(instance.body.character.name, 'Nilo');

    const deleteTemplate = await request(app)
      .delete(`/api/v1/characters/${templateId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(deleteTemplate.status, 204);
    const retainedInstance = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/characters/${instanceId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(retainedInstance.body.character.templateId, null);
    assert.equal(retainedInstance.body.character.name, 'Nilo');

    const direct = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Suri', notes: 'Criada diretamente', status: 'active' });
    assert.equal(direct.status, 201);
    assert.equal(direct.body.character.templateId, null);
    assert.equal(direct.body.character.notes, 'Criada diretamente');

    const campaignList = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(campaignList.status, 200);
    assert.equal(campaignList.body.pagination.total, 2);

    const thirdPartyList = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer other-test-token');
    assert.equal(thirdPartyList.status, 404);

    const changedStatus = await request(app)
      .patch(`/api/v1/campaigns/${campaignId}/characters/${instanceId}`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ status: 'retired' });
    assert.equal(changedStatus.status, 200);
    assert.equal(changedStatus.body.character.status, 'retired');

    const invalidStatus = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Inválido', status: 'draft' });
    assert.equal(invalidStatus.status, 400);

    const removed = await request(app)
      .delete(`/api/v1/campaigns/${campaignId}/characters/${instanceId}`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(removed.status, 204);
  });

  it('valida, registra e pagina rolagens sem aceitar resultados enviados pelo cliente', async () => {
    const campaignResponse = await createTestCampaign();
    const campaignId = campaignResponse.body.campaign.id as string;
    const headers = { Authorization: 'Bearer valid-test-token' };
    const unauthenticated = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/rolls`)
      .send({ expression: '1d20' });
    assert.equal(unauthenticated.status, 401);

    const invalidExpression = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/rolls`)
      .set(headers)
      .send({ expression: '1d3' });
    assert.equal(invalidExpression.status, 400);

    const forgedResult = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/rolls`)
      .set(headers)
      .send({ expression: '1d4+2', total: 999, rolls: [999] });
    assert.equal(forgedResult.status, 400);

    const first = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/rolls`)
      .set(headers)
      .send({ expression: '1d4+2' });
    assert.equal(first.status, 201);
    assert.deepEqual(first.body.roll.individualResults, [3]);
    assert.equal(first.body.roll.total, 5);
    assert.equal(first.body.roll.modifier, 2);

    await request(app)
      .post(`/api/v1/campaigns/${campaignId}/rolls`)
      .set(headers)
      .send({ expression: '2d6' });
    const history = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/rolls?limit=1&offset=0`)
      .set(headers);
    assert.equal(history.status, 200);
    assert.equal(history.body.pagination.total, 2);
    assert.equal(history.body.items.length, 1);
    assert.equal(history.body.items[0].expression, '2d6');
    assert.equal(history.body.items[0].userId, playerId);

    const inaccessible = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/rolls`)
      .set({ Authorization: 'Bearer other-test-token' });
    assert.equal(inaccessible.status, 404);
  });

  it('mantém testes automáticos indisponíveis sem adaptador e valida o vínculo do personagem', async () => {
    const campaignResponse = await createTestCampaign();
    const campaignId = campaignResponse.body.campaign.id as string;
    const characterResponse = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ name: 'Personagem de teste', attributes: { vigor: 4 } });
    const characterId = characterResponse.body.character.id as string;
    const headers = { Authorization: 'Bearer valid-test-token' };
    const availability = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/checks/availability`)
      .set(headers);
    assert.deepEqual(availability.body, { available: false, adapterId: null, experimental: false, options: null });

    const missingCharacter = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/checks`)
      .set(headers)
      .send({
        characterId: '00000000-0000-4000-8000-000000000099',
        attribute: 'vigor',
        difficulty: 10
      });
    assert.equal(missingCharacter.status, 404);

    const unavailableCheck = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/checks`)
      .set(headers)
      .send({ characterId, attribute: 'vigor', difficulty: 10 });
    assert.equal(unavailableCheck.status, 422);

    const otherCampaign = await createTestCampaign();
    const crossCampaignCharacter = await request(app)
      .post(`/api/v1/campaigns/${otherCampaign.body.campaign.id}/checks`)
      .set(headers)
      .send({ characterId, attribute: 'vigor', difficulty: 10 });
    assert.equal(crossCampaignCharacter.status, 404);

    const forgedCheckValues = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/checks`)
      .set(headers)
      .send({
        characterId: '00000000-0000-4000-8000-000000000099',
        attribute: 'vigor',
        difficulty: 10,
        baseValue: 100,
        modifier: 100
      });
    assert.equal(forgedCheckValues.status, 400);

    const inaccessible = await request(app)
      .get(`/api/v1/campaigns/${otherCampaign.body.campaign.id}/rolls`)
      .set({ Authorization: 'Bearer other-test-token' });
    assert.equal(inaccessible.status, 404);
  });

  it('protege e recupera mensagens do Mestre IA dentro da campanha', async () => {
    const campaignResponse = await createTestCampaign();
    const campaignId = campaignResponse.body.campaign.id as string;

    const unauthenticated = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/ai/messages`);
    assert.equal(unauthenticated.status, 401);

    const outsider = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer other-test-token');
    assert.equal(outsider.status, 404);

    const characterResponse = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        name: 'Aline',
        race: 'Humana',
        characterClass: 'Guardiã',
        level: 3,
        attributes: {},
        currentHp: 20,
        maximumHp: 20,
        defense: 14,
        experience: 900,
        notes: null,
        status: 'active'
      });
    assert.equal(characterResponse.status, 201);
    const characterId = characterResponse.body.character.id as string;

    const sent = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ characterId, content: 'Examinamos a porta.' });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.message.authorType, 'assistant');

    const history = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(history.status, 200);
    assert.equal(history.body.items.length, 1);

    const crossCharacter = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ characterId: '00000000-0000-4000-8000-000000000099', content: 'Teste cruzado.' });
    assert.equal(crossCharacter.status, 404);
  });

  it('valida mensagens e informa falha do provedor de IA', async () => {
    const campaignResponse = await createTestCampaign();
    const campaignId = campaignResponse.body.campaign.id as string;
    const characterResponse = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        name: 'Breno',
        race: null,
        characterClass: null,
        level: 1,
        attributes: {},
        currentHp: null,
        maximumHp: null,
        defense: null,
        experience: null,
        notes: null,
        status: 'active'
      });
    const characterId = characterResponse.body.character.id as string;

    const malformed = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ characterId, content: '   ' });
    assert.equal(malformed.status, 400);

    const providerFailure = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/ai/messages`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({ characterId, content: 'falha-provador' });
    assert.equal(providerFailure.status, 502);
  });

  it('protege o estado e a ação de exploração pela sessão autenticada', async () => {
    const campaignResponse = await createTestCampaign();
    const campaignId = campaignResponse.body.campaign.id as string;
    const characterResponse = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/characters`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        name: 'Exploradora',
        race: null,
        characterClass: null,
        level: 1,
        attributes: {},
        currentHp: null,
        maximumHp: null,
        defense: null,
        experience: null,
        notes: null,
        status: 'active'
      });
    const characterId = characterResponse.body.character.id as string;

    const unauthenticated = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/exploration`)
      .query({ characterId });
    assert.equal(unauthenticated.status, 401);

    const state = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/exploration`)
      .set('Authorization', 'Bearer valid-test-token')
      .query({ characterId });
    assert.equal(state.status, 200);
    assert.deepEqual(state.body.state.knownZones, []);

    const forgedActor = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/exploration`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        characterId,
        requestId: crypto.randomUUID(),
        intent: 'Quero seguir o rio.',
        actorId: otherPlayerId
      });
    assert.equal(forgedActor.status, 400);

    const exploration = await request(app)
      .post(`/api/v1/campaigns/${campaignId}/exploration`)
      .set('Authorization', 'Bearer valid-test-token')
      .send({
        characterId,
        requestId: crypto.randomUUID(),
        intent: 'Quero seguir o rio.'
      });
    assert.equal(exploration.status, 200);
    assert.equal(exploration.body.exploration.proposal.status, 'clarification_required');

    const inaccessible = await request(app)
      .get(`/api/v1/campaigns/${campaignId}/exploration`)
      .set('Authorization', 'Bearer other-test-token')
      .query({ characterId });
    assert.equal(inaccessible.status, 404);
  });
});
