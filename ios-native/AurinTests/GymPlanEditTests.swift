import XCTest
@testable import Aurin

/// A planned weight or reps changed in an exercise opened from the overview.
final class GymPlanEditTests: XCTestCase {
    private func plan(_ kilos: [Double]) -> GymDay {
        var day = GymDay(date: "2026-12-23", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-23")
        day.appendExercise("Back Squat", suggestion: GymSuggestion(warmups: [.init(kg: 40, reps: 8)], work: kilos.map { .init(kg: $0, reps: 8) }, line: ""))
        day.appendExercise("Bench Press", suggestion: GymSuggestion(warmups: [], work: [.init(kg: 100, reps: 8)], line: ""))
        return day
    }
    private func kilos(_ day: GymDay, _ exercise: Int = 0) -> [String?] { day.exercises[exercise].sets.map(\.plannedKg) }

    func testTheSetsUnderItWithTheSameWeightFollow() {
        var day = plan([100, 100, 90, 100])
        day.plan(row: day.exercises[0].sets[1].row, kg: "105")
        XCTAssertEqual(kilos(day), ["40", "105", "105", "90", "105"])
        XCTAssertEqual(kilos(day, 1), ["100"])
    }

    func testTheSetsAboveStay() {
        var day = plan([100, 100, 100])
        day.plan(row: day.exercises[0].sets[2].row, kg: "95")
        XCTAssertEqual(kilos(day), ["40", "100", "95", "95"])
    }

    func testAWarmUpChangesAlone() {
        var day = plan([40, 40])
        day.plan(row: day.exercises[0].sets[0].row, kg: "30")
        XCTAssertEqual(kilos(day), ["30", "40", "40"])
    }

    func testADropSetKeepsItsShare() throws {
        var day = plan([100, 100])
        let drop = try XCTUnwrap(day.addDrop(after: day.exercises[0].sets[2].row))
        day.set(row: drop, column: 3, "80")
        day.plan(row: day.exercises[0].sets[1].row, kg: "50")
        XCTAssertEqual(kilos(day), ["40", "50", "50", "40"])
    }

    func testRepsChangeOnlyThere() {
        var day = plan([100, 100])
        day.plan(row: day.exercises[0].sets[1].row, reps: "8–10")
        XCTAssertEqual(day.exercises[0].sets.map(\.plannedReps), ["8", "8-10", "8"])
        XCTAssertEqual(kilos(day), ["40", "100", "100"])
    }

    func testEmptyOrDoneChangesNothing() {
        var day = plan([100, 100])
        let row = day.exercises[0].sets[1].row
        day.plan(row: row, kg: "", reps: "")
        XCTAssertEqual(kilos(day), ["40", "100", "100"])
        day.complete(row: row, kg: "100", reps: "8", rpe: "")
        day.plan(row: row, kg: "60")
        XCTAssertEqual(kilos(day), ["40", "100", "100"])
    }
}
