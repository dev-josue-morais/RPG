import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { ApiError } from '../errors/ApiError.js';
import { authenticate } from '../middleware/authenticate.js';
import type { InventoryService } from '../services/inventoryService.js';

export type InventoryServiceFactory = (accessToken: string) => InventoryService;
const uuid = z.string().uuid();
const equipmentType = z.enum(['none','weapon','armor','tool','backpack','consumable','currency','survival','special']);
const catalogSchema = z.object({
  rulesetVersionId: uuid,
  compendiumEntryId: uuid.nullable().optional(),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.string().trim().min(1).max(80),
  equipmentType: equipmentType,
  consumable: z.boolean().default(false),
  weight: z.number().finite().min(0).nullable().optional(),
  value: z.number().finite().min(0).nullable().optional(),
  maxInitialQuantity: z.number().int().min(0).nullable().optional(),
  isAuthorized: z.boolean().default(true)
}).strict();
const acquireSchema = z.object({
  catalogItemId: uuid,
  quantity: z.number().int().min(1).max(100000),
  idempotencyKey: z.string().trim().min(1).max(128).optional()
}).strict();
const mutateSchema = z.object({
  action: z.enum(['consume','equip','unequip','store','discard']),
  quantity: z.number().int().min(1).max(100000).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional()
}).strict();

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => { void handler(request, response).catch(next); };
}

export function createInventoryRouter(verifyAccessToken: VerifyAccessToken, factory: InventoryServiceFactory) {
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

  router.get('/campaigns/:campaignId/inventory/catalog', requireAuth, asyncRoute(async (request, response) => {
    response.json({ items: await getService(request).listCatalog(uuid.parse(request.params.campaignId)) });
  }));
  router.post('/campaigns/:campaignId/inventory/catalog', requireAuth, asyncRoute(async (request, response) => {
    const input = catalogSchema.parse(request.body);
    const item = await getService(request).configureCatalog(
      uuid.parse(request.params.campaignId), getUser(request), {
        ...input,
        description: input.description ?? null,
        compendiumEntryId: input.compendiumEntryId ?? null,
        weight: input.weight ?? null,
        value: input.value ?? null,
        maxInitialQuantity: input.maxInitialQuantity ?? null
      }
    );
    response.status(201).json({ item });
  }));
  router.get('/campaigns/:campaignId/characters/:characterId/inventory', requireAuth, asyncRoute(async (request, response) => {
    response.json({ items: await getService(request).listItems(uuid.parse(request.params.campaignId), uuid.parse(request.params.characterId)) });
  }));
  router.get('/campaigns/:campaignId/characters/:characterId/inventory/events', requireAuth, asyncRoute(async (request, response) => {
    response.json({ items: await getService(request).listEvents(uuid.parse(request.params.campaignId), uuid.parse(request.params.characterId)) });
  }));
  router.post('/campaigns/:campaignId/characters/:characterId/inventory/acquire', requireAuth, asyncRoute(async (request, response) => {
    const input = acquireSchema.parse(request.body);
    const item = await getService(request).acquire(
      uuid.parse(request.params.campaignId), uuid.parse(request.params.characterId), getUser(request),
      input.catalogItemId, input.quantity, input.idempotencyKey
    );
    response.status(201).json({ item });
  }));
  router.post('/campaigns/:campaignId/characters/:characterId/inventory/:itemId/actions', requireAuth, asyncRoute(async (request, response) => {
    const input = mutateSchema.parse(request.body);
    const item = await getService(request).mutate(
      uuid.parse(request.params.campaignId), uuid.parse(request.params.characterId), getUser(request),
      uuid.parse(request.params.itemId), input.action, input.quantity, input.idempotencyKey
    );
    response.json({ item });
  }));
  return router;
}
