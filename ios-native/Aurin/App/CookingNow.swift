import Foundation
import Observation
import UserNotifications

/// One countdown of the cooking screen. It counts to a moment in time, so it is
/// right after the phone slept or the app was closed.
struct CookTimer: Codable, Equatable, Identifiable {
    var id = UUID()
    let label: String
    let step: Int
    /// The whole length, for the ring.
    var total: Double
    var ends: Date?
    /// Paused with this much left.
    var left: Double = 0

    func remaining(_ now: Date) -> Double { ends.map { max(0, $0.timeIntervalSince(now)) } ?? left }
    func isDone(_ now: Date) -> Bool { ends != nil && remaining(now) <= 0 }
    var paused: Bool { ends == nil }
}

/// The dish on the stove: where the cook is, its timers and what was missing.
/// Kept on the phone, so it is there after a call, a crash or another app.
struct CookSession: Codable, Equatable {
    let dish: PlannedDish
    let date: String
    let meal: String
    /// As planned, before anything was missing.
    let planned: CookBatch
    let plannedGuide: CookGuide
    /// The steps for what is really cooked now.
    var guide: CookGuide
    var changes: [CookChange] = []
    /// -1 is the list of ingredients.
    var step = -1
    var timers: [CookTimer] = []
    /// Steps whose temperature the cook confirmed.
    var checked: Set<Int> = []
    /// The cooked side as weighed, in grams.
    var cookedSide: Double? = nil
    /// Ingredients ready on the counter.
    var ready: Set<Int> = []
    /// My part of the boxes (MealPlanStore.shares) when the cooking started; `planned` counts with it.
    var shares: [String: Double]? = nil
    var finished = false
    var startedAt = Date()

    var outcome: CookOutcome { planned.outcome(plannedGuide, changes: changes) }
    var current: CookGuide.Step? { guide.steps.indices.contains(step) ? guide.steps[step] : nil }

    /// The user's plate tonight after the changes, nil when the plan's numbers still hold or are not known.
    func plate(_ changes: [CookChange]? = nil) -> CookGuide.Per100? {
        var other = self
        if let changes { other.changes = changes }
        return other.myPlate
    }

    private var myPlate: CookGuide.Per100? {
        guard !changes.isEmpty, let kcal = dish.eatKcal, let protein = dish.eatProtein, let carbs = dish.eatCarbs, let fat = dish.eatFat,
              let before = planned.meals.first?.eaters.first(where: { $0.id == Eater.me }), before.base > 0 else { return nil }
        let outcome = outcome
        guard let after = outcome.batch.meals.first?.eaters.first(where: { $0.id == Eater.me }) else { return nil }
        var sum = CookGuide.Per100(kcal: kcal, protein: protein, carbs: carbs, fat: fat)
        if let values, let a = dish.kcal, let b = dish.protein, let c = dish.carbs, let d = dish.fat {
            sum = CookGuide.Per100(kcal: kcal + (values.kcal - a) * before.base, protein: protein + (values.protein - b) * before.base,
                                   carbs: carbs + (values.carbs - c) * before.base, fat: fat + (values.fat - d) * before.base)
        } else if values == nil, changes.contains(where: { $0.kind != .less }) { return nil }
        // Less of the side only.
        if after.carb < before.carb, let side = plannedGuide.ingredients.first(where: { $0.kind == "carb" }), let per = side.per100, planned.carbServings > 0 {
            let less = (before.carb - after.carb) * side.exact / planned.carbServings / 100
            sum = CookGuide.Per100(kcal: sum.kcal - per.kcal * less, protein: sum.protein - per.protein * less, carbs: sum.carbs - per.carbs * less, fat: sum.fat - per.fat * less)
        }
        let by = min(1, after.base / before.base)
        return CookGuide.Per100(kcal: max(0, sum.kcal * by), protein: max(0, sum.protein * by), carbs: max(0, sum.carbs * by), fat: max(0, sum.fat * by))
    }

    /// What one serving gives now, nil when nothing changed or it is not known.
    var values: CookGuide.Per100? {
        guard changes.contains(where: { $0.kind != .less }) || changes.contains(where: { change in
            plannedGuide.ingredients.first { $0.id == change.ingredient }.map { ["fat", "extra"].contains($0.kind) } ?? false
        }) else { return nil }
        return CookBatch.nutrition(dish, guide: plannedGuide, batch: planned, changes: changes)
    }
}

@MainActor
@Observable
final class CookingNow {
    static let shared = CookingNow()
    private static let key = "cooking.session.v1"
    /// A pot left longer than this is not being cooked any more.
    private static let keeps: TimeInterval = 12 * 3600

