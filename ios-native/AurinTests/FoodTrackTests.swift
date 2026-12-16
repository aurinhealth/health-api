import Foundation
import XCTest
@testable import Aurin

final class FoodTrackTests: XCTestCase {
    func testOnlyCloseFoodBuild() {
        XCTAssertEqual(APIClient.foodTrack("688.2"), "688.2")
        for build in ["688", "688.1", "688.20", "1.1.2", "abc.2", ""] {
            XCTAssertNil(APIClient.foodTrack(build))
        }
        XCTAssertNil(APIClient.foodTrack(nil))
    }

    private func sample<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }

    func testBatchAndSingleServingUseTheSameFactorsAsTheDiary() throws {
        let row = try sample(LibraryRecipe.self, """
        {"id":"fixture","title":"Bowl","batch":{"from":"2026-12-17","cook":"2026-12-16","days":4},
         "portion":{"side":2,"proteinFactor":1.5,"kcal":700,"carbs":84,"protein":58,"fat":12}}
        """)
        let detail = try sample(LibraryRecipeDetail.self, """
        {"id":"fixture","title":"Bowl","servings_base":1,"one_pot":false,
         "waterBindings":[{"step":"Rice in 140 ml water for 15 minutes","token":"140 ml water","ml":140,"side":true}],
         "components":[{"role":"carb","items":[{"name":"Rice","display":"Rice 70 g","grams":70}]}],
         "nutrition_per_serving":{"fibre":3,"salt":1,"sugar_g":2},
         "nutrition_per_component":[{"role":"carb","fibre":2,"salt":0,"sugar_g":1},
         {"role":"protein","fibre":1,"salt":1,"sugar_g":1}]}
        """)
        let today = RecipeAmounts(detail, row: row, cooking: false, servings: 16, people: 4, manual: false)
        XCTAssertEqual(today.step("Rice in 140 ml water for 15 minutes"), "Rice in 280 ml water for 15 minutes")
        XCTAssertEqual(today.protein, 1.5)
        let batch = RecipeAmounts(detail, row: row, cooking: true, servings: 16, people: 4, manual: false)
        XCTAssertEqual(batch.whole,16)
        XCTAssertEqual(batch.protein,16.5)
        XCTAssertEqual(batch.carb,5)
        let logged = detail.product(row.portion)
        XCTAssertEqual(logged.fiber_100g,5.5)
        XCTAssertEqual(logged.sugars_100g,3.5)
        XCTAssertEqual(logged.salt_100g,1.5)
        XCTAssertEqual(logged.catalog_key,"aurin-recipe:fixture")
    }

    func testOnePotAndShoppingChanges() throws {
        let row = try sample(LibraryRecipe.self, """
        {"id":"pot","title":"Stew","batch":{"from":"2026-12-17","cook":"2026-12-16","days":4},
         "portion":{"whole":1.25},"wholeDelta":0.5}
        """)
        let detail = try sample(LibraryRecipeDetail.self, """
        {"id":"pot","title":"Stew","one_pot":true,"servings_base":2}
        """)
        let amount = RecipeAmounts(detail, row:row, cooking:true, servings:16, people:4, manual:false)
        XCTAssertEqual(amount.whole,8.25)
        XCTAssertEqual(amount.carb,amount.whole)
        XCTAssertEqual(amount.protein,amount.whole)
    }
}
