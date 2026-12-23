import Foundation

// MARK: - History (GET /app/api/gym/history, src/strength-history.js strengthSessions)

/// The work sets of the last months by exercise and day, newest day first:
/// "minule 82,5 kg × 6", an exercise's history and the next suggested load.
struct GymHistory: Codable, Equatable {
    var exercises: [Exercise]

    struct Exercise: Codable, Equatable, Identifiable {
        let name: String
        let sessions: [Session]
        /// The server's weight for the next session (progressionDecision: the
        /// top of the range at the planned effort steps up, sets harder than
        /// planned hold), made from the newest session.
        var next: Next? = nil
        var id: String { name }
    }

    struct Next: Codable, Equatable {
        let kg: Double?
        let decision: String?
        /// The cable ratio kg is in (the exercise's newest known one), nil off cables.
        var ratio: Double? = nil
    }

    struct Session: Codable, Equatable, Identifiable {
        let date: String
        let sets: [Lift]
        var id: String { date }
    }

    /// One work set: kg (nil with body weight), reps, and the planned reps'
    /// lower end (and top) when there was a plan.
    struct Lift: Codable, Equatable {
        let kg: Double?
        let reps: Double?
        let target: Double?
        let rpe: Double?
        var top: Double? = nil
        /// The cable it was done on (1 full weight, 2 half), nil when not known.
        var ratio: Double? = nil
    }

    static let empty = GymHistory(exercises: [])

    /// A copy saved before the exercises were renamed, under the new names.
    var renamed: GymHistory {
        GymHistory(exercises: exercises.map { Exercise(name: ExerciseName.current($0.name), sessions: $0.sessions, next: $0.next) })
    }

    func exercise(_ name: String) -> Exercise? {
        exercises.first { $0.name == name }
    }

    /// The exercise's last session before the day.
    func last(_ name: String, before date: String) -> Session? {
        exercise(name)?.sessions.first { $0.date < date }
    }

    /// The exercises of the last workout before the day, in its order
    /// ("Zopakovat minulou").
    func lastWorkout(before date: String) -> [String] {
        let days: [String] = exercises.compactMap { (e: Exercise) -> String? in e.sessions.first { $0.date < date }?.date }
        guard let latest = days.max() else { return [] }
        return exercises.filter { (e: Exercise) -> Bool in e.sessions.first { $0.date < date }?.date == latest }.map(\.name)
    }

    /// The day of the last workout before the day (Prázdný trénink → Zopakovat minulou).
    func lastWorkoutDate(before date: String) -> String? {
        exercises.compactMap { (e: Exercise) -> String? in e.sessions.first { $0.date < date }?.date }.max()
    }

    /// Exercises done before the day, the most recent first (the search sheet).
    func recent(before date: String) -> [Exercise] {
        exercises.filter { (e: Exercise) -> Bool in e.sessions.contains { $0.date < date } }
    }
}

extension APIClient {
    func gymHistory(days: Int = 180) async throws -> GymHistory {
        try await get("/app/api/gym/history?days=\(days)")
    }

    /// The cable a past session was done on (1 full weight, 2 half): its sets
    /// and its stored sheet get it (src/routes-gym.js /gym/cable-ratio).
    func setCableRatio(date: String, exercise: String, ratio: Double) async throws {
        let _: JSONValue = try await send("/app/api/gym/cable-ratio", method: "POST",
                                          body: ["date": JSONValue.string(date), "exercise": .string(exercise), "ratio": .number(ratio)])
    }

    /// Calories of a flagged session: "estimate" (count the estimate), "device"
    /// (keep the watch's number) or nil (back to the automatic choice).
    func setEnergyChoice(activityId: String, date: String, choice: String?) async throws {
        let value: JSONValue = choice.map { JSONValue.string($0) } ?? JSONValue.null
        let body: JSONObject = ["activityId": .string(activityId), "date": .string(date), "choice": value]
        let _: JSONValue = try await send("/app/api/training/energy", method: "POST", body: body)
    }
}

/// The last history seen on the phone, so the suggestions work without signal.
/// Signing out deletes it.
enum GymHistoryCache {
    private static var url: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "gym-history.json")
    }

    static func save(_ history: GymHistory) {
        try? JSONEncoder().encode(history).write(to: url, options: .atomic)
    }

    static func load() -> GymHistory? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return (try? JSONDecoder().decode(GymHistory.self, from: data))?.renamed
    }

    static func clear() {
        try? FileManager.default.removeItem(at: url)
    }
}

extension AppModel {
    /// The server's history, else the one saved on the phone.
    func gymHistory() async -> GymHistory {
        if demo { return DemoGymHistory.history }
        do {
            let history = try await api.gymHistory()
            GymHistoryCache.save(history)
            return history
        } catch {
            return GymHistoryCache.load() ?? GymHistory.empty
        }
    }

