import Foundation
import UserNotifications

/// Local reminders, planned on the phone from the Today data (no push server
/// needed, so they work with a free signing too): bedtime, today's workout,
/// water during the day and logging the evening meal. Each one can be turned
/// off in Settings → Oznámení.
enum Reminders {
    static let bedtimeKey = "remind.bedtime"
    static let workoutKey = "remind.workout"
    static let waterKey = "remind.water"
    static let foodKey = "remind.food"
    static let weightKey = "remind.weight"
    static let weekKey = "remind.week"
    // The times, in minutes after midnight (bedtime: minutes before it).
    static let bedtimeOffsetKey = "remind.bedtime.offset"
    static let workoutTimeKey = "remind.workout.time"
    static let waterFromKey = "remind.water.from"
    static let waterToKey = "remind.water.to"
    static let waterEveryKey = "remind.water.every"
    static let foodTimeKey = "remind.food.time"
    static let weightTimeKey = "remind.weight.time"
    static let weekTimeKey = "remind.week.time"
    /// Bedtime: "sleep" (the chosen minutes before tonight's bedtime from the
    /// sleep need) or "custom" (bedtimeTimeKey, a fixed time).
    static let bedtimeModeKey = "remind.bedtime.mode"
    static let bedtimeTimeKey = "remind.bedtime.time"
    /// Water: "every" (waterEveryKey minutes apart) or "count" (waterCountKey
    /// reminders spread between the start and the end).
    static let waterModeKey = "remind.water.mode"
    static let waterCountKey = "remind.water.count"
    /// All the meal reminders at once (each meal keeps its own switch too).
    static let mealsKey = "remind.meals"

    /// The days of the week a reminder sounds on: a bit for each Calendar
    /// weekday (bit 0 Sunday … bit 6 Saturday), stored under "<key>.days".
    static func daysKey(_ key: String) -> String { key + ".days" }
    static let everyDay = 127
    /// Every day, except the week plan on Sunday and the weigh-in on Monday
    /// (Notifications concept v3, "Monday morning").
    static func defaultDays(_ key: String) -> Int { key == weekKey ? 1 : key == weightKey ? 2 : everyDay }
    static func days(_ key: String) -> Int {
        let value = UserDefaults.standard.object(forKey: daysKey(key)) as? Int ?? defaultDays(key)
        return value & everyDay == 0 ? defaultDays(key) : value & everyDay
    }
    static func has(_ days: Int, _ weekday: Int) -> Bool { days & (1 << (weekday - 1)) != 0 }

    /// The drinking reminders of a day, in minutes after midnight.
    static func waterTimes(from: Int, to: Int, mode: String, every: Int, count: Int) -> [Int] {
        let end = max(from, to)
        if mode == "count" {
            let n = max(1, count)
            if n == 1 || end == from { return [from] }
            return (0..<n).map { from + (end - from) * $0 / (n - 1) }
        }
        return Array(stride(from: from, through: end, by: max(60, every)))
    }

    /// 450 → "7:30".
    static func clock(_ minute: Int) -> String {
        ClockText.format(minutes: minute)
    }

    /// The meals of the day, each with its own reminder (off until chosen,
    /// except the three main ones) and time.
    static let meals: [(id: String, title: String, time: Int, on: Bool)] = [
        ("breakfast", "Snídaně", 7 * 60 + 30, true), ("snack_am", "Dopolední svačina", 10 * 60, false),
        ("lunch", "Oběd", 12 * 60, true), ("snack_pm", "Odpolední svačina", 15 * 60 + 30, false),
        ("dinner", "Večeře", 18 * 60 + 30, true), ("snack_late", "Druhá večeře", 21 * 60, false)
    ]
    static func mealKey(_ id: String) -> String { "remind.meal." + id }
    static func mealTimeKey(_ id: String) -> String { "remind.meal." + id + ".time" }

    /// Off by default: the reminders added later that nobody asked for yet,
    /// water for a new install (Notifications concept v3: water has its own
    /// widget and control) and the meal nudges for a new install (b09: the
    /// Food page offers them after the first logged meal). adoptNewDefaults
    /// keeps water and meals on where they already were.
    private static let offByDefault = Set([weightKey, waterKey, mealsKey]).union(meals.filter { !$0.on }.map { mealKey($0.id) })

    static let mealsAdoptedKey = "remind.defaults.meals"
    static let adoptedKey = "remind.defaults.v3"

