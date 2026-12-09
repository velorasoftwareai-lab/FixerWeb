import React, { useState } from 'react';
import { AppButton, AppInput } from '../design-system';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { normalizeColorThemeMode } from './Topbar.jsx';
import { getInitialUiAppearance } from './uiTheme.js';
import { BrandMark } from './BrandMark.jsx';

export function LoginScreen({ onDemoLogin }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const loginTheme = normalizeColorThemeMode(getInitialUiAppearance().colorTheme);

  const handleSupabaseLogin = async (event) => {
    event.preventDefault();
    setLoginError('');
    if (!isSupabaseConfigured) {
      onDemoLogin();
      return;
    }
    const loginValue = login.trim();
    if (loginValue.includes('@')) {
      const { error } = await supabase.auth.signInWithPassword({ email: loginValue, password });
      if (error) setLoginError('Nieprawidłowy login lub hasło.');
      return;
    }
    const { data, error } = await supabase.functions.invoke('login-with-username', {
      body: { username: loginValue, password }
    });
    if (error || data?.error || !data?.session?.access_token || !data?.session?.refresh_token) {
      setLoginError('Nieprawidłowy login lub hasło.');
      return;
    }
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token
    });
    if (sessionError) setLoginError('Nieprawidłowy login lub hasło.');
  };

  return (
    <div className={`login-page theme-${loginTheme}`}>
      <div className="login-card">
        <div className="login-brand">
          <BrandMark />
          <p>Fixer</p>
        </div>
        <h1>Zaloguj się</h1>
        <form onSubmit={handleSupabaseLogin} className="login-form">
          <label>Login<AppInput value={login} onChange={(event) => setLogin(event.target.value)} placeholder="Wpisz login" /></label>
          <label>Hasło<AppInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="hasło" /></label>
          {loginError && <div className="login-error">{loginError}</div>}
          <AppButton variant="primary" type="submit">Zaloguj</AppButton>
        </form>
        {!isSupabaseConfigured && <AppButton variant="secondary" className="full-width" onClick={onDemoLogin}>Wejdź lokalnie</AppButton>}
      </div>
    </div>
  );
}
