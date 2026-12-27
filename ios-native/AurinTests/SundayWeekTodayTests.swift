import XCTest
@testable import Aurin

/// The Sunday summary on Today's coach card: Sunday 19:00 to Monday 12:00 (1.1.2, A2 mockup v2).
final class SundayWeekTodayTests: XCTestCase {
    private var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }

    private func at(_ day: Int, _ hour: Int) -> Date {
        calendar.date(from: DateComponents(year: 2026, month: 11, day: day, hour: hour, minute: 5))!
    }

    func testWindow() {
        // Nov 22, 2026 is a Sunday; its week starts Monday Nov 16.
        XCTAssertNil(SundayWeek.start(at(22, 18), calendar: calendar))
        XCTAssertEqual(SundayWeek.start(at(22, 19), calendar: calendar), "2026-11-16")
        XCTAssertEqual(SundayWeek.start(at(23, 11), calendar: calendar), "2026-11-16")
        XCTAssertNil(SundayWeek.start(at(23, 12), calendar: calendar))
        XCTAssertNil(SundayWeek.start(at(21, 20), calendar: calendar))
    }

    func testText() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        func week(_ done: Int, _ planned: Int) throws -> WeekSummary {
            let json = #"{"start":"2026-11-16","end":"2026-11-22","headline":null,"workouts":{"done":\#(done),"planned":\#(planned)},"minutes":{"total":0},"sports":[],"load":null,"sleep":null,"from":null}"#
            return try JSONDecoder().decode(WeekSummary.self, from: Data(json.utf8))
        }
        XCTAssertEqual(SundayWeek.text(try week(4, 5)), "4 of 5 sessions done this week.")
        XCTAssertEqual(SundayWeek.text(try week(3, 0)), "3 workouts this week.")
        XCTAssertEqual(SundayWeek.text(try week(1, 0)), "1 workout this week.")
        XCTAssertNil(SundayWeek.text(try week(0, 0)))
        // Monday, next to the plan "for this week".
        XCTAssertEqual(SundayWeek.text(try week(4, 5), last: true), "4 of 5 sessions done last week.")
        XCTAssertEqual(SundayWeek.text(try week(3, 0), last: true), "3 workouts last week.")
        // Two unplanned workouts next to three planned ones.
        XCTAssertEqual(SundayWeek.text(try week(5, 3)), "3 of 3 sessions done this week.")
    }

    func testProposal() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        let r = try JSONDecoder().decode(WeekProposal.self, from: Data(#"{"status":"ok","chatId":null,"week":\#(Self.proposalJSON)}"#.utf8))
        XCTAssertNil(r.chatId)
        let week = try XCTUnwrap(r.week)
        XCTAssertEqual(week.sessions.count, 2)
        XCTAssertEqual(week.days[5].sports, ["ride", "run"])
        XCTAssertEqual(week.cantDays, [3])
        XCTAssertEqual(ProposedWeekRow.spoken(week), "Tuesday Intervals, Saturday Long ride + Easy run")
        // Outside the window, or worked out by another request.
        XCTAssertNil(try JSONDecoder().decode(WeekProposal.self, from: Data(#"{"status":"ok","week":null,"pending":true}"#.utf8)).week)
    }

    func testCannotText() {
        L10n.setLanguage("en")
        XCTAssertEqual(CoachView.cannotText([1, 3]), "I can't on Tuesday and Thursday")
        XCTAssertEqual(CoachView.cannotText([0, 1, 6]), "I can't on Monday, Tuesday and Sunday")
        XCTAssertEqual(CoachView.cannotText([]), "I can train every day")
        L10n.setLanguage("cs")
        XCTAssertEqual(CoachView.cannotText([1, 3]), "Nemůžu v úterý a ve čtvrtek")
    }

    static let proposalJSON = #"""
    {"draftId":7,"weekStart":"2026-12-28","status":"draft","cantDays":[3],"replaced":false,"chips":[{"id":"lighter","label":"Lighter week"},{"id":"fewer_days","label":"Fewer days"},{"id":"move_long","label":"Move the long ride"}],"days":[
    {"date":"2026-12-28","dayShort":"Mon","rest":true,"sport":null,"title":"Rest day","minutes":0},
    {"date":"2026-12-29","dayShort":"Tue","rest":false,"sport":"run","sports":["run"],"title":"Intervals","minutes":45},
    {"date":"2026-12-30","dayShort":"Wed","rest":true,"sport":null,"title":"Rest day","minutes":0},
    {"date":"2026-12-31","dayShort":"Thu","rest":true,"sport":null,"title":"Rest day","minutes":0},
    {"date":"2027-01-01","dayShort":"Fri","rest":true,"sport":null,"title":"Rest day","minutes":0},
    {"date":"2027-01-02","dayShort":"Sat","rest":false,"sport":"ride","sports":["ride","run"],"title":"Long ride + Easy run","minutes":180},
    {"date":"2027-01-03","dayShort":"Sun","rest":true,"sport":null,"title":"Rest day","minutes":0}]}
    """#
}
