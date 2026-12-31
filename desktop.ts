import { $ } from "bun";
import { constants, openSync, statSync } from "node:fs";
import { access, appendFile, chmod, cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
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
// It goes into the person's own Applications folder. If they moved it to the Mac's, it stays there. Another program
// of that name doesn't count, nor does the copy of somebody else on this Mac: that one works with their folders.
const OWN = join(homedir(), "Applications", "Chalktalk.app");
const SHARED = "/Applications/Chalktalk.app";
const THERE = MAC ? await says(SHARED, "CFBundleIdentifier") : "";
const APP = THERE === ID && statSync(SHARED).uid === userInfo().uid ? SHARED : OWN;
const inside = (app: string) => join(app, "Contents", "MacOS", "Chalktalk");
const PROGRAM = MAC ? inside(APP) : BINARY;
const MADE = join(PROJECT, "target", "Chalktalk.app");
const KEY_FILE = join(HOME, "signing.p12");
const LOGIN_FILE = join(homedir(), "Library", "LaunchAgents", `${ID}.plist`);
const BARE_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";

const [command = "start", option] = Bun.argv.slice(2);

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}
// An update ends the app that asked for it, and with it whoever reads this.
process.stdout.on("error", () => {});

function fail(line: string): never {
  out(line);
  process.exit(1);
}

// Only this folder's own history. A copy inside somebody's project has none, and must leave theirs alone.
function git(...words: string[]) {
  return $`git -C ${import.meta.dir} --git-dir=.git ${words}`.quiet().nothrow();
}

// What an app's Info.plist has under this name.
async function says(app: string, name: string): Promise<string> {
  return (await $`plutil -extract ${name} raw ${join(app, "Contents", "Info.plist")}`.quiet().nothrow()).text().trim();
}

async function running(): Promise<number[]> {
  // Both places, because a running app that was moved still goes by the old one. But another program in the Mac's
  // folder isn't ours to end. The last is the plain program that Macs ran before there was an app.
  const ours = [OWN, ...(["", ID].includes(THERE) ? [SHARED] : [])].map(inside).concat(BINARY).join("|");
  // Without -a, pgrep leaves out the app that started us, and an update is started by the app.
  if (MAC) return (await $`pgrep -a -U ${userInfo().uid} -f ${`^(${ours})`}`.quiet().nothrow().text()).split("\n").filter(Boolean).map(Number);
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
  process.stderr.write(`Building the desktop app (about 5 minutes the first time). Log: ${LOG_FILE}\n`);
  const found = ["bun", "claude", "cargo", "git"].map((name) => Bun.which(name)).filter((path) => path !== null);
  const env = { ...process.env, CHALKTALK_BUN: found[0], CHALKTALK_PATH: [...new Set(found.map((path) => dirname(path))), BARE_PATH].join(":") };
  // Emptied first. Otherwise the end of a longer, older log stays below the new lines.
  await Bun.write(LOG_FILE, "");
  // One handle for both outputs. As two files they would write over each other.
  const log = openSync(LOG_FILE, "a");
  const proc = Bun.spawn(["cargo", "build", "--release"], { cwd: PROJECT, env: MAC ? env : process.env, stdout: log, stderr: log });
  if ((await proc.exited) !== 0) {
    out(`The build failed. The last lines of ${LOG_FILE} say why.`);
    return false;
  }
  if (MAC) await bundle().catch((stopped) => fail(`The new app was built, but couldn't be finished. ${why(stopped)}`));
  return true;
}

async function plist(path: string, value: object): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(path, JSON.stringify(value));
  await $`plutil -convert xml1 ${path}`.quiet();
}

// macOS ties its permissions to whoever signed the app. Signed with a key of this Mac's own, a rebuilt app is
// still the same app, and nobody has to allow it again.
async function sign(...programs: string[]): Promise<void> {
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
    // Without this, macOS never lets a signed program use the microphone, and doesn't even ask.
    const rights = join(home, "rights.plist");
    await plist(rights, { "com.apple.security.device.audio-input": true });
    await $`codesign --force --options runtime --entitlements ${rights} --sign ${name} ${programs}`.env(there).quiet();
  } finally {
    await $`security delete-keychain ${keychain}`.env(there).quiet().nothrow();
    await rm(home, { recursive: true, force: true });
  }
}

