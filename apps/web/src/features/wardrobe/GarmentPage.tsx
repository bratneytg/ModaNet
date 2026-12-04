import {
  COLOR_NAMES,
  COLORS,
  GARMENT_CATEGORIES,
  OCCASIONS,
  PATTERNS,
  SEASONS,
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
import { useI18n } from '../../i18n';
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
  const { t, labels } = useI18n();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: garment, isLoading, error } = useGarment(id);
  const update = useUpdateGarment(id);
  const reanalyze = useReanalyzeGarment(id);
  const remove = useDeleteGarment();
  const [draft, setDraft] = useState<Draft | null>(null);

  const busy = garment?.aiStatus === 'pending' || garment?.aiStatus === 'processing';
  // Cuando termina de reconocerse la prenda, el formulario se rellena con su ficha.
  useEffect(() => {
    if (garment && !busy) setDraft(toDraft(garment));
  }, [garment?.updatedAt, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Spinner className="pt-8" />;
  if (error || !garment) return <ErrorNote>{error ? errorMessage(error) : t('garment.not_found')}</ErrorNote>;

  const dirty = draft && JSON.stringify(draft) !== JSON.stringify(toDraft(garment));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const text = (v: string) => (v.trim() ? v : null);

  const save = () =>
    draft &&
    update.mutate({ ...draft, name: draft.name.trim() || t('garment.default_name') }, { onSuccess: () => toast(t('garment.saved')) });

  const del = () => {
    if (!confirm(t('garment.confirm_delete', { name: garment.name }))) return;
    remove.mutate(garment.id, {
      onSuccess: () => {
        toast(t('garment.deleted'));
        navigate('/wardrobe', { replace: true });
      },
    });
  };

  return (
    <div className="pb-28 pt-4 lg:pb-10">
      <Link to="/wardrobe" className="inline-flex items-center gap-1 text-sm text-stone hover:text-denim">
        <ChevronLeft className="size-4" aria-hidden /> {t('garment.back')}
      </Link>

      <div className="mt-3 grid gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-paper">
            <img src={mediaUrl(garment.imageUrl)} alt={garment.name} className="max-h-[60vh] w-full object-contain" />
            <button
              onClick={() => update.mutate({ favorite: !garment.favorite })}
              aria-pressed={garment.favorite}
              aria-label={garment.favorite ? t('garment.unfavorite_label') : t('garment.favorite_label')}
              className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-paper/90"
            >
              <Heart className={cx('size-5', garment.favorite ? 'fill-selvedge text-selvedge' : 'text-denim')} />
            </button>
          </div>
          {garment.description && <p className="mt-4 text-[15px] text-stone">{garment.description}</p>}
          {garment.aiStatus === 'failed' && (
            <div className="mt-3">
              <ErrorNote>{t('garment.failed_note')}</ErrorNote>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Scissors className="size-4" aria-hidden />}
              onClick={() => navigate(`/create?anchor=${garment.id}`)}
              disabled={busy}
            >
              {t('garment.create_with')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw className="size-4" aria-hidden />}
              loading={reanalyze.isPending}
              disabled={busy}
              onClick={() => reanalyze.mutate()}
            >
              {t('garment.retry')}
            </Button>
          </div>
        </div>

        <div>
          {busy || !draft ? (
            <div className="rounded-xl border border-line bg-paper p-6">
              <Spinner label={t('garment.reading')} />
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label className="mb-7 block">
                <span className="label">{t('garment.name')}</span>
                <input
                  className="field font-display text-xl font-semibold"
                  value={draft.name}
                  maxLength={80}
                  onChange={(e) => set('name', e.target.value)}
                />
              </label>

              <Section title={t('garment.category')}>
                <ChipGroup
                  name={t('garment.category')}
                  options={GARMENT_CATEGORIES}
                  labels={labels.category}
                  value={[draft.category]}
                  onChange={(v) => set('category', v[0] ?? 'other')}
                />
                <label className="mt-3 block max-w-xs">
                  <span className="sr-only">{t('garment.type_label')}</span>
                  <input
                    className="field"
                    placeholder={t('garment.type_placeholder')}
                    value={draft.subcategory ?? ''}
                    onChange={(e) => set('subcategory', text(e.target.value))}
                  />
                </label>
              </Section>

              <Section title={t('garment.colors')} hint={t('garment.colors_hint')}>
                <div className="flex flex-wrap gap-2.5" role="group" aria-label={t('garment.colors')}>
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

              <Section title={t('garment.pattern')}>
                <ChipGroup
                  name={t('garment.pattern')}
                  options={PATTERNS}
                  labels={labels.pattern}
                  value={draft.pattern ? [draft.pattern] : []}
                  onChange={(v) => set('pattern', v[0] ?? null)}
                />
              </Section>

              <Section title={t('garment.seasons')}>
                <ChipGroup name={t('garment.seasons')} multiple options={SEASONS} labels={labels.season} value={draft.seasons} onChange={(v) => set('seasons', v)} />
              </Section>

              <Section title={t('garment.style')}>
                <ChipGroup name={t('garment.style')} multiple max={5} options={STYLES} labels={labels.style} value={draft.styles} onChange={(v) => set('styles', v)} />
              </Section>

              <Section title={t('garment.occasions')}>
                <ChipGroup name={t('garment.occasions')} multiple options={OCCASIONS} labels={labels.occasion} value={draft.occasions} onChange={(v) => set('occasions', v)} />
              </Section>

              <div className="mb-7 grid gap-6 sm:grid-cols-2">
                <div>
                  <h2 className="mb-3 text-lg font-semibold">{t('garment.formality')}</h2>
                  <Segmented
                    name={t('garment.formality')}
                    values={[1, 2, 3, 4, 5]}
                    value={draft.formality}
                    onChange={(v) => set('formality', v)}
                    ends={[t('garment.formality_low'), t('garment.formality_high')]}
                  />
                </div>
                <div>
                  <h2 className="mb-3 text-lg font-semibold">{t('garment.warmth')}</h2>
                  <Segmented
                    name={t('garment.warmth')}
                    values={[1, 2, 3, 4, 5]}
                    value={draft.warmth}
                    onChange={(v) => set('warmth', v)}
                    ends={[t('garment.warmth_low'), t('garment.warmth_high')]}
                  />
                </div>
              </div>

              <div className="mb-7 grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="label">{t('garment.brand')}</span>
                  <input className="field" value={draft.brand ?? ''} maxLength={80} onChange={(e) => set('brand', text(e.target.value))} />
                </label>
                <label className="block">
                  <span className="label">{t('garment.material')}</span>
                  <input className="field" value={draft.material ?? ''} maxLength={80} onChange={(e) => set('material', text(e.target.value))} />
                </label>
                <label className="block sm:col-span-2">
                  <span className="label">{t('garment.notes')}</span>
                  <textarea
                    className="field min-h-20"
                    placeholder={t('garment.notes_placeholder')}
                    value={draft.notes ?? ''}
                    maxLength={500}
                    onChange={(e) => set('notes', text(e.target.value))}
                  />
                </label>
              </div>

              {update.isError && <ErrorNote>{errorMessage(update.error)}</ErrorNote>}

              <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-5 flex items-center justify-between gap-3 border-t border-line bg-chalk/95 px-5 py-3 backdrop-blur lg:bottom-0">
                <Button type="button" variant="danger" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={del} loading={remove.isPending}>
                  {t('common.delete')}
                </Button>
                <Button type="submit" variant="solid" disabled={!dirty} loading={update.isPending}>
                  {t('garment.save')}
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
  const { labels } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={labels.color[color]}
      className={cx(
        'flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-sm',
        on ? 'border-denim bg-denim text-chalk' : 'border-line bg-paper',
      )}
    >
      <span className="size-6 rounded-full border border-denim/15" style={{ background: COLORS[color] }} aria-hidden />
      {labels.color[color]}
    </button>
  );
}
