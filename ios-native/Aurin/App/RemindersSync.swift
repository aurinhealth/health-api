import EventKit
import Foundation
import Observation
import UIKit

/// Pure, unit-testable two-way reconciliation planner between Aurin's desired
/// shopping list and Apple Reminders snapshots. Strictly only modifies or
/// deletes reminders previously created/tracked by Aurin (`knownMap`).
/// User-added items in the same list are never deleted or overwritten.
enum RemindersReconciler: Sendable {
    struct DesiredReminderItem: Equatable, Sendable {
        let key: String
        let title: String
        let notes: String?
        let checked: Bool

        init(key: String, title: String, notes: String? = nil, checked: Bool) {
            self.key = key
            self.title = title
            self.notes = notes
            self.checked = checked
        }
    }

    struct ReminderSnapshot: Equatable, Sendable {
        let identifier: String
        let externalIdentifier: String
        let title: String
        let isCompleted: Bool
    }

    struct Update: Equatable, Sendable {
        let identifier: String
        let key: String
        let title: String
        let notes: String?
        let isCompleted: Bool
    }

    struct ReconcilePlan: Equatable, Sendable {
        let toCreate: [DesiredReminderItem]
        let toUpdate: [Update]
        let toDeleteIdentifiers: [String]
        let checkedChangesFromReminders: [String: Bool]
        let nextMap: [String: String]
    }

    static func reconcile(
        desired: [DesiredReminderItem],
        existing: [ReminderSnapshot],
        knownMap: [String: String],
        previousChecked: [String: Bool]
    ) -> ReconcilePlan {
        let byExternal = Dictionary(existing.map { ($0.externalIdentifier, $0) }, uniquingKeysWith: { a, _ in a })
        let desiredKeys = Set(desired.map(\.key))

        var toCreate: [DesiredReminderItem] = []
        var toUpdate: [Update] = []
        var toDeleteIdentifiers: [String] = []
        var checkedChangesFromReminders: [String: Bool] = [:]
        var nextMap = knownMap

        for item in desired {
            if let extId = knownMap[item.key], let snap = byExternal[extId] {
                let prevChecked = previousChecked[item.key] ?? false
                let targetChecked: Bool
                if snap.isCompleted != prevChecked && item.checked == prevChecked {
                    // Changed in Apple Reminders since last sync while unchanged in Aurin.
                    targetChecked = snap.isCompleted
                    checkedChangesFromReminders[item.key] = snap.isCompleted
                } else {
                    targetChecked = item.checked
                }
                if snap.title != item.title || snap.isCompleted != targetChecked {
                    toUpdate.append(Update(
                        identifier: snap.identifier,
                        key: item.key,
                        title: item.title,
                        notes: item.notes,
                        isCompleted: targetChecked
                    ))
                }
            } else {
                nextMap.removeValue(forKey: item.key)
                toCreate.append(item)
            }
        }

        // Remove only Aurin-managed items no longer needed (covered at home or dropped from plan).
        for (k, extId) in knownMap where !desiredKeys.contains(k) {
            if let snap = byExternal[extId] {
                toDeleteIdentifiers.append(snap.identifier)
            }
            nextMap.removeValue(forKey: k)
        }

        return ReconcilePlan(
            toCreate: toCreate,
            toUpdate: toUpdate,
            toDeleteIdentifiers: toDeleteIdentifiers,
            checkedChangesFromReminders: checkedChangesFromReminders,
            nextMap: nextMap
        )
    }
}

/// Manages two-way sync with Apple Reminders ("Aurin nákup" / "Aurin shopping").
/// Enforces single-device ownership in linked households and never hijacks
/// unrelated Reminders lists of the same name without asking the user.
@MainActor
@Observable
final class RemindersSync {
    static let shared = RemindersSync()

    enum Status: Equatable, Sendable {
        case off
        case syncing
        case active(listTitle: String)
        case ownedByOther(String)
        case denied
        case failed(String)
    }

