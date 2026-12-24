import XCTest
@testable import Aurin

/// The bar back to a gym workout the app was closed in (667 check: after a
/// relaunch the running workout was found only behind "+").
@MainActor
final class GymResumeBarTests: XCTestCase {
    private func day() -> GymDay {
        var day = GymDay(date: "2026-12-09", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-09")
        day.appendExercise("Push-Up", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: nil, reps: 10)], line: ""))
        day.appendExercise("Squat", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 100, reps: 5)], line: ""))
        return day
    }

    func testOnlyAStartedUnfinishedDayWithSetsLeftRuns() {
        var day = day()
        XCTAssertFalse(MinimizedGym.runs(day), "never started")
        day.markStarted(Date(timeIntervalSince1970: 1_800_000_000))
        XCTAssertTrue(MinimizedGym.runs(day))
        var finished = day
        finished.markFinished(Date(timeIntervalSince1970: 1_800_003_000))
        XCTAssertFalse(MinimizedGym.runs(finished), "finished")
        for set in day.exercises.flatMap(\.sets) { day.complete(row: set.row, kg: "", reps: "5", rpe: "") }
        XCTAssertFalse(MinimizedGym.runs(day), "no set left")
    }

    /// Closed in the warm-up, before the first ticked set (1.1.3 check).
    func testAWorkoutClosedInItsWarmUpRuns() {
        var day = day()
        XCTAssertTrue(MinimizedGym.runs(day, clockRan: true))
        day.markStarted(Date(timeIntervalSince1970: 1_800_000_000))
        day.markFinished(Date(timeIntervalSince1970: 1_800_003_000))
        XCTAssertFalse(MinimizedGym.runs(day, clockRan: true), "finished")
    }

    func testTheBarStandsAtTheFirstExerciseWithASetLeft() {
        var day = day()
        day.markStarted(Date(timeIntervalSince1970: 1_800_000_000))
        day.complete(row: day.exercises[0].sets[0].row, kg: "", reps: "10", rpe: "")
        let bar = MinimizedGym(resumed: day, date: "2026-12-09")
        XCTAssertEqual(bar.index, 1)
        XCTAssertEqual(bar.next, "Squat")
        XCTAssertTrue(bar.startTapped)
        XCTAssertNil(bar.restEnd)
    }
}
