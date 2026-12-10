import SwiftUI

/// Your training grid (year grid, approved 2026-11-30, board 4): the month in
/// small squares, one square a day in the colour of the sport with the most
/// time, grey without a workout; Month / Year switch, a filter by sport. No
/// streaks: only numbers that cannot be lost (active days, weeks with
/// training, days per sport).
enum YearGrid {
    static let sports = ["ride", "run", "swim", "gym", "other"]

    /// The sport a day is drawn in: the most minutes among the chosen sports (all when none).
    static func lead(_ day: TrainingYear.Day?, filter: Set<String>) -> String? {
        guard let day else { return nil }
        let shown = day.sports.filter { filter.isEmpty || filter.contains($0.key) }
        return sports.filter { shown[$0] != nil }.max { (shown[$0] ?? 0) < (shown[$1] ?? 0) }
    }

    /// The days in [from, to] with one of the chosen sports.
    static func active(_ days: [TrainingYear.Day], from: String, to: String, filter: Set<String>) -> [TrainingYear.Day] {
        days.filter { $0.date >= from && $0.date <= to && lead($0, filter: filter) != nil }
    }

    /// Days per sport (a day with two sports counts for both).
    static func perSport(_ days: [TrainingYear.Day]) -> [String: Int] {
        days.reduce(into: [:]) { out, day in for sport in day.sports.keys { out[sport, default: 0] += 1 } }
    }

    /// Weeks (Monday to Sunday) with at least one active day.
    static func weeks(_ days: [TrainingYear.Day]) -> Int {
        Set(days.map { ISODay.shift($0.date, -ISODay.weekdayIndex($0.date)) }).count
    }

    /// Days with more than one of the chosen sports.
    static func several(_ days: [TrainingYear.Day], filter: Set<String>) -> Int {
        days.filter { $0.sports.keys.filter { filter.isEmpty || filter.contains($0) }.count > 1 }.count
    }

    static func name(_ sport: String) -> String {
        L10n.tr(["ride": "Kolo", "run": "Běh", "swim": "Plavání", "gym": "Posilovna"][sport] ?? "Ostatní")
    }

    /// VoiceOver for a month: "October, 20 active days: run 9, ride 6, gym 5" or "March, no workouts".
    static func spoken(month: String, days: [TrainingYear.Day]) -> String {
        let title = monthName(month, format: "LLLL")
        guard !days.isEmpty else { return L10n.f("%@, bez tréninku", title) }
        let counts = perSport(days).sorted { $0.value > $1.value || ($0.value == $1.value && sports.firstIndex(of: $0.key) ?? 9 < sports.firstIndex(of: $1.key) ?? 9) }
        return title + ", " + L10n.plural("%lld aktivních dní", days.count) + ": "
            + counts.map { name(for: $0.key) + " " + String($0.value) }.joined(separator: ", ")
    }

    private static func name(for sport: String) -> String { name(sport).lowercased() }

    static func monthName(_ month: String, format: String) -> String {
        guard let date = ISODay.date(month) else { return month }
        let f = DateFormatter()
        f.locale = Fmt.locale
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = format
        return Fmt.capitalized(f.string(from: date))
    }
}