    /// Once, at launch: a phone that already used Aurin before water went off
    /// by default keeps its water reminders on (and the server's water push),
    /// unless it turned them off itself.
    static func adoptNewDefaults(_ defaults: UserDefaults = .standard) {
        let usedBefore = ["push.sentChoices", "push.sentToken", FirstDays.sinceKey, bedtimeKey, mealsKey, workoutKey].contains { defaults.object(forKey: $0) != nil }
        // b09 (2026-11-26): meals went off for new installs; a phone that used Aurin keeps them on.
        let mealsDone = mealsAdoptedKey
        if !defaults.bool(forKey: mealsDone) {
            defaults.set(true, forKey: mealsDone)
            if usedBefore, defaults.object(forKey: mealsKey) == nil { defaults.set(true, forKey: mealsKey) }
        }
        let done = adoptedKey
        guard !defaults.bool(forKey: done) else { return }
        defaults.set(true, forKey: done)
        if usedBefore, defaults.object(forKey: waterKey) == nil { defaults.set(true, forKey: waterKey) }
        // The week plan comes on for new installs only (concept v3); a phone that used Aurin keeps it off.
        if usedBefore, defaults.object(forKey: weekKey) == nil { defaults.set(false, forKey: weekKey) }
        // A weigh-in already on (it was off by default, so an older version's
        // choice: this runs before anything else) keeps its every day; Monday is for new ones.
        if defaults.object(forKey: weightKey) as? Bool == true, defaults.object(forKey: daysKey(weightKey)) == nil {
            defaults.set(everyDay, forKey: daysKey(weightKey))
        }
    }

    private static let prefix = "aurin."
    /// Reminders planned by a version from before 2026-11, taken away and planned again under the new prefix.
    private static let legacyPrefix = "loadwise."
    private static func ours(_ id: String) -> Bool { id.hasPrefix(prefix) || id.hasPrefix(legacyPrefix) }

    static func isOn(_ key: String) -> Bool {
        UserDefaults.standard.object(forKey: key) as? Bool ?? !offByDefault.contains(key)
    }

    static func minute(_ key: String, _ fallback: Int) -> Int {
        UserDefaults.standard.object(forKey: key) as? Int ?? fallback
    }

    /// Asks for permission once (the first time any reminder is on).
    static func requestPermission() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    /// "Keep your charged watch on so the night gets measured." under the
    /// bedtime reminder: only when Apple Watch measures the nights (a paired
    /// watch, and the latest night from Apple Health or none yet), and only in
    /// the first 14 days after the setup or after a night without data. Every
    /// evening it would be noise. The line says nothing about the night, so it
    /// stays when the values are hidden.
    static func asksForWatch(paired: Bool, source: String?, lastNight: Bool, since: Double, now: Date = Date()) -> Bool {
        guard paired, source == nil || source == "apple-health" else { return false }
        let firstDays = since > 0 && now.timeIntervalSince1970 - since < Double(FirstDays.days) * 86_400
        return firstDays || !lastNight
    }

    /// Plans today's reminders again from the latest Today screen.
    static func reschedule(from today: TodaySnapshot) async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { return }
        // Notifications turned on after the free week started: its reminder is planned now.
        await ProStore.shared.planTrialReminder()
        let requests = await center.pendingNotificationRequests()
        let all = requests.map(\.identifier)
        // Last night's missed-pill question (a pill usually logged near
        // midnight asks after it) stays: today's planning no longer covers it.
        let todayDate = AppModel.localDate(Date())
        let keepsMissed = storedPill()?.missed ?? true
        let lastNight = Set(requests.filter {
            keepsMissed && $0.identifier.hasPrefix(missedPrefix) && ($0.content.userInfo["date"] as? String ?? todayDate) < todayDate
        }.map(\.identifier))
        let pending = all.filter { ours($0) && !lastNight.contains($0) }
        center.removePendingNotificationRequests(withIdentifiers: pending)
        var planned: [UNNotificationRequest] = []
        defer { addSoonest(capped(planned), room: limit - (all.count - pending.count), to: center) }

