import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { ApiError } from '../errors/ApiError.js';
import { authenticate } from '../middleware/authenticate.js';
import type { CampaignAiService } from '../services/campaignAiService.js';

export type CampaignAiServiceFactory = (accessToken: string) => CampaignAiService;

const uuidSchema = z.string().uuid();
const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10000).default(0)
}).strict();
const sendSchema = z.object({
  characterId: uuidSchema,
  content: z.string().trim().min(1).max(4000)
}).strict();
const explorationQuerySchema = z.object({
  characterId: uuidSchema
}).strict();
const explorationSchema = z.object({
  characterId: uuidSchema,
  requestId: uuidSchema,
  intent: z.string().trim().min(1).max(4000)
}).strict();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

export function createCampaignAiRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory?: CampaignAiServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  function getService(request: Request) {
    if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
    if (!serviceFactory) throw new ApiError(503, 'O Mestre IA ainda não está configurado.');
    return serviceFactory(request.accessToken);
  }

  router.get('/campaigns/:campaignId/ai/messages', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const pagination = pageSchema.parse(request.query);
    response.json(await getService(request).listMessages(campaignId, pagination));
  }));

  router.post('/campaigns/:campaignId/ai/messages', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const input = sendSchema.parse(request.body);
    if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
    const message = await getService(request).sendMessage(campaignId, request.user.id, input.characterId, input.content);
    response.status(201).json({ message });
  }));

  router.get('/campaigns/:campaignId/exploration', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const { characterId } = explorationQuerySchema.parse(request.query);
    if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
    const state = await getService(request).getExplorationState(campaignId, request.user.id, characterId);
    response.json({ state });
  }));

  router.post('/campaigns/:campaignId/exploration', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const input = explorationSchema.parse(request.body);
    if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
    const exploration = await getService(request).explore(
      campaignId,
      request.user.id,
      input.characterId,
      input.requestId,
      input.intent
    );
    response.status(200).json({ exploration });
  }));

  return router;
}
