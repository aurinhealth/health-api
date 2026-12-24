import XCTest
@testable import Aurin

/// Shorten workout: what goes first, what always stays.
final class GymShortenTests: XCTestCase {
    private let muscles: [String: [String: Double]] = [
        "Back Squat": ["quads": 1, "glutes": 0.6], "Bench Press": ["chest": 1, "triceps": 0.5],
        "Barbell Row": ["back": 1, "biceps": 0.5], "Cable Fly": ["chest": 1], "Hammer Curl": ["biceps": 1], "Hip Thrust": ["glutes": 1]]

    private func plan(_ list: [(String, Int)]) -> GymDay {
        var day = GymDay(date: "2026-12-23", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-12-23")
        for (name, sets) in list {
            day.appendExercise(name, suggestion: GymSuggestion(warmups: [], work: (0..<sets).map { _ in GymSuggestion.Planned(kg: 40, reps: 8) }, line: ""))
        }
        return day
    }
    private func names(_ day: GymDay?) -> [String]? { day?.exercises.map(\.name) }

    func testIsolationGoesFirstAndTheOrderStays() {
        let day = plan([("Back Squat", 4), ("Cable Fly", 4), ("Bench Press", 4), ("Barbell Row", 4), ("Hammer Curl", 4)])
        // 60 minutes with 20 sets: 45 minutes hold 15.
        let short = day.shortened(to: 45, total: 60, other: 0, muscles: muscles)
        XCTAssertEqual(names(short), ["Back Squat", "Bench Press", "Barbell Row"])
        XCTAssertEqual(short?.exercises.map(\.workCount), [4, 4, 4])
        XCTAssertEqual(short?.plannedMinutes, 45)
    }

    func testTheMainLiftsStayWithFewerSets() {
        let day = plan([("Back Squat", 4), ("Bench Press", 4), ("Barbell Row", 4), ("Hip Thrust", 4), ("Hammer Curl", 4)])
        let short = day.shortened(to: 30, total: 60, other: 0, muscles: muscles)
        XCTAssertEqual(names(short), ["Back Squat", "Bench Press", "Barbell Row"])
        XCTAssertEqual(short.map { $0.exercises.reduce(0) { $0 + $1.workCount } }, 9)
    }

    /// The warm-up and stretching keep their time, only the lifting is cut.
    func testOtherPartsKeepTheirMinutes() {
        let day = plan([("Back Squat", 4), ("Bench Press", 4), ("Barbell Row", 4)])
        let short = day.shortened(to: 45, total: 60, other: 15, muscles: muscles)
        XCTAssertEqual(short?.plannedMinutes, 30)
        XCTAssertEqual(short.map { $0.exercises.reduce(0) { $0 + $1.workCount } }, 8)
        XCTAssertNil(day.shortened(to: 15, total: 60, other: 15, muscles: muscles))
    }

    func testASupersetStaysTogetherWithTheSameSets() {
        var day = plan([("Back Squat", 4), ("Bench Press", 4), ("Cable Fly", 4), ("Hammer Curl", 4)])
        day.makeSuperset(day.exercises.suffix(2).map(\.id))
        let short = day.shortened(to: 30, total: 60, other: 0, muscles: muscles)
        let pair = short?.exercises.filter { ExerciseOrder.letter($0.superset) != nil } ?? []
        XCTAssertEqual(pair.map(\.name), ["Cable Fly", "Hammer Curl"])
        XCTAssertEqual(Set(pair.map(\.workCount)).count, 1)
    }

    /// The set too many at the end comes off the smaller work, not off the squat.
    func testTheMainLiftsKeepTwoSets() {
        var day = plan([("Back Squat", 4), ("Bench Press", 4), ("Barbell Row", 4), ("Cable Fly", 3), ("Hammer Curl", 3)])
        day.makeSuperset(day.exercises.suffix(2).map(\.id))
        let short = day.shortened(to: 30, total: 60, other: 0, muscles: muscles)
        XCTAssertEqual(short?.exercises.map(\.workCount), [2, 2, 2, 1, 1])
    }

    func testAWorkoutStartedIsLeftAlone() {
        var day = plan([("Back Squat", 4), ("Bench Press", 4)])
        day.complete(row: day.exercises[0].sets[0].row, kg: "40", reps: "8", rpe: "")
        XCTAssertNil(day.shortened(to: 30, total: 60, other: 0, muscles: muscles))
    }
}
