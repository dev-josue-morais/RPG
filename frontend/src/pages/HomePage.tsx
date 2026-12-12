import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';

export function HomePage() {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState(user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'aventureiro');
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadDisplayName() {
      if (!supabase || !user) return;
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .single();
        if (!active) return;
        if (error) setProfileError(`Não foi possível carregar seu perfil: ${error.message}`);
        else setDisplayName(data.display_name);
      } catch (reason) {
        if (active) setProfileError(`Não foi possível carregar seu perfil: ${reason instanceof Error ? reason.message : 'erro inesperado.'}`);
      }
    }
    void loadDisplayName();
    return () => { active = false; };
  }, [user]);

  return (
    <section className="home-page">
      <p className="eyebrow">BEM-VINDO À SUA JORNADA</p>
      <h1>Olá, {displayName}.</h1>
      {profileError && <p className="form-error" role="alert">{profileError}</p>}
      <p className="page-intro">Um novo mundo espera por você. Sua próxima grande história começa quando estiver pronto.</p>
      <div className="adventure-banner">
        <span className="banner-symbol" aria-hidden="true">✧</span>
        <div><p className="eyebrow">O CAMINHO À FRENTE</p><h2>Sua história está para começar</h2></div>
      </div>
      <div className="feature-grid" aria-label="Recursos planejados">
        <button className="feature-card" disabled>
          <span className="feature-icon" aria-hidden="true">⚔</span>
          <span className="feature-title">Nova aventura</span>
          <span className="feature-status">Em breve</span>
        </button>
        <button className="feature-card" disabled>
          <span className="feature-icon" aria-hidden="true">▤</span>
          <span className="feature-title">Minhas campanhas</span>
          <span className="feature-status">Em breve</span>
        </button>
        <button className="feature-card" disabled>
          <span className="feature-icon" aria-hidden="true">♙</span>
          <span className="feature-title">Meus personagens</span>
          <span className="feature-status">Em breve</span>
        </button>
      </div>
      <Link to="/perfil" className="profile-shortcut">Ver meu perfil <span aria-hidden="true">→</span></Link>
    </section>
  );
}
