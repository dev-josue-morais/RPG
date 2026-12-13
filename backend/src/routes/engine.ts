import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { authenticate } from '../middleware/authenticate.js';
import type { RpgEngineService } from '../engine/engineService.js';
import { isValidDiceExpression } from '../engine/dice/roller.js';

export type RpgEngineServiceFactory = (accessToken: string) => RpgEngineService;

const uuidSchema = z.string().uuid();
const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0)
}).strict();
const diceExpressionSchema = z.string().trim().min(1).max(32).refine(isValidDiceExpression);
const rollSchema = z.object({ expression: diceExpressionSchema }).strict();
const checkSchema = z.object({
  characterId: uuidSchema,
  kind: z.enum(['attribute', 'skill', 'resistance']).default('attribute'),
  attribute: z.string().trim().min(1).max(80),
  difficulty: z.number().int().min(0).max(1_000_000),
  diceExpression: diceExpressionSchema.optional()
}).strict();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function getService(request: Request, serviceFactory: RpgEngineServiceFactory) {
  if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
  return serviceFactory(request.accessToken);
}

function getUserId(request: Request) {
  if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
  return request.user.id;
}

export function createEngineRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory: RpgEngineServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  router.post('/campaigns/:campaignId/rolls', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const input = rollSchema.parse(request.body);
    response.status(201).json(await getService(request, serviceFactory).roll(campaignId, getUserId(request), input));
  }));

  router.post('/campaigns/:campaignId/checks', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const input = checkSchema.parse(request.body);
    response.status(201).json(await getService(request, serviceFactory).check(campaignId, getUserId(request), input));
  }));

  router.get('/campaigns/:campaignId/checks/availability', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    response.json(await getService(request, serviceFactory).getCheckAvailability(campaignId));
  }));

  router.get('/campaigns/:campaignId/rolls', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const pagination = paginationSchema.parse(request.query);
    response.json(await getService(request, serviceFactory).listRolls(campaignId, pagination));
  }));

  return router;
}
