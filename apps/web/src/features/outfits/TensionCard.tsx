import { attentionLevel, type OutfitDTO } from '@modanet/shared';
import { Flame, Sparkles, Undo2 } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { Button } from '../../components/ui';
import { useI18n } from '../../i18n';
import { errorMessage } from '../../lib/api';
import { hapticImpact, hapticSuccess } from '../../lib/haptics';
import { useToneDown } from './api';

/** "Por qué funciona" + nivel de miradas + botón de pánico de los looks con riesgo. */
export function TensionCard({ outfit, onChange }: { outfit: OutfitDTO; onChange?(o: OutfitDTO): void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const toneDown = useToneDown();
  const tension = outfit.tension;
  if (!tension) return null;

  const name = (id: string | null) => outfit.items.find((i) => i.garment?.id === id)?.garment?.name;
  const anchor = name(tension.anchorId);
  const statement = name(tension.statementId);
  const level = attentionLevel(tension.attention);

  const press = () => {
    hapticImpact();
    toneDown.mutate(
      { id: outfit.id, lang },
      {
        onSuccess: (o) => {
          hapticSuccess();
          onChange?.(o);
          toast(t('tension.toned_toast'));
        },
        onError: (err) => toast(errorMessage(err)),
      },
    );
  };

  return (
    <div className="mt-4 rounded-xl border border-tape/60 bg-chalk/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="size-4 text-tape-deep" aria-hidden />
          {t('tension.why_title')}
        </p>
        <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-xs text-denim-soft">{t(`tension.mode_${tension.mode}`)}</span>
      </div>
      <p className="mt-2 max-w-prose text-[15px]">{tension.why}</p>
      {(anchor || statement) && (
        <p className="mt-2 text-xs text-stone">
          {anchor && (
            <>
              {t('tension.anchor')}: <span className="font-medium text-denim">{anchor}</span>
            </>
          )}
          {anchor && statement && ' · '}
          {statement && (
            <>
              {t('tension.statement')}: <span className="font-medium text-denim">{statement}</span>
            </>
          )}
        </p>
      )}

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">{t('tension.attention')}</span>
          <span>
            <span className="text-lg font-bold tabular-nums">{tension.attention}%</span>{' '}
            <span className="text-denim-soft">{t(`tension.att_${level}`)}</span>
          </span>
        </div>
        <div
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"
          role="meter"
          aria-label={t('tension.attention')}
          aria-valuemin={1}
          aria-valuemax={100}
          aria-valuenow={tension.attention}
          aria-valuetext={`${tension.attention}% · ${t(`tension.att_${level}`)}`}
        >
          <div className="h-full rounded-full bg-gradient-to-r from-tape to-selvedge transition-[width] duration-500" style={{ width: `${tension.attention}%` }} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          icon={<Undo2 className="size-4" aria-hidden />}
          loading={toneDown.isPending}
          disabled={toneDown.isPending}
          onClick={press}
        >
          {t('tension.tone_down')}
        </Button>
        {tension.toned > 0 && (
          <span className="flex items-center gap-1 text-xs text-stone">
            <Flame className="size-3.5" aria-hidden />
            {t('tension.toned')}
            {tension.toned > 1 ? ` ×${tension.toned}` : ''}
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-stone">{t('tension.tone_hint')}</p>
    </div>
  );
}
