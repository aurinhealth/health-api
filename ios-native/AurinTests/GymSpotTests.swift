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
    }
}
