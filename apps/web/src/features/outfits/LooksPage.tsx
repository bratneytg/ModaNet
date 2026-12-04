import { useState } from 'react';
import { Link } from 'react-router';
import { ErrorNote, PageHeader, Spinner, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { errorMessage } from '../../lib/api';
import { useOutfits } from './api';
import { OutfitCard } from './OutfitCard';

export function LooksPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'saved' | 'history'>('saved');
  const { data: outfits, isLoading, error } = useOutfits(tab === 'saved' ? true : undefined);

  return (
    <>
      <PageHeader title={t('looks.title')} />
      <div role="tablist" aria-label={t('looks.title')} className="mb-6 flex gap-6 border-b border-line">
        {(
          [
            ['saved', t('looks.tab_saved')],
            ['history', t('looks.tab_history')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cx(
              '-mb-px border-b-2 pb-2.5 text-[15px] font-semibold',
              tab === key ? 'border-denim text-denim' : 'border-transparent text-stone',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading && <Spinner />}
      {error && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {outfits?.length === 0 && (
        <div className="max-w-md">
          <p className="text-stone">
            {tab === 'saved' ? t('looks.empty_saved') : t('looks.empty_history')}
          </p>
          <Link to="/create" className="mt-4 inline-block font-semibold underline underline-offset-4">
            {t('looks.create')}
          </Link>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        {outfits?.map((o) => <OutfitCard key={o.id} outfit={o} deletable />)}
      </div>
    </>
  );
}
