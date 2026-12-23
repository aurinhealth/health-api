import SwiftUI

/// The numbers of the coach's gym proposal, counted as the Training card does.
@MainActor enum CoachGymCard {
    /// Exercises whose weight the last quick change moved (1.1.1 #1594), in plan order.
    static func changes(_ proposal: GymProposal, before: GymPreviewResponse.Plan?) -> [(name: String, old: String, new: String)] {
        guard let before else { return [] }
        let was = Dictionary(GymProposal(draftId: nil, planName: "", rationale: nil, rows: before.rows, muscles: [:]).exercises.map { ($0.name, $0.kg) }, uniquingKeysWith: { a, _ in a })
        return proposal.exercises.compactMap { e in
            guard let old = was[e.name], !old.isEmpty, !e.kg.isEmpty, old != e.kg else { return nil }
            return (e.name, old, e.kg)
        }
    }

    /// The whole session's length, as asked, the exercises and their work sets.
    static func cells(_ proposal: GymProposal, minutes: Int?) -> [WorkoutNumberRow.Cell] {
        let exercises = proposal.exercises
        let sets = exercises.reduce(0) { $0 + max(1, $1.sets) }
        var cells = CoachWorkoutFacts.planned(minutes)
        cells.append(.init(label: L10n.tr("Cviky"), value: String(exercises.count)))
        cells.append(.init(label: L10n.tr("Série"), value: String(sets)))
        return cells
    }
}
