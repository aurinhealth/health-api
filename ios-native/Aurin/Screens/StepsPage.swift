import SwiftUI

/// The ranges of the opened Steps.
enum StepsRange: Int, CaseIterable {
    case day, week, month, year

    var title: String {
        switch self {
        case .day: return L10n.tr("Den")
        case .week: return L10n.tr("Týden")
        case .month: return L10n.tr("Měsíc")
        case .year: return L10n.tr("Rok")
        }
    }
}

/// What the opened Steps show, worked out from the day's snapshot and the year's series.
struct StepsSummary {
    struct Bar: Equatable {
        /// The day ("2026-10-08"), or the first day of the month.
        let date: String
        let value: Double?
    }

    /// A run, walk or hike of the day; `steps` only when Apple Health counted them.
    struct Walk: Equatable, Identifiable {
        let session: WeekSession
        var steps: Double?
        var id: String { session.id }
    }

    let date: String
    let total: Double
    let goal: Double
    /// Hour by hour, 24 values, when the source has them.
    let hourly: [Double]?
    /// The usual total by now.
    let usualNow: Double?
    let isToday: Bool
    let walks: [Walk]
    private let days: [Point]

    /// nil until the day has steps.
    init?(_ today: TodaySnapshot, counted: [String: Double] = [:]) {
        let steps = today.steps
        guard let total = steps.today else { return nil }
        date = today.date
        self.total = total
        goal = steps.goal > 0 ? steps.goal : 10_000
        hourly = steps.hourly.flatMap { $0.count == 24 ? $0 : nil }
        isToday = steps.hour != nil
        usualNow = steps.hour.flatMap { hour in (steps.usual ?? []).count == 24 ? steps.usual?[min(max(hour, 0), 23)] : nil }
        days = steps.month ?? steps.week
        let sessions = Self.onFoot(today)
        // Steps of another source than the day's total could be more than the day has: then none are shown.
        let fits = sessions.compactMap { counted[$0.id] }.reduce(0, +) <= total
        walks = sessions.map { Walk(session: $0, steps: fits ? counted[$0.id] : nil) }
    }

    static func onFoot(_ today: TodaySnapshot) -> [WeekSession] {
        today.plan.compactMap { $0.kind == "workout" ? $0.session : nil }
            .filter { $0.status == "done" && ["run", "walk", "hike"].contains($0.sport) }
    }

    // MARK: The day

    var fraction: Double { min(total / goal, 1) }
    /// 99.9 % is not yet the goal.
    var percent: Int { Int((total * 100 / goal).rounded(.down)) }
    var toGo: Double? { total < goal ? goal - total : nil }

    /// The rest of the day's steps, once every workout on foot has its own.
    var otherSteps: Double? {
        guard !walks.isEmpty, walks.allSatisfy({ $0.steps != nil }) else { return nil }
        return total - walks.compactMap(\.steps).reduce(0, +)
    }

    /// The first hour drawn: 6, or midnight when there were steps earlier.
    var firstHour: Int { (hourly ?? []).prefix(6).contains { $0 > 0 } ? 0 : 6 }

    /// The hours in full colour: those of the workouts on foot, else the busiest one.
    var strongHours: Set<Int> {
        var out: Set<Int> = []
        for walk in walks {
            guard let start = DayTimelineRows.minutes(walk.session.time), let length = walk.session.minutes, length > 0 else { continue }
            for hour in (start / 60)...((start + length - 1) / 60) { out.insert(hour % 24) }
        }
        if out.isEmpty, let hourly, let top = hourly.max(), top > 0, let hour = hourly.firstIndex(of: top) { out.insert(hour) }
        return out
    }

    // MARK: Week, month, year

    /// The last days up to the page's day, a day without steps empty.
    func dayBars(_ count: Int) -> [Bar] {
        let values = Dictionary(days.map { ($0.date, $0.value) }, uniquingKeysWith: { $1 })
        return (0..<count).reversed().map { back in
            let day = ISODay.shift(date, -back)
            return Bar(date: day, value: day == date ? total : values[day].flatMap { $0 > 0 ? $0 : nil })
        }
    }

