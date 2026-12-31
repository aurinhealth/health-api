import XCTest
@testable import Aurin

/// The live cardio: its intervals and when it says to slow down or speed up.
final class GuidedCardioTests: XCTestCase {
    func testIntervals() {
        let ten = CardioIntervals(total: 600)
        XCTAssertEqual(ten.list.map(\.seconds), [120, 360, 120])
        XCTAssertEqual(ten.at(left: 600).index, 0)
        XCTAssertEqual(ten.at(left: 481).left, 1)
        XCTAssertEqual(ten.at(left: 480).index, 1)
        XCTAssertEqual(ten.at(left: 480).left, 360)
        XCTAssertEqual(ten.at(left: 120).index, 2)
        XCTAssertEqual(ten.at(left: 0).left, 0)
        XCTAssertEqual(CardioIntervals(total: 300).list.count, 1)
    }

    func testAdviceWaitsFifteenSecondsOnOneSide() {
        var advice = PaceAdvice()
        let start = Date(timeIntervalSince1970: 0)
        func beat(_ bpm: Double?, _ at: TimeInterval) -> Bool { advice.beat(bpm, from: 120, to: 140, at: start.addingTimeInterval(at)) }
        XCTAssertFalse(beat(150, 0))
        XCTAssertFalse(beat(150, 14))
        XCTAssertTrue(beat(150, 15))
        XCTAssertEqual(advice.shown, .over)
        // Back in the zone at once, and the count starts again.
        XCTAssertTrue(beat(130, 16))
        XCTAssertFalse(beat(110, 17))
        XCTAssertFalse(beat(130, 25))
        XCTAssertFalse(beat(110, 26))
        XCTAssertFalse(beat(110, 40))
        XCTAssertTrue(beat(110, 41))
        XCTAssertEqual(advice.shown, .under)
        // No heart rate: no advice.
        XCTAssertTrue(beat(nil, 42))
        XCTAssertEqual(advice.shown, .within)
    }

    /// The same zone on the iPhone and the watch; nothing without the zones or a target.
    func testTheZoneToHold() {
        let lows: [Double] = [95, 120, 140, 155, 170]
        XCTAssertEqual(CardioZone.range(2, lows: lows)?.low, 120)
        XCTAssertEqual(CardioZone.range(2, lows: lows)?.next, 140)
        // Zone 1 has no lower bound, the last one no upper.
        XCTAssertEqual(CardioZone.range(1, lows: [0, 120])?.low, 95)
        XCTAssertEqual(CardioZone.range(5, lows: lows)?.next, 251)
        XCTAssertNil(CardioZone.range(nil, lows: lows))
        XCTAssertNil(CardioZone.range(2, lows: []))
        XCTAssertNil(CardioZone.range(6, lows: lows))
    }

    /// A minute added to a short cardio does not turn it into intervals halfway.
    func testAnAddedMinuteMakesNoIntervals() {
        XCTAssertEqual(CardioIntervals(total: 480, planned: 420).list.count, 1)
        XCTAssertEqual(CardioIntervals(total: 660, planned: 600).list.map(\.seconds), [120, 420, 120])
    }

    /// Back in the workout after a pause, the cardio goes on, it does not start again.
    @MainActor func testThePartsClockSurvivesAPause() {
        func at(_ seconds: Double) -> Date { Date(timeIntervalSince1970: seconds) }
        let list = [("warmup", 0.0), ("cardioStart", 100), ("pause", 400), ("cardioStart", 520)].map { LiveWorkout.Segment(key: $0.0, start: at($0.1), kcal: 0) }
        let pauses = [DateInterval(start: at(20), end: at(30)), DateInterval(start: at(400), end: at(520))]
        let clock = LiveWorkout.partClock("cardioStart", segments: list, pauses: pauses)
        XCTAssertEqual(clock?.start, at(100))
        XCTAssertEqual(clock?.paused, 120)
        // Still paused: the pause is not over yet.
        XCTAssertEqual(LiveWorkout.partClock("cardioStart", segments: Array(list.prefix(3)), pauses: [])?.start, at(100))
        XCTAssertNil(LiveWorkout.partClock("warmup", segments: list, pauses: pauses))
    }
}
