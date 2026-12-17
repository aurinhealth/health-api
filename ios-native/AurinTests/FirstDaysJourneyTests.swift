import XCTest
@testable import Aurin

/// The First days card counts nights while readiness learns (A1 part b):
/// today counts, the score comes with the 15th night (src/recovery-model.js).
final class FirstDaysJourneyTests: XCTestCase {
    func testNightsDoneAndToGo() {
        XCTAssertEqual(FirstDaysCard.nights(4).done, 4)
        XCTAssertEqual(FirstDaysCard.nights(4).toGo, 11, "4 nights done, 11 to go: the mockup's Nov 25 to Dec 6")
        XCTAssertEqual(FirstDaysCard.nights(14).toGo, 1, "day 14 still has no number: it comes tomorrow")
        XCTAssertEqual(FirstDaysCard.nights(0).toGo, 14)
        XCTAssertEqual(FirstDaysCard.nights(20).done, 14)
    }
}
