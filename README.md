# DescargAV

Descargador de YouTube en MP3 y MP4 con una interfaz limpia, rápida y sin cuentas.

**Producción:** https://descarga-eta.vercel.app

## Qué hace

- Pega un enlace de YouTube, un Short o YouTube Music.
- Muestra una vista previa del video (título, autor y miniatura).
- Descarga el audio en MP3 (128, 256 o 320 kbps) o el video en MP4 (360p, 720p o 1080p).
- Entrega el archivo con un nombre limpio y legible, sin salir de la página.

## Cómo funciona

El sitio es estático y se apoya en dos funciones de Vercel:

| Ruta | Función |
| --- | --- |
| `GET /api/info?id=...` | Valida el ID de YouTube y obtiene metadatos con oEmbed. |
| `GET /api/download?id=...&format=mp3\|mp4&quality=...` | Solicita la conversión al servicio XCASPER y transmite el archivo al navegador. |

El flujo de descarga usa un iframe oculto para iniciar la descarga sin recargar la página, con un enlace manual de respaldo visible mientras el archivo se prepara. En la app de Android, la descarga se entrega al gestor nativo del sistema (`DownloadManager`).

## App para Android (APK)

- **Descargar APK:** https://github.com/marceloaliaga102-bot/descarga/releases/latest/download/DescargAV.apk
- **Código y compilación:** carpeta [`android/`](android/README.md).

Es un WebView nativo ligero (~34 KB) sin frameworks. Requiere Android 7.0 o superior, conexión a internet y permiso para instalar apps de origen desconocido.

## Descargar el proyecto completo

- ZIP del código fuente: https://github.com/marceloaliaga102-bot/descarga/archive/refs/heads/main.zip

## Estructura

```
.
├── index.html          # Interfaz en español
├── assets/
│   ├── styles.css      # Sistema visual y animaciones
│   └── app.js          # Validación, vista previa y descarga
├── api/
│   ├── info.js         # Metadatos del video
│   ├── download.js     # Proxy de descarga en streaming
│   └── _lib/youtube.js # Utilidades compartidas
├── dev-server.mjs      # Servidor local para desarrollo
├── vercel.json
└── package.json
```

## Desarrollo local

Requiere Node.js 22 o superior.

```bash
node dev-server.mjs
```

Abre `http://localhost:4173`.

El servidor local emula el enrutamiento de `api/` y sirve los archivos estáticos, así que el flujo completo de vista previa y descarga funciona igual que en Vercel.

## Despliegue

El proyecto está pensado para Vercel. La configuración fija la región `iad1` y un límite de 300 s por función.

```bash
vercel --prod
```

## Notas

- La conversión la realiza el servicio público [XCASPER](https://ytv.xcasper.space). No hay claves ni cuentas asociadas.
- Descarga únicamente contenido propio o para el que tengas permiso. Respeta los derechos de autor y los términos de YouTube.
- Este proyecto no está afiliado a YouTube ni a Google.
