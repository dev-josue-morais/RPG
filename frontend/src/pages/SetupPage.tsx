export function AuthPagePlaceholder() {
  return (
    <main className="setup-page">
      <section className="form-card">
        <p className="eyebrow">CONFIGURAÇÃO NECESSÁRIA</p>
        <h1>Conecte seu projeto Supabase</h1>
        <p className="form-description">Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> em <code>frontend/.env.local</code>, reinicie o frontend e tente novamente.</p>
      </section>
    </main>
  );
}
