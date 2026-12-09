import CoreGraphics
import XCTest
@testable import Aurin

/// My form, gym moves: a drawn stick figure does triceps pushdowns from the side;
/// the maths must count the reps and flag the ones where the elbows drift forward.
final class FormMovementTests: XCTestCase {
    private let upperArm = 0.15, forearm = 0.13

    /// One pushdown rep: the elbow goes from 90° (top) to straight (bottom) and back,
    /// with the upper arm swung `forward` degrees ahead of the trunk at the top.
    private func pushdowns(_ forward: [Double], view: FormView = .side) -> [FormFrame] {
        var poses: [(bend: Double, swing: Double)] = Array(repeating: (90, forward.first ?? 0), count: 45)
        for f in forward {
            for k in 0..<30 {
                let x = 1 - Double(k) / 30
                poses.append((bend: 90 * x, swing: f * x))
            }
            for k in 0...30 {
                let x = Double(k) / 30
                poses.append((bend: 90 * x, swing: f * x))
            }
            poses += Array(repeating: (90, f), count: 20)
        }
        return poses.enumerated().map { i, pose in
            let hip = CGPoint(x: 0.5, y: 0.4), shoulder = CGPoint(x: 0.5, y: 0.7)
            let a = pose.swing * .pi / 180
            let elbow = CGPoint(x: shoulder.x + upperArm * sin(a), y: shoulder.y - upperArm * cos(a))
            // Forearm: hanging straight down at 0° bend, pointing forward at 90°.
            let b = (pose.bend) * .pi / 180 + a
            let wrist = CGPoint(x: elbow.x + forearm * sin(b), y: elbow.y - forearm * cos(b))
            let wide = view == .side ? 0.01 : 0.2
            let p: [FormJoint: CGPoint] = [
                .leftShoulder: shoulder, .rightShoulder: CGPoint(x: shoulder.x + wide, y: shoulder.y),
                .leftHip: hip, .rightHip: CGPoint(x: hip.x + wide, y: hip.y),
                .leftElbow: elbow, .leftWrist: wrist,
                .leftKnee: CGPoint(x: 0.6, y: 0.25), .leftAnkle: CGPoint(x: 0.5, y: 0.1),
            ]
            return FormFrame(time: Double(i) / 30, points: p)
        }
    }

    func testMoveFromName() {
        XCTAssertEqual(FormMove.of("Tricep Pushdown"), .pushdown)
        XCTAssertEqual(FormMove.of("Cable Overhead Tricep Extension"), .overheadExtension)
        XCTAssertEqual(FormMove.of("Cable Lateral Raise"), .lateralRaise)
        XCTAssertEqual(FormMove.of("Close-Grip Lat Pulldown"), .pulldown)
        XCTAssertEqual(FormMove.of("Seated Cable Row"), .row)
        XCTAssertEqual(FormMove.of("Face Pull"), .row)
        XCTAssertEqual(FormMove.of("Cable Crunch"), .crunch)
        XCTAssertEqual(FormMove.of("Dumbbell Bench Press"), .dumbbellPress)
        XCTAssertEqual(FormMove.of("Pendulum Squat"), .machineSquat)
        XCTAssertEqual(FormMove.of("Romanian Deadlift"), .hinge)
        XCTAssertEqual(FormMove.of("Machine Chest Press"), .countOnly)
        XCTAssertEqual(FormMove.of("One-arm DB row"), .countOnly)
        XCTAssertEqual(FormMove.of("DB incline curl"), .curl)
        XCTAssertEqual(FormMove.of("Hammer curl"), .curl)
        XCTAssertNil(FormMove.of("Seated leg curl"))
        XCTAssertNil(FormMove.of("DB wrist curl"))
        XCTAssertNil(FormMove.of("Back Squat"), "the free squat stays with FormAnalysis.squat")
        XCTAssertNil(FormMove.of("Plank"))
    }

