import SwiftUI
import UIKit

/// The rounded paper card every widget sits on.
struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
            .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
            .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
    }
}

extension View {
    /// A card's fill (Petr, 2026-10-25): solid, so its numbers read well, but lit
    /// like the glass of the bars: lighter at the top, with a light top edge.
    func cardSurface(cornerRadius: CGFloat = 22) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        return background(LinearGradient(colors: [Palette.cardLift, Palette.card], startPoint: .top, endPoint: .center), in: shape)
            .overlay(
                // A thin outline all round (palette A: the white light cards
                // and the charcoal dark ones stand off the screen), under the lit top edge.
                shape.strokeBorder(Palette.hairline, lineWidth: 1)
                    .overlay(shape.strokeBorder(LinearGradient(colors: [Palette.cardEdge, Palette.cardEdge.opacity(0)], startPoint: .top, endPoint: .center), lineWidth: 1))
                    .allowsHitTesting(false)
            )
    }

    /// A sheet over the app: the system's glass on iOS 26, the sheet colour
    /// (or the sheet's own colour) before it.
    @ViewBuilder func glassSheetBackground(_ fallback: Color = Palette.sheet) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            self
        } else {
            presentationBackground(fallback)
        }
        #else
        presentationBackground(fallback)
        #endif
    }
}

/// Widget header: a coloured dot and the widget name.
struct WidgetHeader: View {
    let title: String
    let color: Color
    var appleHealth = false
    var trailing: String? = nil

    var body: some View {
        HStack(spacing: 7) {
            Circle().fill(color).frame(width: 8, height: 8)
            // The title gives way last: "Resting heart rate" and "Wrist temperature" were cut beside a note.
            Text(title).font(Typo.bodyStrong).foregroundStyle(Palette.secondary).lineLimit(1).minimumScaleFactor(0.8)
                .layoutPriority(1)
            if appleHealth { HealthKitTag() }
            Spacer(minLength: 4)
            if let trailing {
                Text(trailing).font(Typo.caption).foregroundStyle(Palette.faint).lineLimit(1)
            }
        }
    }
}

struct HealthKitTag: View {
    var body: some View {
        Text("HK")
            .scaledFont(11, weight: .bold)
            .tracking(0.7)
            .foregroundStyle(Color(light: 0xC2410C, dark: 0xF6A06B))
            .padding(.horizontal, 5)
            .padding(.vertical, 2)
            .background(Color(light: 0xFDE8DC, dark: 0x3A2214), in: RoundedRectangle(cornerRadius: 5))
            .accessibilityLabel("Apple Health")
    }
}

/// Small rounded status label next to a number ("v obvyklém rozmezí", "cíl 12–14").
struct Pill: View {
    let text: String
    var foreground: Color = Palette.green
    var background: Color = Palette.greenSoft

    var body: some View {
        Text(text)
            .font(.footnote.weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.8)
            .foregroundStyle(foreground)
            .padding(.horizontal, 10)
            .frame(height: 26)
            .background(background, in: Capsule())
    }
}

/// Thin progress bar used for macros and goals.
struct ProgressLine: View {
    let fraction: Double
    var color: Color = Palette.amberBar
    var height: CGFloat = 4

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.track)
                Capsule().fill(color).frame(width: geo.size.width * min(max(fraction, 0), 1))
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// A slim track with the athlete's usual range (or today's goal) as a lighter
/// band and a dot at the value: Dnes, the Zdraví tiles and the details. The
/// band takes the middle third, so values well outside it still fit. With
/// `edges` the band's two values stand under its ends ("55" and "61").
struct RangeBar: View {
    let value: Double
    let low: Double
    let high: Double
    var color: Color = Palette.green
    var height: CGFloat = 6
    var edges: (low: String, high: String)? = nil

    var body: some View {
        VStack(spacing: 2) {
            track
            if let edges {
                GeometryReader { geo in
                    Text(verbatim: edges.low).position(x: geo.size.width / 3, y: 7)
                    Text(verbatim: edges.high).position(x: geo.size.width * 2 / 3, y: 7)
                }
                .scaledFont(chartText, cap: .denseCap)
                .foregroundStyle(Palette.faint)
                .lineLimit(1)
                .frame(height: 14)
                .accessibilityHidden(true)
            }
        }
    }

