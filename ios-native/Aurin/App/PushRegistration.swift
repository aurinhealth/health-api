import UIKit
@preconcurrency import UserNotifications

// The morning readiness push ("Připravenost 72, dnes klidně intervaly"),
// sent by the server (src/push.js) once a day after the night's data arrives,
// and the coach's own message (src/coach-push.js), at most one a day, some with
// "Vyměnit" and "Nechat". The phone hands the server its APNs device token
// while notifications are allowed and Settings → Oznámení → Ranní připravenost
// or Kouč is on; otherwise, and on "Odhlásit se", the token is removed from the
// server again. Which of the two the phone wants, the server keeps too.

/// Receives the device token from iOS (AurinApp's delegate adaptor) and
/// the answers to the pill reminder ("Vzato", "Za 30 minut").
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// The same server and session cookie as AppModel's client (shared cookie storage).
    private let api = APIClient()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // Water off for a new install only (before anything reads the switches).
        Reminders.adoptNewDefaults()
        // Every launch asks for the token again; it is sent only when it changed.
        let client = self.api
        // Health data paused (also on another device) answers 403 health_paused:
        // Apple Health stops; the app notes the pause when it opens (checkSetup).
        client.onHealthPaused = {
            Task { @MainActor in
                if let model = AppModel.live, model.phase == .signedIn { model.notePaused(true) } else { AppleHealth.shared.pauseForHealthData() }
            }
        }
        // No health consent yet (403 health_consent_required): Apple Health sends the
        // same days again later; the app asks for the consent (checkSetup).
        client.onHealthConsentRequired = {
            Task { @MainActor in
                if let model = AppModel.live, model.phase == .signedIn, !model.needsSetup { await model.checkSetup() }
            }
        }
        Task { @MainActor in await PushRegistration.refresh(api: client) }
        // Syncing without the app being opened (BackgroundRefresh.swift); not
        // with the sample data of "-demo".
        if !ProcessInfo.processInfo.arguments.contains("-demo") {
            MainActor.assumeIsolated {
                AppleHealth.shared.start(api: client)
                BackgroundRefresh.register(api: client)
                BackgroundRefresh.schedule()
                LiveWorkout.shared.endOrphanedSession()
                // Today for the Apple Watch app (WatchBridge.swift).
                WatchBridge.shared.start()
            }
        }
        // A tap outside a text field hides the keyboard (KeyboardDismiss.swift).
        MainActor.assumeIsolated { KeyboardDismiss.install() }
        // Crashes from MetricKit for "Nahlásit problém" (CrashReports.swift).
        CrashReports.shared.start()
        let center = UNUserNotificationCenter.current()
        center.setNotificationCategories(Set(Reminders.pillNotificationCategories + Reminders.mealNotificationCategories + [Reminders.workoutNotificationCategory, CoachPush.category, CoachPush.replyCategory, CoachPush.actionCategory,
                                                                                    MorningPush.category, StretchPush.category, IdleWorkout.category]))
        center.delegate = self
        return true
    }

    /// The morning readiness push (src/push.js) comes with content-available:
    /// Today for the widgets in the background (BackgroundRefresh.morningPush).
    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        guard NotificationText.isMorning(userInfo), !ProcessInfo.processInfo.arguments.contains("-demo") else { return .noData }
        return await BackgroundRefresh.morningPush(api: api) ? .newData : .failed
    }

    /// The icon's menu (QuickActions.swift): a pick that launches the app comes
    /// here, later picks go to the scene delegate.
    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if let item = options.shortcutItem {
            MainActor.assumeIsolated { QuickActions.shared.receive(item) }
        }
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = QuickActionSceneDelegate.self
        return configuration
    }

    /// In the app the pill reminder and the server's pushes show as a banner;
    /// the other reminders stay quiet but go to Notification Center: with no
    /// options iOS dropped them without a trace, so a weigh-in that came while
    /// the app was open was never seen. The rest timer's end stays out: the
    /// workout screen says it.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let content = notification.request.content
        let options: UNNotificationPresentationOptions
        if notification.request.identifier.hasPrefix("aurin-cook-") || Reminders.isPill(content.categoryIdentifier) || content.categoryIdentifier == IdleWorkout.categoryID {
            options = [.banner, .sound, .list]
        } else {
            // The server's pushes (the morning readiness, the coach), also while the
            // app is open: opening the app uploads the night, which sends the morning
            // push at once, and with no options iOS dropped it without a trace.
            options = notification.request.trigger is UNPushNotificationTrigger || content.userInfo["coach"] != nil ? [.banner, .list]
                : notification.request.identifier == Reminders.restId ? [] : [.list]
        }
        DispatchQueue.main.async { completionHandler(options) }
    }

    /// "Vzato" logs the pill of the reminder's day at this time; "Za 30
    /// minut" asks again later.
    ///
    /// The completion handler goes back to iOS on the main thread: called from
    /// the async version's background thread, UIKit took the app's snapshot
    /// there and the app crashed after a tap on a notification.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let api = self.api
        Task { @MainActor in
            await Self.handle(response, api: api)
            completionHandler()
        }
    }

    @MainActor
    private static func handle(_ response: UNNotificationResponse, api: APIClient) async {
        let content = response.notification.request.content
        if CoachPush.categories.contains(content.categoryIdentifier) || content.userInfo["coach"] != nil {
            await CoachPush.answer(response, api: api)
            return
        }
        if content.categoryIdentifier == MorningPush.categoryID {
            MorningPush.answer(response)
            return
        }
        if content.categoryIdentifier == StretchPush.categoryID {
            await StretchPush.answer(response, api: api)
            return
        }
        if content.categoryIdentifier == IdleWorkout.categoryID {
            IdleWorkout.answer(response)
            return
        }
        // "Open workout" and "Reschedule" on the workout reminder, "Log lunch" on a meal's.
        if content.categoryIdentifier == Reminders.workoutCategory {
            if response.actionIdentifier == Reminders.workoutOpenAction { QuickActions.shared.pick = QuickActions.Pick(id: "today") }
            if response.actionIdentifier == Reminders.workoutMoveAction { QuickActions.shared.pick = QuickActions.Pick(id: "weekPlan") }
            return
        }
        if content.categoryIdentifier.hasPrefix(Reminders.mealCategoryPrefix) {
            if response.actionIdentifier == Reminders.mealLogAction, let meal = content.userInfo["meal"] as? String {
                QuickActions.shared.pick = QuickActions.Pick(id: "meal." + meal)
            }
            return
        }
        if let product = FoodPush.product(from: content.userInfo) {
            FoodPush.shared.product = product
            return
        }
        guard Reminders.isPill(content.categoryIdentifier) else { return }
        let date = content.userInfo["date"] as? String ?? AppModel.localDate(Date())
        if Reminders.isPillTaken(response.actionIdentifier) {
            if (try? await api.saveCycleDay(["date": .string(date), "pill": .string(AppModel.clockNow())])) != nil {
                await Reminders.pillLogged(date: date)
            }
        } else if Reminders.isPillSnooze(response.actionIdentifier) {
            await Reminders.snoozePill(date: date, title: content.title, body: content.body)
        }
    }

    /// iOS woke the app for the background upload of a reply to the coach (CoachReplyUpload).
    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void) {
        CoachReplyUpload.shared.finished(identifier, completionHandler)
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let client = self.api
        Task { @MainActor in await PushRegistration.received(deviceToken, api: client) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // No push this time (simulator, no network); the next launch tries again.
    }
}