    static let listTitleCs = "Aurin nákup"
    static let listTitleEn = "Aurin shopping"
    private static let enabledKey = "aurin.reminders.enabled.v1"
    private static let calendarIdKey = "aurin.reminders.calendarId.v1"
    private static let deviceIdKey = "aurin.reminders.deviceId.v1"
    private static let mapKey = "aurin.reminders.extMap.v1"
    private static let lastCheckedKey = "aurin.reminders.lastChecked.v1"
    private static let localIdsKey = "aurin.reminders.localIds.v1"

    @ObservationIgnored private let store = EKEventStore()
    @ObservationIgnored private let defaults = UserDefaults.standard
    @ObservationIgnored private var storeObserver: NSObjectProtocol?
    @ObservationIgnored private var debounceTask: Task<Void, Never>?
    @ObservationIgnored private var activeHandler: (@MainActor () async -> Void)?
    /// The last run asked for; the next one starts when it ends.
    @ObservationIgnored private var last: Task<Void, Never>?
    /// Grows with reset(), so a run of the last account changes nothing any more.
    @ObservationIgnored private var round = 0

    var status: Status = .off
    var lastSyncAt: Date?
    var pendingDuplicateListPrompt = false
    @ObservationIgnored private var duplicateCandidateId: String?

    var isEnabled: Bool {
        get { defaults.bool(forKey: Self.enabledKey) }
        set { defaults.set(newValue, forKey: Self.enabledKey) }
    }

    var defaultListTitle: String {
        L10n.isEnglish ? Self.listTitleEn : Self.listTitleCs
    }

    var deviceId: String {
        if let existing = defaults.string(forKey: Self.deviceIdKey), !existing.isEmpty {
            return existing
        }
        let fresh = UUID().uuidString
        defaults.set(fresh, forKey: Self.deviceIdKey)
        return fresh
    }

    var deviceName: String {
        let raw = UIDevice.current.name.trimmingCharacters(in: .whitespacesAndNewlines)
        return raw.isEmpty ? "iPhone" : String(raw.prefix(40))
    }

    private var savedCalendarId: String? {
        get { defaults.string(forKey: Self.calendarIdKey) }
        set {
            if let newValue { defaults.set(newValue, forKey: Self.calendarIdKey) }
            else { defaults.removeObject(forKey: Self.calendarIdKey) }
        }
    }

    private var localMap: [String: String] {
        get {
            guard let data = defaults.data(forKey: Self.mapKey),
                  let dict = try? JSONDecoder().decode([String: String].self, from: data) else { return [:] }
            return dict
        }
        set {
            if let data = try? JSONEncoder().encode(newValue) { defaults.set(data, forKey: Self.mapKey) }
        }
    }

    private var lastChecked: [String: Bool] {
        get {
            guard let data = defaults.data(forKey: Self.lastCheckedKey),
                  let dict = try? JSONDecoder().decode([String: Bool].self, from: data) else { return [:] }
            return dict
        }
        set {
            if let data = try? JSONEncoder().encode(newValue) { defaults.set(data, forKey: Self.lastCheckedKey) }
        }
    }

    /// Item key → the reminder's id on this phone. iCloud may give a new reminder
    /// another external id once it is uploaded, this one stays.
    private var localIds: [String: String] {
        get { defaults.dictionary(forKey: Self.localIdsKey) as? [String: String] ?? [:] }
        set { defaults.set(newValue, forKey: Self.localIdsKey) }
    }

    static var isAuthorized: Bool {
        EKEventStore.authorizationStatus(for: .reminder) == .fullAccess
    }

    func requestAccess() async -> Bool {
        if Self.isAuthorized { return true }
        let current = EKEventStore.authorizationStatus(for: .reminder)
        if current == .denied || current == .restricted {
            status = .denied
            return false
        }
        let granted = (try? await store.requestFullAccessToReminders()) ?? false
        if !granted { status = .denied }
        return granted
    }

