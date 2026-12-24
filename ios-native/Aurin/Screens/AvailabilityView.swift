import SwiftUI

// "Time for training" (aurin-domov design/schvalene.md, training-time): the
// time for training on each weekday, one slider per day (0–8 h), for the usual
// week or just one week (GET/POST/DELETE /app/api/week-plan,
// src/week-planner.js). The week's plan and the generator keep to it. The
// sports per day and the number of workouts go back as they came. "Kalendář v
// iPhonu" (App/CalendarTime.swift) caps each day of this week by the
// calendar's free time: the day then says how much it was.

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
        DetailScreen(glow: Palette.Glow.ghost, title: L10n.tr("Čas na trénink")) {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: L10n.tr("Čas na trénink")).font(Typo.heading(36, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader).padding(.top, 18)
                if loading && prefs == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                } else if prefs != nil {
                    TimeForTrainingContent(minutes: $minutes, free: readCalendar ? calendarFree : Array(repeating: nil, count: 7),
                                           dates: weekOnly ? (0..<7).map { Fmt.dayMonthShort(ISODay.shift(weekStart, $0)) } : nil)
                        .disabled(saving || loading)
                        .padding(.top, 6)
                    options
                } else if error != nil {
                    RetryRow(message: "Nastavení se nepodařilo načíst.") { await load(initial: true) }.padding(.top, 24)
                }
                if let error {
                    Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
                }
            }
        }
        .pinnedButton {
            PrimaryButton(title: L10n.tr(saving ? "Ukládám…" : "Uložit čas"), busy: saving) { Task { await save() } }
                // Seven rest days leave nothing to plan.
                .disabled(saving || loading || model.demo || prefs == nil || minutes.allSatisfy { $0 == 0 })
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

    @ViewBuilder private var options: some View {
        SettingsGroup {
            SettingsToggle(
                title: "Jen tento týden",
                subtitle: Fmt.dayMonth(weekStart) + " – " + Fmt.dayMonth(ISODay.shift(weekStart, 6)),
                isOn: $weekOnly,
                disabled: loading || saving
            )
            SettingsDivider()
            // The switches live in Settings → Data → Kalendář; this row opens the same page.
            NavigationLink {
                CalendarSettingsView(onChange: { Task { await calendarChanged() } })
            } label: {
                SettingsRow(title: L10n.tr("Kalendář v iPhonu"), value: calendarStatus)
            }
            .buttonStyle(.plain)
        }
        .padding(.top, 20)
        if weekOnly && WeekPlanPrefs.source(prefs) == "week" {
            SecondaryButton(title: "Vrátit běžný týden", systemImage: "arrow.uturn.backward") {
                Task { await reset() }
            }
            .disabled(saving || loading || model.demo)
            .padding(.top, 12)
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

/// The week's total and its days, without the page (so tests render it).
struct TimeForTrainingContent: View {
    @Binding var minutes: [Int]
    /// The calendar's free minutes on each day; nil where it was not read.
    var free: [Int?] = Array(repeating: nil, count: 7)
    /// The dates while only this week is being set.
    var dates: [String]? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            let shown = minutes.indices.map { CalendarTime.capped(minutes[$0], free: free[$0]) }
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 9) {
                    TimeText(minutes: shown.filter { $0 > 0 }.reduce(0, +), size: 60)
                    Text(verbatim: L10n.tr("týdně")).font(.body).foregroundStyle(Palette.muted)
                }
                Text(verbatim: Self.caption(shown)).font(Typo.body).foregroundStyle(Palette.muted)
            }
            .accessibilityElement(children: .combine)
            VStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    AvailabilityBarRow(day: i, date: dates?[i], minutes: $minutes[i], free: free[i])
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 6)
            .cardSurface(cornerRadius: 26)
            .sensoryFeedback(.selection, trigger: minutes)
            .padding(.top, 14)
            Text(verbatim: L10n.tr("Táhnutím nastavíš čas. Úplně vlevo je volný den."))
                .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.top, 12).padding(.horizontal, 1)
        }
    }

    /// "6 training days, 1 rest day". A day without a set time counts as a training day only once it has one.
    static func caption(_ shown: [Int]) -> String {
        let training = shown.filter { $0 > 0 }.count, rest = shown.filter { $0 == 0 }.count
        let days = L10n.plural("%lld tréninkových dní", training)
        return rest == 0 ? days : days + ", " + L10n.plural("%lld dní volna", rest)
    }
}

