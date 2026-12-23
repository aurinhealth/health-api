import Foundation

extension GymDay {
    /// "Do it now" (the machine is taken): the exercise with its superset goes
    /// before the one under way, which stays right behind it. Returns where
    /// each set's row went, for what the screen keeps by row.
    mutating func bringForward(_ name: String, before current: Int) -> [Int: Int] {
        let was = exercises
        guard let from = was.firstIndex(where: { $0.name == name }), was.indices.contains(current) else { return [:] }
        let block = Self.superset(from, in: was), to = Self.superset(current, in: was).lowerBound
        guard !block.contains(current) else { return [:] }
        // In one step: one by one, each write would pull the superset together halfway and shift the places.
        var (list, rest) = blocks
        let moved = Array(list[block])
        list.removeSubrange(block)
        list.insert(contentsOf: moved, at: block.lowerBound < to ? to - block.count : to)
        write(list, rest)
        balanceWarmups()
        return Self.rowMap(from: was, to: exercises)
    }

    /// Where each set's row went after the exercises moved or changed: found by
    /// its exercise, kind, number and side (two drop sets of one set in order).
    static func rowMap(from was: [GymExercise], to now: [GymExercise]) -> [Int: Int] {
        let after = Dictionary(keys(now), uniquingKeysWith: { a, _ in a })
        return Dictionary(keys(was).compactMap { key, row in after[key].map { (row, $0) } }, uniquingKeysWith: { a, _ in a })
    }

    private static func keys(_ list: [GymExercise]) -> [(String, Int)] {
        var seen: [String: Int] = [:]
        return list.flatMap { exercise in
            exercise.sets.map { set in
                let key = "\(exercise.name)|\(set.number)|\(set.side ?? "")|\(set.drop)|\(set.warmup)|\(set.done)"
                seen[key, default: 0] += 1
                return ("\(key)|\(seen[key] ?? 0)", set.row)
            }
        }
    }

    /// The exercises next to each other in the same superset as this one.
    private static func superset(_ at: Int, in list: [GymExercise]) -> Range<Int> {
        guard let letter = ExerciseOrder.letter(list[at].superset) else { return at..<(at + 1) }
        var low = at, high = at + 1
        while low > 0, ExerciseOrder.letter(list[low - 1].superset) == letter { low -= 1 }
        while high < list.count, ExerciseOrder.letter(list[high].superset) == letter { high += 1 }
        return low..<high
    }
}
