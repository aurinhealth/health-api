import XCTest
@testable import Aurin

/// Suggest for today on the Tri page (audit 9): red the shortest brick,
/// yellow up to 75 min, green longer at the weekend and up to 90 min on a weekday.
@MainActor
final class BrickSuggestionTests: XCTestCase {
    private func brick(_ id: String, _ minutes: Int) -> LibraryBrick {
        LibraryBrick(id: id, name: id, note: "", minutes: minutes, legs: [])
    }

    func testPicksByReadinessAndDay() {
        let bricks = [brick("long", 150), brick("race", 80), brick("short", 50), brick("swim", 90)]
        XCTAssertEqual(BrickLibrarySection.suggestion(bricks, zone: "red", weekend: true, variant: 3)?.brick.id, "short")
        XCTAssertEqual(BrickLibrarySection.suggestion(bricks, zone: "yellow", weekend: true, variant: 0)?.brick.id, "short")
        XCTAssertEqual(BrickLibrarySection.suggestion(bricks, zone: "green", weekend: true, variant: 0)?.brick.id, "swim")
        XCTAssertEqual(BrickLibrarySection.suggestion(bricks, zone: "green", weekend: true, variant: 1)?.brick.id, "long")
        XCTAssertEqual(BrickLibrarySection.suggestion(bricks, zone: nil, weekend: false, variant: 1)?.brick.id, "race")
        XCTAssertNil(BrickLibrarySection.suggestion([], zone: "green", weekend: false, variant: 0))
    }
}
