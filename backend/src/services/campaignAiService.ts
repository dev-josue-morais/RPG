import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type { AiProvider } from '../ai/provider.js';
import { ApiError } from '../errors/ApiError.js';

export interface CampaignAiMessage {
  id: string;
  campaignId: string;
  characterId: string | null;
  authorType: 'player' | 'assistant';
  isTrusted: boolean;
  content: string;
  createdAt: string;
}

export interface CampaignAiPage {
  items: CampaignAiMessage[];
  pagination: { limit: number; offset: number; total: number };
}

export interface CampaignAiService {
  listMessages(campaignId: string, pagination: { limit: number; offset: number }): Promise<CampaignAiPage>;
  sendMessage(campaignId: string, userId: string, characterId: string, content: string): Promise<CampaignAiMessage>;
}

interface MessageRow {
  id: string;
  campaign_id: string;
  character_id: string | null;
  author_type: 'player' | 'assistant';
  is_trusted: boolean;
  content: string;
  created_at: string;
}

function throwDatabaseError(error: PostgrestError, operation: string): never {
  throw new Error(`Falha na operação de banco "${operation}" (${error.code}).`);
}

function toMessage(row: MessageRow): CampaignAiMessage {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    characterId: row.character_id,
    authorType: row.author_type,
    isTrusted: row.is_trusted,
    content: row.content,
    createdAt: row.created_at
  };
}

