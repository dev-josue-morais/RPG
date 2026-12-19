import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { ApiError } from '../errors/ApiError.js';
import { authenticate } from '../middleware/authenticate.js';
import type { CampaignNpcService } from '../npcs/npcService.js';
import { npcDraftSchema, npcTemplateScopeSchema } from '../npcs/proposalSchema.js';

export type CampaignNpcServiceFactory = (accessToken: string) => CampaignNpcService;

const uuid = z.string().uuid();
const requestBase = z.object({ requestId: uuid }).strict();
const locationSchema = z.object({
  regionId: uuid.nullable().optional(),
  zoneId: uuid.nullable().optional(),
  placeId: uuid.nullable().optional()
}).strict();
const optionsSchema = z.object({
  status: z.string().trim().min(1).max(80).optional(),
  visibility: z.enum(['gm_only', 'campaign']).optional(),
  aiContextPolicy: z.enum(['never', 'at_scene']).optional(),
  currentState: z.record(z.string(), z.unknown()).optional(),
  location: locationSchema.optional()
}).strict();
const createNpcSchema = requestBase.extend({
  draft: npcDraftSchema,
  ...optionsSchema.shape
}).strict();
const templateNpcSchema = requestBase.extend({
  templateId: uuid,
  version: z.number().int().positive(),
  name: z.string().trim().min(1).max(120).optional(),
  ...optionsSchema.shape
}).strict();
const updateNpcSchema = requestBase.extend({
  name: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(3000).optional(),
  narrativeTraits: npcDraftSchema.shape.narrativeTraits.optional(),
  mechanics: npcDraftSchema.shape.mechanics.optional(),
  motivations: npcDraftSchema.shape.motivations.optional(),
  ...optionsSchema.shape
}).strict();
const secretSchema = requestBase.extend({
  content: z.string().max(10000),
  aiPolicy: z.enum(['never', 'at_scene']),
  disclosureGuidance: z.string().max(2000).nullable()
}).strict();
const memorySchema = requestBase.extend({
  content: z.string().trim().min(1).max(3000),
  audience: z.enum(['gm_only', 'players']),
  zoneId: uuid.nullable()
}).strict();
const relationSchema = requestBase.extend({
  targetType: z.enum(['character', 'npc']),
  targetCharacterId: uuid.nullable().optional(),
  targetNpcId: uuid.nullable().optional(),
  label: z.string().trim().min(1).max(120),
  notes: z.string().max(2000),
  audience: z.enum(['gm_only', 'players'])
}).strict();
const motivationSchema = requestBase.extend({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
  audience: z.enum(['gm_only', 'players'])
}).strict();
const proposalSchema = requestBase.extend({
  intent: z.string().trim().min(1).max(4000),
  zoneId: uuid.nullable()
}).strict();
const approveSchema = requestBase.extend({
  draft: npcDraftSchema.optional(),
  ...optionsSchema.shape
}).strict();
const templateSchema = requestBase.extend({
  scope: npcTemplateScopeSchema,
  draft: npcDraftSchema
}).strict();
const templateVersionSchema = requestBase.extend({
  expectedVersion: z.number().int().positive(),
  draft: npcDraftSchema
}).strict();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

