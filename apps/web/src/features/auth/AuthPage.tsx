import { loginSchema, registerSchema } from '@modanet/shared';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { Button, ErrorNote } from '../../components/ui';
import { errorMessage, getServerUrl, needsServerUrl } from '../../lib/api';
import { isNative } from '../../lib/platform';
import { useAuth } from './AuthProvider';
import { ServerSettings } from './ServerSettings';

export function AuthPage() {
  const { status, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(needsServerUrl());

  if (status === 'authenticated') return <Navigate to="/wardrobe" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const schema = mode === 'login' ? loginSchema : registerSchema;
    const parsed = schema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Revisa los datos');
    setBusy(true);
    try {
      if (mode === 'login') await login(parsed.data);
      else await register(parsed.data as typeof form);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="mb-10">
        <p className="font-display text-[3.4rem] font-extrabold leading-none tracking-tight" style={{ fontVariationSettings: "'wdth' 78" }}>
          ModaNet
        </p>
        <div className="selvedge mt-3 w-28" aria-hidden />
        <p className="mt-5 max-w-xs text-lg text-stone">
          Fotografía tu ropa una vez. Cada mañana, un outfit pensado para tu día.
        </p>
      </div>

      <div role="tablist" aria-label="Acceso" className="mb-6 flex gap-6 border-b border-line">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError('');
            }}
            className={`-mb-px border-b-2 pb-2.5 text-[15px] font-semibold ${mode === m ? 'border-denim text-denim' : 'border-transparent text-stone'}`}
          >
            {m === 'login' ? 'Entrar' : 'Crear cuenta'}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'register' && (
          <label className="block">
            <span className="label">Nombre</span>
            <input className="field" autoComplete="given-name" value={form.name} onChange={set('name')} />
          </label>
        )}
        <label className="block">
          <span className="label">Email</span>
          <input
            className="field"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={form.email}
            onChange={set('email')}
          />
        </label>
        <label className="block">
          <span className="label">Contraseña</span>
          <input
            className="field"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={form.password}
            onChange={set('password')}
          />
          {mode === 'register' && <span className="mt-1 block text-xs text-stone">Mínimo 8 caracteres.</span>}
        </label>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" variant="solid" size="lg" className="w-full" loading={busy} disabled={needsServerUrl()}>
          {mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </Button>
      </form>

      {(isNative || getServerUrl()) && (
        <div className="mt-10 border-t border-line pt-5">
          {serverOpen ? (
            <ServerSettings onSaved={() => setServerOpen(false)} />
          ) : (
            <button className="text-sm text-stone underline underline-offset-4" onClick={() => setServerOpen(true)}>
              Servidor: {getServerUrl() || 'el de esta web'}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
