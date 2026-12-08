import type { Lang, OutfitDTO, OutfitGenerateInput, OutfitJobDTO, OutfitUpdateInput } from '@modanet/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api';

export function useOutfits(saved?: boolean) {
  return useQuery({
    queryKey: ['outfits', saved ?? 'all'],
    queryFn: async () =>
      (await request<{ outfits: OutfitDTO[] }>(`/api/outfits${saved === undefined ? '' : `?saved=${saved}`}`)).outfits,
  });
}

/** La última petición de outfits (se resuelve en el servidor aunque cierres la app). */
export const generationKey = ['outfit-generation', 'latest'] as const;

export const isGenerating = (job: OutfitJobDTO | null | undefined) =>
  job?.status === 'pending' || job?.status === 'running';

export function useLatestGeneration() {
  return useQuery({
    queryKey: generationKey,
    queryFn: async () => (await request<{ job: OutfitJobDTO | null }>('/api/outfits/jobs/latest')).job,
    // Mientras la IA trabaja se consulta cada 2 s; al volver a la app se comprueba de nuevo.
    refetchInterval: (q) => (isGenerating(q.state.data) ? 2000 : false),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

/** Pide outfits: el servidor responde al momento y los crea en segundo plano. */
export function useGenerateOutfits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: OutfitGenerateInput) =>
      request<OutfitJobDTO>('/api/outfits/generate-jobs', { method: 'POST', body: input }),
    onSuccess: (job) => qc.setQueryData(generationKey, job),
  });
}

/** Sustituye un outfit dentro del último resultado (tras guardarlo o valorarlo). */
export function useReplaceGeneratedOutfit() {
  const qc = useQueryClient();
  return (o: OutfitDTO) =>
    qc.setQueryData<OutfitJobDTO | null>(generationKey, (job) =>
      job ? { ...job, outfits: job.outfits.map((x) => (x.id === o.id ? o : x)) } : job,
    );
}

export function useUpdateOutfit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: OutfitUpdateInput }) =>
      request<OutfitDTO>(`/api/outfits/${id}`, { method: 'PATCH', body: patch }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outfits'] }),
  });
}

export function useDeleteOutfit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/outfits/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outfits'] }),
  });
}

const isTryOnBusy = (o?: OutfitDTO) => o?.tryOnStatus === 'pending' || o?.tryOnStatus === 'processing';

/** Pide vestir a la persona con el outfit (se prepara en el servidor). */
export function useStartTryOn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<OutfitDTO>(`/api/outfits/${id}/try-on`, { method: 'POST', body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outfits'] }),
  });
}

/** Sigue el estado del probador de un outfit mientras se prepara la imagen. */
export function useTryOnProgress(outfit: OutfitDTO, onChange?: (o: OutfitDTO) => void) {
  const qc = useQueryClient();
  const busy = isTryOnBusy(outfit);
  return useQuery({
    queryKey: ['outfit', outfit.id, 'try-on'],
    queryFn: async () => {
      const o = await request<OutfitDTO>(`/api/outfits/${outfit.id}`);
      if (!isTryOnBusy(o)) {
        onChange?.(o);
        qc.invalidateQueries({ queryKey: ['outfits'] });
      }
      return o;
    },
    enabled: busy,
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
  });
}

/** Botón de pánico: sustituye la pieza más llamativa por una neutra del armario. */
export function useToneDown() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, lang }: { id: string; lang: Lang }) =>
      request<OutfitDTO>(`/api/outfits/${id}/tone-down`, { method: 'POST', body: { lang } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outfits'] }),
  });
}