    /// The average of the finished days: today is still running.
    func average(_ bars: [Bar]) -> Double? {
        let done = bars.filter { !(isToday && $0.date == date) }.compactMap(\.value)
        let values = done.isEmpty ? bars.compactMap(\.value) : done
        return values.isEmpty ? nil : values.reduce(0, +) / Double(values.count)
    }

    /// The daily average of each of the last 12 months. The server sends a
    /// year as weekly averages; a week over two months counts in both by its days.
    static func months(_ weeks: [ChartPoint], today: String) -> (bars: [Bar], average: Double?) {
        var sums: [String: (total: Double, days: Double)] = [:]
        for week in weeks {
            for i in 0..<7 {
                let day = ISODay.shift(week.date, i)
                guard day <= today else { break }
                let old = sums[String(day.prefix(7))] ?? (0, 0)
                sums[String(day.prefix(7))] = (old.total + week.value, old.days + 1)
            }
        }
        var keys: [String] = []
        var first = String(today.prefix(7)) + "-01"
        for _ in 0..<12 {
            keys.insert(String(first.prefix(7)), at: 0)
            first = String(ISODay.shift(first, -1).prefix(7)) + "-01"
        }
        let bars = keys.map { key in Bar(date: key + "-01", value: sums[key].map { $0.total / $0.days }) }
        let used = keys.compactMap { sums[$0] }
        let days = used.reduce(0) { $0 + $1.days }
        return (bars, days > 0 ? used.reduce(0) { $0 + $1.total } / days : nil)
    }
}

/// Steps opened (approved screen `steps-opened`): the day as a lap of the
/// running track, one lap is the goal; week, month and year as thin bars.
struct StepsPage: View {
    @Environment(AppModel.self) private var model
    @State private var range: StepsRange = .day
    @State private var year: [ChartPoint]?
    @State private var yearFailed = false
    @State private var counted: [String: Double] = [:]
    @State private var info = false

    private var date: String { model.today?.date ?? AppModel.localDate(Date()) }

    var body: some View {
        OpenedPage(title: "Kroky", line: StepsContent.line(range, date: date, today: AppModel.localDate(Date()), demo: model.demo), tint: .steps, coach: coach) {
            StepsContent(range: $range, year: year, yearFailed: yearFailed, counted: counted, retry: { Task { await loadYear() } })
        }
        .task { if model.today == nil { await model.refresh() } }
        .task { if model.training == nil { await model.refreshTraining() } }
        .task(id: range) { if range == .year, year == nil { await loadYear() } }
        .task(id: walkIds) { await count() }
        .sheet(isPresented: $info) { HealthValueInfo(value: .steps) }
    }

    private var coach: CoachEntry {
        CoachEntry(subject: HealthValue.steps.coach(line: model.today?.steps.today.map { Fmt.int($0) }, date: date), view: "health",
                   companion: ChromeAction(systemImage: "info", label: "Jak se to měří") { info = true })
    }

    private func loadYear() async {
        yearFailed = false
        // The sample account has no series on a server: its weeks from the sample days.
        if model.demo { year = StepsContent.demoYear; return }
        let series = await model.healthSeries(metric: "steps", period: .year)
        if let series { year = series.points } else { yearFailed = true }
    }

    private var walkIds: [String] { model.today.map { StepsSummary.onFoot($0).map(\.id) } ?? [] }

    /// The steps of the day's runs and walks, from Apple Health on this phone.
    private func count() async {
        guard let today = model.today else { return }
        if model.demo { counted = StepsContent.demoCounted; return }
        counted = [:]
        guard AppleHealth.shared.enabled else { return }
        var found: [String: Double] = [:]
        for session in StepsSummary.onFoot(today) {
            guard let start = DayTimelineRows.minutes(session.time), let length = session.minutes, length > 0,
                  let day = DateFormatters.iso().date(from: session.date),
                  let from = Calendar.current.date(bySettingHour: start / 60, minute: start % 60, second: 0, of: day) else { continue }
            if let steps = await WorkoutHeartRate.steps(start: from, end: from.addingTimeInterval(Double(length) * 60)) { found[session.id] = steps }
        }
        if !Task.isCancelled { counted = found }
    }
}

/// The page under its title line.
struct StepsContent: View {
    @Environment(AppModel.self) private var model
    @Binding var range: StepsRange
    var year: [ChartPoint]? = nil
    var yearFailed = false
    var counted: [String: Double] = [:]
    var retry: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The bar tapped in the week, month or year.
    @State private var picked: Int?

