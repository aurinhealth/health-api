import SwiftUI

/// The drawn landscape of the 1.2 look: hills with trees under a low sun.
/// The same drawing as the concept's `panorama` (viewBox 390 × 267), in its
/// two daylight moods: mint in the morning (Today), sand in the afternoon
/// (Training). Dark mode has its own, dimmed colours. Decoration only.
struct Landscape: View {
    enum Tone { case mint, sand }

    var tone: Tone = .sand
    /// The part of the drawing's height that has to be seen; the rest is cut from the top.
    var band: ClosedRange<CGFloat> = 88...235
    /// Fades out at the foot into the card behind. Drawn here, not as a gradient over
    /// the picture: a rounded card rounded that gradient's lower corners too.
    var fades = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let dark = scheme == .dark
        let hex = Self.colors(tone, dark: dark)
        Canvas { context, size in
            // The hills reach below the frame.
            context.clip(to: Path(CGRect(origin: .zero, size: size)))
            var foot = context
            // Fills the frame without stretching, held at the bottom right, where the sun is.
            let scale = max(size.width / Self.width, size.height / (band.upperBound - band.lowerBound))
            context.translateBy(x: size.width - Self.width * scale, y: size.height - band.upperBound * scale)
            context.scaleBy(x: scale, y: scale)
            draw(&context, colors: hex.map { Color(uiColor: UIColor(hex: $0)) }, dark: dark)
            if fades {
                foot.blendMode = .destinationOut
                foot.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(
                    Gradient(colors: [.black.opacity(0), .black]),
                    startPoint: CGPoint(x: 0, y: size.height * 0.6), endPoint: CGPoint(x: 0, y: size.height)))
            }
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private func draw(_ context: inout GraphicsContext, colors: [Color], dark: Bool) {
        let sky = CGRect(x: -20, y: -400, width: Self.width + 40, height: 667)
        context.fill(Path(sky), with: .linearGradient(
            Gradient(stops: [.init(color: colors[0], location: 0), .init(color: colors[1], location: 0.46), .init(color: colors[2], location: 0.82)]),
            startPoint: .zero, endPoint: CGPoint(x: 0, y: 267)))

        let sun = tone == .sand ? CGPoint(x: 252, y: 135) : CGPoint(x: 292, y: 135)
        let glow = Color(uiColor: UIColor(hex: 0xFFF2BF))
        context.fill(Self.circle(sun, 104), with: .radialGradient(
            Gradient(colors: [glow.opacity(0.52), glow.opacity(0)]), center: sun, startRadius: 0, endRadius: 104))
        context.fill(Self.circle(sun, 36), with: .linearGradient(
            Gradient(colors: [Color(uiColor: UIColor(hex: 0xF8A248)), Color(uiColor: UIColor(hex: 0xFFF5C3))]),
            startPoint: CGPoint(x: sun.x, y: sun.y - 36), endPoint: CGPoint(x: sun.x, y: sun.y + 36)))

        let cloud = Color(uiColor: UIColor(hex: dark ? 0xA1AFC5 : 0xFFFDF4)).opacity(dark ? 0.27 : 0.58)
        for at in [CGPoint(x: 184, y: 90), CGPoint(x: 289, y: 118)] {
            context.fill(Self.cloud.offsetBy(dx: at.x, dy: at.y), with: .color(cloud))
        }
        for (index, hill) in Self.hills.enumerated() {
            context.fill(hill, with: .color(colors[index + 3].opacity(index == 0 ? 0.73 : 0.97)))
        }
        let mist = Color(uiColor: UIColor(hex: dark ? 0xB8D5F3 : 0xFFFFFF)).opacity(0.1)
        for path in Self.mist { context.fill(path, with: .color(mist)) }
        context.stroke(Self.birds, with: .color(Color(uiColor: UIColor(hex: 0x375949)).opacity(0.75)), lineWidth: 1.1)
    }

    /// Sky top, middle and bottom, then the five hills from the farthest.
    static func colors(_ tone: Tone, dark: Bool) -> [UInt32] {
        switch (tone, dark) {
        case (.mint, false): return [0xDFEFE7, 0xF7EDD1, 0xFFDC99, 0xB9CEBB, 0x96B7A4, 0x699988, 0x447E6C, 0x1D5548]
        case (.mint, true): return [0x162921, 0x214038, 0x577365, 0x405B4D, 0x314C43, 0x274438, 0x183A33, 0x102720]
        case (.sand, false): return [0xF5E8CE, 0xFFDFB4, 0xFAC58B, 0xDFB683, 0xC39367, 0x8A845E, 0x596E58, 0x38554C]
        case (.sand, true): return [0x3B3426, 0x554239, 0xB38B6B, 0x816445, 0x62533B, 0x433C33, 0x202D29, 0x162221]
        }
    }

