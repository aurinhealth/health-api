import XCTest
@testable import Aurin

/// The large Next workout widget (concept v3): Training's next session as the widget saves it.
final class NextWorkoutLargeTests: XCTestCase {
    private func detail(date: String, time: String? = "17:30") -> WidgetWeek.NextDetail {
        WidgetWeek.NextDetail(title: "Upper body strength", sport: "strength", date: date, time: time, minutes: 45, strain: 4.2,
                              exercises: 7, sets: 23, lines: [.init(name: "Bench press", text: "4 × 8")])
    }

    func testTodayTomorrowAndLater() {
        XCTAssertTrue(NextWorkoutLargeFace.when(detail(date: "2026-10-08"), today: "2026-10-08").contains("30"))
        XCTAssertNotEqual(NextWorkoutLargeFace.when(detail(date: "2026-10-09"), today: "2026-10-08"),
                          NextWorkoutLargeFace.when(detail(date: "2026-10-08"), today: "2026-10-08"))
        XCTAssertFalse(NextWorkoutLargeFace.when(detail(date: "2026-10-11", time: nil), today: "2026-10-08").isEmpty)
    }

    func testAnOlderSavedWeekWithoutTheDetailStillDecodes() throws {
        let old = #"{"days":[],"minutes":0,"done":0,"planned":0,"next":[]}"#
        let week = try JSONDecoder().decode(WidgetWeek.self, from: Data(old.utf8))
        XCTAssertNil(week.nextDetail)
    }
}