    static let demoCounted = ["activity:demo-run": 5240.0]
    /// A sample year: a quieter winter, a busier spring.
    static let demoYear: [ChartPoint] = (0..<52).map { (i: Int) -> ChartPoint in
        let wave: Double = 700 * sin(Double(i) / 8)
        let noise = Double(i * 37 % 11) * 40
        return ChartPoint(date: ISODay.shift("2026-10-05", (i - 51) * 7), value: (8700 + wave + noise).rounded())
    }

    static func line(_ range: StepsRange, date: String, today: String, demo: Bool) -> String {
        switch range {
        case .day:
            let day = Fmt.weekdayDayMonthShort(date)
            return demo || date == today ? L10n.tr("Dnes") + ", " + day : day
        case .week: return L10n.pick("Posledních 7 dní", "Last 7 days")
        case .month: return L10n.pick("Posledních 30 dní", "Last 30 days")
        case .year: return L10n.pick("Posledních 12 měsíců", "Last 12 months")
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            if let today = model.today, let summary = StepsSummary(today, counted: counted) {
                if range == .day { day(summary) } else { period(summary) }
                more(summary, active: today.steps.activeMinutes)
            } else {
                Card { LearningState(kind: .missing, text: HealthValueContent.missingText(.steps)) }.padding(.top, 20)
            }
        }
        .onChange(of: range) { picked = nil }
    }

    private var segments: some View {
        OpenedSegments(titles: StepsRange.allCases.map(\.title),
                       selected: Binding(get: { range.rawValue }, set: { range = StepsRange(rawValue: $0) ?? .day }))
            .padding(.top, 22)
    }

    // MARK: Day

    @ViewBuilder private func day(_ s: StepsSummary) -> some View {
        StepsTrack(fraction: s.fraction, value: s.total, goal: s.goal).padding(.top, 18)
        ViewThatFits(in: .horizontal) {
            HStack { togo(s); Spacer(minLength: 12); done(s) }
            VStack(spacing: 2) { togo(s); done(s) }
        }
        .scaledFont(16).foregroundStyle(Palette.ink)
        .padding(.horizontal, 6).padding(.top, 14)
        .accessibilityElement(children: .combine)
        segments
        if s.hourly != nil || !s.walks.isEmpty {
            OpenedCard {
                if let hourly = s.hourly {
                    OpenedCardTitle(text: s.isToday ? L10n.pick("Dnes po hodinách", "Today by hour") : L10n.pick("Po hodinách", "By hour"))
                    hours(s, hourly).padding(.top, 12).padding(.bottom, s.walks.isEmpty ? 0 : 10)
                }
                ForEach(Array(s.walks.enumerated()), id: \.element.id) { i, walk in
                    if i > 0 || s.hourly != nil { OpenedLine() }
                    RouteLink(route: .activity(walk.session), part: true) { walkRow(walk) }
                }
                if let other = s.otherSteps, other > 0 {
                    OpenedLine()
                    StepsRow(strong: false, title: L10n.pick("Ostatní kroky", "Other steps"),
                             note: s.isToday ? L10n.pick("Od půlnoci", "Since midnight") : nil, value: Fmt.int(other))
                }
            }
            .padding(.top, 22)
        }
    }

    private func togo(_ s: StepsSummary) -> Text {
        Text(verbatim: s.toGo.map { String(format: L10n.pick("Zbývá %@", "%@ to go"), Fmt.int($0)) } ?? L10n.pick("Cíl splněný", "Goal reached"))
    }

    private func done(_ s: StepsSummary) -> Text {
        Text(verbatim: String(format: L10n.pick("%@ %% splněno", "%@%% complete"), String(s.percent)))
    }

    private func walkRow(_ walk: StepsSummary.Walk) -> some View {
        let s = walk.session
        let time = [s.time.map { ClockText.format($0) }, s.minutes.map { Fmt.duration($0) }].compactMap { $0 }.joined(separator: ", ")
        let distance = s.distanceKm.map { Units.distanceText($0) }
        return StepsRow(strong: true, title: L10n.tr(s.title), note: time.isEmpty ? nil : time,
                        value: walk.steps.map { Fmt.int($0) } ?? distance ?? "", unit: walk.steps == nil ? nil : distance, opens: true)
    }

