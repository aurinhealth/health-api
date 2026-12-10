import SwiftUI

// The cards under the coach's own messages from the rules (concept 09, pages
// 7 and 8): the week's summary on Sunday evening. Numbers from the server,
// no AI; the "From …" line stands under the card.

/// "Your week" under the Sunday message (A2 mockup v2, Petr 2026-12-10): the
/// week's dates and Open, which shows the week's numbers (YourWeekView).
struct WeekSummaryCard: View {
    let summary: WeekSummary
    /// Your week's "Plan next week with the coach"; nil once the chat has a proposal.
    var planNext: (() -> Void)? = nil
    @State private var open = false

    var body: some View {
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
        .onTapGesture { open = true }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { open = true }
        .sheet(isPresented: $open) { YourWeekView(summary: summary, planNext: planNext) }
    }

    /// "5 of 6", or "5" for a week without a plan.
    static func count(_ done: Int, of planned: Int) -> String {
        planned > 0 ? L10n.f("%@ z %@", String(done), String(planned)) : String(done)
    }
}

/// "What stood out" under the week's card: the best session and the missed ones,
/// each with the sport's colour bar (src/coach-week-summary.js stoodOut).
struct StoodOutCard: View {
    let stoodOut: WeekSummary.StoodOut

    var rows: [(sport: String, title: String, text: String?, missed: Bool)] {
        (stoodOut.wentWell ?? []).prefix(2).map { ($0.sport, $0.title, $0.detail, false) }
            + (stoodOut.missed ?? []).prefix(2).map { ($0.sport, L10n.f("%@, vynecháno", $0.title), $0.pattern, true) }
    }

    var body: some View {
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("CO VYČNÍVALO").font(Typo.caption.weight(.semibold)).tracking(2).foregroundStyle(Palette.muted)
                    .accessibilityAddTraits(.isHeader)
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        HStack(alignment: .top, spacing: 12) {
                            RoundedRectangle(cornerRadius: 2).fill(Palette.Sport.color(row.sport).opacity(row.missed ? 0.35 : 1))
                                .frame(width: 4).accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: row.title).font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
                                if let text = row.text { Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.secondary) }
                            }
                            .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.vertical, 12)
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.horizontal, 16)
                .cardSurface(cornerRadius: 22)
            }
        }
    }
}

/// The proposal for next week in the chat: its sessions with "moved from",
/// the quick changes and Save to Training; after saving, Open Training and Undo.
struct WeekDraftCard: View {
    let draft: WeekDraft
    /// Only the latest proposal of the chat takes taps.
    let live: Bool
    var listAbove = true
    let busy: Bool
    var adjust: (WeekDraft.Chip) -> Void
    var save: () -> Void
    var undo: () -> Void
    var openTraining: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            // After saving, the latest reply holds only Open Training and Undo: the week is above it.
            if !(live && listAbove && draft.status == "confirmed") { list }
            if live, draft.status == "draft" {
                CoachChips(chips: (draft.chips ?? []).map(\.label)) { label in
                    if let chip = draft.chips?.first(where: { $0.label == label }) { adjust(chip) }
                }
                .disabled(busy)
                Button(action: save) {
                    Text("Uložit do Tréninku").font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(minHeight: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain).disabled(busy)
            } else if live, draft.status == "confirmed" {
                HStack(spacing: 8) {
                    pill("Otevřít Trénink", action: openTraining)
                    pill("Vrátit", action: undo).disabled(busy)
                }
                Text("Vrátit dá zpátky plán, který jsi měl předtím.").font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.f("TÝDEN OD %@", Fmt.dayMonthShort(draft.weekStart).uppercased()))
                .font(Typo.caption.weight(.semibold)).tracking(2).foregroundStyle(Palette.muted)
                .padding(.top, 14).padding(.bottom, 4)
                .accessibilityAddTraits(.isHeader)
            ForEach(draft.sessions, id: \.date) { day in
                Rectangle().fill(Palette.hairline).frame(height: 1)
                HStack(spacing: 12) {
                    Text(verbatim: day.dayShort).font(Typo.small).foregroundStyle(Palette.muted).frame(width: 36, alignment: .leading)
                    RoundedRectangle(cornerRadius: 2).fill(Palette.Sport.color(day.sport ?? "gym")).frame(width: 4, height: 20)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: day.title).font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                        if let moved = day.movedLabel { Text(verbatim: moved).font(Typo.caption).foregroundStyle(AurinMark.amber) }
                    }
                    Spacer(minLength: 8)
                    Text(verbatim: Fmt.duration(day.minutes)).font(Typo.small).foregroundStyle(Palette.muted)
                }
                .frame(minHeight: 46)
                .accessibilityElement(children: .combine)
            }
            Rectangle().fill(Palette.hairline).frame(height: 1)
            Text(verbatim: L10n.f("%@, %@", Self.sessionCount(draft.sessions.count), Fmt.duration(draft.minutes)))
                .font(Typo.caption).foregroundStyle(Palette.muted).padding(.vertical, 10)
        }
        .padding(.horizontal, 16)
        .cardSurface(cornerRadius: 22)
    }

    /// "5 sessions".
    static func sessionCount(_ n: Int) -> String {
        n == 1 ? L10n.tr("1 trénink") : (2...4).contains(n) ? L10n.f("%d tréninky", n) : L10n.f("%d tréninků", n)
    }

    private func pill(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                .padding(.horizontal, 18).frame(minHeight: 44)
                .overlay(Capsule().strokeBorder(Palette.ink.opacity(0.16)))
        }
        .buttonStyle(.plain)
    }
}