    private var track: some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.ink.opacity(0.07))
                Capsule().fill(Palette.ink.opacity(0.34)).frame(width: w / 3).offset(x: w / 3)
                Circle().fill(color)
                    .overlay { Circle().stroke(Palette.card, lineWidth: 2.5) }
                    .frame(width: height + 6, height: height + 6)
                    .offset(x: position * w - (height + 6) / 2)
            }
            .frame(height: height)
            .frame(maxHeight: .infinity)
        }
        .frame(height: height + 6)
        .accessibilityHidden(true)
    }

    private var position: Double {
        guard high > low else { return 0.5 }
        let span = high - low
        return min(max((value - low + span) / (3 * span), 0.03), 0.97)
    }

    /// -1 under the range, 1 above it, 0 within.
    static func side(_ value: Double, _ low: Double, _ high: Double) -> Int {
        value > high ? 1 : value < low ? -1 : 0
    }

    /// "↑ nad obvyklým", "↓ pod obvyklým", "obvyklé" under a tile's bar (never
    /// "normal": audit 16.1); the bar's colour says better or worse where it may.
    static func usualWord(_ value: Double, _ low: Double, _ high: Double) -> String {
        switch side(value, low, high) {
        case 1: return "↑ " + L10n.tr("nad obvyklým")
        case -1: return "↓ " + L10n.tr("pod obvyklým")
        default: return L10n.tr("obvyklé")
        }
    }

    /// Green within the range or on its good side, amber on its bad side.
    static func color(_ value: Double, _ low: Double, _ high: Double, worseAbove: Bool) -> Color {
        let side = side(value, low, high)
        return side == 0 || (side == 1) != worseAbove ? Palette.green : Palette.amber
    }
}

/// A tile's range bar and the word under it, between the number and the chart.
struct TileRange: View {
    let value: Double
    let low: Double
    let high: Double
    var worseAbove = false
    /// Replaces "obvyklé" (Váha: "cíl 76 kg").
    var text: String? = nil
    /// The band's values under its ends.
    var edges: (low: String, high: String)? = nil
    /// The metric's own colour and the usual-range words instead of better or
    /// worse (breathing, temperature and blood oxygen: MDR).
    var tint: Color? = nil

    /// Half a degree either side of the usual night, in the phone's unit.
    static var temperatureEdges: (low: String, high: String) {
        (Fmt.signed(Units.temperatureChange(-0.5), digits: 1), Fmt.signed(Units.temperatureChange(0.5), digits: 1))
    }

    /// "↑ warmer than usual", "↓ cooler than usual", nil within the band: a
    /// temperature tile never says "elevated" (MDR, chart review 4).
    static func temperatureWord(_ deviation: Double) -> String? {
        switch RangeBar.side(deviation, -0.5, 0.5) {
        case 1: return "↑ " + L10n.tr("teplejší než obvykle")
        case -1: return "↓ " + L10n.tr("chladnější než obvykle")
        default: return nil
        }
    }

    var body: some View {
        let color = tint ?? (text == nil ? RangeBar.color(value, low, high, worseAbove: worseAbove) : Palette.blue)
        VStack(alignment: .leading, spacing: 8) {
            RangeBar(value: value, low: low, high: high, color: color, edges: edges)
            Text(verbatim: text ?? RangeBar.usualWord(value, low, high))
                .font(Typo.caption.weight(.medium)).foregroundStyle(color)
                .lineLimit(1).minimumScaleFactor(0.8)
        }
        .padding(.top, 6)
    }
}

/// A detail's range bar under its big number: "níž, obvyklé rozmezí 52–68 ms, výš".
struct DetailRange: View {
    let value: Double
    let low: Double
    let high: Double
    let label: String
    var worseAbove = false
    /// The dot in the metric's own colour instead of better or worse (breathing,
    /// temperature and blood oxygen describe, never judge: MDR).
    var tint: Color? = nil

