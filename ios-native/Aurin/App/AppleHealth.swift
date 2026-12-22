import CryptoKit
import Foundation
import HealthKit
import Observation
import UIKit

/// What Aurin may read from Apple Health, chosen in Zdroje dat. iOS then
/// asks once more for each type (and the user can untick any there too).
enum HealthCategory: String, CaseIterable, Identifiable {
    case sleep, heart, hrv, resting, breathing, steps, energy, workouts, body, food, water, journal

    var id: String { rawValue }

    var title: String {
        switch self {
        case .sleep: return "Spánek"
        case .heart: return "Tep"
        case .hrv: return "Variabilita tepu"
        case .resting: return "Klidový tep"
        case .breathing: return "Dech a kyslík"
        case .steps: return "Kroky"
        case .energy: return "Aktivní energie"
        case .workouts: return "Tréninky"
        case .body: return "Váha a tělo"
        case .food: return "Jídlo"
        case .water: return "Pití"
        case .journal: return "Deník"
        }
    }

    var symbol: String {
        switch self {
        case .sleep: return "moon"
        case .heart: return "heart"
        case .hrv: return "waveform.path.ecg"
        case .resting: return "heart.text.square"
        case .breathing: return "lungs"
        case .steps: return "shoeprints.fill"
        case .energy: return "flame"
        case .workouts: return "figure.run"
        case .body: return "scalemass"
        case .food: return "fork.knife"
        case .water: return "drop"
        case .journal: return "book"
        }
    }

    /// What a new connection reads: everything but Deník, which is only
    /// read when chosen (GDPR art. 25).
    static var defaults: Set<HealthCategory> { Set(allCases).subtracting([.journal]) }

    /// The categories saved before the split (Srdce, Pohyb, Jídlo a pití)
    /// read as the ones that replaced them.
    static func saved(_ raw: String) -> [HealthCategory] {
        switch raw {
        case "activity": return [.steps, .energy]
        case "heart": return [.heart, .hrv, .resting]
        case "food": return [.food, .water]
        default: return HealthCategory(rawValue: raw).map { [$0] } ?? []
        }
    }

    var types: Set<HKObjectType> {
        switch self {
        case .sleep:
            return [HKCategoryType(.sleepAnalysis)]
        case .workouts:
            return [HKObjectType.workoutType(), HKSeriesType.workoutRoute(), HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned),
                    HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceCycling), HKQuantityType(.distanceSwimming),
                    HKQuantityType(.cyclingPower), HKQuantityType(.runningPower), HKQuantityType(.cyclingCadence)]
        case .heart:
            return [HKQuantityType(.heartRate), HKQuantityType(.vo2Max), HKQuantityType(.walkingHeartRateAverage),
                    HKQuantityType(.heartRateRecoveryOneMinute)]
        case .hrv:
            return [HKQuantityType(.heartRateVariabilitySDNN), HKSeriesType.heartbeat()]
        case .resting:
            return [HKQuantityType(.restingHeartRate)]
        case .steps:
            return [HKQuantityType(.stepCount)]
        case .energy:
            return [HKQuantityType(.activeEnergyBurned)]
        case .breathing:
            return [HKQuantityType(.respiratoryRate), HKQuantityType(.oxygenSaturation), HKQuantityType(.appleSleepingWristTemperature)]
        case .body:
            return [HKQuantityType(.bodyMass), HKQuantityType(.bodyFatPercentage), HKQuantityType(.leanBodyMass)]
        case .food:
            return Set(HealthReader.foodTypes.map { HKQuantityType($0) as HKObjectType })
        case .water:
            return [HKQuantityType(.dietaryWater)]
        case .journal:
            return HealthReader.journalTypes
        }
    }

    /// What a source switched off under Zdroje dat → Zdravotní data is left out
    /// of: workouts only (their heart rate is Tep's), the rest all its types.
    var hiddenTypes: [HKSampleType] {
        self == .workouts ? [HKObjectType.workoutType()] : types.compactMap { $0 as? HKSampleType }
    }

    /// New samples of these wake the app to sync (HKObserverQuery).
    var observed: [HKSampleType] {
        switch self {
        case .sleep: return [HKCategoryType(.sleepAnalysis)]
        case .workouts: return [HKObjectType.workoutType()]
        case .heart: return [HKQuantityType(.vo2Max)]
        case .hrv: return [HKQuantityType(.heartRateVariabilitySDNN)]
        case .resting: return [HKQuantityType(.restingHeartRate)]
        case .steps: return [HKQuantityType(.stepCount)]
        case .energy: return []
        case .breathing: return [HKQuantityType(.respiratoryRate)]
        case .body: return [HKQuantityType(.bodyMass)]
        case .food: return [HKQuantityType(.dietaryEnergyConsumed)]
        case .water: return [HKQuantityType(.dietaryWater)]
        case .journal: return []
        }
    }
}

/// Apple Health on this iPhone: the chosen categories, the permission prompt
/// and the sync to the server (POST /app/api/health/apple, src/apple-health.js).
/// The phone sums the data up (steps and energy per hour, one value a day,
/// minutes in heart-rate zones per day, nights, workouts) so the server gets
/// hundreds of records instead of the watch's hundreds of thousands of samples.
@MainActor
@Observable
final class AppleHealth {
    static let shared = AppleHealth()

    private(set) var enabled: Bool
    private(set) var categories: Set<HealthCategory>
    private(set) var syncing = false
    /// Counts the HealthKit wakes in the open app that sent something new
    /// (a walk that just ended): the open tabs load again (RootView).
    private(set) var newInApp = 0
    private(set) var lastSync: Date?
    var message: String?
    /// What the history import sent (part O, About you's "N nocí" row): the
    /// nights, and whether Readiness can be there today (history).
    private(set) var nightsFound: Int?
    private(set) var readyToScore = false
    /// The history (not the last days) is being read and sent.
    private(set) var importingHistory = false

    @ObservationIgnored private let reader = HealthReader()
    @ObservationIgnored private var observers: [HKObserverQuery] = []
    @ObservationIgnored private weak var api: APIClient?
    /// The sync on its way: a caller that comes meanwhile waits for it instead
    /// of going on without it (Today then still gets last night).
    @ObservationIgnored private var running: Task<SyncOutcome, Never>?
    /// Bumped when reading stops (a sign-out, another account): a sync on its way sends no more.
    @ObservationIgnored private var generation = 0

    /// What a sync did: ok is false on an error; changed when the server stored
    /// something new (the same hours sent again change nothing); meaningful
    /// when that changes the coach's picture too (a workout, a night, the
    /// morning's values, an earlier day), not only today's steps or heart rate.
    struct SyncOutcome {
        var ok: Bool
        var changed: Bool
        var meaningful = false
    }

    /// A sync after 10:00 today already brought last night: Today no longer
    /// waits for the next one (AppModel.refresh).
    var hasMorningData: Bool {
        guard let lastSync else { return false }
        let ten = Calendar.current.date(bySettingHour: 10, minute: 0, second: 0, of: Date()) ?? Date()
        return lastSync >= ten
    }

    /// Before the 617 review: one switch for the whole iPhone, read once into ownerKey.
    private static let enabledKey = "appleHealth.enabled"
    /// The account this iPhone reads Apple Health for, per server (as lastSyncKey).
    /// Only that account's own Connect sets it (GDPR art. 9(2)(a), 25): another
    /// account, a new one after skipping "Connect your data", or the same id on
    /// the other server never reads it (617 review, c-06).
    private static var ownerKey: String { ServerChoice.current == .live ? "appleHealth.owner" : "appleHealth.owner.staging" }
    /// The signed-in account as this iPhone knows it (AppModel.loadAccountInitial).
    private static var account: String? { (UserDefaults.standard.object(forKey: AvatarStore.idKey) as? Int).map(String.init) }
    /// Whether this server's signed-in account is the one that connected Apple Health here.
    private static var readsForAccount: Bool {
        guard let owner = UserDefaults.standard.string(forKey: ownerKey) else { return false }
        return owner == account
    }
    private static let categoriesKey = "appleHealth.categories"
    private static let journalOffKey = "appleHealth.journalOff"
    /// Each server has its own last sync, so the days spent on the other one
    /// (Nastavení → Testování → Server) are sent again after switching back.
    private static var lastSyncKey: String { ServerChoice.current == .live ? "appleHealth.lastSync" : "appleHealth.lastSync.staging" }

    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    private init() {
        let defaults = UserDefaults.standard
        // An iPhone that read Apple Health before: for the account signed in now on
        // Live (a tester on the test server connects there again).
        if defaults.bool(forKey: Self.enabledKey) {
            if ServerChoice.current == .live, defaults.string(forKey: Self.ownerKey) == nil, let account = Self.account { defaults.set(account, forKey: Self.ownerKey) }
            defaults.removeObject(forKey: Self.enabledKey)
        }
        enabled = Self.readsForAccount
        let saved = (defaults.string(forKey: Self.categoriesKey) ?? "").split(separator: ",").flatMap { HealthCategory.saved(String($0)) }
        var chosen = saved.isEmpty ? HealthCategory.defaults : Set(saved)
        // Deník is read only when chosen (GDPR art. 25): an update once turned
        // it on for everyone, so it goes off once; Zdroje dat → Apple Health
        // turns it back on.
        if !saved.isEmpty, !defaults.bool(forKey: Self.journalOffKey) {
            chosen.remove(.journal)
            defaults.set(chosen.map(\.rawValue).sorted().joined(separator: ","), forKey: Self.categoriesKey)
        }
        defaults.set(true, forKey: Self.journalOffKey)
        categories = chosen
        lastSync = defaults.object(forKey: Self.lastSyncKey) as? Date
        if let data = defaults.data(forKey: Self.hiddenKey) {
            hidden = (try? JSONDecoder().decode([String: [String: Double]].self, from: data)) ?? [:]
        }
    }

