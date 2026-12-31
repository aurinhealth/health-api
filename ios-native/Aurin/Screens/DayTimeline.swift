import SwiftUI

/// Dnes → Den (Petr's design of 2026-10-15): the day on one line, in place of
/// Plán dne. What already happened sits above "teď": the night, the readiness,
/// done workouts and the strain they added, naps, the steps so far. Below it, with
/// dashed dots, what is still planned: a workout with Začít, stretching, the
/// pill and the night ahead, dashed from bedtime to the planned wake time;
/// bedtime moves later as the day's strain raises tonight's sleep need
/// (src/app-today.js). The line starts at the first dot.
struct DayTimeline: View {
    @Environment(AppModel.self) private var model
    let today: TodaySnapshot
    /// A pill or "vrátit" being saved.
    @State private var busy = false
    /// The warm-up or stretching on the countdown.
    @State private var running: SportRoutine?
    @AppStorage(SportRoutineLog.key) private var routineLog = ""
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        // Redesign D: "Day" above the card as Food and Activity have it, the
        // day drawn in ink; colour for the readiness and the workouts' sports.
        // A past day with nothing recorded draws no empty card (audit T5).
        let now = Date()
        if !DayTimelineRows.make(today, now: nowMinutes(now), stepsTime: stepsTime(now),
                                 past: !model.demo && day < AppModel.localDate(now)).isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(text: "Den").padding(.leading, 4)
                Card { timeline }
            }
            .fullScreenCover(item: $running) { row in
                StretchTimerView(stretching: row.routine, kind: row.kind, onItemDone: { id in
                    routineLog = SportRoutineLog.adding(id, to: row, in: routineLog)
                }, skip: row.done(routineLog))
            }
        }
    }

    private var timeline: some View {
            TimelineView(.periodic(from: .now, by: 60)) { context in
                let rows = DayTimelineRows.make(today, now: nowMinutes(context.date), stepsTime: stepsTime(context.date),
                                                past: !model.demo && day < AppModel.localDate(context.date))
                // Bedtime is ahead only below "now" (or on a day still to come):
                // a 21:00 already past is drawn as done, not dashed (636 check).
                let nowIndex = rows.firstIndex { $0.id == "now" }
                VStack(spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, entry in
                        row(entry, first: index == 0, last: index == rows.count - 1,
                            ahead: nowIndex.map { $0 < index } ?? (day > AppModel.localDate(context.date)))
                    }
                }
            }
    }

    /// Minutes after midnight now, only while the shown day is today (the
    /// sample day keeps the hour it was made at).
    private func nowMinutes(_ date: Date) -> Int? {
        if model.demo { return today.steps.hour.map { $0 * 60 } }
        guard today.date == AppModel.localDate(date) else { return nil }
        let parts = Calendar.current.dateComponents([.hour, .minute], from: date)
        return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    }

    /// The steps are as of the last Apple Health sync, when that was today
    /// (minutes after midnight).
    private func stepsTime(_ date: Date) -> Int? {
        let health = AppleHealth.shared
        guard !model.demo, health.enabled, let last = health.lastSync, today.date == AppModel.localDate(date),
              Calendar.current.isDate(last, inSameDayAs: date) else { return nil }
        let parts = Calendar.current.dateComponents([.hour, .minute], from: last)
        return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    }

    private var day: String { today.date.isEmpty ? AppModel.localDate(Date()) : today.date }

    // MARK: Rows

    @ViewBuilder
    private func row(_ entry: DayTimelineRows.Entry, first: Bool, last: Bool, ahead: Bool) -> some View {
        switch entry {
        case .sleep(let sleep):
            RouteLink(route: .sleep, bare: true) {
                DaySpanRow(color: Palette.indigo, start: sleep.start.map { ClockText.format($0) }, end: sleep.end.map { ClockText.format($0) }, first: first, last: last) {
                    sleepContent(sleep)
                }
            }
        case .nap(let nap):
            // Not a link: the Sleep page is last night's and says nothing of
            // a nap (device comparison of build 602, point 50).
            Group {
                DaySpanRow(color: Palette.indigo, start: nap.start.map { ClockText.format($0) }, end: nap.end.map { ClockText.format($0) }, first: first, last: last) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Šlofík").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(Fmt.hoursMinutesLong(Double(nap.minutes))).font(Typo.number(26)).foregroundStyle(Palette.ink)
                            .accessibilityLabel(Fmt.hoursMinutesSpoken(Double(nap.minutes)))
                    }
                }
            }
        case .readiness(let score, let zone):
            RouteLink(route: .readiness, bare: true) {
                DayPointRow(color: ReadinessText.pill(zone)?.1 ?? Palette.ink, time: nil, first: first, last: last) {
                    // No "v obvyklém rozmezí" label here: Readiness at the top of Today
                    // already says it, and next to the name it didn't fit (Petr, 2026-11-07).
                    HStack(alignment: .firstTextBaseline, spacing: 9) {
                        Text("Připravenost").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(String(score)).font(Typo.number(22)).foregroundStyle(ReadinessText.pill(zone)?.1 ?? Palette.ink)
                    }
                }
            }
        case .workout(let item):
            workoutRow(item, first: first, last: last).modifier(PlanRowMenu(item: item))
        case .strain(let time, let score, let added):
            RouteLink(route: .strain, bare: true) {
                // The dot in the strain bars' colour (Training); the number stays ink,
                // so it never reads as a warning (Petr 2026-11-22, build 611).
                DayPointRow(color: Palette.amberBar, time: time.map { ClockText.format(minutes: $0) }, first: first, last: last) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("Námaha").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(Fmt.decimal(score)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                        if let added {
                            Text(L10n.f("+%@ tréninkem", Fmt.decimal(added))).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                    }
                }
            }
        case .steps(let steps, let time):
            RouteLink(route: .steps, bare: true) {
                DayPointRow(color: Palette.ink, time: time, first: first, last: last) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(Fmt.int(steps)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                        Text("kroků").font(Typo.small.weight(.medium)).foregroundStyle(Palette.secondary)
                    }
                }
            }
        case .now(let minutes):
            DayNowRow(time: ClockText.format(minutes: minutes), first: first, last: last)
        case .item(let item):
            itemRow(item, first: first, last: last, ahead: ahead).modifier(PlanRowMenu(item: item))
        case .routine(let row):
            routineRow(row, first: first, last: last)
        }
    }

    // MARK: Warm-up and stretching

    /// The short warm-up above a planned ride, run or swim, or the stretching
    /// after a done one: Start, Resume, a tick, or Skipped with Undo.
    private func routineRow(_ row: SportRoutine, first: Bool, last: Bool) -> some View {
        let state = row.state(routineLog)
        return DayPointRow(color: row.kind == .warmup ? Palette.amber : Palette.green, time: row.start.map { ClockText.format(minutes: $0) },
                           future: state != .done, first: first, last: last) {
            withAction {
                VStack(alignment: .leading, spacing: 2) {
                    // One word: at the largest text sizes it gets smaller instead of breaking ("War-m-up").
                    Text(row.kind.title).font(Typo.bodyStrong).foregroundStyle(state == .skipped ? Palette.muted : Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.5)
                    Text(verbatim: Self.routineLine(row, state)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            } action: {
                switch state {
                case .open: Button { running = row } label: { startLabel("Začít") }.buttonStyle(.plain)
                case .partly: Button { running = row } label: { startLabel("Navázat") }.buttonStyle(.plain)
                case .skipped:
                    Button { routineLog = SportRoutineLog.skipping(row, false, in: routineLog) } label: {
                        Label("Vrátit", systemImage: "arrow.uturn.backward")
                            .font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 12).frame(minHeight: 30)
                            .background(Palette.ink.opacity(0.07), in: Capsule())
                            .tapTarget(width: 44, height: 30)
                    }
                    .buttonStyle(.plain)
                case .done:
                    Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Palette.green)
                        .accessibilityLabel("Hotovo")
                }
            }
        }
        .contextMenu {
            switch state {
            case .open, .partly:
                Button { routineLog = SportRoutineLog.skipping(row, true, in: routineLog) } label: {
                    Label(row.kind == .warmup ? "Přeskočit rozcvičku" : "Přeskočit protažení", systemImage: "forward.end")
                }
            case .done, .skipped: EmptyView()
            }
        }
    }

    static func routineLine(_ row: SportRoutine, _ state: SportRoutine.State) -> String {
        let minutes = String(row.routine.minutes)
        switch state {
        case .done: return "\(minutes)\u{00A0}min"
        case .skipped: return L10n.tr("Vynecháno")
        case .partly(let count): return L10n.f("Hotovo %@ z %@ cviků", String(count), String(row.routine.items.count))
        case .open:
            switch (row.kind, row.sport) {
            case (.warmup, "ride"): return L10n.f("Asi %@ min, před jízdou", minutes)
            case (.warmup, "run"): return L10n.f("Asi %@ min, před během", minutes)
            case (.warmup, _): return L10n.f("Asi %@ min, před plaváním", minutes)
            case (_, "ride"): return L10n.f("Asi %@ min, po jízdě", minutes)
            case (_, "run"): return L10n.f("Asi %@ min, po běhu", minutes)
            default: return L10n.f("Asi %@ min, po plavání", minutes)
            }
        }
    }

    /// A row's text with its button beside it, under it at the accessibility text sizes.
    @ViewBuilder
    private func withAction(@ViewBuilder _ text: () -> some View, @ViewBuilder action: () -> some View) -> some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 8) { text(); action() }
        } else {
            HStack(alignment: .top, spacing: 8) { text(); Spacer(minLength: 8); action() }
        }
    }

    /// Green starts a workout; a warm-up or stretching and what only opens a detail stay ink (DESIGN.md).
    private func startLabel(_ title: String, starts: Bool = false) -> some View {
        Text(L10n.tr(title)).font(.footnote.weight(.semibold)).foregroundStyle(starts ? Palette.onAccent : Palette.onButton).lineLimit(1).fixedSize()
            .padding(.horizontal, 14).frame(minHeight: 30)
            .background(starts ? Palette.green : Palette.button, in: Capsule())
            .tapTarget(width: 44, height: 30)
    }

    private func sleepContent(_ sleep: TodaySnapshot.Sleep) -> some View {
        HStack(alignment: .center, spacing: 8) {
        VStack(alignment: .leading, spacing: 3) {
            Text("Spánek").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            Text(sleep.minutes.map { Fmt.hoursMinutesLong($0) } ?? "–").font(Typo.number(26)).foregroundStyle(Palette.ink)
                .accessibilityLabel(Fmt.hoursMinutesSpoken(sleep.minutes))
            HStack(spacing: 6) {
                if let hrv = today.hrv?.value { DayChip(label: "HRV", value: Fmt.int(hrv), unit: "ms") }
                // L10n.pick: the long German, French and Spanish words don't fit a chip.
                if let rhr = today.restingHR?.value { DayChip(label: L10n.pick("Tep", "Heart rate"), value: Fmt.int(rhr), unit: "bpm") }
            }
            .padding(.top, 4)
        }
            Spacer(minLength: 8)
            RowChevron()
        }
    }

    /// A ride, run or gym session: done above "teď" with what it measured,
    /// planned below it with Začít. It opens as Plán dne opened it.
    @ViewBuilder
    private func workoutRow(_ item: TodaySnapshot.PlanItem, first: Bool, last: Bool) -> some View {
        let start = DayTimelineRows.minutes(item.time ?? item.session?.time)
        let length = item.session?.minutes
        // The workout's dot and line in its sport's colour (Petr 2026-11-20:
        // the Day had no colours), as on Training. A missed one is solid grey,
        // not dashed as one still to come; "Nesplněno" beside it says why.
        let future = !item.done && item.status != "missed"
        let color = item.status == "missed" ? Palette.muted : Palette.Sport.color(item.sport ?? "other")
        let content = workoutContent(item)
        Group {
            if let start, let length, length > 0 {
                DaySpanRow(color: color, start: ClockText.format(minutes: start), end: ClockText.format(minutes: start + length),
                           future: future, first: first, last: last) { content }
            } else {
                DayPointRow(color: color, time: start.map { ClockText.format(minutes: $0) }, future: future, first: first, last: last) { content }
            }
        }
        .modifier(WorkoutLink(item: item, day: day))
    }

    @ViewBuilder
    private func workoutContent(_ item: TodaySnapshot.PlanItem) -> some View {
        if item.done {
            HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 6) {
                Text(item.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(2)
                let stats = DayTimelineRows.stats(item.session)
                if !stats.isEmpty {
                    HStack(alignment: .top, spacing: 16) {
                        ForEach(stats, id: \.label) { stat in
                            VStack(alignment: .leading, spacing: 1) {
                                Text(L10n.tr(stat.label)).font(Typo.tiny).foregroundStyle(Palette.muted)
                                HStack(alignment: .firstTextBaseline, spacing: 2) {
                                    Text(stat.value).font(Typo.number(19)).foregroundStyle(Palette.ink)
                                    Text(stat.unit).font(Typo.tiny).foregroundStyle(Palette.muted)
                                }
                            }
                        }
                    }
                } else if let detail = item.detail {
                    Text(detail).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                if item.session?.kcalNeedsCheck == true {
                    Label("k ověření", systemImage: "exclamationmark.triangle")
                        .font(Typo.tiny.weight(.medium)).foregroundStyle(Palette.amber)
                }
            }
                Spacer(minLength: 8)
                // Concept: a done workout shows it opens, as Bedtime does
                // (device comparison of build 602, point 24).
                RowChevron()
            }
        } else {
            VStack(alignment: .leading, spacing: 8) {
                withAction {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title).font(Typo.bodyStrong).foregroundStyle(item.status == "missed" ? Palette.muted : Palette.ink).lineLimit(2)
                        if let eased = item.eased {
                            Text(eased.title).font(Typo.caption).foregroundStyle(Palette.muted).strikethrough()
                        } else if let detail = DayTimelineRows.plannedLine(item, strainNow: day == today.date ? today.strain.score : nil) ?? item.detail {
                            Text(detail).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                    }
                } action: { workoutTrailing(item) }
                // Horko: a ride or run still ahead outdoors on a hot day (src/heat-advice.js).
                if let heat = item.heat, item.eased == nil { HeatLine(text: heat, compact: true) }
            }
        }
    }

    @ViewBuilder
    private func workoutTrailing(_ item: TodaySnapshot.PlanItem) -> some View {
        if item.eased != nil {
            Button { act { try await model.logCycleDay(day, ["keepPlan": .bool(true)]) } } label: {
                Label("vrátit", systemImage: "arrow.uturn.backward")
                    .font(.footnote.weight(.semibold)).foregroundStyle(Palette.pink)
                    .padding(.horizontal, 12).frame(height: 30)
                    .background(Palette.pinkSoft, in: Capsule())
                    .tapTarget(width: 44, height: 44)
            }
            .buttonStyle(.plain)
            .disabled(busy)
        } else if item.status == "missed" {
            Text("Nesplněno").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.rust)
        } else {
            // Only the gym starts here; a ride, run or swim opens its detail (WorkoutLink).
            startLabel(item.sport == "strength" ? "Začít" : "Otevřít", starts: item.sport == "strength")
        }
    }

    /// Stretching, sauna, a swim or walk (Aktivita dne), the pill and bedtime.
    @ViewBuilder
    private func itemRow(_ item: TodaySnapshot.PlanItem, first: Bool, last: Bool, ahead: Bool) -> some View {
        let color: Color = switch item.kind {
        case "pill": Palette.pink
        // The night ahead in sleep's colour, as the night above (Petr 2026-11-22).
        case "bedtime": Palette.indigo
        default: Palette.ink
        }
        if item.kind == "bedtime" {
            // The night ahead, dashed from bedtime to the planned wake time.
            NavigationLink(value: AppRoute.sleepSettings) {
                if let end = item.end {
                    DaySpanRow(color: color, start: item.time.map { ClockText.format($0) }, end: ClockText.format(end), future: ahead, first: first, last: last) {
                        itemContent(item)
                    }
                } else {
                    DayPointRow(color: color, time: item.time.map { ClockText.format($0) }, future: ahead, first: first, last: last) {
                        itemContent(item)
                    }
                }
            }
            .buttonStyle(.plain)
        } else {
            DayPointRow(color: color, time: item.time.map { ClockText.format($0) }, future: !item.done, first: first, last: last) {
                itemContent(item)
            }
        }
    }

    private func itemContent(_ item: TodaySnapshot.PlanItem) -> some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title).font(Typo.bodyStrong).foregroundStyle(item.done ? Palette.ink : Palette.secondary).lineLimit(2)
                if item.kind == "bedtime", let time = item.time, let end = item.end {
                    // Concept: when to go to bed and when the alarm rings, not
                    // the sleep need (device comparison of build 602, point 31).
                    Text(L10n.f("V posteli do %@, budík v %@", ClockText.format(time), ClockText.format(end)))
                        .font(Typo.caption).foregroundStyle(Palette.faint)
                } else if let detail = item.detail {
                    Text(detail).font(Typo.caption).foregroundStyle(Palette.faint)
                }
            }
            Spacer(minLength: 8)
            if item.kind == "pill" {
                PillButton(taken: item.done ? (item.time ?? "taken") : nil, saving: busy) { act { try await model.takePill(on: day) } }
            } else if item.kind == "bedtime" {
                RowChevron()
            } else if item.done {
                Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Palette.green)
                    .accessibilityLabel("Hotovo")
            }
        }
    }

    private func act(_ work: @escaping () async throws -> Void) {
        busy = true
        Task {
            try? await work()
            busy = false
        }
    }
}

