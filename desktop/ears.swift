// Chalktalk's ears, for hands-free. The microphone is on while this runs, and only then. Apple's speech
// recognition turns what it hears into words on this Mac; no sound is kept or sent. It prints a line for each event:
//   {"on":true}                                                    the microphone is on
//   {"talking":true}                                               somebody started to talk
//   {"sentence":3,"words":"Open the downloads.","from":2.1,"to":0.4}   what they said so far, at every pause, and
//                                                                  how many seconds ago. No words: it was a noise
//   {"or":["Stuff.","Stop."], …}                                   for a word or two, also what it could have been
//   {"maybe":true, …}                                              it knows its user's voice (voice.swift), and can't
//                                                                  tell whether this was them
//   {"other":true,"to":0.4}                                        somebody else said something. It isn't put into words
//   {"taken":true}                                                 another app has the microphone now: a call, or one
//                                                                  that types what they say. Until {"taken":false},
//                                                                  what they say is for that app and isn't put into words
//   {"problem":"permission"}                                       and it ends
// With "learn" it gets to know their voice instead. It tells what they should read, and ends when it knows them:
//   {"read":"Yes.","step":4,"of":7}, {"again":true} when it heard something else, {"learned":true}
// To try it with a recording, 16-bit samples, 16,000 a second:   ears - < talk.pcm, or: ears learn - < talk.pcm
import AVFoundation
import CoreAudio
import CoreML
import Speech
import Synchronization

let RATE = 16_000.0
// It listens in steps of 20 ms. This much quiet is a pause, and this much ends the sentence.
let STEP = 320, PAUSE = 15, OVER = 50
// Nobody's sentence is this long. A meeting is, and it gets cut here at the next pause.
let LONG = Int(30 * RATE)
// The first sound of a word is often too soft to notice, so the words start a little earlier.
let LEAD = Int(0.3 * RATE)

let oneAtATime = NSLock()
func tell(_ event: [String: Any]) {
  let line = try! JSONSerialization.data(withJSONObject: event, options: .sortedKeys)
  oneAtATime.withLock { FileHandle.standardOutput.write(line + Data("\n".utf8)) }
}

func end(_ problem: String) -> Never {
  tell(["problem": problem])
  exit(1)
}

/// Tells talking from the sound of the room, which it learns as it goes.
struct Meter {
  enum Event { case starts, goesOn, pauses }
  private var recent: [Float] = []
  private var (last, passed): (Float, Float) = (0, 0)
  private var (loud, still, quiet) = (0, 0, OVER)
  private var voice: Float = 0
  private var talking = false
  var over: Bool { !talking && quiet >= OVER }

  mutating func hear(_ step: ArraySlice<Int16>) -> Event? {
    var sum: Float = 0
    for sample in step {
      // Without the rumble below 200 Hz, where fans and desks are.
      let now = Float(sample) / 32768
      passed = 0.9245 * (passed + now - last)
      last = now
      sum += passed * passed
    }
    let level = (sum / Float(step.count)).squareRoot()
    // The room is what the quietest tenth of the last four seconds sounded like.
    recent.append(level)
    if recent.count > 200 { recent.removeFirst() }
    let room = max(recent.count < 25 ? recent.min()! : recent.sorted()[recent.count / 10], 0.0003)
    if talking {
      voice = max(level, voice * 0.997)
      still = level < max(room * 1.8, voice * 0.2) ? still + 1 : max(0, still - 3)
      guard still >= PAUSE else { return nil }
      (talking, loud, quiet) = (false, 0, 0)
      return .pauses
    }
    quiet += 1
    // Until their sentence is over, somebody further away doesn't count.
    if over { voice = 0 }
    loud = level > max(room * 2.5, voice * 0.2, 0.0015) ? loud + 1 : max(0, loud - 2)
    guard loud >= 4 else { return nil }
    defer { (talking, still, voice) = (true, 0, max(level, voice)) }
    return over ? .starts : .goesOn
  }
}

/// Gets the words of a whole sentence at once. That takes about a seventh of a second, and it understands more than
/// when it hears the sentence bit by bit.
final class Recognizer {
  private let language: Locale
  private var format: AVAudioFormat?
  private var next: (SpeechAnalyzer, SpeechTranscriber)?

