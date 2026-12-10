import SwiftUI

/// "Your week" (A2 mockup v2, Petr 2026-12-10), opened from the card under the
/// coach's Sunday message: the week's three lines, what was missed, the coach's
/// note and the way back to planning next week in the chat. Numbers from the
/// server's rules (GET /app/api/coach/week-summary), no AI.
struct YourWeekView: View {
    let summary: WeekSummary
    /// Back in the chat with next week's proposal; nil when the chat already shows one.
    var planNext: (() -> Void)? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var model
    /// The focus picked here; starts from the server's.
    @State private var focus: String?
    @State private var saving = false
    @State private var focusError: String?

    init(summary: WeekSummary, planNext: (() -> Void)? = nil) {
        self.summary = summary
        self.planNext = planNext
        _focus = State(initialValue: summary.focusChosen)
    }

    var body: some View {
        DetailTemplate(title: L10n.f("%@ až %@", Fmt.dayMonthShort(summary.start), Fmt.dayMonthShort(summary.end)), glow: Palette.Glow.training) {
            CoachEntry(view: "training")
        } content: {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(Self.lines(summary).enumerated()), id: \.offset) { i, line in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        HStack(alignment: .center, spacing: 14) {
                            if let number = line.number {
                                Text(verbatim: number).font(Typo.number(26)).foregroundStyle(Palette.ink)
                                    .lineLimit(1).fixedSize().frame(minWidth: 96, alignment: .leading)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                if let title = line.title { Text(verbatim: title).font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink) }
                                Text(verbatim: line.text).font(Typo.body).foregroundStyle(Palette.secondary)
                            }
                            .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .padding(.vertical, 13)
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.horizontal, 16)
                .cardSurface(cornerRadius: 22)
                if let missed = Self.missedLine(summary) {
                    Text(verbatim: missed).font(Typo.caption).foregroundStyle(Palette.muted).padding(.horizontal, 4)
                }
                if let note = summary.stoodOut?.note {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 10) {
                            TwoLights(size: 20)
                            Text("Kouč").font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                        }
                        Text(verbatim: note).font(Typo.heading(22, relativeTo: .title3)).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .cardSurface(cornerRadius: 22)
                    .padding(.top, 8)
                }
                if let options = summary.focusOptions, !options.isEmpty {
                    Text("JEDEN FOKUS NA PŘÍŠTÍ TÝDEN").font(Typo.caption.weight(.semibold)).tracking(2).foregroundStyle(Palette.muted)
                        .padding(.top, 18).padding(.horizontal, 4)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(options, id: \.id) { option in
                        Button { Task { await pick(option.id) } } label: {
                            HStack(spacing: 12) {
                                Text(verbatim: option.text).font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 8)
                                Circle().strokeBorder(focus == option.id ? Palette.green : Palette.ink.opacity(0.3), lineWidth: 1.5)
                                    .overlay(Circle().fill(focus == option.id ? Palette.green : .clear).padding(5))
                                    .frame(width: 22, height: 22)
                            }
                            .padding(.horizontal, 16).frame(minHeight: 52)
                            .cardSurface(cornerRadius: 18)
                            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(focus == option.id ? Palette.green : .clear, lineWidth: 1.5))
                        }
                        .buttonStyle(.plain)
                        .disabled(saving)
                        .accessibilityAddTraits(focus == option.id ? .isSelected : [])
                    }
                    Text(focusError ?? (focus == nil ? L10n.tr("Klepnutím jeden uložíš. Během týdne ho můžeš změnit.") : L10n.tr("Uloženo. Kouč ti ho během týdne připomene.")))
                        .font(Typo.caption).foregroundStyle(Palette.muted).padding(.horizontal, 4)
                }
                if let planNext {
                    Button { dismiss(); planNext() } label: {
                        Text("Naplánovat příští týden s koučem").font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(minHeight: 50)
                            .background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 18)
                }
                if let from = summary.from {
                    Text(verbatim: from).font(Typo.caption).foregroundStyle(Palette.muted).padding(.top, 6)
                }
            }
            .padding(.top, 20)
        }
    }

    /// One tap saves the focus, a tap on the saved one clears it.
    private func pick(_ id: String) async {
        guard !model.demo else { focus = focus == id ? nil : id; return }
        let next = focus == id ? nil : id
        saving = true
        defer { saving = false }
        do {
            try await model.api.setWeekFocus(start: summary.start, id: next)
            focus = next
            focusError = nil
        } catch {
            focusError = error.localizedDescription
        }
    }

    struct Line: Equatable {
        var number: String? = nil
        var title: String? = nil
        let text: String
    }

    /// Workouts and time, sleep against the usual, the best session (up to three lines).
    static func lines(_ s: WeekSummary) -> [Line] {
        var out: [Line] = []
        let w = s.workouts
        // Planned minus missed, as the server's headline; without the missed list, the done count.
        let done = w.planned > 0 && s.stoodOut?.missed != nil ? w.planned - (s.stoodOut?.missed?.count ?? 0) : w.done
        out.append(Line(number: WeekSummaryCard.count(max(0, done), of: w.planned),
                        text: L10n.f(w.planned > 0 ? "tréninků hotovo, %@" : "zaznamenaných tréninků, %@", Fmt.duration(s.minutes.total))))
        if let sleep = s.sleep, let avg = sleep.averageMinutes {
            let minutes = Int(avg.rounded())
            var text = L10n.tr("Průměrný spánek")
            if let usual = sleep.usualMinutes {
                let diff = Int((avg - usual).rounded())
                text = abs(diff) < 10 ? L10n.tr("Průměrný spánek, jako obvykle")
                    : diff > 0 ? L10n.f("Průměrný spánek, o %@ víc než obvykle", Fmt.duration(diff))
                    : L10n.f("Průměrný spánek, o %@ méně než obvykle", Fmt.duration(-diff))
            }
            out.append(Line(number: Fmt.duration(minutes), text: text))
        } else if let sleep = s.sleep, !sleep.text.isEmpty {
            out.append(Line(text: sleep.text))
        }
        if let best = s.stoodOut?.wentWell?.first, let detail = best.detail {
            out.append(Line(title: best.title, text: detail))
        }
        return out
    }

    /// "Tempo run, missed. Thursday, the second Thursday in four weeks."
    static func missedLine(_ s: WeekSummary) -> String? {
        guard let m = s.stoodOut?.missed?.first else { return nil }
        let first = L10n.f("%@, vynecháno.", m.title)
        guard let pattern = m.pattern else { return first }
        return first + " " + pattern + "."
    }
}