    var body: some View {
        VStack(spacing: 8) {
            RangeBar(value: value, low: low, high: high, color: tint ?? RangeBar.color(value, low, high, worseAbove: worseAbove), height: 8)
            HStack {
                Text("níž")
                Spacer()
                Text(verbatim: label)
                Spacer()
                Text("výš")
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
        }
    }
}

/// Round outlined icon button used in screen headers.
struct CircleButton: View {
    let systemImage: String
    let label: String
    var action: () -> Void = {}

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .scaledFont(15, weight: .medium, cap: .denseCap)
                .frame(width: 36, height: 36)
                .overlay { Circle().stroke(Palette.ink.opacity(0.2), lineWidth: 1) }
                .tapTarget(width: 36, height: 36)
        }
        .foregroundStyle(Palette.ink)
        .accessibilityLabel(L10n.tr(label))
    }
}

extension View {
    /// At least 44 × 44 pt to tap (Apple's minimum) around a smaller control,
    /// which looks and lays out as before.
    func tapTarget(width: CGFloat, height: CGFloat) -> some View {
        let dx = max(0, (44 - width) / 2), dy = max(0, (44 - height) / 2)
        return padding(.horizontal, dx).padding(.vertical, dy)
            .contentShape(Rectangle())
            .padding(.horizontal, -dx).padding(.vertical, -dy)
    }
}

extension View {
    /// A text link in a section's title row ("Plán týdne", "Časy jídel",
    /// "Upravit") as a glass pill, 32 pt high and 44 pt to tap, so it reads as
    /// a button (617 #35, designer 31).
    func linkPill() -> some View {
        font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
            .lineLimit(1).fixedSize()
            .padding(.horizontal, 12).frame(height: 32)
            .chromeGlass(in: Capsule())
            // The row keeps 44 pt, so the tap area never reaches the card under it.
            .frame(minHeight: 44)
            .contentShape(Rectangle())
    }
}

/// A text link in a section's title row on a tab ("Week plan ›"), in the tab's
/// colour (1.2 concept); 44 pt to tap.
struct SectionLink: View {
    let text: String
    let color: Color

    var body: some View {
        HStack(spacing: 5) {
            Text(verbatim: L10n.tr(text)).font(.subheadline.weight(.semibold)).lineLimit(1)
            Image(systemName: "chevron.right").scaledFont(11, weight: .semibold, cap: .denseCap).accessibilityHidden(true)
        }
        .foregroundStyle(color)
        .fixedSize()
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}

/// The glass of the app's own bars and their buttons: Liquid Glass on iOS 26
/// (it follows Nastavení → Displej a jas → Liquid Glass and Omezit
/// průhlednost), a blurred light material before it.
extension View {
    /// `interactive` is off for glass a finger cannot use (a note, the sync
    /// pill while it syncs): it does not light up under the finger then.
    @ViewBuilder func chromeGlass<S: Shape>(in shape: S, interactive: Bool = true) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            glassEffect(interactive ? Glass.regular.interactive() : Glass.regular, in: shape)
        } else {
            materialChrome(in: shape)
        }
        #else
        materialChrome(in: shape)
        #endif
    }

    /// The shadow under a bar's glass before iOS 26. Liquid Glass casts its
    /// own, lighter over the paper and stronger over text, so it gets none.
    @ViewBuilder func chromeShadow(_ opacity: Double, radius: CGFloat, y: CGFloat) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            self
        } else {
            shadow(color: .black.opacity(opacity), radius: radius, y: y)
        }
        #else
        shadow(color: .black.opacity(opacity), radius: radius, y: y)
        #endif
    }

    /// The same glass shape across two layouts (the tab bar's capsule and its
    /// one icon), so on iOS 26 one morphs into the other inside a ChromeGlassGroup.
    @ViewBuilder func chromeGlassID(_ id: String, in namespace: Namespace.ID) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            glassEffectID(id, in: namespace)
        } else {
            self
        }
        #else
        self
        #endif
    }

    private func materialChrome<S: Shape>(in shape: S) -> some View {
        background(.ultraThinMaterial, in: shape)
            .background(Palette.card.opacity(0.6), in: shape)
            .overlay(shape.stroke(Palette.hairline, lineWidth: 1))
    }
}