    private func hours(_ s: StepsSummary, _ hourly: [Double]) -> some View {
        let first = s.firstHour, strong = s.strongHours
        // With larger text the evening's label would run into midnight's.
        let evening = typeSize <= .xLarge
        let bars = (first..<24).map { hour in
            StepsBars.Item(value: hourly[hour] > 0 ? hourly[hour] : nil, strong: strong.contains(hour), label: hour == 23 ? Self.midnight : hour % 6 == 0 && hour > 0 && (hour != 18 || evening) ? ClockText.format(minutes: hour * 60) : nil)
        }
        return StepsBars(items: bars, barWidth: 10, height: 70)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: spokenHours(hourly)))
    }

    /// The end of the day: "24:00", or "12:00 AM" on a 12-hour phone.
    private static var midnight: String {
        ClockText.format(minutes: 13 * 60).hasPrefix("13") ? "24:00" : ClockText.format(minutes: 0)
    }

    private func spokenHours(_ hourly: [Double]) -> String {
        guard let top = hourly.max(), top > 0, let hour = hourly.firstIndex(of: top) else { return "" }
        return String(format: L10n.pick("Nejvíc kroků od %@: %@", "Most steps from %@: %@"), ClockText.format(minutes: hour * 60), Fmt.int(top))
    }

    // MARK: Week, month, year

    @ViewBuilder private func period(_ s: StepsSummary) -> some View {
        let months: (bars: [StepsSummary.Bar], average: Double?) = range == .year ? StepsSummary.months(year ?? [], today: s.date) : ([], nil)
        let bars = range == .year ? months.bars : s.dayBars(range == .week ? 7 : 30)
        let average = range == .year ? months.average : s.average(bars)
        let chosen = picked.flatMap { bars.indices.contains($0) && bars[$0].value != nil ? $0 : nil }
        VStack(spacing: 5) {
            Text(verbatim: Fmt.int(chosen.flatMap { bars[$0].value } ?? average)).font(Typo.number(58)).kerning(-1).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.6)
                .padding(.vertical, Typo.numberTrim(58) / 2)
            Text(verbatim: chosen.map { name(bars[$0].date) + (range == .year ? ", " + L10n.pick("denní průměr", "daily average") : "") } ?? L10n.pick("Denní průměr", "Daily average"))
                .scaledFont(17).foregroundStyle(Palette.ink)
        }
        .multilineTextAlignment(.center)
        .padding(.top, 18)
        .accessibilityElement(children: .combine)
        chart(s, bars).padding(.top, 38)
        segments
        let filled = bars.filter { $0.value != nil }
        if let best = filled.max(by: { ($0.value ?? 0) < ($1.value ?? 0) }), let top = best.value {
            OpenedCard {
                StepsRow(strong: true, title: L10n.pick("Cíl splněný", "Goal reached"), note: String(format: L10n.pick("%@ kroků", "%@ steps"), Fmt.int(s.goal)),
                         value: String(filled.filter { ($0.value ?? 0) >= s.goal }.count), unit: ofCount(filled.count))
                OpenedLine()
                StepsRow(strong: top >= s.goal, title: range == .year ? L10n.pick("Nejlepší měsíc", "Best month") : L10n.pick("Nejvíc kroků", "Most steps"),
                         note: name(best.date), value: Fmt.int(top), unit: range == .year ? L10n.pick("za den", "a day") : L10n.tr("kroků"))
            }
            .padding(.top, 22)
        }
    }

    private func ofCount(_ n: Int) -> String {
        if range == .year { return n == 1 ? L10n.pick("z 1 měsíce", "of 1 month") : String(format: L10n.pick("z %@ měsíců", "of %@ months"), String(n)) }
        return n == 1 ? L10n.pick("z 1 dne", "of 1 day") : String(format: L10n.pick("z %@ dní", "of %@ days"), String(n))
    }

    private func name(_ date: String) -> String {
        range == .year ? Self.month(date, "LLL yyyy") : Fmt.weekdayDayMonthShort(date)
    }

    private static func month(_ date: String, _ format: String) -> String {
        guard let day = ISODay.date(date) else { return date }
        return Fmt.capitalized(DateFormatters.make(format, locale: L10n.locale, timeZone: TimeZone(identifier: "UTC")!).string(from: day))
    }

    @ViewBuilder private func chart(_ s: StepsSummary, _ bars: [StepsSummary.Bar]) -> some View {
        if range == .year, year == nil {
            Group {
                if yearFailed {
                    VStack(spacing: 8) {
                        Text(verbatim: L10n.pick("Rok se nepodařilo načíst.", "The year did not load.")).font(Typo.body).foregroundStyle(Palette.secondary)
                        Button(action: retry) { Text("Zkusit znovu").font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(minHeight: 44) }
                    }
                } else { ProgressView() }
            }
            .frame(maxWidth: .infinity).frame(height: 224)
        } else {
            let labelled: Set<Int> = range == .week ? Set(0..<7) : range == .month ? [0, 10, 20, 29] : [0, 3, 6, 9, 11]
            let items = bars.enumerated().map { i, bar in
                StepsBars.Item(value: bar.value, strong: (bar.value ?? 0) >= s.goal, label: labelled.contains(i) ? tick(bar.date) : nil,
                               spoken: bar.value.map { name(bar.date) + ", " + String(format: L10n.pick("%@ kroků", "%@ steps"), Fmt.int($0)) })
            }
            StepsBars(items: items, barWidth: range == .week ? 18 : range == .month ? 7 : 14, height: 196, goal: s.goal, edges: range != .week, picked: $picked)
                .id(range)
        }
    }

    private func tick(_ date: String) -> String {
        switch range {
        case .week: return Fmt.weekdayBrief(date)
        case .month: return Fmt.dayMonthShort(date)
        default: return Self.month(date, "LLL")
        }
    }

    // MARK: Under it, the same in every range

    @ViewBuilder private func more(_ s: StepsSummary, active: TodaySnapshot.Steps.ActiveMinutes?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let sentence = sentence(s) {
                StepsCoachWords(text: sentence, key: key(s)).padding(.vertical, 18)
            }
            if let energy = model.training?.activeCalories?.today {
                OpenedLine()
                RouteLink(route: .activeEnergy, part: true) {
                    HStack(spacing: 10) {
                        Text("Aktivní energie").scaledFont(16).foregroundStyle(Palette.ink)
                        Spacer(minLength: 12)
                        Text(verbatim: Fmt.int(energy) + " kcal").scaledFont(15, weight: .medium).foregroundStyle(Palette.ink)
                        RowChevron()
                    }
                    .frame(minHeight: 60)
                    .contentShape(Rectangle())
                }
            }
            if let active {
                OpenedLine()
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Aktivní minuty").scaledFont(16).foregroundStyle(Palette.ink)
                        Text(verbatim: Fmt.int(active.week) + " min " + L10n.f("tento týden, cíl %@", Fmt.int(active.target ?? 150)))
                            .scaledFont(14).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 12)
                    Text(verbatim: Fmt.int(active.today) + " min").scaledFont(15, weight: .medium).foregroundStyle(Palette.ink)
                }
                .padding(.vertical, 12)
                .accessibilityElement(children: .combine)
                Text("Minuta v intenzivní nebo maximální zóně se počítá dvakrát, jak to doporučuje WHO.")
                    .scaledFont(13).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 4)
    }

    /// Said only from what is known: most of the day's steps from its workouts
    /// on foot, else the usual total by this hour.
    private func sentence(_ s: StepsSummary) -> String? {
        let onFoot = s.walks.compactMap(\.steps).reduce(0, +)
        if onFoot > s.total / 2 { return L10n.pick("Většinu kroků máš z tréninku.", "Most of your steps came from your workout.") }
        return s.usualNow.map { L10n.f("Obvykle %@ kroků touhle dobou.", Fmt.int($0)) }
    }

    private func key(_ s: StepsSummary) -> String {
        s.toGo.map { String(format: L10n.pick("Zbývá %@.", "%@ to go."), Fmt.int($0)) } ?? L10n.pick("Cíl je splněný.", "You reached your goal.")
    }
}

