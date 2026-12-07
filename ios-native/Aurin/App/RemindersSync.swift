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

    @ObservationIgnored private let store = EKEventStore()
    @ObservationIgnored private let defaults = UserDefaults.standard
    @ObservationIgnored private var storeObserver: NSObjectProtocol?
    @ObservationIgnored private var debounceTask: Task<Void, Never>?
    @ObservationIgnored private var activeHandler: (@MainActor () async -> Void)?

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
    func sync(
        desired: [RemindersReconciler.DesiredReminderItem],
        serverOwner: RemindersOwnerInfo?,
        serverMap: [String: String]?,
        api: APIClient,
        claimOwnership: Bool = false
    ) async -> [String: Bool] {
        if let serverOwner, let ownerDev = serverOwner.deviceId, ownerDev != deviceId, !claimOwnership {
            isEnabled = false
            status = .ownedByOther(serverOwner.deviceName ?? "iPhone")
            return [:]
        }

        guard isEnabled || claimOwnership else {
            status = .off
            return [:]
        }

        guard await requestAccess() else {
            return [:]
        }

        status = .syncing

        let mergedKnown = localMap.merging(serverMap ?? [:]) { local, _ in local }

        let resolution = await resolveCalendar(knownExternalIds: Set(mergedKnown.values))
        switch resolution {
        case .duplicateNeedsPrompt(let candidate):
            duplicateCandidateId = candidate.calendarIdentifier
            pendingDuplicateListPrompt = true
            status = .off
            return [:]
        case .ready(let calendar):
            return await performSync(
                calendar: calendar,
                desired: desired,
                knownMap: mergedKnown,
                api: api,
                forceOwnerWrite: claimOwnership || serverOwner?.deviceId != deviceId
            )
        case .failed(let message):
            status = .failed(message)
            return [:]
        }
    }

    /// Called when the user responds to the unverified duplicate list alert.
    func confirmDuplicateListChoice(useExisting: Bool, api: APIClient, desired: [RemindersReconciler.DesiredReminderItem], serverMap: [String: String]?) async -> [String: Bool] {
        pendingDuplicateListPrompt = false
        let candidateId = duplicateCandidateId
        duplicateCandidateId = nil

        guard await requestAccess() else { return [:] }
        if useExisting, let candidateId, let cal = store.calendar(withIdentifier: candidateId) {
            savedCalendarId = cal.calendarIdentifier
            isEnabled = true
            let mergedKnown = localMap.merging(serverMap ?? [:]) { local, _ in local }
            return await performSync(calendar: cal, desired: desired, knownMap: mergedKnown, api: api, forceOwnerWrite: true)
        } else {
            do {
                let cal = try createAurinCalendar(title: defaultListTitle)
                savedCalendarId = cal.calendarIdentifier
                isEnabled = true
                return await performSync(calendar: cal, desired: desired, knownMap: [:], api: api, forceOwnerWrite: true)
            } catch {
                status = .failed(error.localizedDescription)
                return [:]
            }
        }
    }

    func takeoverOwnership(desired: [RemindersReconciler.DesiredReminderItem], serverMap: [String: String]?, api: APIClient) async -> [String: Bool] {
        isEnabled = true
        return await sync(desired: desired, serverOwner: nil, serverMap: serverMap, api: api, claimOwnership: true)
    }

    func disable(removeManagedReminders: Bool, api: APIClient) async {
        isEnabled = false
        if removeManagedReminders, Self.isAuthorized, let cal = findCalendarBySavedId() {
            let snapshots = await fetchSnapshots(in: cal)
            let managed = Set(localMap.values)
            var removedAny = false
            for snap in snapshots where managed.contains(snap.externalIdentifier) {
                if let item = store.calendarItem(withIdentifier: snap.identifier) as? EKReminder {
                    try? store.remove(item, commit: false)
                    removedAny = true
                }
            }
            if removedAny { try? store.commit() }
        }
        localMap = [:]
        lastChecked = [:]
        _ = try? await api.updateRemindersOwner(deviceId: deviceId, deviceName: deviceName, release: true, remindersMap: nil)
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
        let allCalendars = store.calendars(for: .reminder)
        if !knownExternalIds.isEmpty {
            for cal in allCalendars {
                let snaps = await fetchSnapshots(in: cal)
                if snaps.contains(where: { knownExternalIds.contains($0.externalIdentifier) }) {
                    savedCalendarId = cal.calendarIdentifier
                    return .ready(cal)
                }
            }
        }
        let matchingTitle = [Self.listTitleCs.lowercased(), Self.listTitleEn.lowercased()]
        if let candidate = allCalendars.first(where: { matchingTitle.contains($0.title.lowercased()) }) {
            return .duplicateNeedsPrompt(candidate)
        }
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
            store.fetchReminders(matching: predicate) { reminders in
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
        desired: [RemindersReconciler.DesiredReminderItem],
        knownMap: [String: String],
        api: APIClient,
        forceOwnerWrite: Bool
    ) async -> [String: Bool] {
        let existing = await fetchSnapshots(in: calendar)
        let plan = RemindersReconciler.reconcile(
            desired: desired,
            existing: existing,
            knownMap: knownMap,
            previousChecked: lastChecked
        )

        var updatedMap = plan.nextMap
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
                let extId = rem.calendarItemExternalIdentifier ?? rem.calendarItemIdentifier
                updatedMap[item.key] = extId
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
                // Re-read after commit so CalDAV/iCloud externalIdentifiers are settled.
                let committed = await fetchSnapshots(in: calendar)
                let byTitle = Dictionary(committed.map { ($0.title, $0.externalIdentifier) }, uniquingKeysWith: { a, _ in a })
                for item in plan.toCreate {
                    if let settled = byTitle[item.title] {
                        updatedMap[item.key] = settled
                    }
                }
            } catch {
                status = .failed(error.localizedDescription)
                return [:]
            }
        }

        localMap = updatedMap
        var nextCheckedState: [String: Bool] = [:]
        for item in desired {
            nextCheckedState[item.key] = plan.checkedChangesFromReminders[item.key] ?? item.checked
        }
        lastChecked = nextCheckedState
        lastSyncAt = Date()
        status = .active(listTitle: calendar.title)

        if forceOwnerWrite || updatedMap != knownMap {
            _ = try? await api.updateRemindersOwner(
                deviceId: deviceId,
                deviceName: deviceName,
                release: false,
                remindersMap: updatedMap
            )
        }

        return plan.checkedChangesFromReminders
    }
}
