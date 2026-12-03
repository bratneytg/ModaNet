import { CATEGORY_LABELS, GARMENT_CATEGORIES, type GarmentCategory } from '@modanet/shared';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PhotoPicker } from '../../components/PhotoPicker';
import { useToast } from '../../components/Toast';
import { ErrorNote, Notice, PageHeader, Spinner, cx } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useGarments, useMeta, useUploadGarments } from './api';
import { GarmentTile } from './GarmentTile';

type Filter = GarmentCategory | 'all' | 'favorites';

export function WardrobePage() {
  const { data: garments, isLoading, error } = useGarments();
  const { data: meta } = useMeta();
  const upload = useUploadGarments();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const c = new Map<GarmentCategory, number>();
    garments?.forEach((g) => c.set(g.category, (c.get(g.category) ?? 0) + 1));
    return c;
  }, [garments]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (garments ?? []).filter((g) => {
      if (filter === 'favorites' && !g.favorite) return false;
      if (filter !== 'all' && filter !== 'favorites' && g.category !== filter) return false;
      if (!q) return true;
      return [g.name, g.subcategory, g.brand, g.description].some((v) => v?.toLowerCase().includes(q));
    });
  }, [garments, filter, query]);

  const onFiles = (files: File[]) =>
    upload.mutate(files, {
      onSuccess: (r) => {
        const n = r.garments.length;
        toast(n === 1 ? 'Prenda añadida' : `${n} prendas añadidas`);
        if (r.rejected.length) toast(`No se pudieron leer: ${r.rejected.join(', ')}`);
      },
    });

  const uncategorized = counts.get('other') ?? 0;
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: `Todo${garments ? ` ${garments.length}` : ''}` },
    { key: 'favorites', label: 'Favoritas' },
    ...GARMENT_CATEGORIES.filter((c) => counts.get(c)).map((c) => ({ key: c, label: `${CATEGORY_LABELS[c]} ${counts.get(c)}` })),
  ];

  return (
    <>
      <PageHeader title="Tu armario">
        <PhotoPicker onFiles={onFiles} busy={upload.isPending} />
      </PageHeader>

      {upload.isError && <ErrorNote>{errorMessage(upload.error)}</ErrorNote>}
      {upload.isPending && <Spinner label="Subiendo fotos…" className="mb-4" />}

      {meta && !meta.ai.usesRealAi && uncategorized > 0 && (
        <div className="mb-5">
          <Notice>
            El servidor no tiene IA conectada: abre cada prenda y elige su categoría para que entre en los outfits.
          </Notice>
        </div>
      )}

      {isLoading && <Spinner />}
      {error && <ErrorNote>{errorMessage(error)}</ErrorNote>}

      {garments && garments.length === 0 && (
        <div className="mt-10 max-w-md">
          <h2 className="text-2xl font-bold">Empieza por tu ropa favorita</h2>
          <p className="mt-2 text-stone">
            Haz una foto a cada prenda sobre un fondo liso, o elige varias de la galería. La IA las reconoce y las ordena por ti.
          </p>
        </div>
      )}

      {garments && garments.length > 0 && (
        <>
          <div className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
            {filters.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                aria-pressed={filter === f.key}
                className={cx(
                  'h-9 shrink-0 rounded-full border px-3.5 text-sm',
                  filter === f.key ? 'border-denim bg-denim text-chalk' : 'border-line bg-paper',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <label className="relative mb-5 block max-w-sm">
            <span className="sr-only">Buscar en tu armario</span>
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone" aria-hidden />
            <input
              className="field py-2.5 pl-9"
              placeholder="Buscar: vaqueros, lino, Zara…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {visible.length === 0 ? (
            <p className="text-stone">Nada coincide con este filtro.</p>
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visible.map((g) => (
                <GarmentTile key={g.id} garment={g} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
