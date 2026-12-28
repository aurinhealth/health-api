import XCTest
@testable import Aurin

/// The number a food's field starts with is read back as the same number, in
/// every language: "1,200" kcal came back as 1.2 and was saved so.
@MainActor
final class FoodNumberFieldTests: XCTestCase {
    func testAThousandReadsBackAsItWas() {
        for id in ["en_US", "en_GB", "de_DE", "fr_FR", "es_ES", "cs_CZ"] {
            for value in [1200, 1150.4, 12000, 999, 12.5, 0] {
                let text = FoodAmountView.plain(value, locale: Locale(identifier: id))
                XCTAssertEqual(FoodAmountView.number(text), value, "\(id): \(text)")
            }
        }
    }

    func testBeerCountsNoWaterAsOnTheServer() {
        XCTAssertEqual(OutboxPatch.hydrationMl(500, "beer"), 0)
        XCTAssertEqual(OutboxPatch.hydrationMl(500, "beer"), DrinkKind.find("beer").map { 500 * $0.factor })
    }

    /// A drink from the watch that comes twice is one drink on the server.
    func testAWatchDrinkKeepsItsId() throws {
        let item = AppModel.drinkItem(ml: 250, kind: "water", date: "2026-12-23", requestId: "watch-1")
        let body = try XCTUnwrap(item.body)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(json["requestId"] as? String, "watch-1")
    }
}
