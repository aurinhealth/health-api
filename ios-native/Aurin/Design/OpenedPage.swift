import SwiftUI

/// The frame of the opened pages approved on 23 December 2026 (Steps first):
/// the serif title with a line under it, a soft light of two colours behind
/// the top and white cards below.
struct OpenedPage<Content: View>: View {
    let title: String
    /// The line under the title ("Today, Thu, Oct 8").
    let line: String
    let tint: OpenedTint
    let coach: CoachEntry
    /// What a tap on the line opens (Cycle: the month calendar).
    var openLine: (() -> Void)? = nil
    @ViewBuilder var content: Content
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        PageScroll {
            VStack(spacing: 0) {
                BackSlot { dismiss() }
                OpenedPageBody(line: line, openLine: openLine) { content }
            }
            .frame(maxWidth: .infinity)
            .padding(.horizontal, PageGrid.margin)
            .padding(.bottom, 100)
            .background(alignment: .top) { OpenedLight(tint: tint) }
        }
        .background(Palette.background.ignoresSafeArea())
        .floatingBack(title: title, pinTitle: true, serifTitle: true, coach: coach) { dismiss() }
        .navBarVisibility(.hidden)
    }
}

/// The page under its title, without the scroll view, so tests can render it whole.
struct OpenedPageBody<Content: View>: View {
    let line: String
    var openLine: (() -> Void)? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) {
            if let openLine {
                Button(action: openLine) {
                    HStack(spacing: 5) {
                        lineText
                        Image(systemName: "chevron.down").scaledFont(11, weight: .semibold).foregroundStyle(Palette.muted)
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // The taller target stays as close to the title as the plain line.
                .padding(.vertical, -10)
            } else {
                lineText
            }
            content
        }
        // A wide window (iPhone Duo open) keeps the page its phone width in the middle.
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity)
    }

    private var lineText: some View {
        Text(verbatim: line).scaledFont(15).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
    }
}

/// The two colours of the light behind the top of an opened page.
struct OpenedTint {
    let right: Color
    let left: Color

    static let cycle = OpenedTint(right: Color(light: 0x5AA8F0, dark: 0x5AA8F0), left: Palette.Cycle.violet)
    static let patterns = OpenedTint(right: Color(light: 0xF0A95A, dark: 0xF0A95A), left: Color(light: 0x3FB6A0, dark: 0x3FB6A0))
    static let training = OpenedTint(right: Color(light: 0xF0A95A, dark: 0xF0A95A), left: Color(light: 0xF0A95A, dark: 0xF0A95A))
    static let steps = OpenedTint(right: Color(light: 0x3FB6A0, dark: 0x3FB6A0), left: Color(light: 0x7CC46A, dark: 0x7CC46A))
}

struct OpenedLight: View {
    let tint: OpenedTint
    private let height: CGFloat = 460

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack {
                glow(tint.right, center: UnitPoint(x: 0.85, y: 0.22), radii: CGSize(width: w * 0.75, height: height * 0.60))
                glow(tint.left, center: UnitPoint(x: 0.12, y: 0.48), radii: CGSize(width: w * 0.80, height: height * 0.62))
            }
            .frame(width: w, height: height)
            .mask(LinearGradient(stops: [.init(color: .black, location: 0.6), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom))
        }
        .frame(height: height)
        // The light starts at the top of the screen, above the page's first line.
        .offset(y: -110)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func glow(_ color: Color, center: UnitPoint, radii: CGSize) -> some View {
        Canvas { context, size in
            context.translateBy(x: size.width * center.x, y: size.height * center.y)
            context.scaleBy(x: radii.width / 100, y: radii.height / 100)
            context.fill(Path(ellipseIn: CGRect(x: -100, y: -100, width: 200, height: 200)),
                         with: .radialGradient(Gradient(colors: [color.opacity(0.24), color.opacity(0)]), center: .zero, startRadius: 0, endRadius: 100))
        }
    }
}

/// "Day, Week, Month, Year": the chosen one on a raised capsule.
struct OpenedSegments: View {
    let titles: [String]
    @Binding var selected: Int

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(titles.enumerated()), id: \.offset) { i, title in
                let on = i == selected
                Button { withMotion(.easeOut(duration: 0.2)) { selected = i } } label: {
                    Text(verbatim: title)
                        .scaledFont(14, weight: .semibold, cap: .denseCap)
                        .foregroundStyle(on ? Palette.ink : Palette.secondary)
                        .lineLimit(1).minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background {
                            if on { Capsule().fill(Palette.openedCapsule).shadow(color: .black.opacity(0.10), radius: 3.5, y: 2) }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Palette.ink.opacity(0.06), in: Capsule())
    }
}

extension Palette {
    /// A raised capsule on an opened page (the chosen range).
    static let openedCapsule = Color(light: 0xFFFFFF, dark: 0x2C3431)
}

extension EnvironmentValues {
    /// Off in the snapshot tests: the pictures stand as after their opening.
    @Entry var openedPageMoves = true
}

/// A white card of an opened page; its rows stand close together with thin lines between.
struct OpenedCard<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 24)
            .shadow(color: .black.opacity(0.05), radius: 9, y: 5)
    }
}

struct OpenedCardTitle: View {
    let text: String

    var body: some View {
        Text(verbatim: text).scaledFont(15, weight: .semibold).foregroundStyle(Palette.muted).accessibilityAddTraits(.isHeader)
    }
}

struct OpenedLine: View {
    var body: some View { Rectangle().fill(Palette.hairline).frame(height: 1) }
}