@MainActor
enum PushRegistration {
    /// Settings → Oznámení → Ranní připravenost; on until turned off.
    static let morningKey = "remind.morning"
    /// The token last sent to the server for the signed-in account.
    nonisolated private static let sentKey = "push.sentToken"

    /// This phone's token as the server has it, or null: sent when this phone signs
    /// the other devices out, so the server keeps only this phone's notifications
    /// (src/dashboard-auth.js signedOutElsewhere).
    nonisolated static var sentToken: JSONValue {
        UserDefaults.standard.string(forKey: sentKey).map { JSONValue.string($0) } ?? .null
    }

    /// Settings → Oznámení → Kouč; on until turned off.
    static let coachKey = "remind.coach"
    /// The two switches as last told to the server.
    private static let sentChoicesKey = "push.sentChoices"

    static var morningOn: Bool {
        UserDefaults.standard.object(forKey: morningKey) as? Bool ?? true
    }

    static var coachOn: Bool {
        UserDefaults.standard.object(forKey: coachKey) as? Bool ?? true
    }

    /// Settings → Oznámení → Skrýt zdravotní údaje; on until turned off. The
    /// server's pushes then say only what came ("Kouč odpověděl"); the texts
    /// themselves come in `private` (src/push.js hidesValues, NotificationText).
    /// The app's own notifications leave their numbers out too (Reminders).
    /// One value for the account: Settings → Oznámení takes the server's.
    nonisolated static let hideValuesKey = "remind.hideValues"

