import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type {
  CombatActionDescription,
  CombatCommandResult,
  CombatDistance,
  CombatDistanceRelation,
  CombatEncounter,
  CombatEvent,
  CombatMovementTransition,
  CombatParticipant,
  CombatState,
  CombatTurn,
  InitiativeRule
} from './types.js';

export interface CombatLocationInput {
  regionId?: string | null;
  zoneId?: string | null;
  placeId?: string | null;
}

export interface CombatService {
  createEncounter(campaignId: string, userId: string, requestId: string, location?: CombatLocationInput): Promise<CombatCommandResult>;
  listEncounters(campaignId: string, userId: string, status?: CombatEncounter['status']): Promise<CombatEncounter[]>;
  getState(campaignId: string, encounterId: string, userId: string): Promise<CombatState>;
  addParticipant(campaignId: string, encounterId: string, userId: string, requestId: string, characterId: string): Promise<CombatCommandResult>;
  addNpcParticipant(campaignId: string, encounterId: string, userId: string, requestId: string, npcId: string): Promise<CombatCommandResult>;
  registerInitiative(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string, score: number): Promise<CombatCommandResult>;
  calculateInitiative(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string): Promise<CombatCommandResult>;
  setDistance(campaignId: string, encounterId: string, userId: string, requestId: string, participantAId: string, participantBId: string, distance: CombatDistance): Promise<CombatCommandResult>;
  configureMovement(campaignId: string, encounterId: string, userId: string, requestId: string, transitions: CombatMovementTransition[]): Promise<CombatCommandResult>;
  configureReactions(campaignId: string, encounterId: string, userId: string, requestId: string, triggerTypes: CombatEvent['eventType'][]): Promise<CombatCommandResult>;
  setParticipantStatus(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string, status: 'active' | 'inactive' | 'withdrawn'): Promise<CombatCommandResult>;
  startEncounter(campaignId: string, encounterId: string, userId: string, requestId: string): Promise<CombatCommandResult>;
  advanceTurn(campaignId: string, encounterId: string, userId: string, requestId: string): Promise<CombatCommandResult>;
  endRound(campaignId: string, encounterId: string, userId: string, requestId: string): Promise<CombatCommandResult>;
  useAction(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string, action: CombatActionDescription): Promise<CombatCommandResult>;
  move(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string, targetParticipantId: string, expectedDistance: CombatDistance, distance: CombatDistance): Promise<CombatCommandResult>;
  useReaction(campaignId: string, encounterId: string, userId: string, requestId: string, participantId: string, triggerEventId: string): Promise<CombatCommandResult>;
  endEncounter(campaignId: string, encounterId: string, userId: string, requestId: string, status: 'completed' | 'cancelled'): Promise<CombatCommandResult>;
}

