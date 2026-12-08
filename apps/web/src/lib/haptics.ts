import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNative } from './platform';

/**
 * Respuesta háptica: vibración fina en el móvil (Android/iOS) y, en el navegador, un pequeño pulso si el
 * dispositivo lo permite. Nunca falla: si no hay vibración, simplemente no hace nada.
 */
const safe = (run: () => Promise<unknown> | void) => {
  try {
    void Promise.resolve(run()).catch(() => undefined);
  } catch {
    /* sin háptica */
  }
};

const web = (ms: number | number[]) =>
  safe(() => {
    navigator.vibrate?.(ms);
  });

/** Un clic ligero al pasar de un tramo a otro del control. */
export const hapticTick = () => (isNative ? safe(() => Haptics.impact({ style: ImpactStyle.Light })) : web(8));

/** Un golpe medio al pulsar un botón importante. */
export const hapticImpact = () => (isNative ? safe(() => Haptics.impact({ style: ImpactStyle.Medium })) : web(20));

/** Confirmación de que algo ha salido bien. */
export const hapticSuccess = () => (isNative ? safe(() => Haptics.notification({ type: NotificationType.Success })) : web([12, 40, 12]));