/// Where a workout row goes, as Plán dne did: a gym session not yet done
/// opens its workout mode, a session its detail, anything else Trénink.
private struct WorkoutLink: ViewModifier {
    @Environment(AppModel.self) private var model
    let item: TodaySnapshot.PlanItem
    let day: String

    func body(content: Content) -> some View {
        if item.eased != nil {
            // "vrátit" acts in the row.
            content
        } else if item.sport == "strength", !item.done, item.status != "missed" {
            NavigationLink(value: AppRoute.trainingMode(day)) { content }.buttonStyle(.plain)
        } else if let session = item.session, let route = WeekSessionsList.destination(session) {
            RouteButton(route: route, bare: true) { content }.buttonStyle(.plain)
        } else if item.sport == "strength", !item.done {
            NavigationLink(value: AppRoute.trainingMode(day)) { content }.buttonStyle(.plain)
        } else {
            Button { model.tab = .training } label: { content }.buttonStyle(.plain)
        }
    }
}

/// The long-press menu of a row: "Smazat aktivitu" with the same questions as
/// the activity's detail, or "Smazat" for a stretching or sauna.
struct PlanRowMenu: ViewModifier {
    @Environment(AppModel.self) private var model
    let item: TodaySnapshot.PlanItem
    @State private var deleting = false
    @State private var unpairing = false
    @State private var editingKcal = false

