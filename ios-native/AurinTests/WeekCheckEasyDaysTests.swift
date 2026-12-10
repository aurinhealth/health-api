import XCTest
@testable import Aurin

/// "2 easy days" on the week check card (src/week-check.js overloadOf): the
/// note, the way back and a rest day in place of a cancelled session.
@MainActor
final class WeekCheckEasyDaysTests: XCTestCase {
    func testEasyDaysDecodeWithNoteUndoAndRest() throws {
        let json = """
        {"date":"2026-12-10","status":"pending","summary":"Take the next 2 days easy.","chips":[],"undo":true,
         "note":"Also updates Intervals.icu and your watch. You can undo it.",
         "changes":[{"id":"planned:local-1","date":"2026-12-11","sport":"ride","type":"cancel","from":{"name":"Threshold","minutes":60},"to":{"name":"Rest"}},
                    {"id":"planned:local-2","date":"2026-12-12","sport":"run","type":"cancel","from":{"name":"Long run","minutes":90},"to":null}]}
        """
        let check = try JSONDecoder().decode(WeekCheck.self, from: Data(json.utf8))
        XCTAssertEqual(check.undo, true)
        XCTAssertEqual(check.note, "Also updates Intervals.icu and your watch. You can undo it.")
        XCTAssertEqual(WeekCheckContent.line(check.changes![0]), "Rest")
        XCTAssertEqual(WeekCheckContent.line(check.changes![1]), L10n.tr("Zrušit"))
    }

    func testOlderCheckHasNoWayBack() throws {
        let check = try JSONDecoder().decode(WeekCheck.self, from: Data(#"{"date":"2026-12-10","status":"applied","changes":[]}"#.utf8))
        XCTAssertNil(check.undo)
        XCTAssertNil(check.note)
    }
}