    func testPushdownCountsRepsAndFlagsElbowsForward() {
        // Elbows at the sides for four reps, then drifting 40-45° forward (fatigue).
        let r = FormMovement.analyse(pushdowns([0, 0, 0, 0, 40, 45, 40, 45]), move: .pushdown)
        XCTAssertEqual(r.view, .side)
        XCTAssertFalse(r.countedOnly)
        XCTAssertEqual(r.reps.count, 8)
        XCTAssertEqual(r.reps.prefix(3).map(\.ok), [true, true, true])
        XCTAssertEqual(r.reps.suffix(3).map(\.ok), [false, false, false])
        XCTAssertGreaterThanOrEqual(r.reps[5].value ?? 0, 40)
    }

    func testTempo() {
        // Each rep: 1 s down, 1 s back up.
        let r = FormMovement.analyse(pushdowns(Array(repeating: 0, count: 6)), move: .pushdown)
        XCTAssertEqual(r.reps.count, 6)
        for rep in r.reps {
            XCTAssertEqual(rep.toWork, 1.0, accuracy: 0.25)
            XCTAssertEqual(rep.back, 1.0, accuracy: 0.25)
            XCTAssertEqual(rep.ok, true)
        }
    }

    func testPushdownFromTheFrontIsCountedOnly() {
        let r = FormMovement.analyse(pushdowns(Array(repeating: 0, count: 6), view: .front), move: .pushdown)
        XCTAssertTrue(r.countedOnly)
        XCTAssertEqual(r.reps.count, 6)
        XCTAssertTrue(r.reps.allSatisfy { $0.ok == nil })
    }

    func testWalkingAwayIsNotARep() {
        // Six reps, then one lone movement 8 s later (putting the handle back).
        var frames = pushdowns(Array(repeating: 0, count: 6))
        let tail = pushdowns([0]).dropFirst(45)
        let shift = frames.last!.time + 8
        frames += tail.map { FormFrame(time: $0.time + shift, points: $0.points) }
        XCTAssertEqual(FormMovement.analyse(frames, move: .pushdown).reps.count, 6)
    }

    func testPauseMidSetIsStillTheSet() {
        // Six reps, a 6 s breather holding the handle, four more (rest-pause).
        var frames = pushdowns(Array(repeating: 0, count: 6))
        let tail = pushdowns(Array(repeating: 0, count: 4)).dropFirst(45)
        let shift = frames.last!.time + 6
        frames += tail.map { FormFrame(time: $0.time + shift, points: $0.points) }
        XCTAssertEqual(FormMovement.analyse(frames, move: .pushdown).reps.count, 10)
    }

    func testSlowingDownAtTheEndIsStillTheSet() {
        // Eight reps 2.7 s apart, then three more 3.9, 5.1 and 6.3 s apart (near failure).
        var frames = pushdowns(Array(repeating: 0, count: 8))
        for extra in [1.2, 2.4, 3.6] {
            let rep = pushdowns([0]).dropFirst(45)
            let shift = frames.last!.time - 1.5 + extra
            frames += rep.map { FormFrame(time: $0.time + shift, points: $0.points) }
        }
        XCTAssertEqual(FormMovement.analyse(frames, move: .pushdown).reps.count, 11)
    }

    func testCurlFlagsTheRepWhereTheElbowComesForward() {
        // Six curls from the side; in the fourth the upper arm swings 70° forward instead of 25°.
        let swings: [Double] = [25, 25, 25, 70, 25, 25]
        var poses: [(bend: Double, swing: Double)] = Array(repeating: (0, 0), count: 45)
        for f in swings {
            for k in 0...30 { let x = Double(k) / 30; poses.append((140 * x, f * x)) }
            for k in 0...30 { let x = 1 - Double(k) / 30; poses.append((140 * x, f * x)) }
            poses += Array(repeating: (0, 0), count: 20)
        }
        let frames = poses.enumerated().map { i, pose -> FormFrame in
            let hip = CGPoint(x: 0.5, y: 0.4), shoulder = CGPoint(x: 0.5, y: 0.7)
            let a = pose.swing * .pi / 180, b = (pose.bend + pose.swing) * .pi / 180
            let elbow = CGPoint(x: shoulder.x + upperArm * sin(a), y: shoulder.y - upperArm * cos(a))
            let wrist = CGPoint(x: elbow.x + forearm * sin(b), y: elbow.y - forearm * cos(b))
            return FormFrame(time: Double(i) / 30, points: [
                .leftShoulder: shoulder, .rightShoulder: CGPoint(x: 0.51, y: 0.7),
                .leftHip: hip, .rightHip: CGPoint(x: 0.51, y: 0.4),
                .leftElbow: elbow, .leftWrist: wrist,
                .leftKnee: CGPoint(x: 0.6, y: 0.25), .leftAnkle: CGPoint(x: 0.5, y: 0.1),
            ])
        }
        let r = FormMovement.analyse(frames, move: .curl)
        XCTAssertEqual(r.reps.count, 6)
        XCTAssertEqual(r.reps.map(\.ok), [true, true, true, false, true, true])
    }

