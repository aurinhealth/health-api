import Foundation
import HealthKit
import Observation

/// Writing to Apple Health (Zdroje dat → Apple Health → Aurin posílá): done
/// workouts logged in Aurin as HKWorkout, and the chosen health data the
/// app itself has: the weight typed in, the day's food (energy, macros,
/// fibre, sugars and sodium) and water. Under Tréninky z jiných aplikací also Wahoo's and Google
/// Health's workouts, which the server lists (writeForwarded). The "Jak to šlo?" rating of a done workout goes on its workout
/// there as its effort (iOS 18). iOS asks for write permission only for the
/// types switched on.
///
/// Each sample carries a sync identifier (aurin:…) and a version, so a
/// newer value of the same day or workout replaces the older one in Apple
/// Health instead of adding a second. The reading side (AppleHealth.swift)
/// skips what Aurin wrote, so nothing comes back as a second copy.
@MainActor
@Observable
final class AppleHealthExport {
    static let shared = AppleHealthExport()

    /// Apple Health's preferences; the server keeps a copy (sync_preferences).
    private(set) var prefs: SyncPrefs

    /// What the server already writes to Google Health ("activities", "weight",
    /// "nutrition", "water"). The Google Health iPhone app also reads Apple Health, so the
    /// same data written here too counted twice there: Google's copy wins.
    private(set) var viaGoogle: Set<String>

    @ObservationIgnored private let store = HKHealthStore()
    @ObservationIgnored private var askingNutrients = false
    /// This iPhone's switches, one set per account and server. iOS keeps its permission through a sign-out,
    /// so only what the account itself switched on here may write, never the server's copy. They never leave
    /// the phone and stay when the account signs out: it finds them as they were.
    private static func prefsKey(_ account: Int) -> String {
        (ServerChoice.current == .live ? "appleHealth.export." : "appleHealth.export.staging.") + String(account)
    }
    /// One set for the whole phone, before it was the account's.
    private static let oldPrefsKey = "appleHealth.export"
    /// The water of Aurin's own drinks: each by its share of water (hydrationMl),
    /// not plain water alone, which wrote 0 ml for tea or juice (app audit F16).
    static func waterOf(_ drinks: [FoodSnapshot.Drink]) -> Double {
        drinks.filter { $0.app == nil }.reduce(0.0) { $0 + ($1.hydrationMl ?? ($1.kind == "water" ? $1.ml ?? 0 : 0)) }
    }

    private static let writtenKey = "appleHealth.written"
    private static let viaGoogleKey = "appleHealth.viaGoogle"

    static let healthTypes = ["weight", "nutrition", "water", "sleep", "heartRate", "restingHR", "spO2", "respiration", "steps"]

    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    /// Only the live server writes: the test server's items carry the same sync
    /// identifiers and would replace the live server's values in Apple Health.
    /// Nor before the signed-in account is known (after an expired session it may be someone else).
    var writes: Bool { isAvailable && ServerChoice.current == .live && !AppModel.accountUnconfirmed }

    /// Something is written to Apple Health.
    var isOn: Bool { prefs.pushActivities || prefs.health.any || forwards(prefs) }

    /// Other apps' workouts are written here (Tréninky z jiných aplikací).
    static func forwards(_ prefs: SyncPrefs) -> Bool { !(prefs.forward ?? []).isEmpty }
    private func forwards(_ prefs: SyncPrefs) -> Bool { Self.forwards(prefs) }

    private init() {
        Self.adoptWrites()
        prefs = Self.savedPrefs()
        viaGoogle = Set(UserDefaults.standard.stringArray(forKey: Self.viaGoogleKey) ?? [])
    }

    private static func account(_ defaults: UserDefaults) -> Int? { defaults.object(forKey: AvatarStore.idKey) as? Int }

    /// Once after the update: the signed-in account goes on writing, unless Apple Health
    /// is connected here for someone else.
    static func adoptWrites(_ defaults: UserDefaults = .standard) {
        guard ServerChoice.current == .live, let account = account(defaults), let old = defaults.data(forKey: oldPrefsKey) else { return }
        defaults.removeObject(forKey: oldPrefsKey)
        if let reader = defaults.string(forKey: "appleHealth.owner"), reader != String(account) { return }
        if defaults.data(forKey: prefsKey(account)) == nil { defaults.set(old, forKey: prefsKey(account)) }
    }

    static func savedPrefs(_ defaults: UserDefaults = .standard) -> SyncPrefs {
        guard let account = account(defaults), let data = defaults.data(forKey: prefsKey(account)),
              let saved = try? JSONDecoder().decode(SyncPrefs.self, from: data) else { return .off }
        return saved
    }

    /// false when this iPhone does not know the signed-in account yet.
    @discardableResult
    static func keep(_ prefs: SyncPrefs, _ defaults: UserDefaults = .standard) -> Bool {
        guard !defaults.bool(forKey: AppModel.accountUncheckedKey), let account = account(defaults),
              let data = try? JSONEncoder().encode(prefs) else { return false }
        defaults.set(data, forKey: prefsKey(account))
        return true
    }

