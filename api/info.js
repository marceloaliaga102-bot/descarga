"use strict";

const { parseVideoId, fetchInfo } = require("./_lib/youtube");

module.exports = async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({
      error: "method_not_allowed",
      message: "Usa GET para consultar un video.",
    });
  }

  const raw = req.query.url || req.query.id;
  const id = parseVideoId(raw);

  if (!id) {
    return res.status(400).json({
      error: "invalid_url",
      message: "El enlace no parece ser un video de YouTube.",
    });
  }

  const info = await fetchInfo(id);

  if (info.unavailable) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(404).json({
      error: "video_unavailable",
      message: "No encontramos este video. Comprueba que sea público o esté disponible.",
    });
  }

  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  return res.status(200).json(info);
};
