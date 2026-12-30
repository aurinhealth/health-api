import SwiftUI

/// One celebration: the scene, over it the amount with "Water goal reached", and Undo.
struct DrinkGoalView: View {
    let party: DrinkGoalShow.Party
    let show: DrinkGoalShow
    /// The app's window, whose picture the octopus squeezes.
    weak var main: UIWindow?
    /// A fixed moment, for the snapshot tests.
    var still: Double?
    @Environment(\.colorScheme) private var scheme
    @State private var picture: UIView?

    var body: some View {
        GeometryReader { geometry in
            let fit = GoalFit(size: geometry.size)
            if let still {
                moment(still, fit)
            } else {
                TimelineView(.animation(minimumInterval: 1 / 60)) { line in
                    moment(max(0, party.time(line.date)), fit)
                }
            }
        }
        .ignoresSafeArea()
        .task {
            guard party.scene == .octopus, !party.quiet else { return }
            // Once the figure has left its card, before the arms start to pull.
            try? await Task.sleep(for: .seconds(0.2))
            picture = main?.snapshotView(afterScreenUpdates: false)
        }
    }

    @ViewBuilder private func moment(_ t: Double, _ fit: GoalFit) -> some View {
        if party.quiet {
            DrinkGoalWords.pill
                .opacity(DrinkGoalWords.quiet(t))
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .padding(.top, CGFloat(64 * fit.scale))
        } else {
            ZStack(alignment: .topLeading) {
                squeezed(t, fit)
                canvas(t, fit)
                if party.scene == .line { lineWords(t) } else {
                    words(t, fit)
                    undo(t, fit)
                }
            }
            .contentShape(Rectangle())
            .onTapGesture { show.skip() }
        }
    }

    private func canvas(_ t: Double, _ fit: GoalFit) -> some View {
        var stage = GoalStage()
        stage.dark = scheme == .dark
        stage.bleed = fit.bleed
        stage.from = party.from
        stage.home = party.home.map(fit.box) ?? GoalFit.below
        stage.boxes = party.cards.map(fit.box)
        let scene = party.scene, blooms = party.blooms
        return Canvas(rendersAsynchronously: still == nil) { [stage] context, _ in
            context.translateBy(x: fit.shift, y: 0)
            context.scaleBy(x: fit.scale, y: fit.scale)
            scene.draw(GoalPen(context, blooms: blooms), stage, t)
        }
        // The figure on the card is drawn a little differently, so the two blend into each other.
        .opacity(scene == .line ? 1 : ramp(0, 0.1, t) * (1 - ramp(scene.length - 0.12, scene.length, t)))
        .accessibilityHidden(true)
    }

    /// The app in the octopus's grip.
    @ViewBuilder private func squeezed(_ t: Double, _ fit: GoalFit) -> some View {
        if party.scene == .octopus, let picture, GoalOctopus.grips(t) {
            let grip = GoalOctopus.squeeze(t)
            ZStack {
                Palette.background
                StillPicture(view: picture)
                    .scaleEffect(x: grip.x, y: grip.y, anchor: anchor(fit))
                    .rotationEffect(.degrees(grip.degrees), anchor: anchor(fit))
            }
            .accessibilityHidden(true)
        }
    }

    private func anchor(_ fit: GoalFit) -> UnitPoint {
        let size = main?.bounds.size ?? CGSize(width: 393, height: 852)
        return UnitPoint(x: fit.undo.midX / size.width, y: fit.undo.midY / size.height)
    }