extension View {
    /// The navigation bar shown or hidden: `toolbarVisibility` from iOS 18,
    /// before it the older `toolbar(_:for:)`, which the iOS 27 SDK deprecates.
    /// Hidden, the page keeps the swipe from the left edge back (SwipeBack);
    /// not in the unit tests' renders, where ImageRenderer draws a UIKit view
    /// as a placeholder box.
    @ViewBuilder func navBarVisibility(_ visibility: Visibility) -> some View {
        if #available(iOS 18, *) {
            toolbarVisibility(visibility, for: .navigationBar)
                .background { if visibility == .hidden && !ProStore.hostsUnitTests { SwipeBackEnabler() } }
        } else {
            toolbar(visibility, for: .navigationBar)
                .background { if visibility == .hidden && !ProStore.hostsUnitTests { SwipeBackEnabler() } }
        }
    }
}

/// Glass shapes side by side (the buttons of a bar, the camera and the coach's
/// field): on iOS 26 they render together, since glass cannot show other glass
/// through it. `spacing` stays below the gap between them, so they never melt
/// into one.
struct ChromeGlassGroup<Content: View>: View {
    var spacing: CGFloat = 8
    @ViewBuilder var content: Content

    var body: some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            GlassEffectContainer(spacing: spacing) { content }
        } else {
            content
        }
        #else
        content
        #endif
    }
}

/// A round glass button of the bars (back, the page's own action), or a
/// glass capsule with a word ("Vybrat", "Zrušit") when it has text.
struct ChromeButton: View {
    var systemImage: String
    var label: String
    var text: String? = nil
    var enabled = true
    var tint: Color? = nil
    /// The tabs' pinned bar uses the header capsule's height (HeaderCapsule).
    var height: CGFloat = 44
    var action: () -> Void

    var body: some View {
        button
            .disabled(!enabled)
            // Greyed but readable (617 #40: a disabled "Save" was hard to read).
            .opacity(enabled ? 1 : 0.6)
    }

    @ViewBuilder private var button: some View {
        if let text {
            Button(action: action) {
                Text(L10n.tr(text))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1).fixedSize()
                    .padding(.horizontal, 14)
                    .frame(height: height)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .chromeGlass(in: Capsule())
            .chromeShadow(0.08, radius: 6, y: 2)
        } else {
            Button(action: action) {
                Image(systemName: systemImage)
                    .scaledFont(15, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(tint ?? Palette.ink)
                    // 44 pt, Apple's size for a bar button (Petr 2026-11-28; was 40);
                    // the tabs' pinned bar asks for its own height (DayCapsule).
                    .frame(width: height, height: height)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .chromeGlass(in: Circle())
            .chromeShadow(0.08, radius: 6, y: 2)
            .accessibilityLabel(L10n.tr(label))
        }
    }
}

/// The back button of a drill-down page.
struct FloatingBackButton: View {
    var action: () -> Void

    var body: some View {
        ChromeButton(systemImage: "chevron.left", label: "Zpět", action: action)
    }
}

private struct FloatingBackKey: EnvironmentKey { static let defaultValue = false }
private struct ScrollReportKey: EnvironmentKey { nonisolated(unsafe) static let defaultValue: ((CGFloat) -> Void)? = nil }
private struct ScrollDragReportKey: EnvironmentKey { nonisolated(unsafe) static let defaultValue: (() -> Void)? = nil }
private struct WidgetEditingReportKey: EnvironmentKey { nonisolated(unsafe) static let defaultValue: ((Bool) -> Void)? = nil }
private struct TabGlowKey: EnvironmentKey { static let defaultValue: Color? = nil }

extension EnvironmentValues {
    /// The tint of the tab a detail was opened from (concept rule D-TMAVY-1):
    /// HRV from Today is green, from Health indigo. Set on each tab's stack.
    var tabGlow: Color? {
        get { self[TabGlowKey.self] }
        set { self[TabGlowKey.self] = newValue }
    }

    /// The page pins its back button (FloatingBackButton); the inline one keeps only its place.
    var floatingBack: Bool {
        get { self[FloatingBackKey.self] }
        set { self[FloatingBackKey.self] = newValue }
    }

    /// How far the page is scrolled (PageScroll): the pinned top bar shows
    /// the title and the tab bar shrinks to one icon (RootView).
    var scrollReport: ((CGFloat) -> Void)? {
        get { self[ScrollReportKey.self] }
        set { self[ScrollReportKey.self] = newValue }
    }

    /// A finger started dragging the page (PageScroll): the tab bar opened
    /// with a tap may shrink again (RootView).
    var scrollDragReport: (() -> Void)? {
        get { self[ScrollDragReportKey.self] }
        set { self[ScrollDragReportKey.self] = newValue }
    }

    /// The widgets below are being edited (WidgetBoard): the pinned top bar
    /// steps aside for their "+" and "Hotovo".
    var widgetEditingReport: ((Bool) -> Void)? {
        get { self[WidgetEditingReportKey.self] }
        set { self[WidgetEditingReportKey.self] = newValue }
    }
}

/// The page's own button in the pinned bar (the "+" of a meal), or a word
/// ("Vybrat") when it has text.
struct ChromeAction {
    var systemImage: String
    var label: String
    var text: String? = nil
    /// Greyed and not tappable ("Uložit" with nothing changed).
    var enabled = true
    /// The symbol's colour when it is not the ink (the rust flag of a food).
    var tint: Color? = nil
    var action: () -> Void
}

/// Behind the pinned bars once the page is scrolled: the paper colour over
/// a blur, solid to below the bar's buttons and fading out under them, so the
/// page's own title and text do not show through the bar's title.
private struct PinnedBarBackground: View {
    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            // Nearly the paper itself: at 0.7 a card's text still read under the
            // title and the back button (Build workout, Gemini 3, 622.2 check).
            Palette.background.opacity(0.92)
        }
        .padding(.bottom, -18)
        .mask(LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.8), .init(color: .black.opacity(0), location: 1)],
                             startPoint: .top, endPoint: .bottom))
        .ignoresSafeArea(edges: .top)
    }
}

