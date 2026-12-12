import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from './app.js';
import { ApiError } from './errors/ApiError.js';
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

const playerId = '00000000-0000-4000-8000-000000000001';
const otherPlayerId = '00000000-0000-4000-8000-000000000002';
const systemId = '10000000-0000-4000-8000-000000000001';
const systemWithoutRulesetId = '10000000-0000-4000-8000-000000000002';
const rulesetId = '20000000-0000-4000-8000-000000000001';
const otherRulesetId = '20000000-0000-4000-8000-000000000002';
const testSystems: GameSystemRecord[] = [
  { id: systemId, slug: 'test-system', name: 'Sistema de teste', description: null },
  { id: systemWithoutRulesetId, slug: 'system-without-ruleset', name: 'Sem versão jogável', description: null }
];
const testRulesets: RulesetRecord[] = [{ id: rulesetId, versionKey: 'test-version' }];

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

const app = createApp(async (token) => {
  if (token === 'valid-test-token') return { id: playerId, email: 'player@example.test' };
  if (token === 'other-test-token') return { id: otherPlayerId, email: 'other@example.test' };
  return null;
}, 'http://localhost:5173', (token) => new FakeRpgService(
  token === 'other-test-token' ? otherPlayerId : playerId,
  worlds,
  campaigns,
  memberships
));

describe('API v1', () => {
  beforeEach(() => {
    worlds.clear();
    campaigns.clear();
    memberships.clear();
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
});
