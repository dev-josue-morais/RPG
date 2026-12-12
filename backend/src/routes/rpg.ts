import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { authenticate } from '../middleware/authenticate.js';
import type { RpgService } from '../services/rpgService.js';

export type RpgServiceFactory = (accessToken: string) => RpgService;

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0)
}).strict();
const campaignListSchema = pageSchema.extend({ worldId: z.string().uuid().optional() }).strict();

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const worldCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: optionalText(2000),
  lore: optionalText(20000),
  ambience: optionalText(120),
  genre: optionalText(120)
}).strict().transform((input) => ({
  ...input,
  description: input.description ?? null,
  lore: input.lore ?? null,
  ambience: input.ambience ?? null,
  genre: input.genre ?? null
}));

const worldPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: optionalText(2000),
  lore: optionalText(20000),
  ambience: optionalText(120),
  genre: optionalText(120)
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos um campo para atualizar.'
});

const campaignCreateSchema = z.object({
  worldId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  description: optionalText(2000),
  gameSystemId: z.string().uuid(),
  rulesetVersionId: z.string().uuid(),
  openingScene: optionalText(10000),
  narrativeStyle: z.string().trim().min(1).max(80),
  difficulty: z.enum(['easy', 'normal', 'hard', 'deadly']).default('normal'),
  language: z.string().trim().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).default('pt-BR')
}).strict().transform((input) => ({
  ...input,
  description: input.description ?? null,
  openingScene: input.openingScene ?? null
}));

const campaignPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: optionalText(2000),
  gameSystemId: z.string().uuid().optional(),
  rulesetVersionId: z.string().uuid().optional(),
  openingScene: optionalText(10000),
  narrativeStyle: z.string().trim().min(1).max(80).optional(),
  difficulty: z.enum(['easy', 'normal', 'hard', 'deadly']).optional(),
  language: z.string().trim().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).optional(),
  status: z.enum(['preparation', 'active', 'paused', 'completed']).optional()
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos um campo para atualizar.'
});

const uuidSchema = z.string().uuid();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function getService(request: Request, serviceFactory: RpgServiceFactory) {
  if (!request.accessToken) {
    throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
  }
  return serviceFactory(request.accessToken);
}

function getUserId(request: Request) {
  if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
  return request.user.id;
}

export function createRpgRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory: RpgServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  router.get('/worlds', requireAuth, asyncRoute(async (request, response) => {
    const pagination = pageSchema.parse(request.query);
    response.json(await getService(request, serviceFactory).listWorlds(pagination));
  }));

  router.get('/worlds/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const world = await getService(request, serviceFactory).getWorld(id);
    if (!world) throw new ApiError(404, 'Mundo não encontrado.');
    response.json(world);
  }));

  router.post('/worlds', requireAuth, asyncRoute(async (request, response) => {
    const input = worldCreateSchema.parse(request.body);
    const world = await getService(request, serviceFactory).createWorld(getUserId(request), input);
    response.status(201).json({ world });
  }));

  router.patch('/worlds/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const input = worldPatchSchema.parse(request.body);
    const world = await getService(request, serviceFactory).updateWorld(id, input);
    if (!world) throw new ApiError(404, 'Mundo não encontrado.');
    response.json({ world });
  }));

  router.delete('/worlds/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const result = await getService(request, serviceFactory).deleteWorld(id);
    if (result === 'not_found') throw new ApiError(404, 'Mundo não encontrado.');
    if (result === 'has_campaigns') {
      throw new ApiError(409, 'Este mundo possui campanhas vinculadas e não pode ser excluído.');
    }
    response.status(204).end();
  }));

  router.get('/campaigns', requireAuth, asyncRoute(async (request, response) => {
    const { worldId, ...pagination } = campaignListSchema.parse(request.query);
    response.json(await getService(request, serviceFactory).listCampaigns(pagination, worldId));
  }));

  router.get('/campaigns/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const campaign = await getService(request, serviceFactory).getCampaign(id);
    if (!campaign) throw new ApiError(404, 'Campanha não encontrada.');
    response.json({ campaign });
  }));

  router.post('/campaigns', requireAuth, asyncRoute(async (request, response) => {
    const input = campaignCreateSchema.parse(request.body);
    const campaign = await getService(request, serviceFactory).createCampaign(getUserId(request), input);
    response.status(201).json({ campaign });
  }));

  router.patch('/campaigns/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const input = campaignPatchSchema.parse(request.body);
    const campaign = await getService(request, serviceFactory).updateCampaign(id, input);
    if (!campaign) throw new ApiError(404, 'Campanha não encontrada.');
    response.json({ campaign });
  }));

  router.delete('/campaigns/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const deleted = await getService(request, serviceFactory).deleteCampaign(id);
    if (!deleted) throw new ApiError(404, 'Campanha não encontrada.');
    response.status(204).end();
  }));

  router.get('/game-systems', requireAuth, asyncRoute(async (request, response) => {
    response.json({ items: await getService(request, serviceFactory).listGameSystems() });
  }));

  router.get('/game-systems/:id/rulesets', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const rulesets = await getService(request, serviceFactory).listPublishedRulesets(id);
    if (!rulesets) throw new ApiError(404, 'Sistema de RPG não encontrado ou não publicado.');
    response.json({ items: rulesets });
  }));

  return router;
}
