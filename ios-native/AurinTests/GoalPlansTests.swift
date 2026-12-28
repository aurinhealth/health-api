import XCTest
@testable import Aurin

/// Choosing a plan (approved goals, choose-plan, training-focus, training-time):
/// the races, the weeks' colours, the pace of losing weight and the time for training.
@MainActor
final class GoalPlansTests: XCTestCase {
    // MARK: Losing weight

    func testThePaceIsAtMostOnePercentOfTheWeight() {
        XCTAssertEqual(LosePace.allowed(100), [0.25, 0.5, 0.75, 1])
        XCTAssertEqual(LosePace.allowed(81.4), [0.25, 0.5, 0.75])
        XCTAssertEqual(LosePace.allowed(52), [0.25, 0.5])
        // The slowest one always; without a weight never the fastest.
        XCTAssertEqual(LosePace.allowed(20), [0.25])
        XCTAssertEqual(LosePace.allowed(nil), [0.25, 0.5, 0.75])
        XCTAssertEqual([0.25, 0.5, 0.75, 1].map(LosePace.id), ["lose_0.25", "lose_0.5", "lose_0.75", "lose_1"])
    }

    func testATargetBelowAHealthyWeightIsRefused() {
        XCTAssertNil(LosePace.problem(weight: 81.4, target: 78, height: 180))
        XCTAssertNotNil(LosePace.problem(weight: 81.4, target: 55, height: 180))
        XCTAssertNotNil(LosePace.problem(weight: 81.4, target: 85, height: 180))
        XCTAssertNotNil(LosePace.problem(weight: 81.4, target: nil, height: 180))
        // No height yet: only the weight decides.
        XCTAssertNil(LosePace.problem(weight: 81.4, target: 55, height: nil))
    }

    // MARK: Races

    func testEveryPopularRaceHasADayAheadOrAMonth() {
        for race in PopularRace.all {
            XCTAssertTrue(race.date != nil || race.expected != nil, race.name)
            XCTAssertTrue(["ride", "run", "swim", "triathlon"].contains(race.sport), race.name)
            XCTAssertNotNil(race.picture.image, race.name)
        }
        XCTAssertEqual(Set(PopularRace.all.map(\.name)).count, PopularRace.all.count)
    }

    func testARaceGoneByHasNoDay() throws {
        let race = try XCTUnwrap(PopularRace.all.first { $0.date != nil })
        let day = try XCTUnwrap(race.date)
        XCTAssertEqual(race.upcoming(ISODay.shift(day, -30)), day)
        XCTAssertNil(race.upcoming(ISODay.shift(race.end ?? day, 1)))
    }

    func testThePlanTakesItsClosestLength() {
        XCTAssertEqual(RaceDraft.planKm(154, options: [100, 160, 200], usual: 160), 160)
        XCTAssertEqual(RaceDraft.planKm(174, options: [50, 80, 100], usual: 80), 100)
        XCTAssertEqual(RaceDraft.planKm(42.2, options: nil, usual: 42.195), 42.195)
        XCTAssertEqual(RaceDraft.planKm(nil, options: [100, 160], usual: 160), 160)
    }

    func testARaceIsSavedAsTheGoalAndOwnWordsStay() {
        var race = RaceDraft.own("triathlon")
        race.date = "2027-07-04"
        let saved = race.applied(to: ["sportGoal": .string("under five hours")], title: "Challenge Roth", km: 226)
        XCTAssertEqual(saved["goalType"]?.string, "race")
        XCTAssertEqual(saved["eventSport"]?.string, "tri")
        XCTAssertEqual(saved["eventDate"]?.string, "2027-07-04")
        XCTAssertEqual(saved["eventKm"]?.number, 226)
        XCTAssertEqual(saved["sportGoal"]?.string, "under five hours")
    }

    func testTheRacesSportJoinsTheWeekAndNoOtherIsLost() {
        var race = RaceDraft.own("swim")
        race.date = "2027-07-04"
        let saved = race.applied(to: ["sports": .array([.string("ride"), .string("strength")])], title: "Lake", km: 1.5)
        XCTAssertEqual(SportsChoice(profile: saved).kinds, ["ride", "swim", "strength"])
        // Never chosen: every sport counts already.
        XCTAssertNil(race.applied(to: [:], title: "Lake", km: 1.5)["sports"])
    }