    private(set) var session: CookSession? { didSet { keep() } }
    /// Notifications are off: a timer rings only while the app is open.
    private(set) var silent = false
    private let defaults: UserDefaults
    private let notifies: Bool

    init(defaults: UserDefaults = .standard, notifies: Bool = true) {
        self.defaults = defaults
        self.notifies = notifies
        if let data = defaults.data(forKey: Self.key), let kept = try? JSONDecoder().decode(CookSession.self, from: data),
           !kept.finished, Date().timeIntervalSince(kept.startedAt) < Self.keeps { session = kept }
    }

    private func keep() {
        if let session, let data = try? JSONEncoder().encode(session) { defaults.set(data, forKey: Self.key) } else { defaults.removeObject(forKey: Self.key) }
    }

    func isCooking(_ dish: String, _ date: String) -> Bool { session.map { $0.dish.id == dish && $0.date == date && !$0.finished } ?? false }

    func start(_ session: CookSession) {
        stop()
        self.session = session
    }

    func stop() {
        for timer in session?.timers ?? [] { cancelNotification(timer) }
        session = nil
    }

    func go(_ step: Int) { session?.step = step }
    func finish() {
        for timer in session?.timers ?? [] { cancelNotification(timer) }
        session?.timers = []
        session?.finished = true
    }
    func confirm(_ step: Int, _ on: Bool) { if on { session?.checked.insert(step) } else { session?.checked.remove(step) } }
    func toggleReady(_ id: Int) {
        guard session != nil else { return }
        if session!.ready.contains(id) { session!.ready.remove(id) } else { session!.ready.insert(id) }
    }
    func weigh(_ grams: Double) { session?.cookedSide = max(0, grams) }

    /// The recipe after something was missing; `guide` is for the new servings.
    func apply(_ changes: [CookChange], guide: CookGuide) {
        session?.changes = changes
        session?.guide = guide
        session?.cookedSide = nil
    }

    // MARK: Timers

    func startTimer(_ label: String, seconds: Double, step: Int) {
        let timer = CookTimer(label: label, step: step, total: seconds, ends: Date().addingTimeInterval(seconds))
        session?.timers.append(timer)
        notify(timer)
    }

    func pause(_ id: UUID) {
        change(id) { timer in
            timer.left = timer.remaining(Date())
            timer.ends = nil
        }
    }

    func resume(_ id: UUID) { change(id) { $0.ends = Date().addingTimeInterval($0.left) } }

    func addMinute(_ id: UUID) {
        change(id) { timer in
            if timer.ends != nil {
                let left = timer.remaining(Date()) + 60
                timer.ends = Date().addingTimeInterval(left)
                timer.total = max(timer.total, left)
            } else {
                timer.left += 60
                timer.total = max(timer.total, timer.left)
            }
        }
    }

    func dismiss(_ id: UUID) {
        guard let timer = session?.timers.first(where: { $0.id == id }) else { return }
        cancelNotification(timer)
        session?.timers.removeAll { $0.id == id }
    }

    private func change(_ id: UUID, _ body: (inout CookTimer) -> Void) {
        guard let i = session?.timers.firstIndex(where: { $0.id == id }), var timer = session?.timers[i] else { return }
        body(&timer)
        session?.timers[i] = timer
        cancelNotification(timer)
        if timer.ends != nil { notify(timer) }
    }

    /// The phone rings also when it is locked or another app is open. Asked for
    /// with the first timer, when it is clear what it is for.
    private func notify(_ timer: CookTimer) {
        guard notifies, let ends = timer.ends, ends > Date() else { return }
        let content = UNMutableNotificationContent()
        content.title = timer.label
        content.body = L10n.tr("Čas vypršel")
        content.sound = .default
        content.interruptionLevel = .timeSensitive
        let id = Self.notification(timer.id), seconds = ends.timeIntervalSinceNow
        Task {
            let center = UNUserNotificationCenter.current()
            silent = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) != true
            guard !silent else { return }
            // Paused or cancelled while the question was open.
            guard self.session?.timers.first(where: { $0.id == timer.id })?.ends == ends else { return }
            try? await center.add(UNNotificationRequest(identifier: id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(1, seconds), repeats: false)))
        }
    }

    private func cancelNotification(_ timer: CookTimer) {
        guard notifies else { return }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.notification(timer.id)])
    }

    private static func notification(_ id: UUID) -> String { "aurin-cook-" + id.uuidString }
}
