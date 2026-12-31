import { chmod, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { Coder, OWN } from "./coder.ts";
import { pageKey, sameKey } from "./key.ts";
import { Quick, type Look } from "./quick.ts";
import { download, Voice } from "./voice.ts";

const PORT = 47321;
const BASE = `http://127.0.0.1:${PORT}`;
const HOME = `${homedir()}/.chalktalk`;
const TOKEN_FILE = `${HOME}/token`;
const BLOCKED_FILE = `${HOME}/blocked.json`;
const SEEN_FILE = `${HOME}/seen-sites.json`;
const SCRIPTS = new Set(["point.js", "engine.js", "explain.js", "quick.js", "hands.js", "learn.js"]);
const DESKTOP_ORIGINS = new Set(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]);
const RECENT_LIMIT = 12;
const LONG_POLL_MS = 50_000;
const LISTENING_GRACE_MS = LONG_POLL_MS + 20_000;

const [command = "serve", ...rest] = Bun.argv.slice(2);

function flag(name: string, fallback: string): string {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] ? rest[i + 1] : fallback;
}

function positional(): string[] {
  const out: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) i++;
    else out.push(rest[i]);
  }
  return out;
}

const sessionName = flag("name", process.env.CHALKTALK_SESSION ?? basename(process.cwd()));
const agentName = flag("as", "").slice(0, 40);

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function token(): Promise<string> {
  const file = Bun.file(TOKEN_FILE);
  return (await file.exists()) ? (await file.text()).trim() : "";
}

async function readList(path: string): Promise<string[]> {
  const file = Bun.file(path);
  if (!(await file.exists())) return [];
  const saved: unknown = await file.json().catch(() => null);
  return Array.isArray(saved) ? saved.map(String) : [];
}

