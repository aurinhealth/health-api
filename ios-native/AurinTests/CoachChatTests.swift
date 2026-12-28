import XCTest
@testable import Aurin

/// The approved coach chat: what the opening says about the day, the line over
/// a proposed workout and where it takes the day's strain.
@MainActor
final class CoachChatTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    /// Stop in a new temporary chat before the server named it: the chat is deleted once its id comes, not kept until the night.
    func testStopBeforeATemporaryChatHasItsId() {
        let early = TemporaryChatStop()
        XCTAssertTrue(early.waits(), "the request goes on until the id comes")
        XCTAssertTrue(early.named(), "and then the chat is deleted")
        let late = TemporaryChatStop()
        XCTAssertFalse(late.named())
        XCTAssertFalse(late.waits(), "the id is known: leaving the chat deletes it")
    }

    private func session(_ sport: String, _ status: String, time: String? = nil, title: String = "Full body") -> WeekSession {
        WeekSession(id: sport + status, kind: status == "done" ? "activity" : "gym", status: status, date: "2026-10-08", time: time, title: title,
                    sport: sport, minutes: 45, tss: nil, activityId: nil, eventId: nil)
    }

    private func words(_ name: String?, _ sessions: [WeekSession], headline: String? = nil, hour: Int = 9) -> CoachDayWords {
        CoachDayWords(displayName: name, sessions: sessions, headline: headline, date: "2026-10-08", hour: hour)
    }

    func testTheOpeningSaysWhatIsDoneAndWhatIsNext() {
        let day = words("Alex Novak", [session("run", "done"), session("strength", "planned", time: "17:30")])
        XCTAssertEqual(day.greeting, "Good morning, Alex")
        XCTAssertEqual(day.sentence, "Your run is done. Full body is at \(ClockText.format("17:30")).")
        XCTAssertEqual(words("Alex", [session("ride", "planned", title: "Endurance ride")], hour: 13).sentence, "Endurance ride is on today’s plan.")
        XCTAssertEqual(words("Alex", [session("ride", "done")], hour: 19).greeting, "Good evening, Alex")
    }

    func testTheOpeningWithoutDataAsksAndWithoutANameShowsTheDate() {
        let new = words("Alex", [])
        XCTAssertNil(new.sentence)
        XCTAssertEqual(new.question, "Hi Alex, what do you need?")
        XCTAssertEqual(new.greeting, Fmt.weekdayDayMonthShort("2026-10-08"))
        XCTAssertEqual(words("  ", [session("run", "done")]).greeting, Fmt.weekdayDayMonthShort("2026-10-08"))
        XCTAssertEqual(words("Alex", [session("walk", "done")], headline: "You slept well.").sentence, "You slept well.")
        XCTAssertEqual(CoachTopic.ordered(known: false).first, .gym)
        XCTAssertEqual(CoachTopic.ordered(known: true), CoachTopic.allCases)
    }

    /// Czech would have to inflect the name, so it is left out.
    func testCzechGreetsWithTheDate() {
        L10n.setLanguage("cs")
        let day = words("Alex", [session("run", "done")])
        XCTAssertEqual(day.greeting, Fmt.weekdayDayMonthShort("2026-10-08"))
        XCTAssertEqual(day.sentence, "Běh máš za sebou.")
    }

    private func line(_ state: CoachProposalLine.State, replaces: String?, date: String = "2026-10-08", time: String? = "17:30") -> String {
        CoachProposalLine.text(state, name: "Upper body, 45 min", replaces: replaces, date: date, today: "2026-10-08", time: time)
    }

    func testTheLineOverAProposal() {
        XCTAssertEqual(line(.open, replaces: "Full body, 1 h"), "Proposal, replaces Full body, 1 h")
        XCTAssertEqual(line(.open, replaces: ""), "Proposal for tonight")
        XCTAssertEqual(line(.open, replaces: nil, time: nil), "Proposal for today")
        XCTAssertEqual(line(.confirmed, replaces: "Full body, 1 h"), "Tonight is now Upper body, 45 min")
        XCTAssertEqual(line(.confirmed, replaces: "", time: "08:00"), "Added to today")
        XCTAssertEqual(line(.confirmed, replaces: nil, date: "2026-10-10"), "Added to " + Fmt.weekdayDayMonth("2026-10-10"))
        XCTAssertEqual(line(.rejected, replaces: "Full body, 1 h"), "Tonight stays Full body, 1 h")
        XCTAssertEqual(line(.rejected, replaces: "", time: nil), "Nothing added today")
    }

    func testTheStrainOnlyForTodayWithATarget() throws {
        let today = DemoData.today
        let strain = try XCTUnwrap(CoachStrain.of(8.3, date: today.date, today: today))
        XCTAssertEqual(strain.now, 8.4)
        XCTAssertEqual(strain.after, NextSession.dayStrain(8.4, adding: 8.3))
        XCTAssertEqual([strain.low, strain.high], [11.4, 14.4])
        XCTAssertEqual(CoachStrain(now: 8, after: 10, low: 11, high: 14).place, "Below")
        XCTAssertEqual(CoachStrain(now: 8, after: 11, low: 11, high: 14).place, "In range")
        XCTAssertEqual(CoachStrain(now: 8, after: 15, low: 11, high: 14).place, "Above")
        XCTAssertNil(CoachStrain.of(8.3, date: "2026-10-09", today: today))
        XCTAssertNil(CoachStrain.of(nil, date: today.date, today: today))
    }

    /// A week the server still writes keeps its Undo instead of a card without any button.
    func testAWeekStillBeingSavedCountsAsSaved() throws {
        func week(_ status: String) throws -> WeekDraft {
            try JSONDecoder().decode(WeekDraft.self, from: Data(#"{"draftId":1,"weekStart":"2026-10-12","status":"\#(status)","days":[]}"#.utf8))
        }
        XCTAssertTrue(try week("confirming").saved)
        XCTAssertTrue(try week("confirmed").saved)
        XCTAssertFalse(try week("draft").saved)
        XCTAssertFalse(try week("undone").saved)
    }
}
