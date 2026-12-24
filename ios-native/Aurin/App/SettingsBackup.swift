import Foundation

/// The app's own settings kept with the account (src/app-settings.js): what the
/// user chose in the app (look, units, language, rest timer, reminders, the
/// "+" menu…) goes to the server when they leave the app, and a fresh install
/// takes it back after signing in, so deleting the app or a new iPhone keeps
/// it. What belongs to this phone (Apple Health with its switches, calendar access, the heart
/// rate strap, the alarms, caches) stays out.
@MainActor
enum SettingsBackup {
    /// The settings sent, by their UserDefaults key.
    static let keys: Set<String> = [
        "appearance", Units.key, L10n.key,
        "restSets", "restExercises", GymSignals.vibrationKey, GymSignals.soundKey, GymSignals.countdownKey,
        GymDayParts.storageKey,
        // The gym's machines, set by hand for each exercise: pounds, the bar and its pegs,
        // stack or plates, the stack's steps, both sides, "Not sure" about the cable.
        LiftUnits.key, "plateBars", "platePegs", "machineUses", "weightStacks", "sidesBoth", "cableNotSure",
        "gym.keepScreenOn",
        "libraryIndoor", "libraryPresetsRide", "libraryPresetsRun", "libraryPresetsSwim", "libraryPresetsGym",
        "libraryToleranceRide", "libraryToleranceRun", "libraryToleranceSwim", "libraryHiddenSports",
        "writeIntervals", "writeWahoo", "weekPlan.mode", "calendarMode", "favoriteActivityTypes",
        "plusMenu.layout", PlusItem.storageKey, QuickAction.storageKey,
        "foodListOrder", DrinkPrefs.favoritesKey, DrinkPrefs.shelfKey, DrinkPrefs.glassKey,
        WeekDayAnswers.key, DrinkFigureKind.storageKey, DrinkFigureKind.animateKey,
        JournalSwitch.key, DeviceLocation.followKey, StoredIcons.key
    ]
    /// Every reminder (Reminders.swift, PushRegistration's morning and coach
    /// ones) and every kind of shared picture's options.
    static let prefixes = ["remind.", "share.options.", "drinkAmounts."]
    /// Today's, not a choice: never sent or taken back, but gone with the account.
    private static let dayKeys = [Reminders.loggedMealsKey, "gym.cooldown.completed", SundayWeek.openedKey, "today.morning-question.closed", "journal.sheetDay"]

    /// The account whose settings this phone already looked for (a fresh
    /// install looks once after signing in). Until then nothing is sent, so
    /// an empty new install never overwrites what the account kept.
    private static let checkedKey = "settingsBackup.checkedFor"
    /// The settings last sent, so leaving the app without a change sends nothing.
    private static let sentKey = "settingsBackup.sent"
    /// What signing out without signal could not send, with its account's id.
    private static let unsentKey = "settingsBackup.unsent"

    static func kept(_ key: String) -> Bool {
        !dayKeys.contains(key) && (keys.contains(key) || prefixes.contains { key.hasPrefix($0) })
    }

    static func current(_ defaults: UserDefaults = .standard) -> [String: Any] {
        defaults.dictionaryRepresentation().filter { kept($0.key) }
    }

    private static var account: Int? { UserDefaults.standard.object(forKey: AvatarStore.idKey) as? Int }

    /// After signing in and at launch: once per account on this phone, the
    /// settings the account kept come back.
    static func restore(api: APIClient) async {
        guard let account, UserDefaults.standard.object(forKey: checkedKey) as? Int != account else { return }
        guard let saved = try? await api.appSettings() else { return }
        if let text = saved.data, let data = Data(base64Encoded: text),
           let values = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] {
            apply(values)
        }
        // Changed on this phone before signing out without signal: newer than what the server has.
        if let unsent = takeUnsent(account: account) {
            apply(unsent)
        }
        UserDefaults.standard.set(account, forKey: checkedKey)
    }

    static func apply(_ values: [String: Any], to defaults: UserDefaults = .standard) {
        for (key, value) in values where kept(key) {
            // The widgets read these two from the App Group as well.
            if key == Units.key, let value = value as? String, defaults == .standard { Units.setSystem(value) }
            else if key == L10n.key, let value = value as? String, defaults == .standard { L10n.setLanguage(value) }
            else { defaults.set(value, forKey: key) }
        }
    }

    /// Leaving the app: the settings go out when they changed.
    static func send(api: APIClient) async {
        guard let account, UserDefaults.standard.object(forKey: checkedKey) as? Int == account else { return }
        let values = current()
        if allSent(values, .standard) { return }
        guard let data = try? PropertyListSerialization.data(fromPropertyList: values, format: .binary, options: 0) else { return }
        do {
            try await api.saveAppSettings(data.base64EncodedString())
            UserDefaults.standard.set(data, forKey: sentKey)
        } catch {}
    }

    private static func allSent(_ values: [String: Any], _ defaults: UserDefaults) -> Bool {
        guard let last = defaults.data(forKey: sentKey)
            .flatMap({ try? PropertyListSerialization.propertyList(from: $0, format: nil) as? [String: Any] }) else { return false }
        return NSDictionary(dictionary: last).isEqual(to: values)
    }

    /// Settings the server does not have yet wait aside for this account only.
    static func keepUnsent(account: Int?, in defaults: UserDefaults = .standard) {
        guard let account, defaults.object(forKey: checkedKey) as? Int == account else { return }
        let values = current(defaults)
        if values.isEmpty || allSent(values, defaults) { return }
        defaults.set(["account": account, "values": values] as [String: Any], forKey: unsentKey)
    }

    /// The waiting settings, once, and only for the account they belong to.
    static func takeUnsent(account: Int, from defaults: UserDefaults = .standard) -> [String: Any]? {
        guard let kept = defaults.dictionary(forKey: unsentKey), kept["account"] as? Int == account else { return nil }
        defaults.removeObject(forKey: unsentKey)
        return kept["values"] as? [String: Any]
    }

    /// The account was deleted: nothing of it waits on the phone.
    static func forgetUnsent() { UserDefaults.standard.removeObject(forKey: unsentKey) }

    /// Signing out: the settings were this account's. They go, so the next account on
    /// this phone neither inherits them (language, units, reminders, the followed
    /// location) nor sends them up as its own; it looks for its own kept settings
    /// (app review 2026-12-18, N6, N5, T9). The account still has them on the server;
    /// what could not be sent waits aside for it (keepUnsent).
    static func forget(_ defaults: UserDefaults = .standard) {
        if defaults == .standard { keepUnsent(account: account) }
        for key in Array(current(defaults).keys) + dayKeys { defaults.removeObject(forKey: key) }
        guard defaults == .standard else { return }
        defaults.removeObject(forKey: checkedKey)
        defaults.removeObject(forKey: sentKey)
        // The next account is a new one here: without these the next launch would take
        // the phone for one that used Aurin before and turn its reminders on.
        defaults.set(true, forKey: Reminders.mealsAdoptedKey)
        defaults.set(true, forKey: Reminders.adoptedKey)
        // Kept in the App Group as well, for the widgets.
        Units.forget()
        L10n.forget()
        DeviceLocation.forget()
    }
}

struct AppSettingsResponse: Decodable {
    let data: String?
}

extension APIClient {
    func appSettings() async throws -> AppSettingsResponse {
        try await get("/app/api/app-settings")
    }

    func saveAppSettings(_ data: String) async throws {
        let _: JSONValue = try await send("/app/api/app-settings", method: "PUT", body: ["data": data])
    }
}