    /// The server only turns off here: disconnecting Wahoo or Google ended their workouts (a new
    /// yes is needed), and "all" without the yes to other apps' data is what the server says.
    /// What another iPhone of the account switched on stays there.
    static func limited(_ local: SyncPrefs, by server: SyncPrefs) -> SyncPrefs {
        var out = local
        let allowed = server.forward ?? []
        out.forward = local.forward?.filter { allowed.contains($0) }
        if local.health == .all { out.health = server.health }
        return out
    }

    /// What to send after a change here (before → next): the change on top of the account's copy on the
    /// server, so another iPhone's switches, and the yes given with them, stay. What is on here and never
    /// got there (no signal) goes too.
    static func merged(_ server: SyncPrefs, before: SyncPrefs, next: SyncPrefs) -> SyncPrefs {
        func changed(_ kept: [String], _ old: [String], _ new: [String]) -> [String] {
            kept.filter { new.contains($0) || !old.contains($0) } + new.filter { !kept.contains($0) }
        }
        var out = next
        if next.pushActivities == before.pushActivities { out.pushActivities = server.pushActivities || next.pushActivities }
        out.forward = changed(server.forward ?? [], before.forward ?? [], next.forward ?? [])
        if case .some(let old) = before.health, case .some(let new) = next.health {
            switch server.health {
            case .some(let kept): out.health = .some(changed(kept, old, new))
            case .all:
                let off = old.filter { !new.contains($0) }
                out.health = off.isEmpty ? .all : .some(healthTypes.filter { !off.contains($0) })
            }
        }
        return out
    }

    /// The account signed in is known: its own switches on this iPhone, off for any other.
    func reloadPrefs() {
        Self.adoptWrites()
        prefs = Self.savedPrefs()
    }

    /// The account's switch on this iPhone; false when the account is not known yet.
    @discardableResult
    func setPrefs(_ next: SyncPrefs) -> Bool {
        guard Self.keep(next) else { return false }
        prefs = next
        return true
    }

    /// From Zdroje dat → Google Health → Aurin posílá: what really goes there (connected,
    /// switched on and with the permission to write it).
    func setGoogle(_ google: SyncDestination?) {
        var types = Set<String>()
        if let google, google.connected == true {
            let missing = Set(google.missingScopes ?? [])
            if google.prefs.pushActivities && !missing.contains("activityWrite") { types.insert("activities") }
            if google.prefs.health.allows("weight") && !missing.contains("weightWrite") { types.insert("weight") }
            if google.prefs.health.allows("nutrition") && !missing.contains("nutritionWrite") { types.insert("nutrition") }
            if google.prefs.health.allows("water") && !missing.contains("nutritionWrite") { types.insert("water") }
        }
        viaGoogle = types
        UserDefaults.standard.set(types.sorted(), forKey: Self.viaGoogleKey)
    }

    /// Done workouts go to Apple Health (not when they go to Google Health).
    var writesWorkouts: Bool { prefs.pushActivities && !viaGoogle.contains("activities") }

    /// Signing out or another account: the next one writes only after its own switch here (savedPrefs).
    /// The switches stay on the phone for the account they belong to.
    func reset() {
        prefs = .off
        UserDefaults.standard.removeObject(forKey: Self.othersWrittenKey)
        UserDefaults.standard.removeObject(forKey: Self.othersAtKey)
        viaGoogle = []
        UserDefaults.standard.removeObject(forKey: Self.viaGoogleKey)
        UserDefaults.standard.removeObject(forKey: Self.writtenKey)
    }

    /// The health data were paused: the account switches writing on again.
    func forgetSwitches() {
        prefs = .off
        if let account = Self.account(.standard) { UserDefaults.standard.removeObject(forKey: Self.prefsKey(account)) }
    }

