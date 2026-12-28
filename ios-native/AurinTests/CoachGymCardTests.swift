import XCTest
@testable import Aurin

/// The coach's gym proposal card counts as the Training card does: the whole
/// length asked, the exercises and their work sets (warm-ups, drops and the
/// right side of a one-sided set don't count).
@MainActor
final class CoachGymCardTests: XCTestCase {
    private func row(_ type: String, _ name: String, side: String = "") -> [JSONValue] {
        var r: [JSONValue] = [.string(type), .string(name), .string("1"), .string("20"), .string("8-10")]
        r += Array(repeating: .string(""), count: 8)
        r.append(.string(side))
        return r
    }

    func testCellsCountExercisesAndWorkSets() {
        let rows = [row("WARMUP", "Bench press"), row("WORK", "Bench press"), row("WORK", "Bench press"),
                    row("WORK", "Lunge", side: "L"), row("WORK", "Lunge", side: "P"), row("DROP", "Lat Pulldown"), row("WORK", "Lat Pulldown")]
        let proposal = GymProposal(draftId: nil, planName: "Upper Body", rationale: nil, rows: rows, muscles: [:])
        let cells = CoachGymCard.cells(proposal, minutes: 75)
        XCTAssertEqual(cells.map(\.value), [GymCoach.clock(75).value, "3", "4"])
        XCTAssertEqual(CoachGymCard.cells(proposal, minutes: nil).count, 2, "no length: no Time cell")
    }
}
