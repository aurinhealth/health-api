import XCTest
@testable import Aurin

/// The amount of a drink typed into the big number: what is shown is what is saved.
@MainActor
final class DrinkAmountTests: XCTestCase {
    func testATypedAmountIsSavedAsItIs() {
        XCTAssertEqual(DrinkAmount.ml("375", imperial: false), 375)
        XCTAssertEqual(DrinkAmount.ml("10", imperial: false), 10)
        XCTAssertEqual(DrinkAmount.ml("8", imperial: true), 237)
    }

    /// The server takes 10 ml and more; an empty or unfinished number is no amount.
    func testAnUnfinishedNumberIsNoAmount() {
        for text in ["", "0", "3", "9"] { XCTAssertNil(DrinkAmount.ml(text, imperial: false), text) }
        XCTAssertNil(DrinkAmount.ml("0", imperial: true))
    }

    /// Pasted letters go, and more than the server takes reads as its most.
    func testTheFieldKeepsOnlyWhatCanBeSaved() {
        XCTAssertEqual(DrinkAmount.limited("375 ml", imperial: false), "375")
        XCTAssertEqual(DrinkAmount.limited("٣٧٥", imperial: false), "375")
        XCTAssertEqual(DrinkAmount.limited("0375", imperial: false), "375")
        XCTAssertEqual(DrinkAmount.limited("5000", imperial: false), "3000")
        XCTAssertEqual(DrinkAmount.limited("99999999999999999999999", imperial: false), "3000")
        XCTAssertEqual(DrinkAmount.limited("120", imperial: true), "101")
        XCTAssertEqual(DrinkAmount.limited("", imperial: false), "")
        XCTAssertEqual(DrinkAmount.ml("3000", imperial: false), 3000)
        XCTAssertEqual(DrinkAmount.ml("101", imperial: true), 2987)
    }

    /// The number that comes back after typing is the number typed.
    func testWhatWasTypedIsShownAgain() {
        for ounces in 1...101 {
            XCTAssertEqual(DrinkAmount.shown(DrinkAmount.ml(String(ounces), imperial: true) ?? 0, imperial: true), String(ounces))
        }
        XCTAssertEqual(DrinkAmount.shown(1250, imperial: false), "1250")
    }

    /// A symbol the system does not have draws nothing (milk had none).
    func testEveryDrinkHasAnIcon() {
        for kind in DrinkKind.all {
            XCTAssertNotNil(UIImage(systemName: kind.symbol), kind.id)
            if let asset = kind.asset { XCTAssertNotNil(UIImage(named: asset), kind.id) }
        }
    }

    /// Minus never adds and plus never takes away, whatever was typed.
    func testMinusAndPlusGoTheirWay() {
        XCTAssertEqual(DrinkAmount.stepped(375, 1, imperial: false), 425)
        XCTAssertEqual(DrinkAmount.stepped(75, -1, imperial: false), 50)
        XCTAssertEqual(DrinkAmount.stepped(20, -1, imperial: false), 20)
        XCTAssertEqual(DrinkAmount.stepped(2980, 1, imperial: false), 3000)
        XCTAssertEqual(DrinkAmount.stepped(237, 1, imperial: true), 266)
        XCTAssertEqual(DrinkAmount.stepped(3000, 1, imperial: true), 3000)
        XCTAssertEqual(DrinkAmount.stepped(30, -1, imperial: true), 30)
    }
}