    func testMachineSquatJudgesDepthFromTheThighNotTheAnkle() {
        // Eight pendulum squats from the side, the sixth stops well above the others. The
        // platform hides the foot, so Vision's ankle jumps between two places every frame.
        let bottoms: [Double] = [0.3, 0.3, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3]
        var hips: [Double] = Array(repeating: 0.6, count: 45)
        for b in bottoms {
            for k in 0...30 { hips.append(0.6 - (0.6 - b) * Double(k) / 30) }
            hips += Array(repeating: b, count: 6)
            for k in 0...30 { hips.append(b + (0.6 - b) * Double(k) / 30) }
            hips += Array(repeating: 0.6, count: 20)
        }
        let frames = hips.enumerated().map { i, y in
            FormFrame(time: Double(i) / 30, points: [
                .leftShoulder: CGPoint(x: 0.45, y: y + 0.3), .rightShoulder: CGPoint(x: 0.46, y: y + 0.3),
                .leftHip: CGPoint(x: 0.5, y: y), .rightHip: CGPoint(x: 0.51, y: y),
                .leftKnee: CGPoint(x: 0.62, y: 0.35),
                .leftAnkle: i % 2 == 0 ? CGPoint(x: 0.6, y: 0.1) : CGPoint(x: 0.75, y: 0.3),
            ])
        }
        let r = FormMovement.analyse(frames, move: .machineSquat)
        XCTAssertEqual(r.view, .side)
        XCTAssertEqual(r.reps.count, 8)
        XCTAssertEqual(r.reps.map(\.ok), [true, true, true, true, true, false, true, true])
        XCTAssertTrue(r.reps.allSatisfy { $0.back > 0.5 })
    }

    func testOneRepGetsNoVerdictAndSaysTooFew() {
        // A set judged against itself: one rep found says nothing about the set.
        let r = FormMovement.analyse(pushdowns([40]), move: .pushdown)
        XCTAssertEqual(r.reps.count, 1)
        XCTAssertNil(r.reps[0].ok)
        let data = FormResultData.make(exercise: .move(.pushdown), frames: pushdowns([40]),
                                       video: URL(fileURLWithPath: "/tmp/x.mov"), aspect: 1)
        XCTAssertTrue(data.headline.format.hasPrefix("Našel jsem jen %d"))
        XCTAssertNil(data.cue)
    }

    func testSettingUpIsNotARep() {
        // One movement getting the handle into place, about 6 s before the set.
        var frames = pushdowns([0])
        let set = pushdowns(Array(repeating: 0, count: 6)).dropFirst(45)
        let shift = frames.last!.time + 3
        frames += set.map { FormFrame(time: $0.time + shift, points: $0.points) }
        let r = FormMovement.analyse(frames, move: .pushdown)
        XCTAssertEqual(r.reps.count, 6)
        XCTAssertGreaterThan(r.reps.first?.start ?? 0, shift)
    }

    func testPeaksAndProminence() {
        let y: [Double] = [0, 1, 0, 3, 0, 1, 0]
        let p = FormMovement.findPeaks(y, distance: 1)
        XCTAssertEqual(p.map(\.index), [1, 3, 5])
        XCTAssertEqual(p.map(\.prominence), [1, 3, 1])
        XCTAssertEqual(FormMovement.findPeaks(y, distance: 3).map(\.index), [3])
    }

    func testFillJoinsGaps() {
        XCTAssertEqual(FormMovement.fill([nil, 1, nil, 3, nil]), [1, 1, 2, 3, 3])
    }
}
