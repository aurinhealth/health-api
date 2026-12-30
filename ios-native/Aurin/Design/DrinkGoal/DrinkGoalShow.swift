import SwiftUI

/// The celebration of the water goal, from wherever the drink was logged. It
/// plays in its own window over the app, so an open sheet or the "+" card
/// does not cover it.
@MainActor
@Observable
final class DrinkGoalShow {
    static let shared = DrinkGoalShow()

    struct Party {
        let scene: GoalScene
        /// Only the words, without the scene (Reduce Motion, Low Power Mode, the figure's motion off).
        let quiet: Bool
        /// What was drunk, as it counts to the goal.
        let ml: Double
        let from: Double
        /// The drink that reached the goal, for Undo.
        let drink: Int?
        /// The figure on the page, nil when it is not on the screen.
        let home: CGRect?
        let cards: [CGRect]
        let start: Date
        var blooms: GoalBlooms?

        /// Long enough to read the words (Petr 2026-12-30).
        static let quietLength = 2.6
        /// The words go in its last moment.
        static let quietFade = 0.28
        var length: Double { quiet ? Self.quietLength : scene.length }
        func time(_ now: Date) -> Double { now.timeIntervalSince(start) }
    }

    private(set) var party: Party?
    /// The drink taken back during the celebration, so the card that logged it stops offering Undo too.
    private(set) var takenBack: Int?

    /// The figure is in the scene, not on its card.
    var figureAway: Bool { party.map { !$0.quiet && $0.scene != .line } ?? false }
    /// The words belong on the drinks card, over its amount.
    var wordsOnCard: Bool { party.map { $0.quiet && $0.home != nil } ?? false }

    @ObservationIgnored private var window: DrinkGoalWindow?
    @ObservationIgnored private var run: Task<Void, Never>?
    /// The drink being celebrated, also in the moment before the scene starts.
    @ObservationIgnored private var waiting: Int?
    @ObservationIgnored private var undo: (Int) -> Void = { _ in }

    /// The drink `drink` brought `day` to its goal; plays once for each day.
    /// `tab`: the page under it, nil when another page is over it. `covered`: the "+" card lies over the page.
    func play(day: String, ml: Double, target: Double, before: Double, drink: Int?, tab: AppTab?, covered: Bool, undo: @escaping (Int) -> Void) {
        guard !DrinkGoalRule.celebrated(day) else { return }
        stop()
        self.undo = undo
        takenBack = nil
        waiting = drink
        let defaults = UserDefaults.standard
        let figure = DrinkFigureKind.from(defaults.string(forKey: DrinkFigureKind.storageKey) ?? "")
        let scene = GoalScene(rawValue: figure.rawValue) ?? .whale
        run = Task { [weak self] in
            var heads: GoalBlooms?
            if scene == .flower { heads = await Task.detached(priority: .userInitiated) { GoalBlooms.load() }.value }
            // A pick from the icon's menu logs the drink while the app is still opening.
            for _ in 0..<30 where Self.mainWindow == nil && !Task.isCancelled { try? await Task.sleep(for: .seconds(0.1)) }
            // The sheet the drink came from closes first.
            let sheet = Self.mainWindow?.rootViewController?.presentedViewController != nil
            try? await Task.sleep(for: .seconds(sheet ? 0.45 : 0.05))
            guard let self, !Task.isCancelled, let main = Self.mainWindow, let windowScene = main.windowScene,
                  DrinkGoalRule.first(day) else { return }
            // Under the "+" card nobody would see words written on the page.
            let still = Self.still || scene == .line
            let places = still && covered ? nil : tab.map { DrinkGoalPlaces.shared.visible(tab: $0, screen: main.bounds) }
            let home = places?.figure
            // The line celebrates on its card; off the screen only the words are left of it.
            let quiet = Self.still || (scene == .line && home == nil)
            let party = Party(scene: scene, quiet: quiet, ml: ml, from: min(1, before / target), drink: drink,
                              home: home, cards: places?.cards ?? [], start: Date(), blooms: heads)
            self.party = party
            // On the card the words need no window.
            if !(quiet && home != nil) { self.window = DrinkGoalWindow(party: party, show: self, scene: windowScene, main: main) }
            AccessibilityNotification.Announcement(Units.volumeText(ml) + ". " + L10n.tr("Cíl pití splněn")).post()
            try? await Task.sleep(for: .seconds(party.length))
            guard !Task.isCancelled else { return }
            self.close()
        }
    }

    /// A tap anywhere: straight back to the app.
    func skip() {
        guard party != nil else { return }
        stop()
    }

    func takeBack() {
        guard let drink = party?.drink else { return skip() }
        undo(drink)
        undone(drink)
    }

    /// A drink was taken back, here or on its card.
    func undone(_ drink: Int) {
        guard waiting == drink else { return }
        takenBack = drink
        stop()
    }

    private func stop() {
        run?.cancel()
        run = nil
        close()
    }

