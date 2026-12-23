import XCTest
@testable import Aurin

/// The lines and rings of the workout before its start (approved screen training-overview).
final class GymOverviewTests: XCTestCase {
    private func exercise(_ name: String, _ sets: [(kg: Double, reps: Int)]) -> GymExercise {
        var day = GymDay(date: "2026-12-23", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-23")
        day.appendExercise(name, suggestion: GymSuggestion(warmups: [], work: sets.map { GymSuggestion.Planned(kg: $0.kg, reps: $0.reps) }, line: ""))
        return day.exercises[0]
    }

    func testTheRingHoldsTheWeightAndOneArcPerSet() {
        let line = GymPlanLine(exercise("Bench Press", [(65, 8), (65, 8), (65, 8), (65, 8)]), pounds: false)
        XCTAssertEqual(line.sets, 4)
        XCTAssertEqual(line.ring, "65")
        XCTAssertFalse(line.bodyWeight)
        XCTAssertTrue(line.text.contains("× 8"))
    }

    func testBodyWeightShowsTheNumberOfSets() {
        let line = GymPlanLine(exercise("Pull-Up", [(0, 10), (0, 10)]), pounds: false)
        XCTAssertTrue(line.bodyWeight)
        XCTAssertEqual(line.ring, "2")
    }

    func testDifferentRepsAreARange() {
        XCTAssertTrue(GymPlanLine(exercise("Bench Press", [(60, 10), (60, 8)]), pounds: false).text.contains("8–10"))
    }

    /// Per hand is said only where both hands hold one.
    func testEachHand() {
        XCTAssertTrue(GymPlanLine.inEachHand("Dumbbell Shoulder Press"))
        XCTAssertFalse(GymPlanLine.inEachHand("Dumbbell Goblet Squat"))
        XCTAssertFalse(GymPlanLine.inEachHand("Single-Arm Dumbbell Row"))
        XCTAssertFalse(GymPlanLine.inEachHand("Bench Press"))
    }
}
