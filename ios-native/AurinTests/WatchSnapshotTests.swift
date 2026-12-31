import XCTest
@testable import Aurin

/// What the iPhone sends the Apple Watch app (WatchBridge.snapshot) from the sample day.
final class WatchSnapshotTests: XCTestCase {
    @MainActor
    func testSampleDay() throws {
        let today = DemoData.today
        var s = WatchBridge.snapshot(today, health: DemoData.health)
        // Whole seconds: a fraction can come back a hair different from JSON.
        s.updated = Date(timeIntervalSince1970: 1_791_450_000)
        XCTAssertEqual(s.date, today.date)
        XCTAssertEqual(s.readiness, 78)
        // The line under the watch's number: the iPhone's, never advice (watch review 2026-11-25).
        XCTAssertEqual(s.numbersLine, "hard")
        XCTAssertEqual(s.sleep?.minutes, 432)
        XCTAssertEqual(s.sleep?.start, "23:33")
        XCTAssertEqual(s.sleep?.end, "7:02")
        // Health's 30 days of HRV and resting HR, its seven nights and the stages.
        XCTAssertEqual(s.hrv?.series.count, 30)
        XCTAssertEqual(s.restingHR?.series.count, 30)
        XCTAssertEqual(s.sleep?.nights.count, 7)
        XCTAssertEqual(s.sleep?.deep, 83)
        XCTAssertEqual(s.hrv?.low, 55)
        XCTAssertEqual(s.strain.score, 8.4)
        XCTAssertEqual(s.strain.low, 11.4)
        // What the workouts still planned add, the dotted part of the iPhone's
        // dial, not the day's planned total 13.1 (watch review 2026-11-25): the
        // sample day's gym has no TSS, so nothing.
        XCTAssertEqual(s.strain.planned, today.strainStillPlanned)
        XCTAssertEqual(s.strain.planned, 0)

        // A morning with last night: its HRV is this morning's (Today audit 20).
        XCTAssertFalse(s.awaitingNight)
        var waiting = s
        waiting.readiness = nil
        waiting.sleep?.minutes = nil
        XCTAssertTrue(waiting.awaitingNight)
        // No HRV or resting HR history (no wearable at night): nothing to wait for.
        waiting.hrv = nil
        waiting.restingHR = nil
        XCTAssertFalse(waiting.awaitingNight)

        // Through WatchConnectivity and back.
        let data = try XCTUnwrap(s.encoded())
        XCTAssertEqual(WatchSnapshot.decode(data), s)
    }

