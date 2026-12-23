import XCTest
@testable import Aurin

/// The choices an older app kept for each exercise go on under the new names (1.1.2).
final class ExerciseRenamesTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "ExerciseRenamesTests"

    override func setUpWithError() throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
    }

    func testPoundsSidesAndNotSureMoveToTheNewNames() {
        defaults.set(["Low row", "Pivot leg press", "My own lift"], forKey: "liftUnitsPounds")
        defaults.set(["DB curl"], forKey: "sidesBoth")
        defaults.set(["Low row|2026-12-10", "Low row|2026-12-14"], forKey: "cableNotSure")
        defaults.set(["Low row|2026-12-10"], forKey: "watchCableAnswered")
        ExerciseName.moveKeptChoices(defaults)
        XCTAssertEqual(defaults.stringArray(forKey: "watchCableAnswered"), ["Seated Cable Row|2026-12-10"])
        XCTAssertEqual(defaults.stringArray(forKey: "liftUnitsPounds"), ["Seated Cable Row", "Leg Press", "My own lift"])
        XCTAssertEqual(defaults.stringArray(forKey: "sidesBoth"), ["Dumbbell Curl"])
        XCTAssertEqual(defaults.stringArray(forKey: "cableNotSure"), ["Seated Cable Row|2026-12-10", "Seated Cable Row|2026-12-14"])
    }

    func testTheBarMovesAndTheOnePickedUnderTheNewNameWins() {
        defaults.set(["Pivot leg press": "machine", "Low row": "none", "Seated Cable Row": "machine", "My own lift": "ez"], forKey: "plateBars")
        ExerciseName.moveKeptChoices(defaults)
        XCTAssertEqual(defaults.dictionary(forKey: "plateBars") as? [String: String],
                       ["Leg Press": "machine", "Seated Cable Row": "machine", "My own lift": "ez"])
    }

    func testTheNextStartChangesNothing() {
        defaults.set(["Low row", "Seated Cable Row"], forKey: "liftUnitsPounds")
        ExerciseName.moveKeptChoices(defaults)
        XCTAssertEqual(defaults.stringArray(forKey: "liftUnitsPounds"), ["Seated Cable Row"])
        ExerciseName.moveKeptChoices(defaults)
        XCTAssertEqual(defaults.stringArray(forKey: "liftUnitsPounds"), ["Seated Cable Row"])
        XCTAssertNil(defaults.object(forKey: "plateBars"))
    }

    func testTheStackAndPegsKeptForAGymMove() {
        defaults.set(["gym1|Low row|lb": [15.0, 2.5, 10, 2], "|Low row|kg": [5.0, 0, 5, 0]], forKey: "weightStacks")
        defaults.set(["gym1|Low row": true, "gym1|Seated Cable Row": false, "gym2|Low row": true], forKey: "machineUses")
        defaults.set(["Hack squat": 1], forKey: "platePegs")
        ExerciseName.moveKeptChoices(defaults)
        XCTAssertEqual(defaults.dictionary(forKey: "weightStacks") as? [String: [Double]],
                       ["gym1|Seated Cable Row|lb": [15, 2.5, 10, 2], "|Seated Cable Row|kg": [5, 0, 5, 0]])
        // The choice already made under the new name wins.
        XCTAssertEqual(defaults.dictionary(forKey: "machineUses") as? [String: Bool],
                       ["gym1|Seated Cable Row": false, "gym2|Seated Cable Row": true])
        XCTAssertEqual(defaults.dictionary(forKey: "platePegs") as? [String: Int], ["Hack Squat": 1])
    }

    func testADayKeptOnThePhoneOpensUnderTheNewNames() throws {
        let row = { (name: String) -> [JSONValue] in ["WORK", name, "1", "50", "10"].map { .string($0) } }
        let head = Array(repeating: [JSONValue.string("Low row"), .string("Low row")], count: GymDay.firstSetRow)
        let old = head + [row("Low row"), row("My own lift"), []]
        XCTAssertEqual(ExerciseName.current(rows: old), head + [row("Seated Cable Row"), row("My own lift"), []])
        let date = "2001-01-01"
        defer { GymDayCache.remove(date: date) }
        GymDayCache.save(GymDay(date: date, values: old, cancelled: nil), date: date)
        XCTAssertEqual(try XCTUnwrap(GymDayCache.load(date: date)).exercises.map(\.name), ["Seated Cable Row", "My own lift"])
    }

    func testANewNameIsNeverRenamedAgain() {
        for name in ["Leg Press", "Seated Cable Row", "Machine Crunch", "My own lift"] { XCTAssertEqual(ExerciseName.current(name), name) }
        XCTAssertEqual(ExerciseName.current("Abs bench crunch"), "Machine Crunch")
    }

    func testTheSavedHistoryIsFoundUnderTheNewName() {
        let session = GymHistory.Session(date: "2026-12-10", sets: [GymHistory.Lift(kg: 60, reps: 8, target: 8, rpe: nil)])
        let history = GymHistory(exercises: [.init(name: "Low row", sessions: [session]), .init(name: "My own lift", sessions: [session])]).renamed
        XCTAssertEqual(history.last("Seated Cable Row", before: "2026-12-22"), session)
        XCTAssertEqual(history.last("My own lift", before: "2026-12-22"), session)
    }
}
