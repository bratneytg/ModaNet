import type { GenerateOutfitsResponse, OutfitDTO, OutfitGenerateInput, OutfitUpdateInput } from '@modanet/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api';

export function useOutfits(saved?: boolean) {
  return useQuery({
    queryKey: ['outfits', saved ?? 'all'],
    queryFn: async () =>
      (await request<{ outfits: OutfitDTO[] }>(`/api/outfits${saved === undefined ? '' : `?saved=${saved}`}`)).outfits,
  });
}

export function useGenerateOutfits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: OutfitGenerateInput) =>
      request<GenerateOutfitsResponse>('/api/outfits/generate', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outfits'] }),
  });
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