export function createCampaignNpcRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory?: CampaignNpcServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  function getService(request: Request) {
    if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
    if (!serviceFactory) throw new ApiError(503, 'O serviço de NPCs ainda não está configurado.');
    return serviceFactory(request.accessToken);
  }

  function getUserId(request: Request) {
    if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
    return request.user.id;
  }

  router.get('/campaigns/:campaignId/npcs', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    response.json({ items: await getService(request).list(campaignId, getUserId(request)) });
  }));

  router.get('/campaigns/:campaignId/npcs/locations', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    response.json({ items: await getService(request).listLocations(campaignId, getUserId(request)) });
  }));

  router.get('/campaigns/:campaignId/npc-templates', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    response.json({ items: await getService(request).listTemplates(campaignId, getUserId(request)) });
  }));

  router.post('/campaigns/:campaignId/npc-templates', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const input = templateSchema.parse(request.body);
    const service = getService(request);
    await service.listTemplates(campaignId, getUserId(request));
    const template = await service.createTemplate(
      getUserId(request),
      input.requestId,
      input.scope,
      input.scope === 'campaign' ? campaignId : null,
      input.draft
    );
    response.status(201).json({ template });
  }));

  router.post('/campaigns/:campaignId/npc-templates/:templateId/versions', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const templateId = uuid.parse(request.params.templateId);
    const input = templateVersionSchema.parse(request.body);
    const service = getService(request);
    await service.listTemplates(campaignId, getUserId(request));
    const template = await service.saveTemplateVersion(
      getUserId(request),
      input.requestId,
      templateId,
      input.expectedVersion,
      input.draft
    );
    response.status(201).json({ template });
  }));

  router.get('/campaigns/:campaignId/npc-proposals', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    response.json({ items: await getService(request).listProposals(campaignId, getUserId(request)) });
  }));

  router.post('/campaigns/:campaignId/npc-proposals', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const input = proposalSchema.parse(request.body);
    const proposal = await getService(request).generateProposal(
      campaignId,
      getUserId(request),
      input.requestId,
      input.intent,
      input.zoneId
    );
    response.status(201).json({ proposal });
  }));

  router.post('/campaigns/:campaignId/npc-proposals/:proposalId/approve', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const proposalId = uuid.parse(request.params.proposalId);
    const input = approveSchema.parse(request.body);
    const npc = await getService(request).approveProposal(campaignId, getUserId(request), input.requestId, proposalId, {
      draft: input.draft,
      options: input
    });
    response.status(201).json({ npc });
  }));

  router.post('/campaigns/:campaignId/npc-proposals/:proposalId/reject', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const proposalId = uuid.parse(request.params.proposalId);
    const input = requestBase.parse(request.body);
    await getService(request).rejectProposal(campaignId, getUserId(request), input.requestId, proposalId);
    response.status(204).end();
  }));

  router.post('/campaigns/:campaignId/npcs/from-template', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const input = templateNpcSchema.parse(request.body);
    const npc = await getService(request).createFromTemplate(
      campaignId,
      getUserId(request),
      input.requestId,
      input.templateId,
      input.version,
      input
    );
    response.status(201).json({ npc });
  }));

  router.post('/campaigns/:campaignId/npcs', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const input = createNpcSchema.parse(request.body);
    const npc = await getService(request).create(campaignId, getUserId(request), input.requestId, input.draft, input);
    response.status(201).json({ npc });
  }));

  router.get('/campaigns/:campaignId/npcs/:npcId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    response.json({ details: await getService(request).getDetails(campaignId, npcId, getUserId(request)) });
  }));

  router.patch('/campaigns/:campaignId/npcs/:npcId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    const input = updateNpcSchema.parse(request.body);
    const result = await getService(request).update(campaignId, getUserId(request), input.requestId, npcId, input);
    response.json({ npc: result });
  }));

  router.put('/campaigns/:campaignId/npcs/:npcId/secret', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    const input = secretSchema.parse(request.body);
    const result = await getService(request).setSecret(campaignId, getUserId(request), input.requestId, npcId, input);
    response.json({ secret: result });
  }));

  router.post('/campaigns/:campaignId/npcs/:npcId/memories', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    const input = memorySchema.parse(request.body);
    const result = await getService(request).addMemory(campaignId, getUserId(request), input.requestId, npcId, input);
    response.status(201).json({ memory: result });
  }));

  router.put('/campaigns/:campaignId/npcs/:npcId/relations', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    const input = relationSchema.parse(request.body);
    const result = await getService(request).setRelation(campaignId, getUserId(request), input.requestId, npcId, {
      ...input,
      targetCharacterId: input.targetType === 'character' ? input.targetCharacterId ?? null : null,
      targetNpcId: input.targetType === 'npc' ? input.targetNpcId ?? null : null
    });
    response.json({ relation: result });
  }));

  router.post('/campaigns/:campaignId/npcs/:npcId/motivations', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const npcId = uuid.parse(request.params.npcId);
    const input = motivationSchema.parse(request.body);
    const result = await getService(request).addMotivation(campaignId, getUserId(request), input.requestId, npcId, input);
    response.status(201).json({ motivation: result });
  }));

  return router;
}