    func startObserving(onExternalPull: @escaping @MainActor () async -> Void) {
        activeHandler = onExternalPull
        if storeObserver == nil {
            storeObserver = NotificationCenter.default.addObserver(
                forName: .EKEventStoreChanged,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor [weak self] in
                    self?.scheduleExternalNotification()
                }
            }
        }
    }

    func stopObserving() {
        debounceTask?.cancel()
        debounceTask = nil
        if let storeObserver {
            NotificationCenter.default.removeObserver(storeObserver)
            self.storeObserver = nil
        }
        activeHandler = nil
    }

    /// The next account on this phone starts without the list (signing out).
    /// The reminders themselves stay: they are the user's.
    func reset() {
        round += 1
        stopObserving()
        for key in [Self.enabledKey, Self.calendarIdKey, Self.mapKey, Self.lastCheckedKey, Self.localIdsKey] { defaults.removeObject(forKey: key) }
        duplicateCandidateId = nil
        pendingDuplicateListPrompt = false
        lastSyncAt = nil
        status = .off
    }

    /// Runs one after another: two at once would each add the same new reminder.
    private func inTurn(_ body: @escaping @MainActor () async -> Void) async {
        let earlier = last, asked = round
        let task = Task { @MainActor [weak self] in
            await earlier?.value
            guard self?.round == asked else { return }
            await body()
        }
        last = task
        await task.value
    }

    private func scheduleExternalNotification() {
        debounceTask?.cancel()
        debounceTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(450))
            guard !Task.isCancelled, let self, self.isEnabled else { return }
            await self.activeHandler?()
        }
    }

    /// Resolves ownership + existing list (via calendarIdentifier or server externalIdentifier lookup),
    /// prompts if an unverified duplicate list matches our title, then reconciles desired items.
    /// `desired` is asked for when the run starts writing; `take` gets the ticks made in Reminders before the next run.
    func sync(
        desired: @escaping @MainActor () -> [RemindersReconciler.DesiredReminderItem]?,
        serverOwner: RemindersOwner?,
        serverMap: [String: String]?,
        api: APIClient,
        claimOwnership: Bool = false,
        take: @escaping @MainActor ([String: Bool]) -> Void
    ) async {
        await inTurn { await self.run(desired: desired, serverOwner: serverOwner, serverMap: serverMap, api: api, claimOwnership: claimOwnership, take: take) }
    }

    private func run(
        desired: @MainActor () -> [RemindersReconciler.DesiredReminderItem]?,
        serverOwner: RemindersOwner?,
        serverMap: [String: String]?,
        api: APIClient,
        claimOwnership: Bool,
        take: @MainActor ([String: Bool]) -> Void
    ) async {
        if let serverOwner, serverOwner.deviceId != deviceId, !claimOwnership {
            isEnabled = false
            status = .ownedByOther(serverOwner.deviceName ?? "iPhone")
            return
        }

        guard isEnabled || claimOwnership else {
            status = .off
            return
        }

        let asked = round
        guard await requestAccess(), asked == round else { return }

        status = .syncing

        let mergedKnown = localMap.merging(serverMap ?? [:]) { local, _ in local }

        let resolution = await resolveCalendar(knownExternalIds: Set(mergedKnown.values))
        guard asked == round else { return }
        switch resolution {
        case .duplicateNeedsPrompt(let candidate):
            duplicateCandidateId = candidate.calendarIdentifier
            pendingDuplicateListPrompt = true
            status = .off
        case .ready(let calendar):
            await performSync(
                calendar: calendar,
                desired: desired,
                knownMap: mergedKnown,
                api: api,
                forceOwnerWrite: claimOwnership || serverOwner?.deviceId != deviceId,
                take: take
            )
        case .failed(let message):
            status = .failed(message)
        }
    }

    /// Called when the user responds to the unverified duplicate list alert.
    func confirmDuplicateListChoice(useExisting: Bool, api: APIClient, desired: @escaping @MainActor () -> [RemindersReconciler.DesiredReminderItem]?, serverMap: [String: String]?,
                                    take: @escaping @MainActor ([String: Bool]) -> Void) async {
        pendingDuplicateListPrompt = false
        let candidateId = duplicateCandidateId
        duplicateCandidateId = nil

        let asked = round
        guard await requestAccess(), asked == round else { return }
        if useExisting, let candidateId, let cal = store.calendar(withIdentifier: candidateId) {
            savedCalendarId = cal.calendarIdentifier
            isEnabled = true
            let mergedKnown = localMap.merging(serverMap ?? [:]) { local, _ in local }
            await inTurn { await self.performSync(calendar: cal, desired: desired, knownMap: mergedKnown, api: api, forceOwnerWrite: true, take: take) }
        } else {
            do {
                let cal = try createAurinCalendar(title: defaultListTitle)
                savedCalendarId = cal.calendarIdentifier
                isEnabled = true
                await inTurn { await self.performSync(calendar: cal, desired: desired, knownMap: [:], api: api, forceOwnerWrite: true, take: take) }
            } catch {
                status = .failed(error.localizedDescription)
            }
        }
    }

    func disable(removeManagedReminders: Bool, api: APIClient) async {
        isEnabled = false
        await inTurn { await self.turnOff(removeManagedReminders: removeManagedReminders, api: api) }
    }

    private func turnOff(removeManagedReminders: Bool, api: APIClient) async {
        // Turned on again while an earlier run was ending.
        guard !isEnabled else { return }
        if removeManagedReminders, Self.isAuthorized, let cal = findCalendarBySavedId() {
            let snapshots = await fetchSnapshots(in: cal)
            let managed = Set(localMap.values), here = Set(localIds.values)
            var removedAny = false
            for snap in snapshots where managed.contains(snap.externalIdentifier) || here.contains(snap.identifier) {
                if let item = store.calendarItem(withIdentifier: snap.identifier) as? EKReminder {
                    try? store.remove(item, commit: false)
                    removedAny = true
                }
            }
            if removedAny { try? store.commit() }
        }
        localMap = [:]
        localIds = [:]
        lastChecked = [:]
        _ = try? await api.takeReminders(deviceId: deviceId, deviceName: deviceName, release: true, map: nil)
        status = .off
    }

    // MARK: - Private EventKit Implementation

    private enum CalendarResolution {
        case ready(EKCalendar)
        case duplicateNeedsPrompt(EKCalendar)
        case failed(String)
    }

    private func findCalendarBySavedId() -> EKCalendar? {
        if let id = savedCalendarId, let cal = store.calendar(withIdentifier: id) {
            return cal
        }
        return nil
    }

    private func resolveCalendar(knownExternalIds: Set<String>) async -> CalendarResolution {
        if let existing = findCalendarBySavedId() {
            return .ready(existing)
        }
        // Only the lists named as Aurin's: the user's others are never read.
        let names = [Self.listTitleCs.lowercased(), Self.listTitleEn.lowercased()]
        let ours = store.calendars(for: .reminder).filter { names.contains($0.title.lowercased()) }
        if !knownExternalIds.isEmpty {
            for cal in ours {
                let snaps = await fetchSnapshots(in: cal)
                if snaps.contains(where: { knownExternalIds.contains($0.externalIdentifier) }) {
                    savedCalendarId = cal.calendarIdentifier
                    return .ready(cal)
                }
            }
        }
        if let candidate = ours.first { return .duplicateNeedsPrompt(candidate) }
        do {
            let created = try createAurinCalendar(title: defaultListTitle)
            savedCalendarId = created.calendarIdentifier
            return .ready(created)
        } catch {
            return .failed(error.localizedDescription)
        }
    }

    private func createAurinCalendar(title: String) throws -> EKCalendar {
        let cal = EKCalendar(for: .reminder, eventStore: store)
        cal.title = title
        cal.source = store.defaultCalendarForNewReminders()?.source
            ?? store.sources.first(where: { $0.sourceType == .calDAV || $0.sourceType == .local })
        try store.saveCalendar(cal, commit: true)
        return cal
    }

    private func fetchSnapshots(in calendar: EKCalendar) async -> [RemindersReconciler.ReminderSnapshot] {
        let predicate = store.predicateForReminders(in: [calendar])
        return await withCheckedContinuation { continuation in
            store.fetchReminders(matching: predicate) { @Sendable reminders in
                let list = (reminders ?? []).map { r in
                    RemindersReconciler.ReminderSnapshot(
                        identifier: r.calendarItemIdentifier,
                        externalIdentifier: r.calendarItemExternalIdentifier ?? r.calendarItemIdentifier,
                        title: r.title ?? "",
                        isCompleted: r.isCompleted
                    )
                }
                continuation.resume(returning: list)
            }
        }
    }

    private func performSync(
        calendar: EKCalendar,
        desired wanted: @MainActor () -> [RemindersReconciler.DesiredReminderItem]?,
        knownMap: [String: String],
        api: APIClient,
        forceOwnerWrite: Bool,
        take: @MainActor ([String: Bool]) -> Void
    ) async {
        let asked = round
        let existing = await fetchSnapshots(in: calendar)
        guard asked == round else { return }
        // No waiting from here to `take`, so a tick made meanwhile is never overwritten.
        guard let desired = wanted() else { status = .off; return }
        let byLocal = Dictionary(existing.map { ($0.identifier, $0.externalIdentifier) }, uniquingKeysWith: { a, _ in a })
        let known = knownMap.merging(localIds.compactMapValues { byLocal[$0] }) { _, now in now }
        let plan = RemindersReconciler.reconcile(
            desired: desired,
            existing: existing,
            knownMap: known,
            previousChecked: lastChecked
        )

        var updatedMap = plan.nextMap
        var created: [String: EKReminder] = [:]
        var dirty = false

        for upd in plan.toUpdate {
            if let rem = store.calendarItem(withIdentifier: upd.identifier) as? EKReminder {
                rem.title = upd.title
                rem.notes = upd.notes
                rem.isCompleted = upd.isCompleted
                do {
                    try store.save(rem, commit: false)
                    dirty = true
                } catch { /* ignore individual failure */ }
            }
        }

        for item in plan.toCreate {
            let rem = EKReminder(eventStore: store)
            rem.calendar = calendar
            rem.title = item.title
            rem.notes = item.notes
            rem.isCompleted = item.checked
            do {
                try store.save(rem, commit: false)
                created[item.key] = rem
                dirty = true
            } catch { /* ignore individual failure */ }
        }

        for delId in plan.toDeleteIdentifiers {
            if let rem = store.calendarItem(withIdentifier: delId) as? EKReminder {
                do {
                    try store.remove(rem, commit: false)
                    dirty = true
                } catch { /* ignore individual failure */ }
            }
        }

        if dirty {
            do {
                try store.commit()
            } catch {
                // What was not written must not go out with the next run.
                store.reset()
                status = .failed(error.localizedDescription)
                return
            }
        }

        // The ids are known after the commit. Never looked up by the title: the user may have the same item.
        var ids = localIds.filter { updatedMap[$0.key] != nil }
        for (key, rem) in created {
            updatedMap[key] = rem.calendarItemExternalIdentifier ?? rem.calendarItemIdentifier
            ids[key] = rem.calendarItemIdentifier
        }
        localIds = ids
        localMap = updatedMap
        var nextCheckedState: [String: Bool] = [:]
        for item in desired {
            nextCheckedState[item.key] = plan.checkedChangesFromReminders[item.key] ?? item.checked
        }
        lastChecked = nextCheckedState
        lastSyncAt = Date()
        status = .active(listTitle: calendar.title)
        if !plan.checkedChangesFromReminders.isEmpty { take(plan.checkedChangesFromReminders) }

        if forceOwnerWrite || updatedMap != knownMap {
            _ = try? await api.takeReminders(deviceId: deviceId, deviceName: deviceName, release: false, map: updatedMap)
        }
    }
}
