import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.modanet.app',
  appName: 'ModaNet',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    // Permite hablar con una API por http:// en tu red local (p. ej. http://192.168.1.50:3000).
    // Si la API va siempre por https puedes ponerlo a false.
    allowMixedContent: true,
  },
};

export default config;
