import XCTest
@testable import Aurin

/// The spot of a workout under way, kept on the phone for when iOS closes the app.
final class GymSpotTests: XCTestCase {
    func testTypedWeightSurvivesARestart() throws {
        let spot = TrainingModeView.Spot(date: "2026-12-22", exercise: "Bench Press", restStart: nil, restEnd: nil, restTotal: 150,
                                         draft: .init(row: 7, kg: "67.5", reps: "6", machineLb: false), typed: .init(kg: [8, 9], reps: [9]))
        let back = try JSONDecoder().decode(TrainingModeView.Spot.self, from: JSONEncoder().encode(spot))
        XCTAssertEqual(back.draft, .init(row: 7, kg: "67.5", reps: "6", machineLb: false))
        XCTAssertEqual(back.typed, .init(kg: [8, 9], reps: [9]))
    }

    func testSpotOfAnOlderBuildStillOpens() throws {
        let old = #"{"date":"2026-12-22","exercise":"Bench Press","restTotal":150}"#
        let spot = try JSONDecoder().decode(TrainingModeView.Spot.self, from: Data(old.utf8))
        XCTAssertEqual(spot.exercise, "Bench Press")
        XCTAssertNil(spot.draft)
        XCTAssertNil(spot.typed)
        XCTAssertNil(spot.ticked)
    }

    /// Ticked on the lock screen, then iOS closed the app: the set is in the
    /// day after the launch, once, and never in another exercise's row.
    func testLockScreenSetsGoIntoTheDayOnce() throws {
        var day = GymDay(date: "2026-12-22", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-22")
        day.appendExercise("Squat", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 100, reps: 5), GymSuggestion.Planned(kg: 100, reps: 5)], line: ""))
        let rows = day.exercises[0].sets.map(\.row)
        var kept = TrainingModeView.Spot(date: "2026-12-22", exercise: "Squat", restStart: nil, restEnd: nil, restTotal: 150)
        kept.ticked = [.init(row: rows[0], exercise: "Squat", kg: "95", reps: "5"), .init(row: rows[1], exercise: "Leg curl", kg: "30", reps: "12")]
        let spot = try JSONDecoder().decode(TrainingModeView.Spot.self, from: JSONEncoder().encode(kept))
        spot.tick(into: &day)
        XCTAssertEqual(day.exercises[0].sets.map(\.done), [true, false])
        XCTAssertEqual(day.exercises[0].sets[0].kg, "95")
        // Changed on the screen since: a second time writes nothing over it.
        day.edit(row: rows[0], kg: "97.5", reps: "5", keepDrops: [])
        spot.tick(into: &day)
        XCTAssertEqual(day.exercises[0].sets[0].kg, "97.5")
    }
}