    func testARaceOnSeveralDaysAsksForTheAthletesOwn() throws {
        let masters = try XCTUnwrap(PopularRace.all.first { $0.name == "Budapest Masters" })
        let draft = RaceDraft(masters, today: "2027-01-01")
        XCTAssertNil(draft.date)
        XCTAssertEqual(draft.from, masters.date)
        XCTAssertEqual(draft.lengths.map(raceDistance), ["50 m", "100 m", "200 m", "400 m", "800 m", raceDistance(1.5)])
        XCTAssertNil(draft.km)
    }

    func testTheSavedRaceIsTheCurrentOneAlsoWithoutADate() throws {
        let plans = TrainingPlans(templates: [], active: nil, activeGym: nil, started: nil)
        let newYork = try XCTUnwrap(PopularRace.all.first { $0.name == "New York City Marathon" })
        let boston = try XCTUnwrap(PopularRace.all.first { $0.name == "Boston Marathon" })
        let profile: JSONObject = ["goalType": .string("race"), "eventName": .string("New York City Marathon")]
        XCTAssertTrue(PlanGoalList.isCurrent(newYork, plans: plans, profile: profile))
        XCTAssertFalse(PlanGoalList.isCurrent(boston, plans: plans, profile: profile))
        XCTAssertFalse(PlanGoalList.isCurrent(newYork, plans: plans, profile: ["goalType": .string("lose"), "eventName": .string("New York City Marathon")]))
        XCTAssertEqual(PlanGoal.current(plans, profile: ["goalType": .string("lose")]), .lose)
        XCTAssertNil(PlanGoal.current(plans, profile: [:]))
    }

