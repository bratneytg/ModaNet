import { GENDERS, LANGS, LANG_NAMES, STYLES, changePasswordSchema, type Gender, type Style } from '@modanet/shared';
import { Fingerprint, LogOut, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PhotoPicker } from '../../components/PhotoPicker';
import { useToast } from '../../components/Toast';
import { Button, ChipGroup, ErrorNote, PageHeader, Section, Spinner, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { validationMessage } from '../../i18n/validation';
import { errorMessage, getServerUrl, mediaUrl, request } from '../../lib/api';
import {
  biometricAvailable,
  biometricName,
  biometricYour,
  disableBiometricLogin,
  enableBiometricLogin,
  hasBiometricLogin,
} from '../../lib/biometric';
import { Capacitor } from '@capacitor/core';
import { isNative } from '../../lib/platform';
import { useAuth } from '../auth/AuthProvider';
import { ServerSettings } from '../auth/ServerSettings';
import { useMeta } from '../wardrobe/api';
import { useDeletePhoto, usePhotos, useSetPrimaryPhoto, useUpdateProfile, useUploadPhotos } from './api';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const { data: meta } = useMeta();
  if (!user) return null;
  return (
    <div className="max-w-2xl pb-10">
      <PageHeader title={user.name}>
        <Button variant="ghost" size="sm" icon={<LogOut className="size-4" aria-hidden />} onClick={logout}>
          {t('profile.logout')}
        </Button>
      </PageHeader>
      <p className="-mt-3 mb-8 text-stone">{user.email}</p>

      <PhotosSection />
      <StyleSection />
      <AboutSection />
      <LanguageSection />
      {isNative && <BiometricSection />}

      <Section title={t('server.title')}>
        {isNative ? (
          <ServerSettings />
        ) : (
          <p className="text-sm text-stone">{t('server.connected_to', { url: getServerUrl() || window.location.origin })}</p>
        )}
        {meta && (
          <p className="mt-3 text-sm text-stone">{t('profile.version', { version: meta.version })}</p>
        )}
      </Section>

      <AccountSection />
    </div>
  );
}

