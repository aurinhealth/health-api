import XCTest
@testable import Aurin

/// Reps in reserve in the training mode's table (GymRIR).
final class GymRIRTests: XCTestCase {
    private func day(letter: String = "M") -> GymDay {
        var day = GymDay(date: "2026-12-23", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-23")
        day.appendExercise("Bench Press", suggestion: GymSuggestion(
            warmups: [GymSuggestion.Planned(kg: 40, reps: 5)],
            work: [GymSuggestion.Planned(kg: 65, reps: 8), GymSuggestion.Planned(kg: 65, reps: 8)], line: ""))
        for set in day.exercises[0].sets where set.work { day.set(row: set.row, column: 14, letter) }
        return day
    }

    /// Before a set the plan's effort shows; a warm-up has none.
    func testThePlansLetterReadsAsReserve() {
        for (letter, rir) in [("E", 4), ("M", 2), ("H", 1), ("F", 0)] {
            XCTAssertEqual(GymRIR.of(day(letter: letter).exercises[0].sets[1]), rir, letter)
        }
        XCTAssertNil(GymRIR.of(day().exercises[0].sets[0]))
    }

    /// Every choice comes back as it was picked, before and after the set is done.
    func testAPickedReserveStaysExact() {
        for rir in GymRIR.choices {
            var next = day()
            let row = next.exercises[0].sets[1].row
            next.setRIR(row: row, rir)
            XCTAssertEqual(GymRIR.of(next.exercises[0].sets[1]), rir)
            next.complete(row: row, kg: "65", reps: "8", rpe: next.exercises[0].sets[1].rpe ?? "")
            let done = next.exercises[0].sets[1]
            XCTAssertTrue(done.done)
            XCTAssertEqual(GymRIR.of(done), rir)
            XCTAssertEqual(done.rpe, String(10 - rir))
        }
    }

    /// 4 or more left at the plan's reps: the next set goes heavier. 2 left is the plan: it stays.
    func testTheReserveMovesTheNextWeight() throws {
        func change(_ rir: Int) throws -> GymSessionMath.Adjustment? {
            var next = day()
            let row = next.exercises[0].sets[1].row
            next.complete(row: row, kg: "65", reps: "8", rpe: "")
            next.setRIR(row: row, rir)
            return GymSessionMath.adjustment(next.exercises[0].sets[2], after: next.exercises[0].sets[1])
        }
        let heavier = try XCTUnwrap(change(4))
        XCTAssertFalse(heavier.lighter)
        XCTAssertNil(try change(2))
        XCTAssertEqual(try change(0)?.lighter, true)
    }

    func testTheMostIsFourOrMore() {
        XCTAssertEqual(GymRIR.choices.map(GymRIR.text), ["0", "1", "2", "3", "4+"])
    }

    /// The watch's rating during the rest keeps the number, not only its letter;
    /// one from an older watch app has the letter alone.
    func testTheWatchRatesByReserve() throws {
        var next = day()
        let row = next.exercises[0].sets[1].row
        next.complete(row: row, kg: "65", reps: "8", rpe: "")
        let rated = WatchGym.Rated(date: "2026-12-23", row: row, letter: "H", rir: 2)
        next.apply(try XCTUnwrap(rated.encoded().flatMap(WatchGym.Rated.decode)))
        XCTAssertEqual(GymRIR.of(next.exercises[0].sets[1]), 2)
        let old = Data(#"{"date":"2026-12-23","row":\#(row),"letter":"H"}"#.utf8)
        next.apply(try XCTUnwrap(WatchGym.Rated.decode(old)))
        XCTAssertEqual(GymRIR.of(next.exercises[0].sets[1]), 1)
    }

    /// Undo on the watch opens the set again with its numbers and touches no other.
    func testTheWatchTakesASetBack() throws {
        var next = day()
        let sets = next.exercises[0].sets
        for set in sets[1...2] { next.complete(row: set.row, kg: "67.5", reps: "7", rpe: "") }
        let change = WatchGym.Change(date: "2026-12-23", kind: .undoSet, exercise: 0, row: sets[1].row)
        next.apply(try XCTUnwrap(change.encoded().flatMap(WatchGym.Change.decode)))
        XCTAssertEqual(next.exercises[0].sets.map(\.done), [false, false, true])
        XCTAssertEqual(next.exercises[0].sets[1].kg, "67.5")
        // A set not done, or of another exercise: nothing changes.
        let before = next.values
        next.apply(change)
        XCTAssertEqual(next.values, before)
    }
}
