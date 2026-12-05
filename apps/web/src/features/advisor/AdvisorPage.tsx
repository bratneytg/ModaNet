import { COLORS, type AdviceItem, type AppearanceProfile } from '@modanet/shared';
import { Camera, RefreshCw, Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { useToast } from '../../components/Toast';
import { Button, ErrorNote, Notice, PageHeader, Spinner } from '../../components/ui';
import { useI18n } from '../../i18n';
import { errorMessage } from '../../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useAdvisor, useRefreshAppearance, useRequestAdvice } from './api';

/** El modelo describe el color en inglés ("dark brown"): se traduce lo habitual para no mezclar idiomas. */
const WORDS: Record<string, { es: string; it: string }> = {
  black: { es: 'negro', it: 'nero' },
  brown: { es: 'castaño', it: 'castano' },
  blonde: { es: 'rubio', it: 'biondo' },
  red: { es: 'pelirrojo', it: 'rosso' },
  auburn: { es: 'cobrizo', it: 'ramato' },
  grey: { es: 'canoso', it: 'grigio' },
  gray: { es: 'canoso', it: 'grigio' },
  white: { es: 'blanco', it: 'bianco' },
  dark: { es: 'oscuro', it: 'scuro' },
  light: { es: 'claro', it: 'chiaro' },
  medium: { es: 'medio', it: 'medio' },
  golden: { es: 'dorado', it: 'dorato' },
  green: { es: 'verdes', it: 'verdi' },
  blue: { es: 'azules', it: 'azzurri' },
  hazel: { es: 'avellana', it: 'nocciola' },
};
const colorWords = (text: string | null | undefined, lang: string) =>
  !text || lang === 'en'
    ? text
    : text
        .toLowerCase()
        .split(/\s+/)
        .map((w) => WORDS[w]?.[lang as 'es' | 'it'] ?? w)
        .join(' ');

export function AdvisorPage() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const { data, isLoading, error } = useAdvisor();
  const request = useRequestAdvice();
  const refresh = useRefreshAppearance();

  if (isLoading) return <Spinner label={t('common.loading')} />;
  if (error || !data) return <ErrorNote>{errorMessage(error)}</ErrorNote>;

  const { appearance, advice, available } = data;
  const p = user!.profile;
  const hasData = appearance.photoCount > 0 || !!(p.heightCm || p.weightKg || p.age || p.gender || p.goals);
  const working = advice.status === 'pending' || advice.status === 'processing';
  const ask = () => request.mutate(lang, { onError: (e) => toast(errorMessage(e)) });

  return (
    <>
      <PageHeader title={t('advice.title')} />
      <p className="-mt-2 mb-5 max-w-prose text-stone">{t('advice.intro')}</p>

      {!available && <Notice>{t('advice.no_ai')}</Notice>}

      {available && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Button
            variant="solid"
            icon={<Sparkles className="size-4" aria-hidden />}
            loading={request.isPending || working}
            disabled={!hasData}
            onClick={ask}
          >
            {advice.data ? t('advice.update') : t('advice.ask')}
          </Button>
          {advice.data && advice.stale && !working && <span className="text-sm text-selvedge">{t('advice.stale')}</span>}
          {!hasData && (
            <span className="text-sm text-stone">
              {t('advice.need_data')}{' '}
              <Link to="/profile" className="underline">
                {t('advice.go_profile')}
              </Link>
            </span>
          )}
        </div>
      )}

      {working && (
        <p className="mb-6 text-stone" role="status">
          {t('advice.working')}
        </p>
      )}
      {advice.status === 'failed' && !working && <ErrorNote>{t('advice.failed')}</ErrorNote>}

      <MyModel appearance={appearance} onRefresh={() => refresh.mutate()} refreshing={refresh.isPending} available={available} />

      {advice.data && (
        <div className="space-y-8">
          {advice.data.intro && <p className="max-w-prose text-lg leading-relaxed">{advice.data.intro}</p>}
          <ColorsBlock colors={advice.data.colors} />
          <ItemsBlock title={t('advice.clothing')} items={advice.data.clothing} />
          <ItemsBlock title={t('advice.hair')} items={advice.data.hair} />
          <ItemsBlock title={t('advice.grooming')} items={advice.data.grooming} />
          <ItemsBlock title={t('advice.wardrobe')} items={advice.data.wardrobe} />
          <p className="text-xs text-stone">{t('advice.footnote')}</p>
        </div>
      )}
    </>
  );
}

