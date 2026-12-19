import XCTest
@testable import Aurin

/// The Food screen reads what the server says a new user is missing and why a
/// heavy training week keeps more energy (app audit F20, src/app-food.js).
final class FoodMissingTextTests: XCTestCase {
    private let macros = #"{"carbs":{"eaten":0,"target":null},"protein":{"eaten":0,"target":null},"fat":{"eaten":0,"target":null}}"#
    private let water = #"{"ml":0,"target":2600,"entries":0}"#

    func testMissingTextAndHeavyTrainingAreRead() throws {
        let json = #"{"date":"2026-10-08","kcal":0,"target":null,"trainingBonus":null,"sentence":null,"macros":\#(macros),"meals":[],"water":\#(water),"missingText":"Add your weight to get a target.","heavyTraining":"Heavy training needs fuel."}"#
        let food = try JSONDecoder().decode(FoodSnapshot.self, from: Data(json.utf8))
        XCTAssertEqual(food.missingText, "Add your weight to get a target.")
        XCTAssertEqual(food.heavyTraining, "Heavy training needs fuel.")
    }

    func testOlderServerWithoutThemStillDecodes() throws {
        let json = #"{"date":"2026-10-08","kcal":0,"target":null,"trainingBonus":null,"sentence":null,"macros":\#(macros),"meals":[],"water":\#(water)}"#
        let food = try JSONDecoder().decode(FoodSnapshot.self, from: Data(json.utf8))
        XCTAssertNil(food.missingText)
        XCTAssertNil(food.heavyTraining)
    }
}
