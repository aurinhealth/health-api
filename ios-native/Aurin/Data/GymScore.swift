import Foundation

/// The rating of a finished gym workout, 0–100: half is the sets done, the
/// rest the weight and reps against the plan and, once most sets say how many
/// reps were left, the effort. Skipped exercises count as not done. Nil
/// without a plan and without a set done.
struct GymScore: Equatable {
    let done: Int
    let planned: Int
    /// Sets done with at least the planned weight and reps.
    let onTarget: Int
    /// Each part 0–1, as its bar.
    let setsPart: Double
    let targetPart: Double
    let effortPart: Double?
    /// The average of reps in reserve, with effortPart.
    let rir: Double?
    let total: Int

    /// `planned`: the working sets at the start of the workout (GymPlanned);
    /// without it the sheet's. `toFailure`: the sets the plan wanted to failure.
    init?(_ exercises: [GymExercise], planned: Int? = nil, toFailure: Int = 0) {
        let sets = exercises.flatMap(Self.doneSets)
        guard !sets.isEmpty, exercises.contains(where: { $0.sets.contains { $0.work && !($0.plannedReps ?? "").isEmpty } }) else { return nil }
        let shares = sets.map { set in set.map(Self.share).reduce(0, +) / Double(set.count) }
        // A set a quarter under its plan or more counts nothing.
        let parts = shares.map { max(0, 1 - 4 * (1 - $0)) }
        let left = sets.compactMap(Self.reserve)
        done = sets.count
        self.planned = max(1, planned ?? exercises.reduce(0) { $0 + $1.workCount })
        onTarget = shares.filter { $0 >= 1 }.count
        setsPart = min(1, Double(done) / Double(self.planned))
        targetPart = parts.reduce(0, +) / Double(parts.count)
        if left.count * 2 >= sets.count {
            // To failure as planned is not worse.
            effortPart = Double(min(left.count, left.filter { $0 >= 1 }.count + toFailure)) / Double(left.count)
            rir = left.reduce(0, +) / Double(left.count)
        } else {
            effortPart = nil
            rir = nil
        }
        // Without the effort the other two share its part.
        var sum = setsPart * 50 + targetPart * 30
        if let effortPart { sum += effortPart * 20 } else { sum /= 0.8 }
        total = min(100, Int(sum + 1e-6))
    }

    /// "Excellent", "Strong", "Solid" or "Logged".
    var word: String {
        switch total {
        case 90...: return L10n.pick("Výborně", "Excellent")
        case 75...: return L10n.pick("Silný výkon", "Strong")
        case 60...: return L10n.pick("Dobrá práce", "Solid")
        default: return L10n.pick("Zapsáno", "Logged")
        }
    }

    /// The done working sets; by sides a set is its L and P rows together.
    static func doneSets(_ exercise: GymExercise) -> [[GymSet]] {
        let work = exercise.sets.filter(\.work)
        guard exercise.bySides else { return work.filter(\.done).map { [$0] } }
        var numbers: [String] = []
        for set in work where !numbers.contains(set.number) { numbers.append(set.number) }
        return numbers.map { number in work.filter { $0.number == number } }.filter { $0.allSatisfy(\.done) }
    }

    /// The working sets planned to failure; by sides L and P are one.
    static func toFailure(_ exercises: [GymExercise]) -> Int {
        exercises.flatMap(\.sets).filter { $0.work && $0.side != "P" && GymIntensity.letter($0.intensity) == "F" }.count
    }

    /// How much of its plan a set reached, at most 1.
    static func share(_ set: GymSet) -> Double {
        var out = 1.0
        if let goal = GymSessionMath.repRange(set.plannedReps)?.lo, let reps = GymDay.firstNumber(set.reps) {
            out *= min(1, Double(reps) / Double(goal))
        }
        if let goal = GymDay.number(set.plannedKg ?? ""), goal > 0, let kg = GymDay.number(set.kg ?? "") {
            // 100 lb is 45.36 kg: a rounding is not a lighter set.
            let part = kg / goal
            out *= part > 0.99 ? 1 : max(0, part)
        }
        return out
    }

    /// Reps in reserve of a set, nil when not said.
    private static func reserve(_ set: [GymSet]) -> Double? {
        let rpe = set.compactMap { GymDay.number($0.rpe ?? "") }.filter { $0 > 0 }
        return rpe.max().map { max(0, 10 - $0) }
    }
}

/// How one exercise of a finished workout went, the first that fits.
enum GymGrade: Equatable {
    case first, record
    /// Not every set done.
    case sets(Int, of: Int)
    /// Reps under the plan over all sets.
    case short(Int)
    /// More than last time: "+2.5 kg".
    case gain(String)
    /// A set with less weight than planned.
    case lighter
    case onPlan

    static func of(_ exercise: GymExercise, known: Bool, record: Bool, change: (text: String, better: Bool?)?) -> GymGrade {
        if !known { return .first }
        if record { return .record }
        if exercise.doneCount < exercise.workCount { return .sets(exercise.doneCount, of: exercise.workCount) }
        let missing = exercise.sets.filter { $0.work && $0.done }.reduce(0) { sum, set in
            guard let goal = GymSessionMath.repRange(set.plannedReps)?.lo, let reps = GymDay.firstNumber(set.reps) else { return sum }
            return sum + max(0, goal - reps)
        }
        if missing > 0 { return .short(missing) }
        if let change, change.better == true { return .gain(change.text) }
        if exercise.sets.contains(where: { $0.work && $0.done && GymScore.share($0) < 1 }) { return .lighter }
        return .onPlan
    }

    var text: String {
        switch self {
        case .first: return L10n.pick("Poprvé", "First time")
        case .record: return L10n.tr("Rekord")
        case .sets(let done, let all): return L10n.f("%@ z %@ sérií", String(done), String(all))
        case .short(let reps): return String(format: L10n.pick("chybí %@ op.", reps == 1 ? "%@ rep short" : "%@ reps short"), String(reps))
        case .gain(let text): return text
        case .lighter: return L10n.pick("Lehčí než plán", "Lighter than plan")
        case .onPlan: return L10n.tr("Podle plánu")
        }
    }
}

/// The working sets of today's workout as it began, so an exercise taken out
/// on the way still counts as planned.
enum GymPlanned {
    private static let key = "gym.planned"

    /// 0 sets: an empty workout, filled on the way.
    static func save(_ sets: Int, toFailure: Int = 0, date: String, store: UserDefaults = .standard) {
        store.set(["date": date, "sets": String(sets), "failure": String(toFailure)], forKey: key)
    }

    static func sets(_ date: String, store: UserDefaults = .standard) -> Int? { value("sets", date, store) }

    static func toFailure(_ date: String, store: UserDefaults = .standard) -> Int { value("failure", date, store) ?? 0 }

    private static func value(_ name: String, _ date: String, _ store: UserDefaults) -> Int? {
        guard let kept = store.dictionary(forKey: key) as? [String: String], kept["date"] == date else { return nil }
        return kept[name].flatMap { Int($0) }
    }
}