  init(language: Locale) { self.language = language }

  /// Each one hears one sentence, so the next one waits here, loaded.
  func ready() async throws {
    let transcriber = SpeechTranscriber(locale: language, transcriptionOptions: [], reportingOptions: [.alternativeTranscriptions], attributeOptions: [.transcriptionConfidence])
    // The first time, macOS may have to download the language.
    if let missing = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) { try await missing.downloadAndInstall() }
    if format == nil { format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) }
    let analyzer = SpeechAnalyzer(modules: [transcriber], options: .init(priority: .userInitiated, modelRetention: .processLifetime))
    try await analyzer.prepareToAnalyze(in: format)
    next = (analyzer, transcriber)
  }

  func words(in sound: [Int16]) async throws -> (String, or: [String]) {
    if next == nil { try await ready() }
    let (analyzer, transcriber) = next!
    next = nil
    let heard = Task {
      var (words, sure, parts, or) = ("", 0.0, 0.0, [String]())
      for try await part in transcriber.results {
        // More than a word or two comes in several parts.
        or = words.isEmpty ? part.alternatives.map { String($0.characters) } : []
        words += String(part.text.characters)
        for run in part.text.runs { if let much = run.transcriptionConfidence { (sure, parts) = (sure + much, parts + 1) } }
      }
      // A noise that it takes for "yeah" gets 0.04, and what somebody said 0.5 or more.
      return (sure < parts * 0.25 ? "" : words.trimmingCharacters(in: .whitespacesAndNewlines), or)
    }
    let buffer = AVAudioPCMBuffer(pcmFormat: format!, frameCapacity: AVAudioFrameCount(sound.count))!
    buffer.frameLength = buffer.frameCapacity
    sound.withUnsafeBufferPointer { buffer.int16ChannelData![0].update(from: $0.baseAddress!, count: sound.count) }
    try await analyzer.start(inputSequence: AsyncStream { $0.yield(AnalyzerInput(buffer: buffer)); $0.finish() })
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    return try await heard.value
  }
}

final class Microphone {
  private let engine = AVAudioEngine()
  private let give: ([Int16]) -> Void

  init(give: @escaping ([Int16]) -> Void) {
    self.give = give
    // Headphones went in, or another microphone was picked: the engine stops, and starts again with that one.
    NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
      guard let self, !self.engine.isRunning else { return }
      do { try self.start() } catch { end("microphone") }
    }
  }

  func start() throws {
    let input = engine.inputNode
    input.removeTap(onBus: 0)
    // This takes out what the Mac's own speakers play, such as Chalktalk's voice. The rest keeps its volume.
    if !input.isVoiceProcessingEnabled { try input.setVoiceProcessingEnabled(true) }
    input.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min)
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { end("microphone") }
    let one = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: format.sampleRate, channels: 1, interleaved: false)!
    let wanted = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: RATE, channels: 1, interleaved: true)!
    let converter = AVAudioConverter(from: one, to: wanted)!
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [give] buffer, _ in
      // The first channel is the cleaned-up voice. Any others are the bare microphones.
      let voice = AVAudioPCMBuffer(pcmFormat: one, frameCapacity: buffer.frameLength)!
      voice.frameLength = buffer.frameLength
      voice.floatChannelData![0].update(from: buffer.floatChannelData![0], count: Int(buffer.frameLength))
      let out = AVAudioPCMBuffer(pcmFormat: wanted, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * RATE / format.sampleRate) + 32)!
      var given = false
      converter.convert(to: out, error: nil) { _, status in
        status.pointee = given ? .noDataNow : .haveData
        defer { given = true }
        return given ? nil : voice
      }
      give(Array(UnsafeBufferPointer(start: out.int16ChannelData![0], count: Int(out.frameLength))))
    }
    engine.prepare()
    try engine.start()
  }
}

