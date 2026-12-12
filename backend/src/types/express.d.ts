import type { AuthenticatedUser } from '../auth/authVerifier.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      accessToken?: string;
    }
  }
}

export {};
