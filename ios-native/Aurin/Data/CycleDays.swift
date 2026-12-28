import Foundation

/// The cycle day by day, for the strip of the Cycle page and its widget: what
/// each day shows, the words above it and what comes next. The ovulation and
/// the next period are estimates (src/cycle-model.js); fertile days are not
/// shown, the app makes no statement about fertility (D-ZDRAVI-16).
struct CycleDays {
    enum Mark: Equatable { case flow, taken, unlogged, ovulation, expected, none }
    enum Part: Equatable { case flow, ovulation, expected, pack, pause, none }
    /// A day's place in the pill pack.
    enum Pill: Equatable { case number(Int), pause(Int) }

    /// Neighbouring days of the same part, the band under the strip.
    struct Run: Equatable, Identifiable {
        let part: Part
        let from: String
        var count: Int
        var id: String { from }
    }

    struct Ahead: Equatable {
        /// The break of the pill pack; false is the next period.
        let pause: Bool
        let start: String
        let from: String
        let to: String
        let inDays: Int
    }

    let state: CycleState
    let settings: CycleSettings?
    let logged: [String: CycleDay]

    init(state: CycleState, settings: CycleSettings?, months: [String: [CycleDay]]) {
        self.state = state
        self.settings = settings
        logged = Dictionary(months.values.flatMap { $0 }.map { ($0.date, $0) }, uniquingKeysWith: { $1 })
    }

    var today: String { state.date }

    func flow(_ date: String) -> Int {
        logged[date]?.flow ?? (date == today ? state.today?.flow ?? 0 : 0)
    }

    func symptoms(_ date: String) -> [String] {
        logged[date]?.symptoms ?? (date == today ? state.today?.symptoms ?? [] : [])
    }

    // MARK: The pill

    var activePills: Int { state.pill?.of ?? ["24+4": 24, "28": 28][settings?.pillPack ?? ""] ?? 21 }
    static let packDays = 28

    /// Packs of 28 days follow each other from the day the first one started.
    func pill(_ date: String) -> Pill? {
        guard let pill = state.pill else { return nil }
        let now = pill.pause ? activePills + (pill.pauseDay ?? 1) - 1 : (pill.number ?? 1) - 1
        if let start = settings?.packStart, date < start { return nil }
        let moved = now + CycleHealth.daysBetween(today, date)
        let index = ((moved % Self.packDays) + Self.packDays) % Self.packDays
        return index < activePills ? .number(index + 1) : .pause(index - activePills + 1)
    }

    func pillTaken(_ date: String) -> Bool {
        date == today ? state.pill?.taken != nil : logged[date]?.pill == "taken"
    }

    // MARK: A day

    func mark(_ date: String) -> Mark {
        if flow(date) > 0 { return .flow }
        if state.pill != nil {
            guard case .number = pill(date) else { return .none }
            if pillTaken(date) { return .taken }
            // Only a day that was loaded can be missing its pill.
            return date < today && logged[date] != nil ? .unlogged : .none
        }
        if nearOvulation(date) { return .ovulation }
        return isExpected(date) ? .expected : .none
    }

    func part(_ date: String) -> Part {
        if flow(date) > 0 { return .flow }
        switch pill(date) {
        case .number: return .pack
        case .pause: return .pause
        case nil: break
        }
        if nearOvulation(date) { return .ovulation }
        return isExpected(date) ? .expected : .none
    }

    /// The estimated day and one on each side, as the ovulation phase is counted.
    private func nearOvulation(_ date: String) -> Bool {
        guard !state.hormonal, let ovulation = state.ovulation else { return false }
        return abs(CycleHealth.daysBetween(ovulation, date)) <= 1
    }

    private func isExpected(_ date: String) -> Bool {
        guard !state.hormonal, let next = state.next, !next.late else { return false }
        return date >= next.from && date <= next.to && date > today
    }

    static func runs(_ dates: [String], _ part: (String) -> Part) -> [Run] {
        var out: [Run] = []
        for date in dates {
            let p = part(date)
            if out.last?.part == p { out[out.count - 1].count += 1 } else { out.append(Run(part: p, from: date, count: 1)) }
        }
        return out
    }

    // MARK: What comes next

    var ahead: Ahead? {
        if let pill = state.pill {
            guard activePills < Self.packDays else { return nil }
            let length = Self.packDays - activePills
            let inDays = pill.pause ? 0 : activePills - (pill.number ?? 1) + 1
            let from = pill.pause ? ISODay.shift(today, 1 - (pill.pauseDay ?? 1)) : ISODay.shift(today, inDays)
            return Ahead(pause: true, start: from, from: from, to: ISODay.shift(from, length - 1), inDays: inDays)
        }
        guard !state.hormonal, let next = state.next, !next.late else { return nil }
        return Ahead(pause: false, start: next.start, from: next.from, to: next.to, inDays: state.daysToNext ?? 0)
    }

    /// Whole weeks from Monday around what comes next, at least two of them.
    static func weeks(_ ahead: Ahead) -> [String] {
        let monday = { (d: String) in ISODay.shift(d, -ISODay.weekdayIndex(d)) }
        let last = ISODay.shift(monday(ahead.to), 6)
        var first = monday(ahead.from)
        if CycleHealth.daysBetween(first, last) < 13 { first = ISODay.shift(first, -7) }
        return ISODay.range(first, last)
    }