/// Knows whether another program has a microphone running. macOS says who does, not what they hear.
final class Others: PropertyListenerDelegate {
  private let queue = DispatchQueue(label: "others")
  private var programs: [AudioObjectID: AudioHardwareProcess] = [:]
  private let taken = Atomic(false)
  var listen: Bool { taken.load(ordering: .relaxed) }

  init() {
    let system = AudioHardwareSystem.shared
    system.delegates.append(self)
    try? system.addListener(forProperties: [PropertyAddress(kAudioHardwarePropertyProcessObjectList)], dispatchQueue: queue)
    queue.sync { look() }
  }

  func propertiesChanged(properties: [AudioObjectPropertyAddress]) { look() }

  private func look() {
    let now = ((try? AudioHardwareSystem.shared.processes) ?? []).filter { (try? $0.pid) != getpid() }
    programs = programs.filter { id, _ in now.contains { $0.id == id } }
    for program in now where programs[program.id] == nil {
      program.delegates.append(self)
      try? program.addListener(forProperties: [PropertyAddress(kAudioProcessPropertyIsRunningInput)], dispatchQueue: queue)
      programs[program.id] = program
    }
    let one = programs.values.contains { (try? $0.isRunningInput) == true }
    if taken.exchange(one, ordering: .relaxed) != one { tell(["taken": one]) }
  }
}

/// Follows the sound step by step. At every pause, the whole sentence so far goes to be recognized.
func listen(to sound: AsyncStream<[Int16]>, with recognizer: Recognizer, beside others: Others?, for owner: Owner?) async {
  typealias Sentence = (number: Int, sound: [Int16], from: TimeInterval, to: TimeInterval, maybe: Bool)
  let (pauses, pause) = AsyncStream.makeStream(of: Sentence.self)
  let clock = { ProcessInfo.processInfo.systemUptime }
  let words = Task {
    for await said in pauses {
      let (text, or) = (try? await recognizer.words(in: said.sound)) ?? ("", [])
      var event: [String: Any] = ["sentence": said.number, "words": text, "or": or, "from": clock() - said.from, "to": clock() - said.to]
      if said.maybe { event["maybe"] = true }
      tell(event)
      try? await recognizer.ready()
    }
  }
  var (meter, rest, sentence) = (Meter(), [Int16](), [Int16]())
  var (number, from, theirs) = (0, 0.0, false)
  // Where in the sentence they went on after the last pause.
  var part = 0
  for await piece in sound {
    rest += piece
    while rest.count >= STEP {
      let step = rest.prefix(STEP)
      rest.removeFirst(STEP)
      sentence += step
      let event = meter.hear(step)
      if event == .starts || (event == .goesOn && sentence.count > LONG) {
        (number, from, sentence, theirs, part) = (number + 1, clock(), sentence.suffix(LEAD), false, 0)
      } else if event == .goesOn, part == 0 {
        // All of it until now was somebody else.
        (from, sentence) = (clock(), sentence.suffix(LEAD))
      }
      // An app that types what they say often lets go of the microphone right after their last word.
      theirs = theirs || others?.listen == true
      if event == .pauses {
        if theirs { tell(["sentence": number, "words": ""]) }
        else {
          let to = clock() - Double(PAUSE * STEP) / RATE
          let who = owner?.said(sentence[part...]) ?? .them
          if who == .other {
            sentence.removeSubrange(part...)
            tell(["other": true, "to": clock() - to])
          } else {
            pause.yield((number, sentence, from, to, who == .maybe))
            part = sentence.count
          }
        }
      } else if event != nil {
        if !theirs { tell(["talking": true]) }
      } else if meter.over { sentence = sentence.suffix(LEAD) }
    }
  }
  pause.finish()
  await words.value
}

/// They read these out loud, and from that it learns their voice. The short ones are the words that decide something.
let LINES = [
  "Navi, what's on my calendar for tomorrow morning?", "Open the downloads folder and show me the newest file.", "Send it to Maya instead, and say I'll be ten minutes late.",
  "Yes.", "No.", "Stop.", "Go ahead.",
]
let SENTENCES = 3

