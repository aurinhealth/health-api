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
        let list = [exercise("Pendulum Squat", done: [true, true]), exercise("Leg extension", done: [true, true])]
        XCTAssertNil(TrainingModeView.indexAfterDelete(list, index: 1))
    }

    func testStaysWhileTheExerciseHasASetLeft() {
        let list = [exercise("Pendulum Squat", done: [true]), exercise("Leg extension", done: [true, false])]
        XCTAssertEqual(TrainingModeView.indexAfterDelete(list, index: 1), 1)
    }

    func testOnToTheNextExerciseWithSetsLeft() {
        let list = [exercise("Pendulum Squat", done: [true]), exercise("Leg extension", done: [true]), exercise("Leg curl", done: [false])]
        XCTAssertEqual(TrainingModeView.indexAfterDelete(list, index: 1), 2)
    }

    /// An earlier exercise deleted whole: the one under way stays on the screen.
    func testTheExercisesAfterADeletedOneMoveUp() {
        XCTAssertEqual(TrainingModeView.moved(2, gone: 0), 1)
        XCTAssertEqual(TrainingModeView.moved(1, gone: 1), 1)
        XCTAssertEqual(TrainingModeView.moved(1, gone: 2), 1)
    }

    /// The drop sets of the lateral raise swiped away: the triceps extension
    /// comes on and its fields are filled again, not left at the raise's 10 kg
    /// (Petr 2026-11-29).
    func testAnotherExerciseAtHandRefillsTheFields() {
        let list = [exercise("Dumbbell Lateral Raise", done: [true, true]), exercise("Overhead Cable Triceps Extension", done: [false, false])]
        let at = TrainingModeView.indexAfterDelete(list, index: 0)
        XCTAssertEqual(at, 1)
        let name = TrainingModeView.atHandExercise(list, at ?? 0)
        XCTAssertEqual(name, "Overhead Cable Triceps Extension")
        XCTAssertTrue(TrainingModeView.fieldsStale("Dumbbell Lateral Raise", atHand: name))
        // The same exercise: what was typed stays.
        XCTAssertFalse(TrainingModeView.fieldsStale("Overhead Cable Triceps Extension", atHand: name))
        // Nothing left to do: nothing to fill.
        XCTAssertNil(TrainingModeView.atHandExercise(list, 0))
        XCTAssertFalse(TrainingModeView.fieldsStale("Dumbbell Lateral Raise", atHand: nil))
    }
}