async function bundle(): Promise<void> {
  const { version } = await Bun.file(join(PROJECT, "tauri.conf.json")).json();
  await rm(MADE, { recursive: true, force: true });
  await plist(join(MADE, "Contents", "Info.plist"), {
    CFBundleIdentifier: ID,
    CFBundleName: "Chalktalk",
    CFBundleExecutable: "Chalktalk",
    CFBundleIconFile: "icon",
    CFBundlePackageType: "APPL",
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    // What it was built from, to tell whether GitHub has something newer.
    ChalktalkCommit: (await git("rev-parse", "HEAD")).text().trim(),
    NSHighResolutionCapable: true,
    // In the menu bar, not in the Dock.
    LSUIElement: true,
    // The helper is plain http on this machine.
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    // macOS shows this when it asks for the microphone, which it does when hands-free is first turned on.
    NSMicrophoneUsageDescription: "Hands-free listens for what you want Chalktalk to do. Your Mac turns it into words itself, and no sound leaves it.",
    // And these when it first looks into a project that is in one of these folders.
    ...Object.fromEntries(["Documents", "Desktop", "Downloads"].map((folder) => [`NS${folder}FolderUsageDescription`, "Chalktalk looks into your projects and files here when you ask about them, and changes nothing before you say yes."])),
  });
  await cp(BINARY, inside(MADE));
  await cp(join(PROJECT, "icons", "icon.icns"), join(MADE, "Contents", "Resources", "icon.icns"));
  // Hands-free needs what came with macOS 26. An older Mac can't build it, and gets the app without it.
  const ears = join(dirname(inside(MADE)), "ears");
  const made = await $`swiftc -O -parse-as-library ${join(PROJECT, "ears.swift")} ${join(PROJECT, "voice.swift")} -o ${ears} && ${ears} compile ${join(PROJECT, "voice.mlpackage")} ${join(MADE, "Contents", "Resources", "voice.mlmodelc")}`.quiet().nothrow();
  if (made.exitCode !== 0) await rm(ears, { force: true });
  if (made.exitCode !== 0) await appendFile(LOG_FILE, `\nThe app has no hands-free, because this didn't build:\n${made.stderr}`);
  await sign(...(made.exitCode === 0 ? [ears] : []), MADE);
}

async function install(): Promise<void> {
  const print = async (app: string) => /CDHash=(\w+)/.exec((await $`codesign -dvvv ${app}`.quiet().nothrow()).stderr.toString())?.[1];
  if ((await print(MADE)) === (await print(APP))) return;
  const signer = async (app: string) => /designated => (.+)/.exec((await $`codesign -d -r- ${app}`.quiet().nothrow()).stdout.toString())?.[1];
  const known = (await signer(MADE)) === (await signer(APP));
  await mkdir(dirname(APP), { recursive: true });
  // Not everybody may change the Mac's Applications folder. Asked first, or the old app would already be gone.
  await access(dirname(APP), constants.W_OK);
  await rm(APP, { recursive: true, force: true });
  await $`mv ${MADE} ${APP}`.quiet();
  // To macOS an app signed by someone else is a different app. Its old switches would stay on and do nothing,
  // so they are cleared and macOS asks again.
  if (!known) for (const service of ["Accessibility", "ScreenCapture", "Microphone"]) await $`tccutil reset ${service} ${ID}`.quiet().nothrow();
  out(`Installed ${APP}. ${known ? "It keeps the permissions it has." : "macOS now asks for Accessibility, then Screen Recording: Chalktalk needs both to click and to see."}`);
}

async function start(...words: string[]): Promise<void> {
  if ((await running()).length) {
    out(`The desktop app is already running. Press ${HOTKEY} to circle anything on screen.`);
    return;
  }
  await mkdir(HOME, { recursive: true });
  if (!(await Bun.file(PROGRAM).exists())) {
    if (!(await build())) return;
    if (MAC) await install();
  }
  if (MAC) {
    // It outlives the chat that opens it, and some chat apps end whatever carries their environment. With -n, because
    // for a moment after an app ended, macOS can still take it for running, and then it opens nothing.
    await $`open -n -g ${APP} --args ${words}`.env({ HOME: homedir(), PATH: BARE_PATH }).quiet();
  } else {
    const env = { ...process.env };
    if (process.platform === "linux" && env.WAYLAND_DISPLAY) env.GDK_BACKEND = "x11";
    const app = Bun.spawn([BINARY], { cwd: PROJECT, env, stdio: ["ignore", "ignore", "ignore"], detached: true });
    app.unref();
    await Bun.write(PID_FILE, String(app.pid));
  }
  out(`The desktop app is running. Press ${HOTKEY} to circle anything on screen.`);
}

async function stop(): Promise<boolean> {
  const pids = await running();
  pids.forEach((pid) => process.kill(pid));
  while ((await running()).length) await Bun.sleep(50);
  return pids.length > 0;
}

// The helper runs the version it was started with. The Mac app or a listening session starts the new one.
async function endHelper(): Promise<void> {
  await $`${process.execPath} ${join(import.meta.dir, "listen.ts")} stop`.quiet().nothrow();
}