async function internal(path: string, body?: unknown): Promise<Response | null> {
  try {
    return await fetch(BASE + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-sketch-token": await token(), "x-sketch-session": sessionName, "x-sketch-agent": agentName, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

export type Session = {
  name: string;
  agent: string;
  waiter: ((line: string | null) => void) | null;
  lastSeen: number;
  queue: string[];
  thinkingSince: number;
  doing: string;
  plan: string[];
  step: number;
  lessonDir: string | null;
  lessonSent: boolean;
  offered: Set<string>;
  reply: string;
  answer: Answer | null;
  lastPath: string;
  lastTab: string;
  lessonTab: string;
  lastOrigin: string;
  noteAt: number;
  ackAt: number;
  postedAt: number;
  startedAt: number;
};

// A short answer from the session: said out loud, with a ring on the thing it's about when there is one. An offer is the
// question it ends with, when they can say yes to that.
export type Answer = { say: string; offer?: string; rect?: { x: number; y: number; w: number; h: number }; selector?: string; text?: string };

const bundles = new Map<string, Promise<string | null>>();
function bundle(entry: string): Promise<string | null> {
  let code = bundles.get(entry);
  if (!code) {
    code = Bun.build({ entrypoints: [new URL(`./${entry}`, import.meta.url).pathname], format: "esm", target: "browser", minify: true })
      .then(async (built) => (built.success && built.outputs[0] ? await built.outputs[0].text() : null))
      .catch(() => null);
    bundles.set(entry, code);
  }
  return code;
}
const threeBundle = () => bundle("three.entry.js");

const MAP_FILES: Record<string, string> = {
  "world-110m": "node_modules/world-atlas/countries-110m.json",
  "world-50m": "node_modules/world-atlas/countries-50m.json",
  "us-states": "node_modules/us-atlas/states-10m.json",
};

type IconSet = { width: number; height: number; icons: Record<string, { body: string }>; aliases?: Record<string, { parent: string }> };
let iconSet: Promise<IconSet | null> | null = null;
function icons(): Promise<IconSet | null> {
  iconSet ??= Bun.file(new URL("./node_modules/@iconify-json/lucide/icons.json", import.meta.url))
    .json()
    .then((j) => j as IconSet)
    .catch(() => null);
  return iconSet;
}
async function iconBodies(names: string[]): Promise<Record<string, string>> {
  const set = await icons();
  const out: Record<string, string> = {};
  if (!set) return out;
  for (const name of names.slice(0, 80)) {
    const real = set.icons[name] ? name : set.aliases?.[name]?.parent;
    if (real && set.icons[real]) out[name] = set.icons[real].body;
  }
  return out;
}

async function serve(): Promise<void> {
  const idleHours = Number(flag("hours", "3"));
  const secret = crypto.randomUUID();
  const key = await pageKey();
  const sessions = new Map<string, Session>();
  const quick = new Quick();
  const voice = new Voice();
  const unaddressed: string[] = [];
  const recent: Array<{ id: string; dir: string; title: string; path: string; origin: string }> = [];
  type VideoJob = { state: "rendering" | "done" | "failed"; left?: number; file?: string; error?: string };
  const videoJobs = new Map<string, VideoJob>();
  const reveal = (file: string) => {
    const cmd = process.platform === "darwin" ? ["open", "-R", file] : process.platform === "win32" ? ["explorer", `/select,${file}`] : ["xdg-open", file.replace(/[^/]+$/, "")];
    try {
      Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" });
    } catch {}
  };
  function startVideo(dir: string): VideoJob {
    const lessonFile = `${dir}/lesson.json`;
    let title = "lesson";
    try {
      title = String(JSON.parse(require("node:fs").readFileSync(lessonFile, "utf8")).title || title);
    } catch {}
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "lesson";
    const file = `${homedir()}/Downloads/${slug}.mp4`;
    const fs = require("node:fs");
    // Already made from this exact lesson and voice: hand it straight back.
    try {
      const made = fs.statSync(file).mtimeMs;
      const inputs = [lessonFile, `${dir}/lesson.mp3`].filter((f) => fs.existsSync(f)).map((f) => fs.statSync(f).mtimeMs);
      if (inputs.every((t: number) => t < made)) {
        const done: VideoJob = { state: "done", file };
        videoJobs.set(dir, done);
        reveal(file);
        return done;
      }
    } catch {}
    const job: VideoJob = { state: "rendering", file };
    videoJobs.set(dir, job);
    const proc = Bun.spawn(["bun", fileURLToPath(new URL("./video.ts", import.meta.url)), dir, "--out", file], { stdout: "pipe", stderr: "pipe" });
    (async () => {
      const decoder = new TextDecoder();
      let tail = "";
      for await (const chunk of proc.stdout) {
        tail += decoder.decode(chunk);
        const left = [...tail.matchAll(/(\d+)s left/g)].pop();
        const total = /recording (\d+)s/.exec(tail);
        if (left) job.left = Number(left[1]);
        else if (total) job.left = Number(total[1]);
      }
      const code = await proc.exited;
      if (code === 0) {
        job.state = "done";
        job.left = 0;
        reveal(file);
      } else {
        job.state = "failed";
        job.error = (await new Response(proc.stderr).text()).trim().slice(0, 300) || "video render failed";
      }
    })();
    return job;
  }
  const timings: Array<{ note: number; posted: number; started: number }> = [];
  let recentSeq = 0;
  let blocked = await readList(BLOCKED_FILE);
  const seen = new Set(await readList(SEEN_FILE));
  let lastActivity = Date.now();
  let lastAgent = "";

  const fresh = (name: string): Session => ({ name, agent: "", waiter: null, lastSeen: 0, queue: [], thinkingSince: 0, doing: "", plan: [], step: 0, lessonDir: null, lessonSent: true, offered: new Set(), reply: "", answer: null, lastPath: "", lastTab: "", lessonTab: "", lastOrigin: "", noteAt: 0, ackAt: 0, postedAt: 0, startedAt: 0 });
  // The Claude Code that we start ourselves. Only the desktop app gets to it: a web page can't set it to work.
  const own = { ...fresh(OWN), agent: "Claude" };
  const coder = new Coder(own, secret, () => quick.seen, (ask, say) => quick.learn(ask, say));
  const session = (name: string): Session => {
    const s = name === OWN ? own : (sessions.get(name) ?? fresh(name));
    if (s !== own) sessions.set(name, s);
    return s;
  };
  const find = (name: string, desktop: boolean) => (desktop && name === OWN ? own : sessions.get(name));
  const listening = (s: Session) => s === own || s.waiter !== null || Date.now() - s.lastSeen < LISTENING_GRACE_MS;
  const who = (s?: Session) => (s && s.agent) || lastAgent || "Claude";
  const stateOf = (s: Session) => (s.thinkingSince ? "thinking" : listening(s) ? "listening" : "away");
  const live = (desktop = false) => {
    const theirs = [...sessions.values()].filter((s) => s.thinkingSince || listening(s));
    return theirs.length || !desktop || !coder.on ? theirs : [own];
  };

  const waiting = (s: Session) => Boolean(s.answer || (s.lessonDir && !s.lessonSent));
  const forTab = (s: Session, tab: string | null) => !s.lessonTab || s.lessonTab === tab;
  // A page that has not picked a session still gets a lesson when one session has one to play,
  // so a lesson posted without a note is not stranded behind "choose" by a second listener.
  const pick = (asked: string | null, desktop: boolean, unsentOnly = false): Session | undefined => {
    if (asked) return find(asked, desktop);
    // It may have begun before one of theirs was there.
    if (desktop && unsentOnly && waiting(own)) return own;
    const all = live(desktop);
    if (all.length === 1) return all[0];
    return all
      .filter((s) => (unsentOnly ? waiting(s) : s.lessonDir))
      .sort((a, b) => b.postedAt - a.postedAt)[0];
  };

  function report(name: string | null, tab: string | null, desktop: boolean) {
    const list = live(desktop).map((s) => ({ id: s.name, state: stateOf(s) }));
    const s = pick(name, desktop, true);
    if (!s) return { claude: list.length ? "choose" : "away", sessions: list, session: null, agent: who(), lesson: false, queued: unaddressed.length };
    const planned = s.thinkingSince && s.plan.length ? `Step ${s.step} of ${s.plan.length} · ${s.plan[s.step - 1]}` : "";
    const mine = Boolean(tab) && tab === s.lastTab;
    return {
      claude: stateOf(s),
      session: s.name,
      own: s === own,
      sessions: list,
      agent: who(s),
      since: s.thinkingSince || null,
      doing: mine && s.thinkingSince ? planned || s.doing : "",
      plan: mine && s.thinkingSince ? s.plan : [],
      step: mine && s.thinkingSince ? s.step : 0,
      reply: mine ? s.reply : "",
      lesson: waiting(s) && forTab(s, tab),
      // When its last answer came.
      posted: s.postedAt,
      queued: s.queue.length,
    };
  }

  function deliver(line: string, to: string | null, desktop: boolean): string | null {
    const candidates = live(desktop);
    const target = to ? find(to, desktop) : candidates.length === 1 ? candidates[0] : null;
    if (!target) {
      unaddressed.push(line);
      return null;
    }
    if (target === own) coder.add(line);
    else if (target.waiter) {
      const hand = target.waiter;
      target.waiter = null;
      Object.assign(target, { thinkingSince: Date.now(), doing: "reading your note", reply: "" });
      hand(line);
    } else {
      target.queue.push(line);
    }
    return target.name;
  }

  function cors(req: Request): Record<string, string> | null {
    const origin = req.headers.get("origin");
    if (!origin) return { "Access-Control-Allow-Origin": "*" };
    if (blocked.some((entry) => origin === entry || origin.startsWith(`${entry}:`))) return null;
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Private-Network": "true",
      Vary: "Origin",
    };
  }

  const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });

  async function handleInternal(req: Request, pathname: string): Promise<Response> {
    if (req.headers.get("x-sketch-token") !== secret) return new Response("forbidden", { status: 403 });
    const s = session(req.headers.get("x-sketch-session") || "default");
    const agent = (req.headers.get("x-sketch-agent") || "").trim().slice(0, 40);
    if (agent) {
      s.agent = agent;
      lastAgent = agent;
    }
    const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
    if (pathname === "/internal/may") return json(await coder.may(body as Parameters<Coder["may"]>[0]));
    if (pathname === "/internal/next") {
      s.lastSeen = Date.now();
      const line = s.queue.shift() ?? (live().length <= 1 ? unaddressed.shift() : undefined);
      if (line) {
        Object.assign(s, { thinkingSince: Date.now(), doing: "reading your note", reply: "" });
        return new Response(line);
      }
      if (s.waiter) s.waiter(null);
      const next = await new Promise<string | null>((resolve) => {
        s.waiter = resolve;
        setTimeout(() => {
          if (s.waiter === resolve) {
            s.waiter = null;
            resolve(null);
          }
        }, LONG_POLL_MS);
      });
      s.lastSeen = Date.now();
      return next === null ? new Response(null, { status: 204 }) : new Response(next);
    }
    if (pathname === "/internal/lesson") {
      const dir = String(body.dir ?? "");
      const file = Bun.file(`${dir}/lesson.json`);
      if (!(await file.exists())) return json({ error: `no lesson.json in ${dir}` }, 400);
      const lesson = (await file.json()) as {
        followups?: Array<{ label?: string; prompt?: string }>;
        steps?: Array<{ ask?: { options?: string[] } }>;
      };
      s.offered.clear();
      for (const f of lesson.followups ?? []) s.offered.add(f.prompt ?? f.label ?? "");
      for (const step of lesson.steps ?? []) for (const option of step.ask?.options ?? []) s.offered.add(option);
      Object.assign(s, { lessonDir: dir, lessonSent: false, lessonTab: s.lastTab, thinkingSince: 0, doing: "", plan: [], step: 0, reply: "", postedAt: Date.now() });
      const first = (lesson as { title?: string; steps?: Array<{ caption?: string }> });
      recent.unshift({ id: String(++recentSeq), dir, title: first.title || first.steps?.[0]?.caption || "Explanation", path: s.lastPath, origin: s.lastOrigin });
      recent.splice(RECENT_LIMIT);
      return json({ ok: true, session: s.name });
    }
    if (pathname === "/internal/ack") {
      s.ackAt = Date.now();
      return json({ ok: true });
    }
    if (pathname === "/internal/stats") return json(timings);
    if (pathname === "/internal/plan") {
      s.plan = (Array.isArray(body.steps) ? body.steps : []).map((x) => String(x).slice(0, 80)).slice(0, 8);
      s.step = s.plan.length ? 1 : 0;
      if (!s.thinkingSince) s.thinkingSince = Date.now();
      return json({ ok: true });
    }
    if (pathname === "/internal/step") {
      s.step = Math.max(1, Math.min(s.plan.length, Number(body.n) || 1));
      return json({ ok: true });
    }
    if (pathname === "/internal/progress") {
      s.doing = String(body.text ?? "").slice(0, 120);
      if (!s.thinkingSince) s.thinkingSince = Date.now();
      return json({ ok: true });
    }
    if (pathname === "/internal/reply") {
      s.reply = String(body.text ?? "").slice(0, 400);
      if (!s.thinkingSince) s.thinkingSince = Date.now();
      return json({ ok: true });
    }
    if (pathname === "/internal/answer") {
      Object.assign(s, { answer: body, lessonTab: s.lastTab, thinkingSince: 0, doing: "", plan: [], step: 0, reply: "", postedAt: Date.now() });
      return json({ ok: true, session: s.name });
    }
    if (pathname === "/internal/busy") {
      s.thinkingSince = Date.now();
      return json({ ok: true });
    }
    if (pathname === "/internal/idle") {
      Object.assign(s, { thinkingSince: 0, doing: "", plan: [], step: 0 });
      return json({ ok: true });
    }
    if (pathname === "/internal/leave") {
      if (s.waiter) s.waiter(null);
      sessions.delete(s.name);
      return json({ ok: true });
    }
    if (pathname === "/internal/reload-blocked") {
      blocked = await readList(BLOCKED_FILE);
      return json({ ok: true, blocked });
    }
    if (pathname === "/internal/stop") {
      setTimeout(() => process.exit(0), 50);
      return json({ ok: true });
    }
    return new Response("not found", { status: 404 });
  }

  try {
    Bun.serve({
      hostname: "127.0.0.1",
      port: PORT,
      idleTimeout: 120,
      async fetch(req) {
        lastActivity = Date.now();
        const url = new URL(req.url);
        const { pathname } = url;
        if (pathname.startsWith("/internal/")) return handleInternal(req, pathname);
        const headers = cors(req);
        if (!headers) return json({ error: "origin not allowed", origin: req.headers.get("origin") }, 403);
        if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
        const name = pathname.slice(1);
        const asked = url.searchParams.get("session");
        const desktop = DESKTOP_ORIGINS.has(req.headers.get("origin") || "");
        if (req.method === "GET" && SCRIPTS.has(name)) {
          const file = Bun.file(new URL(`./${name}`, import.meta.url));
          // A hotkey was just pressed, so a question is seconds away.
          if (desktop && (name === "point.js" || name === "hands.js")) {
            quick.ready();
            voice.ready();
          }
          const prefix = desktop && name === "point.js" ? `window.__chalktalkKey=${JSON.stringify(key)};\n` : "";
          return new Response(prefix + (await file.text()), { headers: { ...headers, "Content-Type": "text/javascript" } });
        }
        const open = req.method === "GET" && (pathname === "/three.js" || pathname === "/maps.js" || pathname === "/icons.json" || pathname.startsWith("/map/"));
        if (!open && !desktop && !sameKey(url.searchParams.get("k"), key)) return json({ error: "key required" }, 401, headers);
        if (req.method === "GET" && (pathname === "/three.js" || pathname === "/maps.js")) {
          const code = await (pathname === "/three.js" ? threeBundle() : bundle("maps.entry.js"));
          if (!code) return new Response("library unavailable: run bun install in the chalktalk folder", { status: 503, headers });
          return new Response(code, { headers: { ...headers, "Content-Type": "text/javascript", "Cache-Control": "max-age=86400" } });
        }
        if (req.method === "GET" && pathname === "/icons.json") {
          const names = (url.searchParams.get("names") || "").split(",").map((n) => n.trim()).filter(Boolean);
          return json(await iconBodies(names), 200, { ...headers, "Cache-Control": "max-age=3600" });
        }
        const mapFile = /^\/map\/([\w-]+)\.json$/.exec(pathname);
        if (req.method === "GET" && mapFile && MAP_FILES[mapFile[1]]) {
          const file = Bun.file(new URL(`./${MAP_FILES[mapFile[1]]}`, import.meta.url));
          if (!(await file.exists())) return new Response("map data missing: run bun install", { status: 503, headers });
          return new Response(file, { headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "max-age=86400" } });
        }
        const libFile = /^\/library\/([\w-]+)\.json$/.exec(pathname);
        if (req.method === "GET" && libFile) {
          const file = Bun.file(`${HOME}/library/${libFile[1]}.json`);
          if (!(await file.exists())) return new Response("not found", { status: 404, headers });
          return new Response(file, { headers: { ...headers, "Content-Type": "application/json" } });
        }
        const tab = url.searchParams.get("tab");
        if (req.method === "GET" && pathname === "/status") {
          if (desktop) quick.warm();
          return json({ ...report(asked, tab, desktop), quick: desktop && quick.on }, 200, headers);
        }
        if (req.method === "POST" && pathname === "/stop" && desktop) {
          return json({ stopped: coder.stop() }, 200, headers);
        }
        // They said no to a question of our own Claude Code.
        if (req.method === "POST" && pathname === "/no" && desktop) {
          coder.refused(await req.text());
          return json({ ok: true }, 200, headers);
        }
        if (req.method === "POST" && pathname === "/say") return new Response(voice.say(await req.text()), { headers });
        // Hands-free, no hotkey says that a question is coming. Somebody who starts to talk may be asking one.
        if (req.method === "POST" && pathname === "/ready" && desktop) {
          voice.ready();
          return json({ ok: true }, 200, headers);
        }
        // Only the desktop app can show it the screen and carry out what it says.
        if (req.method === "POST" && pathname === "/quick") {
          if (!desktop) return json({ error: "the desktop app only" }, 403, headers);
          try {
            voice.ready();
            const look = JSON.parse(await req.text()) as Look;
            return json(await coder.aside(look, () => quick.look(look)), 200, headers);
          } catch (e) {
            return json({ error: e instanceof Error ? e.message : String(e) }, 502, headers);
          }
        }
        // The page says when the first step actually started drawing; that is the only number that
        // matters to a person waiting.
        // Save the lesson as a video: render it with video.ts into ~/Downloads, then show it.
        if (pathname === "/lesson/video") {
          const wanted = url.searchParams.get("recent");
          const fromRecent = wanted ? recent.find((r) => r.id === wanted) : null;
          const dir = fromRecent ? fromRecent.dir : pick(asked, desktop)?.lessonDir;
          if (!dir) return json({ state: "none", error: "no lesson to save" }, 404, headers);
          const job = videoJobs.get(dir);
          if (req.method === "GET") return json(job ?? { state: "idle" }, 200, headers);
          if (job && job.state === "rendering") return json(job, 200, headers);
          return json(startVideo(dir), 200, headers);
        }
        if (req.method === "POST" && pathname === "/lesson/started") {
          const s = pick(asked, desktop);
          if (s) {
            s.startedAt = Date.now();
            timings.unshift({ note: s.noteAt, ack: s.ackAt, posted: s.postedAt, started: s.startedAt });
            timings.splice(12);
          }
          return json({ ok: true }, 200, headers);
        }
        if (req.method === "GET" && pathname === "/recent") {
          const path = (url.searchParams.get("path") || "").replace(/\/+$/, "");
          const from = req.headers.get("origin") || "";
          return json(recent.filter((r) => r.path === path && r.origin === from).map(({ id, title }) => ({ id, title })), 200, headers);
        }
        const TYPES: Record<string, string> = {
          mp3: "audio/mpeg",
          wav: "audio/wav",
          png: "image/png",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          gif: "image/gif",
          webp: "image/webp",
          svg: "image/svg+xml",
        };
        const audioType = (name: string) => TYPES[name.slice(name.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
        const recentFile = /^\/recent\/(\d+)(?:\/([\w.-]+\.(?:mp3|wav|png|jpe?g|gif|webp|svg)))?$/i.exec(pathname);
        if (req.method === "GET" && recentFile) {
          const item = recent.find((r) => r.id === recentFile[1]);
          if (!item) return new Response("not found", { status: 404, headers });
          if (recentFile[2]) {
            const file = Bun.file(`${item.dir}/${recentFile[2]}`);
            if (!(await file.exists())) return new Response("not found", { status: 404, headers });
            return new Response(file, { headers: { ...headers, "Content-Type": audioType(recentFile[2]) } });
          }
          const lesson = (await Bun.file(`${item.dir}/lesson.json`).json()) as Record<string, unknown>;
          return json({ ...lesson, assetBase: `/recent/${item.id}/` }, 200, headers);
        }
        if (req.method === "GET" && pathname === "/lesson/live") {
          const s = pick(asked, desktop);
          if (!s || !s.lessonDir) return json({ version: 0 }, 200, headers);
          const file = Bun.file(`${s.lessonDir}/lesson.json`);
          if (!(await file.exists())) return json({ version: 0 }, 200, headers);
          const data = (await file.json().catch(() => null)) as Record<string, unknown> | null;
          if (!data) return json({ version: 0 }, 200, headers);
          return json({ ...data, version: file.lastModified, assetBase: "/lesson/" }, 200, headers);
        }
        if (req.method === "GET" && pathname === "/lesson") {
          const s = pick(asked, desktop, true);
          if (!s || !waiting(s) || !forTab(s, tab)) return new Response(null, { status: 204, headers });
          if (s.answer) {
            const { answer } = s;
            s.answer = null;
            if (s === own) coder.seen(answer);
            return json({ answer, session: s.name }, 200, headers);
          }
          s.lessonSent = true;
          const lesson = (await Bun.file(`${s.lessonDir}/lesson.json`).json()) as Record<string, unknown>;
          return json({ ...lesson, session: s.name }, 200, headers);
        }
        if (req.method === "GET" && /^\/lesson\/[\w.-]+\.(?:mp3|wav|png|jpe?g|gif|webp|svg)$/i.test(pathname)) {
          const s = pick(asked, desktop);
          const file = s && s.lessonDir ? Bun.file(`${s.lessonDir}/${pathname.slice("/lesson/".length)}`) : null;
          if (!file || !(await file.exists())) return new Response("not found", { status: 404, headers });
          return new Response(file, { headers: { ...headers, "Content-Type": audioType(pathname) } });
        }
        if (req.method === "POST" && pathname === "/point") {
          const raw = await req.text();
          let line: string;
          let to: string | null = null;
          try {
            const note = JSON.parse(raw) as { kind?: string; note?: string; verified?: boolean; to?: string; origin?: string; newSite?: boolean; asked?: string };
            to = note.to ?? null;
            const from = req.headers.get("origin") || "unknown";
            note.origin = from;
            note.newSite = !seen.has(from);
            if (note.newSite) {
              seen.add(from);
              await Bun.write(SEEN_FILE, JSON.stringify([...seen], null, 2));
            }
            const target = to ? find(to, desktop) : live(desktop).length === 1 ? live(desktop)[0] : undefined;
            if (note.kind === "followup" || note.kind === "answer") note.verified = Boolean(target && target.offered.has(note.note ?? ""));
            const { url: page, tab: fromTab } = note as { url?: string; tab?: string };
            if (target && fromTab) target.lastTab = String(fromTab).slice(0, 40);
            if (target) target.noteAt = Date.now();
            // Only our own Claude Code asks for a yes this way.
            if (target !== own) delete note.asked;
            if (target) target.lastOrigin = from;
            if (target && page) {
              try {
                target.lastPath = new URL(page).pathname.replace(/\/+$/, "");
              } catch {}
            }
            line = JSON.stringify(note);
          } catch {
            line = JSON.stringify({ status: "unreadable", raw: raw.slice(0, 2000) });
          }
          const deliveredTo = deliver(line, to, desktop);
          return json({ ok: true, ...report(deliveredTo, tab, desktop), deliveredTo }, 200, headers);
        }
        return new Response("not found", { status: 404, headers });
      },
    });
  } catch {
    fail(`Port ${PORT} is busy: a chalktalk helper is already running. Check it with: bun listen.ts status`);
  }

  process.on("exit", () => coder.close());
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));
  await mkdir(HOME, { recursive: true });
  await Bun.write(TOKEN_FILE, secret);
  await chmod(TOKEN_FILE, 0o600);
  process.stderr.write(`chalktalk helper on ${BASE}${idleHours > 0 ? `, stops after ${idleHours} idle hours` : ", always on"}\n`);
  if (idleHours > 0) {
    setInterval(() => {
      if (Date.now() - lastActivity > idleHours * 3_600_000) process.exit(0);
    }, 60_000);
  }
  // Before anyone is waiting for it to speak.
  download().catch((e) => process.stderr.write(`${e instanceof Error ? e.message : e}\n`));
  // Started by the desktop app, which holds the other end of our stdin: when that closes, the app is gone.
  if (rest.includes("--with-app")) {
    for await (const _ of Bun.stdin.stream()) {
    }
    process.exit(0);
  }
}

