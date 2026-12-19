import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { ZodError, z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import { parseExplorationProposal, type ExplorationProposal } from './proposalSchema.js';
import type {
  CharacterExplorationPosition,
  ExplorationApplyResult,
  ExplorationConnection,
  ExplorationEvent,
  ExplorationPlace,
  ExplorationRegion,
  ExplorationState,
  ExplorationZone
} from './types.js';

const applyResultSchema = z.object({
  status: z.literal('applied'),
  kind: z.enum(['region', 'zone', 'place', 'connection', 'travel']),
  created: z.boolean(),
  regionId: z.string().uuid().optional(),
  zoneId: z.string().uuid().optional(),
  placeId: z.string().uuid().optional(),
  connectionId: z.string().uuid().nullable().optional(),
  fromZoneId: z.string().uuid().optional(),
  toZoneId: z.string().uuid().optional(),
  positionChanged: z.boolean().optional(),
  name: z.string().min(1)
}).strict();

interface RegionRow {
  id: string;
  campaign_id: string;
  name: string;
  description: string;
  created_at: string;
}

interface ZoneRow {
  id: string;
  campaign_id: string;
  region_id: string;
  name: string;
  description: string;
  zone_type: string;
  created_at: string;
}

interface PlaceRow {
  id: string;
  campaign_id: string;
  zone_id: string;
  name: string;
  description: string;
  created_at: string;
}

interface ConnectionRow {
  id: string;
  campaign_id: string;
  from_zone_id: string;
  to_zone_id: string;
  name: string;
  connection_type: string;
  travel_notes: string | null;
  created_at: string;
}

interface PositionRow {
  campaign_id: string;
  character_id: string;
  zone_id: string;
  place_id: string | null;
  updated_at: string;
}

interface EventRow {
  id: string;
  campaign_id: string;
  character_id: string | null;
  event_type: ExplorationEvent['eventType'];
  region_id: string | null;
  zone_id: string | null;
  place_id: string | null;
  connection_id: string | null;
  summary: string;
  occurred_at: string;
}

export interface ExplorationService {
  getState(campaignId: string, userId: string, characterId: string): Promise<ExplorationState>;
  applyProposal(
    campaignId: string,
    userId: string,
    characterId: string,
    requestId: string,
    proposal: ExplorationProposal
  ): Promise<ExplorationApplyResult>;
}

function throwDatabaseError(error: PostgrestError, operation: string): never {
  if (error.code === '42501') throw new ApiError(403, 'Você não pode alterar a exploração desta campanha.');
  if (error.code === '23505') throw new ApiError(409, 'Esta requisição já foi usada com outra proposta.');
  if (error.code === '23503') throw new ApiError(409, 'Uma relação da exploração não pertence a esta campanha.');
  if (error.code === '22023') throw new ApiError(409, 'A proposta não corresponde ao estado atual da exploração.');
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

async function fetchAllPages<Row>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: PostgrestError | null }>,
  operation: string
): Promise<Row[]> {
  const pageSize = 500;
  const rows: Row[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await loadPage(offset, offset + pageSize - 1);
    if (error) throwDatabaseError(error, operation);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

function toRegion(row: RegionRow): ExplorationRegion {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    name: row.name,
    description: row.description,
    discoveredAt: row.created_at
  };
}

function toZone(row: ZoneRow): ExplorationZone {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    regionId: row.region_id,
    name: row.name,
    description: row.description,
    zoneType: row.zone_type,
    discoveredAt: row.created_at
  };
}

function toPlace(row: PlaceRow): ExplorationPlace {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    zoneId: row.zone_id,
    name: row.name,
    description: row.description,
    discoveredAt: row.created_at
  };
}

function toConnection(row: ConnectionRow): ExplorationConnection {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    fromZoneId: row.from_zone_id,
    toZoneId: row.to_zone_id,
    name: row.name,
    connectionType: row.connection_type,
    travelNotes: row.travel_notes,
    discoveredAt: row.created_at
  };
}

function toPosition(row: PositionRow): CharacterExplorationPosition {
  return {
    campaignId: row.campaign_id,
    characterId: row.character_id,
    zoneId: row.zone_id,
    placeId: row.place_id,
    updatedAt: row.updated_at
  };
}

function toEvent(row: EventRow): ExplorationEvent {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    characterId: row.character_id,
    eventType: row.event_type,
    regionId: row.region_id,
    zoneId: row.zone_id,
    placeId: row.place_id,
    connectionId: row.connection_id,
    summary: row.summary,
    occurredAt: row.occurred_at
  };
}

