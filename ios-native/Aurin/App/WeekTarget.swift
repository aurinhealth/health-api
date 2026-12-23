import Foundation

/// What Food → Week adds to today's calorie target and to the days ahead, or
/// takes off them. Every request carries it (X-Food-Week), and the server puts
/// it in the day's target (src/food-week-change.js), so Food, Today, the coach,
/// the widgets and the watch show the same number as the week.
enum WeekTarget {
    /// "2026-12-22:180,2026-12-23:180"
    static let key = "foodWeek.change"
    /// A cut asks the server this often whether it still holds (a new plan, a goal).
    private static let cutHolds: TimeInterval = 2 * 3600

    static func header(_ defaults: UserDefaults = .standard) -> String? {
        defaults.string(forKey: key).flatMap { $0.isEmpty ? nil : $0 }
    }

    /// The change of each day from today on, as the week's own page has it.
    static func text(_ week: FoodWeek, answers: String, today: String) -> String {
        guard let page = WeekPage(week, answers: answers, today: today), let now = page.balance.todayIndex else { return "" }
        // Today's cut as it was in the morning: the server knows what has been eaten
        // since and never takes that back (WeekBalance does the same on the page).
        var morning = week
        if let i = morning.days?.firstIndex(where: { $0.date == today }) { morning.days?[i].eaten = 0 }
        let start = WeekPage(morning, answers: answers, today: today)?.balance.days[now].added ?? 0
        return page.balance.days[now...].compactMap { day in
            let kcal = Int((day.date == today ? start : day.added).rounded())
            return kcal == 0 ? nil : day.date + ":" + String(kcal)
        }.joined(separator: ",")
    }

    /// True when it differs from what the requests carried so far.
    @discardableResult
    static func keep(_ text: String, in defaults: UserDefaults = .standard) -> Bool {
        guard text != header(defaults) ?? "" else { return false }
        if text.isEmpty { defaults.removeObject(forKey: key) } else { defaults.set(text, forKey: key) }
        return true
    }

    /// Without the cuts: they wait for a new week (the athlete just said they are sick).
    static func withoutCuts(_ text: String) -> String {
        text.split(separator: ",").filter { !$0.contains(":-") }.joined(separator: ",")
    }

    /// Whether the week is asked for again: once a day, and a while after a cut.
    static func due(savedAt: Date?, text: String?, now: Date = Date(), calendar: Calendar = .current) -> Bool {
        guard let savedAt, calendar.isDate(savedAt, inSameDayAs: now) else { return true }
        return text?.contains(":-") == true && now.timeIntervalSince(savedAt) > cutHolds
    }

    /// This week in the background, before Today is asked for: once a day (`due`).
    @MainActor static func follow(api: APIClient) async {
        let today = AppModel.localDate(Date()), monday = AppModel.monday(of: today)
        // The balance starts anew on Monday.
        if today == monday { keep(""); return }
        let kept = SnapshotCache.dayKey("foodweek", monday), generation = SnapshotCache.generation
        guard due(savedAt: SnapshotCache.savedAt(key: kept), text: header()),
              let week = try? await api.foodWeek(date: monday, cacheKey: kept), week.incomplete != true,
              // Not after a sign-out meanwhile.
              generation == SnapshotCache.generation else { return }
        keep(text(week, answers: UserDefaults.standard.string(forKey: WeekDayAnswers.key) ?? "", today: today))
    }
}

extension AppModel {
    /// This week from the server, so Food and Today know its change without Food → Week opened.
    func followWeek() async {
        guard !demo, phase == .signedIn else { return }
        let today = Self.localDate(Date()), monday = Self.monday(of: today), account = scope
        if today == monday { WeekTarget.keep(""); weekBehind = false; return }
        let kept = SnapshotCache.dayKey("foodweek", monday)
        guard weekBehind || WeekTarget.due(savedAt: SnapshotCache.savedAt(key: kept), text: WeekTarget.header()) else { return }
        weekBehind = false
        let week = try? await api.foodWeek(date: monday, cacheKey: kept)
        guard stillSignedIn(account) else { return }
        guard let week, week.incomplete != true else { weekBehind = true; return }
        await weekLoaded(week)
    }

    /// Food of a day gone by moves the rest of its week.
    static func changesWeek(_ overlay: OutboxOverlay) -> Bool {
        [.food, .removeFood].contains(overlay.kind) && overlay.date < localDate(Date())
    }

    /// Another calorie or water goal: Today, and the week, whose days follow it too.
    func goalsChanged() async {
        weekBehind = true
        await reloadToday()
        await followWeek()
    }

    /// The week came, or the user answered about one of its days: when the
    /// change is another one now, Food and Today load again with it.
    func weekLoaded(_ week: FoodWeek) async {
        let today = Self.localDate(Date())
        guard !demo, phase == .signedIn, week.incomplete != true, week.start == Self.monday(of: today) else { return }
        let answers = UserDefaults.standard.string(forKey: WeekDayAnswers.key) ?? ""
        guard WeekTarget.keep(WeekTarget.text(week, answers: answers, today: today)) else { return }
        for tab in [AppTab.today, .food] { fetched[tab] = nil }
        if food != nil { await refreshFood() }
        if !showsFutureDay { await reloadToday() }
    }
}