const HOTKEY = process.platform === "darwin" ? "⌃⌥C (Control+Option+C)" : "Ctrl+Alt+C";

async function helperUp(): Promise<boolean> {
  try {
    return (await fetch(`${BASE}/status?k=${await pageKey()}`)).ok;
  } catch {
    return false;
  }
}

async function startHelper(): Promise<boolean> {
  const script = fileURLToPath(new URL("./listen.ts", import.meta.url));
  const helper = Bun.spawn(["bun", script, "serve"], { stdio: ["ignore", "ignore", "ignore"], detached: true });
  helper.unref();
  for (let i = 0; i < 50 && !(await helperUp()); i++) await Bun.sleep(100);
  return helperUp();
}

async function start(): Promise<void> {
  if (process.env.CHALKTALK_SESSION) fail("You are listening already. What they say comes to you as your next message.");
  if (!(await helperUp()) && !(await startHelper())) fail("The chalktalk helper did not start. Run: bun listen.ts serve");
  const app = Bun.spawn(["bun", fileURLToPath(new URL("./desktop.ts", import.meta.url)), "start"], { stdout: "inherit", stderr: "inherit" });
  await app.exited;
  let others: string[] = [];
  try {
    const status = (await (await fetch(`${BASE}/status?session=${encodeURIComponent(sessionName)}&k=${await pageKey()}`)).json()) as { sessions?: Array<{ id: string; state: string }> };
    others = (status.sessions ?? []).filter((s) => s.id !== sessionName && s.state !== "away").map((s) => s.id);
  } catch {}
  out(`Listening. Click Chalktalk on any page, or press ${HOTKEY} anywhere on screen.`);
  if (others.length) out(`note: ${others.join(", ")} also listening, so the page will ask which session. A finished chat's entry clears by itself in about a minute.`);
  await listen();
}