/// The coach's two lights with a sentence and its key words in green italic.
private struct StepsCoachWords: View {
    let text: String
    let key: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                TwoLights(size: 24)
                Text(verbatim: "Aurin").scaledFont(14, weight: .semibold).foregroundStyle(Palette.ink)
            }
            Text(verbatim: text).font(Typo.coach()).foregroundStyle(Palette.ink)
            Text(verbatim: key).font(Typo.sentenceItalic()).foregroundStyle(Palette.green)
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

/// A swatch, a name with a note, and a number with its unit.
private struct StepsRow: View {
    let strong: Bool
    let title: String
    var note: String? = nil
    let value: String
    var unit: String? = nil
    var opens = false

    var body: some View {
        HStack(spacing: 12) {
            Capsule().fill(strong ? Palette.Data.good : Palette.Data.good.opacity(0.36)).frame(width: 10, height: 26)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                if let note { Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 1) {
                Text(verbatim: value).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                if let unit { Text(verbatim: unit).scaledFont(14).foregroundStyle(Palette.muted) }
            }
            if opens { RowChevron() }
        }
        .padding(.vertical, 9)
        .frame(minHeight: 62)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Four lanes of a running track; one lap is the goal and the green runs from the finish line.
struct StepsTrack: View {
    let fraction: Double
    let value: Double
    let goal: Double
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openedPageMoves) private var moves
    @State private var run: Double = 0

    private static let box = CGSize(width: 292, height: 202)
    private var still: Bool { !moves || reduceMotion || LowPower.shared.on }

    var body: some View {
        GeometryReader { geo in
            let unit = geo.size.width / Self.box.width
            ZStack {
                ForEach(0..<4, id: \.self) { i in
                    let lane = Lane(radius: 93 - CGFloat(i) * 10)
                    lane.stroke(Palette.ink.opacity(0.11), lineWidth: 8.6 * unit)
                    lane.trim(from: 0, to: still ? fraction : run).stroke(Palette.Data.good, lineWidth: 8.6 * unit)
                }
                finish(unit)
                VStack(spacing: 0) {
                    Text(verbatim: Fmt.int(value)).font(Typo.number(78)).kerning(-2.3).foregroundStyle(Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.5)
                        .padding(.vertical, Typo.numberTrim(78))
                    Text(verbatim: L10n.f("z %@", Fmt.int(goal))).font(Typo.heading(26)).foregroundStyle(Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.6)
                }
                .dynamicTypeSize(...DynamicTypeSize.denseCap)
                .frame(width: 180 * unit)
            }
        }
        .aspectRatio(Self.box.width / Self.box.height, contentMode: .fit)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: String(format: L10n.pick("%@ kroků z cíle %@", "%@ of %@ steps"), Fmt.int(value), Fmt.int(goal))))
        .onAppear {
            guard !still else { run = fraction; return }
            withAnimation(.timingCurve(0.2, 0.6, 0.3, 1, duration: 0.9)) { run = fraction }
        }
        .onChange(of: fraction) { _, new in
            if still { run = new } else { withAnimation(.easeOut(duration: 0.4)) { run = new } }
        }
    }

    private func finish(_ unit: CGFloat) -> some View {
        Canvas { context, _ in
            context.scaleBy(x: unit, y: unit)
            context.translateBy(x: -14, y: -14)
            context.fill(Path(CGRect(x: 194, y: 17, width: 8, height: 40)), with: .color(Color(light: 0xFFFEFA, dark: 0x20231F)))
            for i in 0..<10 {
                context.fill(Path(CGRect(x: 194 + CGFloat(i % 2) * 4, y: 17 + CGFloat(i) * 4, width: 4, height: 4)), with: .color(Palette.ink))
            }
        }
    }

    private struct Lane: Shape {
        let radius: CGFloat

        func path(in rect: CGRect) -> Path {
            var p = Path()
            p.move(to: CGPoint(x: 198, y: 115 - radius))
            p.addLine(to: CGPoint(x: 114, y: 115 - radius))
            p.addArc(center: CGPoint(x: 114, y: 115), radius: radius, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: true)
            p.addLine(to: CGPoint(x: 206, y: 115 + radius))
            p.addArc(center: CGPoint(x: 206, y: 115), radius: radius, startAngle: .degrees(90), endAngle: .degrees(-90), clockwise: true)
            p.addLine(to: CGPoint(x: 198, y: 115 - radius))
            let unit = rect.width / StepsTrack.box.width
            return p.applying(CGAffineTransform(translationX: -14, y: -14).concatenating(CGAffineTransform(scaleX: unit, y: unit)))
        }
    }
}

