import XCTest
@testable import Aurin

/// "Nahradit cvik" in Režim tréninku: the sets still to do take the new
/// exercise and its weight; drop sets stay lighter than the set before them.
final class GymSwapTests: XCTestCase {
    private func row(_ type: String, _ name: String, _ number: String, _ kg: String, done: Bool = false) -> [JSONValue] {
        [type, name, number, kg, type == "DROP" ? "max" : "12", "", "", "", done ? "TRUE" : "FALSE", "", "", "FALSE", "", "", type == "DROP" ? "D" : "M"].map { JSONValue.string($0) }
    }

    private func day(_ rows: [[JSONValue]]) -> GymDay {
        var head: [[JSONValue]] = Array(repeating: [], count: GymDay.firstSetRow - 1)
        head.append(GymDay.columns.map { JSONValue.string($0) })
        return GymDay(date: "2026-11-01", values: head + rows, cancelled: nil)
    }

    func testDropSetsFollowTheNewWeight() {
        // Petr 2026-11-01: the plan's last exercise with two drop sets, swapped
        // for one estimated at 47,5 kg: the drops were 47,5 too, over the work sets.
        var d = day([row("WORK", "Cable fly", "1", "20"), row("WORK", "Cable fly", "2", "20"),
                     row("DROP", "Cable fly", "2", "16"), row("DROP", "Cable fly", "2", "12")])
        d.replace(exercise: "Cable fly", with: "Machine chest press", kg: "47.5")
        let sets = d.exercises[0].sets
        XCTAssertEqual(d.exercises.map(\.name), ["Machine chest press"])
        XCTAssertEqual(sets.filter(\.work).map(\.plannedKg), ["47.5", "47.5"])
        XCTAssertEqual(sets.filter(\.drop).map(\.plannedKg), ["38", "30.5"])
    }

    func testWarmUpsRampUpToTheNewWeight() {
        // Petr 2026-11-05: after a swap the three warm-ups showed 8, 5, 3 reps but no kg.
        var d = day([row("WARMUP", "Chest flat press Prime", "1", "15"), row("WARMUP", "Chest flat press Prime", "2", "22,5"),
                     row("WARMUP", "Chest flat press Prime", "3", "27,5"), row("WORK", "Chest flat press Prime", "1", "35")])
        d.replace(exercise: "Chest flat press Prime", with: "Barbell bench press", kg: "62.5")
        let sets = d.exercises[0].sets
        XCTAssertEqual(sets.filter(\.warmup).map(\.plannedKg), ["25", "40", "50"])
        XCTAssertEqual(sets.filter(\.work).map(\.plannedKg), ["62.5"])
        // A later exercise's single warm-up: 65 %.
        var e = day([row("WARMUP", "Lat pulldown", "1", "30"), row("WORK", "Lat pulldown", "1", "45")])
        e.replace(exercise: "Lat pulldown", with: "Barbell row", kg: "50")
        XCTAssertEqual(e.exercises[0].sets.filter(\.warmup).map(\.plannedKg), ["32,5"])
    }

    func testTheNewExerciseBringsItsNoteAndReps() {
        // Audit pestrosti 2026-11-30, chyba 3: a machine curl kept "kg = 1 jednoručka" of the DB curl.
        var r = row("WORK", "DB curl", "1", "10")
        r[9] = .string("Biceps; kg = 1 jednoručka; = minule 12 op. @ 10 kg; odlehčený týden: stejná váha, 3 opakování v rezervě")
        var d = day([r, row("WARMUP", "DB curl", "1", "5")])
        d.replace(exercise: "DB curl", with: "Cable curl", kg: "15", note: "Biceps; kg = váha na kladce", reps: "10–15")
        let work = d.values.first { $0.count > 9 && $0[0].string == "WORK" }!
        XCTAssertEqual(work[9].string, "Biceps; kg = váha na kladce; odlehčený týden: stejná váha, 3 opakování v rezervě")
        XCTAssertEqual(work[4].string, "10–15")
    }

    func testWithoutAnEstimateTheWeightsAreEmpty() {
        var d = day([row("WORK", "Cable fly", "1", "20"), row("DROP", "Cable fly", "1", "16")])
        d.replace(exercise: "Cable fly", with: "Machine chest press")
        XCTAssertEqual(d.exercises[0].sets.map { $0.plannedKg ?? "" }, ["", ""])
    }

    func testDoneSetsKeepTheirExercise() {
        var d = day([row("WORK", "Cable fly", "1", "20", done: true), row("WORK", "Cable fly", "2", "20"), row("DROP", "Cable fly", "2", "16")])
        d.replace(exercise: "Cable fly", with: "Machine chest press", kg: "40")
        XCTAssertEqual(d.exercises.map(\.name), ["Cable fly", "Machine chest press"])
        XCTAssertEqual(d.exercises[1].sets.map(\.plannedKg), ["40", "32"])
    }