// One long poll round. Returns the note, or null when the round ends without one.
async function nextNote(seconds: number): Promise<string | null> {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const res = await internal("/internal/next");
    if (!res) return null;
    if (res.status === 403) fail("The running chalktalk helper has a different token. Restart it.");
    if (res.status === 200) return await res.text();
  }
  return null;
}

// A one-shot waiter, for scripts that want to block until a note arrives.
// Keep every shipped lesson, so a repeat question is a replay instead of a rebuild.
async function saveLesson(dir: string): Promise<string> {
  const lesson = (await Bun.file(`${dir}/lesson.json`).json().catch(() => ({}))) as { title?: string };
  const slug = String(lesson.title || "lesson")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || `lesson-${Date.now()}`;
  const target = `${HOME}/saved/${slug}`;
  await mkdir(target, { recursive: true });
  await Bun.write(`${target}/lesson.json`, Bun.file(`${dir}/lesson.json`));
  for (const file of ["lesson.mp3", "lesson.wav"]) {
    if (await Bun.file(`${dir}/${file}`).exists()) await Bun.write(`${target}/${file}`, Bun.file(`${dir}/${file}`));
  }
  const indexFile = Bun.file(`${HOME}/saved/index.json`);
  const index = (await indexFile.exists()) ? ((await indexFile.json().catch(() => [])) as Array<{ slug: string; title: string; at: number }>) : [];
  const kept = index.filter((entry) => entry.slug !== slug);
  kept.unshift({ slug, title: String(lesson.title || slug), at: Date.now() });
  await Bun.write(`${HOME}/saved/index.json`, JSON.stringify(kept.slice(0, 200), null, 2));
  return slug;
}