    /// The day's lifting session that was done (the watch or Intervals.icu):
    /// its length and calories for the gym detail.
    /// A done activity got another type: the calendar, the week and Today again.
    func activityTypeChanged() async {
        let days = calendar.keys.sorted()
        if let first = days.first, let last = days.last { await loadCalendar(from: first, to: last, force: true) }
        await refreshTraining()
        await refresh()
    }

    /// The week's or Today's copy of a done calendar row, which carries the
    /// calorie check (the calendar does not).
    func doneSession(for activity: CalendarActivity) -> WeekSession? {
        guard activity.status == "done" else { return nil }
        let pool = (training?.sessions ?? []) + (today?.plan.compactMap { $0.session } ?? [])
        let sameDay = pool.filter { $0.date == activity.date && $0.status == "done" && $0.kind == "activity" }
        return sameDay.first { $0.id == activity.id }
            ?? sameDay.first { activity.activityId != nil && $0.activityId == activity.activityId }
            ?? sameDay.first { $0.sport == activity.sport && $0.time != nil && $0.time == activity.time }
    }

    /// The week's or Today's copy of a done session opened from elsewhere (the
    /// calendar's copy has no calorie check), else the session itself.
    func liveSession(_ session: WeekSession) -> WeekSession {
        let pool = (training?.sessions ?? []) + (today?.plan.compactMap { $0.session } ?? [])
        return pool.first { $0.id == session.id && $0.status == "done" } ?? session
    }

    /// The calories a calendar row counts with: the estimate once the user
    /// chose it for a flagged session (the calendar itself has the device's).
    /// The calories the row shows: the same number as the workout's detail
    /// (the week's session, after a merge or an edit), the calendar's own only
    /// without one (device test 604: 411 on the row, 285 in the detail).
    func countedKcal(_ activity: CalendarActivity) -> Double? {
        guard let session = doneSession(for: activity) else { return activity.kcal }
        if let estimate = session.kcalEstimate?.value, KcalChoiceStore.shared.choice(for: session) == "estimate" { return estimate }
        return session.kcal ?? activity.kcal
    }

    func doneStrengthSession(on date: String) -> WeekSession? {
        // One unpaired from the day's gym plan is not its session.
        let pick: (WeekSession) -> Bool = { $0.date == date && $0.sport == "strength" && $0.status == "done" && $0.kind == "activity" && $0.unpaired != true }
        if let found = training?.sessions?.first(where: pick) { return found }
        if let found = today?.plan.compactMap({ $0.session }).first(where: pick) { return found }
        if let day = calendar[date], let found = day.activities.first(where: { $0.sport == "strength" && $0.status == "done" && $0.unpaired != true }) { return found.session }
        return nil
    }
}

/// A few sessions for the sample data, so the suggestions show something.
enum DemoGymHistory {
    static let history = GymHistory(exercises: [
        GymHistory.Exercise(name: "Barbell Bench Press", sessions: [
            GymHistory.Session(date: "2026-09-24", sets: [lift(60, 6, 6), lift(60, 6, 6), lift(60, 6, 6), lift(60, 5, 6)]),
            GymHistory.Session(date: "2026-09-17", sets: [lift(57.5, 6, 6), lift(57.5, 6, 6), lift(57.5, 6, 6)])
        ]),
        GymHistory.Exercise(name: "Single-Arm Dumbbell Row", sessions: [
            GymHistory.Session(date: "2026-09-24", sets: [lift(24, 10, 10), lift(24, 10, 10), lift(24, 9, 10)])
        ])
    ] + lastWeek)

    /// The sample day's gym (DemoData.gymJSON) a week before, so Training
    /// mode's "Last time" column has numbers: by the sheet's names in Czech
    /// and in English (the English sample day translates the sheet).
    private static let lastWeek: [GymHistory.Exercise] = {
        let rows: [([String], [GymHistory.Lift])] = [
            (["Dřep", "Squat"], [lift(77.5, 3, 3), lift(77.5, 3, 3), lift(77.5, 3, 3), lift(77.5, 3, 3)]),
            (["Tlak na lavici", "Bench press"], [lift(60, 6, 6), lift(60, 6, 6), lift(60, 6, 6), lift(60, 6, 6)]),
            (["Přítahy", "Rows"], [lift(47.5, 8, 8), lift(47.5, 8, 8), lift(47.5, 8, 8), lift(47.5, 8, 8)]),
            (["Tlaky s jednoručkami nad hlavu", "Seated Dumbbell Shoulder Press"], [lift(15, 10, 10), lift(15, 10, 10), lift(15, 10, 10)]),
            (["Pallof Press"], [lift(10, 10, 10), lift(10, 10, 10), lift(10, 10, 10)])
        ]
        return rows.flatMap { row -> [GymHistory.Exercise] in
            row.0.map { GymHistory.Exercise(name: $0, sessions: [GymHistory.Session(date: "2026-10-01", sets: row.1)]) }
        }
    }()

    private static func lift(_ kg: Double, _ reps: Double, _ target: Double) -> GymHistory.Lift {
        GymHistory.Lift(kg: kg, reps: reps, target: target, rpe: nil)
    }
}