    /// The iOS permission sheet for these categories, then the history.
    func connect(_ chosen: Set<HealthCategory>, api: APIClient) async -> Bool {
        guard isAvailable else { message = L10n.tr("Apple Health na tomhle zařízení není."); return false }
        guard !chosen.isEmpty else { message = L10n.tr("Vyber aspoň jeden typ dat."); return false }
        guard let account = Self.account else { message = L10n.tr("Server neodpověděl."); return false }
        do {
            // What Synchronizace writes there stays allowed in the same sheet.
            let export = AppleHealthExport.shared
            try await reader.requestAccess(chosen, share: export.isOn ? AppleHealthExport.shareTypes(export.prefs) : [])
        } catch {
            message = error.localizedDescription
            ErrorLog.add(path: "Apple Health access", status: nil, message: error.localizedDescription)
            return false
        }
        setCategories(chosen)
        // The account's Connect, on the server too: uploads are kept only after it (src/apple-health.js).
        // A failed one fails the Connect with its reason, instead of a first sync the server
        // refuses (409) and that quietly switches reading off again (redesign review point 7).
        do {
            let _: JSONValue = try await api.send("/app/api/health/apple", method: "PUT", body: [String: String]())
        } catch APIError.message("Method not allowed") {
            // A server from before the Connect (#1256 not yet released there) keeps the uploads anyway.
        } catch {
            message = error.localizedDescription
            ErrorLog.add(path: "Apple Health connect", status: nil, message: error.localizedDescription)
            return false
        }
        UserDefaults.standard.set(account, forKey: Self.ownerKey)
        enabled = true
        // A new category needs its history, not just the last days.
        lastSync = nil
        UserDefaults.standard.removeObject(forKey: Self.lastSyncKey)
        // A category added to the ones watched already gets its observer too.
        await restartObservers(api: api)
        return await sync(api: api, force: true)
    }

    /// Sexual activity's permission, before its consent sheet (App Review 5.1.1(iv)).
    func requestSexAccess() async { await reader.requestSexAccess() }

    /// Sexual activity just allowed (Nastavení → Deník): HealthKit asks for it
    /// (HealthReader.askNewTypes) and this sync reads its last 90 days, not
    /// only the days since the last sync.
    func readSexHistory(api: APIClient) async {
        JournalSwitch.sexHistory(true)
        guard enabled else { return }
        _ = await sync(api: api, force: true)
    }

    /// After switching the server: that server's last sync. Reading stops until
    /// the account there turns out to be the one that connected it (resume).
    func serverChanged() {
        lastSync = UserDefaults.standard.object(forKey: Self.lastSyncKey) as? Date
        stopReading()
    }

    /// Reading stops for now; the account that connected it stays (ownerKey).
    private func stopReading() {
        enabled = false
        generation += 1
        nightsFound = nil
        readyToScore = false
        stopObservers()
    }

    /// Stops reading. The server keeps what it already has.
    func disconnect() {
        stopReading()
        UserDefaults.standard.removeObject(forKey: Self.ownerKey)
        UserDefaults.standard.removeObject(forKey: Self.resumeKey)
    }

    /// The session ran out (or the server was switched): nothing is read until the
    /// next sign-in shows whose it is (resume), so an observer firing meanwhile
    /// sends nothing with another account's new session (security review SEC-1).
    func hold() { stopReading() }

    /// Signing out or another account: the next account must not read this
    /// iPhone, but signing back in to the one that connected it reads it again (resume).
    func pause() {
        stopReading()
        // The sources one account switched off are not the next one's, nor is
        // the reading it paused with its health data (resumeAfterHealthPause).
        hidden = [:]
        UserDefaults.standard.removeObject(forKey: Self.healthPausedKey)
        UserDefaults.standard.removeObject(forKey: Self.hiddenKey)
    }

    /// Health data paused in Settings → Soukromí a data (AppModel+HealthPause):
    /// reading stops, and turning it back on reads the whole history again,
    /// as the server deleted it (resumeAfterHealthPause).
    func pauseForHealthData() {
        let wasOn = enabled
        disconnect()
        lastSync = nil
        UserDefaults.standard.removeObject(forKey: Self.lastSyncKey)
        // Kept for this account on this server only (a same e-mail on the other server is not it).
        if wasOn, let account = Self.account { UserDefaults.standard.set(Self.ownerKey + ":" + account, forKey: Self.healthPausedKey) }
    }

    /// Health data on again: with the permissions iOS kept, from the start.
    func resumeAfterHealthPause(api: APIClient) async {
        let defaults = UserDefaults.standard
        guard let account = Self.account, defaults.string(forKey: Self.healthPausedKey) == Self.ownerKey + ":" + account else { return }
        defaults.removeObject(forKey: Self.healthPausedKey)
        defaults.set(account, forKey: Self.ownerKey)
        enabled = true
        start(api: api)
        await sync(api: api, force: true)
    }

    private static let healthPausedKey = "appleHealth.readBeforePause"

    /// After a sign-in (or switching the server) to the account that connected
    /// Apple Health here: on again with the permissions iOS kept, and the days in between.
    func resume(account email: String?, api: APIClient) async {
        let defaults = UserDefaults.standard
        // Signed out before the 617 review: that account by its e-mail.
        if let saved = defaults.string(forKey: Self.resumeKey) {
            defaults.removeObject(forKey: Self.resumeKey)
            if let email, saved == Self.fingerprint(email), let account = Self.account { defaults.set(account, forKey: Self.ownerKey) }
        }
        guard Self.readsForAccount else { stopReading(); return }
        guard !enabled else { return }
        // Switched off for this account elsewhere in the meantime (or an id used
        // again after a deleted account): stays off.
        guard let status: AppleHealthServerStatus = try? await api.get("/app/api/health/apple") else { return }
        guard status.connected == true else { disconnect(); return }
        enabled = true
        start(api: api)
        await sync(api: api)
    }

    private static let resumeKey = "appleHealth.resumeFor"

    /// What was last sent, per server (as lastSyncKey), and when.
    private static var sentPrintKey: String { ServerChoice.current == .live ? "appleHealth.sentPrint" : "appleHealth.sentPrint.staging" }
    private static var sentAtKey: String { ServerChoice.current == .live ? "appleHealth.sentAt" : "appleHealth.sentAt.staging" }

    /// The uploads' content without their windows (whose end moves with the
    /// clock), for this account: the same print is the same data.
    private static func uploadPrint(_ uploads: [AppleHealthUpload]) -> String? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        var data = Data((UserDefaults.standard.string(forKey: AvatarStore.emailKey) ?? "").utf8)
        for var upload in uploads {
            upload.windows = nil
            guard let part = try? encoder.encode(upload) else { return nil }
            data.append(part)
        }
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    private static func fingerprint(_ email: String) -> String {
        SHA256.hash(data: Data(email.lowercased().utf8)).map { String(format: "%02x", $0) }.joined()
    }

    /// Zdroje dat → Apple Health → Oprávnění: fewer categories only stop
    /// reading; a new one asks iOS and loads its history.
    func update(_ chosen: Set<HealthCategory>, api: APIClient) async {
        guard !chosen.isEmpty else { message = L10n.tr("Vyber aspoň jeden typ dat."); return }
        if chosen.isSubset(of: categories) {
            setCategories(chosen)
            await restartObservers(api: api)
        } else {
            _ = await connect(chosen, api: api)
        }
    }

    // MARK: Single sources (Zdroje dat → Zdravotní data)

    /// An app or device that wrote a type into Apple Health.
    struct Source: Identifiable, Hashable {
        let id: String
        let name: String
    }

    /// Per type, the sources switched off (bundle identifier → when): their data
    /// from then on is not read; what came before stays.
    private(set) var hidden: [String: [String: Double]] = [:]
    private static let hiddenKey = "appleHealth.hiddenSources"

    /// The apps and devices with data of this type, Aurin itself left out.
    func sources(for category: HealthCategory) async -> [Source] {
        await reader.sources(category.hiddenTypes)
    }

    /// The apps and devices that wrote this type in the last `days` days and
    /// are read: none while Apple Health or the type is off, none switched off.
    func sending(_ category: HealthCategory, days: Int) async -> [Source] {
        guard enabled, categories.contains(category) else { return [] }
        let since = Calendar.current.date(byAdding: .day, value: -days, to: Date()) ?? Date()
        return await reader.sources(category.hiddenTypes, since: since).filter { isShown($0.id, in: category) }
    }

    /// When each app or device last wrote this type.
    func lastWritten(_ category: HealthCategory) async -> [String: Date] {
        await reader.latest(category.hiddenTypes)
    }

    func isShown(_ source: String, in category: HealthCategory) -> Bool {
        hidden[category.rawValue]?[source] == nil
    }

    func setShown(_ source: String, in category: HealthCategory, _ on: Bool) {
        var list = hidden[category.rawValue] ?? [:]
        list[source] = on ? nil : Date().timeIntervalSince1970
        hidden[category.rawValue] = list.isEmpty ? nil : list
        if let data = try? JSONEncoder().encode(hidden) { UserDefaults.standard.set(data, forKey: Self.hiddenKey) }
    }

    private func setCategories(_ chosen: Set<HealthCategory>) {
        categories = chosen
        UserDefaults.standard.set(chosen.map(\.rawValue).sorted().joined(separator: ","), forKey: Self.categoriesKey)
    }

    /// At launch (AppDelegate, also when iOS starts the app in the background
    /// for new data) and after connecting: watch for new data while Apple
    /// Health is connected. HealthKit only wakes an app that set its observers
    /// up before the launch ended; later calls just swap in the app's client.
    func start(api: APIClient) {
        self.api = api
        guard enabled, isAvailable, observers.isEmpty else { return }
        let types = Set(categories.flatMap(\.observed))
        for type in types {
            // Not for what Aurin wrote itself (water, food, weight sent to Apple Health).
            let query = HKObserverQuery(sampleType: type, predicate: HealthReader.notOurs) { _, completion, error in
                guard error == nil else { completion(); return }
                // HealthKit's handler may be called from any thread.
                nonisolated(unsafe) let completion = completion
                Task { @MainActor in
                    if let api = AppleHealth.shared.api {
                        // Woken in the background: the widgets follow the new data,
                        // after HealthKit heard back (BackgroundRefresh.healthWake).
                        if UIApplication.shared.applicationState == .active { AppleHealth.shared.followInApp(api: api) }
                        else { await BackgroundRefresh.healthWake(api: api) }
                    }
                    completion()
                }
            }
            reader.store.execute(query)
            observers.append(query)
            // Steps come in all day: waking for each hour of them costs battery
            // and brings nothing the next open would not. Once a day is enough;
            // nights, workouts and the rest still wake the app within the hour.
            let often: HKUpdateFrequency = type == HKQuantityType(.stepCount) ? .daily : .hourly
            reader.store.enableBackgroundDelivery(for: type, frequency: often) { _, _ in }
        }
    }

