import { Capacitor } from '@capacitor/core';
import { AccessControl, BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { getServerUrl } from './api';
import { isNative } from './platform';

/**
 * Entrar con huella o Face ID (sólo en las apps de Android e iOS).
 * El email y la contraseña se guardan cifrados en el almacén seguro del móvil (Android Keystore o
 * el llavero de iOS) y sólo se pueden leer tras identificarte. El servidor no cambia: la app hace un login normal.
 */
const server = () => `modanet:${getServerUrl() || 'local'}`;

let label = Capacitor.getPlatform() === 'ios' ? 'Face ID' : 'huella';

/** Cómo se llama el desbloqueo en este móvil: "huella", "Face ID" o "Touch ID". */
export const biometricName = () => label;

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative) return false;
  try {
    const r = await NativeBiometric.isAvailable();
    if (r.biometryType === BiometryType.FACE_ID) label = 'Face ID';
    else if (r.biometryType === BiometryType.TOUCH_ID) label = 'Touch ID';
    return r.isAvailable;
  } catch {
    return false;
  }
}

export async function hasBiometricLogin(): Promise<boolean> {
  if (!isNative) return false;
  try {
    return (await NativeBiometric.isCredentialsSaved({ server: server() })).isSaved;
  } catch {
    return false;
  }
}

export async function enableBiometricLogin(email: string, password: string) {
  await NativeBiometric.setCredentials({
    username: email,
    password,
    server: server(),
    accessControl: AccessControl.BIOMETRY_ANY,
  });
}

/** Pide la huella y devuelve las credenciales guardadas; null si el usuario cancela. */
export async function biometricCredentials(): Promise<{ email: string; password: string } | null> {
  try {
    const c = await NativeBiometric.getSecureCredentials({
      server: server(),
      title: 'Entrar en ModaNet',
      subtitle: label === 'huella' ? 'Pon el dedo en el sensor' : undefined,
      negativeButtonText: 'Usar contraseña',
    });
    return { email: c.username, password: c.password };
  } catch {
    return null;
  }
}

export async function disableBiometricLogin() {
  if (!isNative) return;
  try {
    await NativeBiometric.deleteCredentials({ server: server() });
  } catch {
    /* no había nada guardado */
  }
}
