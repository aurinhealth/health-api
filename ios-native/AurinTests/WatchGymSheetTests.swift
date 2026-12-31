import XCTest
@testable import Aurin

/// The day's sheet as the Apple Watch gets it and changes it without the
/// iPhone (WatchShared/GymSheet.swift): the same rows the iPhone would write.
@MainActor
final class WatchGymSheetTests: XCTestCase {
    private func day() -> GymDay {
        var day = GymDay(date: "2026-11-01", values: [], cancelled: nil)
        day.ensureHeader(date: "2026-11-01")
        day.appendExercise("Bench Press", suggestion: GymSuggestion(warmups: [],
                                                                   work: [GymSuggestion.Planned(kg: 60, reps: 8), GymSuggestion.Planned(kg: 60, reps: 8)], line: ""))
        day.appendExercise("Seated Cable Row", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 50, reps: 10)], line: ""))
        return day
    }

    func testThePlanForTheWatchCarriesItsSheet() throws {
        let sheet = day()
        let gym = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        XCTAssertEqual(gym.sheet, sheet.values)
        XCTAssertEqual(gym.exercises.map(\.name), ["Bench Press", "Seated Cable Row"])
        let first = try XCTUnwrap(gym.exercises.first?.lifts.first)
        XCTAssertEqual(first.kg, 60)
        XCTAssertEqual(first.reps, 8)
        XCTAssertEqual(first.rest, 75)
        // Sent and read back as the watch gets it.
        let decoded = try XCTUnwrap(gym.encoded().flatMap(WatchGym.decode))
        XCTAssertEqual(decoded, gym)
    }

    /// Mezi cviky "Podle cviku" (−1): the watch rests before an exercise as
    /// long as the plan gives it, as the iPhone does, instead of no rest at all.
    func testTheRestBeforeAnExerciseFollowsThePlanWithPodleCviku() {
        var sheet = day()
        for set in sheet.exercises[0].sets { sheet.set(row: set.row, column: 9, "[Pauza 150 s]") }
        for set in sheet.exercises[1].sets { sheet.set(row: set.row, column: 9, "[Pauza 90 s]") }
        let byExercise = WatchGym(sheet, date: "2026-11-01", restSets: -1, restExercises: -1)
        XCTAssertEqual(byExercise.restBefore(0), 150)
        XCTAssertEqual(byExercise.restBefore(1), 90)
        XCTAssertEqual(WatchGym(day(), date: "2026-11-01", restSets: -1, restExercises: -1).restBefore(1), 120)
        XCTAssertEqual(WatchGym(sheet, date: "2026-11-01", restSets: -1, restExercises: 60).restBefore(1), 60)
    }

    func testASetDoneOnTheWatchIsWrittenAsOnTheIPhone() throws {
        var watch = day()
        var phone = day()
        let row = watch.exercises[0].sets[0].row
        let start = Date(timeIntervalSince1970: 1_793_000_000)
        watch.apply(WatchGym.Done(date: "2026-11-01", row: row, kg: 62.5, reps: 8), start: start)
        phone.complete(row: row, kg: "62.5", reps: "8", rpe: "")
        phone.markStarted(start)
        XCTAssertEqual(watch.values, phone.values)
        XCTAssertTrue(watch.exercises[0].sets[0].done)
        XCTAssertEqual(watch.startedAt, start)
    }

    func testAChangeFromTheWatchMenu() {
        var sheet = day()
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .addSet, exercise: 1))
        XCTAssertEqual(sheet.exercises[1].sets.count, 2)
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .swap, exercise: 0,
                                    option: WatchGym.Option(name: "Dumbbell Bench Press", shown: "Dumbbell bench press", kg: 22.5, sets: 3, reps: "10")))
        XCTAssertEqual(sheet.exercises[0].name, "Dumbbell Bench Press")
        XCTAssertEqual(sheet.exercises[0].sets[0].plannedKg, "22.5")
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .move, exercise: 1, to: 0))
        XCTAssertEqual(sheet.exercises.map(\.name), ["Seated Cable Row", "Dumbbell Bench Press"])
        // A change for an exercise that is no longer there leaves the sheet as it is.
        let before = sheet.values
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .removeExercise, exercise: 5))
        XCTAssertEqual(sheet.values, before)
    }

    func testTheWatchSheetKeepsASetTickedOnTheIPhoneMeanwhile() {
        var watch = day()
        var phone = day()
        let first = watch.exercises[0].sets[0].row, second = watch.exercises[0].sets[1].row
        let start = Date(timeIntervalSince1970: 1_793_000_000)
        // The watch went alone after its first set; the iPhone ticked the second.
        watch.apply(WatchGym.Done(date: "2026-11-01", row: first, kg: 62.5, reps: 8), start: start)
        phone.apply(WatchGym.Done(date: "2026-11-01", row: first, kg: 62.5, reps: 8), start: start)
        phone.complete(row: second, kg: "62.5", reps: "7", rpe: "")
        var merged = GymDay(date: "2026-11-01", values: GymDay.merged(watch.values, keepingDoneFrom: phone.values), cancelled: nil)
        XCTAssertEqual(merged.exercises[0].sets.map(\.done), [true, true])
        XCTAssertEqual(merged.exercises[0].sets[1].reps, "7")
        // An exercise the watch swapped meanwhile stays the watch's.
        watch.apply(WatchGym.Change(date: "2026-11-01", kind: .swap, exercise: 1,
                                    option: WatchGym.Option(name: "Lat Pulldown", shown: "Lat Pulldown", kg: 45, sets: 1, reps: "10")))
        phone.complete(row: phone.exercises[1].sets[0].row, kg: "50", reps: "10", rpe: "")
        merged.values = GymDay.merged(watch.values, keepingDoneFrom: phone.values)
        XCTAssertEqual(merged.exercises[1].name, "Lat Pulldown")
        XCTAssertFalse(merged.exercises[1].sets[0].done)
    }

    /// Done on both, then undone on the watch out of the iPhone's reach: the set stays open when the iPhone takes the sheet.
    func testASetUndoneOnTheWatchAloneStaysOpen() throws {
        var watch = day()
        let sets = watch.exercises[0].sets
        for set in sets.prefix(2) { watch.complete(row: set.row, kg: "62.5", reps: "8", rpe: "") }
        let phone = watch
        watch.apply(WatchGym.Change(date: "2026-11-01", kind: .undoSet, exercise: 0, row: sets[1].row))
        let key = try XCTUnwrap(GymDay.rowKeys(watch.values)[sets[1].row])
        let sent = WatchGym.Sheet(date: "2026-11-01", values: watch.values, undone: [key])
        let sheet = try XCTUnwrap(sent.encoded().flatMap(WatchGym.Sheet.decode))
        let merged = GymDay(date: "2026-11-01", values: GymDay.merged(sheet.values, keepingDoneFrom: phone.values, undone: sheet.undone ?? []), cancelled: nil)
        XCTAssertEqual(merged.exercises[0].sets.prefix(2).map(\.done), [true, false])
        // A watch from before sends no undone sets.
        XCTAssertNil(WatchGym.Sheet.decode(Data(#"{"date":"2026-11-01","values":[]}"#.utf8))?.undone)
    }

    /// An exercise moved on the watch: a set ticked on the iPhone meanwhile goes to the same set, not to its old row.
    func testASetTickedMeanwhileFollowsItsExerciseWhenMoved() {
        var watch = day()
        var phone = day()
        phone.complete(row: phone.exercises[1].sets[0].row, kg: "50", reps: "10", rpe: "")
        watch.apply(WatchGym.Change(date: "2026-11-01", kind: .move, exercise: 1, to: 0))
        let merged = GymDay(date: "2026-11-01", values: GymDay.merged(watch.values, keepingDoneFrom: phone.values), cancelled: nil)
        XCTAssertEqual(merged.exercises.map(\.name), ["Seated Cable Row", "Bench Press"])
        XCTAssertEqual(merged.exercises[0].sets.map(\.done), [true])
        XCTAssertEqual(merged.exercises[1].sets.map(\.done), [false, false])
    }

    /// Two bench sets done, then the row dragged before it: the row's set stands
    /// in the bench's first row now, and must not come out done.
    func testDoneSetsStayWithTheirExerciseWhenItMoves() throws {
        let now = Date(timeIntervalSince1970: 1_793_000_000)
        var sheet = day()
        var mine = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        for lift in mine.exercises[0].lifts { mine.update(row: lift.row) { $0.done = true; $0.kg = 62.5; $0.reps = 8; $0.doneHere = now; $0.waiting = true } }
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .move, exercise: 1, to: 0))
        var fresh = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        let kept = fresh.keepDone(from: mine, all: false, now: now)
        XCTAssertEqual(fresh.exercises.map(\.name), ["Seated Cable Row", "Bench Press"])
        XCTAssertEqual(fresh.exercises[0].lifts.map(\.done), [false])
        XCTAssertEqual(fresh.exercises[1].lifts.map(\.done), [true, true])
        XCTAssertEqual(kept.map(\.row), fresh.exercises[1].lifts.map(\.row))
        XCTAssertEqual(kept.map(\.kg), [62.5, 62.5])
    }

    /// Unticked on the iPhone: its plan wins once it had answered the set; the server's, which can be older, does not.
    func testASetUntickedOnTheIPhoneStaysUnticked() throws {
        let now = Date(timeIntervalSince1970: 1_793_000_000)
        var mine = WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120)
        let row = try XCTUnwrap(mine.exercises.first?.lifts.first?.row)
        mine.update(row: row) { $0.done = true; $0.doneHere = now; $0.waiting = true }
        func isDone(all: Bool, after: TimeInterval) -> Bool? {
            var fresh = WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120)
            _ = fresh.keepDone(from: mine, all: all, now: now.addingTimeInterval(after))
            return fresh.lift(row: row)?.done
        }
        XCTAssertEqual(isDone(all: false, after: 600), true, "not answered yet")
        mine.answered(try XCTUnwrap(mine.liftKeys[row]))
        XCTAssertEqual(isDone(all: false, after: 5), true, "a plan sent just before the tick")
        XCTAssertEqual(isDone(all: false, after: 20), false, "unticked on the iPhone soon after")
        XCTAssertEqual(isDone(all: false, after: 600), false)
        XCTAssertEqual(isDone(all: true, after: 600), true)
    }

    /// A swap chosen on the watch takes the new exercise's own note and reps, as on the iPhone.
    func testASwapFromTheWatchTakesTheNewExercisesNote() {
        var sheet = day()
        sheet.set(row: sheet.exercises[0].sets[0].row, column: 9, "kg = 1 dumbbell")
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .swap, exercise: 0,
                                    option: WatchGym.Option(name: "Chest Press Machine", shown: "Chest press machine", kg: 40, sets: 3, reps: "10",
                                                            note: "Seat low", isolation: false, warmup: false, swap: true)))
        XCTAssertEqual(sheet.exercises[0].sets[0].note, "Seat low")
        XCTAssertEqual(sheet.exercises[0].sets[0].plannedReps, "10")
    }

    /// A swap that comes without its note leaves the old one, and the rest in it.
    func testASwapWithoutItsNoteKeepsTheRest() {
        var sheet = day()
        sheet.set(row: sheet.exercises[0].sets[0].row, column: 9, "[Pauza 150 s]")
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .swap, exercise: 0,
                                    option: WatchGym.Option(name: "Chest Press Machine", shown: "Chest press machine", kg: 40, sets: 3, reps: "10")))
        XCTAssertEqual(sheet.exercises[0].name, "Chest Press Machine")
        XCTAssertEqual(WatchGym(sheet, date: "2026-11-01", restSets: -1, restExercises: -1).restBefore(0), 150)
    }

    /// The watch went alone with a sheet from before the renaming of 1.1.2.
    func testASetTickedMeanwhileIsKeptWhenTheWatchHasTheOldName() {
        let watch = day()
        var phone = day()
        let set = phone.exercises[1].sets[0].row
        XCTAssertEqual(phone.exercises[1].name, "Seated Cable Row")
        phone.complete(row: set, kg: "50", reps: "10", rpe: "")
        var values = watch.values
        values[set][1] = .string("Low row")
        let merged = GymDay(date: "2026-11-01", values: GymDay.merged(values, keepingDoneFrom: phone.values), cancelled: nil)
        XCTAssertEqual(merged.values[set][1].string, "Seated Cable Row")
        XCTAssertTrue(merged.exercises[1].sets[0].done)
    }

    func testANameFromTheCatalogReadsAsASentence() {
        XCTAssertEqual(ExerciseName.shown("Single-Arm Cable Rear Delt Row"), "Single-Arm Cable Rear Delt Row")
        XCTAssertEqual(ExerciseName.shown("Face Pull"), "Face Pull")
    }

    /// A superset on the watch goes round by round as in Training mode on the
    /// iPhone: A1, B1 straight after, the rest, A2, B2, then the next exercise.
    func testASupersetGoesRoundByRound() throws {
        var sheet = day()
        sheet.appendExercise("Plank", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 0, reps: 30)], line: ""))
        sheet.toggleSuperset(at: 0)
        var gym = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        XCTAssertEqual(gym.exercises.map(\.superset), ["A", "A", nil])
        XCTAssertEqual(gym.superset(of: 1), [0, 1])
        XCTAssertNil(gym.superset(of: 2))
        let bench = gym.exercises[0].lifts.map(\.row), row = gym.exercises[1].lifts.map(\.row)
        XCTAssertEqual(row.count, 2, "the shorter exercise takes sets up to the longer one")
        var next = try XCTUnwrap(gym.next(after: bench[0]))
        XCTAssertEqual(next.exercise, 1)
        XCTAssertEqual(next.turn, .partner)
        // The next set of the same exercise starts from this one's weight (not the partner's).
        XCTAssertEqual(gym.nextInExercise(after: bench[0])?.row, bench[1])
        gym.update(row: bench[0]) { $0.done = true }
        next = try XCTUnwrap(gym.next(after: row[0]))
        XCTAssertEqual(next.exercise, 0)
        XCTAssertEqual(next.lift.row, bench[1])
        XCTAssertEqual(next.turn, .round)
        gym.update(row: row[0]) { $0.done = true }
        gym.update(row: bench[1]) { $0.done = true }
        next = try XCTUnwrap(gym.next(after: row[1]))
        XCTAssertEqual(next.exercise, 2, "past the superset when all of it is done")
        XCTAssertNil(next.turn)
        XCTAssertTrue(next.newExercise)
    }

    /// A one-sided exercise: the right side tapped first, the left one comes
    /// straight after it, then the next set.
    func testTheOtherSideComesNext() throws {
        var sheet = day()
        sheet.setSides(at: 1, true)
        let gym = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        let lifts = gym.exercises[1].lifts
        XCTAssertEqual(lifts.map(\.side), ["L", "P"])
        let next = try XCTUnwrap(gym.next(after: lifts[1].row))
        XCTAssertEqual(next.lift.row, lifts[0].row)
        XCTAssertFalse(next.newExercise)
        XCTAssertEqual(gym.otherSide(of: lifts[0], in: 1)?.row, lifts[1].row)
        XCTAssertNil(gym.otherSide(of: gym.exercises[0].lifts[0], in: 0))
    }

    func testEachExerciseOnTheWatchHasLastTimeItsRecordAndMyNote() throws {
        var sheet = day()
        var gym = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        func lift(_ kg: Double, _ reps: Double) -> GymHistory.Lift { GymHistory.Lift(kg: kg, reps: reps, target: nil, rpe: nil) }
        let history = GymHistory(exercises: [GymHistory.Exercise(name: "Bench Press", sessions: [
            // Today's own sets are neither last time nor the record to beat.
            GymHistory.Session(date: "2026-11-01", sets: [lift(100, 5)]),
            GymHistory.Session(date: "2026-10-28", sets: [lift(57.5, 8), lift(57.5, 7)]),
            GymHistory.Session(date: "2026-10-20", sets: [lift(65, 5)])
        ])])
        WatchBridge.addInfo(&gym, day: sheet, date: "2026-11-01", history: history,
                            notes: ["Bench Press": "Seat 4", "Seated Cable Row": "  "])
        let bench = gym.exercises[0]
        XCTAssertEqual(bench.note, "Seat 4")
        XCTAssertEqual(bench.record, WatchGym.Last(kg: 65, reps: 5))
        XCTAssertEqual(bench.lifts.map(\.last), [WatchGym.Last(kg: 57.5, reps: 8), WatchGym.Last(kg: 57.5, reps: 7)])
        let row = gym.exercises[1]
        XCTAssertNil(row.note)
        XCTAssertNil(row.record)
        XCTAssertNil(row.lifts[0].last)
        // Sent and read back as the watch gets it.
        XCTAssertEqual(try XCTUnwrap(gym.encoded().flatMap(WatchGym.decode)), gym)

        // Built again from the sheet on the watch (a set added there): the info stays, a new set has none.
        sheet.apply(WatchGym.Change(date: "2026-11-01", kind: .addSet, exercise: 0))
        var fresh = WatchGym(sheet, date: "2026-11-01", restSets: 75, restExercises: 120)
        fresh.keepInfo(from: gym)
        XCTAssertEqual(fresh.exercises[0].note, "Seat 4")
        XCTAssertEqual(fresh.exercises[0].record, WatchGym.Last(kg: 65, reps: 5))
        XCTAssertEqual(fresh.exercises[0].lifts.map(\.last), [WatchGym.Last(kg: 57.5, reps: 8), WatchGym.Last(kg: 57.5, reps: 7), nil])
    }

    func testAnEmptyWorkoutStartsWithItsFirstExercise() {
        var sheet = GymDay(date: "2026-11-02", values: [], cancelled: nil)
        sheet.ensureHeader(date: "2026-11-02")
        let empty = WatchGym(sheet, date: "2026-11-02", restSets: 75, restExercises: 120)
        XCTAssertTrue(empty.exercises.isEmpty)
        // Nothing to do yet is not done: the summary waits for a set.
        XCTAssertFalse(empty.allDone)
        sheet.apply(WatchGym.Change(date: "2026-11-02", kind: .addExercise, exercise: 0,
                                    option: WatchGym.Option(name: "Bench Press", shown: "Bench press", kg: 60, sets: 3, reps: "8")))
        XCTAssertEqual(sheet.exercises.map(\.name), ["Bench Press"])
        XCTAssertEqual(sheet.exercises[0].sets.count, 3)
        // Other changes still need an exercise at that place.
        let before = sheet.values
        sheet.apply(WatchGym.Change(date: "2026-11-02", kind: .removeExercise, exercise: 3))
        XCTAssertEqual(sheet.values, before)
    }

    func testANewRecordIsTodaysBestPastTheBestBefore() {
        var gym = WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120)
        gym.exercises[0].record = WatchGym.Last(kg: 60, reps: 8)
        // Seated row was never done before: no record however heavy.
        gym.exercises[1].record = nil
        let bench = gym.exercises[0].lifts
        gym.update(row: bench[0].row) { $0.kg = 60; $0.reps = 8; $0.done = true }
        XCTAssertTrue(gym.newRecords.isEmpty)
        gym.update(row: bench[1].row) { $0.kg = 62.5; $0.reps = 8; $0.done = true }
        gym.update(row: gym.exercises[1].lifts[0].row) { $0.kg = 80; $0.reps = 10; $0.done = true }
        XCTAssertEqual(gym.newRecords, [WatchGym.NewRecord(name: "Bench Press", title: gym.exercises[0].title, set: WatchGym.Last(kg: 62.5, reps: 8))])
    }

    /// A plan built again on the watch keeps what only the iPhone knows.
    func testTheZonesAndTheFirstWorkoutStayWithARebuiltPlan() {
        var old = WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120)
        old.zoneLows = [95, 120, 140]
        old.first = true
        var fresh = WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120)
        fresh.keepInfo(from: old)
        XCTAssertEqual(fresh.zoneLows, [95, 120, 140])
        XCTAssertEqual(fresh.first, true)
        // An older iPhone's plan without them still reads.
        XCTAssertNil(WatchGym(day(), date: "2026-11-01", restSets: 75, restExercises: 120).encoded().flatMap(WatchGym.decode)?.zoneLows)
    }

    /// A gym past midnight: the copy the watch's sets go to takes the iPhone's too.
    func testAWorkoutPastMidnightKeepsTheIPhonesSets() {
        let bridge = WatchBridge.shared, date = "2026-11-01", before = bridge.gymDays[date]
        defer { bridge.gymDays[date] = before }
        let older = day()
        var newer = older
        newer.appendExercise("Lat Pulldown", suggestion: GymSuggestion(warmups: [], work: [GymSuggestion.Planned(kg: 50, reps: 10)], line: ""))
        bridge.gymDays[date] = older
        bridge.gymSaved(newer, date: date)
        XCTAssertEqual(bridge.gymDays[date]?.values, newer.values)
    }
}
