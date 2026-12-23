import SwiftUI

/// Knihovna → About this workout → the coach (concept
/// prubeh-treninku-koncept/5-knihovna.html, point f): the athlete asks in
/// their own words ("Make it 45 min and a bit easier"), the coach answers with
/// a new version shown next to the old one ("was 10 min"), and nothing changes
/// until Use this version.
struct LibraryCoachEdit: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// The version shown in the detail now (the original or the coach's last one).
    let workout: LibraryWorkout
    let sport: String
    let indoor: Bool
    let use: (LibraryWorkout) -> Void

    @State private var asked: String?
    @State private var answer: String?
    @State private var proposal: LibraryWorkout?
    @State private var waiting = false
    /// The request ran into the AI consent (403): the card, then it goes out again.
    @State private var needsConsent = false
    @State private var input = ""
    @FocusState private var typing: Bool

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("O tomto tréninku").font(Typo.heading(28, relativeTo: .title2)).foregroundStyle(Palette.ink)
                        Spacer()
                        Button("Zavřít") { dismiss() }.font(.subheadline).foregroundStyle(Palette.muted)
                    }
                    Text(verbatim: [LibraryWorkoutCard.shownName(workout.name), workout.duration_minutes.map { Fmt.duration(Int($0)) }]
                        .compactMap { $0 }.joined(separator: ", "))
                        .font(Typo.small).foregroundStyle(Palette.muted)
                    if let asked {
                        Text(verbatim: asked).font(Typo.body).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 14).padding(.vertical, 10)
                            .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .frame(maxWidth: .infinity, alignment: .trailing)
                    }
                    if waiting {
                        CoachThinking(text: L10n.tr("Kouč píše…"))
                    } else if let answer {
                        Text(verbatim: answer).font(Typo.coach(19)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                    }
                    if needsConsent { consentCard }
                    if let proposal, !waiting { preview(proposal) }
                }
                .padding(24)
            }
            .scrollDismissesKeyboard(.interactively)
            composer
        }
        .presentationDetents([.large])
        .presentationBackground(Palette.sheet)
    }

    private var consentCard: some View {
        AIConsentCard(allow: { try await model.api.allowAI() }, later: {
            needsConsent = false
            input = [asked ?? "", input].filter { !$0.isEmpty }.joined(separator: "\n")
            asked = nil
        }) {
            model.setAIOff(false)
            let draft = input
            await send(asked ?? "")
            input = draft
        }
    }

    /// The new version with the old values under each changed step, and the two choices.
    private func preview(_ new: LibraryWorkout) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: LibraryWorkoutCard.shownName(new.name)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                if let d = new.duration_minutes { Text(verbatim: Fmt.duration(Int(d))).font(Typo.number(20)).foregroundStyle(Palette.ink) }
            }
            if let old = workout.duration_minutes, let d = new.duration_minutes, Int(old) != Int(d) {
                Text(L10n.f("bylo %@", Fmt.duration(Int(old)))).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            if let blocks = new.steps, !blocks.isEmpty {
                LibraryStepsBar(blocks: blocks, sport: sport).frame(height: 22)
                ForEach(Array(blocks.enumerated()), id: \.offset) { i, block in
                    VStack(alignment: .leading, spacing: 2) {
                        StepBlockRow(block: block)
                        ForEach(Array(Self.was(block, workout.steps?.count == blocks.count ? workout.steps?[i] : nil).enumerated()), id: \.offset) { _, line in
                            Text(L10n.f("bylo %@", line)).font(Typo.caption).foregroundStyle(Palette.muted).padding(.leading, 40)
                        }
                    }
                }
            }
            HStack(spacing: 10) {
                SecondaryButton(title: "Nechat původní") { dismiss() }
                PrimaryButton(title: "Použít tuhle verzi") { use(new); dismiss() }
            }
            .padding(.top, 4)
        }
        .padding(16)
        .cardSurface(cornerRadius: 20)
    }

    /// What a changed block was: "4×" when the repeats changed, each changed step as it read.
    static func was(_ new: PlannedWorkout.Block, _ old: PlannedWorkout.Block?) -> [String] {
        guard let old else { return [] }
        var lines: [String] = []
        if (old.repeats ?? 1) != (new.repeats ?? 1) { lines.append("\(old.repeats ?? 1)×") }
        let before = old.steps ?? [], after = new.steps ?? []
        guard before.count == after.count else { return lines }
        for (o, n) in zip(before, after) where StepBlockRow.describe(o) != StepBlockRow.describe(n) {
            lines.append(StepBlockRow.describe(o))
        }
        return lines
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 10) {
            if asked == nil {
                HStack(spacing: 8) {
                    ForEach(["Kratší", "Lehčí", "Těžší"], id: \.self) { chip in
                        Button { Task { await send(L10n.tr(chip)) } } label: {
                            Text(verbatim: L10n.tr(chip)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                .padding(.horizontal, 14).frame(minHeight: 44)
                                .background(Palette.card, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            HStack(spacing: 10) {
                TextField("Zeptej se nebo něco změň", text: $input, axis: .vertical)
                    .lineLimit(1...4).focused($typing).submitLabel(.send)
                    .onSubmit { Task { await send(input) } }
                Button { Task { await send(input) } } label: {
                    Image(systemName: "arrow.up.circle.fill").font(.title2).foregroundStyle(Palette.ink)
                        .frame(width: 44, height: 44)
                }
                .disabled(waiting || input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityLabel(Text(verbatim: L10n.tr("Odeslat")))
            }
            .padding(.horizontal, 14).frame(minHeight: 46)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .padding(.horizontal, 20).padding(.vertical, 12)
        .disabled(waiting)
    }

    private func send(_ text: String) async {
        let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty, !waiting else { return }
        asked = words
        input = ""
        typing = false
        needsConsent = false
        waiting = true
        defer { waiting = false }
        do {
            let out = try await model.api.editWorkout(id: proposal?.id ?? workout.id, request: words, sport: sport, indoor: indoor)
            answer = out.message
            // A refused change leaves no version to take; a question keeps the last one.
            if let new = out.workout { proposal = new } else if out.status == "error" { proposal = nil }
        } catch APIError.aiConsentRequired {
            answer = nil
            needsConsent = true
        } catch APIError.subscriptionRequired {
            asked = nil
            answer = nil
            dismiss()
            Paywall.present(model)
        } catch {
            answer = error.localizedDescription
        }
    }
}
