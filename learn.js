// Gets to know their voice, so that hands-free hears nobody else: a box with a few lines that they read out loud.
// ears.swift listens, and says which line comes next.
(() => {
  const SCREEN = window.__chalktalkScreen;
  const box = document.createElement("div");
  box.dataset.sketchUi = "1";
  box.style.cssText =
    "position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;width:min(520px,calc(100vw - 48px));padding:18px 20px 20px;border-radius:14px;background:#2c2c2a;color:#fff;font:14px/21px system-ui,sans-serif;box-shadow:0 8px 24px #0004";
  const head = document.createElement("div");
  head.style.cssText = "display:flex;justify-content:space-between;align-items:center;opacity:.65";
  const title = document.createElement("span");
  const shut = document.createElement("button");
  shut.type = "button";
  shut.textContent = "✕";
  shut.title = "Stop";
  shut.style.cssText = "margin:-4px -6px -4px 0;padding:6px;border:0;background:transparent;color:#fff;font:12px/1 system-ui,sans-serif;cursor:pointer";
  const line = document.createElement("div");
  line.style.cssText = "margin:12px 0 10px;font-size:23px;line-height:31px;font-weight:600;text-wrap:pretty";
  const hint = document.createElement("div");
  hint.style.cssText = "opacity:.8;text-wrap:pretty";
  head.append(title, shut);
  box.append(head, line, hint);

  const HINT = "Read this out loud, the way you always talk. Nobody else should talk meanwhile.";
  const PROBLEMS = {
    permission: "Allow the microphone for Chalktalk under System Settings, Privacy & Security, Microphone. Then pick “Learn my voice” again.",
    microphone: "No microphone works right now. Check System Settings, Sound, Input. Then pick “Learn my voice” again.",
    language: "Your Mac couldn't get its speech recognition ready. The first time, that needs the internet. Then pick “Learn my voice” again.",
    stopped: "That stopped by itself. Pick “Learn my voice” to start again.",
    voice: "That didn't work. Pick “Learn my voice” to start again.",
  };
  function show(top, big, small) {
    [title.textContent, line.textContent, hint.textContent] = [top, big, small];
    if (!box.isConnected) document.documentElement.append(box);
  }

  let over = false;
  function close() {
    box.remove();
    // Hands-free may be on again by now. It needs the window.
    if (!window.__chalktalkHands) SCREEN.done();
  }
  function end(big, small) {
    over = true;
    shut.hidden = true;
    show("Your voice", big, small);
    setTimeout(close, 9000);
  }
  shut.addEventListener("click", () => SCREEN.handsFree(false));

  window.__chalktalkLearn = {
    hear(event) {
      if (event.read) show(`Your voice, ${event.step} of ${event.of}`, event.read, HINT);
      else if (event.again) hint.textContent = "That wasn't quite it, or it was another voice. Read it once more.";
      else if (event.learned) end("I know your voice now.", "From now on, hands-free goes by it and leaves other people alone. Your Mac keeps no sound, only a few numbers. “Forget my voice” in the menu deletes them.");
      else if (event.problem) end("I don't know your voice yet.", PROBLEMS[event.problem] ?? PROBLEMS.voice);
      else if (event.off) {
        window.__chalktalkLearn = null;
        if (!over) close();
      }
    },
  };
  show("Your voice", "Getting ready…", HINT);
})();
