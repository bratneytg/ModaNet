import {
  CATEGORY_LABELS,
  COLOR_LABELS,
  COLOR_NAMES,
  COLORS,
  GARMENT_CATEGORIES,
  OCCASION_LABELS,
  OCCASIONS,
  PATTERN_LABELS,
  PATTERNS,
  SEASON_LABELS,
  SEASONS,
  STYLE_LABELS,
  STYLES,
  type ColorName,
  type GarmentDTO,
  type GarmentUpdateInput,
} from '@modanet/shared';
import { ChevronLeft, Heart, RefreshCw, Scissors, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useToast } from '../../components/Toast';
import { Button, ChipGroup, ErrorNote, Section, Segmented, Spinner, cx } from '../../components/ui';
import { errorMessage, mediaUrl } from '../../lib/api';
import { useDeleteGarment, useGarment, useReanalyzeGarment, useUpdateGarment } from './api';

type Draft = Required<Omit<GarmentUpdateInput, 'favorite'>>;

const toDraft = (g: GarmentDTO): Draft => ({
  name: g.name,
  category: g.category,
  subcategory: g.subcategory,
  colors: g.colors,
  pattern: g.pattern,
  material: g.material,
  seasons: g.seasons,
  styles: g.styles,
  occasions: g.occasions,
  formality: g.formality,
  warmth: g.warmth,
  brand: g.brand,
  notes: g.notes,
});

