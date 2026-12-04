import type { GarmentDTO, GarmentUpdateInput, MetaDTO } from '@modanet/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api';
import { filesToForm } from '../../lib/images';

export const garmentKeys = {
  all: ['garments'] as const,
  one: (id: string) => ['garments', 'one', id] as const,
};

const isBusy = (g: GarmentDTO) =>
  g.aiStatus === 'pending' || g.aiStatus === 'processing' || g.cutoutStatus === 'pending' || g.cutoutStatus === 'processing';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: () => request<MetaDTO>('/api/meta', { auth: false }), staleTime: 5 * 60_000 });
}

/** Todas las prendas. Mientras la IA analiza alguna, se refresca sola cada pocos segundos. */
export function useGarments() {
  return useQuery({
    queryKey: garmentKeys.all,
    queryFn: async () => (await request<{ garments: GarmentDTO[] }>('/api/garments')).garments,
    refetchInterval: (q) => (q.state.data?.some(isBusy) ? 2500 : false),
  });
}

export function useGarment(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: garmentKeys.one(id),
    queryFn: () => request<GarmentDTO>(`/api/garments/${id}`),
    initialData: () => qc.getQueryData<GarmentDTO[]>(garmentKeys.all)?.find((g) => g.id === id),
    refetchInterval: (q) => (q.state.data && isBusy(q.state.data) ? 2500 : false),
  });
}

export function useUploadGarments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (files: FileList | File[]) =>
      request<{ garments: GarmentDTO[]; rejected: string[] }>('/api/garments', {
        method: 'POST',
        form: await filesToForm(files),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: garmentKeys.all }),
  });
}

export function useUpdateGarment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: GarmentUpdateInput) => request<GarmentDTO>(`/api/garments/${id}`, { method: 'PATCH', body: patch }),
    onSuccess: (g) => {
      qc.setQueryData(garmentKeys.one(id), g);
      qc.setQueryData<GarmentDTO[]>(garmentKeys.all, (list) => list?.map((x) => (x.id === id ? g : x)));
    },
  });
}

export function useReanalyzeGarment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request<GarmentDTO>(`/api/garments/${id}/analyze`, { method: 'POST' }),
    onSuccess: (g) => {
      qc.setQueryData(garmentKeys.one(id), g);
      void qc.invalidateQueries({ queryKey: garmentKeys.all });
    },
  });
}

export function useDeleteGarment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/garments/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      qc.setQueryData<GarmentDTO[]>(garmentKeys.all, (list) => list?.filter((g) => g.id !== id));
      void qc.invalidateQueries({ queryKey: ['outfits'] });
    },
  });
}
