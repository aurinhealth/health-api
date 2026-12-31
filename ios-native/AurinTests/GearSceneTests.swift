import XCTest
@testable import Aurin

/// The equipment of the weight sheet (GearScene).
final class GearSceneTests: XCTestCase {
    @MainActor func testEveryPictureIsInTheApp() {
        for name in GearSprites.places.keys { XCTAssertNotNil(GearPicture.load(name), name) }
        for (pounds, sizes) in [(false, PlateLoad.kgSizes), (true, PlateLoad.lbSizes)] {
            for weight in sizes {
                XCTAssertNotNil(GearPicture.load(GearPicture.chip(weight, pounds: pounds)), "\(weight)")
                for kind in GearScene.Kind.allCases {
                    let name = GearPicture.plate(kind.cameraName, weight, pounds: pounds)
                    XCTAssertNotNil(GearSprites.places[name], name)
                }
            }
        }
        for kind in GearScene.Kind.allCases {
            XCTAssertNotNil(GearSprites.places[kind.rawValue + "-bg"], kind.rawValue)
            if kind.bothEnds { XCTAssertNotNil(GearSprites.places[kind.rawValue + "-fr"], kind.rawValue) }
        }
        for kilos in [0.5, 2, 7.5, 22.7, 60] { XCTAssertNotNil(GearSprites.places[GearPicture.dumbbell(kilos: kilos)], "\(kilos)") }
        for name in ["kb", "ball", "slab", "rods", "pin"] { XCTAssertNotNil(GearSprites.places[name], name) }
    }

    /// 20 + 5 to 20 + 2.5: the 20 stays, the 5 leaves, then the 2.5 comes.
    @MainActor func testAChangeMovesOnlyWhatDiffers() {
        let old = [20.0, 5], new = [20, 2.5], done = new.map { GearScene.Plate(weight: $0) }
        let first = GearSceneView.loading(from: old, to: new, after: 0.1)
        XCTAssertEqual(first.map(\.weight), old)
        XCTAssertEqual(first[0].offset, 0)
        XCTAssertGreaterThan(first[1].offset, 0)
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: 0.4).map(\.weight), new)
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: 1), done)
        XCTAssertEqual(GearSceneView.loading(from: old, to: new, after: nil), done)
        XCTAssertEqual(GearSceneView.length(from: new, to: new), 0)
        // Clear: the outer plate leaves before the inner one.
        let clear = GearSceneView.loading(from: old, to: [], after: 0.12)
        XCTAssertGreaterThan(clear[1].offset, clear[0].offset)
    }

    /// However many plates: the last one still sits on the sleeve.
    @MainActor func testAHeavyLoadStaysOnTheSleeve() {
        for (kind, sleeve) in [(GearScene.Kind.barbell, 0.415), (.ez, 0.20), (.trap, 0.25)] as [(GearScene.Kind, Double)] {
            let places = GearScene(kind: kind, plates: Array(repeating: GearScene.Plate(weight: 25), count: 9), pounds: false).places()
            XCTAssertEqual(places, places.sorted())
            XCTAssertLessThan((places.last ?? 1) + 0.064, sleeve)
        }
        let two = GearScene(kind: .barbell, plates: [GearScene.Plate(weight: 45), GearScene.Plate(weight: 5)], pounds: true).places()
        XCTAssertEqual(two[1], 0.0655, accuracy: 0.0001)
    }

    /// The pin leaves its plate, goes into the new one and the stack lifts again.
    @MainActor func testThePinMoves() {
        let from = GearStackView.Pose(pin: 8, view: 8)
        let move = GearStackView.Move(from: from, pin: 3, view: 3, settles: false, started: .now)
        XCTAssertEqual(move.pose(after: 0), from)
        let pulled = move.pose(after: 0.18)
        XCTAssertEqual(pulled.pin, 8)
        XCTAssertGreaterThan(pulled.out, 0.8)
        XCTAssertLessThan(pulled.lift, 0.1)
        let end = move.pose(after: move.length)
        XCTAssertEqual(end.pin, 3)
        XCTAssertEqual(end.view, 3, accuracy: 0.001)
        XCTAssertEqual(end.out, 0, accuracy: 0.001)
        XCTAssertEqual(end.lift, 1, accuracy: 0.001)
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
}
