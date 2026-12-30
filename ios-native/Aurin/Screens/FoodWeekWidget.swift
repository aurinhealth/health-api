import SwiftUI

/// GET /app/api/food/week (src/app-food-week.js): Monday to Sunday, the day
/// targets added up (everyday intake plus what training adds) against what
/// was eaten.
struct FoodWeek: Decodable, Equatable {
    let start: String?
    let end: String?
    let today: String
    /// Nil until there is a calorie target (profile and weight).
    let target: Double?
    let base: Double?
    let exercise: Double?
    let eaten: Double
    /// The days up to today added up: where the bar should be by tonight.
    var byToday: Double? = nil
    var left: Double? = nil
    var over: Double? = nil
    /// What is left shared by today and the days ahead.
    var perDay: Double? = nil
    /// What today can still eat of that share; 0 once today is past it.
    var todayLeft: Double? = nil
    /// Days gone by with nothing logged: left out of what is left, not eaten back.
    var unlogged: Int? = nil
    /// A part of a day could not be read: its numbers change no target.
    var incomplete: Bool? = nil
    var days: [Day]? = nil

    /// One day of Food → Week (weekDay in src/app-food-week.js).
    struct Day: Decodable, Equatable {
        let date: String
        var target: Double? = nil
        /// Nil on a day ahead and on one gone by with nothing logged.
        var eaten: Double? = nil
        /// The least a day should have; the week never cuts under it.
        var minimum: Double? = nil
        var macros: Macros? = nil
        var water: Water? = nil
        var workouts: [Workout]? = nil

        struct Macros: Decodable, Equatable {
            let carbs: FoodSnapshot.Amount
            let protein: FoodSnapshot.Amount
            let fat: FoodSnapshot.Amount
        }

        struct Water: Decodable, Equatable {
            let ml: Double
            let target: Double
        }

        /// kcal: the part of what it burns that the day's target counts.
        struct Workout: Decodable, Equatable {
            /// "done" or "planned"
            let kind: String
            var type: String? = nil
            var name: String? = nil
            var minutes: Double? = nil
            var kcal: Double? = nil
        }
    }
}

extension APIClient {
    func foodWeek(date: String? = nil, cacheKey: String? = nil) async throws -> FoodWeek {
        try await get("/app/api/food/week" + (date.map { "?date=" + $0 } ?? ""), cacheKey: cacheKey)
    }
}