func learn(from sound: AsyncStream<[Int16]>, with recognizer: Recognizer) async throws {
  let print = try VoicePrint(Owner.model)
  let bare = { (words: String) in Set(words.lowercased().split { !$0.isLetter && $0 != "'" }.map(String.init)) }
  var (meter, rest, sentence, read) = (Meter(), [Int16](), [Int16](), [[Int16]]())
  let ask = { tell(["read": LINES[read.count], "step": read.count + 1, "of": LINES.count]) }
  ask()
  for await piece in sound {
    rest += piece
    while rest.count >= STEP {
      let step = rest.prefix(STEP)
      rest.removeFirst(STEP)
      sentence += step
      let event = meter.hear(step)
      if event == .starts {
        sentence = sentence.suffix(LEAD)
        tell(["talking": true])
      } else if event == nil, meter.over { sentence = sentence.suffix(LEAD) }
      guard event == .pauses else { continue }
      let (words, or) = (try? await recognizer.words(in: sentence)) ?? ("", [])
      try? await recognizer.ready()
      let line = bare(LINES[read.count])
      let right = ([words] + or).contains { Double(bare($0).intersection(line).count) >= Double(line.count) * 0.6 && bare($0).count <= line.count + 3 }
      let voice = spoken(sentence)
      // They may stop for breath in the middle, so it only says so once they have read enough for it to be the whole line.
      guard right else {
        if bare(words).count >= line.count { tell(["again": true]) }
        continue
      }
      // Somebody else read that one. A word alone never sounds much like the sentences.
      let before = Array(read.prefix(SENTENCES).joined())
      if !read.isEmpty, try Owner(print: print, known: [print.of(before)]).close(voice) < (read.count < SENTENCES ? 0.4 : 0.15) {
        tell(["again": true])
        continue
      }
      read.append(voice)
      sentence = []
      if read.count < LINES.count { ask(); continue }
      try Owner(print: print, known: [print.of(before)] + read[SENTENCES...].map(print.of)).save()
      return tell(["learned": true])
    }
  }
}

@main struct Ears {
  static func main() {
    if CommandLine.arguments.count == 4, CommandLine.arguments[1] == "compile" {
      // The app's build does this once, because loading it from the source takes longer.
      let done = DispatchSemaphore(value: 0)
      Task.detached {
        let made = try! await MLModel.compileModel(at: URL(fileURLWithPath: CommandLine.arguments[2]))
        try! FileManager.default.moveItem(at: made, to: URL(fileURLWithPath: CommandLine.arguments[3]))
        done.signal()
      }
      done.wait()
      exit(0)
    }
    Task {
      let recording = CommandLine.arguments.contains("-"), learning = CommandLine.arguments.contains("learn")
      if !recording {
        guard await AVCaptureDevice.requestAccess(for: .audio) else { end("permission") }
      }
      let language = await SpeechTranscriber.supportedLocale(equivalentTo: .current) ?? Locale(identifier: "en-US")
      let recognizer = Recognizer(language: language)
      do { try await recognizer.ready() } catch { end("language") }
      let owner: Owner?
      do { owner = learning ? nil : try Owner() } catch { end("voice") }
      let (sound, more) = AsyncStream.makeStream(of: [Int16].self)
      let microphone = Microphone { more.yield($0) }
      if !recording {
        do { try microphone.start() } catch { end("microphone") }
      }
      let others = recording ? nil : Others()
      tell(["on": true])
      Thread.detachNewThread {
        // Whoever started us holds the other end. It closes when they want us to stop, and also when they end.
        while let data = try? FileHandle.standardInput.read(upToCount: STEP * 2), !data.isEmpty {
          if recording { more.yield(data.withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }) }
        }
        if !recording { exit(0) }
        more.yield([Int16](repeating: 0, count: Int(RATE)))
        more.finish()
      }
      if learning {
        do { try await learn(from: sound, with: recognizer) } catch { end("voice") }
      } else { await listen(to: sound, with: recognizer, beside: others, for: owner) }
      exit(0)
    }
    // Nobody is there to talk to it when the screen is locked, but others may be.
    DistributedNotificationCenter.default().addObserver(forName: .init("com.apple.screenIsLocked"), object: nil, queue: .main) { _ in exit(0) }
    RunLoop.main.run()
  }
}
