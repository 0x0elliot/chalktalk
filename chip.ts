// The voice's own worker, on a Mac's graphics chip. In a web page the browser hands it the chip, here bun-webgpu does.
declare const self: Worker;

// Getting the chip takes a moment, and the first message can come before that. It would be lost.
const early: MessageEvent[] = [];
self.onmessage = (message) => void early.push(message);
(await import("bun-webgpu")).setupGlobals();
await import("phonon-tts/worker.js");
for (const message of early) self.onmessage(message);

export {};
