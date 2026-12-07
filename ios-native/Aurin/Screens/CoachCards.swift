import SwiftUI

// The cards under the coach's own messages from the rules (concept 09, pages
// 7 and 8): the week's summary on Sunday evening and the 5-step Sunday flow.
// Numbers and proposals come from the server, no AI; the "From …" line stands
// under the card.

/// "Your week" under the Sunday message: workouts, time and word-only load
/// against the week before, each sport (including gym sets), and Step 2
/// "Co z týdne vyčnívá" right below when provided by the server.
struct WeekSummaryCard: View {
    let summary: WeekSummary
    var suggestionTapped = false
    var busy = false
    var onSuggestion: ((WeekSummary.StoodOut.SuggestionAction, WeekSummary.StoodOut.Suggestion) -> Void)? = nil
    @State private var planning = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Tvůj týden").font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    Text(verbatim: L10n.f("%@ až %@", Fmt.dayMonthShort(summary.start), Fmt.dayMonthShort(summary.end)))
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                    if let subline = summary.subline, !subline.isEmpty {
                        Text(verbatim: subline).font(Typo.small).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 2)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                Rectangle().fill(Palette.hairline).frame(height: 1)
                HStack(alignment: .top, spacing: 14) {
                    let w = summary.workouts
                    stat(L10n.tr("Tréninky"), Self.count(w.done, of: w.planned),
                         was: w.was.map { L10n.f("Minulý týden %@", Self.count($0.done, of: $0.planned)) })
                    stat(L10n.tr("Čas"), Fmt.duration(summary.minutes.total),
                         was: summary.minutes.was.map { L10n.f("Minulý týden %@", Fmt.duration($0)) })
                    if let loadLabel = summary.load?.label, !loadLabel.isEmpty {
                        stat(L10n.tr("Zátěž"), loadLabel, was: nil, singleLine: true)
                    }
                }
                ForEach(summary.sports ?? [], id: \.sport) { sport in
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    sportRow(sport)
                }
                if summary.stoodOut == nil, let sleepText = summary.sleep?.text, !sleepText.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    Text(verbatim: sleepText).font(Typo.small).foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if summary.stoodOut == nil || onSuggestion == nil {
                    Button { planning = true } label: {
                        Text("Naplánovat příští týden").font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(minHeight: 50)
                            .background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 4)
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 26)

            if let loadText = summary.load?.text, !loadText.isEmpty {
                Text(verbatim: loadText).font(Typo.small).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let from = summary.from, !from.isEmpty {
                Text(verbatim: from).font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let stoodOut = summary.stoodOut {
                WeekStoodOutCard(stoodOut: stoodOut,
                                 sleepText: summary.sleep?.text,
                                 suggestionTapped: suggestionTapped,
                                 busy: busy,
                                 onSuggestion: onSuggestion)
            }
        }
        // The week after the summary's: next week on Sunday, this week on Monday.
        .sheet(isPresented: $planning) { WeekPlanSheet(week: ISODay.shift(summary.start, 7)) }
    }

    /// "5 of 6", or "5" for a week without a plan.
    static func count(_ done: Int, of planned: Int) -> String {
        planned > 0 ? L10n.f("%@ z %@", String(done), String(planned)) : String(done)
    }

    /// "2 of 2 done", or "2 done" for a sport nothing was planned in.
    static func done(_ done: Int, of planned: Int) -> String {
        planned > 0 ? L10n.f("%@ z %@ hotovo", String(done), String(planned)) : L10n.f("%@ hotovo", String(done))
    }