function safeContext(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function createCampaignAiService(
  client: SupabaseClient,
  writer: SupabaseClient,
  provider: AiProvider | null
): CampaignAiService {
  async function ensureCampaignMember(campaignId: string) {
    const { data, error } = await client.from('campaigns').select('id').eq('id', campaignId).maybeSingle();
    if (error) throwDatabaseError(error, 'check campaign membership');
    if (!data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
  }

  async function loadContext(campaignId: string, characterId: string, userId: string) {
    await ensureCampaignMember(campaignId);

    const [campaignResult, characterResult] = await Promise.all([
      client.from('campaigns')
        .select('id,name,description,world_id,game_system_id,ruleset_version_id,opening_scene,narrative_style,difficulty,language,status')
        .eq('id', campaignId)
        .maybeSingle(),
      client.from('campaign_characters')
        .select('id,campaign_id,owner_id,name,race,character_class,level,attributes,current_hp,maximum_hp,defense,experience,notes,status')
        .eq('campaign_id', campaignId)
        .eq('id', characterId)
        .maybeSingle()
    ]);
    if (campaignResult.error) throwDatabaseError(campaignResult.error, 'load campaign AI context');
    if (characterResult.error) throwDatabaseError(characterResult.error, 'load campaign AI character');
    if (!campaignResult.data) throw new ApiError(404, 'Campanha não encontrada ou sem acesso.');
    if (!characterResult.data || characterResult.data.owner_id !== userId) {
      throw new ApiError(404, 'Personagem não encontrado nesta campanha ou sem acesso.');
    }

    const campaign = campaignResult.data;
    const [worldResult, systemResult, rulesetResult] = await Promise.all([
      client.from('worlds').select('name,description,lore,genre,ambience').eq('id', campaign.world_id).maybeSingle(),
      client.from('game_systems').select('name,slug').eq('id', campaign.game_system_id).maybeSingle(),
      client.from('ruleset_versions').select('version_key').eq('id', campaign.ruleset_version_id).maybeSingle()
    ]);
    if (worldResult.error) throwDatabaseError(worldResult.error, 'load world AI context');
    if (systemResult.error) throwDatabaseError(systemResult.error, 'load system AI context');
    if (rulesetResult.error) throwDatabaseError(rulesetResult.error, 'load ruleset AI context');

    let campaignRules: { version: number; rules: Record<string, unknown> } | null = null;
    if (systemResult.data?.slug === 'sistema-proprio-rpg') {
      const characterAttributes = safeContext(characterResult.data.attributes);
      const characterEngine = safeContext(characterAttributes.engine);
      let rulesQuery = client.from('campaign_rule_versions')
        .select('version,rules')
        .eq('campaign_id', campaignId);
      rulesQuery = typeof characterEngine.campaignRuleVersionId === 'string'
        ? rulesQuery.eq('id', characterEngine.campaignRuleVersionId)
        : rulesQuery.order('version', { ascending: false }).limit(1);
      const { data: rulesVersion, error: rulesError } = await rulesQuery.maybeSingle();
      if (rulesError) throwDatabaseError(rulesError, 'load campaign rule context');
      if (!rulesVersion) throw new ApiError(409, 'A campanha não possui uma versão válida das regras próprias.');
      campaignRules = {
        version: rulesVersion.version,
        rules: safeContext(rulesVersion.rules)
      };
    }

    const inventoryResult = await client.from('character_inventory_items')
      .select('name,description,category,equipment_type,consumable,quantity,location,state')
      .eq('campaign_id', campaignId).eq('character_id', characterId).eq('owner_id', userId);
    if (inventoryResult.error) throwDatabaseError(inventoryResult.error, 'load campaign AI inventory');
    return {
      campaign,
      world: worldResult.data,
      system: systemResult.data,
      ruleset: rulesetResult.data,
      campaignRules,
      character: characterResult.data,
      inventory: inventoryResult.data ?? []
    };
  }

  return {
    async listMessages(campaignId, pagination) {
      await ensureCampaignMember(campaignId);
      const { data, error, count } = await client.from('campaign_ai_messages')
        .select('id,campaign_id,character_id,author_type,is_trusted,content,created_at', { count: 'exact' })
        .eq('campaign_id', campaignId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(pagination.offset, pagination.offset + pagination.limit - 1);
      if (error) throwDatabaseError(error, 'list campaign AI messages');
      return {
        items: (data ?? []).map((row) => toMessage(row as MessageRow)),
        pagination: { ...pagination, total: count ?? 0 }
      };
    },

    async sendMessage(campaignId, userId, characterId, content) {
      const context = await loadContext(campaignId, characterId, userId);
      if (!provider) throw new ApiError(503, 'O Mestre IA ainda não está configurado. Configure a chave da API no backend.');
      const historyResult = await client.from('campaign_ai_messages')
        .select('author_type,is_trusted,content')
        .eq('campaign_id', campaignId)
        .or('author_type.eq.player,and(author_type.eq.assistant,is_trusted.eq.true)')
        .order('created_at', { ascending: false })
        .limit(30);
      if (historyResult.error) throwDatabaseError(historyResult.error, 'load campaign AI history');

      const character = context.character;
      const systemPrompt = [
        'Você é o Mestre de uma campanha de RPG.',
        'Narre coerentemente apenas com os dados fornecidos. Não invente fatos, regras oficiais, itens, atributos, vida, nível, inventário ou resultados mecânicos.',
        'Quando uma ação exigir teste, peça uma rolagem ao motor de RPG existente e não determine o resultado.',
        'Não modifique diretamente fichas ou dados mecânicos.',
        'Consulte o inventário antes de narrar uso de itens. Não diga que o personagem possui algo ausente nem adiciona itens diretamente.',
        'Quando houver aquisição, consumo ou troca, proponha explicitamente uma operação estruturada para validação pelo backend; nunca a execute alegando que já ocorreu.',
        'Não inclua dados de outros jogadores ou personagens.',
        'Ofereça sugestões abertas sem limitar a liberdade do jogador.',
        '',
        'CONTEXTO DA CAMPANHA:',
        `Mundo: ${context.world?.name ?? 'não informado'}; descrição: ${context.world?.description ?? 'não informada'}; lore: ${context.world?.lore ?? 'não informado'}; gênero: ${context.world?.genre ?? 'não informado'}; ambientação: ${context.world?.ambience ?? 'não informada'}.`,
        `Campanha: ${context.campaign.name}; descrição: ${context.campaign.description ?? 'não informada'}; cena inicial: ${context.campaign.opening_scene ?? 'não informada'}; estilo: ${context.campaign.narrative_style}; dificuldade: ${context.campaign.difficulty}; idioma: ${context.campaign.language}.`,
        `Sistema: ${context.system?.name ?? 'não informado'}; regras: ${context.ruleset?.version_key ?? 'não informada'}.`,
        `Versão de regras da campanha: ${context.campaignRules?.version ?? 'não informada'}; configuração mecânica: ${JSON.stringify(context.campaignRules?.rules ?? {})}.`,
        `Personagem selecionado: ${character.name}; raça: ${character.race ?? 'não informada'}; classe: ${character.character_class ?? 'não informada'}; nível: ${character.level ?? 'não informado'}; atributos, perícias, vantagens, desvantagens e dados narrativos: ${JSON.stringify(safeContext(character.attributes))}; vida atual/máxima: ${character.current_hp ?? 'não informada'} / ${character.maximum_hp ?? 'não informada'}; defesa: ${character.defense ?? 'não informada'}; experiência: ${character.experience ?? 'não informada'}; notas: ${character.notes ?? 'não informadas'}.`,
        `Inventário atual: ${context.inventory.length === 0 ? 'vazio' : JSON.stringify(context.inventory)}.`
      ].join('\n');

      const history = [...(historyResult.data ?? [])].reverse();
      const messages = [
        { role: 'system' as const, content: systemPrompt },
        ...history.map((row) => ({
          role: row.author_type === 'assistant' ? 'assistant' as const : 'user' as const,
          content: row.content
        })),
        { role: 'user' as const, content }
      ];

      const { data: playerMessage, error: playerError } = await client.from('campaign_ai_messages').insert({
        campaign_id: campaignId,
        character_id: characterId,
        author_id: userId,
        author_type: 'player',
        is_trusted: false,
        content
      }).select('id,campaign_id,character_id,author_type,is_trusted,content,created_at').single();
      if (playerError) throwDatabaseError(playerError, 'save player AI message');

      let reply: string;
      try {
        reply = await provider.generate(messages);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(502, 'O provedor de IA falhou ao gerar a resposta.');
      }

      const { data: assistantMessage, error: assistantError } = await writer.from('campaign_ai_messages').insert({
        campaign_id: campaignId,
        character_id: characterId,
        author_id: null,
        author_type: 'assistant',
        is_trusted: true,
        content: reply
      }).select('id,campaign_id,character_id,author_type,is_trusted,content,created_at').single();
      if (assistantError) throwDatabaseError(assistantError, 'save assistant AI message');
      return toMessage(assistantMessage as MessageRow);
    }
  };
}
