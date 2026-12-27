// Chalktalk's own voice: Phonon 31M, a small open model that runs on this computer, free and offline.
// This is its WebAssembly build, made for web pages. Bun runs it too, so there is nothing else to install.
//   echo "Hello there." | bun voice.ts > hello.pcm     (32-bit floats, 24,000 a second)
import { readFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const HUB = "https://huggingface.co/gradium";
const MODEL = "phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f";
const CATALOG = "phonon-voices/resolve/48cc4f312168a83651a71485b58640f09ad4bc36";
const PARTS = ["model.q8.gguf", "tokenizer.json", "config.json"].map((name) => `${MODEL}/${name}`);
// The ones in the desktop app's menu, which is written in main.rs and calls the first one Navi. That one speaks until
// another is picked.
const VOICES = ["Hadley", "Easton"];
export const RATE = 24000;

// Read each time, so that a voice picked in the menu is the next one heard.
export function chosen(): string {
  let picked: unknown;
  try {
    picked = JSON.parse(readFileSync(`${homedir()}/.chalktalk/config.json`, "utf8")).voice;
  } catch {}
  return VOICES.find((name) => name.toLowerCase() === picked) ?? VOICES[0];
}

// Downloaded once, about 70 MB in all. Gives back where it is.
async function kept(path: string): Promise<string> {
  const file = `${homedir()}/.chalktalk/phonon/${path.replace("/resolve", "")}`;
  if (await Bun.file(file).exists()) return file;
  const got = await fetch(`${HUB}/${path}`);
  if (!got.ok) throw new Error(`could not download the voice: ${HUB}/${path} answered ${got.status}`);
  const part = `${file}.${process.pid}`;
  await Bun.write(part, got);
  await rename(part, file);
  return file;
}

async function voiceFile(name: string): Promise<string> {
  const lines = (await Bun.file(await kept(`${CATALOG}/voices.jsonl`)).text()).trim().split("\n");
  const found = lines.map((line) => JSON.parse(line) as { name: string; filename: string }).find((v) => v.name.toLowerCase() === name.toLowerCase());
  if (!found) throw new Error(`Phonon has no voice called ${name}`);
  return kept(`${CATALOG}/${found.filename}`);
}

export async function download(): Promise<void> {
  // One after the other, since both are looked up in the same catalog file.
  const voices = async () => {
    for (const name of VOICES) await voiceFile(name);
  };
  await Promise.all([...PARTS.map(kept), voices()]);
}

// Loading takes a fifth of a second. What comes back turns words into sound, 80 ms at a time.
export async function speaker(name = chosen()): Promise<(words: string) => AsyncGenerator<Float32Array>> {
  const { default: start, Model } = await import("phonon-tts/raw");
  const bytes = (file: string) => Bun.file(file).bytes();
  await start({ module_or_path: await bytes(fileURLToPath(import.meta.resolve("phonon-tts/wasm/phonon_tts_simd_bg.wasm"))) });
  const [weights, tokenizer, config] = await Promise.all(PARTS.map(async (part) => bytes(await kept(part))));
  const model = await Model.load(weights, tokenizer, config, "q8", "en", null, null, "cpu");
  const voice = model.add_voice(await bytes(await voiceFile(name)));
  return async function* (words) {
    model.start_generation(voice, words, 0.3, 1n);
    while (model.next_chunk() !== undefined) {
      for (let sound = await model.generation_step(); sound; sound = await model.generation_step()) yield sound;
    }
  };
}

// For the helper. The model fills about 350 MB while it's loaded, so it isn't kept. One process with it
// loaded waits from the moment the hotkey is pressed; it says one thing and ends, and the next one waits.
export class Voice {
  private waiting: Bun.Subprocess<"pipe", "pipe", "ignore"> | null = null;
  private name = "";
  private unused: Timer | undefined;

  ready(): void {
    const name = chosen();
    if (!this.waiting || this.waiting.exitCode !== null || this.name !== name) {
      this.waiting?.kill();
      this.name = name;
      this.waiting = Bun.spawn([process.execPath, import.meta.path, name], { stdin: "pipe", stdout: "pipe", stderr: "ignore" });
    }
    clearTimeout(this.unused);
    this.unused = setTimeout(() => this.waiting?.kill(), 5 * 60_000);
  }

  say(words: string): ReadableStream<Uint8Array> {
    this.ready();
    const now = this.waiting!;
    this.waiting = null;
    now.stdin.write(words);
    now.stdin.end();
    this.ready();
    return now.stdout;
  }
}

if (import.meta.main) {
  // The model prints a line as it loads, which would land in the sound.
  console.log = console.error;
  const say = await speaker(Bun.argv[2]);
  const words = await Bun.stdin.text();
  const out = Bun.stdout.writer();
  if (words.trim()) {
    for await (const sound of say(words)) {
      out.write(sound);
      await out.flush();
    }
  }
  await out.end();
}
