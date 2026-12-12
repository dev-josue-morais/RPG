import type { SupabaseClient, User } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export type VerifyAccessToken = (token: string) => Promise<AuthenticatedUser | null>;

export function createAuthVerifier(client: SupabaseClient): VerifyAccessToken {
  return async (token) => {
    const { data, error } = await client.auth.getUser(token);
    if (error) {
      if (error.status === 400 || error.status === 401) return null;
      throw new Error(`Falha ao validar token com Supabase Auth: ${error.message}`);
    }
    return toAuthenticatedUser(data.user);
  };
}

function toAuthenticatedUser(user: User): AuthenticatedUser {
  return { id: user.id, email: user.email ?? null };
}
