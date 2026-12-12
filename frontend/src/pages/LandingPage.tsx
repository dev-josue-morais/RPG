import { Link } from 'react-router-dom';

export function LandingPage() {
  return (
    <main className="landing-page">
      <section className="landing-card">
        <div className="brand-mark hero-mark" aria-hidden="true">✦</div>
        <p className="eyebrow">SUA JORNADA COMEÇA AQUI</p>
        <h1>Mestre <span>IA</span> RPG</h1>
        <p className="hero-copy">Abra as portas de um universo de fantasia. Crie sua conta e prepare-se para novas histórias.</p>
        <div className="hero-actions">
          <Link className="button button-primary" to="/cadastrar">Criar minha conta</Link>
          <Link className="button button-secondary" to="/entrar">Já tenho uma conta</Link>
        </div>
        <p className="landing-note">Uma fundação para suas futuras aventuras.</p>
      </section>
    </main>
  );
}
