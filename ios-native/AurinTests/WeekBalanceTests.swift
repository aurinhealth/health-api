import XCTest
@testable import Aurin

/// Food → Week: how the days gone by change the rest of the week, and what the page says about it.
final class WeekBalanceTests: XCTestCase {
    /// October 5 to 11, 2026. The day with a ride asks for 4,060 kcal, any other for 2,100.
    private func week(_ eaten: [Double], ride: Int? = nil, today: Int, minimum: Double? = 1890,
                      complete: Set<String> = [], skipped: Set<String> = []) -> WeekBalance {
        WeekBalance(days: eaten.enumerated().map { i, kcal in
            WeekBalance.Input(date: day(i), eaten: kcal, target: i == ride ? 4060 : 2100, minimum: minimum, training: i == ride, logged: kcal > 0)
        }, today: day(today), complete: complete, skipped: skipped)
    }

    private func day(_ i: Int) -> String { String(format: "2026-10-%02d", 5 + i) }

    func testUnderTargetIsSpreadOverTheDaysLeft() {
        let w = week([2100, 1600, 0, 2200, 2140, 2160, 0], ride: 5, today: 5)
        XCTAssertEqual(w.difference, -360)
        XCTAssertEqual(w.days[5].goal, 4240)
        XCTAssertEqual(w.days[6].goal, 2280)
        XCTAssertEqual(w.leftToday, 2080)
        XCTAssertEqual(w.leftThisWeek, 4360)
        XCTAssertEqual(w.leftOut.map(\.date), [day(2)])
        XCTAssertEqual(w.lapsed, 0)
    }

    func testOverTargetNeverCutsATrainingDay() {
        let w = week([2100, 2170, 0, 2200, 2140, 2160, 0], ride: 5, today: 5)
        XCTAssertEqual(w.difference, 210)
        XCTAssertEqual(w.days[5].added, 0)
        XCTAssertEqual(w.days[6].goal, 1890)
        XCTAssertEqual(w.leftThisWeek, 3790)
    }

    func testTheCutStopsAtTheMinimum() {
        let w = week([2900, 2900, 2100, 2100, 2100, 500, 0], today: 5, minimum: 2000)
        XCTAssertTrue(w.days.allSatisfy { $0.goal >= 2000 })
        XCTAssertGreaterThan(w.lapsed, 0)
        // Without a known minimum nothing is cut at all.
        XCTAssertTrue(week([2900, 2900, 2100, 2100, 2100, 500, 0], today: 5, minimum: nil).days.allSatisfy { $0.added == 0 })
    }

    func testWhatIsEatenTodayIsNotTakenBack() {
        let w = week([2900, 2900, 2100, 2100, 2100, 2050, 0], today: 5)
        XCTAssertGreaterThanOrEqual(w.days[5].goal, 2050)
    }

    func testAtMost210ADayAndTheRestLapses() {
        let w = week([1800, 1800, 0, 1800, 2100, 2040, 0], today: 5)
        XCTAssertEqual(w.difference, -900)
        XCTAssertEqual(w.days[5].goal, 2310)
        XCTAssertEqual(w.days[6].goal, 2310)
        XCTAssertEqual(w.lapsed, 480)
        XCTAssertEqual(w.leftToday, 270)
    }

    func testASmallNewDifferenceChangesNothing() {
        let w = week([2100, 1960, 0, 2100, 2080, 0, 0], today: 5)
        XCTAssertEqual(w.difference, -160)
        XCTAssertTrue(w.days.allSatisfy { $0.added == 0 })
        XCTAssertTrue(w.onTrack)
    }

    func testAChangeAlreadyShownStaysUntilItIsMadeUp() {
        let w = week([2100, 1600, 0, 2200, 2140, 4240, 680], ride: 5, today: 6)
        XCTAssertEqual(w.difference, -180)
        XCTAssertEqual(w.days[6].goal, 2280)
        XCTAssertEqual(w.leftToday, 1600)
    }

    func testAPartialDayWaitsForTheAnswer() {
        let eaten: [Double] = [2100, 1600, 680, 2200, 2140, 2160, 0]
        let asked = week(eaten, ride: 5, today: 5)
        XCTAssertEqual(asked.partial?.date, day(2))
        XCTAssertEqual(asked.difference, -360)
        let whole = week(eaten, ride: 5, today: 5, complete: [day(2)])
        XCTAssertNil(whole.partial)
        XCTAssertEqual(whole.difference, -1780)
        let left = week(eaten, ride: 5, today: 5, skipped: [day(2)])
        XCTAssertNil(left.partial)
        XCTAssertEqual(left.difference, -360)
    }

    /// Food added on Tuesday was made up and more: a small overshoot takes nothing off.
    func testAChangeDoesNotTurnRoundForASmallDifference() {
        let w = week([1800, 2550, 0, 0, 0, 0, 0], today: 2)
        XCTAssertEqual(w.difference, 150)
        XCTAssertTrue(w.days[2...].allSatisfy { $0.added == 0 })
    }

    func testMondayStartsClean() {
        let w = week([0, 0, 0, 0, 0, 0, 0], today: 0)
        XCTAssertEqual(w.difference, 0)
        XCTAssertEqual(w.leftToday, 2100)
        XCTAssertTrue(w.changed.isEmpty)
    }

    /// The week's extra is an offer: a day at its own target is right as well.
    func testADayAtItsOwnTargetIsOnTarget() {
        let w = week([1800, 1800, 0, 1800, 2100, 2040, 0], today: 5)
        XCTAssertEqual(w.days[4].goal, 2310)
        XCTAssertTrue(w.days[4].hit)
        XCTAssertEqual(w.days[0].off, -300)
    }

