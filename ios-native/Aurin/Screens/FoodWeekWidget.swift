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

/// Týdenní kalorie (Jídlo, off until added in Upravit widgety): one bar for
/// the week. It fills gold while the eating stays within the everyday intake,
/// coral once it eats into what training added, and red past the week's target.
struct FoodWeekWidget: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dayPage) private var page
    @State private var week: FoodWeek?
    /// The week couldn't be loaded: said so with a retry, never a bare dash.
    @State private var failed = false
    /// The day whose week `week` is: another week loading shows no stale numbers.
    @State private var loadedFor: String?
    /// "Try again" bumps it, so the retry runs in the card's own task.
    @State private var attempt = 0
    @AppStorage(WeekDayAnswers.key) private var answers = ""

    /// The week of the day on screen (Jídlo can show another day).
    private var date: String? { page.map(\.selectedDate) ?? model.selectedDate }

    var body: some View {
        let week = loadedFor == date ? self.week : nil
        // Under its own section label, as every section on Food (604 DES-9).
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                SectionLabel(text: WidgetKind.weekCalories.title)
                Spacer(minLength: 8)
                if let range = week.flatMap(Self.range) {
                    Text(verbatim: range).font(Typo.caption).foregroundStyle(Palette.faint).lineLimit(1)
                }
            }
            .padding(.horizontal, 4)
            // The card opens the week (611 point 6: every card on Food has its detail).
            if week?.target != nil {
                NavigationLink(value: AppRoute.foodWeek) { card(week) }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(L10n.tr("Týdenní kalorie") + ", " + L10n.f("Snězeno %@ z %@ kcal", Fmt.int(week?.eaten), Fmt.int(week?.target)))
                    .accessibilityAddTraits(.isButton)
                    .accessibilityHint(L10n.tr("Otevře týden po dnech"))
            } else {
                card(week)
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

    private func card(_ week: FoodWeek?) -> some View {
        Card {
            if let week, let target = week.target {
                content(week, target: target)
            } else if week != nil {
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
    }

    @ViewBuilder private func content(_ week: FoodWeek, target: Double) -> some View {
        let over = (week.over ?? 0) > 0
        HStack(alignment: .lastTextBaseline, spacing: 6) {
            Text(Fmt.int(week.eaten)).font(Typo.number(38)).foregroundStyle(over ? Palette.red : Palette.ink)
            Text(L10n.f("z %@ kcal snědeno", Fmt.int(target))).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                .minimumScaleFactor(0.8).layoutPriority(1)
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                .accessibilityHidden(true)
        }
        WeekCaloriesBar(base: week.base ?? target, exercise: week.exercise ?? 0, eaten: week.eaten, byToday: week.byToday)
        LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)], alignment: .leading, spacing: 10) {
            legend(Circle().strokeBorder(Palette.ink, lineWidth: 1.5), "Celkem na týden", Fmt.int(target))
            // Base as the day's row under the bar on Food, here the week's sum
            // (611 point 6: "Daily intake" showed the week's). Exercise holds the
            // plans ahead too, so not the day's "Workouts".
            legend(Circle().fill(Palette.gold), "Základ", Fmt.int(week.base ?? target))
            legend(Circle().fill(Palette.rust), "Cvičení", "+" + Fmt.int(week.exercise ?? 0))
            legend(Circle().fill(over ? Palette.red : Palette.ink), "Snězeno", Fmt.int(week.eaten))
        }
        Rectangle().fill(Palette.hairline).frame(height: 1)
        // Whole sentences, never cut with "…" (604 DES-9).
        footer(week).font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
    }

    private func legend(_ dot: some View, _ title: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            dot.frame(width: 8, height: 8)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                Text(verbatim: value).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func footer(_ week: FoodWeek) -> Text {
        if let over = week.over, over > 0 {
            return Text(L10n.f("O %@ kcal víc", Fmt.int(over))).foregroundColor(Palette.red) + Text(verbatim: " " + L10n.tr("než cíl týdne"))
        }
        // The same rest as on the week's own page.
        if let page = WeekPage(week, answers: answers, today: model.demo ? nil : AppModel.localDate(Date())), !page.balance.closed {
            let rest = Text(L10n.f("Na zbytek týdne zbývá %@ kcal", Fmt.int(page.balance.leftThisWeek))).foregroundColor(Palette.ink)
            let out = page.balance.leftOut.count
            return out > 0 ? rest + Text(verbatim: "\n" + L10n.plural("%lld dnů se nepočítá.", out)) : rest
        }
        var left = Text(L10n.f("Na zbytek týdne zbývá %@ kcal", Fmt.int(week.left ?? 0))).foregroundColor(Palette.ink)
        if let perDay = week.perDay {
            left = left + Text(verbatim: ", " + L10n.f("zhruba %@ na den", Fmt.int(perDay)))
            // Today's part of it: "1 150 kcal more today", or past it the rest is the days ahead's.
            // Not when today's part is the same as every day's: it would say it twice (611 point 6).
            if let today = week.todayLeft, today <= 0 || abs(today - perDay) >= 50 {
                left = left + Text(verbatim: "\n") + (today > 0
                    ? Text(L10n.f("Dnes ještě %@ kcal", Fmt.int(today))).foregroundColor(Palette.ink) + Text(verbatim: L10n.f(", pak zhruba %@ na den", Fmt.int(perDay)))
                    : Text(L10n.tr("Dnešek má svůj díl, zbytek patří dalším dnům")))
            }
        }
        guard let unlogged = week.unlogged, unlogged > 0 else { return left }
        return left + Text(verbatim: "\n" + L10n.plural("%lld nezapsaný den se nepočítá.", unlogged))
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
        let asked = date
        if model.demo {
            week = DemoData.foodWeek
            loadedFor = asked
            return
        }
        failed = false
        // A request still out after 8 s shows "Try again" too (vylepšení 2026-11-20);
        // a late answer still fills the card. A tap on it starts this task again,
        // which cancels the request still out.
        let slow = Task { try? await Task.sleep(for: .seconds(8)); if loadedFor != asked && !Task.isCancelled { failed = true } }
        defer { slow.cancel() }
        do {
            let answer = try await model.api.foodWeek(date: asked)
            guard !Task.isCancelled else { return }
            week = answer
            loadedFor = asked
            failed = false
        } catch { if loadedFor != asked && !Task.isCancelled { failed = true } }
    }
}

