import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  sessionError: string;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    let receivedAuthEvent = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedAuthEvent = true;
      setSessionError('');
      setSession(nextSession);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        console.error('Não foi possível restaurar a sessão:', error.message);
        setSessionError('Não foi possível restaurar sua sessão. Tente entrar novamente.');
      } else if (!receivedAuthEvent) {
        setSession(data.session);
      }
      setLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error('Falha ao restaurar a sessão:', error);
      setSessionError('Não foi possível restaurar sua sessão. Tente entrar novamente.');
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    loading,
    sessionError,
    signOut: async () => {
      if (!supabase) throw new Error('Configure as variáveis do Supabase para continuar.');
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
  }), [session, loading, sessionError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return context;
}