    nonisolated static var hideValuesOn: Bool {
        UserDefaults.standard.object(forKey: hideValuesKey) as? Bool ?? true
    }

    /// Oznámení → Pití also stops the server's water push (Build-up, src/water-goal.js).
    static var waterOn: Bool { Reminders.isOn(Reminders.waterKey) }

    /// The APNs service the token belongs to. project.yml signs every build
    /// with aps-environment production (TestFlight, App Store); a build signed
    /// for development would send "development" here.
    static let environment = "production"

    /// After launch, sign-in, the permission prompt and the switch: asks iOS
    /// for the token when the push is wanted, else takes it off the server.
    static func refresh(api: APIClient) async {
        guard api.hasSession else { return }
        await sendChoices(api: api)
        let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if (morningOn || coachOn || waterOn) && (status == .authorized || status == .provisional) {
            UIApplication.shared.registerForRemoteNotifications()
        } else {
            await unregister(api: api)
        }
    }

    /// iOS gave the token (AppDelegate): sent to the server when it is new.
    static func received(_ deviceToken: Data, api: APIClient) async {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        guard morningOn || coachOn || waterOn, api.hasSession, !token.isEmpty,
              UserDefaults.standard.string(forKey: sentKey) != token else { return }
        do {
            try await api.registerPushToken(token, environment: environment)
            UserDefaults.standard.set(token, forKey: sentKey)
        } catch {
            // Sent again on the next launch.
        }
    }

    /// Removes the phone's token from the server (the switch off, "Odhlásit se").
    /// False when the server still has it.
    @discardableResult
    static func unregister(api: APIClient) async -> Bool {
        guard let token = UserDefaults.standard.string(forKey: sentKey) else { return true }
        // Without a session the server cannot be told: false, so "Odhlásit se"
        // leaves Apple's push service instead of keeping the account's pushes.
        guard api.hasSession else { return false }
        do {
            try await api.removePushToken(token)
            UserDefaults.standard.removeObject(forKey: sentKey)
            return true
        } catch {
            // Tried again on the next refresh.
            return false
        }
    }

    /// Signing out without signal: the server could not be told, so the phone
    /// leaves Apple's push service and the old account's pushes no longer reach
    /// the lock screen (Apple then answers the server that the token is gone).
    /// The next sign-in registers again: the server may have dropped the token
    /// meanwhile (another device signed this one out), so it is sent again.
    static func leavePushService() {
        UIApplication.shared.unregisterForRemoteNotifications()
        UserDefaults.standard.removeObject(forKey: sentKey)
    }

    /// The server sends only the pushes whose switch is on; told when a switch
    /// changed. Only the switches changed on this phone go, so a second iPhone
    /// of the account doesn't put back its old value of the others.
    private static func sendChoices(api: APIClient) async {
        // The stretch after a workout goes with the coach's messages (src/stretch-push.js).
        // It is sent on its own, so the server knows this app can open it.
        let now = [morningOn, coachOn, waterOn, hideValuesOn, coachOn]
        let choices = now.map { "\($0)" }.joined(separator: ",")
        let sent = UserDefaults.standard.string(forKey: sentChoicesKey)
        guard sent != choices else { return }
        let before = sent?.split(separator: ",").map { $0 == "true" }
        let changed = Self.changedChoices(now, before: before)
        do {
            try await api.setPushChoices(changed)
            UserDefaults.standard.set(choices, forKey: sentChoicesKey)
        } catch {
            // Told on the next refresh.
        }
    }

    /// The server's names of the switches that differ from what was sent
    /// (all of them when nothing was): morning, coach, water, private, stretch.
    /// A switch added since the last time counts as changed, the others stay as sent.
    nonisolated static func changedChoices(_ now: [Bool], before: [Bool]?) -> [String: Bool] {
        let names = ["morning", "coach", "water", "private", "stretch"]
        var changed: [String: Bool] = [:]
        for (index, name) in names.enumerated() where index < now.count && (index >= (before?.count ?? 0) || before?[index] != now[index]) {
            changed[name] = now[index]
        }
        return changed
    }