/// On iOS 26 the pinned bar of a drill-down page sits above the page
/// (safeAreaBar); before, it floats over the page's own title row. So it
/// floats too where the top has no status bar (the closed iPhone Duo has it
/// at the side): there the bar above the page went off the top edge.
@MainActor private var pinnedBarAbovePage: Bool {
    #if compiler(>=6.2)
    if #available(iOS 26, *) { return !statusBarAtSide }
    #endif
    return false
}

/// No inset at the top of the window: the status bar stands at the side.
@MainActor private var statusBarAtSide: Bool {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
    guard let window = windows.first(where: \.isKeyWindow) ?? windows.first else { return false }
    return window.safeAreaInsets.top < 20
}

/// The page header of every subpage (617 #14): back on the left, the page's
/// action or the coach's capsule [coach, i] on the right, both glass, in one
/// pinned 44 pt row. The title stands in the middle of the screen, not between
/// the buttons; scrolled down it shows (always with pinTitle). On iOS 26 the
/// page fades out under the bar (the system's soft edge) with the paper behind
/// it, before it a light blur goes behind it.
/// Room under a locked page's scrolling content for "Unlock with Pro".
private struct PillMargin: ViewModifier {
    var on: Bool
    func body(content: Content) -> some View {
        if on { content.contentMargins(.bottom, 88, for: .scrollContent) } else { content }
    }
}

private struct PageHeader: ViewModifier {
    var title: String?
    /// The title in small spaced capitals ("RESTING HR"), as the detail pages draw it.
    var spacedTitle = false
    /// The title in the serif of the main tabs ("Steps"), on the approved opened pages (OpenedPage).
    var serifTitle = false
    var trailing: ChromeAction?
    /// Selecting (Vybrat): "Zrušit" instead of back, the title always shown.
    var leading: ChromeAction?
    var extra: ChromeAction?
    var pinTitle = false
    /// The coach top right (CoachEntry); the page's icon action shares its capsule.
    var coach: CoachEntry? = nil
    var back: () -> Void
    @Environment(\.scrollReport) private var parent
    /// While the sync pill shows (RootView), it takes the title's place.
    @Environment(AppModel.self) private var model: AppModel?
    @State private var scrolled = false

