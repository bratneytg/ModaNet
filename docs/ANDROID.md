# App Android

La app Android es la misma web empaquetada con [Capacitor](https://capacitorjs.com). El proyecto nativo está en `apps/web/android`.

## Conseguir el APK sin instalar nada

GitHub Actions lo compila en cada cambio de `main` (workflow `APK Android`) y lo publica en **Releases** como `ModaNet-0.1.N.apk`. También puedes lanzarlo a mano desde la pestaña *Actions → APK Android → Run workflow*.

Todos los APK se firman con la misma clave (`apps/web/android/app/debug.keystore`), así que cada versión nueva se instala encima de la anterior sin perder la sesión.

## Conectar la app con tu servidor

- Al abrirla por primera vez pide la dirección del servidor. En tu wifi de casa sirve la IP local: `http://192.168.1.50:3000`.
- Para no tener que escribirla, crea la variable de repositorio `MODANET_API_URL` y el siguiente APK la traerá de serie.
- La app permite `http://` para que funcione en la red local; fuera de casa usa una dirección `https://`.

## Compilar el APK en tu PC

Necesitas [Android Studio](https://developer.android.com/studio) (trae el SDK y Java).

```powershell
cd apps/web
npm run android:sync        # compila la web y la copia al proyecto Android
npm run android:open        # abre Android Studio → Run ▶ con el móvil conectado
```

O directamente por consola: `cd apps/web/android` y `.\gradlew assembleRelease`. El APK queda en `app/build/outputs/apk/release/`.

Para probar contra tu PC en desarrollo, en la pantalla de acceso pon `http://IP-DE-TU-PC:3000` (con `npm run dev` arrancado).

## Icono y pantalla de arranque

Se generan desde el diseño con `npm run android:assets -w @modanet/web`.

## Publicar en Google Play (más adelante)

1. Crea una clave de release: `keytool -genkey -v -keystore modanet-release.jks -alias modanet -keyalg RSA -keysize 2048 -validity 10000` y guárdala fuera del repo.
2. Añade un `signingConfigs.release` en `apps/web/android/app/build.gradle` que lea la clave de variables de entorno o secretos de GitHub.
3. Compila con `./gradlew bundleRelease` y sube el `.aab` a Play Console.
