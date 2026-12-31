import Foundation
import UIKit
import WatchConnectivity

/// Hands Today to the Apple Watch app (AurinWatch) over WatchConnectivity:
/// readiness, the night, resting HR and HRV with their history, and strain
/// (WatchShared/WatchSnapshot.swift). Called with WidgetBridge, so the watch
/// gets every new Today the widgets get. The history comes from Health, which
/// the bridge loads itself when the watch app is installed and it has none for the day.
@MainActor
final class WatchBridge: NSObject {
    static let shared = WatchBridge()

    private var today: TodaySnapshot?
    private var health: HealthSnapshot?
    private var training: TrainingSnapshot?
    /// The plans for the watch's plan page, and last night's stages by their day.
    private var plans: TrainingPlans?
    private var foodWork: (date: String, work: [WatchSnapshot.Food.Work])?
    private var night: (date: String, detail: NightDetail)?
    /// When the watch last got Today, for Settings → Apple Watch.
    private(set) var lastSent: Date?
    /// The profile's wake times for the watch's alarm (Settings → Sleep).
    private var profile: JSONObject?
    /// Stav sportovce when it pauses the gym (sick, injured), for the watch.
    private var paused: String?
    private var healthLoaded: Date?
    private var extrasAsked: Date?
    private var loadingHealth = false
    /// The gym days the watch works on (WatchGymBridge.swift).
    var gymDays: [String: GymDay] = [:]