    /// Without Aurin Pro once the paywall is on: no coach, its "i" stays on its
    /// own and "Unlock with Pro" floats at the bottom (Pro concept, subpage).
    private var locked: Bool { coach != nil && model?.coachLocked == true && !ProStore.shared.entitled }

    func body(content: Content) -> some View {
        // The page's last rows (Send to and the rest) scroll up above the pill
        // instead of staying under it (655 check); unlocked pages stay as they were.
        let page = content
            .modifier(PillMargin(on: locked))
            .overlay(alignment: .bottom) {
                if locked, let model {
                    ZStack(alignment: .bottom) {
                        LinearGradient(
                            stops: [
                                .init(color: Palette.background.opacity(0), location: 0),
                                .init(color: Palette.background.opacity(0.84), location: 0.58),
                                .init(color: Palette.background.opacity(0.98), location: 1)
                            ],
                            startPoint: .top, endPoint: .bottom
                        )
                        .frame(height: 112)
                        .ignoresSafeArea(edges: .bottom)
                        .allowsHitTesting(false)
                        UnlockProPill { Paywall.present(model, from: $0) }.padding(.bottom, 12)
                    }
                }
            }
            .environment(\.floatingBack, true)
            .environment(\.scrollReport, { (offset: CGFloat) in
                parent?(offset)
                let now = offset > 24
                if now != scrolled { withMotion(.easeOut(duration: 0.2)) { scrolled = now } }
            })
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            if pinnedBarAbovePage {
                // The bar takes its place above the page, and the system's soft
                // edge fades the page out under it.
                // The hard edge: an opaque band under the bar as soon as the page
                // runs under it. The soft one plus the paper only while "scrolled"
                // left the page readable under the title where the offset never
                // reached it (Build workout's suggestion, 636 check, worse in light).
                page
                    .scrollEdgeEffectStyle(.hard, for: .top)
                    .safeAreaBar(edge: .top) {
                        // The soft edge alone left the page's text readable under the
                        // title (device test 602 point 82): the paper goes behind it too.
                        bar.padding(.top, 6).padding(.bottom, 10)
                            .background { PinnedBarBackground().opacity(scrolled ? 1 : 0) }
                    }
            } else {
                pinned(page)
            }
        } else {
            pinned(page)
        }
        #else
        pinned(page)
        #endif
    }

    /// Before iOS 26 the bar floats over the page, on the line of its title.
    private func pinned(_ page: some View) -> some View {
        page.overlay(alignment: .top) {
            bar
                // On the line of the page's own title row (24 pt down, 36 pt high); the row is 44 pt.
                .padding(.top, 20)
                .padding(.bottom, 10)
                .background {
                    PinnedBarBackground()
                        .opacity(scrolled ? 1 : 0)
                }
        }
    }

    private var bar: some View {
        ChromeGlassGroup {
            HStack(spacing: 12) {
                if let leading {
                    ChromeButton(systemImage: leading.systemImage, label: leading.label, text: leading.text, action: leading.action)
                } else {
                    FloatingBackButton(action: back)
                }
                Spacer(minLength: 0)
                if let extra {
                    ChromeButton(systemImage: extra.systemImage, label: extra.label, text: extra.text, action: extra.action)
                }
                if let coach, !locked {
                    // A word ("Uložit") keeps its own button; an icon ("+", "i") joins the coach's capsule.
                    if let trailing, trailing.text != nil {
                        ChromeButton(systemImage: trailing.systemImage, label: trailing.label, text: trailing.text, enabled: trailing.enabled,
                                     tint: trailing.tint, action: trailing.action)
                    }
                    withCompanion(coach)
                } else if let trailing = trailing ?? (locked ? coach?.companion : nil) {
                    ChromeButton(systemImage: trailing.systemImage, label: trailing.label, text: trailing.text, enabled: trailing.enabled,
                                 tint: trailing.tint, action: trailing.action)
                } else if extra == nil {
                    // Balances the back button; "Vybrat" alone sits at the edge itself.
                    Color.clear.frame(width: 44, height: 44)
                }
            }
            .frame(minHeight: 44)
            .background {
                // Centred on the screen whatever stands on either side; kept clear
                // of the buttons (the capsule [coach, i] is the widest).
                if let title {
                    titleText(title)
                        .padding(.horizontal, 96)
                        .opacity(pinTitle || (scrolled && model?.syncStatus == nil) ? 1 : 0)
                }
            }
        }
        .padding(.horizontal, PageGrid.margin)
    }

    @ViewBuilder private func titleText(_ title: String) -> some View {
        if serifTitle {
            Text(verbatim: L10n.tr(title))
                .font(Typo.heading(27))
                .foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                .dynamicTypeSize(...DynamicTypeSize.denseCap)
                .accessibilityAddTraits(.isHeader)
        } else if spacedTitle {
            Text(verbatim: L10n.tr(title).uppercased(with: Fmt.locale))
                .scaledFont(13, weight: .medium, cap: .denseCap)
                .tracking(3)
                .foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                .accessibilityAddTraits(.isHeader)
        } else {
            Text(L10n.tr(title))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.85)
        }
    }

    private func withCompanion(_ coach: CoachEntry) -> CoachEntry {
        var coach = coach
        if coach.companion == nil, let trailing, trailing.text == nil { coach.companion = trailing }
        return coach
    }
}

