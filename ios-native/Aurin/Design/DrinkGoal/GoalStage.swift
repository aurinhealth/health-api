import Foundation

// The celebration of the water goal: the drink figure takes over the whole
// screen and returns to its card (approved 22 Dec 2026, `drink-goal` in
// aurin-domov design/schvalene.md). The scenes are drawn in the points of the
// approved mockup (393 × 852) and are a pure function of time: nothing is kept
// between two frames. They know nothing about SwiftUI (GoalPen does the drawing),
// so the same code can be drawn outside the app and compared with the mockup.

/// A colour as 0xRRGGBBAA.
typealias Tint = UInt32

enum GoalInk {
    case flat(Tint)
    /// Evenly spaced colours from one point to another.
    case linear([Tint], x0: Double, y0: Double, x1: Double, y1: Double)
    /// Evenly spaced colours from the centre to the radius.
    case radial([Tint], x: Double, y: Double, r: Double)

    static func down(_ y0: Double, _ y1: Double, _ colors: Tint...) -> GoalInk {
        .linear(colors, x0: 0, y0: y0, x1: 0, y1: y1)
    }
}

struct GoalPoint { var x: Double, y: Double }

/// Where the scene stands: the screen in the mockup's points.
struct GoalStage {
    static let width = 393.0
    static let height = 852.0

    var dark = false
    /// The drink figure (or the bar of "just a line") it starts from and returns to.
    var home = GoalBox(x: 34, y: 640, w: 73, h: 73)
    /// How much of the goal was drunk before.
    var from = 0.9
    /// The cards on the screen: rain lands on them and vines follow them.
    var boxes: [GoalBox] = []
    /// How far the screen reaches past the mockup's sides (a wider display than an ordinary iPhone).
    var bleed = 0.0

    var left: Double { -bleed }
    var right: Double { Self.width + bleed }
    /// 0…1 across the whole screen.
    func across(_ u: Double) -> Double { u * (Self.width + 2 * bleed) - bleed }
    /// A mark drawn at a side of the mockup, at the same distance from the screen's side.
    func side(_ x: Double) -> Double { x < Self.width / 2 ? x - bleed : x + bleed }
}

struct GoalBox: Equatable {
    var x: Double, y: Double, w: Double, h: Double
    var midX: Double { x + w / 2 }
    var midY: Double { y + h / 2 }
}

// MARK: - Time

let tau = 2 * Double.pi

func clip01(_ x: Double) -> Double { max(0, min(1, x)) }
func mix(_ a: Double, _ b: Double, _ u: Double) -> Double { a + (b - a) * u }
/// 0 before `a`, 1 after `b`, smooth between.
func ramp(_ a: Double, _ b: Double, _ t: Double) -> Double {
    let u = clip01((t - a) / (b - a))
    return u * u * (3 - 2 * u)
}
/// Up from `a` to `b` and down again to `c`.
func pulse(_ t: Double, _ a: Double, _ b: Double, _ c: Double) -> Double { ramp(a, b, t) * (1 - ramp(b, c, t)) }
func bell(_ x: Double) -> Double { exp(-x * x) }
/// Smooth between keyframes (time, value).
func series(_ t: Double, _ keys: [(Double, Double)]) -> Double {
    for j in 1..<keys.count where t <= keys[j].0 {
        return mix(keys[j - 1].1, keys[j].1, ramp(keys[j - 1].0, keys[j].0, t))
    }
    return keys[keys.count - 1].1
}

/// The mockup's random numbers, the same on every run.
struct GoalSeed {
    var state: UInt32
    mutating func next() -> Double {
        state = state &* 1_664_525 &+ 1_013_904_223
        return Double(state) / 4_294_967_296
    }

    static func rows(_ seed: UInt32, _ rows: Int, _ columns: Int) -> [[Double]] {
        var random = GoalSeed(state: seed)
        return (0..<rows).map { _ in (0..<columns).map { _ in random.next() } }
    }

    static let particles = rows(4850, 104, 9)
}

// MARK: - Paths

extension GoalPath {
    static func make(_ build: (inout GoalPath) -> Void) -> GoalPath {
        var p = GoalPath()
        build(&p)
        return p
    }

    static func circle(_ x: Double, _ y: Double, _ r: Double) -> GoalPath { oval(x, y, r, r) }

    static func oval(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ turn: Double = 0) -> GoalPath {
        make { $0.ellipse(x, y, rx, ry, turn) }
    }

