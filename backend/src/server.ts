import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { createAuthVerifier } from './auth/authVerifier.js';
import { loadEnv } from './config/env.js';

const config = loadEnv();
const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false
  }
});
const app = createApp(createAuthVerifier(supabase), config.CORS_ORIGIN);

app.listen(config.PORT, () => {
  console.info(`API Mestre IA RPG disponível na porta ${config.PORT}.`);
});
