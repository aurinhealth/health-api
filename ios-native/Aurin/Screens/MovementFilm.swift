import ImageIO
import SwiftUI

/// The athlete of the warm-up and stretching (approved screens training-figure
/// and training-movements): pictures cut out of our own generated video, played
/// one after another at 60 a second. A repeated movement loops one whole real
/// movement; a stretch eases in for 3 s, then holds with quiet breathing.
struct MovementFilm: Equatable {
    /// The file in Resources/Movements and the id of the movement (src/stretching.js).
    let id: String
    let count: Int
    /// Where the picture lies on the 660 × 570 board, and its size in pixels.
    let at: CGPoint
    let size: CGSize
    var scale: CGFloat = 0.824
    /// Filmed on the right side: the left one is its mirror.
    var flipped = false
    /// A stretch: how many pictures a breath lets go.
    var breath: Int?
    /// Turns round halfway (arm circles).
    var turns = false
    /// A little to the left on the screen (the post beside her).
    var shift: CGFloat = 0

    static let board = CGSize(width: 660, height: 570)

    static let all: [MovementFilm] = [
        .init(id: "leg_swings", count: 132, at: CGPoint(x: 40.7, y: 18), size: CGSize(width: 712, height: 686), shift: -20),
        .init(id: "squat", count: 144, at: CGPoint(x: 161.1, y: 28.5), size: CGSize(width: 456, height: 648)),
        .init(id: "easy_walk", count: 78, at: CGPoint(x: 180.4, y: 7.9), size: CGSize(width: 408, height: 676)),
        .init(id: "reverse_lunge", count: 143, at: CGPoint(x: 170.1, y: 71.4), size: CGSize(width: 428, height: 604), flipped: true),
        .init(id: "arm_circles", count: 137, at: CGPoint(x: 165, y: 16), size: CGSize(width: 330, height: 548), scale: 1, turns: true),
        .init(id: "lat", count: 54, at: CGPoint(x: 161.9, y: -11.9), size: CGSize(width: 467, height: 698), flipped: true, breath: 6),
        .init(id: "cross_body", count: 44, at: CGPoint(x: 211.8, y: 17), size: CGSize(width: 339, height: 666), breath: 43),
        .init(id: "chest", count: 29, at: CGPoint(x: 235.7, y: 15.3), size: CGSize(width: 230, height: 669), breath: 28),
        .init(id: "hip_flexor", count: 48, at: CGPoint(x: 119.5, y: 170.2), size: CGSize(width: 520, height: 488), breath: 5, shift: -10),
        .init(id: "quad", count: 48, at: CGPoint(x: 175.1, y: 35.1), size: CGSize(width: 415, height: 648), breath: 5),
    ]

    static func of(_ id: String) -> MovementFilm? { all.first { $0.id == id } }

    /// The picture at a time of the movement, in milliseconds (negative while it runs backwards).
    func picture(at time: Double) -> Int {
        let i = Int((time * 0.06 + 0.25).rounded(.down))
        guard let breath else { return ((i % count) + count) % count }
        if i < 180 {
            let x = Double(max(0, i)) / 180
            return Int((Double(count - 1) * x * x * (3 - 2 * x)).rounded())
        }
        let wave = 0.5 - 0.5 * cos(Double(i - 180) / 270 * 2 * .pi)
        return Int((Double(count - 1) - Double(breath) * wave).rounded())
    }

    /// Without movement: a stretch in its hold, a repeated movement at its start.
    var still: Double { breath == nil ? 0 : 3000 }
}

/// The pictures of one film: the count, the length of each, then the WebP pictures.
struct MovementPack {
    private let data: Data
    private let ranges: [Range<Int>]
    var count: Int { ranges.count }

    init?(_ data: Data) {
        func number(_ at: Int) -> Int {
            var value = 0
            for i in 0..<4 {
                let byte = Int(data[data.startIndex + at + i])
                value |= byte << (8 * i)
            }
            return value
        }
        guard data.count >= 8, data.prefix(4).elementsEqual("AMV1".utf8) else { return nil }
        let count = number(4)
        guard count > 0, data.count >= 8 + 4 * count else { return nil }
        var start = 8 + 4 * count, ranges: [Range<Int>] = []
        for i in 0..<count {
            let end = start + number(8 + 4 * i)
            guard end <= data.count else { return nil }
            ranges.append(start..<end)
            start = end
        }
        self.data = data
        self.ranges = ranges
    }

    init?(film: String) {
        guard let url = Bundle.main.url(forResource: film, withExtension: "amv"),
              let data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return nil }
        self.init(data)
    }

    /// Decoded here and now, so the screen never waits for it.
    func image(_ index: Int) -> CGImage? {
        guard ranges.indices.contains(index) else { return nil }
        let range = ranges[index]
        let bytes = data.subdata(in: (data.startIndex + range.lowerBound)..<(data.startIndex + range.upperBound))
        guard let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
}