    /// A path in SVG's words (M L H V Q C Z, capitals or relative).
    init(svg text: String) {
        self.init()
        var numbers: [Double] = [], command: Character = "M", at = GoalPoint(x: 0, y: 0), start = at
        let need: [Character: Int] = ["M": 2, "L": 2, "H": 1, "V": 1, "Q": 4, "C": 6]
        var word = ""
        func flush() {
            if let n = Double(word) { numbers.append(n) }
            word = ""
        }
        func run(_ path: inout GoalPath) {
            guard let count = need[Character(command.uppercased())], numbers.count == count else { return }
            let base = command.isLowercase ? at : GoalPoint(x: 0, y: 0)
            let n = numbers
            numbers = []
            switch command.uppercased() {
            case "M":
                at = GoalPoint(x: base.x + n[0], y: base.y + n[1])
                start = at
                path.move(at.x, at.y)
                command = command.isLowercase ? "l" : "L"
            case "L":
                at = GoalPoint(x: base.x + n[0], y: base.y + n[1])
                path.line(at.x, at.y)
            case "H":
                at.x = base.x + n[0]
                path.line(at.x, at.y)
            case "V":
                at.y = base.y + n[0]
                path.line(at.x, at.y)
            case "Q":
                at = GoalPoint(x: base.x + n[2], y: base.y + n[3])
                path.quad(base.x + n[0], base.y + n[1], at.x, at.y)
            default:
                at = GoalPoint(x: base.x + n[4], y: base.y + n[5])
                path.curve(base.x + n[0], base.y + n[1], base.x + n[2], base.y + n[3], at.x, at.y)
            }
        }
        for c in text {
            if c.isLetter {
                flush()
                run(&self)
                numbers = []
                command = c
                if c == "Z" || c == "z" {
                    close()
                    at = start
                }
            } else if c == "-" {
                flush()
                run(&self)
                word = "-"
            } else if c == " " || c == "," {
                flush()
                run(&self)
            } else if c == ".", word.contains(".") {
                flush()
                run(&self)
                word = "."
            } else {
                word.append(c)
            }
        }
        flush()
        run(&self)
    }

    /// A ribbon along points of changing width, with round ends.
    static func ribbon(_ points: [(x: Double, y: Double, r: Double)], pad: Double = 0, dx: Double = 0, dy: Double = 0) -> GoalPath {
        guard points.count > 1 else { return GoalPath() }
        var left: [GoalPoint] = [], right: [GoalPoint] = []
        left.reserveCapacity(points.count)
        right.reserveCapacity(points.count)
        for i in points.indices {
            let a = points[max(0, i - 1)], b = points[min(points.count - 1, i + 1)], p = points[i]
            let ex = b.x - a.x, ey = b.y - a.y, d = max(1e-6, (ex * ex + ey * ey).squareRoot()), r = p.r + pad
            left.append(GoalPoint(x: p.x + dx + ey / d * r, y: p.y + dy - ex / d * r))
            right.append(GoalPoint(x: p.x + dx - ey / d * r, y: p.y + dy + ex / d * r))
        }
        return make { path in
            path.move(left[0].x, left[0].y)
            for p in left.dropFirst() { path.line(p.x, p.y) }
            for p in right.reversed() { path.line(p.x, p.y) }
            path.close()
            for end in [points[0], points[points.count - 1]] {
                path.ellipse(end.x + dx, end.y + dy, end.r + pad, end.r + pad, 0)
            }
        }
    }
}

// MARK: - Drawing helpers, as in the mockup

extension GoalPen {
    func local(_ x: Double, _ y: Double, _ k: Double, _ angle: Double = 0, ky: Double? = nil, _ draw: () -> Void) {
        save()
        translate(x, y)
        rotate(angle)
        scale(k, ky ?? k)
        draw()
        restore()
    }

    /// Everything inside is `a` times as opaque.
    func veil(_ a: Double, _ draw: () -> Void) {
        guard a > 0 else { return }
        save()
        alpha *= a
        draw()
        restore()
    }

    func oval(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ color: Tint, _ turn: Double = 0) {
        fill(.oval(x, y, rx, ry, turn), .flat(color))
    }

    /// An oval with an outline.
    func oval(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ color: Tint, line: Tint, _ width: Double) {
        let p = GoalPath.oval(x, y, rx, ry)
        fill(p, .flat(color))
        stroke(p, line, width)
    }

    func draw(_ path: GoalPath, _ color: Tint?, line: Tint? = nil, _ width: Double = 2.35) {
        if let color { fill(path, .flat(color)) }
        if let line { stroke(path, line, width) }
    }

    /// A soft light that ends at the radius.
    func glow(_ x: Double, _ y: Double, _ r: Double, _ color: Tint) {
        fill(.make { $0.rect(x - r, y - r, 2 * r, 2 * r) }, .radial([color, color & 0xffff_ff00], x: x, y: y, r: r))
    }