    /// HealthKit says something new came while the app is open (review 2026-11-24
    /// point 4): at most one sync every 2 minutes instead of one per wake, and
    /// without force, so a wake with nothing new sends nothing. Wakes during a
    /// sync or inside the 2 minutes wait for one sync after them, so a workout
    /// saved meanwhile is not left until the next open. The tabs follow once
    /// per sync that brought something new.
    func followInApp(api: APIClient) {
        // A wake while this one's sync reads and sends: one more round after it,
        // as the sync may have read before the new data was there.
        guard followUp == nil else { wokenAgain = true; return }
        followUp = Task { @MainActor in
            defer { followUp = nil }
            repeat {
                wokenAgain = false
                while running != nil || lastSync.map({ Date().timeIntervalSince($0) < Self.inAppGap }) == true {
                    let wait = running != nil ? 5 : max(5, Self.inAppGap - Date().timeIntervalSince(lastSync ?? .distantPast))
                    try? await Task.sleep(for: .seconds(wait))
                    if Task.isCancelled { return }
                }
                guard UIApplication.shared.applicationState == .active else { return }
                if await run(api: api, within: Self.inAppGap).changed { newInApp += 1 }
            } while wokenAgain
        }
    }
    @ObservationIgnored private var followUp: Task<Void, Never>?
    @ObservationIgnored private var wokenAgain = false
    private static let inAppGap: TimeInterval = 120

    private func stopObservers() {
        for query in observers { reader.store.stop(query) }
        observers = []
        reader.store.disableAllBackgroundDelivery { _, _ in }
    }

    /// The observers anew for the chosen categories. Background delivery goes
    /// off before it goes on again: switched off without waiting, the "off"
    /// could land after the "on" and nothing would wake the app any more.
    private func restartObservers(api: APIClient) async {
        for query in observers { reader.store.stop(query) }
        observers = []
        try? await reader.store.disableAllBackgroundDelivery()
        start(api: api)
    }

    /// Sends what is new. Without force at most every 10 minutes (each screen
    /// refresh and every wake from HealthKit asks). Returns false on an error.
    @discardableResult
    func sync(api: APIClient, force: Bool = false) async -> Bool {
        await run(api: api, force: force).ok
    }

    /// The sync with what it did; one already running is awaited, not skipped.
    func run(api: APIClient, force: Bool = false, within gap: TimeInterval = 600) async -> SyncOutcome {
        if let running { return await running.value }
        guard enabled, Self.readsForAccount, isAvailable, api.hasSession, !AppModel.accountUnconfirmed else { return SyncOutcome(ok: false, changed: false) }
        // No health data leaves the phone before the account's consent to it.
        guard AppModel.healthConsentGiven else { return SyncOutcome(ok: false, changed: false) }
        // A locked iPhone keeps Apple Health closed: nothing would be read and
        // the empty windows would delete nights and workouts on the server.
        guard UIApplication.shared.isProtectedDataAvailable else { return SyncOutcome(ok: false, changed: false) }
        if !force, let lastSync, Date().timeIntervalSince(lastSync) < gap { return SyncOutcome(ok: true, changed: false) }
        let task = Task { await perform(api: api, force: force) }
        running = task
        runningSince = Date()
        syncing = true
        // Leaving the app mid-sync: it goes on for the time iOS gives.
        let background = FinishInBackground("Apple Health") { AppleHealth.shared.abandon() }
        defer {
            background.end()
            // A newer sync took the place of an abandoned one: that one stays.
            if running == task { running = nil; syncing = false }
        }
        return await task.value
    }
    @ObservationIgnored private var runningSince = Date.distantPast

    /// Stops the sync on its way: it sends nothing more, its callers get a
    /// failure and the next sync starts anew instead of waiting for it.
    func abandon() {
        guard let task = running else { return }
        task.cancel()
        running = nil
        syncing = false
        generation += 1
    }

    /// Back in the app after `left`: a sync begun before it was frozen with
    /// the app (iOS gave it no time, or the time ran out) and is not waited for.
    func dropFrozen(left: Date) {
        if running != nil, runningSince < left { abandon() }
    }

    /// The nights the history brought, and whether Readiness can be worked out
    /// today as the server does (src/app-today.js, recovery-model.js): last
    /// night measured and HRV or resting heart rate on 15 of the last 30 days.
    private static func history(_ uploads: [AppleHealthUpload], at now: Date) -> (Int, Bool) {
        let records = uploads.flatMap(\.records)
        let iso = ISO8601DateFormatter(), morning = Calendar.current.startOfDay(for: now)
        let nights = records.filter { $0.type == "sleep" && $0.nap != true }
        let lastNight = nights.contains { ($0.end.flatMap(iso.date(from:)) ?? .distantPast) >= morning }
        let from = AppModel.localDate(Calendar.current.date(byAdding: .day, value: -30, to: morning) ?? morning)
        let days = Set(records.filter { ["daily-heart-rate-variability", "daily-resting-heart-rate"].contains($0.type) }
            .compactMap(\.date).filter { $0 >= from })
        return (nights.count, lastNight && days.count >= 15)
    }

    private func perform(api: APIClient, force: Bool) async -> SyncOutcome {
        let round = generation
        // A type added in an update (muscle mass) is asked for once, in the app;
        // granted, its history comes with this sync.
        if UIApplication.shared.applicationState == .active, await reader.askNewTypes(categories) { lastSync = nil }
        let started = Date()
        // The first sync takes the history; later ones the days since the last
        // one and a day more (late watch data). After more than a month away
        // the history again, so sleep, HRV and workouts of the weeks before
        // the last month are not left out.
        let days: Int? = lastSync.flatMap { last -> Int? in
            let since = max(2, Int(started.timeIntervalSince(last) / 86400) + 2)
            return since > 30 ? nil : since
        }
        let sexHistory = JournalSwitch.wantsSexHistory
        importingHistory = days == nil
        defer { importingHistory = false }
        do {
            await reader.hide(hidden, in: categories)
            guard let uploads = await reader.collect(categories, days: days, now: started) else { return SyncOutcome(ok: false, changed: false) }
            let history = days == nil && categories.contains(.sleep) ? Self.history(uploads, at: started) : nil
            // The same days read again with nothing new (most HealthKit wakes and
            // refreshes): nothing goes out. The radio stays off and the server
            // reads and writes no rows. Sent anyway every few hours, and always
            // for the history (days nil) and a forced sync.
            let uploadPrint = Self.uploadPrint(uploads)
            if !force, days != nil, let uploadPrint, uploadPrint == UserDefaults.standard.string(forKey: Self.sentPrintKey),
               let sentAt = UserDefaults.standard.object(forKey: Self.sentAtKey) as? Date, started.timeIntervalSince(sentAt) < 6 * 3600 {
                guard round == generation else { return SyncOutcome(ok: false, changed: false) }
                lastSync = started
                UserDefaults.standard.set(started, forKey: Self.lastSyncKey)
                message = nil
                return SyncOutcome(ok: true, changed: false)
            }
            var changed = false, meaningful = false
            for upload in uploads {
                // Signed out or another account meanwhile: this iPhone's data is not theirs to get.
                guard round == generation, enabled, Self.readsForAccount, !AppModel.accountUnconfirmed else { return SyncOutcome(ok: false, changed: false) }
                let answer: UploadAnswer = try await api.send("/app/api/health/apple", method: "POST", body: upload)
                // An older server does not say: count it as new.
                let new = (answer.changed ?? 1) > 0
                changed = changed || new
                meaningful = meaningful || (answer.meaningful ?? new)
            }
            guard round == generation else { return SyncOutcome(ok: false, changed: changed, meaningful: meaningful) }
            if let history { (nightsFound, readyToScore) = history }
            lastSync = started
            UserDefaults.standard.set(started, forKey: Self.lastSyncKey)
            UserDefaults.standard.set(uploadPrint, forKey: Self.sentPrintKey)
            UserDefaults.standard.set(started, forKey: Self.sentAtKey)
            if sexHistory { JournalSwitch.sexHistory(false) }
            message = nil
            return SyncOutcome(ok: true, changed: changed, meaningful: meaningful)
        } catch {
            // Abandoned (AppleHealth.abandon): no error to show, the next sync goes on.
            if AppModel.isCancellation(error) || round != generation { return SyncOutcome(ok: false, changed: false) }
            // The server does not have this account connected (disconnected elsewhere): reading stops here too.
            if case APIError.appleHealthNotConnected = error {
                disconnect()
                message = error.localizedDescription
                return SyncOutcome(ok: false, changed: false)
            }
            message = error.localizedDescription
            return SyncOutcome(ok: false, changed: false)
        }
    }
}

/// POST /app/api/health/apple: how many rows the upload really changed, and
/// whether that changes the coach's picture (an older server does not say).
private struct UploadAnswer: Decodable {
    let changed: Int?
    let meaningful: Bool?
}

/// GET /app/api/health/apple: whether the account reads Apple Health.
private struct AppleHealthServerStatus: Decodable {
    let connected: Bool?
}

// MARK: - The upload

struct AppleHealthUpload: Encodable {
    var records: [AppleRecord]
    /// Kept by the server only for an account that connected Apple Health (PUT).
    var connectedOnly = true
    var windows: [String: Window]? = nil
    var categories: [String]
    /// Food and water other apps logged, every one from these days (src/apple-food.js).
    var food: Food? = nil

    struct Food: Encodable {
        let from: String
        let to: String
        /// nil: not read (switched off), so the server keeps what it has.
        var meals: [Meal]?
        var drinks: [Drink]?
    }

    struct Meal: Encodable {
        let id: String
        let date: String
        let time: String
        var name: String?
        let app: String
        let kcal: Double
        var protein: Double?
        var carbs: Double?
        var fat: Double?
        var fiber: Double?
        var sugar: Double?
        var salt: Double?
    }

    struct Drink: Encodable {
        let id: String
        let date: String
        let time: String
        let ml: Double
        let app: String
    }

    struct Window: Encodable {
        let from: String
        let to: String
    }
}

/// One record as src/apple-health.js appleRow() reads it; unused fields stay out.
struct AppleRecord: Encodable {
    var type: String
    var id: String
    var date: String? = nil
    var start: String? = nil
    var end: String? = nil
    var time: String? = nil
    var value: Double? = nil
    var metric: String? = nil
    var zone: String? = nil
    var minutes: Double? = nil
    var stages: [Stage]? = nil
    var nap: Bool? = nil
    /// The night's start and end are the time in bed ("in bed" samples), not only the sleep.
    var inBed: Bool? = nil
    var activity: String? = nil
    var sourceName: String? = nil
    var kcal: Double? = nil
    var distanceMeters: Double? = nil
    var avgHr: Double? = nil
    var maxHr: Double? = nil
    var elevationGain: Double? = nil
    var avgPower: Double? = nil
    var avgCadence: Double? = nil
    var activeSeconds: Double? = nil
    var heartRate: [[Int]]? = nil

    struct Stage: Encodable {
        let type: String
        let start: String
        let end: String
    }
}

// MARK: - Reading HealthKit

