export type CombatEncounterStatus = 'preparation' | 'active' | 'completed' | 'cancelled';
export type CombatDistance = 'ENGAGED' | 'NEAR' | 'FAR' | 'VERY_FAR';
export type CombatParticipantStatus = 'active' | 'inactive' | 'defeated' | 'withdrawn';
export type CombatTurnStatus = 'pending' | 'active' | 'completed' | 'skipped';
export type CombatParticipantType = 'character' | 'creature' | 'npc' | 'ally' | 'enemy';

export type CombatEventType =
  | 'encounter_created'
  | 'participant_added'
  | 'initiative_registered'
  | 'participant_state_changed'
  | 'encounter_started'
  | 'turn_started'
  | 'turn_ended'
  | 'round_ended'
  | 'action_used'
  | 'movement'
  | 'reaction_used'
  | 'encounter_ended';

export interface CombatLocation {
  regionId: string | null;
  zoneId: string | null;
  placeId: string | null;
  regionName: string | null;
  zoneName: string | null;
  placeName: string | null;
}

export interface CombatMovementTransition {
  from: CombatDistance;
  to: CombatDistance;
}

export interface CombatEncounter {
  id: string;
  campaignId: string;
  status: CombatEncounterStatus;
  currentRound: number;
  activeParticipantId: string | null;
  location: CombatLocation;
  movementTransitions: CombatMovementTransition[];
  reactionTriggerTypes: CombatEventType[];
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

export interface CombatParticipant {
  id: string;
  encounterId: string;
  entityType: CombatParticipantType;
  entityId: string;
  name: string;
  controllerUserId: string;
  initiative: number | null;
  turnOrder: number | null;
  status: CombatParticipantStatus;
  joinedAt: string;
}

export interface CombatTurn {
  id: string;
  encounterId: string;
  participantId: string;
  round: number;
  order: number;
  status: CombatTurnStatus;
  mainActionUsed: boolean;
  movementUsed: boolean;
  reactionUsed: boolean;
  startedAt: string | null;
  endedAt: string | null;
}

export interface CombatDistanceRelation {
  participantAId: string;
  participantBId: string;
  distance: CombatDistance;
  updatedAt: string;
}

export interface CombatEvent {
  id: string;
  encounterId: string;
  round: number;
  participantId: string | null;
  targetParticipantId: string | null;
  eventType: CombatEventType;
  summary: string;
  details: Record<string, unknown>;
  occurredAt: string;
}

export interface CombatState {
  encounter: CombatEncounter;
  participants: CombatParticipant[];
  turns: CombatTurn[];
  distances: CombatDistanceRelation[];
  recentEvents: CombatEvent[];
}

export interface CombatActionDescription {
  key: string;
  description: string;
}

export interface InitiativeRuleContext {
  participant: CombatParticipant;
  characterAttributes: Readonly<Record<string, unknown>>;
  level: number | null;
}

export interface InitiativeRule {
  readonly id: string;
  calculateInitiative(context: InitiativeRuleContext): Promise<number>;
}

export interface CombatCommandResult {
  encounterId: string;
  command: string;
  [key: string]: unknown;
}