    func body(content: Content) -> some View {
        if model.demo {
            content
        } else if item.kind == "workout", item.done, let session = item.session, session.kind == "activity" {
            content
                .contextMenu {
                    if session.unpairTarget != nil {
                        Button { unpairing = true } label: { Label("Odpárovat od plánu", systemImage: "minus.circle") }
                    }
                    Button(role: .destructive) { deleting = true } label: { Label("Smazat aktivitu", systemImage: "trash") }
                }
                .activityEditing(id: session.id, title: session.title, kcal: session.kcal,
                                 edited: session.kcalEdited == true, deleting: $deleting, editingKcal: $editingKcal)
                .activityUnpairing(session: session, asking: $unpairing)
        } else if item.kind == "recovery", let id = item.recoveryId {
            content.contextMenu {
                Button(role: .destructive) {
                    Task {
                        try? await model.api.deleteRecovery(id: id)
                        await model.refresh()
                    }
                } label: { Label("Smazat", systemImage: "trash") }
            }
        } else {
            content
        }
    }
}

// MARK: - The rows in order

enum DayTimelineRows {
    enum Entry: Identifiable {
        case sleep(TodaySnapshot.Sleep)
        case nap(TodaySnapshot.Nap)
        case readiness(Int, String?)
        case workout(TodaySnapshot.PlanItem)
        /// The day's strain after the last done workout: its end, the score
        /// and what the workouts added.
        case strain(Int?, Double, Double?)
        case steps(Double, String?)
        case now(Int)
        case item(TodaySnapshot.PlanItem)
        /// The short warm-up or stretching of a ride, run or swim (SportRoutines.swift).
        case routine(SportRoutine)

