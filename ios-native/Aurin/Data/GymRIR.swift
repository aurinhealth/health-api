import Foundation

/// Reps in reserve, how a set's effort is shown and picked in the training
/// mode (approved screen training-set): 0, 1, 2, 3 and 4+. The sheet keeps the
/// RPE (10 − RIR) and its letter, as the server and the watch read them.
enum GymRIR {
    static let choices = [0, 1, 2, 3, 4]

    static func text(_ rir: Int) -> String { rir >= 4 ? "4+" : String(rir) }

    /// "2 more reps": what the number means, in the menu.
    static func meaning(_ rir: Int) -> String {
        switch rir {
        case ...0: return L10n.pick("Už žádné opakování", "No more reps")
        case 1: return L10n.pick("Ještě 1 opakování", "1 more rep")
        case 2: return L10n.pick("Ještě 2 opakování", "2 more reps")
        case 3: return L10n.pick("Ještě 3 opakování", "3 more reps")
        default: return L10n.pick("Ještě 4 a více opakování", "4 or more reps")
        }
    }

    /// The RIR of a set: the RPE saved with it, else its letter's (the plan's
    /// for a set to come). Between two whole numbers the lower one, so M (7.5)
    /// reads 2. Nil for a warm-up, a drop set and a set without either.
    static func of(_ set: GymSet) -> Int? {
        guard set.work else { return nil }
        let saved = GymDay.number(set.rpe ?? "").flatMap { $0 > 0 ? $0 : nil }
        guard let rpe = saved ?? GymIntensity.letter(set.intensity).flatMap(GymIntensity.rpe).flatMap({ Double($0) }) else { return nil }
        return min(4, max(0, Int((10 - rpe).rounded(.down))))
    }

    static func rpe(_ rir: Int) -> String { String(10 - min(4, max(0, rir))) }
}

extension GymDay {
    /// The reserve picked for a work set, before or after it is done.
    mutating func setRIR(row: Int, _ rir: Int) {
        let rpe = GymRIR.rpe(rir)
        guard let letter = GymIntensity.from(rpe: rpe) else { return }
        setIntensity(row: row, letter)
        // The letter alone would round it (2 in reserve is H, and H reads 1).
        set(row: row, column: 7, rpe)
    }
}
