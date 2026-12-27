(function (global) {
  const NS = "http://www.w3.org/2000/svg";
  const PALETTE = {
    ink: "var(--sketch-ink, currentColor)",
    red: "#E24B4A",
    green: "#1D9E75",
    blue: "#378ADD",
    amber: "#EF9F27",
    purple: "#7F77DD",
    gray: "#888780",
  };
  const HAND = "'Patrick Hand', 'Comic Sans MS', cursive";
  const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
  const LINE_H = 20;
  const CHAR_W = 7.8;
  const GUTTER = 48;

  const BRANDS = {
    meta: { slug: "meta", color: "#0467DF", name: "Meta" },
    facebook: { slug: "facebook", color: "#0866FF", name: "Facebook" },
    instagram: { slug: "instagram", color: "#E4405F", name: "Instagram" },
    google: { slug: "google", color: "#4285F4", name: "Google" },
    ga4: { slug: "googleanalytics", color: "#E37400", name: "Google Analytics" },
    googleanalytics: { slug: "googleanalytics", color: "#E37400", name: "Google Analytics" },
    googleads: { slug: "googleads", color: "#4285F4", name: "Google Ads" },
    tiktok: { slug: "tiktok", color: "#111111", name: "TikTok" },
    snapchat: { slug: "snapchat", color: "#E6C200", name: "Snapchat" },
    pinterest: { slug: "pinterest", color: "#BD081C", name: "Pinterest" },
    reddit: { slug: "reddit", color: "#FF4500", name: "Reddit" },
    x: { slug: "x", color: "#111111", name: "X" },
    shopify: { slug: "shopify", color: "#5E8E3E", name: "Shopify" },
    woocommerce: { slug: "woocommerce", color: "#96588A", name: "WooCommerce" },
    gmail: { slug: "gmail", color: "#EA4335", name: "Gmail" },
    slack: { slug: "slack", color: "#4A154B", name: "Slack" },
    zapier: { slug: "zapier", color: "#FF4F00", name: "Zapier" },
    hubspot: { slug: "hubspot", color: "#FF7A59", name: "HubSpot" },
    stripe: { slug: "stripe", color: "#635BFF", name: "Stripe" },
    linear: { slug: "linear", color: "#5E6AD2", name: "Linear" },
    github: { slug: "github", color: "#181717", name: "GitHub" },
    gtm: { slug: "googletagmanager", color: "#246FDB", name: "Google Tag Manager" },
    googletagmanager: { slug: "googletagmanager", color: "#246FDB", name: "Google Tag Manager" },
    youtube: { slug: "youtube", color: "#FF0000", name: "YouTube" },
    whatsapp: { slug: "whatsapp", color: "#25D366", name: "WhatsApp" },
    zappush: {
      slug: null,
      color: "#F4A261",
      name: "Zappush",
      src:
        "data:image/svg+xml;utf8," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#F4A261"/><text x="100" y="112" text-anchor="middle" dominant-baseline="central" font-family="Arial Narrow, Arial, Helvetica, sans-serif" font-weight="bold" font-size="42" fill="white" letter-spacing="1" font-stretch="condensed">ZAPPUSH</text></svg>',
        ),
    },
  };
  const brandOf = (key) => (key ? BRANDS[String(key).toLowerCase().replace(/[\s_-]/g, "")] : null);
  const paint = (c) => PALETTE[c] || (brandOf(c) && brandOf(c).color) || c || PALETTE.ink;
  const tint = (color, amount) => {
    const m = /^#([0-9a-f]{6})$/i.exec(color || "");
    if (!m) return "var(--sketch-card, #ffffff)";
    const n = parseInt(m[1], 16);
    const mix = (c) => Math.round(c * amount + 255 * (1 - amount));
    return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
  };
  const REAL = {
    ink: "#33363d", red: "#b8473d", green: "#5b8f5a", blue: "#3f6fa8", amber: "#d39b3a", purple: "#7a5ea8",
    gray: "#8c8c8c", grey: "#8c8c8c", white: "#f2f2ef", black: "#232323", steel: "#8a9199", brick: "#a4553f",
    wood: "#a87b4f", concrete: "#a7a49e", water: "#3f7fb5", foliage: "#5f8d4e", grass: "#6a9a4f", gold: "#c9a24a",
    copper: "#b87333", paper: "#f3efe6", glass: "#dfe9ef", plastic: "#e8e6e1", rubber: "#2b2b2b",
  };

  function part3d(T, p, look) {
    const s = p.size || [];
    const num = (v, d) => (typeof v === "number" && isFinite(v) && v > 0 ? v : d);
    let geo;
    switch (p.shape || "box") {
      case "sphere":
        geo = new T.SphereGeometry(num(p.r, 0.5), look === "solid" ? 48 : 14, look === "solid" ? 32 : 10);
        break;
      case "cylinder":
        geo = new T.CylinderGeometry(num(p.r, 0.5), num(p.r, 0.5), num(p.h, 1), look === "solid" ? 48 : 12);
        break;
      case "cone":
        geo = new T.ConeGeometry(num(p.r, 0.5), num(p.h, 1), look === "solid" ? 48 : 12);
        break;
      case "torus":
        geo = new T.TorusGeometry(num(p.r, 0.5), num(p.tube, 0.15), look === "solid" ? 24 : 10, look === "solid" ? 64 : 24);
        break;
      case "capsule":
        geo = new T.CapsuleGeometry(num(p.r, 0.3), num(p.h, 1), look === "solid" ? 8 : 4, look === "solid" ? 24 : 12);
        break;
      default: {
        const [w, h, d] = [num(s[0], 1), num(s[1], 1), num(s[2], 1)];
        const r = Math.min(w, h, d) * 0.12;
        geo = T.RoundedBoxGeometry ? new T.RoundedBoxGeometry(w, h, d, 4, r) : new T.BoxGeometry(w, h, d);
      }
    }
    const brand = brandOf(p.brand);
    const color = REAL[p.color] || (brand && brand.color) || (brandOf(p.color) && brandOf(p.color).color) || p.color || "#d9d4ca";
    const kind = p.material || (p.color === "glass" ? "glass" : p.color === "steel" || p.color === "gold" || p.color === "copper" ? "metal" : "matte");
    const mat =
      look !== "solid" && kind !== "glass"
        ? new T.MeshStandardMaterial({ color, roughness: 0.94, metalness: 0, flatShading: true })
        : kind === "glass"
        ? new T.MeshPhysicalMaterial({ color, transmission: 1, roughness: 0.06, thickness: 0.4, ior: 1.45, transparent: true })
        : kind === "metal"
          ? new T.MeshStandardMaterial({ color, metalness: 1, roughness: 0.32 })
          : kind === "gloss"
            ? new T.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 })
            : new T.MeshPhysicalMaterial({ color, roughness: 0.62, clearcoat: 0.12 });
    const mesh = new T.Mesh(geo, mat);
    // A folded-paper read: faceted surfaces and a faint crease line along every fold.
    if (look !== "solid" && kind !== "glass") {
      mesh.add(new T.LineSegments(new T.EdgesGeometry(geo, 24), new T.LineBasicMaterial({ color: 0x2f3136, transparent: true, opacity: 0.3 })));
    }
    const at = Array.isArray(p.at) ? p.at : [0, 0, 0];
    mesh.position.set(+at[0] || 0, +at[1] || 0, +at[2] || 0);
    const turn = Array.isArray(p.turn) ? p.turn : [0, 0, 0];
    mesh.rotation.set(((+turn[0] || 0) * Math.PI) / 180, ((+turn[1] || 0) * Math.PI) / 180, ((+turn[2] || 0) * Math.PI) / 180);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  async function figure3d(host, it, url) {
    const note = (text) => {
      host.textContent = text;
      host.style.cssText += ";display:flex;align-items:center;justify-content:center;font:16px system-ui,sans-serif;color:#7E838D";
    };
    if (!url) return note("3D figures need the Chalktalk helper running.");
    let T;
    try {
      T = await import(url);
    } catch {
      return note("The 3D library didn't load.");
    }
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab";
    host.append(canvas);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      canvas.remove();
      return note("This screen can't draw 3D (WebGL is off).");
    }
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    renderer.toneMapping = T.AgXToneMapping ?? T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene();
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
    const group = new T.Group();
    scene.add(group);
    const tags = [];
    const look = it.style || "paper";
    // Parts can change between steps without touching the camera, so a model the user has turned
    // or zoomed stays put while it gains pieces.
    const setParts = (parts) => {
      [...group.children].forEach((mesh) => {
        group.remove(mesh);
        mesh.geometry?.dispose?.();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m?.dispose?.());
        else mat?.dispose?.();
      });
      tags.splice(0).forEach(({ tag }) => tag.remove());
      (parts || []).slice(0, 60).forEach((p) => {
        const mesh = part3d(T, p, look);
        group.add(mesh);
        if (p.label) {
          const tag = document.createElement("div");
          tag.textContent = p.label;
          tag.style.cssText =
            "position:absolute;left:-300px;top:-300px;opacity:0;transform:translate(-50%,-100%);padding:2px 10px;border-radius:999px;background:rgba(251,250,246,.92);color:#30333A;font:16px 'Patrick Hand',system-ui,sans-serif;white-space:nowrap;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.12)";
          host.append(tag);
          tags.push({ mesh, tag });
        }
      });
    };
    setParts(it.parts);
    const bounds = new T.Box3().setFromObject(group);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    group.position.set(-center.x, -bounds.min.y, -center.z);
    const radius = Math.max(0.5, size.length() / 2);
    const ground = new T.Mesh(new T.PlaneGeometry(radius * 10, radius * 10), new T.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    scene.add(new T.HemisphereLight(0xffffff, 0x8a8a8a, 0.5));
    const sun = new T.DirectionalLight(0xffffff, 2.2);
    sun.position.set(radius * 2, radius * 3.2, radius * 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -radius * 2, right: radius * 2, top: radius * 2, bottom: -radius * 2, near: 0.1, far: radius * 10 });
    scene.add(sun);
    const camera = new T.PerspectiveCamera(35, 1, 0.01, radius * 40);
    const eye = Array.isArray(it.camera) ? it.camera : [radius * 2.1, radius * 1.4, radius * 2.6];
    camera.position.set(+eye[0], +eye[1], +eye[2]);
    const controls = new T.OrbitControls(camera, canvas);
    controls.target.set(0, size.y / 2, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = radius * 1.1;
    controls.maxDistance = radius * 7;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = it.spin !== false;
    controls.autoRotateSpeed = 1.4;
    controls.addEventListener("start", () => {
      controls.autoRotate = false;
      canvas.style.cursor = "grabbing";
    });
    controls.addEventListener("end", () => (canvas.style.cursor = "grab"));
    const fit = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    fit();
    if (global.ResizeObserver) new ResizeObserver(fit).observe(host);
    const v = new T.Vector3();
    renderer.setAnimationLoop(() => {
      if (!canvas.isConnected) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
        return;
      }
      controls.update();
      renderer.render(scene, camera);
      tags.forEach(({ mesh, tag }) => {
        const box = new T.Box3().setFromObject(mesh);
        v.set((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2).project(camera);
        tag.style.left = `${((v.x + 1) / 2) * host.clientWidth}px`;
        tag.style.top = `${((1 - v.y) / 2) * host.clientHeight - 6}px`;
        if (tag.style.opacity !== "1") tag.style.opacity = "1";
      });
    });
    return { setParts };
  }

  function logo(parent, brand, x, y, size) {
    const b = brandOf(brand);
    const color = b ? b.color : PALETTE.gray;
    const dot = () => make("circle", { cx: x + size / 2, cy: y + size / 2, r: size / 2.4, fill: color }, parent);
    if (!b || (!b.slug && !b.src)) return dot();
    const href = b.src || `https://cdn.simpleicons.org/${b.slug}/${color.slice(1)}`;
    const img = make("image", { href, x, y, width: size, height: size }, parent);
    img.addEventListener("error", () => {
      img.remove();
      dot();
    });
    return img;
  }

  const GOOD_VOICES = ["Ava", "Zoe", "Evan", "Nathan", "Samantha", "Karen", "Daniel", "Moira", "Tessa", "Rishi", "Google UK English Female", "Google US English"];
  const NOVELTY = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Fred|Good News|Jester|Junior|Kathy|Organ|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley/;

  function pickVoice(name) {
    const all = (global.speechSynthesis ? global.speechSynthesis.getVoices() : []).filter((v) => /^en/i.test(v.lang));
    if (name) {
      const exact = all.find((v) => v.name.includes(name));
      if (exact) return exact;
    }
    const score = (v) => {
      if (NOVELTY.test(v.name)) return -1;
      let s = 0;
      if (/Premium/i.test(v.name)) s += 40;
      else if (/Enhanced|Neural|Natural/i.test(v.name)) s += 30;
      const rank = GOOD_VOICES.findIndex((g) => v.name.startsWith(g));
      if (rank >= 0) s += 20 - rank;
      if (v.localService) s += 1;
      return s;
    };
    return all.sort((a, b) => score(b) - score(a))[0] || null;
  }

  // Chalktalk's own voice. The helper sends the sound while it's still being made, so it starts at once. On a busy
  // computer it's made slower than it's spoken. Then it starts as soon as the rest can follow without a gap.
  // Things are said one after another, and hush() drops them all.
  const SPEECH_RATE = 24000;
  // This many seconds of sound are there before it starts, and what's still to come may come this much slower than so far.
  const HEAD_START = 0.3;
  const CARE = 1.4;
  let speaker = null;
  let mouth = null;
  let leave = null;
  let arrived = Promise.resolve();
  let quietAt = 0;

  // About how many seconds it takes to say this. Numbers and signs take longer than they look.
  const length = (words) => 1.1 + words.length * 0.055 + (words.match(/[\d$€£%&@#/_=+]|\.(?=\S)/g) || []).length * 0.3;

  // Resolves to whether all of it was heard. With every bit of sound that comes, news is told when the first is heard: a time
  // like performance.now(), or Infinity as long as that isn't clear.
  async function say(url, words, news = () => {}) {
    speaker ??= new (global.AudioContext || global.webkitAudioContext)({ sampleRate: SPEECH_RATE });
    if (speaker.state === "suspended") speaker.resume().catch(() => {});
    if (!mouth) {
      leave = new AbortController();
      mouth = speaker.createGain();
      // As loud as the computer's built-in voice.
      mouth.gain.value = 1.7;
      mouth.connect(speaker.destination);
    }
    const [mine, before] = [mouth, arrived];
    const sound = fetch(url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: words, signal: leave.signal });
    arrived = play(sound, length(words), mine, before, news).catch(() => {});
    await arrived;
    while (mine === mouth && speaker.currentTime < quietAt) await new Promise((r) => setTimeout(r, 40));
    return mine === mouth;
  }

  async function play(sound, whole, to, before, news) {
    const { ok, body } = await sound;
    // What comes then isn't sound, and would be a loud noise.
    if (!ok) throw new Error("The voice has a problem.");
    const reader = body.getReader();
    let since = performance.now();
    await before;
    let left = new Uint8Array(0);
    let from = Infinity;
    // The sound that waits. In seconds: how much that is, how much came in all, and how much of it before since.
    let kept = [];
    let [held, came, base] = [0, 0, 0];
    const start = () => {
      if (quietAt < speaker.currentTime) quietAt = speaker.currentTime + 0.02;
      from = Math.min(from, performance.now() + (quietAt - speaker.currentTime) * 1000);
      for (const piece of kept) {
        const source = speaker.createBufferSource();
        source.buffer = piece;
        source.connect(to);
        source.start(quietAt);
        quietAt += piece.duration;
      }
      [kept, held] = [[], 0];
    };
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      const bytes = new Uint8Array(left.length + next.value.length);
      bytes.set(left);
      bytes.set(next.value, left.length);
      const samples = Math.floor(bytes.length / 4);
      left = bytes.slice(samples * 4);
      if (!samples) continue;
      const piece = speaker.createBuffer(1, samples, SPEECH_RATE);
      piece.copyToChannel(new Float32Array(bytes.buffer, 0, samples), 0);
      const ahead = Math.max(0, quietAt - speaker.currentTime);
      const speaking = from < Infinity && ahead > 0;
      // It ran dry, so the computer got slower. How fast the sound came before that says nothing any more.
      if (from < Infinity && !speaking && !kept.length) [since, base] = [performance.now(), came];
      const pace = ((came - base) * 1000) / (performance.now() - since);
      kept.push(piece);
      held += piece.duration;
      came += piece.duration;
      // It can turn out longer than thought.
      const rest = Math.max(whole - came, whole / 10);
      if (speaking || (ahead + held > HEAD_START && (ahead + held + rest) * pace > rest * CARE)) start();
      news(from);
    }
    if (kept.length) start();
    news(from);
  }

  function hush() {
    if (!mouth) return;
    leave.abort();
    mouth.disconnect();
    mouth = null;
    quietAt = 0;
  }

  function make(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function seeded(seed) {
    let s = seed;
    return () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647 - 0.5;
    };
  }

  function wobble(rand, pts, amp) {
    const j = () => rand() * amp;
    let d = `M${pts[0][0] + j()} ${pts[0][1] + j()}`;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      d += ` Q${(ax + bx) / 2 + j() * 2} ${(ay + by) / 2 + j() * 2} ${bx + j()} ${by + j()}`;
    }
    return d;
  }

  function oval(cx, cy, rx, ry) {
    const pts = [];
    for (let i = 0; i <= 22; i++) {
      const a = -0.4 + (i / 22) * Math.PI * 2.15;
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    return pts;
  }

  function arrow(rand, it) {
    const [x0, y0] = it.from;
    const [x1, y1] = it.to;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const bend = it.bend || 0;
    const cx = (x0 + x1) / 2 - ((y1 - y0) / len) * bend;
    const cy = (y0 + y1) / 2 + ((x1 - x0) / len) * bend;
    const shaft = `M${x0} ${y0} Q${cx + rand() * 3} ${cy + rand() * 3} ${x1} ${y1}`;
    const ang = Math.atan2(y1 - cy, x1 - cx);
    const size = it.head || 13;
    const wing = (s) => [x1 - size * Math.cos(ang + s * 0.45), y1 - size * Math.sin(ang + s * 0.45)];
    const [ax, ay] = wing(1);
    const [bx, by] = wing(-1);
    return [shaft, `M${ax} ${ay} L${x1} ${y1} L${bx} ${by}`];
  }

  function write(parent, opts, x, y) {
    const lines = String(opts.text).split("\n");
    const t = make(
      "text",
      {
        x,
        y,
        fill: paint(opts.color),
        "font-family": opts.mono ? MONO : HAND,
        "font-size": opts.size || 20,
        "text-anchor": opts.anchor || "middle",
        "dominant-baseline": "central",
      },
      parent,
    );
    t.style.whiteSpace = "pre";
    if (opts.halo) {
      t.setAttribute("stroke", "var(--sketch-paper, #fbfaf6)");
      t.setAttribute("stroke-width", String(opts.haloWidth || 5));
      t.setAttribute("stroke-linejoin", "round");
      t.setAttribute("paint-order", "stroke");
    }
    lines.forEach((line, i) => {
      const span = make("tspan", { x, dy: i ? "1.15em" : `${-(lines.length - 1) * 0.575}em` }, t);
      span.textContent = line;
    });
    if (opts.maxWidth) {
      let size = opts.size || 20;
      while (size > (opts.minSize || 14) && measure(opts.text, size, opts.mono) > opts.maxWidth) size -= 1;
      t.setAttribute("font-size", size);
    }
    if (opts.clamp !== false) keepInside(t, lines, opts.size || 20);
    return t;
  }

  // Patrick Hand averages about half its size per character; check.ts uses the same estimate.
  const textWidth = (text, size) => Math.max(0, ...String(text).split("\n").map((l) => l.length)) * size * 0.52;

  // Measured on a canvas, not the page: boards are built while their panel is still hidden, and a
  // hidden SVG reports every text as zero wide. Before the font loads, the fallback is wider, so a
  // fit made early errs on the small side.
  let measureCtx = null;
  function measure(text, size, mono) {
    const lines = String(text ?? "").split("\n");
    try {
      measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
      measureCtx.font = `${size}px ${mono ? MONO : HAND}`;
      return Math.max(0, ...lines.map((l) => measureCtx.measureText(l).width));
    } catch {
      return textWidth(text, size);
    }
  }

  // Splits a label into two lines at the most even break: a space, a camelCase hump, or after _ . / - (
  function splitTwo(text) {
    const s = String(text);
    let best = null;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1];
      const b = s[i];
      const ok = a === " " || /[_./(-]/.test(a) || (/[a-z0-9]/.test(a) && /[A-Z]/.test(b));
      if (!ok) continue;
      const left = s.slice(0, i).trimEnd();
      const right = s.slice(i).trimStart();
      if (!left || !right) continue;
      const score = Math.max(left.length, right.length);
      if (!best || score < best.score) best = { score, lines: [left, right] };
    }
    return best && best.lines;
  }

  // Timelines take years (1861) or real dates and times ("2026-10-18", "2026-10-21T03:10Z"). Dates
  // become milliseconds before anything is placed, so the rest of the timeline code stays numeric.
  const DAY = 86400000;
  const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);
  const toMs = (v) => Date.parse(v.length === 10 || /([zZ]|[+-]\d\d:?\d\d)$/.test(v) ? v : `${v}Z`);
  const dayOf = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const clockOf = (ms) => new Date(ms).toISOString().slice(11, 16);
  function datedTimelines(scene) {
    const dateEvent = (e) => {
      const v = e.date ?? e.year;
      if (!isDate(v)) return;
      const ms = toMs(v);
      if (e.when == null) e.when = /T\d\d:\d\d/.test(v) ? `${dayOf(ms)} ${clockOf(ms)}` : dayOf(ms);
      e.year = ms;
    };
    (scene.steps || []).forEach((step) =>
      (step.items || []).forEach((it) => {
        if (!it) return;
        if (it.type === "timeline" && (isDate(it.from) || isDate(it.to))) {
          it.from = toMs(String(it.from));
          it.to = toMs(String(it.to));
          it.dates = true;
          (it.eras || []).forEach((e) => {
            if (isDate(e.from)) e.from = toMs(e.from);
            if (isDate(e.to)) e.to = toMs(e.to);
          });
          (it.events || []).forEach(dateEvent);
        }
        if (it.type === "event") dateEvent(it);
      }),
    );
  }

  const LABEL_MIN = 15;
  const SUB_MIN = 12;
  const SUB_GAP = 4;

  // Every box's text fits inside the box, decided before anything is drawn: shrink to a readable
  // floor, then break onto two lines, then make the box bigger around its own centre. A card in a
  // row keeps its width (its neighbours sit right beside it) and only grows taller.
  function fitBoxes(scene) {
    (scene.steps || []).forEach((step) =>
      (step.items || []).forEach((it) => {
        if (!it || it.type !== "box" || ![it.x, it.y, it.w, it.h].every(Number.isFinite)) return;
        const room = () => it.w - 20 - (it.brand ? 32 : 0);
        const fit = (text, size, min) => {
          if (text === undefined || text === null || text === "") return null;
          let lines = String(text).split("\n");
          const widest = (s) => Math.max(...lines.map((l) => measure(l, s)));
          let s = size;
          while (s > min && widest(s) > room()) s--;
          if (widest(s) > room() && lines.length === 1) {
            const two = splitTwo(lines[0]);
            if (two) {
              lines = two;
              s = size;
              while (s > min && widest(s) > room()) s--;
            }
          }
          return { lines, size: s, w: widest(s), h: lines.length * s * 1.15 };
        };
        const label = fit(it.label, it.size || 22, LABEL_MIN);
        const sub = fit(it.sub, it.subSize || 16, SUB_MIN);
        const needW = Math.max(label ? label.w : 0, sub ? sub.w : 0) + 20 + (it.brand ? 32 : 0);
        if (needW > it.w && !it.__row) {
          it.x -= (needW - it.w) / 2;
          it.w = needW;
        }
        const needH = (label ? label.h : 0) + (sub ? SUB_GAP + sub.h : 0) + 14;
        if (needH > it.h) {
          it.y -= (needH - it.h) / 2;
          it.h = needH;
        }
        if (label) {
          it.label = label.lines.join("\n");
          it.size = label.size;
        }
        if (sub) {
          it.sub = sub.lines.join("\n");
          it.subSize = sub.size;
        }
      }),
    );
  }

  // Arrows join things. An end can name an item ("from": "parse", matched on its id, then its
  // label); a coordinate end within reach of a shape is pulled onto that shape's edge. An end
  // left in empty paper is marked, so the render check can refuse the lesson.
  const SNAP = 48;
  function anchorArrows(scene) {
    const groups = [];
    (scene.steps || []).forEach((step, i) => {
      if (!groups.length || (step.clear && i)) groups.push([]);
      groups[groups.length - 1].push(...(step.items || []));
    });
    groups.forEach((items) => {
      const shapes = items
        .filter((it) => it && !["arrow", "line", "ring", "underline", "event", "zoom", "region", "pin", "route"].includes(it.type))
        .map((it) => ({ it, r: footprintOf(it) }))
        .filter((s) => s.r);
      const key = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
      const byRef = (ref) => shapes.find((s) => s.it.id !== undefined && key(s.it.id) === key(ref)) || shapes.find((s) => key(s.it.label ?? s.it.text) === key(ref));
      const centre = (r) => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
      const gap = 3;
      const toward = (r, [tx, ty]) => {
        const [cx, cy] = centre(r);
        const dx = tx - cx;
        const dy = ty - cy;
        const hw = (r.x1 - r.x0) / 2 + gap;
        const hh = (r.y1 - r.y0) / 2 + gap;
        const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
        return Number.isFinite(k) ? [cx + dx * k, cy + dy * k] : [cx, cy];
      };
      const away = (r, [px, py]) => Math.hypot(Math.max(r.x0 - px, 0, px - r.x1), Math.max(r.y0 - py, 0, py - r.y1));
      const onto = (r, [px, py]) => {
        const x = Math.min(Math.max(px, r.x0), r.x1);
        const y = Math.min(Math.max(py, r.y0), r.y1);
        const d = Math.hypot(px - x, py - y) || 1;
        return [x + ((px - x) / d) * gap, y + ((py - y) / d) * gap];
      };
      items.forEach((it) => {
        if (!it || it.type !== "arrow") return;
        const named = (end) => (typeof end === "string" ? byRef(end) : null);
        const a = named(it.from);
        const b = named(it.to);
        if ((typeof it.from === "string" && !a) || (typeof it.to === "string" && !b)) {
          it.drop = true;
          console.error(`chalktalk: arrow from "${it.from}" to "${it.to}" names something that isn't on the board`);
          return;
        }
        const pa = a ? centre(a.r) : it.from;
        const pb = b ? centre(b.r) : it.to;
        if (!Array.isArray(pa) || !Array.isArray(pb)) return;
        const end = (p, named, other, otherShape) => {
          if (named) return { p: toward(named.r, other), loose: false };
          const near = shapes
            .filter((s) => s !== otherShape)
            .map((s) => ({ s, d: away(s.r, p) }))
            .sort((x, y) => x.d - y.d)[0];
          if (near && near.d === 0) {
            // An end inside a card hides its head under the card: move it out to the edge facing the
            // other end. A frame holding other shapes is a region, so an end inside it stays put.
            const holders = shapes
              .filter((s) => s !== otherShape && away(s.r, p) === 0)
              .sort((x, y) => (x.r.x1 - x.r.x0) * (x.r.y1 - x.r.y0) - (y.r.x1 - y.r.x0) * (y.r.y1 - y.r.y0));
            const card = holders.find((h) => !shapes.some((s) => s !== h && s.r.x0 >= h.r.x0 && s.r.x1 <= h.r.x1 && s.r.y0 >= h.r.y0 && s.r.y1 <= h.r.y1));
            if (card && away(card.r, other) > 0) return { p: toward(card.r, other), loose: false };
            return { p, loose: false };
          }
          if (near && near.d <= SNAP) return { p: onto(near.s.r, p), loose: false };
          return { p, loose: true };
        };
        const from = end(pa, a, pb, b);
        const to = end(pb, b, from.p, a);
        it.from = from.p;
        it.to = to.p;
        if (from.loose || to.loose) {
          it.loose = [from.loose && "start", to.loose && "end"].filter(Boolean).join(" and ");
          it.drop = true;
          console.error(`chalktalk: arrow ${JSON.stringify(it.from)} to ${JSON.stringify(it.to)} has its ${it.loose} in empty space, so it is not drawn`);
        }
      });
      items.forEach((it) => it && it.drop && (it.dropped = true));
    });
    (scene.steps || []).forEach((step) => (step.items = (step.items || []).filter((it) => !(it && it.dropped))));
  }
  const BOARD_PAD = 6;

  // No text ever leaves the board: shrink what is wider than the board, then slide it back inside.
  function keepInside(t, lines, size) {
    const svg = t.ownerSVGElement;
    const vb = svg && svg.viewBox && svg.viewBox.baseVal;
    if (!vb || !vb.width || !vb.height) return;
    const measure = () => {
      try {
        const b = t.getBBox();
        if (b && b.width) return b;
      } catch {}
      const s = Number(t.getAttribute("font-size")) || size;
      const w = textWidth(lines.join("\n"), s);
      const h = lines.length * s * 1.15;
      const x = Number(t.getAttribute("x"));
      const anchor = t.getAttribute("text-anchor");
      return { x: anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2, y: Number(t.getAttribute("y")) - h / 2, width: w, height: h };
    };
    const room = vb.width - 2 * BOARD_PAD;
    let box = measure();
    let s = Number(t.getAttribute("font-size")) || size;
    while (box.width > room && s > 11) {
      s -= 1;
      t.setAttribute("font-size", s);
      box = measure();
    }
    let dx = 0;
    let dy = 0;
    if (box.x < BOARD_PAD) dx = BOARD_PAD - box.x;
    else if (box.x + box.width > vb.width - BOARD_PAD) dx = vb.width - BOARD_PAD - box.x - box.width;
    if (box.y < BOARD_PAD) dy = BOARD_PAD - box.y;
    else if (box.y + box.height > vb.height - BOARD_PAD) dy = vb.height - BOARD_PAD - box.y - box.height;
    shift(t, dx, dy);
  }

  function shift(t, dx, dy) {
    if (!dx && !dy) return;
    t.setAttribute("x", Number(t.getAttribute("x")) + dx);
    t.setAttribute("y", Number(t.getAttribute("y")) + dy);
    t.querySelectorAll("tspan").forEach((span) => span.setAttribute("x", Number(span.getAttribute("x")) + dx));
  }

  // A free-standing label never sits on another one. If it lands on text already drawn on this
  // board, it steps down, up, then sideways to the nearest free spot that is still on the board.
  function dodge(t, own) {
    const svg = t.ownerSVGElement;
    const vb = svg && svg.viewBox && svg.viewBox.baseVal;
    if (!vb || !vb.width) return;
    const box = (n) => {
      try {
        const b = n.getBBox();
        return b && b.width ? b : null;
      } catch {
        return null;
      }
    };
    const b = box(t);
    if (!b) return;
    const seg = svg.dataset.seg || "0";
    const others = [...svg.querySelectorAll(`g[data-seg="${seg}"] text`)].filter((n) => !own.contains(n)).map(box).filter(Boolean);
    const hit = (dx, dy) => others.some((o) => b.x + dx < o.x + o.width + 4 && o.x < b.x + dx + b.width + 4 && b.y + dy < o.y + o.height + 2 && o.y < b.y + dy + b.height + 2);
    const inside = (dx, dy) => b.x + dx >= BOARD_PAD && b.x + dx + b.width <= vb.width - BOARD_PAD && b.y + dy >= BOARD_PAD && b.y + dy + b.height <= vb.height - BOARD_PAD;
    if (!hit(0, 0)) return;
    const s = b.height + 4;
    const side = b.width / 2 + 8;
    const tries = [[0, s], [0, -s], [0, 2 * s], [0, -2 * s], [side, 0], [-side, 0], [side, s], [-side, s], [0, 3 * s], [0, -3 * s]];
    const free = tries.find(([dx, dy]) => inside(dx, dy) && !hit(dx, dy));
    if (free) shift(t, free[0], free[1]);
  }

  const sideOf = (side) =>
    side === "above" || side === "top" || side === "up" ? "above" : side === "below" || side === "bottom" || side === "down" ? "below" : null;

  // Places a timeline mark's label where it touches nothing: no other label on the line, no stem,
  // nothing else on the board. It tries the asked side, then the other side, sliding the label
  // sideways on an elbow leader before lifting it on a taller stem. Earlier marks never move, so a
  // timeline built up step by step stays put while it grows. check.ts runs the same placement.
  function placeEvent(line, e, W, H, obstacles = []) {
    const ex = line.X(e.year);
    const label = String(e.label ?? "");
    const when = e.when ?? e.year;
    const footprint = Math.max(Math.min(textWidth(label, 18), e.width || 150), when == null ? 0 : textWidth(String(when), 13)) + 10;
    const half = footprint / 2;
    const asked = sideOf(e.side);
    const first = asked || (line.count++ % 2 === 0 ? "above" : "below");
    const other = first === "above" ? "below" : "above";
    const reaches = e.reach ? [e.reach] : [58, 100, 142];
    const slides = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].map((k) => k * footprint);
    const sides = asked ? [first] : [first, other];
    const order = [];
    for (const reach of reaches) for (const side of sides) for (const dx of slides) order.push([side, reach, dx]);
    if (asked) for (const reach of reaches) for (const dx of slides) order.push([other, reach, dx]);
    const centre = (dx) => Math.min(Math.max(ex + dx, BOARD_PAD + half), W - BOARD_PAD - half);
    const rectFor = (side, reach, cx) =>
      side === "above"
        ? { x0: cx - half, x1: cx + half, y0: line.y - reach - 36, y1: line.y - reach + 8 }
        : { x0: cx - half, x1: cx + half, y0: line.y + reach - 8, y1: line.y + reach + 38 };
    const stemsFor = (side, reach, cx) => {
      const end = side === "above" ? line.y - reach + 14 : line.y + reach - 14;
      const upright = side === "above" ? { x0: ex - 2, x1: ex + 2, y0: end, y1: line.y - 6 } : { x0: ex - 2, x1: ex + 2, y0: line.y + 6, y1: end };
      return cx === ex ? [upright] : [upright, { x0: Math.min(ex, cx) - 2, x1: Math.max(ex, cx) + 2, y0: end - 2, y1: end + 2 }];
    };
    const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 12) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 6);
    const sum = (list, r) => list.reduce((s, l) => s + overlap(r, l), 0);
    const cost = (side, reach, cx) => {
      const r = rectFor(side, reach, cx);
      if (r.y0 < 0 || r.y1 > H) return Infinity;
      const stems = stemsFor(side, reach, cx);
      return sum(line.labels, r) + sum(line.stems, r) + sum(obstacles, r) + stems.reduce((s, st) => s + sum(line.labels, st) + sum(obstacles, st), 0);
    };
    let best = null;
    for (const [side, reach, dx] of order) {
      const cx = centre(dx);
      const c = cost(side, reach, cx);
      if (!best || c < best.cost) best = { side, reach, cx, cost: c };
      if (c === 0) break;
    }
    const pick = best && Number.isFinite(best.cost) ? best : { side: first, reach: reaches[0], cx: centre(0), cost: Infinity };
    line.labels.push({ ...rectFor(pick.side, pick.reach, pick.cx), label });
    line.stems.push(...stemsFor(pick.side, pick.reach, pick.cx));
    return { ex, cx: pick.cx, above: pick.side === "above", reach: pick.reach, clash: pick.cost !== 0 };
  }

  // Where an item will sit, estimated from its fields, so a timeline label can avoid things drawn
  // later in the lesson as well as things already drawn. check.ts uses the same estimate.
  function footprintOf(it) {
    const n = (v) => Number.isFinite(v);
    if (["box", "bubble", "figure", "image", "bars", "row", "map"].includes(it.type) && [it.x, it.y, it.w, it.h].every(n))
      return { x0: it.x, x1: it.x + it.w, y0: it.y, y1: it.y + it.h };
    if (it.type === "code" && n(it.x) && n(it.y)) {
      const lines = it.lines || [];
      const w = it.w || GUTTER + 16 + Math.max(10, ...lines.map((l) => String(l).length)) * CHAR_W;
      return { x0: it.x, x1: it.x + w, y0: it.y - 22, y1: it.y + lines.length * LINE_H + 16 };
    }
    if (it.type === "text" && n(it.x) && n(it.y)) {
      const size = it.size || 20;
      const w = textWidth(it.text ?? "", size);
      const h = String(it.text ?? "").split("\n").length * size * 1.15;
      const x0 = it.anchor === "start" ? it.x : it.anchor === "end" ? it.x - w : it.x - w / 2;
      return { x0, x1: x0 + w, y0: it.y - h / 2, y1: it.y + h / 2 };
    }
    if ((it.type === "icon" || it.type === "logo") && n(it.x) && n(it.y)) {
      const size = it.size || 32;
      return { x0: it.x, x1: it.x + size, y0: it.y, y1: it.y + size + (it.label ? 26 : 0) };
    }
    if (it.type === "person" && n(it.x) && n(it.y)) return { x0: it.x - 32, x1: it.x + 32, y0: it.y - 14, y1: it.y + 122 };
    return null;
  }

  // What else is on the current board, drawn already or still to come, for a timeline label to
  // stay clear of.
  function obstaclesOn(svg, except) {
    const seg = svg.dataset.seg || "0";
    const planned = (svg.__plan && svg.__plan[seg]) || [];
    return planned.concat([...svg.querySelectorAll(`g[data-seg="${seg}"]`)]
      .filter((node) => node !== except && !["timeline", "event", "arrow", "line"].includes(node.dataset.type))
      .map((node) => {
        try {
          const b = node.getBBox();
          return b.width && b.height ? { x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height } : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean));
  }

  function build(svg, it, rand, codes, open) {
    let g = make("g", { "data-seg": svg.dataset.seg || "0", "data-type": it.type }, svg);
    const out = [];
    if (it.brand && !it.color) it.color = brandOf(it.brand) ? brandOf(it.brand).color : undefined;
    const ink = paint(it.color);
    const pen = (d) => {
      const defs = svg.querySelector("defs");
      const id = `sk-pen-${Math.random().toString(36).slice(2, 9)}`;
      const mask = make("mask", { id, maskUnits: "userSpaceOnUse" }, defs);
      const guide = make("path", { d, fill: "none", stroke: "#fff", "stroke-linecap": "round", "stroke-linejoin": "round" }, mask);
      let L = 0;
      try {
        L = guide.getTotalLength();
      } catch {}
      if (!(L > 1)) {
        mask.remove();
        return false;
      }
      const half = (it.weight || 2.4) * 0.66;
      const n = Math.max(6, Math.min(140, Math.round(L / 4)));
      const left = [];
      const right = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = guide.getPointAtLength(Math.max(0, t * L - 0.6));
        const b = guide.getPointAtLength(Math.min(L, t * L + 0.6));
        const p = guide.getPointAtLength(t * L);
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len;
        const ny = (b.x - a.x) / len;
        const w = half * (0.42 + 0.58 * Math.pow(Math.sin(Math.PI * t), 0.55)) * (1 + rand() * 0.12);
        left.push(`${(p.x + nx * w).toFixed(1)} ${(p.y + ny * w).toFixed(1)}`);
        right.push(`${(p.x - nx * w).toFixed(1)} ${(p.y - ny * w).toFixed(1)}`);
      }
      guide.setAttribute("stroke-width", half * 3 + 4);
      make("path", { d: `M${left.join(" L")} L${right.reverse().join(" L")} Z`, fill: ink, mask: `url(#${id})` }, g);
      out.push({ node: guide, kind: "stroke", at: it.at });
      return true;
    };
    const stroke = (d, dashed) => {
      if (!dashed && svg.dataset.pen !== "even" && pen(d)) return;
      const p = make(
        "path",
        {
          d,
          fill: "none",
          stroke: ink,
          "stroke-width": it.weight || 2.4,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "stroke-dasharray": dashed ? "6 7" : null,
        },
        g,
      );
      out.push({ node: p, kind: dashed ? "fade" : "stroke", at: it.at });
    };
    const fade = (node) => out.push({ node, kind: "fade", at: it.at });
    const solid = (item) => (item.look || svg.dataset.look) !== "sketch";
    const cardStyle = (node) => {
      node.setAttribute("filter", `url(#${svg.dataset.shadow})`);
      out.push({ node, kind: "fade", at: it.at, rise: true });
    };
    const card = (x, y, w, h, r) =>
      cardStyle(make("rect", { x, y, width: w, height: h, rx: r, fill: it.color ? tint(ink, 0.08) : "var(--sketch-card, #ffffff)", stroke: ink, "stroke-width": 1.5 }, g));
    const dot = (cx, cy, r) =>
      cardStyle(make("circle", { cx, cy, r, fill: "var(--sketch-card, #ffffff)", stroke: ink, "stroke-width": 1.5 }, g));
    const label = (text, x, y, opts) => fade(write(g, { color: it.color, ...opts, text }, x, y));
    const mapRegion = (rec, r) => {
      const features = rec.lookup(Array.isArray(r.name) ? r.name : [r.name]);
      if (!features.length) return;
      const shape = { type: "FeatureCollection", features };
      const d = rec.path(shape);
      const tone = paint(r.color || "amber");
      fade(make("path", { d, fill: tint(tone, 0.45) }, g));
      out.push({ node: make("path", { d, fill: "none", stroke: tone, "stroke-width": 2.2 / rec.k, "stroke-linejoin": "round" }, g), kind: "stroke", at: it.at });
      if (r.label) {
        const [cx, cy] = rec.path.centroid(shape);
        label(r.label, cx, cy, { size: 18 / rec.k, color: r.color, halo: true, haloWidth: 5 / rec.k, clamp: false });
      }
    };
    const mapPin = (rec, p) => {
      const at = rec.proj([Number(p.lon), Number(p.lat)]);
      if (!at) return;
      const k = rec.k;
      fade(make("circle", { cx: at[0], cy: at[1], r: 5 / k, fill: paint(p.color || "red"), stroke: "#fff", "stroke-width": 1.5 / k }, g));
      if (p.label) label(p.label, at[0] + 9 / k, at[1], { size: 17 / k, anchor: "start", color: p.color, halo: true, haloWidth: 5 / k, clamp: false });
    };
    const mapRoute = (rec, r) => {
      const a = rec.proj(r.from || []);
      const b = rec.proj(r.to || []);
      if (!a || !b) return;
      const k = rec.k;
      const before = it.weight;
      it.weight = (r.weight || 2.4) / k;
      const [shaft, head] = arrow(rand, { from: a, to: b, bend: (r.bend || 0) / k, head: 13 / k });
      stroke(shaft);
      stroke(head);
      it.weight = before;
      if (r.label) label(r.label, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 14 / k, { size: 16 / k, color: r.color, halo: true, haloWidth: 5 / k, clamp: false });
    };
    const event = (line, e) => {
      const vb = svg.viewBox.baseVal;
      const { ex, cx, above, reach } = placeEvent(line, e, vb.width, vb.height, obstaclesOn(svg, g));
      const ly = above ? line.y - reach : line.y + reach;
      const tone = e.color || it.color;
      const end = above ? ly + 14 : ly - 14;
      stroke(cx === ex ? `M${ex} ${line.y} L${ex} ${end}` : `M${ex} ${line.y} L${ex} ${end} L${cx} ${end}`);
      out.push({ node: make("circle", { cx: ex, cy: line.y, r: 5, fill: paint(tone) }, g), kind: "fade", at: it.at });
      label(e.label, cx, above ? ly - 4 : ly + 6, { size: 18, color: tone, maxWidth: e.width || 150, halo: true });
      if (e.when ?? e.year) label(String(e.when ?? e.year), cx, above ? ly - 24 : ly + 26, { size: 13, color: "gray", halo: true });
    };

    switch (it.type) {
      case "box": {
        const { x, y, w, h } = it;
        if (it.open) make("rect", { x, y, width: w, height: h, fill: "transparent" }, g);
        if (solid(it)) card(x, y, w, h, 10);
        else stroke(wobble(rand, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x + 3, y - 2]], 1.4));
        const shift = it.brand ? 16 : 0;
        if (it.brand) fade(logo(g, it.brand, x + 10, y + h / 2 - 13, 26));
        const room = w - 20 - shift * 2;
        const ls = it.size || 22;
        const ss = it.subSize || 16;
        const lh = it.label ? String(it.label).split("\n").length * ls * 1.15 : 0;
        const sh = it.sub ? String(it.sub).split("\n").length * ss * 1.15 : 0;
        const top = y + h / 2 - (lh + (it.label && it.sub ? SUB_GAP : 0) + sh) / 2;
        if (it.label) label(it.label, x + w / 2 + shift, top + lh / 2, { size: ls, maxWidth: room, minSize: LABEL_MIN });
        if (it.sub) label(it.sub, x + w / 2 + shift, top + lh + (it.label ? SUB_GAP : 0) + sh / 2, { size: ss, color: it.subColor || "gray", maxWidth: room, minSize: SUB_MIN });
        break;
      }
      case "logo": {
        const size = it.size || 32;
        fade(logo(g, it.brand, it.x, it.y, size));
        if (it.label) label(it.label, it.x + size / 2, it.y + size + 16, { size: 16 });
        break;
      }
      case "bubble": {
        const { x, y, w, h } = it;
        const r = 14;
        if (it.to) {
          const [tx, ty] = it.to;
          const sx = x + w / 2;
          const sy = y + h;
          [0.35, 0.7].forEach((f, k) => {
            const cx = sx + (tx - sx) * f;
            const cy = sy + (ty - sy) * f;
            if (solid(it)) dot(cx, cy, 6 - k * 2);
            else stroke(wobble(rand, oval(cx, cy, 6 - k * 2, 6 - k * 2), 0.5));
          });
        }
        if (solid(it)) card(x, y, w, h, 18);
        else
          stroke(
            wobble(
              rand,
              [
                [x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h],
                [x + r, y + h], [x, y + h - r], [x, y + r], [x + r + 2, y - 1],
              ],
              1.1,
            ),
          );
        if (it.who) label(it.who, x + 8, y - 14, { size: 16, anchor: "start", color: it.whoColor || it.color || "gray" });
        if (it.text) label(it.text, x + w / 2, y + h / 2, { size: it.size || 18 });
        break;
      }
      case "circle": {
        const rx = it.rx || it.r;
        const ry = it.ry || it.r;
        stroke(wobble(rand, oval(it.cx, it.cy, rx, ry), 1.2));
        if (it.label) {
          const t = write(g, { color: it.color, text: it.label, size: 18, halo: true }, it.cx, it.cy + ry + 22);
          dodge(t, g);
          fade(t);
        }
        break;
      }
      case "arrow": {
        const [shaft, head] = arrow(rand, it);
        stroke(shaft);
        stroke(head);
        if (it.label) {
          const midX = (it.from[0] + it.to[0]) / 2;
          const midY = (it.from[1] + it.to[1]) / 2;
          const upright = Math.abs(it.to[1] - it.from[1]) > Math.abs(it.to[0] - it.from[0]);
          const tw = String(it.label).length * 8.5;
          const spots = upright
            ? [[midX + 12, midY, "start"], [midX - 12, midY, "end"]]
            : [[midX, midY - 18], [midX, midY + 20]];
          const clear = ([x, y, anchor]) => {
            const x0 = anchor === "start" ? x : anchor === "end" ? x - tw : x - tw / 2;
            return !(svg.__boxes || []).some((r) => x0 < r.x + r.w && r.x < x0 + tw && y - 11 < r.y + r.h && r.y < y + 11);
          };
          // labelAt is a point [x, y, anchor?], or a number: how far along the arrow, 0 to 1.
          const along = typeof it.labelAt === "number" && it.labelAt >= 0 && it.labelAt <= 1 ? it.labelAt : null;
          const at = Array.isArray(it.labelAt) && it.labelAt.length >= 2 ? [...it.labelAt]
            : along !== null ? [it.from[0] + (it.to[0] - it.from[0]) * along + (upright ? 12 : 0), it.from[1] + (it.to[1] - it.from[1]) * along - (upright ? 0 : 18), upright ? "start" : undefined]
            : null;
          const [lx, ly, anchor] = at || spots.find(clear) || spots[0];
          const t = write(g, { color: it.color, text: it.label, size: 18, halo: true, anchor }, lx, ly);
          dodge(t, g);
          fade(t);
        }
        break;
      }
      case "line":
        stroke(wobble(rand, it.points, 1.2), it.dashed);
        break;
      case "text": {
        const t = write(g, { color: it.color, text: it.text, size: it.size, anchor: it.anchor, mono: it.mono, halo: true }, it.x, it.y);
        dodge(t, g);
        fade(t);
        break;
      }
      case "person": {
        const { x, y } = it;
        const pose = it.pose || "stand";
        stroke(wobble(rand, oval(x, y, 13, 13), 0.8));
        stroke(wobble(rand, [[x, y + 13], [x, y + 60]], 1));
        const arms = {
          stand: [[[x - 26, y + 32], [x, y + 28], [x + 26, y + 32]]],
          point: [[[x - 20, y + 52], [x, y + 30]], [[x, y + 30], [x + 34, y + 12]]],
          wave: [[[x - 20, y + 52], [x, y + 30]], [[x, y + 30], [x + 22, y + 10], [x + 26, y - 10]]],
          think: [[[x - 18, y + 48], [x, y + 30]], [[x, y + 30], [x + 18, y + 26], [x + 7, y + 11]]],
          shrug: [[[x - 30, y + 18], [x - 18, y + 32], [x, y + 28]], [[x, y + 28], [x + 18, y + 32], [x + 30, y + 18]]],
          laptop: [[[x, y + 30], [x + 28, y + 50]]],
        }[pose] || [[[x - 26, y + 32], [x + 26, y + 32]]];
        arms.forEach((a) => stroke(wobble(rand, a, 1)));
        if (pose === "laptop") {
          stroke(wobble(rand, [[x - 4, y + 60], [x + 22, y + 66], [x + 22, y + 98]], 1));
          stroke(wobble(rand, [[x + 22, y + 58], [x + 64, y + 58]], 0.6));
          stroke(wobble(rand, [[x + 30, y + 58], [x + 36, y + 30], [x + 62, y + 30], [x + 64, y + 58]], 0.6));
        } else stroke(wobble(rand, [[x - 20, y + 98], [x, y + 60], [x + 20, y + 98]], 1));
        if (it.mood) {
          [-4.5, 4.5].forEach((dx) => fade(make("circle", { cx: x + dx, cy: y - 2, r: 1.7, fill: ink }, g)));
          const mouth = {
            happy: `M${x - 5} ${y + 4} Q${x} ${y + 9} ${x + 5} ${y + 4}`,
            sad: `M${x - 5} ${y + 8} Q${x} ${y + 3} ${x + 5} ${y + 8}`,
            confused: `M${x - 5} ${y + 6} L${x - 2} ${y + 4} L${x + 1} ${y + 7} L${x + 5} ${y + 5}`,
            surprised: null,
          }[it.mood];
          if (mouth) fade(make("path", { d: mouth, fill: "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round" }, g));
          else fade(make("circle", { cx: x, cy: y + 6, r: 2.6, fill: "none", stroke: ink, "stroke-width": 1.4 }, g));
        }
        if (it.label) label(it.label, x, y + 120, { size: 20 });
        break;
      }
      case "row": {
        // A row of cards with arrows between them: the most common picture on a whiteboard, and the
        // one that costs the most coordinates and arrows to write by hand.
        const items = it.items || [];
        if (!items.length) break;
        const gap = it.gap ?? 16;
        const h = it.h || 58;
        const bw = (it.w - gap * (items.length - 1)) / items.length;
        items.forEach((cell, i) => {
          const x = it.x + i * (bw + gap);
          const made = build(svg, { type: "box", x, y: it.y, w: bw, h, ...cell }, rand, codes, open);
          (Array.isArray(made) ? made : [made]).forEach((node) => out.push(node));
          if (i > 0) {
            const from = it.x + (i - 1) * (bw + gap) + bw;
            const arrow = build(svg, { type: "arrow", from: [from, it.y + h / 2], to: [x, it.y + h / 2], color: cell.arrow || it.arrow }, rand, codes, open);
            (Array.isArray(arrow) ? arrow : [arrow]).forEach((node) => out.push(node));
          }
        });
        break;
      }
      case "icon": {
        const size = it.size || 48;
        const body = (global.Chalktalk.iconCache || {})[it.name];
        if (!body) {
          fade(logo(g, null, it.x, it.y, size));
        } else {
          const holder = make("g", { transform: `translate(${it.x} ${it.y}) scale(${size / 24})` }, g);
          holder.style.color = ink;
          holder.innerHTML = body;
          holder.querySelectorAll("[stroke-width]").forEach((n) => n.setAttribute("stroke-width", String(it.weight || 1.8)));
          holder.querySelectorAll("path,line,circle,rect,polyline,polygon,ellipse").forEach((n) => out.push({ node: n, kind: "stroke", at: it.at }));
        }
        if (it.label) label(it.label, it.x + size / 2, it.y + size + 16, { size: 17, halo: true, maxWidth: Math.max(90, size * 2) });
        break;
      }
      case "sketch": {
        const saved = it.use ? (global.Chalktalk.library || {})[it.use] : null;
        const src = saved ? { ...saved, ...it, paths: it.paths || saved.paths, fills: it.fills || saved.fills } : it;
        const box = src.box || 100;
        const width = src.w || box;
        const s = width / box;
        (src.fills || []).forEach((f) =>
          fade(make("path", { d: placePath(f.d || f, it.x, it.y, s), fill: tint(paint(f.color || it.color || "amber"), f.strength || 0.3) }, g)),
        );
        (src.paths || []).forEach((d) => stroke(placePath(typeof d === "string" ? d : d.d, it.x, it.y, s)));
        if (it.label) label(it.label, it.x + width / 2, it.y + (src.h ? src.h * s : width) + 16, { size: 18, halo: true });
        break;
      }
      case "map": {
        const kit = global.Chalktalk.mapKit;
        const { x, y, w, h } = it;
        if (!kit) {
          card(x, y, w, h, 12);
          label("Maps need the Chalktalk helper running.", x + w / 2, y + h / 2, { size: 16, color: "gray" });
          break;
        }
        const usNames = new Set(kit.us.features.map((f) => String(f.properties.name).toLowerCase()));
        const wantsUs = it.states || it.region === "usa" || (it.focus || []).some((n) => usNames.has(String(n).toLowerCase()));
        const zoomed = Boolean(it.focus || it.bbox);
        const world = zoomed ? kit.world50 : kit.world110;
        const lookup = (names) =>
          names.flatMap((n) => {
            const want = String(n).toLowerCase();
            const match = (f) => String(f.properties.name).toLowerCase() === want;
            const states = kit.us.features.filter(match);
            return states.length && !/ \(country\)$/.test(want) ? states : kit.world50.features.filter(match);
          });
        const target = it.bbox
          ? { type: "MultiPoint", coordinates: [[it.bbox[0], it.bbox[1]], [it.bbox[2], it.bbox[3]], [it.bbox[0], it.bbox[3]], [it.bbox[2], it.bbox[1]]] }
          : it.focus
            ? { type: "FeatureCollection", features: lookup(it.focus) }
            : { type: "FeatureCollection", features: it.region === "usa" ? kit.us.features : world.features };
        const proj = it.region === "usa" && !zoomed ? kit.lib.geoAlbersUsa() : it.region === "world" && !zoomed ? kit.lib.geoNaturalEarth1() : kit.lib.geoMercator();
        proj.fitExtent([[x + 14, y + 14], [x + w - 14, y + h - 14]], target);
        const path = kit.lib.geoPath(proj);
        const clipId = `sk-map-${Math.random().toString(36).slice(2, 8)}`;
        make("rect", { x, y, width: w, height: h, rx: 12 }, make("clipPath", { id: clipId }, svg.querySelector("defs")));
        const frame = make("g", { "clip-path": `url(#${clipId})` }, g);
        fade(make("rect", { x, y, width: w, height: h, fill: "#e6eef3" }, frame));
        const inner = make("g", {}, frame);
        inner.style.transformOrigin = "0 0";
        const land = make("g", {}, inner);
        const drawSet = (features) =>
          features.forEach((f) => {
            const d = path(f);
            if (d) make("path", { d, fill: "#f5f2ea", stroke: "#a7a297", "stroke-width": 0.8, "vector-effect": "non-scaling-stroke" }, land);
          });
        if (it.region !== "usa" || zoomed) drawSet(world.features);
        if (wantsUs) drawSet(kit.us.features);
        fade(land);
        out.push({ node: make("rect", { x, y, width: w, height: h, rx: 12, fill: "none", stroke: "#8c877d", "stroke-width": 1.2 }, g), kind: "fade", at: it.at });
        const rec = { g: inner, proj, path, lookup, x, y, w, h, k: 1 };
        codes[`map:${it.id || "map"}`] = rec;
        g = inner;
        (it.highlight || []).forEach((r) => mapRegion(rec, r));
        (it.pins || []).forEach((p) => mapPin(rec, p));
        (it.routes || []).forEach((r) => mapRoute(rec, r));
        break;
      }
      case "region":
      case "pin":
      case "route":
      case "zoom": {
        const rec = codes[`map:${it.map || "map"}`];
        if (!rec) break;
        rec.g.append(g);
        if (it.type === "region") mapRegion(rec, it);
        else if (it.type === "pin") mapPin(rec, it);
        else if (it.type === "route") mapRoute(rec, it);
        else {
          const target = it.bbox
            ? { type: "MultiPoint", coordinates: [[it.bbox[0], it.bbox[1]], [it.bbox[2], it.bbox[3]], [it.bbox[0], it.bbox[3]], [it.bbox[2], it.bbox[1]]] }
            : { type: "FeatureCollection", features: rec.lookup(it.focus || []) };
          const [[x0, y0], [x1, y1]] = rec.path.bounds(target);
          if (!(x1 > x0 && y1 > y0)) break;
          const k = Math.min(14, 0.85 * Math.min(rec.w / (x1 - x0), rec.h / (y1 - y0)));
          const tx = rec.x + rec.w / 2 - k * ((x0 + x1) / 2);
          const ty = rec.y + rec.h / 2 - k * ((y0 + y1) / 2);
          rec.k = k;
          out.push({ node: rec.g, kind: "zoom", to: `translate(${tx}px, ${ty}px) scale(${k})`, at: it.at });
        }
        break;
      }
      case "timeline": {
        const { x, y, w } = it;
        const from = Number(it.from);
        const to = Number(it.to);
        const span = to - from || 1;
        const X = (when) => x + ((Number(when) - from) / span) * w;
        const line = { X, y, count: 0, labels: [], stems: [] };
        codes[`timeline:${it.id || "timeline"}`] = line;
        (it.eras || []).forEach((era) => {
          const x0 = X(era.from);
          const x1 = X(era.to);
          const tone = paint(era.color || "amber");
          fade(make("rect", { x: x0, y: y - 13, width: Math.max(6, x1 - x0), height: 26, rx: 13, fill: tint(tone, 0.22) }, g));
          if (era.label) label(era.label, (x0 + x1) / 2, y + 30, { size: 15, color: era.color || "gray", maxWidth: Math.max(60, x1 - x0) });
        });
        stroke(wobble(rand, [[x - 6, y], [x + w, y]], 1.1));
        stroke(`M${x + w - 11} ${y - 7} L${x + w + 1} ${y} L${x + w - 11} ${y + 7}`);
        const steps = it.dates
          ? [3600e3, 2 * 3600e3, 3 * 3600e3, 6 * 3600e3, 12 * 3600e3, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY, 365 * DAY]
          : [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
        const most = it.dates ? 6 : 8;
        const step = (!it.dates && it.tick) || steps.find((s) => span / s <= most) || Math.ceil(span / most);
        const tickText = (t) => (!it.dates ? String(t) : step < DAY && t % DAY ? clockOf(t) : dayOf(t));
        for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
          stroke(`M${X(t)} ${y - 5} L${X(t)} ${y + 5}`);
          if (!(it.eras || []).length) label(tickText(t), X(t), y + 22, { size: 13, color: "gray" });
        }
        (it.events || []).forEach((e) => event(line, e));
        break;
      }
      case "event": {
        const line = codes[`timeline:${it.timeline || "timeline"}`];
        if (line) event(line, it);
        break;
      }
      case "bars": {
        const { x, y, w, h } = it;
        const bars = it.bars || [];
        const top = it.max || Math.max(1, ...bars.map((b) => Number(b.value) || 0));
        const gap = 16;
        const bw = (w - gap * (bars.length + 1)) / Math.max(1, bars.length);
        const base = y + h - 24;
        stroke(wobble(rand, [[x, base], [x + w, base]], 0.8));
        bars.forEach((b, i) => {
          const bx = x + gap + i * (bw + gap);
          const bh = ((Number(b.value) || 0) / top) * (h - 56);
          const tone = paint(b.color || it.color || "blue");
          fade(make("rect", { x: bx, y: base - bh, width: bw, height: bh, rx: 4, fill: tint(tone, 0.35) }, g));
          stroke(wobble(rand, [[bx, base], [bx, base - bh], [bx + bw, base - bh], [bx + bw, base]], 0.9));
          label(`${b.value}${it.unit || ""}`, bx + bw / 2, base - bh - 14, { size: 16, color: b.color || it.color, maxWidth: bw + gap });
          if (b.label) label(b.label, bx + bw / 2, base + 14, { size: 15, maxWidth: bw + gap });
        });
        break;
      }
      case "code": {
        // A line longer than the board allows is cut with an ellipsis rather than run off the edge.
        const fits = Math.max(10, Math.floor((svg.viewBox.baseVal.width - BOARD_PAD - it.x - GUTTER - 16) / CHAR_W));
        const lines = (it.lines || []).map((l) => (l.length > fits ? `${l.slice(0, fits - 1)}…` : l));
        const start = it.start || 1;
        const w = it.w || GUTTER + 16 + Math.max(10, ...lines.map((l) => l.length)) * CHAR_W;
        const h = lines.length * LINE_H + 16;
        codes[it.id || "code"] = { x: it.x, y: it.y, start, lines };
        fade(make("rect", { x: it.x, y: it.y, width: w, height: h, rx: 8, fill: "var(--sketch-code-bg, rgba(127,127,127,0.08))", stroke: "rgba(127,127,127,0.35)" }, g));
        if (it.file) label(`${it.file}:${start}`, it.x, it.y - 12, { size: 13, anchor: "start", mono: true, color: "gray" });
        lines.forEach((line, i) => {
          const ly = it.y + 8 + i * LINE_H + LINE_H / 2;
          fade(write(g, { text: String(start + i), size: 12, anchor: "end", mono: true, color: "gray", clamp: false }, it.x + GUTTER - 10, ly));
          fade(write(g, { text: line, size: 13, anchor: "start", mono: true, clamp: false }, it.x + GUTTER, ly));
        });
        break;
      }
      case "ring":
      case "underline": {
        const c = codes[it.code || "code"];
        const row = it.line - c.start;
        const text = c.lines[row] || "";
        const cy = c.y + 8 + row * LINE_H + LINE_H / 2;
        const [a, b] = it.cols || [text.length - text.trimStart().length, text.length];
        const x0 = c.x + GUTTER + a * CHAR_W;
        const x1 = c.x + GUTTER + b * CHAR_W;
        if (it.type === "ring") stroke(wobble(rand, oval((x0 + x1) / 2, cy, (x1 - x0) / 2 + 10, 14), 1));
        else stroke(wobble(rand, [[x0, cy + 11], [x1, cy + 11]], 1));
        if (it.note) {
          const at = it.noteAt || [x1 + 24, cy];
          label(it.note, at[0], at[1], { size: 18, anchor: "start" });
        }
        break;
      }
      case "figure": {
        const { x, y, w, h } = it;
        const fo = make("foreignObject", { x, y, width: w, height: h }, g);
        const host = document.createElement("div");
        host.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden";
        fo.append(host);
        fade(fo);
        figure3d(host, it, svg.dataset.three);
        if (it.label) label(it.label, x + w / 2, y + h + 16, { size: 18, halo: true });
        break;
      }
      case "image":
        fade(make("image", { href: it.href, x: it.x || 0, y: it.y || 0, width: it.w, height: it.h, preserveAspectRatio: "xMidYMid meet" }, g));
        break;
    }
    if (it.open) {
      g.style.cursor = "pointer";
      g.addEventListener("click", () => open(it.open));
    }
    return out;
  }

  let audio = null;
  let noise = null;
  // Every drawing sound plays through a bus for its board (or "marks" for page highlights), so a
  // pause, a skip or a redraw can silence what is already scheduled by cutting the bus.
  const buses = new Map();
  const bus = (c, scope) => {
    let node = buses.get(scope);
    if (!node) {
      node = c.createGain();
      node.connect(c.destination);
      buses.set(scope, node);
    }
    return node;
  };
  const soundOn = () => {
    try {
      return global.localStorage.getItem("chalktalkSound") !== "off";
    } catch {
      return true;
    }
  };
  function mixer() {
    if (!soundOn()) return null;
    if (!audio) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      audio = new Ctx();
      const length = audio.sampleRate * 2;
      noise = audio.createBuffer(1, length, audio.sampleRate);
      const data = noise.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = white * 0.5 + brown * 3;
      }
    }
    if (audio.state === "suspended") audio.resume().catch(() => {});
    return audio;
  }
  const sound = {
    scratch(delay, duration, kind = "pen", scope = kind === "marker" ? "marks" : "board") {
      const c = mixer();
      if (!c || !(duration > 0.05)) return;
      const t0 = c.currentTime + Math.max(0, delay);
      const t1 = t0 + duration;
      const src = c.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const low = c.createBiquadFilter();
      low.type = "highpass";
      low.frequency.value = kind === "marker" ? 700 : 1100;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = (kind === "marker" ? 1900 : 3400) + Math.random() * 600;
      band.Q.value = 0.8;
      const level = kind === "marker" ? 0.07 : 0.045;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(level, t0 + 0.04);
      gain.gain.setValueAtTime(level, Math.max(t0 + 0.05, t1 - 0.06));
      gain.gain.linearRampToValueAtTime(0, t1);
      const wobble = c.createOscillator();
      wobble.frequency.value = 7 + Math.random() * 6;
      const depth = c.createGain();
      depth.gain.value = level * 0.45;
      wobble.connect(depth).connect(gain.gain);
      src.connect(low).connect(band).connect(gain).connect(bus(c, scope));
      src.start(t0, Math.random() * 1.5);
      src.stop(t1 + 0.05);
      wobble.start(t0);
      wobble.stop(t1 + 0.05);
      sound.flick(t1 - c.currentTime, scope);
    },
    flick(delay, scope = "board") {
      const c = mixer();
      if (!c) return;
      const t0 = c.currentTime + Math.max(0, delay);
      const src = c.createBufferSource();
      src.buffer = noise;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 4200;
      band.Q.value = 1.4;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.05, t0);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.07);
      src.connect(band).connect(gain).connect(bus(c, scope));
      src.start(t0, Math.random());
      src.stop(t0 + 0.08);
    },
    wipe(delay, scope = "board") {
      const c = mixer();
      if (!c) return;
      const t0 = c.currentTime + Math.max(0, delay);
      const src = c.createBufferSource();
      src.buffer = noise;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 0.7;
      band.frequency.setValueAtTime(900, t0);
      band.frequency.exponentialRampToValueAtTime(2600, t0 + 0.32);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.07, t0 + 0.08);
      gain.gain.linearRampToValueAtTime(0, t0 + 0.36);
      src.connect(band).connect(gain).connect(bus(c, scope));
      src.start(t0, Math.random());
      src.stop(t0 + 0.4);
    },
    thump(delay, scope = "board") {
      const c = mixer();
      if (!c) return;
      const t0 = c.currentTime + Math.max(0, delay);
      const src = c.createBufferSource();
      src.buffer = noise;
      const lowpass = c.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 520;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
      src.connect(lowpass).connect(gain).connect(bus(c, scope));
      src.start(t0, Math.random());
      src.stop(t0 + 0.14);
    },
    // Silence everything already scheduled on one bus, or on all of them.
    stop(scope) {
      for (const [key, node] of [...buses]) {
        if (scope && key !== scope) continue;
        try {
          node.gain.cancelScheduledValues(0);
          node.disconnect();
        } catch {}
        buses.delete(key);
      }
    },
  };

  function placePath(d, x, y, s) {
    const tokens = String(d).match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [];
    const parts = [];
    let cmd = "M";
    let first = true;
    let pair = [];
    let single = false;
    tokens.forEach((tok) => {
      if (/[a-zA-Z]/.test(tok)) {
        cmd = tok;
        single = /[HhVv]/.test(cmd);
        pair = [];
        parts.push(tok);
        return;
      }
      const n = Number(tok);
      const abs = cmd === cmd.toUpperCase() || (first && cmd === "m");
      if (single) {
        parts.push(String(abs ? (/[Hh]/.test(cmd) ? x : y) + n * s : n * s));
        first = false;
        return;
      }
      pair.push(n);
      if (pair.length === 2) {
        parts.push(abs ? `${x + pair[0] * s} ${y + pair[1] * s}` : `${pair[0] * s} ${pair[1] * s}`);
        pair = [];
        first = false;
      }
    });
    return parts.join(" ");
  }

  async function prepare(items, base) {
    const C = global.Chalktalk;
    const icons = [...new Set(items.filter((it) => it && it.type === "icon" && it.name).map((it) => it.name))];
    const saved = [...new Set(items.filter((it) => it && it.type === "sketch" && it.use).map((it) => it.use))];
    const maps = items.some((it) => it && it.type === "map");
    if (base) global.CHALKTALK_THREE = global.CHALKTALK_THREE || `${base}/three.js`;
    const jobs = [];
    if (icons.length && base)
      jobs.push(
        fetch(`${base}/icons.json?names=${encodeURIComponent(icons.join(","))}`)
          .then((r) => r.json())
          .then((found) => (C.iconCache = { ...(C.iconCache || {}), ...found }))
          .catch(() => {}),
      );
    saved.forEach((name) =>
      jobs.push(
        fetch(`${base}/library/${encodeURIComponent(name)}.json?k=${encodeURIComponent(global.__chalktalkKey || "")}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((sk) => sk && (C.library = { ...(C.library || {}), [name]: sk }))
          .catch(() => {}),
      ),
    );
    if (maps && base && !C.mapKit)
      jobs.push(
        (async () => {
          const lib = await import(`${base}/maps.js`);
          const load = (name) => fetch(`${base}/map/${name}.json`).then((r) => r.json());
          const [w110, w50, us] = await Promise.all([load("world-110m"), load("world-50m"), load("us-states")]);
          C.mapKit = {
            lib,
            world110: lib.feature(w110, w110.objects.countries),
            world50: lib.feature(w50, w50.objects.countries),
            us: lib.feature(us, us.objects.states),
          };
        })().catch(() => {}),
      );
    await Promise.all(jobs);
  }

  // One thing, one place. A board only grows, so an item drawn again on the same spot of the same
  // kind (a step updating an icon, a note, a card) replaces the earlier one instead of stacking on
  // it. Items opt out with "keep": true. Scene steps are filtered before anything is built.
  function dedupe(scene) {
    const SPOT = 12;
    let seen = [];
    (scene.steps || []).forEach((step) => {
      if (step.clear) seen = [];
      (step.items || []).forEach((it) => {
        if (it.keep || !["box", "text", "icon", "sketch", "image", "person", "bubble", "figure"].includes(it.type)) return;
        if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) return;
        const before = seen.find((s) => s.type === it.type && Math.abs(s.x - it.x) <= SPOT && Math.abs(s.y - it.y) <= SPOT);
        if (before) before.item.drop = true;
        seen = seen.filter((s) => s !== before);
        seen.push({ type: it.type, x: it.x, y: it.y, item: it });
      });
    });
    (scene.steps || []).forEach((step) => (step.items = (step.items || []).filter((it) => !it.drop)));
  }

  // A row redrawn in a later step (a spine that grows) keeps every card in a fixed slot, sized
  // for the longest version of that row, and only draws the cards and arrows that are new or
  // changed. Without this, a 2-card row and a 4-card row at the same spot stack on each other.
  function expandRows(scene) {
    const steps = scene.steps || [];
    const segs = [];
    let seg = 0;
    steps.forEach((step, i) => {
      if (step.clear && i) seg++;
      segs.push(seg);
    });
    const keyOf = (it, s) => `${s}|${it.x}|${it.y}|${it.w}`;
    const slots = {};
    steps.forEach((step, i) =>
      (step.items || []).forEach((it) => {
        // slots are counted across the whole lesson, so a spine redrawn after a clear keeps its card sizes
        if (it && it.type === "row" && Array.isArray(it.items)) slots[keyOf(it, 0)] = Math.max(slots[keyOf(it, 0)] || 0, it.items.length);
      }),
    );
    const drawn = new Map();
    steps.forEach((step, i) => {
      if (step.clear && i) drawn.clear();
      step.items = (step.items || []).flatMap((it) => {
        if (!it || it.type !== "row" || !Array.isArray(it.items) || !it.items.length) return [it];
        const n = slots[keyOf(it, 0)] || it.items.length;
        const gap = it.gap ?? 16;
        const h = it.h || 58;
        const bw = (it.w - gap * (n - 1)) / n;
        const out = [];
        it.items.forEach((cell, k) => {
          const x = it.x + k * (bw + gap);
          const box = { ...cell, type: "box", x, y: it.y, w: bw, h, on: cell.on ?? it.on, at: it.at, look: cell.look ?? it.look, __row: true };
          delete box.arrow;
          const id = `box|${x.toFixed(1)}|${it.y}`;
          const sig = JSON.stringify([box.label, box.sub, box.color, box.brand]);
          if (drawn.get(id) !== sig) {
            drawn.set(id, sig);
            out.push({ ...box, keep: true });
          }
          if (k > 0) {
            const aid = `arrow|${x.toFixed(1)}|${it.y}`;
            const asig = String(cell.arrow || it.arrow || "");
            if (drawn.get(aid) !== asig) {
              drawn.set(aid, asig);
              const from = x - gap;
              out.push({ type: "arrow", from: [from, it.y + h / 2], to: [x, it.y + h / 2], color: cell.arrow || it.arrow, on: box.on, at: it.at });
            }
          }
        });
        return out;
      });
    });
  }

  function layout(scene, W, H) {
    const items = (scene.steps || []).flatMap((s) => s.items || []);
    const ends = items.flatMap((it) =>
      it.type === "arrow" ? [it.from, it.to] : it.type === "line" ? it.points || [] : it.type === "bubble" && it.to ? [it.to] : [],
    );
    const near = (r, pad) => ends.some((p) => Array.isArray(p) && p[0] > r.x - pad && p[0] < r.x + r.w + pad && p[1] > r.y - pad && p[1] < r.y + r.h + pad);
    const gap = 10;
    let placed = [];
    const all = [];
    const inside = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
    // A box drawn inside another (builds inside a machine, a step inside a phase) is nesting, not a collision.
    const hit = (r) => placed.find((p) => !inside(r, p) && !inside(p, r) && r.x < p.x + p.w + gap && p.x < r.x + r.w + gap && r.y < p.y + p.h + gap && p.y < r.y + r.h + gap);
    (scene.steps || []).forEach((step) => {
      if (step.clear) placed = [];
      (step.items || []).forEach((it) => place(it));
    });
    return all;
    function place(it) {
      if (!["box", "bubble", "figure"].includes(it.type) || ![it.x, it.y, it.w, it.h].every(Number.isFinite)) return;
      const r = { x: it.x, y: it.y, w: it.w, h: it.h };
      if (!near(r, 24)) {
        for (let tries = 0, other = hit(r); other && tries < 6; tries++, other = hit(r)) {
          if (other.y + other.h + gap + r.h <= H) r.y = other.y + other.h + gap;
          else if (other.x + other.w + gap + r.w <= W) r.x = other.x + other.w + gap;
          else break;
        }
        it.x = r.x;
        it.y = r.y;
      }
      placed.push(r);
      all.push(r);
    }
  }

  function mount(container, scene) {
    const W = scene.width || 680;
    const H = scene.height || 400;
    const rand = seeded(scene.seed || 11);
    const codes = {};
    const editorUrl = (target) => {
      const m = /^(.*?)(?::(\d+))?$/.exec(target);
      const file = m[1].startsWith("/") ? m[1] : `${scene.root || ""}/${m[1]}`;
      return `${scene.editor || "vscode"}://file${file}${m[2] ? `:${m[2]}` : ""}`;
    };
    const open = (target) => (scene.onOpen ? scene.onOpen(target) : (location.href = editorUrl(target)));

    container.innerHTML = "";
    const svg = make("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": scene.title || "Chalktalk" }, container);
    const shadowId = `sk-shadow-${Math.random().toString(36).slice(2, 8)}`;
    const defs = make("defs", {}, svg);
    const filter = make("filter", { id: shadowId, x: "-20%", y: "-20%", width: "140%", height: "160%" }, defs);
    make("feDropShadow", { dx: 0, dy: 4, stdDeviation: 6, "flood-color": "#1b1b18", "flood-opacity": 0.12 }, filter);
    svg.dataset.shadow = shadowId;
    svg.dataset.look = scene.look || "solid";
    svg.dataset.pen = scene.pen || "felt";
    if (scene.three || global.CHALKTALK_THREE) svg.dataset.three = scene.three || global.CHALKTALK_THREE;
    svg.style.display = "block";
    if (scene.background) make("image", { href: scene.background, x: 0, y: 0, width: W, height: H, preserveAspectRatio: "xMidYMid meet" }, svg);
    datedTimelines(scene);
    expandRows(scene);
    dedupe(scene);
    fitBoxes(scene);
    svg.__boxes = layout(scene, W, H);
    anchorArrows(scene);
    svg.__plan = [];
    (scene.steps || []).reduce((s, step, i) => {
      const at = step.clear && i ? s + 1 : s;
      svg.__plan[at] = (svg.__plan[at] || []).concat((step.items || []).map(footprintOf).filter(Boolean));
      return at;
    }, 0);
    let seg = 0;
    const steps = (scene.steps || []).map((step, i) => {
      if (step.clear && i) seg++;
      svg.dataset.seg = String(seg);
      // One malformed item must not blank the whole board: draw the rest and say which one failed.
      return (step.items || []).flatMap((it) => {
        try {
          return build(svg, it, rand, codes, open);
        } catch (e) {
          console.error(`chalktalk: step ${i + 1} skipped a ${it && it.type} item: ${e && e.message}`);
          return [];
        }
      });
    });

    const bar = document.createElement("div");
    bar.className = "sketch-bar";
    bar.style.cssText = "display:flex;align-items:center;gap:8px;margin-top:8px";
    const caption = document.createElement("span");
    caption.className = "sketch-caption";
    caption.style.cssText = "flex:1;min-height:1.5em";
    bar.append(caption);
    const button = (text, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", fn);
      bar.append(b);
      return b;
    };
    container.append(bar);
    const say = document.createElement("p");
    say.className = "sketch-say";
    say.style.cssText = "margin:8px 0 0;opacity:.8;line-height:1.6";
    container.append(say);

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const voice = global.speechSynthesis;
    const clips = scene.audio || [];
    let clip = null;
    let current = 0;
    let timer = null;
    let auto = scene.autoplay !== false;
    let speaking = Boolean(scene.voice && (voice || clips.length));
    let run = 0;

    const hide = (i) =>
      steps[i].forEach(({ node, kind, rise }) => {
        node.style.transition = "none";
        if (rise) node.style.transform = "translateY(6px)";
        if (kind === "fade") node.style.opacity = 0;
        else if (kind === "zoom") node.style.transform = "none";
        else {
          // Park the dash a little past the end, so its rounded cap does not show as a dot
          // where the stroke will start before it is drawn.
          const L = node.getTotalLength();
          node.style.strokeDasharray = `${L} ${L + 60}`;
          node.style.strokeDashoffset = L + 30;
        }
      });

    const scope = `board-${Math.random().toString(36).slice(2, 8)}`;
    const reveal = (i, animate, stretch = 1) => {
      let t = 0;
      // Draw in the order things are spoken, not the order they are listed: an item cued late in
      // the sentence but written first must not hold back everything after it. Uncued parts stay
      // with the cued item before them.
      let last = 0;
      const order = steps[i]
        .map((entry, n) => {
          if (typeof entry.at === "number") last = entry.at;
          return { entry, key: last, n };
        })
        .sort((a, b) => a.key - b.key || a.n - b.n)
        .map((x) => x.entry);
      order.forEach(({ node, kind, at, rise, to }) => {
        if (animate && typeof at === "number") t = Math.max(t, at);
        if (kind === "zoom") {
          node.style.transition = animate ? `transform 1.6s cubic-bezier(.45,0,.2,1) ${t}s` : "none";
          node.style.transform = to;
          if (animate && scene.sound !== false) sound.wipe(t, scope);
          if (animate) t += 1.3;
        } else if (kind === "fade") {
          node.style.transition = animate ? `opacity .45s ease ${t}s, transform .55s cubic-bezier(.22,1,.36,1) ${t}s` : "none";
          node.style.opacity = 1;
          if (rise) node.style.transform = "none";
          if (animate && rise && scene.sound !== false) sound.thump(t, scope);
          if (animate) t += 0.04 * stretch;
        } else {
          const d = Math.min(0.9, Math.max(0.2, node.getTotalLength() / 700));
          node.style.transition = animate ? `stroke-dashoffset ${d}s ease-in-out ${t}s` : "none";
          node.style.strokeDashoffset = 0;
          if (animate && scene.sound !== false) sound.scratch(t, d, "pen", scope);
          if (animate) t += d * 0.85 * stretch;
        }
      });
      return t;
    };

    function go(i, stretch = 1) {
      clearTimeout(timer);
      // a new draw (next, back, or the same step re-timed to the voice) replaces the old sounds
      sound.stop(scope);
      if (voice) voice.cancel();
      if (clip) clip.pause();
      if (!steps.length) return;
      const mine = ++run;
      const before = current;
      current = Math.max(0, Math.min(steps.length - 1, i));
      let start = 0;
      for (let k = current; k > 0; k--) {
        if (scene.steps[k].clear) {
          start = k;
          break;
        }
      }
      steps.forEach((_, k) => hide(k));
      svg.getBoundingClientRect();
      for (let k = start; k < current; k++) reveal(k, false);
      const step = scene.steps[current];
      if (step.clear && current === before + 1 && !still) {
        if (scene.sound !== false) sound.wipe(0, scope);
        svg.style.transition = "none";
        svg.style.opacity = "0";
        svg.getBoundingClientRect();
        svg.style.transition = "opacity .35s ease";
        svg.style.opacity = "1";
      }
      caption.textContent = step.caption || "";
      say.textContent = step.say || "";
      const took = reveal(current, !still, stretch);
      const pause = (scene.pause ?? 0.4) * 1000;
      let drawn = false;
      let spoken = !speaking;
      const advance = () => {
        if (mine === run && drawn && spoken && auto && current < steps.length - 1) timer = setTimeout(() => go(current + 1), pause);
      };
      setTimeout(() => {
        drawn = true;
        advance();
      }, took * 1000);
      const finish = () => {
        spoken = true;
        advance();
      };
      if (speaking && clips[current]) {
        clip = new Audio(clips[current]);
        clip.onended = finish;
        clip.onerror = finish;
        clip.play().catch(finish);
      } else if (speaking && voice) {
        const u = new SpeechSynthesisUtterance(step.say || step.caption || "");
        u.rate = scene.rate || 0.9;
        const chosen = pickVoice(scene.voiceName);
        if (chosen) u.voice = chosen;
        u.onend = () => {
          spoken = true;
          advance();
        };
        u.onerror = u.onend;
        voice.speak(u);
      } else spoken = true;
      return took;
    }

    button("Back", () => {
      auto = false;
      go(current - 1);
    });
    button("Next", () => {
      auto = false;
      go(current + 1);
    });
    button("Replay", () => {
      auto = scene.autoplay !== false;
      go(0);
    });
    if (voice || clips.length) {
      const read = button(speaking ? "Stop reading" : "Read aloud", () => {
        speaking = !speaking;
        read.textContent = speaking ? "Stop reading" : "Read aloud";
        auto = true;
        go(current);
      });
    }
    if (scene.fullscreen && container.requestFullscreen) button("Full screen", () => container.requestFullscreen());

    if (scene.onAsk && scene.followups && scene.followups.length) {
      const more = document.createElement("div");
      more.className = "sketch-followups";
      more.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px";
      scene.followups.forEach((f) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = `${f.label} ↗`;
        b.addEventListener("click", () => scene.onAsk(f.prompt || f.label));
        more.append(b);
      });
      container.append(more);
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        auto = false;
        go(current + 1);
      } else if (e.key === "ArrowLeft") {
        auto = false;
        go(current - 1);
      } else if (e.key === "r") go(0);
    });

    go(0);
    return { go, next: () => go(current + 1), back: () => go(current - 1) };
  }

  global.Chalktalk = { mount, prepare, palette: PALETTE, brands: BRANDS, say, hush, figure: figure3d, sound };
})(window);
