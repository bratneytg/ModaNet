import { AccessControl, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { getServerUrl } from './api';
import { isNative } from './platform';

/**
 * Entrar con huella (sólo en la app Android).
 * El email y la contraseña se guardan cifrados en el almacén seguro del móvil (Android Keystore)
 * y sólo se pueden leer después de poner la huella. El servidor no cambia: la app hace un login normal.
 */
const server = () => `modanet:${getServerUrl() || 'local'}`;

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative) return false;
  try {
    return (await NativeBiometric.isAvailable()).isAvailable;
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
      subtitle: 'Pon el dedo en el sensor',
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
