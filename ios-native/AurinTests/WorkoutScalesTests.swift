import SwiftUI
import XCTest
@testable import Aurin

/// The effort bars, the strip under the route map and the length wheels.
final class WorkoutScalesTests: XCTestCase {
    func testAFingerOnTheBarsPicksTheStepUnderIt() {
        XCTAssertEqual(EffortSteps.step(at: 0, width: 300), 1)
        XCTAssertEqual(EffortSteps.step(at: 195, width: 300), 7)
        XCTAssertEqual(EffortSteps.step(at: 299, width: 300), 10)
        XCTAssertEqual(EffortSteps.step(at: -20, width: 300), 1)
        XCTAssertEqual(EffortSteps.step(at: 400, width: 300), 10)
    }

    func testNothingIsRatedUntilTheAthleteRates() {
        XCTAssertNil(EffortSteps.moved(nil, up: false))
        XCTAssertEqual(EffortSteps.moved(nil, up: true), 1)
        XCTAssertEqual(EffortSteps.moved(10, up: true), 10)
        XCTAssertEqual(EffortSteps.moved(1, up: false), 1)
    }

    func testASecondTapTakesTheRatingBack() {
        XCTAssertEqual(EffortSteps.tapped(nil, on: 7), 7)
        XCTAssertEqual(EffortSteps.tapped(6, on: 7), 7)
        XCTAssertNil(EffortSteps.tapped(7, on: 7))
    }

    func testTheCursorFindsTheNearestMinute() {
        XCTAssertNil(WorkoutCursor.nearest(5, in: []))
        XCTAssertEqual(WorkoutCursor.nearest(-5, in: [0, 10, 20]), 0)
        XCTAssertEqual(WorkoutCursor.nearest(14, in: [0, 10, 20]), 1)
        XCTAssertEqual(WorkoutCursor.nearest(16, in: [0, 10, 20]), 2)
        XCTAssertEqual(WorkoutCursor.nearest(99, in: [0, 10, 20]), 2)
    }

    /// The zone named beside the number is the zone of the number shown.
    func testTheZoneIsTheOneOfTheShownHeartRate() {
        let highs: [Double] = [135, 148, 157, 167, 181]
        XCTAssertEqual(ActivityRouteMap.zone(148, highs: highs), 1)
        XCTAssertEqual(ActivityRouteMap.zone(148.4, highs: highs), 1)
        XCTAssertEqual(ActivityRouteMap.zone(148.6, highs: highs), 2)
        XCTAssertNil(ActivityRouteMap.zone(148, highs: []))
    }

    /// The strip and the chart below read the same number at the same minute.
    func testTheStripsPointsKeepTheirMinute() {
        let samples = StreamChart.averaged((0..<480).map { (t: Double($0) * 10, v: Double($0)) })
        XCTAssertEqual(samples.count, 240)
        XCTAssertEqual(samples[1].minute, 20.0 / 60, accuracy: 0.001)
        XCTAssertEqual(samples[1].value, 2.5, accuracy: 0.001)
        XCTAssertTrue(StreamChart.averaged([]).isEmpty)
    }

    func testTheStripsColoursCoverEveryPointOnce() {
        XCTAssertEqual(RouteStripShape.runs([.red, .red, .blue, .red]), [0..<2, 2..<3, 3..<4])
        XCTAssertEqual(RouteStripShape.runs([]), [])
    }

    func testTheLengthWheels() {
        XCTAssertEqual(LengthWheel.total(minutes: 12, seconds: 0), 720)
        XCTAssertEqual(LengthWheel.total(minutes: 0, seconds: 0), 10)
        XCTAssertEqual(LengthWheel.secondChoices(minutes: 4, odd: 30), Array(stride(from: 0, to: 60, by: 5)))
        XCTAssertEqual(LengthWheel.secondChoices(minutes: 0, odd: 30).first, 10)
        // 4:42 from another app stays on the wheel.
        XCTAssertTrue(LengthWheel.secondChoices(minutes: 4, odd: 42).contains(42))
        XCTAssertEqual(LengthWheel.minuteChoices(270).last, 300)
        XCTAssertEqual(LengthWheel.minuteChoices(320 * 60).last, 320)
    }

    /// Log workout: without a heart rate the effort has to be chosen.
    func testLogWorkoutNeedsAHeartRateOrAnEffort() {
        XCTAssertTrue(ManualWorkoutSheet.needsEffort(avgHr: nil, rpe: nil))
        XCTAssertFalse(ManualWorkoutSheet.needsEffort(avgHr: nil, rpe: 3))
        XCTAssertFalse(ManualWorkoutSheet.needsEffort(avgHr: 128, rpe: nil))
    }
}
