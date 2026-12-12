import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';

export function createMeRouter(verifyAccessToken: VerifyAccessToken) {
  const router = Router();
  router.get('/me', authenticate(verifyAccessToken), (request, response) => {
    response.json({ id: request.user!.id, email: request.user!.email });
  });
  return router;
}
