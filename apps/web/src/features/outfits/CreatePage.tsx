import {
  OCCASIONS,
  RISK_MIN,
  SEASONS,
  WEATHERS,
  type ClashMode,
  type Occasion,
  type Season,
  type Weather,
} from '@modanet/shared';
import { Scissors, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, ChipGroup, ErrorNote, Notice, PageHeader, Section, Segmented, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { errorMessage, mediaUrl } from '../../lib/api';
import { usePhotos } from '../profile/api';
import { useGarments, useMeta } from '../wardrobe/api';
import { isGenerating, useGenerateOutfits, useLatestGeneration, useReplaceGeneratedOutfit } from './api';
import { OutfitCard } from './OutfitCard';
import { RiskControl } from './RiskControl';

/** Estación actual (hemisferio norte), para no empezar con el formulario vacío. */
function currentSeason(d = new Date()): Season {
  const m = d.getMonth();
  if (m === 11 || m <= 1) return 'winter';
  if (m <= 4) return 'spring';
  if (m <= 7) return 'summer';
  return 'autumn';
}

export function CreatePage() {
  const { t, lang, labels } = useI18n();
  const [params, setParams] = useSearchParams();
  const anchors = params.getAll('anchor');
  const { data: garments } = useGarments();
  const { data: photos } = usePhotos();
  const { data: meta } = useMeta();
  const generate = useGenerateOutfits();
  const { data: job } = useLatestGeneration();
  const replaceOutfit = useReplaceGeneratedOutfit();
  const resultsRef = useRef<HTMLDivElement>(null);
  const working = generate.isPending || isGenerating(job);
  const results = job?.status === 'done' ? job : null;
  const failed = generate.isError ? errorMessage(generate.error) : job?.status === 'failed' ? t('err.couldnt_create') : null;
  const recent = results ? Date.now() - new Date(results.createdAt).getTime() < 10 * 60_000 : false;

  const [season, setSeason] = useState<Season[]>([currentSeason()]);
  const [weathers, setWeathers] = useState<Weather[]>([]);
  const [occasion, setOccasion] = useState<Occasion[]>([]);
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState(3);
  const [usePhoto, setUsePhoto] = useState(true);
  const [risk, setRisk] = useState(0);
  const [clash, setClash] = useState<ClashMode>('auto');

  const anchorGarments = (garments ?? []).filter((g) => anchors.includes(g.id));
  const hasPhoto = (photos?.length ?? 0) > 0;
  const realAi = meta?.ai.usesRealAi ?? true;

  // Baja a los resultados sólo cuando terminan mientras miras esta pantalla.
  const prevStatus = useRef(job?.status);
  useEffect(() => {
    const was = prevStatus.current;
    prevStatus.current = job?.status;
    if ((was === 'pending' || was === 'running') && job?.status === 'done') {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [job?.status]);

  const submit = () =>
    generate.mutate(
      {
        season: season[0],
        weathers: weathers.length ? weathers : undefined,
        occasion: occasion[0],
        prompt: prompt.trim() || undefined,
        count,
        usePhoto: usePhoto && hasPhoto,
        anchorGarmentIds: anchors.length ? anchors : undefined,
        risk: risk >= RISK_MIN ? risk : undefined,
        clash: risk >= RISK_MIN ? clash : undefined,
        lang,
      },
    );

  const removeAnchor = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('anchor');
    anchors.filter((a) => a !== id).forEach((a) => next.append('anchor', a));
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader title={t('create.title')} />

      {garments && garments.length === 0 && (
        <div className="mb-6">
          <Notice action={<Link to="/wardrobe" className="font-semibold underline underline-offset-4">{t('create.go_wardrobe')}</Link>}>
            {t('create.empty_notice')}
          </Notice>
        </div>
      )}

      <div className="max-w-2xl">
        {anchorGarments.length > 0 && (
          <Section title={t('create.with_garment')} hint={t('create.with_garment_hint')}>
            <div className="flex flex-wrap gap-3">
              {anchorGarments.map((g) => (
                <div key={g.id} className="flex items-center gap-2 rounded-full border border-line bg-paper py-1 pl-1 pr-2">
                  <img src={mediaUrl(g.thumbUrl)} alt="" className="size-9 rounded-full object-cover" />
                  <span className="text-sm font-medium">{g.name}</span>
                  <button onClick={() => removeAnchor(g.id)} aria-label={t('create.remove', { name: g.name })} className="grid size-7 place-items-center rounded-full hover:bg-chalk">
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </Section>
        )}

        <Section title={t('create.season')}>
          <ChipGroup name={t('create.season')} options={SEASONS} labels={labels.season} value={season} onChange={setSeason} />
        </Section>

        <Section title={t('create.weather')} hint={t('create.weather_hint')}>
          <ChipGroup name={t('create.weather_label')} multiple max={3} options={WEATHERS} labels={labels.weather} value={weathers} onChange={setWeathers} />
        </Section>

        <Section title={t('create.occasion')}>
          <ChipGroup name={t('create.occasion')} options={OCCASIONS} labels={labels.occasion} value={occasion} onChange={setOccasion} />
        </Section>

        {realAi && <RiskControl risk={risk} onRisk={setRisk} clash={clash} onClash={setClash} hasAnchor={anchors.length > 0} />}

        <Section title={t('create.more')} hint={realAi ? undefined : t('create.more_hint')}>
          <textarea
            className="field min-h-24"
            maxLength={500}
            placeholder={t('create.more_placeholder')}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </Section>

        <div className="mb-8 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-lg font-semibold">{t('create.how_many')}</h2>
            <Segmented name={t('create.how_many')} values={[1, 2, 3, 4]} value={count} onChange={(v) => setCount(v ?? count)} />
          </div>
          {realAi && (
            <div>
              <h2 className="mb-3 text-lg font-semibold">{t('create.fit_you')}</h2>
              {hasPhoto ? (
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 accent-denim" checked={usePhoto} onChange={(e) => setUsePhoto(e.target.checked)} />
                  <span className="text-[15px]">{t('create.use_photo')}</span>
                </label>
              ) : (
                <p className="text-sm text-stone">
                  <Link to="/profile" className="font-medium text-denim underline underline-offset-4">{t('create.add_photo')}</Link>
                  {t('create.add_photo_rest')}
                </p>
              )}
            </div>
          )}
        </div>

        {failed && !working && (
          <div className="mb-4">
            <ErrorNote>{failed}</ErrorNote>
          </div>
        )}

        <Button
          variant="primary"
          size="lg"
          className="w-full sm:w-auto"
          icon={<Scissors className="size-5" aria-hidden />}
          loading={working}
          disabled={!garments?.length || working}
          onClick={submit}
        >
          {working ? t('create.working') : t('create.submit', { n: count })}
        </Button>
        {working && (
          <p className="mt-3 max-w-md text-sm text-stone" role="status">
            {t('create.working_note')}
          </p>
        )}
      </div>

      {results && (
        <div ref={resultsRef} className="scroll-mt-4 pt-10">
          <h2 className="mb-4 text-2xl font-bold">
            {!recent ? t('create.latest') : t('create.result', { n: results.outfits.length })}
          </h2>
          {results.warnings.length > 0 && (
            <ul className="mb-5 space-y-2">
              {results.warnings.map((w) => (
                <li key={w}>
                  <Notice>{w}</Notice>
                </li>
              ))}
            </ul>
          )}
          <div className={cx('grid gap-6', results.outfits.length > 1 && 'lg:grid-cols-2')}>
            {results.outfits.map((o) => (
              <OutfitCard key={o.id} outfit={o} animate onChange={replaceOutfit} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
