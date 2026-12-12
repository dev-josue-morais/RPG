import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';

function AuthCard({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="form-card auth-card">
        <Link className="brand form-brand" to="/" aria-label="Mestre IA RPG, apresentação">
          <span className="brand-mark" aria-hidden="true">✦</span><span>Mestre <strong>IA</strong> RPG</span>
        </Link>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}

export function LoginPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const destination = (location.state as { from?: string } | null)?.from || '/inicio';

  if (user) return <Navigate to="/inicio" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) setError(authError.message);
      else navigate(destination, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="QUE BOM TER VOCÊ DE VOLTA" title="Entrar">
      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="email">E-mail</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <label htmlFor="password">Senha</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Entrando...' : 'Entrar na minha conta'}</button>
      </form>
      <Link className="form-link" to="/recuperar-senha">Esqueci minha senha</Link>
      <p className="form-footer">Ainda não tem uma conta? <Link to="/cadastrar">Cadastre-se</Link></p>
    </AuthCard>
  );
}

export function SignupPage() {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/inicio" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName.trim() } }
      });
      if (authError) setError(authError.message);
      else if (!data.session) setMessage('Confira seu e-mail para confirmar a conta e continuar.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar a conta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="SEU UNIVERSO ESPERA" title="Criar conta">
      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="display-name">Nome de jogador</label>
        <input id="display-name" autoComplete="nickname" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={1} maxLength={80} required />
        <label htmlFor="email">E-mail</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <label htmlFor="password">Senha</label>
        <input id="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Criando conta...' : 'Criar minha conta'}</button>
      </form>
      <p className="form-footer">Já tem uma conta? <Link to="/entrar">Entrar</Link></p>
    </AuthCard>
  );
}

export function RecoveryPage() {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/redefinir-senha" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/redefinir-senha`
      });
      if (authError) setError(authError.message);
      else setMessage('Se existir uma conta para este e-mail, você receberá instruções para redefinir sua senha.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível enviar as instruções.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="RECUPERAR ACESSO" title="Redefinir senha">
      <p className="form-description">Informe o e-mail da sua conta para receber um link seguro de redefinição.</p>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="email">E-mail</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Enviando...' : 'Enviar instruções'}</button>
      </form>
      <Link className="form-link" to="/entrar">Voltar para entrar</Link>
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <AuthCard eyebrow="RECUPERAR ACESSO" title="Link de redefinição">
        <p className="form-description">Para escolher uma nova senha, abra o link enviado ao seu e-mail.</p>
        <Link className="button button-primary" to="/recuperar-senha">Solicitar novo link</Link>
      </AuthCard>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) setError(authError.message);
      else navigate('/inicio', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar a senha.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="RECUPERAR ACESSO" title="Escolha uma nova senha">
      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="password">Nova senha</label>
        <input id="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Salvando...' : 'Atualizar senha'}</button>
      </form>
    </AuthCard>
  );
}
