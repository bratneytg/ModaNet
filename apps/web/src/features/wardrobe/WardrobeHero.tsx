import {
  COLORS,
  type ColorName,
  type GarmentCategory,
  type GarmentDTO,
} from '@modanet/shared';
import { Check, Heart } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { ShopWindow } from './ShopWindow';

/**
 * Cabecera del armario: el interior de la tienda (ShopWindow) con tus prendas colgadas
 * y, debajo, un resumen que cambia según cuántas tengas:
 * vacío → perchas solas balanceándose · pocas → qué falta para un outfit ·
 * medio → meta siguiente y reparto por categorías · muchas → estadísticas.
 */

type Level = 'empty' | 'few' | 'medium' | 'many';

export function levelFor(count: number): Level {
  if (count === 0) return 'empty';
  if (count <= 5) return 'few';
  if (count <= 20) return 'medium';
  return 'many';
}

const MILESTONES = [5, 20, 50, 100, 200];

/** Cinta métrica que se rellena hacia la siguiente meta de prendas. */
function Tape({ count }: { count: number }) {
  const { t } = useI18n();
  const next = MILESTONES.find((m) => m > count) ?? count;
  const prev = [...MILESTONES].reverse().find((m) => m <= count) ?? 0;
  const ratio = Math.min(1, (count - prev) / Math.max(1, next - prev));
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-semibold">{t('hero.next_goal', { n: next })}</span>
        <span className="text-stone">{t('hero.remaining', { n: next - count })}</span>
      </div>
      <div
        className="relative h-6 overflow-hidden rounded-md bg-tape"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, rgba(36,48,94,.55) 0 1px, transparent 1px 10%), repeating-linear-gradient(90deg, rgba(36,48,94,.3) 0 1px, transparent 1px 2%)',
          backgroundSize: '100% 45%, 100% 25%',
          backgroundRepeat: 'no-repeat',
        }}
        role="progressbar"
        aria-valuemin={prev}
        aria-valuemax={next}
        aria-valuenow={count}
      >
        <div
          className="absolute inset-y-0 left-0 origin-left bg-denim"
          style={{ width: `${ratio * 100}%`, animation: 'grow-x 900ms cubic-bezier(.2,.8,.2,1) 200ms both' }}
        />
        <div className="absolute inset-x-0 bottom-0 h-1 bg-selvedge/80" />
      </div>
    </div>
  );
}

