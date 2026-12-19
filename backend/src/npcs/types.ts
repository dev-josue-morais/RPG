export type NpcTemplateScope = 'private' | 'campaign' | 'public';
export type NpcVisibility = 'gm_only' | 'campaign';
export type NpcSecretAiPolicy = 'never' | 'at_scene';
export type NpcInformationAudience = 'gm_only' | 'players';

export interface NpcDraft {
  name: string;
  category: string;
  description: string;
  narrativeTraits: string[];
  mechanics: Record<string, string | number | boolean | null>;
  motivations: Array<{ title: string; description: string }>;
}

export interface NpcLocation {
  regionId: string | null;
  zoneId: string | null;
  placeId: string | null;
  regionName: string | null;
  zoneName: string | null;
  placeName: string | null;
}

export interface NpcInstance {
  id: string;
  campaignId: string;
  sourceTemplateId: string | null;
  sourceVersion: number | null;
  name: string;
  category: string;
  description: string;
  narrativeTraits: string[];
  status: string;
  visibility: NpcVisibility;
  location: NpcLocation;
  createdAt: string;
  updatedAt: string;
}

export interface NpcMemory {
  id: string;
  npcId: string;
  content: string;
  audience: NpcInformationAudience;
  zoneId: string | null;
  occurredAt: string;
}

export interface NpcRelation {
  id: string;
  npcId: string;
  targetType: 'character' | 'npc';
  targetId: string;
  label: string;
  notes: string;
  audience: NpcInformationAudience;
}

export interface NpcMotivation {
  id: string;
  npcId: string;
  title: string;
  description: string;
  status: 'active' | 'fulfilled' | 'abandoned';
  audience: NpcInformationAudience;
}

export interface NpcEvent {
  id: string;
  npcId: string;
  eventType: string;
  summary: string;
  audience: NpcInformationAudience;
  zoneId: string | null;
  occurredAt: string;
}

export interface NpcDetails {
  npc: NpcInstance;
  aiContextPolicy: NpcSecretAiPolicy | null;
  mechanics: Record<string, unknown> | null;
  currentState: Record<string, unknown> | null;
  secrets: {
    content: string;
    aiPolicy: NpcSecretAiPolicy;
    disclosureGuidance: string | null;
  } | null;
  memories: NpcMemory[];
  relations: NpcRelation[];
  motivations: NpcMotivation[];
  events: NpcEvent[];
}

export interface NpcProposal {
  id: string;
  campaignId: string;
  status: 'pending' | 'approved' | 'rejected';
  draft: NpcDraft;
  createdAt: string;
  npcId: string | null;
}

export interface NpcTemplate {
  id: string;
  ownerId: string;
  campaignId: string | null;
  scope: NpcTemplateScope;
  currentVersion: number;
  currentDraft: NpcDraft;
  createdAt: string;
  updatedAt: string;
}

export interface NpcSceneContext {
  npcs: Array<{
    name: string;
    category: string;
    description: string;
    narrativeTraits: string[];
    status: string;
    memories: string[];
    motivations: Array<{ title: string; description: string }>;
    relationship: { label: string; notes: string } | null;
    secretGuidance: Array<{ content: string; disclosureGuidance: string | null }>;
  }>;
}

export interface NpcNarrativeContextProvider {
  getNarrativeContext(
    campaignId: string,
    userId: string,
    characterId: string,
    zoneId: string,
    placeId: string | null
  ): Promise<NpcSceneContext>;
}
