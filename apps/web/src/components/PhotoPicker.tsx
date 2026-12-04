import { Camera, Images } from 'lucide-react';
import { useRef } from 'react';
import { useI18n } from '../i18n';
import { Button } from './ui';

/**
 * Dos formas de añadir fotos: la cámara (en el móvil abre la cámara directamente)
 * o la galería (permite elegir varias a la vez).
 */
export function PhotoPicker({
  onFiles,
  busy,
  facing = 'environment',
  cameraLabel,
  galleryLabel,
}: {
  onFiles(files: File[]): void;
  busy?: boolean;
  facing?: 'environment' | 'user';
  cameraLabel?: string;
  galleryLabel?: string;
}) {
  const { t } = useI18n();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) onFiles(files);
  };
  return (
    <>
      <Button variant="solid" size="sm" icon={<Camera className="size-4" aria-hidden />} onClick={() => camera.current?.click()} loading={busy}>
        {cameraLabel ?? t('photo.camera')}
      </Button>
      <Button size="sm" icon={<Images className="size-4" aria-hidden />} onClick={() => gallery.current?.click()} disabled={busy}>
        {galleryLabel ?? t('photo.gallery')}
      </Button>
      <input ref={camera} type="file" accept="image/*" capture={facing} hidden onChange={handle} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={handle} />
    </>
  );
}
