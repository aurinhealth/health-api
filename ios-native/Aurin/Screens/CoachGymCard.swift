import SwiftUI

/// The coach's gym proposal in the chat as the Training card (1.1.2, Petr
/// 2026-12-10, "Mock up ok. Jen v našem designu"): the serif title and day,
/// Time | Exercises | Sets, what the coach added or left out. A tap opens the
/// planned gym detail with the proposal (technique, history, sets) and Confirm.
struct CoachGymCard: View {
    let action: CoachAction
    let plan: GymPreviewResponse.Plan
    /// The plan before the last quick change: each changed weight shows "old → new kg".
    var before: GymPreviewResponse.Plan? = nil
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
                ForEach(Array(Self.changes(proposal, before: before).enumerated()), id: \.offset) { _, c in
                    HStack {
                        Text(verbatim: c.name).foregroundStyle(Palette.ink)
                        Spacer(minLength: 8)
                        Text(verbatim: "\(LiftWeight.shown(c.old) ?? c.old) → \(LiftWeight.shown(c.new) ?? c.new) \(LiftWeight.unit())").foregroundStyle(Palette.green).fontWeight(.semibold).monospacedDigit()
                    }
                    .font(Typo.caption)
                }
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

    /// Exercises whose weight the last quick change moved (1.1.1 #1594), in plan order.
    static func changes(_ proposal: GymProposal, before: GymPreviewResponse.Plan?) -> [(name: String, old: String, new: String)] {
        guard let before else { return [] }
        let was = Dictionary(GymProposal(draftId: nil, planName: "", rationale: nil, rows: before.rows, muscles: [:]).exercises.map { ($0.name, $0.kg) }, uniquingKeysWith: { a, _ in a })
        return proposal.exercises.compactMap { e in
            guard let old = was[e.name], !old.isEmpty, !e.kg.isEmpty, old != e.kg else { return nil }
            return (e.name, old, e.kg)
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