    // Training review 2026-12-18, point 23: a drop set and a set to failure
    // went over to a heavy lift, warm-ups stayed for an exercise without any,
    // and a half-done exercise showed its sets as "2/1".
    func testAHeavyLiftTakesNoDropSetNorFailure() {
        var last = row("WORK", "Cable fly", "2", "20")
        last[11] = .string("TRUE")
        var d = day([row("WORK", "Cable fly", "1", "20", done: true), last, row("DROP", "Cable fly", "2", "16")])
        d.replace(exercise: "Cable fly", with: "Barbell bench press", kg: "60", isolation: false, warmup: true)
        let sets = d.exercises[1].sets
        XCTAssertEqual(sets.map(\.plannedKg), ["60"])
        XCTAssertEqual(sets.map(\.number), ["1"])
        let work = d.values.first { $0.count > 11 && $0[1].string == "Barbell bench press" }!
        XCTAssertEqual(work[11].string, "FALSE")
    }

    func testAPlanLetterToFailureGoesToo() {
        var last = row("WORK", "Cable fly", "1", "20")
        last[14] = .string("F")
        var d = day([last])
        d.replace(exercise: "Cable fly", with: "Barbell bench press", kg: "60", isolation: false, warmup: true)
        // The cell is emptied (an empty cell reads as nil).
        let work = d.values.first { $0.count > 14 && $0[1].string == "Barbell bench press" }!
        XCTAssertNil(work[14].string)
    }

    func testBothSidesOfASetKeepOneNumber() {
        func side(_ r: [JSONValue], _ s: String) -> [JSONValue] { var r = r; r[13] = .string(s); return r }
        var d = day([side(row("WORK", "DB lunge", "1", "10"), "L"), side(row("WORK", "DB lunge", "1", "10"), "P"),
                     side(row("WORK", "DB lunge", "2", "10"), "L"), side(row("WORK", "DB lunge", "2", "10"), "P")])
        let gone = d.replace(exercise: "DB lunge", with: "Bulgarian split squat", kg: "12", isolation: false, warmup: false)
        XCTAssertEqual(gone, [])
        XCTAssertEqual(d.exercises[0].sets.map(\.number), ["1", "1", "2", "2"])
    }

    func testARightSideWhoseLeftWasDoneIsASetOfItsOwn() {
        func side(_ r: [JSONValue], _ s: String) -> [JSONValue] { var r = r; r[13] = .string(s); return r }
        var d = day([side(row("WORK", "DB lunge", "1", "10", done: true), "L"), side(row("WORK", "DB lunge", "1", "10"), "P"),
                     side(row("WORK", "DB lunge", "2", "10"), "L"), side(row("WORK", "DB lunge", "2", "10"), "P")])
        d.replace(exercise: "DB lunge", with: "Bulgarian split squat", kg: "12", isolation: false, warmup: false)
        XCTAssertEqual(d.values.suffix(3).map { $0[2].string }, ["1", "2", "2"])
    }

    func testSidesSayWhichRowsCameIn() {
        var d = day([row("WORK", "Leg press", "1", "100"), row("WORK", "Leg press", "2", "100"), row("WORK", "Plank", "1", "")])
        let added = d.setSides(at: 0, true)
        XCTAssertEqual(added, [GymDay.firstSetRow + 1, GymDay.firstSetRow + 3])
        XCTAssertEqual(added.map { d.values[$0][13].string }, ["P", "P"])
        XCTAssertEqual(d.values[GymDay.firstSetRow + 4][1].string, "Plank")
    }

    func testAnIsolationExerciseKeepsItsDropSet() {
        var d = day([row("WORK", "Cable fly", "1", "20"), row("DROP", "Cable fly", "1", "16")])
        d.replace(exercise: "Cable fly", with: "Pec deck", kg: "40", isolation: true, warmup: false)
        XCTAssertEqual(d.exercises[0].sets.map(\.plannedKg), ["40", "32"])
    }

    func testWarmUpsGoWhenTheNewExerciseNeedsNone() {
        var d = day([row("WARMUP", "Barbell back squat", "1", "40"), row("WORK", "Barbell back squat", "1", "80")])
        d.replace(exercise: "Barbell back squat", with: "Leg extension", kg: "45", isolation: true, warmup: false)
        XCTAssertEqual(d.exercises[0].sets.filter(\.warmup).count, 0)
        XCTAssertEqual(d.exercises[0].sets.map(\.plannedKg), ["45"])
    }

    // "Vyměněno dnes" (competitor comparison point 10): one row per swap of the day.
    func testSwapsOfTheDayFollowTheChain() {
        var list = GymSwaps.adding([], from: "Barbell bench press", to: "Dumbbell bench press")
        list = GymSwaps.adding(list, from: "Dumbbell bench press", to: "Machine chest press")
        XCTAssertEqual(list.map { $0.from + ">" + $0.to }, ["Barbell bench press>Machine chest press"])
        list = GymSwaps.adding(list, from: "Lat pulldown", to: "Pull-up")
        XCTAssertEqual(list.count, 2)
        // Swapped back: nothing changed for that exercise.
        list = GymSwaps.adding(list, from: "Machine chest press", to: "Barbell bench press")
        XCTAssertEqual(list.map(\.from), ["Lat pulldown"])
        XCTAssertEqual(GymSwaps.adding(list, from: "Squat", to: "Squat"), list)
    }
}