        var id: String {
            switch self {
            case .sleep: return "sleep"
            case .nap(let nap): return "nap-" + (nap.start ?? "")
            case .readiness: return "readiness"
            case .workout(let item), .item(let item): return item.id
            case .strain: return "strain"
            case .steps: return "steps"
            case .now: return "now"
            case .routine(let row): return row.id
            }
        }
    }

    /// The night and the readiness first, then what was done in the order of
    /// the day, the strain after the last workout and the steps so far; then
    /// what is still planned, bedtime last, with "teď" on today in its place on
    /// the clock (src/app-today.js
    /// orders the plan the same way).
    /// past: a day gone by shows what happened, not the bedtime it planned
    /// (TF 671: "In bed by 9:15 PM, alarm at 6:00 AM" under Thursday on Friday).
    static func make(_ today: TodaySnapshot, now: Int?, stepsTime: Int? = nil, past: Bool = false) -> [Entry] {
        var today = today
        if past { today.plan.removeAll { $0.kind == "bedtime" } }
        var rows: [Entry] = []
        if let sleep = today.sleep, sleep.minutes != nil { rows.append(.sleep(sleep)) }
        if let score = today.readiness.score { rows.append(.readiness(score, today.readiness.zone)) }

        // What was done in the order of the clock too, and a session still
        // open whose time has passed among it, not below the evening's
        // workout (636 check: the day out of order).
        let time = { (item: TodaySnapshot.PlanItem) in minutes(item.time ?? item.session?.time) }
        let missed = { (item: TodaySnapshot.PlanItem) in
            !item.done && item.kind != "bedtime" && now.map { now in time(item).map { $0 <= now } ?? false } ?? false
        }
        let done = today.plan.enumerated().filter { $0.element.done || missed($0.element) }.sorted { a, b in
            switch (time(a.element), time(b.element)) {
            case let (ta?, tb?) where ta != tb: return ta < tb
            case (nil, _?): return true
            case (_?, nil): return false
            default: return a.offset < b.offset
            }
        }.map(\.element)
        // A bedtime already past this evening (21:05 at 22:35) goes above the
        // steps synced since, not below them (TF 671 T04: steps 22:34, then
        // Bedtime 21:05). One after midnight (00:30) is still ahead.
        let bedPast = { (item: TodaySnapshot.PlanItem) in
            item.kind == "bedtime" && !item.done && now.map { now in time(item).map { $0 >= 12 * 60 && $0 <= now } ?? false } ?? false
        }
        let open = today.plan.filter { !$0.done && !missed($0) && !bedPast($0) }
        for item in done { rows.append(item.kind == "workout" ? .workout(item) : .item(item)) }

        // The strain right after the last done workout, with what they added.
        let workouts = done.filter { $0.kind == "workout" && $0.done }
        if let lastWorkout = workouts.last, let score = today.strain.score, score > 0,
           let index = rows.lastIndex(where: { $0.id == lastWorkout.id }) {
            // The training part of the day's score, as the Strain detail splits it;
            // the workouts' own strains do not add up (11.7 here against 10.3
            // there, device comparison of build 602).
            let added = today.strain.training ?? workouts.compactMap(\.strain).reduce(0, +)
            let end = minutes(lastWorkout.time).map { $0 + (lastWorkout.session?.minutes ?? 0) }
            rows.insert(.strain(end, score, added > 0 ? min(added, score) : nil), at: index + 1)
        }

        // Naps among what was done, in the order of the day.
        for nap in today.naps ?? [] {
            let start = minutes(nap.start) ?? 0
            let after = rows.firstIndex { entry in
                switch entry {
                case .workout(let item), .item(let item): return (minutes(item.time ?? item.session?.time) ?? 0) > start
                case .strain(let end, _, _): return (end ?? 0) > start
                default: return false
                }
            }
            rows.insert(.nap(nap), at: after ?? rows.count)
        }

        for item in today.plan where bedPast(item) { rows.append(.item(item)) }
        // The steps by the time of their last sync: above what started after it (audit T11).
        if let steps = today.steps.today, steps > 0 {
            let later = stepsTime.flatMap { synced in
                rows.firstIndex { entry in
                    switch entry {
                    case .workout(let item), .item(let item): return time(item).map { $0 > synced } ?? false
                    case .nap(let nap): return minutes(nap.start).map { $0 > synced } ?? false
                    default: return false
                    }
                }
            }
            rows.insert(.steps(steps, stepsTime.map { ClockText.format(minutes: $0) }), at: later ?? rows.count)
        }
        // Planned with a time in the order of the clock; bedtime stays last.
        let timed = open.filter { $0.kind != "bedtime" }
        let ordered = timed.enumerated().sorted { a, b in
            let ta = minutes(a.element.time ?? a.element.session?.time), tb = minutes(b.element.time ?? b.element.session?.time)
            // Without a time after those with one, so the order is stable.
            switch (ta, tb) {
            case let (ta?, tb?) where ta != tb: return ta < tb
            case (_?, nil): return true
            case (nil, _?): return false
            default: return a.offset < b.offset
            }
        }.map(\.element)
        let planned = ordered + open.filter { $0.kind == "bedtime" }
        // "Teď" before the first planned item that starts later, so a bedtime
        // already past (in bed by 20:45, now 23:36) stays above it; a bedtime
        // after midnight (00:30) is still ahead.
        let nowAt = now.map { now in
            planned.firstIndex { item in
                guard let start = minutes(item.time ?? item.session?.time) else { return true }
                return (item.kind == "bedtime" && start < 12 * 60 ? start + 24 * 60 : start) > now
            } ?? planned.count
        }
        for (index, item) in planned.enumerated() {
            if let now, index == nowAt { rows.append(.now(now)) }
            rows.append(item.kind == "workout" ? .workout(item) : .item(item))
        }
        if let now, nowAt == planned.count { rows.append(.now(now)) }
        guard now != nil, !past else { return rows }
        // The warm-up right above its workout, wherever that is; the stretching
        // right below "teď" until bedtime (without one, until midnight).
        return rows.flatMap { entry -> [Entry] in
            switch entry {
            case .workout(let item): 
                guard let warmup = SportRoutine.warmup(for: item, in: today) else { return [entry] }
                return [.routine(warmup), entry]
            case .now: 
                if today.plan.contains(where: bedPast) { return [entry] }
                return [entry] + SportRoutine.stretching(in: today).map { Entry.routine($0) }
            default: return [entry]
            }
        }
    }