function MyModel({
  appearance,
  onRefresh,
  refreshing,
  available,
}: {
  appearance: { status: string; data: AppearanceProfile | null; stale: boolean; photoCount: number };
  onRefresh(): void;
  refreshing: boolean;
  available: boolean;
}) {
  const { t, labels, lang } = useI18n();
  if (!available) return null;

  if (!appearance.photoCount) {
    return (
      <div className="mb-8 flex items-center gap-3 rounded-xl border border-line bg-paper p-4 text-sm">
        <Camera className="size-5 shrink-0 text-stone" aria-hidden />
        <span>
          {t('advice.model_none')}{' '}
          <Link to="/profile" className="underline">
            {t('advice.go_profile')}
          </Link>
        </span>
      </div>
    );
  }

  const d = appearance.data;
  const facts: [string, string | null | undefined][] = d
    ? [
        [t('advice.f_skin'), [d.skinTone && labels.skinTone[d.skinTone], d.undertone && `${labels.undertone[d.undertone]}`].filter(Boolean).join(' · ') || null],
        [t('advice.f_hair'), [colorWords(d.hairColor, lang), d.hairType && labels.hairType[d.hairType], d.hairLength && labels.hairLength[d.hairLength]].filter(Boolean).join(', ') || null],
        [t('advice.f_face'), d.faceShape && labels.faceShape[d.faceShape]],
        [t('advice.f_build'), d.build && labels.build[d.build]],
      ]
    : [];

  return (
    <section className="mb-8 rounded-xl border border-line bg-paper p-4" aria-labelledby="my-model">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-model" className="text-base font-semibold">
          {t('advice.model_title')}
        </h2>
        <Button size="sm" icon={<RefreshCw className="size-4" aria-hidden />} loading={refreshing} onClick={onRefresh}>
          {t('advice.model_refresh')}
        </Button>
      </div>
      {appearance.status === 'pending' || appearance.status === 'processing' ? (
        <p className="mt-2 text-sm text-stone" role="status">
          {t('advice.model_working')}
        </p>
      ) : d ? (
        <>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="text-stone">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
          </dl>
          <p className="mt-3 text-xs text-stone">{t('advice.model_note')}</p>
          {appearance.stale && <p className="mt-1 text-xs text-selvedge">{t('advice.model_stale')}</p>}
        </>
      ) : (
        <p className="mt-2 text-sm text-stone">{appearance.status === 'failed' ? t('advice.model_failed') : t('advice.model_working')}</p>
      )}
    </section>
  );
}

function ColorsBlock({ colors }: { colors: { best: (keyof typeof COLORS)[]; avoid: (keyof typeof COLORS)[]; note: string } }) {
  const { t, labels } = useI18n();
  if (!colors.best.length && !colors.avoid.length) return null;
  const row = (title: string, list: (keyof typeof COLORS)[]) =>
    list.length > 0 && (
      <div>
        <h3 className="mb-2 text-sm font-medium text-stone">{title}</h3>
        <ul className="flex flex-wrap gap-2">
          {list.map((c) => (
            <li key={c} className="flex items-center gap-2 rounded-full border border-line bg-paper py-1 pl-1.5 pr-3 text-sm">
              <span className="size-5 rounded-full border border-denim/15" style={{ background: COLORS[c] }} aria-hidden />
              {labels.color[c]}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <section aria-labelledby="adv-colors">
      <h2 id="adv-colors" className="mb-3 text-xl font-semibold">
        {t('advice.colors')}
      </h2>
      <div className="space-y-4">
        {row(t('advice.colors_best'), colors.best)}
        {row(t('advice.colors_avoid'), colors.avoid)}
        {colors.note && <p className="max-w-prose text-[15px] leading-relaxed">{colors.note}</p>}
      </div>
    </section>
  );
}

function ItemsBlock({ title, items }: { title: string; items: AdviceItem[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.title} className="rounded-xl border border-line bg-paper p-4">
            <h3 className="font-semibold">{i.title}</h3>
            <p className="mt-1 text-[15px] leading-relaxed">{i.tip}</p>
            {i.why && <p className="mt-2 text-sm text-stone">{i.why}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