struct TrainingGridView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityDifferentiateWithoutColor) private var noColour
    let today: String
    /// The month the calendar showed ("‹ November" goes back to it).
    let from: String
    let back: () -> Void
    let open: (String) -> Void

    @State private var month: String
    @State private var yearMode = false
    @State private var filter: Set<String> = []
    @State private var years: [Int: TrainingYear] = [:]
    @State private var picked: String?
    @State private var failed = false

    init(today: String, from: String, back: @escaping () -> Void, open: @escaping (String) -> Void) {
        self.today = today
        self.from = from
        self.back = back
        self.open = open
        _month = State(initialValue: ISODay.monthStart(min(from, today)))
    }

    private var year: Int { Int(month.prefix(4)) ?? 2026 }
    private var thisYear: Int { Int(today.prefix(4)) ?? 2026 }
    private var data: TrainingYear? { years[year] }
    private var days: [TrainingYear.Day] { data?.days ?? [] }
    private var byDate: [String: TrainingYear.Day] { Dictionary(days.map { ($0.date, $0) }, uniquingKeysWith: { a, _ in a }) }
    /// The first month that can be shown: January of last year.
    private var firstMonth: String { String(thisYear - 1) + "-01-01" }
    private var range: (String, String) {
        yearMode ? (String(year) + "-01-01", min(String(year) + "-12-31", today)) : (month, min(ISODay.monthEnd(month), today))
    }
    private var shown: [TrainingYear.Day] { YearGrid.active(days, from: range.0, to: range.1, filter: filter) }

    var body: some View {
        SheetFrame(title: yearMode ? String(year) : ISODay.monthTitle(month), fitted: false) {
            ChromeButton(systemImage: "chevron.left", label: yearMode ? "Předchozí rok" : "Předchozí měsíc", enabled: canMove(-1)) { move(-1) }
            ChromeButton(systemImage: "chevron.right", label: yearMode ? "Další rok" : "Další měsíc", enabled: canMove(1)) { move(1) }
        } content: {
            VStack(alignment: .leading, spacing: 16) {
                Button(action: back) {
                    Label(YearGrid.monthName(from, format: "LLLL"), systemImage: "chevron.left")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(minHeight: 44)
                }
                .buttonStyle(.plain)
                switcher
                if data == nil {
                    if failed {
                        Text(L10n.tr("Mřížku se nepodařilo načíst.")).font(Typo.small).foregroundStyle(Palette.muted)
                    } else {
                        ProgressView().frame(maxWidth: .infinity, minHeight: 120)
                    }
                } else {
                    total
                    chips
                    if yearMode { yearCard } else { monthCard }
                    sportRows
                    let several = YearGrid.several(shown, filter: filter)
                    if several > 0 {
                        Text(L10n.f("Dny s víc sporty (%@) se do součtu počítají jednou.", String(several)))
                            .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .background { Palette.background.ignoresSafeArea() }
        .task(id: year) { await load() }
    }

    private func load() async {
        guard years[year] == nil else { return }
        failed = false
        if model.demo { years[year] = TrainingYear(year: year, drawFrom: String(year) + "-01-01", days: []); return }
        do { years[year] = try await model.api.trainingYear(year) } catch { failed = true }
    }

    private func canMove(_ by: Int) -> Bool {
        if yearMode { return by < 0 ? year > thisYear - 1 : year < thisYear }
        let next = ISODay.addMonths(month, by)
        return next >= firstMonth && next <= ISODay.monthStart(today)
    }

    private func move(_ by: Int) {
        guard canMove(by) else { return }
        picked = nil
        withMotion(.snappy(duration: 0.25)) {
            month = yearMode ? min(String(year + by) + month.dropFirst(4), ISODay.monthStart(today)) : ISODay.addMonths(month, by)
        }
    }

    // MARK: Parts

    private var switcher: some View {
        HStack(spacing: 2) {
            ForEach([false, true], id: \.self) { isYear in
                let on = isYear == yearMode
                Button { withMotion(.snappy(duration: 0.25)) { yearMode = isYear; picked = nil } } label: {
                    Text(L10n.tr(isYear ? "Rok" : "Měsíc"))
                        .scaledFont(14, weight: on ? .semibold : .regular, cap: .denseCap)
                        .foregroundStyle(on ? Palette.ink : Palette.muted)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background(on ? Palette.card : .clear, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Palette.track, in: Capsule())
    }

    private var total: some View {
        let words = L10n.plural("%lld aktivních dní", shown.count)
        let unit = words.split(separator: " ", maxSplits: 1).last.map(String.init) ?? ""
        return HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(verbatim: String(shown.count)).font(Typo.heading(48, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
            Text(verbatim: unit).font(.body).foregroundStyle(Palette.muted)
        }
        .accessibilityElement(children: .combine)
    }

    /// All, then each sport that has a day this year; with Differentiate Without
    /// Colour on, one sport at a time.
    private var chips: some View {
        let present = YearGrid.sports.filter { s in s != "other" || days.contains { $0.sports[s] != nil } }
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip(L10n.tr("Vše"), on: filter.isEmpty, colour: nil) { filter = [] }
                ForEach(present, id: \.self) { sport in
                    chip(YearGrid.name(sport), on: filter.contains(sport), colour: Palette.Sport.color(sport)) { toggle(sport) }
                }
            }
        }
        .scrollClipDisabled()
    }

    private func toggle(_ sport: String) {
        picked = nil
        if noColour || filter.isEmpty { filter = [sport]; return }
        if filter.contains(sport) {
            if filter.count > 1 { filter.remove(sport) }
        } else {
            filter.insert(sport)
        }
    }

    private func chip(_ title: String, on: Bool, colour: Color?, tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            HStack(spacing: 6) {
                if let colour { Circle().fill(colour).frame(width: 8, height: 8) }
                Text(verbatim: title).font(Typo.bodyStrong).foregroundStyle(on ? Palette.background : Palette.ink)
            }
            .padding(.horizontal, 14).frame(minHeight: 44)
            .background(on ? Palette.ink : Palette.card, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var monthCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            MonthBlock(month: month, today: today, drawFrom: data?.drawFrom ?? month, byDate: byDate, filter: filter, picked: picked,
                       pick: { picked = $0 })
            if let picked {
                Button { open(picked) } label: {
                    HStack {
                        Text(verbatim: pickedLine(picked)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Spacer()
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                    }
                    .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            Text(L10n.tr("Každý den má barvu sportu, kterému jsi dal nejvíc času. Šedá je den bez tréninku. Chůze se nepočítá."))
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    /// "Mon 30 Nov, Gym 1 h" or "Sun 29 Nov, no workout".
    private func pickedLine(_ day: String) -> String {
        let date = YearGrid.monthName(day, format: L10n.isEnglish ? "EEE d MMM" : "EEE d. M.")
        guard let d = byDate[day], let sport = YearGrid.lead(d, filter: filter) else { return date + ", " + L10n.tr("bez tréninku") }
        return date + ", " + YearGrid.name(sport) + " " + Fmt.duration(Int((d.sports[sport] ?? 0).rounded()))
    }

    private var yearCard: some View {
        let first = ISODay.monthStart(data?.drawFrom ?? String(year) + "-01-01")
        let months = (0..<12).map { ISODay.addMonths(String(year) + "-01-01", $0) }.filter { $0 <= today }
        return VStack(alignment: .leading, spacing: 12) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: 3), alignment: .leading, spacing: 16) {
                ForEach(months, id: \.self) { m in
                    if m < first {
                        Color.clear.frame(height: 1).accessibilityHidden(true)
                    } else {
                        Button { withMotion(.snappy(duration: 0.25)) { month = m; yearMode = false } } label: {
                            MonthBlock(month: m, today: today, drawFrom: first, byDate: byDate, filter: filter, picked: nil, pick: nil)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            Text(L10n.tr("Každý den má barvu sportu, kterému jsi dal nejvíc času. Šedá je den bez tréninku. Chůze se nepočítá."))
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    /// Days per sport, and in the year the weeks with training.
    private var sportRows: some View {
        let counts = YearGrid.perSport(shown)
        let list = YearGrid.sports.filter { (filter.isEmpty || filter.contains($0)) && ($0 != "other" || counts[$0] != nil) }
        return VStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.element) { index, sport in
                if index > 0 { Divider().padding(.leading, 16) }
                row(dot: Palette.Sport.color(sport), title: YearGrid.name(sport), count: counts[sport])
            }
            if yearMode {
                Divider().padding(.leading, 16)
                row(dot: nil, title: L10n.tr("Týdny s tréninkem"), count: YearGrid.weeks(shown), plain: true)
            }
        }
        .cardSurface(cornerRadius: 22)
    }

    private func row(dot: Color?, title: String, count: Int?, plain: Bool = false) -> some View {
        HStack(spacing: 10) {
            if let dot { RoundedRectangle(cornerRadius: 2).fill(dot).frame(width: 10, height: 10) }
            Text(verbatim: title).font(.body).foregroundStyle(Palette.ink)
            Spacer()
            if let count, count > 0 {
                if plain {
                    Text(verbatim: String(count)).font(Typo.heading(24, relativeTo: .title3)).foregroundStyle(Palette.ink)
                } else {
                    let words = L10n.plural("%lld dní", count)
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(verbatim: String(count)).font(Typo.heading(24, relativeTo: .title3)).foregroundStyle(Palette.ink)
                        Text(verbatim: words.split(separator: " ", maxSplits: 1).last.map(String.init) ?? "").font(Typo.small).foregroundStyle(Palette.muted)
                    }
                }
            } else {
                Text(verbatim: "–").foregroundStyle(Palette.muted)
            }
        }
        .padding(.horizontal, 16).frame(minHeight: 52)
        .accessibilityElement(children: .combine)
    }
}

/// One month in small squares, Monday first: the sport's colour on an active
/// day, grey without a workout, nothing ahead of today or before drawFrom.
/// With pick, a tap or a drag over the block picks a day.
struct MonthBlock: View {
    let month: String
    let today: String
    let drawFrom: String
    let byDate: [String: TrainingYear.Day]
    let filter: Set<String>
    let picked: String?
    let pick: ((String) -> Void)?

    private let size: CGFloat = 11
    private let gap: CGFloat = 3

    private var weeks: [[String?]] { ISODay.monthGrid(month) }
    private var active: [TrainingYear.Day] {
        YearGrid.active(Array(byDate.values), from: month, to: min(ISODay.monthEnd(month), today), filter: filter)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(verbatim: YearGrid.monthName(month, format: "LLL").uppercased())
                    .font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.muted)
                Spacer(minLength: 4)
                Text(verbatim: active.isEmpty ? "–" : String(active.count)).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .frame(width: 7 * size + 6 * gap)
            VStack(alignment: .leading, spacing: gap) {
                ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
                    HStack(spacing: gap) {
                        ForEach(Array(week.enumerated()), id: \.offset) { _, day in square(day) }
                    }
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { value in
                guard let pick, let day = day(at: value.location) else { return }
                if day != picked { pick(day) }
            }, including: pick == nil ? .subviews : .all)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(YearGrid.spoken(month: month, days: active))
        .accessibilityAdjustableAction { direction in
            guard let pick else { return }
            let days = ISODay.range(max(month, drawFrom), min(ISODay.monthEnd(month), today))
            guard !days.isEmpty else { return }
            let i = picked.flatMap { days.firstIndex(of: $0) } ?? -1
            pick(days[max(0, min(days.count - 1, direction == .increment ? i + 1 : i - 1))])
        }
        .accessibilityValue(picked.map { ISODay.day($0) } ?? "")
    }

    @ViewBuilder
    private func square(_ day: String?) -> some View {
        let shape = RoundedRectangle(cornerRadius: 2.5, style: .continuous)
        if let day, day <= today, day >= drawFrom {
            let sport = YearGrid.lead(byDate[day], filter: filter)
            shape.fill(sport.map { Palette.Sport.color($0) } ?? Palette.track)
                .frame(width: size, height: size)
                .overlay { if day == picked { shape.stroke(Palette.ink, lineWidth: 1.5).padding(-2) } }
        } else {
            Color.clear.frame(width: size, height: size)
        }
    }

    /// The day under a point of the squares.
    private func day(at point: CGPoint) -> String? {
        let col = Int(point.x / (size + gap)), row = Int(point.y / (size + gap))
        guard (0..<7).contains(col), weeks.indices.contains(row), let day = weeks[row][col], day <= today, day >= drawFrom else { return nil }
        return day
    }
}