    /// "17:30" → 1050.
    static func minutes(_ clock: String?) -> Int? {
        guard let clock else { return nil }
        let parts = clock.split(separator: ":")
        guard parts.count >= 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return nil }
        return h * 60 + m
    }

    struct Stat {
        let label: String
        let value: String
        let unit: String
    }

    /// Vzdálenost, Výkon and Čas of a done workout, as many as it has; the
    /// calories make up the third when one is missing.
    /// A workout still to come: "1 h 18, Strain 8.5 est.", as its card on
    /// Training says it (the server's line still says "78 min, 47 TSS").
    /// Today: where it takes the day's strain, as the card counts it.
    static func plannedLine(_ item: TodaySnapshot.PlanItem, strainNow: Double?) -> String? {
        guard let session = item.session, let minutes = session.minutes, minutes > 0 else { return nil }
        var parts = [Fmt.duration(minutes)]
        if let tss = session.tss, tss > 0 {
            let own = (21 * (1 - exp(-tss / 90)) * 10).rounded() / 10
            // With the day's strain so far added it is the day's, not the workout's (as its Training card).
            let day = item.status == "planned" && (strainNow ?? 0) > 0
            let strain = day ? NextSession.dayStrain(strainNow ?? 0, adding: own) : own
            parts.append(L10n.f(day ? "Námaha dne %@ odh." : "Námaha %@ odh.", Fmt.decimal(strain, digits: 1)))
        }
        return parts.joined(separator: ", ")
    }

    static func stats(_ session: WeekSession?) -> [Stat] {
        guard let session else { return [] }
        var out: [Stat] = []
        if let km = session.distanceKm, km > 0 {
            out.append(Stat(label: "Vzdálenost", value: Fmt.decimal(Units.distance(km)), unit: Units.distanceUnit))
        }
        if let watts = session.watts, watts > 0 { out.append(Stat(label: "Výkon", value: Fmt.int(watts), unit: "W")) }
        // "1 h 16" under "Čas", the length rule (D-ZDRAVI-12) as the dials write it.
        if let minutes = session.minutes, minutes > 0 { out.append(Stat(label: "Čas", value: TodayDials.length(Double(minutes)), unit: "")) }
        if out.count < 3, let kcal = session.countedKcal, kcal > 0 { out.append(Stat(label: "Energie", value: Fmt.int(kcal), unit: "kcal")) }
        return out
    }
}

