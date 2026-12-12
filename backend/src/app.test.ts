import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from './app.js';

const app = createApp(async (token) => {
  if (token !== 'valid-test-token') return null;
  return { id: 'player-123', email: 'player@example.test' };
}, 'http://localhost:5173');

describe('API v1', () => {
  it('responde ao health check sem autenticação', async () => {
    const response = await request(app).get('/api/v1/health');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it('protege /me contra requisições sem token', async () => {
    const response = await request(app).get('/api/v1/me');
    assert.equal(response.status, 401);
  });

  it('rejeita tokens inválidos', async () => {
    const response = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer invalid-token');
    assert.equal(response.status, 401);
  });

  it('retorna somente a identidade validada em /me', async () => {
    const response = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer valid-test-token');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      id: 'player-123',
      email: 'player@example.test'
    });
  });

  it('responde com 404 para rotas não registradas', async () => {
    const response = await request(app).get('/api/v1/not-found');
    assert.equal(response.status, 404);
  });
});
