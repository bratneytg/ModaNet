/**
 * Reduce las fotos del móvil antes de subirlas (de ~5 MB a ~400 KB):
 * la subida es mucho más rápida y el servidor las vuelve a procesar igualmente.
 */
export async function prepareImage(file: File, maxSize = 2000): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // formato que el navegador no sabe abrir: lo intenta el servidor
  }
}

export async function filesToForm(files: FileList | File[]): Promise<FormData> {
  const form = new FormData();
  for (const file of Array.from(files)) {
    const blob = await prepareImage(file);
    const name = blob === file ? file.name : file.name.replace(/\.[^.]+$/, '') + '.jpg';
    form.append('files', blob, name);
  }
  return form;
}
