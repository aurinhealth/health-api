import Foundation

// MARK: - Cable ratio (Single/Double pulley, Petr 2026-11-29, mockup v5)

/// A cable station pulls the full stack (1:1, one pulley) or half of it (2:1,
/// a double pulley): 65 kg on 2:1 is 32,5 kg on 1:1. The sheet keeps the
/// ratio of each set in its "Kladka" column (15); the server counts the
/// progression in the exercise's newest known ratio (src/strength-history.js
/// cableUnits) and the app shows it in the numbers of today's cable.
enum GymCable {
    static let column = 15

    /// The active place as the workout screen last loaded it, sent with each save.
    nonisolated(unsafe) static var place: String?

    /// Exercises on a cable station (the catalog's stations has "cables").
    static func on(_ stations: [String]?) -> Bool { (stations ?? []).contains("cables") }

    /// One step of the stack: 2,5 kg, or 5 lb on a machine in pounds.
    static func step(pounds: Bool) -> Double { pounds ? 5 * 0.45359237 : 2.5 }

    /// kg from one ratio to the other, down to the stack's step and never
    /// below one step. Up to one step below the last weight done on today's
    /// cable, that weight (67,5 on 2:1 → 32,5 on 1:1 → 67,5 again, not 65).
    static func convert(_ kg: Double, from: Double, to: Double, step: Double, lastOnSame: Double? = nil) -> Double {
        guard from != to, kg > 0 else { return kg }
        var out = max(step, (kg * to / from / step + 1e-6).rounded(.down) * step)
        if let last = lastOnSame, last >= out, last - out <= step + 1e-6 { out = last }
        return out
    }

    /// Today's planned kg on ratio `to` from the plan's kg in ratio `from`.
    /// The first time on that ratio a work set doesn't step up from last
    /// time (the plan's step-up was made on the other cable).
    static func plan(_ kg: Double, from: Double, to: Double, history: GymHistory.Exercise?, step: Double, work: Bool) -> Double {
        guard from != to else { return kg }
        let sessions = history?.sessions ?? []
        var kg = kg
        if work, !sessions.contains(where: { $0.sets.contains { $0.ratio == to } }), let last = sessions.first,
           let top = last.sets.compactMap(\.kg).max() {
            kg = min(kg, top / (last.sets.first?.ratio ?? from) * from)
        }
        let same = sessions.first { $0.sets.contains { $0.ratio == to } }?.sets.compactMap(\.kg).max()
        return convert(kg, from: from, to: to, step: step, lastOnSame: same)
    }

    /// The last session before today has no ratio while today's is known:
    /// the card asks which cable that was.
    static func asks(_ history: GymHistory.Exercise?, before date: String) -> GymHistory.Session? {
        guard let history, let last = history.sessions.first(where: { $0.date < date }),
              last.sets.allSatisfy({ $0.ratio == nil }), !notSure.contains(history.name + "|" + last.date) else { return nil }
        return last
    }

    /// Sessions answered "Not sure": not asked again (they stay without a ratio).
    static var notSure: Set<String> { Set(UserDefaults.standard.stringArray(forKey: "cableNotSure") ?? []) }

    static func answeredNotSure(_ name: String, _ date: String) {
        UserDefaults.standard.set(Array(notSure.union([name + "|" + date]).suffix(200)), forKey: "cableNotSure")
    }

    /// The ratio of an exercise at a place: its own pick, else the gym's.
    static func ratio(_ name: String, at place: GymPlace?) -> Double? {
        if let own = place?.cableOwn?[name] { return own == 0 ? nil : Double(own) }
        return place?.cableRatio.map(Double.init)
    }

    static func text(_ ratio: Double?) -> String { ratio.map { $0 == 2 ? "2:1" : "1:1" } ?? "" }
}

extension GymDay {
    /// The ratio an exercise's planned kg are in today ("Kladka"), nil when not known.
    func cableRatio(_ name: String) -> Double? {
        exercises.first { $0.name == name }?.sets.compactMap { s -> Double? in
            guard GymCable.column < values[s.row].count, let v = values[s.row][GymCable.column].string else { return nil }
            return Double(v).flatMap { [1, 2].contains($0) ? $0 : nil }
        }.first
    }

    /// Labels all of today's sets of the exercise with the ratio (nil: not
    /// sure, empty); the sets not done yet get their planned kg by `kg`.
    /// Done sets keep the kg typed.
    mutating func setCable(_ name: String, _ ratio: Double?, kg: (_ planned: Double, _ work: Bool) -> Double) {
        guard let exercise = exercises.first(where: { $0.name == name }) else { return }
        for s in exercise.sets {
            set(row: s.row, column: GymCable.column, ratio.map { GymDay.kgText($0) } ?? "")
            guard !s.done, let planned = s.plannedKg.flatMap(GymDay.number) else { continue }
            set(row: s.row, column: 3, GymDay.kgText(kg(planned, s.work)))
        }
    }
}