// MARK: - The line

private enum Rail {
    static let timeWidth: CGFloat = 46
    /// The largest text size a time fits the column at ("10:10 PM" was cut to "10:1…").
    static let timeCap = DynamicTypeSize.denseCap
    static let width: CGFloat = 22
    static let dot: CGFloat = 13
    /// Space above and below a span's dots.
    static let inset: CGFloat = 7
    static var track: Color { Palette.ink.opacity(0.12) }
}

/// A dot on the line: solid for what happened, dashed for what is planned.
private struct DayDot: View {
    let color: Color
    var future = false

    var body: some View {
        Circle()
            // Still to come: dashed, a workout pale in its sport's colour.
            .strokeBorder(future ? (color == Palette.ink ? Palette.muted : color.opacity(0.7)) : color, style: future ? StrokeStyle(lineWidth: 2, dash: [2.6, 2.4]) : StrokeStyle(lineWidth: 2.5))
            .background { Circle().fill(Palette.card) }
            .frame(width: Rail.dot, height: Rail.dot)
    }
}

/// The grey line through a row, from its top to its bottom; the first row's
/// starts at its dot and the last row's ends at its dot.
private struct TrackLine: View {
    let first: Bool
    let last: Bool
    /// Where the dot's centre is from the top (nil: the middle of the row).
    var dotFromTop: CGFloat? = nil
    var dotFromBottom: CGFloat? = nil

