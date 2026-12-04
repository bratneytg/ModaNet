import { loginSchema, registerSchema, type GarmentDTO } from '@modanet/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Fingerprint } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Button, ErrorNote, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { validationMessage } from '../../i18n/validation';
import { errorMessage, getServerUrl, needsServerUrl, request } from '../../lib/api';
import {
  biometricAvailable,
  biometricName,
  biometricCredentials,
  enableBiometricLogin,
  hasBiometricLogin,
} from '../../lib/biometric';
import { garmentKeys } from '../wardrobe/api';
import { ShopWindow } from '../wardrobe/ShopWindow';
import { useAuth } from './AuthProvider';
import { ServerSettings } from './ServerSettings';

/**
 * Acceso: la fachada de la tienda con la puerta cerrada. El formulario cuelga del cristal.
 * Al entrar, la puerta gira sobre sus bisagras, la cámara cruza el umbral y queda el
 * interior de la tienda con tus prendas, que es la cabecera del armario.
 */

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Sconce({ side }: { side: 'left' | 'right' }) {
  return (
    <div className={cx('pointer-events-none absolute top-3 z-10', side === 'left' ? 'left-[5%]' : 'right-[5%]')} aria-hidden>
      <div className="shop-sconce absolute left-1/2 top-1/2 size-32 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,214,150,.45),transparent_65%)]" />
      <div className="relative h-6 w-3.5 -translate-x-1/2 rounded-t-full rounded-b-sm bg-gradient-to-r from-[#8c6a2e] via-[#e8c67a] to-[#8c6a2e] shadow-[0_0_14px_rgba(255,214,150,.9)]" />
    </div>
  );
}

