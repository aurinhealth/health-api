import XCTest
@testable import Aurin

/// Training's workout card (redesign T, card A): warm-up, the main part named by
/// the zone its work spends the most time in, with its target, cool-down; a swim's metres.
@MainActor
final class WorkoutCardPartsTests: XCTestCase {
    override func tearDown() {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        super.tearDown()
    }

    private func blocks(_ json: String) throws -> [PlannedWorkout.Block] {
        try JSONDecoder().decode([PlannedWorkout.Block].self, from: Data(json.utf8))
    }

    func testRideThresholdIntervals() throws {
        let b = try blocks("""
        [{"steps":[{"durationSeconds":600,"percentLow":50,"percentHigh":60,"intensity":"warmup"}]},
         {"repeats":3,"steps":[{"durationSeconds":480,"percentLow":95,"percentHigh":100,"wattsLow":238,"wattsHigh":250,"intensity":"interval"},
                               {"durationSeconds":240,"percentLow":50,"percentHigh":55,"intensity":"recovery"}]},
         {"steps":[{"durationSeconds":600,"percentLow":45,"percentHigh":55,"intensity":"cooldown"}]}]
        """)
        L10n.setLanguage("en")
        let parts = WorkoutCardParts.endurance(b, sport: "ride")
        XCTAssertEqual(parts.map(\.name), ["Warm-up", "Threshold", "Cool-down"])
        XCTAssertEqual(parts.map(\.minutes), [10, 36, 10])
        XCTAssertEqual(parts[1].target, "3×\u{00A0}8\u{00A0}min 238–250 W")
        XCTAssertNil(parts[0].target)
        XCTAssertEqual(WorkoutCardParts.workMinutes(b, sport: "ride"), 24)
    }

    /// Petr 2026-12-08: a pre-race activation with three 10 s sprints read
    /// "Anaerobic 30 min 338 W". The 1 min openers are most of its work.
    func testActivationNamedByMostWorkNotTheSprints() throws {
        let b = try blocks("""
        [{"steps":[{"durationSeconds":1200,"percentLow":60,"percentHigh":70,"wattsLow":161,"intensity":"warmup"}]},
         {"repeats":3,"steps":[{"durationSeconds":60,"percentLow":117,"percentHigh":117,"wattsLow":281,"intensity":"interval"},
                               {"durationSeconds":180,"percentLow":56,"percentHigh":56,"wattsLow":135,"intensity":"recovery"}]},
         {"repeats":3,"steps":[{"durationSeconds":10,"percentLow":141,"percentHigh":141,"wattsLow":338,"intensity":"interval"},
                               {"durationSeconds":50,"percentLow":56,"percentHigh":56,"wattsLow":135,"intensity":"recovery"}]},
         {"steps":[{"durationSeconds":900,"percentLow":67,"percentHigh":67,"wattsLow":161,"intensity":"steady"}]},
         {"steps":[{"durationSeconds":600,"percentLow":54,"percentHigh":54,"wattsLow":130,"intensity":"cooldown"}]}]
        """)
        L10n.setLanguage("en")
        let parts = WorkoutCardParts.endurance(b, sport: "ride")
        XCTAssertEqual(parts.map(\.name), ["Warm-up", "VO2max", "Cool-down"])
        XCTAssertEqual(parts.map(\.minutes), [20, 30, 10])
        XCTAssertEqual(parts[1].target, "3×\u{00A0}1\u{00A0}min 281 W")
    }

    /// An easy ride without work: its main zone and the plain target.
    func testEasyRideKeepsPlainTarget() throws {
        let b = try blocks("""
        [{"steps":[{"durationSeconds":3600,"percentLow":65,"percentHigh":70,"wattsLow":160,"wattsHigh":170,"intensity":"steady"}]}]
        """)
        L10n.setLanguage("en")
        let parts = WorkoutCardParts.endurance(b, sport: "ride")
        XCTAssertEqual(parts.map(\.name), ["Endurance"])
        XCTAssertEqual(parts[0].target, "160–170 W")
    }

    /// A ladder in one zone keeps the plain target, never "3× 4 min" at the top watts.
    func testLadderKeepsPlainTarget() throws {
        let b = try blocks("""
        [{"steps":[{"durationSeconds":240,"percentLow":95,"percentHigh":95,"wattsLow":228,"intensity":"interval"},{"durationSeconds":120,"rest":true},
                   {"durationSeconds":240,"percentLow":100,"percentHigh":100,"wattsLow":240,"intensity":"interval"},{"durationSeconds":120,"rest":true},
                   {"durationSeconds":240,"percentLow":104,"percentHigh":104,"wattsLow":250,"intensity":"interval"}]}]
        """)
        L10n.setLanguage("en")
        let parts = WorkoutCardParts.endurance(b, sport: "ride")
        XCTAssertEqual(parts.map(\.name), ["Threshold"])
        XCTAssertEqual(parts[0].target, "250 W")
    }

    func testShortRepLengths() {
        XCTAssertEqual(WorkoutCardParts.length(10), "10\u{00A0}s")
        XCTAssertEqual(WorkoutCardParts.length(90), "1\u{00A0}min\u{00A0}30\u{00A0}s")
    }

    func testSwimMetres() throws {
        let b = try blocks("""
        [{"repeats":4,"steps":[{"meters":100,"paceFast":100,"paceSlow":105,"intensity":"interval"},{"durationSeconds":20,"rest":true}]}]
        """)
        XCTAssertEqual(WorkoutCardParts.meters(b), 400)
        XCTAssertEqual(WorkoutCardParts.target(b[0].steps![0], sport: "swim"), "1:40–1:45 /100 m")
    }

    func testEmptyStepsGiveNoParts() {
        XCTAssertTrue(WorkoutCardParts.endurance([], sport: "run").isEmpty)
    }
}
