import XCTest
@testable import Aurin

/// Režim tréninku: how the set just done moves the weight of the sets to come.
final class GymAdjustmentTests: XCTestCase {
    private func set(_ row: Int, _ number: String, kg: String?, reps: String?, done: Bool, letter: String?,
                     planned: String = "12", side: String? = nil) -> GymSet {
        GymSet(row: row, warmup: false, number: number, plannedKg: "12.5", plannedReps: planned, kg: kg, reps: reps,
               rpe: nil, done: done, note: nil, side: side, intensity: letter)
    }

    private func exercise(_ sets: [GymSet]) -> GymExercise {
        GymExercise(name: "Dumbbell Curl", superset: nil, sets: sets)
    }

    /// Petr 2026-11-24 (Dumbbell Romanian Deadlift): set 1 ticked at the plan's 30,
    /// fixed to 32.5 afterwards, set 2 done at 32.5 × 8 (M): set 3, planned H,
    /// starts from 32.5 on the screen and the lock screen, not the plan's 30.
    @MainActor
    func testAFixedWeightCarriesToTheSetsAfter() throws {
        var day = GymDay(date: "2026-11-24", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-11-24")
        day.appendExercise("Dumbbell Romanian Deadlift", suggestion: GymSuggestion(
            warmups: [GymSuggestion.Planned(kg: 22.5, reps: 5), GymSuggestion.Planned(kg: 45, reps: 3)],
            work: [GymSuggestion.Planned(kg: 30, reps: 5), GymSuggestion.Planned(kg: 30, reps: 5), GymSuggestion.Planned(kg: 30, reps: 5)], line: ""))
        let rows = day.exercises[0].sets.map(\.row)
        for (row, letter) in zip(rows.suffix(3), ["M", "M", "H"]) {
            day.set(row: row, column: 4, "5–8")
            day.set(row: row, column: 14, letter)
        }
        day.complete(row: rows[0], kg: "22.5", reps: "5", rpe: "")
        day.complete(row: rows[1], kg: "27.5", reps: "3", rpe: "")
        day.complete(row: rows[2], kg: "30", reps: "8", rpe: "")
        day.edit(row: rows[2], kg: "32.5", reps: "8")
        let set2 = try XCTUnwrap(day.exercises[0].sets.first { $0.row == rows[3] })
        XCTAssertEqual(GymSessionMath.carried(set2, in: day.exercises[0])?.kg, "32.5")
        day.complete(row: rows[3], kg: "32.5", reps: "8", rpe: "")
        let exercise = day.exercises[0]
        let set3 = try XCTUnwrap(exercise.sets.first { $0.row == rows[4] })
        XCTAssertEqual(set3.intensity, "H")
        XCTAssertEqual(exercise.sets.first { $0.row == rows[3] }?.intensity, "M")
        XCTAssertNil(GymSessionMath.adjustment(set3, after: try XCTUnwrap(GymSessionMath.previous(set3, in: exercise))))
        XCTAssertEqual(GymSessionMath.carried(set3, in: exercise)?.kg, "32.5")
        XCTAssertEqual(GymSessionMath.carried(set3, in: exercise)?.kg, "32.5")
        XCTAssertEqual(try XCTUnwrap(GymLiveActivity.state(day, focus: nil, restStart: nil, restEnd: nil)).weight,
                       LiftWeight.shown("32.5").map { $0 + " kg" })
    }

    func testFailureShortOfTheRepsGoesLighter() {
        let done = set(2, "2", kg: "12.5", reps: "7", done: true, letter: "F")
        let next = set(3, "3", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done), GymSessionMath.Adjustment(kg: "10", lighter: true))
        let carry = GymSessionMath.carried(next, in: exercise([done, next]))
        XCTAssertEqual(carry?.kg, "10")
        XCTAssertNil(carry?.reps)
    }

