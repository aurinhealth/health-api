import XCTest
@testable import Aurin

/// A food on a plate photo takes an own food's values only when it is the
/// same food, not a longer name that starts the same (app audit F8).
final class FoodPhotoOwnMatchTests: XCTestCase {
    private let crackers = FoodProduct(name: "Rice crackers", calories_100g: 390)
    private let porridge = FoodProduct(name: "Ovesná kaše", calories_100g: 120)

    private func match(_ name: String) -> PhotoItem {
        AddFoodSheet.ownFood(PhotoItem(product: FoodProduct(name: name, calories_100g: 130), amount: 150), saved: [crackers, porridge])
    }

    func testAShorterNameIsAnotherFood() {
        XCTAssertFalse(match("rice").mine)
        XCTAssertEqual(match("rice").product.calories_100g, 130)
    }

    func testTheSameFoodMatches() {
        XCTAssertTrue(match("rice crackers").mine)
        XCTAssertEqual(match("Crackers rice").product.calories_100g, 390)
        XCTAssertTrue(match("ovesna kase").mine)
    }

    func testAWordThatOnlyStartsTheSameIsAnotherFood() {
        let peanut = FoodProduct(name: "Peanut", calories_100g: 590)
        XCTAssertFalse(AddFoodSheet.ownFood(PhotoItem(product: FoodProduct(name: "pea", calories_100g: 80), amount: 80), saved: [peanut]).mine)
        XCTAssertTrue(AddFoodSheet.ownFood(PhotoItem(product: FoodProduct(name: "peanuts", calories_100g: 80), amount: 30), saved: [peanut]).mine)
    }
}