async function replay(slug: string): Promise<void> {
  const dir = `${HOME}/saved/${slug.replace(/[^a-z0-9-]/g, "")}`;
  if (!(await Bun.file(`${dir}/lesson.json`).exists())) fail(`no saved lesson called ${slug}; bun listen.ts saved lists them`);
  await call("/internal/lesson", { dir });
  await ensureWaiter();
  out(JSON.stringify({ replayed: slug, listening: true }));
}

// Watch a lesson folder while it is being written: record any step that has no clip yet, so the
// page can start on step one and pick the rest up as they land.
async function watch(dir: string): Promise<void> {
  const file = `${dir}/lesson.json`;
  let last = 0;
  let quietSince = Date.now();
  let completeSince = 0;
  for (;;) {
    const f = Bun.file(file);
    const stamp = (await f.exists()) ? f.lastModified + f.size : 0;
    if (stamp && stamp !== last) {
      last = stamp;
      quietSince = Date.now();
      const lesson = (await f.json().catch(() => null)) as { steps?: Array<{ audio?: string }>; done?: boolean } | null;
      const steps = lesson?.steps ?? [];
      const missing = steps.map((step, i) => (step.audio ? -1 : i)).filter((i) => i >= 0);
      for (const i of missing) {
        const run = Bun.spawn(["bun", fileURLToPath(new URL("./narrate.ts", import.meta.url)), dir, "--per-step", "--only", String(i + 1)], { stdout: "inherit", stderr: "inherit" });
        await run.exited;
      }
      // "done" is optional: a lesson that has every clip and has stopped changing is finished.
      const complete = steps.length > 0 && steps.every((step) => step.audio);
      if (complete) completeSince = completeSince || Date.now();
      if ((lesson?.done || (complete && Date.now() - completeSince > 4000)) && complete) {
        out(JSON.stringify({ streamed: dir, steps: steps.length }));
        return;
      }
    }
    if (Date.now() - quietSince > 10 * 60_000) {
      out(JSON.stringify({ streamed: dir, abandoned: true }));
      return;
    }
    await Bun.sleep(600);
  }
}