/// This week on Food (approved screen `week-card`): the verdict in words, what
/// is left a day, and seven bars, full for what was eaten and dashed for what is
/// still ahead. It opens the week, whose numbers it shows.
struct FoodWeekWidget: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dayPage) private var page
    @State private var week: FoodWeek?
    /// The week couldn't be loaded: said so with a retry, never a bare dash.
    @State private var failed = false
    /// The Monday of `week`: another week loading shows no stale numbers.
    @State private var loadedFor: String?
    /// "Try again" bumps it, so the retry runs in the card's own task.
    @State private var attempt = 0
    @AppStorage(WeekDayAnswers.key) private var answers = ""

    /// The week of the day on screen (Jídlo can show another day).
    private var date: String? { page.map(\.selectedDate) ?? model.selectedDate }
    private var monday: String { AppModel.monday(of: date ?? AppModel.localDate(Date())) }

    var body: some View {
        let week = loadedFor == monday ? self.week : nil
        VStack(alignment: .leading, spacing: 10) {
            if let week, let shown = shown(week) {
                RouteButton(route: .foodWeek, part: false) { FoodWeekCard(sum: FoodWeekSum(shown), title: title(week)) }
                    .buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Otevře týden po dnech"))
                    .accessibilityIdentifier("food.week")
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    Text(verbatim: L10n.tr("Tento týden")).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                    waiting(week)
                }
                .padding(17)
                .frame(maxWidth: .infinity, alignment: .leading)
                .foodCard()
            }
        }
        // Again when the day's food changes (a meal added on Jídlo), and once
        // more when that write has left the phone: the meal shows at once, but
        // the server counts it only after the send, so a load at the tap said
        // "Eaten 0" beside "Eaten today 105" (617 C9).
        // Not for a day drawn beside during a swipe (DayPager): no request for it.
        .task(id: page != nil ? "" : (date ?? "") + "|" + Fmt.int(model.food?.kcal) + "|" + String(model.writes.items.count) + "|" + String(attempt)) {
            if page == nil { await load() }
        }
    }

    /// The day on screen counts as the Today card has it, before the server's week follows.
    private func shown(_ week: FoodWeek) -> WeekPage? {
        let live = model.food.map { [$0.date: $0] } ?? [:]
        return WeekPage(week, live: live, answers: answers, today: model.demo ? nil : AppModel.localDate(Date()))
    }

    private func title(_ week: FoodWeek) -> String {
        let now = model.demo ? week.today : AppModel.localDate(Date())
        if let start = week.start, let end = week.end, now < start || now > end { return Self.range(week) ?? L10n.tr("Týden") }
        return L10n.tr("Tento týden")
    }

    @ViewBuilder private func waiting(_ week: FoodWeek?) -> some View {
        if week != nil {
            Text("Týden spočítám, až budu znát tvůj denní cíl.").font(Typo.small).foregroundStyle(Palette.muted)
        } else if failed {
            Text("Týden se teď nepodařilo načíst.").font(Typo.small).foregroundStyle(Palette.muted)
            Button { attempt += 1 } label: {
                Text("Zkusit znovu").font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(minHeight: 44)
            }
            .buttonStyle(.plain)
        } else {
            Text("Načítám týden…").font(Typo.small).foregroundStyle(Palette.muted)
        }
    }

    /// "13.–19. 10.", "Oct 13–19".
    nonisolated static func range(_ week: FoodWeek) -> String? {
        guard let start = week.start, let end = week.end else { return nil }
        let part = { (iso: String) -> (Int, Int)? in
            let bits = iso.split(separator: "-").compactMap { Int($0) }
            return bits.count == 3 ? (bits[1], bits[2]) : nil
        }
        guard let (m1, d1) = part(start), let (m2, d2) = part(end) else { return nil }
        if L10n.usesOwnFormats { return Fmt.dayRange(start, end) }
        if L10n.isEnglish {
            let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
            return m1 == m2 ? "\(months[m1 - 1]) \(d1)–\(d2)" : "\(months[m1 - 1]) \(d1)–\(months[m2 - 1]) \(d2)"
        }
        return m1 == m2 ? "\(d1).–\(d2). \(m2)." : "\(d1). \(m1).–\(d2). \(m2)."
    }

    private func load() async {
        let asked = monday, key = SnapshotCache.dayKey("foodweek", asked)
        if model.demo {
            week = DemoData.foodWeek
            loadedFor = asked
            return
        }
        failed = false
        // The week kept on the phone shows at once and stays without a signal, as on Food → Week.
        if loadedFor != asked, let kept = SnapshotCache.load(FoodWeek.self, key: key) {
            week = kept.value
            loadedFor = asked
        }
        // A request still out after 8 s shows "Try again" too (vylepšení 2026-11-20);
        // a late answer still fills the card. A tap on it starts this task again,
        // which cancels the request still out.
        let slow = Task { try? await Task.sleep(for: .seconds(8)); if loadedFor != asked && !Task.isCancelled { failed = true } }
        defer { slow.cancel() }
        do {
            let answer = try await model.api.foodWeek(date: asked, cacheKey: key)
            guard !Task.isCancelled else { return }
            week = answer
            loadedFor = asked
            failed = false
        } catch { if loadedFor != asked && !Task.isCancelled { failed = true } }
    }
}

/// The card without loading, so tests can render its states.
struct FoodWeekCard: View {
    let sum: FoodWeekSum
    var title = L10n.tr("Tento týden")
    @Environment(\.dynamicTypeSize) private var typeSize

