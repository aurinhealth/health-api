import SwiftUI

/// A path in the scene's points.
struct GoalPath {
    private(set) var path = Path()

    mutating func move(_ x: Double, _ y: Double) { path.move(to: CGPoint(x: x, y: y)) }
    mutating func line(_ x: Double, _ y: Double) { path.addLine(to: CGPoint(x: x, y: y)) }
    mutating func quad(_ cx: Double, _ cy: Double, _ x: Double, _ y: Double) {
        path.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy))
    }
    mutating func curve(_ ax: Double, _ ay: Double, _ bx: Double, _ by: Double, _ x: Double, _ y: Double) {
        path.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: ax, y: ay), control2: CGPoint(x: bx, y: by))
    }
    mutating func close() { path.closeSubpath() }

    mutating func rect(_ x: Double, _ y: Double, _ w: Double, _ h: Double) {
        path.addRect(CGRect(x: x, y: y, width: w, height: h))
    }
    mutating func roundRect(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ r: Double) {
        path.addRoundedRect(in: CGRect(x: x, y: y, width: w, height: h), cornerSize: CGSize(width: r, height: r), style: .circular)
    }

    /// Its own closed part, turned by `turn` around its centre.
    mutating func ellipse(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ turn: Double) {
        let rx = abs(rx), ry = abs(ry)
        if path.isEmpty, turn == 0 {
            // The cheapest shape there is to draw, and the scenes are mostly these.
            path = Path(ellipseIn: CGRect(x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry))
            return
        }
        // Always clockwise: a ribbon's round ends must fill together with its body.
        let c = cos(turn), s = sin(turn), k = 0.5522847498
        func at(_ u: Double, _ v: Double) -> (Double, Double) { (x + u * rx * c - v * ry * s, y + u * rx * s + v * ry * c) }
        let start = at(1, 0)
        move(start.0, start.1)
        for (u, v) in [(1.0, 0.0), (0, 1), (-1, 0), (0, -1)] {
            let a = at(u - k * v, v + k * u), b = at(k * u - v, u + k * v), end = at(-v, u)
            curve(a.0, a.1, b.0, b.1, end.0, end.1)
        }
        close()
    }
}

/// Draws a scene into a SwiftUI Canvas.
final class GoalPen {
    private var context: GraphicsContext
    private var saved: [GraphicsContext] = []
    private let blooms: GoalBlooms?
    private var resolved: [Int: GraphicsContext.ResolvedImage] = [:]

    init(_ context: GraphicsContext, blooms: GoalBlooms? = nil) {
        self.context = context
        self.blooms = blooms
    }

    var alpha: Double {
        get { context.opacity }
        set { context.opacity = newValue }
    }

    func save() { saved.append(context) }
    func restore() { if let last = saved.popLast() { context = last } }
    func translate(_ x: Double, _ y: Double) { context.translateBy(x: x, y: y) }
    func rotate(_ angle: Double) { context.rotate(by: .radians(angle)) }
    /// Never quite zero: a flat transform cannot be drawn with.
    func scale(_ x: Double, _ y: Double) { context.scaleBy(x: abs(x) < 1e-4 ? 1e-4 : x, y: abs(y) < 1e-4 ? 1e-4 : y) }
    func clip(_ path: GoalPath) { context.clip(to: path.path) }

    func fill(_ path: GoalPath, _ ink: GoalInk) { context.fill(path.path, with: Self.shading(ink)) }

    func stroke(_ path: GoalPath, _ color: Tint, _ width: Double) {
        context.stroke(path.path, with: .color(Color(tint: color)), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }

    /// Only the first part of a line `length` long.
    func stroke(_ path: GoalPath, _ color: Tint, _ width: Double, drawn: Double, of length: Double) {
        context.stroke(path.path, with: .color(Color(tint: color)),
                       style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round, dash: [CGFloat(drawn * length), CGFloat(length + 10)]))
    }

    /// Everything inside is flattened first and then drawn `a` times as opaque.
    func group(_ a: Double, _ draw: () -> Void) {
        guard a > 0 else { return }
        let outer = context
        var target = context
        target.opacity *= a
        target.drawLayer { layer in
            context = layer
            draw()
        }
        context = outer
    }

    /// A flower head around 0, 0 in a 200 × 200 box.
    func bloom(type: Int, hue: Int, soft: Bool, night: Bool) {
        if night { sprite(GoalBlooms.glow(hue)) }
        sprite(GoalBlooms.head(type, hue, soft: soft))
    }

    private func sprite(_ index: Int) {
        guard let blooms else { return }
        let image = resolved[index] ?? context.resolve(Image(decorative: blooms.images[index], scale: 1))
        resolved[index] = image
        context.draw(image, in: CGRect(x: -100, y: -100, width: 200, height: 200))
    }

    private static func shading(_ ink: GoalInk) -> GraphicsContext.Shading {
        switch ink {
        case .flat(let color):
            return .color(Color(tint: color))
        case .linear(let colors, let x0, let y0, let x1, let y1):
            return .linearGradient(Gradient(colors: colors.map(Color.init(tint:))), startPoint: CGPoint(x: x0, y: y0), endPoint: CGPoint(x: x1, y: y1))
        case .radial(let colors, let x, let y, let r):
            return .radialGradient(Gradient(colors: colors.map(Color.init(tint:))), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: r)
        }
    }
}

extension Color {
    init(tint: Tint) {
        func part(_ shift: UInt32) -> Double { Double((tint >> shift) & 255) / 255 }
        self.init(.sRGB, red: part(24), green: part(16), blue: part(8), opacity: part(0))
    }
}

/// The meadow's flower heads, drawn once into goal-blooms.webp: a hundred of
/// them, petal by petal, would be too much to draw 60 times a second.
/// Eight colours across; four kinds sharp (200 px), four soft and the night glow (100 px).
struct GoalBlooms: @unchecked Sendable {
    let images: [CGImage]

    static func head(_ type: Int, _ hue: Int, soft: Bool) -> Int { (soft ? 32 : 0) + type * 8 + hue }
    static func glow(_ hue: Int) -> Int { 64 + hue }

    /// Read and unpacked; call it off the main thread.
    static func load() -> GoalBlooms? {
        #if os(watchOS)
        // The watch's own copy, at half the size (AurinWatch/Pictures).
        let unpacked = W.picture("goal-blooms")
        #else
        guard let url = Bundle.main.url(forResource: "goal-blooms", withExtension: "webp"),
              let file = UIImage(contentsOfFile: url.path) else { return nil }
        let unpacked = file.preparingForDisplay()
        #endif
        guard let sheet = unpacked?.cgImage else { return nil }
        let unit = sheet.width / 8
        let images = (0..<72).compactMap { i -> CGImage? in
            let sharp = i < 32, side = sharp ? unit : unit / 2
            let top = sharp ? (i / 8) * unit : 4 * unit + (i / 8 - 4) * side
            return sheet.cropping(to: CGRect(x: (i % 8) * side, y: top, width: side, height: side))
        }
        return images.count == 72 ? GoalBlooms(images: images) : nil
    }
}
