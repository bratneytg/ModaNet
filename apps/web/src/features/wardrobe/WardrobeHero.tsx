import {
  CATEGORY_LABELS,
  COLOR_LABELS,
  COLORS,
  type ColorName,
  type GarmentCategory,
  type GarmentDTO,
} from '@modanet/shared';
import { Check, Heart } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../../components/ui';

/**
 * Cabecera del armario: una barra de armario sobre tela vaquera donde se cuelgan
 * tus prendas (con su color real). Cambia según cuántas tengas:
 * vacío → perchas solas balanceándose · pocas → primeras prendas y qué falta para un outfit ·
 * medio → meta siguiente y reparto por categorías · muchas → barra llena y estadísticas.
 */

type Level = 'empty' | 'few' | 'medium' | 'many';

export function levelFor(count: number): Level {
  if (count === 0) return 'empty';
  if (count <= 5) return 'few';
  if (count <= 20) return 'medium';
  return 'many';
}

const SLOTS: Record<Level, number> = { empty: 5, few: 6, medium: 10, many: 14 };
const MILESTONES = [5, 20, 50, 100, 200];

const TWILL: CSSProperties = {
  backgroundColor: 'var(--color-denim)',
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(255,255,255,0.045) 0 2px, transparent 2px 7px), radial-gradient(120% 90% at 20% 0%, rgba(255,255,255,0.1), transparent 60%)',
};

// Siluetas colgadas de la percha (origen = gancho). Medidas en unidades del SVG.
const SHAPES: Partial<Record<GarmentCategory, string>> = {
  top: 'M-16 16 L-25 25 L-19 32 L-14 27 V56 H14 V27 L19 32 L25 25 L16 16 Q0 23 -16 16 Z',
  outerwear: 'M-16 16 L-26 28 L-23 64 L-15 64 V76 H15 V64 L23 64 L26 28 L16 16 L0 30 Z',
  one_piece: 'M-10 16 L-12 31 L-23 78 H23 L12 31 L10 16 Q0 22 -10 16 Z',
  bottom: 'M-14 16 H14 L16 74 H4 L0 36 L-4 74 H-16 Z',
};
const BAG = 'M-13 34 H13 L15 56 H-15 Z';
const SHOE = 'M0 0 V-9 H9 L13 -4 L25 -1 Q29 0 29 4 H0 Z';

const fillFor = (g: GarmentDTO) => {
  const c = g.colors[0] as ColorName | undefined;
  if (!c) return '#c8ccd9';
  return c === 'multicolor' ? 'url(#rail-multi)' : COLORS[c];
};

export function Rail({ garments, level }: { garments: GarmentDTO[]; level: Level }) {
  const hanging = garments.filter((g) => g.category !== 'footwear');
  const shoes = garments.filter((g) => g.category === 'footwear').slice(0, 4);
  const slots = SLOTS[level];
  const shown = hanging.slice(0, slots);
  const extra = hanging.length - shown.length;
  const step = 292 / (slots - 1);
  const xs = Array.from({ length: slots }, (_, i) => 34 + i * step);

  return (
    <svg viewBox="0 0 360 172" className="block w-full" role="img" aria-label={`Barra del armario con ${garments.length} prendas`}>
      <defs>
        <linearGradient id="rail-multi" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#cf3a35" />
          <stop offset="0.5" stopColor="#f0cd3c" />
          <stop offset="1" stopColor="#3a6fd8" />
        </linearGradient>
      </defs>

      {/* Barra y soportes */}
      <rect x="8" y="20" width="344" height="5" rx="2.5" fill="#d9dce8" />
      <rect x="8" y="10" width="5" height="16" rx="2" fill="#d9dce8" />
      <rect x="347" y="10" width="5" height="16" rx="2" fill="#d9dce8" />

      {xs.map((x, i) => {
        const g = shown[i];
        const dur = 3.2 + ((i * 7) % 5) * 0.35;
        const delay = -((i * 13) % 10) * 0.31;
        return (
          <g key={g?.id ?? `empty-${i}`} style={{ animation: `hang-in 600ms cubic-bezier(.2,.8,.3,1.1) ${i * 70}ms both` }}>
            <g transform={`translate(${x} 22)`}>
              <g style={{ transformOrigin: '0px 0px', animation: `sway ${dur}s ease-in-out ${delay}s infinite` }}>
                <path d="M0 6 V2 C0 -6 7 -6 7 -1" fill="none" stroke="#e9ebf2" strokeWidth="1.6" strokeLinecap="round" />
                {g ? (
                  <>
                    {g.category in SHAPES ? (
                      <path d={SHAPES[g.category]} fill={fillFor(g)} stroke="rgba(10,16,40,.35)" strokeWidth="0.8" />
                    ) : g.category === 'other' ? (
                      <path d={SHAPES.top} fill={fillFor(g)} stroke="rgba(10,16,40,.35)" strokeWidth="0.8" />
                    ) : (
                      <>
                        <path d="M-7 34 Q0 16 7 34" fill="none" stroke={fillFor(g)} strokeWidth="2.4" />
                        <path d={BAG} fill={fillFor(g)} stroke="rgba(10,16,40,.35)" strokeWidth="0.8" />
                      </>
                    )}
                    {g.favorite && <circle cx="9" cy="24" r="3" fill="var(--color-selvedge)" />}
                  </>
                ) : (
                  <path
                    d="M0 6 L-16 16 H16 Z"
                    fill="none"
                    stroke="#e9ebf2"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                    style={level === 'empty' ? { animation: 'breathe 2.6s ease-in-out infinite' } : undefined}
                  />
                )}
                {g && <path d="M0 6 L-16 16 H16 Z" fill="none" stroke="#e9ebf2" strokeWidth="1.6" strokeLinejoin="round" />}
              </g>
            </g>
          </g>
        );
      })}

      {level === 'empty' && (
        // Prenda fantasma en la percha del centro: "aquí irá tu ropa".
        <g transform={`translate(${xs.at(2) ?? 180} 22)`} style={{ animation: 'breathe 2.6s ease-in-out infinite' }}>
          <path d={SHAPES.top} fill="none" stroke="#e9ebf2" strokeWidth="1.4" strokeDasharray="4 4" />
          <text x="0" y="98" textAnchor="middle" fontSize="11" fill="#e9ebf2">
            tu primera prenda
          </text>
        </g>
      )}

      {extra > 0 && (
        <g style={{ animation: `pop 400ms ease-out ${slots * 70 + 200}ms both`, transformOrigin: '338px 40px' }}>
          <rect x="316" y="32" width="40" height="20" rx="10" fill="var(--color-tape)" />
          <text x="336" y="46" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-denim)">
            +{extra}
          </text>
        </g>
      )}

      {/* Suelo con el calzado */}
      <line x1="8" y1="158" x2="352" y2="158" stroke="rgba(255,255,255,.18)" />
      {shoes.map((g, i) => (
        <g key={g.id} style={{ animation: `drop-in 500ms ease-out ${300 + i * 90}ms both` }}>
          <g transform={`translate(${44 + i * 58} 157)`}>
            <path d={SHOE} fill={fillFor(g)} stroke="rgba(10,16,40,.35)" strokeWidth="0.8" />
            <path d={SHOE} transform="translate(22 0)" fill={fillFor(g)} stroke="rgba(10,16,40,.35)" strokeWidth="0.8" />
          </g>
        </g>
      ))}
    </svg>
  );
}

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
      <div style={TWILL} className="px-3 pt-3 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <Rail garments={garments} level={level} />
        </div>
      </div>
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