// MARK: - Coach

/// The suggested sets of an exercise: warm-ups ("R") and work sets.
struct GymSuggestion: Equatable {
    struct Planned: Equatable {
        let kg: Double?
        let reps: Int
    }

    var warmups: [Planned]
    var work: [Planned]
    var line: String
    /// Weights done on the exercise before and whether it is a stack machine:
    /// a server weight's warm-ups (APIToday.adjust) pick from them too.
    var known: [Double] = []
    var machine = false
}

/// Push, pull, legs or core: what the next exercise balances.
enum GymGroup: String {
    case push, pull, legs, core

    var label: String {
        switch self {
        case .push: return L10n.tr("tlaky")
        case .pull: return L10n.tr("záda")
        case .legs: return L10n.tr("nohy")
        case .core: return L10n.tr("střed těla")
        }
    }
}

struct GymNextPick: Identifiable, Equatable {
    let name: String
    let suggestion: GymSuggestion
    var id: String { name }
}

/// Simple progression from the stored history, on the phone: all work sets
/// at the target reps last time → +2.5 kg; otherwise the same weight again.
/// A set short of its reps takes 2.5 kg off the next one.
enum GymCoach {
    static let step = 2.5

    static func roundLoad(_ kg: Double) -> Double {
        max(0, (kg / step).rounded() * step)
    }

    /// The sheet's kg text: "85", "82.5".
    static func kgText(_ kg: Double) -> String { GymDay.kgText(kg) }

    /// kg as shown in the chosen unit: "82,5".
    static func shown(_ kg: Double, machineLb: Bool = false) -> String {
        LiftWeight.shown(kgText(kg), machineLb: machineLb) ?? kgText(kg)
    }

    static func firstNumber(_ text: String?) -> Int? { GymDay.firstNumber(text) }

    static func firstNumber(_ value: JSONValue?) -> Int? {
        if let n = value?.number { return Int(n) }
        return firstNumber(value?.string)
    }

    static func topKg(_ session: GymHistory.Session) -> Double? {
        session.sets.compactMap { $0.kg }.filter { $0 > 0 }.max()
    }

    /// The reps the sets aimed at: the plan's, else the first set's.
    static func target(_ session: GymHistory.Session) -> Int {
        if let t = session.sets.compactMap({ $0.target }).min(), t > 0 { return Int(t) }
        return Int(session.sets.first?.reps ?? 8)
    }

    static func allHit(_ session: GymHistory.Session) -> Bool {
        let t = target(session)
        return !session.sets.isEmpty && session.sets.allSatisfy { Int($0.reps ?? 0) >= t }
    }

    /// The server's rule (strength-intelligence.js progressionDecision): every
    /// set at the TOP of the planned range and at most one set at H or harder
    /// (the plan asks M of all but the last). Before, the bottom of the range
    /// was enough and the effort didn't count (Petr 2026-11-28).
    static func progressed(_ session: GymHistory.Session) -> Bool {
        let goal = session.sets.compactMap(\.top).max().map { Int($0) } ?? target(session)
        let hard = session.sets.filter { ($0.rpe ?? 0) >= 9 }.count
        return !session.sets.isEmpty && hard < 2 && session.sets.allSatisfy { Int($0.reps ?? 0) >= goal }
    }

    /// The server's next weight when it was made from this session.
    static func serverNext(_ name: String, history: GymHistory, last: GymHistory.Session) -> Double? {
        guard let exercise = history.exercise(name), exercise.sessions.first?.date == last.date else { return nil }
        return exercise.next?.kg
    }

    /// "60 × 8, 8" when every set had the weight, else each set "12,5×10, 15×8,
    /// 15×6": the heaviest weight with all the reps read as 15 × 10 for a first
    /// set of 12,5 (636 check).
    static func lastSets(_ session: GymHistory.Session, machineLb: Bool = false) -> String {
        let weights = Set(session.sets.map { $0.kg ?? 0 })
        if weights.count <= 1, let top = topKg(session) { return shown(top, machineLb: machineLb) + " × " + repsList(session) }
        return session.sets.map { (lift: GymHistory.Lift) -> String in
            let reps = String(Int(lift.reps ?? 0))
            if let kg = lift.kg, kg > 0 { return shown(kg, machineLb: machineLb) + "×" + reps }
            return reps
        }.joined(separator: ", ")
    }

    static func repsList(_ session: GymHistory.Session) -> String {
        session.sets.map { String(Int($0.reps ?? 0)) }.joined(separator: ", ")
    }

    /// "minule 82,5 kg × 6": the heaviest set of the last session.
    static func lastText(_ session: GymHistory.Session) -> String {
        if let top = topKg(session) {
            let reps = session.sets.first { $0.kg == top }?.reps ?? 0
            return L10n.f("minule %@ %@ × %@", shown(top), Units.weightUnit, String(Int(reps)))
        }
        return L10n.f("minule %@ opakování", repsList(session))
    }

