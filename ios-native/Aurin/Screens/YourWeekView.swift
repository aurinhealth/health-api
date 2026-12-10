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

    struct Line: Equatable {
        var number: String? = nil
        var title: String? = nil
        let text: String
    }

    /// Workouts and time, sleep against the usual, the best session (up to three lines).
    static func lines(_ s: WeekSummary) -> [Line] {
        var out: [Line] = []
        let w = s.workouts
        out.append(Line(number: WeekSummaryCard.count(w.planned > 0 ? w.planned - (s.stoodOut?.missed?.count ?? 0) : w.done, of: w.planned),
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
