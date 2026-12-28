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
    static func text(_ summary: WeekSummary, last: Bool = false) -> String? {
        let w = summary.workouts
        if w.planned > 0 { return L10n.f(last ? "%@ z %@ tréninků minulého týdne hotovo." : "%@ z %@ tréninků tohoto týdne hotovo.", String(done(summary)), String(w.planned)) }
        if w.done == 1 { return L10n.tr(last ? "1 trénink minulý týden." : "1 trénink tento týden.") }
        return w.done > 1 ? L10n.f(last ? "%@ tréninků minulý týden." : "%@ tréninků tento týden.", String(w.done)) : nil
    }
}

/// The coach's own proposal for next week changed in the chat: Today's card asks again.
enum WeekProposalState {
    static let key = "today.weekProposalRevision"
    static func changed() { UserDefaults.standard.set(UserDefaults.standard.integer(forKey: key) + 1, forKey: key) }
}

/// "Proposed week / 5 sessions, 6 h / Open" and the seven days with their sports,
/// inside Today's coach card with Pro (approved 2026-12-27, coach-week-proposal).
/// The same proposal as in the chat, not saved until the athlete saves it there.
struct ProposedWeekRow: View {
    let week: WeekDraft
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    private var amount: String { L10n.f("%@, %@", WeekDraftCard.sessionCount(week.sessions.count), Fmt.duration(week.minutes)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button(action: open) {
                // Large text: Open under the words, so they are not cut into syllables.
                let row = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
                row {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Navržený týden").font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
                        Text(verbatim: amount).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    if !typeSize.isAccessibilitySize { Spacer(minLength: 8) }
                    Text("Otevřít").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.onButton)
                        .padding(.horizontal, 16).frame(minHeight: 36)
                        .background(Palette.button, in: Capsule())
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            HStack(spacing: 0) {
                ForEach(week.days, id: \.date) { day in
                    VStack(spacing: 7) {
                        Text(verbatim: Fmt.weekdayShort(day.date)).font(Typo.caption).foregroundStyle(Palette.muted)
                            .lineLimit(1).minimumScaleFactor(0.6)
                            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                        disc(day).frame(width: 36, height: 36)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Self.spoken(week))
        }
    }

    /// The day's sport, a second one small on its edge; a rest day is a pale disc.
    @ViewBuilder private func disc(_ day: WeekDraft.Day) -> some View {
        if day.rest {
            Circle().fill(Palette.ink.opacity(0.07)).frame(width: 26, height: 26)
        } else {
            let sports = day.sports ?? [day.sport ?? "gym"]
            SportDisc(sport: sports.first ?? "gym", size: 34)
                .overlay(alignment: .bottomTrailing) {
                    if let second = sports[safe: 1] {
                        SportDisc(sport: second, size: 17).background(Palette.card, in: Circle()).offset(x: 4, y: 4)
                    }
                }
        }
    }

    /// "Monday Strength training, Tuesday Intervals": the days with a session.
    static func spoken(_ week: WeekDraft) -> String {
        week.sessions.map { Fmt.weekdayTitle($0.date) + " " + $0.title }.joined(separator: ", ")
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