    /// "80×8, 80×8, 82,5×6".
    static func setsLine(_ lifts: [GymHistory.Lift]) -> String {
        lifts.map { (lift: GymHistory.Lift) -> String in
            let reps = String(Int(lift.reps ?? 0))
            if let kg = lift.kg, kg > 0 { return shown(kg) + "×" + reps }
            return reps
        }.joined(separator: ", ")
    }

    /// The done work sets of an exercise as one line.
    static func setsLine(_ sets: [GymSet]) -> String {
        setsLine(sets.filter { $0.done && $0.work }.map { lift($0) })
    }

    static func lift(_ set: GymSet) -> GymHistory.Lift {
        GymHistory.Lift(kg: set.kg.flatMap(LiftWeight.number), reps: set.reps.flatMap(LiftWeight.number),
                        target: firstNumber(set.plannedReps).map { Double($0) }, rpe: set.rpe.flatMap(LiftWeight.number),
                        top: GymSessionMath.repRange(set.plannedReps).map { Double($0.hi) })
    }

    /// Warm-ups before a work weight: half for 10, then 70 % for 5. A weight
    /// comes from what was done on the exercise before (within a quarter of
    /// it, at most 80 % of the work weight); a stack machine without one leaves the field empty, since half of
    /// 32 kg (16) need not be on its stack (Petr, leg extension 2026-12-18).
    static func warmups(for kg: Double, known: [Double] = [], machine: Bool = false) -> [GymSuggestion.Planned] {
        func load(_ x: Double) -> Double? {
            let near = known.filter { $0 > 0 && $0 <= kg * 0.8 + 0.01 && abs($0 - x) <= x * 0.25 }
            if let best = near.min(by: { abs($0 - x) < abs($1 - x) }) { return best }
            return machine ? nil : roundLoad(x)
        }
        if kg >= 40 {
            let first = load(kg * 0.5), second = load(kg * 0.7)
            return [GymSuggestion.Planned(kg: first, reps: 10)] + (second != nil && second == first ? [] : [GymSuggestion.Planned(kg: second, reps: 5)])
        }
        if kg >= 20 { return [GymSuggestion.Planned(kg: load(kg * 0.5), reps: 10)] }
        return []
    }

    /// The weights done on an exercise before, and whether its one station is a stack machine.
    static func known(_ name: String, history: GymHistory) -> [Double] {
        (history.exercise(name)?.sessions ?? []).flatMap { $0.sets.compactMap(\.kg) }
    }

    static func machine(_ catalog: GymCatalogExercise?) -> Bool {
        let stations = catalog?.stations ?? []
        return stations.count == 1 && !LiftUnits.notMachines.contains(stations[0])
    }

