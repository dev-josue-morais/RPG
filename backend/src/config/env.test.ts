import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadEnv } from './env.js';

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
});
