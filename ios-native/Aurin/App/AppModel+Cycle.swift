import Foundation

// Cycle tracking in the app state: the cycle screens read `cycle`, every
// write answers with the new view and loads Today (and Health) again, since
// the readiness, the day's plan and the pill follow it.
extension AppModel {
    func loadCycle(month: String? = nil) async {
        guard !demo, phase == .signedIn else { return }
        let account = scope
        guard let response = try? await api.cycle(month: month), stillSignedIn(account) else { return }
        cycle = response
        keepCycleMonth(response)
        Reminders.storePill(response.enabled ? response.settings : nil, usual: response.state?.pill?.usual)
        if let today { await Reminders.reschedule(from: today) }
        if response.settings?.consentNeeded == true && !cycleConsentAsked {
            cycleConsentAsked = true
            cycleConsentAsk = true
        }
        if response.enabled && !cycleHealthSynced {
            cycleHealthSynced = true
            await CycleHealth.sync(api: api)
        }
    }

    /// The days around today for the Cycle page and its widget, beside the
    /// month `cycle` holds; a month that fails to load stays as it was.
    func loadCycleMonths(_ months: [String]) async {
        guard !demo, phase == .signedIn else { return }
        let account = scope
        for month in months {
            guard let response = try? await api.cycle(month: month), stillSignedIn(account) else { continue }
            keepCycleMonth(response)
        }
    }

    private func keepCycleMonth(_ response: CycleResponse) {
        guard response.enabled else { cycleMonths = [:]; return }
        if let month = response.month, let days = response.days { cycleMonths[month] = days }
    }

    func saveCycleSettings(_ changes: JSONObject) async throws {
        guard !demo else { return }
        let response = try await api.saveCycleSettings(changes)
        cycle = response
        keepCycleMonth(response)
        Reminders.storePill(response.enabled ? response.settings : nil, usual: response.state?.pill?.usual)
        if response.enabled && !cycleHealthSynced {
            cycleHealthSynced = true
            await CycleHealth.sync(api: api)
        }
        await afterCycleChange()
    }

    /// Logs a day (flow, symptoms, pill, noPeriod, keepPlan; `date` is added).
    func logCycleDay(_ date: String, _ changes: JSONObject) async throws {
        guard !demo else { return }
        var body = changes
        body["date"] = .string(date)
        if let month = cycle?.month { body["month"] = .string(month) }
        let response = try await api.saveCycleDay(body)
        cycle = response
        keepCycleMonth(response)
        // A day logged from another month's page shows at once.
        let month = String(date.prefix(7))
        if month != response.month, cycleMonths[month] != nil { await loadCycleMonths([month]) }
        await afterCycleChange()
    }

    /// The pill taken now (Today, Health, the calendar).
    func takePill(on date: String? = nil) async throws {
        let day = date ?? Self.localDate(Date())
        try await logCycleDay(day, ["pill": .string(Self.clockNow())])
        await Reminders.pillLogged(date: day)
    }

    private func afterCycleChange() async {
        // What was logged moves the forecast in the other months too; the log doesn't wait for them.
        let others = cycleMonths.keys.filter { $0 != cycle?.month }.sorted()
        if !others.isEmpty { scope.task { [weak self] in await self?.loadCycleMonths(others) } }
        await refresh()
        if health != nil { await refreshHealth() }
    }

    nonisolated static func clockNow() -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "HH:mm"
        return f.string(from: Date())
    }
}
