import { Capacitor } from '@capacitor/core';
import { AccessControl, BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { translate } from '../i18n';
import { getServerUrl } from './api';
import { isNative } from './platform';

/**
 * Entrar con huella o Face ID (sólo en las apps de Android e iOS).
 * El email y la contraseña se guardan cifrados en el almacén seguro del móvil (Android Keystore o
 * el llavero de iOS) y sólo se pueden leer tras identificarte. El servidor no cambia: la app hace un login normal.
 */
const server = () => `modanet:${getServerUrl() || 'local'}`;

type Kind = 'fingerprint' | 'face' | 'touch';
let kind: Kind = Capacitor.getPlatform() === 'ios' ? 'face' : 'fingerprint';

/** Cómo se llama el desbloqueo en este móvil, en el idioma de la app: «huella», «Face ID» o «Touch ID». */
export const biometricName = () =>
  kind === 'face' ? 'Face ID' : kind === 'touch' ? 'Touch ID' : translate('bio.fingerprint');

/** Igual, para frases como «sólo se abre con tu huella». */
export const biometricYour = () => (kind === 'fingerprint' ? translate('bio.fingerprint_your') : biometricName());

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative) return false;
  try {
    const r = await NativeBiometric.isAvailable();
    if (r.biometryType === BiometryType.FACE_ID) kind = 'face';
    else if (r.biometryType === BiometryType.TOUCH_ID) kind = 'touch';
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
      title: translate('bio.prompt_title'),
      subtitle: kind === 'fingerprint' ? translate('bio.fingerprint_hint') : undefined,
      negativeButtonText: translate('bio.use_password'),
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
