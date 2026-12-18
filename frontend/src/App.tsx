import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { supabaseConfigured } from './lib/supabase';
import { AuthPagePlaceholder } from './pages/SetupPage';
import { LandingPage } from './pages/LandingPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage, RecoveryPage, ResetPasswordPage, SignupPage } from './pages/AuthPages';
import { WorldsPage, WorldDetailPage, WorldFormPage } from './pages/WorldsPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { CampaignDetailPage } from './pages/CampaignDetailPage';
import { CampaignFormPage } from './pages/CampaignFormPage';
import {
  CampaignCharacterDetailPage,
  CharacterDetailPage,
  CharacterFormPage,
  CharactersPage
} from './pages/CharactersPage';
import { CampaignCharacterCreationRoute } from './pages/CampaignCharacterCreationPage';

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
            <Route path="/inicio" element={<Navigate to="/mundos" replace />} />
            <Route path="/mundos" element={<WorldsPage />} />
            <Route path="/mundos/novo" element={<WorldFormPage />} />
            <Route path="/mundos/:worldId" element={<WorldDetailPage />} />
            <Route path="/mundos/:worldId/editar" element={<WorldFormPage />} />
            <Route path="/mundos/:worldId/campanhas/nova" element={<CampaignFormPage />} />
            <Route path="/campanhas" element={<CampaignsPage />} />
            <Route path="/campanhas/:campaignId" element={<CampaignDetailPage />} />
            <Route path="/campanhas/:campaignId/editar" element={<CampaignFormPage />} />
            <Route path="/campanhas/:campaignId/personagens/novo" element={<CampaignCharacterCreationRoute />} />
            <Route path="/campanhas/:campaignId/personagens/:campaignCharacterId" element={<CampaignCharacterDetailPage />} />
            <Route path="/campanhas/:campaignId/personagens/:campaignCharacterId/editar" element={<CampaignCharacterCreationRoute />} />
            <Route path="/personagens" element={<CharactersPage />} />
            <Route path="/personagens/novo" element={<CharacterFormPage />} />
            <Route path="/personagens/:characterId" element={<CharacterDetailPage />} />
            <Route path="/personagens/:characterId/editar" element={<CharacterFormPage />} />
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
