import type { AdvisorStateDTO, Lang } from '@modanet/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api';

const busy = (s?: string) => s === 'pending' || s === 'processing';

/** Estado del modelo de apariencia y de los consejos; se refresca solo mientras algo se prepara. */
export function useAdvisor() {
  return useQuery({
    queryKey: ['advisor'],
    queryFn: () => request<AdvisorStateDTO>('/api/advisor'),
    refetchInterval: (q) => (busy(q.state.data?.advice.status) || busy(q.state.data?.appearance.status) ? 3000 : false),
  });
}

export function useRequestAdvice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lang: Lang) => request<AdvisorStateDTO>('/api/advisor/advice', { method: 'POST', body: { lang } }),
    onSuccess: (state) => qc.setQueryData(['advisor'], state),
  });
}

export function useRefreshAppearance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request<AdvisorStateDTO>('/api/advisor/appearance', { method: 'POST', body: {} }),
    onSuccess: (state) => qc.setQueryData(['advisor'], state),
  });
}
