import SwiftUI
import XCTest
@testable import Aurin

/// Food 1.2: "Same as yesterday", another food for a photo's item, and a meal saved as a recipe.
final class FoodShortcutsTests: XCTestCase {
    private func entry(_ id: Int, _ name: String, kcal: Double, amount: String? = "100 g", app: String? = nil, estimate: Bool? = nil) -> FoodSnapshot.Entry {
        var e = FoodSnapshot.Entry(id: id, name: name, time: "07:40", meal: "breakfast", kcal: kcal, protein: 10, carbs: 50, fat: 5, amount: amount, brand: nil)
        e.app = app
        e.estimate = estimate
        return e
    }

    private func day(_ date: String, _ entries: [FoodSnapshot.Entry]) throws -> FoodSnapshot {
        let rows = entries.map { e in
            "{\"id\":\(e.id),\"name\":\"\(e.name)\",\"meal\":\"breakfast\",\"kcal\":\(e.kcal ?? 0)" + (e.app.map { ",\"app\":\"\($0)\"" } ?? "") + "}"
        }.joined(separator: ",")
        let json = "{\"date\":\"\(date)\",\"macros\":{\"carbs\":{},\"protein\":{},\"fat\":{}},\"meals\":[{\"type\":\"breakfast\",\"label\":\"Breakfast\",\"time\":\"07:30\",\"entries\":[\(rows)]}],\"water\":{\"entries\":0}}"
        return try JSONDecoder().decode(FoodSnapshot.self, from: Data(json.utf8))
    }

    // MARK: Same as yesterday

    func testOffersOnlyYesterdaysOwnFoods() throws {
        let oats = entry(1, "Oats", kcal: 300), banana = entry(2, "Banana", kcal: 120)
        XCTAssertEqual(SameAsYesterday.entries(try day("2026-05-11", [oats, banana]), meal: "breakfast", today: "2026-05-12")?.map(\.id), [1, 2])
        XCTAssertNil(SameAsYesterday.entries(try day("2026-05-11", []), meal: "breakfast", today: "2026-05-12"))
        XCTAssertNil(SameAsYesterday.entries(try day("2026-05-11", [oats]), meal: "lunch", today: "2026-05-12"))
        // A copy of another day, and a meal another app will send again.
        XCTAssertNil(SameAsYesterday.entries(try day("2026-05-10", [oats]), meal: "breakfast", today: "2026-05-12"))
        XCTAssertNil(SameAsYesterday.entries(try day("2026-05-11", [oats, entry(3, "Milk", kcal: 60, app: "Yazio")]), meal: "breakfast", today: "2026-05-12"))
        XCTAssertNil(SameAsYesterday.entries(nil, meal: "breakfast", today: "2026-05-12"))
    }

    func testTheLineNamesTwoFoodsThenCounts() {
        let two = [entry(1, "Oats", kcal: 300), entry(2, "Banana", kcal: 120)]
        XCTAssertEqual(SameAsYesterday.line(two), "Oats, banana, 420 kcal")
        let five = two + [entry(3, "Milk", kcal: 60), entry(4, "Honey", kcal: 60), entry(5, "Nuts", kcal: 70)]
        XCTAssertTrue(SameAsYesterday.line(five).hasPrefix("Oats +4 "))
        XCTAssertTrue(SameAsYesterday.line(five).hasSuffix("610 kcal"))
    }

    func testUndoLeavesAFoodChangedSince() {
        let original = entry(7, "Oats", kcal: 300, amount: "80 g")
        let copied = CopiedFood(id: -5, day: "2026-05-12", meal: "breakfast", original: original)
        // The phone's row (no amount yet) and the server's are both the copy.
        XCTAssertTrue(copied.isUntouched(entry(-5, "Oats", kcal: 300, amount: nil)))
        XCTAssertTrue(copied.isUntouched(entry(91, "Oats", kcal: 300, amount: "80 g")))
        XCTAssertFalse(copied.isUntouched(entry(91, "Oats", kcal: 375, amount: "100 g")))
        XCTAssertFalse(copied.isUntouched(entry(91, "Oats, big bowl", kcal: 300, amount: "80 g")))
    }

