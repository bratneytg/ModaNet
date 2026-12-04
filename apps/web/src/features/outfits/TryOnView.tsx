import type { OutfitDTO } from '@modanet/shared';
import { Loader2, RotateCcw, Shirt } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../components/Toast';
import { Button, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { mediaUrl } from '../../lib/api';
import { useMeta } from '../wardrobe/api';
import { useStartTryOn, useTryOnProgress } from './api';
import { FlatLay } from './FlatLay';

/** El outfit puesto sobre la persona (si hay foto y la función está activa) o, si no, las prendas sobre la tela. */
export function TryOnView({
  outfit,
  animate,
  onChange,
}: {
  outfit: OutfitDTO;
  animate?: boolean;
  onChange?(o: OutfitDTO): void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const meta = useMeta();
  const start = useStartTryOn();
  const [view, setView] = useState<'worn' | 'pieces'>('worn');
  useTryOnProgress(outfit, onChange);

  const busy = outfit.tryOnStatus === 'pending' || outfit.tryOnStatus === 'processing';
  const retry = () =>
    start.mutate(outfit.id, {
      onSuccess: (o) => onChange?.(o),
      onError: (e) => toast(e.message),
    });

  if (outfit.tryOnUrl) {
    return (
      <div>
        <div className="flex justify-center gap-2 bg-chalk px-4 pt-4" role="tablist">
          {(['worn', 'pieces'] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cx(
                'rounded-full px-4 py-1.5 text-sm font-medium',
                view === v ? 'bg-denim text-chalk' : 'text-stone hover:text-denim',
              )}
            >
              {t(v === 'worn' ? 'tryon.worn' : 'tryon.pieces')}
            </button>
          ))}
        </div>
        {view === 'worn' ? (
          <div className="bg-chalk p-4">
            <img
              src={mediaUrl(outfit.tryOnUrl)}
              alt={t('tryon.alt')}
              className="mx-auto max-h-[70vh] w-auto rounded-xl object-contain"
              loading="lazy"
            />
          </div>
        ) : (
          <FlatLay items={outfit.items} animate={animate} />
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <FlatLay items={outfit.items} animate={animate} />
      {busy && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-denim/85 px-4 py-2.5 text-sm text-chalk" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> {t('tryon.preparing')}
        </div>
      )}
      {outfit.tryOnStatus === 'failed' && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-chalk px-4 py-2.5 text-sm text-stone">
          {t('tryon.failed')}
          <Button size="sm" variant="outline" icon={<RotateCcw className="size-4" aria-hidden />} loading={start.isPending} onClick={retry}>
            {t('tryon.retry')}
          </Button>
        </div>
      )}
      {outfit.tryOnStatus === 'none' && meta.data?.tryOn && (
        <div className="flex justify-center bg-chalk px-4 py-2.5">
          <Button size="sm" variant="outline" icon={<Shirt className="size-4" aria-hidden />} loading={start.isPending} onClick={retry}>
            {t('tryon.try')}
          </Button>
        </div>
      )}
    </div>
  );
}
