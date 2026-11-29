import XCTest
@testable import Aurin

/// The last set left of the last exercise deleted: the screen goes on to what
/// comes next, never back to the first exercise (Petr 2026-11-28).
final class DeleteSetStepTests: XCTestCase {
    private func exercise(_ name: String, done: [Bool]) -> GymExercise {
        GymExercise(name: name, superset: nil, sets: done.enumerated().map { i, d in
            GymSet(row: i + 1, warmup: false, number: String(i + 1), plannedKg: "40", plannedReps: "8", kg: d ? "40" : nil, reps: d ? "8" : nil,
                   rpe: nil, done: d, note: nil, side: nil, intensity: "M")
        })
    }

    func testAllDoneLeavesNoExerciseToGoBackTo() {
        let list = [exercise("Pendulum squat", done: [true, true]), exercise("Leg extension", done: [true, true])]
        XCTAssertNil(TrainingModeView.indexAfterDelete(list, index: 1))
    }

    func testStaysWhileTheExerciseHasASetLeft() {
        let list = [exercise("Pendulum squat", done: [true]), exercise("Leg extension", done: [true, false])]
        XCTAssertEqual(TrainingModeView.indexAfterDelete(list, index: 1), 1)
    }

    func testOnToTheNextExerciseWithSetsLeft() {
        let list = [exercise("Pendulum squat", done: [true]), exercise("Leg extension", done: [true]), exercise("Leg curl", done: [false])]
        XCTAssertEqual(TrainingModeView.indexAfterDelete(list, index: 1), 2)
    }
}
