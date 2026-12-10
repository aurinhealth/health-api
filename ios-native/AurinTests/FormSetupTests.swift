import CoreGraphics
import XCTest
@testable import Aurin

/// My form: which exercise is filmed, the camera's checks before recording and
/// the result's sentences.
final class FormSetupTests: XCTestCase {
    /// A person standing side-on: shoulders and hips almost on top of each other.
    private func sideOn(_ t: Double, arms: Bool = true) -> FormFrame {
        var p: [FormJoint: CGPoint] = [
            .leftShoulder: CGPoint(x: 0.50, y: 0.70), .rightShoulder: CGPoint(x: 0.51, y: 0.70),
            .leftHip: CGPoint(x: 0.50, y: 0.45), .rightHip: CGPoint(x: 0.51, y: 0.45),
            .leftKnee: CGPoint(x: 0.53, y: 0.25), .rightKnee: CGPoint(x: 0.54, y: 0.25),
            .leftAnkle: CGPoint(x: 0.50, y: 0.05), .rightAnkle: CGPoint(x: 0.51, y: 0.05),
        ]
        if arms { p[.leftElbow] = CGPoint(x: 0.50, y: 0.55); p[.leftWrist] = CGPoint(x: 0.56, y: 0.50) }
        return FormFrame(time: t, points: p)
    }

    /// The same person facing the camera: shoulders wide apart.
    private func faceOn(_ t: Double) -> FormFrame {
        FormFrame(time: t, points: [
            .leftShoulder: CGPoint(x: 0.60, y: 0.70), .rightShoulder: CGPoint(x: 0.40, y: 0.70),
            .leftHip: CGPoint(x: 0.56, y: 0.45), .rightHip: CGPoint(x: 0.44, y: 0.45),
            .leftElbow: CGPoint(x: 0.62, y: 0.55), .leftWrist: CGPoint(x: 0.62, y: 0.40),
        ])
    }

    private func second(_ make: (Double) -> FormFrame) -> [FormFrame] {
        (0..<15).map { make(Double($0) / 15) }
    }

    func testExerciseFromName() {
        XCTAssertEqual(FormExercise.of("Back Squat"), .squat)
        XCTAssertEqual(FormExercise.of("Front Squat"), .squat)
        XCTAssertEqual(FormExercise.of("Pendulum Squat"), .move(.machineSquat))
        XCTAssertEqual(FormExercise.of("Tricep Pushdown"), .move(.pushdown))
        XCTAssertNil(FormExercise.of("Bulgarian Split Squat"))
        XCTAssertNil(FormExercise.of("Dumbbell Cossack Squat"))
        XCTAssertNil(FormExercise.of("Side Plank Lateral Raise"))
        XCTAssertNil(FormExercise.of("Straight-Arm Lat Pulldown"))
        XCTAssertNil(FormExercise.of("Plank"))
        XCTAssertEqual(FormExercise.forAny("Pec Deck"), .move(.countOnly))
    }

    func testSquatRequiresStrictSideNotOblique() {
        let oblique = second { t in
            var f = sideOn(t)
            f.points[.rightShoulder] = CGPoint(x: 0.60, y: 0.70)
            return f
        }
        let c = FormSetupCheck.of(oblique, tilt: 0, exercise: .squat)
        XCTAssertEqual(c.side, false)
        XCTAssertFalse(c.allSet)
    }

    func testSquatRequiresStrictSideNotOblique() {
        let oblique = second { t in
            var f = sideOn(t)
            f.points[.rightShoulder] = CGPoint(x: 0.60, y: 0.70)
            return f
        }
        let c = FormSetupCheck.of(oblique, tilt: 0, exercise: .squat)
        XCTAssertEqual(c.side, false)
        XCTAssertFalse(c.allSet)
        // An upright video stretches x: the same points are a side view once scaled
        // back, exactly as the analysis sees them.
        let upright = FormSetupCheck.of(oblique, tilt: 0, exercise: .squat, aspect: 9.0 / 16)
        XCTAssertEqual(c.side, false)
        XCTAssertEqual(upright.side, true)
        XCTAssertEqual(FormAnalysis.view(FormAnalysis.scaled(oblique, 9.0 / 16)), .side)
    }