    /// The watch's Today by 1.2: the hours until hard effort as the iPhone's
    /// card counts them, yesterday's number, the night's stages and the race.
    @MainActor
    func testTheNewToday() throws {
        let today = DemoData.today
        let s = WatchBridge.snapshot(today, health: DemoData.health, training: DemoData.training, night: DemoData.night)
        let time = try XCTUnwrap(today.recoveryTime)
        let ready = try XCTUnwrap(time.ready)
        XCTAssertEqual(try XCTUnwrap(s.ready).timeIntervalSince(ready), 0, accuracy: 1)
        for left in [27.5, 1, 0.2] {
            let now = ready.addingTimeInterval(-left * 3600)
            let hours = try XCTUnwrap(s.recoveryHours(now: now))
            XCTAssertEqual(time.short(zone: s.zone, now: now)?.value, "≈\(hours)\u{00A0}h", "\(left)")
        }
        // Nothing left on a green morning; a worse one still waits for a greener one.
        let after = ready.addingTimeInterval(60)
        XCTAssertNil(s.recoveryHours(now: after))
        XCTAssertNil(time.short(zone: s.zone, now: after))
        var worse = s
        worse.zone = "yellow"
        XCTAssertEqual(worse.recoveryHours(now: after), 0)
        XCTAssertNotNil(time.short(zone: "yellow", now: after))
        // No number yet: no hours either.
        worse.readiness = nil
        XCTAssertNil(worse.recoveryHours(now: ready.addingTimeInterval(-3600)))

        let before = ISODay.shift(today.date, -1)
        XCTAssertEqual(s.yesterday, DemoData.health.readiness.history.last { $0.date == before }.map { Int($0.value.rounded()) })
        XCTAssertNotNil(s.yesterday)
        XCTAssertEqual(s.sleep?.timeline?.count, DemoData.night.night?.segments?.count)
        XCTAssertGreaterThan(s.sleep?.timeline?.count ?? 0, 1)
        // The race from the training answer until the plans load.
        XCTAssertEqual(s.plan?.name, DemoData.training.event?.name)
        XCTAssertEqual(s.plan?.raceDate, DemoData.training.event?.date)
        XCTAssertEqual(s.plan?.picture, "newyork")
        // Loaded and none runs: the saved race without weeks.
        let none = TrainingPlans(templates: [], active: nil, activeGym: nil, started: nil)
        XCTAssertEqual(WatchBridge.plan(none, event: DemoData.training.event)?.weeks, [])
        XCTAssertNil(WatchBridge.plan(none, event: nil))
        // An older iPhone sends none of it.
        let old = try XCTUnwrap(WatchSnapshot.decode(Data(#"{"date":"2026-10-08","updated":0,"language":"en","strain":{}}"#.utf8)))
        XCTAssertNil(old.ready)
        XCTAssertNil(old.plan)
    }

    /// Food by 1.2: what the workouts add to the goal, done and planned apart, and the drinks with their pictures.
    @MainActor
    func testFoodAndDrinksForTheWatch() throws {
        let work = [WatchSnapshot.Food.Work(sport: "run", kcal: 200, planned: false), WatchSnapshot.Food.Work(sport: "strength", kcal: 150, planned: true)]
        XCTAssertEqual(WatchBridge.work(nil), [])
        let s = WatchBridge.snapshot(DemoData.today, health: DemoData.health, work: work)
        XCTAssertEqual(s.food?.work, work)
        XCTAssertNotNil(s.figure.flatMap(DrinkFigureKind.init(rawValue:)))
        XCTAssertEqual(try XCTUnwrap(WatchSnapshot.decode(JSONEncoder().encode(s))).food?.work, work)
        // Each drink's picture is one the watch has with it.
        for drink in s.drinks ?? [] {
            let picture = try XCTUnwrap(drink.picture)
            XCTAssertNotNil(Bundle.main.url(forResource: "drink-" + picture, withExtension: "webp"), picture)
        }
    }

    /// The coach's first sentence stands large on the watch, the rest under it.
    func testCoachAnswerOnTheWatch() {
        let two = CoachAnswer.split("Keep 65 kg for the next set. You got all 8 reps with 2 more in reserve.")
        XCTAssertEqual(two.lead, "Keep 65 kg for the next set.")
        XCTAssertEqual(two.rest, "You got all 8 reps with 2 more in reserve.")
        // A decimal, a short form and a Czech date end no sentence.
        XCTAssertEqual(CoachAnswer.split("Run 6.5 km easy. Then rest.").lead, "Run 6.5 km easy.")
        XCTAssertEqual(CoachAnswer.split("Závod máš 8. října. Dnes odpočívej.").lead, "Závod máš 8. října.")
        XCTAssertEqual(CoachAnswer.split("Yes").lead, "Yes")
        XCTAssertEqual(CoachAnswer.split("Rest today\n- sleep\n- eat").lead, "Rest today")
        XCTAssertEqual(CoachAnswer.split("Rest today\n- sleep\n- eat").rest, "- sleep\n- eat")
        let long = String(repeating: "word ", count: 20) + "end. Next."
        XCTAssertNil(CoachAnswer.split(long).lead)
        XCTAssertEqual(CoachAnswer.split(long).rest, long)
        XCTAssertNil(CoachAnswer.split("").lead)
    }

    /// The watch's line under the readiness number says what the iPhone's says, word for word.
    func testNumbersLineMatchesIPhone() {
        let english = L10n.language == "en"
        let cases: [(String?, [String])] = [("hard", []), ("steady", []), ("easy", []), ("signs", []), ("usual", []), ("paused", []),
                                            ("steady", ["sleep"]), ("easy", ["sleep", "restingHR"]), ("easy", ["sleep", "hrv", "restingHR"]),
                                            ("hard", ["sleep"]), (nil, []), ("unknown", [])]
        for (key, off) in cases {
            XCTAssertEqual(WatchSnapshot.numbersText(key, off: off, english: english), ReadinessText.numbersLine(key, off: off), "\(key ?? "nil") \(off)")
        }
    }

    @MainActor
    func testWithoutHealth() {
        let s = WatchBridge.snapshot(DemoData.today, health: nil)
        XCTAssertEqual(s.hrv?.series.count, DemoData.today.hrv?.series.count)
        XCTAssertEqual(s.sleep?.nights, [])
        XCTAssertNil(s.sleep?.deep)
    }

    /// Both alarms off: tonight's planned wake time is not an alarm, so the
    /// watch and the iPhone's backup for it ring nothing; a wake time chosen
    /// for that morning only still rings.
    func testNoAlarmWhenBothOff() throws {
        let evening = try XCTUnwrap(WatchSnapshot.Alarm.day("2026-11-06"))
        let now = evening.addingTimeInterval(8 * 3600)
        var alarm = WatchSnapshot.Alarm(work: nil, weekend: nil, evening: "2026-11-06", wake: "9:01", wakeOnce: false)
        XCTAssertNil(alarm.nextWake(after: now))
        alarm.wakeOnce = nil
        XCTAssertNil(alarm.nextWake(after: now))
        alarm.wakeOnce = true
        let morning = try XCTUnwrap(Calendar.current.date(byAdding: .day, value: 1, to: evening))
        XCTAssertEqual(alarm.nextWake(after: now), WatchSnapshot.Alarm.at("9:01", on: morning))
        // The weekend alarm on: Saturday rings at its time.
        alarm.wakeOnce = false
        alarm.weekend = "08:30"
        XCTAssertEqual(alarm.nextWake(after: now), WatchSnapshot.Alarm.at("08:30", on: morning))
    }

    /// Snoozed at 6:30 for nine minutes: new data at 6:33 must not move the alarm to the next day.
    func testASnoozeStaysWhenTheAlarmIsSetAgain() throws {
        let friday = try XCTUnwrap(WatchSnapshot.Alarm.day("2026-11-06"))
        let alarm = WatchSnapshot.Alarm(work: "06:30", weekend: "08:30")
        let rang = try XCTUnwrap(WatchSnapshot.Alarm.at("06:30", on: friday))
        let snoozed = rang.addingTimeInterval(9 * 60)
        XCTAssertEqual(WatchSnapshot.Alarm.next(alarm, snoozed: snoozed, after: rang.addingTimeInterval(180)), snoozed)
        // Over: the next wake time, Saturday's.
        let saturday = try XCTUnwrap(Calendar.current.date(byAdding: .day, value: 1, to: friday))
        XCTAssertEqual(WatchSnapshot.Alarm.next(alarm, snoozed: snoozed, after: snoozed.addingTimeInterval(1)),
                       WatchSnapshot.Alarm.at("08:30", on: saturday))
        XCTAssertNil(WatchSnapshot.Alarm.next(nil, snoozed: nil, after: rang))
    }

    /// Own alarm days: a free Friday rings nothing, Friday moved to the
    /// weekend alarm rings at its time (2026-11-06 is a Friday).
    func testAlarmDays() throws {
        let friday = try XCTUnwrap(WatchSnapshot.Alarm.day("2026-11-06"))
        var alarm = WatchSnapshot.Alarm(work: "06:30", weekend: "08:30")
        XCTAssertEqual(alarm.wake(on: friday), "06:30")
        alarm.workDays = AlarmDays.work & ~(1 << 5)
        XCTAssertNil(alarm.wake(on: friday))
        XCTAssertFalse(alarm.weekendMorning(friday))
        alarm.weekendDays = AlarmDays.weekend | (1 << 5)
        XCTAssertEqual(alarm.wake(on: friday), "08:30")
        XCTAssertTrue(alarm.weekendMorning(friday))
        XCTAssertEqual(AlarmDays.mask(AlarmDays.json(alarm.weekendDays ?? 0), fallback: 0), AlarmDays.weekend | (1 << 5))
        XCTAssertEqual(AlarmDays.mask(nil, fallback: AlarmDays.work), AlarmDays.work)
    }

    /// An alarm for other days wins on its days and its goal survives the
    /// profile round trip (2026-11-06 is a Friday).
    func testOtherAlarm() throws {
        let friday = try XCTUnwrap(WatchSnapshot.Alarm.day("2026-11-06"))
        var alarm = WatchSnapshot.Alarm(work: "06:30", weekend: "08:30")
        alarm.others = [.init(time: "07:15", days: 1 << 5)]
        XCTAssertEqual(alarm.wake(on: friday), "07:15")
        let saved = [OtherAlarm(time: "07:15", days: 1 << 5, goal: 450), OtherAlarm(time: "09:00", days: 1, goal: nil)]
        XCTAssertEqual(OtherAlarm.list(OtherAlarm.json(saved)), saved)
    }

    /// Strain against the target, one rule for the watch app and its
    /// complications: under it is neutral until 18:00, then off.
    func testStrainStanding() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let morning = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 5, hour: 10)))
        let evening = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 5, hour: 18)))
        typealias S = WatchSnapshot.Strain
        XCTAssertEqual(S.standing(1.5, low: 3, high: 6, at: morning, calendar: calendar), .neutral)
        XCTAssertEqual(S.standing(1.5, low: 3, high: 6, at: evening, calendar: calendar), .off)
        XCTAssertEqual(S.standing(4.5, low: 3, high: 6, at: morning, calendar: calendar), .onTarget)
        XCTAssertEqual(S.standing(7.2, low: 3, high: 6, at: morning, calendar: calendar), .off)
        XCTAssertNil(S.standing(4.5, low: nil, high: 6, at: morning, calendar: calendar))
    }

    /// The iPhone's backup time reaches the watch, and older settings without it still decode.
    func testAlarmBackupInSettings() throws {
        var settings = WatchSettings()
        settings.alarmOnWatch = true
        settings.alarmBackup = Date(timeIntervalSince1970: 1_800_000_000)
        let back = try XCTUnwrap(WatchSettings.decode(try XCTUnwrap(settings.encoded())))
        XCTAssertEqual(back.alarmBackup, settings.alarmBackup)
        let old = try XCTUnwrap(#"{"pages":["readiness"],"alarmOnWatch":true}"#.data(using: .utf8))
        XCTAssertNil(try XCTUnwrap(WatchSettings.decode(old)).alarmBackup)
    }

    /// HRV or resting HR: only the worse way out of the usual range is off.
    func testMetricWorse() {
        typealias M = WatchSnapshot.Metric
        XCTAssertEqual(M.worse(50, low: 55, high: 72, higherIsBetter: true), true)
        XCTAssertEqual(M.worse(80, low: 55, high: 72, higherIsBetter: true), false)
        XCTAssertEqual(M.worse(64, low: 55, high: 72, higherIsBetter: true), false)
        XCTAssertEqual(M.worse(60, low: 48, high: 56, higherIsBetter: false), true)
        XCTAssertNil(M.worse(60, low: nil, high: 56, higherIsBetter: false))
    }
}
