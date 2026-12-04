import type { OutfitDTO, OutfitGenerateInput, OutfitJobDTO, OutfitUpdateInput } from '@modanet/shared';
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
