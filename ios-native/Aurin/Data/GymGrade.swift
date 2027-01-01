import Foundation

extension GymScore {
    /// "Excellent", "Strong", "Solid" or "Logged".
    var word: String {
        switch total {
        case 90...: return L10n.pick("Výborně", "Excellent")
        case 75...: return L10n.pick("Silný výkon", "Strong")
        case 60...: return L10n.pick("Dobrá práce", "Solid")
        default: return L10n.pick("Zapsáno", "Logged")
        }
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
