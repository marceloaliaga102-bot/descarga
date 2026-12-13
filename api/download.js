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

module.exports = async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({
      error: "method_not_allowed",
      message: "Usa GET para descargar un archivo.",
    });
  }

  const id = parseVideoId(req.query.id);
  const format = String(req.query.format || "mp3").toLowerCase();
  const quality = String(req.query.quality || (format === "mp3" ? "320" : "720"));

  if (!id || !ALLOWED[format] || !ALLOWED[format].has(quality)) {
    return res.status(400).json({
      error: "invalid_request",
      message: "El enlace, el formato o la calidad no son válidos.",
    });
  }

  const infoPromise = fetchInfo(id).catch(() => null);

  const upstreamUrl =
    format === "mp3"
      ? `${XCASPER}/api/download/${encodeURIComponent(id)}?format=mp3&bitrate=${quality}`
      : `${XCASPER}/api/download/${encodeURIComponent(id)}?format=mp4&quality=${quality}`;

  const controller = new AbortController();
  const headerTimeout = setTimeout(() => controller.abort(), 240000);

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      redirect: "follow",
      headers: {
        accept: "audio/*,video/*,application/octet-stream,*/*",
        "accept-language": "es-ES,es;q=0.9,en;q=0.8",
        referer: `${XCASPER}/`,
        "user-agent": USER_AGENT,
      },
      signal: controller.signal,
    });
  } catch {
    clearTimeout(headerTimeout);
    return res.status(504).json({
      error: "upstream_timeout",
      message: "El conversor tardó demasiado. Inténtalo de nuevo.",
    });
  }

  clearTimeout(headerTimeout);

  const contentType = upstream.headers.get("content-type") || "";
  const isMedia =
    upstream.ok &&
    (contentType.startsWith("audio/") ||
      contentType.startsWith("video/") ||
      contentType === "application/octet-stream");

  if (!isMedia) {
    let detail = "";
    try {
      detail = (await upstream.text()).slice(0, 240);
    } catch {
      detail = "";
    }

    return res.status(502).json({
      error: "conversion_failed",
      message:
        "No pudimos preparar este video. Comprueba que sea público e inténtalo otra vez.",
      detail: detail || null,
    });
  }

  const info = await infoPromise;
  const ext = format;
  const prettyName = `Descarga - ${safeFilename(info && info.title)}.${ext}`;
  const asciiName = `descarga-${id}.${ext}`;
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
