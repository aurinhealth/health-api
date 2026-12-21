import XCTest
@testable import Aurin

/// Exercise history: a day opened from the list (ExerciseDayView, DoneSetsTable).
final class ExerciseDayTests: XCTestCase {
    private func set(_ row: Int, _ number: String, kg: String, reps: String, warmup: Bool = false, drop: Bool = false,
                     side: String? = nil, done: Bool = true) -> GymSet {
        GymSet(row: row, warmup: warmup, number: number, plannedKg: kg, plannedReps: reps, kg: kg, reps: reps,
               rpe: nil, done: done, note: nil, side: side, drop: drop, intensity: warmup ? "W" : drop ? "D" : "H")
    }

    func testRowsNameTheSetType() {
        XCTAssertEqual(DoneSetsTable.label(set(1, "R", kg: "15", reps: "10", warmup: true)), "W")
        XCTAssertEqual(DoneSetsTable.label(set(2, "1", kg: "30", reps: "10")), "1")
        XCTAssertEqual(DoneSetsTable.label(set(3, "2", kg: "22,5", reps: "7", drop: true)), "↳")
        XCTAssertEqual(DoneSetsTable.label(set(4, "1", kg: "12", reps: "10", side: "L")), "1 L")
    }

    /// The footer counts the work sets like the list row; the sentence only with a warm-up or drop set.
    func testFooterCountsWorkSetsAndExplainsOnlyWhenNeeded() {
        let notCounted = L10n.tr(ExerciseHistorySheet.notCounted)
        let full = [set(1, "R", kg: "15", reps: "10", warmup: true), set(2, "1", kg: "30", reps: "10"),
                    set(3, "2", kg: "30", reps: "8"), set(4, "2", kg: "22,5", reps: "7", drop: true)]
        let meta = { (s: GymHistory.Session) in "\(s.sets.count) sets, \(Int(GymCoach.volume(s))) kg" }
        let footer = ExerciseDayView.footer(full, meta: meta)
        XCTAssertTrue(footer.hasPrefix("2 sets, 540 kg."), footer)
        XCTAssertTrue(footer.hasSuffix(notCounted), footer)
        let plain = ExerciseDayView.footer([set(1, "1", kg: "30", reps: "10"), set(2, "2", kg: "30", reps: "8")], meta: meta)
        XCTAssertTrue(plain.contains("540"), plain)
        XCTAssertFalse(plain.contains(notCounted), plain)
        // The ⓘ under Nejvyšší objem says the same.
        XCTAssertTrue(ExerciseHistorySheet.explain(.volume).hasSuffix(notCounted))
    }

    /// Done twice that day: two tables; a block with nothing done is left out.
    func testTwoBlocksOfTheExerciseGiveTwoTables() {
        let exercises = [
            GymExercise(name: "Overhead Cable Triceps Extension", superset: nil, sets: [set(1, "1", kg: "30", reps: "10")]),
            GymExercise(name: "Dumbbell Lateral Raise", superset: nil, sets: [set(2, "1", kg: "10", reps: "8")]),
            GymExercise(name: "cable overhead triceps extension", superset: nil, sets: [set(3, "1", kg: "25", reps: "12")]),
            GymExercise(name: "Overhead Cable Triceps Extension", superset: nil, sets: [set(4, "1", kg: "25", reps: "12", done: false)]),
        ]
        XCTAssertEqual(ExerciseDayView.tables(exercises, for: "Overhead Cable Triceps Extension").map { $0.sets[0].row }, [1, 3])
    }
}