    static func suggest(_ name: String, history: GymHistory, before date: String, catalog: GymCatalogExercise?) -> GymSuggestion {
        guard let last = history.last(name, before: date), !last.sets.isEmpty else {
            let reps = firstNumber(catalog?.reps) ?? 10
            let sets = min(max(firstNumber(catalog?.sets) ?? 3, 1), 5)
            let work = Array(repeating: GymSuggestion.Planned(kg: nil, reps: reps), count: sets)
            return GymSuggestion(warmups: [], work: work,
                                 line: L10n.f("Tenhle cvik tu ještě nemáš. Začni lehčí váhou a najdi, co dáš na %@ opakování.", String(reps)))
        }
        let goal = Self.target(last), hit = Self.progressed(last)
        let count = min(max(last.sets.count, 2), 5)
        // After a break the server's rule (strength-intelligence.js progressionDecision,
        // load ramp-back review 2026-11-25, C2): from 14 days the weight holds, after
        // more than 21 days it goes down by 10 %.
        let gap = MuscleFatigue.days(from: last.date, to: date)
        if let top = Self.topKg(last), let kg = serverNext(name, history: history, last: last) {
            let work = Array(repeating: GymSuggestion.Planned(kg: kg, reps: goal), count: count)
            let line = kg > top + 0.01
                ? L10n.f("Minule %@ a šlo to. Dnes zkus %@ %@.", lastSets(last), shown(kg), Units.weightUnit)
                : gap > 21 && kg < top - 0.01
                ? L10n.f("Naposledy před %@ dny. Dnes začni lehčeji, na %@ %@.", String(gap), shown(kg), Units.weightUnit)
                : kg < top - 0.01
                // Every rep done and still down: the effort was at the limit (the
                // server steps down only then); without a word it read as a mistake (636).
                ? L10n.f(allHit(last) ? "Minule %@ na hraně. Dnes uber na %@ %@." : "Minule %@. Dnes uber na %@ %@.", lastSets(last), shown(kg), Units.weightUnit)
                : gap >= 14
                ? L10n.f("Naposledy před %@ dny. Dnes zůstaň na %@ %@.", String(gap), shown(kg), Units.weightUnit)
                : L10n.f("Minule %@. Dnes zůstaň na %@ %@ a dotáhni všechna opakování.", lastSets(last), shown(kg), Units.weightUnit)
            return GymSuggestion(warmups: warmups(for: kg, known: known(name, history: history), machine: machine(catalog)), work: work, line: line,
                                 known: known(name, history: history), machine: machine(catalog))
        }
        if let top = Self.topKg(last) {
            if gap > 21 {
                let next = min(top, max(step, (top * 0.9 / step).rounded(.down) * step))
                let work = Array(repeating: GymSuggestion.Planned(kg: next, reps: goal), count: count)
                return GymSuggestion(warmups: warmups(for: next, known: known(name, history: history), machine: machine(catalog)), work: work,
                                     line: L10n.f("Naposledy před %@ dny. Dnes začni lehčeji, na %@ %@.", String(gap), shown(next), Units.weightUnit),
                                     known: known(name, history: history), machine: machine(catalog))
            }
            let next = hit && gap < 14 ? top + step : top
            let work = Array(repeating: GymSuggestion.Planned(kg: next, reps: goal), count: count)
            let line = gap >= 14
                ? L10n.f("Naposledy před %@ dny. Dnes zůstaň na %@ %@.", String(gap), shown(next), Units.weightUnit)
                : hit
                ? L10n.f("Minule %@ a šlo to. Dnes zkus %@ %@.", lastSets(last), shown(next), Units.weightUnit)
                : L10n.f("Minule %@. Dnes zůstaň na %@ %@ a dotáhni všechna opakování.", lastSets(last), shown(next), Units.weightUnit)
            return GymSuggestion(warmups: warmups(for: next, known: known(name, history: history), machine: machine(catalog)), work: work, line: line,
                                 known: known(name, history: history), machine: machine(catalog))
        }
        if gap >= 14 {
            let work = Array(repeating: GymSuggestion.Planned(kg: nil, reps: goal), count: count)
            return GymSuggestion(warmups: [], work: work, line: L10n.f("Naposledy před %@ dny. Dnes stejně jako minule.", String(gap)))
        }
        let reps = hit ? goal + 1 : goal
        let work = Array(repeating: GymSuggestion.Planned(kg: nil, reps: reps), count: count)
        let line = hit
            ? L10n.f("Minule %@ opakování a šlo to. Dnes zkus o jedno víc.", repsList(last))
            : L10n.f("Minule %@ opakování. Dnes je zkus dotáhnout.", repsList(last))
        return GymSuggestion(warmups: [], work: work, line: line)
    }

    /// Next time from the history sheet (ExerciseHistorySheet): the last
    /// session's top weight one machine step up once every set reached the
    /// plan's top reps (else the same weight), as many sets as the plan.
    /// Without a plan, the last session's target and its number of sets.
    /// `server`: the server's next weight (serverNext), which wins.
    static func nextTime(_ last: GymHistory.Session, step: Double, sets: Int? = nil,
                         reps: (lo: Int, hi: Int)? = nil, server: Double? = nil) -> (kg: Double?, reps: Int, sets: Int, hit: Bool) {
        let goal = reps?.hi ?? target(last)
        let hard = last.sets.filter { ($0.rpe ?? 0) >= 9 }.count
        let top = topKg(last)
        let hit = server.flatMap { kg in top.map { kg > $0 + 0.01 } } ?? (!last.sets.isEmpty && hard < 2 && last.sets.allSatisfy { Int($0.reps ?? 0) >= goal })
        let count = sets.map { min(max($0, 1), 10) } ?? min(max(last.sets.count, 2), 5)
        let kg = top.map { server ?? (hit ? $0 + step : $0) }
        return (kg, kg == nil && hit ? goal + 1 : reps?.lo ?? goal, count, hit)
    }

    /// The exercise as its screen shows it (GymSessionMath.shown): a machine
    /// in pounds to its whole pounds, so 45 kg and 100 lb are the same plate
    /// and no record or change rests on a conversion.
    static func shown(_ exercise: GymHistory.Exercise, machineLb: Bool) -> GymHistory.Exercise {
        GymHistory.Exercise(name: exercise.name, sessions: exercise.sessions.map { session in
            GymHistory.Session(date: session.date, sets: session.sets.map { GymSessionMath.shown($0, machineLb: machineLb) })
        }, next: exercise.next)
    }

    /// "návrh 72,5 kg × 8, 3 série".
    static func proposal(_ s: GymSuggestion) -> String {
        guard let first = s.work.first else { return "" }
        let sets = L10n.plural("%lld sérií", s.work.count)
        if let kg = first.kg {
            return L10n.f("návrh %@ %@ × %@, %@", shown(kg), Units.weightUnit, String(first.reps), sets)
        }
        return L10n.f("návrh %@ opakování, %@", String(first.reps), sets)
    }

    // MARK: Balance

