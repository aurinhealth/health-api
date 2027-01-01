import SwiftUI
import WatchKit

/// The celebration of the water goal, the iPhone's own scenes (Design/DrinkGoal)
/// by the figure chosen there. The octopus only shows its arms: the watch can't
/// take a picture of the page for it to squeeze.
struct WaterParty: Equatable {
    let scene: GoalScene
    /// Only the words, without the scene (Reduce Motion, VoiceOver, Low Power
    /// Mode, the figure's motion off, "just a line"), as on the iPhone.
    let quiet: Bool
    /// Drunk today, and the share of the goal before the last drink.
    let ml: Double
    let from: Double
    let start = Date()

    @MainActor init(scene: GoalScene, moves: Bool, ml: Double, from: Double) {
        self.scene = scene
        self.ml = ml
        self.from = from
        quiet = !moves || scene == .line || WKAccessibilityIsReduceMotionEnabled() || WKAccessibilityIsVoiceOverRunning() || ProcessInfo.processInfo.isLowPowerModeEnabled
    }

    var length: Double { quiet ? 2.6 : scene.length }
}

/// Over the whole watch while it plays; a tap goes straight back.
struct WaterPartyView: View {
    let party: WaterParty
    /// A fixed moment, for the screenshots.
    var still: Double?
    let close: () -> Void
    @State private var blooms: GoalBlooms?
    @Environment(\.isLuminanceReduced) private var dimmed

    /// The scene's 393 points across the display, its middle part from `top`
    /// (it is drawn for a tall phone); the figure comes from under the bottom edge.
    private static let top = 170.0

    var body: some View {
        GeometryReader { geometry in
            if party.quiet {
                words.padding(.vertical, 10).frame(maxWidth: .infinity)
                    .background(Color(hex: 0x0A2A45), in: RoundedRectangle(cornerRadius: 22))
                    .padding(.horizontal, 8)
                    .frame(maxHeight: .infinity)
            } else if let still {
                moment(still, geometry.size)
            } else {
                TimelineView(.animation(minimumInterval: 1 / 30, paused: dimmed)) { line in
                    moment(max(0, line.date.timeIntervalSince(party.start)), geometry.size)
                }
            }
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture(perform: close)
        .task {
            if party.scene == .flower, !party.quiet {
                blooms = await Task.detached(priority: .userInitiated) { GoalBlooms.load() }.value
            }
        }
        .onAppear {
            WKInterfaceDevice.current().play(.success)
            AccessibilityNotification.Announcement(W.water(party.ml) + ". " + W.tr("Cíl pití splněn", "Water goal reached")).post()
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private func moment(_ t: Double, _ size: CGSize) -> some View {
        let scale = size.width / GoalStage.width
        var stage = GoalStage()
        stage.dark = true
        stage.from = party.from
        stage.home = GoalBox(x: 160, y: Self.top + size.height / scale + 12, w: 73, h: 73)
        let scene = party.scene, blooms = blooms
        return ZStack(alignment: .bottom) {
            Canvas { [stage] context, _ in
                context.scaleBy(x: scale, y: scale)
                context.translateBy(x: 0, y: -Self.top)
                scene.draw(GoalPen(context, blooms: blooms), stage, t)
            }
            .opacity(ramp(0, 0.1, t) * (1 - ramp(scene.length - 0.12, scene.length, t)))
            // The iPhone's octopus squeezes the page; here the page would only show through its water.
            .background(Color(hex: 0x2B2452).opacity(scene == .octopus ? ramp(0, 0.3, t) * (1 - ramp(scene.length - 0.35, scene.length, t)) : 0))
            // Under the figure: above it there is no room on a watch.
            words
                .padding(.bottom, W.small ? 12 : 14)
                .padding(.top, 34)
                .frame(maxWidth: .infinity)
                .background(LinearGradient(stops: [.init(color: Color(hex: 0x0A2A45).opacity(0), location: 0), .init(color: Color(hex: 0x0A2A45).opacity(0.82), location: 0.45),
                                                   .init(color: Color(hex: 0x0A2A45).opacity(0.82), location: 1)], startPoint: .top, endPoint: .bottom))
                .opacity(scene.words(t))
        }
    }

    private var words: some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                let amount = W.imperial ? W.water(party.ml).replacingOccurrences(of: " fl oz", with: "") : W.number(party.ml)
                Text(amount).font(W.serif(W.small ? 32 : 36))
                Text(W.imperial ? "fl oz" : "ml").font(W.serif(W.small ? 18 : 20))
            }
            .frame(height: W.small ? 33 : 37)
            Text(W.tr("Cíl pití splněn", "Water goal reached")).font(.system(size: W.small ? 14 : 15, weight: .bold))
        }
        .foregroundStyle(Color(hex: 0xF4FCFF))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}
