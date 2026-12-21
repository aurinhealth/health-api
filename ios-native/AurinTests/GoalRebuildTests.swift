import XCTest
@testable import Aurin

/// The offer after a changed goal (GoalRebuildSheet): only for a changed main
/// goal or race, and only with sessions planned ahead.
@MainActor
final class GoalRebuildTests: XCTestCase {
    override func tearDown() {
        L10n.setLanguage("cs")
        super.tearDown()
    }

    private func day(_ date: String, _ statuses: [String], sport: String = "run") throws -> CalendarDay {
        let acts = statuses.enumerated().map { i, s in
            #"{"id":"\#(date)-\#(i)","sport":"\#(sport)","status":"\#(s)","title":"Run","date":"\#(date)"}"#
        }.joined(separator: ",")
        let json = #"{"date":"\#(date)","primary":"run","count":0,"minutes":0,"kcal":0,"planned":0,"activities":[\#(acts)]}"#
        return try JSONDecoder().decode(CalendarDay.self, from: Data(json.utf8))
    }

    func testOfferCountsPlannedSessionsAhead() throws {
        // Wednesday 9 Dec 2026; the week starts Monday 7 Dec.
        let today = "2026-12-09", monday = "2026-12-07"
        var calendar: [String: CalendarDay] = [:]
        for d in [try day("2026-12-08", ["planned"]), try day("2026-12-09", ["done", "planned"]), try day("2026-12-12", ["planned", "planned"]),
                  try day("2026-12-15", ["planned"]), try day("2026-12-21", ["planned"])] { calendar[d.date] = d }
        let old: JSONObject = ["goalType": .string("fitness"), "eventDate": .string("")]
        let race: JSONObject = ["goalType": .string("race"), "eventName": .string("Chicago Marathon"), "eventDate": .string("2027-10-10"),
                                "eventSport": .string("run"), "eventKm": .number(42.2)]
        let offer = GoalRebuild.offer(from: old, to: race, calendar: calendar, today: today, monday: monday)
        XCTAssertEqual(offer?.thisWeek, 3)
        XCTAssertEqual(offer?.nextWeek, 1)
        XCTAssertEqual(offer?.taper, false)
        L10n.setLanguage("en")
        XCTAssertEqual(GoalRebuild.sentence(old), "Your goal is now to get fitter.")
        XCTAssertTrue(GoalRebuild.sentence(["goalType": .string("race"), "eventDate": .string("2027-10-10")]).hasPrefix("Your goal is now a race on "))
        XCTAssertTrue(GoalRebuild.sentence(race).hasPrefix("Your goal is now Chicago Marathon on "))
        // Nothing planned ahead, or an unchanged goal: no sheet.
        XCTAssertNil(GoalRebuild.offer(from: old, to: race, calendar: [:], today: today, monday: monday))
        XCTAssertNil(GoalRebuild.offer(from: race, to: race, calendar: calendar, today: today, monday: monday))
        var renamed = race
        renamed["eventName"] = .string("Chicago")
        XCTAssertFalse(GoalRebuild.changed(from: race, to: renamed))
        var moved = race
        moved["eventDate"] = .string("2027-10-17")
        XCTAssertTrue(GoalRebuild.changed(from: race, to: moved))
        // A race in five days dropped: the easing of its taper goes too.
        var soon = race
        soon["eventDate"] = .string("2026-12-14")
        XCTAssertEqual(GoalRebuild.offer(from: soon, to: old, calendar: calendar, today: today, monday: monday)?.taper, true)
    }

    /// Grok test 1.1.4: a rebuild that put a second gym on a day whose gym was done got 409 from gym/confirm.
    func testGymDraftOnDayWithGymDoneIsDropped() throws {
        let calendar = [
            "2026-12-20": try day("2026-12-20", ["done"], sport: "strength"),
            "2026-12-21": try day("2026-12-21", ["planned"], sport: "strength"),
        ]
        func draft(_ date: String, _ sport: String) -> WeekSessionDraft {
            WeekSessionDraft(date: date, sport: sport, minutes: 45, environment: nil)
        }
        XCTAssertTrue(WeekPlanGenerator.gymTaken(draft("2026-12-20", "gym"), calendar: calendar))
        XCTAssertFalse(WeekPlanGenerator.gymTaken(draft("2026-12-21", "gym"), calendar: calendar))
        XCTAssertFalse(WeekPlanGenerator.gymTaken(draft("2026-12-20", "run"), calendar: calendar))
        XCTAssertFalse(WeekPlanGenerator.gymTaken(draft("2026-12-22", "gym"), calendar: calendar))
    }
}
