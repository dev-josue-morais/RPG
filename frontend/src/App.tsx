import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { supabaseConfigured } from './lib/supabase';
import { AuthPagePlaceholder } from './pages/SetupPage';
import { LandingPage } from './pages/LandingPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage, RecoveryPage, ResetPasswordPage, SignupPage } from './pages/AuthPages';

function AppRoutes() {
  const { loading, sessionError } = useAuth();

  if (!supabaseConfigured) return <AuthPagePlaceholder />;
  if (loading) return <main className="loading-screen">Preparando sua jornada...</main>;

  return (
    <>
      {sessionError && <p className="notice error-notice" role="alert">{sessionError} <Link to="/entrar">Entrar novamente</Link></p>}
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/entrar" element={<LoginPage />} />
        <Route path="/cadastrar" element={<SignupPage />} />
        <Route path="/recuperar-senha" element={<RecoveryPage />} />
        <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/inicio" element={<HomePage />} />
            <Route path="/perfil" element={<ProfilePage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return <AuthProvider><BrowserRouter><AppRoutes /></BrowserRouter></AuthProvider>;
}
