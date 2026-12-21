import SwiftUI
import XCTest
@testable import Aurin

/// A machine in pounds in a gym in kilos (LiftUnits): the pounds typed in show
/// back as typed, the plan's kilos to the nearest 5 lb, and the sheet keeps kilos.
final class GymPoundsTests: XCTestCase {
    func testPoundsTypedComeBackAsTyped() throws {
        for pounds in [45, 55, 65, 70, 72.5, 75, 80, 85, 95, 100, 105, 115, 125, 135, 150, 220] {
            let kg = LiftWeight.kgText(String(pounds), machineLb: true)
            let back = try XCTUnwrap(LiftWeight.number(kg))
            XCTAssertEqual(LiftWeight.machinePounds(back), pounds, "\(pounds) lb as \(kg) kg")
        }
        XCTAssertEqual(LiftWeight.kgText("70", machineLb: true), "31.75")
    }

    /// The choice of pounds lost or changed: the same weight in kilos, never the same number.
    func testAWeightTypedInPoundsShowsAsItsKilosWithoutTheChoice() throws {
        try XCTSkipIf(Units.imperial, "kilos only")
        let kept = LiftWeight.kgText("100", machineLb: true)
        XCTAssertEqual(kept, "45.36")
        XCTAssertEqual(LiftWeight.shown(kept).flatMap(LiftWeight.number), 45.36)
        XCTAssertEqual(LiftWeight.shown(kept, machineLb: true).flatMap(LiftWeight.number), 100)
        XCTAssertEqual(LiftWeight.kgText("45", machineLb: false), "45")
    }

    func testThePlanShowsInTheMachinesSteps() {
        // Petr's rear delt pec deck: 35 kg planned (77.2 lb), drops 25.5 and 20.5 kg.
        XCTAssertEqual(LiftWeight.machinePounds(35), 75)
        XCTAssertEqual(LiftWeight.machinePounds(25.5), 55)
        XCTAssertEqual(LiftWeight.machinePounds(20.5), 45)
        // A set done in kilos before: 31.7 kg is 70 lb.
        XCTAssertEqual(LiftWeight.machinePounds(31.7), 70)
        // A plan in kilos never shows a weight the stack doesn't have (audit chyba 20).
        XCTAssertEqual(LiftWeight.machinePounds(10), 20)
        XCTAssertEqual(LiftWeight.machinePounds(5), 10)
        // A swap's estimate kept to 0.01 kg: 27.5 lb stays 27.5 (audit chyba 19).
        XCTAssertEqual(LiftWeight.machinePounds(LiftWeight.number(GymDay.kgText(Units.kgFromPounds(27.5))) ?? 0), 27.5)
        XCTAssertEqual(LiftWeight.unit(machineLb: true), "lb")
    }

    func testTheChoiceIsKeptPerExercise() throws {
        try XCTSkipIf(Units.imperial, "with imperial units every exercise is in pounds already")
        let name = "Reverse Pec Deck (test)"
        defer { LiftUnits.set(name, pounds: false) }
        XCTAssertFalse(LiftUnits.pounds(name))
        LiftUnits.set(name, pounds: true)
        XCTAssertTrue(LiftUnits.pounds(name))
        XCTAssertFalse(LiftUnits.pounds("Leg press"))
        LiftUnits.set(name, pounds: false)
        XCTAssertFalse(LiftUnits.all.contains(name))
    }

    /// The keypad types a period, the weights are shown with the region's mark.
    func testATypedWeightTakesTheRegionsDecimalMark() {
        var text = ""
        let field = Binding(get: { text }, set: { text = $0 }).weightTyped
        let mark = Fmt.locale.decimalSeparator ?? "."
        field.wrappedValue = "27.5"
        XCTAssertEqual(text, "27" + mark + "5")
        field.wrappedValue = "27,5"
        XCTAssertEqual(text, "27" + mark + "5")
        XCTAssertEqual(LiftWeight.number(text), 27.5)
    }
}
