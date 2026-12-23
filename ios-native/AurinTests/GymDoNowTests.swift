import XCTest
@testable import Aurin

/// "Do it now" in the live workout's exercise row (GymDay.bringForward).
final class GymDoNowTests: XCTestCase {
    private func day(_ names: [(String, String?)]) -> GymDay {
        var day = GymDay(date: "2026-12-23", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-23")
        for (name, letter) in names {
            day.appendExercise(name, suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 40, reps: 8), GymSuggestion.Planned(kg: 40, reps: 8)], line: ""))
            for set in day.exercises.last?.sets ?? [] { day.set(row: set.row, column: 12, letter ?? "") }
        }
        return day
    }

    private func order(_ day: GymDay) -> [String] { day.exercises.map(\.name) }

    func testItComesBeforeTheOneUnderWay() {
        var next = day([("A", nil), ("B", nil), ("C", nil), ("D", nil)])
        _ = next.bringForward("D", before: 1)
        XCTAssertEqual(order(next), ["A", "D", "B", "C"])
    }

    func testASupersetMovesWhole() {
        var next = day([("A", nil), ("B", nil), ("C", "A"), ("D", "A"), ("E", nil)])
        _ = next.bringForward("D", before: 0)
        XCTAssertEqual(order(next), ["C", "D", "A", "B", "E"])
        // And never lands in the middle of the superset under way.
        _ = next.bringForward("E", before: 1)
        XCTAssertEqual(order(next), ["E", "C", "D", "A", "B"])
    }

    func testOneLeftOutBeforeComesBack() {
        var next = day([("A", nil), ("B", nil), ("C", nil)])
        _ = next.bringForward("A", before: 2)
        XCTAssertEqual(order(next), ["B", "A", "C"])
    }

    /// What is kept by row finds its set again, and a done set stays done.
    func testTheRowsFollowTheirSets() {
        var next = day([("A", nil), ("B", nil), ("C", nil)])
        let row = next.exercises[0].sets[0].row
        next.complete(row: row, kg: "42.5", reps: "8", rpe: "8")
        let rows = next.bringForward("C", before: 0)
        let now = next.exercises.first { $0.name == "A" }?.sets[0]
        XCTAssertEqual(rows[row], now?.row)
        XCTAssertEqual(now?.done, true)
        XCTAssertEqual(now?.kg, "42.5")
    }

    /// Two drop sets of one set keep their own place, a set taken out in Edit loses it.
    func testTheRowMapTellsDropSetsApartAndForgetsRemovedOnes() throws {
        var next = day([("A", nil), ("B", nil)])
        let first = next.exercises[0].sets[0].row
        let one = try XCTUnwrap(next.addDrop(after: first)), two = try XCTUnwrap(next.addDrop(after: first))
        let rows = next.bringForward("B", before: 0)
        let moved = try XCTUnwrap(next.exercises.first { $0.name == "A" })
        XCTAssertEqual([rows[one], rows[two]].compactMap { $0 }, moved.sets.filter(\.drop).map(\.row))

        let was = next.exercises
        XCTAssertNil(GymDay.rowMap(from: was, to: Array(was.dropFirst()))[was[0].sets[0].row])
    }

    func testNothingMovesWithinOneSuperset() {
        var next = day([("A", "A"), ("B", "A")])
        let before = next
        XCTAssertTrue(next.bringForward("B", before: 0).isEmpty)
        XCTAssertEqual(next, before)
    }
}
