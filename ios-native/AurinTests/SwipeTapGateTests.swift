import XCTest
@testable import Aurin

/// A swipe on an exercise row in Training mode ends without opening the exercise.
@MainActor
final class SwipeTapGateTests: XCTestCase {
    func testTapsActOnlyOutsideASwipe() {
        let gate = SwipeTapGate()
        XCTAssertTrue(gate.lets)
        gate.blockedUntil = Date().addingTimeInterval(0.5)
        XCTAssertFalse(gate.lets)
        gate.blockedUntil = Date().addingTimeInterval(-0.01)
        XCTAssertTrue(gate.lets)
    }
}