    /// The whole screen in colours from the top down.
    func field(_ stage: GoalStage, _ colors: [Tint]) {
        fill(.make { $0.rect(stage.left, 0, stage.right - stage.left, GoalStage.height) },
             .linear(colors, x0: 0, y0: 0, x1: 0, y1: GoalStage.height))
    }

    func bubbles(_ stage: GoalStage, _ t: Double, _ count: Int, _ color: Tint, rate: Double = 120, top: Double = 0) {
        let h = GoalStage.height, ink = color & 0xffff_ff00
        for q in GoalSeed.particles.prefix(count) {
            let y = h - (q[1] * h + t * rate * (0.6 + q[2])).truncatingRemainder(dividingBy: h)
            let x = stage.across(q[0]) + 10 * sin(t * 4 + q[3] * 30), size = 1 + 9 * q[2] * q[2]
            if y < top { continue }
            oval(x, y, size, size, ink | 0x20, line: ink | 0x88, 1)
            oval(x - size * 0.33, y - size * 0.42, size * 0.26, size * 0.16, ink | 0xcd, -0.65)
        }
    }

    /// Eyes, cheeks and a smile around (55, h) of the figure's 110 × 110 box.
    func face(_ h: Double, blink: Double = 0, look: Double = 0) {
        local(55, h, 1) {
            for s in [-1.0, 1] {
                oval(18 * s, 7, 4.3, 2.4, 0xff8f_a6ff)
                local(11 * s, 0, 1, ky: 1 - 0.93 * blink) {
                    oval(0, 0, 5.6, 5.6, 0xffff_ffff)
                    oval(look, 0, 3.5, 3.5, 0x1418_1cff)
                    oval(look - 1, -1, 1.15, 1.15, 0xffff_ffff)
                }
            }
            stroke(GoalArt.smile, 0x1418_1cff, 2.35)
        }
    }

    /// The full figure in its 110 × 110 box.
    func figure(_ body: GoalArt.Body, blink: Double = 0, look: Double = 0) {
        fill(body.path, .down(body.top, body.bottom, 0x74be_ecff, 0x2f86_c4ff))
        save()
        clip(body.path)
        local(36, 42, 1, -0.489) { oval(0, body.shine, 10, 4, 0xffff_ff85) }
        restore()
        stroke(body.path, body.line, 2.35)
        if let h = body.face { face(h, blink: blink, look: look) }
    }
}

/// The figures of the approved celebration, in a 110 × 110 box.
enum GoalArt {
    static let ink: Tint = 0x183c_59ff
    static let plum: Tint = 0x6548_c9ff

    struct Body {
        let path: GoalPath
        let top: Double, bottom: Double
        var line = GoalArt.ink
        /// How high the face is; the aquarium has none.
        var face: Double?
        var shine = 0.0
    }

    static let smile = GoalPath(svg: "M-4 7Q0 15 4 7")
    static let octopus = Body(path: GoalPath(svg: "M19 58C19 20 91 20 91 58C91 71 80 76 55 76C30 76 19 71 19 58Z"), top: 29, bottom: 76, line: plum, face: 54)
    static let drop = Body(path: GoalPath(svg: "M55 8C44 26 24 46 24 68C24 85.1 37.9 99 55 99C72.1 99 86 85.1 86 68C86 46 66 26 55 8Z"), top: 8, bottom: 99, face: 66)
    static let bottle = Body(path: GoalPath(svg: "M44 16H66V27Q81 32 81 49V91Q81 99 72 99H38Q29 99 29 91V49Q29 32 44 27Z"), top: 16, bottom: 99, face: 76)
    static let aquarium = Body(path: GoalPath(svg: "M22 27H88C125 82 85 100 55 100C25 100-15 82 22 27Z"), top: 24, bottom: 100)
    static let pot = Body(path: GoalPath(svg: "M27 60H83L76 99H34Z"), top: 60, bottom: 99, face: 76, shine: 23)
    static let torso = GoalPath(svg: "M12 64C12 42 32 31 54 31C70 31 82 40 87 54C90 62 88 72 82 80C74 90 60 95 46 95C26 95 12 82 12 64Z")
    static let flukes = GoalPath(svg: "M80 56C88 53 93 46 95 37C90 31 85 23 77 21C84 19 92 22 97 29C100 23 104 20 109 21C108 30 104 38 100 42C99 52 94 62 86 68Z")
    static let fin = GoalPath(svg: "M46 77C53 75 61 80 62 91C54 91 48 86 46 77Z")
}
