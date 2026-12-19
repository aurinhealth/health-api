import XCTest
@testable import Aurin

/// Food read from a coach message (audit F19).
final class FoodDraftTests: XCTestCase {
    func testAPortionFoodStartsAtThePortionsTheServerCounted() throws {
        let json = """
        {"date":"2026-10-03","items":[
          {"name":"sušenka","grams":50,"basis":"portion","portions":2,"product":{"name":"Sušenka","nutrition_basis":"portion","calories_100g":120}},
          {"name":"tyčinka","grams":60,"basis":"portion","product":{"name":"Tyčinka","nutrition_basis":"portion","calories_100g":200}},
          {"name":"rýže","grams":150,"basis":"g","product":{"name":"Rýže","nutrition_basis":"g","calories_100g":130}}]}
        """
        let draft = try JSONDecoder().decode(FoodDraft.self, from: Data(json.utf8))
        XCTAssertEqual(draft.items.map(\.startAmount), [2, 1, 150])
    }
}
