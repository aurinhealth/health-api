import XCTest
@testable import Aurin

/// The intervals of a done workout: all of them can be opened, and the button
/// says how many there are. And the tick of the day charts.
@MainActor
final class IntervalListTests: XCTestCase {
    func testAShortListIsWholeALongOneStartsWithFive() {
        XCTAssertEqual([0, 1, 8, 9, 42, 60].map(ActivityDetailContent.lapsShown), [0, 1, 8, 5, 5, 5])
    }

    func testTheButtonSaysWhenTheServerSentOnlySome() {
        XCTAssertEqual(ActivityDetailContent.moreLapsText(sent: 42, count: 42), L10n.f("Zobrazit všech %@ úseků", "42"))
        XCTAssertEqual(ActivityDetailContent.moreLapsText(sent: 60, count: 84), L10n.f("Zobrazit %@ z %@", "60", "84"))
        // An older server sends no count.
        XCTAssertEqual(ActivityDetailContent.moreLapsText(sent: 60, count: nil), L10n.f("Zobrazit všech %@ úseků", "60"))
    }

    func testTheCountComesWithTheDetail() throws {
        let json = #"{"activity":{},"intervals":[{"seconds":40}],"intervalCount":84}"#
        XCTAssertEqual(try JSONDecoder().decode(ActivityDetail.self, from: Data(json.utf8)).intervalCount, 84)
    }

    func testAChartTicksOnlyBetweenTwoDays() {
        XCTAssertTrue(DayTick.ticks(from: "2026-11-01", to: "2026-11-02"))
        XCTAssertFalse(DayTick.ticks(from: "2026-11-02", to: "2026-11-02"))
        XCTAssertFalse(DayTick.ticks(from: nil, to: "2026-11-02"))
        XCTAssertFalse(DayTick.ticks(from: "2026-11-02", to: nil))
    }
}
