/* =========================================================
   CASETTA BOOTH — app logic
   No build step, no backend — everything runs in the browser.
   ========================================================= */

(() => {
  "use strict";

  /* ---------- constants ---------- */
  // CSS strings — used ONLY for the live viewfinder preview (a plain CSS
  // filter on the <video> element, which every browser handles fine).
  const FILTERS = {
    none:    "none",
    vintage: "sepia(0.35) saturate(1.3) contrast(1.05) brightness(1.05)",
    bw:      "grayscale(1) contrast(1.1)",
    sepia:   "sepia(0.6) contrast(1.05)",
    dreamy:  "brightness(1.08) saturate(0.85) contrast(0.95) blur(0.4px)",
    vivid:   "saturate(1.6) contrast(1.15)"
  };

  // The SAME effects, but as manual per-pixel operations — used when we
  // actually bake a filter into a captured photo. Canvas's built-in
  // ctx.filter is unreliable on drawImage() in Safari/iOS, so we don't
  // depend on it at all for the real capture; this runs identically on
  // every browser.
  const FILTER_OPS = {
    none: [],
    vintage: [
      { type: "sepia", amount: 0.35 },
      { type: "saturate", amount: 1.3 },
      { type: "contrast", amount: 1.05 },
      { type: "brightness", amount: 1.05 }
    ],
    bw: [
      { type: "grayscale", amount: 1 },
      { type: "contrast", amount: 1.1 }
    ],
    sepia: [
      { type: "sepia", amount: 0.6 },
      { type: "contrast", amount: 1.05 }
    ],
    dreamy: [
      { type: "brightness", amount: 1.08 },
      { type: "saturate", amount: 0.85 },
      { type: "contrast", amount: 0.95 }
    ],
    vivid: [
      { type: "saturate", amount: 1.6 },
      { type: "contrast", amount: 1.15 }
    ]
  };

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v;
  }

  // Applies a sequence of simple color operations to every pixel, in order —
  // mirrors how CSS chains filter functions, just done by hand.
  function applyFilterToImageData(imageData, filterKey) {
    const ops = FILTER_OPS[filterKey] || [];
    if (!ops.length) return imageData;
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i], g = data[i + 1], b = data[i + 2];
      for (const op of ops) {
        const amt = op.amount;
        if (op.type === "sepia") {
          const sr = r * 0.393 + g * 0.769 + b * 0.189;
          const sg = r * 0.349 + g * 0.686 + b * 0.168;
          const sb = r * 0.272 + g * 0.534 + b * 0.131;
          r = r * (1 - amt) + sr * amt;
          g = g * (1 - amt) + sg * amt;
          b = b * (1 - amt) + sb * amt;
        } else if (op.type === "grayscale") {
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = r * (1 - amt) + lum * amt;
          g = g * (1 - amt) + lum * amt;
          b = b * (1 - amt) + lum * amt;
        } else if (op.type === "saturate") {
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = lum + (r - lum) * amt;
          g = lum + (g - lum) * amt;
          b = lum + (b - lum) * amt;
        } else if (op.type === "contrast") {
          r = (r - 128) * amt + 128;
          g = (g - 128) * amt + 128;
          b = (b - 128) * amt + 128;
        } else if (op.type === "brightness") {
          r *= amt;
          g *= amt;
          b *= amt;
        }
      }
      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
    }
    return imageData;
  }

  // Cheap separable box blur — only used for the "dreamy" filter's soft look.
  function boxBlurImageData(imageData, width, height, radius) {
    if (!radius) return imageData;
    const src = imageData.data;
    const temp = new Uint8ClampedArray(src.length);
    const out = new Uint8ClampedArray(src.length);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0, a = 0, count = 0;
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const idx = (y * width + xx) * 4;
          r += src[idx]; g += src[idx + 1]; b += src[idx + 2]; a += src[idx + 3]; count++;
        }
        const idx = (y * width + x) * 4;
        temp[idx] = r / count; temp[idx + 1] = g / count; temp[idx + 2] = b / count; temp[idx + 3] = a / count;
      }
    }
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        let r = 0, g = 0, b = 0, a = 0, count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          const idx = (yy * width + x) * 4;
          r += temp[idx]; g += temp[idx + 1]; b += temp[idx + 2]; a += temp[idx + 3]; count++;
        }
        const idx = (y * width + x) * 4;
        out[idx] = r / count; out[idx + 1] = g / count; out[idx + 2] = b / count; out[idx + 3] = a / count;
      }
    }
    imageData.data.set(out);
    return imageData;
  }

  const THEMES = {
    creamDream: { bg: "#F5EDE1", border: "#4A2C2A", text: "#4A2C2A", stamp: "#C4767C" },
    retroRose:  { bg: "#F1D3D8", border: "#7A3B3B", text: "#7A3B3B", stamp: "#7A3B3B" },
    monoNoir:   { bg: "#1c1a19", border: "#efe9df", text: "#efe9df", stamp: "#efe9df" },
    mintDiner:  { bg: "#DCEBDD", border: "#C0574B", text: "#2E2320", stamp: "#C0574B" },
    newspaper:  { bg: "#EDE6D6", border: "#1a1a1a", text: "#1a1a1a", stamp: "#1a1a1a" }
  };

  // Two short, original lines of "filler copy" for the gazette theme's
  // column text — written for this project, not lifted from anywhere.
  const GAZETTE_COPY = [
    "Wanted: bright smiles for today's edition. Step inside, strike a pose, and let the flash do the rest — no appointment necessary, no film ever wasted twice.",
    "Correspondents report soft light, a few seconds per sitting, and a strip fresh enough to still feel warm by the time it reaches your pocket."
  ];

  const STICKERS = ["🐻", "🐱", "🌸", "✨", "🐧", "🍒", "☕", "🎀", "🍓", "⭐"];

  const SIZE_SCALE = { small: 0.72, medium: 1, large: 1.35 };

  // capture aspect (portrait) — width:height
  const CAP_W = 720, CAP_H = 864;

  /* ---------- state ---------- */
  const state = {
    count: 4,
    layout: "strip",
    size: "medium",
    theme: "creamDream",
    filter: "none",
    stickers: true,
    shots: [],           // dataURLs, already filtered/mirrored/cropped
    baseStripDataUrl: null,
    stream: null,
    musicObjectUrl: null,
    ambientTimer: null,
    audioCtx: null
  };

  /* ---------- element refs ---------- */
  const el = (id) => document.getElementById(id);
  const screens = {
    setup: el("screen-setup"),
    booth: el("screen-booth"),
    printing: el("screen-printing"),
    review: el("screen-review")
  };

  function showScreen(name) {
    Object.values(screens).forEach((s) => (s.dataset.active = "false"));
    screens[name].dataset.active = "true";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* =========================================================
     SETUP SCREEN — option pickers
     ========================================================= */
  function wirePillGroup(selector, stateKey, onChange) {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.parentElement.querySelectorAll(".pill, .swatch, .filter-chip").forEach((b) =>
          b.classList.remove("is-active")
        );
        btn.classList.add("is-active");
        state[stateKey] = btn.dataset.value;
        if (onChange) onChange(btn.dataset.value);
      });
    });
  }

  wirePillGroup('[data-option="count"] .pill', "count", (v) => (state.count = parseInt(v, 10)));
  wirePillGroup('[data-option="layout"] .pill', "layout");
  wirePillGroup('[data-option="size"] .pill', "size");
  wirePillGroup('[data-option="theme"] .swatch', "theme", (v) => {
    const input = el("caption-input");
    if (v === "newspaper") {
      input.placeholder = "type today's headline…";
    } else {
      input.placeholder = "write a little caption for the bottom…";
    }
  });
  wirePillGroup('[data-option="filter"] .filter-chip', "filter", (v) => {
    const video = el("video");
    video.style.filter = FILTERS[v] || "none";
  });

  el("toggle-stickers").addEventListener("change", (e) => {
    state.stickers = e.target.checked;
  });

  /* ---- music ---- */
  const bgAudio = el("bg-audio");
  el("music-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (state.musicObjectUrl) URL.revokeObjectURL(state.musicObjectUrl);
    state.musicObjectUrl = URL.createObjectURL(file);
    bgAudio.src = state.musicObjectUrl;
    el("music-filename").textContent = "🎶 " + file.name;
    stopAmbientChime();
    if (el("toggle-music").checked) bgAudio.play().catch(() => {});
  });

  el("toggle-music").addEventListener("change", (e) => {
    if (e.target.checked) {
      if (state.musicObjectUrl) {
        bgAudio.play().catch(() => {});
      } else {
        startAmbientChime();
      }
    } else {
      bgAudio.pause();
      stopAmbientChime();
    }
  });

  // gentle generative chime fallback so the booth never feels silent
  function startAmbientChime() {
    if (state.ambientTimer) return;
    try {
      state.audioCtx = state.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    } catch (err) {
      return; // audio not available, fail quietly
    }
    const scale = [261.6, 293.7, 329.6, 392.0, 440.0]; // C pentatonic-ish
    const playNote = () => {
      const ctx = state.audioCtx;
      if (ctx.state === "suspended") ctx.resume();
      const freq = scale[Math.floor(Math.random() * scale.length)];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.15);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.5);
    };
    playNote();
    state.ambientTimer = setInterval(playNote, 1800);
  }
  function stopAmbientChime() {
    if (state.ambientTimer) {
      clearInterval(state.ambientTimer);
      state.ambientTimer = null;
    }
  }
  // start the default ambient chime once the user has interacted (autoplay policies)
  document.addEventListener(
    "click",
    () => {
      if (el("toggle-music").checked && !state.musicObjectUrl && !state.ambientTimer) {
        startAmbientChime();
      }
    },
    { once: true }
  );

  /* =========================================================
     ENTER THE BOOTH — camera setup
     ========================================================= */
  el("btn-enter-booth").addEventListener("click", async () => {
    el("camera-hint").textContent = "asking your browser for camera access…";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false
      });
      state.stream = stream;
      const video = el("video");
      video.srcObject = stream;
      video.style.filter = FILTERS[state.filter] || "none";
      state.shots = [];
      el("rail-shots").innerHTML = "";
      el("shot-total").textContent = state.count;
      showScreen("booth");
      await video.play();
      runCaptureSequence();
    } catch (err) {
      el("camera-hint").textContent =
        "couldn't reach your camera (" + err.message + "). Check your browser's camera permission and try again.";
    }
  });

  el("btn-cancel-booth").addEventListener("click", () => {
    stopCamera();
    showScreen("setup");
  });

  function stopCamera() {
    if (state.stream) {
      state.stream.getTracks().forEach((t) => t.stop());
      state.stream = null;
    }
  }

  /* ---------- capture sequence ---------- */
  function sleep(ms) {
    return new Promise((res) => setTimeout(res, ms));
  }

  async function runCaptureSequence() {
    for (let i = 0; i < state.count; i++) {
      el("shot-current").textContent = i + 1;
      await countdownOnce();
      flashAndCapture();
      await sleep(900);
    }
    stopCamera();
    await sleep(200);
    await buildAndShowPrint();
  }

  async function countdownOnce() {
    const layer = el("countdown-layer");
    const beats = ["3", "2", "1", "smile :)"];
    for (const beat of beats) {
      layer.innerHTML = `<span>${beat}</span>`;
      await sleep(650);
    }
    layer.innerHTML = "";
  }

  function flashAndCapture() {
    const flash = el("flash-layer");
    flash.classList.remove("flash");
    void flash.offsetWidth; // restart animation
    flash.classList.add("flash");

    const dataUrl = captureFrame();
    state.shots.push(dataUrl);

    const img = document.createElement("img");
    img.src = dataUrl;
    el("rail-shots").prepend(img);
  }

  function captureFrame() {
    const video = el("video");
    const canvas = el("work-canvas");
    canvas.width = CAP_W;
    canvas.height = CAP_H;
    const ctx = canvas.getContext("2d");

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 960;
    const targetAspect = CAP_W / CAP_H;
    const srcAspect = vw / vh;

    let sx, sy, sw, sh;
    if (srcAspect > targetAspect) {
      sh = vh;
      sw = vh * targetAspect;
      sx = (vw - sw) / 2;
      sy = 0;
    } else {
      sw = vw;
      sh = vw / targetAspect;
      sx = 0;
      sy = (vh - sh) / 2;
    }

    ctx.save();
    // mirror horizontally so the saved shot matches what the person saw in the viewfinder
    ctx.translate(CAP_W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, CAP_W, CAP_H);
    ctx.restore();

    // Bake the filter in by hand (not via ctx.filter — unreliable on
    // drawImage in Safari/iOS) so it looks the same on every device.
    if (state.filter !== "none") {
      let imageData = ctx.getImageData(0, 0, CAP_W, CAP_H);
      imageData = applyFilterToImageData(imageData, state.filter);
      if (state.filter === "dreamy") imageData = boxBlurImageData(imageData, CAP_W, CAP_H, 1);
      ctx.putImageData(imageData, 0, 0);
    }

    return canvas.toDataURL("image/jpeg", 0.92);
  }

  /* =========================================================
     COMPOSE THE FINAL STRIP (canvas)
     ========================================================= */
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // draws multi-line text wrapped to maxWidth, returns total height used
  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(" ");
    let line = "";
    const lines = [];
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + " ";
      if (ctx.measureText(testLine).width > maxWidth && n > 0) {
        lines.push(line.trim());
        line = words[n] + " ";
      } else {
        line = testLine;
      }
    }
    lines.push(line.trim());
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
    return lines.length * lineHeight;
  }

  // converts a loaded <img> to a grayscale, slightly higher-contrast
  // off-screen canvas — used so gazette photos always read as "newsprint"
  // no matter which live filter was picked during the shoot.
  function toGrayscaleCanvas(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const cctx = c.getContext("2d");
    cctx.drawImage(img, 0, 0);
    let imageData = cctx.getImageData(0, 0, c.width, c.height);
    imageData = applyFilterToImageData(imageData, "bw");
    cctx.putImageData(imageData, 0, 0);
    return c;
  }

  async function composeStrip(caption) {
    await (document.fonts && document.fonts.ready);

    if (state.theme === "newspaper") return composeGazetteStrip(caption);

    const theme = THEMES[state.theme];
    const scale = SIZE_SCALE[state.size];
    const cols = state.layout === "grid" ? 2 : 1;
    const rows = Math.ceil(state.count / cols);

    const photoW = 260 * scale;
    const photoH = photoW * (CAP_H / CAP_W);
    const pad = photoW * 0.09;
    const topPad = pad * 1.1;
    const footerH = 56 * scale;
    const captionH = caption ? 60 * scale : 0;

    const canvasW = cols * photoW + (cols + 1) * pad;
    const canvasH = topPad + rows * photoH + (rows - 1) * pad * 0.6 + pad + footerH + captionH;

    const canvas = el("export-canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");

    // background
    roundRectPath(ctx, 0, 0, canvasW, canvasH, 18 * scale);
    ctx.fillStyle = theme.bg;
    ctx.fill();

    // load all shot images
    const imgs = await Promise.all(state.shots.slice(0, state.count).map(loadImage));

    imgs.forEach((img, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const x = pad + col * (photoW + pad);
      const y = topPad + row * (photoH + pad * 0.6);

      // photo
      ctx.save();
      roundRectPath(ctx, x, y, photoW, photoH, 8 * scale);
      ctx.clip();
      ctx.drawImage(img, x, y, photoW, photoH);
      ctx.restore();

      // border
      ctx.lineWidth = 3 * scale;
      ctx.strokeStyle = theme.border;
      roundRectPath(ctx, x, y, photoW, photoH, 8 * scale);
      ctx.stroke();

      // sticker
      if (state.stickers) {
        const sticker = STICKERS[(i + state.theme.length) % STICKERS.length];
        ctx.font = `${26 * scale}px sans-serif`;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        const corner = i % 2 === 0 ? x + photoW - 6 * scale : x + 6 * scale;
        ctx.save();
        ctx.translate(corner, y + 8 * scale);
        ctx.rotate(i % 2 === 0 ? 0.25 : -0.25);
        ctx.fillText(sticker, 0, 0);
        ctx.restore();
      }
    });

    // footer: brand + timestamp
    const footerY = topPad + rows * photoH + (rows - 1) * pad * 0.6 + pad + footerH * 0.62;
    ctx.textAlign = "left";
    ctx.fillStyle = theme.stamp;
    ctx.font = `700 ${13 * scale}px 'Space Mono', monospace`;
    ctx.fillText("casetta booth", pad, footerY);

    ctx.textAlign = "right";
    const now = new Date();
    const stamp =
      String(now.getMonth() + 1).padStart(2, "0") +
      "/" +
      String(now.getDate()).padStart(2, "0") +
      "/" +
      now.getFullYear() +
      "  " +
      String(now.getHours() % 12 || 12).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0") +
      (now.getHours() >= 12 ? " PM" : " AM");
    ctx.fillText(stamp, canvasW - pad, footerY);

    // caption
    if (caption) {
      ctx.textAlign = "center";
      ctx.fillStyle = theme.text;
      ctx.font = `italic 700 ${17 * scale}px 'Nunito', sans-serif`;
      ctx.fillText(caption, canvasW / 2, canvasH - captionH / 2 + 6 * scale);
    }

    return canvas.toDataURL("image/png");
  }

  // "Old Gazette" theme — a front-page newspaper layout: masthead,
  // headline (your caption), a grid of grayscale photos, two columns of
  // short filler copy, and a dateline stamp.
  async function composeGazetteStrip(caption) {
    const theme = THEMES.newspaper;
    const scale = SIZE_SCALE[state.size];
    const cols = state.layout === "grid" ? 2 : 1;
    const rows = Math.ceil(state.count / cols);

    const photoW = 260 * scale;
    const photoH = photoW * (CAP_H / CAP_W);
    const pad = photoW * 0.09;

    const mastheadH = 118 * scale;
    const headlineH = 46 * scale;
    const subheadH = 24 * scale;
    const columnGapH = 14 * scale;
    const columnTextH = 92 * scale;
    const footerH = 50 * scale;

    const canvasW = Math.max(cols * photoW + (cols + 1) * pad, 320 * scale);
    const photosH = rows * photoH + (rows - 1) * pad * 0.6;
    const topBlockH = mastheadH + headlineH + subheadH;
    const canvasH = topBlockH + pad + photosH + columnGapH + columnTextH + footerH;

    const canvas = el("export-canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");

    // aged paper background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // top double rule
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(pad * 0.6, 10 * scale);
    ctx.lineTo(canvasW - pad * 0.6, 10 * scale);
    ctx.moveTo(pad * 0.6, 15 * scale);
    ctx.lineTo(canvasW - pad * 0.6, 15 * scale);
    ctx.stroke();

    // masthead title
    ctx.fillStyle = theme.text;
    ctx.textAlign = "center";
    ctx.font = `900 ${34 * scale}px 'Playfair Display', serif`;
    ctx.fillText("THE CASETTA GAZETTE", canvasW / 2, 46 * scale);

    // rule under masthead
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(pad * 0.6, 58 * scale);
    ctx.lineTo(canvasW - pad * 0.6, 58 * scale);
    ctx.stroke();

    // dateline row
    ctx.font = `700 ${11 * scale}px 'Space Mono', monospace`;
    ctx.textAlign = "left";
    ctx.fillText("PHOTOBOOTH EDITION", pad * 0.6, 74 * scale);
    ctx.textAlign = "right";
    ctx.fillText(`VOL. I · NO. ${state.count}`, canvasW - pad * 0.6, 74 * scale);

    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(pad * 0.6, 84 * scale);
    ctx.lineTo(canvasW - pad * 0.6, 84 * scale);
    ctx.stroke();

    // headline (your caption becomes the headline here)
    const headline = (caption && caption.trim()) ? caption.trim().toUpperCase() : "SAY CHEESE!";
    ctx.font = `900 ${28 * scale}px 'Playfair Display', serif`;
    ctx.textAlign = "center";
    ctx.fillText(headline, canvasW / 2, mastheadH + headlineH * 0.62, canvasW - pad * 1.6);

    // subhead
    ctx.font = `${13 * scale}px 'Special Elite', monospace`;
    ctx.fillText("snapshots taken live at the booth", canvasW / 2, mastheadH + headlineH + subheadH * 0.7);

    // photos — always rendered grayscale for that newsprint look
    const imgs = await Promise.all(state.shots.slice(0, state.count).map(loadImage));
    const photosTop = topBlockH + pad;

    imgs.forEach((img, i) => {
      const gray = toGrayscaleCanvas(img);
      const row = Math.floor(i / cols);
      const col = i % cols;
      const x = pad + col * (photoW + pad);
      const y = photosTop + row * (photoH + pad * 0.6);

      ctx.drawImage(gray, x, y, photoW, photoH);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 2.5 * scale;
      ctx.strokeRect(x, y, photoW, photoH);
    });

    // rule under photos
    const afterPhotosY = photosTop + photosH + columnGapH * 0.5;
    ctx.beginPath();
    ctx.lineWidth = 1.5 * scale;
    ctx.moveTo(pad * 0.6, afterPhotosY);
    ctx.lineTo(canvasW - pad * 0.6, afterPhotosY);
    ctx.stroke();

    // two columns of filler copy
    ctx.font = `${11 * scale}px 'Special Elite', monospace`;
    ctx.textAlign = "left";
    const colWidth = (canvasW - pad * 1.8) / 2 - pad * 0.3;
    const colTextY = afterPhotosY + 18 * scale;
    wrapText(ctx, GAZETTE_COPY[0], pad * 0.6, colTextY, colWidth, 15 * scale);
    wrapText(ctx, GAZETTE_COPY[1], pad * 0.6 + colWidth + pad * 0.6, colTextY, colWidth, 15 * scale);

    // footer rule + stamp + timestamp
    const footerY = canvasH - footerH * 0.45;
    ctx.beginPath();
    ctx.lineWidth = 2 * scale;
    ctx.moveTo(pad * 0.6, footerY - 16 * scale);
    ctx.lineTo(canvasW - pad * 0.6, footerY - 16 * scale);
    ctx.stroke();

    ctx.font = `700 ${11 * scale}px 'Space Mono', monospace`;
    ctx.textAlign = "left";
    ctx.fillText("casetta booth · est. today", pad * 0.6, footerY);

    ctx.textAlign = "right";
    const now = new Date();
    const stamp =
      String(now.getMonth() + 1).padStart(2, "0") + "/" + String(now.getDate()).padStart(2, "0") +
      "/" + now.getFullYear();
    ctx.fillText("📷 " + stamp, canvasW - pad * 0.6, footerY);

    // light halftone-ish grain so it doesn't look too clean/digital
    const grain = ctx.getImageData(0, 0, canvasW, canvasH);
    const gd = grain.data;
    for (let i = 0; i < gd.length; i += 4) {
      const noise = (Math.random() - 0.5) * 14;
      gd[i] = clampByte(gd[i] + noise);
      gd[i + 1] = clampByte(gd[i + 1] + noise);
      gd[i + 2] = clampByte(gd[i + 2] + noise);
    }
    ctx.putImageData(grain, 0, 0);

    return canvas.toDataURL("image/png");
  }

  /* =========================================================
     PRINTING SCREEN
     ========================================================= */
  async function buildAndShowPrint() {
    const dataUrl = await composeStrip("");
    state.baseStripDataUrl = dataUrl;

    el("printer-strip-img").src = dataUrl;
    const wrap = el("printer-strip-wrap");
    wrap.classList.remove("is-printing");
    showScreen("printing");

    // little whirr + slide-out animation
    playPrintWhirr();
    await sleep(200);
    wrap.classList.add("is-printing");
    await sleep(2900);

    el("final-strip-img").src = dataUrl;
    el("caption-input").value = "";
    el("share-note").textContent = "";
    showScreen("review");
  }

  function playPrintWhirr() {
    try {
      const ctx = state.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      state.audioCtx = ctx;
      const bufferSize = ctx.sampleRate * 0.6;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.15;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.1);
      gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.55);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 900;
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start();
    } catch (err) {
      /* silent fail — printing still works without sound */
    }
  }

  /* =========================================================
     REVIEW SCREEN — caption, download, share, retake
     ========================================================= */
  let captionDebounce = null;
  el("caption-input").addEventListener("input", (e) => {
    clearTimeout(captionDebounce);
    const value = e.target.value;
    captionDebounce = setTimeout(async () => {
      const dataUrl = await composeStrip(value.trim());
      el("final-strip-img").src = dataUrl;
    }, 350);
  });

  el("btn-retake").addEventListener("click", async () => {
    state.shots = [];
    el("rail-shots").innerHTML = "";
    el("shot-total").textContent = state.count;
    showScreen("booth");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false
      });
      state.stream = stream;
      const video = el("video");
      video.srcObject = stream;
      await video.play();
      runCaptureSequence();
    } catch (err) {
      showScreen("setup");
      el("camera-hint").textContent = "couldn't reach the camera again — try once more.";
    }
  });

  el("btn-download").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "casetta-booth-strip.png";
    link.href = el("final-strip-img").src;
    link.click();
  });

  el("btn-share").addEventListener("click", async () => {
    const note = el("share-note");
    const dataUrl = el("final-strip-img").src;

    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], "casetta-booth-strip.png", { type: "image/png" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "My Casetta Booth strip",
          text: "Look what I made at the photobooth! 📸"
        });
        note.textContent = "sent to your share sheet — pick Mail, Messages, or wherever you like!";
        return;
      }
    } catch (err) {
      /* fall through to fallback below */
    }

    // fallback: no Web Share API (typical on desktop browsers) —
    // download the file and open a pre-filled email draft so the person
    // can attach it themselves.
    el("btn-download").click();
    const subject = encodeURIComponent("My Casetta Booth strip 📸");
    const body = encodeURIComponent(
      "I just made a photo strip at Casetta Booth! I've downloaded it — attaching it to this email now."
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    note.textContent =
      "your browser can't attach the image automatically, so we downloaded it and opened an email draft — just drag the downloaded file in.";
  });
})();