    /// The last period or bleeding with its first and last day; only the first
    /// day when the period is known from the settings and not logged.
    var lastPeriod: (from: String, to: String?)? {
        let bled = logged.values.filter { $0.flow > 0 && $0.date <= today }.map(\.date).max()
        guard let end = bled, end >= (state.lastStart ?? end) else {
            guard let known = state.lastStart else { return nil }
            return (from: known, to: nil)
        }
        // The first day as the server counts it: a day or two without bleeding do not end the period.
        // A period logged since the state was loaded is the last one.
        if let known = state.lastStart {
            let since = logged.values.filter { $0.flow > 0 && $0.date >= known && $0.date <= end }.map(\.date)
            return (from: CycleHealth.periodStarts([known] + since).last ?? known, to: end)
        }
        guard let start = CycleHealth.periodStarts(logged.values.filter { $0.flow > 0 && $0.date <= today }.map(\.date)).last else { return nil }
        // The run goes on into a month that isn't loaded: its length is not known.
        return (from: start, to: logged[ISODay.shift(start, -1)] == nil ? nil : end)
    }

    // MARK: Words

    /// The big words above the strip and the line under them.
    func words(_ date: String) -> (big: String, line: String) {
        if state.pill != nil { return pillWords(date) }
        if let cycleDay = state.cycleDay { return naturalWords(date, start: ISODay.shift(today, 1 - cycleDay)) }
        if let days = state.daysSinceBleeding, days + CycleHealth.daysBetween(today, date) >= 0, date <= today {
            let since = days + CycleHealth.daysBetween(today, date)
            if flow(date) > 0 { return (L10n.tr("Krvácení"), ShareText.short(date)) }
            return (String(since) + " " + L10n.plural("dní", since), L10n.tr("od krvácení"))
        }
        if flow(date) > 0 { return (L10n.tr("Krvácení"), ShareText.short(date)) }
        return (ShareText.short(date), date > today ? "" : L10n.tr("Zapiš krvácení"))
    }

    private func pillWords(_ date: String) -> (big: String, line: String) {
        switch pill(date) {
        case .number(let n)?:
            let line: String
            if pillTaken(date) {
                let time = date == today ? state.pill?.taken : nil
                line = time.flatMap { $0 == "taken" ? nil : L10n.f("Vzato %@", ClockText.format($0)) } ?? L10n.tr("Vzato")
            } else if date > today {
                line = L10n.pick("V plánu", "Planned")
            } else if date == today {
                line = L10n.pick("Dnes ještě ne", "Not taken yet")
            } else {
                line = logged[date] == nil ? "" : L10n.pick("Nezapsáno", "Not logged")
            }
            return (String(format: L10n.pick("Prášek %@", "Pill %@"), String(n)), line)
        case .pause(let day)?:
            return (L10n.pick("Pauza", "Break"), String(format: L10n.pick("%@. den z %@", "Day %@ of %@"), String(day), String(Self.packDays - activePills)))
        case nil:
            return (ShareText.short(date), flow(date) > 0 ? L10n.tr("Krvácení") : L10n.pick("Před tímto balením", "Before this pack"))
        }
    }

    private func naturalWords(_ date: String, start: String) -> (big: String, line: String) {
        let day = { (n: Int) in String(format: L10n.pick("%@. den", "Day %@"), String(n)) }
        let bleeding = flow(date) > 0
        if date < start {
            let line = bleeding ? L10n.tr("Menstruace") : L10n.pick("Předchozí cyklus", "Previous cycle")
            // A start counts only when the day before it is known to be without bleeding.
            let before = CycleHealth.periodStarts(logged.values.filter { $0.flow > 0 && $0.date <= date }.map(\.date)).last
                .flatMap { logged[ISODay.shift($0, -1)]?.flow == 0 ? $0 : nil }
            return (before.map { day(CycleHealth.daysBetween($0, date) + 1) } ?? ShareText.short(date), line)
        }
        let n = CycleHealth.daysBetween(start, date) + 1
        if bleeding { return (day(n), L10n.tr("Menstruace")) }
        if isExpected(date) { return (day(n), L10n.pick("Další menstruace, odhad", "Next period, estimate")) }
        if date > today, let next = state.next, date > next.to || next.late {
            return (ShareText.short(date), L10n.pick("Další cyklus, odhad", "Next cycle, estimate"))
        }
        if nearOvulation(date) { return (day(n), L10n.pick("Pravděpodobně ovulace", "Likely ovulation")) }
        // Perimenopause (no phases): the gaps differ too much for a number of days.
        if state.phase == nil, let next = state.next, !next.late {
            return (day(n), String(format: L10n.pick("Odhad začátku, %@", "Estimated start, %@"), ShareText.range(next.from, next.to)))
        }
        if date == today { return (day(n), state.nextText.map(Fmt.capitalized) ?? "") }
        guard let next = state.next, !next.late else { return (day(n), "") }
        let left = CycleHealth.daysBetween(date, next.start)
        return (day(n), left > 0 ? Fmt.capitalized(L10n.plural("menstruace asi za %lld dní", left)) : "")
    }

    /// What VoiceOver says about a day's mark.
    static func spoken(_ mark: Mark, hormonal: Bool) -> String {
        switch mark {
        case .flow: return L10n.tr(hormonal ? "Krvácení" : "Menstruace")
        case .taken: return L10n.pick("Prášek vzatý", "Pill taken")
        case .unlogged: return L10n.pick("Prášek nezapsaný", "Pill not logged")
        case .ovulation: return L10n.pick("Pravděpodobně ovulace", "Likely ovulation")
        case .expected: return L10n.pick("Další menstruace, odhad", "Next period, estimate")
        case .none: return L10n.tr("Bez záznamu")
        }
    }
}