function PhotosSection() {
  const { t } = useI18n();
  const { data: photos, isLoading } = usePhotos();
  const upload = useUploadPhotos();
  const setPrimary = useSetPrimaryPhoto();
  const remove = useDeletePhoto();
  const toast = useToast();

  return (
    <Section
      title={t('profile.photos')}
      hint={t('profile.photos_hint')}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        <PhotoPicker
          facing="user"
          cameraLabel={t('profile.take_photo')}
          busy={upload.isPending}
          onFiles={(files) => upload.mutate(files, { onSuccess: () => toast(t('profile.photo_added')) })}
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
                alt={p.isPrimary ? t('profile.photo_primary_alt') : t('profile.photo_alt')}
                className={cx('aspect-[3/4] w-full rounded-xl object-cover', p.isPrimary && 'ring-3 ring-tape ring-offset-2 ring-offset-chalk')}
              />
              <figcaption className="mt-1.5 flex items-center justify-between">
                {p.isPrimary ? (
                  <span className="text-xs font-semibold">{t('profile.primary')}</span>
                ) : (
                  <button className="flex items-center gap-1 text-xs text-stone hover:text-denim" onClick={() => setPrimary.mutate(p.id)}>
                    <Star className="size-3.5" aria-hidden /> {t('profile.make_primary')}
                  </button>
                )}
                <button
                  aria-label={t('profile.delete_photo')}
                  className="grid size-8 place-items-center rounded-full text-stone hover:text-selvedge"
                  onClick={() => confirm(t('profile.confirm_delete_photo')) && remove.mutate(p.id)}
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
  const { t, labels } = useI18n();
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
      { onSuccess: () => toast(t('profile.saved')) },
    );

  return (
    <Section title={t('profile.style')} hint={t('profile.style_hint')}>
      <div className="space-y-5">
        <label className="block max-w-sm">
          <span className="label">{t('profile.name')}</span>
          <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <span className="label">{t('profile.liked_styles')}</span>
          <ChipGroup name={t('profile.liked_styles')} multiple options={STYLES} labels={labels.style} value={styles} onChange={setStyles} />
        </div>
        <label className="block">
          <span className="label">{t('profile.how_dress')}</span>
          <textarea
            className="field min-h-20"
            maxLength={500}
            placeholder={t('profile.how_dress_placeholder')}
            value={styleNotes}
            onChange={(e) => setStyleNotes(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="label">{t('profile.fit')}</span>
          <textarea
            className="field min-h-16"
            maxLength={300}
            placeholder={t('profile.fit_placeholder')}
            value={fitNotes}
            onChange={(e) => setFitNotes(e.target.value)}
          />
        </label>
        {update.isError && <ErrorNote>{errorMessage(update.error)}</ErrorNote>}
        <Button variant="solid" onClick={save} loading={update.isPending}>
          {t('profile.save')}
        </Button>
      </div>
    </Section>
  );
}

function AccountSection() {
  const { t } = useI18n();
  const { logout, user } = useAuth();
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [delPw, setDelPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'pw' | 'delete' | null>(null);

  const changePassword = async () => {
    setError('');
    const parsed = changePasswordSchema.safeParse(pw);
    if (!parsed.success) return setError(validationMessage(parsed.error.issues[0]?.message));
    setBusy('pw');
    try {
      await request('/api/me/password', { method: 'POST', body: parsed.data });
      if (user && (await hasBiometricLogin())) await enableBiometricLogin(user.email, parsed.data.newPassword);
      setPw({ currentPassword: '', newPassword: '' });
      toast(t('profile.password_changed'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    setError('');
    if (!confirm(t('profile.confirm_delete_account'))) return;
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
    <Section title={t('profile.account')}>
      <ErrorNote>{error}</ErrorNote>
      <details className="mt-3 rounded-xl border border-line bg-paper px-4 py-3">
        <summary className="cursor-pointer font-medium">{t('profile.change_password')}</summary>
        <div className="mt-4 space-y-3">
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            placeholder={t('profile.current_password')}
            aria-label={t('profile.current_password')}
            value={pw.currentPassword}
            onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
          />
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            placeholder={t('profile.new_password')}
            aria-label={t('profile.new_password_label')}
            value={pw.newPassword}
            onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
          />
          <Button variant="solid" size="sm" onClick={changePassword} loading={busy === 'pw'}>
            {t('profile.change_password')}
          </Button>
        </div>
      </details>
      <details className="mt-3 rounded-xl border border-line bg-paper px-4 py-3">
        <summary className="cursor-pointer font-medium text-selvedge">{t('profile.delete_account')}</summary>
        <div className="mt-4 space-y-3">
          <p className="text-sm text-stone">{t('profile.delete_account_note')}</p>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            placeholder={t('profile.your_password')}
            aria-label={t('profile.password_confirm')}
            value={delPw}
            onChange={(e) => setDelPw(e.target.value)}
          />
          <Button variant="danger" size="sm" onClick={deleteAccount} loading={busy === 'delete'} disabled={!delPw}>
            {t('profile.delete_account_button')}
          </Button>
        </div>
      </details>
    </Section>
  );
}

function BiometricSection() {
  const { t } = useI18n();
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
      toast(t('profile.bio_enabled_toast', { bio: biometricName() }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async () => {
    await disableBiometricLogin();
    setState({ ...state, saved: false });
    toast(t('profile.bio_disabled_toast', { bio: biometricName() }));
  };

  return (
    <Section
      title={t('profile.bio_title', { bio: biometricName() })}
      hint={t('profile.bio_hint', { bio_your: biometricYour() })}
    >
      {!state.available ? (
        <p className="text-sm text-stone">
          {t('profile.bio_unavailable', { bio: biometricName(), os: Capacitor.getPlatform() === 'ios' ? 'iOS' : 'Android' })}
        </p>
      ) : state.saved ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-[15px]">
            <Fingerprint className="size-5" aria-hidden /> {t('profile.bio_on')}
          </span>
          <Button variant="danger" size="sm" onClick={deactivate}>
            {t('profile.bio_off')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-56 flex-1">
            <span className="label">{t('profile.your_password')}</span>
            <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <Button variant="solid" icon={<Fingerprint className="size-5" aria-hidden />} onClick={activate} loading={busy} disabled={!password}>
            {t('profile.bio_enable', { bio: biometricName() })}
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

/** Idioma de la app: se aplica al momento y se recuerda en este dispositivo. */
function LanguageSection() {
  const { t, lang, setLang } = useI18n();
  return (
    <Section title={t('profile.language')} hint={t('profile.language_hint')}>
      <ChipGroup
        name={t('profile.language')}
        options={LANGS}
        labels={LANG_NAMES}
        value={[lang]}
        onChange={(next) => next[0] && setLang(next[0])}
      />
    </Section>
  );
}

/** Datos físicos y objetivos: solo se usan para los consejos de imagen y para ajustar los outfits. */
function AboutSection() {
  const { t, labels } = useI18n();
  const { user } = useAuth();
  const update = useUpdateProfile();
  const toast = useToast();
  const meta = useMeta();
  const p = user!.profile;
  const [height, setHeight] = useState(p.heightCm?.toString() ?? '');
  const [weight, setWeight] = useState(p.weightKg?.toString() ?? '');
  const [age, setAge] = useState(p.age?.toString() ?? '');
  const [gender, setGender] = useState<Gender[]>(p.gender ? [p.gender] : []);
  const [goals, setGoals] = useState(p.goals ?? '');
  const [autoTryOn, setAutoTryOn] = useState(p.autoTryOn !== false);

  const num = (v: string) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  };
  const save = () =>
    update.mutate(
      { profile: { heightCm: num(height), weightKg: num(weight), age: num(age), gender: gender[0] ?? null, goals, autoTryOn } },
      { onSuccess: () => toast(t('profile.saved')) },
    );

  return (
    <Section title={t('profile.about')} hint={t('profile.about_hint')}>
      <div className="space-y-5">
        <div className="grid max-w-md grid-cols-3 gap-3">
          {(
            [
              ['profile.height', height, setHeight, 'cm', 100, 230],
              ['profile.weight', weight, setWeight, 'kg', 30, 250],
              ['profile.age', age, setAge, '', 12, 110],
            ] as const
          ).map(([key, value, set, unit, min, max]) => (
            <label key={key} className="block">
              <span className="label">
                {t(key)}
                {unit && <span className="text-stone"> ({unit})</span>}
              </span>
              <input className="field" inputMode="numeric" type="number" min={min} max={max} value={value} onChange={(e) => set(e.target.value)} />
            </label>
          ))}
        </div>
        <div>
          <span className="label">{t('profile.gender')}</span>
          <ChipGroup name={t('profile.gender')} options={GENDERS} labels={labels.gender} value={gender} onChange={setGender} />
        </div>
        <label className="block">
          <span className="label">{t('profile.goals')}</span>
          <textarea
            className="field min-h-16"
            maxLength={300}
            placeholder={t('profile.goals_placeholder')}
            value={goals}
            onChange={(e) => setGoals(e.target.value)}
          />
        </label>
        {meta.data?.tryOn && (
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-4 accent-[#1e2b27]" checked={autoTryOn} onChange={(e) => setAutoTryOn(e.target.checked)} />
            <span>
              <span className="block font-medium">{t('profile.auto_tryon')}</span>
              <span className="block text-sm text-stone">{t('profile.auto_tryon_hint')}</span>
            </span>
          </label>
        )}
        {update.isError && <ErrorNote>{errorMessage(update.error)}</ErrorNote>}
        <Button variant="solid" onClick={save} loading={update.isPending}>
          {t('profile.save')}
        </Button>
      </div>
    </Section>
  );
}
