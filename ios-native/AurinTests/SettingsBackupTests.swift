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
