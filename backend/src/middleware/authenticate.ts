import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors/ApiError.js';
import type { VerifyAccessToken } from '../auth/authVerifier.js';

const bearerSchema = z.string().regex(/^Bearer\s+\S+$/i);

export function authenticate(verifyAccessToken: VerifyAccessToken) {
  return async (request: Request, _response: Response, next: NextFunction) => {
    const parsedHeader = bearerSchema.safeParse(request.header('authorization'));
    if (!parsedHeader.success) {
      next(new ApiError(401, 'Token de autenticação ausente ou inválido.'));
      return;
    }

    const token = parsedHeader.data.replace(/^Bearer\s+/i, '');
    try {
      const user = await verifyAccessToken(token);
      if (!user) {
        next(new ApiError(401, 'Sessão inválida ou expirada.'));
        return;
      }
      request.user = user;
      request.accessToken = token;
      next();
    } catch (error) {
      next(error);
    }
  };
}
