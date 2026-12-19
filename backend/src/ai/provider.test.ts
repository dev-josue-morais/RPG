import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createOpenAiCompatibleProvider } from './provider.js';

describe('OpenAI-compatible AI provider', () => {
  it('requests JSON mode only for structured generation', async () => {
    const originalFetch = globalThis.fetch;
    const requestBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = async (_input, init) => {
      requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"status":"clarification_required","question":"Qual caminho?"}' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    try {
      const provider = createOpenAiCompatibleProvider({
        apiKey: 'test-key',
        apiUrl: 'https://provider.test/v1',
        model: 'test-model'
      });
      assert.ok(provider);
      const messages = [{ role: 'user' as const, content: 'Explorar.' }];

      await provider.generate(messages);
      await provider.generateJson?.(messages);

      assert.equal(requestBodies[0].response_format, undefined);
      assert.deepEqual(requestBodies[1].response_format, { type: 'json_object' });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