    @MainActor func testTheCopyGoesIntoTheSameMeal() {
        let item = AppModel.foodCopyItem(entry(7, "Oats", kcal: 300), to: "2026-05-12", meal: "snack_am")
        XCTAssertEqual(item.fields["mealType"], .string("snack_am"))
        XCTAssertEqual(item.overlay?.meal, "snack_am")
        XCTAssertNil(AppModel.foodCopyItem(entry(7, "Oats", kcal: 300), to: "2026-05-12").fields["mealType"])
    }

    // MARK: Another food for a photo's item

    func testGramsStayGramsAndServingsStartAtOne() {
        let pork = PhotoItem(product: FoodProduct(name: "Pork loin", calories_100g: 145, source: "ai-estimate"), amount: 150)
        let chicken = pork.replaced(by: FoodProduct(name: "Chicken breast", calories_100g: 165, source: "catalog"))
        XCTAssertEqual(chicken.amount, 150)
        XCTAssertNil(chicken.was)
        XCTAssertFalse(chicken.mine)

        let roast = pork.replaced(by: FoodProduct(name: "Roast chicken", calories_100g: 260, nutrition_basis: "portion", source: "composed"))
        XCTAssertEqual(roast.amount, 1)
        XCTAssertEqual(roast.was, "150 g")
        XCTAssertTrue(roast.mine)
        XCTAssertEqual(roast.product.kcal(for: roast.amount), 260)

        // Back to a food in grams: its usual amount, never 1 g.
        XCTAssertEqual(roast.replaced(by: chicken.product).amount, 100)
    }

    // MARK: A meal as a recipe

    func testRecipeFromAMealKeepsTheAmountsAndSums() throws {
        let draft = RecipeDraft(meal: [entry(1, "Chicken breast", kcal: 248, amount: "150 g"), entry(2, "White rice", kcal: 234, amount: "180 g"),
                                       entry(3, "BBQ sauce", kcal: 42, amount: "2 servings", estimate: true), entry(4, "Water", kcal: 0, amount: nil)])
        XCTAssertEqual(draft.name, "Chicken breast, white rice, BBQ sauce")
        XCTAssertEqual(draft.items.map { $0.amount }, [150, 180, 2, 1])
        XCTAssertEqual(draft.items.map { $0.product.perPortion }, [false, false, true, true])
        XCTAssertTrue(draft.items[2].product.isEstimate)
        let kcal = draft.items.reduce(0) { $0 + ($1.product.kcal(for: $1.amount) ?? 0) }
        XCTAssertEqual(kcal, 524, accuracy: 0.01)
    }

    @MainActor func testReturnKeepsTheSelectedName() {
        XCTAssertEqual(RecipeEditorView.nameAfterReturn("\n", before: "Oats, banana"), "Oats, banana")
        XCTAssertEqual(RecipeEditorView.nameAfterReturn("Oats\n", before: "Oats"), "Oats")
        XCTAssertEqual(RecipeEditorView.nameAfterReturn("Oats\nbanana", before: ""), "Oats banana")
        XCTAssertEqual(RecipeEditorView.nameAfterReturn("Oats\nbanana\n", before: ""), "Oats banana")
        XCTAssertEqual(RecipeEditorView.nameAfterReturn("Oa\nts", before: "Oats"), "Oats", "Return inside a word")
    }

    @MainActor func testACorrectedFoodOffersTheRecipeAgain() {
        let item = PhotoItem(product: FoodProduct(name: "Oats", calories_100g: 100, source: "ai-estimate"), amount: 80)
        let corrected = PhotoItem(product: FoodProduct(name: "Oats", calories_100g: 250, source: "ai-estimate"), amount: 80)
        XCTAssertNotEqual(PhotoItemsView.content(item), PhotoItemsView.content(corrected))
        XCTAssertEqual(PhotoItemsView.content(item), PhotoItemsView.content(PhotoItem(product: item.product, amount: 80)))
    }

    func testNamesInsideASentence() {
        XCTAssertEqual("Pork loin".midSentence, "pork loin")
        XCTAssertEqual("BBQ sauce".midSentence, "BBQ sauce")
        XCTAssertEqual("".midSentence, "")
        let language = L10n.language
        defer { L10n.setLanguage(language) }
        L10n.setLanguage("de")
        XCTAssertEqual("Haferflocken".midSentence, "Haferflocken", "German nouns keep the capital")
    }
}
