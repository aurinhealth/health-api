import SwiftUI

/// The dusk landscape of the iPhone's Strain card over the whole display
/// (Today, Strain and a rest day by 1.2, approved 2026-12-31): the hills with
/// their horizon at `horizon`, the sun behind the ridge, dark green under them.
/// Measures are in points of the 208 pt wide watch, scaled to this one. Black on Always-On.
struct WatchLand: View {
    var horizon: CGFloat = 108
    /// The sun's middle and radius; nil while there is no number to rise for.
    var sun: (x: CGFloat, y: CGFloat, r: CGFloat)?
    @Environment(\.isLuminanceReduced) private var luminanceReduced
    private var dimmed: Bool { luminanceReduced || WatchDemo.dimmed }

    /// The picture is 1200 x 957 with the horizon 752 from its top, a touch wider than the watch.
    private static let scale: CGFloat = 208.0 / 1200 * 1.08
    private static let ridge: [(CGFloat, CGFloat)] = [
        (0, 795), (60, 815), (180, 812), (280, 780), (390, 780), (440, 756), (480, 748), (520, 748), (580, 722), (650, 703), (700, 705),
        (780, 730), (880, 758), (940, 750), (1040, 725), (1120, 728), (1200, 703), (1200, 957), (0, 957)]

    var body: some View {
        if dimmed {
            Color.black.ignoresSafeArea()
        } else {
            Canvas { context, size in
                let unit = size.width / 208
                context.scaleBy(x: unit, y: unit)
                let height = size.height / unit
                context.fill(Path(CGRect(x: 0, y: 0, width: 208, height: height)), with: .color(Color(hex: 0x1B302D)))
                let top = horizon - 752 * Self.scale
                let frame = CGRect(x: -8, y: top, width: 1200 * Self.scale, height: 957 * Self.scale)
                let picture = context.resolve(Image("WatchLand"))
                context.draw(picture, in: frame)
                if let sun {
                    let middle = CGPoint(x: sun.x, y: sun.y)
                    let glow = Color(hex: 0xFFD893)
                    context.fill(Self.disc(middle, sun.r * 3.1),
                                 with: .radialGradient(Gradient(colors: [glow.opacity(0.62), glow.opacity(0)]), center: middle, startRadius: 0, endRadius: sun.r * 3.1))
                    context.fill(Self.disc(middle, sun.r),
                                 with: .linearGradient(Gradient(colors: [Color(hex: 0xFFE9B0), Color(hex: 0xF6A553)]),
                                                       startPoint: CGPoint(x: sun.x, y: sun.y - sun.r), endPoint: CGPoint(x: sun.x, y: sun.y + sun.r)))
                    // The hills again over it: the sun stands behind the ridge.
                    var hills = context
                    hills.clip(to: Path { p in
                        p.addLines(Self.ridge.map { CGPoint(x: $0.0 * Self.scale - 8, y: $0.1 * Self.scale + top) })
                        p.closeSubpath()
                    })
                    hills.draw(picture, in: frame)
                }
                let night = Color(hex: 0x0E241F)
                context.fill(Path(CGRect(x: 0, y: horizon + 4, width: 208, height: height - horizon - 4)),
                             with: .linearGradient(Gradient(stops: [.init(color: Color(hex: 0x112B25).opacity(0), location: 0), .init(color: night, location: 0.5),
                                                                    .init(color: Color(hex: 0x091714), location: 1)]),
                                                   startPoint: CGPoint(x: 0, y: horizon + 4), endPoint: CGPoint(x: 0, y: height)))
            }
            .ignoresSafeArea()
            .accessibilityHidden(true)
        }
    }

    private static func disc(_ middle: CGPoint, _ radius: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: middle.x - radius, y: middle.y - radius, width: radius * 2, height: radius * 2))
    }
}

extension View {
    /// A drawn background behind a page of the crown and a page opened from it.
    func watchBackground<B: View>(@ViewBuilder _ background: () -> B) -> some View {
        let view = background()
        return containerBackground(for: .navigation) { view }.containerBackground(for: .tabView) { view }
    }
}

extension W {
    /// Today's words over the landscape, a step under white and brighter than on black.
    static let onLand = Color(hex: 0xF4F1EA)
    static let onLandMuted = Color(hex: 0xC3CFCA)
    /// A part under the usual range: the amber of the iPhone's card, lighter over the hills.
    static let below = Color(hex: 0xFFC98C)
    /// The dials' fills: the night, the day's strain.
    static let sleepFill = Color(hex: 0xB9B2FF)
    static let strainFill = Color(hex: 0xFF9D4D)
    /// The usual range or the target over the landscape.
    static let bandLight = Color(hex: 0x5FC3A0)
}