    /// Settings → Oznámení: the account's "Skrýt zdravotní údaje", set on
    /// another iPhone, replaces this phone's (and counts as sent).
    static func adoptAccountChoice(api: APIClient) async {
        guard api.hasSession, let value = try? await api.pushHidesValues(), value != hideValuesOn else { return }
        UserDefaults.standard.set(value, forKey: hideValuesKey)
        // Only this switch counts as sent: another one not told yet still goes with the next refresh.
        guard var sent = UserDefaults.standard.string(forKey: sentChoicesKey)?.components(separatedBy: ","), sent.count > 3 else { return }
        sent[3] = "\(value)"
        UserDefaults.standard.set(sent.joined(separator: ","), forKey: sentChoicesKey)
    }

    /// Signed out: the next account sends the token and the switches again for itself.
    static func forget() {
        UserDefaults.standard.removeObject(forKey: sentKey)
        UserDefaults.standard.removeObject(forKey: sentChoicesKey)
    }
}

/// The morning readiness push (src/push.js): held down it shows the morning
/// in full (AurinMorning) with "Otevřít Dnes" and "Zeptat se kouče" under it
/// (concept N1; without Aurin Pro the view drops the coach). A tap opens the app as before.
enum MorningPush {
    static let categoryID = "MORNING_READINESS"
    private static let todayAction = "MORNING_OPEN_TODAY"
    private static let coachAction = "MORNING_ASK_COACH"

    static var category: UNNotificationCategory {
        UNNotificationCategory(identifier: categoryID, actions: [
            UNNotificationAction(identifier: todayAction, title: L10n.tr("Otevřít Dnes"), options: [.foreground]),
            UNNotificationAction(identifier: coachAction, title: L10n.tr("Zeptat se kouče"), options: [.foreground])
        ], intentIdentifiers: [], options: [])
    }

    @MainActor
    static func answer(_ response: UNNotificationResponse) {
        switch response.actionIdentifier {
        case coachAction: QuickActions.shared.pick = QuickActions.Pick(id: "coach")
        case todayAction: QuickActions.shared.pick = QuickActions.Pick(id: "today")
        default: break
        }
    }
}

/// The coach's push "Zítřejší práh vyměním za lehkou jízdu 60 min?" with
/// "Vyměnit" and "Nechat" (src/coach-push.js), answered without opening the
/// app; a short notification says how a swap went. Every coach push has
/// "Odpovědět": the text goes to the coach (CoachReplyUpload), who answers
/// with a push of his own (src/coach-push-reply.js); one proposal in it gets
/// "Potvrdit" and "Ne". A tap on an answer opens its chat. Every button asks
/// for Face ID or the passcode first, so a locked phone changes nothing.
enum CoachPush {
    static let categoryID = "COACH_SWAP"
    static let replyCategoryID = "COACH_REPLY"
    static let actionCategoryID = "COACH_ACTION"
    static let categories: Set<String> = [categoryID, replyCategoryID, actionCategoryID]
    private static let swapAction = "COACH_SWAP_YES"
    private static let keepAction = "COACH_SWAP_NO"
    private static let replyAction = "COACH_REPLY_TEXT"
    private static let confirmAction = "COACH_ACTION_YES"
    private static let rejectAction = "COACH_ACTION_NO"

    private static var reply: UNTextInputNotificationAction {
        UNTextInputNotificationAction(identifier: replyAction, title: L10n.tr("Odpovědět"), options: [.authenticationRequired],
                                      textInputButtonTitle: L10n.tr("Odeslat"), textInputPlaceholder: L10n.tr("Napiš kouči…"))
    }

    static var category: UNNotificationCategory {
        UNNotificationCategory(identifier: categoryID, actions: [
            // The answer that changes nothing first: Double Tap on Apple Watch runs the first action.
            UNNotificationAction(identifier: keepAction, title: L10n.tr("Nechat"), options: [.authenticationRequired]),
            UNNotificationAction(identifier: swapAction, title: L10n.tr("Vyměnit"), options: [.authenticationRequired]),
            reply
        ], intentIdentifiers: [], options: [])
    }

    static var replyCategory: UNNotificationCategory {
        UNNotificationCategory(identifier: replyCategoryID, actions: [reply], intentIdentifiers: [], options: [])
    }

    static var actionCategory: UNNotificationCategory {
        UNNotificationCategory(identifier: actionCategoryID, actions: [
            UNNotificationAction(identifier: rejectAction, title: L10n.tr("Ne"), options: [.authenticationRequired]),
            UNNotificationAction(identifier: confirmAction, title: L10n.tr("Potvrdit"), options: [.authenticationRequired]),
            reply
        ], intentIdentifiers: [], options: [])
    }

