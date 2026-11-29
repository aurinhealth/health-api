import CoreGraphics
import XCTest
@testable import Aurin

/// My form: a drawn stick figure squats; the maths must find its reps, depth
/// and which side the video is from.
final class FormAnalysisTests: XCTestCase {
    private let shin = 0.2, thigh = 0.2, torso = 0.25

    /// Side view: thigh angle from vertical goes 0 -> peak -> 0 in each rep, 30 frames a second.
    private func sideSquats(_ peaks: [Double], down: Double = 1.5, up: Double = 1.0) -> [FormFrame] {
        var angles = Array(repeating: 0.0, count: 20)
        for peak in peaks { angles += squat(peak, down: down, up: up) + Array(repeating: 0, count: 20) }
        return sideFrames(angles)
    }

    /// Thigh angles of one rep, holding `hold` seconds at the bottom.
    private func squat(_ peak: Double, down: Double = 1.5, up: Double = 1.0, hold: Double = 0) -> [Double] {
        (0..<Int(down * 30)).map { peak * Double($0) / (down * 30) }
            + Array(repeating: peak, count: Int(hold * 30))
            + (0...Int(up * 30)).map { peak * (1 - Double($0) / (up * 30)) }
    }

    private func sideFrames(_ angles: [Double]) -> [FormFrame] {
        angles.enumerated().map { i, thighDeg in
            let t = Double(i) / 30
            let tr = thighDeg * .pi / 180, s = tr * 0.4, r = tr * 0.45
            let ankle = CGPoint(x: 0.5, y: 0.1)
            let knee = CGPoint(x: ankle.x + shin * sin(s), y: ankle.y + shin * cos(s))
            let hip = CGPoint(x: knee.x - thigh * sin(tr), y: knee.y + thigh * cos(tr))
            let shoulder = CGPoint(x: hip.x + torso * sin(r), y: hip.y + torso * cos(r))
            // The far side sits a little behind and Vision misses it half the time.
            var p: [FormJoint: CGPoint] = [.leftAnkle: ankle, .leftKnee: knee, .leftHip: hip, .leftShoulder: shoulder]
            if i % 2 == 0 {
                p[.rightShoulder] = CGPoint(x: shoulder.x + 0.01, y: shoulder.y)
                p[.rightHip] = CGPoint(x: hip.x + 0.01, y: hip.y)
            }
            return FormFrame(time: t, points: p)
        }
    }

    /// Front or back view, one rep; knees move `kneeIn` towards the middle at the bottom.
    private func faceOnSquat(front: Bool, kneeIn: CGFloat) -> [FormFrame] {
        var frames: [FormFrame] = []
        let steps: [Double] = (0..<20).map { _ in 0.0 } + (0..<45).map { Double($0) / 45 } + (0...30).map { 1 - Double($0) / 30 } + (0..<20).map { _ in 0.0 }
        for (i, step) in steps.enumerated() {
            let depth = CGFloat(step)
            let sign: CGFloat = front ? 1 : -1  // front: the person's left is on the image's right
            let hipY: CGFloat = 0.5 - 0.2 * depth, kneeY: CGFloat = 0.3, ankleY: CGFloat = 0.1
            func side(_ s: CGFloat) -> (CGPoint, CGPoint, CGPoint, CGPoint) {
                let x = 0.5 + s * 0.1
                return (CGPoint(x: x, y: hipY + 0.3),
                        CGPoint(x: x, y: hipY),
                        CGPoint(x: x - s * kneeIn * depth, y: kneeY),
                        CGPoint(x: x, y: ankleY))
            }
            let l = side(sign), r = side(-sign)
            frames.append(FormFrame(time: Double(i) / 30, points: [
                .leftShoulder: l.0, .leftHip: l.1, .leftKnee: l.2, .leftAnkle: l.3,
                .rightShoulder: r.0, .rightHip: r.1, .rightKnee: r.2, .rightAnkle: r.3,
            ]))
        }
        return frames
    }

    func testSideViewCountsRepsAndBandsTheDepth() {
        let result = FormAnalysis.squat(sideSquats([80, 90, 115]))
        XCTAssertEqual(result.view, .side)
        XCTAssertEqual(result.reps.map(\.depth), [.above, .parallel, .deep])
    }

    func testTempoAndAnglesAreRounded() {
        let rep = FormAnalysis.squat(sideSquats([100], down: 2, up: 1)).reps.first
        XCTAssertNotNil(rep)
        XCTAssertEqual(rep?.down ?? 0, 2, accuracy: 0.5)
        XCTAssertEqual(rep?.up ?? 0, 1, accuracy: 0.5)
        XCTAssertEqual((rep?.kneeAngle ?? 1) % 5, 0)
        XCTAssertNotNil(rep?.trunkMinusShin)
        XCTAssertNil(rep?.leftKnee)
    }

    func testAShallowBobIsNotARep() {
        XCTAssertEqual(FormAnalysis.squat(sideSquats([20])).reps.count, 0)
    }

