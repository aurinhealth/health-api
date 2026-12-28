import XCTest
@testable import Aurin

/// "Jak to šlo?" and Zapsat trénink: an effort nobody chose is never sent, and
/// a saved rating shows only at its own session.
@MainActor
final class WorkoutEffortTests: XCTestCase {
    private let api = APIClient(baseURL: URL(string: "https://stub.test")!, protocols: [ScriptedServer.self])
    private let date = "2026-11-02"

    override func setUp() async throws { ScriptedServer.reset() }
    override func tearDown() async throws { ScriptedServer.reset() }

    // MARK: What is sent

    func testANoteAloneIsSentWithoutAnEffort() async throws {
        ScriptedServer.script = [.status(200), .status(200)]
        _ = try await api.coachReflection(date: date, sessionId: "gym:2026-11-02", rpe: nil, notes: "heavy legs")
        _ = try await api.workoutFeedback(workoutId: "ride-1", scheduledDate: date, rpe: nil, notes: "heavy legs")
        XCTAssertEqual(ScriptedServer.bodies.count, 2)
        for body in ScriptedServer.bodies {
            XCTAssertNil(body["rpe"])
            XCTAssertEqual(body["notes"] as? String, "heavy legs")
        }
        XCTAssertEqual(ScriptedServer.bodies.first?["sessionId"] as? String, "gym:2026-11-02")
    }

    func testAChosenEffortIsSent() async throws {
        ScriptedServer.script = [.status(200), .status(200)]
        _ = try await api.coachReflection(date: date, sessionId: "a1", rpe: 1, notes: "")
        _ = try await api.workoutFeedback(workoutId: "ride-1", scheduledDate: date, rpe: 8, notes: "")
        XCTAssertEqual(ScriptedServer.bodies.compactMap { $0["rpe"] as? Double }, [1, 8])
    }

    func testNoEffortHasItsOwnWords() {
        XCTAssertEqual(FeedbackSheet.effortText(nil), L10n.tr("Bez hodnocení"))
        XCTAssertEqual(FeedbackSheet.effortText(6), FeedbackSheet.effortWord(6))
    }

    // MARK: Whose rating it is

    private func session(_ id: String, sport: String, plannedId: String? = nil) -> WeekSession {
        WeekSession(id: id, kind: "activity", status: "done", date: date, time: nil, title: id, sport: sport,
                    minutes: 60, tss: nil, activityId: id, eventId: nil, plannedId: plannedId)
    }

    private func notes(_ list: [(id: Int, workoutId: String?)]) throws -> [CoachReflection] {
        let json = list.map { ["id": $0.id, "date": date, "workoutId": $0.workoutId.map { $0 as Any } ?? NSNull(), "rpe": $0.id, "text": "note"] as [String: Any] }
        return try JSONDecoder().decode([CoachReflection].self, from: JSONSerialization.data(withJSONObject: json))
    }

    private func day(_ sessions: [(id: String, sport: String)]) throws -> CalendarDay {
        let list = sessions.map { ["id": $0.id, "sport": $0.sport, "status": "done", "title": $0.id, "date": date] }
        let json: [String: Any] = ["date": date, "primary": "ride", "count": list.count, "minutes": 60, "kcal": 0, "planned": 0, "activities": list]
        return try JSONDecoder().decode(CalendarDay.self, from: JSONSerialization.data(withJSONObject: json))
    }

    func testEachOfTwoSessionsShowsItsOwnNote() throws {
        let ride = session("ride", sport: "ride"), gym = session("gym", sport: "strength")
        let both = try day([("ride", "ride"), ("gym", "strength")])
        let saved = try notes([(3, "session:gym"), (2, "ride"), (1, nil)])
        XCTAssertEqual(CoachReflection.own(for: gym, workoutId: nil, day: both, in: saved)?.rpe, 3)
        // Rated through the coach: kept under the activity.
        XCTAssertEqual(CoachReflection.own(for: ride, workoutId: nil, day: both, in: saved)?.rpe, 2)
        XCTAssertNil(CoachReflection.own(for: session("run", sport: "run"), workoutId: nil, day: both, in: saved))
        XCTAssertNil(CoachReflection.own(for: session("run", sport: "run"), workoutId: "run-library", day: both, in: saved))
    }

    func testAnOlderNoteShowsOnlyWhenItCanBelongToNoOtherSession() throws {
        let gym = session("gym", sport: "strength"), saved = try notes([(7, nil)])
        XCTAssertEqual(CoachReflection.own(for: gym, workoutId: nil, day: try day([("gym", "strength"), ("dog", "walk")]), in: saved)?.rpe, 7)
        XCTAssertNil(CoachReflection.own(for: gym, workoutId: nil, day: try day([("gym", "strength"), ("ride", "ride")]), in: saved))
        XCTAssertNil(CoachReflection.own(for: gym, workoutId: nil, day: nil, in: saved))
    }

    func testANoteFromThePlanStaysWithTheSessionThatFulfilsIt() throws {
        let done = session("a1", sport: "ride", plannedId: "planned:78")
        XCTAssertEqual(CoachReflection.own(for: done, workoutId: nil, day: nil, in: try notes([(4, "session:planned:78")]))?.rpe, 4)
    }

    private func links() throws -> [ScheduledWorkout] {
        let json = #"[{"workout_id":"ride-1","sport":"ride","scheduled_date":"2026-11-02","intervals_event_id":"77","feedback_rpe":9},{"workout_id":"ride-2","sport":"ride","scheduled_date":"2026-11-02","intervals_event_id":"78"}]"#
        return try JSONDecoder().decode([ScheduledWorkout].self, from: Data(json.utf8))
    }

    func testTheLibraryWorkoutOfAnotherSportIsNotTheSessions() throws {
        XCTAssertNil(ScheduledWorkout.link(for: session("gym", sport: "strength"), day: nil, in: [try links()[0]]))
    }

    func testThePlanItFulfilsDecidesBetweenTwoRides() throws {
        let both = try day([("morning", "ride"), ("evening", "ride")])
        XCTAssertEqual(ScheduledWorkout.link(for: session("evening", sport: "ride", plannedId: "planned:78"), day: both, in: try links())?.workoutId, "ride-2")
        // A ride outside the plan never takes the planned one's rating.
        XCTAssertNil(ScheduledWorkout.link(for: session("morning", sport: "ride"), day: both, in: try links()))
        // The day's only ride is the planned one, also when the pairing missed it.
        let one = try day([("morning", "ride"), ("gym", "strength")])
        XCTAssertEqual(ScheduledWorkout.link(for: session("morning", sport: "ride"), day: one, in: [try links()[0]])?.workoutId, "ride-1")
    }
}
