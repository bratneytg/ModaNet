import { loginSchema, registerSchema, type GarmentDTO } from '@modanet/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Fingerprint } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Button, ErrorNote, cx } from '../../components/ui';
import { errorMessage, getServerUrl, needsServerUrl, request } from '../../lib/api';
import {
  biometricAvailable,
  biometricCredentials,
  enableBiometricLogin,
  hasBiometricLogin,
} from '../../lib/biometric';
import { garmentKeys } from '../wardrobe/api';
import { Rail, levelFor } from '../wardrobe/WardrobeHero';
import { useAuth } from './AuthProvider';
import { ServerSettings } from './ServerSettings';

/**
 * Acceso: un armario cerrado con una etiqueta colgada de los tiradores (el formulario).
 * Al entrar, la etiqueta cae, las puertas se abren, dentro aparecen tus prendas colgadas
 * y el armario "se acerca" hasta convertirse en la pantalla principal.
 */

const TWILL: CSSProperties = {
  backgroundColor: 'var(--color-denim)',
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(255,255,255,0.05) 0 2px, transparent 2px 7px), linear-gradient(180deg, rgba(255,255,255,0.06), transparent 40%)',
};

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Door({ side }: { side: 'left' | 'right' }) {
  const inner = side === 'left' ? 'right' : 'left';
  return (
    <div
      className={cx('wardrobe-door absolute inset-y-0 w-1/2', side === 'left' ? 'wardrobe-door-left left-0' : 'wardrobe-door-right right-0')}
      style={{ ...TWILL, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.25)' }}
      aria-hidden
    >
      {/* Paneles de la puerta */}
      <div className="absolute inset-x-[14%] top-[6%] h-[38%] rounded-md border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]" />
      <div className="absolute inset-x-[14%] bottom-[6%] h-[42%] rounded-md border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]" />
      {/* Orillo: el canto del vaquero, justo donde se juntan las puertas */}
      <div
        className={cx('absolute inset-y-0 w-[7px]', inner === 'right' ? 'right-0' : 'left-0')}
        style={{
          background:
            inner === 'right'
              ? 'linear-gradient(90deg, var(--color-denim) 0 2px, #fff 2px 3px, var(--color-selvedge) 3px 5px, #fff 5px 7px)'
              : 'linear-gradient(270deg, var(--color-denim) 0 2px, #fff 2px 3px, var(--color-selvedge) 3px 5px, #fff 5px 7px)',
        }}
      />
      {/* Tirador */}
      <div
        className={cx('absolute top-6 h-16 w-2.5 rounded-full bg-tape shadow-[0_2px_4px_rgba(0,0,0,.35)]', inner === 'right' ? 'right-4' : 'left-4')}
      />
    </div>
  );
}

export function AuthPage() {
  const { status, login, register } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', password2: '' });
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(needsServerUrl());
  const [opening, setOpening] = useState(false);
  const [inside, setInside] = useState<GarmentDTO[]>([]);
  const [bio, setBio] = useState({ available: false, saved: false });
  const [rememberBio, setRememberBio] = useState(true);
  const justEntered = useRef(false);
  const pressTimer = useRef<number | undefined>(undefined);
  const startLongPress = () => {
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setServerOpen(true), 800);
  };
  const cancelLongPress = () => window.clearTimeout(pressTimer.current);
  const autoPrompted = useRef(false);

  useEffect(() => {
    void (async () => {
      const [available, saved] = await Promise.all([biometricAvailable(), hasBiometricLogin()]);
      setBio({ available, saved });
    })();
  }, [serverOpen]);

  /** Abre el armario: carga las prendas mientras se abren las puertas y entra. */
  const openWardrobe = async () => {
    if (reducedMotion()) return navigate('/wardrobe', { replace: true });
    setOpening(true);
    const garments = await queryClient
      .fetchQuery({
        queryKey: garmentKeys.all,
        queryFn: async () => (await request<{ garments: GarmentDTO[] }>('/api/garments')).garments,
      })
      .catch(() => [] as GarmentDTO[]);
    setInside(garments);
    window.setTimeout(() => navigate('/wardrobe', { replace: true }), 1700);
  };

  const fail = (message: string) => {
    setError(message);
    setErrorKey((k) => k + 1);
  };

  const enter = async (email: string, password: string, viaBiometric = false) => {
    setBusy(true);
    setError('');
    justEntered.current = true;
    try {
      if (mode === 'register' && !viaBiometric) {
        await register({ name: form.name, email, password });
      } else {
        await login({ email, password });
      }
      if (!viaBiometric && bio.available && rememberBio) {
        await enableBiometricLogin(email, password).catch(() => {});
      }
      await openWardrobe();
    } catch (err) {
      justEntered.current = false;
      fail(errorMessage(err));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'register' && form.password !== form.password2) {
      return fail('Las dos contraseñas no coinciden');
    }
    const parsed = (mode === 'login' ? loginSchema : registerSchema).safeParse(form);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Revisa los datos');
    void enter(parsed.data.email, parsed.data.password);
  };

  const withFingerprint = async () => {
    const creds = await biometricCredentials();
    if (!creds) return;
    setMode('login');
    await enter(creds.email, creds.password, true);
  };

  // Si ya activaste la huella, la pide nada más abrir la app.
  useEffect(() => {
    if (bio.saved && !autoPrompted.current && status === 'anonymous' && !needsServerUrl()) {
      autoPrompted.current = true;
      void withFingerprint();
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Ya había sesión abierta: directo al armario (sin animación).
  if (status === 'authenticated' && !justEntered.current) return <Navigate to="/wardrobe" replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const mismatch = mode === 'register' && form.password2.length > 0 && form.password !== form.password2;

  return (
    <main className="flex min-h-dvh justify-center overflow-hidden bg-chalk sm:py-6">
      <div className={cx('wardrobe-scene flex min-h-dvh w-full max-w-[520px] flex-col sm:min-h-[calc(100dvh-3rem)]', opening && 'is-open')}>
        <div className="wardrobe-whole flex flex-1 flex-col">
          {/* Cornisa con el nombre */}
          <div
            className="relative z-10 select-none px-4 pb-3 pt-[max(0.9rem,env(safe-area-inset-top))] text-center shadow-[0_4px_10px_-4px_rgba(0,0,0,.4)] sm:mx-[-10px] sm:rounded-t-xl"
            style={{ ...TWILL, backgroundColor: '#1b2448' }}
            onPointerDown={startLongPress}
            onPointerUp={cancelLongPress}
            onPointerLeave={cancelLongPress}
            onContextMenu={(e) => e.preventDefault()}
          >
            <p className="font-display text-[2.6rem] font-extrabold leading-none tracking-tight text-chalk" style={{ fontVariationSettings: "'wdth' 78" }}>
              ModaNet
            </p>
          </div>

          {/* Cuerpo del armario */}
          <div className="relative flex-1 overflow-hidden bg-[#141b38] px-[7%] pb-10 pt-24 shadow-[0_30px_50px_-30px_rgba(20,27,56,.8)]">
            {/* Interior: se ve al abrir */}
            <div className="absolute inset-0" style={{ ...TWILL, backgroundColor: '#2c3a6b' }} aria-hidden>
              <div className="wardrobe-light absolute inset-0 bg-[radial-gradient(80%_60%_at_50%_0%,rgba(244,196,48,.28),transparent_70%)]" />
              {opening && (
                <div className="absolute inset-x-0 top-6 px-2">
                  <Rail garments={inside} level={levelFor(inside.length) === 'empty' ? 'few' : levelFor(inside.length)} />
                </div>
              )}
            </div>

            <Door side="left" />
            <Door side="right" />
            {/* Luz que se escapa por la rendija */}
            {!opening && (
              <div
                className="absolute inset-y-6 left-1/2 w-px -translate-x-1/2 bg-tape"
                style={{ animation: 'glow 3.2s ease-in-out infinite', boxShadow: '0 0 10px 2px rgba(244,196,48,.5)' }}
                aria-hidden
              />
            )}

            {/* Cordel de la etiqueta, atado a los dos tiradores */}
            <svg className="wardrobe-tag pointer-events-none absolute left-1/2 top-[5.5rem] h-12 w-28 -translate-x-1/2" viewBox="0 0 112 48" aria-hidden>
              <path d="M28 0 Q40 30 56 44 M84 0 Q72 30 56 44" fill="none" stroke="#e9e3cf" strokeWidth="1.6" />
            </svg>

            {/* Etiqueta con el formulario */}
            <div key={errorKey} className="wardrobe-tag relative" style={error ? { animation: 'shake 380ms ease-in-out' } : undefined}>
              <div className="relative mt-6 rounded-[14px] bg-paper px-5 pb-6 pt-9 shadow-[0_18px_30px_-14px_rgba(0,0,0,.6)]">
                <span className="absolute left-1/2 top-3 size-3.5 -translate-x-1/2 rounded-full border-2 border-line bg-[#141b38]" aria-hidden />

                <div role="tablist" aria-label="Acceso" className="mb-5 grid grid-cols-2 rounded-full bg-chalk p-1">
                  {(['login', 'register'] as const).map((m) => (
                    <button
                      key={m}
                      role="tab"
                      aria-selected={mode === m}
                      onClick={() => {
                        setMode(m);
                        setError('');
                      }}
                      className={cx(
                        'h-9 rounded-full text-sm font-semibold transition-colors',
                        mode === m ? 'bg-denim text-chalk' : 'text-stone',
                      )}
                    >
                      {m === 'login' ? 'Entrar' : 'Crear cuenta'}
                    </button>
                  ))}
                </div>

                <form onSubmit={submit} className="space-y-3.5" noValidate>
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
                  {mode === 'register' && (
                    <label className="block">
                      <span className="label">Repite la contraseña</span>
                      <input
                        className={cx('field', mismatch && 'border-selvedge focus:border-selvedge')}
                        type="password"
                        autoComplete="new-password"
                        value={form.password2}
                        onChange={set('password2')}
                        aria-invalid={mismatch}
                      />
                      {mismatch && <span className="mt-1 block text-xs text-selvedge">Las dos contraseñas no coinciden.</span>}
                      {!mismatch && form.password2 && form.password2 === form.password && (
                        <span className="mt-1 block text-xs text-denim">Coinciden.</span>
                      )}
                    </label>
                  )}

                  {bio.available && !bio.saved && (
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                      <input type="checkbox" className="size-4 accent-denim" checked={rememberBio} onChange={(e) => setRememberBio(e.target.checked)} />
                      Entrar con huella la próxima vez
                    </label>
                  )}

                  <ErrorNote>{mismatch ? null : error}</ErrorNote>
                  <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy && !opening} disabled={needsServerUrl() || opening}>
                    {mode === 'login' ? 'Abrir mi armario' : 'Crear mi armario'}
                  </Button>
                  {bio.saved && mode === 'login' && (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      icon={<Fingerprint className="size-5" aria-hidden />}
                      onClick={() => void withFingerprint()}
                      disabled={busy || opening}
                    >
                      Entrar con huella
                    </Button>
                  )}
                </form>
              </div>
            </div>
          </div>

          {/* Zócalo (y patas en pantallas grandes) */}
          <div className="relative h-4 pb-[env(safe-area-inset-bottom)] sm:mx-[-6px] sm:rounded-b-md" style={{ ...TWILL, backgroundColor: '#1b2448' }} aria-hidden />
          <div className="hidden justify-between px-6 sm:flex" aria-hidden>
            <span className="h-3 w-6 rounded-b-md bg-[#141b38]" />
            <span className="h-3 w-6 rounded-b-md bg-[#141b38]" />
          </div>
        </div>
      </div>

      {/* Ajuste oculto: mantén pulsado "ModaNet" para cambiar de servidor */}
      {serverOpen && !opening && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-denim/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Servidor">
          <div className="w-full max-w-md rounded-2xl bg-paper p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Servidor</h2>
              {!needsServerUrl() && (
                <button className="text-sm text-stone underline underline-offset-4" onClick={() => setServerOpen(false)}>
                  Cerrar
                </button>
              )}
            </div>
            <p className="mb-3 text-sm text-stone">Ahora: {getServerUrl() || 'el de esta web'}</p>
            <ServerSettings onSaved={() => setServerOpen(false)} />
          </div>
        </div>
      )}
    </main>
  );
}
