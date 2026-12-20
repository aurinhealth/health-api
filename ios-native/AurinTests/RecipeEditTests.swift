import XCTest
@testable import Aurin

/// Own recipes can be changed (audit F17) and say when their sums miss values (F11).
final class RecipeEditTests: XCTestCase {
    private let json = """
    {"id":"r1","name":"Kaše","servings":2,"incomplete":true,"calories":440,
     "ingredients":[{"name":"Vločky","quantity":80,"unit":"g","calories":300,"protein_g":10,"carbs_g":48,"fat_g":6,"fiber_g":8},
                    {"name":"Vejce","quantity":2,"unit":"piece","calories":140,"protein_g":12,"carbs_g":1,"fat_g":10,"incomplete":true}]}
    """

    func testAnIngredientComesBackAsTheFoodItWasMadeFrom() throws {
        let recipe = try JSONDecoder().decode(FoodRecipe.self, from: Data(json.utf8))
        XCTAssertEqual(recipe.incomplete, true)
        let oats = try XCTUnwrap(recipe.ingredients?[0].product)
        XCTAssertFalse(oats.perPortion)
        XCTAssertEqual(oats.calories_100g, 375)
        XCTAssertEqual(oats.kcal(for: 80), 300)
        XCTAssertEqual(oats.fiber_100g, 10)
        XCTAssertNil(oats.salt_100g)
        let eggs = try XCTUnwrap(recipe.ingredients?[1].product)
        XCTAssertTrue(eggs.perPortion)
        XCTAssertEqual(eggs.kcal(for: 2), 140)
        XCTAssertEqual(recipe.ingredients?[1].incomplete, true)
    }

    func testAFoodWithoutAllMainValuesMakesTheRecipeIncomplete() {
        let full = FoodProduct(name: "Rýže", calories_100g: 350, protein_100g: 7, carbs_100g: 78, fat_100g: 1, nutrition_basis: "g")
        var partial = full
        partial.fat_100g = nil
        XCTAssertFalse(RecipeEditorView.lacksValues(full))
        XCTAssertTrue(RecipeEditorView.lacksValues(partial))
    }
}