/// "Unlock with Pro" floating in glass at the bottom of a subpage without Pro
/// (Pro concept): it opens the offer.
struct UnlockProPill: View {
    /// Gets where the pill stands on screen, for the way into the offer.
    let action: (CGRect) -> Void
    /// A box, not state: written on every scroll frame without drawing again.
    @State private var frame = FrameBox()
    /// Tapped: its copy travels into the offer, so this one steps aside a moment.
    @State private var tapped = false

    var body: some View {
        Button {
            action(frame.rect)
            tapped = true
            Task { try? await Task.sleep(for: .seconds(1)); tapped = false }
        } label: {
            Label { Text("Odemknout s Pro") } icon: { Image(systemName: "lock.fill").scaledFont(12, weight: .semibold) }
                .font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                .padding(.horizontal, 18).frame(height: 44)
                .chromeGlass(in: Capsule())
        }
        .buttonStyle(.plain)
        .opacity(tapped ? 0 : 1)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame.rect = $0 }
        .accessibilityIdentifier("unlock-pro")
    }
}

/// A place on screen kept without redrawing the view that measures it.
final class FrameBox {
    var rect: CGRect = .zero
}

extension View {
    /// Pins the back button (and the page's action) in a bar over the page.
    func floatingBack(title: String? = nil, trailing: ChromeAction? = nil, extra: ChromeAction? = nil,
                      leading: ChromeAction? = nil, pinTitle: Bool = false, spacedTitle: Bool = false, serifTitle: Bool = false, coach: CoachEntry? = nil,
                      _ action: @escaping () -> Void) -> some View {
        modifier(PageHeader(title: title, spacedTitle: spacedTitle, serifTitle: serifTitle, trailing: trailing, leading: leading, extra: extra, pinTitle: pinTitle, coach: coach, back: action))
    }
}

/// The pinned bar of a tab (Dnes, Zdraví, Trénink, Jídlo): once the page's
/// own header has scrolled away, the day (DayCapsule) stays
/// on top in glass with the header's buttons. Put on the tab's PageScroll, so
/// the pages it opens keep their own bar.
private struct TabTopBar<Bar: View>: ViewModifier {
    let bar: Bar
    @Environment(\.scrollReport) private var parent
    @Environment(\.widgetEditingReport) private var parentEditing
    @State private var scrolled = false
    @State private var editingWidgets = false

    func body(content: Content) -> some View {
        content
            .environment(\.scrollReport, { (offset: CGFloat) in
                parent?(offset)
                let now = offset > 56
                if now != scrolled { withMotion(.easeOut(duration: 0.2)) { scrolled = now } }
            })
            .environment(\.widgetEditingReport, { (editing: Bool) in
                parentEditing?(editing)
                if editing != editingWidgets { withMotion(.easeOut(duration: 0.2)) { editingWidgets = editing } }
            })
            .overlay(alignment: .top) {
                if scrolled && !editingWidgets {
                    HStack(spacing: 10) { bar }
                        .padding(.horizontal, PageGrid.margin)
                        .padding(.top, 6)
                        .padding(.bottom, 10)
                        .background { PinnedBarBackground() }
                        .transition(.opacity)
                }
            }
    }
}

