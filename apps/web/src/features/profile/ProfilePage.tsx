import { STYLE_LABELS, STYLES, changePasswordSchema, type Style } from '@modanet/shared';
import { Fingerprint, LogOut, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PhotoPicker } from '../../components/PhotoPicker';
import { useToast } from '../../components/Toast';
import { Button, ChipGroup, ErrorNote, PageHeader, Section, Spinner, cx } from '../../components/ui';
import { errorMessage, getServerUrl, mediaUrl, request } from '../../lib/api';
import { biometricAvailable, biometricName, disableBiometricLogin, enableBiometricLogin, hasBiometricLogin } from '../../lib/biometric';
import { Capacitor } from '@capacitor/core';
import { isNative } from '../../lib/platform';
import { useAuth } from '../auth/AuthProvider';
import { ServerSettings } from '../auth/ServerSettings';
import { useMeta } from '../wardrobe/api';
import { useDeletePhoto, usePhotos, useSetPrimaryPhoto, useUpdateProfile, useUploadPhotos } from './api';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { data: meta } = useMeta();
  if (!user) return null;
  return (
    <div className="max-w-2xl pb-10">
      <PageHeader title={user.name}>
        <Button variant="ghost" size="sm" icon={<LogOut className="size-4" aria-hidden />} onClick={logout}>
          Cerrar sesión
        </Button>
      </PageHeader>
      <p className="-mt-3 mb-8 text-stone">{user.email}</p>

      <PhotosSection />
      <StyleSection />
      {isNative && <BiometricSection />}

      <Section title="Servidor">
        {isNative ? (
          <ServerSettings />
        ) : (
          <p className="text-sm text-stone">Conectado a {getServerUrl() || window.location.origin}.</p>
        )}
        {meta && (
          <p className="mt-3 text-sm text-stone">
            ModaNet {meta.version}.{' '}
            {meta.ai.usesRealAi ? 'IA conectada.' : 'Sin IA: las prendas y los outfits usan reglas básicas.'}
          </p>
        )}
      </Section>

      <AccountSection />
    </div>
  );
}

