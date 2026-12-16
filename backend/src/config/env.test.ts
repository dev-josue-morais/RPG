import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadEnv } from './env.js';
import { createOpenAiCompatibleProvider } from '../ai/provider.js';

const validConfig = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_server_only_test',
  CORS_ORIGIN: 'http://localhost:5173'
};

describe('backend environment', () => {
  it('accepts a publishable key', () => {
    const config = loadEnv(validConfig);
    assert.equal(config.SUPABASE_PUBLISHABLE_KEY, validConfig.SUPABASE_PUBLISHABLE_KEY);
  });

  it('rejects a secret key in the publishable key variable', () => {
    assert.throws(() => loadEnv({
      ...validConfig,
      SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test'
    }), /sb_secret_/i);
  });

  it('aceita ausência de configuração de IA sem configurar o provedor', () => {
    const config = loadEnv(validConfig);
    assert.equal(config.AI_API_KEY, undefined);
    assert.equal(createOpenAiCompatibleProvider({ apiKey: config.AI_API_KEY }), null);
  });

  it('reconhece URL e modelo compatíveis com Chat Completions', () => {
    const config = loadEnv({
      ...validConfig,
      AI_API_KEY: 'test-key-not-a-secret',
      AI_API_URL: 'https://api.openai.com/v1',
      AI_MODEL: 'gpt-4o-mini'
    });
    assert.equal(config.AI_API_URL, 'https://api.openai.com/v1');
    assert.equal(config.AI_MODEL, 'gpt-4o-mini');
    assert.ok(createOpenAiCompatibleProvider({
      apiKey: config.AI_API_KEY,
      apiUrl: config.AI_API_URL,
      model: config.AI_MODEL
    }));
  });
});