extension View {
    /// Keeps the tab's day or name on top once its header scrolls away.
    func tabTopBar<Bar: View>(@ViewBuilder _ bar: () -> Bar) -> some View {
        modifier(TabTopBar(bar: bar()))
    }
}

/// A page's own back button: its place only when the page pins one.
struct BackSlot: View {
    @Environment(\.floatingBack) private var floating
    var action: () -> Void

    var body: some View {
        if floating {
            // On iOS 26 the bar sits above the page, so the slot keeps only its width.
            Color.clear.frame(width: 36, height: pinnedBarAbovePage ? 0 : 36)
        } else {
            CircleButton(systemImage: "chevron.left", label: L10n.tr("Zpět"), action: action)
        }
    }
}

/// Two small widgets side by side.
struct WidgetRow<Left: View, Right: View>: View {
    @ViewBuilder var left: Left
    @ViewBuilder var right: Right

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            left.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            right.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// A vertical page. Its content is exactly as wide as the screen: one child
/// wider than that (a long word, a fixed-size label) would otherwise let the
/// whole page be dragged sideways. Never the scroll view's own measured width:
/// on the iPhone Duo (status bar at the side) that width followed the content,
/// and Today, Training and Food shrank to 0 pt, an empty screen (Duo
/// simulator, 2026-12-02).
struct PageScroll<Content: View>: View {
    @ViewBuilder var content: Content
    @Environment(\.scrollReport) private var report
    @Environment(\.scrollDragReport) private var dragReport

    var body: some View {
        ScrollView(.vertical) {
            content
                .containerRelativeFrame(.horizontal)
                .reportingOffset(report)
        }
        .coordinateSpace(.named("pageScroll"))
        .reportingInsetOffset(report)
        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
        .reportingDrags(dragReport)
    }
}

private extension View {
    /// How far the page has scrolled, 0 at the top. On iOS 26 a pinned bar
    /// insets the page (safeAreaBar), so the offset is read from the scroll
    /// view with its insets (reportingInsetOffset); before, from the content.
    @ViewBuilder func reportingOffset(_ report: ((CGFloat) -> Void)?) -> some View {
        if #available(iOS 26, *) {
            self
        } else {
            onGeometryChange(for: CGFloat.self) { -$0.frame(in: .named("pageScroll")).minY } action: { report?($0) }
        }
    }

    @ViewBuilder func reportingInsetOffset(_ report: ((CGFloat) -> Void)?) -> some View {
        if #available(iOS 26, *) {
            onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y + $0.contentInsets.top } action: { _, offset in report?(offset) }
        } else {
            self
        }
    }

    /// On iOS 17 there is no scroll phase: the tab bar opened with a tap
    /// stays open until the page is back at the top.
    @ViewBuilder func reportingDrags(_ report: (() -> Void)?) -> some View {
        if #available(iOS 18, *) {
            onScrollPhaseChange { _, phase in
                if phase == .interacting { report?() }
            }
        } else {
            self
        }
    }
}

/// `withAnimation` that keeps to Omezit pohyb (Reduce Motion, 617 #35): a
/// spring, a bounce or a long move becomes a short ease, so nothing swings or
/// overshoots; without it the animation stays as asked. Every animated state
/// change in the app goes through it (with motionTransition for what appears).
@MainActor @discardableResult
func withMotion<Result>(_ animation: Animation? = .default, _ body: () throws -> Result) rethrows -> Result {
    let calm = UIAccessibility.isReduceMotionEnabled && animation != nil
    return try withAnimation(calm ? .easeInOut(duration: 0.2) : animation, body)
}

extension View {
    /// A transition that moves, or with Omezit pohyb (Reduce Motion) only
    /// fades: the one way for toasts, bars and strips (redesign review 14).
    func motionTransition(_ transition: AnyTransition) -> some View {
        modifier(MotionTransition(transition: transition))
    }
}

private struct MotionTransition: ViewModifier {
    let transition: AnyTransition
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.transition(reduceMotion ? .opacity : transition)
    }
}