    /// The types iOS is asked to let Aurin write, for these preferences.
    static func shareTypes(_ prefs: SyncPrefs) -> Set<HKSampleType> {
        var types = Set<HKSampleType>()
        if prefs.pushActivities {
            types.insert(HKObjectType.workoutType())
            if #available(iOS 18.0, *) { types.insert(HKQuantityType(.workoutEffortScore)) }
        }
        if forwards(prefs) {
            types.insert(HKObjectType.workoutType())
            types.formUnion([HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceCycling),
                             HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceSwimming)])
        }
        if prefs.health.allows("weight") { types.insert(HKQuantityType(.bodyMass)) }
        if prefs.health.allows("nutrition") {
            types.formUnion([HKQuantityType(.dietaryEnergyConsumed), HKQuantityType(.dietaryProtein),
                             HKQuantityType(.dietaryCarbohydrates), HKQuantityType(.dietaryFatTotal)])
            types.formUnion(nutrientTypes)
        }
        if prefs.health.allows("water") { types.insert(HKQuantityType(.dietaryWater)) }
        for (type, sample) in otherTypes where prefs.health.allows(type) { types.insert(sample) }
        return types
    }

    /// Health data from other apps (src/apple-health-forward.js) and Apple's type for each.
    static let otherTypes: [(String, HKSampleType)] = [
        ("sleep", HKCategoryType(.sleepAnalysis)), ("heartRate", HKQuantityType(.heartRate)), ("restingHR", HKQuantityType(.restingHeartRate)),
        ("spO2", HKQuantityType(.oxygenSaturation)), ("respiration", HKQuantityType(.respiratoryRate)), ("steps", HKQuantityType(.stepCount))
    ]

    /// Fibre, sugars and sodium of the food log (2026-11), beside the macros.
    static let nutrientTypes: Set<HKSampleType> = [HKQuantityType(.dietaryFiber), HKQuantityType(.dietarySugar), HKQuantityType(.dietarySodium)]

    /// The iOS permission sheet for what these preferences write.
    func requestAccess(_ next: SyncPrefs) async throws {
        guard isAvailable else { throw APIError.message(L10n.tr("Apple Health na tomhle zařízení není.")) }
        let types = Self.shareTypes(next)
        guard !types.isEmpty else { return }
        // Other apps' workouts: reading workouts too, so one Apple Health has
        // already (the Wahoo app's) is seen and not written twice (hasWorkout).
        try await store.requestAuthorization(toShare: types, read: Self.forwards(next) ? [HKObjectType.workoutType()] : [])
    }

    private func allowed(_ type: HKObjectType) -> Bool {
        store.authorizationStatus(for: type) == .sharingAuthorized
    }

    private func version() -> NSNumber { NSNumber(value: Int(Date().timeIntervalSince1970 * 1000)) }

    /// Aurin's sync identifier: a newer version of the same one replaces a copy.
    /// Before 2026-11 it began with "loadwise:"; such a copy is taken away when its
    /// item is written again (removeLegacy), so nothing counts twice.
    nonisolated static let syncPrefix = "aurin:"
    nonisolated static let legacySyncPrefix = "loadwise:"

    private func metadata(_ id: String) -> [String: Any] {
        [HKMetadataKeySyncIdentifier: Self.syncPrefix + id, HKMetadataKeySyncVersion: version()]
    }

    /// Deletes the copies written under the old identifiers of these items (only Aurin's
    /// own), after their new copy is saved. Each item is looked for once (legacyClearedKey).
    static func removeLegacy(_ type: HKObjectType, ids: [String], from store: HKHealthStore) async {
        let cleared = UserDefaults.standard.stringArray(forKey: legacyClearedKey) ?? []
        let done = Set(cleared)
        let todo = Array(Set(ids.filter { !done.contains($0) }))
        guard !todo.isEmpty else { return }
        let predicate = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: todo.map { legacySyncPrefix + $0 })
        guard (try? await store.deleteObjects(of: type, predicate: predicate)) != nil else { return }
        UserDefaults.standard.set(Array((cleared + todo).suffix(2000)), forKey: legacyClearedKey)
    }
    private static let legacyClearedKey = "health.legacyCleared"

    /// A workout's copy from before 2026-11 goes once the new one is saved; its
    /// effort ("Jak to šlo?") moves over to the new one first.
    private func replaceLegacyWorkout(_ key: String, with workout: HKWorkout?) async {
        let id = "workout:" + key
        guard !(UserDefaults.standard.stringArray(forKey: Self.legacyClearedKey) ?? []).contains(id) else { return }
        if #available(iOS 18.0, *), let workout {
            let predicate = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [Self.legacySyncPrefix + id])
            for old in await samples(HKObjectType.workoutType(), predicate) {
                guard let old = old as? HKWorkout else { continue }
                for effort in await samples(HKQuantityType(.workoutEffortScore), HKQuery.predicateForWorkoutEffortSamplesRelated(workout: old, activity: nil)) {
                    guard let effort = effort as? HKQuantitySample else { continue }
                    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                        store.relateWorkoutEffortSample(effort, with: workout, activity: nil) { _, error in
                            if let error { print("Apple Health effort failed", error.localizedDescription) }
                            continuation.resume()
                        }
                    }
                }
            }
        }
        await Self.removeLegacy(.workoutType(), ids: [id], from: store)
    }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate) async -> [HKSample] {
        await withCheckedContinuation { continuation in
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                continuation.resume(returning: samples ?? [])
            }
            store.execute(query)
        }
    }

    // MARK: Workouts

    /// A done workout. nil when it went in, else the message for the sheet.
    func saveWorkout(_ activity: ActivityToSync) async -> String? {
        guard isAvailable else { return L10n.tr("Apple Health na tomhle zařízení není.") }
        guard !AppModel.accountUnconfirmed else { return L10n.tr("Server neodpověděl.") }
        guard writes else { return L10n.tr("Na testovacím serveru Aurin do Apple Health nezapisuje.") }
        guard allowed(HKObjectType.workoutType()) else { return L10n.tr("Aurin nemá povolený zápis tréninků do Apple Health. Povol ho v aplikaci Zdraví → profil → Aplikace → Aurin.") }
        let end = (activity.start ?? Self.noon(activity.date)).addingTimeInterval(TimeInterval(activity.minutes * 60))
        let start = end.addingTimeInterval(-TimeInterval(activity.minutes * 60))
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = activity.type.map(Self.workoutType) ?? Self.activityType(activity.sport)
        // A swim typed in by hand has no pool length: Health takes it as unknown.
        if configuration.activityType == .swimming { configuration.swimmingLocationType = activity.type == "OpenWaterSwim" ? .openWater : .unknown }
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: HKDevice.local())
        var meta = metadata("workout:" + activity.key)
        meta[HKMetadataKeyWorkoutBrandName] = "Aurin"
        do {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                builder.beginCollection(withStart: start) { _, error in
                    if let error { continuation.resume(throwing: error) } else { continuation.resume() }
                }
            }
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                builder.addMetadata(meta) { _, error in
                    if let error { continuation.resume(throwing: error) } else { continuation.resume() }
                }
            }
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                builder.endCollection(withEnd: end) { _, error in
                    if let error { continuation.resume(throwing: error) } else { continuation.resume() }
                }
            }
            let workout = try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<HKWorkout?, Error>) in
                builder.finishWorkout { workout, error in
                    if let error { continuation.resume(throwing: error) } else { continuation.resume(returning: workout) }
                }
            }
            await replaceLegacyWorkout(activity.key, with: workout)
            return nil
        } catch {
            return error.localizedDescription
        }
    }

    /// Změnit typ aktivity on a workout made in the app: its copy in Apple
    /// Health is saved again with the new type; the same sync identifier with
    /// a newer version replaces the old one.
    func changeWorkoutType(key: String, type: String) async {
        guard writes, prefs.pushActivities, allowed(HKObjectType.workoutType()) else { return }
        let predicate = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [Self.syncPrefix, Self.legacySyncPrefix].map { $0 + "workout:" + key })
        let found: HKWorkout? = await withCheckedContinuation { continuation in
            let query = HKSampleQuery(sampleType: .workoutType(), predicate: predicate, limit: 1, sortDescriptors: nil) { _, samples, _ in
                continuation.resume(returning: samples?.first as? HKWorkout)
            }
            store.execute(query)
        }
        guard let old = found else { return }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = Self.workoutType(type)
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: HKDevice.local())
        var meta = metadata("workout:" + key)
        meta[HKMetadataKeyWorkoutBrandName] = "Aurin"
        do {
            try await builder.beginCollection(at: old.startDate)
            try await builder.addMetadata(meta)
            try await builder.endCollection(at: old.endDate)
            let workout = try await builder.finishWorkout()
            await replaceLegacyWorkout(key, with: workout)
        } catch {
            // The old copy stays; the type is right in the app.
        }
    }

    /// A workout Aurin wrote (saveWorkout) taken away again: the coach's Zapsat
    /// trénink undone with Vrátit or "vrať to".
    func removeWorkout(key: String) async {
        guard writes, allowed(HKObjectType.workoutType()) else { return }
        let predicate = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [Self.syncPrefix + "workout:" + key])
        _ = try? await store.deleteObjects(of: HKObjectType.workoutType(), predicate: predicate)
    }

    /// A time the server sent (toISOString).
    static func serverDate(_ value: String?) -> Date? { value.flatMap { serverTime.date(from: $0) } }

    // MARK: Workouts from other apps

    @ObservationIgnored private var forwarding = false
    private static let forwardedAtKey = "appleHealth.forwardedAt"
    /// The server's times (toISOString: with milliseconds).
    private static let serverTime: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    /// Wahoo's and Google Health's workouts the server lists (src/watch-forward.js
    /// appleForwardList), each written once: one Apple Health has at about that
    /// time already (the Wahoo app writes there itself, or the watch recorded it)
    /// stays as it is; one that comes later replaces Aurin's copy
    /// (removeForwardedTwins). At most every ten minutes unless `force`.
    func writeForwarded(api: APIClient, force: Bool = false) async {
        guard forwards(prefs), writes, api.hasSession, !forwarding, allowed(HKObjectType.workoutType()) else { return }
        let defaults = UserDefaults.standard
        if !force, let at = defaults.object(forKey: Self.forwardedAtKey) as? Date, Date().timeIntervalSince(at) < 600 { return }
        forwarding = true
        defer { forwarding = false }
        guard let list = try? await api.forwardedWorkouts() else { return }
        defaults.set(Date(), forKey: Self.forwardedAtKey)
        for item in list {
            // The list is the account's: what only another iPhone has switched on is left for that one.
            guard (prefs.forward ?? []).contains(where: { item.key.hasPrefix($0 + ":") }) else { continue }
            guard let start = Self.serverTime.date(from: item.start), item.minutes > 0 else { continue }
            let end = start.addingTimeInterval(TimeInterval(item.minutes * 60))
            let status: String
            if await hasWorkout(from: start, to: end) {
                status = "same"
            } else if await saveForwarded(item, start: start, end: end) {
                status = "sent"
            } else {
                continue
            }
            try? await api.forwardedWorkoutDone(key: item.key, status: status)
        }
        await removeForwardedTwins()
    }

    /// A forwarded copy whose app wrote the same workout later (the Wahoo app
    /// opened hours after a ride uploaded over Wi-Fi) goes, with its calories and
    /// distance, so the ride and its energy are in Apple Health once.
    private func removeForwardedTwins() async {
        let recent = HKQuery.predicateForSamples(withStart: Date().addingTimeInterval(-14 * 86400), end: nil)
        let own = await samples(HKObjectType.workoutType(), NSCompoundPredicate(andPredicateWithSubpredicates: [recent, HKQuery.predicateForObjects(from: HKSource.default())]))
            .compactMap { $0 as? HKWorkout }
            .filter { ($0.metadata?[HKMetadataKeySyncIdentifier] as? String)?.hasPrefix(Self.syncPrefix + "forward:") == true }
        guard !own.isEmpty else { return }
        let ownSource = HKSource.default().bundleIdentifier
        for copy in own {
            let others = await samples(HKObjectType.workoutType(), HKQuery.predicateForSamples(withStart: copy.startDate, end: copy.endDate))
            let half = copy.endDate.timeIntervalSince(copy.startDate) / 2
            guard others.contains(where: { $0.sourceRevision.source.bundleIdentifier != ownSource
                && min($0.endDate, copy.endDate).timeIntervalSince(max($0.startDate, copy.startDate)) >= half }) else { continue }
            let linked = HKQuery.predicateForObjects(from: copy)
            for type in [HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceCycling), HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceSwimming)] {
                _ = try? await store.deleteObjects(of: type, predicate: linked)
            }
            try? await store.delete(copy)
        }
    }

    /// Apple Health has a workout over at least half of this time (any app's, Aurin's too).
    private func hasWorkout(from start: Date, to end: Date) async -> Bool {
        let found = await samples(HKObjectType.workoutType(), HKQuery.predicateForSamples(withStart: start, end: end))
        return found.contains { min($0.endDate, end).timeIntervalSince(max($0.startDate, start)) >= end.timeIntervalSince(start) / 2 }
    }

    private func saveForwarded(_ item: ForwardedWorkout, start: Date, end: Date) async -> Bool {
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = Self.workoutType(item.type)
        if item.type.hasPrefix("Virtual") { configuration.locationType = .indoor }
        // Health shows where it came from (Wahoo's terms ask for it), as text only.
        let maker = item.key.hasPrefix("wahoo:") ? "Wahoo Fitness" : "Google"
        let device = HKDevice(name: nil, manufacturer: maker, model: nil, hardwareVersion: nil, firmwareVersion: nil,
                              softwareVersion: nil, localIdentifier: nil, udiDeviceIdentifier: nil)
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: device)
        var measured: [HKSample] = []
        if let kcal = item.kcal, kcal > 0, allowed(HKQuantityType(.activeEnergyBurned)) {
            measured.append(HKQuantitySample(type: HKQuantityType(.activeEnergyBurned), quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end))
        }
        if let metres = item.distance, metres > 0, let type = Self.distanceType(configuration.activityType), allowed(type) {
            measured.append(HKQuantitySample(type: type, quantity: HKQuantity(unit: .meter(), doubleValue: metres), start: start, end: end))
        }
        do {
            try await builder.beginCollection(at: start)
            if !measured.isEmpty { try await builder.addSamples(measured) }
            try await builder.addMetadata(metadata("forward:" + item.key))
            try await builder.endCollection(at: end)
            return try await builder.finishWorkout() != nil
        } catch {
            print("Apple Health forward failed", error.localizedDescription)
            return false
        }
    }

    private static func distanceType(_ activity: HKWorkoutActivityType) -> HKQuantityType? {
        switch activity {
        case .cycling: return HKQuantityType(.distanceCycling)
        case .running, .walking, .hiking: return HKQuantityType(.distanceWalkingRunning)
        case .swimming: return HKQuantityType(.distanceSwimming)
        default: return nil
        }
    }

    // MARK: Health data from other apps

    @ObservationIgnored private var writingOthers = false
    private static let othersAtKey = "appleHealth.othersAt"
    private static let othersWrittenKey = "appleHealth.othersWritten"

    /// What Google Health sent Aurin from the user's watch (src/apple-health-forward.js),
    /// for the types ticked under Z tvých dalších aplikací. Each item keeps one
    /// sync identifier, so a changed value replaces the earlier one; what did not
    /// change is not written again. At most every half hour unless `days` asks.
    func writeOthers(api: APIClient, days: Int? = nil) async {
        let wanted = Self.otherTypes.filter { prefs.health.allows($0.0) && allowed($0.1) }
        guard !wanted.isEmpty, writes, api.hasSession, !writingOthers else { return }
        let defaults = UserDefaults.standard
        if days == nil, let at = defaults.object(forKey: Self.othersAtKey) as? Date, Date().timeIntervalSince(at) < 1800 { return }
        writingOthers = true
        defer { writingOthers = false }
        guard let data = try? await api.forwardedHealth(days: days ?? 2) else { return }
        defaults.set(Date(), forKey: Self.othersAtKey)
        let on = Set(wanted.map(\.0))
        var written = defaults.dictionary(forKey: Self.othersWrittenKey) as? [String: String] ?? [:]
        var samples: [HKObject] = []
        var changed: [String: String] = [:]
        // Health shows where it came from, as text only (Google's watch, not this iPhone).
        let device = HKDevice(name: nil, manufacturer: "Google", model: nil, hardwareVersion: nil, firmwareVersion: nil,
                              softwareVersion: nil, localIdentifier: nil, udiDeviceIdentifier: nil)
        func add(_ key: String, _ value: String, _ make: () -> [HKSample]) {
            guard written[key] != value else { return }
            samples.append(contentsOf: make())
            changed[key] = value
        }
        func quantity(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, _ value: Double, _ start: Date, _ end: Date, _ key: String) -> HKSample {
            HKQuantitySample(type: HKQuantityType(id), quantity: HKQuantity(unit: unit, doubleValue: value), start: start, end: end, device: device, metadata: metadata(key))
        }
        var nights: [String] = []
        if on.contains("sleep") {
            for night in data.sleep ?? [] {
                guard let start = Self.serverTime.date(from: night.start) ?? Self.plainTime.date(from: night.start),
                      let end = Self.serverTime.date(from: night.end) ?? Self.plainTime.date(from: night.end) else { continue }
                let key = "other:sleep:" + night.key
                let stages = night.stages.compactMap { stage -> (HKCategoryValueSleepAnalysis, Date, Date)? in
                    guard let a = Self.serverTime.date(from: stage.start) ?? Self.plainTime.date(from: stage.start),
                          let b = Self.serverTime.date(from: stage.end) ?? Self.plainTime.date(from: stage.end), b > a else { return nil }
                    switch stage.type {
                    case "deep": return (.asleepDeep, a, b)
                    case "rem": return (.asleepREM, a, b)
                    case "core": return (.asleepCore, a, b)
                    case "awake": return (.awake, a, b)
                    default: return nil
                    }
                }
                add(key, night.end + "|" + night.stages.map { $0.type + $0.start }.joined(separator: ",")) {
                    nights.append(key)
                    let parts = stages.isEmpty ? [(HKCategoryValueSleepAnalysis.asleepUnspecified, start, end)] : stages
                    return parts.enumerated().map { index, part in
                        var meta = metadata(key + ":" + String(index))
                        meta[Self.nightKey] = key
                        return HKCategorySample(type: HKCategoryType(.sleepAnalysis), value: part.0.rawValue, start: part.1, end: part.2, device: device, metadata: meta)
                    }
                }
            }
        }
        let daily: [(String, [ForwardedHealth.Daily]?, HKQuantityTypeIdentifier, HKUnit, Double)] = [
            ("restingHR", data.restingHR, .restingHeartRate, .count().unitDivided(by: .minute()), 1),
            ("spO2", data.spO2, .oxygenSaturation, .percent(), 0.01),
            ("respiration", data.respiration, .respiratoryRate, .count().unitDivided(by: .minute()), 1)
        ]
        for (name, list, id, unit, scale) in daily where on.contains(name) {
            for item in list ?? [] {
                // A day's value at its morning, as the watch gives it after the night.
                let at = Self.dayStart(item.date).addingTimeInterval(7 * 3600)
                add("other:\(name):\(item.date)", String(item.value)) { [quantity(id, unit, item.value * scale, at, at, "other:\(name):\(item.date)")] }
            }
        }
        if on.contains("heartRate") {
            for item in data.heartRate ?? [] {
                guard let at = Self.serverTime.date(from: item.start) ?? Self.plainTime.date(from: item.start) else { continue }
                add("other:hr:" + item.start, String(item.value)) {
                    [quantity(.heartRate, .count().unitDivided(by: .minute()), item.value, at, at, "other:hr:" + item.start)]
                }
            }
        }
        if on.contains("steps") {
            for item in data.steps ?? [] {
                guard let a = Self.serverTime.date(from: item.start) ?? Self.plainTime.date(from: item.start),
                      let b = Self.serverTime.date(from: item.end) ?? Self.plainTime.date(from: item.end), b > a else { continue }
                add("other:steps:" + item.start, String(item.value)) { [quantity(.stepCount, .count(), item.value, a, b, "other:steps:" + item.start)] }
            }
        }
        guard !samples.isEmpty else { return }
        // A night written again: its earlier stages go first (their number may have changed).
        if !nights.isEmpty {
            let predicate = HKQuery.predicateForObjects(withMetadataKey: Self.nightKey, allowedValues: nights)
            _ = try? await store.deleteObjects(of: HKCategoryType(.sleepAnalysis), predicate: predicate)
        }
        let ok = await withCheckedContinuation { continuation in
            store.save(samples) { ok, error in
                if let error { print("Apple Health write failed", error.localizedDescription) }
                continuation.resume(returning: ok)
            }
        }
        guard ok else { return }
        written.merge(changed) { $1 }
        // Only the last few weeks are worth remembering.
        let oldest = Date().addingTimeInterval(-20 * 86400)
        written = written.filter { key, _ in
            let stamp = String(key.split(separator: ":", maxSplits: 2).last ?? "")
            let date = Self.serverTime.date(from: stamp) ?? Self.plainTime.date(from: stamp) ?? Self.dayStart(String(stamp.prefix(10)))
            return date >= oldest
        }
        defaults.set(written, forKey: Self.othersWrittenKey)
    }

    /// Which night a sleep stage belongs to, to replace a night's stages together.
    private static let nightKey = "AurinNight"
    /// The server's times without milliseconds.
    private static let plainTime: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    // MARK: Effort

    /// "Jak to šlo?" (1–10) of a done workout, on that workout in Apple Health as
    /// its effort: Fitness and the watch show it instead of Apple's estimate.
    /// Rating it again replaces it (the same sync identifier, a newer version).
    func saveEffort(_ rpe: Int, session: WeekSession) async {
        guard #available(iOS 18.0, *), writes, prefs.pushActivities, session.status == "done" else { return }
        let type = HKQuantityType(.workoutEffortScore)
        // Apple Health switched on before this version: iOS asks once, for the effort alone.
        if store.authorizationStatus(for: type) == .notDetermined {
            _ = try? await store.requestAuthorization(toShare: [type], read: [])
        }
        guard allowed(type), let workout = await workout(of: session) else { return }
        let score = HKQuantity(unit: .appleEffortScore(), doubleValue: Double(min(10, max(1, rpe))))
        let sample = HKQuantitySample(type: type, quantity: score, start: workout.startDate, end: workout.endDate,
                                      metadata: metadata("effort:" + session.id))
        guard await save([sample]) else { return }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            store.relateWorkoutEffortSample(sample, with: workout, activity: nil) { _, error in
                if let error { print("Apple Health effort failed", error.localizedDescription) }
                continuation.resume()
            }
        }
    }

    /// The session's workout in Apple Health: on its day, the one starting
    /// nearest its time (within half an hour); without a time (a gym day), the
    /// day's only workout of its type.
    private func workout(of session: WeekSession) async -> HKWorkout? {
        let day = Self.dayStart(session.date)
        // By the calendar, not 24 h: the days the clocks change are 23 or 25 h long (Astra check of 677).
        let calendar = Calendar.current
        let end = calendar.date(byAdding: .day, value: 1, to: day) ?? day.addingTimeInterval(86400)
        let predicate = HKQuery.predicateForSamples(withStart: day, end: end, options: .strictStartDate)
        let list: [HKWorkout] = await withCheckedContinuation { continuation in
            let query = HKSampleQuery(sampleType: .workoutType(), predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                continuation.resume(returning: (samples ?? []).compactMap { $0 as? HKWorkout })
            }
            store.execute(query)
        }
        let parts = (session.time ?? "").split(separator: ":").compactMap { Int($0) }
        if parts.count == 2 {
            let start = calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: day) ?? day.addingTimeInterval(TimeInterval(parts[0] * 3600 + parts[1] * 60))
            return list.filter { abs($0.startDate.timeIntervalSince(start)) <= 30 * 60 }
                .min { abs($0.startDate.timeIntervalSince(start)) < abs($1.startDate.timeIntervalSince(start)) }
        }
        let activity = session.type.map(Self.workoutType) ?? Self.activityType(session.sport)
        let same = list.filter { $0.workoutActivityType == activity }
        return same.count == 1 ? same[0] : nil
    }

    /// An Intervals.icu activity type (src/activity-type.js) as Apple's.
    static func workoutType(_ type: String) -> HKWorkoutActivityType {
        switch type {
        case "Run", "TrailRun", "VirtualRun": return .running
        case "Walk": return .walking
        case "Hike", "Snowshoe": return .hiking
        case "Ride", "VirtualRide", "MountainBikeRide", "GravelRide", "EBikeRide": return .cycling
        case "WeightTraining": return .traditionalStrengthTraining
        case "Crossfit": return .crossTraining
        case "HighIntensityIntervalTraining": return .highIntensityIntervalTraining
        case "Swim", "OpenWaterSwim": return .swimming
        case "Rowing", "VirtualRow": return .rowing
        case "Kayaking", "Canoeing": return .paddleSports
        case "StandUpPaddling": return .paddleSports
        case "Surfing", "Windsurf", "Kitesurf": return .surfingSports
        case "Sail": return .sailing
        case "NordicSki", "RollerSki": return .crossCountrySkiing
        case "AlpineSki", "BackcountrySki": return .downhillSkiing
        case "Snowboard": return .snowboarding
        case "IceSkate", "InlineSkate": return .skatingSports
        case "RockClimbing": return .climbing
        case "Yoga": return .yoga
        case "Pilates": return .pilates
        case "Elliptical": return .elliptical
        case "StairStepper": return .stairClimbing
        case "Tennis": return .tennis
        case "Squash": return .squash
        case "Badminton": return .badminton
        case "TableTennis": return .tableTennis
        case "Padel": return .paddleSports
        case "Pickleball": return .pickleball
        case "Soccer": return .soccer
        case "Hockey": return .hockey
        case "Rugby": return .rugby
        case "Golf": return .golf
        default: return .other
        }
    }

    static func activityType(_ sport: String) -> HKWorkoutActivityType {
        switch sport {
        case "gym", "strength": return .traditionalStrengthTraining
        case "run": return .running
        case "ride": return .cycling
        case "walk": return .walking
        case "swim": return .swimming
        default: return .other
        }
    }

    // MARK: Health data

    /// A weigh-in typed in Aurin (one per day, the newest wins).
    func saveWeight(kg: Double, date: String) async {
        guard prefs.health.allows("weight"), !viaGoogle.contains("weight"), writes, allowed(HKQuantityType(.bodyMass)) else { return }
        // On its own day: now for today, noon for a weigh-in added to another day.
        let now = date == AppModel.localDate(Date()) ? Date() : Self.dayStart(date).addingTimeInterval(12 * 3600)
        let sample = HKQuantitySample(type: HKQuantityType(.bodyMass), quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kg),
                                      start: now, end: now, metadata: metadata("weight:" + date))
        _ = await save([sample])
    }

    /// The day's food and water as one total each (energy, protein, carbs,
    /// fat, water); written again only when a total changed.
    func saveFoodDay(_ food: FoodSnapshot) async {
        guard writes, prefs.health.allows("nutrition") || prefs.health.allows("water") else { return }
        guard food.date <= AppModel.localDate(Date()) else { return }
        let start = Self.dayStart(food.date)
        // The day's last second, also on the 23- and 25-hour days of a clock change.
        let next = Calendar.current.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(86400)
        let end = min(Date(), next.addingTimeInterval(-1))
        guard end > start else { return }
        var totals: [(String, HKQuantityTypeIdentifier, HKUnit, Double)] = []
        // What other apps wrote to Apple Health (and Aurin read back) is theirs:
        // only Aurin's own share is written, so nothing counts twice there.
        let entries = food.meals.flatMap(\.entries)
        let other = entries.filter { $0.app != nil }
        func theirs(_ key: KeyPath<FoodSnapshot.Entry, Double?>) -> Double { other.reduce(0.0) { $0 + ($1[keyPath: key] ?? 0) } }
        if prefs.health.allows("nutrition") {
            // Food that goes to Google Health: a zero replaces what was written here before.
            let mine = viaGoogle.contains("nutrition") ? 0.0 : 1.0
            let kcal = (food.kcal ?? entries.reduce(0.0) { $0 + ($1.kcal ?? 0) }) - theirs(\.kcal)
            totals.append(("kcal", .dietaryEnergyConsumed, .kilocalorie(), kcal * mine))
            totals.append(("protein", .dietaryProtein, .gram(), ((food.macros.protein.eaten ?? 0) - theirs(\.protein)) * mine))
            totals.append(("carbs", .dietaryCarbohydrates, .gram(), ((food.macros.carbs.eaten ?? 0) - theirs(\.carbs)) * mine))
            totals.append(("fat", .dietaryFatTotal, .gram(), ((food.macros.fat.eaten ?? 0) - theirs(\.fat)) * mine))
            // Fibre, sugars and salt of Aurin's own meals; salt is sodium × 2.5 (EU labels).
            let own = entries.filter { $0.app == nil }
            func ownSum(_ key: KeyPath<FoodSnapshot.Entry, Double?>) -> Double { own.reduce(0.0) { $0 + ($1[keyPath: key] ?? 0) } }
            totals.append(("fiber", .dietaryFiber, .gram(), ownSum(\.fiber) * mine))
            totals.append(("sugar", .dietarySugar, .gram(), ownSum(\.sugar) * mine))
            totals.append(("sodium", .dietarySodium, .gramUnit(with: .milli), ownSum(\.salt) * 400 * mine))
            // Switched on before these were written: iOS asks once, for these alone.
            // Not while food goes to Google Health, and once even when two loads come together.
            let undecided = Self.nutrientTypes.filter { store.authorizationStatus(for: $0) == .notDetermined }
            if mine > 0, !undecided.isEmpty, !askingNutrients {
                askingNutrients = true
                _ = try? await store.requestAuthorization(toShare: undecided, read: [])
                askingNutrients = false
            }
        }
        if prefs.health.allows("water") {
            let drinks = food.water.drinks ?? []
            let water = viaGoogle.contains("water") ? 0 : drinks.isEmpty ? (food.water.ml ?? 0) : Self.waterOf(drinks)
            totals.append(("water", .dietaryWater, .literUnit(with: .milli), water))
        }
        var written = UserDefaults.standard.dictionary(forKey: Self.writtenKey) as? [String: Double] ?? [:]
        var samples: [HKObject] = []
        var changed: [String: Double] = [:]
        for (name, id, unit, raw) in totals {
            let value = (max(0, raw) * 10).rounded() / 10
            let key = name + ":" + food.date
            // Nothing new; and a zero is written only to replace an earlier value.
            if written[key] == value || (value == 0 && written[key] == nil) { continue }
            guard allowed(HKQuantityType(id)) else { continue }
            samples.append(HKQuantitySample(type: HKQuantityType(id), quantity: HKQuantity(unit: unit, doubleValue: value),
                                            start: start, end: end, metadata: metadata(key)))
            changed[key] = value
        }
        guard !samples.isEmpty, await save(samples) else { return }
        written.merge(changed) { $1 }
        // Only the last few weeks are worth remembering.
        let oldest = AppModel.localDate(Date().addingTimeInterval(-40 * 86400))
        written = written.filter { String($0.key.split(separator: ":").last ?? "") >= oldest }
        UserDefaults.standard.set(written, forKey: Self.writtenKey)
    }

    private func save(_ objects: [HKObject]) async -> Bool {
        let ok = await withCheckedContinuation { continuation in
            store.save(objects) { ok, error in
                if let error { print("Apple Health write failed", error.localizedDescription) }
                continuation.resume(returning: ok)
            }
        }
        guard ok else { return false }
        // Saved: the same items written before 2026-11 under the old prefix go.
        for (type, list) in Dictionary(grouping: objects, by: { $0.sampleTypeKey }) {
            let ids = list.compactMap { ($0.metadata?[HKMetadataKeySyncIdentifier] as? String)?.dropPrefix(Self.syncPrefix) }
            if let type { await Self.removeLegacy(type, ids: ids, from: store) }
        }
        return true
    }

    // MARK: Days

    private static func dayStart(_ date: String) -> Date {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return Calendar.current.startOfDay(for: f.date(from: date) ?? Date())
    }

    private static func noon(_ date: String) -> Date {
        dayStart(date).addingTimeInterval(12 * 3600)
    }
}

private extension HKObject {
    /// The object's type, to group the deletes by (nil for anything not a sample).
    var sampleTypeKey: HKSampleType? { (self as? HKSample)?.sampleType }
}

private extension String {
    /// The rest after `prefix`, nil without it.
    func dropPrefix(_ prefix: String) -> String? { hasPrefix(prefix) ? String(dropFirst(prefix.count)) : nil }
}
