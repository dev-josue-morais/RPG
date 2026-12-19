import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiChatMessage } from '../ai/provider.js';
import type { ExplorationService } from '../exploration/explorationService.js';
import type { ExplorationApplyResult, ExplorationState } from '../exploration/types.js';
import type { NpcNarrativeContextProvider } from '../npcs/types.js';
import { createCampaignAiService } from './campaignAiService.js';

const campaignId = '51000000-0000-4000-8000-000000000001';
const characterId = '51000000-0000-4000-8000-000000000002';
const userId = '51000000-0000-4000-8000-000000000003';

interface TestMessage {
  id: string;
  campaign_id: string;
  character_id: string | null;
  author_id: string | null;
  author_type: 'player' | 'assistant';
  is_trusted: boolean;
  content: string;
  created_at: string;
}

interface TestResult {
  data: unknown;
  error: null | { code: string };
  count?: number;
}

class TestDatabase {
  readonly messages: TestMessage[] = [
    {
      id: 'legacy-fake',
      campaign_id: campaignId,
      character_id: null,
      author_id: null,
      author_type: 'assistant',
      is_trusted: false,
      content: 'Resposta falsificada antiga',
      created_at: '2026-12-18T10:00:00.000Z'
    },
    {
      id: 'valid-player',
      campaign_id: campaignId,
      character_id: characterId,
      author_id: userId,
      author_type: 'player',
      is_trusted: false,
      content: 'Mensagem do jogador',
      created_at: '2026-12-18T10:01:00.000Z'
    },
    {
      id: 'valid-assistant',
      campaign_id: campaignId,
      character_id: characterId,
      author_id: null,
      author_type: 'assistant',
      is_trusted: true,
      content: 'Resposta legítima anterior',
      created_at: '2026-12-18T10:02:00.000Z'
    }
  ];
  readonly inserts: Array<{ source: 'user' | 'writer'; table: string; row: Record<string, unknown> }> = [];
  readonly user: SupabaseClient;
  readonly writer: SupabaseClient;

  constructor(readonly failAssistantWrite = false) {
    this.user = this.client('user');
    this.writer = this.client('writer');
  }

  private client(source: 'user' | 'writer') {
    return {
      from: (table: string) => new TestQuery(this, source, table)
    } as unknown as SupabaseClient;
  }
}

class TestQuery {
  private selection = '';
  private operation: 'select' | 'insert' = 'select';
  private insertedRow: Record<string, unknown> | null = null;
  private readonly filters = new Map<string, unknown>();
  private trustFilter = false;
  private ascending = true;

  constructor(
    private readonly database: TestDatabase,
    private readonly source: 'user' | 'writer',
    private readonly table: string
  ) {}

  select(columns: string) {
    this.selection = columns;
    return this;
  }

  insert(row: Record<string, unknown>) {
    this.operation = 'insert';
    this.insertedRow = row;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.set(column, value);
    return this;
  }

  or() {
    this.trustFilter = true;
    return this;
  }

  order(_column: string, options?: { ascending?: boolean }) {
    if (options?.ascending !== undefined) this.ascending = options.ascending;
    return this;
  }
  limit() { return this; }
  range() { return this; }

  async maybeSingle() {
    return this.execute(true);
  }

  async single() {
    return this.execute(true);
  }

