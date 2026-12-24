import Foundation

/// Shorten workout (Edit exercises, approved screen training-edit): the day cut
/// to a shorter time. Isolation goes first, then the third and more sets, then
/// whole exercises; one leg, push and pull lift stay, supersets stay together
/// and the order of what is left doesn't change. Only for a workout not started.
extension GymDay {
    /// `minutes`: the whole workout wanted. `total`: the whole workout as it
    /// is now, `other`: how much of it are the warm-up, stretching and cardio.
    /// A set takes as long as it does in this plan. Nil when it cannot get there.
    func shortened(to minutes: Int, total: Int, other: Int, muscles: [String: [String: Double]]) -> GymDay? {
        let sets = exercises.reduce(0) { $0 + $1.workCount }, lifting = total - other, wanted = minutes - other
        guard minutes < total, sets > 0, lifting > 0, wanted > 0, !exercises.contains(where: { $0.doneCount > 0 }) else { return nil }
        let budget = sets * wanted / lifting
        guard budget > 0 else { return nil }
        var day = self
        let essential = Self.essential(exercises, muscles: muscles)
        func over() -> Bool { day.exercises.reduce(0) { $0 + $1.workCount } > budget }

        /// The last exercise on its own (no superset, not essential) that fits, out.
        func removeLast(where fits: (GymExercise) -> Bool) -> Bool {
            let list = day.exercises
            guard list.count > 1, let at = list.lastIndex(where: {
                ExerciseOrder.letter($0.superset) == nil && !essential.contains($0.name) && fits($0)
            }) else { return false }
            day.deleteExercise(at: at)
            return true
        }
        /// One set at a time off the longest exercises, a superset's all at once;
        /// the leg, push and pull lift keep their second set the longest.
        func reduce(to count: Int) {
            while over() {
                let groups = Self.groups(day.exercises).filter { $0.allSatisfy { $0.workCount > count } }
                let others = count > 1 ? [] : groups.filter { group in !group.contains { essential.contains($0.name) } }
                guard let longest = (others.isEmpty ? groups : others).max(by: { ($0[0].workCount, -$0.count) < ($1[0].workCount, -$1.count) }) else { return }
                for name in longest.map(\.name) {
                    guard let last = day.exercises.first(where: { $0.name == name })?.sets.last(where: \.work) else { return }
                    day.deleteSet(row: last.row)
                }
            }
        }

        while over(), removeLast(where: { Self.isolation($0.name) }) {}
        reduce(to: 3)
        while over(), removeLast(where: { _ in true }) {}
        reduce(to: 2)
        reduce(to: 1)
        guard !over() else { return nil }
        // The plan's own length, which the server and the Training card read.
        if day.values.count > 4 {
            let time = JSONValue.number(Double(wanted))
            day.values[4] = [.string("Časový limit (min)"), time, .string("Odhad (min)"), time]
        }
        return day
    }

    static func isolation(_ name: String) -> Bool {
        name.range(of: "curl|raise|extension|fly|pushdown", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// The first leg, push and pull exercise of the plan, a big lift before isolation.
    private static func essential(_ list: [GymExercise], muscles: [String: [String: Double]]) -> Set<String> {
        let kinds: [Set<String>] = [["quads", "hamstrings", "glutes", "calves"],
                                    ["chest", "front_delts", "side_delts", "triceps"],
                                    ["back", "upper_back", "lats", "biceps", "rear_delts"]]
        func main(_ name: String) -> String? {
            muscles[name]?.max { ($0.value, $1.key) < ($1.value, $0.key) }?.key
        }
        return Set(kinds.compactMap { kind in
            let own = list.filter { main($0.name).map(kind.contains) == true }
            return (own.first { !isolation($0.name) } ?? own.first)?.name
        })
    }

    /// The exercises of a superset as one, the others on their own.
    private static func groups(_ list: [GymExercise]) -> [[GymExercise]] {
        var out: [[GymExercise]] = []
        for exercise in list {
            if let letter = ExerciseOrder.letter(exercise.superset), let at = out.firstIndex(where: { ExerciseOrder.letter($0[0].superset) == letter }) {
                out[at].append(exercise)
            } else {
                out.append([exercise])
            }
        }
        return out
    }
}
