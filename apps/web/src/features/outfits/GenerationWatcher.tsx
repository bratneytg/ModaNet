import { App as CapApp } from '@capacitor/app';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useToast } from '../../components/Toast';
import { useI18n } from '../../i18n';
import { isNative } from '../../lib/platform';
import { garmentKeys } from '../wardrobe/api';
import { generationKey, isGenerating, useLatestGeneration } from './api';

/**
 * Vigila en toda la app la última petición de outfits: avisa cuando termina aunque estés
 * en otra pantalla y, al volver a la app desde segundo plano, comprueba al momento si ya está.
 */
export function GenerationWatcher() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { pathname } = useLocation();
  const { data: job } = useLatestGeneration();
  const prev = useRef<{ id?: string; active: boolean }>({ id: job?.id, active: isGenerating(job) });

  useEffect(() => {
    const was = prev.current;
    prev.current = { id: job?.id, active: isGenerating(job) };
    if (!job || job.id !== was.id || !was.active || isGenerating(job)) return;
    if (job.status === 'done') {
      void qc.invalidateQueries({ queryKey: ['outfits'] });
      if (pathname !== '/create') toast(t('create.ready_toast'));
    } else if (job.status === 'failed' && pathname !== '/create') {
      toast(t('create.failed_toast'));
    }
  }, [job, pathname, qc, toast, t]);

  // En el móvil, al volver a primer plano refresca lo que pudo cambiar mientras tanto.
  useEffect(() => {
    if (!isNative) return;
    const sub = CapApp.addListener('resume', () => {
      void qc.invalidateQueries({ queryKey: generationKey });
      void qc.invalidateQueries({ queryKey: garmentKeys.all });
    });
    return () => {
      void sub.then((s) => s.remove());
    };
  }, [qc]);

  return null;
}
