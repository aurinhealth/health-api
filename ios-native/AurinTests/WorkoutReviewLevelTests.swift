import XCTest
@testable import Aurin

/// The workout review with "a step harder": the level comes with the change; an older answer has none.
final class WorkoutReviewLevelTests: XCTestCase {
    func testDecodesTheLevel() throws {
        let json = #"{"date":"2026-12-10","status":"pending","summary":"s","level":{"system":"threshold","from":4.2,"to":4.6},"changes":[{"eventId":"planned:1","date":"2026-12-12","sport":"ride","from":{"name":"Threshold 3 × 12 min","minutes":60},"to":{"name":"Threshold 3 × 14 min","minutes":65},"reason":null}]}"#
        let r = try JSONDecoder().decode(WeekRevision.self, from: Data(json.utf8))
        XCTAssertEqual(r.level, WeekRevision.Level(system: "threshold", from: 4.2, to: 4.6))
        XCTAssertEqual(r.changes?.first?.to?.minutes, 65)
        XCTAssertNotNil(WeekRevisionCard.levelNames[r.level?.system ?? ""])
        let old = try JSONDecoder().decode(WeekRevision.self, from: Data(#"{"date":"2026-12-10","status":"pending","summary":"s","changes":[]}"#.utf8))
        XCTAssertNil(old.level)
    }
}
