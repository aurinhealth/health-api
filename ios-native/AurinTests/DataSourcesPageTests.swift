import XCTest
@testable import Aurin

/// Data sources (b27): when a lost source's data last came, in the card's words.
final class DataSourcesPageTests: XCTestCase {
    func testSinceToday() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Prague")!
        let now = calendar.date(from: DateComponents(year: 2026, month: 12, day: 10, hour: 8))!
        let today = calendar.date(from: DateComponents(year: 2026, month: 12, day: 10, hour: 6, minute: 42))!
        let yesterday = calendar.date(from: DateComponents(year: 2026, month: 12, day: 9, hour: 21, minute: 15))!
        let older = calendar.date(from: DateComponents(year: 2026, month: 12, day: 7, hour: 21, minute: 15))!
        XCTAssertEqual(SourcesSettingsView.since(today, now: now, calendar: calendar), ClockText.format(today))
        XCTAssertEqual(SourcesSettingsView.since(yesterday, now: now, calendar: calendar), L10n.f("včera %@", ClockText.format(yesterday)))
        XCTAssertTrue(SourcesSettingsView.since(older, now: now, calendar: calendar).hasSuffix(", " + ClockText.format(older)))
    }
}
