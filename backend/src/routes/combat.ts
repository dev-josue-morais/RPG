import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';
import { authenticate } from '../middleware/authenticate.js';
import type { CombatService } from '../combat/combatService.js';

export type CombatServiceFactory = (accessToken: string) => CombatService;

const uuid = z.string().uuid();
const distance = z.enum(['ENGAGED', 'NEAR', 'FAR', 'VERY_FAR']);
const reactionTriggerType = z.enum([
  'encounter_created', 'participant_added', 'initiative_registered', 'participant_state_changed',
  'encounter_started', 'turn_started', 'turn_ended', 'round_ended', 'action_used', 'movement',
  'reaction_used', 'encounter_ended'
]);
const requestBase = { requestId: uuid };
const createEncounterSchema = z.object({
  ...requestBase,
  regionId: uuid.nullable().optional(),
  zoneId: uuid.nullable().optional(),
  placeId: uuid.nullable().optional()
}).strict();
const encounterStatus = z.enum(['preparation', 'active', 'completed', 'cancelled']);

const commandSchema = z.discriminatedUnion('command', [
  z.object({ ...requestBase, command: z.literal('add_participant'), characterId: uuid }).strict(),
  z.object({ ...requestBase, command: z.literal('add_npc_participant'), npcId: uuid }).strict(),
  z.object({
    ...requestBase, command: z.literal('register_initiative'), participantId: uuid,
    score: z.number().int().min(-1_000_000).max(1_000_000)
  }).strict(),
  z.object({ ...requestBase, command: z.literal('calculate_initiative'), participantId: uuid }).strict(),
  z.object({
    ...requestBase, command: z.literal('set_distance'), participantAId: uuid, participantBId: uuid,
    distance
  }).strict(),
  z.object({
    ...requestBase, command: z.literal('configure_movement'),
    transitions: z.array(z.object({ from: distance, to: distance }).strict()).max(12)
  }).strict().superRefine((value, context) => {
    const seen = new Set<string>();
    for (const transition of value.transitions) {
      if (transition.from === transition.to) {
        context.addIssue({ code: 'custom', message: 'A transição precisa mudar a zona de distância.' });
      }
      const key = `${transition.from}:${transition.to}`;
      if (seen.has(key)) context.addIssue({ code: 'custom', message: 'Transições duplicadas não são permitidas.' });
      seen.add(key);
    }
  }),
  z.object({
    ...requestBase, command: z.literal('configure_reactions'),
    triggerTypes: z.array(reactionTriggerType).max(12)
  }).strict().superRefine((value, context) => {
    if (new Set(value.triggerTypes).size !== value.triggerTypes.length) {
      context.addIssue({ code: 'custom', message: 'Tipos de gatilho duplicados não são permitidos.' });
    }
  }),
  z.object({
    ...requestBase, command: z.literal('set_participant_status'), participantId: uuid,
    status: z.enum(['active', 'inactive', 'withdrawn'])
  }).strict(),
  z.object({ ...requestBase, command: z.literal('start') }).strict(),
  z.object({ ...requestBase, command: z.literal('advance_turn') }).strict(),
  z.object({ ...requestBase, command: z.literal('end_round') }).strict(),
  z.object({
    ...requestBase, command: z.literal('use_action'), participantId: uuid,
    action: z.object({
      key: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/),
      description: z.string().trim().min(1).max(300)
    }).strict()
  }).strict(),
  z.object({
    ...requestBase, command: z.literal('move'), participantId: uuid, targetParticipantId: uuid,
    expectedDistance: distance, distance
  }).strict(),
  z.object({
    ...requestBase, command: z.literal('use_reaction'), participantId: uuid, triggerEventId: uuid
  }).strict(),
  z.object({
    ...requestBase, command: z.literal('end'), status: z.enum(['completed', 'cancelled'])
  }).strict()
]);

