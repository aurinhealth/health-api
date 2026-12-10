import SwiftUI

/// The coach's gym proposal in the chat as the Training card (1.1.2, Petr
/// 2026-12-10, "Mock up ok. Jen v našem designu"): the serif title and day,
/// Time | Exercises | Sets, what the coach added or left out. A tap opens the
/// planned gym detail with the proposal (technique, history, sets) and Confirm.
struct CoachGymCard: View {
    let action: CoachAction
    let plan: GymPreviewResponse.Plan
    /// Confirm on the card; nil once decided (the detail shows no Confirm then).
    var confirm: (() -> Void)? = nil
    @State private var open = false

    private var proposal: GymProposal {
        GymProposal(draftId: nil, planName: plan.planName ?? "", rationale: plan.rationale, rows: plan.rows, muscles: [:])
    }

    private var date: String { action.date ?? AppModel.localDate(Date()) }

    var body: some View {
        Button { open = true } label: {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 8) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: plan.planName.flatMap { $0.isEmpty ? nil : $0 } ?? L10n.tr("Posilovna"))
                            .font(Typo.heading(26, relativeTo: .title2))
                            .foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(verbatim: Fmt.capitalized(Fmt.relativeDay(date, today: AppModel.localDate(Date()))))
                            .font(Typo.small).foregroundStyle(Palette.muted)
                    }
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint).padding(.top, 8)
                }
                WorkoutNumberRow(cells: Self.cells(proposal, minutes: action.minutes.map { Int($0) }))
                if let line = plan.rationale?.nilIfBlank {
                    Text(verbatim: line).font(Typo.small).foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(L10n.tr("Otevře celý trénink"))
        .accessibilityIdentifier("coach.gym-card")
        .sheet(isPresented: $open) {
            NavigationStack {
                GymSessionView(date: date, proposal: proposal.day, minutes: action.minutes.map { Int($0) }, confirm: confirm)
            }
        }
    }

    /// Time (the whole session, as asked), the exercises and their work sets.
    static func cells(_ proposal: GymProposal, minutes: Int?) -> [WorkoutNumberRow.Cell] {
        let exercises = proposal.exercises
        var cells: [WorkoutNumberRow.Cell] = []
        if let minutes, minutes > 0 {
            let clock = GymCoach.clock(minutes)
            cells.append(.init(label: L10n.tr("Čas"), value: clock.value, unit: clock.unit))
        }
        cells.append(.init(label: L10n.tr("Cviky"), value: String(exercises.count)))
        cells.append(.init(label: L10n.tr("Série"), value: String(exercises.reduce(0) { $0 + max(1, $1.sets) })))
        return cells
    }
}