interface EncounterRow {
  id: string;
  campaign_id: string;
  status: CombatEncounter['status'];
  current_round: number;
  active_participant_id: string | null;
  region_id: string | null;
  zone_id: string | null;
  place_id: string | null;
  region_name_snapshot: string | null;
  zone_name_snapshot: string | null;
  place_name_snapshot: string | null;
  movement_transitions: CombatMovementTransition[];
  reaction_trigger_types: CombatEvent['eventType'][];
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

interface ParticipantRow {
  id: string;
  encounter_id: string;
  entity_type: CombatParticipant['entityType'];
  entity_id: string;
  display_name: string;
  controller_user_id: string;
  initiative_score: number | null;
  turn_order: number | null;
  status: CombatParticipant['status'];
  joined_at: string;
}

interface TurnRow {
  id: string;
  encounter_id: string;
  participant_id: string;
  round_number: number;
  turn_order: number;
  status: CombatTurn['status'];
  main_action_used: boolean;
  movement_used: boolean;
  reaction_used: boolean;
  started_at: string | null;
  ended_at: string | null;
}

interface DistanceRow {
  participant_low_id: string;
  participant_high_id: string;
  distance: CombatDistance;
  updated_at: string;
}

interface EventRow {
  id: string;
  encounter_id: string;
  round_number: number;
  participant_id: string | null;
  target_participant_id: string | null;
  event_type: CombatEvent['eventType'];
  summary: string;
  details: Record<string, unknown>;
  occurred_at: string;
}

const commandResultSchema = z.object({
  encounterId: z.string().uuid(),
  command: z.string().min(1)
}).passthrough();

function databaseFailure(operation: string, error: PostgrestError): never {
  if (error.code === '42501') throw new ApiError(403, 'Você não tem permissão para esta operação de combate.');
  if (error.code === '23505') throw new ApiError(409, 'Esta chave de requisição já foi usada com outros dados.');
  if (error.code === '23503') throw new ApiError(409, 'Um participante ou local não pertence a esta campanha ou encontro.');
  if (error.code === '22023') throw new ApiError(422, 'A operação de combate não é válida para o estado atual.');
  if (error.code === '55000') throw new ApiError(409, 'A operação não é permitida no estado atual do encontro.');
  if (error.code === 'P0002') throw new ApiError(404, 'NPC não encontrado nesta campanha.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function toEncounter(row: EncounterRow): CombatEncounter {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    status: row.status,
    currentRound: row.current_round,
    activeParticipantId: row.active_participant_id,
    location: {
      regionId: row.region_id,
      zoneId: row.zone_id,
      placeId: row.place_id,
      regionName: row.region_name_snapshot,
      zoneName: row.zone_name_snapshot,
      placeName: row.place_name_snapshot
    },
    movementTransitions: row.movement_transitions,
    reactionTriggerTypes: row.reaction_trigger_types,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    createdAt: row.created_at
  };
}

function toParticipant(row: ParticipantRow): CombatParticipant {
  return {
    id: row.id,
    encounterId: row.encounter_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    name: row.display_name,
    controllerUserId: row.controller_user_id,
    initiative: row.initiative_score,
    turnOrder: row.turn_order,
    status: row.status,
    joinedAt: row.joined_at
  };
}

function toTurn(row: TurnRow): CombatTurn {
  return {
    id: row.id,
    encounterId: row.encounter_id,
    participantId: row.participant_id,
    round: row.round_number,
    order: row.turn_order,
    status: row.status,
    mainActionUsed: row.main_action_used,
    movementUsed: row.movement_used,
    reactionUsed: row.reaction_used,
    startedAt: row.started_at,
    endedAt: row.ended_at
  };
}

export function createCombatService(
  userClient: SupabaseClient,
  writerClient: SupabaseClient,
  initiativeRule?: InitiativeRule
): CombatService {
  async function ensureCampaignAccess(campaignId: string) {
    const { data, error } = await userClient.from('campaigns')
      .select('id')
      .eq('id', campaignId)
      .maybeSingle();
    if (error) databaseFailure('check combat campaign access', error);
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
  }

  async function executeCommand(
    campaignId: string,
    userId: string,
    requestId: string,
    command: string,
    payload: Record<string, unknown>
  ): Promise<CombatCommandResult> {
    await ensureCampaignAccess(campaignId);
    const { data, error } = await writerClient.rpc('apply_campaign_combat_command', {
      p_campaign_id: campaignId,
      p_actor_id: userId,
      p_request_id: requestId,
      p_command: command,
      p_payload: payload
    });
    if (error) databaseFailure(`apply combat command ${command}`, error);
    const result = commandResultSchema.safeParse(data);
    if (!result.success || result.data.command !== command) {
      throw new Error('A operação de combate retornou um resultado incompatível com o contrato.');
    }
    return result.data;
  }

  return {
    async createEncounter(campaignId, userId, requestId, location = {}) {
      return executeCommand(campaignId, userId, requestId, 'create_encounter', {
        regionId: location.regionId ?? null,
        zoneId: location.zoneId ?? null,
        placeId: location.placeId ?? null
      });
    },

    async listEncounters(campaignId, _userId, status) {
      await ensureCampaignAccess(campaignId);
      let query = userClient.from('campaign_combat_encounters')
        .select('id,campaign_id,status,current_round,active_participant_id,region_id,zone_id,place_id,region_name_snapshot,zone_name_snapshot,place_name_snapshot,movement_transitions,reaction_trigger_types,started_at,ended_at,created_at')
        .eq('campaign_id', campaignId);
      if (status) query = query.eq('status', status);
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(0, 49);
      if (error) databaseFailure('list campaign combat encounters', error);
      return ((data ?? []) as EncounterRow[]).map(toEncounter);
    },

    async getState(campaignId, encounterId, _userId) {
      await ensureCampaignAccess(campaignId);
      const { data: encounter, error: encounterError } = await userClient.from('campaign_combat_encounters')
        .select('id,campaign_id,status,current_round,active_participant_id,region_id,zone_id,place_id,region_name_snapshot,zone_name_snapshot,place_name_snapshot,movement_transitions,reaction_trigger_types,started_at,ended_at,created_at')
        .eq('campaign_id', campaignId)
        .eq('id', encounterId)
        .maybeSingle();
      if (encounterError) databaseFailure('load combat encounter', encounterError);
      if (!encounter) throw new ApiError(404, 'Encontro não encontrado nesta campanha.');

      const [participantsResult, turnsResult, distancesResult, eventsResult] = await Promise.all([
        userClient.from('campaign_combat_participants')
          .select('id,encounter_id,entity_type,entity_id,display_name,controller_user_id,initiative_score,turn_order,status,joined_at')
          .eq('campaign_id', campaignId)
          .eq('encounter_id', encounterId)
          .order('turn_order', { ascending: true, nullsFirst: false })
          .order('joined_at', { ascending: true }),
        userClient.from('campaign_combat_turns')
          .select('id,encounter_id,participant_id,round_number,turn_order,status,main_action_used,movement_used,reaction_used,started_at,ended_at')
          .eq('campaign_id', campaignId)
          .eq('encounter_id', encounterId)
          .order('round_number', { ascending: false })
          .order('turn_order', { ascending: true })
          .limit(100),
        userClient.from('campaign_combat_distances')
          .select('participant_low_id,participant_high_id,distance,updated_at')
          .eq('campaign_id', campaignId)
          .eq('encounter_id', encounterId)
          .order('participant_low_id', { ascending: true })
          .order('participant_high_id', { ascending: true }),
        userClient.from('campaign_combat_events')
          .select('id,encounter_id,round_number,participant_id,target_participant_id,event_type,summary,details,occurred_at')
          .eq('campaign_id', campaignId)
          .eq('encounter_id', encounterId)
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(100)
      ]);
      if (participantsResult.error) databaseFailure('load combat participants', participantsResult.error);
      if (turnsResult.error) databaseFailure('load combat turns', turnsResult.error);
      if (distancesResult.error) databaseFailure('load combat distances', distancesResult.error);
      if (eventsResult.error) databaseFailure('load combat events', eventsResult.error);

      const events = ((eventsResult.data ?? []) as EventRow[]).map((row): CombatEvent => ({
        id: row.id,
        encounterId: row.encounter_id,
        round: row.round_number,
        participantId: row.participant_id,
        targetParticipantId: row.target_participant_id,
        eventType: row.event_type,
        summary: row.summary,
        details: row.details,
        occurredAt: row.occurred_at
      })).reverse();
      return {
        encounter: toEncounter(encounter as EncounterRow),
        participants: ((participantsResult.data ?? []) as ParticipantRow[]).map(toParticipant),
        turns: ((turnsResult.data ?? []) as TurnRow[]).map(toTurn),
        distances: ((distancesResult.data ?? []) as DistanceRow[]).map((row): CombatDistanceRelation => ({
          participantAId: row.participant_low_id,
          participantBId: row.participant_high_id,
          distance: row.distance,
          updatedAt: row.updated_at
        })),
        recentEvents: events
      };
    },

    async addParticipant(campaignId, encounterId, userId, requestId, characterId) {
      return executeCommand(campaignId, userId, requestId, 'add_participant', { encounterId, characterId });
    },

    async addNpcParticipant(campaignId, encounterId, userId, requestId, npcId) {
      await ensureCampaignAccess(campaignId);
      const { data, error } = await writerClient.rpc('add_campaign_npc_combat_participant', {
        p_campaign_id: campaignId,
        p_encounter_id: encounterId,
        p_actor_id: userId,
        p_request_id: requestId,
        p_npc_id: npcId
      });
      if (error) databaseFailure('add NPC combat participant', error);
      const result = commandResultSchema.safeParse(data);
      if (!result.success || result.data.command !== 'add_npc_participant') {
        throw new Error('NPC combat participation returned an incompatible result.');
      }
      return result.data;
    },

    async registerInitiative(campaignId, encounterId, userId, requestId, participantId, score) {
      if (!Number.isSafeInteger(score) || score < -1_000_000 || score > 1_000_000) {
        throw new ApiError(422, 'A iniciativa precisa ser um inteiro dentro dos limites aceitos.');
      }
      return executeCommand(campaignId, userId, requestId, 'register_initiative', { encounterId, participantId, score });
    },

    async calculateInitiative(campaignId, encounterId, userId, requestId, participantId) {
      if (!initiativeRule) {
        throw new ApiError(422, 'O cálculo de iniciativa ainda não foi configurado; informe o valor obtido pela regra da campanha.');
      }
      const state = await this.getState(campaignId, encounterId, userId);
      const participant = state.participants.find((entry) => entry.id === participantId);
      if (!participant || participant.entityType !== 'character') {
        throw new ApiError(404, 'Personagem participante não encontrado.');
      }
      const { data: character, error } = await userClient.from('campaign_characters')
        .select('attributes,level')
        .eq('campaign_id', campaignId)
        .eq('id', participant.entityId)
        .maybeSingle();
      if (error) databaseFailure('load character for combat initiative', error);
      if (!character) throw new ApiError(404, 'Ficha do personagem não encontrada nesta campanha.');
      const score = await initiativeRule.calculateInitiative({
        participant,
        characterAttributes: character.attributes as Record<string, unknown>,
        level: character.level
      });
      if (!Number.isSafeInteger(score) || score < -1_000_000 || score > 1_000_000) {
        throw new ApiError(422, `A regra "${initiativeRule.id}" retornou uma iniciativa fora dos limites aceitos.`);
      }
      return this.registerInitiative(campaignId, encounterId, userId, requestId, participantId, score);
    },

    async setDistance(campaignId, encounterId, userId, requestId, participantAId, participantBId, distance) {
      return executeCommand(campaignId, userId, requestId, 'set_distance', {
        encounterId, participantAId, participantBId, distance
      });
    },

    async configureMovement(campaignId, encounterId, userId, requestId, transitions) {
      return executeCommand(campaignId, userId, requestId, 'configure_movement', { encounterId, transitions });
    },

    async configureReactions(campaignId, encounterId, userId, requestId, triggerTypes) {
      return executeCommand(campaignId, userId, requestId, 'configure_reactions', { encounterId, triggerTypes });
    },

    async setParticipantStatus(campaignId, encounterId, userId, requestId, participantId, status) {
      return executeCommand(campaignId, userId, requestId, 'set_participant_status', {
        encounterId, participantId, status
      });
    },

    async startEncounter(campaignId, encounterId, userId, requestId) {
      return executeCommand(campaignId, userId, requestId, 'start_encounter', { encounterId });
    },

    async advanceTurn(campaignId, encounterId, userId, requestId) {
      return executeCommand(campaignId, userId, requestId, 'advance_turn', { encounterId });
    },

    async endRound(campaignId, encounterId, userId, requestId) {
      return executeCommand(campaignId, userId, requestId, 'end_round', { encounterId });
    },

    async useAction(campaignId, encounterId, userId, requestId, participantId, action) {
      return executeCommand(campaignId, userId, requestId, 'use_action', {
        encounterId, participantId, action
      });
    },

    async move(campaignId, encounterId, userId, requestId, participantId, targetParticipantId, expectedDistance, distance) {
      return executeCommand(campaignId, userId, requestId, 'move', {
        encounterId, participantId, targetParticipantId, expectedDistance, distance
      });
    },

    async useReaction(campaignId, encounterId, userId, requestId, participantId, triggerEventId) {
      return executeCommand(campaignId, userId, requestId, 'use_reaction', {
        encounterId, participantId, triggerEventId
      });
    },

    async endEncounter(campaignId, encounterId, userId, requestId, status) {
      return executeCommand(campaignId, userId, requestId, 'end_encounter', { encounterId, status });
    }
  };
}
