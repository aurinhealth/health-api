import SwiftUI

// "Kdy mám čas": the time for training on each weekday, one bar per day set by
// a tap or a drag (0–8 h), for the usual week or just one week
// (GET/POST/DELETE /app/api/week-plan, src/week-planner.js). The week's plan
// and the generator keep to it. The sports per day and the number of workouts
// go back as they came. "Kalendář v iPhonu" (App/CalendarTime.swift) caps each
// day of this week by the calendar's free time: the bar is hatched where the
// calendar takes the time away.

/// The week plan's object as the server sends it: the editor reads a few keys
/// and changes them, every other key goes back as it came.
enum WeekPlanPrefs {
    static let sports = ["ride", "run", "swim", "gym"]
    /// The most sessions on one day (src/week-planner.js MAX_PER_DAY).
    static let maxPerDay = 4

    static func object(_ prefs: JSONValue?) -> JSONObject {
        if case .object(let o)? = prefs { return o }
        return [:]
    }

    /// The sports on each weekday, Monday first.
    static func days(_ prefs: JSONValue?) -> [[String]] {
        var out = Array(repeating: [String](), count: 7)
        guard case .array(let days)? = object(prefs)["days"] else { return out }
        for (i, day) in days.prefix(7).enumerated() {
            if case .array(let list) = day { out[i] = list.compactMap { $0.string }.filter { sports.contains($0) } }
        }
        return out
    }

    /// The athlete's own minutes for training on each weekday, Monday first;
    /// -1 when not set. A week read with the calendar keeps them in "ownMinutes".
    static func minutes(_ prefs: JSONValue?) -> [Int] {
        days(prefs) { o in
            if let own = o["ownMinutes"] { return own.number }
            return o["minutes"]?.number
        }.map { $0 ?? -1 }
    }

    /// The minutes the week's plan keeps to, the calendar counted; -1 when not set.
    static func available(_ prefs: JSONValue?) -> [Int] {
        days(prefs) { $0["minutes"]?.number }.map { $0 ?? -1 }
    }

    /// The calendar's free minutes on each day of the week; nil where it was not read.
    static func calendar(_ prefs: JSONValue?) -> [Int?] {
        days(prefs) { $0["calendarMinutes"]?.number }
    }

    /// True when the week's time follows the iPhone calendar.
    static func followsCalendar(_ prefs: JSONValue?) -> Bool {
        object(prefs)["calendar"] == .bool(true)
    }

    private static func days(_ prefs: JSONValue?, _ value: (JSONObject) -> Double?) -> [Int?] {
        var out = Array(repeating: Int?.none, count: 7)
        guard case .array(let days)? = object(prefs)["availability"] else { return out }
        for (i, day) in days.prefix(7).enumerated() {
            if case .object(let o) = day, let m = value(o) { out[i] = Int(m.rounded()) }
        }
        return out
    }

    static func weeklyActivities(_ prefs: JSONValue?) -> Int? {
        object(prefs)["weeklyActivities"]?.number.map { Int($0) }
    }

    /// "week" when the week has its own plan, else "default".
    static func source(_ prefs: JSONValue?) -> String? {
        object(prefs)["source"]?.string
    }

    /// The weekdays whose run goes right after the ride (chip "Brick", prefs.bricks).
    static func bricks(_ prefs: JSONValue?) -> Set<Int> {
        guard case .array(let list)? = object(prefs)["bricks"] else { return [] }
        return Set(list.compactMap { $0.number.map { Int($0) } }.filter { (0..<7).contains($0) })
    }

    static func daysValue(_ days: [[String]]) -> JSONValue {
        .array(days.map { .array($0.map { .string($0) }) })
    }

