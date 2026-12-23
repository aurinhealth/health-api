import XCTest
@testable import Aurin

/// The rating of a finished gym workout: the cases checked in the approved prototype.
final class GymScoreTests: XCTestCase {
    private func set(_ row: Int, kg: String? = "60", reps: String? = "8", plannedKg: String? = "60", plannedReps: String? = "8",
                     rpe: String? = nil, done: Bool = true, warmup: Bool = false, side: String? = nil, number: String? = nil) -> GymSet {
        GymSet(row: row, warmup: warmup, number: number ?? String(row), plannedKg: plannedKg, plannedReps: plannedReps,
               kg: done ? kg : nil, reps: done ? reps : nil, rpe: rpe, done: done, note: nil, side: side)
    }

    private func exercise(_ sets: [GymSet]) -> GymExercise { GymExercise(name: "Bench Press", superset: nil, sets: sets) }

    func testEverythingAsPlannedIsFull() throws {
        let score = try XCTUnwrap(GymScore([exercise([set(1), set(2), set(3), set(4)])]))
        XCTAssertEqual(score.total, 100)
        XCTAssertEqual(score.onTarget, 4)
        XCTAssertNil(score.effortPart, "Nobody said how hard it was")
    }

    func testSkippedExerciseLowersIt() throws {
        // Two of four planned sets, the other exercise taken out of the sheet.
        let score = try XCTUnwrap(GymScore([exercise([set(1), set(2)])], planned: 4))
        XCTAssertEqual(score.planned, 4)
        XCTAssertEqual(score.total, 68)
    }

    func testHalfTheWeightCountsNothingOnTarget() throws {
        let score = try XCTUnwrap(GymScore([exercise([set(1, kg: "30"), set(2, kg: "30")])]))
        XCTAssertEqual(score.onTarget, 0)
        XCTAssertEqual(score.total, 62)
    }

    func testOneRepShortCostsLittle() throws {
        let score = try XCTUnwrap(GymScore([exercise([set(1), set(2), set(3), set(4, reps: "7")])]))
        XCTAssertEqual(score.onTarget, 3)
        XCTAssertEqual(score.total, 95)
    }

    func testMoreThanPlannedIsStillFull() throws {
        let score = try XCTUnwrap(GymScore([exercise([set(1, kg: "70", reps: "12"), set(2)])], planned: 1))
        XCTAssertEqual(score.total, 100)
    }

    func testEffortCountsOnlyWhenSaidForMostSets() throws {
        let few = try XCTUnwrap(GymScore([exercise([set(1, rpe: "10"), set(2), set(3)])]))
        XCTAssertNil(few.rir)
        XCTAssertEqual(few.total, 100)
        let failed = try XCTUnwrap(GymScore([exercise([set(1, rpe: "10"), set(2, rpe: "10")])]))
        XCTAssertEqual(failed.total, 80)
        let light = try XCTUnwrap(GymScore([exercise([set(1, rpe: "6"), set(2, rpe: "6")])]))
        XCTAssertEqual(light.total, 100, "A lighter week by the plan is not worse")
        XCTAssertEqual(light.rir, 4)
        let planned = try XCTUnwrap(GymScore([exercise([set(1, rpe: "10"), set(2, rpe: "8")])], toFailure: 1))
        XCTAssertEqual(planned.total, 100, "To failure as planned is not worse")
    }

    func testRepRangeAndPoundsRounding() throws {
        let score = try XCTUnwrap(GymScore([exercise([set(1, kg: "45.3", reps: "8", plannedKg: "45.36", plannedReps: "8-10")])]))
        XCTAssertEqual(score.onTarget, 1)
    }

    func testWarmupsDoNotCountAndSidesAreOneSet() throws {
        let sets = [set(1, kg: "20", reps: "3", warmup: true), set(2, side: "L", number: "1"), set(3, side: "P", number: "1"),
                    set(4, side: "L", number: "2"), set(5, done: false, side: "P", number: "2")]
        let score = try XCTUnwrap(GymScore([exercise(sets)]))
        XCTAssertEqual(score.done, 1)
        XCTAssertEqual(score.planned, 2)
    }

    func testNoScoreWithoutPlanOrSets() {
        XCTAssertNil(GymScore([exercise([set(1, plannedKg: nil, plannedReps: nil)])]))
        XCTAssertNil(GymScore([exercise([set(1, done: false)])]))
        XCTAssertNil(GymScore([]))
    }

    func testGrades() {
        let all = exercise([set(1), set(2)])
        XCTAssertEqual(GymGrade.of(all, known: false, record: true, change: nil), .first)
        XCTAssertEqual(GymGrade.of(all, known: true, record: true, change: nil), .record)
        XCTAssertEqual(GymGrade.of(all, known: true, record: false, change: (text: "+2.5 kg", better: true)), .gain("+2.5 kg"))
        XCTAssertEqual(GymGrade.of(all, known: true, record: false, change: (text: "−2.5 kg", better: false)), .onPlan)
        XCTAssertEqual(GymGrade.of(exercise([set(1), set(2, done: false)]), known: true, record: false, change: nil), .sets(1, of: 2))
        XCTAssertEqual(GymGrade.of(exercise([set(1), set(2, kg: "30")]), known: true, record: false, change: nil), .lighter)
        XCTAssertEqual(GymGrade.of(exercise([set(1), set(2, reps: "6")]), known: true, record: false, change: (text: "+2.5 kg", better: true)), .short(2))
    }

    func testASetToFailureBySidesIsPlannedOnce() {
        func side(_ row: Int, _ side: String) -> GymSet {
            GymSet(row: row, warmup: false, number: "1", plannedKg: "20", plannedReps: "8", kg: nil, reps: nil, rpe: nil, done: false, note: nil, side: side, intensity: "F")
        }
        XCTAssertEqual(GymScore.toFailure([exercise([side(1, "L"), side(2, "P")])]), 1)
    }

    func testPlannedSetsAreKeptForTheDay() throws {
        let store = try XCTUnwrap(UserDefaults(suiteName: "GymScoreTests"))
        defer { store.removePersistentDomain(forName: "GymScoreTests") }
        GymPlanned.save(25, date: "2026-12-22", store: store)
        XCTAssertEqual(GymPlanned.sets("2026-12-22", store: store), 25)
        XCTAssertNil(GymPlanned.sets("2026-12-23", store: store))
        GymPlanned.save(12, toFailure: 4, date: "2026-12-22", store: store)
        XCTAssertEqual(GymPlanned.toFailure("2026-12-22", store: store), 4)
        XCTAssertEqual(GymPlanned.toFailure("2026-12-23", store: store), 0)
    }
}
