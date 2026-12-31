# Chalktalk

**Circle anything on your screen. Ask out loud. Your coding agent answers right there.** Quick questions
get a quick answer: it points at the button, or presses it for you, a second or two after you ask. Bigger
ones get the real work, or a lesson: it underlines the real buttons and fields, sketches what happens
behind them on a whiteboard (in 3D when the shape matters), and explains it out loud, one plain step at a
time.

[![Chalktalk demo: circle a steam engine on Wikipedia, ask how it works, and watch it get built in 3D](media/teaser.gif)](media/chalktalk-demo.mp4)

▶ [Watch the full 80-second demo, with sound](media/chalktalk-demo.mp4)

## It's your coding agent, not a screen-share chatbot

A chatbot that watches your screen only knows what's on it. Chalktalk is a skill for the agent you
already code with (Claude Code, OpenCode, Codex), so it has the repo open. It reads the files, follows
the calls, checks the logs, uses whatever tools you've given it, and then draws what it found. Every
box on the board opens the real `file:line` it came from. That makes it the fastest way to learn an
unfamiliar codebase in a day, review a change you didn't write, or find out why production broke.

Each demo below is one real run: a confused developer asks Claude Code in plain words, the agent
investigates the real code, and the lesson draws itself over the screen. The waiting is sped up and
local paths are blurred; nothing else is cut. Every lesson is spoken out loud: the previews show the
narration as 🔊 subtitles, and the full videos have the voice. Click a preview to watch it with sound.

### Learn a codebase

*"I just cloned redis and I'm lost. What actually happens when I type SET name ada?"* The agent reads
the event loop, the parser, the command table and the keyspace, and walks the command through them.
It asks first how deep you want to go.

[![Claude Code explains what happens when you type SET in Redis](media/demo-codebase.webp)](media/demo-codebase.mp4)

### Understand a rollback, then fix it

*"We rolled back last night's deploy because the worker kept logging 'event doc not found', and nobody
knows why."* The agent reads the git history and the logs, finds the replica lag behind the bug,
explains it, and writes the fix so the change can ship again.

[![Claude Code explains why a deploy was rolled back and fixes it](media/demo-rollback.webp)](media/demo-rollback.mp4)

### Read an incident with your own browser

*"Railway's breach report is open in Chrome. Read it there and chalktalk how the attacker got in."*
Chalktalk uses whatever your agent can use. Claude in Chrome can't read your own tabs, so the agent
asks for the link, opens the report in its own tab, reads it, and lays the attack out hop by hop on
a dated timeline.

