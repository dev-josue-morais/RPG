import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';

export function ProfilePage() {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      if (!supabase || !user) return;
      try {
        const { data, error: queryError } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .single();
        if (!active) return;
        if (queryError) setError(`Não foi possível carregar o perfil: ${queryError.message}`);
        else setDisplayName(data.display_name);
      } catch (reason) {
        if (active) setError(`Não foi possível carregar o perfil: ${reason instanceof Error ? reason.message : 'erro inesperado.'}`);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();
    return () => { active = false; };
  }, [user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) return;
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ display_name: displayName.trim() })
        .eq('id', user.id)
        .select('id')
        .single();
      if (updateError) setError(`Não foi possível salvar o perfil: ${updateError.message}`);
      else setMessage('Perfil atualizado.');
    } catch (reason) {
      setError(`Não foi possível salvar o perfil: ${reason instanceof Error ? reason.message : 'erro inesperado.'}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="form-page profile-page">
      <p className="eyebrow">SUA CONTA</p>
      <h1>Perfil do jogador</h1>
      <p className="page-intro">Estas informações pertencem à sua conta.</p>
      {loading ? <p className="notice">Carregando perfil...</p> : (
        <form className="form-card" onSubmit={handleSubmit}>
          <label htmlFor="display-name">Nome de jogador</label>
          <input id="display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={1} maxLength={80} required />
          <label htmlFor="profile-email">E-mail</label>
          <input id="profile-email" value={user?.email ?? ''} readOnly />
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status">{message}</p>}
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Salvar perfil'}</button>
        </form>
      )}
    </section>
  );
}
