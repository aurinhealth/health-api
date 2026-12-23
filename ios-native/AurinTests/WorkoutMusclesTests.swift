import XCTest
@testable import Aurin

/// The muscle load on Workout complete.
final class WorkoutMusclesTests: XCTestCase {
    /// Every muscle an exercise can have is a part of the drawn figure: a full
    /// bar without its muscle in colour looked broken (back, core, glutes).
    func testEveryRowIsOnTheFigure() {
        let drawn = Set((MuscleFigure.front + MuscleFigure.back).map(\.id))
        for muscle in BodyFigure.muscles.map(\.id) {
            let ids = WorkoutMuscles.ids(WorkoutMuscles.group(muscle))
            XCTAssertFalse(ids.isEmpty, muscle)
            XCTAssertTrue(Set(ids).isSubset(of: drawn), "\(muscle): \(ids)")
        }
    }

    /// Upper back and lats are one row, and a set counts there once.
    func testTheBackIsOneRow() {
        let set = GymSet(row: 7, warmup: false, number: "1", plannedKg: "45", plannedReps: "10", kg: "45", reps: "10", rpe: nil, done: true, note: nil)
        let loads = WorkoutMuscles.sets([GymExercise(name: "Seated Row", superset: nil, sets: [set])],
                                        muscles: ["Seated Row": ["lats": 1, "upper_back": 0.9, "biceps": 0.01]])
        XCTAssertEqual(loads.map(\.muscle), ["back"])
        XCTAssertEqual(loads.first?.sets, 1)
        XCTAssertNotEqual(WorkoutMuscles.label("back"), "back")
    }
}
