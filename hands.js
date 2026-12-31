// Hands-free: everything the microphone hears comes in here, as words. A few get their answer right here, such as
// "stop". The rest goes to quick mode, which also finds out what wasn't meant for Chalktalk.
// They are working. So all there is to see of this is a dot in the menu bar, where it covers nothing. It opens up for as
// long as there is something to read, and when the pointer rests on it.
(() => {
  if (window.__chalktalkHands) window.__chalktalkHands.close();

  const BASE = "http://127.0.0.1:47321";
  const SCREEN = window.__chalktalkScreen;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plain = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const load = async (name) => (0, eval)(await (await fetch(`${BASE}/${name}`)).text());

  // Navi is what they call it, and Chalktalk is fine too. A Mac writes "Navvy" or "Navy" as often as "Navi", and now and
  // then "Nubby", "Narvee" or "Mavi".
  const NAVI = "(?:n(?:ar?|e|o|u)|ma)(?:v+|b+|f+)(?:i|y|ie|ey|ay|ee?)|navid|nav(?=[,.?!]|$)";
  const NAME = `(?:${NAVI}|chalk[\\s,]*talk)`;
  // At the start of a sentence the name is a call, and so it is at the end, after a comma. Anywhere else they may just
  // talk about it.
  const HEY = "(?:oh|ok|okay|hey|hi|hello|so|and|um|uh)";
  const CALL = new RegExp(`(?:^|[.?!]\\s+)(?:${HEY}[\\s,]+)*${NAME}\\b(?!['’]| (?:blue|seals?)\\b)[\\s,.?!]*`, "i");
  const JUST_NAME = new RegExp(`^((${HEY}|${NAME}) )*${NAME}$`);
  const CALL_AT_END = new RegExp(`^(.*\\w),\\s*${NAME}[\\s.?!]*$`, "i");
  // What they said to us, without the name. Null if they didn't call.
  function called(words) {
    const call = CALL.exec(words);
    if (call) return words.slice(call.index + call[0].length);
    const end = CALL_AT_END.exec(words);
    return end && end[1];
  }
  const NAMED = new RegExp(`\\b${NAME}\\b`, "i");
  const spelled = (words) => [CALL, CALL_AT_END].reduce((all, call) => all.replace(call, (part) => part.replace(new RegExp(`\\b(?:${NAVI})(?=[\\s,.?!]*$)`, "i"), "Navi")), words);

  // These have to be all they said, give or take a "please".
  const only = (...words) => new RegExp(`^((oh|ok|okay|no|hey|please|${NAME}) )*(${words.join("|")})( (it|that|there|now|please|stop|thanks|thank you|${NAME}|a (second|2nd|sec|moment|minute)))*$`);
  const STOP = only("stop", "wait", "hold on", "pause", "cancel", "never ?mind", "forget it", "enough", "that s enough", "be quiet", "quiet", "shut up");
  const OFF = only("stop listening", "(turn|switch) off hands ?free", "(turn|switch) hands ?free off", "hands ?free off");
  // "Cancel it." is none when it has just asked whether to cancel something.
  const VERB = new RegExp(`^(?:(?:oh|ok|okay|please|${NAME}) )*(\\w+) (?:it|that)\\b`);
  const LESSON = {
    next: only("next", "next one", "next step", "skip"),
    back: only("back", "go back", "previous", "previous step"),
    pause: only("pause", "wait", "hold on"),
    play: only("play", "go on", "continue", "carry on"),
  };

  // Out loud, a yes presses something final. So it has to be plain: "yes", or the question's own verb, and besides that
  // only words from the question and these. Answers true, false, null when they said something else, or undefined when they
  // only read out what's there. For an offer, true says that it's an answer to it. The slow half finds out what they agreed to.
  // "Telling Maya: I'm late. Press “Send”?" asks something only at its end. The rest is what it's about.
  const ASKING = /(?:^|(?<=[.!?:]["”]?\s+))(?:[^.!?:"“]|[.:](?=\S)|["“][^"”]*["”])*\?/g;
  const QUOTE = /["“]([^"”]+)["”]/g;
  const YES = /\b(yes|yeah|yep|yup|sure|ok|okay|do (it|that)|go|absolutely|definitely|of course|please do|that s (right|fine|good|correct)|looks (good|right|fine))\b/;
  const NO = /\b(no|nope|nah|not|don t|never|stop|wait|cancel|hold|leave)\b/;
  const SMALL = "yes yeah yep yup sure ok okay do go ahead on for it absolutely definitely of course please that s right fine good correct looks alright all great perfect cool well um uh hm hmm no nope nah not don t never mind stop wait cancel hold leave yet now just and then the to them him her thanks thank you oh".split(" ");
  // The Mac writes "2" and "1st".
  const NUMBERS = { 1: "one", 2: "two", 3: "three", "1st": "first", "2nd": "second", "3rd": "third" };
  const spoken = (text) => plain(text).split(" ").map((word) => NUMBERS[word] ?? word);
  function decide(sentence, question, offer = false) {
    const words = sentence.replace(new RegExp(`(^|[\\s,]+)${NAME}\\b[\\s,.?!]*`, "gi"), " ").trim();
    const said = spoken(words);
    const all = said.join(" ");
    const known = new Set([...SMALL, ...spoken(question)]);
    if (/\?\s*$/.test(words) || !said.every((word) => known.has(word))) return null;
    const asking = question.match(ASKING) ?? [];
    const button = /\b(?:press|click|choose)\s+["“]([^"”]+)/i.exec(question)?.[1] ?? "";
    // What there is in it besides yes and no.
    const more = said.filter((word) => !SMALL.includes(word));
    // That is no answer, even when it's "Okay, see you at five."
    const about = [question.replace(ASKING, " "), ...asking.flatMap((ask) => [...ask.matchAll(QUOTE)].map((quote) => quote[1]))].filter((text) => text !== button);
    const reads = (text) => (more.length ? ` ${spoken(text).join(" ")} `.includes(` ${all} `) : text.split(/[.!?:]["”]?\s+/).some((part) => spoken(part).join(" ") === all));
    if (said.length > 1 && about.some(reads)) return undefined;
    if (NO.test(all)) {
      // "Yes, cancel it." when it asks whether to cancel something. An "Okay, leave it." can mean both then.
      const own = !NO.test(said.filter((word) => !spoken(question).includes(word)).join(" "));
      if (!offer) return own ? /^(yes|yeah|yep|yup|sure)$/.test(said[0]) || null : false;
      // "Yes, don't push it.", or "No, just the first one."
      if (own || more.length) return YES.test(said[0]) || null;
      return false;
    }
    const asks = [...asking, button].filter(Boolean).map((ask) => spoken(ask.replace(QUOTE, " ")));
    // "Send it to Maya." is no yes to "Send it to Maya and Sam?"
    const both = asks.flat();
    if (!offer && more.length > 1 && both.includes("and") && !both.every((word) => SMALL.includes(word) || said.includes(word))) return null;
    return YES.test(all) || asks.some(([verb]) => verb === more[0]) || null;
  }

  // Whether this is about something else than the other text. To say that one again, or a part of it, isn't.
  function apart(words, other) {
    const known = new Set(spoken(other));
    const all = spoken(words);
    return words !== "" && all.filter((word) => !known.has(word)).length > all.length / 3;
  }

  let on = false;
  let talking = false;
  // Another app has the microphone: they are on a call, or it types what they say. None of that is for us, and nobody
  // there should hear us either.
  let taken = false;
  // When the microphone went on, until something was for us.
  let waiting = 0;
  // When they said our name and nothing else. What comes next is for us too.
  let calledAt = -Infinity;
  let problem = "";
  // What the slow half goes by: a coding session that listens, or a Claude Code of our own.
  let agent = "";
  // What quick mode works on or last did: { sentence: which one asked for it, words, again(the sentence, grown) }
  let request = null;
  // The last thing that wasn't for us, and when that was. It may have been the start of something: { words, at }
  let begun = null;
  const lately = () => (begun && performance.now() - begun.at < 20_000 ? begun.words : "");
  // What they said since quick mode's last picture.
  let between = [];
  // What was said so far in the sentence that goes on, and what was heard before it that may not have been for us. skip: how
  // many of its first words belong to a request that something came of already. The rest is a sentence of its own.
  let saying = { sentence: 0, words: "", before: "", skip: 0 };
  // A question that waits for their answer: { question, since, choose, offer: when it can also be answered later, all we
  // said, answer: what they've said to it in this sentence }
  let asked = null;
  // The last two questions of the slow half that they haven't answered: { say, offer, at: since when it's on the screen, gone:
  // since when it no longer is }. A yes only counts for one that was there when they began to speak, give or take two seconds.
  // With two of them, nobody has read the second one within a second.
  const offers = [];
  const meant = (began) => offers.findLast(({ at, gone = Infinity }, i) => at + (i && 1000) < began && began < gone + 2000);
  // Without the "Shall I", so that it begins with what it would do.
  const doing = (offer) => offer.replace(/^.*?\b(?:i|to) /i, "");
  // The one they last said yes to, and when.
  let agreed = { offer: "", at: -Infinity };
  // Said before the circle it's about was finished: { point, words, sentence }
  let held = null;
  // How far the slow half is with what we gave it.
  let session = "";
  // Whether the sign already said how to start.
  let hinted = false;

  const sign = document.createElement("div");
  sign.dataset.sketchUi = "1";
  const css = document.createElement("style");
  css.textContent = "[data-sketch-ui] > [hidden]{display:none!important}@keyframes chalktalkSpin{to{transform:rotate(360deg)}}@keyframes chalktalkHear{50%{transform:scale(1.5)}}";
  const dot = document.createElement("span");
  const label = document.createElement("span");
  label.style.cssText = "min-width:0;overflow-wrap:anywhere;text-wrap:pretty";
  const shut = document.createElement("button");
  shut.type = "button";
  shut.textContent = "✕";
  shut.title = "Turn hands-free off";
  shut.style.cssText = "flex:none;padding:4px;border:0;background:transparent;color:#fff;opacity:.55;font:12px/1 system-ui,sans-serif;cursor:pointer";
  shut.addEventListener("click", (e) => {
    e.stopPropagation();
    if (problem) close();
    else SCREEN.handsFree(false);
  });
  sign.append(css, dot, label, shut);

  // What they said, or the end of it.
  const quoted = (words, most) => `“${words.length > most ? `…${words.slice(2 - most).replace(/^\S*\s+/, "")}` : words}”`;

  const state = () =>
    !on
      ? "Getting ready…"
      : taken
        ? "Another app has the microphone. I'm back when it's done."
        : window.__sketchExplainClose
          ? "Say “next”, “back”, “pause” or “stop”"
          : session || "Listening";

  // Shows these words for as long as it takes to read them.
  let note = "";
  let reading = 0;
  function show(words = state()) {
    note = words;
    clearTimeout(reading);
    reading = setTimeout(() => ((note = ""), draw()), 2500 + words.length * 45);
    draw();
  }

  // The pointer has been on it for a moment. Until then it passes by, or they click what's below.
  let [near, under, rests] = [false, false, 0];

  function draw() {
    // Something may still have been under way when hands-free went off.
    if (window.__chalktalkHands !== hands) return;
    const open = Boolean(note) || !on || under;
    label.textContent = note || state();
    const { top, camera } = { top: 0, camera: false, ...(window.__chalktalkSafe || {}) };
    // The camera of newer MacBooks is in the middle of the menu bar, so there it's right below.
    const place = `position:fixed;left:50%;top:${camera ? top + 4 : Math.max(2, (top - 26) / 2)}px;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:26px;`;
    sign.style.cssText = open
      ? `${place}gap:9px;width:max-content;max-width:min(560px,calc(100vw - 48px));padding:2px 6px 2px 12px;border-radius:13px;border:1px solid #fff3;background:#2c2c2a;color:#fff;font:13px/19px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)`
      : `${place}width:26px;pointer-events:none`;
    for (const part of [label, shut]) part.hidden = !open;
    const work = window.__chalktalkQuick && window.__chalktalkQuick.work();
    const dotted = "flex:none;box-sizing:border-box;width:8px;height:8px;border-radius:50%;";
    dot.style.cssText = problem
      ? `${dotted}background:#E24B4A`
      : !on || (session && !taken)
        ? "flex:none;box-sizing:border-box;width:11px;height:11px;border-radius:50%;border:2px solid #8887;border-top-color:#1D9E75;animation:chalktalkSpin .8s linear infinite"
        : taken
          ? `${dotted}border:2px solid #888780`
          : `${dotted}background:#1D9E75;box-shadow:0 0 0 1.5px #0003;${talking || (work && work.judging) ? "animation:chalktalkHear .6s ease-in-out infinite" : ""}`;
    if (!sign.isConnected) document.documentElement.append(sign);
  }

  const PROBLEMS = {
    permission: "Chalktalk can't use the microphone yet. Allow it under System Settings, Privacy & Security, Microphone, then press ⌃⌥H again.",
    microphone: "No microphone works right now. Check System Settings, Sound, Input, then press ⌃⌥H again.",
    language: "Your Mac couldn't get its speech recognition ready. The first time, that needs the internet. Press ⌃⌥H to try again.",
    stopped: "Hands-free stopped by itself. Press ⌃⌥H to start it again.",
    voice: "I can't tell your voice any more. Pick “Forget my voice” in the menu, and then “Learn my voice”.",
    claude: "Hands-free needs Claude Code on this Mac.",
  };
  let ending = 0;
  function fail(what) {
    problem = what;
    show(PROBLEMS[what]);
    clearTimeout(reading);
    ending = setTimeout(close, 15_000);
  }

  function close() {
    if (window.__chalktalkHands !== hands) return;
    window.__chalktalkHands = null;
    clearTimeout(reading);
    clearTimeout(ending);
    sign.remove();
    asked = null;
    [talking, between] = [false, []];
    // What is still up closes the window when it's done.
    const [quick, point] = [window.__chalktalkQuick, window.__sketchPoint];
    if ((quick && (quick.up() || quick.work())) || window.__chalktalkWaiting || window.__sketchExplainClose || (point && point.active && point.open())) return;
    SCREEN.done();
  }

  // One event of the listener. ears.swift says what they are.
  function hear(event) {
    if (event.taken != null) {
      taken = event.taken;
      if (taken) {
        talking = false;
        if (window.Chalktalk) window.Chalktalk.hush();
      }
      return draw();
    }
    if (event.on) {
      on = true;
      waiting = performance.now();
      if (taken) show();
      else show("Listening. Start with “Navi” and I'll always answer.");
      return who().then((able) => {
        if (able) return;
        SCREEN.handsFree(false);
        fail("claude");
      });
    }
    if (event.problem) return fail(event.problem);
    if (event.off) return problem || close();
    if (event.talking) {
      talking = true;
      starts.splice(0, starts.length - 4);
      starts.push(performance.now() - 100);
      if (window.Chalktalk) window.Chalktalk.hush();
      // On a busy computer, loading the voice takes a few seconds.
      fetch(`${BASE}/ready`, { method: "POST" });
    } else if (event.sentence || event.other) {
      // This is what they said until that pause. They may have gone on since.
      talking = starts.at(-1) > performance.now() - event.to * 1000;
      const words = event.other ? "" : fresh(event);
      if (words) understand(words, event.sentence, event.or);
    }
    draw();
  }

  // A sentence comes at its every pause, longer each time. This gives what's new in it. before: how many of its words had
  // come already. began: when they began to say the rest, or our name before it: "Navi. Yes, do that."
  const count = (words) => words.split(/\s+/).filter(Boolean).length;
  // maybe: it knows their voice, and can't tell whether all of this was them.
  let last = { sentence: 0, words: "", before: 0, called: 0, began: 0, maybe: false };
  // When somebody started to talk, or went on after a pause: the last few times.
  const starts = [];
  function fresh({ sentence, words, from, to, maybe = false }) {
    const now = performance.now();
    const old = last.sentence === sentence ? last : { words: "", called: 0 };
    const ended = now - to * 1000;
    // Our name can be spelled another way the second time.
    const grew = old.words && `${plain(spelled(words))} `.startsWith(`${plain(spelled(old.words))} `);
    const more = grew ? words.split(/\s+/).slice(old.words.split(/\s+/).length).join(" ") : words;
    const began = grew ? (starts.findLast((at) => at < ended) ?? ended) : now - from * 1000;
    const name = called(more) == null ? old.called : began;
    last = { sentence, words, before: count(old.words), called: name, began: name || began, maybe: maybe || Boolean(old.maybe) };
    return theirs(more, began, ended);
  }

  // The Mac takes Chalktalk's own voice out of what the microphone hears. Should some of it come through, it must never
  // count as an order, let alone as a yes.
  function theirs(words, began, ended) {
    const meanwhile = window.__chalktalkQuick ? window.__chalktalkQuick.said.filter((line) => began < line.to + 100 && ended > line.from) : [];
    const own = new Set(meanwhile.flatMap((line) => plain(line.text).split(" ")));
    const all = plain(words).split(" ");
    const rest = all.filter((word) => !own.has(word));
    // Of its own words, some may be misheard, and "Yes?" comes back as "Yeah". But it goes quiet as soon as it hears a
    // voice: if that was its own, nothing more comes. In between, they may have said one of the short ones.
    const echo = meanwhile.some((line) => began > line.from - 100 && ended < line.to + 400);
    if (!own.size || (!echo && rest.length > all.length / 3)) return words;
    return STOP.test(rest.join(" ")) || (asked && decide(rest.join(" "), "") !== null) ? rest.join(" ") : "";
  }

  function understand(words, sentence, or = []) {
    const said = plain(words);
    // This one must never be missed, so it's enough that it could have been one.
    const stop = [words, ...or].some((heard) => STOP.test(plain(heard))) && !(asked && spoken(asked.question).includes(VERB.exec(said)?.[1]));
    if (OFF.test(said)) return SCREEN.handsFree(false);
    if (window.__sketchExplainClose) {
      const go = Object.keys(LESSON).find((name) => LESSON[name].test(said));
      if (go) window.__sketchExplainGo[go]();
      else if (stop) SCREEN.done();
      return;
    }
    const quick = window.__chalktalkQuick;
    const work = quick && quick.work();
    const judging = request && work && work.judging;
    if (saying.sentence !== sentence) saying = { sentence, words: "", before: judging ? [request.before, request.words, ...between].join(" ").trim() : lately(), skip: 0 };
    // Something came of it, and they go on in the same breath.
    if (request && request.sentence === sentence && request.settled && !between.length) [saying.words, saying.skip] = ["", last.before];
    const all = last.words.split(/\s+/).slice(saying.skip).join(" ");
    if (!all) return;
    if (count(words) > count(all)) words = all;
    // The sentence that asked for it goes on, and nothing has been done yet.
    const grows = request && request.sentence === sentence && !request.settled;
    // What it heard shows while it works for them or waits for a yes. Talk among others is nothing to read.
    if (!stop && ((asked && !asked.offer) || (work && !work.judging && !grows))) show(quoted(spelled(all), 90));
    saying.words = `${saying.words} ${words}`.trim();
    if (JUST_NAME.test(plain(all))) return greet();
    const call = called(all);
    const ours = call != null || performance.now() - calledAt < 15_000;
    // What goes on in the background stops when they say our name with it. A "stop" can be for anybody, but not when they
    // have just said yes to that. Then a "no" is one, too.
    const regret = !asked && performance.now() - agreed.at < 10_000 && (stop || decide(all, "") === false);
    if (regret || (stop && NAMED.test(all))) halt().catch(() => {});
    if (regret && !stop) return;
    const point = window.__sketchPoint;
    if (point && point.active && point.open()) {
      held = { point, words: call || all, sentence };
      return circled();
    }
    if (asked) {
      const { question, since, choose, offer } = asked;
      asked.answer = offer ? (call ?? saying.words) : asked.sentence === sentence ? `${asked.answer} ${words}` : words;
      asked.sentence = sentence;
      // What they began to say before they knew the question is no answer to it.
      const there = offer && meant(last.began);
      const early = offer ? there !== offers.at(-1) : last.began < since;
      const yes = stop ? false : early ? null : decide(asked.answer, question, Boolean(offer));
      if (yes === undefined || (early && offer && !there && decide(asked.answer, question, true) != null)) return;
      // What is sent or pushed can't be taken back. So when it can't tell whether that was their voice, it asks.
      if (last.maybe && !stop && (yes || (offer && yes === null))) return yes || call != null ? doubt(asked) : undefined;
      // They may be talking to somebody, who has just asked them something too. Quick mode finds out who a yes is for.
      if (yes !== null && !stop && offer && call == null && apart(saying.before, offer)) return begin(saying.words, sentence, { before: saying.before, whole: true });
      if (yes) return sure(asked);
      // Anything but a yes or a no to an offer is a sentence like any other.
      if (yes === false || !offer) {
        if (yes === null) between.push(asked.answer);
        return choose(yes ?? "other");
      }
    }
    if (stop) {
      [request, between] = [null, []];
      return SCREEN.done();
    }
    if (grows) {
      request.again(all);
      return call === "" ? greet() : undefined;
    }
    if (!asked && !work) {
      if (ours && recall(call ?? all)) return;
      // A yes or a no, and nothing of ours has been on the screen for a while: that was for somebody else.
      if (!ours && decide(all, "") != null && !(quick && quick.idle() < 20_000)) return;
    }
    between.push(words);
    // A call doesn't wait until it's clear whether what came before was for us.
    if (!work || (call && work.judging)) begin(call ? all : between.join(" "), sentence, { sure: ours });
    // It came last. If what they said before it wasn't for us, they may be about to say it.
    if (call === "") greet();
  }

  // "Navi, yes, do that.", and the question has left the screen. A yes only counts for what they have in front of them, so the
  // question comes back first. If anything else was said to us since, the slow half asks anew, because it may have changed that.
  function recall(words) {
    const quick = window.__chalktalkQuick;
    const it = offers.at(-1);
    if (!it?.offer || meant(last.began) || performance.now() - it.at > 3_000_000 || quick.shown() !== it.say || !decide(words, doing(it.offer), true)) return false;
    calledAt = -Infinity;
    SCREEN.attend(false).then(() => quick.play(it));
    return true;
  }

  // They may go on: "Yes, but make it eleven." So a yes counts only when they have been quiet for a second, which is when a
  // sentence is over. Until then, whatever comes next decides, because what is sent can't be taken back.
  async function sure(question) {
    const { answer } = question;
    question.heard = performance.now();
    let since = performance.now() - 300;
    do {
      await sleep(50);
      if (talking) since = performance.now();
    } while (performance.now() < since + 1000);
    if (question === asked && question.answer === answer) question.choose(true, answer);
  }

  // With our name, there is enough to tell their voice by.
  function doubt(question) {
    const words = "Was that you? Say it once more, with my name.";
    show(words);
    if (!question.doubted) window.__chalktalkQuick.speak(words);
    question.doubted = true;
  }

  async function halt() {
    const { stopped } = await (await fetch(`${BASE}/stop`, { method: "POST" })).json();
    if (stopped) show("Stopped.");
  }

  // They said our name and nothing else. Often the rest follows at once, or it was in the sentence before.
  async function greet() {
    const mine = (calledAt = performance.now());
    const before = window.__chalktalkQuick?.work()?.judging ? request : null;
    waiting = 0;
    await sleep(350);
    if (!window.__chalktalkQuick) await load("quick.js");
    while (window.__chalktalkQuick.work()?.judging) await sleep(50);
    if (talking || mine !== calledAt) return;
    const point = window.__sketchPoint;
    if ((before && !before.left) || asked || window.__chalktalkQuick.work() || (point && point.active && point.open())) return void (calledAt = -Infinity);
    await SCREEN.attend(false);
    if (talking) return SCREEN.done();
    window.__chalktalkQuick.play({ say: "Yes?" });
  }

  // They said it while circling, or before. It goes along once the circle is there.
  function circled() {
    if (!held || held.point !== window.__sketchPoint) return;
    const { say } = held.point;
    const mine = { ...held, again: (longer) => say(called(longer) || longer, settle) };
    const settle = () => (mine.settled = true);
    if (!say(held.words, settle)) return;
    [request, held, between] = [mine, null, []];
  }

  // sure: it was for us, with or without our name in it. whole: what came before belongs to it. As one text, it can tell much
  // better who a "yes" at the end was for.
  async function begin(heard, sentence, { sure = false, before = lately(), grown = false, whole = false } = {}) {
    const words = called(heard) || heard;
    sure ||= words !== heard;
    const mine = (request = { sentence, words, before, began: last.began, maybe: last.maybe, again: (longer) => begin(longer, sentence, { sure, before, grown: true, whole }) });
    // An offer stays up until it's clear that this is for us.
    if (asked && !asked.offer) asked = null;
    [begun, between, calledAt] = [null, [], -Infinity];
    if (sure) waiting = 0;
    const first = waiting && Math.ceil((performance.now() - waiting) / 1000);
    who().catch(() => {});
    if (!window.__chalktalkQuick) await load("quick.js");
    window.__chalktalkQuick.answer({ ask: whole ? `${before} ${words}` : words, spoken: true, overheard: !sure, before: whole ? "" : before, grown, first, ...about(mine.began), agent: () => agent, settle: () => (mine.settled = true), handOver: (told) => handOver(mine, told) });
    draw();
    while (window.__chalktalkQuick.work()?.judging) await sleep(100);
    if (request === mine && !mine.left) waiting = 0;
    draw();
  }

  // What the slow half waits for or works on. What they say about that is for the slow half, not for the quick one.
  function about(began) {
    const it = meant(began);
    return it || !session ? { offer: it?.offer } : { offer: agreed.offer, agreed: true };
  }

  // The button for this stays under an answer while they talk to others, so it can't just take the last thing it heard.
  function handOver({ words, before, began, maybe }, told) {
    const it = maybe ? undefined : meant(began);
    if (it?.offer && decide(words, doing(it.offer), true)) agreed = { offer: it.offer, at: performance.now() };
    window.__chalktalkSaid = { note: before ? `${words} (Just before that: ${before})` : words, told, asked: it && (it.offer || it.say) };
    load("point.js");
  }

  // Whether Claude Code is there at all, and who the slow half is.
  async function who() {
    const status = await (await fetch(`${BASE}/status?tab=screen`)).json();
    agent = status.agent;
    return status.quick;
  }

  // The slow half has what they asked. The dot turns for as long as it works, and the answer opens by itself.
  let follows = 0;
  async function follow() {
    const mine = ++follows;
    const [from, to] = [Date.now(), window.__sketchSession];
    let [begun, reply, now] = [false, "", null];
    for (; Date.now() - from < 3_600_000; await sleep(1500)) {
      now = await (await fetch(`${BASE}/status?tab=screen${to ? `&session=${encodeURIComponent(to)}` : ""}`).catch(() => null))?.json();
      if (mine !== follows || window.__chalktalkHands !== hands) return;
      if (now?.claude === "thinking") begun = true;
      else if (begun || now?.claude !== "listening") break;
      session = `${now.agent} is on it${now.doing ? `: ${now.doing}` : ""}`;
      // It can say a few words before the real answer.
      if (now.reply && now.reply !== reply) show((reply = now.reply));
      draw();
    }
    session = agreed.offer = "";
    if (now?.posted > from) draw();
    else show(`${now?.agent || "Claude"} stopped without an answer for your screen. Look in its session.`);
  }

  const hands = {
    hear,
    show,
    draw,
    circled,
    close,
    taken: () => taken,
    talking: () => talking,
    // They've just said yes to what it asks.
    answering: () => Boolean(asked) && performance.now() - asked.heard < 1500,
    follow,
    // Where the pointer is.
    over(x, y) {
      const { left, top, right, bottom } = sign.getBoundingClientRect();
      const now = x >= left && x < right && y >= top && y < bottom;
      if (now === near) return;
      near = now;
      clearTimeout(rests);
      rests = setTimeout(() => ((under = near), draw()), near ? 400 : 0);
    },
    // The rest is for quick mode. What they said since its last picture:
    words() {
      const words = between.splice(0).join(" ");
      if (words && request) request.words += ` ${words}`;
      return words;
    },
    // Waits until nobody talks. Gives whether they said anything since that picture.
    async quiet() {
      for (const start = performance.now(); talking && performance.now() - start < 5000; ) await sleep(40);
      return between.length > 0;
    },
    // The slow half has asked this, and they see it now.
    offered(say, offer) {
      offers.push({ say, offer, at: performance.now() });
      offers.splice(0, offers.length - 2);
    },
    // offer: they said yes to it
    answered(offer) {
      offers.length = 0;
      if (offer) agreed = { offer, at: performance.now() };
    },
    // Lets them answer a question out loud. Half a minute after it first came up, a "yes" would be for somebody else. choose
    // gets true and their words, false, "other" for anything else they said, or null when they said nothing. The question
    // leaves then also when hands-free is off by now. Otherwise nothing they say would get an answer once it's on again.
    ask(question, choose, offer = "", since = performance.now()) {
      if (!question && offers.length) offers.at(-1).gone ??= performance.now();
      const mine = (asked = question && { question, since, choose, offer });
      const late = () => {
        if (mine === asked && hands.answering()) setTimeout(late, 1500);
        else if (mine === asked || (!offer && window.__chalktalkHands !== hands)) choose(null);
      };
      if (mine) setTimeout(late, since + 30_000 - performance.now());
    },
    // It wasn't for us. In their first minute, they may still be finding out how this works. Later it would only be in
    // the way of whoever they talk to.
    left() {
      if (!request) return;
      request.left = true;
      begun = { words: `${request.before || ""} ${request.words}`.trim().slice(-200), at: performance.now() };
      if (!waiting || hinted || performance.now() - waiting > 60_000) return;
      hinted = true;
      show(`${quoted(request.words, 60)} If that was for me, start with “Navi”.`);
    },
    // Quick mode is done. If they said something else at the very end, that's next.
    free() {
      if (between.length && !window.__chalktalkQuick.work()) begin(between.join(" "), last.sentence);
    },
  };
  window.__chalktalkHands = hands;
  if (!window.__chalktalkQuick) load("quick.js").catch(() => {});
  draw();
})();