export function createExplorationService(
  client: SupabaseClient,
  writer: SupabaseClient
): ExplorationService {
  async function ensureCharacterAccess(campaignId: string, userId: string, characterId: string) {
    const { data: campaign, error: campaignError } = await client.from('campaigns')
      .select('id')
      .eq('id', campaignId)
      .maybeSingle();
    if (campaignError) throwDatabaseError(campaignError, 'check exploration campaign access');
    if (!campaign) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');

    const { data: character, error: characterError } = await client.from('campaign_characters')
      .select('id,campaign_id,owner_id')
      .eq('id', characterId)
      .eq('campaign_id', campaignId)
      .maybeSingle();
    if (characterError) throwDatabaseError(characterError, 'check exploration character access');
    if (!character || character.owner_id !== userId) {
      throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
    }
  }

  return {
    async getState(campaignId, userId, characterId) {
      await ensureCharacterAccess(campaignId, userId, characterId);

      const [
        regionsResult,
        zonesResult,
        placesResult,
        connectionsResult,
        positionsResult,
        selectedPositionResult,
        eventsResult,
        memoryResult
      ] = await Promise.all([
        fetchAllPages<RegionRow>((from, to) => client.from('campaign_exploration_regions')
          .select('id,campaign_id,name,description,created_at')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to), 'load exploration regions'),
        fetchAllPages<ZoneRow>((from, to) => client.from('campaign_exploration_zones')
          .select('id,campaign_id,region_id,name,description,zone_type,created_at')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to), 'load exploration zones'),
        fetchAllPages<PlaceRow>((from, to) => client.from('campaign_exploration_places')
          .select('id,campaign_id,zone_id,name,description,created_at')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to), 'load exploration places'),
        fetchAllPages<ConnectionRow>((from, to) => client.from('campaign_exploration_connections')
          .select('id,campaign_id,from_zone_id,to_zone_id,name,connection_type,travel_notes,created_at')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to), 'load exploration connections'),
        fetchAllPages<PositionRow>((from, to) => client.from('campaign_exploration_positions')
          .select('campaign_id,character_id,zone_id,place_id,updated_at')
          .eq('campaign_id', campaignId)
          .order('character_id', { ascending: true })
          .range(from, to), 'load exploration positions'),
        client.from('campaign_exploration_positions')
          .select('campaign_id,character_id,zone_id,place_id,updated_at')
          .eq('campaign_id', campaignId)
          .eq('character_id', characterId)
          .maybeSingle(),
        client.from('campaign_exploration_events')
          .select('id,campaign_id,character_id,event_type,region_id,zone_id,place_id,connection_id,summary,occurred_at')
          .eq('campaign_id', campaignId)
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .range(0, 29),
        client.from('campaign_exploration_memories')
          .select('summary')
          .eq('campaign_id', campaignId)
          .maybeSingle()
      ]);

      if (selectedPositionResult.error) {
        throwDatabaseError(selectedPositionResult.error, 'load selected character exploration position');
      }
      if (eventsResult.error) throwDatabaseError(eventsResult.error, 'load exploration events');
      if (memoryResult.error) throwDatabaseError(memoryResult.error, 'load exploration memory');

      const regions = regionsResult.map(toRegion);
      const zones = zonesResult.map(toZone);
      const places = placesResult.map(toPlace);
      const connections = connectionsResult.map(toConnection);
      const positions = positionsResult.map(toPosition);
      if (selectedPositionResult.data) {
        const selectedPosition = toPosition(selectedPositionResult.data as PositionRow);
        if (!positions.some((position) => position.characterId === selectedPosition.characterId)) {
          positions.push(selectedPosition);
        }
      }
      const events = ((eventsResult.data ?? []) as EventRow[]).map(toEvent).reverse();
      const currentPosition = positions.find((position) => position.characterId === characterId) ?? null;
      const currentZone = zones.find((zone) => zone.id === currentPosition?.zoneId) ?? null;
      const currentPlace = places.find((place) => place.id === currentPosition?.placeId) ?? null;
      const currentRegion = regions.find((region) => region.id === currentZone?.regionId) ?? null;

      return {
        currentRegion,
        currentZone,
        currentPlace,
        knownRegions: regions,
        knownZones: zones,
        knownPlaces: places,
        knownConnections: connections,
        characterPositions: positions,
        recentEvents: events,
        temporaryNarrativeContext: null,
        memorySummary: memoryResult.data?.summary ?? ''
      };
    },

    async applyProposal(campaignId, userId, characterId, requestId, input) {
      await ensureCharacterAccess(campaignId, userId, characterId);
      let proposal: ExplorationProposal;
      try {
        proposal = parseExplorationProposal(input);
      } catch (error) {
        if (error instanceof ZodError) {
          throw new ApiError(422, 'A proposta de exploração não passou pela validação.');
        }
        throw error;
      }
      if (proposal.status !== 'proposal') {
        throw new ApiError(422, 'Pedidos de esclarecimento não alteram a exploração.');
      }

      const { data, error } = await writer.rpc('apply_campaign_exploration_proposal', {
        p_campaign_id: campaignId,
        p_actor_id: userId,
        p_character_id: characterId,
        p_request_id: requestId,
        p_proposal: proposal
      });
      if (error) throwDatabaseError(error, 'apply campaign exploration proposal');

      const result = applyResultSchema.safeParse(data);
      if (!result.success) {
        throw new Error('A operação de exploração retornou um resultado incompatível com o contrato.');
      }
      return result.data as ExplorationApplyResult;
    }
  };
}