    /// To failure within the reps on a light weight: the estimate rounds back
    /// to the same 12.5, still one step lighter (608, strength coach).
    func testFailureWithinTheRepsOnALightWeightTakesOneStep() {
        let done = set(2, "2", kg: "12.5", reps: "12", done: true, letter: "F")
        let next = set(3, "3", kg: nil, reps: nil, done: false, letter: "M", planned: "10–12")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done), GymSessionMath.Adjustment(kg: "10", lighter: true))
    }

    /// A machine that goes in fives: the step and the rounding are 5 kg (608).
    func testMachineInFivesStepsByFive() {
        let done = GymSet(row: 1, warmup: false, number: "1", plannedKg: "40", plannedReps: "10–12", kg: "40", reps: "12",
                          rpe: nil, done: true, note: nil, intensity: "F")
        let next = GymSet(row: 2, warmup: false, number: "2", plannedKg: "40", plannedReps: "10–12", kg: nil, reps: nil,
                          rpe: nil, done: false, note: nil, intensity: "M")
        let past = GymHistory.Exercise(name: "Lat Pulldown", sessions: [
            GymHistory.Session(date: "2026-11-15", sets: [GymHistory.Lift(kg: 35, reps: 12, target: 10, rpe: nil)])])
        let step = GymSessionMath.step(GymExercise(name: "Lat Pulldown", superset: nil, sets: [done, next]), history: past)
        XCTAssertEqual(step, 5)
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done, step: step)?.kg, "35")
        // A 2.5 kg weight anywhere: the usual step.
        let barbell = GymHistory.Exercise(name: "Lat Pulldown", sessions: [
            GymHistory.Session(date: "2026-11-15", sets: [GymHistory.Lift(kg: 37.5, reps: 12, target: 10, rpe: nil)])])
        XCTAssertEqual(GymSessionMath.step(GymExercise(name: "Lat Pulldown", superset: nil, sets: [done, next]), history: barbell), 2.5)
        // No history: no evidence, the usual step.
        XCTAssertEqual(GymSessionMath.step(GymExercise(name: "Lat Pulldown", superset: nil, sets: [done, next]), history: nil), 2.5)
    }

    func testKeptWeightIsCopied() {
        let done = set(2, "2", kg: "12.5", reps: "7", done: true, letter: "F")
        let next = set(3, "3", kg: nil, reps: nil, done: false, letter: "M")
        let carry = GymSessionMath.carried(next, in: exercise([done, next]), keep: [2])
        XCTAssertEqual(carry?.kg, "12.5")
        XCTAssertEqual(carry?.reps, "7")
    }

    func testOnPlanCopies() {
        let done = set(1, "1", kg: "12.5", reps: "12", done: true, letter: "M")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    func testOneRepShortOnABarbellTakesOneStep() {
        let done = GymSet(row: 1, warmup: false, number: "1", plannedKg: "80", plannedReps: "8", kg: "80", reps: "7",
                          rpe: nil, done: true, note: nil, intensity: "M")
        let next = GymSet(row: 2, warmup: false, number: "2", plannedKg: "80", plannedReps: "8", kg: nil, reps: nil,
                          rpe: nil, done: false, note: nil, intensity: "M")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done)?.kg, "77.5")
    }

    func testEasyAndOverTheRepsGoesHeavier() {
        let done = set(1, "1", kg: "12.5", reps: "15", done: true, letter: "E")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done), GymSessionMath.Adjustment(kg: "15", lighter: false))
    }

    func testRatedHarderThanPlannedStaysDespiteTheReps() {
        // 15 kg × 15 of 10–12 rated M before an E set: the letter wins, no step up.
        let done = set(1, "1", kg: "15", reps: "15", done: true, letter: "M", planned: "10–12")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "E", planned: "10–12")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
        XCTAssertEqual(GymSessionMath.carried(next, in: exercise([done, next]))?.kg, "15")
    }

    func testUnratedOverTheRepsGoesHeavier() {
        let done = set(1, "1", kg: "15", reps: "15", done: true, letter: nil, planned: "10–12")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "E", planned: "10–12")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done)?.lighter, false)
    }

    func testHardButAllRepsStays() {
        let done = set(1, "1", kg: "12.5", reps: "12", done: true, letter: "H")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    func testRangeUsesItsBounds() {
        let done = set(1, "1", kg: "12.5", reps: "9", done: true, letter: "M", planned: "8–12")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M", planned: "8–12")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
        XCTAssertEqual(GymSessionMath.repRange("8–12")?.lo, 8)
        XCTAssertEqual(GymSessionMath.repRange("8–12")?.hi, 12)
    }

    func testEachSideFollowsItsOwnSet() {
        let left = set(3, "2", kg: "12.5", reps: "7", done: true, letter: "F", side: "L")
        let right = set(4, "2", kg: "12.5", reps: "12", done: true, letter: "M", side: "P")
        let nextLeft = set(5, "3", kg: nil, reps: nil, done: false, letter: "M", side: "L")
        let nextRight = set(6, "3", kg: nil, reps: nil, done: false, letter: "M", side: "P")
        let all = exercise([left, right, nextLeft, nextRight])
        XCTAssertEqual(GymSessionMath.carried(nextLeft, in: all)?.kg, "10")
        XCTAssertEqual(GymSessionMath.carried(nextRight, in: all)?.kg, "12.5")
    }

    func testBodyweightIsLeftAlone() {
        let done = set(1, "1", kg: "0", reps: "5", done: true, letter: "F")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    func testEasyAtThePlansRepsGoesHeavier() {
        // Petr 2026-11-01: a first try, 30 kg × 12 of 12 rated E before an M set.
        let done = set(1, "1", kg: "30", reps: "12", done: true, letter: "E")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done), GymSessionMath.Adjustment(kg: "32.5", lighter: false))
        XCTAssertEqual(GymSessionMath.carried(next, in: exercise([done, next]))?.kg, "32.5")
    }

    func testFirstTryWithoutAPlannedWeightGoesHeavier() {
        // An exercise new to the app: no planned weight, the test set planned E,
        // the sets after it M. The weight typed in set 1 is the start.
        let done = GymSet(row: 1, warmup: false, number: "1", plannedKg: nil, plannedReps: "12", kg: "15", reps: "12",
                          rpe: nil, done: true, note: nil, intensity: "E")
        let next = GymSet(row: 2, warmup: false, number: "2", plannedKg: nil, plannedReps: "12", kg: nil, reps: nil,
                          rpe: nil, done: false, note: nil, intensity: "M")
        let later = GymSet(row: 3, warmup: false, number: "3", plannedKg: nil, plannedReps: "12", kg: nil, reps: nil,
                           rpe: nil, done: false, note: nil, intensity: "M")
        let all = exercise([done, next, later])
        XCTAssertEqual(GymSessionMath.carried(next, in: all)?.kg, "17.5")
        // Set 2 done at the new weight as planned: set 3 copies it.
        let second = GymSet(row: 2, warmup: false, number: "2", plannedKg: nil, plannedReps: "12", kg: "17.5", reps: "12",
                            rpe: nil, done: true, note: nil, intensity: "M")
        XCTAssertEqual(GymSessionMath.carried(later, in: exercise([done, second, later]))?.kg, "17.5")
    }

    func testFarTooLightTakesMoreThanOneStep() {
        // 30 kg × 25 of 12 at E: up to the weight for 12, at most a quarter more.
        let done = set(1, "1", kg: "30", reps: "25", done: true, letter: "E")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "M")
        XCTAssertEqual(GymSessionMath.adjustment(next, after: done)?.kg, "37.5")
    }

    func testModerateBeforeTheLastHardSetStays() {
        // The plan's M sets and its last H set share the weight: M at all reps is on plan.
        let done = set(1, "1", kg: "30", reps: "12", done: true, letter: "M")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "H")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    func testModerateAtTheTopBeforeAFailureSetStays() {
        // Petr 2026-11-28: 35 kg × 12 of 8–12 at M before the plan's F set stayed 35, not 40.
        let done = set(1, "1", kg: "35", reps: "12", done: true, letter: "M", planned: "8–12")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "F", planned: "8–12")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    func testEasyBeforeAnEasySetStays() {
        let done = set(1, "1", kg: "30", reps: "12", done: true, letter: "E")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "E")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    // A warm-up done well off its plan moves the sets to come
    // (warm-up 35 for 22.5, work planned 35.5 → 55).
    private func warmupDay(done kg: String) -> GymExercise {
        exercise([
            GymSet(row: 1, warmup: true, number: "W", plannedKg: "22.5", plannedReps: "5", kg: kg, reps: "5", rpe: nil, done: true, note: nil),
            GymSet(row: 2, warmup: false, number: "1", plannedKg: "35.5", plannedReps: "5", kg: nil, reps: nil, rpe: nil, done: false, note: nil),
            GymSet(row: 3, warmup: false, number: "2", plannedKg: "35.5", plannedReps: "5", kg: nil, reps: nil, rpe: nil, done: false, note: nil),
        ])
    }

    func testTheSetsFollowTheWarmup() {
        let ex = warmupDay(done: "35")
        XCTAssertEqual(GymSessionMath.carried(ex.sets[1], in: ex)?.kg, "55")
        XCTAssertEqual(GymSessionMath.carried(ex.sets[2], in: ex)?.kg, "55")
        XCTAssertNil(GymSessionMath.carried(ex.sets[2], in: ex)?.reps)
        // Lighter too.
        XCTAssertEqual(GymSessionMath.carried(ex.sets[1], in: warmupDay(done: "15"))?.kg, "22.5")
    }

    func testWarmupKeepsThePlanNearThePlanOrTypedAhead() {
        let ex = warmupDay(done: "35")
        // One step off a light warm-up (10 for 12.5) is no sign: the plan stays.
        let light = exercise([
            GymSet(row: 1, warmup: true, number: "W", plannedKg: "12.5", plannedReps: "8", kg: "10", reps: "8", rpe: nil, done: true, note: nil),
            GymSet(row: 2, warmup: false, number: "1", plannedKg: "80", plannedReps: "5", kg: nil, reps: nil, rpe: nil, done: false, note: nil),
        ])
        XCTAssertNil(GymSessionMath.carried(light.sets[1], in: light))
        // Within 15 % (25 for 22.5): the plan stays.
        XCTAssertNil(GymSessionMath.carried(ex.sets[1], in: warmupDay(done: "25")))
        // A weight typed in ahead stays.
        XCTAssertNil(GymSessionMath.carried(ex.sets[2], in: ex, typed: GymSessionMath.Typed(kg: [3])))
        // At most twice the plan.
        XCTAssertEqual(GymSessionMath.carried(ex.sets[1], in: warmupDay(done: "60"))?.kg, "70")
    }

    func testAfterTheFirstWorkSetTheSetBeforeLeads() {
        var sets = warmupDay(done: "35").sets
        sets[1] = GymSet(row: 2, warmup: false, number: "1", plannedKg: "35.5", plannedReps: "5", kg: "50", reps: "5", rpe: nil, done: true, note: nil)
        let ex = exercise(sets)
        XCTAssertEqual(GymSessionMath.carried(ex.sets[2], in: ex)?.kg, "50")
    }

    func testTechniqueSetGoesBackToThePlan() {
        // Petr 2026-11-16: low row planned 62.5 × 5–8, set 1 done at 50 × 8 as T
        // (technique). Set 2 is not "easy, heavier" (55): it keeps its plan, 62.5.
        let done = GymSet(row: 1, warmup: false, number: "1", plannedKg: "62.5", plannedReps: "5–8", kg: "50", reps: "8",
                          rpe: nil, done: true, note: nil, intensity: "T")
        let next = GymSet(row: 2, warmup: false, number: "2", plannedKg: "62.5", plannedReps: "5–8", kg: nil, reps: nil,
                          rpe: nil, done: false, note: nil, intensity: "H")
        let ex = exercise([done, next])
        XCTAssertNil(GymSessionMath.previous(next, in: ex))
        XCTAssertNil(GymSessionMath.carried(next, in: ex))
    }

    func testAfterATechniqueSetTheWorkSetBeforeLeads() {
        let first = GymSet(row: 1, warmup: false, number: "1", plannedKg: "62.5", plannedReps: "5–8", kg: "62.5", reps: "8",
                           rpe: nil, done: true, note: nil, intensity: "M")
        let technique = GymSet(row: 2, warmup: false, number: "2", plannedKg: "62.5", plannedReps: "5–8", kg: "50", reps: "8",
                               rpe: nil, done: true, note: nil, intensity: "T")
        let next = GymSet(row: 3, warmup: false, number: "3", plannedKg: "62.5", plannedReps: "5–8", kg: nil, reps: nil,
                          rpe: nil, done: false, note: nil, intensity: "M")
        XCTAssertEqual(GymSessionMath.carried(next, in: exercise([first, technique, next]))?.kg, "62.5")
    }

    func testTechniqueSetsInARowFollowEachOther() {
        let done = set(1, "1", kg: "50", reps: "12", done: true, letter: "T")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "T")
        XCTAssertEqual(GymSessionMath.carried(next, in: exercise([done, next]))?.kg, "50")
    }

    func testModerateAtTheTopBeforeTheLastHardSetStays() {
        // Petr 2026-11-16: preacher curl 100 × 12 of 8–12 at M, set 2 planned H.
        // F chosen for set 2 after doing it rates set 2: TrainingModeView keeps
        // the plan's H for its weight, so set 1 is not "easy" and 100 stays.
        let done = set(1, "1", kg: "100", reps: "12", done: true, letter: "M", planned: "8–12")
        let next = set(2, "2", kg: nil, reps: nil, done: false, letter: "H", planned: "8–12")
        XCTAssertNil(GymSessionMath.adjustment(next, after: done))
    }

    /// 100 lb on a pound machine saved once as 45.3 kg, today as 45.36 kg: the same lift, no record.
    func testAPoundMachineRoundingIsNoRecord() {
        let old = GymSessionMath.shown(GymHistory.Lift(kg: 45.3, reps: 12, target: nil, rpe: nil), machineLb: true)
        let now = GymSessionMath.shown(GymHistory.Lift(kg: 45.36, reps: 12, target: nil, rpe: nil), machineLb: true)
        XCTAssertEqual(GymSessionMath.e1rm(now), GymSessionMath.e1rm(old), accuracy: 0.001)
        let more = GymSessionMath.shown(GymHistory.Lift(kg: 46.49, reps: 12, target: nil, rpe: nil), machineLb: true)
        XCTAssertGreaterThan(GymSessionMath.e1rm(more), GymSessionMath.e1rm(old) + 0.01)
    }
}
