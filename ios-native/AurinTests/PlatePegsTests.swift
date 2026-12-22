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
        XCTAssertTrue(PlateBar.onePeg("T-Bar Row", stations: ["t_bar_row"]))
        XCTAssertFalse(PlateBar.onePeg("Hack Squat", stations: ["hack_squat"]))
    }

    func testTheChoiceIsKeptForTheExercise() {
        PlateBar.savePegs(1, for: "Hack Squat")
        PlateBar.savePegs(2, for: "T-Bar Row")
        XCTAssertTrue(PlateBar.onePeg("Hack Squat", stations: ["hack_squat"]))
        XCTAssertFalse(PlateBar.onePeg("T-Bar Row", stations: ["t_bar_row"]))
        XCTAssertFalse(PlateBar.onePeg("Leg Press", stations: ["pivot_leg_press"]))
    }
}
