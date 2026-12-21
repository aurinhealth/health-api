import XCTest
@testable import Aurin

/// Today's Warm-up before and Stretching after a ride, run or swim (design v5 of 2026-12-21).
final class SportRoutineTests: XCTestCase {
    private let routine = GymStretching(minutes: 5, items: [
        .init(id: "a", name: "A", seconds: 30, sides: false),
        .init(id: "b", name: "B", seconds: 30, sides: true),
        .init(id: "c", name: "C", seconds: 30, sides: false)
    ])

    private func workout(_ sport: String, time: String?, status: String) -> TodaySnapshot.PlanItem {
        TodaySnapshot.PlanItem(kind: "workout", time: time, title: sport + " " + status, detail: nil, done: status == "done", sport: sport, status: status)
    }

    private func today(_ plan: [TodaySnapshot.PlanItem], bedtime: String? = "22:30") -> TodaySnapshot {
        var today = DemoData.today
        today.plan = plan + (bedtime.map { [TodaySnapshot.PlanItem(kind: "bedtime", time: $0, title: "Bed", detail: nil, done: false)] } ?? [])
        today.sportRoutines = ["ride": .init(warmup: routine, stretching: routine), "run": .init(warmup: routine, stretching: routine)]
        return today
    }

    /// The rows from "now" or a routine on, in short.
    private func order(_ today: TodaySnapshot, now: Int?, past: Bool = false) -> [String] {
        DayTimelineRows.make(today, now: now, past: past).compactMap {
            switch $0 {
            case .now: return "now"
            case .workout(let item): return item.title
            case .routine(let r): return r.kind.id + " " + r.sport + (r.start.map { " \($0)" } ?? "")
            default: return nil
            }
        }
    }

    func testWarmupIsRightAboveItsPlannedWorkout() {
        let ride = workout("ride", time: "17:30", status: "planned")
        XCTAssertEqual(order(today([ride]), now: 15 * 60), ["now", "warmup ride 1045", "ride planned"])
        // Its start has passed: both above "now".
        XCTAssertEqual(order(today([ride]), now: 18 * 60), ["warmup ride 1045", "ride planned", "now"])
        XCTAssertEqual(order(today([workout("ride", time: nil, status: "planned")]), now: 15 * 60), ["now", "warmup ride", "ride planned"])
    }

    func testNoWarmupForMissedGymOrASportTurnedOff() {
        XCTAssertEqual(order(today([workout("ride", time: "09:00", status: "missed")]), now: 15 * 60), ["ride missed", "now"])
        XCTAssertEqual(order(today([workout("strength", time: "17:30", status: "planned")]), now: 15 * 60), ["now", "strength planned"])
        XCTAssertEqual(order(today([workout("swim", time: "17:30", status: "planned")]), now: 15 * 60), ["now", "swim planned"])
        // Not on another day.
        XCTAssertEqual(order(today([workout("ride", time: "17:30", status: "planned")]), now: nil), ["ride planned"])
    }

    func testStretchingIsRightBelowNowUntilBedtime() {
        let plan = [workout("ride", time: "07:30", status: "done"), workout("run", time: "17:30", status: "planned")]
        XCTAssertEqual(order(today(plan), now: 9 * 60), ["ride done", "now", "stretching ride", "warmup run 1045", "run planned"])
        XCTAssertFalse(order(today(plan), now: 22 * 60 + 30).contains("stretching ride"))
        XCTAssertTrue(order(today(plan, bedtime: nil), now: 23 * 60 + 50).contains("stretching ride"))
        // Bedtime after midnight is still ahead at 23:00.
        XCTAssertTrue(order(today(plan, bedtime: "00:30"), now: 23 * 60).contains("stretching ride"))
    }

    func testTwoWorkoutsHaveTheirOwnRows() {
        let plan = [workout("ride", time: "07:30", status: "done"), workout("run", time: "08:40", status: "done")]
        let rows = DayTimelineRows.make(today(plan), now: 10 * 60)
        XCTAssertEqual(order(today(plan), now: 10 * 60), ["ride done", "run done", "now", "stretching ride", "stretching run"])
        XCTAssertEqual(Set(rows.map(\.id)).count, rows.count)
    }