export function GarmentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: garment, isLoading, error } = useGarment(id);
  const update = useUpdateGarment(id);
  const reanalyze = useReanalyzeGarment(id);
  const remove = useDeleteGarment();
  const [draft, setDraft] = useState<Draft | null>(null);

  const busy = garment?.aiStatus === 'pending' || garment?.aiStatus === 'processing';
  // Cuando la IA termina de analizar, el formulario se rellena con su ficha.
  useEffect(() => {
    if (garment && !busy) setDraft(toDraft(garment));
  }, [garment?.updatedAt, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Spinner className="pt-8" />;
  if (error || !garment) return <ErrorNote>{error ? errorMessage(error) : 'Prenda no encontrada'}</ErrorNote>;

  const dirty = draft && JSON.stringify(draft) !== JSON.stringify(toDraft(garment));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const text = (v: string) => (v.trim() ? v : null);

  const save = () =>
    draft &&
    update.mutate({ ...draft, name: draft.name.trim() || 'Prenda' }, { onSuccess: () => toast('Cambios guardados') });

  const del = () => {
    if (!confirm(`¿Eliminar «${garment.name}» del armario?`)) return;
    remove.mutate(garment.id, {
      onSuccess: () => {
        toast('Prenda eliminada');
        navigate('/wardrobe', { replace: true });
      },
    });
  };

  return (
    <div className="pb-28 pt-4 lg:pb-10">
      <Link to="/wardrobe" className="inline-flex items-center gap-1 text-sm text-stone hover:text-denim">
        <ChevronLeft className="size-4" aria-hidden /> Armario
      </Link>

      <div className="mt-3 grid gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-paper">
            <img src={mediaUrl(garment.imageUrl)} alt={garment.name} className="max-h-[60vh] w-full object-contain" />
            <button
              onClick={() => update.mutate({ favorite: !garment.favorite })}
              aria-pressed={garment.favorite}
              aria-label={garment.favorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
              className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-paper/90"
            >
              <Heart className={cx('size-5', garment.favorite ? 'fill-selvedge text-selvedge' : 'text-denim')} />
            </button>
          </div>
          {garment.description && <p className="mt-4 text-[15px] text-stone">{garment.description}</p>}
          {garment.aiStatus === 'failed' && (
            <div className="mt-3">
              <ErrorNote>No se pudo analizar la foto: {garment.aiError ?? 'error desconocido'}</ErrorNote>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Scissors className="size-4" aria-hidden />}
              onClick={() => navigate(`/create?anchor=${garment.id}`)}
              disabled={busy}
            >
              Crear outfit con esta prenda
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw className="size-4" aria-hidden />}
              loading={reanalyze.isPending}
              disabled={busy}
              onClick={() => reanalyze.mutate()}
            >
              Volver a analizar
            </Button>
          </div>
        </div>

        <div>
          {busy || !draft ? (
            <div className="rounded-xl border border-line bg-paper p-6">
              <Spinner label="La IA está leyendo la etiqueta… unos segundos." />
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label className="mb-7 block">
                <span className="label">Nombre</span>
                <input
                  className="field font-display text-xl font-semibold"
                  value={draft.name}
                  maxLength={80}
                  onChange={(e) => set('name', e.target.value)}
                />
              </label>

              <Section title="Categoría">
                <ChipGroup
                  name="Categoría"
                  options={GARMENT_CATEGORIES}
                  labels={CATEGORY_LABELS}
                  value={[draft.category]}
                  onChange={(v) => set('category', v[0] ?? 'other')}
                />
                <label className="mt-3 block max-w-xs">
                  <span className="sr-only">Tipo de prenda</span>
                  <input
                    className="field"
                    placeholder="Tipo: camiseta, vaqueros, botines…"
                    value={draft.subcategory ?? ''}
                    onChange={(e) => set('subcategory', text(e.target.value))}
                  />
                </label>
              </Section>

              <Section title="Colores" hint="El principal primero. Hasta cinco.">
                <div className="flex flex-wrap gap-2.5" role="group" aria-label="Colores">
                  {COLOR_NAMES.map((c) => (
                    <ColorSwatch
                      key={c}
                      color={c}
                      on={draft.colors.includes(c)}
                      onClick={() =>
                        set(
                          'colors',
                          draft.colors.includes(c)
                            ? draft.colors.filter((x) => x !== c)
                            : ([...draft.colors, c].slice(-5) as ColorName[]),
                        )
                      }
                    />
                  ))}
                </div>
              </Section>

              <Section title="Estampado">
                <ChipGroup
                  name="Estampado"
                  options={PATTERNS}
                  labels={PATTERN_LABELS}
                  value={draft.pattern ? [draft.pattern] : []}
                  onChange={(v) => set('pattern', v[0] ?? null)}
                />
              </Section>

              <Section title="Estaciones">
                <ChipGroup name="Estaciones" multiple options={SEASONS} labels={SEASON_LABELS} value={draft.seasons} onChange={(v) => set('seasons', v)} />
              </Section>

              <Section title="Estilo">
                <ChipGroup name="Estilo" multiple max={5} options={STYLES} labels={STYLE_LABELS} value={draft.styles} onChange={(v) => set('styles', v)} />
              </Section>

              <Section title="Ocasiones">
                <ChipGroup name="Ocasiones" multiple options={OCCASIONS} labels={OCCASION_LABELS} value={draft.occasions} onChange={(v) => set('occasions', v)} />
              </Section>

              <div className="mb-7 grid gap-6 sm:grid-cols-2">
                <div>
                  <h2 className="mb-3 text-lg font-semibold">Formalidad</h2>
                  <Segmented name="Formalidad" values={[1, 2, 3, 4, 5]} value={draft.formality} onChange={(v) => set('formality', v)} ends={['Chándal', 'Etiqueta']} />
                </div>
                <div>
                  <h2 className="mb-3 text-lg font-semibold">Abrigo</h2>
                  <Segmented name="Abrigo" values={[1, 2, 3, 4, 5]} value={draft.warmth} onChange={(v) => set('warmth', v)} ends={['Muy fresca', 'Muy abrigada']} />
                </div>
              </div>

              <div className="mb-7 grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="label">Marca</span>
                  <input className="field" value={draft.brand ?? ''} maxLength={80} onChange={(e) => set('brand', text(e.target.value))} />
                </label>
                <label className="block">
                  <span className="label">Material</span>
                  <input className="field" value={draft.material ?? ''} maxLength={80} onChange={(e) => set('material', text(e.target.value))} />
                </label>
                <label className="block sm:col-span-2">
                  <span className="label">Notas</span>
                  <textarea
                    className="field min-h-20"
                    placeholder="Talla, cómo te queda, con qué no combinarla…"
                    value={draft.notes ?? ''}
                    maxLength={500}
                    onChange={(e) => set('notes', text(e.target.value))}
                  />
                </label>
              </div>

              {update.isError && <ErrorNote>{errorMessage(update.error)}</ErrorNote>}

              <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-5 flex items-center justify-between gap-3 border-t border-line bg-chalk/95 px-5 py-3 backdrop-blur lg:bottom-0">
                <Button type="button" variant="danger" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={del} loading={remove.isPending}>
                  Eliminar
                </Button>
                <Button type="submit" variant="solid" disabled={!dirty} loading={update.isPending}>
                  Guardar cambios
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function ColorSwatch({ color, on, onClick }: { color: ColorName; on: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={COLOR_LABELS[color]}
      className={cx(
        'flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-sm',
        on ? 'border-denim bg-denim text-chalk' : 'border-line bg-paper',
      )}
    >
      <span className="size-6 rounded-full border border-denim/15" style={{ background: COLORS[color] }} aria-hidden />
      {COLOR_LABELS[color]}
    </button>
  );
}