[![Claude Code reads Railway's incident report in Chrome and draws the attack hop by hop](media/demo-incident.webp)](media/demo-incident.mp4)

### Review a pull request

*"We're moving to Express 5 and PR #4212 is in it. What does it change, and could it break us?"* The
agent reads the diff and the code around it, and shows who breaks and who's safe.

[![Claude Code explains what Express PR 4212 changes and who it breaks](media/demo-pr.webp)](media/demo-pr.mp4)

### Check a ticket against the code

*"Is psf/requests#3829 a real bug? Why would verify=False get ignored?"* The agent reads the issue and
the code, follows one call through, and shows exactly where the session's `False` gets thrown away.

[![Claude Code explains why requests ignores verify=False](media/demo-ticket.webp)](media/demo-ticket.mp4)

## A HeyClicky alternative with no subscription

Screen-aware AI tutors like HeyClicky are separate apps with their own monthly plans. Chalktalk is a
free, open-source skill for the agent you already pay for:

- **Runs on any agent harness.** Claude Code, OpenCode, Codex, or a DeepSeek model behind any of them.
  The brains are whatever model you already run; Chalktalk is one `SKILL.md` plus a small local helper.
- **No subscription, no account.** MIT licensed. Nothing leaves your machine except what your own
  agent sends to its own model.
- **Talk to it.** On a Mac, [hands-free](#hands-free) listens while you just talk. Anywhere, Apple dictation
  (or any dictation app) types straight into the question box.
- **It talks back for free.** Phonon, a small open voice model, runs on your own machine and starts
  speaking in about a tenth of a second. ElevenLabs is optional, for a voice you already have there.
- **Any app, not just the browser.** A Chrome bookmark for web pages and a small desktop app (Mac,
  Windows, Linux) for everything else on screen.

## Install (about 5 minutes)

Needs [Bun](https://bun.sh), an agent that runs shell commands (Claude Code, OpenCode, Codex, Gemini
CLI, Cursor and the like), and Chrome.

**On any agent:** `npx skills add 0x0elliot/chalktalk` installs the skill where your agent looks for it
(OpenCode `~/.config/opencode/skills`, Codex `~/.agents/skills`, Gemini CLI `~/.gemini/skills`, Cursor
`~/.cursor/skills`). Then run `bun install` inside the installed folder and start it by asking your agent
to "use chalktalk". The steps below are the Claude Code route, which also builds the desktop app.

1. **Get the skill.**

   ```bash
   git clone https://github.com/0x0elliot/chalktalk.git ~/chalktalk
   ~/chalktalk/install.sh
   ```

   `install.sh` links the folder into `~/.claude/skills/chalktalk`, so every Claude Code session can use it.

2. **Start listening.** In any Claude Code session, type `/chalktalk listen`. It starts a small helper on
   your machine (`127.0.0.1:47321`, never reachable from the network) and waits for your questions.

3. **Add the bookmark.** Run `bun ~/chalktalk/bookmarklet.ts ~/Desktop`, open the page it writes, and
   drag the red **Chalktalk** button onto your bookmarks bar (Cmd+Shift+B shows the bar). The bookmark
   only loads the latest code from the helper, so you never reinstall it.

   The bookmark carries a key made on your computer (`~/.chalktalk/key`). The helper ignores any page
   that doesn't present it, so a website you visit can't send your agent notes or read your lessons.
   The desktop app doesn't need the key: the helper recognises it by its app origin.

4. **Allow each site once.** The first time you click Chalktalk on a site, Chrome asks whether the page
   may reach apps on this device. Click **Allow**.

To update it later, on a Mac: when there is a new version, Chalktalk's icon in the menu bar gets a blue dot, and
**Update Chalktalk** appears in its menu. Click it and keep working. It builds the new version, then restarts by
itself, usually in about a minute. On Windows and Linux, or without the menu:

```bash
bun ~/chalktalk/desktop.ts update
```

If an update fails, you keep the version you had, and it says why. If that command only prints a list of other
commands, your copy is from before there were updates: run `git -C ~/chalktalk pull` once, then try again.

## The desktop app: any app, not just web pages

The desktop app works over anything on screen (Slack, Mail, Figma, a terminal) and on sites that block
the bookmark. It is a Tauri app, about 6 MB, that draws a see-through layer over your screen; clicks
pass through to your apps everywhere except on its own boxes.

1. Install Rust from [rustup.rs](https://rustup.rs). On Linux also install the system packages:
   `sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev`.
2. `/chalktalk listen` starts it for you. The first time it builds the app (about 5 minutes); after that
   it starts in a second. By hand: `bun ~/chalktalk/desktop.ts start` (also `stop`, `update`, `rebuild`,
   `status`).
   On a Mac this makes a real app, `~/Applications/Chalktalk.app`, which lives in the menu bar. It keeps
   running when you close your coding session, and answers without one. You can move it to the Mac's main
   Applications folder, but not elsewhere: it couldn't update there.
3. On a Mac, allow it when macOS asks: **Accessibility**, so it can click and type for you, then
   **Screen Recording**, so it can see what you circled. After the second one macOS offers to quit and
   reopen Chalktalk: let it. If its icon isn't back in the menu bar after a few seconds, open Chalktalk from
   your Applications folder. It then asks whether it may "bypass the system private window picker": allow
   that too. The first two are in System Settings, Privacy & Security. Elsewhere, allow screen
   recording if your system asks.
4. To have it start when you log in (Mac only so far), run `bun ~/chalktalk/desktop.ts login`. `login off`
   undoes that.
5. Press **⌃⌥C** (Control+Option+C) on a Mac, or **Ctrl+Alt+C** on Windows and Linux, anywhere. Circle,
   type or dictate, and press Cmd+Enter (Ctrl+Enter on Windows and Linux). The same hotkey or Esc closes it.
   Just want to ask something, no drawing? **⌃⌥A** (Ctrl+Alt+A) opens the question box straight away.

The app is signed with a key made on your Mac, `~/.chalktalk/signing.p12`, so macOS keeps these permissions
when you `rebuild` it. Keep that file to yourself: whoever has it can sign a program that macOS takes for
Chalktalk. Without it the next build makes a new one, and macOS asks once more.

On Linux with Wayland, the system blocks global hotkeys and overlays, so the app runs itself through
XWayland.

## Quick answers

From the desktop app, a small fast model (Claude Haiku 5.5) looks at your screen first and answers in a
second or two:

- **"Where do I change my password?"** It rings the right menu item and says so.
- **"Turn on quiet hours."** It flips the switch, presses Save, and tells you when it's on.
- **"Tell Maya I'm on my way."** It types the message, then asks before it sends.
- **"Why does our code send two emails?"** The screen can't answer that. It says "Let me look into it" and does:
  see the next part.

You don't pick a mode; it goes by what you say. On a longer job, each click and the look that follows take
a second or two. Stop it with ✕ or the hotkey. Once an answer is up, or while it looks into something, the
hotkey asks the next question. An answer also has a **More from** button that has it look deeper into the same
question.

It asks before a press that can't be put back, spends money or reaches other people, it leaves paying to
you, and it won't type into a password box. It judges each press itself and can get one wrong: of 80 test
buttons it should ask about, it pressed 7 without asking, all small things such as honking a car's horn. It
needs the `claude` command, signed in; without it, every question goes to your session as before. While the
desktop app runs, it keeps one Claude process open so that answers start at once. So far it has only been
tried on a Mac.

## Your code, and real work

What the screen can't answer goes to your coding session, with a note of what was already said and done. If no
session is listening, Chalktalk starts Claude Code itself, in the background:

- **"Why does our code send two emails?"** It finds the project among the folders you use Claude Code in, reads the
  code, runs the tests if that helps, and says why. A small question takes about ten seconds.
- **"Fix that."** It finds out what to change, and then asks: "Shall I take out the first one and run the tests?" Press
  **Yes**, and it does the whole job and tells you when it's done. Once the question has left the screen, "yes, do that"
  brings it back.
- **"Draw me how an order goes through."** It draws a lesson, which takes a minute or two.
- **"Remember that I like short commit messages."** It writes that down for next time.
- **Stop**, in the box on the right, ends it.

Until you've said yes, its editing tools, commits and pushes are blocked, whatever it was told. So are git commands that
change your files or throw something away, such as `git stash`, `git pull` or `git revert`. A yes counts only for the
question that is on your screen when you give it. It opens all of this, but `git commit` and `git push` only if that
question named it: after "Shall I fix the typo and commit it?" it still can't push. When you answer in other words, such
as "yes, but don't commit it yet", agree to only a part, or talk about something else first, a second Claude decides
what you agreed to. It sees only what you two have said since the question, and no file or page. If you only say what it
shouldn't do, such as "don't push it", it asks you again. You can still take a yes back while it works, or part of it.

Everything else runs without asking, such as tests, a build, or an outright order like "make a new branch". Claude Code's
[auto mode](https://code.claude.com/docs/en/permission-modes) checks those commands and blocks risky ones. Two things are
rules that it follows, and not locks: before your yes, it changes no file with a command and starts no script that
commits, and after it, it changes only the files that its question was about. What your own Claude Code settings forbid,
or ask you about first, it can't do at all, not even after a yes. Then it says so.

It is your own Claude Code, with your sign-in and plan, your CLAUDE.md and your skills, but without your connectors
(MCP servers), which would make it start slower and use more of your plan. Once started, it stays open, so the next
answer comes sooner. It remembers what you talked about until you've been quiet for an hour. On a Mac, macOS asks once
before it looks into a project in your Documents, Desktop or Downloads folder.

## Hands-free

On a Mac with macOS 26, press **⌃⌥H** (or pick **Hands-free** in Chalktalk's menu) and just talk. Start with
**"Navi"** and it always answers. Without its name, it guesses whether you mean it. While it listens, all you see
is a green dot in the middle of the menu bar, or right under the camera if your screen has one there. The dot opens
up when there is something to read, and when you rest the pointer on it.

- **"Navi?"** It says "Yes?", and what you say next is for it.
- **"Open Spotify."** It opens the app.
- **"Navi, turn on quiet hours."** Everything above works out loud.
- **"Navi, why does our code send two emails?"** It works on that while you carry on. The dot turns, and the answer
  opens by itself.
- **"Actually, make it monthly."** You can talk while it works or speaks. It goes quiet, listens, and goes on
  from there.
- **"Yes."** or **"No."** answers it when it asks before a final press, or before it changes your files. After a yes it
  waits until you've been quiet for a second, so you can go on: "Yes, but make it eleven." After half a minute without
  an answer it drops the question. For your files, "Navi, yes, do that" brings it back later. If you've just been
  talking to somebody, it works out from the words who that yes was for. For a final press it doesn't: any "yes" counts
  there. Until it knows your voice (see below), one from somebody next to you counts too.
- **"Stop."** ends what it is doing. So does moving the mouse or typing. What it does in the background only stops when
  you say **"Navi, stop."** Within ten seconds of your yes, a "no, wait" is enough.
- **"Stop listening."** turns hands-free off, and so does ⌃⌥H.
- Circle something with ⌃⌥C, and say your question instead of typing it.
- In a lesson, "next", "go back", "pause", "go on" and "stop" do what the buttons do.

While another app uses the microphone, for a call or to type what you say, it stays out of the way: the dot becomes
a grey ring, nothing you say is put into words, and an answer that is ready waits until you're done.

The first time, macOS asks whether Chalktalk may use the microphone.

### Only your voice

Pick **Learn my voice…** in Chalktalk's menu and read seven short lines out loud. It takes about half a minute. From then
on, hands-free goes by your voice. What it knows to be somebody else isn't even put into words, and doesn't go to Claude.

A short word can be too little to tell a voice by. Then it asks "Was that you?" before it sends, commits or pushes
anything, and you say it once more with its name: "Navi, yes." Pressing the button works too. With any other sentence that
it isn't sure about, it guesses from the words whether it was meant, as before.

We tried it with recordings of 93 people, made to sound as if they all sat at the same desk. Of a lone "yes", "no" or
"stop", it knew 9 in 10 at once, and took 2 in 100 of other people's for theirs. Of longer sentences it knew nearly all, and
left out 9 in 10 of other people's. It gets worse with a cold, a new microphone or a voice much like yours. It is no
protection against somebody who plays a recording of you.

Your Mac does all of this itself. It keeps no sound, only some numbers that describe your voice, in
`~/.chalktalk/my-voice.json`, and **Forget my voice** deletes them. The model is
[WeSpeaker](https://github.com/wenet-e2e/wespeaker)'s ResNet34, trained on
[VoxCeleb](https://mm.kaist.ac.kr/datasets/voxceleb/) and made smaller for Macs here
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

It hears everything around it. In our tests it took about 9 in 10 requests without its name, and left more than
9 in 10 other sentences alone. When it leaves a request alone, say it again with "Navi" in front. "Chalktalk" works
too, but Macs often misspell that one. It works best when nobody else talks close by, or when it knows your voice. Every
sentence it puts into words is a small request to Claude, so until it knows your voice, turn it off with the TV on. Unusual names come out spelled the way they sound. It is off
after a restart or an update, and turns itself off when the screen locks. So far it only knows English words for
"yes", "stop" and the like.

## Using it

1. Click **Chalktalk** on any page (or press the desktop hotkey). The page dims slightly.
2. Circle what you mean, or press Enter without circling to ask about the whole page.
3. Talk or type your question in the box (dictation apps type straight in), then press Cmd+Enter.
   Esc closes the box without sending.
4. When your question needs more than the screen, a box on the right shows "<your model> is thinking", a
   one-line answer, and a numbered plan (the name comes from `--as`, so it says "DeepSeek V4.1 Flash is
   thinking" or "Claude is thinking"). The answer then plays where you asked: a spoken line and a ring, a
   few clicks done for you, or a full explanation with Back, Pause, Next, Replay, Clear, Close all, and an
   Ask box for follow-ups. Drawings fade a few seconds after it ends. Every box can be dragged by its
   "⠿ drag to move" grip, and the whiteboard by any edge of its frame (double-click puts it back);
   each closes with its ✕.

Clicking Chalktalk on a page you asked about before offers **Replay** for recent answers, instantly.

## Voice

Chalktalk speaks with [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en), a small open voice model
that runs on your machine, free and offline. It downloads once into `~/.chalktalk/phonon` (about 65 MB).
It speaks English only. For five minutes after you use it, it stays loaded (about 300 MB) so that the next
answer starts at once. On a Mac with an Apple chip it runs on the graphics chip, and once it's loaded, a busy Mac
hardly slows it down. Other computers use the processor. When that's busy, it starts later, as soon as it can finish
without breaking up. The words are on screen right away.

Pick the voice under **Voice** in Chalktalk's menu: **Navi** or **Easton**. **⌃⌥V** on a Mac
(**Ctrl+Alt+V** elsewhere) goes to the next one. Whatever Chalktalk says next uses it.

Lessons can use **ElevenLabs** instead, for a voice you have there; it needs an API key. The installer asks
once which one you want and where your key lives: an environment variable, the macOS Keychain, Google Cloud
Secret Manager, or any command that prints it (1Password, Doppler, pass). Chalktalk reads the key when it
speaks and never stores it. Change your answer any time with `bun ~/chalktalk/setup.ts`.

It is in the same menu, and short answers keep speaking with Navi. If ElevenLabs fails, Chalktalk records
the lesson with its own voice and says why.

## Privacy and safety

- The helper only listens on your own machine. Chrome asks you once per site before any page can reach it.
- On a Mac, Chalktalk asks GitHub for a newer version when it starts and once a day. It installs one only when
  you click **Update Chalktalk**.
- An answer, its plan, and its replay only go to the tab and site that asked.
- Each question asked from the desktop app sends a picture of the screen you're on to Claude, through the
  Claude Code account signed in on your machine, and so does each step of a job it does for you. From the
  question box, nothing is sent until you press Cmd+Enter.
- With hands-free on, every sentence your Mac hears goes to Claude the same way, with a picture of the screen,
  even one you say to somebody else: Claude is what decides whether it was meant for Chalktalk. What you say while
  another app uses the microphone isn't sent. The sound itself never leaves your Mac and isn't saved. The microphone
  is on only while the dot is there.
- When you ask it to open something on a Mac, names of the apps you have can go to Claude too.
- Notes from a site you have never used Chalktalk on are marked as new, and Claude treats them as
  suggestions to confirm rather than instructions.
- A Claude Code that Chalktalk starts itself can read what you can, in all your folders. Its editing tools, commits and
  pushes are blocked until your yes. Only the desktop app can start it, never a web page.
- Claude only reads while it finds out. It clicks, types or changes something only when your own words ask
  it to ("turn this off", "fix this"), never because a page said so, and you watch each click happen. Anything
  that sends, deletes, publishes, pays or reaches other people waits for your **Do it** tap, or with hands-free
  for your "yes". It never types passwords or card details. On a Mac, clicking outside the browser needs
  Accessibility access.
- Keep Chalktalk off a site for good with `/chalktalk block https://example.com`.

## More than one Claude session

Each session listens under its own name. With two listening, the question box shows **Send to:** so
you pick, and each answer only plays in the tab that asked.

## Troubleshooting

- **"Chalktalk isn't running"**: open Chalktalk from your Applications folder on a Mac, or paste
  `/chalktalk listen` into a Claude Code session.
- **It can't see or click on a Mac**: in System Settings, Privacy & Security, turn Chalktalk on under both
  Accessibility and Screen Recording. If it is already on, take it off both lists with the − button, open
  Chalktalk again and allow it when it asks.
- **Hands-free isn't in the menu**: it needs macOS 26, and Apple's command line tools for it (System Settings,
  General, Software Update offers them). Then run `bun ~/chalktalk/desktop.ts rebuild`. If it still isn't
  there, the end of `~/.chalktalk/desktop-build.log` says why.
- **Hands-free doesn't hear you**: if its dot is a grey ring, another app is using the microphone, and Control
  Center shows which one. Otherwise, in System Settings, turn Chalktalk on under Privacy & Security, Microphone,
  and check which microphone is picked under Sound, Input.
- **It says it can't read a project**: in System Settings, Privacy & Security, Files and Folders, turn the project's
  folder on for Chalktalk.
- **Questions always go to your session, never a quick answer**: run `claude --version` in a terminal. Quick
  answers need that command, and a desktop app rebuilt since they were added (`bun ~/chalktalk/desktop.ts
  rebuild`).
- **Nothing happens after Cmd+Enter**: Chrome's "reach apps on this device" prompt was dismissed; allow
  it in the site settings (the icon left of the address bar).
- **It shows the words but says nothing**: run `cd ~/chalktalk && bun install`, then `bun voice.ts`, which says
  what is wrong with the voice.
- **No sound on a web page**: click once anywhere on the page, then press Replay; browsers only play sound
  after a click.

## License

MIT
