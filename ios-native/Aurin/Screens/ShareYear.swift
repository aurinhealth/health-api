import SwiftUI

// MARK: - Rok

/// The year of the training grid as a share image: the days drawn in their
/// sport's colour, the active days as one number. Nothing about health.
struct ShareYear: Equatable {
    /// Upravit switches the sports on and off by these rows.
    static let keys = ["ride": "Kolo", "run": "Běh", "swim": "Plavání", "gym": "Posilovna", "other": "Ostatní"]
    static let rows = YearGrid.sports.compactMap { ShareYear.keys[$0] }

    var year: Int
    var today: String
    var drawFrom: String
    var days: [TrainingYear.Day]

    /// The sports with a day this year, in the sports' order.
    var sports: [String] { YearGrid.sports.filter { sport in days.contains { $0.sports[sport] != nil } } }

    /// The sports switched on in Upravit; empty (all) when every one or none is on.
    func filter(_ options: ShareOptions) -> Set<String> {
        let on = sports.filter { options.shows(Self.keys[$0] ?? $0) }
        return on.count == sports.count ? [] : Set(on)
    }

    /// Upravit starts with the sports the grid showed.
    static func hidden(showing filter: Set<String>) -> [String] {
        filter.isEmpty ? [] : YearGrid.sports.filter { !filter.contains($0) }.compactMap { keys[$0] }
    }

    var last: String { min(String(year) + "-12-31", today) }
    var months: [String] { (0..<12).map { ISODay.addMonths(String(year) + "-01-01", $0) } }

    static let sample: ShareYear = {
        let order = ["ride", "gym", "run", "ride", "swim", "gym", "ride"]
        var days: [TrainingYear.Day] = []
        var date = "2026-01-01"
        var i = 0
        while date <= "2026-11-30" {
            if i % 7 != 2, i % 7 != 5, !date.hasPrefix("2026-03") {
                var sports = [order[i % 7]: 45 + Double(i % 4) * 15]
                if i % 11 == 0 { sports["run"] = 30 }
                days.append(TrainingYear.Day(date: date, sports: sports))
            }
            date = ISODay.shift(date, 1)
            i += 1
        }
        return ShareYear(year: 2026, today: "2026-11-30", drawFrom: "2026-01-01", days: days)
    }()
}

struct ShareYearCard: View {
    let year: ShareYear
    let options: ShareOptions
    let s: ShareStyle

    private var filter: Set<String> { year.filter(options) }
    private var active: [TrainingYear.Day] {
        YearGrid.active(year.days, from: String(year.year) + "-01-01", to: year.last, filter: filter)
    }
    /// The sports on the image: the chosen ones, else every one with a day.
    private var shown: [String] { filter.isEmpty ? year.sports : YearGrid.sports.filter { filter.contains($0) } }

    var body: some View {
        let active = active
        VStack(alignment: .leading, spacing: 0) {
            s.brand("")
            header(active.count)
                .shareBlock(ShareBlock.top, s)
                .padding(.horizontal, s.u * 7)
                .padding(.top, s.u * 8)
            if options.variant == 1 {
                sports(active).padding(.top, s.u * 8)
            } else {
                months(active).padding(.top, s.u * 8)
            }
            Spacer(minLength: 0)
        }
        // The bottom 12 % stays free: Instagram puts its reply line there.
        .padding(.bottom, s.u * 177.8 * 0.12)
    }

    private func header(_ count: Int) -> some View {
        let words = L10n.plural("%lld aktivních dní", count)
        let unit = words.split(separator: " ", maxSplits: 1).last.map(String.init) ?? ""
        return VStack(alignment: .leading, spacing: s.u * 1) {
            Text(verbatim: L10n.f("Tvůj rok %@", String(year.year)).uppercased())
                .font(s.sans(3.4, .semibold)).kerning(s.u * 0.4).foregroundStyle(s.t.muted)
            HStack(alignment: .firstTextBaseline, spacing: s.u * 2.5) {
                Text(verbatim: String(count)).font(s.serif(24)).foregroundStyle(s.t.ink)
                Text(verbatim: unit).font(s.sans(4.2)).foregroundStyle(s.t.secondary)
            }
        }
    }

    private func colour(_ sport: String) -> Color { Palette.Sport.color(sport).resolved(dark: options.dark) }

    // Měsíce: twelve months in small squares, four in a row.