    // MARK: The drawing, made once

    private static let width: CGFloat = 390

    /// The concept's own noise, so the hills come out the same every time.
    private static func rand(_ i: Double) -> Double {
        let v = sin(i * 74.73 + 8.54) * 4385.314
        return v - v.rounded(.down)
    }

    private static let hills: [Path] = (0..<5).map { hill(Double($0)) }

    private static func hill(_ j: Double) -> Path {
        var ridge = Path(), trees = Path()
        ridge.move(to: CGPoint(x: 0, y: 267))
        for x in stride(from: 0.0, through: 390, by: 2) {
            // In small steps: one long sum is too much for the type checker.
            let wide: Double = sin(x / 47 + j * 1.1) * 12
            let middle: Double = sin(x / 20 + j * 3) * 4
            let fine: Double = sin(x / 9 + j) * 1.8
            let left: Double = x < 160 ? (160 - x) * 0.092 : 0
            let right: Double = max(0, x - 285) * (0.27 + 0.04 * j)
            let base: Double = 162 + j * 15 + wide + middle + fine
            var y: Double = base + rand(x + j) * 2 + left - right
            if j == 4 { y += sin(x / 65) * 11 - 24 * max(0, 1 - x / 54) }
            ridge.addLine(to: CGPoint(x: x, y: y))
            if j >= 2, rand(x + j * 29) > 0.33 {
                let size: Double = 2 + rand(x * 2 + j) * 6
                addTree(&trees, x: x, y: y, height: size * (j - 1) * 0.92)
            }
        }
        ridge.addLine(to: CGPoint(x: 390, y: 267))
        ridge.closeSubpath()
        ridge.addPath(trees)
        return ridge
    }

    /// A fir of three steps standing on (x, y), drawn the same way round as the
    /// hill, so the two fill as one shape without holes at its foot.
    private static func addTree(_ path: inout Path, x: Double, y: Double, height h: Double) {
        let b = h * 0.19
        var at = CGPoint(x: x, y: y - h)
        path.move(to: at)
        let steps: [(Double, Double)] = [(-0.63, 0.54), (0.31, 0), (-0.56, 0.27), (0.42, 0), (-0.55, 0.23), (2, 0),
                                         (-0.55, -0.23), (0.42, 0), (-0.56, -0.27), (0.31, 0)]
        for (dx, dy) in steps {
            at.x -= dx * b
            at.y += dy * h
            path.addLine(to: at)
        }
        path.closeSubpath()
    }

    private static func circle(_ center: CGPoint, _ r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
    }

    private static func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }

    private static let cloud = Path { p in
        p.move(to: point(-91, 15))
        p.addQuadCurve(to: point(-55, 12), control: point(-67, 10))
        p.addQuadCurve(to: point(-25, 5), control: point(-44, 1))
        p.addQuadCurve(to: point(17, -11), control: point(-11, -18))
        p.addQuadCurve(to: point(37, 2), control: point(31, -8))
        p.addQuadCurve(to: point(69, 11), control: point(55, -2))
        p.addLine(to: point(109, 17))
        p.addQuadCurve(to: point(-91, 15), control: point(5, 21))
        p.closeSubpath()
    }

    private static let mist: [Path] = [
        Path { p in
            p.move(to: point(-65, 182))
            p.addQuadCurve(to: point(144, 180), control: point(66, 167))
            p.addQuadCurve(to: point(448, 160), control: point(222, 193))
            p.addLine(to: point(448, 176))
            p.addQuadCurve(to: point(-65, 186), control: point(222, 208))
            p.closeSubpath()
        },
        Path { p in
            p.move(to: point(-67, 206))
            p.addQuadCurve(to: point(198, 201), control: point(70, 185))
            p.addQuadCurve(to: point(457, 189), control: point(326, 217))
            p.addLine(to: point(457, 198))
            p.addQuadCurve(to: point(11, 210), control: point(270, 232))
            p.closeSubpath()
        }
    ]

    private static let birds = Path { p in
        for (x, y, s) in [(209.0, 128.0, 1.0), (224, 118, 0.85), (237, 126, 0.65)] {
            p.move(to: CGPoint(x: x, y: y))
            p.addQuadCurve(to: CGPoint(x: x + 6 * s, y: y + 2 * s), control: CGPoint(x: x + 4 * s, y: y - s))
            p.addQuadCurve(to: CGPoint(x: x + 12 * s, y: y - 2 * s), control: CGPoint(x: x + 8 * s, y: y - 2 * s))
        }
    }
}
