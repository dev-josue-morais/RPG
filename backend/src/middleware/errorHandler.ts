import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { ApiError } from '../errors/ApiError.js';

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ApiError) {
    response.status(error.statusCode).json({ error: error.message });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({ error: 'Dados de entrada inválidos.', details: error.issues });
    return;
  }

  console.error('Erro não tratado na API:', error);
  response.status(500).json({ error: 'Erro interno do servidor.' });
};
