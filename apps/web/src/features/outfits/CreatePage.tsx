import {
  OCCASION_LABELS,
  OCCASIONS,
  SEASON_LABELS,
  SEASONS,
  WEATHER_LABELS,
  WEATHERS,
  type GenerateOutfitsResponse,
  type Occasion,
  type OutfitDTO,
  type Season,
  type Weather,
} from '@modanet/shared';
import { Scissors, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, ChipGroup, ErrorNote, Notice, PageHeader, Section, Segmented, cx } from '../../components/ui';
import { errorMessage, mediaUrl } from '../../lib/api';
import { usePhotos } from '../profile/api';
import { useGarments, useMeta } from '../wardrobe/api';
import { useGenerateOutfits } from './api';
import { OutfitCard } from './OutfitCard';

/** Estación actual (hemisferio norte), para no empezar con el formulario vacío. */
function currentSeason(d = new Date()): Season {
  const m = d.getMonth();
  if (m === 11 || m <= 1) return 'winter';
  if (m <= 4) return 'spring';
  if (m <= 7) return 'summer';
  return 'autumn';
}

export function CreatePage() {
  const [params, setParams] = useSearchParams();
  const anchors = params.getAll('anchor');
  const { data: garments } = useGarments();
  const { data: photos } = usePhotos();
  const { data: meta } = useMeta();
  const generate = useGenerateOutfits();
  const resultsRef = useRef<HTMLDivElement>(null);

  const [season, setSeason] = useState<Season[]>([currentSeason()]);
  const [weathers, setWeathers] = useState<Weather[]>([]);
  const [occasion, setOccasion] = useState<Occasion[]>([]);
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState(3);
  const [usePhoto, setUsePhoto] = useState(true);
  const [results, setResults] = useState<GenerateOutfitsResponse | null>(null);

  const anchorGarments = (garments ?? []).filter((g) => anchors.includes(g.id));
  const hasPhoto = (photos?.length ?? 0) > 0;
  const realAi = meta?.ai.usesRealAi ?? true;

  useEffect(() => {
    if (results) resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [results]);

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
      },
      { onSuccess: setResults },
    );

  const replaceOutfit = (o: OutfitDTO) =>
    setResults((r) => (r ? { ...r, outfits: r.outfits.map((x) => (x.id === o.id ? o : x)) } : r));

  const removeAnchor = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('anchor');
    anchors.filter((a) => a !== id).forEach((a) => next.append('anchor', a));
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader title="¿Para qué te vistes hoy?" />

      {garments && garments.length === 0 && (
        <div className="mb-6">
          <Notice action={<Link to="/wardrobe" className="font-semibold underline underline-offset-4">Ir al armario</Link>}>
            Primero sube unas cuantas prendas: la IA sólo combina ropa que tienes.
          </Notice>
        </div>
      )}

      <div className="max-w-2xl">
        {anchorGarments.length > 0 && (
          <Section title="Con esta prenda" hint="Aparecerá en todos los outfits.">
            <div className="flex flex-wrap gap-3">
              {anchorGarments.map((g) => (
                <div key={g.id} className="flex items-center gap-2 rounded-full border border-line bg-paper py-1 pl-1 pr-2">
                  <img src={mediaUrl(g.thumbUrl)} alt="" className="size-9 rounded-full object-cover" />
                  <span className="text-sm font-medium">{g.name}</span>
                  <button onClick={() => removeAnchor(g.id)} aria-label={`Quitar ${g.name}`} className="grid size-7 place-items-center rounded-full hover:bg-chalk">
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </Section>
        )}

        <Section title="Estación">
          <ChipGroup name="Estación" options={SEASONS} labels={SEASON_LABELS} value={season} onChange={setSeason} />
        </Section>

        <Section title="Tiempo que hace" hint="Puedes marcar hasta tres.">
          <ChipGroup name="Tiempo" multiple max={3} options={WEATHERS} labels={WEATHER_LABELS} value={weathers} onChange={setWeathers} />
        </Section>

        <Section title="Ocasión">
          <ChipGroup name="Ocasión" options={OCCASIONS} labels={OCCASION_LABELS} value={occasion} onChange={setOccasion} />
        </Section>

        <Section title="Cuéntale algo más" hint={realAi ? undefined : 'Sin IA conectada, este texto se guarda pero no cambia la combinación.'}>
          <textarea
            className="field min-h-24"
            maxLength={500}
            placeholder="Boda en el campo por la tarde. Quiero ir cómodo pero arreglado, nada de corbata."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </Section>

        <div className="mb-8 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-lg font-semibold">Cuántos outfits</h2>
            <Segmented name="Cuántos outfits" values={[1, 2, 3, 4]} value={count} onChange={(v) => setCount(v ?? count)} />
          </div>
          {realAi && (
            <div>
              <h2 className="mb-3 text-lg font-semibold">Adaptarlo a ti</h2>
              {hasPhoto ? (
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 accent-denim" checked={usePhoto} onChange={(e) => setUsePhoto(e.target.checked)} />
                  <span className="text-[15px]">Usar mi foto principal</span>
                </label>
              ) : (
                <p className="text-sm text-stone">
                  <Link to="/profile" className="font-medium text-denim underline underline-offset-4">Añade una foto tuya</Link> y
                  la IA tendrá en cuenta tus colores y tu estilo.
                </p>
              )}
            </div>
          )}
        </div>

        {generate.isError && (
          <div className="mb-4">
            <ErrorNote>{errorMessage(generate.error)}</ErrorNote>
          </div>
        )}

        <Button
          variant="primary"
          size="lg"
          className="w-full sm:w-auto"
          icon={<Scissors className="size-5" aria-hidden />}
          loading={generate.isPending}
          disabled={!garments?.length}
          onClick={submit}
        >
          {generate.isPending ? 'Combinando tu armario…' : count === 1 ? 'Crear outfit' : 'Crear outfits'}
        </Button>
      </div>

      {results && (
        <div ref={resultsRef} className="scroll-mt-4 pt-10">
          <h2 className="mb-4 text-2xl font-bold">
            {results.outfits.length === 1 ? 'Tu outfit' : `${results.outfits.length} outfits para ti`}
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