// The old version stays until the new one is ready to take its place.
async function rebuild(withApp: boolean): Promise<void> {
  // Windows can't build over a program that runs.
  if (process.platform === "win32") await stop();
  if (!(await build())) process.exit(1);
  // The app that asked for this answers once nothing of it is on screen. If they quit it meanwhile, no answer comes.
  if (withApp) out("ready");
  const again = !withApp || (await Bun.stdin.text()) === "go";
  // The old one still runs, to say so if this fails.
  if (MAC) await install().catch((refused) => fail(`The new app can't go into ${dirname(APP)}. ${why(refused)}`));
  if (again) await stop();
  await endHelper();
  if (again) await start(...(withApp ? ["updated"] : []));
}

// What a program or a file error gave as the reason, in one line and without git's advice.
function why(failed: { stderr?: Buffer; message?: string }): string {
  return (failed.stderr?.toString() || failed.message || "").replace(/^hint:.*$/gm, "").trim().replace(/\s+/g, " ");
}

// "newer" when GitHub has something the app was built without, "current" when it hasn't, or why it can't be asked.
async function newest(): Promise<string> {
  if ((await git("rev-parse", "@{upstream}")).exitCode !== 0) return "current";
  const asked = await git("fetch");
  if (asked.exitCode !== 0) return why(asked);
  // Some people only use the bookmark. An app that doesn't say what it was built from gets built again.
  const app = await Bun.file(PROGRAM).exists();
  const built = app ? await says(APP, "ChalktalkCommit") : "HEAD";
  return (await git("merge-base", "--is-ancestor", "@{upstream}", built)).exitCode === 0 ? "current" : "newer";
}

async function update(withApp: boolean): Promise<void> {
  const packages = () => $`${process.execPath} install --production --frozen-lockfile`.cwd(import.meta.dir).quiet().nothrow();
  const had = (await git("rev-parse", "HEAD")).text().trim();
  if (!had) fail("This copy has no git history. Get the new version the way you got this one, then run: bun desktop.ts rebuild");
  if (withApp && !(await Bun.file(PROGRAM).exists())) fail("Chalktalk can only update in an Applications folder, yours or the Mac's. Quit it, move it there, and open it again.");
  const found = await newest();
  if (found === "current") return out("You have the newest version.");
  if (found !== "newer") fail(`GitHub can't be reached. ${found}`);
  const merged = await git("merge", "--ff-only", "@{upstream}");
  if (merged.exitCode !== 0) fail(`The new version can't go into ${import.meta.dir}. ${why(merged)}`);
  const installed = await packages();
  let done = installed.exitCode === 0;
  if (!done) out(`The new version's packages didn't install. ${why(installed)}`);
  else if (!(await Bun.file(PROGRAM).exists())) await endHelper();
  // The new version knows best how to build itself, so its own copy of this file goes on from here.
  else done = (await Bun.spawn([process.execPath, import.meta.path, "rebuild", ...(withApp ? ["--with-app"] : [])], { stdio: ["inherit", "inherit", "inherit"] }).exited) === 0;
  if (done) return out("You have the newest version now.");
  await git("reset", "--keep", had);
  await packages();
  fail("You still have the version you had.");
}

async function openAtLogin(): Promise<void> {
  await plist(LOGIN_FILE, { Label: ID, ProgramArguments: [PROGRAM], AssociatedBundleIdentifiers: ID, RunAtLoad: true, ProcessType: "Interactive" });
}

async function login(on: boolean): Promise<void> {
  if (!MAC) return out("Only the Mac app can start at login so far.");
  if (!on) {
    await rm(LOGIN_FILE, { force: true });
    return out("Chalktalk no longer starts when you log in.");
  }
  await start();
  await openAtLogin();
  out("Chalktalk now starts when you log in.");
}

// If the app was moved, macOS still looks for it in the old place at login. The app runs us at every start.
if (MAC && (await Bun.file(PROGRAM).exists()) && (await Bun.file(LOGIN_FILE).exists()) && !(await Bun.file(LOGIN_FILE).text()).includes(`<string>${PROGRAM}</string>`)) await openAtLogin().catch(() => {});

if (command === "start") await start();
else if (command === "stop") out((await stop()) ? "The desktop app stopped." : "The desktop app is not running.");
else if (command === "rebuild") await rebuild(option === "--with-app");
else if (command === "update") await update(option === "--with-app");
else if (command === "newest") out(await newest());
else if (command === "login") await login(option !== "off");
else if (command === "status") out((await running()).length ? "running" : "stopped");
else {
  process.stderr.write("usage: bun desktop.ts start | stop | update | rebuild | status | login [off]\n");
  process.exit(1);
}
