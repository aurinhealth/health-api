import SwiftUI

/// "Earlier today you felt tired. Still tired?" in Today's coach card
/// (Ranní otázka concept, 2026-11-16): Better now, Go lighter, Keep plan;
/// after Go lighter the session it replaced, with Undo.
struct TiredCheckBlock: View {
    @Environment(AppModel.self) private var model
    let check: TodaySnapshot.TiredCheck
    @State private var working = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if check.state == "ask" {
                CoachAnswerButtons(options: [("better", L10n.tr("Už je mi líp")), ("lighter", L10n.tr("Zlehčit")), ("keep", L10n.tr("Nechat plán"))],
                                   working: working || model.demo) { answer in
                    await run { try await model.api.answerTired(answer) }
                }
            } else if check.answer == "lighter", let from = check.from {
                HStack(spacing: 12) {
                    Text(verbatim: L10n.f("Původně %@", from)).font(Typo.small).foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Button { Task { await run { try await model.api.restoreEasedPlans() } } } label: {
                        Text("Vrátit").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 16).frame(minHeight: 44)
                            .background(Palette.track, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(working || model.demo)
                }
            }
            if let error {
                Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func run(_ step: () async throws -> Void) async {
        working = true; error = nil
        do { try await step(); await MissedWorkoutBlock.reload(model) } catch { self.error = error.localizedDescription }
        working = false
    }
}

/// Back from Sick (src/illness-return.js): "Easing back in" with its steps
/// and, after today's session, "How did it feel?" (Felt fine, Felt hard,
/// Symptoms came back).
struct IllnessReturnBlock: View {
    @Environment(AppModel.self) private var model
    let card: TodaySnapshot.IllnessReturn
    @State private var note: String?
    @State private var working = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: L10n.f("Den %@ z %@", String(card.day), String(card.easyDays))).font(Typo.small).foregroundStyle(Palette.secondary)
            VStack(alignment: .leading, spacing: 6) {
                ForEach(card.rows, id: \.self) { row in
                    Text(verbatim: row).font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                }
            }
            if let note {
                Text(verbatim: note).font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            } else if let ask = card.ask {
                Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 2)
                Text(verbatim: ask).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                CoachAnswerButtons(options: [("fine", L10n.tr("Bylo to v pohodě")), ("hard", L10n.tr("Bylo to těžké")), ("symptoms", L10n.tr("Potíže se vrátily"))],
                                   working: working || model.demo) { answer in
                    working = true; error = nil
                    // Paused again: the coach's sentence about a doctor stays on screen; Today updates on its next refresh.
                    do { if let paused = try await model.api.answerReturn(answer) { note = paused } else { await MissedWorkoutBlock.reload(model) } } catch { self.error = error.localizedDescription }
                    working = false
                }
            } else if let answer = card.answerText {
                Text(verbatim: answer).font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            }
            if let caution = card.doctor ?? card.caution {
                Text(verbatim: caution + " " + L10n.tr("Trenérská rada, ne lékařská.")).font(Typo.small).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let error {
                Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// The coach's three answers, one under another, each a full-width capsule.
struct CoachAnswerButtons: View {
    let options: [(String, String)]
    let working: Bool
    let answer: (String) async -> Void

    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                Button { Task { await answer(option.0) } } label: {
                    Text(verbatim: option.1).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(minHeight: 44)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .disabled(working)
    }
}