    /// The plan with the athlete's own time, sports per day and count.
    static func edited(_ prefs: JSONValue?, minutes: [Int], days: [[String]], weeklyActivities: Int?) -> JSONValue {
        var o = object(prefs)
        o["source"] = nil
        o["automatic"] = nil
        o["availabilityMode"] = .string("manual")
        o["availability"] = .array(minutes.map { m in
            .object(["window": .string(""), "minutes": m < 0 ? .null : .number(Double(m)), "preferredSports": .array([])])
        })
        o["days"] = daysValue(days)
        o["weeklyActivities"] = weeklyActivities.map { .number(Double($0)) } ?? .null
        return .object(o)
    }
}

struct AvailabilityView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// Monday of the week "Jen tento týden" changes.
    var weekStart: String = WeekPlanView.monday()
    var onSave: () -> Void = {}

    @State private var weekOnly = false
    @State private var prefs: JSONValue?
    @State private var minutes = Array(repeating: -1, count: 7)
    @State private var loading = false
    @State private var saving = false
    @State private var error: String?
    @State private var started = false
    @State private var skipScopeLoad = false
    /// The calendar's free minutes on this week's days (nil: not read).
    @State private var calendarFree = Array(repeating: Int?.none, count: 7)
    @State private var readCalendar = CalendarTime.shared.reads
    @State private var calendarStatus = CalendarSettingsView.status

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: "Kdy mám čas", showsCoach: false) {
            VStack(alignment: .leading, spacing: 0) {
                SectionLabel(text: "Tréninkový týden").padding(.top, 24)
                Text("Kdy mám čas").font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink).padding(.top, 10)

                if loading && prefs == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                } else if prefs != nil {
                    editor
                }
                if let error {
                    Text(error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
                }
            }
        }
        .task {
            guard !started else { return }
            started = true
            await load(initial: true)
        }
        .onChange(of: weekOnly) { _, _ in
            if skipScopeLoad { skipScopeLoad = false; return }
            Task { await load(initial: false) }
        }
    }

    @ViewBuilder
    private var editor: some View {
        VStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { i in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                AvailabilityBarRow(
                    day: Fmt.weekdayShort(ISODay.shift(weekStart, i)),
                    date: weekOnly ? Fmt.dayMonth(ISODay.shift(weekStart, i)) : nil,
                    minutes: $minutes[i],
                    free: readCalendar ? calendarFree[i] : nil
                )
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 4)
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
        .disabled(saving || loading)
        .sensoryFeedback(.selection, trigger: minutes)
        .padding(.top, 22)

        HStack(alignment: .firstTextBaseline) {
            Text("Týdně").font(Typo.body).foregroundStyle(Palette.muted)
            Spacer(minLength: 8)
            Text(verbatim: Fmt.duration(total)).font(Typo.number(36)).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
        }
        .accessibilityElement(children: .combine)
        .padding(.top, 22)

        SettingsGroup {
            SettingsToggle(
                title: "Jen tento týden",
                subtitle: Fmt.dayMonth(weekStart) + " – " + Fmt.dayMonth(ISODay.shift(weekStart, 6)),
                isOn: $weekOnly,
                disabled: loading || saving
            )
        }
        .padding(.top, 16)

        calendarGroup.padding(.top, 22)

        PrimaryButton(title: saving ? "Ukládám…" : "Uložit", systemImage: "checkmark", busy: saving) {
            Task { await save() }
        }
        .disabled(saving || loading || model.demo)
        .padding(.top, 22)

        if weekOnly && WeekPlanPrefs.source(prefs) == "week" {
            SecondaryButton(title: "Vrátit běžný týden", systemImage: "arrow.uturn.backward") {
                Task { await reset() }
            }
            .disabled(saving || loading || model.demo)
            .padding(.top, 10)
        }
    }

    private var total: Int {
        minutes.indices.map { CalendarTime.capped(minutes[$0], free: readCalendar ? calendarFree[$0] : nil) }.filter { $0 > 0 }.reduce(0, +)
    }

    // MARK: Kalendář v iPhonu

    /// The switches live in Settings → Data → Kalendář; this row opens the same page.
    private var calendarGroup: some View {
        SettingsGroup(title: L10n.tr("Kalendář v iPhonu")) {
            NavigationLink {
                CalendarSettingsView(onChange: { Task { await calendarChanged() } })
            } label: {
                SettingsRow(title: L10n.tr("Kalendář"), value: calendarStatus)
            }
            .buttonStyle(.plain)
        }
    }

    private func calendarChanged() async {
        readCalendar = CalendarTime.shared.reads
        calendarStatus = CalendarSettingsView.status
        await loadCalendar()
        onSave()
    }

    /// This week's calendar, also while the usual week is being edited.
    private func loadCalendar() async {
        guard readCalendar, !model.demo else { calendarFree = Array(repeating: nil, count: 7); return }
        if weekOnly, let prefs { calendarFree = WeekPlanPrefs.calendar(prefs); return }
        if let r = try? await model.api.weekPlan(start: weekStart) { calendarFree = WeekPlanPrefs.calendar(r.prefs) }
    }

    // MARK: Data

    private func load(initial: Bool) async {
        guard !model.demo else { error = L10n.tr("V ukázce se čas na trénink nenastavuje."); return }
        loading = true
        defer { loading = false }
        // The usual week from last time at once (no waiting, 2026-12-10); a week with
        // its own plan waits for the server, which also switches the page to it.
        if initial, prefs == nil, let kept = model.api.keptWeekPlan(start: weekStart), WeekPlanPrefs.source(kept.prefs) != "week" { apply(kept.prefs) }
        if initial { await CalendarTime.shared.send(api: model.api) }
        do {
            // A week without its own plan answers with the usual week.
            let r = try await model.api.weekPlan(start: initial || weekOnly ? weekStart : nil)
            if initial && WeekPlanPrefs.source(r.prefs) == "week" {
                // The page opens on the week when it has its own plan.
                skipScopeLoad = true
                weekOnly = true
            }
            apply(r.prefs)
            await loadCalendar()
        } catch {
            // Not over the copy from the phone: saving it could overwrite a newer plan.
            if initial { prefs = nil }
            self.error = error.localizedDescription
        }
    }

    private func apply(_ value: JSONValue?) {
        prefs = value
        minutes = WeekPlanPrefs.minutes(value)
        error = nil
    }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            let days = WeekPlanPrefs.days(prefs).map { Array($0.prefix(WeekPlanPrefs.maxPerDay)) }
            let body = WeekPlanPrefs.edited(prefs, minutes: minutes, days: days, weeklyActivities: WeekPlanPrefs.weeklyActivities(prefs))
            try await model.api.saveWeekPlan(start: weekOnly ? weekStart : nil, prefs: body)
            onSave()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func reset() async {
        saving = true
        defer { saving = false }
        do {
            let r = try await model.api.resetWeekPlan(start: weekStart)
            apply(r.prefs)
            onSave()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// One weekday: "Po", a bar to tap or drag (0–8 h in quarter hours, so a
/// long ride fits) and the time on the right ("1 h 30", "volno", "–" while
/// not set). With the
/// calendar's `free` minutes the bar fills to what is left; the rest of the
/// athlete's own time is hatched, and the own time stands under the day.
struct AvailabilityBarRow: View {
    let day: String
    var date: String? = nil
    @Binding var minutes: Int
    var free: Int? = nil

    /// The time the plan keeps to.
    private var shown: Int { CalendarTime.capped(minutes, free: free) }
    private var cut: Bool { free != nil && minutes > 0 && shown < minutes }

    static let maxMinutes = 480
    static let step = 15
    /// The value on the right ("1 h 30", "volno"); AvailabilityAxis keeps the same.
    static let valueWidth: CGFloat = 76

    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: day).font(Typo.bodyStrong).foregroundStyle(minutes == 0 ? Palette.faint : Palette.ink)
                if cut {
                    HStack(spacing: 3) {
                        Image(systemName: "calendar").scaledFont(9, weight: .semibold)
                        Text(verbatim: Self.text(minutes)).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .font(Typo.tiny).foregroundStyle(Palette.amber)
                } else if let date {
                    Text(verbatim: date).font(Typo.tiny).foregroundStyle(Palette.faint).lineLimit(1)
                }
            }
            .frame(width: free == nil ? 44 : 50, alignment: .leading)

            GeometryReader { geo in
                let width = max(geo.size.width, 1)
                let fraction = { (m: Int) in m > 0 ? min(Double(m) / Double(Self.maxMinutes), 1) : 0 }
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Palette.track)
                    if cut {
                        Hatch().stroke(Palette.ink.opacity(0.16), lineWidth: 2.5)
                            .frame(width: width * fraction(minutes))
                            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                    }
                    RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Palette.amberBar)
                        .frame(width: width * fraction(shown))
                }
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { value in set(x: value.location.x, width: width) }
                )
            }
            .frame(height: 30)

            // A fixed width, the same as the axis under the card leaves: wider
            // values ("1 h 30") shrank the bar and it no longer met its hours.
            valueText
                .minimumScaleFactor(0.6)
                .frame(width: Self.valueWidth, alignment: .trailing)
        }
        .padding(.vertical, 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: day))
        .accessibilityValue(Text(verbatim: cut ? L10n.f("%@ podle kalendáře, nastaveno %@", Self.text(shown), Self.text(minutes)) : Self.text(minutes)))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: minutes = min(Self.maxMinutes, max(minutes, 0) + Self.step)
            case .decrement: minutes = max(0, minutes - Self.step)
            @unknown default: break
            }
        }
    }

    @ViewBuilder
    private var valueText: some View {
        if shown == 0 {
            Text(verbatim: L10n.tr("volno")).font(Typo.sentenceItalic(20)).foregroundStyle(Palette.faint)
                .lineLimit(1)
        } else {
            Text(verbatim: Self.text(shown)).font(Typo.number(24)).foregroundStyle(shown < 0 ? Palette.faint : Palette.ink)
                .lineLimit(1)
        }
    }

    private func set(x: CGFloat, width: CGFloat) {
        let raw = Double(min(max(x, 0), width) / width) * Double(Self.maxMinutes)
        let snapped = Int((raw / Double(Self.step)).rounded()) * Self.step
        if snapped != minutes { minutes = snapped }
    }

    /// 90 → "1 h 30 min", 45 → "45 min", 0 → "volno", not set → "–".
    static func text(_ m: Int) -> String {
        if m < 0 { return "–" }
        if m == 0 { return L10n.tr("volno") }
        return Fmt.duration(m)
    }
}