    static func answer(_ response: UNNotificationResponse, api: APIClient) async {
        let content = response.notification.request.content
        let coach = content.userInfo["coach"] as? [String: Any]
        let chatId = (coach?["chatId"] as? NSNumber)?.intValue
        // A notification of another account (signed out on this phone since):
        // its buttons do nothing in this one.
        let account = (coach?["account"] as? NSNumber)?.intValue
        if let account, let current = Outbox.account, account != current { return }
        switch response.actionIdentifier {
        case replyAction:
            guard let text = (response as? UNTextInputNotificationResponse)?.userText.trimmingCharacters(in: .whitespacesAndNewlines),
                  !text.isEmpty else { return }
            // The coach takes a while: the upload goes on in the background.
            let shown = NotificationText(content)
            CoachReplyUpload.shared.send(text: text, title: shown.title, body: shown.body, chatId: chatId, account: account, api: api)
        case confirmAction, rejectAction:
            guard let draft = (coach?["draftId"] as? NSNumber)?.intValue else { return }
            let confirm = response.actionIdentifier == confirmAction
            let note = UNMutableNotificationContent()
            do {
                let result = try await api.decideCoachAction(draftId: draft, confirm: confirm)
                guard confirm else { return }
                note.title = L10n.tr("Hotovo")
                note.body = PushRegistration.hideValuesOn ? L10n.tr("Změna je v plánu.") : result.message ?? L10n.tr("Změna je v plánu.")
            } catch {
                note.title = L10n.tr("Změna neprošla")
                note.body = error.localizedDescription
            }
            if let chatId { note.userInfo = ["coach": ["kind": "reply", "chatId": chatId] as [String: Any]] }
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "aurin-coach-action", content: note, trigger: nil))
        case keepAction:
            guard let date = coach?["date"] as? String else { return }
            _ = try? await api.answerCoachNudge(date: date, decision: "keep")
        case swapAction:
            guard let date = coach?["date"] as? String else { return }
            let content = UNMutableNotificationContent()
            do {
                let nudge = try await api.answerCoachNudge(date: date, decision: "swap")
                guard nudge?.status == "swapped" else { return }
                content.title = L10n.tr("Vyměněno")
                content.body = PushRegistration.hideValuesOn ? L10n.tr("Změna je v plánu.")
                    : [nudge?.to?.name, nudge?.to?.minutes.map { L10n.f("%@ min", String($0)) }].compactMap { $0 }.joined(separator: ", ")
            } catch {
                content.title = L10n.tr("Trénink zůstal, jak byl")
                content.body = error.localizedDescription
            }
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "aurin-coach-swap", content: content, trigger: nil))
        case UNNotificationDefaultActionIdentifier:
            // Tapping an answer opens its chat; the week's summary and the race week open
            // the coach, whose opening posts their chat (CoachView.openPosted); the coach's
            // other messages open the app on Dnes.
            let kind = coach?["kind"] as? String
            if let chatId {
                await MainActor.run { CoachPushOpen.shared.chat = chatId }
            } else if kind == "week_summary" || kind == "race_week" {
                await MainActor.run { QuickActions.shared.pick = QuickActions.Pick(id: "coach") }
            }
        default:
            break
        }
    }
}

/// The chat RootView opens for a tapped answer of the coach.
@MainActor @Observable
final class CoachPushOpen {
    static let shared = CoachPushOpen()
    var chat: Int?
}

/// The sheet item of that chat (RootView).
struct CoachChatRef: Identifiable {
    let id: Int
}

