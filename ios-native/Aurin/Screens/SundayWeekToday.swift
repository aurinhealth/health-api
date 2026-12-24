import SwiftUI

/// The Sunday summary on Today (1.1.2, A2 mockup v2, Petr 2026-12-10): from
/// Sunday 19:00 to Monday 12:00 the one coach card says how the week went and
/// Open leads to the coach chat, which opens on the summary (CoachView openPosted).
/// Numbers from GET /app/api/coach/week-summary, no AI. Once the summary was
/// opened in the chat (from here or from the push), Today goes back to the day.
enum SundayWeek {
    /// Set by CoachView when the chat posted or opened the week's summary.
    static let openedKey = "today.weekSummaryOpened"

    /// The Monday of the week to sum up, or nil outside Sunday 19:00 to Monday 12:00.
    static func start(_ now: Date = Date(), calendar: Calendar = .current) -> String? {
        let weekday = calendar.component(.weekday, from: now), hour = calendar.component(.hour, from: now)
        let back: Int
        if weekday == 1 && hour >= 19 { back = 6 } else if weekday == 2 && hour < 12 { back = 7 } else { return nil }
        guard let monday = calendar.date(byAdding: .day, value: -back, to: now) else { return nil }
        return AppModel.localDate(monday)
    }

    /// Planned sessions done: planned minus missed, as the server's headline, and never
    /// more than was done at all (Sunday's session still ahead is not missed yet).
    /// The done count alone has the unplanned ones too: "5 of 3".
    static func done(_ summary: WeekSummary) -> Int {
        let w = summary.workouts
        guard w.planned > 0 else { return w.done }
        return max(0, min(w.done, w.planned - (summary.stoodOut?.missed?.count ?? 0)))
    }

    /// "4 of 5 sessions done this week." or, without a plan, "3 workouts this week."
    /// (never "3 of 0"); nil for a week with nothing in it.
    static func text(_ summary: WeekSummary) -> String? {
        let w = summary.workouts
        if w.planned > 0 { return L10n.f("%@ z %@ tréninků tohoto týdne hotovo.", String(done(summary)), String(w.planned)) }
        if w.done == 1 { return L10n.tr("1 trénink tento týden.") }
        return w.done > 1 ? L10n.f("%@ tréninků tento týden.", String(w.done)) : nil
    }
}

/// "Nov 16 to 22 / Your week / Open" inside Today's coach card.
struct SundayWeekRow: View {
    let summary: WeekSummary
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: L10n.f("%@ až %@", Fmt.dayMonthShort(summary.start), Fmt.dayMonthShort(summary.end)))
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                    Text("Tvůj týden").font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
                }
                Spacer(minLength: 8)
                Text("Otevřít").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.onButton)
                    .padding(.horizontal, 16).frame(minHeight: 32)
                    .background(Palette.button, in: Capsule())
            }
            .padding(.horizontal, 16).frame(minHeight: 64)
            .cardSurface(cornerRadius: 22)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.top, 14)
        .accessibilityElement(children: .combine)
    }
}