// Add steps to a lesson that is already playing. The existing steps (and their clips) are kept, so
// shipping step one first costs nothing later.
async function append(dir: string): Promise<void> {
  if (!dir) fail("usage: bun listen.ts append <lesson-dir> < steps.json");
  const file = `${resolvePath(dir)}/lesson.json`;
  const lesson = (await Bun.file(file).json().catch(() => null)) as { steps?: unknown[] } | null;
  if (!lesson) fail(`no lesson.json in ${dir}`);
  const text = await Bun.stdin.text();
  const more = JSON.parse(text) as unknown[];
  if (!Array.isArray(more)) fail("append reads a JSON array of steps on stdin");
  lesson.steps = [...(lesson.steps ?? []), ...more];
  await Bun.write(file, JSON.stringify(lesson, null, 2));
  out(`appended ${more.length} step${more.length === 1 ? "" : "s"}`);
}

// Answer, write and ship in one shell line: the lesson arrives on stdin, so a note costs one round
// trip instead of three. `bun listen.ts ship <dir> --as "<model>" <<'JSON' … JSON`
async function ship(dir: string): Promise<void> {
  if (!dir) fail("usage: bun listen.ts ship <lesson-dir> [--stream] < lesson.json");
  const text = await Bun.stdin.text();
  if (!text.trim()) fail("ship reads the lesson on stdin; nothing arrived");
  await mkdir(resolvePath(dir), { recursive: true });
  await Bun.write(`${resolvePath(dir)}/lesson.json`, text);
  await send(dir);
}

