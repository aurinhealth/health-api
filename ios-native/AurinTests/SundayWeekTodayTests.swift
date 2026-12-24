import XCTest
@testable import Aurin

/// The Sunday summary on Today's coach card: Sunday 19:00 to Monday 12:00 (1.1.2, A2 mockup v2).
final class SundayWeekTodayTests: XCTestCase {
    private var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }

    private func at(_ day: Int, _ hour: Int) -> Date {
        calendar.date(from: DateComponents(year: 2026, month: 11, day: day, hour: hour, minute: 5))!
    }

    func testWindow() {
        // Nov 22, 2026 is a Sunday; its week starts Monday Nov 16.
        XCTAssertNil(SundayWeek.start(at(22, 18), calendar: calendar))
        XCTAssertEqual(SundayWeek.start(at(22, 19), calendar: calendar), "2026-11-16")
        XCTAssertEqual(SundayWeek.start(at(23, 11), calendar: calendar), "2026-11-16")
        XCTAssertNil(SundayWeek.start(at(23, 12), calendar: calendar))
        XCTAssertNil(SundayWeek.start(at(21, 20), calendar: calendar))
    }

    func testText() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        func week(_ done: Int, _ planned: Int) throws -> WeekSummary {
            let json = #"{"start":"2026-11-16","end":"2026-11-22","headline":null,"workouts":{"done":\#(done),"planned":\#(planned)},"minutes":{"total":0},"sports":[],"load":null,"sleep":null,"from":null}"#
            return try JSONDecoder().decode(WeekSummary.self, from: Data(json.utf8))
        }
        XCTAssertEqual(SundayWeek.text(try week(4, 5)), "4 of 5 sessions done this week.")
        XCTAssertEqual(SundayWeek.text(try week(3, 0)), "3 workouts this week.")
        XCTAssertEqual(SundayWeek.text(try week(1, 0)), "1 workout this week.")
        XCTAssertNil(SundayWeek.text(try week(0, 0)))
        // Two unplanned workouts next to three planned ones.
        XCTAssertEqual(SundayWeek.text(try week(5, 3)), "3 of 3 sessions done this week.")
    }
}
