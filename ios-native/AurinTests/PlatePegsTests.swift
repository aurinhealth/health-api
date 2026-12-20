import XCTest
@testable import Aurin

/// A plate-loaded machine's pegs: one peg counts a plate once. By the
/// machine's kind until the athlete says otherwise in the weight sheet.
final class PlatePegsTests: XCTestCase {
    override func tearDown() {
        UserDefaults.standard.removeObject(forKey: "platePegs")
        super.tearDown()
    }

    func testTheMachinesKindDecidesUntilChosen() {
        XCTAssertTrue(PlateBar.onePeg("T-bar row", stations: ["t_bar_row"]))
        XCTAssertFalse(PlateBar.onePeg("Hack squat", stations: ["hack_squat"]))
    }

    func testTheChoiceIsKeptForTheExercise() {
        PlateBar.savePegs(1, for: "Hack squat")
        PlateBar.savePegs(2, for: "T-bar row")
        XCTAssertTrue(PlateBar.onePeg("Hack squat", stations: ["hack_squat"]))
        XCTAssertFalse(PlateBar.onePeg("T-bar row", stations: ["t_bar_row"]))
        XCTAssertFalse(PlateBar.onePeg("Pivot leg press", stations: ["pivot_leg_press"]))
    }
}