/// "0  2 h  4 h  6 h  8 h" under a card of AvailabilityBarRow, lined up with the bars.
struct AvailabilityAxis: View {
    private static let marks = [0, 120, 240, 360, 480]

    var body: some View {
        HStack(spacing: 14) {
            Color.clear.frame(width: 44, height: 1)
            GeometryReader { geo in
                ZStack(alignment: .topLeading) {
                    ForEach(Self.marks, id: \.self) { m in
                        let f = CGFloat(m) / CGFloat(AvailabilityBarRow.maxMinutes)
                        Text(verbatim: m == 0 ? "0" : "\(m / 60) h")
                            .font(Typo.tiny).foregroundStyle(Palette.faint)
                            .fixedSize()
                            .alignmentGuide(.leading) { d in f == 0 ? 0 : f == 1 ? d.width : d.width / 2 }
                            .offset(x: geo.size.width * f)
                    }
                }
            }
            .frame(height: 14)
            Color.clear.frame(width: AvailabilityBarRow.valueWidth, height: 1)
        }
        .accessibilityHidden(true)
    }
}

/// Diagonal lines: the part of a day's time the calendar takes away.
private struct Hatch: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        var x = rect.minX - rect.height
        while x < rect.maxX {
            p.move(to: CGPoint(x: x, y: rect.maxY))
            p.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
            x += 9
        }
        return p
    }
}
