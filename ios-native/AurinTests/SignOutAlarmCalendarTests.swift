import XCTest
@testable import Aurin

/// Signing out or deleting the account: the alarms stop and the calendar's
/// workouts go with it (app review O10).
@MainActor
final class SignOutAlarmCalendarTests: XCTestCase {
    private let alarmKeys = ["systemAlarm", "systemAlarmOnWatch", "systemAlarmIDs", "systemAlarmOnce", "systemAlarmBackupTime", "systemAlarmBackupSnoozed"]
    private let calendarKeys = [CalendarTime.readKey, CalendarTime.writeKey, "calendar.sent", "calendar.events"]

    override func tearDown() {
        for key in alarmKeys + calendarKeys { UserDefaults.standard.removeObject(forKey: key) }
        super.tearDown()
    }

    func testForgettingTheAlarmTurnsItOff() {
        let defaults = UserDefaults.standard
        defaults.set(true, forKey: "systemAlarm")
        defaults.set(true, forKey: "systemAlarmOnWatch")
        defaults.set([UUID().uuidString], forKey: "systemAlarmIDs")
        defaults.set(Date().addingTimeInterval(3600), forKey: "systemAlarmOnce")
        defaults.set(Date().addingTimeInterval(3600), forKey: "systemAlarmBackupTime")
        defaults.set(true, forKey: "systemAlarmBackupSnoozed")
        SystemAlarm.forget()
        for key in alarmKeys { XCTAssertNil(defaults.object(forKey: key), key) }
        XCTAssertNil(SystemAlarm.backupTime)
    }

    func testForgettingTheCalendarStopsReadingAndWriting() {
        let defaults = UserDefaults.standard
        defaults.set(true, forKey: CalendarTime.readKey)
        defaults.set(true, forKey: CalendarTime.writeKey)
        defaults.set("someone@example.com|2026-12-19=60", forKey: "calendar.sent")
        defaults.set(["w1": ["missing-event", "2099-01-01|Run|60|"]], forKey: "calendar.events")
        CalendarTime.shared.forget()
        for key in calendarKeys { XCTAssertNil(defaults.object(forKey: key), key) }
        XCTAssertFalse(CalendarTime.shared.reads)
        XCTAssertFalse(CalendarTime.shared.writes)
    }
}