    func testTheGoalTimeKeepsItsPaceOverThePlansLength() throws {
        let template = try JSONDecoder().decode(TrainingPlans.Template.self, from: Data(#"{"id":"run-ultra","sport":"run","name":"Ultra","goal":"","description":"","level":"advanced","weeksCount":16,"days":[4,5],"race":{"km":50,"options":[50,80,100]},"weeks":[]}"#.utf8))
        let race = RaceDraft(sport: "run", plan: "run-ultra", name: "UTMB", date: "2027-08-28", km: 170, target: 170 * 600, picture: .utmb)
        let setup = PlanSetup(pick: PlanPick(templateId: "run-ultra", race: race), template: template)
        XCTAssertEqual(setup.planKm, 100)
        XCTAssertEqual(setup.planTarget, 100 * 600)
        XCTAssertEqual(setup.target, 170 * 600)
        setup.target = nil
        XCTAssertNil(setup.planTarget)
    }

    func testTheRaceIsSavedWithItsGoalTimeOnlyForARun() {
        var race = RaceDraft.own("run")
        race.target = 6300
        XCTAssertEqual(race.applied(to: [:], title: "Half", km: 21.1)["eventTarget"], .number(6300))
        race.target = nil
        XCTAssertEqual(race.applied(to: ["eventTarget": .number(6300)], title: "Half", km: 21.1)["eventTarget"], .null)
        var ride = RaceDraft.own("ride")
        ride.target = 6300
        XCTAssertEqual(ride.applied(to: [:], title: "Fondo", km: 100)["eventTarget"], .null)
    }

    func testTheGoalTimeInSettingsIsTheRunningPlans() throws {
        let json = #"{"templates":[],"active":{"templateId":"run-ultra","name":"Ultra","startDate":"2027-05-10","raceDate":"2027-08-28","raceKm":100,"week":2,"weeksCount":16,"started":true,"race":{"km":100,"target":60000},"template":{"id":"run-ultra","sport":"run","name":"Ultra","goal":"","description":"","level":"advanced","weeksCount":16,"days":[4,5],"race":{"km":50,"options":[50,80,100]},"weeks":[]}},"activeGym":null,"started":null}"#
        let active = try XCTUnwrap(JSONDecoder().decode(TrainingPlans.self, from: Data(json.utf8)).active)
        var profile: JSONObject = ["eventSport": .string("run"), "eventDate": .string("2027-08-28"), "eventKm": .number(170), "eventTarget": .number(1000)]
        // The plan prepares for 100 of the 170 km: at its pace over a day, so the time saved with the race.
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: active), 1000)
        profile["eventKm"] = .number(130)
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: active), 78000)
        // Changed to a race this plan is not for: its own time stays.
        profile["eventKm"] = .number(21.1)
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: active), 1000)
        profile["eventKm"] = .number(100)
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: active), 60000)
        // Another race than the plan's, and no plan: the time saved with the race.
        profile["eventDate"] = .string("2027-10-01")
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: active), 1000)
        XCTAssertEqual(GoalsSettingsView.goalTime(profile, plan: nil), 1000)
        XCTAssertNil(GoalsSettingsView.goalTime([:], plan: nil))
        // 42.2 in the profile and 42.195 km in the plan are the same race.
        XCTAssertEqual(RaceDraft.target(13500, from: 42.2, to: 42.195), 13500)
    }

    func testTheHourForTheFTPTestChangesOnlyItsDay() throws {
        XCTAssertEqual(PlanSetup.minutes([0, 45, 0, 30, 0, 15, 45], on: 5, needed: 60), [0, 45, 0, 30, 0, 60, 45])
        // Enough already, or no limit: nothing to save.
        XCTAssertNil(PlanSetup.minutes([75, 45, -1, 30, 0, 15, 45], on: 0, needed: 60))
        XCTAssertNil(PlanSetup.minutes([75, 45, -1, 30, 0, 15, 45], on: 2, needed: 60))
        XCTAssertTrue(PlanSetup.ownWeek(.object(["source": .string("week")])))
        XCTAssertTrue(PlanSetup.ownWeek(.object(["source": .string("default"), "alternate": .string("2026-10-12")])))
        XCTAssertFalse(PlanSetup.ownWeek(.object(["source": .string("default"), "alternate": .null])))
        let room = try JSONDecoder().decode(PlanPreview.TestRoom.self, from: Data(#"{"day":4,"minutes":15,"needed":60,"room":true,"days":[{"day":0,"minutes":0,"plan":[0,1,3,5]},{"day":5,"minutes":45},{"day":6,"minutes":null}]}"#.utf8))
        XCTAssertEqual(room.missing, 45)
        XCTAssertEqual((0..<4).map(room.filled), [true, false, false, false])
        XCTAssertNil(TestDaySheet.now(room.days[2]))
    }

    func testAStartedPlanSetsTheGoalUnlessItGoesWithAnotherOne() {
        XCTAssertEqual(PlanSetup.goal(for: PlanPick(templateId: "gym-muscle"), sport: "gym", plans: nil), .strength)
        XCTAssertEqual(PlanSetup.goal(for: PlanPick(templateId: "ride-ftp"), sport: "ride", plans: nil), .fitness)
        XCTAssertNil(PlanSetup.goal(for: PlanPick(templateId: "ride-ftp", beside: true), sport: "ride", plans: nil))
        XCTAssertEqual(PlanGoal.strength.applied(to: ["sportGoal": .string("závod")])["sportGoal"]?.string, FocusChoice.goalTexts["muscle"])
        XCTAssertEqual(PlanGoal.strength.applied(to: ["sportGoal": .string("bench 100 kg")])["sportGoal"]?.string, "bench 100 kg")
    }

    // MARK: The weeks

    private func preview(_ json: String) throws -> PlanPreview { try JSONDecoder().decode(PlanPreview.self, from: Data(json.utf8)) }

    func testAShortenedRacePlanStartsWithItsFirstRealWeek() throws {
        let weeks = ["base", "recovery", "build", "race"].enumerated().map { i, phase in
            #"{"week":\#(i + 1),"phase":"\#(phase)","phaseLabel":"\#(phase)","keys":[],"race":false,"sessions":4,"minutes":\#(200 + i),"tss":100}"#
        }.joined(separator: ",")
        let plan = try preview(#"{"startDate":"2026-12-07","endDate":"2027-01-03","days":[1,3],"weeks":[\#(weeks)],"totals":{"sessions":16,"minutes":806,"tss":400},"firstWeek":3}"#)
        XCTAssertEqual(PlanSetup.weeks(plan).map(\.minutes), [202, 203])
        XCTAssertEqual(PlanSetup.weeks(plan).map(\.number), [1, 2])
        XCTAssertEqual(PlanSetup.firstMonday(plan), "2026-12-21")
        XCTAssertNil(plan.first)
    }

    func testAnOlderServerHasNoSetsOrFirstWeek() throws {
        let plan = try preview(#"{"startDate":"2027-01-04","endDate":"2027-01-10","days":[0],"weeks":[{"week":1,"phase":"build","phaseLabel":"Build","keys":[],"race":false,"sessions":1,"minutes":60,"tss":0}],"totals":{"sessions":1,"minutes":60,"tss":0}}"#)
        XCTAssertNil(plan.weeks[0].sets)
        let new = try preview(#"{"startDate":"2027-01-04","endDate":"2027-01-10","days":[0],"first":[{"date":"2027-01-04","sport":"gym","label":"full body","minutes":60,"sets":18}],"weeks":[{"week":1,"phase":"build","phaseLabel":"Build","keys":[],"race":false,"sessions":1,"minutes":60,"tss":0,"sets":18}],"totals":{"sessions":1,"minutes":60,"tss":0}}"#)
        XCTAssertEqual(new.first?.first?.sets, 18)
        XCTAssertEqual(PlanSetup.weeks(new).first?.sets, 18)
    }

    // MARK: Time for training

    func testTheCaptionCountsTrainingAndRestDays() {
        let language = L10n.language
        defer { L10n.setLanguage(language) }
        L10n.setLanguage("en")
        XCTAssertEqual(TimeForTrainingContent.caption([45, 0, 90, 0, 0, 30, 225]), "4 training days, 3 rest days")
        XCTAssertEqual(TimeForTrainingContent.caption([60, 45, 60, 60, 0, 60, 60]), "6 training days, 1 rest day")
        XCTAssertEqual(TimeForTrainingContent.caption(Array(repeating: 60, count: 7)), "7 training days")
    }

    // MARK: Training focus

    func testTheFocusCardIsTheRaceOrTheGoal() {
        let race: JSONObject = ["goalType": .string("race"), "eventName": .string("Berlin Marathon"), "eventSport": .string("run")]
        XCTAssertEqual(TrainingFocusContent.Goal(plans: nil, profile: race).title, "Berlin Marathon")
        XCTAssertEqual(TrainingFocusContent.Goal(plans: nil, profile: race).raceSport, "run")
        // A triathlon keeps all its sports: none leads alone.
        var tri = race
        tri["eventSport"] = .string("tri")
        XCTAssertNil(TrainingFocusContent.Goal(plans: nil, profile: tri).raceSport)
        XCTAssertEqual(TrainingFocusContent.Goal(plans: nil, profile: ["goalType": .string("muscle")]).title, PlanGoal.strength.title)
        XCTAssertEqual(PlanGoal.allCases.map(\.profile), ["race", "muscle", "lose", "fitness"])
    }

    func testATapOnASportLeadsAloneAndATriathleteKeepsTheOthers() {
        let one = TrainingFocusContent.led(SportsChoice(kinds: ["ride", "run"], mains: ["ride"]), by: "run")
        XCTAssertEqual(one.mains, ["run"])
        XCTAssertEqual(one.kinds, ["ride", "run"])
        let three = SportsChoice(kinds: ["ride", "run", "swim"], mains: ["ride", "run", "swim"])
        XCTAssertEqual(TrainingFocusContent.led(three, by: "swim").mains, ["ride", "run"])
    }

    func testAPlanThatWouldWaitSaysWhy() {
        XCTAssertNil(PlanSetupContent.waits(nil))
        XCTAssertNotEqual(PlanSetupContent.waits("sick"), PlanSetupContent.waits("injured"))
        XCTAssertNotNil(PlanSetupContent.waits("break"))
    }
}