    var body: some View {
        GeometryReader { geo in
            let top = first ? (dotFromTop ?? geo.size.height / 2) : 0
            let bottom = last ? geo.size.height - (dotFromBottom ?? geo.size.height / 2) : geo.size.height
            if bottom > top {
                Rectangle().fill(Rail.track)
                    .frame(width: 2, height: bottom - top)
                    .position(x: geo.size.width / 2, y: (top + bottom) / 2)
            }
        }
    }
}

/// One moment: its time, a dot and what happened or is planned.
private struct DayPointRow<Content: View>: View {
    let color: Color
    let time: String?
    var future = false
    let first: Bool
    let last: Bool
    @ViewBuilder var content: Content

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Text(time ?? "").font(Typo.tiny.weight(.medium)).foregroundStyle(future ? Palette.faint : Palette.muted)
                .lineLimit(1).minimumScaleFactor(0.5).dynamicTypeSize(...Rail.timeCap)
                .frame(width: Rail.timeWidth, alignment: .trailing)
            ZStack {
                TrackLine(first: first, last: last)
                DayDot(color: color, future: future)
            }
            .frame(width: Rail.width)
            .frame(maxHeight: .infinity)
            content
                .padding(.vertical, 9)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(minHeight: 44)
        .fixedSize(horizontal: false, vertical: true)
        .contentShape(Rectangle())
    }
}

