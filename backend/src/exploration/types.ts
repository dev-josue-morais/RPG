export interface ExplorationRegion {
  id: string;
  campaignId: string;
  name: string;
  description: string;
  discoveredAt: string;
}

export interface ExplorationZone {
  id: string;
  campaignId: string;
  regionId: string;
  name: string;
  description: string;
  zoneType: string;
  discoveredAt: string;
}

export interface ExplorationPlace {
  id: string;
  campaignId: string;
  zoneId: string;
  name: string;
  description: string;
  discoveredAt: string;
}

export interface ExplorationConnection {
  id: string;
  campaignId: string;
  fromZoneId: string;
  toZoneId: string;
  name: string;
  connectionType: string;
  travelNotes: string | null;
  discoveredAt: string;
}

export interface CharacterExplorationPosition {
  campaignId: string;
  characterId: string;
  zoneId: string;
  placeId: string | null;
  updatedAt: string;
}

export type ExplorationEventType =
  | 'region_discovered'
  | 'zone_discovered'
  | 'place_discovered'
  | 'connection_discovered'
  | 'connection_traversed'
  | 'position_changed';

export interface ExplorationEvent {
  id: string;
  campaignId: string;
  characterId: string | null;
  eventType: ExplorationEventType;
  regionId: string | null;
  zoneId: string | null;
  placeId: string | null;
  connectionId: string | null;
  summary: string;
  occurredAt: string;
}

export interface ExplorationContext {
  currentRegion: ExplorationRegion | null;
  currentZone: ExplorationZone | null;
  currentPlace: ExplorationPlace | null;
  knownRegions: ExplorationRegion[];
  knownZones: ExplorationZone[];
  knownPlaces: ExplorationPlace[];
  knownConnections: ExplorationConnection[];
  characterPositions: CharacterExplorationPosition[];
  recentEvents: ExplorationEvent[];
  temporaryNarrativeContext: string | null;
}

export interface ExplorationState extends ExplorationContext {
  memorySummary: string;
}

export interface ExplorationApplyResult {
  status: 'applied';
  kind: 'region' | 'zone' | 'place' | 'connection' | 'travel';
  created: boolean;
  regionId?: string;
  zoneId?: string;
  placeId?: string;
  connectionId?: string | null;
  fromZoneId?: string;
  toZoneId?: string;
  positionChanged?: boolean;
  name: string;
}
