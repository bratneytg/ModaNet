import {
  CATEGORY_LABELS,
  COLOR_LABELS,
  COLORS,
  type ColorName,
  type GarmentCategory,
  type GarmentDTO,
} from '@modanet/shared';
import { Check, Heart } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../../components/ui';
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
  const next = MILESTONES.find((m) => m > count) ?? count;
  const prev = [...MILESTONES].reverse().find((m) => m <= count) ?? 0;
  const ratio = Math.min(1, (count - prev) / Math.max(1, next - prev));
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-semibold">Próxima meta: {next} prendas</span>
        <span className="text-stone">faltan {next - count}</span>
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
  const has = (...cats: GarmentCategory[]) => garments.some((g) => cats.includes(g.category));
  const items: [string, boolean][] = [
    ['Parte de arriba (o vestido)', has('top', 'one_piece')],
    ['Parte de abajo (o vestido)', has('bottom', 'one_piece')],
    ['Calzado', has('footwear')],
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
  const counts = new Map<GarmentCategory, number>();
  garments.forEach((g) => counts.set(g.category, (counts.get(g.category) ?? 0) + 1));
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = rows[0]?.[1] ?? 1;
  return (
    <ul className="space-y-1.5">
      {rows.map(([cat, n], i) => (
        <li key={cat} className="grid grid-cols-[8.5rem_1fr_2rem] items-center gap-2 text-sm">
          <span className="truncate text-stone">{cat === 'other' ? 'Sin categoría' : CATEGORY_LABELS[cat]}</span>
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
  const level = levelFor(garments.length);
  const n = garments.length;
  const favorites = garments.filter((g) => g.favorite).length;
  const colorCounts = new Map<ColorName, number>();
  garments.forEach((g) => g.colors[0] && colorCounts.set(g.colors[0], (colorCounts.get(g.colors[0]) ?? 0) + 1));
  const topColor = [...colorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const missingShoes = !garments.some((g) => g.category === 'footwear');
  const missingCoat = !garments.some((g) => g.category === 'outerwear');

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-line bg-paper" aria-label="Resumen del armario">
      <ShopWindow garments={garments} className="h-72 sm:h-80" />
      <div className="selvedge" aria-hidden />

      <div className="p-5 sm:p-6">
        {level === 'empty' && (
          <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <h2 className="text-2xl font-bold">Tu armario está vacío</h2>
              <p className="mt-1.5 max-w-md text-stone">
                Haz una foto a cada prenda y la IA la reconoce y la cuelga en esta barra.
              </p>
              <ul className="mt-4 flex flex-wrap gap-2 text-sm">
                {['Una prenda por foto', 'Fondo liso y buena luz', 'Incluye calzado y complementos'].map((t, i) => (
                  <li
                    key={t}
                    className="rounded-full bg-chalk px-3 py-1.5"
                    style={{ animation: `drop-in 450ms ease-out ${400 + i * 120}ms both` }}
                  >
                    {t}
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
              <h2 className="text-2xl font-bold">Buen comienzo: {n} {n === 1 ? 'prenda' : 'prendas'}</h2>
              <p className="mb-4 mt-1 text-stone">Para crear outfits completos necesitas al menos:</p>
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
              <h2 className="text-2xl font-bold">Tu armario va cogiendo forma</h2>
              <p className="mb-4 mt-1 text-stone">
                {n} prendas.{' '}
                {missingShoes
                  ? 'Añade calzado para que los outfits salgan completos.'
                  : missingCoat
                    ? 'Un abrigo o chaqueta te dará outfits para los días fríos.'
                    : 'Cuantas más prendas, más variados serán tus outfits.'}
              </p>
              <Tape count={n} />
            </div>
            <CategoryBars garments={garments} />
          </div>
        )}

        {level === 'many' && (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-2xl font-bold">Armario a tope</h2>
              <p className="mt-1 text-stone">Tienes de sobra para combinar. Pide outfits para cualquier plan.</p>
              <div className="mt-5 grid grid-cols-3 gap-4">
                <Stat value={n} label="prendas" delay={250} />
                <Stat
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      {favorites}
                      <Heart className="size-5 fill-selvedge text-selvedge" aria-hidden />
                    </span>
                  }
                  label="favoritas"
                  delay={370}
                />
                <Stat
                  value={
                    topColor ? (
                      <span
                        className="inline-block size-8 rounded-full border border-denim/15 align-middle"
                        style={{ background: COLORS[topColor] }}
                        aria-label={COLOR_LABELS[topColor]}
                      />
                    ) : (
                      '—'
                    )
                  }
                  label={topColor ? `más repetido: ${COLOR_LABELS[topColor].toLowerCase()}` : 'color más repetido'}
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
