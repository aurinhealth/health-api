import SwiftUI

// The short warm-up before and stretching after a ride, run or swim on Today's
// timeline (src/sport-routines.js). What is done or skipped stays on this
// phone, for each workout, day and kind.

/// One sport's routines for today: the warm-up while its workout is planned,
/// the stretching once it is done.
struct SportRoutines: Decodable, Equatable {
    var warmup: GymStretching? = nil
    var stretching: GymStretching? = nil
}

/// A row of the timeline: the routine of one workout.
struct SportRoutine: Equatable, Identifiable {
    enum State: Equatable {
        case open
        /// Some moves done: how many.
        case partly(Int)
        case done, skipped
    }

    let kind: GymRoutineKind
    /// ride, run or swim.
    let sport: String
    /// The workout's PlanItem.id.
    let workout: String
    let date: String
    let routine: GymStretching
    /// Minutes after midnight a warm-up starts at, nil without the workout's time.
    var start: Int? = nil

    var id: String { "routine|" + kind.id + "|" + workout }
    fileprivate var logKey: String { date + "|" + id }

    /// The moves done, by their ids.
    func done(_ log: String) -> Set<String> {
        Set(SportRoutineLog.read(log)[logKey] ?? []).intersection(routine.items.map(\.id))
    }

    func state(_ log: String) -> State {
        if SportRoutineLog.read(log)[logKey]?.contains(SportRoutineLog.skipped) == true { return .skipped }
        let count = done(log).count
        return count == 0 ? .open : count == Set(routine.items.map(\.id)).count ? .done : .partly(count)
    }

    /// The stretching of today's done workouts, in the order of the day.
    static func stretching(in today: TodaySnapshot) -> [SportRoutine] {
        today.plan.compactMap { item in
            guard item.kind == "workout", item.done, let sport = item.sport, let routine = today.sportRoutines?[sport]?.stretching else { return nil }
            return SportRoutine(kind: .stretching, sport: sport, workout: item.id, date: today.date, routine: routine)
        }
    }

    /// The warm-up of a workout that can still start; none under one eased for the day.
    static func warmup(for item: TodaySnapshot.PlanItem, in today: TodaySnapshot) -> SportRoutine? {
        guard item.kind == "workout", !item.done, item.status == "planned", item.eased == nil,
              let sport = item.sport, let routine = today.sportRoutines?[sport]?.warmup else { return nil }
        let start = DayTimelineRows.minutes(item.time ?? item.session?.time).map { ($0 - routine.minutes + 24 * 60) % (24 * 60) }
        return SportRoutine(kind: .warmup, sport: sport, workout: item.id, date: today.date, routine: routine, start: start)
    }
}

/// The moves done and the routines skipped, as JSON under one key: the
/// routine's day, kind and workout → its moves' ids.
enum SportRoutineLog {
    static let key = "today.sport.routines"
    fileprivate static let skipped = "#skipped"

    fileprivate static func read(_ log: String) -> [String: [String]] {
        (try? JSONDecoder().decode([String: [String]].self, from: Data(log.utf8))) ?? [:]
    }

    static func adding(_ move: String, to routine: SportRoutine, in log: String) -> String {
        change(routine, in: log) { $0.contains(move) ? $0 : $0 + [move] }
    }

    /// Skipped for the day, or back with what was done before.
    static func skipping(_ routine: SportRoutine, _ on: Bool, in log: String) -> String {
        change(routine, in: log) { $0.filter { $0 != skipped } + (on ? [skipped] : []) }
    }

    /// Only the day of the last change is kept: a routine is offered on its day alone.
    private static func change(_ routine: SportRoutine, in log: String, _ edit: ([String]) -> [String]) -> String {
        var all = read(log).filter { $0.key.hasPrefix(routine.date + "|") }
        all[routine.logKey] = edit(all[routine.logKey] ?? [])
        guard let data = try? JSONEncoder().encode(all) else { return log }
        return String(decoding: data, as: UTF8.self)
    }

    /// Skip in the push after a workout (StretchPush): the stretching of the sport's workouts done so far.
    static func skipStretching(sport: String, in today: TodaySnapshot) {
        let defaults = UserDefaults.standard
        defaults.set(SportRoutine.stretching(in: today).filter { $0.sport == sport }
            .reduce(defaults.string(forKey: key) ?? "") { skipping($1, true, in: $0) }, forKey: key)
    }
}

extension GymRoutineKind {
    /// "Ride, Run, Gym", "All sports" or "Off", in the app's order of the sports.
    static func sportsValue(_ isOn: (String) -> Bool) -> String {
        let on = GymPreferences.routineSportNames.filter { isOn($0.id) }
        if on.isEmpty { return L10n.tr("Vypnuto") }
        if on.count == GymPreferences.routineSportNames.count { return L10n.tr("Všechny sporty") }
        return on.map { L10n.tr($0.name) }.joined(separator: ", ")
    }
}

extension GymPreferences {
    static let routineSportNames = [(id: "ride", name: "Kolo"), (id: "run", name: "Běh"), (id: "swim", name: "Plavání"), (id: "strength", name: "Posilovna")]

    /// Whether the sport has the warm-up or stretching; the gym's is its own switch.
    func isOn(_ kind: GymRoutineKind, sport: String) -> Bool {
        sport == "strength" ? isOn(kind) : routineSports?[kind.id]?[sport] ?? (sport != "swim")
    }

    mutating func turn(_ kind: GymRoutineKind, sport: String, _ on: Bool) {
        guard sport == "strength" else {
            var sports = routineSports ?? [:]
            sports[kind.id, default: [:]][sport] = on
            routineSports = sports
            return
        }
        if kind == .warmup { warmup = on } else { stretching = on }
    }

    /// The same change for the server.
    static func change(_ kind: GymRoutineKind, sport: String, _ on: Bool) -> JSONObject {
        sport == "strength" ? [kind.id: .bool(on)] : ["routineSports": .object([kind.id: .object([sport: .bool(on)])])]
    }
}