    private func stat(_ name: String, _ value: String, was: String?, singleLine: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: name).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(verbatim: value)
                .font(Typo.heading(singleLine ? 20 : 24, relativeTo: .title2))
                .foregroundStyle(Palette.ink)
                .lineLimit(singleLine ? 1 : nil)
                .minimumScaleFactor(singleLine ? 0.72 : 1.0)
            if let was { Text(verbatim: was).font(Typo.caption).foregroundStyle(Palette.muted) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    /// "Ride, 2 of 2 done, 96 km" / "Gym, 2 of 2 done, 14 sets" and its time.
    private func sportRow(_ s: WeekSummary.Sport) -> some View {
        let setsText = s.sets.flatMap { $0 > 0 ? L10n.plural("%lld sérií", $0) : nil }
        let line = [Self.done(s.done, of: s.planned), s.km.map { Units.distanceText($0) }, setsText]
            .compactMap { $0 }.joined(separator: ", ")
        return HStack(spacing: 12) {
            Image(systemName: SportIcon.symbol(s.sport == "gym" ? "strength" : s.sport))
                .scaledFont(15, weight: .semibold, cap: .denseCap)
                .foregroundStyle(Palette.Sport.color(s.sport))
                .frame(width: 36, height: 36)
                .background(Palette.Sport.color(s.sport).opacity(0.14), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: L10n.tr(PlanAroundBlock.names[s.sport] ?? s.sport)).font(Typo.body).foregroundStyle(Palette.ink)
                Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            Spacer(minLength: 8)
            if s.minutes > 0 {
                Text(verbatim: Fmt.duration(s.minutes)).font(Typo.body).foregroundStyle(Palette.ink)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Step 2 of the Sunday flow: what went well, recurring missed weekday patterns,
/// sleep comparison, coach note, and the interactive next-step suggestion.
struct WeekStoodOutCard: View {
    let stoodOut: WeekSummary.StoodOut
    let sleepText: String?
    var suggestionTapped = false
    var busy = false
    var onSuggestion: ((WeekSummary.StoodOut.SuggestionAction, WeekSummary.StoodOut.Suggestion) -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Co z týdne vyčnívá").font(Typo.heading(20, relativeTo: .title3)).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader)

                if !stoodOut.wentWell.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    sectionTitle("POVEDLO SE", color: Palette.green)
                    ForEach(Array(stoodOut.wentWell.enumerated()), id: \.offset) { _, item in
                        highlightRow(sport: item.sport, title: item.title, detail: item.detail, tint: Palette.Sport.color(item.sport), bg: Palette.Sport.color(item.sport).opacity(0.14))
                    }
                }

                if !stoodOut.missed.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    sectionTitle("VYNECHÁNO", color: Palette.amber)
                    ForEach(Array(stoodOut.missed.enumerated()), id: \.offset) { _, item in
                        highlightRow(sport: item.sport, title: item.title, detail: item.pattern, tint: Palette.amber, bg: Palette.amberSoft)
                    }
                }

                if let sleepText, !sleepText.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "moon.stars.fill")
                            .scaledFont(13, weight: .semibold)
                            .foregroundStyle(Palette.indigo)
                            .frame(width: 28, height: 28)
                            .background(Palette.lilac.opacity(0.55), in: Circle())
                            .accessibilityHidden(true)
                        Text(verbatim: sleepText).font(Typo.small).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                if let note = stoodOut.note, !note.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    Text(verbatim: note).font(Typo.small).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 26)

            if let suggestion = stoodOut.suggestion, !suggestionTapped, let onSuggestion {
                VStack(alignment: .leading, spacing: 10) {
                    Text(verbatim: suggestion.question).font(Typo.body).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    FlowLayout(spacing: 8) {
                        ForEach(Array(suggestion.actions.enumerated()), id: \.element.id) { index, action in
                            let primary = index == 0
                            Button { onSuggestion(action, suggestion) } label: {
                                Text(verbatim: action.label)
                                    .font(Typo.small.weight(.semibold))
                                    .foregroundStyle(primary ? Palette.onButton : Palette.ink)
                                    .padding(.horizontal, 16).frame(minHeight: 42)
                                    .background(primary ? Palette.button : Palette.cardLift, in: Capsule())
                                    .overlay(Capsule().strokeBorder(primary ? Color.clear : Palette.hairline, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .disabled(busy)
                    .opacity(busy ? 0.55 : 1)
                }
                .padding(.top, 2)
            }
        }
    }

    private func sectionTitle(_ key: String, color: Color) -> some View {
        Text(verbatim: L10n.tr(key))
            .font(.caption2.weight(.semibold))
            .tracking(0.8)
            .foregroundStyle(color)
    }

    private func highlightRow(sport: String, title: String, detail: String, tint: Color, bg: Color) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: SportIcon.symbol(sport == "gym" ? "strength" : sport))
                .scaledFont(13, weight: .semibold, cap: .denseCap)
                .foregroundStyle(tint)
                .frame(width: 30, height: 30)
                .background(bg, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: title).font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Steps 3–5 of the Sunday flow: interactive Mon–Sun proposal card with moved-day
/// highlights, quick refinement chips, confirmation to Training, and undo.
struct NextWeekProposalCard: View {
    let draft: NextWeekProposal
    var busy = false
    var editing = false
    var onConfirm: () -> Void
    var onEdit: () -> Void
    var onChip: (NextWeekProposal.Chip) -> Void
    var onUndo: () -> Void

    var body: some View {
        if draft.status == "confirmed" {
            confirmedView
        } else if draft.status == "undone" {
            undoneView
        } else {
            draftView
        }
    }

    private var confirmedView: some View {
        HStack(spacing: 12) {
            Image(systemName: "checkmark.circle.fill")
                .scaledFont(20)
                .foregroundStyle(Palette.green)
                .frame(width: 36, height: 36)
                .background(Palette.greenSoft, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("Týden potvrzený").font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
                Text(verbatim: L10n.f("%@ až %@", Fmt.dayMonthShort(draft.weekStart), Fmt.dayMonthShort(draft.weekEnd)))
                    .font(Typo.caption).foregroundStyle(Palette.muted)
            }
            Spacer(minLength: 8)
            Button(action: onUndo) {
                Text("Vrátit")
                    .font(Typo.small.weight(.semibold))
                    .foregroundStyle(Palette.ink)
                    .padding(.horizontal, 14).frame(minHeight: 36)
                    .background(Palette.ink.opacity(0.06), in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(busy)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    private var undoneView: some View {
        HStack(spacing: 12) {
            Image(systemName: "arrow.uturn.backward.circle")
                .scaledFont(20)
                .foregroundStyle(Palette.muted)
            VStack(alignment: .leading, spacing: 2) {
                Text("Vráceno").font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                Text(verbatim: L10n.f("%@ až %@", Fmt.dayMonthShort(draft.weekStart), Fmt.dayMonthShort(draft.weekEnd)))
                    .font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    private var draftView: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Příští týden").font(Typo.heading(22, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    HStack(spacing: 6) {
                        Text(verbatim: L10n.f("%@ až %@", Fmt.dayMonthShort(draft.weekStart), Fmt.dayMonthShort(draft.weekEnd)))
                        if let meta = draft.planMeta, let name = meta.planName, let w = meta.week, let total = meta.weeks {
                            Text(verbatim: "·")
                            Text(verbatim: "\(name), \(L10n.f("týden %@ z %@", String(w), String(total)))")
                        }
                    }
                    .font(Typo.caption).foregroundStyle(Palette.muted)
                    .lineLimit(1).minimumScaleFactor(0.8)
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)

                Rectangle().fill(Palette.hairline).frame(height: 1)

                VStack(spacing: 6) {
                    ForEach(draft.days) { day in
                        dayRow(day)
                    }
                }

                HStack(spacing: 10) {
                    Button(action: onConfirm) {
                        Text("Potvrdit týden").font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(minHeight: 50)
                            .background(Palette.button, in: Capsule())
                    }
                    Button(action: onEdit) {
                        Text("Upravit").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 18).frame(minHeight: 50)
                            .background(editing ? Palette.amberSoft : Palette.ink.opacity(0.05), in: Capsule())
                            .overlay(Capsule().strokeBorder(editing ? Palette.amber : Palette.ink.opacity(0.08), lineWidth: 1))
                    }
                }
                .buttonStyle(.plain)
                .disabled(busy)
                .opacity(busy ? 0.6 : 1)
                .padding(.top, 4)
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 26)

            if !draft.chips.isEmpty {
                CoachChips(chips: draft.chips.map(\.label)) { label in
                    guard let chip = draft.chips.first(where: { $0.label == label }) else { return }
                    onChip(chip)
                }
                .disabled(busy)
                .opacity(busy ? 0.55 : 1)
            }
        }
    }

    private func dayRow(_ day: NextWeekProposal.Day) -> some View {
        let moved = day.movedLabel != nil
        return HStack(spacing: 10) {
            Text(verbatim: day.dayShort)
                .font(.caption.weight(.semibold))
                .foregroundStyle(moved ? Palette.amber : day.rest ? Palette.faint : Palette.muted)
                .frame(width: 28, alignment: .leading)

            if day.rest {
                Text(verbatim: day.title)
                    .font(Typo.small)
                    .foregroundStyle(Palette.faint)
                Spacer(minLength: 4)
            } else {
                let sportKey = day.sport ?? "run"
                Image(systemName: SportIcon.symbol(sportKey == "gym" ? "strength" : sportKey))
                    .scaledFont(13, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(Palette.Sport.color(sportKey))
                    .frame(width: 28, height: 28)
                    .background(Palette.Sport.color(sportKey).opacity(0.14), in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: day.title)
                        .font(Typo.small.weight(.medium))
                        .foregroundStyle(Palette.ink)
                        .lineLimit(2)
                    if let movedLabel = day.movedLabel, !movedLabel.isEmpty {
                        Text(verbatim: movedLabel)
                            .font(Typo.caption)
                            .foregroundStyle(Palette.amber)
                    }
                }
                Spacer(minLength: 4)
                if day.minutes > 0 {
                    Text(verbatim: Fmt.duration(day.minutes))
                        .font(Typo.caption)
                        .foregroundStyle(Palette.muted)
                }
            }
        }
        .padding(.horizontal, moved ? 10 : 2)
        .padding(.vertical, moved ? 7 : 5)
        .background {
            if moved {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(Palette.amberSoft.opacity(0.65))
            }
        }
        .accessibilityElement(children: .combine)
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
