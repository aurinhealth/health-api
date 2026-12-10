import XCTest
@testable import Aurin

/// Training › Levels: the server's answer and the note beside a level.
@MainActor
final class LevelsTests: XCTestCase {
    override func tearDown() {
        L10n.setLanguage("cs")
        super.tearDown()
    }

    func testDecodesAndWritesTheNote() throws {
        let json = #"{"status":"ok","sports":[{"sport":"ride","types":[{"system":"threshold","level":4.6,"today":0.4,"lastDays":0},{"system":"anaerobic","level":3.2,"today":null,"lastDays":35},{"system":"tempo","level":4.8,"today":null,"lastDays":6},{"system":"vo2max","level":3,"today":null,"lastDays":null}]}]}"#
        let levels = try JSONDecoder().decode(TrainingLevels.self, from: Data(json.utf8))
        let types = levels.sports[0].types
        L10n.setLanguage("en")
        XCTAssertEqual(types[0].name, "Threshold")
        XCTAssertEqual(types[0].note, "+0.4 today")
        XCTAssertTrue(types[0].rose)
        XCTAssertEqual(types[1].note, "Last: 5 weeks ago")
        XCTAssertNil(types[2].note)
        XCTAssertEqual(types[3].note, "Not trained yet")
    }
}