    func testAnswersAreKeptByDay() {
        var text = WeekDayAnswers.setting(day(2), counts: false, in: "")
        text = WeekDayAnswers.setting(day(1), counts: true, in: text)
        XCTAssertEqual(WeekDayAnswers.read(text).skipped, [day(2)])
        XCTAssertEqual(WeekDayAnswers.read(text).complete, [day(1)])
        text = WeekDayAnswers.setting(day(2), counts: nil, in: text)
        XCTAssertTrue(WeekDayAnswers.read(text).skipped.isEmpty)
    }

    @MainActor func testTheAnswersGoWithTheAccount() {
        XCTAssertTrue(SettingsBackup.kept(WeekDayAnswers.key))
    }

    func testTheSampleWeekAddsUp() throws {
        let week = DemoData.foodWeek, days = try XCTUnwrap(week.days)
        XCTAssertEqual(days.reduce(0) { $0 + ($1.eaten ?? 0) }, week.eaten)
        XCTAssertEqual(days.reduce(0) { $0 + ($1.target ?? 0) }, week.target)
        let page = try XCTUnwrap(WeekPage(week))
        XCTAssertEqual(page.base, 2300)
        XCTAssertEqual(page.averages?.days, 3)
        XCTAssertEqual(page.waterDays.met, 2)
        XCTAssertEqual(page.sport, "Trénink")
        XCTAssertEqual(page.headline?.day.date, "2026-10-08")
    }

    /// Yesterday's copy, opened after midnight without signal.
    func testAKeptWeekMovesToTheNewToday() throws {
        let days = (0..<7).map { FoodWeek.Day(date: day($0), target: 2100, eaten: $0 < 2 ? 2100 : $0 == 2 ? 0 : nil, minimum: 1890) }
        let kept = FoodWeek(start: day(0), end: day(6), today: day(2), target: 14700, base: 14700, exercise: 0, eaten: 4200, days: days)
        let page = try XCTUnwrap(WeekPage(kept, today: day(3)))
        XCTAssertEqual(page.balance.todayIndex, 3)
        XCTAssertEqual(page.balance.days[2].state, .empty)
        let waiting = OutboxOverlay(kind: .food, date: day(2), kcal: 1900)
        XCTAssertEqual(WeekPage(kept.with([waiting]), today: day(3))?.balance.days[2].state, .complete)
    }

    /// A food logged in the day's sheet counts in the week at once.
    func testAChangedDayCountsAtOnce() throws {
        let week = DemoData.foodWeek
        var food = DemoData.food(try XCTUnwrap(week.days?[2]))
        XCTAssertEqual(WeekPage(week, live: [food.date: food])?.balance.days[2].eaten, 2450)
        food = DemoData.food(FoodWeek.Day(date: "2026-10-07", target: 2650, eaten: 2850))
        XCTAssertEqual(WeekPage(week, live: [food.date: food])?.balance.difference, 180)
    }

    /// Days gone by show their own target; the change is for today and the days ahead.
    func testADayGoneByShowsItsOwnTarget() throws {
        func page(_ today: String) throws -> WeekPage {
            let eaten: [Double?] = [2100, 1600, nil, 2200, 2140, 2160, nil]
            let days = eaten.enumerated().map { i, kcal in
                FoodWeek.Day(date: day(i), target: 2100, eaten: kcal, minimum: 1890)
            }
            return try XCTUnwrap(WeekPage(FoodWeek(start: day(0), end: day(6), today: today, target: 14700, base: 14700,
                                                   exercise: 0, eaten: 0, days: days)))
        }
        let open = try page(day(5))
        XCTAssertNotEqual(open.balance.days[3].added, 0)
        XCTAssertTrue(open.peaks[..<5].allSatisfy { !$0.adjusted && $0.goal == 2100 })
        XCTAssertTrue(open.peaks[5].adjusted)
        XCTAssertTrue(try page("2026-10-19").peaks[3].adjusted)
    }

    func testWhatTheCardSays() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        func words(_ eaten: [Double?], today: Int) throws -> WeekWords {
            let days = eaten.enumerated().map { i, kcal in
                FoodWeek.Day(date: day(i), target: i == 5 ? 4060 : 2100, eaten: kcal, minimum: 1890,
                             workouts: i == 5 ? [.init(kind: "done", type: "Ride", minutes: 252, kcal: 1960)] : nil)
            }
            return WeekWords(page: try XCTUnwrap(WeekPage(FoodWeek(start: day(0), end: day(6), today: day(today), target: 16660, base: 14700,
                                                                   exercise: 1960, eaten: 0, days: days))))
        }
        let under = try words([2100, 1600, nil, 2200, 2140, 2160, nil], today: 5)
        XCTAssertEqual(under.head, "Week: 360 kcal under target")
        XCTAssertEqual(under.advice, "We added 180 kcal each to today and Sunday to catch up.")
        XCTAssertEqual(under.note, "Based on 4 fully logged days. Wednesday isn't counted.")
        let over = try words([2100, 2170, nil, 2200, 2140, 2160, nil], today: 5)
        XCTAssertEqual(over.advice, "We took 210 kcal off Sunday. Training days stay the same.")
        XCTAssertEqual(try words([0, nil, nil, nil, nil, nil, nil], today: 0).head, "Week starts today")
        XCTAssertEqual(try words([2100, 1600, nil, 2200, 2140, 4240, 2100], today: 9).advice, "14,380 of 14,560 kcal, 6 logged days")
    }
}
