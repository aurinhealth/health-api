import XCTest
@testable import Aurin

/// Apple Health gets the water of every drink logged in Aurin, by its share of
/// water, and none of what another app wrote there (app audit F16).
final class DrinkWaterExportTests: XCTestCase {
    @MainActor func testEveryOwnDrinkCountsByItsWater() {
        let drinks = [
            FoodSnapshot.Drink(id: 1, kind: "water", ml: 500, hydrationMl: 500, time: "08:00"),
            FoodSnapshot.Drink(id: 2, kind: "tea", ml: 300, hydrationMl: 300, time: "10:00"),
            FoodSnapshot.Drink(id: 3, kind: "coffee", ml: 200, hydrationMl: 100, time: "11:00"),
            FoodSnapshot.Drink(id: 4, kind: "water", ml: 250, hydrationMl: 250, time: "12:00", app: "Waterllama"),
            FoodSnapshot.Drink(id: 5, kind: "water", ml: 100, hydrationMl: nil, time: "13:00")
        ]
        XCTAssertEqual(AppleHealthExport.waterOf(drinks), 1000)
    }
}