  then<TResult1 = TestResult, TResult2 = never>(
    onfulfilled?: ((value: TestResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.execute(false)).then(onfulfilled, onrejected);
  }

  private async execute(single: boolean): Promise<TestResult> {
    if (this.operation === 'insert') {
      const row = this.insertedRow ?? {};
      this.database.inserts.push({ source: this.source, table: this.table, row });
      if (this.table === 'campaign_ai_messages') {
        if (this.source === 'writer' && this.database.failAssistantWrite) {
          return { data: null, error: { code: '42501' } };
        }
        const inserted: TestMessage = {
          id: `${this.source}-insert-${this.database.messages.length}`,
          campaign_id: String(row.campaign_id),
          character_id: row.character_id === null ? null : String(row.character_id),
          author_id: row.author_id === null ? null : String(row.author_id),
          author_type: row.author_type as TestMessage['author_type'],
          is_trusted: row.is_trusted === true,
          content: String(row.content),
          created_at: new Date().toISOString()
        };
        this.database.messages.push(inserted);
        return { data: inserted, error: null };
      }
    }

    if (this.table === 'campaigns') {
      if (this.selection === 'id') return { data: { id: campaignId }, error: null };
      return {
        data: {
          id: campaignId,
          name: 'Campanha de teste',
          description: null,
          world_id: '51000000-0000-4000-8000-000000000004',
          game_system_id: '51000000-0000-4000-8000-000000000005',
          ruleset_version_id: '51000000-0000-4000-8000-000000000006',
          opening_scene: null,
          narrative_style: 'narrativo',
          difficulty: 'normal',
          language: 'pt-BR',
          status: 'active'
        },
        error: null
      };
    }

    if (this.table === 'campaign_characters') {
      return {
        data: {
          id: characterId,
          campaign_id: campaignId,
          owner_id: userId,
          name: 'Personagem de teste',
          race: null,
          character_class: null,
          level: 1,
          attributes: {},
          current_hp: 10,
          maximum_hp: 10,
          defense: null,
          experience: 0,
          notes: null,
          status: 'active'
        },
        error: null
      };
    }

    if (this.table === 'worlds') {
      return { data: { name: 'Mundo', description: null, lore: null, genre: null, ambience: null }, error: null };
    }
    if (this.table === 'game_systems') return { data: { name: 'Sistema', slug: 'test-system' }, error: null };
    if (this.table === 'ruleset_versions') return { data: { version_key: 'test' }, error: null };
    if (this.table === 'character_inventory_items') return { data: [], error: null };

    if (this.table === 'campaign_ai_messages') {
      const rows = this.database.messages
        .filter((message) => message.campaign_id === this.filters.get('campaign_id'))
        .filter((message) => !this.filters.has('character_id') || message.character_id === this.filters.get('character_id'))
        .filter((message) => !this.trustFilter
          || message.author_type === 'player'
          || (message.author_type === 'assistant' && message.is_trusted))
        .sort((left, right) => left.created_at.localeCompare(right.created_at) * (this.ascending ? 1 : -1));
      if (single) {
        return { data: rows[0] ?? null, error: null, count: rows.length };
      }
      return { data: rows, error: null, count: rows.length };
    }

    return { data: null, error: null };
  }
}

function createFixture(
  failAssistantWrite = false,
  generatedResponses: string[] = [],
  npcContext?: NpcNarrativeContextProvider
) {
  const database = new TestDatabase(failAssistantWrite);
  const messagesSentToModel: AiChatMessage[][] = [];
  const appliedProposals: unknown[] = [];
  const explorationState: ExplorationState = {
    currentRegion: null,
    currentZone: null,
    currentPlace: null,
    knownRegions: [],
    knownZones: [],
    knownPlaces: [],
    knownConnections: [],
    characterPositions: [],
    recentEvents: [],
    temporaryNarrativeContext: null,
    memorySummary: ''
  };
  const provider = {
    name: 'test',
    async generate(messages: AiChatMessage[]) {
      messagesSentToModel.push(messages);
      return generatedResponses.shift() ?? 'Resposta gerada pelo Mestre IA';
    }
  };
  const explorationService: ExplorationService = {
    async getState() {
      return explorationState;
    },
    async applyProposal(_campaign, _actor, _character, _requestId, proposal) {
      appliedProposals.push(proposal);
      const result: ExplorationApplyResult = {
        status: 'applied',
        kind: 'region',
        created: true,
        regionId: '51000000-0000-4000-8000-000000000010',
        name: 'Reino de Valdoria'
      };
      return result;
    }
  };
  return {
    database,
    messagesSentToModel,
    appliedProposals,
    explorationState,
    service: createCampaignAiService(database.user, database.writer, provider, explorationService, npcContext)
  };
}

describe('campaign AI trusted message history', () => {
  it('sends only trusted assistant history and writes player and assistant messages through separate clients', async () => {
    const fixture = createFixture();

    const reply = await fixture.service.sendMessage(
      campaignId, userId, characterId, 'O que acontece agora?'
    );

    assert.equal(reply.authorType, 'assistant');
    assert.equal(fixture.messagesSentToModel.length, 1);
    const sentToModel = fixture.messagesSentToModel[0];
    assert.deepEqual(
      sentToModel.map((message) => message.role),
      ['system', 'user', 'assistant', 'user']
    );
    assert.deepEqual(
      sentToModel.slice(1).map((message) => message.content),
      ['Mensagem do jogador', 'Resposta legítima anterior', 'O que acontece agora?']
    );
    assert.equal(
      sentToModel.some((message) => message.content === 'Resposta falsificada antiga'),
      false
    );
    assert.deepEqual(
      fixture.database.inserts.map(({ source, row }) => [source, row.author_type, row.is_trusted]),
      [
        ['user', 'player', false],
        ['writer', 'assistant', true]
      ]
    );
  });

  it('preserves member history while marking legacy assistant messages untrusted', async () => {
    const fixture = createFixture();
    const page = await fixture.service.listMessages(campaignId, { limit: 50, offset: 0 });

    assert.equal(page.pagination.total, 3);
    assert.deepEqual(page.items.map(({ authorType, content }) => [authorType, content]), [
      ['assistant', 'Resposta falsificada antiga'],
      ['player', 'Mensagem do jogador'],
      ['assistant', 'Resposta legítima anterior']
    ]);
    assert.equal(page.items[0].isTrusted, false);
    assert.equal(page.items[2].isTrusted, true);
  });

  it('surfaces a trusted-writer database error instead of reporting an AI provider failure', async () => {
    const fixture = createFixture(true);
    await assert.rejects(
      fixture.service.sendMessage(campaignId, userId, characterId, 'Avançar'),
      /save assistant AI message.*42501/
    );
  });

  it('adds only the selected character scene NPC context to the AI prompt', async () => {
    let receivedLocation: [string, string | null] | null = null;
    const npcContext: NpcNarrativeContextProvider = {
      async getNarrativeContext(_campaignId, _userId, _characterId, zoneId, placeId) {
        receivedLocation = [zoneId, placeId];
        return {
          npcs: [{
            name: 'Saira',
            category: 'merchant',
            description: 'Uma comerciante cautelosa.',
            narrativeTraits: ['Observadora'],
            status: 'active',
            memories: ['Ela viu a caravana partir.'],
            motivations: [],
            relationship: null,
            secretGuidance: [{ content: 'Ela protege uma passagem secreta.', disclosureGuidance: 'Não revelar antes de uma conversa privada.' }]
          }]
        };
      }
    };
    const fixture = createFixture(false, [], npcContext);
    fixture.explorationState.characterPositions.push({
      campaignId,
      characterId,
      zoneId: '51000000-0000-4000-8000-000000000020',
      placeId: '51000000-0000-4000-8000-000000000021',
      updatedAt: new Date().toISOString()
    });

    await fixture.service.sendMessage(campaignId, userId, characterId, 'Converso com Saira.');

    assert.deepEqual(receivedLocation, [
      '51000000-0000-4000-8000-000000000020',
      '51000000-0000-4000-8000-000000000021'
    ]);
    assert.match(fixture.messagesSentToModel[0][0].content, /Ela protege uma passagem secreta/);
    assert.match(fixture.messagesSentToModel[0][0].content, /Não as cite nem revele/);
  });

  it('validates a structured proposal, persists it through the exploration service, then narrates', async () => {
    const proposal = {
      status: 'proposal',
      discovery: {
        kind: 'region',
        name: 'Reino de Valdoria',
        description: 'Um reino entre montanhas e rios.'
      }
    };
    const fixture = createFixture(false, [JSON.stringify(proposal), 'A estrada surge entre as colinas.']);

    const response = await fixture.service.explore(
      campaignId, userId, characterId, '51000000-0000-4000-8000-000000000011', 'Quero explorar ao norte.'
    );

    assert.equal(response.result?.kind, 'region');
    assert.equal(response.message.authorType, 'assistant');
    assert.equal(response.message.content, 'A estrada surge entre as colinas.');
    assert.deepEqual(fixture.appliedProposals, [proposal]);
    assert.equal(fixture.messagesSentToModel.length, 2);
    assert.equal(
      fixture.messagesSentToModel[0].some((message) => message.content === 'Resposta falsificada antiga'),
      false
    );
    assert.match(fixture.messagesSentToModel[0][0].content, /Contexto de exploração/);
    assert.deepEqual(
      fixture.database.inserts.map(({ source, row }) => [source, row.author_type, row.is_trusted]),
      [
        ['user', 'player', false],
        ['writer', 'assistant', true]
      ]
    );
  });

  it('persists clarification responses without calling the exploration persistence service', async () => {
    const fixture = createFixture(false, [JSON.stringify({
      status: 'clarification_required',
      question: 'Você quer seguir o rio para norte ou para sul?'
    })]);

    const response = await fixture.service.explore(
      campaignId, userId, characterId, '51000000-0000-4000-8000-000000000012', 'Vou seguir o rio.'
    );

    assert.equal(response.result, null);
    assert.equal(response.message.content, 'Você quer seguir o rio para norte ou para sul?');
    assert.deepEqual(fixture.appliedProposals, []);
    assert.equal(fixture.messagesSentToModel.length, 1);
  });

  it('rejects invalid model output before persisting a discovery', async () => {
    const fixture = createFixture(false, ['{"status":"proposal","discovery":{"kind":"travel"}}']);

    await assert.rejects(
      fixture.service.explore(
        campaignId, userId, characterId, '51000000-0000-4000-8000-000000000013', 'Viajar para a floresta.'
      ),
      /proposta de exploração inválida/
    );
    assert.deepEqual(fixture.appliedProposals, []);
    assert.equal(fixture.database.inserts.length, 0);
  });
});
