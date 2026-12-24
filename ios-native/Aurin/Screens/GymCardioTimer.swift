import SwiftUI

// Cardio without a set time: by default the time just runs (a stopwatch) and
// Stop keeps how long it took and when it ended. A length chosen in Nastavení →
// Posilovna → Délka kardia (or a favourite time tapped before Start) counts
// down instead, +5 min adds more. Server side: src/stretching.js cardioFor.

/// The cardio stopped in a workout: its seconds and its end, per day and part,
/// kept on the phone for the last week (like the ticked moves).
enum GymCardioLog {
    static let storageKey = "gym.cardio.log"

    struct Entry: Codable, Equatable {
        var seconds: Int
        var end: Date

        /// "7 min, 18:07".
        var summary: String {
            let minutes = max(1, Int((Double(seconds) / 60).rounded()))
            return "\(minutes) min, " + end.formatted(Date.FormatStyle(date: .omitted, time: .shortened).locale(L10n.locale))
        }
    }

    static func entry(_ stored: String, date: String, id: String) -> Entry? {
        all(stored)[date + ":" + id]
    }

    static func saving(_ entry: Entry, date: String, id: String, into stored: String) -> String {
        var entries = all(stored)
        entries[date + ":" + id] = entry
        let oldest = Calendar.current.date(byAdding: .day, value: -7, to: Date()).map { isoDay.string(from: $0) } ?? ""
        entries = entries.filter { String($0.key.prefix(10)) >= oldest }
        guard let data = try? JSONEncoder().encode(entries) else { return stored }
        return String(decoding: data, as: UTF8.self)
    }

    private static func all(_ stored: String) -> [String: Entry] {
        guard let data = stored.data(using: .utf8) else { return [:] }
        return (try? JSONDecoder().decode([String: Entry].self, from: data)) ?? [:]
    }

    private static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()
}

/// "Výchozí  Bez limitu" and a slider in 1-minute steps: Bez limitu (0) … 60 min.
struct CardioLengthSlider: View {
    @Binding var minutes: Int
    var title: String = "Výchozí"
    /// The slider let go: the value is final (Settings saves it then).
    var onCommit: (Int) -> Void = { _ in }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).font(.body).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: GymCardio.length(minutes)).font(Typo.heading(24, relativeTo: .title3)).foregroundStyle(Palette.ink)
                    .monospacedDigit()
            }
            Slider(value: Binding(get: { Double(minutes) }, set: { minutes = Int($0.rounded()) }), in: 0...60, step: 1,
                   onEditingChanged: { editing in if !editing { onCommit(minutes) } })
            .tint(Palette.ink)
            .accessibilityLabel(Text(title))
            .accessibilityValue(Text(verbatim: GymCardio.length(minutes)))
            HStack {
                Text("Bez limitu")
                Spacer()
                Text(verbatim: "15")
                Spacer()
                Text(verbatim: "30")
                Spacer()
                Text(verbatim: "45")
                Spacer()
                Text(verbatim: "60 min")
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            .accessibilityHidden(true)
        }
    }
}

/// Bez limitu and the favourite times as chips; the chosen one filled.
struct CardioTimeChips: View {
    let favourites: [Int]
    @Binding var minutes: Int

    var body: some View {
        ChipFlow(items: choices, label: { GymCardio.length($0) }, isOn: { $0 == minutes }, toggle: { minutes = $0 })
    }

    /// No limit, the favourites, and a time chosen elsewhere that is not one of them.
    private var choices: [Int] {
        var list = [0] + favourites.filter { $0 > 0 }.sorted()
        if minutes > 0, !list.contains(minutes) { list.append(minutes) }
        return list
    }
}

/// Přidat čas: a favourite cardio time, 1–60 min.
struct CardioTimeSheet: View {
    var onAdd: (Int) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var minutes = 25

    var body: some View {
        SheetFrame(title: "Přidat čas") {
            VStack(alignment: .leading, spacing: 16) {
                Stepper(value: $minutes, in: 1...60) {
                    HStack {
                        Text("Délka").font(.body).foregroundStyle(Palette.ink)
                        Spacer()
                        Text(verbatim: "\(minutes) min").font(Typo.bodyStrong).foregroundStyle(Palette.ink).monospacedDigit()
                    }
                }
                .padding(.horizontal, 16).frame(minHeight: 52)
                .cardSurface(cornerRadius: 22)
                Slider(value: Binding(get: { Double(minutes) }, set: { minutes = Int($0.rounded()) }), in: 1...60, step: 1)
                    .tint(Palette.ink)
                    .accessibilityHidden(true)
                PrimaryButton(title: L10n.tr("Přidat")) { onAdd(minutes); dismiss() }
            }
        }
        .glassSheetBackground()
    }
}

