import Foundation

extension GymDay {
    /// A planned set changed before the start. The sets under it that were
    /// planned with the same weight take the new one, their drop sets the same
    /// share; a warm-up and a drop set change alone. Nil: that number stays.
    mutating func plan(row: Int, kg: String? = nil, reps: String? = nil) {
        guard let exercise = exercises.first(where: { $0.sets.contains { $0.row == row } }),
              let set = exercise.sets.first(where: { $0.row == row }), !set.done else { return }
        if let reps = reps?.replacingOccurrences(of: "–", with: "-").nilIfBlank, Self.firstNumber(reps) ?? 0 > 0 {
            self.set(row: row, column: 4, reps)
        }
        guard let kg = kg?.nilIfBlank, let new = Self.number(kg), new >= 0 else { return }
        let old = set.plannedKg.flatMap(Self.number)
        let same = set.work ? exercise.sets.filter { $0.row > row && $0.work && !$0.done && $0.plannedKg.flatMap(Self.number) == old } : []
        for next in [set] + same {
            if set.work { followDrops(after: next.row, from: next.plannedKg, to: kg) }
            self.set(row: next.row, column: 3, Self.kgText(new))
        }
    }
}
