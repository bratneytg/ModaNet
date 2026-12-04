import type { GarmentDTO } from '@modanet/shared';
import { Heart, LoaderCircle, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { useI18n } from '../../i18n';
import { mediaUrl } from '../../lib/api';

export function GarmentTile({ garment, index = 0 }: { garment: GarmentDTO; index?: number }) {
  const { t, labels } = useI18n();
  const busy = garment.aiStatus === 'pending' || garment.aiStatus === 'processing';
  return (
    <Link
      to={`/wardrobe/${garment.id}`}
      className="group block rounded-xl focus-visible:outline-offset-4"
      style={{ animation: `tile-in 420ms cubic-bezier(.2,.8,.3,1) ${Math.min(index, 16) * 45}ms both` }}
      aria-label={`${garment.name}, ${labels.category[garment.category]}`}
    >
      <div className="relative aspect-square overflow-hidden rounded-xl border border-line bg-paper transition-[transform,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_10px_20px_-12px_rgba(36,48,94,.45)]">
        <img
          src={mediaUrl(garment.thumbUrl)}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-denim/55 text-sm font-medium text-chalk">
            <LoaderCircle className="size-6 animate-spin" aria-hidden />
            {t('garment.looking')}
          </div>
        )}
        {garment.aiStatus === 'failed' && (
          <TriangleAlert className="absolute right-2 top-2 size-5 text-selvedge" aria-label={t('garment.look_failed')} />
        )}
        {garment.favorite && (
          <Heart className="absolute bottom-2 right-2 size-5 fill-selvedge text-selvedge" aria-label={t('garment.favorite')} />
        )}
      </div>
      <p className="mt-2 truncate text-[15px] font-medium">{busy ? t('garment.new') : garment.name}</p>
      <p className="truncate text-sm text-stone">
        {garment.category === 'other' && !busy ? t('wardrobe.no_category') : (garment.subcategory ?? labels.category[garment.category])}
      </p>
    </Link>
  );
}
