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
        <NavLink className="brand brand-small" to="/mundos" aria-label="Mestre IA RPG, meus mundos">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span>Mestre <strong>IA</strong> RPG</span>
        </NavLink>
        <nav className="desktop-nav" aria-label="Navegação principal">
          <NavLink to="/mundos">Meus Mundos</NavLink>
          <NavLink to="/campanhas">Campanhas</NavLink>
          <NavLink to="/personagens">Personagens</NavLink>
          <NavLink to="/perfil">Perfil</NavLink>
          <button className="text-button" onClick={handleSignOut}>Sair</button>
        </nav>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      <main className="app-main"><Outlet /></main>
      <nav className="mobile-nav" aria-label="Navegação mobile">
        <NavLink to="/mundos"><span aria-hidden="true">✧</span>Mundos</NavLink>
        <NavLink to="/campanhas"><span aria-hidden="true">▤</span>Campanhas</NavLink>
        <NavLink to="/personagens"><span aria-hidden="true">♙</span>Personagens</NavLink>
        <NavLink to="/perfil"><span aria-hidden="true">♙</span>Perfil</NavLink>
        <button onClick={handleSignOut}><span aria-hidden="true">↪</span>Sair</button>
      </nav>
    </div>
  );
}