    static func group(_ map: [String: Double]?) -> GymGroup? {
        guard let map, let top = map.max(by: { $0.value < $1.value })?.key else { return nil }
        switch top {
        case "chest", "front_delts", "side_delts", "triceps": return .push
        case "upper_back", "lats", "rear_delts", "biceps", "traps", "forearms", "lower_back": return .pull
        case "quads", "hamstrings", "hips", "calves": return .legs
        case "abs", "obliques": return .core
        default: return nil
        }
    }

    private static func topMuscle(_ map: [String: Double]?) -> String? {
        map?.max(by: { $0.value < $1.value })?.key
    }

    private static func muscles(_ name: String, catalog: [GymCatalogExercise], known: [String: [String: Double]]) -> [String: Double]? {
        known[name] ?? catalog.first { $0.name == name }?.muscles
    }

    /// The next exercise after the ones done: the group done least (pull after
    /// push, push after pull, then legs), a muscle not worked yet, exercises
    /// with a history first, the big lifts before the small ones.
    static func nextPicks(done names: [String], catalog: [GymCatalogExercise], history: GymHistory, date: String,
                          known: [String: [String: Double]] = [:]) -> (line: String?, picks: [GymNextPick]) {
        let groups: [GymGroup] = names.compactMap { group(muscles($0, catalog: catalog, known: known)) }
        let lastGroup: GymGroup? = names.last.flatMap { group(muscles($0, catalog: catalog, known: known)) }
        let worked = Set(names.compactMap { topMuscle(muscles($0, catalog: catalog, known: known)) })
        var order: [GymGroup] = [.push, .pull, .legs]
        if names.count >= 4 { order.append(.core) }
        let count: (GymGroup) -> Int = { g in groups.filter { $0 == g }.count }
        let priority: (GymGroup) -> Int = { g in
            if let lastGroup {
                if (lastGroup == .push && g == .pull) || (lastGroup == .pull && g == .push) { return 0 }
                if g == lastGroup { return 3 }
            }
            return g == .legs ? 1 : 2
        }
        order.sort { a, b in
            let ca = count(a), cb = count(b)
            if ca != cb { return ca < cb }
            return priority(a) < priority(b)
        }
        let candidates: [GymCatalogExercise] = catalog.filter { ex in
            !names.contains(ex.name) && ex.fits != false && ex.liked != false
        }
        let rank: (GymCatalogExercise, GymCatalogExercise) -> Bool = { a, b in
            let ha = history.last(a.name, before: date) != nil, hb = history.last(b.name, before: date) != nil
            if ha != hb { return ha }
            let wa = worked.contains(topMuscle(a.muscles) ?? ""), wb = worked.contains(topMuscle(b.muscles) ?? "")
            if wa != wb { return !wa }
            return (a.fatigue ?? 0.6) > (b.fatigue ?? 0.6)
        }
        // Two from the group the workout needs most, the rest from the others.
        var chosen: [GymCatalogExercise] = []
        for (index, g) in order.enumerated() {
            let quota = index == 0 ? 2 : 3
            let inGroup = candidates.filter { group($0.muscles) == g }.sorted(by: rank)
            for ex in inGroup.prefix(quota) where chosen.count < 3 && !chosen.contains(ex) { chosen.append(ex) }
        }
        let picks = chosen.map { ex in GymNextPick(name: ex.name, suggestion: suggest(ex.name, history: history, before: date, catalog: ex)) }
        var line: String? = nil
        if let lastName = names.last, let wanted = order.first, let lastGroup, wanted != lastGroup {
            line = L10n.f("Po cviku %@ se hodí %@, ať je to vyrovnané.", lastName, wanted.label)
        }
        return (line, picks)
    }

    /// "Horní část těla", "Spodní část těla" or "Celé tělo".
    static func title(_ names: [String], catalog: [GymCatalogExercise], known: [String: [String: Double]] = [:]) -> String {
        let groups = Set(names.compactMap { group(muscles($0, catalog: catalog, known: known)) }.filter { $0 != .core })
        if groups.isEmpty { return L10n.tr("Silový trénink") }
        if !groups.contains(.legs) { return L10n.tr("Horní část těla") }
        if groups.count == 1 { return L10n.tr("Spodní část těla") }
        return L10n.tr("Celé tělo")
    }