/// HealthKit queries as async functions, off the main actor.
final class HealthReader: @unchecked Sendable {
    let store = HKHealthStore()
    /// A query found Apple Health closed (the iPhone locked) during collect.
    private let closed = ClosedFlag()
    /// By type identifier: the switched-off sources' samples from their time on (hide).
    private var hiddenPredicates: [String: NSPredicate] = [:]
    /// Food's switched-off apps (bundle identifier → since): a meal logged as a
    /// food correlation is left out by its app, as its parts are by the predicates.
    private var hiddenFood: [String: Double] = [:]
    private let hiddenLock = NSLock()

    private func hiddenPredicate(_ type: HKSampleType) -> NSPredicate? {
        hiddenLock.lock(); defer { hiddenLock.unlock() }
        return hiddenPredicates[type.identifier]
    }

    /// Before a collect: each switched-off source left out of its types from the
    /// moment it was switched off. Nothing is asked when none is off.
    func hide(_ hidden: [String: [String: Double]], in categories: Set<HealthCategory>) async {
        var out: [String: NSPredicate] = [:]
        for category in categories {
            guard let off = hidden[category.rawValue], !off.isEmpty else { continue }
            for type in category.hiddenTypes {
                let found = await sourceSet(type).filter { off[$0.bundleIdentifier] != nil }
                guard !found.isEmpty else { continue }
                let parts = found.map { source in
                    NSCompoundPredicate(andPredicateWithSubpredicates: [
                        HKQuery.predicateForObjects(from: source),
                        HKQuery.predicateForSamples(withStart: Date(timeIntervalSince1970: off[source.bundleIdentifier] ?? 0), end: nil, options: .strictStartDate)
                    ])
                }
                let left = NSCompoundPredicate(notPredicateWithSubpredicate: NSCompoundPredicate(orPredicateWithSubpredicates: parts))
                out[type.identifier] = out[type.identifier].map { NSCompoundPredicate(andPredicateWithSubpredicates: [$0, left]) } ?? left
            }
        }
        hiddenLock.lock(); hiddenPredicates = out; hiddenFood = categories.contains(.food) ? hidden[HealthCategory.food.rawValue] ?? [:] : [:]; hiddenLock.unlock()
    }

    private func sourceSet(_ type: HKSampleType, since: Date? = nil) async -> Set<HKSource> {
        let predicate = since.map { HKQuery.predicateForSamples(withStart: $0, end: nil, options: []) }
        return await withCheckedContinuation { continuation in
            store.execute(HKSourceQuery(sampleType: type, samplePredicate: predicate) { _, sources, _ in
                continuation.resume(returning: sources ?? [])
            })
        }
    }

    /// The apps and devices with data of these types (since a date: only those
    /// that wrote some since), Aurin itself left out.
    func sources(_ types: [HKSampleType], since: Date? = nil) async -> [AppleHealth.Source] {
        var seen: [String: String] = [:]
        let own = HKSource.default().bundleIdentifier
        // All types asked at once: Food alone has a dozen.
        let found = await withTaskGroup(of: Set<HKSource>.self) { group in
            for type in types { group.addTask { await self.sourceSet(type, since: since) } }
            return await group.reduce(into: Set<HKSource>()) { $0.formUnion($1) }
        }
        for source in found where source.bundleIdentifier != own { seen[source.bundleIdentifier] = source.name }
        return seen.map { AppleHealth.Source(id: $0.key, name: $0.value) }.sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
    }

    /// When each app or device last wrote one of these types (bundle identifier → date).
    func latest(_ types: [HKSampleType]) async -> [String: Date] {
        let own = HKSource.default().bundleIdentifier
        var pairs: [(HKSampleType, HKSource)] = []
        for type in types { for source in await sourceSet(type) where source.bundleIdentifier != own { pairs.append((type, source)) } }
        // A few at a time: Food alone has a dozen types.
        let found = await concurrently(pairs) { pair -> (String, Date?) in
            let date: Date? = await withCheckedContinuation { continuation in
                let query = HKSampleQuery(sampleType: pair.0, predicate: HKQuery.predicateForObjects(from: pair.1), limit: 1,
                                          sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, _ in
                    continuation.resume(returning: samples?.first?.endDate)
                }
                self.store.execute(query)
            }
            return (pair.1.bundleIdentifier, date)
        }
        var out: [String: Date] = [:]
        for (id, date) in found { if let date { out[id] = max(out[id] ?? date, date) } }
        return out
    }

    private final class ClosedFlag: @unchecked Sendable {
        private let lock = NSLock()
        private var value = false
        func set(_ v: Bool) { lock.lock(); value = v; lock.unlock() }
        func get() -> Bool { lock.lock(); defer { lock.unlock() }; return value }
        func note(_ error: Error?) {
            if let error = error as? HKError, error.code == .errorDatabaseInaccessible { set(true) }
        }
    }

    private let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()
    private var calendar: Calendar { Calendar.current }

    /// Sexual activity's permission, asked when its switch moves, before its consent sheet.
    func requestSexAccess() async {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        _ = try? await store.requestAuthorization(toShare: [], read: [HKCategoryType(.sexualActivity)])
    }

    /// Reading the categories; `share` are the types Synchronizace writes
    /// (AppleHealthExport), asked for only when the user switched them on.
    func requestAccess(_ categories: Set<HealthCategory>, share: Set<HKSampleType> = []) async throws {
        let read = categories.reduce(into: Set<HKObjectType>()) { $0.formUnion($1.types) }
        try await store.requestAuthorization(toShare: share, read: read)
    }

    /// Asks for the categories' types iOS has not asked about yet (and sexual
    /// activity once its consent is on); true when it did.
    func askNewTypes(_ categories: Set<HealthCategory>) async -> Bool {
        var read = categories.reduce(into: Set<HKObjectType>()) { $0.formUnion($1.types) }
        if JournalSwitch.tracksSex { read.insert(HKCategoryType(.sexualActivity)) }
        guard (try? await store.statusForAuthorizationRequest(toShare: [], read: read)) == .shouldRequest else { return false }
        return (try? await store.requestAuthorization(toShare: [], read: read)) != nil
    }

    /// Not what Aurin wrote itself from its own records (AppleHealthExport,
    /// marked with an aurin: sync identifier): the server has it already.
    /// A workout recorded live in Režim tréninku (LiveWorkout) has no such
    /// mark and is read like a watch's, so its calories and heart rate count.
    private var notOurs: NSPredicate { Self.notOurs }

