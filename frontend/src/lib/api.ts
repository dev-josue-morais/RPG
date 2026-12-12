export interface Pagination {
  limit: number;
  offset: number;
  total: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

export interface World {
  id: string;
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
  createdAt: string;
  updatedAt: string;
  campaignCount: number;
}

export interface WorldInput {
  name: string;
  description: string | null;
  lore: string | null;
  ambience: string | null;
  genre: string | null;
}

export type WorldDetails = {
  world: World;
  campaigns: Campaign[];
};

export type CampaignStatus = 'preparation' | 'active' | 'paused' | 'completed';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'deadly';

export interface Campaign {
  id: string;
  worldId: string;
  worldName: string | null;
  name: string;
  description: string | null;
  gameSystemId: string;
  gameSystemName: string | null;
  gameSystemSlug: string | null;
  rulesetVersionId: string;
  rulesetVersion: string | null;
  openingScene: string | null;
  narrativeStyle: string;
  difficulty: Difficulty;
  language: string;
  status: CampaignStatus;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignInput {
  worldId: string;
  name: string;
  description: string | null;
  gameSystemId: string;
  rulesetVersionId: string;
  openingScene: string | null;
  narrativeStyle: string;
  difficulty: Difficulty;
  language: string;
}

export type CampaignPatch = Partial<Omit<CampaignInput, 'worldId'>> & {
  status?: CampaignStatus;
};

export interface GameSystem {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface RulesetVersion {
  id: string;
  versionKey: string;
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/+$/, '');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function request<T>(
  path: string,
  accessToken: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const response = await fetch(`${apiBaseUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });

  const payload: unknown = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'Não foi possível concluir a solicitação.';
    throw new ApiRequestError(message, response.status);
  }
  return payload as T;
}

export const rpgApi = {
  listWorlds(accessToken: string, pagination: { limit: number; offset: number }) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    return request<Page<World>>(`/worlds?${query}`, accessToken);
  },
  getWorld(accessToken: string, id: string) {
    return request<WorldDetails>(`/worlds/${encodeURIComponent(id)}`, accessToken);
  },
  createWorld(accessToken: string, input: WorldInput) {
    return request<{ world: World }>('/worlds', accessToken, { method: 'POST', body: input });
  },
  updateWorld(accessToken: string, id: string, input: Partial<WorldInput>) {
    return request<{ world: World }>(`/worlds/${encodeURIComponent(id)}`, accessToken, { method: 'PATCH', body: input });
  },
  deleteWorld(accessToken: string, id: string) {
    return request<void>(`/worlds/${encodeURIComponent(id)}`, accessToken, { method: 'DELETE' });
  },
  listCampaigns(accessToken: string, pagination: { limit: number; offset: number }, worldId?: string) {
    const query = new URLSearchParams({ limit: String(pagination.limit), offset: String(pagination.offset) });
    if (worldId) query.set('worldId', worldId);
    return request<Page<Campaign>>(`/campaigns?${query}`, accessToken);
  },
  getCampaign(accessToken: string, id: string) {
    return request<{ campaign: Campaign }>(`/campaigns/${encodeURIComponent(id)}`, accessToken);
  },
  createCampaign(accessToken: string, input: CampaignInput) {
    return request<{ campaign: Campaign }>('/campaigns', accessToken, { method: 'POST', body: input });
  },
  updateCampaign(accessToken: string, id: string, input: CampaignPatch) {
    return request<{ campaign: Campaign }>(`/campaigns/${encodeURIComponent(id)}`, accessToken, { method: 'PATCH', body: input });
  },
  deleteCampaign(accessToken: string, id: string) {
    return request<void>(`/campaigns/${encodeURIComponent(id)}`, accessToken, { method: 'DELETE' });
  },
  listGameSystems(accessToken: string) {
    return request<{ items: GameSystem[] }>('/game-systems', accessToken);
  },
  listRulesets(accessToken: string, gameSystemId: string) {
    return request<{ items: RulesetVersion[] }>(
      `/game-systems/${encodeURIComponent(gameSystemId)}/rulesets`,
      accessToken
    );
  }
};
