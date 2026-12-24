import XCTest
@testable import Aurin

/// The app's settings kept with the account (SettingsBackup): only what the
/// user chose goes out, and it comes back as it was.
@MainActor
final class SettingsBackupTests: XCTestCase {
    func testOnlyTheUsersChoicesAreKept() {
        XCTAssertTrue(SettingsBackup.kept("appearance"))
        XCTAssertTrue(SettingsBackup.kept("restSets"))
        XCTAssertTrue(SettingsBackup.kept("remind.water.every"))
        XCTAssertTrue(SettingsBackup.kept("share.options.food"))
        // Things of this phone or this session stay out.
        XCTAssertFalse(SettingsBackup.kept(AvatarStore.idKey))
        XCTAssertFalse(SettingsBackup.kept("appleHealth.enabled"))
        // Which account reads Apple Health here is this phone's, never restored to another (617 review).
        XCTAssertFalse(SettingsBackup.kept("appleHealth.owner"))
        XCTAssertFalse(SettingsBackup.kept("appleHealth.owner.staging"))
        // Nor which data Aurin writes to Apple Health on this phone.
        XCTAssertFalse(SettingsBackup.kept("appleHealth.export"))
        XCTAssertFalse(SettingsBackup.kept("appleHealth.export.1"))
        XCTAssertFalse(SettingsBackup.kept("heartRateSensorID"))
        XCTAssertFalse(SettingsBackup.kept("liveWorkout.checkpoint"))
        XCTAssertFalse(SettingsBackup.kept("push.sentToken"))
    }

