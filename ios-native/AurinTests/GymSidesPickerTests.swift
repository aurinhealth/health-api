import XCTest
@testable import Aurin

/// "Obě strany najednou | Každá strana zvlášť" shows how the sets still to do
/// go, not the sets already done by sides.
final class GymSidesPickerTests: XCTestCase {
    private func set(_ row: Int, _ number: Int, _ side: String?, done: Bool = false) -> GymSet {
        GymSet(row: row, warmup: false, number: String(number), plannedKg: "22.5", plannedReps: "6-10", kg: done ? "22.5" : nil, reps: done ? "10" : nil,
               rpe: nil, done: done, note: nil, side: side, intensity: "M")
    }

    func testBackToBothSidesAfterASetBySides() {
        // Set 1 done by sides, then switched back to both sides at once.
        let exercise = GymExercise(name: "Bulgarian split squat", superset: nil, sets: [
            set(1, 1, "L", done: true), set(2, 1, "P", done: true), set(3, 2, nil), set(4, 3, nil),
        ])
        XCTAssertTrue(exercise.bySides)
        XCTAssertFalse(exercise.sidesAhead)
    }

    func testTheSetsToComeBySides() {
        let exercise = GymExercise(name: "Bulgarian split squat", superset: nil, sets: [
            set(1, 1, nil, done: true), set(2, 2, "L"), set(3, 2, "P"),
        ])
        XCTAssertTrue(exercise.sidesAhead)
    }

    func testAllDoneShowsHowItWasDone() {
        let exercise = GymExercise(name: "Bulgarian split squat", superset: nil, sets: [
            set(1, 1, "L", done: true), set(2, 1, "P", done: true),
        ])
        XCTAssertTrue(exercise.sidesAhead)
    }

    func testDumbbellWristCurlsGoOneArmAtATime() {
        XCTAssertTrue(GymSides.oneSided("Dumbbell Wrist Curl"))
        XCTAssertTrue(GymSides.oneSided("Dumbbell Reverse Wrist Curl"))
        XCTAssertFalse(GymSides.oneSided("Cable Wrist Curl"))
    }

    func testLastTimeOfASetBySidesAfterOneRowForBoth() {
        let exercise = GymExercise(name: "Dumbbell Wrist Curl", superset: nil, sets: [
            set(1, 1, "L"), set(2, 1, "P"), set(3, 2, "L"), set(4, 2, "P"),
        ])
        func shown(_ reps: [Double]) -> [String?] {
            let last = GymHistory.Session(date: "2026-12-18", sets: reps.map { .init(kg: nil, reps: $0, target: nil, rpe: nil) })
            return exercise.sets.map { GymSessionMath.lastTime($0, in: exercise, last: last) }
        }
        let one = shown([12, 10])
        XCTAssertNotNil(one[0])
        XCTAssertEqual(one[0], one[1])
        XCTAssertEqual(one[2], one[3])
        XCTAssertNotEqual(one[0], one[2])
        // By sides last time too: each row its own.
        XCTAssertEqual(Set(shown([12, 11, 10, 9]).compactMap { $0 }).count, 4)
    }
}
