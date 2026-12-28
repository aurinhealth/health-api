import XCTest
@testable import Aurin

/// The done workout and the nights against a year ago under an answer (CoachAnswerCards.swift).
final class CoachAnswerCardsTests: XCTestCase {
    private func result(_ cards: String) throws -> AssistantResult {
        try JSONDecoder().decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"Yes.","cards":\#(cards)}"#.utf8))
    }

    private let run = #"{"id":"i77","kind":"activity","status":"done","date":"2026-10-08","time":"07:10","title":"Morning run","sport":"run","type":"Run","minutes":42,"tss":45,"activityId":"i77","eventId":null,"distanceKm":8.2,"adherence":"offplan"}"#

    func testDoneWorkoutOpensItsOwnDetail() throws {
        let session = try XCTUnwrap(result(#"{"workoutDone":\#(run)}"#).cards?.workoutDone)
        XCTAssertEqual(WeekSessionsList.destination(session), .activity(session))
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        let today = CoachDoneWorkout.subtitle(session, today: "2026-10-08")
        XCTAssertTrue(today.hasSuffix(", " + L10n.tr("Mimo plán") + ", Done"), today)
        XCTAssertFalse(today.contains(L10n.tr("včera")))
        XCTAssertTrue(CoachDoneWorkout.subtitle(session, today: "2026-10-09").lowercased().hasPrefix(L10n.tr("včera").lowercased()))
    }

    func testNightsKeepTheirGapsAndTheAxisHoldsBothYears() throws {
        let year = try XCTUnwrap(result(#"{"sleepYear":{"metric":"sleep","now":{"from":"2026-09-09","to":"2026-10-08","averageMinutes":432,"nights":2,"minutes":[430,null,434]},"yearAgo":{"from":"2025-09-09","to":"2025-10-08","averageMinutes":404,"nights":3,"minutes":[355,404,490]}}}"#).cards?.sleepYear)
        XCTAssertEqual(year.now.minutes, [430, nil, 434])
        XCTAssertEqual(CoachSleepYearCard.hours(year), 5...9)
        XCTAssertEqual(CoachSleepYearCard.nights(year.now).map(\.id), [0, 2])
        XCTAssertEqual(CoachSleepYearCard.nights(year.now).map(\.segment), [0, 1], "a night not measured breaks the line")
        XCTAssertEqual(CoachSleepYearCard.nights(year.now).map(\.single), [true, true])
        XCTAssertEqual(CoachSleepYearCard.nights(year.yearAgo).map(\.segment), [0, 0, 0])
    }

    func testAnswerShowsWithoutACardItCannotRead() throws {
        let broken = try result(#"{"workoutDone":{"id":7},"sleepYear":"soon"}"#)
        XCTAssertEqual(broken.answer, "Yes.")
        XCTAssertNil(broken.cards?.workoutDone)
        XCTAssertNil(broken.cards?.sleepYear)
        XCTAssertNil(try JSONDecoder().decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"Yes."}"#.utf8)).cards)
    }
}
