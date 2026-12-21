import XCTest
@testable import Aurin

/// Single and double pulley (GymCable, mockup v5): 65 kg on 2:1 is 32,5 kg on
/// 1:1, down to the stack's step, never 0, and back to the weight done last
/// time on that cable when the conversion lands up to one step below it.
final class GymCableTests: XCTestCase {
    func testConvertsDownToTheStep() {
        XCTAssertEqual(GymCable.convert(65, from: 2, to: 1, step: 2.5), 32.5)
        XCTAssertEqual(GymCable.convert(67.5, from: 2, to: 1, step: 2.5), 32.5)
        XCTAssertEqual(GymCable.convert(32.5, from: 1, to: 2, step: 2.5), 65)
        XCTAssertEqual(GymCable.convert(40, from: 1, to: 1, step: 2.5), 40)
    }

    func testNeverBelowOneStep() {
        XCTAssertEqual(GymCable.convert(2.5, from: 2, to: 1, step: 2.5), 2.5)
    }

    func testBackToTheLastWeightOnThatCable() {
        // 67,5 on 2:1 → 32,5 on 1:1 → back on 2:1 it is 67,5 again, not 65.
        XCTAssertEqual(GymCable.convert(32.5, from: 1, to: 2, step: 2.5, lastOnSame: 67.5), 67.5)
        // More than one step below: the conversion stays.
        XCTAssertEqual(GymCable.convert(30, from: 1, to: 2, step: 2.5, lastOnSame: 67.5), 60)
        // Never up past the conversion from a lighter last time.
        XCTAssertEqual(GymCable.convert(32.5, from: 1, to: 2, step: 2.5, lastOnSame: 62.5), 65)
    }

    func testFirstTimeOnARatioHoldsLastTime() {
        let lift = GymHistory.Lift(kg: 65, reps: 12, target: 10, rpe: 7, ratio: 2)
        let entry = GymHistory.Exercise(name: "Cable crunch", sessions: [.init(date: "2026-11-20", sets: [lift, lift])])
        // The plan stepped up to 67,5 on 2:1; the first time on 1:1 it is 65 / 2.
        XCTAssertEqual(GymCable.plan(67.5, from: 2, to: 1, history: entry, step: 2.5, work: true), 32.5)
        XCTAssertEqual(GymCable.plan(70, from: 2, to: 1, history: entry, step: 2.5, work: true), 32.5)
    }

    func testLastTimeWithoutARatioStaysAsTyped() {
        // Always on 2:1 and never labelled: picking 2:1 leaves 30 kg at 30 kg (Petr 2026-12-10).
        let plain = GymHistory.Lift(kg: 30, reps: 12, target: nil, rpe: nil)
        var full = plain
        full.ratio = 1
        let shown = GymCable.shown(.init(date: "2026-12-03", sets: [plain, full]), today: 2, step: 2.5)
        XCTAssertEqual(shown.sets.map(\.kg), [30, 60])
    }

    func testSingleArmGoesBySidesUntilBothIsPicked() {
        let name = "Cable Single Arm Rope Pushdown test"
        XCTAssertTrue(GymSides.splitsItself(name))
        XCTAssertFalse(GymSides.splitsItself("Cable curl"))
        XCTAssertTrue(GymSides.oneSided("Leaning Cable Lateral Raise"))
        XCTAssertTrue(GymSides.oneSided("Cable triceps kickback"))
        XCTAssertFalse(GymSides.oneSided("DB curl"))
        GymSides.pickedBoth(name, true)
        XCTAssertFalse(GymSides.splitsItself(name))
        GymSides.pickedBoth(name, false)
        XCTAssertTrue(GymSides.splitsItself(name))
    }

    func testAsksOnlyAboutAnUnlabelledLastSession() {
        let plain = GymHistory.Lift(kg: 65, reps: 12, target: nil, rpe: nil)
        var labelled = plain
        labelled.ratio = 2
        let asks = GymHistory.Exercise(name: "Cable crunch test", sessions: [.init(date: "2026-11-20", sets: [plain])])
        let known = GymHistory.Exercise(name: "Cable crunch test", sessions: [.init(date: "2026-11-20", sets: [labelled])])
        XCTAssertEqual(GymCable.asks(asks, before: "2026-11-30")?.date, "2026-11-20")
        XCTAssertNil(GymCable.asks(known, before: "2026-11-30"))
    }

    func testRelabelsTodaysSetsAndKeepsDoneOnes() {
        func row(_ kg: String, done: Bool) -> [JSONValue] {
            ["WORK", "Cable crunch", "1", kg, "10-12", done ? kg : "", done ? "12" : "", "", done ? "TRUE" : "FALSE", "", "", "", "", "", "", "2"].map { .string($0) }
        }
        var day = GymDay(date: "2026-11-30", values: Array(repeating: [], count: GymDay.firstSetRow) + [row("65", done: true), row("65", done: false)], cancelled: nil)
        XCTAssertEqual(day.cableRatio("Cable crunch"), 2)
        day.setCable("Cable crunch", 1) { kg, _ in GymCable.convert(kg, from: 2, to: 1, step: 2.5) }
        XCTAssertEqual(day.cableRatio("Cable crunch"), 1)
        XCTAssertEqual(day.exercises[0].sets[0].kg, "65")
        XCTAssertEqual(day.exercises[0].sets[1].plannedKg, "32.5")
        day.setCable("Cable crunch", nil) { kg, _ in kg }
        XCTAssertNil(day.cableRatio("Cable crunch"))
    }

    func testWatchAnswerFollowsTheRealCable() {
        // Today on 1:1, the plan took last time for 1:1; the watch says it was 2:1: 30 → 15.
        let row: [JSONValue] = ["WORK", "Cable crunch", "1", "30", "10-12", "", "", "", "FALSE", "", "", "", "", "", "", "1"].map { .string($0) }
        var day = GymDay(date: "2026-11-30", values: Array(repeating: [], count: GymDay.firstSetRow) + [row], cancelled: nil)
        day.apply(WatchGym.Change(date: "2026-11-30", kind: .cable, exercise: 0, option: nil, to: nil,
                                  cable: WatchGym.CableAnswer(date: "2026-11-20", ratio: 2, assumed: 1, step: 2.5)))
        XCTAssertEqual(day.exercises[0].sets[0].plannedKg, "15")
        XCTAssertEqual(day.cableRatio("Cable crunch"), 1)
    }

    func testPlaceRatioOwnBeforeTheGyms() {
        let place = GymPlace(id: "p", kind: "gym", name: "Other gym", stations: ["cables"], url: "", dumbbellWeights: [],
                             cableRatio: 2, cableOwn: ["Cable crunch": 1, "Face pull": 0])
        XCTAssertEqual(GymCable.ratio("Cable crunch", at: place), 1)
        XCTAssertNil(GymCable.ratio("Face pull", at: place))
        XCTAssertEqual(GymCable.ratio("Triceps pushdown", at: place), 2)
        guard case .object(let json) = place.json else { return XCTFail("not an object") }
        XCTAssertEqual(json["cableRatio"]?.number, 2)
    }
}
