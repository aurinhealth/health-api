import Foundation

/// Reps in reserve, how a set's effort is shown and picked on the iPhone
/// (approved screen training-set) and on the watch: 0, 1, 2, 3 and 4+. The
/// sheet keeps the RPE (10 − RIR) and its letter, as the server reads them.
enum GymRIR {
    static let choices = [0, 1, 2, 3, 4]

    static func text(_ rir: Int) -> String { rir >= 4 ? "4+" : String(rir) }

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

extension GymDay {
    /// How a set done on the watch went: its reserve, or the letter alone from an older watch app.
    mutating func apply(_ rated: WatchGym.Rated) {
        if let rir = rated.rir { setRIR(row: rated.row, rir) } else { setIntensity(row: rated.row, rated.letter) }
    }
}