    private static let tallest: CGFloat = 66
    private static let dash = StrokeStyle(lineWidth: 1.5, dash: [3.5, 3])

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            FoodCardName(text: title)
            Text(verbatim: verdict).font(Typo.number(41)).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.5).padding(.top, 6).padding(.bottom, Typo.numberTrim(41) / 2)
            Text(verbatim: advice).scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 3)
            bars.padding(.top, 16)
            groups.padding(.top, 9)
        }
        .padding(17)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foodCard()
        .contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([title, verdict, advice].joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }

    private var verdict: String {
        switch sum.verdict {
        case .startsToday: L10n.tr("Začíná dnes")
        case .onTrack: L10n.tr("Jde to podle plánu")
        case .over(let kcal): Fmt.int(kcal) + " " + L10n.tr("kcal navíc")
        case .under(let kcal): Fmt.int(kcal) + " " + L10n.tr("kcal pod cílem")
        case .notLogged: L10n.tr("Nezapsáno")
        case .noFullDay: L10n.tr("Zatím žádný celý den")
        case .planned(let kcal): Fmt.int(kcal) + " kcal"
        }
    }

    private var advice: String {
        switch sum.advice {
        case .perDay(let kcal): L10n.f("Do neděle asi %@ kcal na den", Fmt.int(kcal))
        case .today(let kcal): L10n.f("Dnes asi %@ kcal", Fmt.int(kcal))
        case .complete: L10n.tr("Týden je hotový")
        case .planned: L10n.tr("Cíl na celý týden")
        }
    }

    private var bars: some View {
        HStack(alignment: .bottom, spacing: 0) {
            ForEach(sum.bars, id: \.date) { bar in
                VStack(spacing: 5) {
                    if bar.today {
                        Text(verbatim: Fmt.int(bar.kcal)).scaledFont(12, weight: .bold, cap: .denseCap).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
                    }
                    column(bar)
                    Text(verbatim: Fmt.weekdayBrief(bar.date)).scaledFont(13, weight: bar.today ? .bold : .regular, cap: .denseCap)
                        .foregroundStyle(bar.today ? Palette.ink : Palette.muted).lineLimit(1).minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
            }
        }
        // The number over today keeps its room on a week without today too.
        .frame(minHeight: 106, alignment: .bottom)
    }

    @ViewBuilder private func column(_ bar: FoodWeekSum.Bar) -> some View {
        let height = max(Self.tallest * bar.height, 6), shape = RoundedRectangle(cornerRadius: min(9, height / 2), style: .continuous)
        Group {
            switch bar.fill {
            case .eaten: shape.fill(Palette.Data.good)
            case .ahead, .empty: shape.strokeBorder(Palette.ink.opacity(0.38), style: Self.dash)
            case .part(let share):
                shape.strokeBorder(Palette.ink.opacity(0.38), style: Self.dash)
                    .background(alignment: .bottom) { Rectangle().fill(Palette.Data.good).frame(height: height * share) }
                    .clipShape(shape)
            }
        }
        .frame(width: 28, height: height)
    }

    /// "Eaten" and "Still to eat" under the days they name.
    private var groups: some View {
        GeometryReader { geo in
            let day = (geo.size.width - (sum.behind > 0 && sum.behind < 7 ? 10 : 0)) / 7
            HStack(alignment: .top, spacing: 10) {
                if sum.behind > 0 {
                    group(sum.logged ? "Snězeno" : "Nezapsáno", line: Palette.Data.good, strong: true)
                        .frame(width: day * CGFloat(sum.behind))
                }
                if sum.behind < 7 {
                    group("Ještě sníst", line: Palette.ink.opacity(0.3), strong: false).frame(width: day * CGFloat(7 - sum.behind))
                }
            }
        }
        .frame(height: typeSize >= .xxLarge ? 32 : 25)
    }

    private func group(_ title: String, line: Color, strong: Bool) -> some View {
        VStack(spacing: 5) {
            Rectangle().fill(line).frame(height: 1.5)
            Text(verbatim: L10n.tr(title)).scaledFont(13, cap: .denseCap).foregroundStyle(strong ? Palette.ink : Palette.muted)
                .lineLimit(1).minimumScaleFactor(0.6)
        }
    }
}
