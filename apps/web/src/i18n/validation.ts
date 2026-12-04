import { translate, type TKey } from './index';

/**
 * Los esquemas compartidos (packages/shared) escriben sus mensajes en español; aquí se traducen
 * al idioma elegido. Cualquier otro fallo de validación se muestra como "Revisa los datos".
 */
const MESSAGES: Record<string, TKey> = {
  'Email no válido': 'val.email',
  'La contraseña necesita al menos 8 caracteres': 'val.password8',
  'Escribe tu nombre': 'val.name',
  'Escribe tu contraseña': 'val.password',
};

export const validationMessage = (message?: string) => translate(message && MESSAGES[message] ? MESSAGES[message] : 'val.check');
