import { $ } from "bun";
import { chmod, cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

const HOME = join(homedir(), ".chalktalk");
const MAC = process.platform === "darwin";
const HOTKEY = MAC ? "⌃⌥C (Control+Option+C)" : "Ctrl+Alt+C";
const PID_FILE = join(HOME, "desktop.pid");
const LOG_FILE = join(HOME, "desktop-build.log");
const PROJECT = join(import.meta.dir, "desktop");
const BINARY = join(PROJECT, "target", "release", process.platform === "win32" ? "chalktalk-desktop.exe" : "chalktalk-desktop");
// On a Mac it is an app of its own: macOS gives permissions to apps, and opens them at login.
const ID = "dev.chalktalk.desktop";
const APP = join(homedir(), "Applications", "Chalktalk.app");
const PROGRAM = MAC ? join(APP, "Contents", "MacOS", "Chalktalk") : BINARY;
const KEY_FILE = join(HOME, "signing.p12");
const LOGIN_FILE = join(homedir(), "Library", "LaunchAgents", `${ID}.plist`);
const BARE_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";

const [command = "start", option] = Bun.argv.slice(2);

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}

async function running(): Promise<number[]> {
  // The second one is the plain program that Macs ran before there was an app.
  if (MAC) return (await $`pgrep -f ${`^(${PROGRAM}|${BINARY})`}`.quiet().nothrow().text()).split("\n").filter(Boolean).map(Number);
  const file = Bun.file(PID_FILE);
  const pid = (await file.exists()) ? Number((await file.text()).trim()) : 0;
  if (!pid) return [];
  try {
    process.kill(pid, 0);
    return [pid];
  } catch {
    return [];
  }
}

async function build(): Promise<boolean> {
  if (!Bun.which("cargo")) {
    out("Rust is not installed, so the desktop app can't be built. Install it from https://rustup.rs, then run this again. The bookmark still works.");
    return false;
  }
  out(`Building the desktop app once (about 5 minutes). Log: ${LOG_FILE}`);
  const found = ["bun", "claude"].map((name) => Bun.which(name)).filter((path) => path !== null);
  const env = { ...process.env, CHALKTALK_BUN: found[0], CHALKTALK_PATH: [...new Set(found.map((path) => dirname(path))), BARE_PATH].join(":") };
  const proc = Bun.spawn(["cargo", "build", "--release"], { cwd: PROJECT, env: MAC ? env : process.env, stdout: Bun.file(LOG_FILE), stderr: Bun.file(LOG_FILE) });
  if ((await proc.exited) !== 0) {
    out(`The build failed. The last lines of ${LOG_FILE} say why.`);
    return false;
  }
  if (MAC) await install();
  return true;
}

async function plist(path: string, value: object): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(path, JSON.stringify(value));
  await $`plutil -convert xml1 ${path}`.quiet();
}

// macOS ties its permissions to whoever signed the app. Signed with a key of this Mac's own, a rebuilt app is
// still the same app, and nobody has to allow it again.
async function sign(app: string): Promise<void> {
  const name = "Chalktalk on this Mac";
  // codesign only takes keys from the keychains listed in the home it runs in. It gets a home of its own for
  // this, so the person's keychains and their list stay as they are.
  const home = await mkdtemp(join(tmpdir(), "chalktalk-"));
  const keychain = join(home, "signing.keychain-db");
  const there = { HOME: home, PATH: BARE_PATH };
  await mkdir(join(home, "Library", "Preferences"), { recursive: true });
  try {
    if (!(await Bun.file(KEY_FILE).exists())) {
      const made = join(home, "signing.p12");
      const uses = ["-addext", "keyUsage=critical,digitalSignature", "-addext", "extendedKeyUsage=critical,codeSigning"];
      await $`openssl req -x509 -newkey rsa:2048 -nodes -days 7300 -subj ${`/CN=${name}`} ${uses} -keyout /dev/stdout | openssl pkcs12 -export -passout pass:chalktalk -out ${made}`.env(there).quiet();
      await chmod(made, 0o600);
      await $`mv ${made} ${KEY_FILE}`.quiet();
    }
    await $`security create-keychain -p chalktalk ${keychain}`.env(there).quiet();
    await $`security list-keychains -d user -s ${keychain}`.env(there).quiet();
    await $`security import ${KEY_FILE} -k ${keychain} -P chalktalk -T /usr/bin/codesign`.env(there).quiet();
    await $`security set-key-partition-list -S apple-tool:,apple: -s -k chalktalk ${keychain}`.env(there).quiet();
    await $`codesign --force --options runtime --sign ${name} ${app}`.env(there).quiet();
  } finally {
    await $`security delete-keychain ${keychain}`.env(there).quiet().nothrow();
    await rm(home, { recursive: true, force: true });
  }
}

