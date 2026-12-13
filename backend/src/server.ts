import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { createAuthVerifier } from './auth/authVerifier.js';
import { loadEnv } from './config/env.js';
import { createCharacterService } from './services/characterService.js';
import { createRpgService } from './services/rpgService.js';
import { createRpgEngineService } from './engine/engineService.js';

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
  (accessToken) => createRpgEngineService(createUserScopedClient(accessToken), writerClient)
);

app.listen(config.PORT, () => {
  console.info(`API Mestre IA RPG disponível na porta ${config.PORT}.`);
});
