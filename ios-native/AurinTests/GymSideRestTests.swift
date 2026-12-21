import XCTest
@testable import Aurin

/// The plan's rest between the left and the right side, "[Strany N s]" in the
/// set's note (src/strength-timing.js sideRestFor).
final class GymSideRestTests: XCTestCase {
    private func set(_ note: String?) -> GymSet {
        GymSet(row: 1, warmup: false, number: "1", plannedKg: "20", plannedReps: "8-10", kg: nil, reps: nil,
               rpe: nil, done: false, note: note, side: "L")
    }

    func testTheSwitchComesFromTheNote() {
        XCTAssertEqual(set("Pomalu dolů [Pauza 90 s] [Strany 30 s]").plannedSideRest, 30)
        XCTAssertEqual(set("[Strany 15 s]").plannedSideRest, 15)
        XCTAssertEqual(set("[Strany 0 s]").plannedSideRest, 0)
    }

    func testTheSetRestIsNotTheSwitch() {
        XCTAssertNil(set("[Pauza 90 s]").plannedSideRest)
        XCTAssertNil(set(nil).plannedSideRest)
        XCTAssertEqual(set("[Pauza 90 s] [Strany 30 s]").plannedRest, 90)
    }
}