        let weekday = Calendar.current.component(.weekday, from: Date())
        // Bedtime: a fixed time on the chosen days, or the chosen time before
        // tonight's bedtime (30 minutes), with the night's need. A second line
        // asks for a charged watch when it is worth saying (asksForWatch).
        if isOn(bedtimeKey) {
            let bedDays = days(bedtimeKey)
            let paired = await WatchBridge.shared.watchState.paired
            let watchLine = asksForWatch(paired: paired, source: today.tonight?.source, lastNight: today.sleep?.minutes != nil,
                                         since: UserDefaults.standard.double(forKey: FirstDays.sinceKey))
                ? "\n" + L10n.tr("Měj na ruce nabité hodinky, ať se noc změří.") : ""
            if UserDefaults.standard.string(forKey: bedtimeModeKey) == "custom" {
                addRepeating(&planned, "bedtime", at: minute(bedtimeTimeKey, 22 * 60), days: bedDays,
                             title: L10n.tr("Čas do postele"), body: L10n.tr("Dobrý spánek je základ regenerace.") + watchLine)
            } else if has(bedDays, weekday), let bed = today.tonight?.bedtime, let need = today.tonight?.need, let at = minutes(bed) {
                let offset = minute(bedtimeOffsetKey, 30)
                let remind = (at - offset + 1440) % 1440
                // A bedtime after midnight (00:40) reminds at 00:10 tonight, which is "earlier" than now.
                add(&planned, "bedtime", at: remind, title: offset >= 60 ? L10n.tr("Za hodinu do postele") : L10n.f("Za %@ min do postele", String(offset)),
                    body: (hidesValues ? L10n.tr("Dobrý spánek je základ regenerace.")
                        : L10n.f("Na dnešní noc potřebuješ %@. Jdi spát do %@.", Fmt.duration(need), ClockText.format(bed))) + watchLine, afterMidnight: remind < 6 * 60)
            }
        }
        // Today's workouts not done yet (on the chosen days): an hour before
        // one with a start time (the planned session's own, Plánovaný trénink →
        // Čas), the others at the chosen time (16:00).
        if isOn(workoutKey), has(days(workoutKey), weekday) {
            let open = today.plan.filter { $0.kind == "workout" && !$0.done && $0.status != "missed" }
            let timeOf = { (item: TodaySnapshot.PlanItem) in item.time ?? item.session?.time }
            // Notifications concept v3, N4: "Upper body strength at 17:30" /
            // "45 min. Starts in an hour.", with Open workout and Reschedule.
            for item in open {
                guard let time = timeOf(item), let at = minutes(time), at >= 60 else { continue }
                add(&planned, "workout." + time, at: at - 60, title: workoutTitle(item.title, at: ClockText.format(time)),
                    body: item.session?.minutes.map { L10n.f("%@ min. Začíná za hodinu.", String($0)) } ?? L10n.tr("Začíná za hodinu."),
                    category: workoutCategory)
            }
            let untimed = open.filter { timeOf($0) == nil }
            if !untimed.isEmpty {
                add(&planned, "workout.day", at: minute(workoutTimeKey, 16 * 60), title: L10n.f("Dnes v plánu: %@", untimed.map(\.title).joined(separator: ", ")),
                    body: untimed.first?.session?.minutes.map { L10n.f("%@ min.", String($0)) } ?? L10n.tr("Ještě není hotový."),
                    category: workoutCategory)
            }
        }
        // Water through the chosen part of the day while below the day's target.
        if isOn(waterKey), has(days(waterKey), weekday), let target = today.nutrition.water.target, (today.nutrition.water.ml ?? 0) < target {
            let amount = Units.imperial ? Units.volumeText(target) : Fmt.litresText(target)
            let times = waterTimes(from: minute(waterFromKey, 10 * 60), to: minute(waterToKey, 16 * 60),
                                   mode: UserDefaults.standard.string(forKey: waterModeKey) ?? "every",
                                   every: minute(waterEveryKey, 3 * 60), count: minute(waterCountKey, 4))
            for at in times {
                add(&planned, "water.\(at)", at: at, title: L10n.tr("Čas na vodu"),
                    body: hidesValues ? L10n.tr("Dej si sklenici vody.") : L10n.f("Dnešní cíl je %@ vody.", amount))
            }
        }
        // Meals (Notifications concept v3, N5): at most two nudges a day, each
        // for a chosen meal not logged yet, two hours after its usual time.
        // The evening "log the day" is one of the two and comes only while the
        // day is still empty. Planned a week ahead (so also on days the app is
        // not opened); today counts the nudges already shown.
        if isOn(mealsKey) {
            let calendar = Calendar.current
            let start = calendar.startOfDay(for: Date())
            let chosen = meals.filter { isOn(mealKey($0.id)) }.sorted { nudgeRank($0.id) < nudgeRank($1.id) }
            let logged = loggedMeals(on: todayDate)
            let emptyToday = (today.nutrition.kcal ?? 0) <= 0 && logged.isEmpty
            let shownToday = await center.deliveredNotifications().filter {
                isMealNudge($0.request.identifier) && $0.request.content.userInfo["date"] as? String == todayDate
            }.count
            for offset in 0..<8 {
                guard let day = calendar.date(byAdding: .day, value: offset, to: start),
                      has(days(mealsKey), calendar.component(.weekday, from: day)) else { continue }
                let date = AppModel.localDate(day)
                var room = maxMealNudges - (offset == 0 ? shownToday : 0)
                for meal in chosen where room > 0 {
                    if offset == 0 && logged.contains(meal.id) { continue }
                    let before = planned.count
                    addOnce(&planned, "meal.\(meal.id).\(offset)", day: day, at: min(23 * 60 + 30, minute(mealTimeKey(meal.id), meal.time) + mealNudgeDelay),
                            title: mealNudgeTitle(meal.id), body: L10n.tr("Zápis zabere pár klepnutí."),
                            category: mealCategoryPrefix + meal.id, info: ["date": date, "meal": meal.id])
                    if planned.count > before { room -= 1 }
                }
                if room > 0, isOn(foodKey), offset > 0 || emptyToday {
                    addOnce(&planned, "food.\(offset)", day: day, at: minute(foodTimeKey, 20 * 60 + 30), title: L10n.tr("Zapiš jídlo"),
                            body: L10n.tr("Ať sedí dnešní příjem a zítřejší doporučení."), info: ["date": date])
                }
            }
        }
        // Weighing in the morning, before breakfast.
        if isOn(weightKey) {
            addRepeating(&planned, "weight", at: minute(weightTimeKey, 7 * 60), days: days(weightKey),
                         title: L10n.tr("Zvaž se"), body: L10n.tr("Ráno nalačno, ať je trend váhy přesný."))
        }
        // The pill (Settings → Oznámení → Antikoncepce): the coming 8 days of
        // the pack at the chosen time, pause days only when asked, today left
        // out once taken. "Hotovo" and "Za 30 min" right on the notification; the lock
        // screen says only "Denní připomínka" (Notifications concept v3, N6).
        if let pill = storedPill(), pill.on {
            let calendar = Calendar.current
            let start = calendar.startOfDay(for: Date())
            let takenToday = today.cycle?.pill?.taken != nil
            for offset in 0..<8 {
                if offset == 0 && takenToday { continue }
                guard let day = calendar.date(byAdding: .day, value: offset, to: start) else { continue }
                let date = AppModel.localDate(day)
                guard let number = pillNumber(on: date, packStart: pill.packStart, active: pill.active) else { continue }
                if number == 0 && !pill.inPause { continue }
                addOnce(&planned, "pill.\(offset)", day: day, at: pill.minute, title: L10n.tr("Denní připomínka"),
                        body: L10n.tr("Označ, až to bude hotové."), category: pillCategory, info: ["date": date])
            }
        }
        // The missed pill (same screen, Vynechaný prášek): an hour after the
        // time the pill is usually logged (or after the reminder, if later) on
        // the coming 8 pill days, today left out once taken. Before the server
        // knows the usual time (3 logged pills in 14 days), ask in the evening (21:00).
        if let pill = storedPill(), pill.missed ?? true {
            let usual = today.cycle?.pill?.usual.flatMap(minutes) ?? pill.usual
            let at = missedPillMinute(usual: usual ?? 20 * 60, reminder: pill.on ? pill.minute : nil)
            let calendar = Calendar.current
            let start = calendar.startOfDay(for: Date())
            let takenToday = today.cycle?.pill?.taken != nil
            for offset in 0..<8 {
                if offset == 0 && takenToday { continue }
                guard let day = calendar.date(byAdding: .day, value: offset, to: start) else { continue }
                let date = AppModel.localDate(day)
                guard let number = pillNumber(on: date, packStart: pill.packStart, active: pill.active), number > 0 else { continue }
                // Past midnight (a pill usually logged at 23:30): the next day's early hours.
                guard let fireDay = calendar.date(byAdding: .day, value: at / 1440, to: day) else { continue }
                addOnce(&planned, "pillMissed." + date, day: fireDay, at: at % 1440, title: L10n.tr("Denní připomínka"),
                        body: L10n.tr("Ještě není označeno."), category: pillCategory, info: ["date": date])
            }
        }
        // Sunday evening (or the chosen days): a look at the coming week's plan.
        if isOn(weekKey) {
            addRepeating(&planned, "week", at: minute(weekTimeKey, 19 * 60), days: days(weekKey),
                         title: L10n.tr("Plán na příští týden"), body: L10n.tr("Zkontroluj tréninky a volný čas."))
        }
    }

    /// The end of a rest in Režim tréninku, so it sounds with the phone locked
    /// too (in the app GymSignals says it). nil cancels it.
    /// The newest call wins: an older one still asking iOS (a rest skipped or
    /// extended meanwhile) plans nothing.
    @MainActor static func restEnds(at end: Date?) async {
        restCall += 1
        let call = restCall
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [restId, "loadwise-rest"])
        guard let end, end.timeIntervalSinceNow > 1 else { return }
        var status = await center.notificationSettings().authorizationStatus
        if status == .notDetermined { status = await requestPermission() ? .authorized : .denied }
        guard status == .authorized || status == .provisional, call == restCall, end.timeIntervalSinceNow > 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = L10n.tr("Konec pauzy")
        content.body = L10n.tr("Další série.")
        // Ticho (Nastavení → Posilovna, the Vibrace button): no sound, which on iOS also means no vibration.
        // With Zvuk on the planned tones say it (GymSignals.planRest), so the alert stays quiet.
        content.sound = GymSignals.vibration && !GymSignals.sound ? .default : nil
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: end.timeIntervalSinceNow, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: restId, content: content, trigger: trigger))
    }

    /// Outside the "aurin." prefix, so planning the day keeps it.
    static let restId = "aurin-rest"
    @MainActor private static var restCall = 0

    static func cancelAll() {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { requests in
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: requests.map(\.identifier).filter(ours))
        }
    }

    // MARK: - Notifications concept v3 (2026-11-19)

    /// The app's own reminders stack as one group on the lock screen,
    /// apart from the coach's (Notifications concept v3, N7).
    static let threadID = "aurin.reminders"

    /// At most this many of the app's reminders a day; with the morning
    /// readiness and one coach message that is about six. The pill never
    /// counts and is never left out.
    static let dailyCap = 4
    /// Which go first when a day is full: lower stays.
    static func priority(_ id: String) -> Int {
        let kind = id.hasPrefix(prefix) ? String(id.dropFirst(prefix.count)) : id
        let order = ["workout", "bedtime", "meal", "food", "weight", "week", "water"]
        return order.firstIndex { kind.hasPrefix($0) } ?? order.count
    }

    /// The planned reminders with each day kept to the daily cap (the pill aside):
    /// the lower priority ones of a full day go. A repeating reminder counts
    /// on every day it sounds in the coming week.
    static func capped(_ planned: [UNNotificationRequest], perDay: Int = dailyCap, now: Date = Date()) -> [UNNotificationRequest] {
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: now)
        func days(_ request: UNNotificationRequest) -> [Int] {
            guard let trigger = request.trigger as? UNCalendarNotificationTrigger else { return [] }
            if trigger.repeats {
                return (0..<8).filter { offset in
                    guard let day = calendar.date(byAdding: .day, value: offset, to: start) else { return false }
                    return trigger.dateComponents.weekday.map { $0 == calendar.component(.weekday, from: day) } ?? true
                }
            }
            guard let next = trigger.nextTriggerDate() else { return [] }
            return [calendar.dateComponents([.day], from: start, to: calendar.startOfDay(for: next)).day ?? 0]
        }
        var count: [Int: Int] = [:]
        var kept: Set<String> = []
        let ranked = planned.enumerated().sorted { (priority($0.element.identifier), $0.offset) < (priority($1.element.identifier), $1.offset) }
        for (_, request) in ranked {
            if isPill(request.content.categoryIdentifier) {
                kept.insert(request.identifier)
                continue
            }
            let on = days(request)
            let room = on.filter { count[$0, default: 0] < perDay }
            // A one-off needs room on its day; a repeating one on at least one of its days.
            let repeating = (request.trigger as? UNCalendarNotificationTrigger)?.repeats == true
            if !on.isEmpty && (repeating ? room.isEmpty : room.count < on.count) { continue }
            for day in on { count[day, default: 0] += 1 }
            kept.insert(request.identifier)
        }
        return planned.filter { kept.contains($0.identifier) }
    }

    /// "Upper body strength at 17:30" (Czech "Posilování horní části těla, 17:30").
    static func workoutTitle(_ name: String, at clock: String) -> String {
        String(format: L10n.pick("%@, %@", "%@ at %@"), name, clock)
    }

    /// The workout reminder's buttons: Open workout and Reschedule (AppDelegate).
    static let workoutCategory = "aurin.workout"
    static let workoutOpenAction = "aurin.workout.open"
    static let workoutMoveAction = "aurin.workout.move"

    static let maxMealNudges = 2
    /// "Lunch not logged" two hours after lunch's usual time.
    static let mealNudgeDelay = 120
    /// Lunch and dinner first, then breakfast and the snacks.
    static func nudgeRank(_ id: String) -> Int {
        ["lunch", "dinner", "breakfast", "snack_pm", "snack_am", "snack_late"].firstIndex(of: id) ?? 9
    }
    static func isMealNudge(_ id: String) -> Bool { id.hasPrefix(prefix + "meal.") || id.hasPrefix(prefix + "food.") }

    static func mealNudgeTitle(_ id: String) -> String {
        switch id {
        case "breakfast": return L10n.tr("Snídaně není zapsaná")
        case "snack_am": return L10n.tr("Dopolední svačina není zapsaná")
        case "lunch": return L10n.tr("Oběd není zapsaný")
        case "snack_pm": return L10n.tr("Odpolední svačina není zapsaná")
        case "dinner": return L10n.tr("Večeře není zapsaná")
        default: return L10n.tr("Druhá večeře není zapsaná")
        }
    }

    /// One category per meal, so the button names it ("Log lunch"); it opens adding food to that meal.
    static let mealCategoryPrefix = "aurin.meal."
    static let mealLogAction = "aurin.meal.log"
    static var mealNotificationCategories: [UNNotificationCategory] {
        let titles = ["breakfast": "Zapsat snídani", "snack_am": "Zapsat svačinu", "lunch": "Zapsat oběd",
                      "snack_pm": "Zapsat svačinu", "dinner": "Zapsat večeři", "snack_late": "Zapsat druhou večeři"]
        return meals.map { meal in
            UNNotificationCategory(identifier: mealCategoryPrefix + meal.id, actions: [
                UNNotificationAction(identifier: mealLogAction, title: L10n.tr(titles[meal.id] ?? "Zapsat jídlo"), options: [.foreground])
            ], intentIdentifiers: [], options: [])
        }
    }

    static var workoutNotificationCategory: UNNotificationCategory {
        UNNotificationCategory(identifier: workoutCategory, actions: [
            UNNotificationAction(identifier: workoutOpenAction, title: L10n.tr("Otevřít trénink"), options: [.foreground]),
            UNNotificationAction(identifier: workoutMoveAction, title: L10n.tr("Naplánovat jinak"), options: [.foreground])
        ], intentIdentifiers: [], options: [])
    }

    static let loggedMealsKey = "remind.loggedMeals"

    /// The meals with something logged on `date` ("2026-11-23"), as the Food screen last showed them.
    static func loggedMeals(on date: String, _ defaults: UserDefaults = .standard) -> Set<String> {
        guard let stored = defaults.string(forKey: loggedMealsKey), stored.hasPrefix(date + "|") else { return [] }
        return Set(stored.dropFirst(date.count + 1).split(separator: ",").map(String.init).filter { !$0.isEmpty })
    }

    /// The Food screen of today loaded: its logged meals are kept, and their
    /// nudges (and the evening one, once anything is logged) are taken back.
    static func noteLoggedMeals(_ food: FoodSnapshot?, _ defaults: UserDefaults = .standard) {
        guard let food, food.date == AppModel.localDate(Date()) else { return }
        let logged = food.meals.filter { !$0.entries.isEmpty }.map(\.type)
        defaults.set(food.date + "|" + logged.joined(separator: ","), forKey: loggedMealsKey)
        guard !logged.isEmpty else { return }
        let ids = logged.map { prefix + "meal.\($0).0" } + [prefix + "food.0"]
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
    }

    /// iOS keeps 64 pending notifications per app and silently drops the rest.
    static let limit = 64

    /// The soonest that fit: the room is what the other notifications (the
    /// rest timer, the pill's snooze) leave of the 64.
    private static func addSoonest(_ planned: [UNNotificationRequest], room: Int, to center: UNUserNotificationCenter) {
        for request in soonest(planned, room: room) { center.add(request) }
    }

    static func soonest(_ planned: [UNNotificationRequest], room: Int) -> [UNNotificationRequest] {
        func next(_ request: UNNotificationRequest) -> Date {
            (request.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() ?? .distantFuture
        }
        return Array(planned.sorted { next($0) < next($1) }.prefix(max(0, room)))
    }

    /// Only times still ahead today are planned, unless the reminder repeats
    /// daily or belongs to the coming night (afterMidnight: the next 00:10).
    private static func add(_ planned: inout [UNNotificationRequest], _ id: String, at minute: Int, title: String, body: String,
                            repeats: Bool = false, afterMidnight: Bool = false, weekday: Int? = nil, category: String? = nil) {
        let now = Calendar.current.dateComponents([.hour, .minute], from: Date())
        let nowMinute = (now.hour ?? 0) * 60 + (now.minute ?? 0)
        // After midnight but before 6:00 the "coming night" reminder is the one ahead, not yesterday's.
        guard repeats || minute > nowMinute || (afterMidnight && nowMinute >= 6 * 60) else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.threadIdentifier = threadID
        if let category { content.categoryIdentifier = category }
        var when = DateComponents()
        when.hour = minute / 60
        when.minute = minute % 60
        when.weekday = weekday
        // The next matching time: later today, or after midnight for the coming night.
        let trigger = UNCalendarNotificationTrigger(dateMatching: when, repeats: repeats)
        planned.append(UNNotificationRequest(identifier: prefix + id, content: content, trigger: trigger))
    }

    /// Every day as one daily reminder, else one weekly reminder per chosen day.
    private static func addRepeating(_ planned: inout [UNNotificationRequest], _ id: String, at minute: Int, days: Int, title: String, body: String) {
        if days & everyDay == everyDay {
            add(&planned, id, at: minute, title: title, body: body, repeats: true)
            return
        }
        for weekday in 1...7 where has(days, weekday) {
            add(&planned, id + ".\(weekday)", at: minute, title: title, body: body, repeats: true, weekday: weekday)
        }
    }

    /// One reminder on the given day, skipped when its time has passed.
    private static func addOnce(_ planned: inout [UNNotificationRequest], _ id: String, day: Date, at minute: Int, title: String, body: String,
                                category: String? = nil, info: [String: String] = [:]) {
        let calendar = Calendar.current
        guard let fire = calendar.date(bySettingHour: minute / 60, minute: minute % 60, second: 0, of: day), fire > Date() else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.threadIdentifier = threadID
        if let category { content.categoryIdentifier = category }
        if !info.isEmpty { content.userInfo = info }
        let when = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
        let trigger = UNCalendarNotificationTrigger(dateMatching: when, repeats: false)
        planned.append(UNNotificationRequest(identifier: prefix + id, content: content, trigger: trigger))
    }

    /// Settings → Oznámení → Skrýt zdravotní údaje: the night's need, the
    /// water target and the pill's number stay out of the reminders.
    private static var hidesValues: Bool { PushRegistration.hideValuesOn }

    // MARK: - The pill

    /// The notification's category with "Hotovo" and "Za 30 min"
    /// (AppDelegate registers it and handles the answer).
    static let pillCategory = "aurin.pill"
    static let pillTakenAction = "aurin.pill.taken"
    static let pillSnoozeAction = "aurin.pill.snooze"
    private static let pillKey = "cycle.pill"

    /// The category under both prefixes: a pill reminder planned or shown before
    /// 2026-11 (legacyPrefix) keeps its buttons.
    static var pillNotificationCategories: [UNNotificationCategory] {
        [prefix, legacyPrefix].map { at in
            UNNotificationCategory(identifier: at + "pill", actions: [
                UNNotificationAction(identifier: at + "pill.taken", title: L10n.tr("Hotovo"), options: [.authenticationRequired]),
                UNNotificationAction(identifier: at + "pill.snooze", title: L10n.tr("Za 30 min"), options: [])
            ], intentIdentifiers: [], options: [])
        }
    }
    static func isPill(_ category: String) -> Bool { category == pillCategory || category == legacyPrefix + "pill" }
    static func isPillTaken(_ action: String) -> Bool { action == pillTakenAction || action == legacyPrefix + "pill.taken" }
    static func isPillSnooze(_ action: String) -> Bool { action == pillSnoozeAction || action == legacyPrefix + "pill.snooze" }

    struct StoredPill: Codable, Equatable {
        var on: Bool
        var minute: Int
        var inPause: Bool
        var packStart: String
        var active: Int
        /// The missed-pill question (nil from an older version: on).
        var missed: Bool? = nil
        /// The usual time the pill is logged, in minutes (nil: not known yet).
        var usual: Int? = nil
    }

    /// The cycle settings the reminder needs, kept on the phone so the
    /// reminders are planned without the server (nil: no pill reminder).
    /// `usual`: the time the pill is usually logged ("HH:MM", GET /app/api/cycle).
    static func storePill(_ settings: CycleSettings?, usual: String? = nil) {
        guard let settings, settings.contraception == "pill", let packStart = settings.packStart else {
            AccountFiles.forget(pillKey)
            return
        }
        let active = ["21+7": 21, "24+4": 24, "28": 28][settings.pillPack] ?? 21
        let stored = StoredPill(on: settings.pillReminder, minute: minutes(settings.pillReminderTime) ?? 21 * 60,
                                inPause: settings.pillReminderInPause, packStart: packStart, active: active,
                                missed: settings.pillMissed ?? true, usual: usual.flatMap(minutes))
        if let data = try? JSONEncoder().encode(stored) { AccountFiles.keep(data, key: pillKey) }
    }

    static func storedPill() -> StoredPill? {
        guard let data = AccountFiles.kept(pillKey) else { return nil }
        return try? JSONDecoder().decode(StoredPill.self, from: data)
    }

    /// The pill of the pack on `date` (1…active), 0 on a pause day, nil
    /// before the pack started. Packs are 28 days.
    static func pillNumber(on date: String, packStart: String, active: Int) -> Int? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        guard let d = f.date(from: date), let s = f.date(from: packStart), d >= s else { return nil }
        let index = Int((d.timeIntervalSince(s) / 86400).rounded()) % 28
        return index < active ? index + 1 : 0
    }

    /// "Za 30 minut": the same reminder once more (outside the "aurin."
    /// prefix, so planning the day keeps it).
    static func snoozePill(date: String, title: String, body: String) async {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.categoryIdentifier = pillCategory
        content.threadIdentifier = threadID
        content.userInfo = ["date": date]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 30 * 60, repeats: false)
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: pillSnoozeId, content: content, trigger: trigger))
    }

    private static let pillSnoozeId = "aurin-pill-snooze"

    /// When "Už máš dnešní prášek?" asks, in minutes after the pill day's
    /// midnight: an hour after the usual time, or after the reminder when that
    /// is later. Before 4:00 counts as the night after the day (24:30 = 00:30
    /// the next day), so a pill usually logged at 00:10 asks at 01:10.
    static func missedPillMinute(usual: Int, reminder: Int?) -> Int {
        let night = { (minute: Int) in (minute + 1440 - 240) % 1440 + 240 }
        return max(night(usual), reminder.map(night) ?? 0) + 60
    }

    /// Whether Today asks about the pill now (MissedPillCard): the question is
    /// on, today's pill is due and not logged, and its time has come.
    static func asksMissedPill(_ pill: PillDay?, now: Date = Date()) -> Bool {
        guard let pill, !pill.pause, pill.taken == nil, let stored = storedPill(), stored.missed ?? true else { return false }
        let usual = pill.usual.flatMap(minutes) ?? 20 * 60
        let at = missedPillMinute(usual: usual, reminder: stored.on ? stored.minute : nil)
        let c = Calendar.current.dateComponents([.hour, .minute], from: now)
        let minute = (c.hour ?? 0) * 60 + (c.minute ?? 0)
        // After midnight Today is already the next day: only the evening's own time counts.
        return minute >= at && at < 1440
    }

    /// The pill of `date` logged: its snooze and missed-pill question go.
    static func pillLogged(date: String) async {
        let center = UNUserNotificationCenter.current()
        let ids = await center.pendingNotificationRequests()
            .filter { isPill($0.content.categoryIdentifier) && $0.content.userInfo["date"] as? String == date }
            .map(\.identifier)
        center.removePendingNotificationRequests(withIdentifiers: ids)
    }

    /// Signing out or another account: no pill of the last one, and none of its reminders.
    static func forgetPill() {
        AccountFiles.forget(pillKey)
        let ids = (0..<8).flatMap { [prefix + "pill.\($0)", legacyPrefix + "pill.\($0)"] } + [pillSnoozeId, "loadwise-pill-snooze"]
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
        UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: requests.map(\.identifier).filter { $0.hasPrefix(missedPrefix) })
        }
    }

    /// The missed-pill questions, one per pill day ("aurin.pillMissed.2026-11-05").
    private static let missedPrefix = prefix + "pillMissed."

    /// "22:40" → 1360.
    static func minutes(_ clock: String) -> Int? {
        let parts = clock.split(separator: ":").compactMap { Int($0) }
        return parts.count == 2 ? parts[0] * 60 + parts[1] : nil
    }
}
