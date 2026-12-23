import XCTest
@testable import Aurin

/// The photographed bar of the weight sheet (GearScene).
final class GearSceneTests: XCTestCase {
    func testEveryPhotoIsInTheApp() {
        for sheet in [GearScene.Sheet.atlas, .front, .types, .list, .landmine, .stack, .db, .kb, .ball] { XCTAssertNotNil(sheet.image, sheet.rawValue) }
    }

    /// 20 + 5 to 20 + 2.5: the 20 stays, the 5 leaves, then the 2.5 comes.
    func testAChangeMovesOnlyWhatDiffers() {
        let old = [20.0, 5], new = [20, 2.5]
        let first = GearSceneView.loading(from: old, to: new, after: 0.1)
        XCTAssertEqual(first.map(\.kg), old)
        XCTAssertEqual(first[0].offset, 0)
        XCTAssertGreaterThan(first[1].offset, 0)
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: 0.3).map(\.kg), new)
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: 1), new.map { GearScene.Plate(kg: $0) })
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: nil), new.map { GearScene.Plate(kg: $0) })
    }

    func testTheKeysMakeAWeight() {
        let type = { (signs: String) in signs.reduce("") { WeightKeypad.typed(String($1), after: $0, mark: ".") } }
        XCTAssertEqual(type("102.5"), "102.5")
        XCTAssertEqual(type(".5"), "0.5")
        XCTAssertEqual(type("1..255"), "1.25")
        XCTAssertEqual(type("0123"), "123")
        XCTAssertEqual(type("1234"), "123")
    }

    func testTheSheetFollowsTheCatalogsEquipment() {
        XCTAssertEqual(HandWeight.usual(["dumbbells", "adjustable_bench"]), .dumbbell)
        XCTAssertEqual(HandWeight.usual(["kettlebells"]), .kettlebell)
        XCTAssertNil(HandWeight.usual(["cables"]))
        XCTAssertEqual(GearScene.Kind(.machine, stations: ["hack_squat"]), .hackSquat)
        XCTAssertEqual(GearScene.Kind(.machine, stations: ["leg_extension"]), .machine)
        XCTAssertEqual(GearScene.Kind(.womens, stations: ["barbells"]), .barbell)
        // This gym's own dumbbells win over the usual rack.
        XCTAssertEqual(HandWeight.dumbbell.rack(pounds: false, own: [10, 7.5]), [7.5, 10])
    }

    func testOutlinesReadEveryLetter() {
        let box = GearOutline.path("M10 10L30 10Q40 20 30 30C20 40 10 40 10 30Z").boundingBoxOfPath
        XCTAssertEqual(box.minX, 10, accuracy: 0.01)
        XCTAssertEqual(box.minY, 10, accuracy: 0.01)
        XCTAssertEqual(box.maxX, 35, accuracy: 0.5)
    }
}
