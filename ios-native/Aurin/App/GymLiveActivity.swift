import ActivityKit
import Foundation

/// The gym Live Activity (Shared/GymActivity.swift) from Posilovna naživo and
/// Režim tréninku: started with the first set to show, updated as sets and
/// rests change, ended when the screen closes or no set is left. The rest's
/// end is the activity's stale date, so the lock screen turns to the next set
/// on time even while the app sleeps.
@MainActor
enum GymLiveActivity {
    private static var activity: Activity<GymActivityAttributes>?
    private static var last: GymActivityAttributes.ContentState?
    private static var lastUpdate = Date.distantPast
    /// The last refused start: a heart rate tick tries again at most every 15 s.
    private static var lastAttempt = Date.distantPast
    /// The update on its way to the lock screen: its buttons wait for it.
    private static var sending: Task<Void, Never>?
    /// The user swiped the activity away: no new one until the workout ends.
    private static var dismissed = false

    /// The day as it is now. `focus` is the exercise on screen (Režim
    /// tréninku), else the first one with a set left. `quiet` (a new heart
    /// rate) updates at most every 15 s, to stay within iOS's budget.
    /// A part of the day on screen (Režim tréninku): its name, what it holds,
    /// its clock and the button that ends it.
    struct Part: Equatable {
        var title: String
        var detail: String?
        var start: Date?
        var end: Date?
        var done: String
    }

    /// The weight and reps a set to come shows on the workout's screen: the
    /// set at hand with what its fields hold (typed before the set), the
    /// others as their rows show them. nil: as the set before was done (carried).
    typealias Shown = (GymSet, GymExercise) -> (kg: String?, reps: String?)?

    static func sync(day: GymDay?, focus: Int? = nil, restStart: Date?, restEnd: Date?, part: Part? = nil, title: String? = nil,
                     shown: Shown? = nil, quiet: Bool = false) {
        guard let day, let state = state(day, focus: focus, restStart: restStart, restEnd: restEnd, part: part, title: title, shown: shown) else { end(); return }
        guard state != last else { return }
        GymActivityInbox.shown = { _ = await Self.sending?.value }
        // Swiped away on the lock screen: it stays away for this workout.
        if activity?.activityState == .dismissed { dismissed = true; activity = nil }
        guard !dismissed else { return }
        if quiet && Date().timeIntervalSince(max(lastUpdate, lastAttempt)) < 15 { return }
        GymRestShared.set(state.restEnd)
        // A part counting down turns stale at its end, as a rest does.
        let content = ActivityContent(state: state, staleDate: state.restEnd ?? state.partEnd)
        // The app closed by iOS mid-workout and opened again (by the watch, in
        // the background): its activity is still on screen, taken up again.
        if activity == nil { activity = Activity<GymActivityAttributes>.activities.first(where: Self.alive) }
        // Stale (the rest ran out on the lock screen) is still the same
        // activity: updated, never a second one under it.
        if let activity, alive(activity) {
            last = state
            lastUpdate = Date()
            // One after another, so an older state never lands last.
            let before = sending
            sending = Task {
                _ = await before?.value
                await activity.update(content)
            }
            return
        }
        activity = nil
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        endOrphans()
        // The clock of the recording, the same as the screen's Čas.
        let attributes = GymActivityAttributes(startedAt: LiveWorkout.shared.clockStart ?? day.startedAt ?? Date(), labels: labels)
        // Only once it is on screen does this state count as sent: a request
        // refused (the app in the background) is tried again with the next sync,
        // not only when the set changes (the Dynamic Island stayed empty, Petr 2026-11-28).
        lastAttempt = Date()
        do {
            activity = try Activity.request(attributes: attributes, content: content)
        } catch {
            print("GymLiveActivity request refused: \(error)")
        }
        if activity != nil {
            last = state
            lastUpdate = Date()
        }
    }

    private static func alive(_ activity: Activity<GymActivityAttributes>) -> Bool {
        activity.activityState == .active || activity.activityState == .stale
    }

    /// `all`: the workout's screen closed, so also one taken over from before
    /// iOS closed the app that no sync reached yet. Not from a sync with no set
    /// (the screen still loading after a relaunch): that one is still taken up.
    static func end(all: Bool = false) {
        GymRestShared.set(nil)
        last = nil
        dismissed = false
        lastAttempt = .distantPast
        if let current = activity { Task { await current.end(nil, dismissalPolicy: .immediate) } }
        activity = nil
        if all { endOrphans() }
    }

    /// Left from an app that closed mid-workout: no screen answers their buttons.
    static func endOrphans() {
        for other in Activity<GymActivityAttributes>.activities where other.id != activity?.id {
            Task { await other.end(nil, dismissalPolicy: .immediate) }
        }
    }

