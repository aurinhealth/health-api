import XCTest
@testable import Aurin

/// The finished workout's Heart rate card (concept 08, Summary).
final class WorkoutDoneCardsTests: XCTestCase {
    func testEachReadingCountsUntilTheNextAtMostAMinute() {
        let t0 = Date(timeIntervalSince1970: 0)
        let points = [(date: t0, bpm: 100.0), (date: t0.addingTimeInterval(30), bpm: 130), (date: t0.addingTimeInterval(200), bpm: 160)]
        let seconds = WorkoutHeartCard.secondsInZones(points, lows: [0, 120, 150], end: t0.addingTimeInterval(220))
        XCTAssertEqual(seconds, [30, 60, 20])
    }
}
