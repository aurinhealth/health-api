import XCTest
@testable import Aurin

final class FormKeyframesTests: XCTestCase {
    func testEmptyRepsFallsBackToFiveEvenlySpacedFrames() {
        let picks = FormKeyframes.selectTimestamps(reps: [], duration: 20)
        XCTAssertEqual(picks.count, 5)
        XCTAssertEqual(picks.map(\.label), ["setup", "phase_1", "phase_2", "phase_3", "phase_4"])
        XCTAssertEqual(picks[0].time, 2.0, accuracy: 0.01)
        XCTAssertEqual(picks[4].time, 18.0, accuracy: 0.01)
    }

    func testEightRepsWithFaultPicksSetupEarlyAndFaultRep() {
        let reps = (0..<8).map { i in
            let s = 2.0 + Double(i) * 3.0
            return FormResultData.Rep(start: s, peak: s + 1.0, end: s + 2.2, ok: i != 6, value: i == 6 ? 40 : 10)
        }
        let picks = FormKeyframes.selectTimestamps(reps: reps, duration: 28)
        XCTAssertEqual(picks.count, 6)
        XCTAssertEqual(picks.map(\.label), ["setup", "early_start", "early_peak", "early_end", "late_start", "late_peak"])
        XCTAssertEqual(picks[0].time, 1.2, accuracy: 0.01)
        XCTAssertEqual(picks[4].time, 20.0, accuracy: 0.01)
        XCTAssertEqual(picks[5].time, 21.0, accuracy: 0.01)
    }

    func testTooShortVideoReturnsEmpty() {
        XCTAssertTrue(FormKeyframes.selectTimestamps(reps: [], duration: 0.1).isEmpty)
    }
}
