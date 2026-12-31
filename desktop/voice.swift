// Knows its user by their voice, for hands-free. They read a few lines out loud once, and from then on it hears nobody else.
// The sound isn't kept, only what their voice is like: a few rows of numbers in ~/.chalktalk/my-voice.json.
import Accelerate
import CoreML
import Foundation

/// What somebody's voice is like, whatever they say: 256 numbers, close together for the same person. The model is
/// WeSpeaker's ResNet34, trained on VoxCeleb, and hears 80 bands of pitch, a hundred times a second.
final class VoicePrint {
  private let model: MLModel
  private let (length, step, size, bands) = (400, 160, 512, 80)
  private let fft = vDSP.FFT(log2n: 9, radix: .radix2, ofType: DSPSplitComplex.self)!
  private let window: [Float]
  private var filters: [(from: Int, weights: [Float])] = []

  init(_ compiled: URL) throws {
    let how = MLModelConfiguration()
    how.computeUnits = .cpuOnly
    model = try MLModel(contentsOf: compiled, configuration: how)
    window = (0..<400).map { 0.54 - 0.46 * cos(2 * .pi * Float($0) / 399) }
    let mel = { (hertz: Float) in 1127 * log(1 + hertz / 700) }
    let (low, high) = (mel(20), mel(8000)), wide = (high - low) / Float(bands + 1)
    for band in 0..<bands {
      let left = low + Float(band) * wide
      let all = (0..<size / 2).map { bin in
        let at = mel(Float(bin) * 16000 / Float(size))
        return max(0, min((at - left) / wide, (left + 2 * wide - at) / wide))
      }
      let from = all.firstIndex { $0 > 0 }!, to = all.lastIndex { $0 > 0 }!
      filters.append((from, Array(all[from...to])))
    }
  }

  func of(_ sound: [Int16]) throws -> [Float] {
    let count = 1 + (sound.count - length) / step
    let input = try MLMultiArray(shape: [1, count as NSNumber, bands as NSNumber], dataType: .float32)
    let out = input.dataPointer.assumingMemoryBound(to: Float.self)
    var (real, imaginary) = ([Float](repeating: 0, count: size / 2), [Float](repeating: 0, count: size / 2))
    for frame in 0..<count {
      var piece = sound[frame * step..<frame * step + length].map(Float.init)
      let middle = vDSP.mean(piece)
      piece = piece.map { $0 - middle }
      for i in stride(from: length - 1, to: 0, by: -1) { piece[i] -= 0.97 * piece[i - 1] }
      piece[0] -= 0.97 * piece[0]
      piece = vDSP.multiply(piece, window) + [Float](repeating: 0, count: size - length)
      let power = real.withUnsafeMutableBufferPointer { r in
        imaginary.withUnsafeMutableBufferPointer { i in
          var split = DSPSplitComplex(realp: r.baseAddress!, imagp: i.baseAddress!)
          piece.withUnsafeBytes { vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &split, 1, vDSP_Length(size / 2)) }
          fft.forward(input: split, output: &split)
          // Its first number carries two in one, and the numbers are twice as big as they should be.
          return (0..<size / 2).map { $0 == 0 ? r[0] * r[0] / 4 : (r[$0] * r[$0] + i[$0] * i[$0]) / 4 }
        }
      }
      for (band, filter) in filters.enumerated() {
        out[frame * bands + band] = log(max(vDSP.dot(power[filter.from..<filter.from + filter.weights.count], filter.weights), .ulpOfOne))
      }
    }
    // Without what stays the same all the time, which is the microphone and the room.
    for band in 0..<bands {
      var sum: Float = 0
      for frame in 0..<count { sum += out[frame * bands + band] }
      for frame in 0..<count { out[frame * bands + band] -= sum / Float(count) }
    }
    let print = try model.prediction(from: MLDictionaryFeatureProvider(dictionary: ["feats": input])).featureValue(for: "voice")!.multiArrayValue!
    let numbers = (0..<print.count).map { print[$0].floatValue }
    let long = vDSP.sumOfSquares(numbers).squareRoot()
    return vDSP.divide(numbers, long)
  }
}

/// The one who taught it their voice.
struct Owner {
  enum Who { case them, maybe, other }
  static let file = URL(fileURLWithPath: ProcessInfo.processInfo.environment["CHALKTALK_HOME"] ?? "\(NSHomeDirectory())/.chalktalk").appendingPathComponent("my-voice.json")
  // In the app it's among the resources, beside the folder that we are in.
  static let model = Bundle.main.executableURL!.resolvingSymlinksInPath().deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("Resources/voice.mlmodelc")

  let print: VoicePrint
  // One of whole sentences, and one each of the short words that matter most. In so little sound, the word itself
  // makes more difference than the voice, so it needs the same word to compare.
  let known: [[Float]]

  init(print: VoicePrint, known: [[Float]]) { (self.print, self.known) = (print, known) }

  /// Nil when nobody has taught it a voice.
  init?() throws {
    guard let saved = try? Data(contentsOf: Self.file) else { return nil }
    self.init(print: try VoicePrint(Self.model), known: try JSONDecoder().decode([[Float]].self, from: saved))
  }

  func save() throws {
    try JSONEncoder().encode(known).write(to: Self.file, options: .atomic)
    // It's nobody else's business.
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: Self.file.path)
  }

  /// How close this is to their voice: 1 is the same, and strangers are around 0.1.
  func close(_ sound: [Int16]) throws -> Float {
    let one = try print.of(sound)
    return known.map { vDSP.dot($0, one) }.max()!
  }

  /// Measured with 93 people, as if all of them sat at the same desk. Of a lone yes, no or stop, "them" gets 9 in 10 of
  /// their own and 2 in 100 of others'. "other" never got one of their own, and 7 in 10 of others'. From a second and a
  /// half on, there is more to go by, and "other" gets 9 in 10 of others'.
  func said(_ sound: some Collection<Int16>) -> Who {
    let voice = spoken(sound)
    guard voice.count >= 4000, let close = try? close(voice) else { return .maybe }
    let long = voice.count >= 24_000
    return close > (long ? 0.45 : 0.36) ? .them : close < (long ? 0.34 : 0.2) ? .other : .maybe
  }
}

/// Without the quiet before and after it.
func spoken(_ sound: some Collection<Int16>) -> [Int16] {
  let sound = Array(sound), step = 320
  let loud = stride(from: 0, to: sound.count - step + 1, by: step).map { at in vDSP.rootMeanSquare(sound[at..<at + step].map(Float.init)) }
  guard let most = loud.max(), let first = loud.firstIndex(where: { $0 > most * 0.08 }), let last = loud.lastIndex(where: { $0 > most * 0.08 }) else { return [] }
  return Array(sound[max(0, first - 5) * step..<min(sound.count, (last + 6) * step)])
}