    /// The summary's line: the first exercise against last time, and what to
    /// try next time.
    static func summaryLine(_ day: GymDay, history: GymHistory, date: String) -> String {
        for exercise in day.exercises {
            let done = exercise.sets.filter { $0.done && $0.work }
            let kgs: [Double] = done.compactMap { $0.kg.flatMap(LiftWeight.number) }
            guard let now = kgs.max(), now > 0, let last = history.last(exercise.name, before: date), let before = topKg(last) else { continue }
            // The top of the planned range, and at most one set at H or
            // harder, as the server's progression (progressed).
            let goal = done.compactMap { GymSessionMath.repRange($0.plannedReps)?.hi }.min() ?? Self.target(last)
            let reps: [Int] = done.compactMap { $0.reps.flatMap(LiftWeight.number).map { Int($0) } }
            let hard = done.filter { (GymIntensity.letter($0.intensity).flatMap(GymIntensity.rpe).flatMap { Double($0) } ?? $0.rpe.flatMap(LiftWeight.number) ?? 0) >= 9 }.count
            let hitAll = !reps.isEmpty && hard < 2 && reps.allSatisfy { $0 >= goal }
            let delta = now - before
            let first: String
            if delta > 0.01 {
                first = L10n.f("%@ +%@ %@ proti minule.", exercise.name, shown(delta), Units.weightUnit)
            } else if delta < -0.01 {
                first = L10n.f("%@ o %@ %@ lehčí než minule.", exercise.name, shown(-delta), Units.weightUnit)
            } else {
                first = L10n.f("%@ stejně jako minule.", exercise.name)
            }
            let next = hitAll
                ? L10n.f("Příště zkus %@ %@.", shown(now + step), Units.weightUnit)
                : L10n.f("Příště zkus %@ × %@ ve všech sériích.", shown(now), String(goal))
            return first + " " + next
        }
        return L10n.tr("První zapsaný trénink těchhle cviků. Příště podle něj navrhnu váhy.")
    }

    // MARK: Exercise history

    /// The work of a session: kg × reps of its sets.
    static func volume(_ session: GymHistory.Session) -> Double {
        session.sets.reduce(0) { $0 + ($1.kg ?? 0) * ($1.reps ?? 0) }
    }

    static func reps(_ session: GymHistory.Session) -> Int {
        session.sets.reduce(0) { $0 + Int($1.reps ?? 0) }
    }

    /// The heaviest set (the most reps at that weight) and the day it was
    /// first done.
    static func heaviestSet(_ exercise: GymHistory.Exercise) -> (lift: GymHistory.Lift, date: String)? {
        var best: (lift: GymHistory.Lift, date: String)?
        for session in exercise.sessions.reversed() {
            for lift in session.sets {
                guard let kg = lift.kg, kg > 0 else { continue }
                let top = best?.lift.kg ?? 0
                if kg > top || (kg == top && (lift.reps ?? 0) > (best?.lift.reps ?? 0)) { best = (lift, session.date) }
            }
        }
        return best
    }

    /// The best estimated 1RM (GymSessionMath.e1rm, sets up to 12 reps) to
    /// half a kilo, and the day it was first reached.
    static func oneRepMax(_ exercise: GymHistory.Exercise) -> (kg: Double, date: String)? {
        firstBest(exercise) { $0.sets.map(GymSessionMath.e1rm).max() ?? 0 }.map { ((($0.value * 2).rounded()) / 2, $0.date) }
    }

    /// The most work in one session (kg × reps).
    static func bestVolume(_ exercise: GymHistory.Exercise) -> (kg: Double, date: String)? {
        firstBest(exercise, volume).map { ($0.value, $0.date) }
    }

    /// Body weight exercises: the most reps in one set.
    static func mostReps(_ exercise: GymHistory.Exercise) -> (reps: Int, date: String)? {
        firstBest(exercise) { $0.sets.compactMap(\.reps).max() ?? 0 }.map { (Int($0.value), $0.date) }
    }

    /// Body weight exercises: the most reps in one session.
    static func mostSessionReps(_ exercise: GymHistory.Exercise) -> (reps: Int, date: String)? {
        firstBest(exercise) { Double(reps($0)) }.map { (Int($0.value), $0.date) }
    }

    private static func firstBest(_ exercise: GymHistory.Exercise, _ value: (GymHistory.Session) -> Double) -> (value: Double, date: String)? {
        var best: (value: Double, date: String)?
        for session in exercise.sessions.reversed() {
            let v = value(session)
            if v > 0, v > (best?.value ?? 0) + 0.01 { best = (v, session.date) }
        }
        return best
    }

    /// Session day → the set that beat every earlier session's estimated 1RM
    /// ("PR"). The first session sets no record.
    static func recordSets(_ exercise: GymHistory.Exercise) -> [String: Int] {
        var out: [String: Int] = [:]
        var before = 0.0
        for (n, session) in exercise.sessions.reversed().enumerated() {
            let values = session.sets.map(GymSessionMath.e1rm)
            guard let top = values.max(), let i = values.firstIndex(of: top) else { continue }
            if n > 0, before > 0, top > before + 0.01 { out[session.date] = i }
            before = max(before, top)
        }
        return out
    }