/// The film where it belongs on the stage, standing on its bottom edge.
struct MovementFigure: View {
    let film: MovementFilm
    let right: Bool
    var paused = false
    /// The second half of arm circles goes the other way.
    var backwards = false
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        GeometryReader { geo in
            let board = MovementFilm.board
            let scale = min(geo.size.width / board.width, geo.size.height / board.height) * 1.09
            let size = CGSize(width: film.size.width * film.scale * scale, height: film.size.height * film.scale * scale)
            let left: CGFloat = geo.size.width / 2 + (film.at.x - board.width / 2) * scale + film.shift
            let top: CGFloat = geo.size.height - (board.height - film.at.y) * scale
            MovementPlayer(film: film, paused: paused || calm, backwards: backwards)
                .frame(width: size.width, height: size.height)
                .position(x: left + size.width / 2, y: top + size.height / 2)
                .shadow(color: Color(light: 0x09322F, dark: 0x00120F, alpha: 0.16, darkAlpha: 0.7), radius: 7, x: 3, y: 8)
        }
        .scaleEffect(x: right != film.flipped ? -1 : 1)
        .accessibilityHidden(true)
    }
}

struct MovementPlayer: UIViewRepresentable {
    let film: MovementFilm
    let paused: Bool
    let backwards: Bool

    func makeUIView(context: Context) -> MovementPlayerView { MovementPlayerView() }
    func updateUIView(_ view: MovementPlayerView, context: Context) { view.show(film, paused: paused, backwards: backwards) }
    static func dismantleUIView(_ view: MovementPlayerView, coordinator: ()) { view.stop() }
}

/// Draws a film: a few pictures ahead are decoded off the main thread, the rest
/// stay packed (a whole film decoded would take some 200 MB).
final class MovementPlayerView: UIView {
    private struct Picture: @unchecked Sendable { let image: CGImage? }

    private var film: MovementFilm?
    private var pack: MovementPack?
    private var link: CADisplayLink?
    private var time = 0.0
    /// 1 forwards, −1 backwards; passes through 0, so the arms slow down and turn.
    private var speed = 1.0
    private var paused = false
    private var backwards = false
    private var ready: [Int: CGImage] = [:]
    private var asked: Set<Int> = []
    private var shown: Int?
    private let decoder = DispatchQueue(label: "movement.film", qos: .userInitiated)
    private static let ahead = 8

    func show(_ film: MovementFilm, paused: Bool, backwards: Bool) {
        self.paused = paused
        self.backwards = backwards && film.turns
        if film != self.film {
            self.film = film
            pack = MovementPack(film: film.id)
            time = paused ? film.still : 0
            speed = self.backwards ? -1 : 1
            ready = [:]
            asked = []
            shown = nil
            layer.contentsGravity = .resize
            // The first picture at once: no empty stage when the movement comes on.
            draw(film.picture(at: time), now: true)
        }
        if paused { link?.isPaused = true } else { start() }
    }

    private func start() {
        if link == nil {
            let link = CADisplayLink(target: MovementTick(self), selector: #selector(MovementTick.tick(_:)))
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 60, preferred: 60)
            link.add(to: .main, forMode: .common)
            self.link = link
        }
        link?.isPaused = false
    }

    func stop() {
        link?.invalidate()
        link = nil
    }

    fileprivate func step(_ seconds: Double) {
        guard let film, window != nil else { return }
        // A held-up screen goes on from where it was, it never jumps.
        let gap = min(50, seconds * 1000), target = backwards ? -1.0 : 1.0
        speed += max(-gap / 350, min(gap / 350, target - speed))
        time += gap * speed
        let now = film.picture(at: time)
        let coming = (0..<Self.ahead).map { film.picture(at: time + Double($0) * 1000 / 60 * (speed < 0 ? -1 : 1)) }
        let wanted = Set(coming)
        if ready.count > Self.ahead * 2 { ready = ready.filter { wanted.contains($0.key) } }
        for index in coming where ready[index] == nil && !asked.contains(index) { decode(index) }
        draw(now, now: false)
    }

    private func decode(_ index: Int) {
        guard let pack, let id = film?.id else { return }
        asked.insert(index)
        let packed = Packed(pack: pack)
        decoder.async { [weak self] in
            let picture = Picture(image: packed.pack.image(index))
            DispatchQueue.main.async {
                guard let self, self.film?.id == id else { return }
                self.asked.remove(index)
                self.ready[index] = picture.image
            }
        }
    }
    private struct Packed: @unchecked Sendable { let pack: MovementPack }

    private func draw(_ index: Int, now: Bool) {
        guard index != shown else { return }
        guard let image = ready[index] ?? (now ? pack?.image(index) : nil) else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer.contents = image
        CATransaction.commit()
        shown = index
    }
}

/// The display link holds its target: this one lets the view go.
@MainActor private final class MovementTick: NSObject {
    private weak var view: MovementPlayerView?
    init(_ view: MovementPlayerView) { self.view = view }

    @objc func tick(_ link: CADisplayLink) {
        guard let view else { return link.invalidate() }
        view.step(link.duration > 0 ? max(link.duration, link.targetTimestamp - link.timestamp) : 1.0 / 60)
    }
}