/// The ">" of a Day row that opens a page.
struct RowChevron: View {
    var body: some View {
        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
            .accessibilityHidden(true)
    }
}

/// Something with a length (the night, a workout): a bar from its start to
/// its end, the times at its dots.
private struct DaySpanRow<Content: View>: View {
    let color: Color
    let start: String?
    let end: String?
    var future = false
    let first: Bool
    let last: Bool
    @ViewBuilder var content: Content

    private var dotCentre: CGFloat { Rail.inset + Rail.dot / 2 }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .trailing) {
                Text(start ?? "")
                Spacer(minLength: 8)
                Text(end ?? "")
            }
            .font(Typo.tiny.weight(.medium)).foregroundStyle(future ? Palette.faint : Palette.muted)
            .lineLimit(1).minimumScaleFactor(0.5).dynamicTypeSize(...Rail.timeCap)
            .padding(.vertical, Rail.inset - 1)
            .frame(width: Rail.timeWidth, alignment: .trailing)
            .frame(maxHeight: .infinity)
            ZStack {
                TrackLine(first: first, last: last, dotFromTop: dotCentre, dotFromBottom: dotCentre)
                bar.padding(.vertical, dotCentre)
                VStack(spacing: 0) {
                    DayDot(color: color, future: future)
                    Spacer(minLength: 0)
                    DayDot(color: color, future: future)
                }
                .padding(.vertical, Rail.inset)
            }
            .frame(width: Rail.width)
            .frame(maxHeight: .infinity)
            content
                .padding(.top, Rail.inset - 3)
                .padding(.bottom, Rail.inset)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(minHeight: 72)
        .fixedSize(horizontal: false, vertical: true)
        .contentShape(Rectangle())
    }

    @ViewBuilder private var bar: some View {
        if future {
            GeometryReader { geo in
                Path { p in
                    p.move(to: CGPoint(x: geo.size.width / 2, y: 0))
                    p.addLine(to: CGPoint(x: geo.size.width / 2, y: geo.size.height))
                }
                .stroke(color == Palette.ink ? Palette.muted : color.opacity(0.7), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [4, 4]))
            }
        } else {
            Capsule().fill(color).frame(width: 2.5)
        }
    }
}

/// "teď": the time, an ink dot and a line fading to the right (redesign D).
private struct DayNowRow: View {
    let time: String
    let first: Bool
    let last: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Text(time).font(Typo.tiny.weight(.bold)).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.5).dynamicTypeSize(...Rail.timeCap)
                .frame(width: Rail.timeWidth, alignment: .trailing)
            ZStack {
                TrackLine(first: first, last: last)
                Circle().fill(Palette.ink).frame(width: 8, height: 8)
            }
            .frame(width: Rail.width)
            .frame(maxHeight: .infinity)
            LinearGradient(colors: [Palette.ink.opacity(0.5), Palette.ink.opacity(0)], startPoint: .leading, endPoint: .trailing)
                .frame(height: 1.5)
        }
        .frame(minHeight: 30)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.f("Teď %@", time))
    }
}

/// "HRV 62 ms" under the night.
private struct DayChip: View {
    let label: String
    let value: String
    let unit: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(label).font(Typo.tiny.weight(.medium)).foregroundStyle(Palette.muted)
            Text(value).font(Typo.number(16)).foregroundStyle(Palette.ink)
            Text(unit).font(Typo.tiny).foregroundStyle(Palette.muted)
        }
        .padding(.horizontal, 9).padding(.vertical, 3)
        .background(Palette.ink.opacity(0.07), in: Capsule())
    }
}
