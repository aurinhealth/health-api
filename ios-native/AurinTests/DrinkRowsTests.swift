import XCTest
@testable import Aurin

@MainActor
final class DrinkRowsTests: XCTestCase {
    func testTheWeekHasSevenBarsAndTheDaysAheadAreEmpty() throws {
        let week = try XCTUnwrap(DrinkWeek(DemoData.foodWeek, live: nil, today: "2026-10-08"))
        XCTAssertEqual(week.days.map(\.share), [1, 1, 0.84, 0.6, nil, nil, nil])
        XCTAssertEqual(week.days.map(\.today), [false, false, false, true, false, false, false])
    }

    /// A drink just added is in the bar before the server's week knows it.
    func testTheDayOnScreenCountsAsItIsNow() throws {
        let none = FoodSnapshot.Amount(eaten: 0, target: nil)
        let food = FoodSnapshot(date: "2026-10-08", kcal: 0, target: nil, trainingBonus: nil, sentence: nil,
                                macros: FoodSnapshot.Macros(carbs: none, protein: none, fat: none),
                                meals: [], water: FoodSnapshot.Water(ml: 2500, target: 2500, entries: 5))
        let week = try XCTUnwrap(DrinkWeek(DemoData.foodWeek, live: food, today: "2026-10-08"))
        XCTAssertEqual(week.days[3], DrinkWeek.Day(share: 1, today: true))
    }

    func testNoWeekKeptMeansNoBars() {
        XCTAssertNil(DrinkWeek(nil, live: nil, today: "2026-10-08"))
    }

    func testTheShelfShowsThreeDifferentDrinks() {
        let shelf = [DrinkPreset(kind: "water", ml: 330), DrinkPreset(kind: "water", ml: 750), DrinkPreset(kind: "coffee", ml: 200),
                     DrinkPreset(kind: "tea", ml: 250), DrinkPreset(kind: "beer", ml: 500)]
        XCTAssertEqual(DrinkShelfIcons.kinds(shelf), ["water", "coffee", "tea"])
    }
}
