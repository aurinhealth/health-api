import XCTest
@testable import Aurin

/// A serving or package size from a catalogue record takes the number that
/// goes with its unit, not the first number in the text (app audit F15).
final class FoodServingSizeTests: XCTestCase {
    private func size(_ text: String) -> Double? { FoodProduct.size(.string(text), unit: "g") }

    func testMetricSizes() {
        XCTAssertEqual(size("140 g"), 140)
        XCTAssertEqual(size("0,5 l"), 500)
        XCTAssertEqual(size("33 cl"), 330)
        XCTAssertEqual(size("2 dl"), 200)
        XCTAssertEqual(size("1 kg"), 1000)
        XCTAssertEqual(size("250ml"), 250)
        XCTAssertEqual(size("140"), 140)
    }

    /// Catalogue data often has a no-break space between the number and the unit (Gemini review).
    func testNoBreakSpaceBeforeTheUnit() {
        XCTAssertEqual(size("1\u{00A0}kg"), 1000)
        XCTAssertEqual(size("33\u{202F}cl"), 330)
    }

    func testCountOrImperialBeforeTheMetricSize() {
        XCTAssertEqual(size("2 cookies (30 g)"), 30)
        XCTAssertEqual(size("12 fl oz (355 ml)"), 355)
        XCTAssertEqual(size("1 box (45 g)"), 45)
        XCTAssertEqual(size("1 can 330ml"), 330)
    }

    func testImperialOnly() {
        XCTAssertEqual(size("1 oz")!, 28.35, accuracy: 0.01)
        XCTAssertEqual(size("8 fl oz")!, 236.6, accuracy: 0.1)
    }

    func testMultipacksStayUnknown() {
        XCTAssertNil(size("2 x 125 g"))
        XCTAssertNil(size("4×100 g"))
        XCTAssertNil(size("0 g"))
        XCTAssertEqual(FoodProduct.size(.number(80), unit: "g"), 80)
    }

    func testFirstAmountUsesTheServingInGrams() {
        var food = FoodProduct(name: "Cookies", calories_100g: 480)
        food.serving_size = .string("2 cookies (30 g)")
        XCTAssertEqual(food.firstAmount, 30)
    }
}