    /// The words without the scene. With VoiceOver too: the goal is announced, and the
    /// scene would hold the screen for seconds with nothing to hear.
    private static var still: Bool {
        UIAccessibility.isVoiceOverRunning || UIAccessibility.isReduceMotionEnabled || LowPower.shared.on || UserDefaults.standard.object(forKey: DrinkFigureKind.animateKey) as? Bool == false
    }

    private func close() {
        waiting = nil
        window?.isHidden = true
        window = nil
        if party != nil { party = nil }
    }

    private static var mainWindow: UIWindow? {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }?
            .windows.first { $0.windowLevel == .normal && !$0.isHidden && !($0 is DrinkGoalWindow) }
    }
}

/// Where the drink figure and the cards stand on each page, in the window's
/// points. Not observed: it changes with every point of scrolling.
@MainActor
final class DrinkGoalPlaces {
    static let shared = DrinkGoalPlaces()
    private struct Place { let owner: UUID, frame: CGRect }
    private var figures: [WidgetPanel: Place] = [:]
    private var cards: [WidgetPanel: [String: Place]] = [:]

    /// `card`: nil for the figure itself.
    func put(_ frame: CGRect, card: String?, on panel: WidgetPanel, owner: UUID) {
        let place = Place(owner: owner, frame: frame)
        if let card { cards[panel, default: [:]][card] = place } else { figures[panel] = place }
    }

    /// Only the view that put it there takes it away: its replacement may have come first.
    func remove(card: String?, on panel: WidgetPanel, owner: UUID) {
        if let card {
            if cards[panel]?[card]?.owner == owner { cards[panel]?[card] = nil }
        } else if figures[panel]?.owner == owner {
            figures[panel] = nil
        }
    }

    /// What of it can be seen on the open page.
    func visible(tab: AppTab, screen: CGRect) -> (figure: CGRect?, cards: [CGRect]) {
        let panels: [WidgetPanel] = [.today, .health, .training, .food]
        guard let panel = panels.first(where: { $0.tab == tab }) else { return (nil, []) }
        let inside = screen.insetBy(dx: 0, dy: 50)
        var figure = figures[panel]?.frame
        if let frame = figure, !inside.contains(CGPoint(x: frame.midX, y: frame.midY)) { figure = nil }
        let shown = (cards[panel] ?? [:]).values.map(\.frame).filter { Self.carries($0, screen) }.sorted { $0.minY < $1.minY }
        return (figure, shown)
    }

    /// A wide card of a usual height that can be seen.
    private static func carries(_ card: CGRect, _ screen: CGRect) -> Bool {
        guard card.width > screen.width * 0.7, card.height > 30, card.height < 390 else { return false }
        return card.maxY > 70 && card.minY < screen.height * 0.9
    }
}

/// Lies over the whole app and lets touches through where the app can be seen.
final class DrinkGoalWindow: UIWindow {
    private let party: DrinkGoalShow.Party
    private weak var show: DrinkGoalShow?

    init(party: DrinkGoalShow.Party, show: DrinkGoalShow, scene: UIWindowScene, main: UIWindow) {
        self.party = party
        self.show = show
        super.init(windowScene: scene)
        frame = main.frame
        windowLevel = .normal + 1
        overrideUserInterfaceStyle = main.traitCollection.userInterfaceStyle
        let host = UIHostingController(rootView: DrinkGoalView(party: party, show: show, main: main).environment(\.locale, L10n.locale))
        host.view.backgroundColor = .clear
        rootViewController = host
        isHidden = false
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    /// The app under it keeps the keyboard and the status bar.
    override var canBecomeKey: Bool { false }

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        // While the scene hides the app a tap only ends it: nobody taps blind into the page under it.
        let place = GoalFit(size: bounds.size)
        if !party.quiet, party.scene != .line, party.scene.covers(party.time(Date())) || place.undo.insetBy(dx: -6, dy: -6).contains(point) {
            return super.hitTest(point, with: event)
        }
        if event?.type == .touches, !party.quiet { DispatchQueue.main.async { [weak show] in show?.skip() } }
        return nil
    }
}

/// How the scene's 393 × 852 points lie on this screen: as tall as the
/// screen, centred; a wider screen shows more at both sides.
struct GoalFit {
    let scale: Double
    let shift: Double
    let bleed: Double

    init(size: CGSize) {
        scale = max(size.height, 1) / GoalStage.height
        bleed = max(0, (size.width / scale - GoalStage.width) / 2)
        shift = (size.width - GoalStage.width * scale) / 2
    }

    func box(_ frame: CGRect) -> GoalBox {
        GoalBox(x: (frame.minX - shift) / scale, y: frame.minY / scale, w: frame.width / scale, h: frame.height / scale)
    }

    /// "Undo" at the bottom on the right, at least 44 pt tall.
    var undo: CGRect {
        let width = min(206 * scale, 260), height = max(47 * scale, 44)
        return CGRect(x: shift + 352 * scale - width, y: 813 * scale - height, width: width, height: height)
    }

    /// Without the figure on the page the scene comes from under the bottom edge.
    static let below = GoalBox(x: 160, y: 900, w: 73, h: 73)
}