/// Spustit on the cardio: the machine, no limit or a time (the favourites as
/// chips), then Start. Without a limit the time runs up until Stop; with one it
/// counts down to the end (+5 min adds more). Stop keeps the length and the end.
/// A running cardio's start and, with a set time, its end.
struct CardioClock: Equatable {
    var start: Date
    var end: Date?
}

struct CardioTimerView: View {
    let item: GymStretching.Item
    let date: String
    var onDone: () -> Void
    /// Inside Režim tréninku (not a screen of its own).
    var inline: Inline? = nil
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @AppStorage(GymCardioLog.storageKey) private var logs = ""
    @State private var minutes = 0
    @State private var favourites = GymCardio.favourites
    @State private var started: Date?
    /// Minutes added with +5 min.
    @State private var added = 0
    @State private var stopped: GymCardioLog.Entry?
    /// The countdown's end tones planned on the sound's clock (GymSignals.planRest).
    @State private var planned = false
    /// The workout's pauses while the time counted down: the end moves on by them.
    @State private var shift: TimeInterval = 0

    struct Inline {
        /// When it started (back from the bar over the tab bar), else now.
        var since: Date?
        /// The workout's pauses since then.
        var paused: TimeInterval = 0
        /// Runs at once: tapped, not come on after the last set.
        var autoStart: Bool
        /// What follows: "Hotovo, další: Dřep" on its stop.
        var next: String?
        /// Stopped or skipped: the workout goes on with what follows.
        var close: () -> Void
        /// Its time started: the cardio no longer waits for its start.
        var started: () -> Void = {}
        /// The heart rate zones' lower bounds (zone 1 first) and the zone to hold (concept 08).
        var zoneLows: [Double] = []
        var target: Int? = nil
        /// The machine or the zone changed on the running screen: kept for the day.
        var change: ((inout GymDayParts.Choice) -> Void) -> Void = { _ in }
        var machine = "exercise_bike"
        /// Which interval runs, for the header.
        var interval: (Int, Int) -> Void = { _, _ in }
        /// Done on the lock screen comes in here.
        var command: UUID? = nil
        /// Its start and end as they change, for the lock screen (GymLiveActivity).
        var clock: (CardioClock?) -> Void = { _ in }
    }

