import XCTest
@testable import Aurin

/// Week plan (redesign W): the week from the calendar, its sentences and Plan settings' choices.
final class WeekPlanTests: XCTestCase {
    private func calendar() throws -> [String: CalendarDay] {
        let json = #"""
        [{"date":"2026-10-05","primary":"ride","count":1,"minutes":90,"kcal":800,"planned":0,"activities":[
            {"id":"a1","sport":"ride","status":"done","title":"Endurance","date":"2026-10-05","minutes":92,"compliance":102,"plannedId":"planned:1"}]},
         {"date":"2026-10-07","primary":"walk","count":1,"minutes":40,"kcal":150,"planned":1,"activities":[
            {"id":"w1","sport":"walk","status":"done","title":"Walk","date":"2026-10-07","minutes":40},
            {"id":"p2","sport":"run","status":"planned","title":"Easy run","date":"2026-10-07","minutes":45,"eventId":"planned:2"}]},
         {"date":"2026-10-08","primary":"ride","count":0,"minutes":0,"kcal":0,"planned":2,"activities":[
            {"id":"p3","sport":"strength","status":"planned","title":"Gym","date":"2026-10-08","minutes":45},
            {"id":"a3","sport":"run","status":"done","title":"Run","date":"2026-10-08","minutes":30,"compliance":80},
            {"id":"p4","sport":"ride","status":"planned","title":"Tempo","date":"2026-10-08","minutes":60,"eventId":"planned:4"}]}]
        """#
        let days = try JSONDecoder().decode([CalendarDay].self, from: Data(json.utf8))
        return Dictionary(uniqueKeysWithValues: days.map { ($0.date, $0) })
    }

    func testWeekFromCalendar() throws {
        let week = WeekPlanWeek(monday: "2026-10-05", today: "2026-10-08", calendar: try calendar())
        XCTAssertEqual(week.days.first, "2026-10-05")
        XCTAssertEqual(week.sunday, "2026-10-11")
        // A walk without a plan is left out; done first, then planned, as they came.
        XCTAssertEqual(week.sessions.map(\.id), ["a1", "p2", "a3", "p3", "p4"])
        XCTAssertEqual(week.count, 5)
        XCTAssertEqual(week.minutes, 92 + 45 + 30 + 45 + 60)
        // Only what is planned from today on is still to go (Wednesday's run before today is not).
        XCTAssertEqual(week.minutesToGo, 105)
        XCTAssertTrue(week.hasPlanned)
        XCTAssertTrue(week.hasEarlier)
        // A removed workout waits hidden for the toast.
        let hidden = WeekPlanWeek(monday: "2026-10-05", today: "2026-10-08", calendar: try calendar(), hidden: ["p4"])
        XCTAssertEqual(hidden.minutesToGo, 45)
        let next = WeekPlanWeek(monday: "2026-10-12", today: "2026-10-08", calendar: try calendar())
        XCTAssertEqual(next.count, 0)
        XCTAssertFalse(next.hasPlanned)
    }

    func testSentences() {
        let language = L10n.language
        defer { L10n.setLanguage(language) }
        L10n.setLanguage("en")
        XCTAssertEqual(WeekPlanText.done(4, of: 8), "4 of 8 planned workouts done")
        XCTAssertEqual(WeekPlanText.summary(count: 8, minutes: 442), "8 workouts, 7\u{00A0}h\u{00A0}22\u{00A0}min")
        XCTAssertEqual(WeekPlanText.summary(count: 0, minutes: 0), "No workouts")
        XCTAssertEqual(WeekPlanText.dayWord("2026-10-08", today: "2026-10-08"), "Today")
        XCTAssertTrue(WeekPlanText.replans(from: "2026-11-12", to: "2026-11-22").hasSuffix("Finished workouts stay."))
        XCTAssertEqual(WeekPlanSettingsText.day(-1), "–")
        XCTAssertEqual(WeekPlanSettingsText.day(0), "Day off")
        XCTAssertEqual(WeekPlanSettingsText.day(360), "6\u{00A0}h+")
        XCTAssertEqual(WeekPlanSettingsText.total([60, -1, 0, 90, 45, 120, 180]), "8\u{00A0}h\u{00A0}15\u{00A0}min a week")
        XCTAssertEqual(WeekPlanSettingsText.rest(from: "2026-10-08", today: "2026-10-08"), "Rest from today to Sunday.")
        XCTAssertEqual(WeekPlanSettingsText.rest(from: "2026-10-09", today: "2026-10-08"), "Rest from tomorrow to Sunday.")
        XCTAssertEqual(WeekPlanSettingsText.again(["2026-11-28"]), "Plan Sat, Nov 28 again?")
        XCTAssertEqual(WeekPlanSettingsText.again(["2026-11-28", "2026-12-01"]), "Plan 2 days again?")
        XCTAssertEqual(WeekPlanSettingsText.plans(["2026-11-28"]), "Plans Sat, Nov 28. Your other workouts stay.")
        XCTAssertEqual(WeekPlanText.affects(.init(kind: "hard_in_a_row", dates: ["2026-11-27", "2026-11-28"])),
                       "Fri, Nov 27 and Sat, Nov 28 are now two demanding days in a row.")
        XCTAssertEqual(WeekPlanText.recalculateAdvice(from: "2026-11-26", to: "2026-12-06"), "I'd recalculate Nov 26 to Dec 6 and keep your sports.")
    }

    /// Petr 2026-11-24/25: Generate plans again only the days changed; a gym added for today stays.
    func testGeneratePlansOnlyTheDaysChanged() {
        let mon = "2026-11-23", next = "2026-11-30", today = "2026-11-24"
        let empty = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [])
        let usual = [120, 150, 150, 150, 120, 360, 360]
        var changed = empty
        changed.toggle("ride", day: 2)
        changed.toggle("gym", day: 5)
        var nextChanged = empty
        nextChanged.toggle("gym", day: 0)
        func days(_ choices: [String: WeekPlanChoice], usualNow: [Int] = usual) -> [String] {
            WeekPlanGenerator.changedDays(weeks: [mon, next], today: today, choices: choices, original: [mon: empty, next: empty],
                                          usual: usualNow, usualBefore: usual)
        }
        XCTAssertEqual(days([mon: changed, next: nextChanged]), ["2026-11-25", "2026-11-28", "2026-11-30"], "today and the days between stay")
        XCTAssertEqual(days([mon: empty, next: empty]), [], "nothing changed: the whole plan")
        var monday = empty
        monday.makeRest(0)
        XCTAssertEqual(days([mon: monday, next: empty]), [], "a day before today does not count")
        var longerSaturday = usual
        longerSaturday[5] = 240
        XCTAssertEqual(days([mon: empty, next: empty], usualNow: longerSaturday), ["2026-11-28", "2026-12-05"], "a weekday's time: both weeks")
    }

    /// A chosen day without a workout stays with its reason until it gets one or the choice changes.
    func testOpenDays() throws {
        let json = #"""
        {"items":[],"open":[{"date":"2026-10-07","sport":"ride","slot":0,"kind":"time","reason":"Only 20 min free, a ride needs at least 30.",
          "shorter":{"minutes":30},"move":{"date":"2026-10-08","minutes":60}},
         {"date":"2026-10-09","sport":"gym","slot":0,"kind":"off","reason":"Gym is off in Settings."}]}
        """#
        let open = try XCTUnwrap(JSONDecoder().decode(WeekProposalResponse.Proposal.self, from: Data(json.utf8)).open)
        XCTAssertEqual(open.map(\.shorter?.minutes), [30, nil])
        XCTAssertEqual(open.first?.move?.date, "2026-10-08")
        XCTAssertNil(try JSONDecoder().decode(WeekProposalResponse.Proposal.self, from: Data(#"{"items":[]}"#.utf8)).open)

        func shown(_ date: String, chosen: [String], sessions: [String] = [], today: String = "2026-10-05") -> Int {
            WeekOpenDays.shown(open, on: date, today: today, chosen: chosen, sessions: sessions).count
        }
        XCTAssertEqual(shown("2026-10-07", chosen: ["ride"]), 1)
        XCTAssertEqual(shown("2026-10-07", chosen: ["ride"], sessions: ["ride"]), 0, "it has a workout now")
        XCTAssertEqual(shown("2026-10-07", chosen: ["run"]), 0, "the choice changed")
        XCTAssertEqual(shown("2026-10-07", chosen: ["ride"], today: "2026-10-08"), 0, "the day passed")
        XCTAssertEqual(shown("2026-10-09", chosen: ["gym"], sessions: ["strength"]), 0)

        // Planned again: only those days change, the past ones go.
        XCTAssertEqual(WeekOpenDays.merged(open, with: [], on: ["2026-10-07"], today: "2026-10-05").map(\.date), ["2026-10-09"])
        XCTAssertEqual(WeekOpenDays.merged(open, with: [], on: [], today: "2026-10-08").map(\.date), ["2026-10-09"])
        // An old offer: the day is a rest day, has the sport, or no longer the time.
        XCTAssertTrue(WeekOpenDays.fits("ride", minutes: 60, chosen: ["gym"], available: 120, used: 60))
        XCTAssertTrue(WeekOpenDays.fits("ride", minutes: 60, chosen: [], available: -1, used: 0))
        XCTAssertFalse(WeekOpenDays.fits("ride", minutes: 60, chosen: [], available: 0, used: 0))
        XCTAssertFalse(WeekOpenDays.fits("ride", minutes: 60, chosen: ["ride"], available: 120, used: 0))
        XCTAssertFalse(WeekOpenDays.fits("ride", minutes: 60, chosen: ["gym"], available: 120, used: 90))
        XCTAssertEqual(shown("2026-10-07", chosen: ["ride", "ride"], sessions: ["ride"]), 1, "the second one is still open")
        XCTAssertEqual(WeekOpenDays.moved([["ride"], [], ["run"]], sport: "ride", from: 0, to: 2), [[], [], ["run", "ride"]])
    }

    /// Add workout: a day holds one gym plan, any number of the other sports.
    func testSecondGymOfTheDayIsRefusedPlainly() throws {
        let days = try calendar(), thursday = try XCTUnwrap(days["2026-10-08"]).activities, wednesday = try XCTUnwrap(days["2026-10-07"]).activities
        XCTAssertNotNil(WeekPlanGenerator.refusal("gym", there: thursday))
        XCTAssertNil(WeekPlanGenerator.refusal("ride", there: thursday))
        XCTAssertNil(WeekPlanGenerator.refusal("gym", there: wednesday))
    }

    /// Add workout: a swim goes to the pool, with its metres; outdoor would be open water.
    func testAnAddedSwimIsInThePool() {
        XCTAssertEqual(WeekPlanGenerator.place("swim"), "indoor")
        XCTAssertEqual(WeekPlanGenerator.place("ride"), "outdoor")
        XCTAssertEqual(WeekPlanGenerator.place("run"), "outdoor")
    }

    /// What Generate saves and what makes way for it, as one request.
    func testWeekSaveRequest() throws {
        let removals = WeekPlanGenerator.removals(["2026-10-07", "2026-10-08"], calendar: try calendar())
        XCTAssertEqual(removals.count, 3, "the planned ones only")
        XCTAssertEqual(removals[0], ["date": .string("2026-10-07"), "eventId": .string("planned:2")])
        XCTAssertEqual(removals[1], ["date": .string("2026-10-08"), "gym": .bool(true)])

        var run = WeekSessionDraft(date: "2026-10-08", sport: "run", minutes: 20, environment: "outdoor")
        run.brick = true
        let ride = WeekSessionDraft(date: "2026-10-08", sport: "ride", minutes: 60, environment: "indoor")
        let add = WeekPlanGenerator.additions([ride, run])
        XCTAssertEqual(add[0]["environment"], .string("indoor"))
        XCTAssertNil(add[0]["after"])
        XCTAssertEqual(add[1]["after"], .number(0))
    }

    /// A gym day's new length replaces the day's plan and keeps its time.
    func testResizedGymTakesTheDaysPlace() throws {
        let json = #"{"id":"g","sport":"strength","status":"planned","title":"Full Body","date":"2026-10-08","time":"17:30","minutes":70,"eventId":"planned:9"}"#
        let gym = try JSONDecoder().decode(CalendarActivity.self, from: Data(json.utf8))
        let add = WeekPlanGenerator.resized(gym, draftId: 5, rows: [[.string("WORK")]])
        XCTAssertEqual(add, ["sport": .string("gym"), "date": .string("2026-10-08"), "draftId": .number(5),
                             "rows": .array([.array([.string("WORK")])]), "startTime": .string("17:30")])
        XCTAssertEqual(WeekPlanGenerator.removals([gym]), [["date": .string("2026-10-08"), "eventId": .string("planned:9"), "gym": .bool(true)]])
    }

    func testResizedSwimTakesItsOwnPlace() throws {
        let json = #"{"id":"s","sport":"swim","status":"planned","title":"Technique","date":"2026-10-08","minutes":30,"eventId":"planned:7"}"#
        let swim = try JSONDecoder().decode(CalendarActivity.self, from: Data(json.utf8))
        XCTAssertEqual(WeekPlanGenerator.resized(swim, workoutId: "swim-technique-2", environment: "indoor"),
                       ["sport": .string("swim"), "date": .string("2026-10-08"), "workoutId": .string("swim-technique-2"), "environment": .string("indoor")])
        XCTAssertEqual(WeekPlanGenerator.removals([swim]), [["date": .string("2026-10-08"), "eventId": .string("planned:7")]])
    }

    func testDayChoices() {
        var choice = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [6])
        choice.toggle("ride", day: 0)
        choice.toggle("run", day: 0)
        XCTAssertEqual(choice.days[0], ["ride", "run"])
        // A third sport replaces the first.
        choice.toggle("swim", day: 0)
        XCTAssertEqual(choice.days[0], ["run", "swim"])
        choice.toggle("run", day: 0)
        XCTAssertEqual(choice.days[0], ["swim"])
        // A sport on a rest day ends the rest; Rest clears the sports.
        choice.toggle("gym", day: 6)
        XCTAssertFalse(choice.rest.contains(6))
        choice.makeRest(0)
        XCTAssertEqual(choice.days[0], [])
        XCTAssertTrue(choice.rest.contains(0))
        choice.auto(0)
        XCTAssertFalse(choice.rest.contains(0))
        // Rest days go as 0; a rest day cleared gets the usual time back.
        let rested = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [3, 4])
        let minutes = rested.minutes(base: [60, 0, 60, 0, 0, 120, 90], usual: [60, 30, 60, 45, 45, 120, 90], before: [1])
        XCTAssertEqual(minutes, [60, 30, 60, 0, 0, 120, 90])
    }

    func testSportLimits() {
        XCTAssertEqual(WeekPlanSport.minMinutes("swim"), 15)
        XCTAssertEqual(WeekPlanSport.minMinutes("run"), 20)
        // No 3 h cap for a long run.
        XCTAssertGreaterThan(WeekPlanSport.maxMinutes("run"), 180)
        XCTAssertEqual(WeekPlanPrefs.sports, ["ride", "run", "swim", "gym"])
    }

    /// Other sports in Plan settings: a practice or match per day, two at most, and Generate replans from the day before it.
    func testOtherSportsOnADay() throws {
        var choice = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [])
        choice.toggle("gym", day: 5)
        choice.toggleEvent("Soccer", day: 5)
        XCTAssertEqual(choice.events[5], [OtherSportEvent(type: "Soccer", kind: "training", minutes: 75)])
        XCTAssertEqual(choice.days[5], ["gym"], "the day's own sports stay")
        choice.setEvent("Soccer", day: 5, kind: "match")
        XCTAssertEqual(choice.events[5][0].minutes, 90, "a usual length follows the kind")
        choice.setEvent("Soccer", day: 5, minutes: 400)
        XCTAssertEqual(choice.events[5][0].minutes, 300)
        choice.toggleEvent("Boxing", day: 5)
        choice.toggleEvent("Tennis", day: 5)
        XCTAssertEqual(choice.events[5].map(\.type), ["Boxing", "Tennis"], "a third replaces the first")
        choice.toggleEvent("Boxing", day: 5)
        XCTAssertEqual(choice.events[5].map(\.type), ["Tennis"])

        let empty = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [])
        var match = empty
        match.toggleEvent("Soccer", day: 5)
        let days = WeekPlanGenerator.changedDays(weeks: ["2026-11-23"], today: "2026-11-24", choices: ["2026-11-23": match],
                                                 original: ["2026-11-23": empty], usual: Array(repeating: 60, count: 7), usualBefore: Array(repeating: 60, count: 7))
        XCTAssertEqual(days, ["2026-11-27", "2026-11-28"], "the day before a match changes too")

        let prefs = try JSONDecoder().decode(JSONValue.self, from: Data(#"{"days":[[],[],[],[],[],["gym"],[]],"events":[[],[],[],[],[],[{"type":"Soccer","kind":"match","minutes":95}],[]],"availability":[{"minutes":30,"ownMinutes":60,"calendarMinutes":30}],"source":"week","calendar":true}"#.utf8))
        XCTAssertEqual(OtherSports.events(prefs)[5], [OtherSportEvent(type: "Soccer", kind: "match", minutes: 95)])
        let sent = OtherSports.uncapped(OtherSports.edited(prefs, events: Array(repeating: [], count: 7)))
        XCTAssertEqual(OtherSports.events(sent)[5], [])
        guard case .object(let o) = sent, case .array(let days)? = o["availability"], case .object(let day) = days[0] else { return XCTFail("no availability") }
        XCTAssertEqual(day["minutes"], .number(60), "the day's own time goes back, not the calendar's cap")
        XCTAssertNil(day["calendarMinutes"])
        XCTAssertNil(o["source"])
    }

    /// Repeat every week off keeps the practice in the week it was turned off in; a removal from one day leaves the usual week.
    func testRepeatAndRemoveOtherSport() {
        let mon = "2026-11-23", next = "2026-11-30"
        let soccer = OtherSportEvent(type: "Soccer")
        var usualEvents = Array(repeating: [OtherSportEvent](), count: 7)
        usualEvents[1] = [soccer]
        let before = usualEvents
        let loaded = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [], events: usualEvents)
        var choices = [mon: loaded, next: loaded]
        let original = choices
        WeekPlanGenerator.setRepeat("Soccer", day: 1, week: mon, on: false, weeks: [mon, next], choices: &choices, usualEvents: &usualEvents)
        XCTAssertEqual(usualEvents[1], [])
        XCTAssertEqual(choices[mon]?.events[1], [soccer], "this week keeps it")
        XCTAssertEqual(choices[next]?.events[1], [], "the next week follows the usual week")
        XCTAssertTrue(WeekPlanGenerator.needsSave(choices[mon]!, original: original[mon], usualEvents: usualEvents, usualEventsBefore: before),
                      "this week is sent, or it would follow the usual week and lose it")
        XCTAssertTrue(WeekPlanGenerator.needsSave(choices[next]!, original: original[next], usualEvents: usualEvents, usualEventsBefore: before))
        XCTAssertFalse(WeekPlanGenerator.needsSave(loaded, original: loaded, usualEvents: before, usualEventsBefore: before))

        // A match on the next Monday: this Sunday replans too.
        var nextMatch = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [])
        nextMatch.toggleEvent("Soccer", day: 0)
        let empty = WeekPlanChoice(days: Array(repeating: [], count: 7), rest: [])
        let days = WeekPlanGenerator.changedDays(weeks: [mon, next], today: "2026-11-24", choices: [mon: empty, next: nextMatch],
                                                 original: [mon: empty, next: empty], usual: Array(repeating: 60, count: 7), usualBefore: Array(repeating: 60, count: 7))
        XCTAssertEqual(days, ["2026-11-29", "2026-11-30"])
    }
}
