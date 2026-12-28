import ActivityKit
import AppIntents
import Foundation

/// The gym Live Activity (lock screen and Dynamic Island) while Posilovna
/// naživo or Režim tréninku is open: the rest counting down with the next set,
/// then the set itself with "Série hotová". The app fills every text in its
/// language (GymLiveActivity); the widget extension only draws them.
struct GymActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// "Posilovna, 3 z 5 cviků".
        var header: String
        /// The set now, or after the rest: "Dřep".
        var exercise: String
        /// "série 3 ze 4" (or "rozcvička").
        var setLabel: String
        /// "80 kg × 8".
        var load: String
        /// The two parts of the load for the Dynamic Island: "80 kg" (nil without a
        /// weight) and "8".
        var weight: String?
        var reps: String?
        /// "3/4" of a work set (nil for a warm-up or a drop set).
        var setShort: String?
        /// The next exercise: "Bench, 60 kg × 10".
        var then: String?
        /// The sheet row of the set, for Série hotová.
        var row: Int?
        /// Each exercise's share of sets done, 0…1.
        var segments: [Double]
        var heartRate: Int?
        var kcal: Int?
        var restStart: Date?
        var restEnd: Date?
        /// A part of the day on screen (warm-up, cardio, stretching) in place
        /// of a set: "Cardio, Exercise bike", what it holds ("Zone 2", the
        /// move), its clock (counting down to `partEnd`, else up from
        /// `partStart`) and its button ("Done"). Nil during the exercises.
        var part: String? = nil
        var partDetail: String? = nil
        var partStart: Date? = nil
        var partEnd: Date? = nil
        var partDone: String? = nil
        /// The workout's name ("Upper body strength").
        var title: String? = nil
    }

    /// When the workout started (the running clock).
    var startedAt: Date
    var labels: Labels

    /// The fixed words, in the app's language.
    struct Labels: Codable, Hashable {
        var rest: String
        var next: String
        var then: String
        var plus: String
        var skipRest: String
        var skip: String
        var setDone: String
        /// "total" after the workout's clock ("23:41 total").
        var total: String = "total"
    }
}

/// What a button of the Live Activity asks for.
enum GymActivityAction: Equatable {
    case extend
    case skip
    case complete(row: Int)
    /// The part of the day on screen is done.
    case partDone
}

/// The open workout screen handles the buttons; the intents run in the app's
/// process (LiveActivityIntent), where the screen set this handler.
/// A button tapped while no screen listens (the app started cold from the
/// Live Activity) waits a minute for the screen instead of doing nothing.
@MainActor
enum GymActivityInbox {
    static var handler: ((GymActivityAction) -> Void)? {
        didSet {
            guard let handler, let waiting else { return }
            self.waiting = nil
            if Date().timeIntervalSince(waiting.at) < 60 { handler(waiting.action) }
        }
    }
    private static var waiting: (action: GymActivityAction, at: Date)?

    /// Waits until the lock screen shows what the action changed (set by GymLiveActivity).
    static var shown: (@MainActor () async -> Void)?

    /// The action, and then its update on the lock screen: on a locked phone iOS
    /// lets the app sleep once the button's intent returns, and an update still
    /// on its way showed only with the next tap (simulator test 2026-12-24).
    static func run(_ action: GymActivityAction) async {
        send(action)
        // The open screen saves the set in a task of its own: let it start.
        for _ in 0..<3 { await Task.yield() }
        await shown?()
    }

    static func send(_ action: GymActivityAction) {
        if let handler { handler(action) } else { waiting = (action, Date()) }
    }
}

struct GymRestExtendIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Prodloužit pauzu"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        await GymActivityInbox.run(.extend)
        return .result()
    }
}

struct GymRestSkipIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Přeskočit pauzu"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        await GymActivityInbox.run(.skip)
        return .result()
    }
}

struct GymSetDoneIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Série hotová"
    static let isDiscoverable = false

    @Parameter(title: "Řádek")
    var row: Int

    init() {}
    init(row: Int) { self.row = row }

    func perform() async throws -> some IntentResult {
        let row = row
        await GymActivityInbox.run(.complete(row: row))
        return .result()
    }
}

struct GymPartDoneIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Část hotová"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        await GymActivityInbox.run(.partDone)
        return .result()
    }
}
