import XCTest
@testable import Aurin

/// The week's change of the daily target: what the requests carry and what Food, Today and Settings make of the answer.
final class WeekTargetTests: XCTestCase {
    /// October 5 to 11, 2026, 2,100 kcal a day.
    private func week(_ eaten: [Double?], today: Int, minimum: Double? = 1600) -> FoodWeek {
        let days = eaten.enumerated().map { i, kcal in FoodWeek.Day(date: day(i), target: 2100, eaten: kcal, minimum: minimum) }
        return FoodWeek(start: day(0), end: day(6), today: day(today), target: 14700, base: 14700, exercise: 0, eaten: 0, days: days)
    }

    private func day(_ i: Int) -> String { String(format: "2026-10-%02d", 5 + i) }

    private func defaults() throws -> UserDefaults {
        let name = "week-target-" + UUID().uuidString
        addTeardownBlock { UserDefaults().removePersistentDomain(forName: name) }
        return try XCTUnwrap(UserDefaults(suiteName: name))
    }

    func testTodayAndTheDaysAheadCarryTheChange() {
        let under = week([2100, 1600, nil, 2200, 2140, 0, nil], today: 5)
        XCTAssertEqual(WeekTarget.text(under, answers: "", today: day(5)), day(5) + ":180," + day(6) + ":180")
        XCTAssertEqual(WeekTarget.text(week([2100, 2100, 2100, 2100, 2100, 0, nil], today: 5), answers: "", today: day(5)), "")
        // "Don't count this day" about the short one.
        XCTAssertEqual(WeekTarget.text(under, answers: day(1) + ":0", today: day(5)), "")
        // A week gone by changes nothing.
        XCTAssertEqual(WeekTarget.text(under, answers: "", today: "2026-10-14"), "")
    }

    /// The server lowers a cut by what is eaten, so the header keeps the morning's.
    func testTodaysCutStaysTheMorningsOne() {
        let morning = week([2900, 2900, 2100, 2100, 2100, 0, nil], today: 5)
        let evening = week([2900, 2900, 2100, 2100, 2100, 2050, nil], today: 5)
        let first = { (text: String) in text.split(separator: ",").first.map(String.init) }
        XCTAssertEqual(first(WeekTarget.text(morning, answers: "", today: day(5))), day(5) + ":-210")
        XCTAssertEqual(first(WeekTarget.text(evening, answers: "", today: day(5))), day(5) + ":-210")
        XCTAssertEqual(WeekTarget.text(week([2900, 2900, 2100, 2100, 2100, 0, nil], today: 5, minimum: nil), answers: "", today: day(5)), "")
    }

    func testTheRequestsCarryWhatWasKept() throws {
        let store = try defaults()
        XCTAssertNil(WeekTarget.header(store))
        XCTAssertTrue(WeekTarget.keep("2026-10-10:180", in: store))
        XCTAssertFalse(WeekTarget.keep("2026-10-10:180", in: store))
        XCTAssertEqual(WeekTarget.header(store), "2026-10-10:180")
        XCTAssertTrue(WeekTarget.keep("", in: store))
        XCTAssertNil(WeekTarget.header(store))
        XCTAssertFalse(WeekTarget.keep("", in: store))
        XCTAssertEqual(WeekTarget.withoutCuts("2026-10-10:-210,2026-10-11:180"), "2026-10-11:180")
    }

    func testTheWeekIsAskedForOnceADayAndSoonerWithACut() throws {
        let noon = try XCTUnwrap(DateFormatters.iso().date(from: "2026-10-10")).addingTimeInterval(12 * 3600)
        XCTAssertTrue(WeekTarget.due(savedAt: nil, text: nil, now: noon))
        XCTAssertTrue(WeekTarget.due(savedAt: noon.addingTimeInterval(-13 * 3600), text: nil, now: noon))
        XCTAssertFalse(WeekTarget.due(savedAt: noon.addingTimeInterval(-5 * 3600), text: "2026-10-10:180", now: noon))
        XCTAssertTrue(WeekTarget.due(savedAt: noon.addingTimeInterval(-5 * 3600), text: "2026-10-10:-100", now: noon))
        XCTAssertFalse(WeekTarget.due(savedAt: noon.addingTimeInterval(-3600), text: "2026-10-10:-100", now: noon))
    }

    /// Food's answer has the change in its target already: the week does not add it again.
    func testTheWeekDoesNotCountTheChangeTwice() throws {
        let json = #"{"date":"2026-10-10","kcal":500,"target":2280,"trainingBonus":null,"sentence":null,"weekChange":{"kcal":180,"target":2100},"macros":{"carbs":{"eaten":50,"target":285},"protein":{"eaten":20,"target":150},"fat":{"eaten":10,"target":60},"fiber":{"eaten":3,"target":32}},"meals":[],"water":{"ml":0,"target":2000,"entries":0}}"#
        let food = try JSONDecoder().decode(FoodSnapshot.self, from: Data(json.utf8))
        let goals = DayGoals(food: food)
        XCTAssertEqual(goals.kcal, 2280)
        XCTAssertEqual(goals.ownKcal, 2100)
        XCTAssertEqual(FoodWeek.Day(date: day(5), target: nil, eaten: nil).with(food, today: day(5)).target, 2100)
        let page = try XCTUnwrap(WeekPage(week([2100, 1600, nil, 2200, 2140, 0, nil], today: 5), live: [day(5): food], today: day(5)))
        XCTAssertEqual(page.balance.today?.goal, food.target)
    }
}
