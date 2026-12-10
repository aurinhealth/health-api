import XCTest
@testable import Aurin

/// A2 weekly review + the Sunday summary in the coach chat (mockup v2, Petr 2026-12-10).
@MainActor
final class WeeklyReviewTests: XCTestCase {
    private let summaryJSON = #"{"start":"2026-11-16","end":"2026-11-22","headline":"Good week: 4 of 5 planned workouts done.","workouts":{"done":4,"planned":5},"minutes":{"total":220},"sports":[],"missed":[],"sleep":{"averageMinutes":460,"usualMinutes":440,"text":"Sleep averaged 7 h 40 min, about 20 min over your usual."},"stoodOut":{"wentWell":[{"kind":"pace_at_hr","sport":"run","title":"Long run","detail":"12.5 km, 6 s per km faster than 3 weeks ago at the same heart rate"}],"missed":[{"date":"2026-11-19","sport":"run","title":"Tempo run","weekday":4,"weekdayName":"Thursday","repeatCount":2,"pattern":"Thursday, the second Thursday in four weeks"}],"note":"I won't make up the missed workout. One missed session does not change the plan.","suggestion":{"kind":"swap_days","fromWeekday":3,"fromSport":"run","toWeekday":2,"toSport":null,"question":"Should I move Thursday's run to Wednesday next week?","actions":[{"id":"swap","label":"Move it"},{"id":"keep","label":"Keep Thursday"}]}},"focusOptions":[{"id":"keep_day","text":"Thursday's run as planned"},{"id":"easy_easy","text":"Easy sessions truly easy"}],"focusChosen":"easy_easy","from":"From your workouts and sleep this week"}"#

    func testSummaryDecodesWhatStoodOut() throws {
        let s = try JSONDecoder().decode(WeekSummary.self, from: Data(summaryJSON.utf8))
        XCTAssertEqual(s.stoodOut?.suggestion?.actions.map(\.id), ["swap", "keep"])
        XCTAssertEqual(s.stoodOut?.suggestion?.fromWeekday, 3)
        XCTAssertEqual(s.stoodOut?.suggestion?.toWeekday, 2)
        XCTAssertEqual(s.stoodOut?.missed?.first?.pattern, "Thursday, the second Thursday in four weeks")
        XCTAssertEqual(s.sleep?.averageMinutes, 460)
        XCTAssertEqual(s.focusOptions?.map(\.id), ["keep_day", "easy_easy"])
        XCTAssertEqual(s.focusChosen, "easy_easy")
    }

    func testYourWeekLines() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        let s = try JSONDecoder().decode(WeekSummary.self, from: Data(summaryJSON.utf8))
        let lines = YourWeekView.lines(s)
        XCTAssertEqual(lines.count, 3)
        // Planned minus missed, as the server's headline: "4 of 5", never the 4 done of a different count.
        XCTAssertEqual(lines[0].number, L10n.f("%@ z %@", "4", "5"))
        XCTAssertEqual(lines[1].number, Fmt.duration(460))
        XCTAssertEqual(lines[1].text, L10n.f("Průměrný spánek, o %@ víc než obvykle", Fmt.duration(20)))
        XCTAssertEqual(lines[2].title, "Long run")
        XCTAssertEqual(YourWeekView.missedLine(s), L10n.f("%@, vynecháno.", "Tempo run") + " Thursday, the second Thursday in four weeks.")
    }

    func testYourWeekLinesOlderServer() throws {
        // No stood-out block and no sleep minutes: the done count and the server's sleep sentence.
        let json = #"{"start":"2026-11-16","end":"2026-11-22","headline":null,"workouts":{"done":3,"planned":5},"minutes":{"total":150},"sports":[],"load":null,"sleep":{"text":"Sleep averaged 7 h."},"from":null}"#
        let s = try JSONDecoder().decode(WeekSummary.self, from: Data(json.utf8))
        let lines = YourWeekView.lines(s)
        XCTAssertEqual(lines[0].number, L10n.f("%@ z %@", "3", "5"))
        XCTAssertEqual(lines[1].text, "Sleep averaged 7 h.")
        XCTAssertNil(lines[1].number)
    }

    func testDraftDecodeAndTotals() throws {
        let json = #"{"draftId":9,"weekStart":"2026-11-23","weekEnd":"2026-11-29","status":"draft","planMeta":null,"days":[{"date":"2026-11-23","weekday":0,"dayShort":"Mon","rest":false,"sport":"gym","title":"Strength training","minutes":45,"role":"strength","environment":null,"focus":null,"movedFrom":null,"movedLabel":null},{"date":"2026-11-24","weekday":1,"dayShort":"Tue","rest":true,"sport":null,"title":"Rest day","minutes":0},{"date":"2026-11-25","weekday":2,"dayShort":"Wed","rest":false,"sport":"run","title":"Tempo run","minutes":50,"movedFrom":"2026-11-26","movedLabel":"moved from Thursday"}],"chips":[{"id":"lighter","label":"Lighter week"}]}"#
        let d = try JSONDecoder().decode(WeekDraft.self, from: Data(json.utf8))
        XCTAssertEqual(d.sessions.map(\.title), ["Strength training", "Tempo run"])
        XCTAssertEqual(d.minutes, 95)
        XCTAssertEqual(d.sessions.last?.movedLabel, "moved from Thursday")
        let chat = try JSONDecoder().decode(ChatDetail.self, from: Data(#"{"id":3,"title":"Your week","messages":[],"weekDraft":\#(json)}"#.utf8))
        XCTAssertEqual(chat.weekDraft?.draftId, 9)
    }

    func testSessionCountCzechPlural() {
        L10n.setLanguage("cs")
        XCTAssertEqual(WeekDraftCard.sessionCount(1), "1 trénink")
        XCTAssertEqual(WeekDraftCard.sessionCount(3), "3 tréninky")
        XCTAssertEqual(WeekDraftCard.sessionCount(5), "5 tréninků")
    }
}