    /// Against the session before: the heaviest set's weight ("+6,3 kg"), at
    /// the same weight the reps ("+2 op."); nil when nothing changed.
    static func change(_ session: GymHistory.Session, from previous: GymHistory.Session?, machineLb: Bool = false) -> String? {
        guard let previous else { return nil }
        let now = topKg(session), then = topKg(previous)
        if let now, let then, abs(now - then) >= 0.05 {
            return (now > then ? "+" : "−") + shown(abs(now - then), machineLb: machineLb) + " " + LiftWeight.unit(machineLb: machineLb)
        }
        // At the same weight the best set's reps, not all the reps: 3 sets
        // against 6 are not "−32 opakování" (611.1).
        let best = { (s: GymHistory.Session, kg: Double?) in Int(s.sets.filter { $0.kg == kg }.compactMap(\.reps).max() ?? 0) }
        let diff = best(session, now) - best(previous, then)
        guard diff != 0 else { return nil }
        return (diff > 0 ? "+" : "−") + L10n.plural("%lld opakování", abs(diff))
    }

    /// A workout's length as a big number: "52" min, or "1 h 2" min (Fmt.durationParts).
    static func clock(_ minutes: Int) -> (value: String, unit: String?) {
        let parts = Fmt.durationParts(minutes)
        return (parts.number, parts.unit)
    }
}

// MARK: - The gym sheet for a logged workout

extension GymDay {
    mutating func setName(_ name: String) {
        guard values.count > 2 else { return }
        set(row: 2, column: 3, name)
    }

    /// Minutes of a workout logged in the app: without its pauses when
    /// Dokončit saved them, else from the start to the end.
    var loggedMinutes: Int? {
        if let active = activeMinutes, active > 0, finishedAt != nil { return active }
        guard let start = startedAt, let end = finishedAt, end > start else { return nil }
        return Int((end.timeIntervalSince(start) / 60).rounded())
    }

    /// kg × reps of the done work sets.
    var volume: Double {
        exercises.flatMap { $0.sets }.filter { $0.done && !$0.warmup }.reduce(0.0) { sum, s in
            sum + (s.kg.flatMap(LiftWeight.number) ?? 0) * (s.reps.flatMap(LiftWeight.number) ?? 0)
        }
    }

    var doneWorkSets: Int {
        exercises.reduce(0) { $0 + $1.doneCount }
    }

    /// An exercise's suggested sets after the others: warm-ups ("R") first.
    /// sides: the work sets go L and P (GymSides).
    mutating func appendExercise(_ name: String, suggestion: GymSuggestion, sides: Bool = false) {
        while values.count > Self.firstSetRow, let last = values.last, last.allSatisfy({ $0.string == nil }) { values.removeLast() }
        while values.count < Self.firstSetRow { values.append([]) }
        func row(_ type: String, _ number: String, _ planned: GymSuggestion.Planned, _ side: String = "") -> [JSONValue] {
            let kg = planned.kg.map { GymCoach.kgText($0) } ?? ""
            return [type, name, number, kg, String(planned.reps), "", "", "", "FALSE", "", "", "FALSE", "", side].map { JSONValue.string($0) }
        }
        for planned in suggestion.warmups { values.append(row("WARMUP", "", planned)) }
        for (i, planned) in suggestion.work.enumerated() {
            for side in sides ? ["L", "P"] : [""] { values.append(row("WORK", String(i + 1), planned, side)) }
        }
    }

    /// Only what was done stays: the sets not ticked go.
    /// Sets with their reps typed in but not ticked count as done.
    mutating func completeTyped() {
        for index in values.indices where index >= Self.firstSetRow {
            let row = values[index]
            guard row.count > 1, row[1].string != nil, !(row.count > 8 && Self.isDone(row[8].string)) else { continue }
            let reps = row.count > 6 ? (row[6].string ?? "") : ""
            guard !reps.trimmingCharacters(in: .whitespaces).isEmpty else { continue }
            set(row: index, column: 8, "TRUE")
        }
    }

    mutating func dropUndone() {
        var kept = Array(values.prefix(Self.firstSetRow))
        for index in values.indices where index >= Self.firstSetRow {
            let row = values[index]
            guard row.count > 1, row[1].string != nil else { continue }
            if row.count > 8, Self.isDone(row[8].string) { kept.append(row) }
        }
        values = kept
    }

    /// A set's weight and reps changed after it was done.
    mutating func edit(row: Int, kg: String, reps: String, keepDrops: Set<Int> = []) {
        if row < values.count, values[row].count > 5 { followDrops(after: row, from: values[row][5].string, to: kg, keep: keepDrops) }
        set(row: row, column: 5, kg)
        set(row: row, column: 6, reps)
    }

    /// One more work set for the exercise whose sets include `row`, like its last one.
    mutating func addSet(after row: Int) {
        guard let exercise = exercises.first(where: { $0.sets.contains { $0.row == row } }), let last = exercise.sets.last else { return }
        let work = exercise.sets.filter(\.work)
        let template = work.last ?? last
        let kg = template.kg ?? template.plannedKg ?? ""
        let reps = template.reps ?? template.plannedReps ?? ""
        let new: [JSONValue] = ["WORK", exercise.name, String(work.count + 1), kg, reps, "", "", "", "FALSE", "", "", "FALSE", exercise.superset ?? ""].map { JSONValue.string($0) }
        values.insert(new, at: last.row + 1)
    }
}
