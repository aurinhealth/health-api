import XCTest
@testable import Aurin

/// The rest's cell on the set screen: how far the next set's weight moved.
final class LiveRestInfoTests: XCTestCase {
    func testDeltaSaysHowTheWeightMoved() {
        XCTAssertEqual(LiveRestInfo.delta(from: "60", to: "65"), "+5")
        XCTAssertEqual(LiveRestInfo.delta(from: "30", to: "25"), "−5")
        // A weight shown with a decimal comma or a period: "27,5" to "25" is 2.5 lighter.
        XCTAssertEqual(LiveRestInfo.delta(from: "27,5", to: "25"), "−" + PlateLoad.text(2.5))
        XCTAssertEqual(LiveRestInfo.delta(from: "27.5", to: "30"), "+" + PlateLoad.text(2.5))
    }

    func testNoDeltaWithoutAChange() {
        XCTAssertNil(LiveRestInfo.delta(from: "25", to: "25"))
        XCTAssertNil(LiveRestInfo.delta(from: nil, to: "25"))
        XCTAssertNil(LiveRestInfo.delta(from: "25", to: ""))
    }
}
