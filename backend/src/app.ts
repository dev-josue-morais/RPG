import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { createMeRouter } from './routes/me.js';
import { createRpgRouter, type RpgServiceFactory } from './routes/rpg.js';
import { createCharacterRouter, type CharacterServiceFactory } from './routes/characters.js';
import { createEngineRouter, type RpgEngineServiceFactory } from './routes/engine.js';
import type { VerifyAccessToken } from './auth/authVerifier.js';
import { createCampaignAiRouter, type CampaignAiServiceFactory } from './routes/campaignAi.js';
import { createInventoryRouter, type InventoryServiceFactory } from './routes/inventory.js';
import { createCampaignRulesRouter, type CampaignRulesServiceFactory } from './routes/campaignRules.js';
import { createCombatRouter, type CombatServiceFactory } from './routes/combat.js';
import { createCampaignNpcRouter, type CampaignNpcServiceFactory } from './routes/npcs.js';

export function createApp(
  verifyAccessToken: VerifyAccessToken,
  corsOrigin: string,
  rpgServiceFactory: RpgServiceFactory,
  characterServiceFactory: CharacterServiceFactory,
  engineServiceFactory: RpgEngineServiceFactory,
  campaignAiServiceFactory?: CampaignAiServiceFactory,
  inventoryServiceFactory?: InventoryServiceFactory,
  campaignRulesServiceFactory?: CampaignRulesServiceFactory,
  combatServiceFactory?: CombatServiceFactory,
  campaignNpcServiceFactory?: CampaignNpcServiceFactory
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '128kb' }));
  app.use((request, response, next) => {
    const startedAt = Date.now();
    response.on('finish', () => {
      console.info(`${request.method} ${request.path} ${response.statusCode} ${Date.now() - startedAt}ms`);
    });
    next();
  });

  app.use('/api/v1', healthRouter);
  app.use('/api/v1', createMeRouter(verifyAccessToken));
  app.use('/api/v1', createRpgRouter(verifyAccessToken, rpgServiceFactory));
  app.use('/api/v1', createCharacterRouter(verifyAccessToken, characterServiceFactory));
  app.use('/api/v1', createEngineRouter(verifyAccessToken, engineServiceFactory));
  app.use('/api/v1', createCampaignAiRouter(verifyAccessToken, campaignAiServiceFactory));
  if (inventoryServiceFactory) app.use('/api/v1', createInventoryRouter(verifyAccessToken, inventoryServiceFactory));
  if (campaignRulesServiceFactory) app.use('/api/v1', createCampaignRulesRouter(verifyAccessToken, campaignRulesServiceFactory));
  if (combatServiceFactory) app.use('/api/v1', createCombatRouter(verifyAccessToken, combatServiceFactory));
  if (campaignNpcServiceFactory) app.use('/api/v1', createCampaignNpcRouter(verifyAccessToken, campaignNpcServiceFactory));
  app.use((_request, response) => {
    response.status(404).json({ error: 'Rota não encontrada.' });
  });
  app.use(errorHandler);

  return app;
}
