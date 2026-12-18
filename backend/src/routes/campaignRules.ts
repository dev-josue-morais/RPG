import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { ApiError } from '../errors/ApiError.js';
import { authenticate } from '../middleware/authenticate.js';
import type { CampaignRulesService } from '../services/campaignRulesService.js';

export type CampaignRulesServiceFactory = (accessToken: string) => CampaignRulesService;
const uuid = z.string().uuid();
const rulesSchema = z.record(z.string(), z.unknown());
const choiceMap = z.record(z.string(), z.number().int());
const characterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  appearance: z.string().trim().max(5000).nullable().optional(),
  background: z.string().trim().max(10000).nullable().optional(),
  rulesVersionId: uuid,
  choices: z.object({
    attributes: choiceMap,
    skills: choiceMap,
    advantages: choiceMap,
    disadvantages: choiceMap,
    equipment: z.array(z.object({
      catalogItemId: uuid,
      quantity: z.number().int().min(1).max(100000)
    }).strict()).max(100).optional()
  }).strict()
}).strict();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => { void handler(request, response).catch(next); };
}

export function createCampaignRulesRouter(
  verifyAccessToken: VerifyAccessToken,
  factory: CampaignRulesServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);
  const getService = (request: Request) => {
    if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
    return factory(request.accessToken);
  };
  const getUser = (request: Request) => {
    if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
    return request.user.id;
  };

  router.get('/campaigns/:campaignId/rules', requireAuth, asyncRoute(async (request, response) => {
    const version = await getService(request).getCurrent(uuid.parse(request.params.campaignId));
    response.json({ version });
  }));
  router.get('/campaigns/:campaignId/rules/:versionId', requireAuth, asyncRoute(async (request, response) => {
    const version = await getService(request).getVersion(
      uuid.parse(request.params.campaignId),
      uuid.parse(request.params.versionId)
    );
    response.json({ version });
  }));
  router.put('/campaigns/:campaignId/rules', requireAuth, asyncRoute(async (request, response) => {
    const input = z.object({ rules: rulesSchema }).strict().parse(request.body);
    const version = await getService(request).createVersion(
      uuid.parse(request.params.campaignId), getUser(request), input.rules
    );
    response.status(201).json({ version });
  }));
  router.post('/campaigns/:campaignId/characters/from-rules', requireAuth, asyncRoute(async (request, response) => {
    const input = characterSchema.strict().parse(request.body);
    const character = await getService(request).createCharacter(
      uuid.parse(request.params.campaignId),
      getUser(request),
      {
        ...input,
        description: input.description ?? null,
        appearance: input.appearance ?? null,
        background: input.background ?? null
      }
    );
    response.status(201).json({ character });
  }));
  return router;
}
