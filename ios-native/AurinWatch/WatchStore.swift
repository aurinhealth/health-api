import Foundation
import WatchConnectivity
import WatchKit
import WidgetKit

/// Today from the iPhone (App/WatchBridge.swift): the application context it
/// sends after every refresh, kept on the watch so the app opens with the last one.
@MainActor
final class WatchStore: NSObject, ObservableObject {
    static let shared = WatchStore()
    private static let savedKey = "watchSnapshot"

    @Published private(set) var snapshot: WatchSnapshot?
    /// The day neither the iPhone nor the server gave today when the watch
    /// last asked: the home page says "No connection" instead of "Getting today…".
    @Published private var failedDay: String?
    /// The iPhone in reach now (WCSession.isReachable, which isn't observed):
    /// what only it can do turns off without it (watch audit B2).
    @Published private(set) var phoneNear = false
    var todayFailed: Bool { failedDay == Self.localDate(Date()) }
    /// Settings → Apple Watch on the iPhone.
    @Published private(set) var settings: WatchSettings = UserDefaults.standard.data(forKey: WatchSettings.contextKey)
        .flatMap(WatchSettings.decode) ?? WatchSettings()

    override init() {
        super.init()
        // The sample day for the screenshots, nothing from the iPhone or the server.
        if WatchDemo.on {
            snapshot = WatchDemo.snapshot
            return
        }
        if let data = UserDefaults.standard.data(forKey: Self.savedKey) {
            snapshot = WatchSnapshot.decode(data)
        }
        // The day before, which older versions kept for the morning.
        UserDefaults.standard.removeObject(forKey: "watchSnapshotPrevious")
    }

    /// Today came without last night (the wearable has not synced it yet):
    /// until noon the home page says "Waiting for last night" with "–" for
    /// readiness, sleep and HRV, never the day before's (Today audit 20).
    var nightPending: Bool {
        if WatchDemo.on { return snapshot?.awaitingNight ?? false }
        guard let snapshot, snapshot.date == Self.localDate(Date()), snapshot.awaitingNight else { return false }
        return Date() < Self.noon()
    }

