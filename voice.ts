// Chalktalk's own voice: Phonon 31M, a small open model that runs on this computer, free and offline.
// A Mac with an Apple chip runs it on the graphics chip, where nothing else gets in its way. Others use the processor.
//   bun voice.ts     loads it once, and says what's wrong if that doesn't work
import { readFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import type { PhononTTS } from "phonon-tts";

const HUB = "https://huggingface.co/gradium";
const MODEL = "phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f";
const CATALOG = "phonon-voices/resolve/48cc4f312168a83651a71485b58640f09ad4bc36";
const PARTS = ["model.q8.gguf", "tokenizer.json", "config.json"].map((name) => `${MODEL}/${name}`);
// The ones in the desktop app's menu, which is written in main.rs and calls the first one Navi. That one speaks until
// another is picked.
const VOICES = ["Hadley", "Easton"];
const CHIP = process.platform === "darwin" && process.arch === "arm64";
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
  // The first time, the Mac has to translate the model for its graphics chip. That takes seconds, so nobody should wait for it.
  if (CHIP) await Bun.spawn([process.execPath, import.meta.path], { stdout: "ignore", stderr: "ignore" }).exited;
}

export async function speaker(name = chosen()): Promise<PhononTTS> {
  const { PhononTTS } = await import("phonon-tts");
  const [q8, tokenizer, config, voice] = (await Promise.all([...PARTS.map(kept), voiceFile(name)])).map((file) => pathToFileURL(file));
  return PhononTTS.load({
    lang: "en",
    model: { weights: { q8 }, tokenizer, config, voices: { [name]: voice } },
    cache: false,
    ...(CHIP && { device: "webgpu", workerUrl: new URL("./chip.ts", import.meta.url) }),
  });
}

// Between the helper and the process that speaks for it. No words means stop, no sound means that was all.
type Line = { id: number; words?: string };
type Sound = { id: number; sound?: Uint8Array };
type Speaking = { child: Bun.Subprocess; name: string; lines: Map<number, ReadableStreamDefaultController<Uint8Array>> };

// For the helper. The model fills about 300 MB while it's loaded, so it isn't kept for good. A process of its own has it, from
// the moment a question is coming until nothing was said for five minutes.
export class Voice {
  private speaking: Speaking | null = null;
  private count = 0;
  private unused: Timer | undefined;

  ready(): Speaking {
    const name = chosen();
    if (this.speaking?.name !== name) {
      this.speaking?.child.kill();
      this.speaking = this.load(name);
    }
    this.rest();
    return this.speaking;
  }

  say(words: string): ReadableStream<Uint8Array> {
    const { child, lines } = this.ready();
    const id = ++this.count;
    return new ReadableStream({
      start(line) {
        lines.set(id, line);
        child.send({ id, words } satisfies Line);
      },
      cancel() {
        if (lines.delete(id)) child.send({ id } satisfies Line);
      },
    });
  }

  private load(name: string): Speaking {
    const lines: Speaking["lines"] = new Map();
    const child = Bun.spawn([process.execPath, import.meta.path, name], {
      stdio: ["ignore", "ignore", "ignore"],
      ipc: ({ id, sound }: Sound) => {
        this.rest();
        const line = lines.get(id);
        if (sound) line?.enqueue(sound);
        else if (lines.delete(id)) line?.close();
      },
      onExit: () => {
        for (const line of lines.values()) line.close();
        lines.clear();
        if (this.speaking?.child === child) this.speaking = null;
      },
    });
    return { child, name, lines };
  }

  private rest(): void {
    clearTimeout(this.unused);
    this.unused = setTimeout(() => this.speaking?.child.kill(), 5 * 60_000);
  }
}

if (import.meta.main) {
  const loading = speaker(Bun.argv[2]);
  const send = (sound: Sound) => process.send!(sound);
  const lines = new Map<number, AbortController>();
  process.on("message", async ({ id, words }: Line) => {
    if (words === undefined) return lines.get(id)?.abort();
    const line = new AbortController();
    lines.set(id, line);
    for await (const sound of (await loading).stream(words, { signal: line.signal })) send({ id, sound: new Uint8Array(sound.buffer) });
    lines.delete(id);
    send({ id });
  });
  process.on("disconnect", () => process.exit());
  const { device } = await loading;
  if (!process.send) {
    // Not to the normal output: during an update the helper from before starts this file, and plays what comes out there.
    console.error(`The voice works. It runs on the ${device === "webgpu" ? "graphics chip" : "processor"}.`);
    process.exit();
  }
}
