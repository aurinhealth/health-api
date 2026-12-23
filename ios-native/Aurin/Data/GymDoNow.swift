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
        for _ in block {
            // From behind: the last one first, each lands before those already moved.
            // One left out earlier: the first one first, each lands right before the one under way.
            if block.lowerBound > to { moveExercise(from: block.upperBound - 1, to: to) } else { moveExercise(from: block.lowerBound, to: to) }
        }
        let now = exercises
        var rows: [Int: Int] = [:]
        for exercise in was {
            guard let moved = now.first(where: { $0.name == exercise.name }) else { continue }
            for set in exercise.sets {
                rows[set.row] = moved.sets.first {
                    $0.warmup == set.warmup && $0.drop == set.drop && $0.number == set.number && $0.side == set.side && $0.done == set.done
                }?.row
            }
        }
        return rows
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
