import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).refine((value) => !/^sb_secret_/i.test(value), {
    message: 'Use uma chave publishable; chaves sb_secret_ não são permitidas nesta configuração.'
  }),
  SUPABASE_SECRET_KEY: z.string().min(1).refine((value) => /^sb_secret_/i.test(value), {
    message: 'Configure uma chave sb_secret_ exclusivamente no backend.'
  }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.string().url().refine((value) => new URL(value).origin === value, {
    message: 'Informe somente a origem do frontend, sem caminho.'
  }),
  AI_API_KEY: z.string().min(1).optional(),
  AI_API_URL: z.string().url().optional(),
  AI_MODEL: z.string().trim().min(1).optional()
});

export function loadEnv(source: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Configuração inválida do backend: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
