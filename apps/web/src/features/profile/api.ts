import type { PhotoDTO, ProfileUpdateInput, UserDTO } from '@modanet/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api';
import { filesToForm } from '../../lib/images';
import { useAuth } from '../auth/AuthProvider';

export function usePhotos() {
  return useQuery({
    queryKey: ['photos'],
    queryFn: async () => (await request<{ photos: PhotoDTO[] }>('/api/photos')).photos,
  });
}

export function useUploadPhotos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (files: FileList | File[]) =>
      request<{ photos: PhotoDTO[] }>('/api/photos', { method: 'POST', form: await filesToForm(files) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photos'] }),
  });
}

export function useSetPrimaryPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<PhotoDTO>(`/api/photos/${id}`, { method: 'PATCH', body: { isPrimary: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photos'] }),
  });
}

export function useDeletePhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/photos/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photos'] }),
  });
}

export function useUpdateProfile() {
  const { setUser } = useAuth();
  return useMutation({
    mutationFn: (input: ProfileUpdateInput) => request<UserDTO>('/api/me', { method: 'PATCH', body: input }),
    onSuccess: setUser,
  });
}