    private func months(_ active: [TrainingYear.Day]) -> some View {
        let byDate = Dictionary(year.days.map { ($0.date, $0) }, uniquingKeysWith: { a, _ in a })
        let rows = stride(from: 0, to: 12, by: 4).map { Array(year.months[$0..<$0 + 4]) }
        let counts = YearGrid.perSport(active)
        let several = YearGrid.several(active, filter: filter)
        return VStack(alignment: .leading, spacing: s.u * 4) {
            ForEach(rows, id: \.self) { row in
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(row.enumerated()), id: \.element) { i, m in
                        if i > 0 { Spacer(minLength: 0) }
                        month(m, byDate: byDate)
                    }
                }
            }
            VStack(alignment: .leading, spacing: s.u * 1.6) {
                let lines = stride(from: 0, to: shown.count, by: 2).map { Array(shown[$0..<min($0 + 2, shown.count)]) }
                ForEach(lines, id: \.self) { line in
                    HStack(spacing: s.u * 4) {
                        ForEach(line, id: \.self) { sport in
                            HStack(spacing: s.u * 1.4) {
                                RoundedRectangle(cornerRadius: s.u * 0.5).fill(colour(sport)).frame(width: s.u * 2.4, height: s.u * 2.4)
                                Text(verbatim: YearGrid.name(sport) + " " + L10n.plural("%lld dní", counts[sport] ?? 0))
                                    .font(s.sans(3.3)).foregroundStyle(s.t.ink).lineLimit(1).minimumScaleFactor(0.7)
                            }
                        }
                    }
                }
                if several > 0 {
                    Text(L10n.tr("Dny s víc sporty se počítají jednou.")).font(s.sans(3)).foregroundStyle(s.t.muted).lineLimit(1)
                }
            }
            .shareBlock(ShareBlock.bottom, s)
            .padding(.top, s.u * 1)
        }
        .padding(.horizontal, s.u * 7)
    }

    private func month(_ m: String, byDate: [String: TrainingYear.Day]) -> some View {
        let size = s.u * 2.2, gap = s.u * 0.45
        let first = ISODay.monthStart(year.drawFrom)
        let drawn = m >= first && m <= year.today
        let count = YearGrid.active(year.days, from: m, to: min(ISODay.monthEnd(m), year.today), filter: filter).count
        return VStack(alignment: .leading, spacing: s.u * 1.2) {
            if drawn {
                HStack(spacing: 0) {
                    Text(verbatim: YearGrid.monthName(m, format: "LLL").uppercased()).font(s.sans(2.7, .semibold)).foregroundStyle(s.t.muted)
                    Spacer(minLength: 0)
                    Text(verbatim: count == 0 ? "–" : String(count)).font(s.sans(2.7)).foregroundStyle(s.t.muted)
                }
                VStack(alignment: .leading, spacing: gap) {
                    ForEach(Array(ISODay.monthGrid(m).enumerated()), id: \.offset) { _, week in
                        HStack(spacing: gap) {
                            ForEach(Array(week.enumerated()), id: \.offset) { _, day in
                                square(day, byDate: byDate).frame(width: size, height: size)
                            }
                        }
                    }
                }
            }
        }
        .frame(width: 7 * size + 6 * gap, alignment: .leading)
    }

    @ViewBuilder
    private func square(_ day: String?, byDate: [String: TrainingYear.Day]) -> some View {
        if let day, day <= year.today, day >= year.drawFrom {
            let sport = YearGrid.lead(byDate[day], filter: filter)
            RoundedRectangle(cornerRadius: s.u * 0.5, style: .continuous).fill(sport.map { colour($0) } ?? s.t.line(0.1))
        } else {
            Color.clear
        }
    }

    // Sporty: each sport with its days and a bar per month, then the weeks with training.

    private func sports(_ active: [TrainingYear.Day]) -> some View {
        let counts = YearGrid.perSport(active)
        let perMonth: [String: [Int]] = Dictionary(uniqueKeysWithValues: shown.map { sport in
            (sport, year.months.map { m in active.filter { $0.date.hasPrefix(String(m.prefix(7))) && $0.sports[sport] != nil }.count })
        })
        let most = max(1, perMonth.values.flatMap { $0 }.max() ?? 1)
        let first = ISODay.monthStart(year.drawFrom)
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(shown.enumerated()), id: \.element) { i, sport in
                // One line per sport, so all five and the weeks fit above Instagram's reply line.
                HStack(alignment: .center, spacing: s.u * 2) {
                    RoundedRectangle(cornerRadius: s.u * 0.5).fill(colour(sport)).frame(width: s.u * 2.4, height: s.u * 2.4)
                    Text(verbatim: YearGrid.name(sport)).font(s.sans(3.8)).foregroundStyle(s.t.ink)
                        .lineLimit(1).minimumScaleFactor(0.7).frame(width: s.u * 17, alignment: .leading)
                    HStack(alignment: .bottom, spacing: s.u * 0.6) {
                        ForEach(Array((perMonth[sport] ?? []).enumerated()), id: \.offset) { m, n in
                            RoundedRectangle(cornerRadius: s.u * 0.3)
                                .fill(n > 0 ? colour(sport) : s.t.line(0.1))
                                .frame(height: max(s.u * 0.5, s.u * 5 * CGFloat(n) / CGFloat(most)))
                                .opacity(year.months[m] < first || year.months[m] > year.today ? 0 : 1)
                        }
                    }
                    .frame(height: s.u * 5, alignment: .bottom)
                    HStack(alignment: .firstTextBaseline, spacing: s.u * 0.8) {
                        s.value(String(counts[sport] ?? 0), "", size: 7)
                        Text(verbatim: unit(counts[sport] ?? 0)).font(s.sans(3)).foregroundStyle(s.t.muted)
                    }
                    .lineLimit(1).fixedSize()
                }
                .padding(.vertical, s.u * 2.4)
                .overlay(alignment: .top) { s.divider(i) }
                .sharePiece(sport, s)
            }
            HStack(alignment: .firstTextBaseline) {
                Text(L10n.tr("Týdny s tréninkem")).font(s.sans(4.2)).foregroundStyle(s.t.ink)
                Spacer(minLength: 0)
                s.value(String(YearGrid.weeks(active)), "", size: 7)
            }
            .padding(.vertical, s.u * 2.4)
            .overlay(alignment: .top) { s.divider(1) }
            .sharePiece("weeks", s)
        }
        .padding(.horizontal, s.u * 7)
    }

    private func unit(_ count: Int) -> String {
        L10n.plural("%lld dní", count).split(separator: " ", maxSplits: 1).last.map(String.init) ?? ""
    }
}