/// Behind a chip of the race-week message (concept 09, 8): "Fuel and drinks"
/// (chip 0) or "Pacing plan" (chip 1), shown on the phone, no message sent.
struct RaceWeekCard: View {
    let week: RaceWeek
    /// Which of week.chips the athlete tapped.
    let chip: Int

    var body: some View {
        if chip == 0, let fuel = week.fuel {
            card(from: fuel.from) {
                ForEach(Array(fuel.rows.enumerated()), id: \.offset) { _, row in
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: row.title).font(Typo.body).foregroundStyle(Palette.ink)
                        if let text = row.text, !text.isEmpty { Text(verbatim: text).font(Typo.caption).foregroundStyle(Palette.muted) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityElement(children: .combine)
                }
                if let note = fuel.note, !note.isEmpty { footnote(note) }
            }
        } else if chip == 1, let pacing = week.pacing {
            card(from: pacing.from) {
                if let line = pacing.line, !line.isEmpty {
                    Text(verbatim: line).font(Typo.small).foregroundStyle(Palette.secondary)
                }
                ForEach(Array(pacing.segments.enumerated()), id: \.offset) { _, segment in
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: Self.range(segment)).font(Typo.body).foregroundStyle(Palette.ink)
                            if let cue = segment.cue, !cue.isEmpty { Text(verbatim: cue).font(Typo.caption).foregroundStyle(Palette.muted) }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        if let value = segment.paceText ?? segment.wattsText {
                            Text(verbatim: value).font(Typo.heading(20)).foregroundStyle(Palette.ink)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
                ForEach([pacing.climb, pacing.sight].compactMap { $0 }, id: \.self) { footnote($0) }
            }
        }
    }

    /// The chip's words as the title, the race under it, the rows, then "From …" under the card.
    private func card<Rows: View>(from: String?, @ViewBuilder rows: () -> Rows) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: week.chips?[safe: chip] ?? "").font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    let race = [week.race.name, week.race.date.map { Fmt.weekdayDayMonth($0) }].compactMap { $0 }.joined(separator: ", ")
                    if !race.isEmpty { Text(verbatim: race).font(Typo.caption).foregroundStyle(Palette.muted) }
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                rows()
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 26)
            if let from, !from.isEmpty {
                Text(verbatim: from).font(Typo.caption).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func footnote(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.secondary)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 4)
    }

    /// "km 1 to 5", "km 17 to 21.1" or "0 to 100 m".
    static func range(_ s: RaceWeek.Pacing.Segment) -> String {
        let number = { (v: Double) in v.rounded() == v ? String(Int(v)) : Fmt.decimal(v) }
        if let from = s.fromKm, let to = s.toKm { return L10n.f("km %@ až %@", number(from), number(to)) }
        if let from = s.fromM, let to = s.toM { return L10n.f("%@ až %@ m", number(from), number(to)) }
        return ""
    }
}
