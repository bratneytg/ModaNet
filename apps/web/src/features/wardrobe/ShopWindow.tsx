import type { GarmentDTO } from '@modanet/shared';
import { Link } from 'react-router';
import { cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { mediaUrl } from '../../lib/api';

/**
 * El interior de la tienda: pared iluminada por focos, una barra cromada con tus prendas
 * colgadas en perchas de madera y el calzado sobre el suelo de tarima.
 * Es lo que se ve a través de la puerta en el acceso y la cabecera del armario,
 * así que al entrar la transición es continua.
 */

const RAIL_SLOTS = 6; // en el móvil se ven 4
const FLOOR_SLOTS = 3;

function Hanger() {
  return (
    <svg viewBox="0 0 46 26" className="mx-auto -mb-1 block w-11" aria-hidden>
      <path d="M23 2a4 4 0 1 1 4 4c-2 0-4 1-4 4" fill="none" stroke="#8c8c8c" strokeWidth="2" />
      <path d="M23 10L4 22h38z" fill="none" stroke="#6b5136" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function Photo({ g, interactive, className }: { g: GarmentDTO; interactive: boolean; className?: string }) {
  const img = (
    <img
      src={mediaUrl(g.thumbUrl)}
      alt={interactive ? '' : g.name}
      loading="lazy"
      className={cx('block size-full rounded-[3px] object-cover', className)}
    />
  );
  const frame = 'block rounded-md bg-paper p-1 shadow-[0_10px_16px_-8px_rgba(60,40,20,.55)]';
  return interactive ? (
    <Link to={`/wardrobe/${g.id}`} className={cx(frame, 'transition-transform hover:-translate-y-0.5')} aria-label={g.name}>
      {img}
    </Link>
  ) : (
    <span className={frame}>{img}</span>
  );
}

export function ShopWindow({
  garments,
  interactive = true,
  full = false,
  className,
  children,
}: {
  garments: GarmentDTO[];
  interactive?: boolean;
  /** Pantalla completa (detrás de la puerta del acceso): barra más baja y prendas más grandes. */
  full?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const hanging = garments.filter((g) => g.category !== 'footwear').slice(0, RAIL_SLOTS);
  const floor = garments.filter((g) => g.category === 'footwear').slice(0, FLOOR_SLOTS);
  const extra = garments.length - hanging.length - floor.length;
  const railTop = full ? '30%' : '17%';
  const slots = Array.from({ length: Math.max(4, hanging.length) }, (_, i) => hanging[i]);

  return (
    <div className={cx('relative isolate overflow-hidden', className)}>
      <div className="shop-wall absolute inset-0" aria-hidden />
      <div className="shop-grain absolute inset-0" aria-hidden />
      {/* Carril de focos */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-[#1c1916]" aria-hidden />
      {[18, 50, 82].map((x) => (
        <div
          key={x}
          className="absolute top-0 h-3.5 w-[18px] -translate-x-1/2 rounded-b-md bg-gradient-to-b from-[#2a2622] to-[#0f0d0b]"
          style={{ left: `${x}%` }}
          aria-hidden
        />
      ))}

      {/* Suelo y rodapié */}
      <div className="shop-floor absolute inset-x-0 bottom-0 h-[24%]" aria-hidden />
      <div className="absolute inset-x-0 bottom-[24%] h-2.5 bg-gradient-to-b from-[#f4efe7] to-[#dcd4c7] shadow-[0_2px_3px_rgba(0,0,0,.2)]" aria-hidden />

      {/* Barra cromada con sus soportes */}
      <div style={{ height: railTop }} className="absolute left-[9%] top-0 w-1 bg-gradient-to-r from-[#8a8a8a] via-[#e8e8e8] to-[#8a8a8a]" aria-hidden />
      <div style={{ height: railTop }} className="absolute right-[9%] top-0 w-1 bg-gradient-to-r from-[#8a8a8a] via-[#e8e8e8] to-[#8a8a8a]" aria-hidden />
      <div style={{ top: railTop }} className="shop-chrome absolute inset-x-[6%] h-[7px] rounded shadow-[0_3px_5px_rgba(0,0,0,.2)]" aria-hidden />

      <ul style={{ top: `calc(${railTop} - 14px)` }} className="absolute inset-x-[8%] flex justify-center gap-[3%]" aria-label={t('wardrobe.hanging')}>
        {slots.map((g, i) => {
          const dur = 3.4 + ((i * 7) % 5) * 0.35;
          const delay = -((i * 13) % 10) * 0.31;
          return (
            <li
              key={g?.id ?? `empty-${i}`}
              className={cx('w-[22%] origin-top', full ? 'max-w-36' : 'max-w-28', i >= 4 && 'max-sm:hidden')}
              style={{ animation: `hang-in 600ms cubic-bezier(.2,.8,.3,1.1) ${i * 80}ms both` }}
            >
              <div className="origin-top" style={{ animation: `sway ${dur}s ease-in-out ${delay}s infinite` }}>
                <Hanger />
                {g ? (
                  <div className="aspect-[3/4]">
                    <Photo g={g} interactive={interactive} />
                  </div>
                ) : (
                  <div className="aspect-[3/4]" aria-hidden />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Calzado sobre el suelo */}
      {floor.length > 0 && (
        <ul className="absolute inset-x-0 bottom-[7%] flex justify-center gap-4" aria-label={t('wardrobe.shoes_row')}>
          {floor.map((g, i) => (
            <li key={g.id} className="w-[17%] max-w-24" style={{ animation: `drop-in 500ms ease-out ${300 + i * 90}ms both` }}>
              <div className="aspect-square">
                <Photo g={g} interactive={interactive} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {extra > 0 && (
        <span style={{ top: `calc(${railTop} + 16px)` }} className="absolute right-3 rounded-full bg-denim px-2.5 py-1 text-xs font-bold text-tape shadow">
          +{extra}
        </span>
      )}

      {children}
    </div>
  );
}