    func testFrontAndBackAreToldApart() {
        XCTAssertEqual(FormAnalysis.view(faceOnSquat(front: true, kneeIn: 0)), .front)
        XCTAssertEqual(FormAnalysis.view(faceOnSquat(front: false, kneeIn: 0)), .back)
    }

    func testFrontViewTracksTheKneesNotTheDepth() {
        let straight = FormAnalysis.squat(faceOnSquat(front: true, kneeIn: 0)).reps.first
        XCTAssertEqual(straight?.leftKnee, .inLine)
        XCTAssertEqual(straight?.rightKnee, .inLine)
        XCTAssertNil(straight?.depth)
        let caving = FormAnalysis.squat(faceOnSquat(front: false, kneeIn: 0.08)).reps.first
        XCTAssertEqual(caving?.leftKnee, .inward)
        XCTAssertEqual(caving?.rightKnee, .inward)
    }

    func testSetupMovesLongBeforeTheSetAreLeftOut() {
        // One squat while setting up, a long pause, then the set of three.
        let setup = sideSquats([100])
        let end = setup.last!.time
        let pause = (1...180).map { FormFrame(time: end + Double($0) / 30, points: setup[0].points) }
        let set = sideSquats([100, 100, 100]).map { FormFrame(time: $0.time + end + 6 + 1.0 / 30, points: $0.points) }
        let frames = setup + pause + set
        XCTAssertEqual(FormAnalysis.squat(frames).reps.count, 3)
    }

    func testWalkingTowardsThePhoneStillCountsEachRep() {
        // The person grows in the picture as they come closer: the standing hip rises rep by rep.
        let frames = sideSquats([100, 100, 100, 100]).map { f in
            FormFrame(time: f.time, points: f.points.mapValues { CGPoint(x: $0.x, y: $0.y + 0.01 * f.time) })
        }
        XCTAssertEqual(FormAnalysis.squat(frames).reps.count, 4)
    }

    func testAPortraitVideoIsMeasuredInRealProportions() {
        // A portrait video squeezes x: Vision's x of 0...1 spans only 9/16 of the height.
        let squeezed = sideSquats([100]).map { f in
            FormFrame(time: f.time, points: f.points.mapValues { CGPoint(x: 0.5 + ($0.x - 0.5) * 16 / 9, y: $0.y) })
        }
        let plain = FormAnalysis.squat(sideSquats([100])).reps.first?.kneeAngle
        XCTAssertNotNil(plain)
        XCTAssertEqual(FormAnalysis.squat(squeezed, aspect: 9.0 / 16).reps.first?.kneeAngle, plain)
    }

    func testAnObliqueVideoGivesNoNumbers() {
        var frames = sideSquats([100])
        for i in frames.indices {
            frames[i].points[.rightShoulder] = frames[i].points[.leftShoulder].map { CGPoint(x: $0.x + 0.1, y: $0.y) }
        }
        let result = FormAnalysis.squat(frames)
        XCTAssertEqual(result.view, .oblique)
        XCTAssertTrue(result.reps.isEmpty)
    }

    func testAPauseAtTheBottomLongerThanTheWindowIsStillOneRep() {
        // Four seconds still at the bottom of each rep: the bottom alone fills the look-around window.
        let still = Array(repeating: 0.0, count: 20)
        var angles = still
        for _ in 0..<3 { angles += squat(100, hold: 4) + still }
        XCTAssertEqual(FormAnalysis.squat(sideFrames(angles)).reps.count, 3)
    }

    func testGettingIntoAndOutOfAMachineIsNotARep() {
        // Starts sitting on the machine's stop, stands up, four reps, then sits back on the stop to rack it.
        let still = Array(repeating: 0.0, count: 20)
        var angles = Array(repeating: 100.0, count: 100) + squat(100, down: 0.1, up: 1).suffix(31) + still
        for _ in 0..<4 { angles += squat(100) + still }
        angles += squat(100, hold: 1.5) + still
        XCTAssertEqual(FormAnalysis.squat(sideFrames(angles)).reps.count, 4)
    }

    func testWalkingToThePhoneFaceOnDoesNotChangeTheView() {
        // Two seconds standing face on (shoulders wide apart), then a set filmed from the side.
        let walk = (0..<60).map { i in
            FormFrame(time: Double(i) / 30, points: [
                .leftShoulder: CGPoint(x: 0.6, y: 0.75), .rightShoulder: CGPoint(x: 0.4, y: 0.75),
                .leftHip: CGPoint(x: 0.55, y: 0.5), .rightHip: CGPoint(x: 0.45, y: 0.5),
            ])
        }
        let set = sideSquats([100, 100, 100]).map { FormFrame(time: $0.time + 2, points: $0.points) }
        let result = FormAnalysis.squat(walk + set)
        XCTAssertEqual(result.view, .side)
        XCTAssertEqual(result.reps.count, 3)
    }
}