    func testAllSetFromTheSide() {
        let c = FormSetupCheck.of(second { sideOn($0) }, tilt: 2, exercise: .move(.pushdown))
        XCTAssertTrue(c.allSet)
        XCTAssertEqual(c.side, true)
        XCTAssertNil(c.fix)
    }

    func testTiltedPhoneComesFirst() {
        let c = FormSetupCheck.of(second { sideOn($0) }, tilt: 9, exercise: .move(.pushdown))
        XCTAssertFalse(c.allSet)
        XCTAssertFalse(c.level)
        XCTAssertEqual(c.fix, "Narovnej telefon, ať stojí rovně.")
    }

    func testHiddenElbowAsksForMoreRoom() {
        let c = FormSetupCheck.of(second { sideOn($0, arms: false) }, tilt: 0, exercise: .move(.pushdown))
        XCTAssertFalse(c.joints)
        XCTAssertEqual(c.fix, "Nevidím celý pohyb. Dej telefon o krok dál.")
    }

    func testPushdownFromTheFrontAsksForTheSide() {
        let c = FormSetupCheck.of(second(faceOn), tilt: 0, exercise: .move(.pushdown))
        XCTAssertEqual(c.side, false)
        XCTAssertEqual(c.fix, "Natoč telefon tak, ať tě vidí z boku.")
    }

    func testLateralRaiseTakesAnyView() {
        let c = FormSetupCheck.of(second(faceOn), tilt: 0, exercise: .move(.lateralRaise))
        XCTAssertNil(c.side)
        XCTAssertTrue(c.allSet)
    }

    func testNobodyInFrame() {
        let c = FormSetupCheck.of(second { FormFrame(time: $0, points: [:]) }, tilt: 0, exercise: .squat)
        XCTAssertEqual(c.fix, "Nevidím tě. Postav se tam, kde budeš cvičit.")
    }

    func testResultSentences() {
        func rep(_ ok: Bool?) -> FormResultData.Rep { FormResultData.Rep(start: 0, peak: 1, end: 2.5, ok: ok, value: 30) }
        let url = URL(fileURLWithPath: "/tmp/x.mov")
        let some = FormResultData(exercise: .move(.pushdown), video: url, reps: [rep(false), rep(true), rep(false)], countedOnly: false)
        XCTAssertEqual(some.headline.faults, 2)
        XCTAssertEqual(some.headline.total, 3)
        XCTAssertEqual(some.bestRep, 2)
        XCTAssertNotNil(some.cue)
        XCTAssertEqual(some.tempo?.toWork ?? 0, 1, accuracy: 0.01)
        XCTAssertEqual(some.tempo?.back ?? 0, 1.5, accuracy: 0.01)

        let fine = FormResultData(exercise: .move(.pushdown), video: url, reps: [rep(true), rep(true)], countedOnly: false)
        XCTAssertNil(fine.headline.faults)
        XCTAssertNil(fine.cue)

        let counted = FormResultData(exercise: .move(.countOnly), video: url, reps: [rep(nil)], countedOnly: true)
        XCTAssertEqual(counted.checked, "Zkontrolováno: počet opakování a tempo.")
        XCTAssertNil(counted.cue)
        // Why the reps are only counted: the exercise, the view, or too little to judge.
        XCTAssertEqual(counted.headline.format, "Napočítal jsem %d opakování. U tohoto cviku je jen počítám.")
        let front = FormResultData(exercise: .move(.pushdown), video: url, reps: [rep(nil)], countedOnly: true, faceOn: true)
        XCTAssertEqual(front.headline.format, "Napočítal jsem %d opakování. Z tohoto pohledu je jen počítám, techniku uvidím z boku.")
        let short = FormResultData(exercise: .move(.curl), video: url, reps: [rep(nil), rep(nil)], countedOnly: false)
        XCTAssertEqual(short.headline.format, "Napočítal jsem %d opakování. Na posouzení techniky to nestačilo.")
        // A lateral raise from the front promises only what it can see.
        let raise = FormResultData(exercise: .move(.lateralRaise), video: url, reps: [rep(false), rep(true)], countedOnly: false, faceOn: true)
        XCTAssertEqual(raise.checked, "Zkontrolováno: výška paže a tempo.")
        XCTAssertEqual(raise.headline.format, "Paže nedojde do výšky ramen v %d z %d opakování.")
    }
}
