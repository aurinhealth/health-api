import XCTest
@testable import Aurin

/// The heart rate in Training mode only while something measures it: the
/// watch taken off keeps sending its last beat, which must not look live.
final class LiveHeartRateTests: XCTestCase {
    func testOnlyANewerBeatCounts() {
        let t = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertTrue(LiveWorkout.isNew(t, after: nil))
        XCTAssertTrue(LiveWorkout.isNew(nil, after: t))
        XCTAssertTrue(LiveWorkout.isNew(t.addingTimeInterval(5), after: t))
        XCTAssertFalse(LiveWorkout.isNew(t, after: t))
        XCTAssertFalse(LiveWorkout.isNew(t.addingTimeInterval(-5), after: t))
    }

    func testABeatOlderThanAMinuteIsStale() {
        let now = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertFalse(LiveWorkout.isStale(nil, now: now))
        XCTAssertFalse(LiveWorkout.isStale(now.addingTimeInterval(-60), now: now))
        XCTAssertTrue(LiveWorkout.isStale(now.addingTimeInterval(-61), now: now))
    }

    func testTheLastBeatStaysFiveMinutesThroughAirPodsGaps() {
        let now = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertFalse(LiveWorkout.isGone(nil, now: now))
        XCTAssertFalse(LiveWorkout.isGone(now.addingTimeInterval(-90), now: now))
        XCTAssertFalse(LiveWorkout.isGone(now.addingTimeInterval(-300), now: now))
        XCTAssertTrue(LiveWorkout.isGone(now.addingTimeInterval(-301), now: now))
    }

    func testTheWatchReadingCarriesItsBeatTimeAndOldOnesStillDecode() throws {
        let at = Date(timeIntervalSince1970: 1_000_000)
        let live = WatchGym.Live(start: at, heartRate: 146, calories: 248, heartAt: at)
        XCTAssertEqual(WatchGym.Live.decode(try XCTUnwrap(live.encoded()))?.heartAt, at)
        let old = try JSONEncoder().encode(["start": 0, "heartRate": 146, "calories": 248])
        XCTAssertNil(try XCTUnwrap(WatchGym.Live.decode(old)).heartAt)
    }
}
