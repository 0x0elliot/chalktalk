// Quick answers: a ring on the thing, one short spoken line, and the next click when they asked for
// one. The desktop app is the eyes and hands, the helper's fast model picks each move, and anything it
// can't settle goes to the coding session. A session's own short answers are shown the same way.
(() => {
  if (window.__chalktalkQuick) window.__chalktalkQuick.clear();

  const BASE = "http://127.0.0.1:47321";
  const K = `k=${encodeURIComponent(window.__chalktalkKey || "")}`;
  const NS = "http://www.w3.org/2000/svg";
  const SCREEN = window.__chalktalkScreen || null;
  const RED = "#E24B4A";
  const HOLD_MS = 3000;
  // For a word on the way, such as "On it." What comes next would have to wait for it.
  const BRIEF_MS = 800;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // The model says with every press whether it's final, and they are asked first if it is. It misjudges
  // some, so this is the second lock. It reads the words really on the button, not only what the model
  // calls it, and "Yes, delete it" is the same press as "Delete".
  const plain = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const starts = (...words) => new RegExp(`^((yes|ok|i understand|permanently|force|schedule|confirm|and) )*(${words.join("|")})\\b`);
  const IT = "(my |your |the |this |a |an )?";
  const PAYING = starts(
    "(pay|buy|purchase|donate)\\b(?! (history|orders?|and benefits))",
    `(place|complete|finish|submit|make|send|confirm) ${IT}(order|purchase|payment)`,
    `start ${IT}(subscription|membership)`,
    "order now", "add (funds|money|credits?)", "top up",
  );
  const LASTING = starts(
    // Other people get it or see it.
    "send", "post", "tweet", "publish", "submit", "share", "invite", "call", "connect", "announce", "notify", "go live", `(set|make) ${IT}(as )?public`, "push", "merge", "deploy", "approve", "decline", "reject",
    "accept(?! (all|cookies|necessary|essential))", "close with comment", `request ${IT}(review|changes|access)`, "apply (now|for|to)",
    `(create|open|file) ${IT}(pull request|issue|ticket|account)`, `add ${IT}(member|people|person|user|guest|collaborator|teammate|participant|attendee)s?`,
    // It's gone, or hard to get back.
    "delete", "remove", "erase", "discard", "don ?t save", "empty", "reset", "replace", "overwrite", "uninstall", "destroy", "terminate", "revoke", "regenerate", "revert", "roll ?back", "wipe", "purge", "deactivate", "suspend", "unpublish", "unlock", "disarm",
    `move to ${IT}(trash|bin)`, "clear (all|everything|history|data|cache|cookies|browsing|chat|conversation)",
    `(close|end|cancel) ${IT}(account|subscription|membership|plan|trial|order|booking|meeting|call)`, `leave ${IT}(team|group|workspace|organi[sz]ation|channel|server|community|project)`,
    // It commits them to something.
    "book", "reserve", "subscribe", "unsubscribe", "upgrade", "renew", `start ${IT}(free )?trial`, "transfer", "withdraw", "sell", "refund", "agree", "i agree", "allow", "always allow", "authori[sz]e",
    "sign ?out", "log ?out", "shut ?down", "restart", "yes", "confirm",
  );
  const SAVING = /^save( changes| settings| draft)?$/i;
  // "Could you open Helium for me?" is over once it's open: they see it, so there is nothing left to look at or to say.
  const ASIDE = "hey navi chalktalk can could would will you please just now again quickly open launch start up bring show me go switch back over to my the app for thanks".split(" ");
  const onlyOpens = (ask, app) => plain(ask).split(" ").every((word) => ASIDE.includes(word) || plain(app).split(" ").includes(word));
  // What is typed in one of these goes to somebody.
  const MESSAGE = /^(?!.*(search|find|filter)).*(message|reply|comment|post|chat|tweet)/i;

  // The board engine, which speaks too, and the hand font: fetched now, while the person is still typing.
  const engine = window.Chalktalk
    ? Promise.resolve()
    : fetch(`${BASE}/engine.js`)
        .then((r) => r.text())
        .then((code) => (0, eval)(code));
  if (!document.querySelector("link[data-sketch-font]")) {
    const font = document.createElement("link");
    font.rel = "stylesheet";
    font.href = "https://fonts.googleapis.com/css2?family=Patrick+Hand&display=swap";
    font.dataset.sketchFont = "1";
    // Or it would only come with the first words, and change their width once they're in place.
    font.addEventListener("load", () => document.fonts.load("20px 'Patrick Hand'").catch(() => {}));
    document.head.append(font);
  }

  const root = document.createElement("div");
  root.dataset.sketchUi = "1";
  root.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const css = document.createElement("style");
  css.textContent = "@keyframes chalktalkTurn{to{transform:rotate(360deg)}}@keyframes chalktalkInk{to{stroke-dashoffset:0}}";
  const marks = document.createElementNS(NS, "svg");
  marks.setAttribute("width", "100%");
  marks.setAttribute("height", "100%");
  marks.style.cssText = "position:absolute;inset:0;overflow:visible;filter:drop-shadow(0 0 2px rgba(255,255,255,.9))";
  const bubble = document.createElement("div");
  bubble.style.cssText =
    "position:absolute;display:none;box-sizing:border-box;max-width:min(360px,calc(100vw - 24px));padding:10px 14px 11px;border-radius:14px;border:1px solid #fff3;background:#2c2c2a;color:#fff;font:20px/1.25 'Patrick Hand',system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:auto;transition:opacity .5s ease";
  root.append(css, marks, bubble);

  // Each new question, ✕ and hand-over takes a new turn, which ends whatever was running.
  let turn = 0;
  // What is running: { told: what was said and done for it, judging: whether it's still unclear if it was meant for us }
  let work = null;

  function clear() {
    turn++;
    work = null;
    if (window.__chalktalkHands) window.__chalktalkHands.ask(null);
    wipe();
  }

  // What it showed last, since when that is gone, and the slow half's question while it's up.
  let [shown, gone, asks] = ["", -Infinity, ""];
  function wipe() {
    if (root.isConnected) gone = performance.now();
    asks = "";
    marks.innerHTML = "";
    bubble.style.display = "none";
    root.remove();
    if (window.Chalktalk) window.Chalktalk.hush();
  }

  function close() {
    clear();
    if (SCREEN) SCREEN.done();
  }

  // The last few things said, and when. The microphone may hear them too.
  const said = [];

  // On a busy computer the sound can take a while. A line that hasn't begun when something newer comes is left out.
  function skip() {
    const line = said[said.length - 1];
    if (line && line.from === Infinity && line.to === Infinity) window.Chalktalk.hush();
  }

  // comes: called with every bit of sound that comes.
  async function speak(text, comes = () => {}) {
    const mine = turn;
    await engine.catch(() => {});
    // On a call the others would hear it, and an app that types what they say would type it. Nor does it talk over somebody.
    const hands = window.__chalktalkHands;
    if (!text || mine !== turn || hands?.taken() || hands?.talking()) return;
    skip();
    const line = { text, from: Infinity, to: Infinity };
    said.push(line);
    said.splice(0, said.length - 3);
    await window.Chalktalk.say(`${BASE}/say?${K}`, text, (from) => {
      line.from = from;
      comes();
    });
    line.to = performance.now();
  }

  // Sometimes no sound comes, and a page isn't always allowed to play it. So the words get a time of their own too, from
  // the last bit that came.
  const aloud = (text) =>
    new Promise((done) => {
      let timer;
      const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(done, 4000 + text.length * 110);
      };
      wait();
      speak(text, wait).then(done);
    });

  // A hand-drawn ring: around the words when that's what the point is on, around the point when not.
  function ring(at) {
    const box = at.label || { left: at.x - 12, top: at.y - 12, right: at.x + 12, bottom: at.y + 12 };
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    const rx = (box.right - box.left) / 2 + 12;
    const ry = (box.bottom - box.top) / 2 + 10;
    const points = [];
    for (let i = 0; i <= 24; i++) {
      const a = -0.4 + (i / 24) * Math.PI * 2.12;
      const j = 1 + (((i * 7919) % 7) - 3) / 120;
      points.push(`${(cx + Math.cos(a) * rx * j).toFixed(1)} ${(cy + Math.sin(a) * ry * j).toFixed(1)}`);
    }
    const line = document.createElementNS(NS, "path");
    line.setAttribute("d", `M${points.join(" L")}`);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", RED);
    line.setAttribute("stroke-width", "3.5");
    line.setAttribute("stroke-linecap", "round");
    marks.replaceChildren(line);
    const length = line.getTotalLength();
    line.style.cssText = `stroke-dasharray:${length};stroke-dashoffset:${length};animation:chalktalkInk .28s ease-out forwards`;
    return { left: cx - rx, top: cy - ry, right: cx + rx, bottom: cy + ry };
  }

  // Asked about something they circled, the model often gives the circle's own middle or corner as the
  // place. Their circle is the better ring then.
  const edges = (c) => ({ left: c.x, top: c.y, right: c.x + c.w, bottom: c.y + c.h });
  function theirs(at, c) {
    if (!c || at.label) return false;
    const across = Math.abs(at.x - c.x - c.w / 2);
    const down = Math.abs(at.y - c.y - c.h / 2);
    const middle = across < 12 && down < 12;
    const within = across < c.w / 2 + 16 && down < c.h / 2 + 16;
    return middle || (within && (across > c.w / 2 - 16 || down > c.h / 2 - 16));
  }

  function button(label, strong, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = `font:14px system-ui,sans-serif;padding:5px 13px;border-radius:999px;border:1px solid ${strong ? RED : "#fff5"};background:${strong ? RED : "transparent"};color:#fff;cursor:pointer;white-space:nowrap`;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  // Just below and right of the ring, on the other side where there's no room, and under the menu bar
  // when there's nothing to point at.
  function put(spot) {
    const safe = { top: 0, bottom: 0, ...(window.__chalktalkSafe || {}) };
    const { width, height } = bubble.getBoundingClientRect();
    let left = (innerWidth - width) / 2;
    let top = safe.top + 14;
    if (spot) {
      left = spot.right - 10 + width < innerWidth - 12 ? spot.right - 10 : spot.left + 10 - width;
      top = spot.bottom + 8 + height < innerHeight - safe.bottom - 12 ? spot.bottom + 8 : spot.top - 8 - height;
    }
    bubble.style.left = `${Math.min(Math.max(12, left), innerWidth - width - 12)}px`;
    bubble.style.top = `${Math.max(safe.top + 8, top)}px`;
  }

  function show(text, spot, { busy = false, buttons = [] } = {}) {
    shown = text;
    if (!root.isConnected) document.documentElement.append(root);
    const line = document.createElement("div");
    line.style.cssText = "display:flex;align-items:flex-start;gap:9px";
    if (busy) {
      const wheel = document.createElement("span");
      wheel.style.cssText = "flex:none;width:12px;height:12px;margin-top:6px;box-sizing:border-box;border-radius:50%;border:2px solid #fff3;border-top-color:#fff;animation:chalktalkTurn .8s linear infinite";
      line.append(wheel);
    }
    const words = document.createElement("span");
    words.style.cssText = "flex:1;min-width:0;overflow-wrap:anywhere;text-wrap:pretty";
    words.textContent = text;
    const shut = document.createElement("button");
    shut.type = "button";
    shut.textContent = "✕";
    shut.title = busy ? "Stop" : "Close";
    shut.style.cssText = "flex:none;margin:1px -5px 0 0;padding:4px;border:0;background:transparent;color:#fff;opacity:.55;font:12px/1 system-ui,sans-serif;cursor:pointer";
    shut.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
    });
    line.append(words, shut);
    bubble.replaceChildren(line);
    if (buttons.length) {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;flex-wrap:wrap;gap:7px;margin-top:9px";
      row.append(...buttons);
      bubble.append(row);
    }
    bubble.style.opacity = "1";
    bubble.style.display = "block";
    put(spot);
  }

  // The last thing said stays up while it's spoken and a little after, or for as long as the pointer
  // is on it. The hotkey asks again meanwhile.
  let leaves = 0;
  async function finish(mine, text, spot, buttons = [], silent = false, hold = HOLD_MS) {
    work = null;
    leaves = performance.now() + text.length * 45 + hold;
    show(text, spot, { buttons });
    if (SCREEN) SCREEN.rest(true);
    await Promise.all([silent || aloud(text), sleep(text.length * 45)]);
    if (mine === turn) leaves = performance.now() + hold;
    return fade(mine);
  }

  async function fade(mine) {
    await sleep(leaves - performance.now());
    while (mine === turn && ((SCREEN ? SCREEN.over(bubble) : bubble.matches(":hover")) || window.__chalktalkHands?.answering())) await sleep(300);
    if (mine !== turn) return;
    bubble.style.opacity = "0";
    marks.replaceChildren();
    await sleep(500);
    if (mine === turn) close();
  }

  async function think(body) {
    const reply = await fetch(`${BASE}/quick?${K}`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) }).catch(() => null);
    if (!reply) throw new Error("Chalktalk's helper isn't running.");
    const move = await reply.json();
    if (!reply.ok) throw new Error(move.error);
    return move;
  }

  // It wasn't for us, so nothing changes. If an answer from before is still up, it stays for the time it has left.
  async function leave(mine) {
    work = null;
    window.__chalktalkHands?.left();
    if (window.__chalktalkWaiting) return;
    if (root.isConnected) return fade(mine);
    if (mine === turn) close();
  }

  // q: { ask, circled, agent() -> what the other half goes by, handOver(what was already said and done) }
  // Hands-free also { spoken: no box was open, overheard: it may not be for us, so nothing shows until that's clear,
  // before: what was heard just before, grown: it's the last question again, now that their sentence is longer,
  // offer: the slow half's question that is up, or, agreed: that it's at work on, first: how many seconds ago hands-free went
  // on, if nothing was for us yet, settle(): something came of it, so it must not be asked for once more }
  async function answer(q) {
    const hands = window.__chalktalkHands;
    if (q.overheard) turn++;
    else clear();
    const mine = turn;
    const going = () => mine === turn;
    const told = [];
    const doing = (work = { told, judging: Boolean(q.overheard) });
    const handOver = () => {
      q.settle?.();
      q.handOver(told);
    };
    const over = () => {
      clear();
      handOver();
    };
    const ask = () => [button(`Ask ${q.agent()}`, false, over)];
    const more = () => [button(`More from ${q.agent()}`, false, over)];
    if (!doing.judging) {
      show(q.ask, null, { busy: true });
      SCREEN.rest(false);
    }

    let spot = null;
    let did = "";
    let acted = false;
    let last = { what: "", at: null };
    let lost = 0;
    let field = "";
    let line = null;
    let entered = false;
    let first = true;
    // Hands-free: whether this step already waited for what they said meanwhile, whether the model just took it all
    // for talk among others, and where the pointer was left.
    let listened = false;
    let ignored = false;
    let left = null;
    // The final press it asked about, when they said something else than yes or no.
    let asked = null;
    // The question that is up: for which press, in which words, and since when.
    let open = { what: "", question: "", since: 0 };
    // The model judges a picture from a second ago. If the screen has moved on since, it looks again: once
    // a step before it clicks somewhere, once after they say yes, and once before it says it's done.
    const looked = new Set();
    const moved = async (when, at, since) => {
      if (looked.has(when) || (await SCREEN.same(at && at.x, at && at.y))) return false;
      looked.add(when);
      [did, acted] = [since, true];
      return true;
    };
    try {
      await (q.spoken ? SCREEN.attend(doing.judging) : SCREEN.giveBack());
      for (;;) {
        const seen = await SCREEN.look(acted);
        if (!going()) return;
        const circled = q.circled && {
          x: Math.round((q.circled.x + seen.x) * seen.scale),
          y: Math.round((q.circled.y + seen.y) * seen.scale),
          w: Math.round(q.circled.w * seen.scale),
          h: Math.round(q.circled.h * seen.scale),
        };
        const still = acted && !seen.changed;
        // A small switch is easily missed by a hair.
        const nothing = ` Nothing you can see changed.${last.at ? " If that was a little beside it, the same move again, in its middle." : ""}`;
        let move = await think(
          did
            ? { image: seen.image, did: still ? did + nothing : did, heard: hands ? hands.words() : "", asked: Boolean(asked) }
            : { image: seen.image, ask: q.ask, circled, app: seen.app, window: seen.window, overheard: doing.judging, before: q.before, grown: q.grown, first: q.first, called: q.spoken && !q.overheard, offer: q.offer, agreed: q.agreed },
        );
        if (!going()) return;
        // They said something to it, such as "What?", and it asks again.
        const back = asked && move.move !== "ignore";
        // That was for somebody else, or they want to hear it again. Either way, the question is still the same.
        const same = asked && ["ignore", "again"].includes(move.move);
        if (same) move = asked;
        if (hands) {
          // Nothing is done while they talk. What they say can change it all, so the model looks again, but only once
          // before each step, or a room full of voices would keep it from ever getting there.
          const more = await hands.quiet();
          if (!going()) return;
          // They went on, and the question is still up. It may be about that: "I think", "eleven is better."
          if (same && more) continue;
          if (move.move === "ignore" && !more && (doing.judging || ignored)) return leave(mine);
          asked = null;
          ignored = move.move === "ignore";
          if (ignored || (more && !listened)) {
            [did, acted, listened] = [ignored ? "That was for somebody else." : "That move wasn't made, because they were talking.", false, true];
            continue;
          }
          const pointer = SCREEN.pointer();
          const busy = left && (Math.hypot(pointer.x - left.x, pointer.y - left.y) > 12 || (await SCREEN.typed()));
          if (!going()) return;
          // They are in the middle of something, so this isn't said out loud.
          if (busy) return finish(mine, "You took over, so I stopped.", null, [], true);
          if (hands.taken() && !["say", "show", "done"].includes(move.move)) return finish(mine, "Another app has the microphone, so I stopped.", null, [], true);
          if (doing.judging) {
            doing.judging = false;
            hands.ask(null);
            if (window.__chalktalkWaiting) window.__chalktalkWaiting();
            window.__chalktalkWaiting = null;
            wipe();
            SCREEN.rest(false);
          }
        }
        const name = move.name || "";
        const say = move.say || name;

        if (move.move === "pass") {
          const say = "Let me look into it.";
          if (q.spoken) {
            handOver();
            return finish(mine, say, null, [], false, BRIEF_MS);
          }
          clear();
          speak(say);
          return handOver();
        }
        if (move.move === "wait" || move.move === "again") {
          await sleep(500);
          [did, acted] = ["Waited a moment.", false];
          continue;
        }
        // They see that it's open.
        if (move.move === "done" && told.length === 1 && told[0].startsWith("Opened ")) return close();
        if (move.move === "say" || move.move === "done") {
          if (told.length && (await moved("done", null, "The screen changed after that picture."))) continue;
          return move.move === "say" ? finish(mine, say, spot, more()) : finish(mine, say || "Done.", spot);
        }

        const typing = move.move === "type" || move.move === "replace";
        const pressing = move.move === "click" || move.move === "doubleclick";
        // The model often calls a document by its file's name. That is written in the title bar, which is no
        // reason to move the click there.
        const title = `${plain(seen.window || "")} `.startsWith(`${plain(name)} `);
        const at = move.x == null ? null : await SCREEN.aim(move.x, move.y, title ? "" : name, typing);
        if (!going()) return;
        if (move.x != null && !at) {
          if (lost++) return finish(mine, `I can't find "${name}" on the screen.`, null, ask());
          [did, acted] = [`There is no "${name}" at ${move.x},${move.y}.`, false];
          continue;
        }

        if (at && (await moved("aim", at, "Nothing done yet: the screen changed first."))) continue;
        if (!going()) return;

        if (move.move === "show" || move.move === "start") {
          spot = ring(theirs(at, q.circled) ? { label: edges(q.circled) } : at);
          told.push(`Pointed at "${name}" and said: ${say}`);
          if (move.move === "show") return finish(mine, say, spot, more());
          if (q.spoken) {
            handOver();
            return finish(mine, say, spot);
          }
          show(say, spot, { busy: true });
          speak(say);
          work = null;
          return handOver();
        }

        if (move.move === "app" && onlyOpens(q.ask, name)) {
          const opened = await SCREEN.act({ open: move.path });
          if (!going()) return;
          q.settle?.();
          if (!opened) return finish(mine, `${name} didn't open.`, null);
          // The app is what they want to look at now.
          work = null;
          wipe();
          await aloud(say);
          if (mine === turn) close();
          return;
        }

        const really = [at ? at.says : "", name].map(plain);
        if (pressing && really.some((words) => PAYING.test(words))) {
          return finish(mine, "That one spends money, so it's yours to press.", ring(at));
        }
        const what = JSON.stringify([move.move, name, move.text, move.key]);
        if (still && what === last.what && (!at || !last.at || Math.hypot(at.x - last.at.x, at.y - last.at.y) < 8)) {
          const stuck = move.move === "scroll" ? "That's as far as it scrolls, and I didn't find it." : `I tried ${name ? `"${name}"` : "that"} and nothing changed, so I stopped.`;
          return finish(mine, stuck, spot, ask());
        }
        last = { what, at };

        if (at) spot = ring(at);
        // After typing in a message box, Enter sends it and so does the next button, which is often only an icon.
        const sends = MESSAGE.test(field) && (pressing || (move.move === "key" && move.key === "Enter"));
        const lasting = pressing && really.some((words) => LASTING.test(words));
        if ((move.confirm || lasting || sends) && !SAVING.test(name)) {
          // It has to know everything they've said before it asks, or a yes would be to something that they've changed already.
          if (hands && (await hands.quiet())) {
            if (same) asked = move;
            else did = "That move wasn't made, because they were talking.";
            acted = false;
            continue;
          }
          if (!going()) return;
          const words = move.say.includes("?") ? move.say : `${move.say} ${name ? `Press "${name}"?` : sends ? "Send it?" : "Go ahead?"}`.trim();
          if (back || what !== open.what) open = { what, question: words, since: performance.now() };
          // When somebody else talks meanwhile, it only stays up. To say it again after their every sentence would interrupt them.
          const { question, since } = open;
          if (!said.some((line) => line.text === question && line.from > since && line.from < Infinity)) speak(question);
          const yes = await new Promise((choose) => {
            show(question, spot, { buttons: [button("Do it", true, () => choose(true)), button("I'll do it", false, () => choose(false))] });
            if (hands) hands.ask(question, choose, "", since);
          });
          if (!going()) return;
          if (hands) hands.ask(null);
          skip();
          left = null;
          if (!yes) return close();
          if (yes !== true) {
            // Out loud they can also say something else. Until it has thought about that, there is nothing to press.
            show(question, spot, { busy: true });
            [did, acted, asked] = [`That move wasn't made. You asked: ${question} They didn't say yes or no.`, false, move];
            continue;
          }
          open.what = "";
          await SCREEN.giveBack();
          if (at && (await moved("yes", at, "They said yes, but the screen changed before it was done."))) continue;
          field = "";
          show(`${name || "On it"}…`, spot, { busy: true });
        } else {
          open.what = "";
          show(first && move.say ? move.say : typing ? `Typing in "${name}"` : move.move === "app" ? `Opening ${name}` : move.move === "scroll" ? `Scrolling ${move.up ? "up" : "down"}` : name || `Pressing ${move.key}`, spot, { busy: true });
          if (first) speak(move.say);
        }
        first = false;

        // After Enter the cursor is on a new line, and another click on the old one would take it back there.
        const stays = move.move === "type" && entered && line != null && Math.abs(at.y - line) <= 40;
        const point = at && !stays ? { x: at.x, y: at.y } : {};
        entered = move.move === "key" && move.key === "Enter";
        if (at) line = at.y;
        const step = {
          click: [{}, `Clicked "${name}" at ${move.x},${move.y}.`],
          doubleclick: [{ clicks: 2 }, `Double-clicked "${name}" at ${move.x},${move.y}.`],
          type: [{ text: move.text }, `Typed that into "${name}".`],
          replace: [{ text: move.text, clicks: 3 }, `Typed that into "${name}", in place of what it held.`],
          key: [{ key: move.key }, `Pressed ${move.key}.`],
          app: [{ open: move.path }, `Opened ${name}.`],
          scroll: [{ scroll: move.up ? -15 : 15 }, `Scrolled ${move.up ? "up" : "down"}.`],
        }[move.move];
        const ok = await SCREEN.act({ ...point, ...step[0] }).catch((e) => e);
        if (!going()) return;
        if (ok === "password") return finish(mine, "That box is protected, like one for a password, so it's yours to type in.", spot);
        if (ok !== true) {
          if (move.move === "app") return finish(mine, `${name} didn't open.`, null, ask());
          return finish(mine, "I can't click yet. Allow Chalktalk under System Settings, Privacy & Security, Accessibility, then ask again.", null);
        }
        if (typing) field = name;
        [did, acted, listened] = [step[1], true, false];
        if (point.x != null) left = point;
        looked.clear();
        told.push(step[1]);
        q.settle?.();
      }
    } catch (e) {
      if (!going()) return;
      const why = String((e && e.message) || e);
      const line =
        why === "permission"
          ? "I can't see your screen yet. Allow Chalktalk under System Settings, Privacy & Security, Screen Recording, then ask again."
          : `That didn't work: ${why}`;
      if (doing.judging) {
        const gone = leave(mine);
        hands.show(line);
        return gone;
      }
      marks.replaceChildren();
      finish(mine, line, null, ask());
    }
  }

  // A session's short answer: { say, box?, offer? }, with box in this window's coordinates, and as an offer the question at
  // its end. A yes to that counts while it's there.
  async function play({ say, box, offer }) {
    clear();
    const mine = turn;
    const hands = window.__chalktalkHands;
    if (SCREEN) SCREEN.giveBack();
    if (hands) hands.show("");
    const spot = box ? ring({ label: box }) : null;
    const agree = (words) => agreed(offer, words);
    const refuse = () => {
      if (hands) hands.answered();
      fetch(`${BASE}/no`, { method: "POST", body: offer }).catch(() => {});
      close();
    };
    const buttons = offer ? [button("Yes", true, agree), button("No", false, refuse)] : [];
    show(say, spot, { buttons });
    if (say.includes("?")) {
      asks = offer || say;
      if (hands) hands.offered(say, offer);
    }
    // They may be talking to somebody. Should they go on for long, it isn't said out loud.
    if (hands) await hands.quiet();
    if (mine !== turn) return;
    // Without the "Shall I", so that it begins with what it would do. What comes before the question is no part of it:
    // somebody who repeats that hasn't said yes.
    if (hands && offer) hands.ask(offer.replace(/^.*?\b(?:i|to) /i, ""), (yes, words) => (yes ? agree(words) : yes === false ? refuse() : close()), say);
    return finish(mine, say, spot, buttons, Boolean(hands && hands.talking()), offer ? 20_000 : HOLD_MS);
  }

  // They can have asked something else meanwhile, and be about to get another question. So their yes says what it is for. And it
  // goes on in their own words, because they may have agreed to only a part.
  async function agreed(offer, words = "Yes.") {
    const note = { note: words, asked: offer, to: window.__sketchSession, tab: window.__sketchTab };
    await fetch(`${BASE}/point?${K}`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(note) });
    clear();
    const hands = window.__chalktalkHands;
    if (hands) hands.answered(offer);
    (hands || window.__sketchPoint).follow();
    // Without hands-free, the box that shows how far it is stays up.
    return hands ? finish(turn, "On it.", null, [], false, BRIEF_MS) : speak("On it.");
  }

  addEventListener("pagehide", clear);
  window.__chalktalkQuick = {
    async answer(q) {
      await answer(q);
      if (window.__chalktalkHands) window.__chalktalkHands.free();
    },
    play,
    speak,
    clear,
    said,
    work: () => work,
    up: () => root.isConnected,
    shown: () => shown,
    asks: () => asks,
    idle: () => (root.isConnected ? 0 : performance.now() - gone),
  };
})();