    private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }

    /// From the app's launch (AppDelegate).
    func start() {
        guard let session, session.delegate == nil else { return }
        session.delegate = self
        session.activate()
    }

    func update(_ today: TodaySnapshot) {
        self.today = today
        send()
        loadHealthIfNeeded(for: today.date)
    }

    /// Health of the shown day from the app; only today's goes to the watch.
    func update(_ health: HealthSnapshot) {
        guard health.date == (today?.date ?? AppModel.localDate(Date())) else { return }
        self.health = health
        healthLoaded = Date()
        // Also loaded hourly here for the watch: the Health widgets stay as fresh.
        WidgetBridge.update(health: health)
        send()
    }

    /// This week's sessions for the watch's Training page.
    func update(_ training: TrainingSnapshot) {
        self.training = training
        send()
    }

    /// Food's split of the day's goal; only today's goes to the watch.
    func update(_ food: FoodSnapshot) {
        guard food.date == (today?.date ?? AppModel.localDate(Date())) else { return }
        let work = Self.work(food.targetParts)
        guard foodWork?.date != food.date || foodWork?.work != work else { return }
        foodWork = (food.date, work)
        send()
    }

    /// The workouts' part of the goal, one row done and one planned; the sport when it is one (as FoodHero names them).
    static func work(_ parts: FoodSnapshot.TargetParts?) -> [WatchSnapshot.Food.Work] {
        guard let parts else { return [] }
        return [("done", parts.workouts), ("planned", parts.planned)].compactMap { kind, kcal in
            guard kcal > 0 else { return nil }
            let sports = Set((parts.items ?? []).filter { $0.kind == kind }.map { FoodWeek.Day.Workout(kind: kind, type: $0.type).sport })
            let keys = ["Jízda": "ride", "Běh": "run", "Plavání": "swim", "Posilovna": "strength", "Chůze": "walk"]
            return WatchSnapshot.Food.Work(sport: sports.count == 1 ? sports.first.flatMap { keys[$0] } : nil, kcal: kcal, planned: kind == "planned")
        }
    }

    /// The plans after Training or a plan's page loaded or changed them.
    func update(_ plans: TrainingPlans) {
        guard plans != self.plans else { return }
        self.plans = plans
        send()
    }

    /// Stav sportovce after it loaded or changed: Sick and Injured take the
    /// watch's own gym away.
    func update(status: AthleteStatus?) {
        let paused = status.flatMap { ["sick", "injured"].contains($0.status) ? $0.status : nil }
        guard paused != self.paused else { return }
        self.paused = paused
        send()
    }

    /// The profile after Settings saved it: new wake times for the watch.
    func update(profile: JSONObject) {
        self.profile = profile
        send()
    }

    func clear() {
        // A load still under way belonged to the account that left (loadHealthIfNeeded).
        account += 1
        profile = nil
        today = nil
        health = nil
        training = nil
        plans = nil
        foodWork = nil
        night = nil
        healthLoaded = nil
        extrasAsked = nil
        gymDays = [:]
        lastContext = nil
        // Not connected yet: the watch hears of the sign-out once it is (activationDidCompleteWith).
        guard let session, session.activationState == .activated else { clearPending = true; return }
        clearPending = false
        try? session.updateApplicationContext([:])
    }

    private var clearPending = false
    /// Counts sign-outs: what a load brings back after one is the last account's.
    private var account = 0

    private var watchReady: Bool {
        guard let session, session.activationState == .activated else { return false }
        // Step by step: Xcode 27.1's optimiser crashed on a one-line && getter (#760).
        guard Self.inBuild, session.isPaired else { return false }
        return session.isWatchAppInstalled
    }

    /// The 90 days of resting HR and HRV live in Health only: loaded once an
    /// hour while the watch app is installed and the app is open. In the
    /// background (HealthKit wakes, the refresh task) once a day: the history
    /// changes with the night, and each load was two requests on the radio.
    private func loadHealthIfNeeded(for date: String) {
        guard watchReady, !loadingHealth else { return }
        let background = UIApplication.shared.applicationState != .active
        // Woken without the app: the history the app saved today will do.
        if background, health == nil, let saved = SnapshotCache.load(HealthSnapshot.self, key: "health")?.value, saved.date == date {
            health = saved
        }
        let fresh = healthLoaded.map { Date().timeIntervalSince($0) < 3600 } ?? false
        // Health came with its own page: the plans and the night's stages are still asked for, once an hour.
        let missing = (plans == nil || night?.date != date) && !(extrasAsked.map { Date().timeIntervalSince($0) < 3600 } ?? false)
        if let health, health.date == date, background || (fresh && !missing) { return }
        loadingHealth = true
        extrasAsked = Date()
        let started = account
        Task { @MainActor in
            defer { loadingHealth = false }
            let api = AppModel.live?.api ?? APIClient()
            guard api.hasSession else { return }
            // The week for the Training page (when the app has not loaded it
            // yet), the wake times and health: at once, not one after another.
            async let profileLoad = api.profile()
            async let healthLoad = api.health()
            let needsPlans = plans == nil, needsNight = night?.date != date
            async let plansLoad = needsPlans ? try? await api.trainingPlans() : nil
            // The night's stages once a day, only once Health has the night.
            async let nightLoad = needsNight ? try? await api.night(date: date) : nil
            let week = training == nil ? try? await api.training() : nil
            let loadedPlans = await plansLoad
            let loadedNight = await nightLoad
            let loadedProfile = try? await profileLoad
            let loaded = try? await healthLoad
            // Signed out meanwhile: nothing of that account goes to the watch or the widgets.
            guard started == account, api.hasSession else { return }
            if let week { training = week }
            if let loadedPlans { plans = loadedPlans }
            if let loadedNight, loadedNight.night?.segments?.isEmpty == false { night = (date, loadedNight) }
            if let loadedProfile { profile = loadedProfile }
            guard let loaded else { send(); return }
            update(loaded)
        }
    }

    private var pending: Task<Void, Never>?

    /// The wake times as the watch has them.
    var currentAlarm: WatchSnapshot.Alarm? {
        today.flatMap { Self.snapshot($0, health: health, training: training, profile: profile, plans: plans, night: stages(on: $0.date), work: work(on: $0.date)).alarm }
    }

    /// Today, health and the week come one after another on a refresh: sent
    /// once, half a second after the last of them, not three times.
    private func send() {
        pending?.cancel()
        pending = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(500))
            guard !Task.isCancelled else { return }
            sendContext()
        }
    }

    /// A glass of water from the watch's Food page: through the app's outbox
    /// when it runs (Today reloads and comes back to the watch), else through the
    /// outbox file (keepAndSend).
    func addWater(ml: Int, kind: String = "water", at: Date = Date(), requestId: String? = nil) async {
        let kind = DrinkKind.find(kind) == nil ? "water" : kind
        // Never in the future (a watch clock ahead of the iPhone's).
        let at = min(at, Date())
        if let model = AppModel.live {
            model.addDrinkToday(ml: ml, kind: kind, at: at, requestId: requestId)
            return
        }
        await Self.keepAndSend(AppModel.drinkItem(ml: ml, kind: kind, date: AppModel.localDate(at), at: at, requestId: requestId), api: APIClient())
    }

    /// A write while the app's model does not run: kept in the outbox file
    /// first, then sent. Without signal, on a server error or with an expired
    /// session it stays there and the app sends it when it opens. The server
    /// takes a second send of the same requestId as the first one.
    static func keepAndSend(_ item: OutboxItem, api: APIClient) async {
        // Signed out ("Odhlásit se" forgets the account): it is no one's and never goes to the next one.
        guard item.owner != nil || api.hasSession else { return }
        OutboxStore.save(OutboxStore.load() + [item])
        guard api.hasSession else { return }
        do {
            _ = try await api.sendQueued(item)
        } catch {
            if case .reject = WriteVerdict.of(error) {} else { return }
        }
        // The app opened meanwhile: its queue read the file and settles the item itself.
        guard AppModel.live == nil else { return }
        OutboxStore.save(OutboxStore.load().filter { $0.id != item.id })
    }

    /// Food → Drinks: the favourite drinks in their usual glasses, for the watch.
    static func watchDrinks() -> [WatchSnapshot.Drink] {
        DrinkPrefs.shelf().compactMap { preset in
            guard let kind = DrinkKind.find(preset.kind) else { return nil }
            return WatchSnapshot.Drink(kind: preset.kind, ml: preset.ml, name: L10n.tr(preset.label), symbol: kind.symbol, factor: kind.factor,
                                       picture: DrinkChoice.find(preset.drink)?.picture)
        }
    }

    /// Today and today's gym (WatchGymBridge.swift) as the application context.
    func sendContext() {
        guard watchReady, let session else { return }
        var context: [String: Any] = [:]
        var alarm: WatchSnapshot.Alarm?
        var sentSnapshot: WatchSnapshot?
        if let today {
            let snapshot = full(today)
            alarm = snapshot.alarm
            sentSnapshot = snapshot
            if let data = snapshot.encoded() { context[WatchSnapshot.contextKey] = data }
        }
        // The iPhone's backup for the watch's alarm follows the wake times;
        // a moved backup goes to the watch, which says when it rings.
        let backup = SystemAlarm.backupTime
        Task {
            await updateAlarmBackup(alarm)
            if SystemAlarm.backupTime != backup { sendContext() }
        }
        if let gym = gymContext { context[WatchGym.replyKey] = gym }
        guard !context.isEmpty else { return }
        var settings = Self.settings
        (settings.restSets, settings.restExercises) = Self.restSettings
        (settings.lastGym, settings.lastGymExercises) = Self.lastGym
        settings.alarmBackup = backup
        settings.trainingPaused = paused
        context[WatchSettings.contextKey] = settings.encoded()
        if let signIn = Self.signIn()?.encoded() { context[WatchSession.contextKey] = signIn }
        // The same Today again (a refresh with nothing new; only the time it
        // was made differs): the watch already has it. Sent, it woke the watch
        // in the background just to throw it away.
        let rest = [WatchGym.replyKey, WatchSettings.contextKey, WatchSession.contextKey].map { context[$0] as? Data }
        var unchanged = sentSnapshot
        unchanged?.updated = lastContext?.snapshot?.updated ?? .distantPast
        if let lastContext, lastContext.snapshot == unchanged, lastContext.rest == rest,
           !session.applicationContext.isEmpty {
            lastSent = Date()
            return
        }
        do {
            try session.updateApplicationContext(context)
            lastContext = (sentSnapshot, rest)
            // Only a context that went out counts as sent (Settings → Apple Watch says when).
            lastSent = Date()
        } catch {
            lastContext = nil
        }
    }

    /// What the watch got last (sendContext), to leave out the same again.
    private var lastContext: (snapshot: WatchSnapshot?, rest: [Data?])?

    /// Training mode started here: a watch app that is running opens the gym too.
    func openWatchGym() {
        guard let session, session.activationState == .activated, session.isWatchAppInstalled, session.isReachable else { return }
        session.sendMessage([WatchGym.openKey: true], replyHandler: nil, errorHandler: nil)
    }

    /// Training mode finished on the iPhone: the watch ends its workout and saves it.
    func endWatchGym() {
        guard let session, session.activationState == .activated, session.isWatchAppInstalled else { return }
        let message: [String: Any] = [WatchGym.endKey: true]
        if session.isReachable {
            session.sendMessage(message, replyHandler: nil) { _ in WCSession.default.transferUserInfo(message) }
        } else {
            session.transferUserInfo(message)
        }
    }

    /// The session cookie for the watch's own requests (WatchShared/WatchSession.swift).
    static func signIn() -> WatchSession? {
        let api = AppModel.live?.api ?? APIClient()
        guard api.hasSession,
              let cookie = HTTPCookieStorage.shared.cookies(for: api.baseURL)?.first(where: { $0.name == APIClient.sessionCookie })
        else { return nil }
        let server = api.baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return WatchSession(server: server, name: cookie.name, value: cookie.value,
                            expires: api.baseURL.host().flatMap(SessionKeychain.expires) ?? cookie.expiresDate,
                            apiLevel: APIClient.apiLevel, language: L10n.watchLanguage, imperial: Units.imperial,
                            foodWeek: WeekTarget.header(),
                            account: Outbox.account)
    }

    /// Settings → Apple Watch, kept on the iPhone and sent with every Today.
    static var settings: WatchSettings {
        get { UserDefaults.standard.data(forKey: WatchSettings.contextKey).flatMap(WatchSettings.decode) ?? WatchSettings() }
        set {
            UserDefaults.standard.set(newValue.encoded(), forKey: WatchSettings.contextKey)
            shared.sendContext()
        }
    }

    /// Settings → Apple Watch: paired, the app installed, in reach now.
    var watchState: (paired: Bool, installed: Bool, reachable: Bool) {
        guard let session, session.activationState == .activated else { return (false, false, false) }
        let installed = Self.inBuild ? session.isWatchAppInstalled : false
        return (session.isPaired, installed, session.isReachable)
    }

    /// The build carries the Apple Watch app. The testers' TestFlight build
    /// leaves it out (ios-testflight.yml) and says so in its Info.plist
    /// (AurinNoWatchApp), and then no Apple Watch setting shows. Not the
    /// bundle's Watch folder: TestFlight and the App Store install the watch
    /// app on the watch on its own and leave that folder out on the iPhone, so
    /// build 544.1 with the watch app hid Settings → Apple Watch and sent the
    /// watch no Today and no gym plan (Petr 2026-11-08).
    static let inBuild = Bundle.main.object(forInfoDictionaryKey: "AurinNoWatchApp") as? Bool != true

    /// What the watch app last said about itself (AurinWatch/WatchReport.swift),
    /// for "Nahlásit problém"; nil before a watch app that sends it.
    var watchDiagnostics: WatchDiagnostics? {
        guard let session, session.activationState == .activated,
              let data = session.receivedApplicationContext[WatchDiagnostics.contextKey] as? Data else { return nil }
        return WatchDiagnostics.decode(data)
    }

    /// Today for the watch. Woken in the background the app has no plans, night
    /// or food split yet: what the watch was last sent of them stays, not gone from its pages.
    private func full(_ today: TodaySnapshot) -> WatchSnapshot {
        let night = stages(on: today.date), work = work(on: today.date)
        var s = Self.snapshot(today, health: health, training: training, profile: profile, plans: plans, night: night, work: work)
        guard plans == nil || night == nil || work == nil,
              let last = (session?.applicationContext[WatchSnapshot.contextKey] as? Data).flatMap(WatchSnapshot.decode) else { return s }
        if plans == nil, let plan = last.plan { s.plan = plan }
        guard last.date == s.date else { return s }
        if night == nil, let timeline = last.sleep?.timeline, last.sleep?.minutes == s.sleep?.minutes { s.sleep?.timeline = timeline }
        if work == nil, let parts = last.food?.work, last.food?.target == s.food?.target { s.food?.work = parts }
        return s
    }

    /// The saved Today when the app was woken only for the watch.
    private func restore() {
        if today == nil, let saved = SnapshotCache.load(TodaySnapshot.self, key: "today")?.value,
           saved.date == AppModel.localDate(Date()) {
            today = saved
        }
        if training == nil { training = SnapshotCache.load(TrainingSnapshot.self, key: "training")?.value }
        if health == nil, let saved = SnapshotCache.load(HealthSnapshot.self, key: "health")?.value,
           saved.date == today?.date {
            health = saved
        }
    }

    private func work(on date: String) -> [WatchSnapshot.Food.Work]? { foodWork.flatMap { $0.date == date ? $0.work : nil } }
    private func stages(on date: String) -> NightDetail? { night.flatMap { $0.date == date ? $0.detail : nil } }

    /// The plan's card on the iPhone: the running plan, else the saved race.
    static func plan(_ plans: TrainingPlans?, event: TrainingSnapshot.Event?) -> WatchSnapshot.Plan? {
        let card = (plans?.active ?? plans?.activeGym).map { PlanCardData(active: $0, event: event) }
            ?? event.flatMap { plans == nil ? PlanCardData(event: $0, sample: false) : PlanCardData(saved: $0) }
        return card.map { WatchSnapshot.Plan(name: $0.name, line: $0.line, raceDate: $0.raceDate, weeks: $0.weeks, picture: $0.picture.rawValue) }
    }

    static func snapshot(_ today: TodaySnapshot, health: HealthSnapshot?, training: TrainingSnapshot? = nil, profile: JSONObject? = nil,
                         plans: TrainingPlans? = nil, night detail: NightDetail? = nil, work: [WatchSnapshot.Food.Work]? = nil) -> WatchSnapshot {
        let day = { (points: [Point]) in points.map { WatchSnapshot.Day(date: $0.date, value: $0.value) } }
        let night = health?.sleep.night.flatMap { $0.date == today.date ? $0 : nil }
        let sleep = today.sleep.map { s in
            WatchSnapshot.Sleep(minutes: s.minutes, need: s.need.map { Double($0) } ?? health.map { Double($0.sleep.need) },
                                start: s.start.map(clock), end: s.end.map(clock),
                                deep: night?.stages?.deep, rem: night?.stages?.rem, light: night?.stages?.light,
                                nights: day(health?.sleep.week ?? []),
                                timeline: detail?.night?.segments.map { $0.map { WatchSnapshot.Sleep.Stage(type: $0.type, from: $0.s, to: $0.e) } })
        }
        // Health's newest value only when it is today's: another day's would read as this morning's.
        let sameDay = health?.date == today.date ? health : nil
        let rhrSeries = health?.restingHR?.series ?? today.restingHR?.series ?? []
        let restingHR = (today.restingHR != nil || !rhrSeries.isEmpty) ? WatchSnapshot.Metric(
            value: today.restingHR?.value ?? sameDay?.restingHR?.value,
            low: today.restingHR?.low ?? today.restingHR?.baseline.map { $0 - 2 },
            high: today.restingHR?.high ?? today.restingHR?.baseline.map { $0 + 2 },
            series: day(rhrSeries)) : nil
        let hrvSeries = health?.hrv?.series ?? today.hrv?.series ?? []
        let hrv = (today.hrv != nil || !hrvSeries.isEmpty) ? WatchSnapshot.Metric(
            value: today.hrv?.value ?? sameDay?.hrv?.value,
            low: today.hrv?.low ?? health?.hrv?.low, high: today.hrv?.high ?? health?.hrv?.high,
            series: day(hrvSeries)) : nil
        let next = today.plan.first { $0.kind == "workout" && !$0.done }
        let strain = WatchSnapshot.Strain(score: today.strain.score, low: today.strain.target?.low, high: today.strain.target?.high,
                                          training: today.strain.training, movement: today.strain.movement,
                                          planned: today.strainStillPlanned, nextTitle: next?.title, nextTime: next?.time, nextNote: next?.steady)
        let week = training?.sessions?.filter { $0.status != "missed" }.map {
            WatchSnapshot.Session(date: $0.date, time: $0.time, title: $0.title, sport: $0.sport, minutes: $0.minutes, done: $0.status == "done",
                                  eventId: $0.eventId, after: $0.after, next: $0.next, race: $0.race)
        }
        let n = today.nutrition
        let macro = { (m: TodaySnapshot.Macro) in WatchSnapshot.Macro(eaten: m.eaten, target: m.target, limit: m.limit) }
        let food = WatchSnapshot.Food(kcal: n.kcal, target: n.target, carbs: macro(n.carbs), protein: macro(n.protein), fat: macro(n.fat),
                                      water: n.water.ml, waterTarget: n.water.target,
                                      // Until Food loads, the workouts as one sum.
                                      work: work ?? n.trainingBonus.flatMap { $0 > 0 ? [WatchSnapshot.Food.Work(sport: nil, kcal: $0, planned: false)] : nil })
        let figure = DrinkFigureKind.from(UserDefaults.standard.string(forKey: DrinkFigureKind.storageKey) ?? "")
        let tonight = health?.sleep.tonight
        let wakeText = { (key: String) in profile?[key]?.string.flatMap { $0.isEmpty ? nil : $0 } }
        let alarm = (profile != nil || tonight != nil) ? WatchSnapshot.Alarm(
            work: wakeText("wakeTime"), weekend: wakeText("wakeTimeWeekend"),
            workDays: AlarmDays.mask(profile?["wakeDays"], fallback: AlarmDays.work),
            weekendDays: AlarmDays.mask(profile?["wakeDaysWeekend"], fallback: AlarmDays.weekend),
            evening: tonight?.date, wake: tonight?.wake.map(clock), wakeOnce: tonight?.wakeOnce,
            bedtime: tonight?.bedtime.map(clock), inBed: tonight?.inBed, sleep: tonight?.sleep ?? tonight?.need,
            others: OtherAlarm.list(profile?["wakeAlarms"]).map { .init(time: $0.time, days: $0.days) }) : nil
        let before = ISODay.shift(today.date, -1)
        let yesterday = health?.readiness.history.last { $0.date == before }.map { Int($0.value.rounded()) }
        // Whole seconds: a fraction can come back a hair different from JSON.
        let ready = today.recoveryTime?.ready.map { Date(timeIntervalSince1970: $0.timeIntervalSince1970.rounded()) }
        return WatchSnapshot(date: today.date, updated: Date(), language: L10n.watchLanguage,
                             readiness: today.readiness.score, zone: today.readiness.zone, learningDays: today.readiness.learningDays,
                             numbersLine: today.readiness.numbersLine, numbersOff: today.readiness.numbersOff,
                             yesterday: yesterday, ready: ready, plan: plan(plans, event: training?.event),
                             headline: today.summary?.headline, summary: today.summary?.text,
                             sleep: sleep, restingHR: restingHR, hrv: hrv, strain: strain, steps: today.steps.today,
                             week: week, food: food, alarm: alarm, imperial: Units.imperial, drinks: watchDrinks(),
                             figure: figure.rawValue, figureMoves: UserDefaults.standard.object(forKey: DrinkFigureKind.animateKey) as? Bool ?? true,
                             celebrated: DrinkGoalRule.celebrated(today.date))
    }

    /// "23:05" from an ISO time or a clock time.
    private static func clock(_ value: String) -> String {
        if let date = ISO8601DateFormatter().date(from: value) ?? ISO8601DateFormatter.withFraction.date(from: value) {
            let formatter = DateFormatter()
            formatter.dateFormat = "H:mm"
            return formatter.string(from: date)
        }
        // "07:02" as the app writes it: "7:02".
        return value.hasPrefix("0") && value.count == 5 ? String(value.dropFirst()) : value
    }
}

