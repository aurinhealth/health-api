import XCTest
@testable import Aurin

/// The guided warm-up and stretching: sides, what counts as done, the films.
@MainActor
final class GuidedRunTests: XCTestCase {
    private func routine() -> GymStretching {
        GymStretching(minutes: 2, items: [.init(id: "leg_swings", name: "Leg swings", seconds: 10, sides: true),
                                          .init(id: "squat", name: "Bodyweight squat", seconds: 8, sides: false)])
    }
    private func pass(_ seconds: Int, _ run: GuidedRun) -> [String] { (0..<seconds).compactMap { _ in run.second().done } }

    func testLeftThenATurnThenRight() {
        let run = GuidedRun(routine())
        XCTAssertFalse(run.right)
        XCTAssertEqual(pass(5, run), [])
        XCTAssertTrue(run.switching)
        XCTAssertEqual(pass(5, run), [])
        XCTAssertTrue(run.turning)
        XCTAssertTrue(run.right)
        XCTAssertEqual(run.left, GuidedRun.turnSeconds)
        XCTAssertEqual(pass(5, run), [])
        XCTAssertFalse(run.turning)
        XCTAssertEqual(run.left, 10)
        XCTAssertEqual(pass(10, run), ["leg_swings"])
        XCTAssertEqual(run.hold?.item.id, "squat")
        XCTAssertEqual(pass(8, run), ["squat"])
        XCTAssertTrue(run.finished)
    }

    /// Skipped time never counts: one side only is not a movement done.
    func testASkippedSideIsNotDone() {
        let run = GuidedRun(routine())
        XCTAssertNil(run.skip().done)
        XCTAssertTrue(run.right)
        XCTAssertFalse(run.turning)
        XCTAssertEqual(pass(10, run), [])
        XCTAssertNil(run.skip().done)
        XCTAssertTrue(run.finished)
    }

    func testBackToTheLeftSideAndItCountsOnce() {
        let run = GuidedRun(routine())
        _ = pass(10, run)
        run.previous()
        XCTAssertFalse(run.turning)
        run.previous()
        XCTAssertFalse(run.right)
        XCTAssertEqual(pass(25, run), ["leg_swings"])
    }

    func testStartsAtTheFirstMovementLeft() {
        XCTAssertEqual(GuidedRun(routine(), skip: ["leg_swings"]).hold?.item.id, "squat")
    }

    /// Hidden on the second movement with the first one skipped: it comes back on the second,
    /// with its time (Grok 2026-12-25: it began again with the first).
    func testAHiddenRunGoesOnWhereItWas() {
        let run = GuidedRun(routine())
        _ = run.skip()
        _ = run.skip()
        _ = pass(3, run)
        XCTAssertEqual(run.hold?.item.id, "squat")
        var gym = MinimizedGym(resumed: GymDay(date: "2026-12-25", values: [], cancelled: nil), date: "2026-12-25")
        gym.guided = run
        XCTAssertTrue(gym.guided?.resumes(routine()) == true)
        XCTAssertEqual(gym.guided?.left, 5)
        // Other movements after Edit are a new run.
        XCTAssertFalse(run.resumes(GymStretching(minutes: 1, items: [.init(id: "squat", name: "Bodyweight squat", seconds: 8, sides: false)])))
        _ = pass(5, run)
        XCTAssertFalse(run.resumes(routine()))
    }

    /// Resume workout without the bar's copy: the open part comes back, only for its own running workout.
    func testTheOpenPartComesBack() {
        let run = GuidedRun(routine())
        _ = pass(3, run)
        let kept = LivePart(date: "2026-12-31", part: .warmup, guided: run, waiting: false)
        XCTAssertTrue(LivePart.back(kept, date: "2026-12-31", running: true)?.guided === run)
        XCTAssertNil(LivePart.back(kept, date: "2027-01-01", running: true))
        XCTAssertNil(LivePart.back(kept, date: "2026-12-31", running: false))
        XCTAssertNil(LivePart.back(nil, date: "2026-12-31", running: true))
    }

    /// Every film is in the app, whole, and its picture is the size it is placed by.
    func testFilms() throws {
        for film in MovementFilm.all {
            let pack = try XCTUnwrap(MovementPack(film: film.id), film.id)
            XCTAssertEqual(pack.count, film.count, film.id)
            let image = try XCTUnwrap(pack.image(film.count - 1), film.id)
            XCTAssertEqual(CGSize(width: image.width, height: image.height), film.size, film.id)
            for time in stride(from: -20_000.0, through: 60_000, by: 7) where film.breath == nil || time >= 0 {
                XCTAssertTrue((0..<film.count).contains(film.picture(at: time)), film.id)
            }
        }
        XCTAssertNil(MovementPack(Data("AMV1".utf8)))
    }

    /// A loop goes one picture at a time, a stretch eases in and then stays near its end.
    func testNoJumps() {
        let loop = MovementFilm.of("squat")!, stretch = MovementFilm.of("quad")!
        for i in 0..<600 {
            let a = loop.picture(at: Double(i) * 1000 / 60), b = loop.picture(at: Double(i + 1) * 1000 / 60)
            XCTAssertEqual((b - a + loop.count) % loop.count, 1)
            XCTAssertLessThanOrEqual(abs(stretch.picture(at: Double(i + 1) * 1000 / 60) - stretch.picture(at: Double(i) * 1000 / 60)), 1)
        }
        XCTAssertGreaterThanOrEqual(stretch.picture(at: 20_000), stretch.count - 1 - 5)
    }
}
