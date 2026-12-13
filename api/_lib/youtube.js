"use strict";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`;
}

function parseVideoId(input) {
  if (!input) return null;
  let value = String(input).trim().replace(/^<|>$/g, "");
  if (!value) return null;

  if (VIDEO_ID_RE.test(value)) return value;

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;

  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (!/^https?:$/i.test(url.protocol)) return null;

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let id = null;

  if (host === "youtu.be") {
    id = url.pathname.split("/").filter(Boolean)[0] || null;
  } else if (
    host === "youtube.com" ||
    host === "music.youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/watch" || url.pathname === "/watch/") {
      id = url.searchParams.get("v");
    } else if (["shorts", "embed", "live", "v"].includes(parts[0] || "")) {
      id = parts[1] || null;
    }
  } else if (host.endsWith(".youtube.com")) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (["shorts", "embed", "live"].includes(parts[0] || "")) id = parts[1] || null;
    if (!id && (url.pathname === "/watch" || url.pathname === "/watch/")) {
      id = url.searchParams.get("v");
    }
  }

  return id && VIDEO_ID_RE.test(id) ? id : null;
}

function fallbackInfo(id) {
  return {
    id,
    title: "Video de YouTube",
    author: "YouTube",
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    watchUrl: watchUrl(id),
    provider: "youtube",
  };
}

async function fetchInfo(id) {
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    watchUrl(id)
  )}&format=json`;

  try {
    const response = await fetch(endpoint, {
      headers: {
        accept: "application/json",
        "accept-language": "es-ES,es;q=0.9,en;q=0.8",
        "user-agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(6000),
    });

    if (response.status === 400 || response.status === 404) {
      return { id, unavailable: true, status: response.status };
    }

    if (!response.ok) return fallbackInfo(id);

    const data = await response.json();
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const author = typeof data.author_name === "string" ? data.author_name.trim() : "";

    return {
      id,
      title: (title || "Video de YouTube").slice(0, 300),
      author: (author || "YouTube").slice(0, 160),
      thumbnail:
        typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")
          ? data.thumbnail_url
          : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      watchUrl: watchUrl(id),
      provider: "youtube",
    };
  } catch {
    return fallbackInfo(id);
  }
}

function safeFilename(value) {
  let name = String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .trim();

  if (!name) name = "Video de YouTube";
  if (name.length > 110) name = `${name.slice(0, 109).trim()}…`;
  return name;
}

module.exports = {
  VIDEO_ID_RE,
  parseVideoId,
  watchUrl,
  fetchInfo,
  safeFilename,
};