private extension ISO8601DateFormatter {
    static var withFraction: ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }
}

extension WatchBridge: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        Task { @MainActor in
            // A sign-out before the connection was up reaches the watch now.
            if clearPending { clear() }
            restore()
            send()
        }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}

    /// Another watch was paired: the new one gets the snapshot too.
    nonisolated func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }

    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        Task { @MainActor in
            restore()
            send()
            if let date = today?.date { loadHealthIfNeeded(for: date) }
        }
    }

    /// The watch app opened and asks for the newest data, the day's gym
    /// plan, or sends a set it finished.
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        // Written on the watch for another account than the one signed in now
        // (a drink, a set): it goes nowhere, as the queued way (didReceiveUserInfo).
        if let owner = message[WatchSession.accountKey] as? Int, let current = Outbox.account, owner != current {
            replyHandler(["ok": false])
            return
        }
        let gymDate = message[WatchGym.requestKey] as? String
        let done = (message[WatchGym.doneKey] as? Data).flatMap(WatchGym.Done.decode)
        let rated = (message[WatchGym.ratedKey] as? Data).flatMap(WatchGym.Rated.decode)
        let change = (message[WatchGym.changeKey] as? Data).flatMap(WatchGym.Change.decode)
        let options = (message[WatchGym.optionsKey] as? Data).flatMap(WatchGym.OptionsRequest.decode)
        let sheet = (message[WatchGym.sheetKey] as? Data).flatMap(WatchGym.Sheet.decode)
        let partDone = (message[WatchGym.partDoneKey] as? Data).flatMap(WatchGym.PartDone.decode)
        let start = (message[WatchGym.startKey] as? Data).flatMap(WatchGym.Start.decode)
        let discard = message[WatchGym.discardKey] as? String
        let water = message[WatchSnapshot.waterKey] as? Int
        let drinkKind = message[WatchSnapshot.drinkKindKey] as? String ?? "water"
        let drinkAt = (message[WatchSnapshot.drinkAtKey] as? Double).map(Date.init(timeIntervalSince1970:)) ?? Date()
        let drinkId = message[WatchSnapshot.drinkIdKey] as? String
        let alarmChange = (message[WatchSnapshot.AlarmChange.key] as? Data).flatMap(WatchSnapshot.AlarmChange.decode)
        let onWatch = message[WatchSnapshot.alarmOnWatchKey] as? Bool
        let alarmStopped = message[WatchSnapshot.alarmStoppedKey] as? Bool == true
        let alarmSnoozed = message[WatchSnapshot.alarmSnoozedKey] as? Date
        let coach = (message[WatchCoach.askKey] as? Data).flatMap(WatchCoach.Ask.decode)
        let live = (message[WatchGym.liveKey] as? Data).flatMap(WatchGym.Live.decode)
        let gymEnded = message[WatchGym.watchEndKey] as? Bool == true
        let rest = (message[WatchGym.restKey] as? Data).flatMap(WatchGym.Rest.decode)
        let draft = (message[WatchGym.draftKey] as? Data).flatMap(WatchGym.Draft.decode)
        let plan = (message[WatchPlan.requestKey] as? Data).flatMap { try? JSONDecoder().decode(WatchPlan.Request.self, from: $0) }
        // What the watch writes into the day: nowhere when signed out, as the queued way.
        let writes = [WatchGym.doneKey, WatchGym.ratedKey, WatchGym.changeKey, WatchGym.sheetKey, WatchGym.partDoneKey,
                      WatchGym.startKey, WatchGym.discardKey, WatchSnapshot.waterKey].contains { message[$0] != nil }
        Task { @MainActor in
            if writes, Outbox.account == nil, !(AppModel.live?.api ?? APIClient()).hasSession {
                replyHandler(["ok": false])
                return
            }
            if let plan {
                let steps = await planSteps(plan)
                replyHandler(steps?.encoded().map { [WatchPlan.replyKey: $0] } ?? [:])
                return
            }
            if let live {
                LiveWorkout.shared.watch(live)
                replyHandler(["ok": true])
                return
            }
            if gymEnded {
                LiveWorkout.shared.watchEnded()
                replyHandler(["ok": true])
                return
            }
            if let rest {
                NotificationCenter.default.post(name: .watchRest, object: rest)
                replyHandler(["ok": true])
                return
            }
            if let draft {
                NotificationCenter.default.post(name: .watchDraft, object: draft)
                replyHandler(["ok": true])
                return
            }
            if let coach {
                // The answer takes longer than a reply waits: it comes as its own message.
                replyHandler(["ok": true])
                await askCoach(coach)
                return
            }
            if let alarmChange {
                let ok = await applyAlarm(alarmChange)
                replyHandler(["ok": ok])
                return
            }
            if let onWatch {
                await alarmOnWatch(onWatch)
                replyHandler(["ok": true])
                sendContext()
                return
            }
            if alarmStopped || alarmSnoozed != nil {
                replyHandler(["ok": true])
                await watchAlarm(stopped: alarmStopped, snoozedUntil: alarmSnoozed)
                return
            }
            if let water {
                await addWater(ml: water, kind: drinkKind, at: drinkAt, requestId: drinkId)
                replyHandler(["ok": true])
                return
            }
            if let partDone {
                applyGym(partDone)
                replyHandler(["ok": true])
                return
            }
            if let start {
                let gym = await startGym(start)
                replyHandler(gym?.encoded().map { [WatchGym.replyKey: $0] } ?? [:])
                return
            }
            if let discard {
                replyHandler(["ok": true])
                await discardGym(date: discard)
                return
            }
            if let sheet {
                await applyGym(sheet: sheet) { gym in
                    replyHandler(gym.encoded().map { [WatchGym.replyKey: $0, "ok": true] } ?? ["ok": true])
                }
                return
            }
            if let change {
                await applyGym(change) { gym in
                    replyHandler(gym?.encoded().map { [WatchGym.replyKey: $0] } ?? [:])
                }
                return
            }
            if let options {
                let list = await gymOptions(options)
                replyHandler((try? JSONEncoder().encode(list)).map { [WatchGym.optionsKey: $0] } ?? [:])
                return
            }
            if let gymDate {
                let gym = await loadGym(date: gymDate)
                replyHandler(gym?.encoded().map { [WatchGym.replyKey: $0] } ?? [:])
                return
            }
            // Answered once the set is in the day here, before the server's save.
            if let done {
                await applyGym(done) { replyHandler(["ok": true]) }
                return
            }
            if let rated {
                await applyGym(rated) { replyHandler(["ok": true]) }
                return
            }
            restore()
            // In the morning the iPhone may not have opened Aurin yet: it
            // loads today itself, so the watch doesn't wait on yesterday.
            if today?.date != AppModel.localDate(Date()) { await loadTodayForWatch() }
            if let today, let data = full(today).encoded() {
                replyHandler([WatchSnapshot.contextKey: data])
            } else {
                replyHandler([:])
            }
        }
    }

    /// Today, the week and health from the server, when the app has none for
    /// today: all three at once (each takes seconds), not one after another,
    /// so the answer reaches the watch before its message gives up.
    private func loadTodayForWatch() async {
        let api = AppModel.live?.api ?? APIClient()
        guard api.hasSession else { return }
        async let todayLoad = api.today()
        async let weekLoad = api.training()
        async let healthLoad = api.health()
        guard let loaded = try? await todayLoad else { return }
        today = loaded
        if let week = try? await weekLoad { training = week }
        if let fresh = try? await healthLoad, fresh.date == loaded.date {
            health = fresh
            healthLoaded = Date()
        }
    }

    /// A ride's, run's or swim's steps for its detail on the watch.
    private func planSteps(_ request: WatchPlan.Request) async -> WatchPlan? {
        let api = AppModel.live?.api ?? APIClient()
        // As Training's session detail asks (PlannedWorkoutView): the day only for today's.
        let today = request.date == AppModel.localDate(Date())
        guard let planned = try? await api.plannedWorkout(eventId: request.eventId, date: today ? request.date : nil) else { return nil }
        let workout = planned.workout
        let swim = workout.sport == "swim"
        var steps: [WatchPlan.Step] = []
        for block in workout.steps ?? [] {
            for (i, s) in (block.steps ?? []).enumerated() {
                steps.append(WatchPlan.step(seconds: s.durationSeconds, low: s.percentLow, high: s.percentHigh, note: s.note, intensity: s.intensity,
                                            meters: s.meters, rest: s.rest == true, swim: swim, english: L10n.watchLanguage == "en",
                                            repeats: max(1, block.repeats ?? 1), first: i == 0,
                                            watts: (s.wattsLow, s.wattsHigh), pace: (s.paceSlow, s.paceFast), hr: (s.hrLow, s.hrHigh)))
            }
        }
        // Without steps too: a brick's steady leg goes to the watch as one multisport workout.
        return WatchPlan(name: workout.name, minutes: workout.duration_minutes.map { Int($0.rounded()) }, steps: steps,
                         openWater: swim && workout.environment == "outdoor" ? true : nil,
                         indoor: !swim && workout.environment == "indoor" ? true : nil)
    }

    /// A set, a drink or the alarm's place sent while the iPhone was out of reach.
    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        // Queued on the watch for another account than the one signed in now:
        // it is that account's, so it goes nowhere (unknown on either side counts as the same).
        if let owner = userInfo[WatchSession.accountKey] as? Int, let current = Outbox.account, owner != current { return }
        let done = (userInfo[WatchGym.doneKey] as? Data).flatMap(WatchGym.Done.decode)
        let rated = (userInfo[WatchGym.ratedKey] as? Data).flatMap(WatchGym.Rated.decode)
        let water = userInfo[WatchSnapshot.waterKey] as? Int
        let drinkKind = userInfo[WatchSnapshot.drinkKindKey] as? String ?? "water"
        let drinkAt = (userInfo[WatchSnapshot.drinkAtKey] as? Double).map(Date.init(timeIntervalSince1970:)) ?? Date()
        let drinkId = userInfo[WatchSnapshot.drinkIdKey] as? String
        let onWatch = userInfo[WatchSnapshot.alarmOnWatchKey] as? Bool
        let alarmStopped = userInfo[WatchSnapshot.alarmStoppedKey] as? Bool == true
        let alarmSnoozed = userInfo[WatchSnapshot.alarmSnoozedKey] as? Date
        let gymEnded = userInfo[WatchGym.watchEndKey] as? Bool == true
        // The watch's gym workout, started while this iPhone was out of reach.
        let live = (userInfo[WatchGym.liveKey] as? Data).flatMap(WatchGym.Live.decode)
        let partDone = (userInfo[WatchGym.partDoneKey] as? Data).flatMap(WatchGym.PartDone.decode)
        Task { @MainActor in
            // Signed out ("Odhlásit se" forgets the account): it goes nowhere either,
            // kept it would go to whichever account signs in next. An expired session
            // keeps the account, so its writes wait for the next sign-in as before.
            guard Outbox.account != nil || (AppModel.live?.api ?? APIClient()).hasSession else { return }
            if let partDone { applyGym(partDone) }
            if let live, !gymEnded { LiveWorkout.shared.watch(live) }
            if let done { await applyGym(done) }
            if gymEnded { LiveWorkout.shared.watchEnded() }
            if let rated { await applyGym(rated) }
            if let water { await addWater(ml: water, kind: drinkKind, at: drinkAt, requestId: drinkId) }
            if let onWatch { await alarmOnWatch(onWatch) }
            if alarmStopped || alarmSnoozed != nil { await watchAlarm(stopped: alarmStopped, snoozedUntil: alarmSnoozed) }
        }
    }
}