function asyncRoute(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function getService(request: Request, serviceFactory: CombatServiceFactory) {
  if (!request.accessToken) throw new ApiError(401, 'Token de autenticação ausente ou inválido.');
  return serviceFactory(request.accessToken);
}

function getUserId(request: Request) {
  if (!request.user) throw new ApiError(401, 'Sessão inválida ou expirada.');
  return request.user.id;
}

export function createCombatRouter(
  verifyAccessToken: VerifyAccessToken,
  serviceFactory: CombatServiceFactory
) {
  const router = Router();
  const requireAuth = authenticate(verifyAccessToken);

  router.post('/campaigns/:campaignId/combat/encounters', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const input = createEncounterSchema.parse(request.body);
    response.status(201).json(await getService(request, serviceFactory).createEncounter(
      campaignId,
      getUserId(request),
      input.requestId,
      { regionId: input.regionId, zoneId: input.zoneId, placeId: input.placeId }
    ));
  }));

  router.get('/campaigns/:campaignId/combat/encounters', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const query = z.object({ status: encounterStatus.optional() }).strict().parse(request.query);
    response.json(await getService(request, serviceFactory).listEncounters(
      campaignId, getUserId(request), query.status
    ));
  }));

  router.get('/campaigns/:campaignId/combat/encounters/:encounterId', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const encounterId = uuid.parse(request.params.encounterId);
    response.json(await getService(request, serviceFactory).getState(campaignId, encounterId, getUserId(request)));
  }));

  router.post('/campaigns/:campaignId/combat/encounters/:encounterId/commands', requireAuth, asyncRoute(async (request, response) => {
    const campaignId = uuid.parse(request.params.campaignId);
    const encounterId = uuid.parse(request.params.encounterId);
    const input = commandSchema.parse(request.body);
    const service = getService(request, serviceFactory);
    const actorId = getUserId(request);
    let result;

    switch (input.command) {
      case 'add_participant':
        result = await service.addParticipant(campaignId, encounterId, actorId, input.requestId, input.characterId);
        break;
      case 'add_npc_participant':
        result = await service.addNpcParticipant(campaignId, encounterId, actorId, input.requestId, input.npcId);
        break;
      case 'register_initiative':
        result = await service.registerInitiative(
          campaignId, encounterId, actorId, input.requestId, input.participantId, input.score
        );
        break;
      case 'calculate_initiative':
        result = await service.calculateInitiative(
          campaignId, encounterId, actorId, input.requestId, input.participantId
        );
        break;
      case 'set_distance':
        result = await service.setDistance(
          campaignId, encounterId, actorId, input.requestId,
          input.participantAId, input.participantBId, input.distance
        );
        break;
      case 'configure_movement':
        result = await service.configureMovement(campaignId, encounterId, actorId, input.requestId, input.transitions);
        break;
      case 'configure_reactions':
        result = await service.configureReactions(campaignId, encounterId, actorId, input.requestId, input.triggerTypes);
        break;
      case 'set_participant_status':
        result = await service.setParticipantStatus(
          campaignId, encounterId, actorId, input.requestId, input.participantId, input.status
        );
        break;
      case 'start':
        result = await service.startEncounter(campaignId, encounterId, actorId, input.requestId);
        break;
      case 'advance_turn':
        result = await service.advanceTurn(campaignId, encounterId, actorId, input.requestId);
        break;
      case 'end_round':
        result = await service.endRound(campaignId, encounterId, actorId, input.requestId);
        break;
      case 'use_action':
        result = await service.useAction(
          campaignId, encounterId, actorId, input.requestId, input.participantId, input.action
        );
        break;
      case 'move':
        result = await service.move(
          campaignId, encounterId, actorId, input.requestId, input.participantId,
          input.targetParticipantId, input.expectedDistance, input.distance
        );
        break;
      case 'use_reaction':
        result = await service.useReaction(
          campaignId, encounterId, actorId, input.requestId, input.participantId, input.triggerEventId
        );
        break;
      case 'end':
        result = await service.endEncounter(campaignId, encounterId, actorId, input.requestId, input.status);
        break;
    }
    response.json(result);
  }));

  return router;
}