/// "Odpovědět" sends the text in a background upload: iOS keeps the request
/// open while the coach thinks (up to three minutes) even when the app is
/// suspended, and the server sends his answer as a push
/// (POST /app/api/assistant/push-reply).
final class CoachReplyUpload: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    static let shared = CoachReplyUpload()
    static let identifier = (Bundle.main.bundleIdentifier ?? "aurin") + ".coach-reply"
    private let lock = NSLock()
    private var done: (@Sendable () -> Void)?

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.background(withIdentifier: Self.identifier)
        config.httpCookieStorage = .shared
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.timeoutIntervalForRequest = 200
        // A reply that has not left within the hour is not sent days later
        // (a background upload otherwise waits up to a week for signal).
        config.timeoutIntervalForResource = Self.resourceLimit
        config.sessionSendsLaunchEvents = true
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    /// account: the one the push was for; the server refuses the reply in another.
    func send(text: String, title: String, body: String, chatId: Int?, account: Int?, api: APIClient) {
        var payload: JSONObject = ["text": .string(text), "title": .string(title), "body": .string(body)]
        if let chatId { payload["chatId"] = .number(Double(chatId)) }
        if let account { payload["account"] = .number(Double(account)) }
        guard let request = try? api.pushReplyRequest(), let data = try? JSONEncoder().encode(payload) else { return }
        // A background upload goes from a file.
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(Self.filePrefix + UUID().uuidString + ".json")
        guard (try? data.write(to: file)) != nil else { return }
        let task = session.uploadTask(with: request, fromFile: file)
        // The file goes once the upload ends (didCompleteWithError).
        task.taskDescription = file.lastPathComponent
        task.resume()
    }

    private static let filePrefix = "coach-reply-"
    static let resourceLimit: TimeInterval = 3600

    /// The user's words leave the phone once they are sent, sent or not.
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
        guard let name = task.taskDescription, name.hasPrefix(Self.filePrefix) else { return }
        try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent(name))
    }

    /// Replies left behind (the app ended before the upload did). olderThan:
    /// at launch, only files past the upload's own time limit, so one still
    /// on its way is not taken from under it; signing out takes all of them.
    static func sweep(olderThan age: TimeInterval = 0) {
        let dir = FileManager.default.temporaryDirectory
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { return }
        let cutoff = Date().addingTimeInterval(-age)
        for name in names where name.hasPrefix(filePrefix) {
            let url = dir.appendingPathComponent(name)
            let modified = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate] as? Date) ?? .distantPast
            if age == 0 || modified < cutoff { try? FileManager.default.removeItem(at: url) }
        }
    }

    /// iOS relaunched the app for the session's events: done once they are delivered.
    func finished(_ identifier: String, _ completion: @escaping @Sendable () -> Void) {
        guard identifier == Self.identifier else { completion(); return }
        lock.lock(); done = completion; lock.unlock()
        _ = session
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        lock.lock(); let completion = done; done = nil; lock.unlock()
        DispatchQueue.main.async { completion?() }
    }
}

/// "10.2 km in 52 min. Ready for a 6 min stretch?" after a ride, run or swim
/// (src/stretch-push.js): a tap opens today's stretch, Skip hides it for the day.
@MainActor @Observable
final class StretchPush {
    static let shared = StretchPush()
    /// The sport whose stretch to open, until RootView has opened it.
    var sport: String?

    nonisolated static let categoryID = "STRETCH_AFTER"
    nonisolated private static let skipAction = "STRETCH_SKIP"

    nonisolated static var category: UNNotificationCategory {
        UNNotificationCategory(identifier: categoryID, actions: [
            UNNotificationAction(identifier: skipAction, title: L10n.tr("Přeskočit"), options: [.authenticationRequired])
        ], intentIdentifiers: [], options: [])
    }

    static func answer(_ response: UNNotificationResponse, api: APIClient) async {
        guard let stretch = response.notification.request.content.userInfo["stretch"] as? [String: Any],
              let date = stretch["date"] as? String else { return }
        // Of another account (signed out on this phone since): nothing in this one.
        if let account = (stretch["account"] as? NSNumber)?.intValue, let current = Outbox.account, account != current { return }
        switch response.actionIdentifier {
        case skipAction:
            // The row on Today says Skipped, with Undo.
            if let sport = stretch["sport"] as? String, let today = try? await api.today(), today.date == date {
                SportRoutineLog.skipStretching(sport: sport, in: today)
            }
        // Yesterday's push opens the app as it is: its stretch is no longer offered.
        case UNNotificationDefaultActionIdentifier where date == AppModel.localDate(Date()): shared.sport = stretch["sport"] as? String
        default: break
        }
    }
}

/// "Díky za nahlášení!" or "Tvoje oprava platí.": the owner approved the
/// user's report or correction of a food (src/push.js sendFoodApproved). A tap
/// opens the corrected food, marked "Opraveno" (RootView).
@MainActor @Observable
final class FoodPush {
    static let shared = FoodPush()
    /// The food to open, until RootView has opened it.
    var product: FoodProduct?

    nonisolated static func product(from userInfo: [AnyHashable: Any]) -> FoodProduct? {
        guard let food = userInfo["food"] as? [String: Any], let product = food["product"],
              JSONSerialization.isValidJSONObject(product),
              let data = try? JSONSerialization.data(withJSONObject: product) else { return nil }
        return try? JSONDecoder().decode(FoodProduct.self, from: data)
    }
}