    /// Today at 12:00, when the night stops being awaited (WatchRoot redraws then).
    static func noon() -> Date {
        Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: Date()) ?? Date()
    }

    func start() {
        guard WCSession.isSupported(), !WatchDemo.on else { return }
        let session = WCSession.default
        guard session.delegate == nil else { ask(); return }
        session.delegate = self
        session.activate()
    }

    /// Woken in the background with Today from the iPhone (AurinWatchApp,
    /// backgroundTask .watchConnectivity): the session wasn't started there,
    /// as no view ran, so Today waited for the app to open and the watch face
    /// kept the old one (watch audit F2: strain 1.0 on the face, 1.5 in the
    /// app). Start it and stay up until it has handed everything over.
    func receivePending() async {
        guard WCSession.isSupported(), !WatchDemo.on else { return }
        let session = WCSession.default
        if session.delegate == nil {
            session.delegate = self
            session.activate()
        }
        let until = Date().addingTimeInterval(10)
        while Date() < until, session.activationState != .activated || session.hasContentPending {
            try? await Task.sleep(for: .milliseconds(200))
        }
        // The delegate hands Today over in a task of its own.
        try? await Task.sleep(for: .milliseconds(300))
    }

    /// The newest Today from the iPhone, when it is in reach; else, or when
    /// it has nothing for today, from the server with the watch's sign-in.
    func ask() {
        guard !WatchDemo.on else { return }
        // Today came from the iPhone a moment ago (it sends each change itself):
        // asking again only woke the iPhone, at every raise of the wrist.
        if let heard, Date().timeIntervalSince(heard) < Self.askAfter,
           snapshot?.date == Self.localDate(Date()) { return }
        guard WCSession.isSupported() else { Task { await fromServer() }; return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable else {
            Task { await fromServer() }
            return
        }
        session.sendMessage(["today": true], replyHandler: { reply in
            let data = reply[WatchSnapshot.contextKey] as? Data
            Task { @MainActor in
                if let data { WatchStore.shared.receive(data) }
                await WatchStore.shared.fromServer()
            }
        }, errorHandler: { _ in
            Task { @MainActor in await WatchStore.shared.fromServer() }
        })
    }

    private var loading = false
    /// When the iPhone last sent Today (its context or a reply), the same or new.
    private var heard: Date?
    /// The watch asks the iPhone again after this long.
    private static let askAfter: TimeInterval = 15 * 60

    /// Today from the server when the watch has none for today (WatchToday).
    func fromServer() async {
        let today = Self.localDate(Date())
        guard snapshot?.date != today, !loading, !WatchDemo.on else { return }
        guard WatchAPI.signedIn else {
            failedDay = today
            return
        }
        loading = true
        failedDay = nil
        defer { loading = false }
        guard let value = await WatchToday.load(over: snapshot), value.date == today, let data = value.encoded() else {
            if snapshot?.date != today { failedDay = today }
            return
        }
        receive(data)
    }

    /// Wakes the app shortly after the usual wake time (or 6:30) to fetch
    /// today before the first look at the watch (AurinWatchApp backgroundTask).
    func scheduleMorning() {
        let calendar = Calendar.current
        let now = Date()
        let wake = snapshot?.alarm?.nextWake(after: now)
            ?? calendar.nextDate(after: now, matching: DateComponents(hour: 6, minute: 30), matchingPolicy: .nextTime)
        guard let wake else { return }
        WKApplication.shared().scheduleBackgroundRefresh(withPreferredDate: wake.addingTimeInterval(10 * 60),
                                                         userInfo: Self.morningTask as NSString) { _ in }
    }

    static let morningTask = "today"

    func receive(_ data: Data?) {
        guard let data else {
            // The iPhone signed out.
            snapshot = nil
            GymStore.shared.clear()
            CoachStore.shared.clear()
            WatchAlarm.shared.signedOut()
            UserDefaults.standard.removeObject(forKey: Self.savedKey)
            ComplicationShelf.clear()
            WidgetCenter.shared.reloadAllTimelines()
            return
        }
        guard var value = WatchSnapshot.decode(data) else { return }
        heard = Date()
        if let snapshot, snapshot.date == value.date, snapshot.updated > value.updated { return }
        // A drink still waiting for Undo isn't in the iPhone's day yet.
        if let drink, var food = value.food {
            food.water = (food.water ?? 0) + drink.counted
            value.food = food
        }
        // The iPhone sends the same Today by context, reply and message: draw it once.
        if let snapshot, Self.same(snapshot, value) { return }
        if value.date == Self.localDate(Date()) { failedDay = nil }
        snapshot = value
        UserDefaults.standard.set(data, forKey: Self.savedKey)
        WatchAlarm.shared.schedule()
        // The watch face draws the same day (AurinWatchWidgets).
        ComplicationShelf.save(value)
        WidgetCenter.shared.reloadAllTimelines()
        // The next ride's or run's steps for the Workout complication.
        if let next = (value.week ?? []).first(where: { $0.date == value.date && !$0.done && $0.eventId != nil }) {
            PlanStore.shared.load(next)
        }
    }

    /// The same day apart from when it was sent.
    private static func same(_ a: WatchSnapshot, _ b: WatchSnapshot) -> Bool {
        var a = a
        a.updated = b.updated
        return a == b
    }

    func receive(settings data: Data) {
        guard let value = WatchSettings.decode(data) else { return }
        UserDefaults.standard.set(data, forKey: WatchSettings.contextKey)
        if settings != value { settings = value }
        WatchAlarm.shared.fromPhone(value.alarmOnWatch)
    }

    /// A drink from the Food page: shown at once, sent to the iPhone after a
    /// few seconds in which Undo takes it back (mockup 9), then now when it
    /// is in reach, else as soon as it is.
    func addWater(ml: Int, kind: String = "water", name: String? = nil, factor: Double = 1) {
        sendDrink()
        let before = snapshot?.food?.water ?? 0
        count(ml: Double(ml) * factor)
        let id = UUID()
        drink = Drink(id: id, ml: ml, kind: kind, name: name, counted: Double(ml) * factor)
        celebrate(before: before)
        // The celebration covers Undo while it plays.
        let seconds = WatchDemo.on ? 60 : Self.undoSeconds + (party.map(\.length) ?? 0)
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(seconds))
            guard WatchStore.shared.drink?.id == id else { return }
            WatchStore.shared.sendDrink()
        }
    }

    /// The water goal reached by a drink added here, once a day (DrinkGoalRule):
    /// a drink from the watch is not celebrated on the iPhone.
    @Published private(set) var party: WaterParty?

    private func celebrate(before: Double) {
        // Not yesterday's goal just after midnight, nor one the iPhone celebrated already.
        guard let s = snapshot, s.date == Self.localDate(WatchDemo.now), s.celebrated != true, let food = s.food, let after = food.water, let target = food.waterTarget,
              DrinkGoalRule.reaches(before: before, after: after, target: target), DrinkGoalRule.first(s.date) else { return }
        let party = WaterParty(scene: s.figure.flatMap(GoalScene.init(rawValue:)) ?? .whale, moves: s.figureMoves != false, ml: after, from: min(1, before / target))
        self.party = party
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(party.length))
            if WatchStore.shared.party?.start == party.start { WatchStore.shared.endParty() }
        }
    }

    func endParty() { party = nil }

    /// The drink just added, while Undo can still take it back.
    struct Drink: Equatable {
        let id: UUID
        let ml: Int
        let kind: String
        let name: String?
        let counted: Double
        var at = Date()
    }

    @Published private(set) var drink: Drink?
    static let undoSeconds = 5.0

    /// Undo: the drink never reaches the iPhone.
    func undoDrink() {
        guard let drink else { return }
        self.drink = nil
        party = nil
        count(ml: -drink.counted)
    }

    /// The drink waiting for Undo goes to the iPhone now (its time ran out,
    /// another drink came, or the app goes to the background).
    func sendDrink() {
        guard let drink else { return }
        self.drink = nil
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { return }
        let message = WatchAPI.owned([WatchSnapshot.waterKey: drink.ml, WatchSnapshot.drinkKindKey: drink.kind,
                                        WatchSnapshot.drinkAtKey: drink.at.timeIntervalSince1970,
                                        // The same drink when it goes twice (the iPhone got it, its answer got lost).
                                        WatchSnapshot.drinkIdKey: UUID().uuidString])
        if session.isReachable {
            session.sendMessage(message, replyHandler: { _ in }, errorHandler: { _ in
                WCSession.default.transferUserInfo(message)
            })
        } else {
            session.transferUserInfo(message)
        }
    }

    /// The water on the Food page and the drinks complications.
    private func count(ml: Double) {
        guard var value = snapshot, var food = value.food else { return }
        food.water = max(0, (food.water ?? 0) + ml)
        value.food = food
        value.updated = Date()
        keep(value)
    }

    /// A change made here (a drink, a moved alarm): kept, and the watch face
    /// draws it too, all its complications (Aurin through the day shows the alarm).
    private func keep(_ value: WatchSnapshot) {
        snapshot = value
        if let data = value.encoded() { UserDefaults.standard.set(data, forKey: Self.savedKey) }
        ComplicationShelf.save(value)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// The wake time the iPhone just saved, until its new Today comes.
    func moveAlarm(wake: String, scope: String) {
        guard var value = snapshot, var alarm = value.alarm else { return }
        switch scope {
        case "once":
            alarm.wake = wake
            alarm.wakeOnce = true
        case "weekend":
            alarm.weekend = wake
        default:
            alarm.work = wake
        }
        if scope != "once", let evening = alarm.evening, let day = W.day(evening),
           let morning = Calendar.current.date(byAdding: .day, value: 1, to: day),
           WatchAlarm.weekend(WatchStore.localDate(morning)) == (scope == "weekend") {
            alarm.wake = wake
            alarm.wakeOnce = false
        }
        value.alarm = alarm
        value.updated = Date()
        keep(value)
    }

    /// Made once, not on every redraw (the root view asks on each one); it
    /// follows the watch's time zone. DateFormatter is safe to share across threads.
    nonisolated(unsafe) static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .autoupdatingCurrent
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    nonisolated static func localDate(_ date: Date) -> String {
        dayFormatter.string(from: date)
    }
}