    /// Also what wakes the app (AppleHealth.start): a drink or a meal Aurin
    /// itself wrote to Apple Health woke it for a sync that brought nothing back.
    static var notOurs: NSPredicate {
        NSCompoundPredicate(notPredicateWithSubpredicate: NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForObjects(from: HKSource.default()),
            HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier)
        ]))
    }

    private func stamp(_ date: Date) -> String { iso.string(from: date) }
    private func day(_ date: Date) -> String {
        DateFormatters.make("yyyy-MM-dd", timeZone: calendar.timeZone).string(from: date)
    }

    /// Everything to send, split so one request stays well under the server's
    /// limit. Nights and workouts go in the first one with their windows: the
    /// server deletes what is missing in a window (deleted on the phone).
    /// nil when Apple Health could not be read (locked): nothing is sent then.
    func collect(_ categories: Set<HealthCategory>, days: Int?, now: Date) async -> [AppleHealthUpload]? {
        closed.set(false)
        let names = categories.map(\.rawValue).sorted()
        // The window starts, worked out before the reads begin at the same time.
        let calendar = calendar
        func from(_ fullDays: Int) -> Date {
            calendar.startOfDay(for: calendar.date(byAdding: .day, value: -((days ?? fullDays) - 1), to: now) ?? now)
        }
        let from30 = from(30), from90 = from(90), from365 = from(365)
        var windows: [String: AppleHealthUpload.Window] = [:]
        let nothing: [AppleRecord] = []
        // The categories are read at the same time (HealthKit answers each on its
        // own queue); inside a category the queries stay one after another.
        let sleepStart = from(60).addingTimeInterval(-12 * 3600), workoutStart = from(180)
        async let sleepRecords = categories.contains(.sleep) ? nights(from: sleepStart, to: now) : nothing
        async let workoutRecords = categories.contains(.workouts) ? workouts(from: workoutStart, to: now) : nothing
        async let stepRecords = categories.contains(.steps)
            ? hourly(.stepCount, unit: .count(), type: "steps", prefix: "steps", from: from30, to: now) : nothing
        async let energyRecords = categories.contains(.energy)
            ? hourly(.activeEnergyBurned, unit: .kilocalorie(), type: "active-energy-burned", prefix: "kcal", from: from30, to: now) : nothing
        async let restingRecords = categories.contains(.resting)
            ? daily(.restingHeartRate, unit: .count().unitDivided(by: .minute()), type: "daily-resting-heart-rate", prefix: "rhr", from: from90, to: now) : nothing
        async let hrvRecords = categories.contains(.hrv) ? dailyHRV(from: from90, to: now, sleep: categories.contains(.sleep)) : nothing
        async let heartRecords = categories.contains(.heart) ? heart(from: from90, recent: from30, to: now) : nothing
        async let breathingRecords = categories.contains(.breathing) ? breathing(from: from90, to: now) : nothing
        async let bodyRecords = categories.contains(.body) ? body(from: from365, to: now) : nothing
        async let journalRecords = categories.contains(.journal) ? journal(from: from90, to: now) : nothing
        // Its own consent (Nastavení → Deník), with or without the rest of Deník.
        // Just allowed: its last 90 days, whenever the last sync was.
        let sexFrom = JournalSwitch.wantsSexHistory ? calendar.startOfDay(for: calendar.date(byAdding: .day, value: -89, to: now) ?? now) : from90
        async let sexRecords = JournalSwitch.tracksSex ? sexualActivity(from: sexFrom, to: now) : nothing
        let readFood = categories.contains(.food) || categories.contains(.water)
        async let foodRead: AppleHealthUpload.Food? = readFood
            ? foodUpload(from: from30, to: now, meals: categories.contains(.food), drinks: categories.contains(.water)) : nil

        let nightRecords = await sleepRecords
        let exerciseRecords = await workoutRecords
        // A window only over what was read: HealthKit answers a type the user
        // denied (or Health still restoring from iCloud) with nothing, not an
        // error, and an empty window would delete the history on the server.
        if !nightRecords.isEmpty {
            // From noon the day before, so the first night is whole.
            windows["sleep"] = .init(from: stamp(sleepStart), to: stamp(now.addingTimeInterval(3600)))
        }
        if !exerciseRecords.isEmpty {
            windows["exercise"] = .init(from: stamp(workoutStart), to: stamp(now.addingTimeInterval(3600)))
        }
        // Readiness needs the nights, HRV and resting heart rate (src/readiness.js):
        // they go in the first request, so on the first import the number can be
        // there when Today opens (part O: a real Readiness on day 1). Both are
        // one value a day, a few hundred records at most.
        let first = nightRecords + exerciseRecords + (await restingRecords) + (await hrvRecords)
        var rest = await stepRecords + energyRecords
        rest += await heartRecords + breathingRecords
        rest += await bodyRecords
        rest += await journalRecords + sexRecords
        let food = await foodRead

        if closed.get() { return nil }
        var uploads = [AppleHealthUpload(records: first, windows: windows.isEmpty ? nil : windows, categories: names, food: food)]
        // The usual sync of the last days is small: one request, one pass on the server.
        if days != nil, first.count + rest.count <= 1500 {
            uploads[0].records += rest
            return uploads
        }
        for i in stride(from: 0, to: rest.count, by: 1500) {
            uploads.append(AppleHealthUpload(records: Array(rest[i..<min(i + 1500, rest.count)]), categories: names))
        }
        return uploads
    }

    // MARK: Deník

    /// What fills in journal items (src/journal-store.js autoDays): mindful
    /// minutes, time in daylight, noise in sleep, symptoms and yoga or
    /// stretching workouts; sexual activity has its own consent (sexualActivity).
    static let symptoms: [(HKCategoryTypeIdentifier, String)] = [
        (.headache, "headache"), (.runnyNose, "runny-nose"), (.generalizedBodyAche, "body-ache"),
        (.abdominalCramps, "stomach"), (.nausea, "stomach"), (.diarrhea, "stomach"), (.vomiting, "stomach"), (.bloating, "stomach"), (.heartburn, "stomach")
    ]

    static var journalTypes: Set<HKObjectType> {
        var out: Set<HKObjectType> = [HKCategoryType(.mindfulSession), HKQuantityType(.timeInDaylight), HKQuantityType(.environmentalAudioExposure),
                                      HKCategoryType(.sleepAnalysis), HKObjectType.workoutType()]
        for (id, _) in symptoms { out.insert(HKCategoryType(id)) }
        return out
    }

    /// Sexual activity, one value a day (daily-sexual-activity), only with its
    /// own consent (JournalSwitch.tracksSex).
    private func sexualActivity(from: Date, to: Date) async -> [AppleRecord] {
        var byDay: [String: Double] = [:]
        for s in await samples(HKCategoryType(.sexualActivity), from: from, to: to) { byDay[day(s.startDate), default: 0] += 1 }
        let last = day(to), type = "daily-sexual-activity"
        return byDay.compactMap { date, value in
            date <= last ? AppleRecord(type: type, id: "journal:sexual-activity:" + date, date: date, value: value) : nil
        }
    }

    /// One value a day per kind: daily-mindful-minutes, daily-daylight-minutes
    /// (and before 10:00), daily-night-noise (the loudest reading while asleep,
    /// on the day of waking up), daily-symptom-*,
    /// daily-yoga-minutes, daily-stretching-minutes and daily-time-zone-change.
    private func journal(from: Date, to: Date) async -> [AppleRecord] {
        var sums: [String: [String: Double]] = [:]
        func add(_ type: String, _ date: String, _ value: Double) { sums[type, default: [:]][date, default: 0] += value }

        async let mindfulRead = samples(HKCategoryType(.mindfulSession), from: from, to: to)
        async let daylightRead = samples(HKQuantityType(.timeInDaylight), from: from, to: to)
        async let workoutRead = samples(HKObjectType.workoutType(), from: from, to: to, predicate: notOurs)
        async let sleepRead = samples(HKCategoryType(.sleepAnalysis), from: from.addingTimeInterval(-9 * 3600), to: to)
        async let noiseRead = samples(HKQuantityType(.environmentalAudioExposure), from: from.addingTimeInterval(-9 * 3600), to: to)

        for s in await mindfulRead { add("daily-mindful-minutes", day(s.startDate), s.endDate.timeIntervalSince(s.startDate) / 60) }
        for s in await daylightRead.compactMap({ $0 as? HKQuantitySample }) {
            let minutes = s.quantity.doubleValue(for: .minute()), date = day(s.startDate)
            add("daily-daylight-minutes", date, minutes)
            add("daily-morning-daylight-minutes", date, calendar.component(.hour, from: s.startDate) < 10 ? minutes : 0)
        }
        for w in await workoutRead.compactMap({ $0 as? HKWorkout }) {
            switch w.workoutActivityType {
            case .yoga, .mindAndBody: add("daily-yoga-minutes", day(w.startDate), w.duration / 60)
            case .flexibility, .cooldown, .preparationAndRecovery: add("daily-stretching-minutes", day(w.startDate), w.duration / 60)
            default: break
            }
        }
        for (id, name) in Self.symptoms {
            let present = await samples(HKCategoryType(id), from: from, to: to).compactMap { $0 as? HKCategorySample }
                .filter { $0.value != HKCategoryValueSeverity.notPresent.rawValue }
            for s in present { add("daily-symptom-" + name, day(s.startDate), 1) }
        }
        // Noise in sleep: readings that overlap the time asleep (not naps
        // between 10:00 and 19:00), the loudest one a night.
        let asleepValues = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue))
        let asleep = await sleepRead.compactMap { $0 as? HKCategorySample }.filter { s in
            let hour = calendar.component(.hour, from: s.startDate)
            return asleepValues.contains(s.value) && !(10..<19).contains(hour)
        }
        var noise: [String: Double] = [:]
        for q in await noiseRead.compactMap({ $0 as? HKQuantitySample }) where asleep.contains(where: { $0.startDate < q.endDate && $0.endDate > q.startDate }) {
            let date = wakeDay(q.startDate)
            noise[date] = max(noise[date] ?? 0, q.quantity.doubleValue(for: .decibelAWeightedSoundPressureLevel()))
        }
        if !noise.isEmpty { sums["daily-night-noise"] = noise }
        for (date, hours) in timeZoneChanges(now: to) { sums["daily-time-zone-change", default: [:]][date] = hours }

        let last = day(to)
        return sums.flatMap { type, byDay in
            byDay.compactMap { date, value -> AppleRecord? in
                guard date <= last else { return nil }
                return AppleRecord(type: type, id: "journal:" + type.replacingOccurrences(of: "daily-", with: "") + ":" + date, date: date, value: (value * 10).rounded() / 10)
            }
        }
    }

    /// The days the iPhone moved to a time zone with another offset (a flight,
    /// not the change to summer time) and by how many hours, noticed at each
    /// sync and kept here for 60 days.
    private func timeZoneChanges(now: Date) -> [String: Double] {
        let defaults = UserDefaults.standard, zoneKey = "journal.timeZone", shiftsKey = "journal.timeZoneShifts"
        var shifts = defaults.dictionary(forKey: shiftsKey) as? [String: Double] ?? [:]
        let zone = TimeZone.current, today = day(now)
        if let previous = defaults.string(forKey: zoneKey), previous != zone.identifier, let old = TimeZone(identifier: previous) {
            let hours = Double(zone.secondsFromGMT(for: now) - old.secondsFromGMT(for: now)) / 3600
            if hours != 0 { shifts[today] = (shifts[today] ?? 0) + hours }
        }
        defaults.set(zone.identifier, forKey: zoneKey)
        let cutoff = day(calendar.date(byAdding: .day, value: -60, to: now) ?? now)
        shifts = shifts.filter { $0.key >= cutoff && $0.value != 0 }
        defaults.set(shifts, forKey: shiftsKey)
        return shifts
    }

    // MARK: Food and water from other apps

    /// What food apps write: energy, macros, fibre, sugar and sodium (salt is sodium × 2.5).
    static let foodTypes: [HKQuantityTypeIdentifier] = [.dietaryEnergyConsumed, .dietaryProtein, .dietaryCarbohydrates,
                                                       .dietaryFatTotal, .dietaryFiber, .dietarySugar, .dietarySodium]

    private static func foodUnit(_ id: HKQuantityTypeIdentifier) -> HKUnit {
        id == .dietaryEnergyConsumed ? .kilocalorie() : .gram()
    }

    /// The reads run side by side (async let): each time zone has its own
    /// formatter, never one shared and changed while another thread uses it.
    private func clock(_ date: Date) -> String {
        DateFormatters.make("HH:mm", timeZone: calendar.timeZone).string(from: date)
    }

    /// Every food and water other apps (Yazio, MyFitnessPal…) logged from the
    /// day of `from` on; never what Aurin wrote (notOurs). A food is either a
    /// food correlation with its parts, or an energy sample with the macros the
    /// same app saved at the same moment.
    func foodUpload(from: Date, to: Date, meals readMeals: Bool = true, drinks readDrinks: Bool = true) async -> AppleHealthUpload.Food {
        var meals: [AppleHealthUpload.Meal] = []
        var inside = Set<UUID>()
        func meal(_ id: UUID, _ start: Date, _ name: String?, _ app: String, _ values: [HKQuantityTypeIdentifier: Double]) -> AppleHealthUpload.Meal? {
            guard let kcal = values[.dietaryEnergyConsumed] else { return nil }
            return AppleHealthUpload.Meal(id: id.uuidString, date: day(start), time: clock(start), name: name?.nilIfBlank, app: app, kcal: kcal,
                                          protein: values[.dietaryProtein], carbs: values[.dietaryCarbohydrates], fat: values[.dietaryFatTotal],
                                          fiber: values[.dietaryFiber], sugar: values[.dietarySugar], salt: values[.dietarySodium].map { $0 * 2.5 })
        }
        let correlations = readMeals ? await foodCorrelations(from: from, to: to) : []
        for c in correlations {
            var values: [HKQuantityTypeIdentifier: Double] = [:]
            for case let q as HKQuantitySample in c.objects {
                inside.insert(q.uuid)
                let id = HKQuantityTypeIdentifier(rawValue: q.quantityType.identifier)
                guard Self.foodTypes.contains(id) else { continue }
                values[id, default: 0] += q.quantity.doubleValue(for: Self.foodUnit(id))
            }
            if let m = meal(c.uuid, c.startDate, c.metadata?[HKMetadataKeyFoodType] as? String, c.sourceRevision.source.name, values) { meals.append(m) }
        }
        // Loose samples: the macros an app saved with an energy sample share its start.
        func key(_ q: HKSample) -> String { q.sourceRevision.source.bundleIdentifier + "|" + String(q.startDate.timeIntervalSince1970) }
        var loose: [String: [HKQuantityTypeIdentifier: Double]] = [:]
        for id in Self.foodTypes where readMeals && id != .dietaryEnergyConsumed {
            for case let q as HKQuantitySample in await samples(HKQuantityType(id), from: from, to: to, predicate: notOurs) where !inside.contains(q.uuid) {
                loose[key(q), default: [:]][id, default: 0] += q.quantity.doubleValue(for: Self.foodUnit(id))
            }
        }
        let energy = readMeals ? await samples(HKQuantityType(.dietaryEnergyConsumed), from: from, to: to, predicate: notOurs) : []
        for case let e as HKQuantitySample in energy where !inside.contains(e.uuid) {
            var values = loose[key(e)] ?? [:]
            loose[key(e)] = nil
            values[.dietaryEnergyConsumed] = e.quantity.doubleValue(for: .kilocalorie())
            if let m = meal(e.uuid, e.startDate, e.metadata?[HKMetadataKeyFoodType] as? String, e.sourceRevision.source.name, values) { meals.append(m) }
        }
        var drinks: [AppleHealthUpload.Drink] = []
        let water = readDrinks ? await samples(HKQuantityType(.dietaryWater), from: from, to: to, predicate: notOurs) : []
        for case let w as HKQuantitySample in water where !inside.contains(w.uuid) {
            drinks.append(.init(id: w.uuid.uuidString, date: day(w.startDate), time: clock(w.startDate),
                                ml: w.quantity.doubleValue(for: .literUnit(with: .milli)), app: w.sourceRevision.source.name))
        }
        return .init(from: day(from), to: day(to), meals: readMeals ? meals : nil, drinks: readDrinks ? drinks : nil)
    }

    private func foodCorrelations(from: Date, to: Date) async -> [HKCorrelation] {
        await withCheckedContinuation { continuation in
            let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [HKQuery.predicateForSamples(withStart: from, end: to, options: []), notOurs])
            hiddenLock.lock(); let off = hiddenFood; hiddenLock.unlock()
            let query = HKCorrelationQuery(type: HKCorrelationType(.food), predicate: predicate, samplePredicates: nil) { [closed] _, correlations, error in
                closed.note(error)
                continuation.resume(returning: (correlations ?? []).filter { c in
                    off[c.sourceRevision.source.bundleIdentifier].map { c.startDate.timeIntervalSince1970 < $0 } ?? true
                })
            }
            store.execute(query)
        }
    }

    // MARK: Queries

    private func samples(_ type: HKSampleType, from: Date, to: Date, predicate extra: NSPredicate? = nil) async -> [HKSample] {
        await withCheckedContinuation { continuation in
            // Never what Aurin wrote itself (other apps' data, notOurs): the server has it already.
            var predicate: NSPredicate = NSCompoundPredicate(andPredicateWithSubpredicates: [HKQuery.predicateForSamples(withStart: from, end: to, options: []), Self.notOurs])
            if let extra { predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [predicate, extra]) }
            if let hidden = hiddenPredicate(type) { predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [predicate, hidden]) }
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: [sort]) { [closed] _, samples, error in
                closed.note(error)
                continuation.resume(returning: samples ?? [])
            }
            store.execute(query)
        }
    }

    private func statistics(_ type: HKQuantityType, options: HKStatisticsOptions, from: Date, to: Date, step: DateComponents, predicate extra: NSPredicate? = nil) async -> [HKStatistics] {
        let range = HKQuery.predicateForSamples(withStart: from, end: to, options: [])
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [range, Self.notOurs, extra, hiddenPredicate(type)].compactMap { $0 })
        return await withCheckedContinuation { continuation in
            let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: predicate,
                                                    options: options, anchorDate: calendar.startOfDay(for: from), intervalComponents: step)
            query.initialResultsHandler = { [closed] _, results, error in
                closed.note(error)
                var out: [HKStatistics] = []
                results?.enumerateStatistics(from: from, to: to) { statistics, _ in out.append(statistics) }
                continuation.resume(returning: out)
            }
            store.execute(query)
        }
    }

    /// Sums per hour (steps, active energy).
    private func hourly(_ id: HKQuantityTypeIdentifier, unit: HKUnit, type: String, prefix: String, from: Date, to: Date) async -> [AppleRecord] {
        await statistics(HKQuantityType(id), options: .cumulativeSum, from: from, to: to, step: DateComponents(hour: 1)).compactMap { s -> AppleRecord? in
            guard let value = s.sumQuantity()?.doubleValue(for: unit), value > 0 else { return nil }
            return AppleRecord(type: type, id: prefix + ":" + stamp(s.startDate), start: stamp(s.startDate), end: stamp(s.endDate), value: (value * 10).rounded() / 10)
        }
    }

    /// The hours a day the Apple Watch measured heart rate: how long it was worn. The server
    /// takes the night and the day from the device worn most (src/source-priority.js).
    private func wearHours(from: Date, to: Date) async -> [AppleRecord] {
        let watch = HKQuery.predicateForObjects(withDeviceProperty: HKDevicePropertyKeyModel, allowedValues: ["Watch"])
        let hours = await statistics(HKQuantityType(.heartRate), options: .discreteAverage, from: from, to: to, step: DateComponents(hour: 1), predicate: watch)
            .filter { $0.averageQuantity() != nil }
        return Dictionary(grouping: hours) { day($0.startDate) }.map { date, worn in
            AppleRecord(type: "daily-wear-hours", id: "wear:" + date, date: date, value: Double(worn.count))
        }
    }

    /// One device per day (617 review #12): Apple Health's own day average mixes
    /// every app that writes the value (an Apple Watch and a Fitbit synced into
    /// Health), and each device measures it its own way. As src/source-priority.js
    /// does between services: the "home" source, the one with the most days in the
    /// window, holds; another fills only the days it has nothing.
    static func oneSource<T>(_ items: [T], day: (T) -> String, source: (T) -> String) -> [String: [T]] {
        var byDay: [String: [String: [T]]] = [:]
        for item in items { byDay[day(item), default: [:]][source(item), default: []].append(item) }
        var days: [String: Int] = [:]
        for sources in byDay.values { for key in sources.keys { days[key, default: 0] += 1 } }
        // Ties by name, so the choice never changes between two syncs.
        let home = days.max { a, b in a.value != b.value ? a.value < b.value : a.key > b.key }?.key
        return byDay.compactMapValues { sources in
            if let home, let own = sources[home] { return own }
            return sources.max { a, b in a.value.count != b.value.count ? a.value.count < b.value.count : a.key > b.key }?.value
        }
    }

    private static func sourceOf(_ sample: HKSample) -> String { sample.sourceRevision.source.bundleIdentifier }

    /// The day's average (resting heart rate, VO2max, walking heart rate), from one device.
    private func daily(_ id: HKQuantityTypeIdentifier, unit: HKUnit, type: String, prefix: String, scale: Double = 1, from: Date, to: Date) async -> [AppleRecord] {
        let list = await samples(HKQuantityType(id), from: from, to: to).compactMap { $0 as? HKQuantitySample }
        let byDay = Self.oneSource(list, day: { self.day($0.startDate) }, source: { Self.sourceOf($0) })
        return byDay.keys.sorted().compactMap { date -> AppleRecord? in
            guard let values = byDay[date]?.map({ $0.quantity.doubleValue(for: unit) }), !values.isEmpty else { return nil }
            let value = values.reduce(0, +) / Double(values.count)
            return AppleRecord(type: type, id: prefix + ":" + date, date: date, value: (value * scale * 10).rounded() / 10)
        }
    }

    /// The night's average (breathing, oxygen, wrist temperature) on the day of waking up, as the
    /// nights themselves are dated: the watch measures them in sleep, and a
    /// calendar day would split one night between two days. A sample from
    /// 15:00 on belongs to the next day. The query starts at 15:00 the day
    /// before `from`, so the first day is whole; a day after today (this
    /// evening's samples) waits for the morning.
    private func nightly(_ id: HKQuantityTypeIdentifier, unit: HKUnit, type: String, prefix: String, scale: Double = 1, precision: Double = 10, from: Date, to: Date) async -> [AppleRecord] {
        let list = await samples(HKQuantityType(id), from: from.addingTimeInterval(-9 * 3600), to: to).compactMap { $0 as? HKQuantitySample }
        // One device a night (617 review #12).
        let byDay = Self.oneSource(list, day: { self.wakeDay($0.startDate) }, source: { Self.sourceOf($0) })
            .mapValues { $0.map { $0.quantity.doubleValue(for: unit) } }
        let last = day(to)
        return byDay.keys.sorted().compactMap { date -> AppleRecord? in
            guard date <= last, let values = byDay[date], !values.isEmpty else { return nil }
            let value = values.reduce(0, +) / Double(values.count)
            return AppleRecord(type: type, id: prefix + ":" + date, date: date, value: (value * scale * precision).rounded() / precision)
        }
    }

    /// The day a night's sample counts for: from 15:00 on the next one.
    private func wakeDay(_ date: Date) -> String {
        guard calendar.component(.hour, from: date) >= 15 else { return day(date) }
        return day(calendar.date(byAdding: .day, value: 1, to: date) ?? date)
    }

    /// Each weighing (or body fat measurement) as it was taken.
    private func measurements(_ id: HKQuantityTypeIdentifier, unit: HKUnit, type: String, scale: Double = 1, from: Date, to: Date) async -> [AppleRecord] {
        await samples(HKQuantityType(id), from: from, to: to, predicate: notOurs).compactMap { sample -> AppleRecord? in
            guard let q = sample as? HKQuantitySample else { return nil }
            let value = q.quantity.doubleValue(for: unit) * scale
            return AppleRecord(type: type, id: q.uuid.uuidString, time: stamp(q.startDate), value: (value * 100).rounded() / 100)
        }
    }

    /// The night's HRV as RMSSD (what Google Health and the recovery model
    /// use), from the beat-to-beat readings of one device taken in the night's
    /// sleep, from before midnight too. Without a recorded sleep, or a reading
    /// in it, the readings between midnight and 10:00. Without beats the
    /// average SDNN Apple Health shows.
    private func dailyHRV(from: Date, to: Date, sleep: Bool) async -> [AppleRecord] {
        let unit = HKUnit.secondUnit(with: .milli)
        // From noon the day before, so the first night is whole.
        let start = from.addingTimeInterval(-12 * 3600), first = day(from)
        async let sdnnRead = samples(HKQuantityType(.heartRateVariabilitySDNN), from: start, to: to)
        async let beatsRead = samples(HKSeriesType.heartbeat(), from: start, to: to)
        async let sleepRead = sleep ? samples(HKCategoryType(.sleepAnalysis), from: start, to: to) : []
        // 0 = in bed, 2 = awake.
        let nights = Self.sleepNights(await sleepRead.compactMap { $0 as? HKCategorySample }.filter { $0.value != 0 && $0.value != 2 }
            .map { DateInterval(start: $0.startDate, end: max($0.startDate, $0.endDate)) })
        let slot = { (at: Date) in Self.hrvSlot(at, nights: nights, calendar: self.calendar) }
        // One device a day (617 review #12): an Apple Watch and a Fitbit synced into Health never averaged.
        let sdnnAll = await sdnnRead.compactMap { $0 as? HKQuantitySample }
        let sdnn = Self.oneSource(sdnnAll, day: { self.day(slot($0.startDate).day) }, source: { Self.sourceOf($0) }).values.flatMap { $0 }
        let beatsAll = await beatsRead.compactMap { $0 as? HKHeartbeatSeriesSample }.filter { slot($0.startDate).part != .rest }
        let beats = Self.oneSource(beatsAll, day: { self.day(slot($0.startDate).day) }, source: { Self.sourceOf($0) }).values.flatMap { $0 }
        var rmssd: [String: [HRVPart: [Double]]] = [:]
        let values = await concurrently(beats) { await self.rmssdOf($0) }
        for (series, value) in zip(beats, values) {
            let (at, part) = slot(series.startDate)
            if let value { rmssd[day(at), default: [:]][part, default: []].append(value) }
        }
        var bySdnn: [String: [HRVPart: [Double]]] = [:]
        for s in sdnn {
            let (at, part) = slot(s.startDate)
            bySdnn[day(at), default: [:]][part, default: []].append(s.quantity.doubleValue(for: unit))
        }
        // The best part of the day that has a reading.
        let best = { (parts: [HRVPart: [Double]]?) -> [Double]? in parts.flatMap { $0[.sleep] ?? $0[.morning] ?? $0[.rest] } }
        let days = Set(rmssd.keys).union(bySdnn.keys).filter { $0 >= first }
        return days.sorted().compactMap { date -> AppleRecord? in
            let mean = { (xs: [Double]) -> Double in xs.reduce(0, +) / Double(xs.count) }
            if let values = best(rmssd[date]), !values.isEmpty {
                return AppleRecord(type: "daily-heart-rate-variability", id: "hrv:" + date, date: date, value: (mean(values) * 10).rounded() / 10, metric: "rmssd")
            }
            guard let values = best(bySdnn[date]), !values.isEmpty else { return nil }
            return AppleRecord(type: "daily-heart-rate-variability", id: "hrv:" + date, date: date, value: (mean(values) * 10).rounded() / 10, metric: "sdnn")
        }
    }

    /// Where in the day an HRV reading was taken: the night's sleep, between
    /// midnight and 10:00 outside it, or later.
    enum HRVPart { case sleep, morning, rest }

    /// Asleep stretches less than an hour apart are one sleep; the ones of at
    /// least three hours are nights (a nap is not).
    static func sleepNights(_ asleep: [DateInterval]) -> [DateInterval] {
        var out: [DateInterval] = []
        for s in asleep.sorted(by: { $0.start < $1.start }) {
            if let last = out.last, s.start.timeIntervalSince(last.end) <= 3600 {
                out[out.count - 1] = DateInterval(start: last.start, end: max(last.end, s.end))
            } else {
                out.append(s)
            }
        }
        return out.filter { $0.duration >= 3 * 3600 }
    }

    /// The part of the day a reading belongs to and a moment of that day: one
    /// in a night's sleep counts for the day the night ends on.
    static func hrvSlot(_ at: Date, nights: [DateInterval], calendar: Calendar) -> (day: Date, part: HRVPart) {
        if let night = nights.first(where: { $0.contains(at) }) { return (night.end, .sleep) }
        return (at, calendar.component(.hour, from: at) < 10 ? .morning : .rest)
    }

    private final class BeatBox: @unchecked Sendable {
        var times: [Double] = []
        var gaps: [Bool] = []
        var done = false
    }

    private func rmssdOf(_ series: HKHeartbeatSeriesSample) async -> Double? {
        await withCheckedContinuation { continuation in
            let box = BeatBox()
            let query = HKHeartbeatSeriesQuery(heartbeatSeries: series) { _, time, gap, done, error in
                guard !box.done else { return }
                if error != nil { box.done = true; continuation.resume(returning: nil); return }
                box.times.append(time)
                box.gaps.append(gap)
                if done { box.done = true; continuation.resume(returning: Self.rmssd(times: box.times, gaps: box.gaps)) }
            }
            store.execute(query)
        }
    }

    /// Root mean square of successive differences of the beat intervals, in ms.
    static func rmssd(times: [Double], gaps: [Bool]) -> Double? {
        guard times.count >= 3, gaps.count == times.count else { return nil }
        var intervals: [Double?] = []
        for i in 1..<times.count {
            let ms = (times[i] - times[i - 1]) * 1000
            intervals.append(gaps[i] || ms < 300 || ms > 2000 ? nil : ms)
        }
        var squares: [Double] = []
        for i in 1..<intervals.count {
            if let a = intervals[i - 1], let b = intervals[i] { squares.append((b - a) * (b - a)) }
        }
        guard squares.count >= 10 else { return nil }
        return (squares.reduce(0, +) / Double(squares.count)).squareRoot()
    }

    /// Minutes per day in the heart-rate zones Google Health uses for the day's
    /// strain, as % of heart-rate reserve (Karvonen): light 40–59 %, moderate
    /// 60–74 %, vigorous 75–84 %, peak 85 % and more. Each sample counts until
    /// the next one, at most 5 minutes.
    /// VO2 max, walking heart rate, recovery, time in zones and hours worn.
    private func heart(from start: Date, recent: Date, to now: Date) async -> [AppleRecord] {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        var out = await daily(.vo2Max, unit: HKUnit(from: "ml/kg*min"), type: "daily-vo2-max", prefix: "vo2", from: start, to: now)
        out += await daily(.walkingHeartRateAverage, unit: bpm, type: "daily-walking-heart-rate", prefix: "whr", from: start, to: now)
        out += await daily(.heartRateRecoveryOneMinute, unit: bpm, type: "daily-heart-rate-recovery", prefix: "hrr", from: start, to: now)
        out += await zones(from: recent, to: now)
        out += await wearHours(from: recent, to: now)
        return out
    }

    private func breathing(from start: Date, to now: Date) async -> [AppleRecord] {
        var out = await nightly(.respiratoryRate, unit: .count().unitDivided(by: .minute()), type: "daily-respiratory-rate", prefix: "resp", from: start, to: now)
        out += await nightly(.oxygenSaturation, unit: .percent(), type: "daily-oxygen-saturation", prefix: "spo2", scale: 100, from: start, to: now)
        // The watch's wrist temperature in sleep (°C, one value a night), to hundredths:
        // the server compares it with the athlete's own nights (a few tenths matter).
        out += await nightly(.appleSleepingWristTemperature, unit: .degreeCelsius(), type: "daily-wrist-temperature", prefix: "wt", precision: 100, from: start, to: now)
        return out
    }

    private func body(from start: Date, to now: Date) async -> [AppleRecord] {
        var out = await measurements(.bodyMass, unit: .gramUnit(with: .kilo), type: "weight", from: start, to: now)
        out += await measurements(.bodyFatPercentage, unit: .percent(), type: "body-fat", scale: 100, from: start, to: now)
        out += await measurements(.leanBodyMass, unit: .gramUnit(with: .kilo), type: "lean-body-mass", from: start, to: now)
        return out
    }

    private func zones(from: Date, to: Date) async -> [AppleRecord] {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        let rest = await samples(HKQuantityType(.restingHeartRate), from: to.addingTimeInterval(-30 * 86400), to: to)
            .compactMap { ($0 as? HKQuantitySample)?.quantity.doubleValue(for: bpm) }
        let resting = rest.isEmpty ? 60 : rest.reduce(0, +) / Double(rest.count)
        let peak = await maxHeartRate(to: to)
        let reserve = peak - resting
        guard reserve > 40 else { return [] }
        var out: [AppleRecord] = []
        var dayStart = calendar.startOfDay(for: from)
        while dayStart < to {
            let dayEnd = calendar.date(byAdding: .day, value: 1, to: dayStart) ?? to
            let hr = await samples(HKQuantityType(.heartRate), from: dayStart, to: min(dayEnd, to)).compactMap { $0 as? HKQuantitySample }
            var minutes: [String: Double] = [:]
            for (i, s) in hr.enumerated() {
                let share = (s.quantity.doubleValue(for: bpm) - resting) / reserve
                let zone = share >= 0.85 ? "PEAK" : share >= 0.75 ? "VIGOROUS" : share >= 0.6 ? "MODERATE" : share >= 0.4 ? "LIGHT" : nil
                guard let zone else { continue }
                let next = i + 1 < hr.count ? hr[i + 1].startDate : s.endDate
                let length = min(300, max(1, next.timeIntervalSince(s.startDate), s.endDate.timeIntervalSince(s.startDate)))
                minutes[zone, default: 0] += length / 60
            }
            let date = day(dayStart)
            for (zone, value) in minutes where value >= 0.5 {
                out.append(AppleRecord(type: "time-in-heart-rate-zone", id: "zone:" + date + ":" + zone, start: stamp(dayStart), zone: zone, minutes: (value * 10).rounded() / 10))
            }
            dayStart = dayEnd
        }
        return out
    }

    /// The highest workout heart rate of half a year (a reading in a workout,
    /// not a spike at rest), 190 without workouts.
    private func maxHeartRate(to: Date) async -> Double {
        // Half a year of workouts changes little within a day: read once a day.
        let today = day(to), defaults = UserDefaults.standard
        if defaults.string(forKey: "appleMaxHeartRateDay") == today, defaults.double(forKey: "appleMaxHeartRate") > 0 {
            return defaults.double(forKey: "appleMaxHeartRate")
        }
        let value = await readMaxHeartRate(to: to)
        defaults.set(value, forKey: "appleMaxHeartRate")
        defaults.set(today, forKey: "appleMaxHeartRateDay")
        return value
    }

    private func readMaxHeartRate(to: Date) async -> Double {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        let workouts = await samples(HKObjectType.workoutType(), from: to.addingTimeInterval(-183 * 86400), to: to).compactMap { $0 as? HKWorkout }
        let peaks = workouts.compactMap { $0.statistics(for: HKQuantityType(.heartRate))?.maximumQuantity()?.doubleValue(for: bpm) }.filter { $0 > 120 && $0 < 225 }.sorted()
        guard !peaks.isEmpty else { return 190 }
        // The second highest when there are several: one sensor spike does not count.
        return peaks.count >= 3 ? peaks[peaks.count - 2] : peaks[peaks.count - 1]
    }

    /// Nights (and naps) with their stages. Several apps can record the same
    /// night; the one with stages (the watch) wins, else the one with most sleep.
    /// "In bed" samples (often the iPhone's, not the watch's) that overlap the
    /// sleep widen the night to the time in bed, so the server gets the real
    /// efficiency and the time it took to fall asleep (src/apple-health.js).
    private func nights(from: Date, to: Date) async -> [AppleRecord] {
        let recorded = await samples(HKCategoryType(.sleepAnalysis), from: from, to: to).compactMap { $0 as? HKCategorySample }
        let inBed = recorded.filter { $0.value == 0 }  // 0 = in bed, not sleep
        let all = recorded.filter { $0.value != 0 }
        // Samples closer than an hour belong to one sleep.
        var clusters: [[HKCategorySample]] = []
        var clusterEnd = Date.distantPast
        for s in all.sorted(by: { $0.startDate < $1.startDate }) {
            if clusters.isEmpty || s.startDate.timeIntervalSince(clusterEnd) > 3600 {
                clusters.append([s])
            } else {
                clusters[clusters.count - 1].append(s)
            }
            clusterEnd = max(clusterEnd, s.endDate)
        }
        return clusters.compactMap { cluster -> AppleRecord? in
            let bySource = Dictionary(grouping: cluster) { $0.sourceRevision.source.bundleIdentifier }
            func minutes(_ xs: [HKCategorySample], _ values: Set<Int>) -> Double { xs.filter { values.contains($0.value) }.reduce(0) { $0 + $1.endDate.timeIntervalSince($1.startDate) / 60 } }
            let staged: Set<Int> = [3, 4, 5]
            guard let best = bySource.values.max(by: { a, b in
                let (sa, sb) = (minutes(a, staged), minutes(b, staged))
                return sa != sb ? sa < sb : minutes(a, [1, 3, 4, 5]) < minutes(b, [1, 3, 4, 5])
            }), let start = best.map(\.startDate).min(), let end = best.map(\.endDate).max() else { return nil }
            let asleep = minutes(best, [1, 3, 4, 5])
            guard asleep >= 20 else { return nil }
            let stages = best.compactMap { s -> AppleRecord.Stage? in
                let type: String? = [1: "ASLEEP", 2: "AWAKE", 3: "CORE", 4: "DEEP", 5: "REM"][s.value]
                return type.map { AppleRecord.Stage(type: $0, start: stamp(s.startDate), end: stamp(s.endDate)) }
            }
            // A short sleep in the day is a nap.
            let hour = calendar.component(.hour, from: start)
            let nap = asleep < 180 && hour >= 9 && hour < 20
            // The time in bed around this sleep; the id stays the sleep's start.
            let bed = inBed.filter { $0.endDate > start && $0.startDate < end }
            let bedStart = min(start, bed.map(\.startDate).min() ?? start)
            let bedEnd = max(end, bed.map(\.endDate).max() ?? end)
            var record = AppleRecord(type: "sleep", id: "sleep:" + stamp(start), start: stamp(bedStart), end: stamp(bedEnd), stages: stages, nap: nap)
            if !bed.isEmpty { record.inBed = true }
            return record
        }
    }

    /// Workouts with their summary and the heart rate for the chart.
    private func workouts(from: Date, to: Date) async -> [AppleRecord] {
        let list = await samples(HKObjectType.workoutType(), from: from, to: to, predicate: notOurs).compactMap { $0 as? HKWorkout }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        var out: [AppleRecord] = []
        for w in list {
            func sum(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit) -> Double? { w.statistics(for: HKQuantityType(id))?.sumQuantity()?.doubleValue(for: unit) }
            func average(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit) -> Double? { w.statistics(for: HKQuantityType(id))?.averageQuantity()?.doubleValue(for: unit) }
            let indoor = (w.metadata?[HKMetadataKeyIndoorWorkout] as? NSNumber)?.boolValue == true
            let distance = sum(.distanceCycling, .meter()) ?? sum(.distanceWalkingRunning, .meter()) ?? sum(.distanceSwimming, .meter())
            let heart = w.statistics(for: HKQuantityType(.heartRate))
            let elevation = (w.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity)?.doubleValue(for: .meter())
            var record = AppleRecord(type: "exercise", id: w.uuid.uuidString, start: stamp(w.startDate), end: stamp(w.endDate))
            let openWater = (w.metadata?[HKMetadataKeySwimmingLocationType] as? NSNumber)?.intValue == HKWorkoutSwimmingLocationType.openWater.rawValue
            record.activity = Self.activityName(w.workoutActivityType, indoor: indoor, openWater: openWater)
            record.sourceName = w.sourceRevision.source.name
            record.activeSeconds = w.duration
            record.kcal = sum(.activeEnergyBurned, .kilocalorie())
            record.distanceMeters = distance
            record.avgHr = heart?.averageQuantity()?.doubleValue(for: bpm)
            record.maxHr = heart?.maximumQuantity()?.doubleValue(for: bpm)
            record.elevationGain = elevation
            record.avgPower = average(.cyclingPower, .watt()) ?? average(.runningPower, .watt())
            record.avgCadence = average(.cyclingCadence, bpm)
            out.append(record)
        }
        let spans = list.map { (start: $0.startDate, end: $0.endDate) }
        let series = await concurrently(spans) { await self.heartRateSeries(from: $0.start, to: $0.end) }
        for i in out.indices { out[i].heartRate = series[i] }
        return out
    }

    /// The work for each item, at most `limit` at a time (HealthKit answers
    /// each query on its own queue), in the items' order.
    private func concurrently<T, R: Sendable>(_ items: [T], limit: Int = 4, _ work: @escaping @Sendable (T) async -> R) async -> [R] {
        let box = Items(items)
        return await withTaskGroup(of: (Int, R).self) { group in
            var results = [R?](repeating: nil, count: items.count)
            var next = 0
            while next < min(limit, items.count) {
                let i = next
                group.addTask { (i, await work(box.items[i])) }
                next += 1
            }
            while let (i, value) = await group.next() {
                results[i] = value
                if next < items.count {
                    let j = next
                    group.addTask { (j, await work(box.items[j])) }
                    next += 1
                }
            }
            return results.map { $0! }
        }
    }

    /// HealthKit objects handed to the queries above; they are read only.
    private struct Items<T>: @unchecked Sendable {
        let items: [T]
        init(_ items: [T]) { self.items = items }
    }

    /// Heart rate through a workout as [seconds from the start, bpm], averaged
    /// per 10 s (longer steps for long workouts, at most 2000 points).
    private func heartRateSeries(from: Date, to: Date) async -> [[Int]]? {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        let hr = await samples(HKQuantityType(.heartRate), from: from, to: to).compactMap { $0 as? HKQuantitySample }
        guard hr.count >= 2 else { return nil }
        let step = max(10, to.timeIntervalSince(from) / 2000)
        var buckets: [Int: (sum: Double, count: Double)] = [:]
        for s in hr {
            let key = Int(s.startDate.timeIntervalSince(from) / step)
            let v = buckets[key] ?? (0, 0)
            buckets[key] = (v.sum + s.quantity.doubleValue(for: bpm), v.count + 1)
        }
        return buckets.keys.sorted().map { key -> [Int] in
            let v = buckets[key]!
            return [Int(Double(key) * step), Int((v.sum / v.count).rounded())]
        }
    }

    /// HKWorkoutActivityType as the names src/apple-health.js knows.
    static func activityName(_ type: HKWorkoutActivityType, indoor: Bool, openWater: Bool = false) -> String {
        switch type {
        case .running: return indoor ? "indoorRunning" : "running"
        case .cycling: return indoor ? "indoorCycling" : "cycling"
        case .walking: return "walking"
        case .hiking: return "hiking"
        case .swimming: return openWater ? "openWaterSwimming" : "swimming"
        case .traditionalStrengthTraining: return "traditionalStrengthTraining"
        case .functionalStrengthTraining: return "functionalStrengthTraining"
        case .highIntensityIntervalTraining: return "highIntensityIntervalTraining"
        case .yoga: return "yoga"
        case .rowing: return "rowing"
        case .elliptical: return "elliptical"
        case .crossTraining: return "crossTraining"
        case .coreTraining: return "coreTraining"
        case .pilates: return "pilates"
        case .soccer: return "soccer"
        case .tennis: return "tennis"
        case .crossCountrySkiing: return "crossCountrySkiing"
        case .downhillSkiing: return "downhillSkiing"
        case .stairClimbing: return "stairClimbing"
        case .mixedCardio: return "mixedCardio"
        case .badminton: return "badminton"
        case .squash: return "squash"
        case .tableTennis: return "tableTennis"
        case .pickleball: return "pickleball"
        case .golf: return "golf"
        case .hockey: return "hockey"
        case .rugby: return "rugby"
        case .climbing: return "climbing"
        case .skatingSports: return "skatingSports"
        case .snowboarding: return "snowboarding"
        case .surfingSports: return "surfingSports"
        case .sailing: return "sailing"
        case .stairs: return "stairs"
        case .basketball: return "basketball"
        case .volleyball: return "volleyball"
        case .handball: return "handball"
        case .baseball: return "baseball"
        case .softball: return "softball"
        case .americanFootball: return "americanFootball"
        case .australianFootball: return "australianFootball"
        case .cricket: return "cricket"
        case .lacrosse: return "lacrosse"
        case .racquetball: return "racquetball"
        case .boxing: return "boxing"
        case .kickboxing: return "kickboxing"
        case .martialArts: return "martialArts"
        case .wrestling: return "wrestling"
        case .fencing: return "fencing"
        case .cardioDance: return "cardioDance"
        case .socialDance: return "socialDance"
        case .barre: return "barre"
        case .taiChi: return "taiChi"
        case .mindAndBody: return "mindAndBody"
        case .flexibility: return "flexibility"
        case .cooldown: return "cooldown"
        case .preparationAndRecovery: return "preparationAndRecovery"
        case .jumpRope: return "jumpRope"
        case .stepTraining: return "stepTraining"
        case .gymnastics: return "gymnastics"
        case .trackAndField: return "trackAndField"
        case .archery: return "archery"
        case .bowling: return "bowling"
        case .curling: return "curling"
        case .discSports: return "discSports"
        case .equestrianSports: return "equestrianSports"
        case .fishing: return "fishing"
        case .hunting: return "hunting"
        case .waterPolo: return "waterPolo"
        case .waterFitness: return "waterFitness"
        case .handCycling: return "handCycling"
        case .wheelchairWalkPace: return "wheelchairWalkPace"
        case .wheelchairRunPace: return "wheelchairRunPace"
        case .play: return "play"
        case .fitnessGaming: return "fitnessGaming"
        case .paddleSports: return "paddleSports"
        case .snowSports: return "snowSports"
        default: return "other"
        }
    }
}