    func testStatesAreKeptPerWorkoutKindAndDay() {
        let ride = workout("ride", time: "07:30", status: "done")
        let one = SportRoutine(kind: .stretching, sport: "ride", workout: ride.id, date: "2026-12-21", routine: routine)
        let other = SportRoutine(kind: .stretching, sport: "ride", workout: "another", date: "2026-12-21", routine: routine)
        let warmup = SportRoutine(kind: .warmup, sport: "ride", workout: ride.id, date: "2026-12-21", routine: routine)
        var log = ""
        XCTAssertEqual(one.state(log), .open)
        log = SportRoutineLog.adding("a", to: one, in: log)
        XCTAssertEqual(one.state(log), .partly(1))
        XCTAssertEqual(one.done(log), ["a"])
        XCTAssertEqual([other.state(log), warmup.state(log)], [.open, .open])
        log = SportRoutineLog.skipping(one, true, in: log)
        XCTAssertEqual(one.state(log), .skipped)
        // Undo brings back what was done.
        log = SportRoutineLog.skipping(one, false, in: log)
        XCTAssertEqual(one.state(log), .partly(1))
        for id in ["b", "c", "c"] { log = SportRoutineLog.adding(id, to: one, in: log) }
        XCTAssertEqual(one.state(log), .done)
    }

    /// The same ride from the watch first and then from Intervals.icu gets another id.
    func testTheSameWorkoutFromAnotherSourceKeepsItsState() {
        let row = { (workout: String, sport: String, at: Int?) in
            SportRoutine(kind: .stretching, sport: sport, workout: workout, date: "2026-12-21", routine: self.routine, workoutStart: at)
        }
        let log = SportRoutineLog.skipping(row("session|watch", "ride", 450), true, in: "")
        XCTAssertEqual(row("session|intervals", "ride", 452).state(log), .skipped)
        XCTAssertEqual(SportRoutineLog.skipping(row("session|intervals", "ride", 452), false, in: log), SportRoutineLog.skipping(row("session|watch", "ride", 450), false, in: log))
        XCTAssertEqual(row("session|evening", "ride", 1080).state(log), .open)
        XCTAssertEqual(row("session|brick", "run", 452).state(log), .open)
        XCTAssertEqual(row("session|untimed", "ride", nil).state(log), .open)
    }

    func testTheLogKeepsOnlyTheLastDays() {
        let old = SportRoutine(kind: .warmup, sport: "ride", workout: "w", date: "2026-12-01", routine: routine)
        let new = SportRoutine(kind: .warmup, sport: "ride", workout: "w", date: "2026-12-21", routine: routine)
        let log = SportRoutineLog.adding("a", to: new, in: SportRoutineLog.adding("a", to: old, in: ""))
        XCTAssertEqual(old.state(log), .open)
        XCTAssertEqual(new.state(log), .partly(1))
    }

    func testTheServersAnswer() throws {
        let json = #"{"ride":{"warmup":{"minutes":5,"seconds":275,"items":[{"id":"bridge","name":"Glute bridge","seconds":30,"sides":false,"rounds":1,"steps":[],"photos":[]}]}}}"#
        let answer = try JSONDecoder().decode([String: SportRoutines].self, from: Data(json.utf8))
        XCTAssertEqual(answer["ride"]?.warmup?.items.first?.id, "bridge")
        XCTAssertNil(answer["ride"]?.stretching)
    }

    /// The values in Settings: "Ride, Run, Gym", "All sports", "Off".
    func testSettingsValue() {
        let on = { (sports: [String]) in GymRoutineKind.sportsValue { sports.contains($0) } }
        XCTAssertEqual(on([]), L10n.tr("Vypnuto"))
        XCTAssertEqual(on(["ride", "run", "swim", "strength"]), L10n.tr("Všechny sporty"))
        XCTAssertEqual(on(["strength", "ride"]), [L10n.tr("Kolo"), L10n.tr("Posilovna")].joined(separator: ", "))
    }
}
