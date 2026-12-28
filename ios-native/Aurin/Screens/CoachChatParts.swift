import SwiftUI

// Coach chat parts (approved screen coach-chat): the coach's words bare on the
// background, the athlete's in a green bubble, the opening, the prompts above
// the field and the app's own lines (the week's messages, offline, an error)
// in its own voice, not the coach's.

/// The athlete's message: a green bubble on the right.
struct CoachUserBubble<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content
            .foregroundStyle(.white)
            .padding(.horizontal, 15).padding(.vertical, 9)
            .background(CoachLook.bubble, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

/// The coach's words: no bubble and no sign of the coach, the header has it.
struct CoachWords: View {
    let text: String

    var body: some View {
        CoachMarkdown(text: text, chat: true).equatable()
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// While the coach works: one grey line of what it does now and, from 3 s, the
/// seconds. Gone once the answer and its card are there. VoiceOver reads the step only.
struct CoachThinkingRow: View {
    let text: String
    var since: Date? = nil
    @State private var appeared = Date()

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let seconds = Int(context.date.timeIntervalSince(since ?? appeared))
            HStack(spacing: 8) {
                Text(verbatim: text)
                    .contentTransition(.opacity)
                    .animation(.easeInOut(duration: 0.25), value: text)
                if seconds >= 3 { Text(verbatim: L10n.f("%lld s", seconds)).monospacedDigit() }
            }
            .font(Typo.body).foregroundStyle(CoachLook.muted)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }
}

/// The questions to ask next under the latest answer: rows with an arrow, one tap sends.
struct CoachFollowUps: View {
    let questions: [String]
    var tap: (String) -> Void

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(questions.enumerated()), id: \.offset) { i, question in
                if i > 0 { Rectangle().fill(CoachLook.line).frame(height: 1) }
                Button { tap(question) } label: {
                    HStack(spacing: 14) {
                        Image(systemName: "arrow.turn.down.right").scaledFont(14, weight: .medium, cap: .denseCap).foregroundStyle(CoachLook.muted)
                            .accessibilityHidden(true)
                        Text(verbatim: question).font(Typo.bodyStrong).foregroundStyle(CoachLook.ink)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 11).frame(minHeight: 46)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }
}

/// A line of the app itself in the chat (the week's messages, offline):
/// small, grey and centred, without the coach's symbol.
struct CoachSystemLine: View {
    let text: String

    var body: some View {
        Text(verbatim: text)
            .font(Typo.small).foregroundStyle(Palette.muted)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
    }
}

/// The chat opened from a detail, before the first message: what it is about.
struct CoachOpening: View {
    let subject: CoachSubject

    var body: some View {
        VStack(spacing: 0) {
            CoachLights(size: 72).padding(.bottom, 18)
            Text("Co potřebuješ?").font(Typo.sentenceItalic(31, relativeTo: .title)).foregroundStyle(CoachLook.green)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("coach.opening")
            CoachSubjectCard(subject: subject).padding(.top, 22)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }
}

/// The two lights in a box of their own size, as large in it as the approved chat draws them.
struct CoachLights: View {
    let size: CGFloat
    var mode: TwoLights.Mode = .idle

    var body: some View {
        TwoLights(size: size * 1.5, mode: mode, spheres: true).frame(width: size, height: size)
    }
}

/// The prompts above the field on the opening: one tap sends one.
struct CoachPrompts: View {
    let prompts: [String]
    var send: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(prompts, id: \.self) { prompt in
                Button { send(prompt) } label: {
                    Text(verbatim: prompt)
                        .font(Typo.bodyStrong).foregroundStyle(CoachLook.ink)
                        .multilineTextAlignment(.leading)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .frame(minHeight: 44)
                        .coachGlass(in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The week's messages are used up: what still works, and more messages
/// when they are on sale. No number for the limit (Petr, step 5 decision 5).
struct CoachUsedUpCard: View {
    var more: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Tvůj plán jede dál").font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
            Text("Co funguje i bez zpráv").font(Typo.caption).foregroundStyle(Palette.muted)
            Text("Karty kouče dál potvrdíš, plán na týden přijde jako obvykle a otázky na tvoje data dole jsou zdarma.")
                .font(Typo.small).foregroundStyle(Palette.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)
            if let more {
                Button(action: more) {
                    Text("Získat další zprávy").font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(minHeight: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 10)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 26)
    }
}

/// Under the athlete's message when no answer came: what happened and Try again.
struct CoachFailedLine: View {
    let text: String
    var retry: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Button(action: retry) {
                Text("Zkusit znovu").font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                    .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
    }
}

/// One changed value on a coach card: the name, what it is now and what it
/// becomes ("Day  Sat 14  Sun 15"). Only rows that change are shown.
struct CoachChangeRow: Equatable {
    let name: String
    let now: String
    let new: String

    /// The rows a proposal changes, from the fields the server sends with it.
    static func rows(_ a: CoachAction) -> [CoachChangeRow] {
        let day = { (d: String) in Fmt.weekdayShort(d) + " " + Fmt.dayNumber(d) }
        switch a.type {
        case "move":
            guard let from = a.eventSnapshot?.date, let to = a.date, from != to else { return [] }
            return [CoachChangeRow(name: L10n.tr("Den"), now: day(from), new: day(to))]
        case "activity_time":
            guard let from = a.fromTime, let to = a.time else { return [] }
            return [CoachChangeRow(name: L10n.tr("Čas"), now: ClockText.format(from), new: ClockText.format(to))]
        case "activity_kcal":
            guard let to = a.kcal else { return [] }
            return [CoachChangeRow(name: L10n.tr("Kalorie"), now: a.fromKcal.map { Fmt.int($0) } ?? "–", new: Fmt.int(to))]
        case "food_move":
            guard let from = a.fromMealName, let to = a.toMealName else { return [] }
            return [CoachChangeRow(name: L10n.tr("Jídlo"), now: from, new: to)]
        case "food_portion":
            guard let from = a.fromAmount, let to = a.toAmount else { return [] }
            let kcal = a.fromKcal.flatMap { f in a.kcal.map { CoachChangeRow(name: L10n.tr("Kalorie"), now: Fmt.int(f), new: Fmt.int($0)) } }
            return [CoachChangeRow(name: L10n.tr("Porce"), now: from, new: to)] + (kcal.map { [$0] } ?? [])
        case "gym_swap":
            guard let from = a.fromExercise, let to = a.toExercise else { return [] }
            return [CoachChangeRow(name: L10n.tr("Cvik"), now: from, new: to)]
        default: return []
        }
    }
}

/// NOW and NEW over the changed rows of a coach card.
struct CoachChangeTable: View {
    let rows: [CoachChangeRow]

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Spacer()
                SectionLabel(text: "Teď")
                SectionLabel(text: "Nově").frame(minWidth: 56, alignment: .trailing)
            }
            .padding(.bottom, 4)
            .accessibilityHidden(true)
            ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(verbatim: row.name).font(Typo.body).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Text(verbatim: row.now).font(Typo.small).foregroundStyle(Palette.muted).multilineTextAlignment(.trailing)
                    Text(verbatim: row.new).font(Typo.heading(22)).foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.trailing)
                        .frame(minWidth: 56, alignment: .trailing)
                }
                .padding(.vertical, 9)
                .overlay(alignment: .top) { if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(L10n.f("%@: teď %@, nově %@", row.name, row.now, row.new))
            }
        }
    }
}

/// "Plan around your knee?": the sports that load the sore part, each a
/// switch (ink disc with a tick when it rests); Confirm rests the ticked ones
/// while the coach remembers the pain (S3, T-KOUC-1).
struct PlanAroundBlock: View {
    let action: CoachAction
    @Binding var resting: Set<String>
    var decided: Bool

    /// The app's order of sports: Ride, Run, Swim, Gym.
    private var sports: [String] {
        let order = ["ride", "run", "swim", "gym", "strength"]
        return (action.sports ?? []).sorted { (order.firstIndex(of: $0) ?? 9) < (order.firstIndex(of: $1) ?? 9) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: L10n.f(decided ? "Plánuji s ohledem na bolest %@" : "Plánovat s ohledem na bolest %@?", action.label ?? ""))
                .font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            if !decided {
                Text("Tyhle sporty si odpočinou, dokud to bolí:").font(Typo.small).foregroundStyle(Palette.secondary)
                HStack(spacing: 8) {
                    ForEach(sports, id: \.self) { sport in
                        let on = resting.contains(sport)
                        Button {
                            if on { resting.remove(sport) } else { resting.insert(sport) }
                        } label: {
                            VStack(spacing: 6) {
                                ZStack(alignment: .topTrailing) {
                                    Image(systemName: SportIcon.symbol(sport == "gym" ? "strength" : sport))
                                        .scaledFont(16, weight: .semibold, cap: .denseCap)
                                        .foregroundStyle(Palette.Sport.color(sport))
                                        .frame(width: 40, height: 40)
                                        .background(Palette.Sport.color(sport).opacity(0.14), in: Circle())
                                    if on {
                                        Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Palette.onButton)
                                            .frame(width: 20, height: 20).background(Palette.button, in: Circle())
                                            .offset(x: 6, y: -4)
                                    }
                                }
                                Text(verbatim: L10n.tr(Self.names[sport] ?? sport)).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink)
                                // The word says what the tick means, so an unticked sport never looks switched off.
                                Text(verbatim: on ? L10n.tr("Odpočívá") : L10n.tr("Jede dál")).font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 10)
                            .background(Palette.ink.opacity(0.05), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.tr(Self.names[sport] ?? sport))
                        .accessibilityValue(on ? L10n.tr("odpočívá") : L10n.tr("jede dál"))
                        .accessibilityAddTraits(.isButton)
                    }
                }
                Text(verbatim: summary).font(Typo.small).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// "Běh si odpočine. Kolo jede dál.": what Confirm will do, live.
    private var summary: String {
        let rest = sports.filter { resting.contains($0) }.map { L10n.tr(Self.names[$0] ?? $0) }
        let go = sports.filter { !resting.contains($0) }.map { L10n.tr(Self.names[$0] ?? $0) }
        var parts: [String] = []
        if !rest.isEmpty { parts.append(L10n.f("Odpočívá: %@.", rest.joined(separator: ", "))) }
        if !go.isEmpty { parts.append(L10n.f("Jede dál: %@.", go.joined(separator: ", "))) }
        return parts.isEmpty ? L10n.tr("Vyber, co si odpočine.") : parts.joined(separator: " ")
    }

    static let names = ["ride": "Kolo", "run": "Běh", "swim": "Plavání", "gym": "Posilovna", "strength": "Posilovna"]
}

/// Under a coach answer (concept 09, 3): "From last night's sleep and this
/// morning's HRV", then "From memory: …", small and secondary. The server
/// writes both from what it read; the model writes no part of them.
struct CoachSourceLines: View {
    let sources: AssistantResult.Sources

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let from = sources.from, !from.isEmpty { Text(verbatim: from) }
            if let memory = sources.memory, !memory.isEmpty { Text(verbatim: memory) }
        }
        .font(Typo.caption).foregroundStyle(Palette.secondary)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The answers to a coach question as chips that wrap (concept 09, 3 and 4):
/// a tap sends the chip's text as the athlete's message, no chip stays selected.
struct CoachChips: View {
    let chips: [String]
    /// The chip whose choice is open under the row.
    var selected: String? = nil
    var tap: (String) -> Void

    var body: some View {
        FlowLayout(spacing: 8) {
            ForEach(chips, id: \.self) { chip in
                Button { tap(chip) } label: {
                    Text(verbatim: chip)
                        .font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                        .lineLimit(1)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 44)
                        .cardSurface(cornerRadius: 22)
                        .overlay { if chip == selected { Capsule().strokeBorder(Palette.ink, lineWidth: 1.5) } }
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(chip == selected ? .isSelected : [])
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
