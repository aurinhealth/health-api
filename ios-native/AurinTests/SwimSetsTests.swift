import XCTest
@testable import Aurin

/// A pool swim split into sets (b36): segments or rests, repeats grouped, last time compared.
final class SwimSetsTests: XCTestCase {
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    /// Lengths of 25 m at a steady speed, `seconds` each, from `start`.
    private func lengths(_ count: Int, from start: Double, seconds: Double) -> [DateInterval] {
        (0..<count).map { DateInterval(start: t0.addingTimeInterval(start + Double($0) * seconds), duration: seconds) }
    }

    /// 300 m, then 4 × 100 m with 20 s rest, then 100 m, without segment events.
    private func swim(repSeconds: Double = 30) -> [DateInterval] {
        var laps = lengths(12, from: 0, seconds: 33)          // 300 m, 396 s
        var at = 396.0 + 60
        for _ in 0..<4 { laps += lengths(4, from: at, seconds: repSeconds); at += 4 * repSeconds + 20 }
        laps += lengths(4, from: at + 40, seconds: 34)
        return laps
    }

    func testRestsSplitAndRepeatsGroup() throws {
        let sets = try XCTUnwrap(SwimSets.build(segments: [], laps: swim(), lapLength: 25))
        XCTAssertEqual(sets.shape, ["1x300", "4x100", "1x100"])
        XCTAssertEqual(sets.metres, 800)
        XCTAssertEqual(try XCTUnwrap(sets.groups[1].rest), 20, accuracy: 0.01)
        XCTAssertNil(sets.groups[0].rest)
        XCTAssertEqual(sets.groups[1].secondsPer100, 120, accuracy: 0.01)
        XCTAssertFalse(sets.hasStrokes)
    }

    func testSegmentsDecideTheSets() throws {
        let laps = lengths(8, from: 0, seconds: 30)
        let segments = [DateInterval(start: t0, duration: 120), DateInterval(start: t0.addingTimeInterval(120), duration: 120)]
        let sets = try XCTUnwrap(SwimSets.build(segments: segments, laps: laps, lapLength: 25))
        XCTAssertEqual(sets.reps.count, 2)
        XCTAssertEqual(sets.shape, ["2x100"])
    }

    func testStrokesPerLength() throws {
        let laps = lengths(4, from: 0, seconds: 30)
        let strokes = laps.map { (date: $0.start.addingTimeInterval(1), count: 12.0) }
        let sets = try XCTUnwrap(SwimSets.build(segments: [], laps: laps, lapLength: 25, strokes: strokes))
        XCTAssertEqual(try XCTUnwrap(sets.groups[0].strokesPerLength), 12, accuracy: 0.01)
    }

    func testComparisonMarksOnlyRealChanges() throws {
        let before = try XCTUnwrap(SwimSets.build(segments: [], laps: swim(repSeconds: 31), lapLength: 25))
        let now = try XCTUnwrap(SwimSets.build(segments: [], laps: swim(repSeconds: 30), lapLength: 25))
        let compared = now.compared(with: before, on: t0)
        XCTAssertEqual(compared.previousDate, t0)
        // 4 s per 100 m faster in the repeats, the rest the same.
        XCTAssertEqual(try XCTUnwrap(compared.groups[1].paceChange), -4, accuracy: 0.01)
        XCTAssertNil(compared.groups[0].paceChange)
        XCTAssertFalse(compared.groups[0].marked)
        XCTAssertTrue(compared.groups[1].marked)
    }

    func testOtherSetsAreNotCompared() throws {
        let now = try XCTUnwrap(SwimSets.build(segments: [], laps: swim(), lapLength: 25))
        let other = try XCTUnwrap(SwimSets.build(segments: [], laps: lengths(40, from: 0, seconds: 30), lapLength: 25))
        XCTAssertNil(now.compared(with: other, on: t0).previousDate)
    }
}

/// A planned pool swim's sets (b24): rows from the blocks, the drill and its how-to.
final class SwimPlanSetsTests: XCTestCase {
    func testRowsAndDrill() throws {
        let json = """
        [{"repeats":1,"steps":[{"durationSeconds":280,"meters":200,"paceSlow":142,"paceFast":138,"note":"warm-up, easy"}]},
         {"repeats":6,"steps":[{"durationSeconds":80,"meters":50,"drill":true,"how":{"name":"6-1-6","focus":"Body rotation","line":"One drill for rotation, then the main set to use it.","steps":["a","b","c"],"feel":"x","tip":"y"}},{"durationSeconds":20,"rest":true}]},
         {"repeats":4,"steps":[{"durationSeconds":132,"meters":100,"paceSlow":134,"paceFast":130},{"durationSeconds":20,"rest":true}]}]
        """
        let blocks = try JSONDecoder().decode([PlannedWorkout.Block].self, from: Data(json.utf8))
        let rows = SwimPlanSets.rows(blocks)
        XCTAssertEqual(rows.count, 3)
        XCTAssertTrue(rows[1].isDrill)
        XCTAssertNil(rows[1].pace)
        XCTAssertEqual(rows[1].repeats, 6)
        XCTAssertEqual(rows[1].rest, 20)
        XCTAssertEqual(rows[2].pace, 132)
        XCTAssertEqual(SwimPlanSets.drill(blocks)?.focus, "Body rotation")
        XCTAssertTrue(SwimPlanSets.fits(blocks))
    }

    /// An own swim the rows cannot say whole keeps the full list of steps.
    func testTwoSwimsInARepeatOrAPartByTimeDoNotFit() throws {
        func fits(_ json: String) throws -> Bool {
            SwimPlanSets.fits(try JSONDecoder().decode([PlannedWorkout.Block].self, from: Data(json.utf8)))
        }
        XCTAssertFalse(try fits(#"[{"repeats":4,"steps":[{"durationSeconds":45,"meters":50},{"durationSeconds":60,"meters":50},{"durationSeconds":20,"rest":true}]}]"#))
        XCTAssertFalse(try fits(#"[{"repeats":1,"steps":[{"durationSeconds":300}]},{"repeats":4,"steps":[{"durationSeconds":45,"meters":50}]}]"#))
        XCTAssertFalse(try fits("[]"))
    }
}
