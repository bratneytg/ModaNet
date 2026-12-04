import type { OutfitItemDTO } from '@modanet/shared';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { cx } from '../../components/ui';
import { mediaUrl } from '../../lib/api';

/**
 * El outfit como un "flat lay": las prendas sobre una tela vaquera, colocadas según
 * dónde van en el cuerpo. Abrigo a un lado, arriba → abajo → calzado en el centro,
 * complementos al margen.
 */

const TILTS = [-2.2, 1.6, -1.2, 2.3, -1.7, 1.1, -0.8];

const TWILL: CSSProperties = {
  backgroundColor: 'var(--color-denim)',
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(255,255,255,0.045) 0 2px, transparent 2px 7px), radial-gradient(120% 90% at 30% 0%, rgba(255,255,255,0.08), transparent 60%)',
};

export function FlatLay({ items, animate = false }: { items: OutfitItemDTO[]; animate?: boolean }) {
  const coat = items.filter((i) => i.role === 'outerwear');
  const center = (['one_piece', 'top', 'bottom', 'footwear'] as const).flatMap((r) => items.filter((i) => i.role === r));
  const extras = items.filter((i) => i.role === 'accessory');

  let order = 0;
  const tile = (item: OutfitItemDTO, aspect: string) => {
    const n = order++;
    const style = {
      '--tilt': `${TILTS[n % TILTS.length]}deg`,
      '--tilt-from': `${TILTS[(n + 3) % TILTS.length]! * 3}deg`,
      animationDelay: animate ? `${n * 90}ms` : undefined,
    } as CSSProperties;
    const cls = cx(
      'block rounded-[5px] bg-paper p-1.5 [transform:rotate(var(--tilt))] shadow-[0_1px_1px_rgba(10,16,40,0.25),0_10px_18px_-10px_rgba(10,16,40,0.6)]',
      animate && 'animate-settle',
    );
    if (!item.garment) {
      return (
        <div key={`missing-${n}`} style={style} className={cls}>
          <div className={cx('grid place-items-center rounded-sm border border-dashed border-line px-2 text-center text-xs text-stone', aspect)}>
            Prenda eliminada
          </div>
        </div>
      );
    }
    return (
      <Link key={item.garment.id + n} to={`/wardrobe/${item.garment.id}`} style={style} className={cls} title={item.garment.name}>
        <img src={mediaUrl(item.garment.thumbUrl)} alt={item.garment.name} className={cx('w-full rounded-sm object-contain', aspect)} loading="lazy" />
      </Link>
    );
  };

  const centerAspect = (role: OutfitItemDTO['role']) =>
    role === 'one_piece' ? 'aspect-[3/4]' : role === 'footwear' ? 'aspect-[3/2]' : 'aspect-[5/4]';

  return (
    <div style={TWILL} className="flex items-center justify-center gap-3 px-4 py-6 sm:gap-4 sm:px-6">
      {coat.length > 0 && <div className="flex w-[28%] flex-col gap-3">{coat.map((i) => tile(i, 'aspect-[3/5]'))}</div>}
      <div className="flex w-[44%] max-w-64 flex-col gap-3">{center.map((i) => tile(i, centerAspect(i.role)))}</div>
      {extras.length > 0 && <div className="flex w-[20%] flex-col gap-3">{extras.map((i) => tile(i, 'aspect-square'))}</div>}
    </div>
  );
}