    func testSettingsComeBackAsTheyWere() throws {
        let from = try XCTUnwrap(UserDefaults(suiteName: "SettingsBackupTests.from"))
        let to = try XCTUnwrap(UserDefaults(suiteName: "SettingsBackupTests.to"))
        for (suite, defaults) in [("SettingsBackupTests.from", from), ("SettingsBackupTests.to", to)] {
            defaults.removePersistentDomain(forName: suite)
            addTeardownBlock { defaults.removePersistentDomain(forName: suite) }
        }
        from.set("dark", forKey: "appearance")
        from.set(90, forKey: "restExercises")
        from.set(false, forKey: GymSignals.vibrationKey)
        from.set("token", forKey: "push.sentToken")
        let sent = SettingsBackup.current(from)
        XCTAssertNil(sent["push.sentToken"])
        let data = try PropertyListSerialization.data(fromPropertyList: sent, format: .binary, options: 0)
        let back = try XCTUnwrap(PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
        SettingsBackup.apply(back, to: to)
        XCTAssertEqual(to.string(forKey: "appearance"), "dark")
        XCTAssertEqual(to.integer(forKey: "restExercises"), 90)
        XCTAssertEqual(to.object(forKey: GymSignals.vibrationKey) as? Bool, false)
        XCTAssertNil(to.string(forKey: "push.sentToken"))
    }

    /// The machines set by hand in the gym come back on a new iPhone, and the
    /// next account on this phone does not get them (iCloud review 2026-12-23).
    func testTheGymsMachinesAreKept() throws {
        let from = try XCTUnwrap(UserDefaults(suiteName: "SettingsBackupTests.gymFrom"))
        let to = try XCTUnwrap(UserDefaults(suiteName: "SettingsBackupTests.gymTo"))
        for (suite, defaults) in [("SettingsBackupTests.gymFrom", from), ("SettingsBackupTests.gymTo", to)] {
            defaults.removePersistentDomain(forName: suite)
            addTeardownBlock { defaults.removePersistentDomain(forName: suite) }
        }
        from.set(["gym1|Seated Cable Row|lb": [15.0, 2.5, 10, 2]], forKey: "weightStacks")
        from.set(["gym1|Seated Cable Row": true], forKey: "machineUses")
        from.set(["Leg Press": "machine"], forKey: "plateBars")
        from.set(["T-Bar Row": 1], forKey: "platePegs")
        from.set(["Seated Cable Row"], forKey: LiftUnits.key)
        from.set(["Single-Arm Cable Row"], forKey: "sidesBoth")
        let data = try PropertyListSerialization.data(fromPropertyList: SettingsBackup.current(from), format: .binary, options: 0)
        let back = try XCTUnwrap(PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
        SettingsBackup.apply(back, to: to)
        XCTAssertEqual(to.dictionary(forKey: "weightStacks") as? [String: [Double]], ["gym1|Seated Cable Row|lb": [15, 2.5, 10, 2]])
        XCTAssertEqual(to.dictionary(forKey: "machineUses") as? [String: Bool], ["gym1|Seated Cable Row": true])
        XCTAssertEqual(to.dictionary(forKey: "plateBars") as? [String: String], ["Leg Press": "machine"])
        XCTAssertEqual(to.dictionary(forKey: "platePegs") as? [String: Int], ["T-Bar Row": 1])
        XCTAssertEqual(to.stringArray(forKey: LiftUnits.key), ["Seated Cable Row"])
        XCTAssertEqual(to.stringArray(forKey: "sidesBoth"), ["Single-Arm Cable Row"])
        SettingsBackup.forget(to)
        XCTAssertNil(to.object(forKey: "weightStacks"))
        XCTAssertNil(to.object(forKey: LiftUnits.key))
    }

    /// Signing out without signal: what the server does not have waits for the
    /// same account, once, and another account never gets it.
    func testUnsentSettingsWaitForTheirAccount() throws {
        let suite = "SettingsBackupTests.unsent"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
        addTeardownBlock { defaults.removePersistentDomain(forName: suite) }
        defaults.set(["gym1|Leg Press": true], forKey: "machineUses")
        // Not yet known what the account keeps: nothing is put aside.
        SettingsBackup.keepUnsent(account: 7, in: defaults)
        XCTAssertNil(SettingsBackup.takeUnsent(account: 7, from: defaults))
        defaults.set(7, forKey: "settingsBackup.checkedFor")
        SettingsBackup.keepUnsent(account: 7, in: defaults)
        SettingsBackup.forget(defaults)
        XCTAssertNil(SettingsBackup.takeUnsent(account: 8, from: defaults))
        let kept = try XCTUnwrap(SettingsBackup.takeUnsent(account: 7, from: defaults))
        XCTAssertEqual(kept["machineUses"] as? [String: Bool], ["gym1|Leg Press": true])
        XCTAssertNil(SettingsBackup.takeUnsent(account: 7, from: defaults))
        // Already on the server: nothing waits.
        defaults.set(["gym1|Leg Press": true], forKey: "machineUses")
        let sent = try PropertyListSerialization.data(fromPropertyList: SettingsBackup.current(defaults), format: .binary, options: 0)
        defaults.set(sent, forKey: "settingsBackup.sent")
        SettingsBackup.keepUnsent(account: 7, in: defaults)
        XCTAssertNil(SettingsBackup.takeUnsent(account: 7, from: defaults))
    }

    /// Signing out: the next account on this phone starts without them (app review 2026-12-18, N6).
    func testSigningOutForgetsTheSettings() throws {
        let suite = "SettingsBackupTests.forget"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
        addTeardownBlock { defaults.removePersistentDomain(forName: suite) }
        defaults.set("dark", forKey: "appearance")
        defaults.set(true, forKey: "remind.water.on")
        defaults.set(true, forKey: DeviceLocation.followKey)
        defaults.set("token", forKey: "push.sentToken")
        defaults.set("300", forKey: DrinkPrefs.amountsKey("tea"))
        defaults.set("2026-12-23|lunch", forKey: Reminders.loggedMealsKey)
        XCTAssertNil(SettingsBackup.current(defaults)[Reminders.loggedMealsKey], "today's meals are no setting")
        SettingsBackup.forget(defaults)
        XCTAssertNil(defaults.string(forKey: DrinkPrefs.amountsKey("tea")))
        XCTAssertNil(defaults.string(forKey: Reminders.loggedMealsKey))
        XCTAssertTrue(SettingsBackup.current(defaults).isEmpty)
        XCTAssertEqual(defaults.string(forKey: "push.sentToken"), "token")
    }
}
