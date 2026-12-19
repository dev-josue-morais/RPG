import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { createAuthVerifier } from './auth/authVerifier.js';
import { loadEnv } from './config/env.js';
import { createCharacterService } from './services/characterService.js';
import { createRpgService } from './services/rpgService.js';
import { createRpgEngineService } from './engine/engineService.js';
import { createOpenAiCompatibleProvider } from './ai/provider.js';
import { createCampaignAiService } from './services/campaignAiService.js';
import { createInventoryService } from './services/inventoryService.js';
import { createCampaignRulesService } from './services/campaignRulesService.js';
import { createExplorationService } from './exploration/explorationService.js';
import { createCombatService } from './combat/combatService.js';
import { createCampaignNpcService } from './npcs/npcService.js';

const config = loadEnv();
const supabaseOptions = {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false
  }
};
const authClient = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, supabaseOptions);
const writerClient = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, supabaseOptions);
function createUserScopedClient(accessToken: string) {
  return createClient(
    config.SUPABASE_URL,
    config.SUPABASE_PUBLISHABLE_KEY,
    {
      ...supabaseOptions,
      global: { headers: { Authorization: `Bearer ${accessToken}` } }
    }
  );
}

const app = createApp(
  createAuthVerifier(authClient),
  config.CORS_ORIGIN,
  (accessToken) => createRpgService(createUserScopedClient(accessToken)),
  (accessToken) => createCharacterService(createUserScopedClient(accessToken)),
  (accessToken) => createRpgEngineService(createUserScopedClient(accessToken), writerClient),
  (accessToken) => {
    const userClient = createUserScopedClient(accessToken);
    const provider = createOpenAiCompatibleProvider({
      apiKey: config.AI_API_KEY,
      apiUrl: config.AI_API_URL,
      model: config.AI_MODEL
    });
    const explorationService = createExplorationService(userClient, writerClient);
    return createCampaignAiService(
      userClient,
      writerClient,
      provider,
      explorationService,
      createCampaignNpcService(userClient, writerClient, provider)
    );
  },
  (accessToken) => createInventoryService(createUserScopedClient(accessToken), writerClient),
  (accessToken) => createCampaignRulesService(createUserScopedClient(accessToken), writerClient),
  (accessToken) => createCombatService(createUserScopedClient(accessToken), writerClient),
  (accessToken) => {
    const userClient = createUserScopedClient(accessToken);
    const provider = createOpenAiCompatibleProvider({
      apiKey: config.AI_API_KEY,
      apiUrl: config.AI_API_URL,
      model: config.AI_MODEL
    });
    return createCampaignNpcService(userClient, writerClient, provider);
  }
);

app.listen(config.PORT, () => {
  console.info(`API Mestre IA RPG disponível na porta ${config.PORT}.`);
});