    private func words(_ t: Double, _ fit: GoalFit) -> some View {
        let shown = party.scene.words(t)
        return VStack(spacing: 0) {
            DrinkGoalWords.amount(party.ml, size: 69 * fit.scale)
            Text("Cíl pití splněn").font(.system(size: 21 * fit.scale, weight: .semibold))
        }
        .foregroundStyle(Color(tint: scheme == .dark ? 0xf4fc_ffff : 0x1033_4dff))
        .lineLimit(1).minimumScaleFactor(0.5)
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity)
        .padding(.top, CGFloat(52 * fit.scale))
        .offset(y: 14 * (1 - shown))
        .opacity(shown)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func undo(_ t: Double, _ fit: GoalFit) -> some View {
        let dark = scheme == .dark, shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return Button { show.takeBack() } label: {
            Text("Vrátit").font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Color(tint: dark ? 0xdcf4_ffff : 0x183c_59ff))
                .frame(width: fit.undo.width, height: fit.undo.height)
                .background(Color(tint: dark ? 0x1738_49ff : 0xfffe_faff), in: shape)
                .overlay { if dark { shape.strokeBorder(Color(tint: 0x96dc_ffab), lineWidth: 1.2) } }
                .contentShape(shape)
        }
        .buttonStyle(.plain)
        .opacity(party.drink == nil ? 0 : party.scene.undo(t))
        .offset(x: fit.undo.minX, y: fit.undo.minY)
        .accessibilityIdentifier("drinkGoal.undo")
    }

    /// "Just a line": the words sit over the amount, above the bar.
    @ViewBuilder private func lineWords(_ t: Double) -> some View {
        if let home = party.home {
            let dark = scheme == .dark
            Text("Cíl pití splněn").font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Color(tint: dark ? 0xdcf4_ffff : 0x183c_59ff))
                .padding(.horizontal, 10)
                .frame(height: 33)
                .background(Color(tint: dark ? 0x1738_49ff : 0xdcef_f5ff), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .fixedSize()
                .opacity(party.scene.words(t))
                .offset(x: home.minX - 2, y: home.minY - 36)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

@MainActor
enum DrinkGoalWords {
    /// How visible the words without a scene are.
    static func quiet(_ t: Double) -> Double { ramp(0, 0.12, t) * (1 - ramp(DrinkGoalShow.Party.quietLength - DrinkGoalShow.Party.quietFade, DrinkGoalShow.Party.quietLength, t)) }

    /// "4,850 ml", or "164 fl oz" in imperial units.
    static func amount(_ ml: Double, size: Double) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: CGFloat(size * 0.14)) {
            Text(verbatim: Fmt.int(Units.volume(ml))).font(Font.custom("InstrumentSerif-Regular", fixedSize: size))
            Text(verbatim: Units.volumeUnit).font(Font.custom("InstrumentSerif-Regular", fixedSize: size / 2))
        }
    }

    /// Where the drinks card is not on the screen.
    static var pill: some View {
        Text("Cíl pití splněn").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            .padding(.horizontal, 18).padding(.vertical, 12)
            .background(Palette.card, in: Capsule())
            .chromeShadow(0.14, radius: 24, y: 10)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// The words on the drinks card, in place of its amount.
struct DrinkGoalCardWords: ViewModifier {
    @State private var shown = false

    func body(content: Content) -> some View {
        let on = DrinkGoalShow.shared.wordsOnCard
        content
            .opacity(shown ? 0 : 1)
            .overlay(alignment: .leading) {
                Text("Cíl pití splněn").font(.system(size: 17, weight: .semibold)).foregroundStyle(Palette.ink)
                    .lineLimit(2).minimumScaleFactor(0.7)
                    .opacity(shown ? 1 : 0)
                    .accessibilityHidden(true)
            }
            .task(id: on) {
                guard on else {
                    shown = false
                    return
                }
                withAnimation(.easeOut(duration: 0.12)) { shown = true }
                try? await Task.sleep(for: .seconds(DrinkGoalShow.Party.quietLength - DrinkGoalShow.Party.quietFade))
                withAnimation(.easeInOut(duration: DrinkGoalShow.Party.quietFade)) { shown = false }
            }
    }
}

private struct StillPicture: UIViewRepresentable {
    let view: UIView
    func makeUIView(context: Context) -> UIView { view }
    func updateUIView(_ view: UIView, context: Context) {}
}

/// The drink figure on its card: the scene starts and ends here, and meanwhile the card is without it.
struct DrinkGoalHome: ViewModifier {
    let panel: WidgetPanel
    let live: Bool

    func body(content: Content) -> some View {
        let away = live && DrinkGoalShow.shared.figureAway
        content
            .opacity(away ? 0 : 1)
            .animation(.linear(duration: 0.1), value: away)
            .modifier(DrinkGoalPlace(card: nil, panel: panel, live: live))
    }
}

/// Tells the celebration where the figure (`card` nil) or a card stands: rain falls on the cards and vines climb them.
struct DrinkGoalPlace: ViewModifier {
    let card: String?
    let panel: WidgetPanel
    var live = true
    /// The day before or after, drawn beside the open one for the swipe, has the same cards.
    @Environment(\.dayPage) private var dayPage
    @State private var spot = Spot()

    /// Kept outside the view's state: it changes with every point of scrolling.
    @MainActor private final class Spot {
        let owner = UUID()
        var frame: CGRect?
    }

    private var counts: Bool { live && dayPage == nil }

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame in
                spot.frame = frame
                put()
            }
            // Back from a page over it: it stands where it stood, so no change comes.
            .onAppear { put() }
            .onChange(of: counts) { _, now in now ? put() : remove() }
            .onDisappear { remove() }
    }

    private func put() {
        if counts, let frame = spot.frame { DrinkGoalPlaces.shared.put(frame, card: card, on: panel, owner: spot.owner) }
    }

    private func remove() { DrinkGoalPlaces.shared.remove(card: card, on: panel, owner: spot.owner) }
}
