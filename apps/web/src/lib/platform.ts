import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/** true dentro del APK de Android (Capacitor), false en el navegador. */
export const isNative = Capacitor.isNativePlatform();

/**
 * Almacenamiento clave-valor persistente. En Android usa las preferencias nativas
 * (no se pierden si el sistema limpia la caché del WebView); en web, localStorage.
 */
export const kv = {
  async get(key: string): Promise<string | null> {
    if (isNative) return (await Preferences.get({ key })).value;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key: string, value: string) {
    if (isNative) return Preferences.set({ key, value });
    try {
      localStorage.setItem(key, value);
    } catch {
      /* modo privado: se ignora */
    }
  },
  async remove(key: string) {
    if (isNative) return Preferences.remove({ key });
    try {
      localStorage.removeItem(key);
    } catch {
      /* noop */
    }
  },
};
