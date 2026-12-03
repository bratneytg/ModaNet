import { CATEGORY_LABELS, type GarmentDTO } from '@modanet/shared';
import { Heart, LoaderCircle, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { mediaUrl } from '../../lib/api';

export function GarmentTile({ garment, index = 0 }: { garment: GarmentDTO; index?: number }) {
  const busy = garment.aiStatus === 'pending' || garment.aiStatus === 'processing';
  return (
    <Link
      to={`/wardrobe/${garment.id}`}
      className="group block rounded-xl focus-visible:outline-offset-4"
      style={{ animation: `tile-in 420ms cubic-bezier(.2,.8,.3,1) ${Math.min(index, 16) * 45}ms both` }}
      aria-label={`${garment.name}, ${CATEGORY_LABELS[garment.category]}`}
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
            Analizando
          </div>
        )}
        {garment.aiStatus === 'failed' && (
          <TriangleAlert className="absolute right-2 top-2 size-5 text-selvedge" aria-label="El análisis falló" />
        )}
        {garment.favorite && (
          <Heart className="absolute bottom-2 right-2 size-5 fill-selvedge text-selvedge" aria-label="Favorita" />
        )}
      </div>
      <p className="mt-2 truncate text-[15px] font-medium">{busy ? 'Prenda nueva' : garment.name}</p>
      <p className="truncate text-sm text-stone">
        {garment.category === 'other' && !busy ? 'Sin categoría' : (garment.subcategory ?? CATEGORY_LABELS[garment.category])}
      </p>
    </Link>
  );
}