function Checklist({ garments }: { garments: GarmentDTO[] }) {
  const { t } = useI18n();
  const has = (...cats: GarmentCategory[]) => garments.some((g) => cats.includes(g.category));
  const items: [string, boolean][] = [
    [t('hero.need_top'), has('top', 'one_piece')],
    [t('hero.need_bottom'), has('bottom', 'one_piece')],
    [t('hero.need_shoes'), has('footwear')],
  ];
  return (
    <ul className="space-y-2">
      {items.map(([label, ok], i) => (
        <li key={label} className="flex items-center gap-2.5 text-[15px]">
          <span
            className={cx(
              'grid size-6 shrink-0 place-items-center rounded-full border',
              ok ? 'border-denim bg-denim text-tape' : 'border-dashed border-stone/60',
            )}
            style={ok ? { animation: `pop 380ms ease-out ${250 + i * 120}ms both` } : undefined}
          >
            {ok && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
          </span>
          <span className={ok ? '' : 'text-stone'}>{label}</span>
        </li>
      ))}
    </ul>
  );
}

function CategoryBars({ garments }: { garments: GarmentDTO[] }) {
  const { t, labels } = useI18n();
  const counts = new Map<GarmentCategory, number>();
  garments.forEach((g) => counts.set(g.category, (counts.get(g.category) ?? 0) + 1));
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = rows[0]?.[1] ?? 1;
  return (
    <ul className="space-y-1.5">
      {rows.map(([cat, n], i) => (
        <li key={cat} className="grid grid-cols-[8.5rem_1fr_2rem] items-center gap-2 text-sm">
          <span className="truncate text-stone">{cat === 'other' ? t('wardrobe.no_category') : labels.category[cat]}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-chalk">
            <span
              className="block h-full origin-left rounded-full bg-denim"
              style={{ width: `${(n / max) * 100}%`, animation: `grow-x 700ms cubic-bezier(.2,.8,.2,1) ${200 + i * 90}ms both` }}
            />
          </span>
          <span className="text-right font-semibold tabular-nums">{n}</span>
        </li>
      ))}
    </ul>
  );
}

function Stat({ value, label, delay }: { value: ReactNode; label: string; delay: number }) {
  return (
    <div style={{ animation: `drop-in 500ms ease-out ${delay}ms both` }}>
      <div className="font-display text-3xl font-bold leading-none">{value}</div>
      <div className="mt-1 text-sm text-stone">{label}</div>
    </div>
  );
}

export function WardrobeHero({ garments, actions }: { garments: GarmentDTO[]; actions?: ReactNode }) {
  const { t, labels } = useI18n();
  const level = levelFor(garments.length);
  const n = garments.length;
  const favorites = garments.filter((g) => g.favorite).length;
  const colorCounts = new Map<ColorName, number>();
  garments.forEach((g) => g.colors[0] && colorCounts.set(g.colors[0], (colorCounts.get(g.colors[0]) ?? 0) + 1));
  const topColor = [...colorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const missingShoes = !garments.some((g) => g.category === 'footwear');
  const missingCoat = !garments.some((g) => g.category === 'outerwear');

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-line bg-paper" aria-label={t('wardrobe.summary')}>
      <ShopWindow garments={garments} className="h-72 sm:h-80" />
      <div className="selvedge" aria-hidden />

      <div className="p-5 sm:p-6">
        {level === 'empty' && (
          <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <h2 className="text-2xl font-bold">{t('hero.empty_title')}</h2>
              <p className="mt-1.5 max-w-md text-stone">{t('hero.empty_body')}</p>
              <ul className="mt-4 flex flex-wrap gap-2 text-sm">
                {[t('hero.tip_1'), t('hero.tip_2'), t('hero.tip_3')].map((tip, i) => (
                  <li
                    key={tip}
                    className="rounded-full bg-chalk px-3 py-1.5"
                    style={{ animation: `drop-in 450ms ease-out ${400 + i * 120}ms both` }}
                  >
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
        )}

        {level === 'few' && (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-2xl font-bold">{t('hero.few_title', { n })}</h2>
              <p className="mb-4 mt-1 text-stone">{t('hero.few_body')}</p>
              <Checklist garments={garments} />
            </div>
            <div className="sm:self-end">
              <Tape count={n} />
            </div>
          </div>
        )}

        {level === 'medium' && (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-2xl font-bold">{t('hero.medium_title')}</h2>
              <p className="mb-4 mt-1 text-stone">
                {t('hero.medium_count', { n })}{' '}
                {missingShoes ? t('hero.medium_shoes') : missingCoat ? t('hero.medium_coat') : t('hero.medium_more')}
              </p>
              <Tape count={n} />
            </div>
            <CategoryBars garments={garments} />
          </div>
        )}

        {level === 'many' && (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-2xl font-bold">{t('hero.many_title')}</h2>
              <p className="mt-1 text-stone">{t('hero.many_body')}</p>
              <div className="mt-5 grid grid-cols-3 gap-4">
                <Stat value={n} label={t('hero.stat_garments')} delay={250} />
                <Stat
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      {favorites}
                      <Heart className="size-5 fill-selvedge text-selvedge" aria-hidden />
                    </span>
                  }
                  label={t('hero.stat_favorites')}
                  delay={370}
                />
                <Stat
                  value={
                    topColor ? (
                      <span
                        className="inline-block size-8 rounded-full border border-denim/15 align-middle"
                        style={{ background: COLORS[topColor] }}
                        aria-label={labels.color[topColor]}
                      />
                    ) : (
                      '—'
                    )
                  }
                  label={topColor ? t('hero.stat_color_is', { color: labels.color[topColor].toLowerCase() }) : t('hero.stat_color')}
                  delay={490}
                />
              </div>
            </div>
            <CategoryBars garments={garments} />
          </div>
        )}
      </div>
    </section>
  );
}