/// "8 h 30 min": big serif numbers with their units smaller.
struct TimeText: View {
    let minutes: Int
    var size: CGFloat = 25

    var body: some View {
        let m = max(0, minutes), h = m / 60, rest = m % 60
        let unit = Typo.number(size * (size > 40 ? 0.55 : 0.68))
        var text = Text(verbatim: "")
        if h > 0 { text = text + Text(verbatim: "\(h)").font(Typo.number(size)) + Text(verbatim: "\u{202F}h").font(unit).foregroundColor(Palette.secondary) }
        if h > 0 && rest > 0 { text = text + Text(verbatim: "\u{00A0}").font(unit) }
        if rest > 0 || h == 0 { text = text + Text(verbatim: "\(rest)").font(Typo.number(size)) + Text(verbatim: "\u{202F}min").font(unit).foregroundColor(Palette.secondary) }
        return text.foregroundColor(Palette.ink).lineLimit(1).minimumScaleFactor(0.6)
            .accessibilityLabel(Text(verbatim: Fmt.duration(m)))
    }
}

/// One weekday: its name, a slider (0–8 h in quarter hours, so a long ride
/// fits) and the time on the right ("1 h 30 min", "Rest", "–" while not set).
/// With less free time in the calendar the slider stands at what is left and a
/// line under it says how much the day had. With large text the slider goes
/// under the day.
struct AvailabilityBarRow: View {
    /// 0 is Monday.
    let day: Int
    var date: String? = nil
    @Binding var minutes: Int
    var free: Int? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    /// The time the plan keeps to.
    private var shown: Int { CalendarTime.capped(minutes, free: free) }
    private var cut: Bool { free != nil && minutes > 0 && shown < minutes }

    static let maxMinutes = 480
    static let step = 15

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if typeSize >= .xxLarge {
                HStack(alignment: .firstTextBaseline) { name; Spacer(minLength: 8); value }.padding(.top, 9)
                slider
            } else {
                HStack(spacing: 8) {
                    name.frame(width: 44, alignment: .leading)
                    slider
                    value.frame(width: 92, alignment: .trailing)
                }
            }
            if cut {
                HStack(spacing: 5) {
                    Image(systemName: "calendar").scaledFont(12, weight: .medium)
                    Text(verbatim: L10n.f("Bylo %@, kalendář je plný", Self.text(minutes))).font(Typo.small)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .foregroundStyle(Palette.amber)
                .padding(.leading, typeSize >= .xxLarge ? 0 : 52).padding(.top, -5).padding(.bottom, 9)
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: FreeTime.weekdayNames[day] + (date.map { ", " + $0 } ?? "")))
        .accessibilityValue(Text(verbatim: cut ? L10n.f("%@ podle kalendáře, nastaveno %@", Self.text(shown), Self.text(minutes)) : Self.text(minutes)))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: minutes = min(Self.maxMinutes, max(minutes, 0) + Self.step)
            case .decrement: minutes = max(0, minutes - Self.step)
            @unknown default: break
            }
        }
    }

    private var name: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: Fmt.weekdaysFromMonday[day]).font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
            if let date { Text(verbatim: date).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8) }
        }
    }

    private var slider: some View {
        TimeSlider(position: Self.position(shown), unset: minutes < 0) { x in
            let new = Self.minutes(at: x)
            if new != minutes { minutes = new }
        }
        .frame(height: 46)
    }

    @ViewBuilder private var value: some View {
        if shown == 0 {
            Text(verbatim: L10n.tr("volno").sentenceStart).font(Typo.number(25)).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.7)
        } else if shown < 0 {
            Text(verbatim: "–").font(Typo.number(25)).foregroundStyle(Palette.muted)
        } else {
            TimeText(minutes: shown)
        }
    }

    /// Three hours take 60 % of the track, the rest to eight hours 40 %: most days are set within an hour or two.
    static func position(_ minutes: Int) -> Double {
        let m = Double(min(max(minutes, 0), maxMinutes))
        return m <= 180 ? m / 300 : 0.6 + (m - 180) * 0.4 / 300
    }

    static func minutes(at position: Double) -> Int {
        let p = min(max(position, 0), 1), m = p <= 0.6 ? p * 300 : 180 + (p - 0.6) * 750
        return Int((m / Double(step)).rounded()) * step
    }

    /// 90 → "1 h 30 min", 45 → "45 min", 0 → "volno", not set → "–".
    static func text(_ m: Int) -> String {
        if m < 0 { return "–" }
        if m == 0 { return L10n.tr("volno") }
        return Fmt.duration(m)
    }
}

