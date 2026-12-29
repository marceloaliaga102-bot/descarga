(() => {
  "use strict";

  document.documentElement.classList.add("js");

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    header: $(".header"),
    form: $("#form"),
    url: $("#url"),
    field: $("#field"),
    fieldNote: $("#field-note"),
    paste: $("#paste"),
    pasteLabel: $("#paste-label"),
    preview: $("#preview"),
    previewMedia: $("#preview-media"),
    previewImg: $("#preview-img"),
    previewTitle: $("#preview-title"),
    previewAuthor: $("#preview-author"),
    clear: $("#clear"),
    format: $("#format"),
    formatButtons: $$(".segmented__btn"),
    quality: $("#quality"),
    qualityButtons: $$(".quality__btn"),
    qualityValue: $("#quality-value"),
    cta: $("#cta"),
    ctaLabel: $("#cta-label"),
    notice: $("#notice"),
    noticeTitle: $("#notice-title"),
    noticeSub: $("#notice-sub"),
    noticeLink: $("#notice-link"),
    frame: $("#descarga-frame"),
    year: $("#year"),
  };

  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  const QUALITY = {
    mp3: [
      { value: "128", label: "128", full: "128 kbps", hint: "Ligera" },
      { value: "256", label: "256", full: "256 kbps", hint: "Equilibrada" },
      { value: "320", label: "320", full: "320 kbps", hint: "Alta" },
    ],
    mp4: [
      { value: "360", label: "360p", full: "360p", hint: "Ligera" },
      { value: "720", label: "720p", full: "720p", hint: "HD" },
      { value: "1080", label: "1080p", full: "1080p", hint: "Full HD" },
    ],
  };

  const state = {
    id: null,
    format: "mp3",
    selected: { mp3: "320", mp4: "720" },
    info: null,
    unavailable: false,
    infoRequest: 0,
    infoAbort: null,
    infoTimer: null,
    downloadTimers: [],
    downloading: false,
  };

  function parseYouTube(input) {
    if (!input) return null;
    let value = String(input).trim().replace(/^<|>$/g, "");
    if (!value) return null;

    if (VIDEO_ID_RE.test(value)) return { id: value, url: `https://www.youtube.com/watch?v=${value}` };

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
    } else if (host === "youtube.com" || host === "music.youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (url.pathname === "/watch" || url.pathname === "/watch/") {
        id = url.searchParams.get("v");
      } else if (["shorts", "embed", "live", "v"].includes(parts[0] || "")) {
        id = parts[1] || null;
      }
    } else if (host.endsWith(".youtube.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") id = parts[1] || null;
      if (!id && url.pathname === "/watch") id = url.searchParams.get("v");
    }

    if (!id || !VIDEO_ID_RE.test(id)) return null;
    return { id, url: `https://www.youtube.com/watch?v=${id}` };
  }

  function watchUrl(id) {
    return `https://www.youtube.com/watch?v=${id}`;
  }

  function ctaText() {
    return `Descargar ${state.format.toUpperCase()}`;
  }

  function setNote(text = "", kind = "") {
    els.fieldNote.textContent = text;
    els.fieldNote.className = "field-note";
    if (kind) els.fieldNote.classList.add(`is-${kind}`);
  }

  function setFieldError(text) {
    els.field.classList.add("is-invalid");
    els.field.setAttribute("aria-invalid", "true");
    setNote(text, "error");
  }

  function clearFieldError() {
    els.field.classList.remove("is-invalid");
    els.field.removeAttribute("aria-invalid");
    if (els.fieldNote.classList.contains("is-error")) setNote("");
  }

  function resetNotice() {
    state.downloadTimers.forEach((timer) => window.clearTimeout(timer));
    state.downloadTimers = [];
    state.downloading = false;
    els.notice.hidden = true;
    els.noticeLink.hidden = true;
    els.cta.classList.remove("is-loading");
    els.cta.removeAttribute("aria-busy");
    els.ctaLabel.textContent = ctaText();
  }

  function updateQuality() {
    const options = QUALITY[state.format];
    const selected = state.selected[state.format];
    let activeIndex = options.findIndex((option) => option.value === selected);
    if (activeIndex < 0) activeIndex = options.length - 1;

    els.quality.dataset.format = state.format;

    els.qualityButtons.forEach((button, index) => {
      const option = options[index];
      const active = index === activeIndex;
      button.dataset.value = option.value;
      button.textContent = option.label;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
      button.tabIndex = active ? 0 : -1;
    });

    els.quality.style.setProperty("--active", String(activeIndex));

    const option = options[activeIndex];
    els.qualityValue.textContent = `${option.full} · ${option.hint}`;

    state.selected[state.format] = option.value;
  }

  function setFormat(format) {
    if (format !== "mp3" && format !== "mp4") return;
    if (state.format === format) return;
    state.format = format;

    els.formatButtons.forEach((button) => {
      const active = button.dataset.format === format;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });

    els.format.dataset.active = format;
    els.ctaLabel.textContent = ctaText();
    updateQuality();
    resetNotice();
  }

  function renderPreview(info) {
    if (!info) {
      els.preview.hidden = true;
      els.previewImg.removeAttribute("src");
      els.previewMedia.removeAttribute("href");
      return;
    }

    const link = info.watchUrl || watchUrl(state.id);
    els.previewMedia.href = link;
    els.previewImg.src =
      info.thumbnail || `https://i.ytimg.com/vi/${state.id}/hqdefault.jpg`;
    els.previewImg.alt = info.title ? `Miniatura de ${info.title}` : "Miniatura del video";
    els.previewTitle.textContent = info.title || "Video de YouTube";
    els.previewTitle.href = link;
    els.previewAuthor.textContent = info.author || "YouTube";
    els.preview.hidden = false;
  }

  function clearPreview() {
    state.info = null;
    renderPreview(null);
  }

  async function loadInfo(id) {
    const ticket = ++state.infoRequest;
    if (state.infoAbort) state.infoAbort.abort();
    const controller = new AbortController();
    state.infoAbort = controller;

    try {
      const response = await fetch(`/api/info?url=${encodeURIComponent(watchUrl(id))}`, {
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      if (response.status === 404) {
        if (ticket !== state.infoRequest || state.id !== id) return;
        state.info = null;
        state.unavailable = true;
        renderPreview(null);
        setNote(
          "No encontramos este video. Comprueba que sea público o esté disponible.",
          "error"
        );
        return;
      }

      if (!response.ok) throw new Error(`info ${response.status}`);
      const data = await response.json();
      if (ticket !== state.infoRequest || state.id !== id) return;
      state.info = data;
      state.unavailable = false;
      renderPreview(data);
      if (els.fieldNote.textContent === "Buscando el video…") setNote("");
    } catch (error) {
      if (controller.signal.aborted || ticket !== state.infoRequest || state.id !== id) return;
      state.info = null;
      state.unavailable = false;
      renderPreview({
        title: "Video de YouTube",
        author: "YouTube",
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        watchUrl: watchUrl(id),
      });
      if (els.fieldNote.textContent === "Buscando el video…") setNote("");
    }
  }

  function scheduleInfo() {
    const parsed = parseYouTube(els.url.value);

    if (!parsed) {
      window.clearTimeout(state.infoTimer);
      if (state.infoAbort) state.infoAbort.abort();
      state.infoRequest += 1;
      state.id = null;
      state.unavailable = false;
      clearPreview();
      clearFieldError();
      resetNotice();
      return;
    }

    clearFieldError();
    const changed = state.id !== parsed.id;
    state.id = parsed.id;

    if (changed) {
      window.clearTimeout(state.infoTimer);
      if (state.infoAbort) state.infoAbort.abort();
      state.infoRequest += 1;
      state.unavailable = false;
      clearPreview();
      resetNotice();
      setNote("Buscando el video…");
      state.infoTimer = window.setTimeout(() => loadInfo(parsed.id), 350);
    }
  }

  function handlePaste() {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      els.url.focus();
      setNote("Mantén pulsado el campo y elige Pegar.", "error");
      return;
    }

    navigator.clipboard
      .readText()
      .then((text) => {
        const parsed = parseYouTube(text);
        if (!text || !text.trim()) {
          els.url.focus();
          setNote("Tu portapapeles está vacío.", "error");
          return;
        }
        if (!parsed) {
          els.url.focus();
          setNote("Eso no parece un enlace de YouTube.", "error");
          return;
        }

        els.url.value = text.trim();
        scheduleInfo();
        els.paste.classList.add("is-copied");
        els.pasteLabel.textContent = "Pegado";
        setNote("Enlace pegado. Elige formato y descarga.", "ok");
        window.setTimeout(() => {
          els.paste.classList.remove("is-copied");
          els.pasteLabel.textContent = "Pegar";
          if (els.fieldNote.classList.contains("is-ok")) setNote("");
        }, 2800);
      })
      .catch(() => {
        els.url.focus();
        setNote("No pudimos leer el portapapeles. Pégalo con Ctrl + V.", "error");
      });
  }

  function startDownload(url) {
    if (state.downloading) return;
    state.downloading = true;
    state.downloadTimers.forEach((timer) => window.clearTimeout(timer));
    state.downloadTimers = [];

    els.cta.classList.add("is-loading");
    els.cta.setAttribute("aria-busy", "true");
    els.ctaLabel.textContent = "Preparando tu archivo…";

    els.notice.hidden = false;
    els.noticeTitle.textContent = "Preparando tu archivo…";
    els.noticeSub.textContent = "Estamos convirtiendo el video. Esto puede tardar unos segundos.";
    els.noticeLink.hidden = true;
    els.noticeLink.href = url;

    const cacheBuster = `${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
    const target = `${url}${cacheBuster}`;

    let handledByApp = false;
    if (window.DescargAVApp && typeof window.DescargAVApp.download === "function") {
      try {
        const title = (state.info && state.info.title) || "video";
        window.DescargAVApp.download(target, `DescargAV - ${title}.${state.format}`);
        handledByApp = true;
      } catch {
        handledByApp = false;
      }
    }

    if (!handledByApp) {
      try {
        els.frame.src = target;
      } catch {
        window.location.href = target;
      }
    }

    state.downloadTimers.push(
      window.setTimeout(() => {
        state.downloading = false;
        els.cta.classList.remove("is-loading");
        els.cta.removeAttribute("aria-busy");
        els.ctaLabel.textContent = ctaText();
      }, 2600)
    );

    state.downloadTimers.push(
      window.setTimeout(() => {
        els.noticeSub.textContent = "Los videos largos pueden tardar un poco más.";
        els.noticeLink.hidden = false;
      }, 6500)
    );

    state.downloadTimers.push(
      window.setTimeout(() => {
        els.noticeTitle.textContent = "Tu archivo se está preparando";
        els.noticeSub.textContent = "Si la descarga no inicia, usa el enlace manual.";
        els.noticeLink.hidden = false;
      }, 26000)
    );
  }

  function submit(event) {
    event.preventDefault();
    const parsed = parseYouTube(els.url.value);

    if (!parsed) {
      setFieldError("Pega un enlace válido de YouTube para continuar.");
      els.field.classList.remove("is-invalid");
      void els.field.offsetWidth;
      els.field.classList.add("is-invalid");
      els.url.focus();
      return;
    }

    if (state.unavailable) {
      setFieldError("No encontramos este video. Comprueba el enlace o usa otro video.");
      els.url.focus();
      return;
    }

    if (!state.info) loadInfo(parsed.id);

    const quality = state.selected[state.format];
    const url = `/api/download?id=${encodeURIComponent(parsed.id)}&format=${state.format}&quality=${encodeURIComponent(quality)}`;
    startDownload(url);
  }

  function bindRadioKeys(container, buttons) {
    container.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const current = buttons.findIndex((button) => button.classList.contains("is-active"));
      if (current < 0) return;

      event.preventDefault();
      const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      const next = buttons[(current + direction + buttons.length) % buttons.length];
      next.focus();
      next.click();
    });
  }

  function init() {
    if (els.year) els.year.textContent = String(new Date().getFullYear());

    els.format.dataset.active = state.format;
    updateQuality();

    els.url.addEventListener("input", () => {
      clearFieldError();
      scheduleInfo();
    });

    els.url.addEventListener("blur", () => {
      const value = els.url.value.trim();
      if (value && !parseYouTube(value)) {
        setFieldError("Ese enlace no es de YouTube. Revisa la URL e inténtalo de nuevo.");
      }
    });

    els.paste.addEventListener("click", handlePaste);

    els.clear.addEventListener("click", () => {
      els.url.value = "";
      state.id = null;
      state.unavailable = false;
      clearPreview();
      clearFieldError();
      resetNotice();
      setNote("");
      els.url.focus();
    });

    els.formatButtons.forEach((button) => {
      button.addEventListener("click", () => setFormat(button.dataset.format));
    });

    els.qualityButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const value = button.dataset.value;
        if (!value) return;
        state.selected[state.format] = value;
        updateQuality();
        resetNotice();
      });
    });

    els.form.addEventListener("submit", submit);
    bindRadioKeys(els.format, els.formatButtons);
    bindRadioKeys(els.quality, els.qualityButtons);

    const params = new URLSearchParams(window.location.search);
    const prefill = params.get("url");
    if (prefill) {
      els.url.value = prefill;
      scheduleInfo();
    }

    const onScroll = () => {
      els.header.classList.toggle("is-scrolled", window.scrollY > 10);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const revealItems = $$("[data-reveal]");
    const canObserve = "IntersectionObserver" in window;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canObserve || reduced) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.14, rootMargin: "0px 0px -7% 0px" }
      );
      revealItems.forEach((item) => observer.observe(item));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