async function install(): Promise<void> {
  const made = join(PROJECT, "target", "Chalktalk.app");
  const { version } = await Bun.file(join(PROJECT, "tauri.conf.json")).json();
  await rm(made, { recursive: true, force: true });
  await plist(join(made, "Contents", "Info.plist"), {
    CFBundleIdentifier: ID,
    CFBundleName: "Chalktalk",
    CFBundleExecutable: "Chalktalk",
    CFBundleIconFile: "icon",
    CFBundlePackageType: "APPL",
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    NSHighResolutionCapable: true,
    // In the menu bar, not in the Dock.
    LSUIElement: true,
    // The helper is plain http on this machine.
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
  });
  await cp(BINARY, join(made, "Contents", "MacOS", "Chalktalk"));
  await cp(join(PROJECT, "icons", "icon.icns"), join(made, "Contents", "Resources", "icon.icns"));
  await sign(made);
  const print = async (app: string) => /CDHash=(\w+)/.exec((await $`codesign -dvvv ${app}`.quiet().nothrow()).stderr.toString())?.[1];
  if ((await print(made)) === (await print(APP))) return;
  const signer = async (app: string) => /designated => (.+)/.exec((await $`codesign -d -r- ${app}`.quiet().nothrow()).stdout.toString())?.[1];
  const known = (await signer(made)) === (await signer(APP));
  // To macOS an app signed by someone else is a different app. Its old switches would stay on and do nothing,
  // so they are cleared and macOS asks again.
  if (!known) for (const service of ["Accessibility", "ScreenCapture"]) await $`tccutil reset ${service} ${ID}`.quiet().nothrow();
  await rm(APP, { recursive: true, force: true });
  await mkdir(dirname(APP), { recursive: true });
  await $`mv ${made} ${APP}`.quiet();
  out(`Installed ${APP}. ${known ? "It keeps the permissions it has." : "macOS now asks for Accessibility, then Screen Recording: Chalktalk needs both to click and to see."}`);
}

async function start(): Promise<void> {
  if ((await running()).length) {
    out(`The desktop app is already running. Press ${HOTKEY} to circle anything on screen.`);
    return;
  }
  await mkdir(HOME, { recursive: true });
  if (!(await Bun.file(PROGRAM).exists()) && !(await build())) return;
  if (MAC) {
    // It outlives the chat that opens it, and some chat apps end whatever carries their environment.
    await $`open -g ${APP}`.env({ HOME: homedir(), PATH: BARE_PATH }).quiet();
  } else {
    const env = { ...process.env };
    if (process.platform === "linux" && env.WAYLAND_DISPLAY) env.GDK_BACKEND = "x11";
    const app = Bun.spawn([BINARY], { cwd: PROJECT, env, stdio: ["ignore", "ignore", "ignore"], detached: true });
    app.unref();
    await Bun.write(PID_FILE, String(app.pid));
  }
  out(`The desktop app is running. Press ${HOTKEY} to circle anything on screen.`);
}

async function stop(): Promise<void> {
  const pids = await running();
  pids.forEach((pid) => process.kill(pid));
  out(pids.length ? "The desktop app stopped." : "The desktop app is not running.");
}

async function login(on: boolean): Promise<void> {
  if (!MAC) return out("Only the Mac app can start at login so far.");
  if (!on) {
    await rm(LOGIN_FILE, { force: true });
    return out("Chalktalk no longer starts when you log in.");
  }
  await start();
  await plist(LOGIN_FILE, { Label: ID, ProgramArguments: [PROGRAM], AssociatedBundleIdentifiers: ID, RunAtLoad: true, ProcessType: "Interactive" });
  out("Chalktalk now starts when you log in.");
}

if (command === "start") await start();
else if (command === "stop") await stop();
else if (command === "rebuild") {
  await stop();
  // The helper runs the version it was started with. The Mac app or a listening session starts the new one.
  await $`${process.execPath} ${join(import.meta.dir, "listen.ts")} stop`.quiet().nothrow();
  if (await build()) await start();
} else if (command === "login") await login(option !== "off");
else if (command === "status") out((await running()).length ? "running" : "stopped");
else {
  process.stderr.write("usage: bun desktop.ts start | stop | rebuild | status | login [off]\n");
  process.exit(1);
}
