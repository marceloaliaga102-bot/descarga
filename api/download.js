"use strict";

const { Readable } = require("node:stream");
const { parseVideoId, fetchInfo, safeFilename } = require("./_lib/youtube");

const XCASPER = "https://ytv.xcasper.space";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ALLOWED = {
  mp3: new Set(["128", "256", "320"]),
  mp4: new Set(["360", "720", "1080"]),
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function errorPage(message) {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#08090c" />
    <title>No pudimos preparar tu archivo — DescargAV</title>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background:
          radial-gradient(900px 500px at 12% -12%, rgba(216, 255, 102, 0.12), transparent 62%),
          #08090c;
        color: #f3f4ee;
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
        line-height: 1.55;
        -webkit-font-smoothing: antialiased;
      }
      main {
        width: min(520px, 100%);
        padding: 42px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 26px;
        background: linear-gradient(160deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.02));
        box-shadow: 0 46px 90px -46px rgba(0, 0, 0, 0.95);
      }
      .brand { display: flex; align-items: center; gap: 11px; }
      .mark {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 12px;
        background: #d8ff66;
        color: #090a06;
        box-shadow: 0 12px 30px -14px rgba(216, 255, 102, 0.8);
      }
      .mark svg { width: 22px; height: 22px; }
      .name { font-size: 22px; font-weight: 800; letter-spacing: -0.055em; }
      .name span { color: #d8ff66; }
      .kicker {
        margin: 35px 0 10px;
        color: #d8ff66;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.16em;
        text-transform: uppercase;
      }
      h1 {
        margin: 0;
        font-size: 32px;
        font-weight: 700;
        letter-spacing: -0.035em;
        line-height: 1.15;
      }
      .message {
        margin: 14px 0 0;
        color: #9a9d94;
        font-size: 14px;
      }
      .back {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        margin-top: 30px;
        padding: 13px 20px;
        border-radius: 12px;
        background: #d8ff66;
        color: #090a06;
        font-size: 12.5px;
        font-weight: 800;
        text-decoration: none;
        transition: background 0.2s ease, transform 0.2s ease;
      }
      .back:hover { background: #e5ff94; transform: translateY(-1px); }
      @media (max-width: 520px) {
        main { padding: 28px; }
        h1 { font-size: 27px; }
      }
    </style>
  </head>
  <body>
    <main>
      <div class="brand">
        <span class="mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M12 3.5v11m0 0 4.4-4.4M12 14.5 7.6 10.1M4.5 19.5h15" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <span class="name">Descarg<span>AV</span></span>
      </div>
      <p class="kicker">Algo no salió bien</p>
      <h1>No pudimos preparar tu archivo.</h1>
      <p class="message">${escapeHtml(message)}</p>
      <a class="back" href="/">Volver a DescargAV</a>
    </main>
  </body>
</html>`;
}

function sendError(req, res, status, code, message) {
  if (String(req.headers.accept || "").includes("text/html")) {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(errorPage(message));
    return;
  }

  return res.status(status).json({ error: code, message });
}

module.exports = async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendError(req, res, 405, "method_not_allowed", "Usa GET para descargar un archivo.");
  }

  const id = parseVideoId(req.query.id);
  const format = String(req.query.format || "mp3").toLowerCase();
  const quality = String(req.query.quality || (format === "mp3" ? "320" : "720"));

  if (!id || !ALLOWED[format] || !ALLOWED[format].has(quality)) {
    return sendError(
      req,
      res,
      400,
      "invalid_request",
      "El enlace, el formato o la calidad no son válidos."
    );
  }

  let info = await fetchInfo(id).catch(() => null);

  if (info && info.unavailable) {
    return sendError(
      req,
      res,
      404,
      "video_unavailable",
      "No encontramos este video. Comprueba que sea público o esté disponible."
    );
  }

  const upstreamUrl =
    format === "mp3"
      ? `${XCASPER}/api/download/${encodeURIComponent(id)}?format=mp3&bitrate=${quality}`
      : `${XCASPER}/api/download/${encodeURIComponent(id)}?format=mp4&quality=${quality}`;

  let upstream = null;
  let contentType = "";
  let isMedia = false;

  // One retry absorbs transient converter failures without exceeding the
  // 300 s function limit (210 s + 70 s across both header waits).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const headerTimeout = setTimeout(() => controller.abort(), attempt === 0 ? 210000 : 70000);

    try {
      const response = await fetch(upstreamUrl, {
        redirect: "follow",
        headers: {
          accept: "audio/*,video/*,application/octet-stream,*/*",
          "accept-language": "es-ES,es;q=0.9,en;q=0.8",
          referer: `${XCASPER}/`,
          "user-agent": USER_AGENT,
        },
        signal: controller.signal,
      });
      clearTimeout(headerTimeout);

      const type = response.headers.get("content-type") || "";
      const media =
        response.ok &&
        (type.startsWith("audio/") ||
          type.startsWith("video/") ||
          type === "application/octet-stream");

      if (media) {
        upstream = response;
        contentType = type;
        isMedia = true;
        break;
      }

      try {
        await response.body?.cancel();
      } catch {
        // The upstream response is already closed.
      }
    } catch {
      clearTimeout(headerTimeout);

      if (attempt === 1) {
        return sendError(
          req,
          res,
          504,
          "upstream_timeout",
          "El conversor tardó demasiado. Inténtalo de nuevo en unos minutos."
        );
      }
    }
  }

  if (!isMedia || !upstream) {
    return sendError(
      req,
      res,
      502,
      "conversion_failed",
      "No pudimos preparar este video con el conversor. Prueba otra calidad o inténtalo de nuevo en unos minutos."
    );
  }

  const ext = format;
  const prettyName = `DescargAV - ${safeFilename(info && info.title)}.${ext}`;
  const asciiName = `descargav-${id}.${ext}`;
  const mime = contentType.split(";")[0].trim() || (format === "mp3" ? "audio/mpeg" : "video/mp4");

  res.statusCode = 200;
  res.setHeader("Content-Type", mime);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(prettyName)}`
  );
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");

  const contentLength = upstream.headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength)) {
    res.setHeader("Content-Length", contentLength);
  }

  if (!upstream.body) {
    res.end();
    return;
  }

  const stream = Readable.fromWeb(upstream.body);

  res.on("close", () => {
    if (!res.writableEnded) {
      try {
        upstream.body.cancel();
      } catch {
        // The response is already closed.
      }
    }
  });

  stream.on("error", () => {
    try {
      res.destroy();
    } catch {
      // Nothing else to clean up.
    }
  });

  stream.pipe(res);
};