    static func state(_ day: GymDay, focus: Int?, restStart: Date?, restEnd: Date?, part: Part? = nil, title: String? = nil,
                      shown: Shown? = nil, now: Date = Date()) -> GymActivityAttributes.ContentState? {
        let list = day.exercises
        let open = list.indices.filter { list[$0].sets.contains { !$0.done } }
        let live = LiveWorkout.shared
        let segments = list.map { e in e.sets.isEmpty ? 0 : Double(e.sets.filter(\.done).count) / Double(e.sets.count) }
        let heartRate = live.running ? live.heartRate.map { Int($0.rounded()) } : nil
        let kcal = live.running ? live.kcal.map { Int($0.rounded()) } : nil
        // Every set done, a part still on (the stretching at the end): the part alone.
        guard let first = open.first else {
            guard let part else { return nil }
            return .init(header: L10n.tr("Posilovna"), exercise: "", setLabel: "", load: "", weight: nil, reps: nil, setShort: nil,
                         then: nil, row: nil, segments: segments, heartRate: heartRate, kcal: kcal, restStart: nil, restEnd: nil,
                         part: part.title, partDetail: part.detail, partStart: part.start, partEnd: part.end, partDone: part.done, title: title)
        }
        let index = focus.flatMap { open.contains($0) ? $0 : nil } ?? first
        let exercise = list[index]
        guard let set = exercise.sets.first(where: { !$0.done }) else { return nil }
        // In a superset its partner comes next, as on the screen (TrainingModeView.supersetTurn).
        let turn = TrainingModeView.supersetTurn(list, from: index).map(\.index).flatMap { $0 != index && open.contains($0) ? $0 : nil }
        let following = turn ?? open.first { $0 > index } ?? open.first { $0 != index }
        let then: String? = following.flatMap { i in list[i].sets.first { !$0.done }.map { list[i].name + ", " + load($0, in: list[i], shown: shown) } }
        let resting = part == nil && (restEnd.map { $0 > now } ?? false)
        return .init(
            header: L10n.tr("Posilovna") + ", " + exercisesLine(index + 1, of: list.count),
            exercise: exercise.name,
            setLabel: set.warmup ? L10n.tr("rozcvička") : set.drop ? L10n.tr("dropset") : setLine(set, of: exercise.workCount),
            load: load(set, in: exercise, shown: shown),
            weight: loadParts(set, in: exercise, shown: shown).weight,
            reps: loadParts(set, in: exercise, shown: shown).reps,
            setShort: set.warmup || set.drop ? nil : "\(set.number)/\(exercise.workCount)",
            then: then,
            row: part == nil ? set.row : nil,
            segments: segments,
            heartRate: heartRate,
            kcal: kcal,
            // The same rest keeps its start, so an unchanged state isn't sent again.
            restStart: resting ? (restStart ?? (last?.restEnd == restEnd ? last?.restStart : nil) ?? now) : nil,
            restEnd: resting ? restEnd : nil,
            part: part?.title, partDetail: part?.detail, partStart: part?.start, partEnd: part?.end, partDone: part?.done,
            title: title)
    }

    /// "80 kg × 8": what the set before was done with, else the plan. Without
    /// a weight "10 reps", never a bare "10" (617 C14).
    static func load(_ set: GymSet, in exercise: GymExercise, shown: Shown? = nil) -> String {
        let parts = loadParts(set, in: exercise, shown: shown)
        guard let weight = parts.weight else { return parts.reps.map { L10n.f("%@ opak.", $0) } ?? "" }
        return weight + " × " + (parts.reps ?? "")
    }

    /// "80 kg" and "8" of "80 kg × 8".
    /// shown: as the workout's screen shows it (Shown), else as carried.
    static func loadParts(_ set: GymSet, in exercise: GymExercise, shown: Shown? = nil) -> (weight: String?, reps: String?) {
        let carry = shown.map { $0(set, exercise) } ?? GymSessionMath.carried(set, in: exercise)
        let pounds = LiftUnits.pounds(exercise.name)
        let weight = LiftWeight.shown(carry?.kg ?? set.plannedKg ?? set.kg, machineLb: pounds).map { $0 + " " + LiftWeight.unit(machineLb: pounds) }
        return (weight, (carry?.reps ?? set.plannedReps ?? set.reps)?.nilIfBlank)
    }

    /// "3 z 5 cviků", "exercise 3 of 5".
    static func exercisesLine(_ n: Int, of total: Int) -> String {
        if L10n.isEnglish { return String(format: L10n.added("exercise %1$@ of %2$@"), String(n), String(total)) }
        return "\(n) \(preposition(total)) \(total) " + (total == 1 ? "cviku" : "cviků")
    }

    /// "série 3 ze 4" (by sides "série 2 ze 4, L"), "set 3 of 4".
    static func setLine(_ set: GymSet, of total: Int) -> String {
        // "P" (pravá) reads "R" in English (GymSides.letter).
        let side = set.side.map { ", " + GymSides.letter($0) } ?? ""
        if L10n.isEnglish { return String(format: L10n.added("set %1$@ of %2$@"), String(set.number), String(total)) + side }
        return "série \(set.number) \(preposition(total)) \(total)" + side
    }

    /// "z" or "ze" before a number as it is read: ze dvou, ze tří, ze čtyř,
    /// ze sedmi, ze dvanácti…, ze dvaceti…; z pěti, z osmi, z jedenácti.
    static func preposition(_ n: Int) -> String {
        let lead = n < 10 || (10...19).contains(n) ? n : (n % 100) / 10
        return [2, 3, 4, 7, 12, 13, 14, 17].contains(lead) ? "ze" : "z"
    }

    private static var labels: GymActivityAttributes.Labels {
        .init(rest: L10n.tr("Pauza"),
              next: L10n.pick("Další", "Next"),
              then: L10n.pick("Potom", "Then"),
              plus: "+30 s",
              skipRest: L10n.tr("Přeskočit pauzu"),
              skip: L10n.tr("Přeskočit"),
              setDone: L10n.tr("Série hotová"),
              total: L10n.pick("celkem", "total"))
    }
}