/// The week's target as one track (everyday intake, then what training
/// adds), filled with what was eaten in the colour of the part it reached.
struct WeekCaloriesBar: View {
    let base: Double
    let exercise: Double
    let eaten: Double
    let byToday: Double?

    private let height: CGFloat = 22
    private let gap: CGFloat = 3

    var body: some View {
        let target = base + exercise, over = max(0, eaten - target)
        VStack(spacing: 4) {
            GeometryReader { geo in
                let scale = max(target, eaten, 1), width = geo.size.width
                let x = { (value: Double) in CGFloat(value / scale) * width }
                ZStack(alignment: .leading) {
                    segment(Palette.gold.opacity(0.16), from: 0, to: x(base), last: exercise <= 0 && over <= 0)
                    if exercise > 0 { segment(Palette.rust.opacity(0.18), from: x(base), to: x(target), last: over <= 0) }
                    segment(Palette.gold, from: 0, to: x(min(eaten, base)), last: eaten <= base)
                    if eaten > base, exercise > 0 { segment(Palette.rust, from: x(base), to: x(min(eaten, target)), last: over <= 0) }
                    if over > 0 { segment(Palette.red, from: x(target), to: x(eaten), last: true) }
                }
                .frame(width: width, height: height, alignment: .leading)
                .clipShape(Capsule())
                .overlay(alignment: .topLeading) {
                    // Past the target the line marks the target; before it, today's share.
                    if let mark = over > 0 ? Optional(target) : byToday, mark > 0, mark < scale {
                        Capsule().fill(Palette.ink).frame(width: 2, height: height + 8).offset(x: x(mark) - 1, y: -4)
                    }
                }
            }
            .frame(height: height)
            GeometryReader { geo in
                let scale = max(target, eaten, 1)
                if let mark = over > 0 ? Optional(target) : byToday, mark > 0, mark < scale {
                    let label = over > 0 ? L10n.f("cíl %@", Fmt.int(target)) : L10n.f("do dneška %@", Fmt.int(mark))
                    Text(verbatim: label).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).fixedSize()
                        .position(x: min(max(CGFloat(mark / scale) * geo.size.width, 50), geo.size.width - 50), y: 8)
                }
            }
            .frame(height: 16)
        }
        .accessibilityElement()
        .accessibilityLabel(L10n.f("Snězeno %@ z %@ kcal", Fmt.int(eaten), Fmt.int(target)))
    }

    /// One part of the bar from x to x, with a thin gap before the next part.
    private func segment(_ color: Color, from start: CGFloat, to end: CGFloat, last: Bool) -> some View {
        let width = max(0, end - start - (last ? 0 : gap))
        return Rectangle().fill(color).frame(width: width, height: height).offset(x: start)
    }
}