// check, narrate and post in one call, then put the waiter back: the whole tail of a lesson
// is one command, so the user is not waiting on three separate round trips.
async function send(dir: string): Promise<void> {
  if (!dir) fail("usage: bun listen.ts send <lesson-dir> [--dry]");
  const dry = rest.includes("--dry");
  const script = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url));
  const check = Bun.spawn(["bun", script("check.ts"), dir], { stdout: "inherit", stderr: "inherit" });
  await check.exited;
  // The board the user sees, not the coordinates as written: overlaps and moved items stop the send.
  const render = Bun.spawn(["bun", script("render-check.ts"), dir], { stdout: "inherit", stderr: "inherit" });
  if ((await render.exited) !== 0 && !rest.includes("--force")) {
    fail("not sent: fix the overlaps above (bun render-check.ts <dir> --png draws each step), or send again with --force");
  }
  const stream = rest.includes("--stream");
  const narrate = Bun.spawn(
    ["bun", script("narrate.ts"), dir, ...(stream ? ["--per-step"] : [])],
    { stdout: "inherit", stderr: "inherit" },
  );
  if ((await narrate.exited) !== 0) {
    // No voice is not a reason to leave the user with nothing: the lesson still plays, with its captions.
    const file = `${dir}/lesson.json`;
    const lesson = (await Bun.file(file).json().catch(() => null)) as Record<string, unknown> | null;
    if (lesson) {
      delete lesson.stream;
      for (const step of (lesson.steps as Array<Record<string, unknown>>) ?? []) {
        delete step.audio;
        delete step.seconds;
      }
      await Bun.write(file, JSON.stringify(lesson, null, 2));
    }
    out("note: no voice available, so it will play without sound");
  }
  if (dry) {
    out("dry run: checked and narrated, nothing sent");
    return;
  }
  await call("/internal/lesson", { dir: resolvePath(dir) });
  const slug = await saveLesson(dir);
  await ensureWaiter();
  if (stream) {
    const watcher = Bun.spawn(["bun", script("listen.ts"), "watch", resolvePath(dir)], { stdio: ["ignore", "ignore", "ignore"], detached: true });
    watcher.unref();
  }
  out(JSON.stringify({ sent: resolvePath(dir), saved: slug, listening: true, streaming: stream }));
}

// The short way to answer: `answer "It's the green switch." --rect 300,120,80,24`. On a page the thing to
// ring can be a --selector or a --text phrase instead.
async function answer(say: string): Promise<void> {
  if (!say) fail('usage: bun listen.ts answer "<what to say>" [--rect x,y,w,h | --selector "<css>" | --text "<words on the page>"]');
  const [x, y, w, h] = flag("rect", "").split(",").map(Number);
  await call("/internal/answer", { say, rect: h ? { x, y, w, h } : undefined, selector: flag("selector", "") || undefined, text: flag("text", "") || undefined });
  await ensureWaiter();
}

async function wait(): Promise<void> {
  const line = await nextNote(Number(flag("minutes", "30")) * 60);
  if (line) out(line);
  else out(JSON.stringify({ status: "timed out" }));
}

const waiterFile = () => `${HOME}/wait-${sessionName}.pid`;

// Only one waiter per session: a second one would split the user's notes between two processes. Our own Claude Code gets
// its notes from the helper itself.
async function ensureWaiter(): Promise<void> {
  if (process.env.CHALKTALK_SESSION) return;
  const file = waiterFile();
  if (await Bun.file(file).exists()) {
    const pid = Number((await Bun.file(file).text()).trim());
    if (pid) {
      try {
        process.kill(pid, 0);
        return;
      } catch {}
    }
  }
  const bg = Bun.spawn(["bun", fileURLToPath(new URL("./listen.ts", import.meta.url)), "start", "--name", sessionName, ...(agentName ? ["--as", agentName] : [])], {
    stdio: ["ignore", "ignore", "ignore"],
    detached: true,
  });
  bg.unref();
  await Bun.write(file, String(bg.pid));
}

