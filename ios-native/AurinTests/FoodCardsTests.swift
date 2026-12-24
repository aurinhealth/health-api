import XCTest
@testable import Aurin

/// The words and bars of Food's Today and This week cards and the Nutrients page
/// (approved screens food-today, week-card and nutrients).
final class FoodCardsTests: XCTestCase {
    private func day(_ eaten: Double, workouts: Double = 0, planned: Double = 0, base: Double = 2100, past: Bool = false) -> FoodDaySum {
        FoodDaySum(eaten: eaten, target: base + workouts + planned, workouts: workouts, planned: planned, past: past)!
    }

    func testTheDaySaysItsVerdict() {
        XCTAssertEqual(day(2639, workouts: 550).verdict, .onTarget)
        XCTAssertEqual(day(420, planned: 550).verdict, .left(2230))
        XCTAssertEqual(day(3066, workouts: 550).verdict, .over(416))
        XCTAssertEqual(day(420).verdict, .left(1680))
        // A day gone by has nothing left to eat.
        XCTAssertEqual(day(1500, past: true).verdict, .under(600))
        XCTAssertEqual(day(0, past: true).verdict, .notLogged)
        XCTAssertEqual(day(0).verdict, .left(2100))
        XCTAssertNil(FoodDaySum(eaten: 500, target: nil, workouts: 0, planned: 0, past: false))
        XCTAssertNil(FoodDaySum(eaten: 500, target: 0, workouts: 0, planned: 0, past: false))
    }

    func testTheBarFillsBaseThenTraining() {
        XCTAssertEqual(day(1050, planned: 550).parts.map(\.kind), [.base, .planned])
        XCTAssertEqual(day(1050, planned: 550).parts.map(\.filled), [0.5, 0])
        XCTAssertEqual(day(2375, workouts: 550).parts.map(\.filled), [1, 0.5])
        let over = day(3066, workouts: 300, planned: 250).parts
        XCTAssertEqual(over.map(\.kind), [.base, .done, .planned, .over])
        XCTAssertEqual(over.map(\.size), [2100, 300, 250, 416])
        // Slightly past the target is still on target: no amber.
        XCTAssertEqual(day(2150).parts.map(\.kind), [.base])
        // More training than the target never makes a negative base.
        XCTAssertEqual(FoodDaySum(eaten: 0, target: 500, workouts: 800, planned: 100, past: false)?.parts.map(\.size), [500])
    }

    private func week(_ eaten: [Double?], today: String = "2026-10-08") -> FoodWeekSum {
        let dates = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"]
        let days = dates.enumerated().map { i, date in FoodWeek.Day(date: date, target: 2500, eaten: i < eaten.count ? eaten[i] : nil, minimum: 1900) }
        return FoodWeekSum(WeekPage(FoodWeek(start: dates[0], end: dates[6], today: today, target: 17500, base: 17500, exercise: 0, eaten: 0, days: days))!)
    }

    func testTheWeekSaysItsVerdict() {
        let morning = week([2500, 2520, 2480, 420])
        XCTAssertEqual(morning.verdict, .onTrack)
        XCTAssertEqual(morning.advice, .perDay(2500))
        XCTAssertEqual(morning.bars.map(\.fill), [.eaten, .eaten, .eaten, .part(420.0 / 2500), .ahead, .ahead, .ahead])
        XCTAssertEqual(morning.behind, 4)
        XCTAssertEqual(morning.bars[3].kcal, 420)

        let empty = week([nil, nil, nil, 0])
        XCTAssertEqual(empty.verdict, .startsToday)
        XCTAssertEqual(empty.bars.map(\.fill), [.empty, .empty, .empty, .ahead, .ahead, .ahead, .ahead])
        XCTAssertEqual(empty.behind, 3)
        XCTAssertFalse(empty.logged)

        XCTAssertEqual(week([2700, 2700, 2700, 500]).verdict, .over(600))
        XCTAssertEqual(week([2300, 2300, 2300, 500]).verdict, .under(600))
    }

    func testTodayPastItsTargetCountsAtOnce() {
        // The Today card says 416 over: the week never says "on track" beside it.
        let over = week([2490, 2490, 2490, 2916])
        XCTAssertEqual(over.verdict, .over(386))
        XCTAssertEqual(over.advice, .perDay(2370))
        XCTAssertEqual(over.bars[3].fill, .eaten)
        // Within 3 % it is on target, and one still to eat changes nothing.
        XCTAssertEqual(week([2490, 2490, 2490, 2560]).verdict, .onTrack)
        XCTAssertEqual(week([2490, 2490, 2490, 2400]).advice, .perDay(2500))
        let sunday = week([2500, 2500, 2500, 2500, 2500, 2500, 2916], today: "2026-10-11")
        XCTAssertEqual(sunday.verdict, .over(416))
        XCTAssertEqual(sunday.advice, .complete)
    }

    func testAWeekWithoutAFullDaySaysSo() {
        XCTAssertEqual(week([420, 430, 410, 400]).verdict, .noFullDay)
        XCTAssertEqual(week([420, 430], today: "2026-10-14").verdict, .noFullDay)
        // Monday has nothing behind it yet.
        XCTAssertEqual(week([420], today: "2026-10-05").verdict, .onTrack)
    }

    func testTheEndsOfTheWeek() {
        let days: [Double?] = [2500, 2500, 2500, 2500, 2500, 2500]
        XCTAssertEqual(week(days + [600], today: "2026-10-11").advice, .today(2500))
        XCTAssertEqual(week(days + [2490], today: "2026-10-11").advice, .complete)
        // A week gone by and one ahead.
        XCTAssertEqual(week(days + [2500], today: "2026-10-14").advice, .complete)
        XCTAssertEqual(week(days + [2500], today: "2026-10-14").behind, 7)
        XCTAssertEqual(week([nil], today: "2026-10-14").verdict, .notLogged)
        XCTAssertEqual(week([nil], today: "2026-10-01").verdict, .planned(17500))
        XCTAssertEqual(week([nil], today: "2026-10-01").behind, 0)
    }

    func testNutrientsAreSortedByWhatIsLow() {
        let item = { (key: String, eaten: Double, target: Double?, limit: Bool, known: Bool) in
            NutrientItem(key: key, name: key, unit: "mg", group: "vit", eaten: eaten, target: target, limit: limit, known: known)
        }
        let list = NutrientsList([item("vite", 9.1, 13, false, true), item("vitd", 3.8, 15, false, true), item("b12", 4.2, 4, false, true),
                                  item("vitk", 63, 70, false, true), item("salt", 6, 5, true, true), item("fol", 0, 330, false, false)], group: "vit")
        XCTAssertEqual(list.low.map(\.key), ["vitd", "vite"])
        XCTAssertEqual(list.full.map(\.key), ["b12", "vitk"])
        XCTAssertEqual(list.limits.map(\.key), ["salt"])
        XCTAssertEqual(list.missing.map(\.key), ["fol"])
        XCTAssertEqual(list.met.count, 2)
        XCTAssertEqual(list.met.of, 4)
    }

    @MainActor func testEveryNutrientHasAPicture() {
        for item in DemoData.nutrients.items { XCTAssertNotNil(FoodThumb.image(item.picture), item.key) }
    }
}