    private var isStart: Bool { item.id == "cardio-start" }
    private var total: Int { (minutes + added) * 60 }
    /// Seconds of the intervals skipped: the end comes sooner by them.
    @State private var cut: TimeInterval = 0
    /// What moved the end, for a cardio opened again from the bar over the tab bar.
    private struct Moved { var key: String; var added: Int; var cut: TimeInterval }
    @MainActor private static var moved: Moved?
    private var key: String { date + item.id }
    private var end: Date? { started.map { $0.addingTimeInterval(TimeInterval(total) + shift - cut) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if inline == nil {
                HStack(spacing: 10) {
                    Spacer()
                    if stopped == nil { GymSignalsMenu() }
                    Button { close() } label: {
                        Image(systemName: "xmark").scaledFont(16, weight: .semibold, cap: .denseCap).frame(width: 36, height: 36)
                    }
                    .foregroundStyle(Palette.ink)
                    .accessibilityLabel(L10n.tr("Zavřít"))
                }
            }
            // Running in the live workout, the header names it: the card only.
            if !(inline != nil && started != nil && stopped == nil) {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: L10n.tr("Kardio") + ", " + L10n.tr(isStart ? "Začátek" : "Konec"))
                    .font(.caption.weight(.semibold)).tracking(1.6).textCase(.uppercase).foregroundStyle(Palette.amber)
                Text(verbatim: item.name).font(Typo.heading(28, relativeTo: .title)).foregroundStyle(Palette.ink)
            }
            }
            if let stopped {
                Spacer()
                VStack(spacing: 10) {
                    Image(systemName: "checkmark.circle.fill").scaledFont(64).foregroundStyle(Palette.green)
                    Text(GymRoutineKind.cardio.doneTitle).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                    Text(verbatim: item.name + ", " + stopped.summary).font(.subheadline).foregroundStyle(Palette.muted)
                }
                .frame(maxWidth: .infinity)
                Spacer()
                PrimaryButton(title: L10n.tr("Hotovo")) { dismiss() }
            } else if let started, let inline {
                TimelineView(.periodic(from: started, by: 1)) { context in
                    // Paused: the time stands.
                    let now = LiveWorkout.shared.pausedAt ?? context.date
                    guided(inline, seconds: minutes > 0 ? left(at: now) : max(0, Int(now.timeIntervalSince(started) - shift)), now: now)
                }
            } else if let started {
                Spacer()
                TimelineView(.periodic(from: started, by: 1)) { context in
                    VStack(spacing: 6) {
                        Text(verbatim: clock(at: context.date)).font(Typo.number(76)).monospacedDigit()
                            .foregroundStyle(minutes > 0 && GymSignals.counts(left(at: context.date)) ? Palette.amber : Palette.ink)
                        Text(verbatim: status).font(.subheadline).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity)
                }
                Spacer()
                if minutes > 0 {
                    SecondaryButton(title: "+5 min") { extend(by: 5) }
                }
                PrimaryButton(title: stopTitle, systemImage: "stop.fill") { stop(at: Date()) }
                    .accessibilityHint(Text("Uloží délku a konec kardia"))
                if inline != nil {
                    // Started by mistake (Začít trénink began with it): on without saving its time.
                    Button { onDone(); leave() } label: {
                        Text(verbatim: L10n.tr("Přeskočit sekci")).font(Typo.bodyStrong).foregroundStyle(Palette.muted)
                            .frame(maxWidth: .infinity).frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                }
            } else {
                Spacer()
                Text(verbatim: GymCardio.length(minutes)).font(Typo.heading(54, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .monospacedDigit()
                    .frame(maxWidth: .infinity)
                CardioTimeChips(favourites: favourites, minutes: $minutes)
                    .frame(maxWidth: .infinity)
                Spacer()
                PrimaryButton(title: L10n.tr("Spustit kardio"), systemImage: "play.fill") { start() }
                SecondaryButton(title: inline == nil ? "Přeskočit" : "Přeskočit sekci") { onDone(); leave() }
            }
        }
        .padding(inline == nil ? 20 : started != nil && stopped == nil ? 0 : 16)
        .background { if inline == nil { Palette.background.ignoresSafeArea() } }
        .task { await load() }
        // Again when Edit cardio gives it a time.
        .task(id: "\(started?.timeIntervalSince1970 ?? 0) \(minutes)") { await watch() }
        .onChange(of: inline?.command) { _, command in if command != nil { finish() } }
        // Without a limit nothing watches the end: a pause is taken out of the time here.
        .onChange(of: LiveWorkout.shared.pausedAt) { old, paused in
            if paused == nil, let old, minutes == 0, started != nil { shift += Date().timeIntervalSince(old) }
        }
        .onChange(of: [TimeInterval(added), cut]) { _, _ in Self.moved = Moved(key: key, added: added, cut: cut) }
        // The lock screen's clock: down to the end, or up without a limit; gone once stopped.
        .onChange(of: [started, minutes > 0 ? end : nil, stopped == nil ? nil : Date.distantPast], initial: true) { _, _ in
            inline?.clock(stopped == nil ? started.map { CardioClock(start: $0, end: minutes > 0 ? end : nil) } : nil)
        }
        // Edit cardio changed its time: the clock follows (no limit counts up).
        .onChange(of: item.seconds) { _, seconds in
            if let end { GymSignals.stopRest(end) }
            minutes = max(0, seconds / 60)
            added = 0
            cut = 0
            planEnd()
        }
        .onAppear {
            ScreenAwake.hold("cardio", watchMaySleep: false)
            LiveWorkout.shared.partOpen("cardio", true)
        }
        .onDisappear {
            ScreenAwake.release("cardio")
            LiveWorkout.shared.partOpen("cardio", false)
            if let end { GymSignals.stopRest(end) }
            // Ticked only now: in Režim tréninku a done part's card goes away, and this screen with it.
            if stopped != nil { onDone() }
        }
    }

    /// The running cardio in the live workout.
    private func guided(_ inline: Inline, seconds: Int, now: Date) -> some View {
        let intervals = CardioIntervals(total: total, planned: minutes * 60)
        let place = minutes > 0 ? intervals.at(left: seconds).index : 0
        return GuidedCardio(machine: inline.machine, intervals: intervals, seconds: seconds, countsDown: minutes > 0,
                            zoneLows: inline.zoneLows, target: inline.target, now: now, after: inline.next ?? L10n.pick("Souhrn tréninku", "Workout summary"),
                            onMachine: { id in inline.change { $0.type = id } }, onTarget: { zone in inline.change { $0.target = zone } },
                            onAddMinute: { extend(by: 1) }, onSkipInterval: { rest in cutShort(by: rest) }, onEnd: { stop(at: Date()) })
            .onChange(of: place, initial: true) { _, at in inline.interval(at, minutes > 0 ? intervals.list.count : 1) }
    }

    private func cutShort(by seconds: Int) {
        if let end { GymSignals.stopRest(end) }
        cut += TimeInterval(seconds)
        GymSignals.play(.start)
        planEnd()
    }

    /// Zastavit, or in Režim tréninku "Hotovo, další: Dřep".
    private var stopTitle: String {
        guard let inline else { return L10n.tr("Zastavit") }
        return inline.next.map { L10n.f("Hotovo, další: %@", $0) } ?? L10n.tr("Hotovo")
    }

    /// "běží, 124 bpm" while the time runs.
    private var status: String {
        var parts = [L10n.tr(minutes > 0 ? "zbývá" : "běží")]
        if let bpm = LiveWorkout.shared.heartRate { parts.append("\(Int(bpm.rounded())) bpm") }
        return parts.joined(separator: ", ")
    }

    /// Seconds left of a set time (0 without one).
    private func left(at now: Date) -> Int {
        guard let end, minutes > 0 else { return 0 }
        return max(0, Int(end.timeIntervalSince(now).rounded(.up)))
    }

    /// The time run (no limit) or left (a set time), "7:12" or "1:02:05".
    private func clock(at now: Date) -> String {
        let seconds = minutes > 0 ? left(at: now) : max(0, Int(now.timeIntervalSince(started ?? now)))
        let h = seconds / 3600, m = seconds / 60 % 60, s = seconds % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }

    /// The athlete's default length and favourite times (Nastavení → Posilovna);
    /// the day's own choice (Dnešní trénink → Kardio) when it has one.
    private func load() async {
        minutes = max(0, item.seconds / 60)
        // In Režim tréninku a tap starts the time at once.
        if let inline, inline.autoStart, started == nil {
            if let since = inline.since {
                started = since
                shift = inline.paused
                if let moved = Self.moved, moved.key == key { added = moved.added; cut = moved.cut }
                planEnd()
            } else {
                start()
            }
        }
        guard !model.demo, let prefs = try? await model.api.gymPreferences() else { return }
        if let saved = prefs.cardioFavourites { favourites = saved }
    }

    private func start() {
        inline?.started()
        started = Date()
        (added, cut, shift) = (0, 0, 0)
        Self.moved = nil
        GymSignals.play(.start)
        planEnd()
    }

    /// Done from the lock screen.
    private func finish() {
        if started == nil { onDone(); leave() } else { stop(at: Date()) }
    }

    private func extend(by more: Int) {
        if let end { GymSignals.stopRest(end) }
        added += more
        planEnd()
    }

    /// With a set time, its last seconds and its end sound with the phone locked too.
    private func planEnd() {
        // Paused: planned again when the workout goes on (watch).
        guard minutes > 0, let end, LiveWorkout.shared.pausedAt == nil else { planned = false; return }
        planned = GymSignals.planRest(until: end)
    }

    /// The set time's countdown on screen: ticks in the last seconds, Stop at the end.
    private func watch() async {
        guard started != nil else { return }
        var last = -1
        var pausedFrom: Date?
        while !Task.isCancelled, stopped == nil, minutes > 0, let end {
            // The workout paused: the countdown waits, its end moves on by the pause.
            if let paused = LiveWorkout.shared.pausedAt {
                if pausedFrom == nil { pausedFrom = paused; GymSignals.stopRest(end) }
                try? await Task.sleep(for: .milliseconds(250))
                continue
            }
            if let from = pausedFrom {
                pausedFrom = nil
                shift += Date().timeIntervalSince(from)
                planEnd()
                continue
            }
            let now = Date(), remaining = left(at: now)
            if remaining != last {
                if GymSignals.counts(remaining) { GymSignals.play(.tick, withSound: !planned) }
                last = remaining
            }
            if now >= end {
                GymSignals.play(.end, withSound: !planned)
                stop(at: end)
                return
            }
            try? await Task.sleep(for: .milliseconds(250))
        }
    }

    /// The length and the end kept; the cardio is done.
    private func stop(at time: Date) {
        guard let started, stopped == nil else { return }
        if minutes == 0 { GymSignals.play(.end) } else if time < (end ?? time) { GymSignals.stopRest(end) }
        // Paused time is no cardio, also when it is stopped while paused.
        let waited = LiveWorkout.shared.pausedAt.map { max(0, time.timeIntervalSince($0)) } ?? 0
        let entry = GymCardioLog.Entry(seconds: max(0, Int((time.timeIntervalSince(started) - shift - waited).rounded())), end: time)
        logs = GymCardioLog.saving(entry, date: date, id: item.id, into: logs)
        stopped = entry
        // In Režim tréninku: ticked, and on to what follows.
        if let inline { onDone(); inline.close() }
    }

    /// Closed while the time runs: what ran so far is kept, as with Stop.
    private func close() {
        if started != nil, stopped == nil { stop(at: Date()) }
        leave()
    }

    private func leave() {
        if let inline { inline.close() } else { dismiss() }
    }
}