// The long-lived listener behind `start`: it never times out while the session is alive, and it
// brings the helper back if the helper stopped (idle shutdown, a crash, a restart).
async function listen(): Promise<void> {
  await Bun.write(waiterFile(), String(process.pid));
  for (;;) {
    const line = await nextNote(60);
    if (line) {
      out(line);
      return;
    }
    if (!(await helperUp()) && (await startHelper())) out("note: the helper had stopped, so I started it again.");
  }
}

async function call(path: string, body: unknown): Promise<void> {
  const res = await internal(path, body);
  if (!res) fail("No chalktalk helper is running.");
  out(await res.text());
}

async function report(): Promise<void> {
  try {
    out(await (await fetch(`${BASE}/status?session=${encodeURIComponent(sessionName)}&k=${await pageKey()}`)).text());
  } catch {
    out(JSON.stringify({ claude: "off" }));
  }
}

async function setBlocked(block: boolean): Promise<void> {
  const [origin] = positional();
  if (!origin || !/^https?:\/\/[^/]+$/.test(origin)) fail(`usage: bun listen.ts ${block ? "block" : "unblock"} https://example.com`);
  await mkdir(HOME, { recursive: true });
  const list = (await readList(BLOCKED_FILE)).filter((entry) => entry !== origin);
  if (block) list.push(origin);
  await Bun.write(BLOCKED_FILE, JSON.stringify(list, null, 2));
  await internal("/internal/reload-blocked", {});
  out(JSON.stringify({ blocked: list }));
}

const words = positional();
if (command === "serve") await serve();
else if (command === "start") await start();
else if (command === "send") await send(words[0]);
else if (command === "ship") await ship(words[0]);
else if (command === "append") await append(words[0]);
else if (command === "ack") await call("/internal/ack", {});
else if (command === "stats") {
  const res = await internal("/internal/stats");
  const rows = res && res.ok ? ((await res.json()) as Array<{ note: number; ack: number; posted: number; started: number }>) : [];
  if (!rows.length) out("no timed notes yet");
  rows.forEach((r) => {
    const wake = r.ack && r.note ? (r.ack - r.note) / 1000 : null;
    const write = r.posted && r.note ? (r.posted - r.ack) / 1000 : null;
    const record = r.started && r.posted ? (r.started - r.posted) / 1000 : null;
    const total = r.started && r.note ? (r.started - r.note) / 1000 : null;
    out(`wake ${wake === null ? "?" : `${wake.toFixed(1)}s`} · write ${write === null ? "?" : `${write.toFixed(1)}s`} · record+post ${record === null ? "?" : `${record.toFixed(1)}s`} · to first drawing ${total === null ? "?" : `${total.toFixed(1)}s`}`);
  });
}
else if (command === "replay") await replay(words[0] ?? "");
else if (command === "watch") await watch(words[0] ?? "");
else if (command === "saved") {
  const file = Bun.file(`${HOME}/saved/index.json`);
  const list = (await file.exists()) ? await file.json().catch(() => []) : [];
  out(list.length ? (list as Array<{ slug: string; title: string }>).map((e) => `${e.slug}  ${e.title}`).join("\n") : "nothing saved yet");
}
else if (command === "wait") await wait();
else if (command === "lesson") {
  if (!words[0]) fail("usage: bun listen.ts lesson <dir>");
  await call("/internal/lesson", { dir: resolvePath(words[0]) });
} else if (command === "plan") await call("/internal/plan", { steps: words });
else if (command === "step") await call("/internal/step", { n: Number(words[0]) });
else if (command === "progress") await call("/internal/progress", { text: words.join(" ") });
else if (command === "busy") await call("/internal/busy", {});
else if (command === "reply") await call("/internal/reply", { text: words.join(" ") });
else if (command === "answer") await answer(words.join(" "));
else if (command === "idle") await call("/internal/idle", {});
else if (command === "leave") await call("/internal/leave", {});
else if (command === "stop") await call("/internal/stop", {});
else if (command === "block") await setBlocked(true);
else if (command === "unblock" || command === "allow") await setBlocked(false);
else if (command === "status") await report();
else if (command === "icons") {
  const set = await icons();
  if (!set) fail("icons missing: run bun install in the chalktalk folder");
  const want = words.map((w) => w.toLowerCase());
  const names = [...Object.keys(set.icons), ...Object.keys(set.aliases ?? {})];
  const hits = names.filter((n) => want.every((w) => n.includes(w)));
  out(hits.length ? hits.slice(0, 40).join("  ") : `no icon matches ${want.join(" ")}; try a shorter word`);
} else if (command === "library") {
  const { readdir } = await import("node:fs/promises");
  const files = await readdir(`${HOME}/library`).catch(() => [] as string[]);
  out(files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).join("  ") || "the sketch library is empty");
}
else fail("usage: bun listen.ts start | answer \"<text>\" | ship <dir> | send <dir> | replay <slug> | saved | serve | wait | lesson <dir> | plan … | step <n> | progress … | idle | leave | block <origin> | unblock <origin> | status   (add --name <session> and --as \"<model name>\" to name this session)");