/// The approved slider: a 12 pt track filled amber to a round white knob. A
/// UISlider, so a swipe up on it still scrolls the page.
private struct TimeSlider: UIViewRepresentable {
    let position: Double
    /// The day has no time set yet.
    let unset: Bool
    let change: (Double) -> Void

    func makeUIView(context: Context) -> Track {
        let slider = Track()
        slider.minimumValue = 0
        slider.maximumValue = 1
        slider.setThumbImage(Self.knob, for: .normal)
        slider.minimumTrackTintColor = UIColor(Color(light: 0xDFA152, dark: 0xDFA152))
        slider.maximumTrackTintColor = UIColor(Palette.track)
        slider.addTarget(context.coordinator, action: #selector(Coordinator.moved(_:)), for: .valueChanged)
        // A tap on the knob of a day without a set time makes it a rest day.
        slider.addTarget(context.coordinator, action: #selector(Coordinator.tapped(_:)), for: .touchUpInside)
        slider.setContentHuggingPriority(.defaultLow, for: .horizontal)
        slider.value = Float(position)
        return slider
    }

    func updateUIView(_ slider: Track, context: Context) {
        context.coordinator.change = change
        context.coordinator.unset = unset
        slider.isEnabled = context.environment.isEnabled
        // Snaps to the quarter hour (and to the calendar's free time) also under the finger.
        if abs(slider.value - Float(position)) > 0.0001 { slider.setValue(Float(position), animated: false) }
    }

    func makeCoordinator() -> Coordinator { Coordinator(change: change, unset: unset) }

    @MainActor final class Coordinator: NSObject {
        var change: (Double) -> Void
        var unset: Bool
        init(change: @escaping (Double) -> Void, unset: Bool) { self.change = change; self.unset = unset }
        @objc func moved(_ slider: UISlider) { change(Double(slider.value)) }
        /// Only for a day without a time: a touch on any other knob would shorten a day the calendar cut.
        @objc func tapped(_ slider: UISlider) { if unset { change(Double(slider.value)) } }
    }

    final class Track: UISlider {
        override func trackRect(forBounds bounds: CGRect) -> CGRect {
            CGRect(x: bounds.minX, y: bounds.midY - 6, width: bounds.width, height: 12)
        }
    }

    private static let knob: UIImage = {
        let side: CGFloat = 32
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { context in
            context.cgContext.setShadow(offset: CGSize(width: 0, height: 1), blur: 4, color: UIColor.black.withAlphaComponent(0.3).cgColor)
            UIColor.white.setFill()
            context.cgContext.fillEllipse(in: CGRect(x: 3, y: 3, width: 26, height: 26))
        }
    }()
}