/// Thin round bars; the ones that matter in full colour, an empty place as a short dash.
struct StepsBars: View {
    struct Item {
        let value: Double?
        let strong: Bool
        var label: String? = nil
        /// What VoiceOver says for the bar; nil when the chart speaks as one.
        var spoken: String? = nil
    }

    let items: [Item]
    let barWidth: CGFloat
    let height: CGFloat
    var goal: Double? = nil
    /// The first and the last label keep inside the chart.
    var edges = false
    var picked: Binding<Int?>? = nil

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openedPageMoves) private var moves
    @State private var grown = false

    private var still: Bool { !moves || reduceMotion || LowPower.shared.on }

    var body: some View {
        let top = max(goal ?? 0, items.compactMap(\.value).max() ?? 0, 1) * 1.02
        VStack(spacing: 6) {
            HStack(alignment: .bottom, spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.offset) { i, item in
                    let dim = picked?.wrappedValue.map { $0 != i } ?? false
                    bar(item, top: top)
                        .scaleEffect(y: still || grown ? 1 : 0, anchor: .bottom)
                        .animation(still ? nil : .timingCurve(0.2, 0.8, 0.3, 1, duration: 0.5).delay(Double(i) * 0.012), value: grown)
                        .opacity(dim ? 0.35 : 1)
                        .frame(maxWidth: .infinity)
                        .frame(height: height, alignment: .bottom)
                        .accessibilityElement()
                        .accessibilityLabel(Text(verbatim: item.spoken ?? ""))
                        .accessibilityHidden(item.spoken == nil)
                }
            }
            .background(alignment: .bottom) {
                if let goal {
                    Line().stroke(Palette.ink.opacity(0.45), style: StrokeStyle(lineWidth: 1.2, lineCap: .round, dash: [2, 5]))
                        .frame(height: 1.2)
                        .padding(.bottom, height * goal / top)
                }
            }
            .contentShape(Rectangle())
            .overlay { if let picked { touch(picked) } }
            labels
        }
        .onAppear { grown = true }
    }

    @ViewBuilder private func bar(_ item: Item, top: Double) -> some View {
        if let value = item.value {
            Capsule().fill(item.strong ? Palette.Data.good : Palette.Data.good.opacity(0.36))
                .frame(width: barWidth, height: max(barWidth, height * value / top))
        } else {
            Capsule().fill(Palette.ink.opacity(0.11)).frame(width: barWidth, height: 4)
        }
    }

    private func touch(_ picked: Binding<Int?>) -> some View {
        GeometryReader { geo in
            Color.clear.contentShape(Rectangle())
                .onTapGesture { place in
                    let i = min(max(Int(place.x / geo.size.width * CGFloat(items.count)), 0), items.count - 1)
                    withMotion(.easeOut(duration: 0.2)) { picked.wrappedValue = picked.wrappedValue == i || items[i].value == nil ? nil : i }
                }
        }
        .accessibilityHidden(true)
    }

    private var labels: some View {
        GeometryReader { geo in
            let step = geo.size.width / CGFloat(max(items.count, 1))
            ForEach(Array(items.enumerated()), id: \.offset) { i, item in
                if let label = item.label {
                    // "6:00 AM" is wider than its place at the edge and ran out of the card.
                    let first = i == 0 && (edges || picked == nil), last = (edges || picked == nil) && i == items.count - 1
                    Text(verbatim: label).scaledFont(13, cap: .denseCap).foregroundStyle(Palette.muted)
                        .fixedSize()
                        .frame(width: geo.size.width, alignment: first ? .leading : last ? .trailing : .center)
                        .offset(x: first || last ? 0 : (CGFloat(i) + 0.5) * step - geo.size.width / 2)
                }
            }
        }
        .frame(height: 20)
        .accessibilityHidden(true)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { p in
                p.move(to: CGPoint(x: 0, y: rect.midY))
                p.addLine(to: CGPoint(x: rect.width, y: rect.midY))
            }
        }
    }
}