export function AuthPage() {
  const { t } = useI18n();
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
    window.setTimeout(() => navigate('/wardrobe', { replace: true }), 2300);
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
      return fail(t('val.mismatch'));
    }
    const parsed = (mode === 'login' ? loginSchema : registerSchema).safeParse(form);
    if (!parsed.success) return fail(validationMessage(parsed.error.issues[0]?.message));
    void enter(parsed.data.email, parsed.data.password);
  };

  const withFingerprint = async () => {
    const creds = await biometricCredentials();
    if (!creds) return;
    setMode('login');
    await enter(creds.email, creds.password, true);
  };

  // Si ya activaste la huella o Face ID, lo pide nada más abrir la app.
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
    <main className={cx('fixed inset-0 overflow-hidden bg-[#141c19]', opening && 'is-open')}>
      <div className="relative mx-auto h-full max-w-[520px] overflow-hidden">
        {/* Lo que hay detrás de la puerta */}
        <div className="shop-interior absolute inset-0" aria-hidden={!opening}>
          <ShopWindow garments={inside} interactive={false} full className="h-full" />
        </div>

        <div className="shop-facade absolute inset-0 flex flex-col">
          {/* Letrero (mantenlo pulsado para cambiar de servidor) */}
          <div className="shop-green relative z-20 px-5 pb-4 pt-[max(1.1rem,env(safe-area-inset-top))]">
            <div
              className="grid h-[clamp(54px,9dvh,76px)] select-none place-items-center border-2 border-[#a8864a] bg-[#151e1b] shadow-[inset_0_2px_6px_rgba(0,0,0,.5)]"
              onPointerDown={startLongPress}
              onPointerUp={cancelLongPress}
              onPointerLeave={cancelLongPress}
              onContextMenu={(e) => e.preventDefault()}
            >
              <h1 className="bg-gradient-to-b from-[#f3dda0] to-[#b48a3e] bg-clip-text font-sign text-[clamp(2rem,6.2dvh,2.7rem)] font-semibold leading-none tracking-wide text-transparent drop-shadow-[0_1px_0_rgba(0,0,0,.6)]">
                ModaNet
              </h1>
            </div>
          </div>
          <div className="h-2 bg-gradient-to-b from-[#33433d] to-[#121916]" aria-hidden />

          <div className="relative flex min-h-0 flex-1">
            <Sconce side="left" />
            <Sconce side="right" />
            <div className="shop-green w-[9%] shrink-0" aria-hidden />

            {/* La puerta */}
            <div className="relative flex-1 [perspective:1100px]">
              <div className="shop-door absolute inset-0">
                {/* Marco de la hoja: cuatro piezas para que el cristal deje ver el interior */}
                <div className="shop-green absolute inset-x-0 top-0 h-3.5" aria-hidden />
                <div className="shop-green absolute bottom-[96px] left-0 top-3.5 w-3.5" aria-hidden />
                <div className="shop-green absolute bottom-[96px] right-0 top-3.5 w-3.5" aria-hidden />
                <div className="shop-green absolute inset-x-0 bottom-0 h-[96px]" aria-hidden />
                <div className="shop-glass absolute inset-x-3.5 bottom-[96px] top-3.5" aria-hidden />
                <div className="shop-green absolute inset-x-6 bottom-5 h-14" aria-hidden />
                <div className="shop-brass absolute right-1 top-[26%] h-32 w-2.5 rounded-full shadow-[-2px_3px_6px_rgba(0,0,0,.5)]" aria-hidden />

                <div
                  key={errorKey}
                  className="absolute inset-x-6 bottom-7 max-h-[calc(100%-3.5rem)] overflow-y-auto rounded-2xl bg-paper/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,.4)] backdrop-blur"
                  style={error ? { animation: 'shake 380ms ease-in-out' } : undefined}
                >
                  <p className="mb-3 font-display text-lg font-bold">
                    {mode === 'login' ? t('auth.greeting_login') : t('auth.greeting_register')}
                  </p>
            <div role="tablist" aria-label={t('auth.tabs')} className="mb-4 grid grid-cols-2 rounded-full bg-chalk p-1">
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
                  {m === 'login' ? t('auth.tab_login') : t('auth.tab_register')}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="space-y-3.5" noValidate>
              {mode === 'register' && (
                <label className="block">
                  <span className="label">{t('auth.name')}</span>
                  <input className="field" autoComplete="given-name" value={form.name} onChange={set('name')} />
                </label>
              )}
              <label className="block">
                <span className="label">{t('auth.email')}</span>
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
                <span className="label">{t('auth.password')}</span>
                <input
                  className="field"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={form.password}
                  onChange={set('password')}
                />
                {mode === 'register' && <span className="mt-1 block text-xs text-stone">{t('auth.password_min')}</span>}
              </label>
              {mode === 'register' && (
                <label className="block">
                  <span className="label">{t('auth.password2')}</span>
                  <input
                    className={cx('field', mismatch && 'border-selvedge focus:border-selvedge')}
                    type="password"
                    autoComplete="new-password"
                    value={form.password2}
                    onChange={set('password2')}
                    aria-invalid={mismatch}
                  />
                  {mismatch && <span className="mt-1 block text-xs text-selvedge">{t('auth.mismatch')}</span>}
                  {!mismatch && form.password2 && form.password2 === form.password && (
                    <span className="mt-1 block text-xs text-denim">{t('auth.match')}</span>
                  )}
                </label>
              )}

              {bio.available && !bio.saved && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input type="checkbox" className="size-4 accent-denim" checked={rememberBio} onChange={(e) => setRememberBio(e.target.checked)} />
                  {t('auth.remember_bio', { bio: biometricName() })}
                </label>
              )}

              <ErrorNote>{mismatch ? null : error}</ErrorNote>
              <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy && !opening} disabled={needsServerUrl() || opening}>
                {mode === 'login' ? t('auth.submit_login') : t('auth.submit_register')}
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
                  {t('auth.with_bio', { bio: biometricName() })}
                </Button>
              )}
            </form>
                </div>
              </div>
            </div>

            <div className="shop-green w-[9%] shrink-0" aria-hidden />
          </div>

          {/* Escalón de la entrada */}
          <div className="h-10 bg-gradient-to-b from-[#9d978e] to-[#6e6963] pb-[env(safe-area-inset-bottom)] shadow-[inset_0_2px_0_rgba(255,255,255,.35)]" aria-hidden />
        </div>
      </div>

      {/* Ajuste oculto: mantén pulsado "ModaNet" para cambiar de servidor */}
      {serverOpen && !opening && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-denim/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={t('server.title')}>
          <div className="w-full max-w-md rounded-2xl bg-paper p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">{t('server.title')}</h2>
              {!needsServerUrl() && (
                <button className="text-sm text-stone underline underline-offset-4" onClick={() => setServerOpen(false)}>
                  {t('common.close')}
                </button>
              )}
            </div>
            <p className="mb-3 text-sm text-stone">{t('server.now', { url: getServerUrl() || t('server.this_site') })}</p>
            <ServerSettings onSaved={() => setServerOpen(false)} />
          </div>
        </div>
      )}
    </main>
  );
}
