import XCTest
@testable import Aurin

/// A set ticked on the lock screen while the workout is hidden, and where a
/// done set leads (simulator test 2026-12-24: no rest began, so a second tap
/// logged another set).
@MainActor
final class GymLockScreenTests: XCTestCase {
    private let date = "2026-12-24"

    private func day() -> GymDay {
        var day = GymDay(date: date, values: [], cancelled: nil)
        day.ensureHeader(date: date)
        let work = [GymSuggestion.Planned(kg: 20, reps: 8), GymSuggestion.Planned(kg: 20, reps: 8)]
        day.appendExercise("Pec Deck", suggestion: GymSuggestion(warmups: [], work: work, line: ""))
        day.appendExercise("Squat", suggestion: GymSuggestion(warmups: [], work: work, line: ""))
        return day
    }

    private func done(_ day: inout GymDay, _ exercise: Int, _ set: Int) -> GymSet {
        let row = day.exercises[exercise].sets[set].row
        day.complete(row: row, kg: "20", reps: "8", rpe: "")
        return day.exercises[exercise].sets[set]
    }

    func testARestFollowsASetAndTheLastOneEndsTheExercises() {
        var day = day()
        let first = done(&day, 0, 0)
        var then = TrainingModeView.after(first, in: day.exercises, from: 0, restSets: 75, restExercises: 140)
        XCTAssertEqual(then.index, 0)
        XCTAssertEqual(then.rest, 75)
        let second = done(&day, 0, 1)
        then = TrainingModeView.after(second, in: day.exercises, from: 0, restSets: 75, restExercises: 140)
        XCTAssertEqual(then.index, 1, "on to the next exercise")
        XCTAssertEqual(then.rest, 140)
        XCTAssertFalse(then.over)
        _ = done(&day, 1, 0)
        let last = done(&day, 1, 1)
        then = TrainingModeView.after(last, in: day.exercises, from: 1, restSets: 75, restExercises: 140)
        XCTAssertTrue(then.over)
        XCTAssertEqual(then.rest, 0)
    }

    func testASetTickedWhileHiddenStartsItsRest() throws {
        let model = AppModel(api: APIClient(), demo: true)
        let day = day()
        model.minimizedGym = MinimizedGym(resumed: day, date: date)
        let row = day.exercises[0].sets[0].row
        TrainingModeView.minimizedAction(.complete(row: row), model: model)
        let gym = try XCTUnwrap(model.minimizedGym)
        XCTAssertEqual(gym.day.exercises[0].sets.map(\.done), [true, false])
        XCTAssertGreaterThan(try XCTUnwrap(gym.restEnd), Date())
        XCTAssertEqual(gym.pending, [.complete(row: row)])
        // The lock screen counts the rest down instead of offering the next set.
        let state = GymLiveActivity.state(gym.day, focus: gym.index, restStart: gym.restStart, restEnd: gym.restEnd)
        XCTAssertNotNil(state?.restEnd)
        // The same tap again is the same set.
        TrainingModeView.minimizedAction(.complete(row: row), model: model)
        XCTAssertEqual(model.minimizedGym?.pending.count, 1)
        XCTAssertEqual(model.minimizedGym?.restEnd, gym.restEnd)
        model.minimizedGym = nil
        GymLiveActivity.end(all: true)
    }

    @MainActor private final class Log { var lines: [String] = [] }

    /// The button's intent ends only once the lock screen has its update.
    func testTheButtonWaitsForTheLockScreen() async {
        let before = (GymActivityInbox.handler, GymActivityInbox.shown)
        let log = Log()
        GymActivityInbox.handler = { _ in log.lines.append("set") }
        GymActivityInbox.shown = { log.lines.append("shown") }
        await GymActivityInbox.run(.skip)
        XCTAssertEqual(log.lines, ["set", "shown"])
        GymActivityInbox.handler = before.0
        GymActivityInbox.shown = before.1
    }
}
