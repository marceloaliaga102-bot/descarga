# DescargAV para Android

APK ligero que abre la web de DescargAV en un WebView nativo. No incluye frameworks
ni librerías de terceros: usa el WebView del sistema y las descargas del sistema.

## Generar el APK

Requisitos:

- JDK 17
- Android SDK con `platforms;android-34` y `build-tools;34.0.0`

```powershell
powershell -ExecutionPolicy Bypass -File .\android\build-apk.ps1
```

El script detecta el SDK en `ANDROID_SDK_ROOT`/`ANDROID_HOME` o en `../tools/android-sdk`,
y el JDK en `JAVA_HOME` o en `../tools/jdk`.

Salida: `android/dist/DescargAV.apk`.

La primera ejecución crea `android/keystore/descargav-release.jks` y
`android/keystore.properties` con una contraseña aleatoria. **Guarda ambos archivos**:
sin el keystore no se pueden instalar actualizaciones sobre la app ya instalada.

## Detalles

- `minSdk 24`, `targetSdk 34`.
- Permite descargas MP3/MP4 mediante `DownloadManager`, en la carpeta Descargas.
- Los enlaces externos (YouTube, GitHub, etc.) se abren en el navegador.
- El nombre y los archivos de firma están excluidos del repositorio.
