import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { authenticate } from '../middleware/authenticate.js';
import type { CharacterService } from '../services/characterService.js';

export type CharacterServiceFactory = (accessToken: string) => CharacterService;

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0)
}).strict();
const uuidSchema = z.string().uuid();
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const optionalInteger = z.number().int().min(-2147483648).max(2147483647).nullable().optional();
const optionalRulesetVersionId = uuidSchema.nullable().optional();
const attributesSchema = z.record(z.string(), z.unknown()).default({});

const characterFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: optionalText(2000),
  appearance: optionalText(5000),
  background: optionalText(10000),
  race: optionalText(100),
  characterClass: optionalText(100),
  level: optionalInteger,
  rulesetVersionId: optionalRulesetVersionId,
  attributes: attributesSchema,
  currentHp: optionalInteger,
  maximumHp: optionalInteger,
  defense: optionalInteger,
  experience: optionalInteger
}).strict();

const characterCreateSchema = characterFieldsSchema.transform((input) => ({
  ...input,
  rulesetVersionId: input.rulesetVersionId ?? null,
  description: input.description ?? null,
  appearance: input.appearance ?? null,
  background: input.background ?? null,
  race: input.race ?? null,
  characterClass: input.characterClass ?? null,
  level: input.level ?? null,
  currentHp: input.currentHp ?? null,
  maximumHp: input.maximumHp ?? null,
  defense: input.defense ?? null,
  experience: input.experience ?? null
}));

const characterPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: optionalText(2000),
  appearance: optionalText(5000),
  background: optionalText(10000),
  race: optionalText(100),
  characterClass: optionalText(100),
  level: optionalInteger,
  rulesetVersionId: optionalRulesetVersionId,
  attributes: z.record(z.string(), z.unknown()).optional(),
  currentHp: optionalInteger,
  maximumHp: optionalInteger,
  defense: optionalInteger,
  experience: optionalInteger
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos um campo para atualizar.'
});

const characterCreationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: optionalText(2000),
  appearance: optionalText(5000),
  background: optionalText(10000),
  rulesetVersionId: uuidSchema,
  choices: z.record(z.string(), z.unknown())
}).strict().transform((input) => ({
  ...input,
  description: input.description ?? null,
  appearance: input.appearance ?? null,
  background: input.background ?? null
}));

const campaignCharacterFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  race: optionalText(100),
  characterClass: optionalText(100),
  level: optionalInteger,
  attributes: attributesSchema,
  currentHp: optionalInteger,
  maximumHp: optionalInteger,
  defense: optionalInteger,
  experience: optionalInteger,
  notes: optionalText(10000),
  status: z.enum(['active', 'inactive', 'retired']).default('active')
}).strict().transform((input) => ({
  ...input,
  race: input.race ?? null,
  characterClass: input.characterClass ?? null,
  level: input.level ?? null,
  currentHp: input.currentHp ?? null,
  maximumHp: input.maximumHp ?? null,
  defense: input.defense ?? null,
  experience: input.experience ?? null,
  notes: input.notes ?? null
}));

const campaignCharacterCreateSchema = z.union([
  z.object({ templateId: uuidSchema }).strict(),
  campaignCharacterFieldsSchema
]);

const campaignCharacterPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  race: optionalText(100),
  characterClass: optionalText(100),
  level: optionalInteger,
  attributes: z.record(z.string(), z.unknown()).optional(),
  currentHp: optionalInteger,
  maximumHp: optionalInteger,
  defense: optionalInteger,
  experience: optionalInteger,
  notes: optionalText(10000),
  status: z.enum(['active', 'inactive', 'retired']).optional()
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos um campo para atualizar.'
});

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function getService(request: Request, serviceFactory: CharacterServiceFactory) {
  if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
  return serviceFactory(request.accessToken);
}

function getUserId(request: Request) {
  if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
  return request.user.id;
}

export function createCharacterRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory: CharacterServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  router.get('/rulesets/:rulesetVersionId/character-creation-schema', requireAuth, asyncRoute(async (request, response) => {
    const rulesetVersionId = uuidSchema.parse(request.params.rulesetVersionId);
    const schema = await getService(request, serviceFactory).getCharacterCreationSchema(rulesetVersionId);
    response.json({ schema });
  }));

  router.post('/characters/from-ruleset', requireAuth, asyncRoute(async (request, response) => {
    const input = characterCreationSchema.parse(request.body);
    const character = await getService(request, serviceFactory).createTemplateFromRuleset(getUserId(request), input);
    response.status(201).json({ character });
  }));

  router.get('/characters', requireAuth, asyncRoute(async (request, response) => {
    const pagination = pageSchema.parse(request.query);
    response.json(await getService(request, serviceFactory).listTemplates(pagination));
  }));

  router.get('/characters/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const result = await getService(request, serviceFactory).getTemplate(id);
    if (!result) throw new ApiError(404, 'Personagem não encontrado.');
    response.json(result);
  }));

  router.post('/characters', requireAuth, asyncRoute(async (request, response) => {
    const input = characterCreateSchema.parse(request.body);
    const character = await getService(request, serviceFactory).createTemplate(getUserId(request), input);
    response.status(201).json({ character });
  }));

  router.patch('/characters/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const input = characterPatchSchema.parse(request.body);
    const character = await getService(request, serviceFactory).updateTemplate(id, input);
    if (!character) throw new ApiError(404, 'Personagem não encontrado.');
    response.json({ character });
  }));

  router.delete('/characters/:id', requireAuth, asyncRoute(async (request, response) => {
    const id = uuidSchema.parse(request.params.id);
    const deleted = await getService(request, serviceFactory).deleteTemplate(id);
    if (!deleted) throw new ApiError(404, 'Personagem não encontrado.');
    response.status(204).end();
  }));

  router.get('/campaigns/:campaignId/characters', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const pagination = pageSchema.parse(request.query);
    const result = await getService(request, serviceFactory).listCampaignCharacters(campaignId, pagination);
    if (!result) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    response.json(result);
  }));

  router.post('/campaigns/:campaignId/characters', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const input = campaignCharacterCreateSchema.parse(request.body);
    const character = await getService(request, serviceFactory).createCampaignCharacter(
      campaignId,
      getUserId(request),
      input
    );
    response.status(201).json({ character });
  }));

  router.get('/campaigns/:campaignId/characters/:characterId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const characterId = uuidSchema.parse(request.params.characterId);
    const character = await getService(request, serviceFactory).getCampaignCharacter(campaignId, characterId);
    if (!character) throw new ApiError(404, 'Personagem da campanha não encontrado.');
    response.json({ character });
  }));

  router.patch('/campaigns/:campaignId/characters/:characterId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const characterId = uuidSchema.parse(request.params.characterId);
    const input = campaignCharacterPatchSchema.parse(request.body);
    const character = await getService(request, serviceFactory).updateCampaignCharacter(campaignId, characterId, input);
    if (!character) throw new ApiError(404, 'Personagem da campanha não encontrado.');
    response.json({ character });
  }));

  router.delete('/campaigns/:campaignId/characters/:characterId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuidSchema.parse(request.params.campaignId);
    const characterId = uuidSchema.parse(request.params.characterId);
    const deleted = await getService(request, serviceFactory).deleteCampaignCharacter(campaignId, characterId);
    if (deleted === null) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    if (!deleted) throw new ApiError(404, 'Personagem da campanha não encontrado.');
    response.status(204).end();
  }));

  return router;
}
