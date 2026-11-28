import XCTest
@testable import Aurin

/// A swipe on an exercise row in Training mode ends without opening the exercise.
@MainActor
final class SwipeTapGateTests: XCTestCase {
    func testTapsActOnlyOutsideASwipe() {
        let gate = SwipeTapGate()
        XCTAssertTrue(gate.lets)
        gate.swiping = true
        XCTAssertFalse(gate.lets)
        gate.swiping = false
        XCTAssertTrue(gate.lets)
    }
}