extension WatchStore: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let context = session.receivedApplicationContext
        let data = context[WatchSnapshot.contextKey] as? Data
        let gym = context[WatchGym.replyKey] as? Data
        let settings = context[WatchSettings.contextKey] as? Data
        let signIn = context[WatchSession.contextKey] as? Data
        let empty = context.isEmpty
        let near = session.isReachable
        Task { @MainActor in
            WatchStore.shared.phoneNear = near
            // As didReceiveApplicationContext: the iPhone's sign-out (an empty
            // context) that came while the watch app was closed clears it too.
            if WatchAPI.store(signIn) { GymStore.shared.accountChanged(); CoachStore.shared.clear() }
            if let settings { WatchStore.shared.receive(settings: settings) }
            if let gym { GymStore.shared.received(gym) }
            if data != nil || empty { WatchStore.shared.receive(data) }
            WatchStore.shared.ask()
            GymStore.shared.loadIfWaiting()
            // A gym workout started before the connection was up: the iPhone hears of it now.
            GymWorkout.shared.announce()
            // Sets saved here alone go to the iPhone now.
            GymStore.shared.sync()
            // What the iPhone's "Nahlásit problém" says about the watch.
            WatchReport.send()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        let data = applicationContext[WatchSnapshot.contextKey] as? Data
        let gym = applicationContext[WatchGym.replyKey] as? Data
        let settings = applicationContext[WatchSettings.contextKey] as? Data
        let signIn = applicationContext[WatchSession.contextKey] as? Data
        let empty = applicationContext.isEmpty
        Task { @MainActor in
            // No sign-in with Today: the iPhone signed out.
            if WatchAPI.store(signIn) { GymStore.shared.accountChanged(); CoachStore.shared.clear() }
            if let settings { WatchStore.shared.receive(settings: settings) }
            if let gym { GymStore.shared.received(gym) }
            if data != nil || empty { WatchStore.shared.receive(data) }
        }
    }

    /// The iPhone saved today's gym (Training mode, or a change from here), or the coach answers.
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        received(message)
    }

    /// The coach's answer, queued while the watch was out of reach.
    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        received(userInfo)
    }

    private nonisolated func received(_ message: [String: Any]) {
        let gym = message[WatchGym.replyKey] as? Data
        let progress = message[WatchCoach.progressKey] as? String
        let answer = message[WatchCoach.answerKey] as? Data
        let ended = message[WatchGym.endKey] as? Bool == true
        let open = message[WatchGym.openKey] as? Bool == true
        let discarded = message[WatchGym.discardKey] as? String
        let draft = (message[WatchGym.draftKey] as? Data).flatMap(WatchGym.Draft.decode)
        let rest = (message[WatchGym.restKey] as? Data).flatMap(WatchGym.Rest.decode)
        Task { @MainActor in
            if let rest, GymWorkout.shared.running { GymStore.shared.phoneRest = rest }
            if ended, GymWorkout.shared.running {
                // The gym screen ends it when open; closed, it ends here.
                if GymStore.shared.screenOpen {
                    GymStore.shared.endedOnPhone = true
                } else {
                    Task { await GymStore.shared.endWithoutScreen(at: nil, endedOnPhone: true) }
                }
            }
            if let discarded { GymStore.shared.discardedOnPhone(date: discarded) }
            if open { GymStore.shared.openFromPhone() }
            if let draft, GymWorkout.shared.running { GymStore.shared.phoneDraft = draft }
            if let gym { GymStore.shared.received(gym) }
            if let progress { CoachStore.shared.received(progress: progress) }
            if let answer { CoachStore.shared.received(answer: answer) }
        }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        let near = session.isReachable
        Task { @MainActor in WatchStore.shared.phoneNear = near }
        guard near else { return }
        Task { @MainActor in
            WatchStore.shared.ask()
            GymStore.shared.loadIfWaiting()
            GymWorkout.shared.announce()
            GymStore.shared.sync()
        }
    }
}
