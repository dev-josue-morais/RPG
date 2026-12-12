import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';

export function AppLayout() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  async function handleSignOut() {
    setError('');
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível sair da conta.');
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand brand-small" to="/inicio" aria-label="Mestre IA RPG, início">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span>Mestre <strong>IA</strong> RPG</span>
        </NavLink>
        <nav className="desktop-nav" aria-label="Navegação principal">
          <NavLink to="/inicio">Início</NavLink>
          <NavLink to="/perfil">Perfil</NavLink>
          <button className="text-button" onClick={handleSignOut}>Sair</button>
        </nav>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      <main className="app-main"><Outlet /></main>
      <nav className="mobile-nav" aria-label="Navegação mobile">
        <NavLink to="/inicio"><span aria-hidden="true">⌂</span>Início</NavLink>
        <NavLink to="/perfil"><span aria-hidden="true">♙</span>Perfil</NavLink>
        <button onClick={handleSignOut}><span aria-hidden="true">↪</span>Sair</button>
      </nav>
    </div>
  );
}