function PhotosSection() {
  const { data: photos, isLoading } = usePhotos();
  const upload = useUploadPhotos();
  const setPrimary = useSetPrimaryPhoto();
  const remove = useDeletePhoto();
  const toast = useToast();

  return (
    <Section
      title="Tus fotos"
      hint="La IA usa tu foto principal para elegir colores y cortes que te favorezcan. Sólo tú puedes verlas."
    >
      <div className="mb-4 flex flex-wrap gap-2">
        <PhotoPicker
          facing="user"
          cameraLabel="Hacerme una foto"
          busy={upload.isPending}
          onFiles={(files) => upload.mutate(files, { onSuccess: () => toast('Foto añadida') })}
        />
      </div>
      {upload.isError && <ErrorNote>{errorMessage(upload.error)}</ErrorNote>}
      {isLoading && <Spinner />}
      {photos && photos.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((p) => (
            <figure key={p.id} className="relative">
              <img
                src={mediaUrl(p.thumbUrl)}
                alt={p.isPrimary ? 'Tu foto principal' : 'Foto tuya'}
                className={cx('aspect-[3/4] w-full rounded-xl object-cover', p.isPrimary && 'ring-3 ring-tape ring-offset-2 ring-offset-chalk')}
              />
              <figcaption className="mt-1.5 flex items-center justify-between">
                {p.isPrimary ? (
                  <span className="text-xs font-semibold">Principal</span>
                ) : (
                  <button className="flex items-center gap-1 text-xs text-stone hover:text-denim" onClick={() => setPrimary.mutate(p.id)}>
                    <Star className="size-3.5" aria-hidden /> Hacer principal
                  </button>
                )}
                <button
                  aria-label="Eliminar foto"
                  className="grid size-8 place-items-center rounded-full text-stone hover:text-selvedge"
                  onClick={() => confirm('¿Eliminar esta foto?') && remove.mutate(p.id)}
                >
                  <Trash2 className="size-4" />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Section>
  );
}

function StyleSection() {
  const { user } = useAuth();
  const update = useUpdateProfile();
  const toast = useToast();
  const [name, setName] = useState(user!.name);
  const [styles, setStyles] = useState<Style[]>(user!.profile.preferredStyles ?? []);
  const [styleNotes, setStyleNotes] = useState(user!.profile.styleNotes ?? '');
  const [fitNotes, setFitNotes] = useState(user!.profile.fitNotes ?? '');

  useEffect(() => setName(user!.name), [user]);

  const save = () =>
    update.mutate(
      { name: name.trim() || user!.name, profile: { preferredStyles: styles, styleNotes, fitNotes } },
      { onSuccess: () => toast('Perfil guardado') },
    );

  return (
    <Section title="Tu estilo" hint="Lo tiene en cuenta el estilista en cada outfit.">
      <div className="space-y-5">
        <label className="block max-w-sm">
          <span className="label">Nombre</span>
          <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <span className="label">Estilos que te gustan</span>
          <ChipGroup name="Estilos que te gustan" multiple options={STYLES} labels={STYLE_LABELS} value={styles} onChange={setStyles} />
        </div>
        <label className="block">
          <span className="label">Cómo te gusta vestir</span>
          <textarea
            className="field min-h-20"
            maxLength={500}
            placeholder="Prefiero tonos tierra, nada de estampados grandes, siempre zapatillas si se puede…"
            value={styleNotes}
            onChange={(e) => setStyleNotes(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="label">Tallas y ajuste</span>
          <textarea
            className="field min-h-16"
            maxLength={300}
            placeholder="Me gustan los pantalones rectos, no muy ajustados…"
            value={fitNotes}
            onChange={(e) => setFitNotes(e.target.value)}
          />
        </label>
        {update.isError && <ErrorNote>{errorMessage(update.error)}</ErrorNote>}
        <Button variant="solid" onClick={save} loading={update.isPending}>
          Guardar perfil
        </Button>
      </div>
    </Section>
  );
}

function AccountSection() {
  const { logout, user } = useAuth();
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [delPw, setDelPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'pw' | 'delete' | null>(null);

  const changePassword = async () => {
    setError('');
    const parsed = changePasswordSchema.safeParse(pw);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Revisa los datos');
    setBusy('pw');
    try {
      await request('/api/me/password', { method: 'POST', body: parsed.data });
      if (user && (await hasBiometricLogin())) await enableBiometricLogin(user.email, parsed.data.newPassword);
      setPw({ currentPassword: '', newPassword: '' });
      toast('Contraseña cambiada');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    setError('');
    if (!confirm('Se borrarán tu cuenta, tus prendas, tus fotos y tus outfits. No se puede deshacer. ¿Continuar?')) return;
    setBusy('delete');
    try {
      await request('/api/me', { method: 'DELETE', body: { password: delPw } });
      await disableBiometricLogin();
      await logout();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  return (
    <Section title="Cuenta">
      <ErrorNote>{error}</ErrorNote>
      <details className="mt-3 rounded-xl border border-line bg-paper px-4 py-3">
        <summary className="cursor-pointer font-medium">Cambiar contraseña</summary>
        <div className="mt-4 space-y-3">
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            placeholder="Contraseña actual"
            aria-label="Contraseña actual"
            value={pw.currentPassword}
            onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
          />
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            placeholder="Contraseña nueva (mínimo 8)"
            aria-label="Contraseña nueva"
            value={pw.newPassword}
            onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
          />
          <Button variant="solid" size="sm" onClick={changePassword} loading={busy === 'pw'}>
            Cambiar contraseña
          </Button>
        </div>
      </details>
      <details className="mt-3 rounded-xl border border-line bg-paper px-4 py-3">
        <summary className="cursor-pointer font-medium text-selvedge">Eliminar cuenta</summary>
        <div className="mt-4 space-y-3">
          <p className="text-sm text-stone">Borra tu cuenta y todas tus fotos del servidor.</p>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            placeholder="Tu contraseña"
            aria-label="Contraseña para confirmar"
            value={delPw}
            onChange={(e) => setDelPw(e.target.value)}
          />
          <Button variant="danger" size="sm" onClick={deleteAccount} loading={busy === 'delete'} disabled={!delPw}>
            Eliminar mi cuenta
          </Button>
        </div>
      </details>
    </Section>
  );
}

function BiometricSection() {
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<{ available: boolean; saved: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([biometricAvailable(), hasBiometricLogin()]).then(([available, saved]) => setState({ available, saved }));
  }, []);

  if (!state) return null;

  const activate = async () => {
    if (!user) return;
    setBusy(true);
    setError('');
    try {
      // Se comprueba la contraseña antes de guardarla.
      const check = await request<{ refreshToken: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: user.email, password },
        auth: false,
      });
      void request('/api/auth/logout', { method: 'POST', body: { refreshToken: check.refreshToken }, auth: false }).catch(() => {});
      await enableBiometricLogin(user.email, password);
      setPassword('');
      setState({ ...state, saved: true });
      toast(`${biometricName() === 'huella' ? 'Huella activada' : `${biometricName()} activado`}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async () => {
    await disableBiometricLogin();
    setState({ ...state, saved: false });
    toast(`${biometricName() === 'huella' ? 'Huella desactivada' : `${biometricName()} desactivado`}`);
  };

  return (
    <Section
      title={`Entrar con ${biometricName()}`}
      hint={`Tu email y tu contraseña se guardan cifrados en este móvil y sólo se abren con ${biometricName() === 'huella' ? 'tu huella' : biometricName()}.`}
    >
      {!state.available ? (
        <p className="text-sm text-stone">
          Este móvil no tiene {biometricName()} configurado. Actívalo en los ajustes de {Capacitor.getPlatform() === 'ios' ? 'iOS' : 'Android'}.
        </p>
      ) : state.saved ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-[15px]">
            <Fingerprint className="size-5" aria-hidden /> Activada en este móvil
          </span>
          <Button variant="danger" size="sm" onClick={deactivate}>
            Desactivar
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-56 flex-1">
            <span className="label">Tu contraseña</span>
            <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <Button variant="solid" icon={<Fingerprint className="size-5" aria-hidden />} onClick={activate} loading={busy} disabled={!password}>
            Activar {biometricName()}
          </Button>
          {error && (
            <div className="w-full">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
