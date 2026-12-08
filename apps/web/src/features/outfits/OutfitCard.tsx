import type { Labels, OutfitDTO } from '@modanet/shared';
import { Bookmark, Star, Trash2 } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { Button, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useDeleteOutfit, useUpdateOutfit } from './api';
import { TensionCard } from './TensionCard';
import { TryOnView } from './TryOnView';

function contextLine(o: OutfitDTO, labels: Labels, and: string) {
  const c = o.context;
  const parts = [
    c.season && labels.season[c.season],
    c.weathers?.length && c.weathers.map((w) => labels.weather[w].toLowerCase()).join(` ${and} `),
    c.occasion && labels.occasion[c.occasion].toLowerCase(),
  ].filter(Boolean) as string[];
  const line = parts.join(', ');
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : null;
}

export function OutfitCard({
  outfit,
  animate,
  deletable,
  onChange,
}: {
  outfit: OutfitDTO;
  animate?: boolean;
  deletable?: boolean;
  /** Para pantallas que guardan el outfit en su propio estado (resultados recién generados). */
  onChange?(o: OutfitDTO): void;
}) {
  const { t, labels } = useI18n();
  const update = useUpdateOutfit();
  const remove = useDeleteOutfit();
  const toast = useToast();
  const ctx = contextLine(outfit, labels, t('common.and'));

  const toggleSave = () =>
    update.mutate(
      { id: outfit.id, patch: { saved: !outfit.saved } },
      {
        onSuccess: (o) => {
          onChange?.(o);
          toast(o.saved ? t('outfit.saved_toast') : t('outfit.unsaved_toast'));
        },
      },
    );

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-paper">
      <div className="selvedge" aria-hidden />
      <TryOnView outfit={outfit} animate={animate} onChange={onChange} />
      <div className="p-5">
        <h3 className="text-2xl font-bold tracking-tight">{outfit.title}</h3>
        {(ctx || outfit.context.prompt) && (
          <p className="mt-1 text-sm text-stone">
            {ctx}
            {ctx && outfit.context.prompt ? '. ' : ''}
            {outfit.context.prompt && <q>{outfit.context.prompt}</q>}
          </p>
        )}
        {outfit.description && <p className="mt-3 max-w-prose">{outfit.description}</p>}
        {outfit.tips && <p className="mt-3 max-w-prose border-l-4 border-tape pl-3 text-[15px]">{outfit.tips}</p>}
        <TensionCard outfit={outfit} onChange={onChange} />
        {outfit.source === 'rules' && <p className="mt-3 text-xs text-stone">{t('outfit.basic')}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant={outfit.saved ? 'solid' : 'outline'}
            icon={<Bookmark className={cx('size-4', outfit.saved && 'fill-chalk')} aria-hidden />}
            onClick={toggleSave}
            loading={update.isPending && update.variables?.patch.saved !== undefined}
            aria-pressed={outfit.saved}
          >
            {outfit.saved ? t('outfit.saved') : t('outfit.save')}
          </Button>
          {outfit.saved && (
            <div role="group" aria-label={t('outfit.rating')} className="flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  aria-label={t('outfit.rate', { n })}
                  aria-pressed={outfit.rating === n}
                  onClick={() =>
                    update.mutate({ id: outfit.id, patch: { rating: outfit.rating === n ? null : n } }, { onSuccess: onChange })
                  }
                  className="grid size-9 place-items-center"
                >
                  <Star className={cx('size-5', (outfit.rating ?? 0) >= n ? 'fill-tape text-tape-deep' : 'text-line')} />
                </button>
              ))}
            </div>
          )}
          {deletable && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              icon={<Trash2 className="size-4" aria-hidden />}
              loading={remove.isPending}
              onClick={() => confirm(t('outfit.confirm_delete')) && remove.mutate(outfit.id, { onSuccess: () => toast(t('outfit.deleted')) })}
            >
              {t('outfit.delete')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
