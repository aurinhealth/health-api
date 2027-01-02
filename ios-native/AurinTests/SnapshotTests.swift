import SwiftUI
import XCTest
@testable import Aurin

/// Renders whole screens with the sample data to PNG, in light and dark mode.
/// CI passes SNAPSHOT_DIR (as TEST_RUNNER_SNAPSHOT_DIR) and uploads the images,
/// so the design can be checked without a Mac.
@MainActor
final class SnapshotTests: XCTestCase {
    private var outputDirectory: URL {
        let path = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"]
        return path.map { URL(fileURLWithPath: $0) } ?? FileManager.default.temporaryDirectory.appending(path: "snapshots")
    }

    func testTodayScreen() throws {
        try render("today", glow: Palette.Glow.today) { TodayContent(today: DemoData.today).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
    }

    /// Redesign D: the six readiness states on Today (QA-1) with the line
    /// that only describes the numbers, then the status row with an injury's
    /// note and the weather capsule, the morning question and the three dials.
    func testTodayHeroStates() throws {
        typealias R = TodaySnapshot.Readiness
        let states: [(String, R, Bool, Bool, Bool)] = [
            ("score", R(score: 78, zone: "green", numbersLine: "hard"), false, true, false),
            ("lower", R(score: 58, zone: "yellow", numbersLine: "steady", numbersOff: ["hrv", "restingHR"]), false, true, false),
            ("low", R(score: 41, zone: "red", numbersLine: "easy"), false, true, false),
            ("signs", R(score: 52, zone: "yellow", numbersLine: "signs"), false, true, false),
            ("paused", R(score: 70, zone: "green", numbersLine: "paused"), false, true, false),
            ("learning", R(score: nil, zone: nil, learningDays: 3), false, true, false),
            ("no-wearable", R(score: nil, zone: nil), false, true, true),
            ("no-night", R(score: nil, zone: nil, flags: ["no_night"]), true, false, false),
            ("waiting", R(score: nil, zone: nil), true, true, false)
        ]
        try render("today-hero-states", height: 2100) {
            VStack(alignment: .leading, spacing: 28) {
                ForEach(states.indices, id: \.self) { i in
                    let state = states[i]
                    ReadinessHero(readiness: state.1, date: "2026-11-12", nightMissing: state.2, isToday: state.3, noWearable: state.4)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(24)
        }
        let model = AppModel(demo: true)
        model.athleteStatus = AthleteStatus(status: "injured", note: "Left knee", statusUntil: nil)
        try render("today-hero-parts", height: 620) {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Text("Připravenost").font(Typo.body).foregroundStyle(Palette.muted)
                    Spacer()
                    AthleteStatusRow { WeatherCapsule(weather: DemoData.today.weather) }
                }
                .padding(.bottom, 24)
                TodayMorningQuestion(date: "2026-11-12", feeling: nil)
                TodayDials(today: DemoData.today)
            }
            .padding(24)
            .environment(model)
        }
    }

    /// Redesign D2: Today's Food, Day and Activity cards with the label above
    /// each card, in ink, and the steps through the day as one line.
    func testTodayCards() throws {
        let today = DemoData.today
        try render("today-cards", height: 1300) {
            VStack(alignment: .leading, spacing: 24) {
                TodayFoodCard(nutrition: today.nutrition)
                DayTimeline(today: today)
                TodayStepsCard(steps: today.steps)
            }
            .padding(24)
            .environment(AppModel(demo: true))
        }
    }

    /// The tabs at the iPhone Duo's widths (duo-*): closed (466), a third and half
    /// of the open display in landscape (317, 475) and the whole of it (951, two
    /// columns: WideLayout).
    func testDuoWidths() throws {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let widths: [(String, CGFloat)] = [("closed", 466), ("third", 317), ("half", 475), ("open", 951)]
        for (name, width) in widths {
            let wide = width >= WideLayout.minWidth
            try render("duo-\(name)-today", glow: Palette.Glow.today, width: width, window: true) {
                TodayContent(today: DemoData.today).padding(.top, 50).padding(.bottom, 40)
                    .environment(AppModel(demo: true)).environment(\.locale, L10n.locale).environment(\.wideLayout, wide)
            }
            // A NavigationStack does not measure its height, and a very tall window draws
            // nothing: these two stop at a set height, their top as on the screen.
            try render("duo-\(name)-health", glow: Palette.Glow.health, height: 1500, width: width, window: true) {
                NavigationStack { ScrollView { HealthContent(health: DemoData.health) }.scrollIndicators(.hidden) }.padding(.top, 50).padding(.bottom, 40)
                    .environment(AppModel(demo: true)).environment(\.locale, L10n.locale).environment(\.wideLayout, wide)
            }
            try render("duo-\(name)-food", glow: Palette.Glow.food, width: width, window: true) {
                FoodContent(food: DemoData.food).padding(.top, 50).padding(.bottom, 40)
                    .environment(AppModel(demo: true)).environment(\.locale, L10n.locale).environment(\.wideLayout, wide)
            }
            try render("duo-\(name)-training", glow: Palette.Glow.training, height: 1500, width: width, window: true) {
                ScrollView { TrainingContent(training: DemoData.training).padding(.top, 50) }.scrollIndicators(.hidden)
                    .environment(AppModel(demo: true)).environment(\.locale, L10n.locale).environment(\.wideLayout, wide)
            }
        }
    }

    func testRecoveryTimeDays() {
        // Half a day at most, never a clock time or hours (Today audit 15);
        // after 22:00 it counts for the next morning.
        var parts = DateComponents(year: 2026, month: 10, day: 15, hour: 23, minute: 30)
        let lateThursday = Calendar.current.date(from: parts) ?? Date()
        XCTAssertEqual(RecoveryTime.part(lateThursday, today: "2026-10-15"), "zítra dopoledne")
        parts.hour = 17
        let thursday = Calendar.current.date(from: parts) ?? Date()
        XCTAssertEqual(RecoveryTime.part(thursday, today: "2026-10-15"), "dnes večer")
        XCTAssertEqual(RecoveryTime.part(thursday, today: "2026-10-14"), "zítra večer")
        XCTAssertEqual(RecoveryTime.part(thursday, today: "2026-10-13"), "čtvrtek")
        XCTAssertEqual(RecoveryTime.dayName("2026-10-11", today: "2026-10-15"), "neděle")
        XCTAssertEqual(RecoveryTime.dayName("2026-10-14", today: "2026-10-15"), "včera")
        // Regenerace's page (concept B): a past day can't read as one ahead.
        XCTAssertEqual(RecoveryTime.pastDay("2026-10-11", today: "2026-10-15"), "minulou neděli")
        XCTAssertEqual(RecoveryTime.pastDay("2026-10-14", today: "2026-10-15"), "včera")
        XCTAssertEqual(RecoveryTime.when(thursday, today: "2026-10-13", partOfDay: true), "ve čtvrtek večer")
        XCTAssertEqual(RecoveryTime.when(thursday, today: "2026-10-13"), "ve čtvrtek")
        XCTAssertEqual(RecoveryTime.when(thursday, today: "2026-10-14", partOfDay: true), "zítra večer")
        parts.hour = 14
        // A yellow or red morning: hard training waits for a greener one.
        let time = DemoData.today.recoveryTime
        XCTAssertEqual(time.flatMap { RecoveryTime.hardLine($0, today: "2026-10-08", zone: "red") }, "tvrdý trénink ne dřív než po zelenějším ránu")
        // Still recovering on a red morning: the time, and a greener morning on top.
        parts.day = 16
        let friday = Calendar.current.date(from: parts) ?? Date()
        let ready = ISO8601DateFormatter().string(from: friday)
        let recovering = RecoveryTime(readyAt: ready, from: ready, lightAt: nil, hours: 0, progress: 0, causes: [])
        XCTAssertEqual(RecoveryTime.hardLine(recovering, today: "2026-10-15", zone: "red", now: thursday), "tvrdý trénink zítra odpoledne, po zelenějším ránu")
        // Passed already (an older Today kept on the phone): now, never "this evening" of yesterday.
        XCTAssertEqual(RecoveryTime.part(thursday, today: "2026-10-16"), "už teď")
        XCTAssertEqual(RecoveryTime.part(thursday, today: "2026-10-15", now: thursday.addingTimeInterval(60)), "už teď")
    }

    /// Today audit 10 and competitor point 9: the plan's line in the coach's
    /// card counts the sessions left this week; Regenerace leaves the card once
    /// hard training is fine on a green morning, and stays while it must wait.
    func testTodayCoachActionLines() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let plan = TodaySnapshot.PlanLine(name: "Half marathon", week: 3, weeksCount: 12, phaseLabel: "Build", paused: nil, proposal: nil, sessionsLeft: 2)
        XCTAssertEqual(TodayCoachAction.planLine(plan), "Half marathon, week 3/12, Build, 2 sessions left")
        let done = TodaySnapshot.PlanLine(name: "Half marathon", week: 3, weeksCount: 12, phaseLabel: nil, paused: nil, proposal: nil, sessionsLeft: 0)
        XCTAssertEqual(TodayCoachAction.planLine(done), "Half marathon, week 3/12")
        let paused = TodaySnapshot.PlanLine(name: "Half marathon", week: 3, weeksCount: 12, phaseLabel: "Build", paused: true, proposal: nil, sessionsLeft: 2)
        XCTAssertEqual(TodayCoachAction.planLine(paused), "Half marathon, paused")

        let now = Date()
        let past = RecoveryTime(readyAt: ISO8601DateFormatter().string(from: now.addingTimeInterval(-3600)), from: "2026-10-07T17:00:00Z", lightAt: nil, hours: 0, progress: 1, causes: [])
        let ahead = RecoveryTime(readyAt: ISO8601DateFormatter().string(from: now.addingTimeInterval(20 * 3600)), from: "2026-10-07T17:00:00Z", lightAt: nil, hours: 20, progress: 0.4, causes: [])
        XCTAssertTrue(RecoveryTime.readyNow(past, zone: "green", now: now))
        XCTAssertFalse(RecoveryTime.readyNow(past, zone: "yellow", now: now))
        XCTAssertFalse(RecoveryTime.readyNow(ahead, zone: "green", now: now))
    }

    /// Dnes → Den: the night, readiness, done workout and its strain, steps,
    /// "teď", then the plan with bedtime last; no "teď" on another day.
    func testDayTimelineOrder() {
        let today = DemoData.today
        let rows = DayTimelineRows.make(today, now: 15 * 60)
        XCTAssertEqual(rows.map(\.id), ["sleep", "readiness", today.plan[0].id, "strain", "steps", "now", today.plan[1].id, today.plan[2].id])
        if case .strain(let end, let score, let added) = rows[3] {
            XCTAssertEqual(end, 7 * 60 + 30 + 42)
            XCTAssertEqual(score, 8.4)
            XCTAssertEqual(added, 5.1)
        } else {
            XCTFail("the strain follows the workout")
        }
        XCTAssertFalse(DayTimelineRows.make(today, now: nil).contains { $0.id == "now" })
        // A day gone by keeps no planned bedtime (TF 671: Thursday's "In bed by 9:15 PM" on Friday).
        XCTAssertFalse(DayTimelineRows.make(today, now: nil, past: true).contains { $0.id == today.plan[2].id })
        // Past bedtime (22:10) "teď" comes after it, not above it (build 611),
        // and so do the steps synced since (TF 671 T04).
        XCTAssertEqual(DayTimelineRows.make(today, now: 23 * 60 + 36).suffix(3).map(\.id), [today.plan[2].id, "steps", "now"])
        // A session whose time has passed stays in the order of the day, above "teď" (636 check).
        XCTAssertEqual(DayTimelineRows.make(today, now: 18 * 60).map(\.id), ["sleep", "readiness", today.plan[0].id, "strain", today.plan[1].id, "steps", "now", today.plan[2].id])
        // A bedtime after midnight is still ahead at 23:00.
        var late = today
        late.plan[2] = TodaySnapshot.PlanItem(kind: "bedtime", time: "00:30", title: "Do postele", detail: nil, done: false, end: "07:15")
        XCTAssertEqual(DayTimelineRows.make(late, now: 23 * 60).suffix(2).map(\.id), ["now", late.plan[2].id])
        XCTAssertEqual(DayTimelineRows.stats(today.plan[0].session).map(\.label), ["Vzdálenost", "Čas", "Energie"])
    }

    /// The steps by the time of their last sync: above what came after it (audit T11).
    func testDayTimelineStepsByTheirSync() {
        var today = DemoData.today
        today.naps = [TodaySnapshot.Nap(start: "14:05", end: "15:43", minutes: 92)]
        XCTAssertEqual(DayTimelineRows.make(today, now: 17 * 60, stepsTime: 13 * 60).map(\.id).prefix(6),
                       ["sleep", "readiness", today.plan[0].id, "strain", "steps", "nap-14:05"])
        XCTAssertEqual(DayTimelineRows.make(today, now: 17 * 60, stepsTime: 16 * 60 + 30).map(\.id).prefix(6),
                       ["sleep", "readiness", today.plan[0].id, "strain", "nap-14:05", "steps"])
    }

    /// A workout still to come reads as its card on Training: "1 h 18", Strain,
    /// never "78 min, 47 TSS" (611 retest, point 3).
    func testDayTimelinePlannedLine() {
        let today = DemoData.today
        XCTAssertEqual(DayTimelineRows.plannedLine(today.plan[1], strainNow: nil), "45\u{00A0}min")
        let ride = TodaySnapshot.PlanItem(kind: "workout", time: nil, title: "Tempo", detail: "78 min, 47 TSS", done: false, status: "planned",
                                          session: today.plan[0].session)
        XCTAssertEqual(DayTimelineRows.plannedLine(ride, strainNow: nil), "42\u{00A0}min, " + L10n.f("Námaha %@ odh.", Fmt.decimal(8.7, digits: 1)))
        // Today: where it takes the day's strain, as Training's card counts it.
        XCTAssertEqual(DayTimelineRows.plannedLine(ride, strainNow: 5), "42\u{00A0}min, " + L10n.f("Námaha dne %@ odh.", Fmt.decimal(NextSession.dayStrain(5, adding: 8.7), digits: 1)))
        XCTAssertEqual(Fmt.duration(78), "1\u{00A0}h\u{00A0}18\u{00A0}min")
    }

    /// A nap sits among what was done in the order of the day.
    func testDayTimelineNap() {
        var today = DemoData.today
        today.naps = [TodaySnapshot.Nap(start: "14:05", end: "15:43", minutes: 92)]
        let rows = DayTimelineRows.make(today, now: 17 * 60)
        XCTAssertEqual(rows.map(\.id), ["sleep", "readiness", today.plan[0].id, "strain", "nap-14:05", "steps", "now", today.plan[1].id, today.plan[2].id])
        today.naps = [TodaySnapshot.Nap(start: "06:00", end: "07:00", minutes: 60)]
        XCTAssertEqual(DayTimelineRows.make(today, now: nil)[2].id, "nap-06:00")
    }

    func testDayTimelineCard() throws {
        try render("today-den", height: 760) { DayTimeline(today: DemoData.today).padding(24).environment(AppModel(demo: true)) }
    }

    /// Today's month calendar (concept b-podstranky-04): serif month, the
    /// number inside its ring, a dashed ring on a day without data.
    func testMonthCalendarSheet() throws {
        let model = AppModel(demo: true)
        let today = AppModel.localDate(Date())
        for (i, day) in ISODay.range(ISODay.monthStart(today), today).enumerated() where i != 5 {
            let score = 60 + (i * 7) % 35
            model.dayValues[day] = DayValues(date: day, readiness: .init(score: score, zone: score < 70 ? "yellow" : "green"),
                                             sleep: .init(minutes: 420, need: 480, percent: 88), strain: 9.5, hrv: .init(value: 60, band: "within"))
        }
        try render("today-month", height: 844) { MonthCalendarSheet(date: today).environment(model).environment(\.locale, L10n.locale) }
    }

    /// The widget gallery and the add sheet (concept c-widgety-sekce-04).
    func testWidgetGallery() throws {
        let data = WidgetData(panel: .today, today: DemoData.today, health: DemoData.health, training: DemoData.training, food: DemoData.food)
        try render("today-widget-gallery", height: 844, window: true) {
            WidgetGallery(panel: .today, data: data, placed: Set(WidgetPanel.today.defaults.map(\.kind))) { _, _ in }
                .environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        try render("today-widget-add", height: 620) {
            WidgetAddSheet(kind: .form, data: data) { _ in }.environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
    }

    /// The athlete status sheet (concept b-podstranky-03): four rows in one card.
    func testAthleteStatusSheet() throws {
        try render("today-status", height: 560) { AthleteStatusSheet(current: .active).environment(AppModel(demo: true)).environment(\.locale, L10n.locale) }
    }

    /// Regenerace (concept B, 2026-11-24): three gym days in one line with
    /// the day the muscles are rested, the morning's signs in words, a
    /// yellow morning as its own reason and in the headline's condition.
    func testRecoveryTimeReasons() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let iso = ISO8601DateFormatter()
        let cal = Calendar.current
        let now = cal.date(from: DateComponents(year: 2026, month: 11, day: 23, hour: 18)) ?? Date()
        let friday = cal.date(from: DateComponents(year: 2026, month: 11, day: 27, hour: 19)) ?? Date()
        let saturday = cal.date(from: DateComponents(year: 2026, month: 11, day: 28, hour: 9)) ?? Date()
        let tomorrow = cal.date(from: DateComponents(year: 2026, month: 11, day: 24, hour: 9)) ?? Date()
        let gym = { (date: String, ready: Date) in RecoveryTime.Cause(kind: "gym", title: "Gym, upper body", detail: nil, date: date, hours: 96, readyAt: iso.string(from: ready)) }
        let time = RecoveryTime(readyAt: iso.string(from: saturday), from: iso.string(from: now), lightAt: iso.string(from: tomorrow), hours: 111, progress: 0, causes: [
            gym("2026-11-23", friday), gym("2026-11-22", friday.addingTimeInterval(-86400)), gym("2026-11-20", tomorrow),
            RecoveryTime.Cause(kind: "sleep", title: nil, detail: nil, date: nil, hours: 8, minutes: 263, need: 538),
            RecoveryTime.Cause(kind: "restingHR", title: nil, detail: nil, date: nil, hours: 2, value: 59, high: 57)
        ])
        XCTAssertEqual(RecoveryTimeContent.headline(time, today: "2026-11-23", zone: "yellow", now: now), "Saturday morning")
        XCTAssertEqual(RecoveryTimeContent.condition(time, zone: "yellow", now: now), "Estimate, if that morning's readiness is green.")
        XCTAssertEqual(RecoveryTimeContent.hardRow(time, today: "2026-11-23", zone: "yellow", now: now), "Saturday morning, if green")
        XCTAssertEqual(RecoveryTimeContent.hardRow(time, today: "2026-11-23", zone: "green", now: now), "Saturday morning")
        let reasons = RecoveryTimeContent.reasons(time, today: "2026-11-23", zone: "yellow", now: now)
        XCTAssertEqual(reasons.map(\.title), ["Gym, upper body, 3 workouts", "Short sleep", "Resting heart rate", "Lower readiness today"])
        XCTAssertEqual(reasons.map(\.detail), ["Last Friday, yesterday and today. Muscles rested by Friday",
                                               "4\u{00A0}h\u{00A0}23\u{00A0}min of 8\u{00A0}h\u{00A0}58\u{00A0}min needed",
                                               "59 bpm, above your usual range", "Hard training needs a green morning"])
        // Past the time on a yellow morning: no day, the green morning decides.
        let later = saturday.addingTimeInterval(3600)
        XCTAssertEqual(RecoveryTimeContent.headline(time, today: "2026-11-28", zone: "yellow", now: later), "Next green morning")
        XCTAssertEqual(RecoveryTimeContent.reasons(time, today: "2026-11-28", zone: "green", now: later).count, 3)
    }

    func testRecoveryTimeScreen() throws {
        let today = DemoData.today
        let time = try XCTUnwrap(today.recoveryTime)
        try render("today-recovery", glow: Palette.Glow.today) {
            RecoveryTimeContent(time: time, today: today.date, now: RecoveryTime.date("2026-10-08T08:00:00Z") ?? Date()).padding(24).padding(.top, 30)
        }
        try render("today-recovery-yellow", glow: Palette.Glow.today) {
            RecoveryTimeContent(time: time, today: today.date, zone: "yellow", now: RecoveryTime.date("2026-10-08T08:00:00Z") ?? Date()).padding(24).padding(.top, 30)
        }
    }

    func testTrainingScreen() throws {
        try render("training", glow: Palette.Glow.training) { TrainingContent(training: DemoData.training).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
    }

    /// Week plan (redesign W): the sheet with this week open, and Plan settings.
    func testWeekPlanScreens() throws {
        try render("week-plan", glow: Palette.Glow.training, height: 1400, window: true) {
            NavigationStack { WeekPlanView() }.environment(AppModel(demo: true))
        }
        try render("week-plan-settings", glow: Palette.Glow.training, height: 1500, window: true) {
            WeekPlanSettingsView(monday: "2026-10-05", today: "2026-10-08", calendar: DemoData.calendarByDate) { _ in }
                .environment(AppModel(demo: true))
        }
    }

    func testFormDetailScreen() throws {
        try render("training-form", glow: Palette.Glow.training, window: true) { FormDetailContent(training: DemoData.training, metric: .constant("form"), period: .constant(.days30)).padding(16).padding(.top, 30) }
        try render("training-form-fitness", glow: Palette.Glow.training, window: true) { FormDetailContent(training: DemoData.training, metric: .constant("fitness"), period: .constant(.months3)).padding(16).padding(.top, 30) }
        // Load balance and Muscle load (concepts K04/020, 021): the dial, the days against the band, the sections.
        try render("training-load-balance", glow: Palette.Glow.training, window: true) { LoadDetailContent(kind: .constant(.balance), training: DemoData.training).padding(16).padding(.top, 30) }
        try render("training-load-balance-week", glow: Palette.Glow.training, window: true) { LoadDetailContent(kind: .constant(.balance), training: DemoData.training, cell: "load").padding(16).padding(.top, 30) }
        try render("training-muscle-load", glow: Palette.Glow.training, window: true) { LoadDetailContent(kind: .constant(.muscle), training: DemoData.training).padding(16).padding(.top, 30) }
    }

    func testHealthScreens() throws {
        let health = DemoData.health
        try render("health", glow: Palette.Glow.health) { NavigationStack { HealthContent(health: health) }.padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
        try render("health-readiness", glow: Palette.Glow.health) { ReadinessDetailContent(health: health, summary: DemoData.today.summary).padding(24).padding(.top, 30).environment(AppModel(demo: true)) }
        try render("health-sleep", glow: Palette.Glow.health) { SleepDetailContent(health: health, detail: DemoData.night).padding(24).padding(.top, 30) }
        // The night's timeline didn't load: "Zkusit znovu" in the stages card.
        try render("health-sleep-failed", glow: Palette.Glow.health) { SleepDetailContent(health: health, detail: nil, failed: true).padding(24).padding(.top, 30) }
        // Every value on the new detail template (redesign H), and VO2max (Petr's decision 4).
        let model = AppModel(demo: true)
        for value in HealthValue.allCases {
            try render("health-" + value.rawValue, glow: Palette.Glow.health) {
                HealthValueContent(value: .constant(value), period: .constant(.days30)).padding(16).padding(.top, 30).environment(model)
            }
        }
        try render("health-vo2max", glow: Palette.Glow.health) { VO2maxDetailContent(health: health, period: .constant(.months6)).padding(16).padding(.top, 30) }
        // A new user: no VO2max estimate yet, no values for the template.
        let empty = AppModel(demo: true)
        empty.health = try JSONDecoder().decode(HealthSnapshot.self, from: Data(#"{"date": "2026-10-08", "readiness": {"score": null, "zone": null, "flags": [], "parts": [], "hrv": null, "restingHR": null, "sleepMinutes": null, "strainYesterday": null, "history": []}, "sleep": {"night": null, "week": [], "need": 480, "tonight": {"need": 480, "base": 480, "strain": 0, "hrv": 0, "debt": 0, "naps": 0, "bedtime": null, "wake": null}, "debt": null, "regularity": null}}"#.utf8))
        try render("health-restingHR-empty", glow: Palette.Glow.health) {
            HealthValueContent(value: .constant(.restingHR), period: .constant(.days30)).padding(16).padding(.top, 30).environment(empty)
        }
        let emptyHealth = try XCTUnwrap(empty.health)
        try render("health-vo2max-empty", glow: Palette.Glow.health) { VO2maxDetailContent(health: emptyHealth, period: .constant(.months6)).padding(16).padding(.top, 30) }
        XCTAssertEqual(VO2maxPage.position(49.2, in: try XCTUnwrap(health.vo2max?.compared)), L10n.f("v horní čtvrtině mužů ve věku %@ až %@", "30", "39"))
        XCTAssertEqual(StepsThroughDay.runningTotals([1, 2, 3]), [1, 3, 6])
        // Without Pro once the paywall is on: "Unlock with Pro" instead of the coach (Pro concept).
        let locked = AppModel(demo: true)
        locked.health = model.health
        locked.coachLocked = true
        try render("health-restingHR-locked", height: 844, window: true) {
            NavigationStack {
                DetailScreen(title: "Klidový tep", info: ChromeAction(systemImage: "info", label: "Jak se to měří") {}) {
                    HealthValueContent(value: .constant(.restingHR), period: .constant(.days30))
                }
            }
            .environment(locked)
        }
        // The Health tab (redesign H2): a new account, no Pro, no watch, the Aurin age page.
        try render("health-new", glow: Palette.Glow.health) { NavigationStack { HealthContent(health: emptyHealth) }.padding(.top, 50).padding(.bottom, 40).environment(empty) }
        try render("health-aurinage-states", glow: Palette.Glow.health) {
            NavigationStack {
                VStack(spacing: 24) {
                    AurinAgeHero(health: emptyHealth, pro: false)
                    AurinAgeHero(health: emptyHealth, pro: true, noWearable: true)
                    NoDeviceCard(connect: {})
                }
                .padding(16)
            }
            .environment(model)
        }
        try render("health-aurinage", glow: Palette.Glow.health) { AurinAgeDetailContent(health: health, period: .constant(.months3)).padding(16).padding(.top, 30) }
        let age = try XCTUnwrap(health.aurinAge)
        let groups = AurinAgeText.groups(["vo2max": -2, "restingHeartRate": -1, "activity": 0, "steps": -1, "strength": 0.5, "sleep": 1, "sleepRegularity": 1])
        XCTAssertEqual(groups.map(\.key), ["fitness", "strength", "sleep"])
        XCTAssertEqual(groups[0].years, -2.5, accuracy: 0.001)
        XCTAssertEqual(groups[2].years, 1.5, accuracy: 0.001)
        XCTAssertNotNil(AurinAgeText.versusAge(age))
        // Health monitor's sentence uses the detail's words, with no threshold of its own.
        XCTAssertFalse(HealthMonitorCard.title(HealthMonitorCard.dials(health)).isEmpty)
        // A Zdraví layout saved before the redesign is converted, not lost.
        let old: [PlacedWidget] = [.init(kind: .journal, size: .medium), .init(kind: .sleep, size: .medium), .init(kind: .hrv, size: .small),
                                   .init(kind: .steps, size: .medium), .init(kind: .oxygen, size: .small), .init(kind: .weight, size: .medium), .init(kind: .bedtime, size: .medium)]
        XCTAssertEqual(WidgetLayoutStore.redesigned(old).map(\.kind), [.night, .healthMonitor, .steps, .body, .journal])
        // Cycle tracking joins the board under Body, so it can be moved (TestFlight 620.1).
        XCTAssertEqual(WidgetLayoutStore.withCycle(WidgetPanel.health.defaults).map(\.kind), [.healthMonitor, .night, .body, .cycle, .journal])
        XCTAssertEqual(WidgetLayoutStore.withCycle([.init(kind: .journal, size: .medium)]).map(\.kind), [.journal, .cycle])
    }

    func testWorkoutScreens() throws {
        let gymDay = DemoData.gym
        try render("gym", glow: Palette.Glow.training) {
            VStack(spacing: 12) { ForEach(gymDay.exercises) { ExerciseCard(exercise: $0, onSet: { _, _, _, _ in }, onUndo: { _ in }, onTechnique: {}, onAlternatives: {}, open: true) } }
                .padding(24).padding(.top, 30)
        }
        let sessions = DemoData.training.sessions ?? []
        try render("training-sessions", glow: Palette.Glow.training) { NavigationStack { WeekSessionsList(sessions: sessions, today: "2026-10-08") }.environment(AppModel(demo: true)).padding(24).frame(height: 600) }
    }

    func testFoodScreens() throws {
        try render("food", glow: Palette.Glow.food) { FoodContent(food: DemoData.food).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
        var pinned = DemoData.food
        pinned.nutrients = DemoData.pinnedNutrients
        try render("food-nutrients-pinned", glow: Palette.Glow.food) { FoodContent(food: pinned).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
        // Redesign J: past the target (red total, calm macros) and a new user without a target.
        let macros = #"{"carbs":{"eaten":301,"target":287},"protein":{"eaten":137,"target":130},"fat":{"eaten":73,"target":70}}"#
        let water = #"{"ml":0,"target":2600,"entries":0}"#
        let over = try JSONDecoder().decode(FoodSnapshot.self, from: Data(#"{"date":"2026-10-05","kcal":2420,"target":2300,"trainingBonus":0,"sentence":null,"macros":\#(macros),"meals":[],"water":\#(water),"targetParts":{"base":2300,"workouts":0,"planned":0}}"#.utf8))
        try render("food-over", glow: Palette.Glow.food) { FoodHero(food: over, linked: false).padding(24).padding(.top, 30) }
        let empty = #"{"carbs":{"eaten":0,"target":null},"protein":{"eaten":0,"target":null},"fat":{"eaten":0,"target":null}}"#
        let newUser = try JSONDecoder().decode(FoodSnapshot.self, from: Data(#"{"date":"2026-10-08","kcal":0,"target":null,"trainingBonus":null,"sentence":null,"macros":\#(empty),"meals":[],"water":\#(water)}"#.utf8))
        try render("food-no-target", glow: Palette.Glow.food) { FoodContent(food: newUser).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)) }
        try render("food-calories", glow: Palette.Glow.food) {
            CaloriesDetailContent(food: DemoData.food, value: .constant(.calories), history: FoodHistory.demo(today: DemoData.food.date, target: DemoData.food.target ?? 2650))
                .padding(24).padding(.top, 30).environment(AppModel(demo: true))
        }
        try render("nutrients", glow: Palette.Glow.food) { VStack(spacing: 0) { NutrientsTopBar(title: "Živiny", back: {}) { Text("Upravit").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.muted) }; NutrientsContent(page: DemoData.nutrients, week: .constant(false), date: "2026-10-08", editTarget: { _ in }).padding(.top, 20) }.padding(24).padding(.top, 30).environment(AppModel(demo: true)) }
        try render("nutrients-free", glow: Palette.Glow.food) { VStack(spacing: 0) { NutrientsTopBar(title: "Živiny", back: {}); NutrientsContent(page: DemoData.nutrientsFree, week: .constant(false), date: "2026-10-08", editTarget: { _ in }).padding(.top, 20) }.padding(24).padding(.top, 30).environment(AppModel(demo: true)) }
        try render("nutrient-detail", glow: Palette.Glow.food) { VStack(spacing: 0) { NutrientsTopBar(title: DemoData.nutrientDetail.name, back: {}); NutrientDetailContent(detail: DemoData.nutrientDetail) }.padding(24).padding(.top, 30).environment(AppModel(demo: true)) }
        try render("nutrient-favorites", glow: Palette.Glow.food) { VStack(spacing: 0) { NutrientsTopBar(title: "Na obrazovce Jídlo", back: {}); NutrientFavoritesList(items: DemoData.nutrients.items, chosen: .constant(DemoData.nutrients.favorites)).padding(.top, 24) }.padding(24).padding(.top, 30) }
        try render("food-amount", height: 700) { NavigationStack { FoodAmountView(product: DemoData.foods[0], meal: "snack_pm") }.environment(AppModel(demo: true)) }
    }

    func testHealthAndFoodDecode() throws {
        let h = DemoData.health
        XCTAssertEqual(h.readiness.score, 78, "the same morning as Today")
        XCTAssertEqual(h.readiness.parts.map(\.key), ["sleep", "restingHR", "hrv"])
        XCTAssertEqual(h.sleep.night?.stages?.deep, 83)
        let f = DemoData.food
        XCTAssertEqual(f.meals.map(\.type), ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"])
        XCTAssertEqual(f.meals[3].suggestion?.kcal, 360)
        let yogurt = DemoData.foods[0]
        XCTAssertEqual(yogurt.defaultAmount, 140)
        XCTAssertEqual(yogurt.kcal(for: 140) ?? 0, 205, accuracy: 0.5)
        XCTAssertEqual(MealSlot.now(Calendar.current.date(bySettingHour: 15, minute: 0, second: 0, of: Date())!), "snack_pm")
        // Lenient product decoding: text numbers and unknown keys.
        let product = try JSONDecoder().decode(FoodProduct.self, from: Data(#"{"name":"Rohlík","calories_100g":"287","protein_100g":9.2,"serving_size":"43 g","id":12,"confidence":"high"}"#.utf8))
        XCTAssertEqual(product.calories_100g, 287)
        XCTAssertEqual(product.defaultAmount, 43)
        // Packages in kg, l, dl or cl are counted in grams or ml, not as 1 g.
        func sized(_ quantity: String) throws -> FoodProduct {
            try JSONDecoder().decode(FoodProduct.self, from: Data(#"{"name":"X","calories_100g":350,"quantity":"\#(quantity)"}"#.utf8))
        }
        XCTAssertEqual(try sized("1 kg").defaultAmount, 100, "a package over 500 starts at 100")
        XCTAssertEqual(try sized("0,25 kg").defaultAmount, 250)
        XCTAssertEqual(try sized("0,5 l").defaultAmount, 500)
        XCTAssertEqual(try sized("33 cl").defaultAmount, 330)
        XCTAssertEqual(try sized("2,5 dl").defaultAmount, 250)
        XCTAssertEqual(try sized("2 x 125 g").defaultAmount, 100)
        // Picking the package or a serving: less than one becomes one (not 0 ¼), more keeps the nearest fraction.
        let package = PortionWheel.Unit(name: "balení", kind: .package, size: 400, most: 10)
        XCTAssertEqual(PortionWheel.amount(1, switchedTo: package), 400)
        XCTAssertEqual(PortionWheel.amount(100, switchedTo: package), 400)
        XCTAssertEqual(PortionWheel.amount(600, switchedTo: package), 600)
        let serving = PortionWheel.Unit(name: "porce", kind: .serving, size: 43, most: 46)
        XCTAssertEqual(PortionWheel.amount(129, switchedTo: serving), 129)
        let grams = PortionWheel.Unit(name: "g", size: 1, most: 2000)
        XCTAssertEqual(PortionWheel.amount(399.6, switchedTo: grams), 400)
        // The empty shapes the server returns without data.
        let emptyHealth = """
        {"status":"ok","date":"2026-10-08","readiness":{"score":null,"zone":null,"missing":[],"flags":[],"parts":[],"hrv":null,"restingHR":null,"sleepMinutes":null,"strainYesterday":null,"history":[]},
         "sleep":{"night":null,"week":[],"need":480,"tonight":{"need":480,"base":480,"strain":0,"hrv":0,"debt":0,"naps":0,"bedtime":null,"wake":null},"debt":null,"regularity":null},
         "hrv":null,"restingHR":null,"respiration":null,"skinTemp":null,"oxygen":null,"weight":null}
        """
        XCTAssertNil(try JSONDecoder().decode(HealthSnapshot.self, from: Data(emptyHealth.utf8)).weight)
        let emptyFood = """
        {"status":"ok","date":"2026-10-08","kcal":0,"target":null,"trainingBonus":null,"sentence":null,
         "macros":{"carbs":{"eaten":0,"target":null},"protein":{"eaten":0,"target":null},"fat":{"eaten":0,"target":null}},"meals":[],"water":{"ml":null,"target":null,"entries":0}}
        """
        XCTAssertTrue(try JSONDecoder().decode(FoodSnapshot.self, from: Data(emptyFood.utf8)).meals.isEmpty)
    }

    func testGymPlan() throws {
        var day = DemoData.gym
        XCTAssertEqual(day.planName, "Celé tělo")
        let exercises = day.exercises
        XCTAssertEqual(exercises.map(\.name), ["Dřep", "Tlak na lavici", "Přítahy", "Tlaky s jednoručkami nad hlavu", "Pallof Press"])
        XCTAssertEqual(exercises[0].sets.count, 3)
        XCTAssertTrue(exercises[0].sets[0].warmup)
        XCTAssertEqual(exercises[0].doneCount, 1)
        XCTAssertEqual(exercises[0].workCount, 2)
        XCTAssertEqual(exercises[1].superset, "A")

        let second = exercises[0].sets[2]
        // The sample sets carry the planned effort, as the server's do: a squat
        // done as planned keeps the weight, an easy one adds one step.
        XCTAssertEqual(exercises.map { $0.sets.last?.intensity }, ["M", "H", "H", "H", "H"])
        XCTAssertNil(GymSessionMath.adjustment(second, after: exercises[0].sets[1]))
        var easy = exercises[0].sets[1]
        easy.intensity = "E"
        XCTAssertEqual(GymSessionMath.adjustment(second, after: easy), GymSessionMath.Adjustment(kg: "82.5", lighter: false))
        day.complete(row: second.row, kg: "82.5", reps: "7", rpe: "10")
        XCTAssertEqual(day.exercises[0].doneCount, 2)
        XCTAssertEqual(day.values[second.row][5], .string("82.5"))
        XCTAssertEqual(day.values[second.row][11], .string("TRUE"), "RPE 10 is to failure")
        day.undo(row: second.row)
        XCTAssertEqual(day.exercises[0].doneCount, 1)

        day.replace(exercise: "Dřep", with: "Leg press")
        XCTAssertEqual(day.exercises.map(\.name), ["Dřep", "Leg press", "Tlak na lavici", "Přítahy", "Tlaky s jednoručkami nad hlavu", "Pallof Press"], "done sets keep the old name")

        let body = day.saveBody
        guard case .array(let rows) = body["values"], case .array(let full) = body["fullValues"] else { return XCTFail("body") }
        XCTAssertEqual(full.count, rows.count + 7)
        XCTAssertEqual(rows.count, 17, "warm-up + 2 squat, 4 bench, 4 rows, 3 shoulder press, 3 Pallof")
    }

    func testTrainingSessionsDecode() {
        let sessions = DemoData.training.sessions ?? []
        XCTAssertEqual(sessions.first { $0.activityId != nil }?.activityId, "i9001")
        XCTAssertEqual(sessions.first { $0.eventId != nil }?.eventId, "planned:42")
    }

    func testCoachActions() throws {
        let json = #"{"status":"ok","answer":"**Dnes** lehce.","chatId":12,"actions":[{"type":"move","eventId":"planned:9","date":"2026-10-10","reason":"Nohy potřebují den navíc.","draftId":456,"eventSnapshot":{"name":"Dlouhý běh","date":"2026-10-09","durationHours":1.5}},{"type":"workout","date":"2026-10-09","sport":"ride","minutes":60,"draftId":457,"preview":{"x":1}}]}"#
        let result = try JSONDecoder().decode(AssistantResult.self, from: Data(json.utf8))
        XCTAssertEqual(result.chatId, 12)
        XCTAssertEqual(result.actions?.count, 2)
        XCTAssertEqual(result.actions?[0].title, "Přesunout „Dlouhý běh“ na So 10. října")
        XCTAssertEqual(result.actions?[1].title, "Naplánovat: jízda, 1\u{00A0}h, Pá 9. října")
        try render("coach-action", height: 300) {
            VStack { ForEach(result.actions ?? []) { ActionCard(action: $0, result: nil, decide: { _ in }) } }.padding(24)
        }
    }

    /// Under the last answer: copy, thumbs and the time; copied, up and down; and the panel after a thumb down.
    func testCoachAnswerActions() throws {
        let at = Date(timeIntervalSince1970: 1_793_213_880)
        try render("coach-answer-actions", height: 520) {
            VStack(alignment: .leading, spacing: 14) {
                BubbleView(bubble: CoachView.Bubble(mine: false, text: "Ano. HRV je zpátky v obvyklém rozmezí a spal jsi 7:12, takže dnes sedí plánované **VO2max 5×4 min**.", at: at),
                           last: true, rate: { _ in }, decide: { _, _ in })
                AnswerActions(text: "x", rating: "up", at: at, rate: { _ in })
                AnswerActions(text: "x", rating: "down", at: at, rate: { _ in })
                AnswerActions(text: "x", rating: nil, at: nil, rate: nil)
            }
            .padding(24).environment(AppModel(demo: true))
        }
        try render("coach-answer-feedback", height: 420) {
            AnswerFeedbackSheet(send: { _ in }, report: {})
        }
    }

    /// The coach's swim cards: 8×100 m at CSS in the pool, and open water with the safety line.
    func testCoachSwimCards() throws {
        func step(_ meters: Int, _ pct: Double, css: Double = 108, rest: Bool = false) -> String {
            let pace = css * 100 / pct
            return rest ? #"{"durationSeconds":15,"percentLow":0,"percentHigh":0,"rest":true}"# : #"{"durationSeconds":\#(Double(meters) / 100 * pace),"percentLow":\#(pct - 2),"percentHigh":\#(pct + 2),"paceSlow":\#(pace + 2),"paceFast":\#(pace - 2),"meters":\#(meters)}"#
        }
        let css = "[" + [#"{"repeats":1,"steps":[\#(step(300, 86))]}"#, #"{"repeats":8,"steps":[\#(step(100, 100)),\#(step(0, 0, rest: true))]}"#, #"{"repeats":1,"steps":[\#(step(200, 86)),\#(step(100, 84))]}"#].joined(separator: ",") + "]"
        let lake = "[" + [#"{"repeats":1,"steps":[\#(step(200, 86))]}"#, #"{"repeats":6,"steps":[\#(step(50, 96)),\#(step(50, 88))]}"#, #"{"repeats":1,"steps":[\#(step(1100, 95)),\#(step(100, 84))]}"#].joined(separator: ",") + "]"
        let json = #"{"status":"ok","answer":"Prahové série v CSS.","chatId":13,"actions":[{"type":"workout","date":"2026-11-06","sport":"swim","minutes":45,"kind":"threshold","draftId":460,"reason":"CSS","preview":{"workout":{"id":"swim-css-8x100","name":"Práh 8×100 m","primary_system":"threshold","duration_minutes":45,"distance_meters":1900,"environment":"indoor","steps":\#(css)}}},{"type":"workout","date":"2026-11-07","sport":"swim","minutes":45,"kind":"endurance","openWater":true,"draftId":461,"reason":"Volná voda","preview":{"workout":{"id":"swim-open-water-2000","name":"Volná voda 2000 m","primary_system":"endurance","duration_minutes":45,"distance_meters":2000,"environment":"outdoor","steps":\#(lake)}}}]}"#
        let result = try JSONDecoder().decode(AssistantResult.self, from: Data(json.utf8))
        XCTAssertEqual(result.actions?[1].openWater, true)
        try render("coach-swim-cards", height: 640) {
            VStack(spacing: 14) { ForEach(result.actions ?? []) { ActionCard(action: $0, result: nil, decide: { _ in }) } }.padding(24)
        }
    }

    /// Redesign C (concept 09-kouc-chat): the opening with the day and the
    /// prompts, a chat with the steps line, the coach's bare words and a
    /// Now/New card, the decided card with Undo, "Plan around your knee?",
    /// a status card with its health line, a message that got no answer and
    /// the week's messages used up.
    func testCoachChatRedesign() throws {
        // English like the concept and the sample texts below.
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let model = AppModel(demo: true)
        try render("coach-chat-opening", window: true) {
            CoachView().environment(model).environment(\.locale, L10n.locale)
        }
        // "Open" on Today's week card, while the week's chat is on its way.
        try render("coach-chat-week-loading", window: true) {
            CoachView(week: true).environment(model).environment(\.locale, L10n.locale)
        }
        let json = #"{"status":"ok","answer":"x","chatId":12,"actions":[{"type":"move","eventId":"planned:9","date":"2026-10-11","reason":"Sunday is free in your plan and Saturday's gym stays where it is.","draftId":456,"sport":"ride","eventSnapshot":{"name":"Long endurance ride","date":"2026-10-10"}},{"type":"plan_around","memory":"knee hurts","part":"knee","label":"knee","sports":["run","ride"],"draftId":457,"reason":""},{"type":"status","status":"sick","reason":"Sore throat and a fever since yesterday.","draftId":458}]}"#
        let result = try JSONDecoder().decode(AssistantResult.self, from: Data(json.utf8))
        let actions = result.actions ?? []
        XCTAssertEqual(actions[1].sports, ["run", "ride"])
        let steps = [CoachStep(id: "a", icon: "figure.run", title: "Looked at this morning's run and your week", text: nil, status: "done", view: nil),
                     CoachStep(id: "b", icon: "checkmark", title: "Checked it against your plan", text: nil, status: "done", view: nil)]
        var answer = CoachView.Bubble(mine: false, text: "Your legs already did 8.2 km this morning and Saturday is the long ride.\n\n**Upper body tonight lets the legs come back by Saturday.**")
        answer.answeredIn = 6
        answer.steps = steps
        var move = CoachView.Bubble(mine: false, text: "Sunday works.")
        move.actions = [actions[0]]
        var failed = CoachView.Bubble(mine: true, text: "Is Saturday still on if it rains?")
        failed.failed = "Couldn't get an answer."
        try render("coach-chat-thread", window: true) {
            CoachView(preview: [CoachView.Bubble(mine: true, text: "Why upper body tonight and not legs?"), answer,
                                CoachView.Bubble(mine: true, text: "And move Saturday's ride to Sunday"), move, failed])
                .environment(model).environment(\.locale, L10n.locale)
        }
        // The week's messages used up: the free questions from data stay above the field.
        try render("coach-used-up", window: true) {
            CoachView(preview: [CoachView.Bubble(mine: true, text: "Why upper body tonight and not legs?"), answer], previewUsedUp: true)
                .environment(model).environment(\.locale, L10n.locale)
        }
        try render("coach-used-up-large", window: true) {
            CoachView(previewUsedUp: true)
                .environment(model).environment(\.locale, L10n.locale).environment(\.dynamicTypeSize, .accessibility1)
        }
        try render("coach-chat-cards", height: 1500) {
            VStack(spacing: 18) {
                ActionCard(action: actions[0], result: nil, decide: { _ in })
                ActionCard(action: actions[0], result: "Moved to Sunday", canUndo: true, decide: { _ in })
                ActionCard(action: actions[1], result: nil, decide: { _ in })
                ActionCard(action: actions[2], result: nil, decide: { _ in })
                CoachSystemLine(text: "You've used this week's messages. New ones arrive on Monday.")
                CoachUsedUpCard(more: {})
            }
            .padding(20).environment(model).environment(\.locale, L10n.locale)
        }
    }

    /// The Now/New rows come from the card's own fields; only a one-day
    /// change today is confirmed by a typed yes (AI-4); the folded steps read as one line.
    func testCoachChatRules() throws {
        let json = #"[{"type":"move","date":"2026-10-11","draftId":1,"reason":"","eventSnapshot":{"name":"Ride","date":"2026-10-10"}},{"type":"activity_time","date":"2026-10-10","draftId":2,"reason":"","fromTime":"07:02","time":"07:30"},{"type":"rest","date":"2026-10-10","draftId":3,"reason":"","eventSnapshot":{"name":"Ride","date":"2026-10-10"}},{"type":"move","date":"2026-10-10","draftId":4,"reason":"","eventSnapshot":{"name":"Ride","date":"2026-10-10"}}]"#
        let actions = try JSONDecoder().decode([CoachAction].self, from: Data(json.utf8))
        XCTAssertEqual(CoachChangeRow.rows(actions[0]).count, 1)
        XCTAssertEqual(CoachChangeRow.rows(actions[1]).map(\.new), [ClockText.format("07:30")])
        XCTAssertTrue(CoachChangeRow.rows(actions[2]).isEmpty)
        // A move to the same day changes nothing worth a row.
        XCTAssertTrue(CoachChangeRow.rows(actions[3]).isEmpty)
        XCTAssertTrue(ActionCard.yesConfirms(actions[3], today: "2026-10-10"))
        XCTAssertFalse(ActionCard.yesConfirms(actions[1], today: "2026-10-10"), "the server takes no typed yes for an activity's time (audit K12)")
        let fromYesterday = try JSONDecoder().decode(CoachAction.self, from: Data(#"{"type":"move","date":"2026-10-10","draftId":6,"reason":"","eventSnapshot":{"name":"Ride","date":"2026-10-09"}}"#.utf8))
        XCTAssertFalse(ActionCard.yesConfirms(fromYesterday, today: "2026-10-10"), "a move from another day needs the tap")
        XCTAssertFalse(ActionCard.yesConfirms(actions[0], today: "2026-10-10"))
        XCTAssertFalse(ActionCard.yesConfirms(actions[2], today: "2026-10-10"), "a delete needs the tap")
        let event = try JSONDecoder().decode(CoachAction.self, from: Data(#"{"type":"other_event","date":"2026-10-10","draftId":5,"reason":"","otherType":"tennis","otherName":"Tennis","eventKind":"match","minutes":90}"#.utf8))
        XCTAssertFalse(ActionCard.yesConfirms(event, today: "2026-10-10"), "an own match needs the tap")
        XCTAssertTrue(event.title.hasPrefix("Tennis"), event.title)
        let steps = [CoachStep(id: "a", icon: nil, title: "Looked at Saturday's plan", text: nil, status: "done", view: nil),
                     CoachStep(id: "b", icon: nil, title: "Looked at the forecast", text: nil, status: "done", view: nil)]
        XCTAssertEqual(CoachSteps.summary(steps), "Looked at Saturday's plan, looked at the forecast")
    }

    func testEnglishAndImperial() throws {
        L10n.setLanguage("en")
        Units.setSystem("imperial")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
            Units.setSystem("metric")
        }
        XCTAssertEqual(L10n.tr("Spánek"), "Sleep")
        XCTAssertEqual(RecoveryTime.part(Calendar.current.date(from: DateComponents(year: 2026, month: 10, day: 16, hour: 14)) ?? Date(), today: "2026-10-15"), "tomorrow afternoon")
        XCTAssertEqual(Fmt.monthTitleSpoken("2026-11-05"), "November 2026, week 45")
        XCTAssertEqual(L10n.tr("text bez překladu"), "text bez překladu")
        XCTAssertEqual(L10n.plural("dní", 5), "days")
        XCTAssertEqual(Units.weightText(100, digits: 0), "220 lb")
        XCTAssertEqual(Units.distanceText(10), "6.2 mi")
        // Every translation keeps the placeholders of its Czech key.
        let path = try XCTUnwrap(Bundle(for: AppModel.self).path(forResource: "en", ofType: "lproj"))
        let table = try XCTUnwrap(NSDictionary(contentsOfFile: path + "/Localizable.strings") as? [String: String])
        XCTAssertGreaterThan(table.count, 1000)
        let specifier = try NSRegularExpression(pattern: "%(?:[0-9]+\\$)?(@|lld|lf|d|%)")
        func specifiers(_ s: String) -> [String] {
            specifier.matches(in: s, range: NSRange(s.startIndex..., in: s)).map { (s as NSString).substring(with: $0.range(at: 1)) }.sorted()
        }
        for (key, value) in table { XCTAssertEqual(specifiers(key), specifiers(value), key) }
        try render("today-en", glow: Palette.Glow.today) { TodayContent(today: DemoData.today).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)).environment(\.locale, L10n.locale) }
        try render("health-weight-en", glow: Palette.Glow.health) {
            HealthValueContent(value: .constant(.weight), period: .constant(.days30)).padding(16).padding(.top, 30).environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        try render("health-vo2max-en", glow: Palette.Glow.health) { VO2maxDetailContent(health: DemoData.health, period: .constant(.months6)).padding(16).padding(.top, 30).environment(\.locale, L10n.locale) }
        // The evening of a night shift: no bedtime and no "Set an alarm" (Petr 2026-12-23).
        let shift = try JSONDecoder().decode(HealthSnapshot.Tonight.self, from: Data(#"{"need":510,"base":480,"strain":15,"hrv":0,"debt":15,"naps":0,"bedtime":null,"wake":null,"nightShift":true,"sleep":510}"#.utf8))
        try render("sleep-night-shift-en", height: 220) { SleepSettingsCard(tonight: shift).padding(16).padding(.top, 30).environment(\.locale, L10n.locale) }
        // Part O, animation A: the answers on their way into the dials.
        try render("setup-build-en", height: 844) {
            SetupBuildToday(chips: ["Male", "1991", "182 cm", "78.5 kg"], sports: ["ride", "run", "strength"], still: true)
                .environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        // Part O: what the setup leaves for Today, with Gym ticked and the goal set.
        FinishSetup.start()
        defer { FinishSetup.forget() }
        UserDefaults.standard.set(true, forKey: FinishSetup.goalKey)
        try render("finish-setup-en", height: 520) {
            FinishSetupCard(today: DemoData.today, lifts: true).padding(16).padding(.top, 30).environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        // The free plan of the main sport under the goal, while no plan runs (Petr 2026-12-23).
        let plan = try JSONDecoder().decode(TrainingPlans.Template.self, from: Data("""
        {"id":"run-5k-start","sport":"run","name":"Couch to 5 km","goal":"","description":"","level":"beginner","weeksCount":10,"days":[3,3],"weeks":[]}
        """.utf8))
        try render("finish-setup-plan-en", height: 580) {
            FinishSetupCard(today: DemoData.today, lifts: true, freePlan: plan).padding(16).padding(.top, 30).environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        XCTAssertEqual(FinishSetupCard.freePlanID(SportsChoice(kinds: ["run"], mains: ["run"])), "run-5k-start")
        XCTAssertEqual(FinishSetupCard.freePlanID(SportsChoice(kinds: ["ride", "run", "swim"], mains: ["ride", "run", "swim"])), "tri-sprint")
        XCTAssertNil(FinishSetupCard.freePlanID(SportsChoice(kinds: ["run"], mains: [])), "general fitness has no one sport")
        // Pro with the AI features off: at the end of the setup, elsewhere, and the consent after the purchase.
        let trialStore = ProStore(trialEligible: true)
        try render("paywall-setup-end-ai-en", height: 759, window: true) {
            PaywallView(close: {}, frozenTime: 3, step: 1, store: trialStore, allowAI: {}, setupEnd: true).environment(\.locale, L10n.locale)
        }
        try render("paywall-ai-off-en", height: 759, window: true) {
            PaywallView(close: {}, frozenTime: 3, step: 1, store: trialStore, allowAI: {}).environment(\.locale, L10n.locale)
        }
        try render("ai-consent-page-en", height: 700, window: true) {
            AIConsentPage(allow: {}, allowed: {}, notNow: {}).background(Palette.sheet).environment(\.locale, L10n.locale)
        }
        // Yearly paid once says how the free week ends free; the 12 payments do not promise it yet.
        let yearly = ProOffer.plans(yearly: "1 990 Kč", monthly: "249 Kč", perMonth: nil, commitment: ProStore.Commitment(monthly: "179 Kč", total: "2 148 Kč"), trial: true)
        let line = L10n.tr("Zruš aspoň 24 hodin před koncem zkoušky a nic nezaplatíš.")
        XCTAssertEqual(yearly.map { $0.terms(trialDays: $0.trial).contains(line) }, [false, true, false])
        // Part Pro: Manage Subscription without Pro, and the banner on Today.
        try render("manage-free-en", height: 900, window: true) {
            NavigationStack { ManageFreePage().navigationTitle(L10n.tr("Správa předplatného")).navigationBarTitleDisplayMode(.inline) }
                .environment(\.locale, L10n.locale)
        }
        try render("pro-banner-en", height: 160) {
            ProBanner(banner: .init(show: true, offer: "trial")).padding(16).environment(AppModel(demo: true)).environment(\.locale, L10n.locale)
        }
        let store = SettingsStore(api: APIClient(), demo: true)
        try render("settings-en", height: 1100) { NavigationStack { SettingsMenu(store: store) }.environment(AppModel(demo: true)).environment(\.locale, L10n.locale) }
    }

    /// The long Today in English and metric units: the website's coach chapter is cut from it.
    func testWebsiteToday() throws {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        try render("site-today", glow: Palette.Glow.today) { TodayContent(today: DemoData.today).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)).environment(\.locale, L10n.locale) }
        // Whole screens for the website's scenes, longer than the simulator's screenshots.
        let health = DemoData.health
        try render("site-sleep", glow: Palette.Glow.health) { SleepDetailContent(health: health, detail: DemoData.night).padding(24).padding(.top, 30).environment(\.locale, L10n.locale) }
        try render("site-readiness", glow: Palette.Glow.health) { ReadinessDetailContent(health: health).padding(24).padding(.top, 30).environment(\.locale, L10n.locale).environment(AppModel(demo: true)) }
        try render("site-food", glow: Palette.Glow.food) { FoodContent(food: DemoData.food).padding(.top, 50).padding(.bottom, 40).environment(AppModel(demo: true)).environment(\.locale, L10n.locale) }
        try render("site-gym", glow: Palette.Glow.training) {
            VStack(spacing: 12) { ForEach(DemoData.gym.exercises) { ExerciseCard(exercise: $0, onSet: { _, _, _, _ in }, onUndo: { _ in }, onTechnique: {}, onAlternatives: {}, open: true) } }
                .padding(24).padding(.top, 30).environment(\.locale, L10n.locale)
        }
    }

    func testSettingsScreens() throws {
        let store = SettingsStore(api: APIClient(), demo: true)
        try render("settings", height: 1700) { NavigationStack { SettingsMenu(store: store) }.environment(AppModel(demo: true)) }
        // Nastavení follows the text size up to AX5 (617 #35).
        try render("settings-ax5", height: 2600, typeSize: .accessibility5) { NavigationStack { SettingsMenu(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-profile", height: 900) { NavigationStack { ProfileSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-sources", height: 900) { NavigationStack { SourcesSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-sports", height: 900) { NavigationStack { SportsSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-goals", height: 1300) { NavigationStack { GoalsSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-zones", height: 700) { NavigationStack { ZonesSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-gym", height: 700) { NavigationStack { GymSettingsView() }.environment(AppModel(demo: true)) }
        // Redesign Na1: Customization, the coach cards page, goal texts without rings.
        try render("settings-customization", height: 900) { NavigationStack { CustomizationSettingsView(store: store) }.environment(AppModel(demo: true)) }
        try render("settings-coach-cards", height: 640) { NavigationStack { CoachPlacesSettingsView() }.environment(AppModel(demo: true)) }
        try render("settings-units", height: 760) { NavigationStack { UnitsSettingsView() }.environment(AppModel(demo: true)) }
        // Redesign Na2: every consent in Privacy & data, Withdraw instead of Pause.
        try render("settings-privacy", height: 1400) { NavigationStack { PrivacySettingsView() }.environment(AppModel(demo: true)) }
        try render("settings-health-withdraw", height: 900) { HealthPauseSheet(paused: {}).environment(AppModel(demo: true)) }
        XCTAssertEqual(SettingsGoalsCard.sleepText(420), "7")
        XCTAssertEqual(SettingsGoalsCard.sleepText(450), "7\u{00A0}h\u{00A0}30\u{00A0}min")
        XCTAssertEqual(SettingsGoalsCard.drinkText(3200), "3,2")
        try render("settings-gym-goal", height: 760) { GymGoalSheet(goal: .constant("auto"), recommended: "strength_muscle") }
        try render("settings-rest-lengths", height: 180) { RestLengthGrid(value: .constant(GymRestSettingsView.byExercise)) {}.padding(20) }
        XCTAssertEqual(GymRestSettingsView.short(90), "1:30")
        XCTAssertEqual(GymRestSettingsView.short(120), "2 min")
        XCTAssertEqual(GymRestSettingsView.before(nil, setting: 45), 45)
        XCTAssertEqual(GymRestSettingsView.before(nil, setting: GymRestSettingsView.byExercise), 120)
        try render("gym-stretching", height: 520) {
            StretchingCard(stretching: GymStretching(minutes: 5, items: [
                .init(id: "hip_flexor", name: "Kyčelní flexory v kleku", seconds: 30, sides: true, rounds: 2, steps: ["Klekni si na jedno koleno."]),
                .init(id: "hamstring", name: "Zadní strana stehen v sedu", seconds: 30, sides: true, rounds: 2, steps: ["Sedni si."]),
                .init(id: "chest", name: "Hrudník: lokty dozadu", seconds: 30, sides: false, steps: ["Postav se rovně."]),
                .init(id: "child", name: "Dětská pozice", seconds: 45, sides: false)
            ]), date: "2026-10-14").padding(20)
        }
        // Exercise history (doc "Historie cviku: návrh"): Next time, records, sessions, chart.
        let historyDay = APIClient.localToday()
        let pecDeck = GymHistory.Exercise(name: "Reverse Pec Deck", sessions: [
            GymHistory.Session(date: historyDay, sets: [GymHistory.Lift(kg: 38, reps: 9, target: 9, rpe: nil), GymHistory.Lift(kg: 38, reps: 9, target: 9, rpe: nil), GymHistory.Lift(kg: 38, reps: 7, target: 9, rpe: nil)]),
            GymHistory.Session(date: ISODay.shift(historyDay, -15), sets: Array(repeating: GymHistory.Lift(kg: 31.7, reps: 12, target: nil, rpe: nil), count: 3)),
            GymHistory.Session(date: ISODay.shift(historyDay, -21), sets: [GymHistory.Lift(kg: 25, reps: 12, target: nil, rpe: nil), GymHistory.Lift(kg: 25, reps: 8, target: nil, rpe: nil)])
        ])
        try render("gym-history", height: 1250) { ExerciseHistorySheet(name: "Reverse Pec Deck", exercise: pecDeck).environment(AppModel(demo: true)) }
        // The planned gym detail as concept K04/017: hero, coach sentence, parts, folded cards, figure, pinned Start.
        var plan = DemoData.gym
        for set in plan.exercises.flatMap(\.sets) where set.done { plan.undo(row: set.row) }
        let names = plan.exercises.map(\.name)
        let worked: [String: [String: Double]] = [names[0]: ["quads": 1, "hips": 0.6, "hamstrings": 0.3], names[1]: ["chest": 1, "triceps": 0.5, "front_delts": 0.5],
                                                   names[2]: ["upper_back": 1, "lats": 0.8, "biceps": 0.5], names[3]: ["side_delts": 1, "front_delts": 0.8, "triceps": 0.4]]
        try render("gym-planned", glow: Palette.Glow.training, height: 2200, window: true) {
            NavigationStack { GymSessionView(date: AppModel.localDate(Date()), preview: plan, muscles: worked) }.environment(AppModel(demo: true))
        }
        // The builder's proposal in the planned detail's look: hero "Not saved yet", chips,
        // the coach's reasons, the same exercise cards, What you'll work, pinned Save to plan.
        let proposal = GymProposal(draftId: 1, planName: plan.planName ?? "Upper body",
                                   rationale: "Těžší hlavní cviky, doplňky ve středním rozsahu. Nohy dnes odpočívají, dva dny před dlouhou jízdou.",
                                   rows: Array(plan.values.dropFirst(GymDay.firstSetRow)), muscles: worked)
        try render("gym-builder-proposal", glow: Palette.Glow.gym, height: 2200, window: true) {
            NavigationStack { GymBuilderView(date: AppModel.localDate(Date()), preview: proposal) }.environment(AppModel(demo: true))
        }
        // The done workout as concept wgym: header, Workout details, exercise rows, muscles, quiet actions.
        var done = DemoData.gym
        for set in done.exercises.flatMap(\.sets) where !set.done {
            done.complete(row: set.row, kg: set.plannedKg ?? "20", reps: GymCoach.firstNumber(set.plannedReps).map { String($0) } ?? "8", rpe: "")
        }
        try render("gym-done", glow: Palette.Glow.gym, height: 2000, window: true) {
            NavigationStack { GymSessionView(date: ISODay.shift(AppModel.localDate(Date()), -1), preview: done, muscles: worked) }.environment(AppModel(demo: true))
        }
        // A done ride as concept wdone: Workout details in two columns, Heart, zones as the grid, More from this workout.
        let hrPoints = (0..<120).map { i in #"{"t":\#(i * 46),"v":\#(120 + (i % 30) + i / 6)}"# }.joined(separator: ",")
        let rideJSON = #"{"activity":{"name":"Endurance ride","type":"Ride","distance":42600,"moving_time":5520,"total_elevation_gain":410,"average_watts":196,"icu_normalized_watts":212,"average_heartrate":138,"max_heartrate":170,"average_cadence":86,"icu_training_load":84,"icu_intensity":0.78,"average_speed":7.72,"calories":980},"analysis":null,"intervals":null,"hrr":null,"#
            + #""streams":[{"type":"heartrate","points":["# + hrPoints + "]}],"
            + #""hrZones":[{"zone":1,"seconds":2040,"percent":37,"max":135},{"zone":2,"seconds":2460,"percent":45,"min":136,"max":148},{"zone":3,"seconds":720,"percent":13,"min":149,"max":157},{"zone":4,"seconds":240,"percent":5,"min":158,"max":167},{"zone":5,"seconds":20,"percent":0.4,"min":168,"max":181}]}"#
        let ride = try JSONDecoder().decode(ActivityDetail.self, from: Data(rideJSON.utf8))
        try render("activity-done", glow: Palette.Glow.training, height: 1900) {
            ActivityDetailContent(detail: ride).padding(24).environment(AppModel(demo: true))
        }
        // A long set of intervals: the first five and the button that opens the rest.
        let laps = (0..<42).map { i in #"{"seconds":\#(i % 2 == 0 ? 40 : 20),"watts":\#(i % 2 == 0 ? 312 : 115),"hr":\#(145 + i / 3)}"# }.joined(separator: ",")
        let long = try JSONDecoder().decode(ActivityDetail.self, from: Data((#"{"activity":{"name":"Short intervals","type":"Ride","moving_time":2700},"intervals":["# + laps + "]}").utf8))
        try render("activity-intervals", glow: Palette.Glow.training, height: 760) {
            ActivityDetailContent(detail: long).padding(24).environment(AppModel(demo: true))
        }
        XCTAssertEqual(ActivityDetailContent.split("42,6 km").1, "km")
        XCTAssertEqual(ZoneGrid.time(20), "20 s")
        XCTAssertEqual(GymDoneDetail.summary(done.exercises[0]).sets.hasPrefix("\(done.exercises[0].sets.filter { $0.work && $0.side != "P" }.count) × "), true)
        try render("gym-planned-card-open", height: 420) {
            ExerciseCard(exercise: plan.exercises[1], started: false, onSet: { _, _, _, _ in }, onUndo: { _ in }, onTechnique: {}, onAlternatives: {}, open: true).padding(20)
        }
        let why = "Cíl podle tvého sportu – síla a svaly: těžší hlavní cviky. Na tvoje přání šetřím nohy a trénink soustředím na horní část těla; cviky vybírám podle čerstvosti a nedávné svalové zátěže. Cviky se liší od plánu na čt 29. 10. Časový plán: přibližně 74 z 75 minut včetně rozcvičení, pauz, nastavování strojů a rezervy."
        try render("gym-why", height: 600) { GymWhySheet(reasons: GymWhy.reasons(why)) }
        try render("gym-stretch-info", height: 700) {
            StretchInfoSheet(item: .init(id: "child", name: "Dětská pozice", seconds: 45, sides: false,
                                         steps: ["Z pozice na všech čtyřech si sedni hýžděmi na paty.", "Paže nech natažené před sebou na zemi a čelo polož na podložku.", "Zhluboka dýchej a s každým výdechem povol záda."]))
        }
    }

    func testJSONValueKeepsUnknownKeys() throws {
        let profile = try JSONDecoder().decode(JSONObject.self, from: Data(#"{"height":182,"sex":"male","birthDate":"x","extra":[1,null]}"#.utf8))
        var next = profile
        next.merge(["height": .field("183,5")]) { $1 }
        let back = try JSONDecoder().decode(JSONObject.self, from: JSONEncoder().encode(next))
        XCTAssertEqual(back["height"], .number(183.5))
        XCTAssertEqual(back["extra"], .array([.number(1), .null]))
        XCTAssertEqual(back["birthDate"], profile["birthDate"])
        XCTAssertEqual(JSONValue.field(""), .null)
        XCTAssertEqual(JSONValue.number(80).string, "80")
        XCTAssertEqual(ZonesSettingsView.pace(275), "4:35")
    }

    func testTrainingDemoDecodes() {
        let t = DemoData.training
        XCTAssertEqual(t.week, 41)
        XCTAssertEqual(t.days.count, 7)
        XCTAssertEqual(t.next?.exercises.first, "Dřep")
        XCTAssertEqual(t.event?.phases.map(\.state), ["done", "now", "next"])
        XCTAssertEqual(Fmt.weekdayShort("2026-10-08"), "Čt")
        XCTAssertEqual(Fmt.dayMonth("2026-11-01"), "1. listopadu")
        // VoiceOver reads the tab header's month with its year and week (Today audit 25).
        XCTAssertEqual(Fmt.monthTitleSpoken("2026-11-05"), "listopad 2026, týden 45")
        XCTAssertEqual(Fmt.relativeDay("2026-10-10", today: "2026-10-08"), "v sobotu")
        XCTAssertEqual(Fmt.duration(75), "1\u{00A0}h\u{00A0}15\u{00A0}min")
        XCTAssertEqual(Fmt.duration(125), "2\u{00A0}h\u{00A0}5\u{00A0}min")
        XCTAssertEqual(Fmt.duration(120), "2\u{00A0}h")
        XCTAssertEqual(Fmt.duration(42), "42\u{00A0}min")
        XCTAssertEqual(Fmt.durationParts(263).number, "4\u{00A0}h\u{00A0}23")
        XCTAssertEqual(Fmt.durationParts(263).unit, "min")
        XCTAssertNil(Fmt.durationParts(240).unit)
        // Water never as "1.0 l", read as "1.01" (617 #19).
        XCTAssertEqual(Fmt.litres(1000).number, "1")
        XCTAssertEqual(Fmt.litres(2500).number, Fmt.decimal(2.5, digits: 1))
        XCTAssertEqual(Fmt.litres(1750).number, Fmt.decimal(1.75, digits: 2))
                XCTAssertEqual(L10n.plural("dní", 24), "dní")
    }

    func testSignInScreen() throws {
        // A sign-out in another test opens LoginView on the sign-in page: the welcome's first page here.
        UserDefaults.standard.removeObject(forKey: LoginView.returningKey)
        try render("login", height: 844) { LoginView().environment(AppModel()) }
        // The welcome's pages as they end, in Czech and in English.
        for language in ["cs", "en"] {
            L10n.setLanguage(language)
            for page in WelcomePage.allCases {
                try render("welcome-\(page.rawValue)-\(language)", glow: page.glow, height: 700) {
                    WelcomePageView(page: page, active: false, still: true).padding(24).environment(\.locale, L10n.locale)
                }
            }
        }
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    func testDemoDataDecodes() {
        let today = DemoData.today
        XCTAssertEqual(today.readiness.score, 78)
        XCTAssertEqual(today.plan.count, 3)
        XCTAssertEqual(today.steps.hourly?.reduce(0, +), today.steps.today)
        XCTAssertEqual(Fmt.dayHeading(today.date), "ČTVRTEK 8. ŘÍJNA")
        XCTAssertEqual(Fmt.dayTitle("2026-10-08", today: "2026-10-08"), "Dnes")
        XCTAssertEqual(Fmt.daySubtitle("2026-10-08", today: "2026-10-08"), "čtvrtek 8. října")
        XCTAssertEqual(Fmt.dayShort("2026-10-08", today: "2026-10-08"), "Dnes, čt 8. 10.")
        XCTAssertEqual(Fmt.dayTitle("2026-10-07", today: "2026-10-08"), "Včera")
        XCTAssertEqual(Fmt.dayTitle("2026-10-05", today: "2026-10-08"), "Pondělí")
        XCTAssertEqual(Fmt.daySubtitle("2026-10-05", today: "2026-10-08"), "5. října")
        XCTAssertEqual(Fmt.dayShort("2026-10-05", today: "2026-10-08"), "Po 5. 10.")
        XCTAssertEqual(Fmt.hoursMinutes(432), "7:12")
        XCTAssertEqual(Fmt.decimal(8.4), "8,4")
    }

    func testDayShift() {
        XCTAssertEqual(AppModel.shift("2026-10-09", by: -1), "2026-10-08")
        XCTAssertEqual(AppModel.shift("2026-03-01", by: -1), "2026-02-28")
        XCTAssertEqual(AppModel.shift("2026-10-25", by: 1), "2026-10-26", "across the end of summer time")
    }

    func testServerResponseDecodes() throws {
        // The shape src/app-today.js returns when there is no data yet.
        let json = """
        {"status":"ok","date":"2026-10-08","readiness":{"score":null,"zone":null,"missing":["hrv"],"flags":[]},"sleep":null,
         "strain":{"score":null,"planned":null},"hrv":null,"restingHR":null,"summary":null,
         "nutrition":{"kcal":null,"target":null,"trainingBonus":null,"protein":{"eaten":null,"target":null},"carbs":{"eaten":null,"target":null},
         "fat":{"eaten":null,"target":null},"water":{"ml":null,"target":null}},"plan":[],"tonight":null,
         "steps":{"today":null,"goal":10000,"week":[],"hourly":null,"usual":null,"hour":12},"weight":null}
        """
        let today = try JSONDecoder().decode(TodaySnapshot.self, from: Data(json.utf8))
        XCTAssertNil(today.readiness.score)
        XCTAssertEqual(today.steps.goal, 10000)
    }

    func testEmptyTrainingDecodes() throws {
        // The shape src/app-training.js returns without any data.
        let json = """
        {"status":"ok","date":"2026-10-08","week":41,"strain":{"score":null,"target":null,"band":null},
         "days":[{"date":"2026-10-05","strain":null,"planned":null,"today":false}],"next":null,"event":null,"form":null,
         "load":{"weeks":[{"start":"2026-10-05","week":41,"load":0,"planned":0}],"intensity":null},"zones":null,"vo2max":null,
         "activeCalories":null,"thisWeek":{"done":0,"planned":0,"doneLoad":0,"plannedLoad":0}}
        """
        let t = try JSONDecoder().decode(TrainingSnapshot.self, from: Data(json.utf8))
        XCTAssertNil(t.next)
        XCTAssertEqual(t.thisWeek.planned, 0)
    }

    /// The shared parts of the new design (redesign Z2) in light, dark and
    /// large text, in Czech and English.
    func testRedesignComponents() throws {
        try render("z2-components", glow: Palette.Glow.health, window: true) { ComponentGallery() }
        try render("z2-components-large-1", glow: Palette.Glow.health, typeSize: .accessibility1, window: true) { ComponentGallery(part: .charts) }
        try render("z2-components-large-2", glow: Palette.Glow.health, typeSize: .accessibility1, window: true) { ComponentGallery(part: .rest) }
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        try render("z2-components-en", glow: Palette.Glow.health, window: true) { ComponentGallery().environment(\.locale, L10n.locale) }
    }

    func testNewScreens() throws {
        // "+" (redesign N): the card over Today, its edit, and the sheets it opens.
        UserDefaults.standard.removeObject(forKey: PlusItem.storageKey)
        try render("plus-card", height: 560, window: true) { VStack { Spacer(); PlusCard(close: {}, openCoach: {}).padding(16) }.environment(AppModel(demo: true)) }
        try render("plus-card-edit", height: 760, window: true) { VStack { Spacer(); PlusCard(close: {}, openCoach: {}, editing: true).padding(16) }.environment(AppModel(demo: true)) }
        try render("plus-log-workout", height: 1000, window: true) { ManualWorkoutSheet().environment(AppModel(demo: true)) }
        let rated = WeekSession(id: "gym:2026-11-02", kind: "gym", status: "done", date: "2026-11-02", time: nil, title: "Upper body", sport: "strength",
                                minutes: 60, tss: nil, activityId: nil, eventId: nil)
        try render("feedback-sheet", height: 760, window: true) { FeedbackSheet(session: rated).environment(AppModel(demo: true)) }
        try render("plus-log-weight", height: 420, window: true) { WeightEntrySheet().environment(AppModel(demo: true)) }
        try render("plus-log-drink", height: 760, window: true) { DrinkSheet(ml: 375) { _, _ in } }
        try render("plus-log-period", height: 420, window: true) { PeriodLogSheet().environment(AppModel(demo: true)) }
        try render("body-map", height: 320) {
            BodyMap(load: ["chest": 1, "biceps": 0.6, "quads": 0.3], selected: ["chest"]).padding(20)
        }
        try render("sleep-settings", height: 800) { NavigationStack { SleepSettingsView(given: SettingsStore(api: APIClient(), demo: true)) }.environment(AppModel(demo: true)) }
    }

    /// The live gym screen (redesign L): the header with Finish and [Coach, …],
    /// the set card on two layers, the done and upcoming rows, Set done pinned.
    func testLiveWorkoutScreen() throws {
        try render("live-workout", glow: Palette.Glow.gym, height: 844, window: true) {
            TrainingModeView(date: "2026-10-08").environment(AppModel(demo: true))
        }
    }

    /// Start workout's 3, 2, 1 over the first part (concept 08).
    func testStartCountdown() throws {
        try render("start-countdown", glow: Palette.Glow.gym, height: 844, window: true) {
            StartCountdown(title: "Rozcvička", first: "Hip circles", live: LiveWorkout.shared, onStart: {}, onCancel: {})
        }
    }

    /// The top of a finished gym workout (concept 08, Summary).
    func testWorkoutDoneSummary() throws {
        try render("workout-done", glow: Palette.Glow.gym, height: 900) {
            VStack {
                WorkoutDoneSummary(title: "Lower body strength", when: "Today, 17:30 to 18:25", sources: ["Aurin", "Apple Watch"],
                                   doneSets: 28, plannedSets: 28,
                                   strain: .init(workout: 8.8, dayFrom: 8.2, dayTo: 12.8, target: (low: 11, high: 14)),
                                   records: [.init(name: "Back squat", value: "102.5", unit: "kg × 6", was: "100 kg")],
                                   minutes: 55, volume: (value: "19,620", unit: "kg"), volumeChange: "+600 kg",
                                   exercises: 9, avgHr: 122, kcal: 410)
                    .padding(.horizontal, 20)
            }
        }
    }

    /// Edit stretching in the live workout: the done moves ticked, the rest to remove or drag (concept 08).
    func testEditStretching() throws {
        let items = [GymStretching.Item(id: "ham", name: "Hamstring stretch", seconds: 60, sides: false),
                     GymStretching.Item(id: "quad", name: "Quad stretch", seconds: 60, sides: false),
                     GymStretching.Item(id: "hip", name: "Hip flexor stretch", seconds: 60, sides: true),
                     GymStretching.Item(id: "calf", name: "Calf stretch", seconds: 30, sides: true)]
        let draft = LivePartDraft(part: .stretching, mode: .workout, routine: nil, name: nil, items: items,
                                  cardio: GymDayParts.Choice(type: "exercise_bike", minutes: 10))
        try render("edit-stretching", glow: Palette.Glow.gym, height: 760, window: true) {
            LiveRoutineEditor(draft: .constant(draft), day: DemoData.gym, date: "2026-11-20", done: ["ham", "quad"])
                .environment(AppModel(demo: true))
        }
    }

    /// The cardio running: heart rate, its zone against the target, time left (concept 08).
    func testCardioLiveCard() throws {
        try render("cardio-live", glow: Palette.Glow.gym, height: 460) {
            CardioLiveCard(seconds: 378, countsDown: true, since: Date(), zoneLows: [95, 114, 123, 140, 158], target: 3, now: Date(), shownRate: 132)
                .cardSurface(cornerRadius: 22)
                .padding(20)
        }
    }

    /// A stretch in the live workout: the hold, its side and time, how to do it (concept 08).
    func testStretchInline() throws {
        let item = GymStretching.Item(id: "hip", name: "Hip flexor stretch", seconds: 30, sides: true,
                                      steps: ["Kneel on your left knee with the right foot in front.", "Push your hips forward and keep your chest tall.",
                                              "Stay there and breathe. No bouncing."])
        try render("stretch-live", glow: Palette.Glow.gym, height: 520) {
            StretchTimerView(stretching: GymStretching(minutes: 2, items: [item]), kind: .stretching, onItemDone: { _ in }, onClose: {})
                .padding(20)
        }
    }

    /// Edit cardio: the machine and the time (concept 08).
    func testEditCardio() throws {
        try render("edit-cardio", glow: Palette.Glow.gym, height: 560, window: true) {
            LiveCardioEditor(choice: .constant(GymDayParts.Choice(type: "exercise_bike", minutes: 10)))
                .padding(.horizontal, 20)
                .environment(AppModel(demo: true))
        }
    }

    /// The effort sheet of a set: how hard first, then the kind of set (concept 08).
    func testEffortSheet() throws {
        try render("effort-sheet", height: 700) {
            IntensitySheet(title: "Série 2", selected: "M") { _ in }
        }
    }

    /// The first-run setup's sport, goal and time pages, in English as the site and App Store show the app.
    func testSetupFocusPages() throws {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        var focus = SetupFocus(profile: ["mainSport": .string("triathlon"), "sportGoal": .string("závod"), "eventName": .string("Ironman 70.3"), "eventDate": .string("2027-06-13")])
        // A profile from before the list: its one main sport is ticked and main.
        XCTAssertEqual(focus.sports.kinds, ["ride", "run", "swim"])
        XCTAssertEqual(focus.sports.mainSport, "triathlon")
        XCTAssertEqual(focus.goal, "race")
        let saved = focus.applied(to: ["sex": .string("male")])
        XCTAssertEqual(saved["sex"], .string("male"))
        XCTAssertEqual(saved["mainSport"], .string("triathlon"))
        XCTAssertEqual(saved["sports"], .array([.string("ride"), .string("run"), .string("swim")]))
        XCTAssertEqual(saved["eventDate"], .string("2027-06-13"))
        // Ride and Run main without a duathlon, the gym too (Petr 2026-11-03).
        var choice = SportsChoice()
        choice.toggle("ride")
        XCTAssertEqual(choice.mains, ["ride"], "the first sport ticked is the main one")
        choice.toggleMain("run")
        choice.toggle("strength")
        XCTAssertEqual(choice.kinds, ["ride", "run", "strength"])
        XCTAssertEqual(choice.mains, ["ride", "run"])
        XCTAssertEqual(choice.mainSport, "cycling")
        choice.toggle("ride")
        XCTAssertEqual(choice.mains, ["run"], "a sport unticked stops being main")
        choice.toggle("ride")
        choice.toggleMain("ride")
        XCTAssertEqual(SportsChoice(profile: choice.applied(to: [:])), choice)
        focus.sports = choice
        focus.swims100 = true
        // A race in the setup: one card with name, sport, day and distance (audit 29), saved as Goals saves it.
        focus.goal = "race"
        focus.eventName = "Prague Half Marathon"
        focus.eventSport = "run"
        focus.eventKm = "21,1"
        focus.eventDate = Calendar.current.date(byAdding: .day, value: 91, to: Date())
        let race = focus.applied(to: [:])
        XCTAssertEqual(race["eventSport"], .string("run"))
        XCTAssertEqual(race["eventKm"], .number(21.1))
        XCTAssertEqual(SetupGoalPage.mainSport(SportsChoice(kinds: ["ride", "run", "swim"], mains: ["ride", "run", "swim"])), "tri")
        XCTAssertEqual(SetupGoalPage.mainSport(SportsChoice(kinds: ["strength"], mains: ["strength"])), "run", "no endurance sport: Run")
        try render("setup-goal-en", height: 844) { SetupGoalPage(focus: .constant(focus)).padding(24).padding(.top, 40).environment(\.locale, L10n.locale) }
        // The setup's progress is the welcome's line (617 test, C17): page 2 of 3.
        try render("setup-steps-en", height: 80) { WelcomeProgress(count: 3, index: 1).padding(24) }
        XCTAssertEqual(AvailabilityBarRow.maxMinutes, 480)
        XCTAssertEqual(WeekSessionDraft.lengths("ride", including: 60).last, 480)
        XCTAssertEqual(WeekSessionDraft.lengths("run", including: 60).last, 360)
    }

    func testCoachMarkdownBlocks() {
        let text = "## Shrnutí\nDnes **lehce**.\n\n- spánek\n- HRV\n\n1. rozjezd\n2. klid\n\n| den | km |\n|---|---|\n| po | 10 |\n\n---"
        let blocks = CoachMarkdown.blocks(text)
        XCTAssertEqual(blocks.first, .heading(2, "Shrnutí"))
        XCTAssertTrue(blocks.contains(.bullets(["spánek", "HRV"])))
        XCTAssertTrue(blocks.contains(.numbered(1, ["rozjezd", "klid"])))
        XCTAssertTrue(blocks.contains(.table([["den", "km"], ["po", "10"]])))
        XCTAssertEqual(blocks.last, .rule)
    }

    /// The lists and lines the coach writes loosely (audit 23.2).
    func testCoachMarkdownLooseLists() {
        // Steps with a blank line between them count on, not "1. 1. 1.".
        XCTAssertEqual(CoachMarkdown.blocks("1. Rozjetí\n\n2. 5×4 min VO2max\n\n3. Vyjetí"),
                       [.numbered(1, ["Rozjetí", "5×4 min VO2max", "Vyjetí"])])
        // A note between the steps: the next step keeps its own number.
        XCTAssertEqual(CoachMarkdown.blocks("1. Rozjetí\n\nKlidně 10 min.\n\n2. Intervaly"),
                       [.numbered(1, ["Rozjetí"]), .paragraph("Klidně 10 min."), .numbered(2, ["Intervaly"])])
        XCTAssertEqual(CoachMarkdown.blocks("3. Vyjetí\n4. Protažení"), [.numbered(3, ["Vyjetí", "Protažení"])])
        // A week a line a day stays a line a day.
        XCTAssertEqual(CoachMarkdown.blocks("Návrh na týden:\nPo: volno\nÚt: 60 min Z2"),
                       [.paragraph("Návrh na týden:\nPo: volno\nÚt: 60 min Z2")])
        // An indented line belongs to the item above it; + is a bullet too.
        XCTAssertEqual(CoachMarkdown.blocks("- Drž 112 % FTP\n  ne víc\n- Stop pod 105 %"), [.bullets(["Drž 112 % FTP\nne víc", "Stop pod 105 %"])])
        XCTAssertEqual(CoachMarkdown.blocks("1. Dřep\n   - 3×8\n2. Výpady"), [.numbered(1, ["Dřep\n• 3×8", "Výpady"])])
        XCTAssertEqual(CoachMarkdown.blocks("+ HRV\n+ spánek"), [.bullets(["HRV", "spánek"])])
        XCTAssertEqual(CoachMarkdown.blocks("- spánek\n\nDnes lehce."), [.bullets(["spánek"]), .paragraph("Dnes lehce.")])
        XCTAssertEqual(CoachMarkdown.plainText("3. Vyjetí\n\n4. Protažení"), "3. Vyjetí\n4. Protažení")
    }

    func testBodyFigurePaths() {
        for part in BodyFigure.front + BodyFigure.back {
            let box = SVGPath.parse(part.path).boundingRect
            XCTAssertFalse(box.isEmpty, part.id)
            XCTAssertLessThanOrEqual(box.maxX, BodyFigure.size.width + 1, part.id)
            XCTAssertLessThanOrEqual(box.maxY, BodyFigure.size.height + 1, part.id)
        }
        XCTAssertEqual(BodyFigure.label("biceps"), BodyFigure.muscles.first { $0.id == "biceps" }?.label)
    }

    func testDeepLinks() {
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/sleep")!), .sleep)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/heart")!), .metric(.hrv))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/metric/temperature")!), .metric(.temperature))
        XCTAssertNil(AppRoute(url: URL(string: "aurin://open/metric/nope")!))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/gym/2026-10-08")!), .gym("2026-10-08"))
        XCTAssertNil(AppRoute(url: URL(string: "aurin://open/food")!))
        XCTAssertNil(AppRoute(url: URL(string: "https://open/sleep")!))
        XCTAssertEqual(TabLink.tab(URL(string: "aurin://open/food")!), .food)
        let model = AppModel(demo: true)
        model.handle(URL(string: "aurin://open/sleep")!)
        XCTAssertEqual(model.tab, .health)
        XCTAssertEqual(model.paths[.health], [.sleep])
    }

    func testNewFieldsDecode() throws {
        let food = DemoData.food
        XCTAssertEqual(food.macros.fiber?.target, 32)
        XCTAssertEqual(food.water.drinks?.count, 3)
        XCTAssertEqual(food.water.drunkMl, 1600)
        XCTAssertEqual(DemoData.today.plan.first { !$0.done }?.sport, "strength")
        XCTAssertEqual(DemoData.today.plan.first?.session?.distanceKm, 8.2)
        XCTAssertEqual(DemoData.today.tonight?.wakeSet, true)
        let result = try JSONDecoder().decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"Ahoj","visuals":["sleep","form"]}"#.utf8))
        XCTAssertEqual(result.visuals, ["sleep", "form"])
        let old = try JSONDecoder().decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"Ahoj"}"#.utf8))
        XCTAssertNil(old.visuals)
        let snapshot = WidgetSnapshot.sample
        XCTAssertEqual(snapshot.readiness, 78)
    }

    /// Audit 19.2: after midnight the widgets show "–" for steps and strain, not
    /// a real-looking 0, and say "před 3 h" from 2 hours on.
    func testWidgetSnapshotNewDayAndAge() {
        var saved = WidgetSnapshot.sample
        let next = saved.current(today: "2026-10-09")
        XCTAssertNil(next.steps)
        XCTAssertNil(next.strain)
        XCTAssertEqual(next.kcal, 0, "what the app logs starts again at zero")
        XCTAssertEqual(next.waterMl, 0)
        XCTAssertEqual(next.stepsGoal, saved.stepsGoal)
        XCTAssertEqual(saved.current(today: saved.date), saved)
        let now = Date()
        saved.updated = now.addingTimeInterval(-119 * 60)
        XCTAssertNil(saved.hoursOld(at: now))
        saved.updated = now.addingTimeInterval(-3 * 3600 - 60)
        XCTAssertEqual(saved.hoursOld(at: now), 3)
    }

    func testPlanEditing() {
        var day = DemoData.gym
        day.moveExercise(from: 0, to: 3)
        XCTAssertEqual(day.exercises.map(\.name), ["Tlak na lavici", "Přítahy", "Dřep", "Tlaky s jednoručkami nad hlavu", "Pallof Press"])
        day.moveExercise(from: 2, to: 0)
        XCTAssertEqual(day.exercises.map(\.name), ["Dřep", "Tlak na lavici", "Přítahy", "Tlaky s jednoručkami nad hlavu", "Pallof Press"])
        XCTAssertEqual(day.planName, "Celé tělo", "the head of the sheet stays")

        let sets = day.exercises[1].sets.count
        day.addSet(at: 1)
        XCTAssertEqual(day.exercises[1].sets.count, sets + 1)
        XCTAssertEqual(day.exercises[1].sets.last?.done, false)
        day.removeSet(at: 1)
        XCTAssertEqual(day.exercises[1].sets.count, sets)

        day.removeExercise(at: 0)
        XCTAssertEqual(day.exercises.first?.name, "Dřep", "a done set stays recorded")
        XCTAssertTrue(day.exercises[0].sets.allSatisfy(\.done))
        day.addExercise("Leg press", sets: 3, reps: "10-12")
        XCTAssertEqual(day.exercises.last?.name, "Leg press")
        XCTAssertEqual(day.exercises.last?.sets.map(\.plannedReps), ["10-12", "10-12", "10-12"])
        guard case .array(let rows) = day.saveBody["values"] else { return XCTFail("body") }
        XCTAssertEqual(rows.count, day.exercises.reduce(0) { $0 + $1.sets.count })
    }

    func testMealSlotsAndTargets() {
        let late = Calendar.current.date(bySettingHour: 21, minute: 15, second: 0, of: Date())!
        XCTAssertEqual(MealSlot.now(late), "dinner")
        XCTAssertEqual(MealSlot.now(late, slots: ["breakfast", "lunch", "dinner", "snack_late"]), "snack_late")
        let morning = Calendar.current.date(bySettingHour: 10, minute: 30, second: 0, of: Date())!
        XCTAssertTrue(["breakfast", "lunch"].contains(MealSlot.now(morning, slots: ["breakfast", "lunch", "dinner"])), "a meal the day has")
        XCTAssertEqual(MealSlot.toMeal("snack_late"), "k druhé večeři")
        let food = DemoData.food
        XCTAssertEqual(food.mealSlots?.count, 5)
        XCTAssertEqual(food.meals.first { $0.type == "lunch" }?.target?.kcal, 800)
        XCTAssertEqual(food.macros.sugar?.target, 66)
        XCTAssertEqual(food.meals[0].entries[0].sugar, 14)
        let recipe = try? JSONDecoder().decode(FoodRecipe.self, from: Data(#"{"id":"r1","name":"Rizoto","servings":2,"ingredients":[{"name":"Rýže","quantity":150,"unit":"g","calories":540}],"portion":{"name":"Rizoto","nutrition_basis":"portion","calories_100g":420,"protein_100g":30,"carbs_100g":50,"fat_100g":9},"calories":840}"#.utf8))
        XCTAssertEqual(recipe?.product.kcal(for: 1), 420)
        XCTAssertEqual(recipe?.product.source, "composed", "a recipe portion is not saved again as a food")
    }

    func testEquipmentAndLibrary() throws {
        let home = GymEquipment(equipment: "home", selected: ["dumbbells", "adjustable_bench"], gymName: "", gymUrl: "", dumbbellWeights: [5, 10])
        let curl = try JSONDecoder().decode(GymCatalogExercise.self, from: Data(#"{"name":"Dumbbell Curl","muscle":"Biceps","stations":["dumbbells"]}"#.utf8))
        let press = try JSONDecoder().decode(GymCatalogExercise.self, from: Data(#"{"name":"Leg press","muscle":"Přední stehna","stations":["pivot_leg_press"],"muscles":{"quads":1,"hips":0.5}}"#.utf8))
        XCTAssertTrue(EquipmentView.fits(curl, home))
        XCTAssertFalse(EquipmentView.fits(press, home))
        XCTAssertTrue(ExerciseCatalog.works(curl, "biceps"), "an older server without the muscle map: by the muscle name")
        XCTAssertFalse(ExerciseCatalog.works(curl, "upper_back"))
        XCTAssertTrue(ExerciseCatalog.works(press, "quads"))
        XCTAssertFalse(ExerciseCatalog.works(press, "calves"))
        XCTAssertEqual(EquipmentView.summary(home), "Domácí posilovna, 2 věci")
        XCTAssertEqual(EquipmentView.kg(2.5), "2,5 kg")
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/vo2max")!), .vo2max)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/library/run")!), .workoutLibrary("run"))
        // The equipment picker: every station once, by kind, with the muscles it is for.
        let stations = try JSONDecoder().decode([GymEquipment.Station].self, from: Data(#"""
        [{"id":"dumbbells","group":"Volné váhy","label":"Jednoručky","sections":["free_weights"],"uses":"Celé tělo","keywords":"cinky"},
         {"id":"chest_press","group":"Prsa","label":"Tlaky na prsa (stroj)","sections":["upper_machines"],"uses":"Prsa, triceps"},
         {"id":"pec_deck","group":"Záda a ramena","label":"Pec deck (rozpažování a zadní ramena)","sections":["upper_machines"],"uses":"Prsa, zadní ramena","keywords":"butterfly motýlek"},
         {"id":"cables","group":"Kladky","label":"Kladky (kabelový stroj)","sections":["cables"],"uses":"Celé tělo"},
         {"id":"sled","group":"Kardio","label":"Saně","sections":[]}]
        """#.utf8))
        let sections = [GymEquipment.Section(id: "free_weights", label: "Volné váhy"), GymEquipment.Section(id: "cables", label: "Kladky"),
                        GymEquipment.Section(id: "upper_machines", label: "Stroje – horní část těla")]
        let place = GymPlace(id: "p", kind: "gym", name: "METAGYM Kutná Hora", stations: ["dumbbells", "pec_deck"], url: "", dumbbellWeights: [])
        XCTAssertEqual(GymPlaceView.folded("Motýlek"), "motylek")
        try render("gym-place", glow: Palette.Glow.training, height: 1100) {
            GymPlaceView(place: .constant(place), stations: stations, sections: sections, catalog: .constant([curl, press]), onDelete: {}, scrolls: false)
                .frame(maxHeight: .infinity, alignment: .top)
        }
    }

    func testRoundTwoScreens() throws {
        try render("plan-editor", height: 700) { EditExercisesSheet(day: DemoData.gym, catalog: [], current: 0, save: { _, _ in }) }
        try render("body-map-legend", height: 360) {
            BodyMap(load: ["quads": 1, "hips": 0.6, "hamstrings": 0.35, "calves": 0.2], height: 280, legend: true).padding(20)
        }
        try render("drink-settings", height: 1000) { NavigationStack { DrinkSettingsView() } }
        try render("gym-rest-settings", height: 500) { NavigationStack { GymRestSettingsView() } }
        try render("food-amount-edit", height: 1100) {
            NavigationStack { FoodAmountView(product: DemoData.foods[0], meal: "snack_late", editing: true) }.environment(AppModel(demo: true))
        }
    }

    func testCalendarData() throws {
        let json = """
        {"status":"ok","start":"2026-10-05","end":"2026-10-06","today":"2026-10-06","days":[
         {"date":"2026-10-05","primary":"ride","count":2,"minutes":125,"kcal":1250,"planned":0,"activities":[
          {"id":"activity:i1","sport":"ride","status":"done","title":"Ranní kolo","date":"2026-10-05","time":"07:00","minutes":90,"km":42.3,"kcal":1100,"activityId":"i1","eventId":null},
          {"id":"g2","sport":"walk","status":"done","title":"Chůze","date":"2026-10-05","time":"17:00","minutes":35,"km":3.1,"kcal":150,"activityId":null,"eventId":null}]},
         {"date":"2026-10-06","primary":"rest","count":0,"minutes":0,"kcal":0,"planned":0,"activities":[]}]}
        """
        let calendar = try JSONDecoder().decode(TrainingCalendar.self, from: Data(json.utf8))
        let ride = try XCTUnwrap(calendar.days.first?.activities.first)
        XCTAssertEqual(ride.session.kind, "activity")
        XCTAssertEqual(CalendarDayList.route(ride), .activity(ride.session))
        // A done lifting activity opens the day's gym sheet for itself: a day can
        // have several, and deleting one leaves the exercises with the others.
        let lift = CalendarActivity(id: "apple-health:w3", sport: "strength", status: "done", title: "Posilovna", date: "2026-10-05", time: "18:00",
                                    minutes: 40, km: nil, kcal: 210, activityId: nil, eventId: nil)
        XCTAssertEqual(CalendarDayList.route(lift), .gymSession(lift.session))
        XCTAssertEqual(CalendarActivityRow.detail(ride), "Kolo, " + ClockText.format("07:00") + ", 1\u{00A0}h\u{00A0}30\u{00A0}min, 42,3 km")
        // The concept's figures: gym is the lifting figure, not a dumbbell.
        XCTAssertEqual(SportDisc.symbol("strength"), "figure.strengthtraining.traditional")
        XCTAssertEqual(SportDisc.State(status: "planned"), .ahead)
        // A response without the plan's state still decodes: done counts as outside the plan.
        XCTAssertNil(calendar.days.first?.plan)
        XCTAssertEqual(PlanState(day: calendar.days.first), .offPlan)
        XCTAssertNil(PlanState(day: calendar.days.last))
        let dayJSON = """
        {"date":"2026-10-07","primary":"ride","count":1,"minutes":60,"kcal":700,"planned":0,"missed":1,"plan":"missed","activities":[
         {"id":"activity:a2","sport":"ride","status":"done","title":"Tempo","date":"2026-10-07","time":"07:00","minutes":60,"km":null,"kcal":700,"activityId":"a2","eventId":null,"adherence":"off","adherenceReason":"kratší než plán (1 h 30)","plannedId":"planned:2"},
         {"id":"planned:3","sport":"run","status":"missed","title":"Běh","date":"2026-10-07","time":null,"minutes":45,"km":null,"kcal":null,"activityId":null,"eventId":"planned:3"}]}
        """
        let planDay = try JSONDecoder().decode(CalendarDay.self, from: Data(dayJSON.utf8))
        XCTAssertEqual(PlanState(day: planDay), .missed)
        XCTAssertEqual(planDay.missed, 1)
        let off = try XCTUnwrap(planDay.activities.first)
        XCTAssertEqual(PlanState(off.session), .off)
        XCTAssertEqual(off.session.plannedId, "planned:2")
        let missed = try XCTUnwrap(planDay.activities.last)
        XCTAssertEqual(PlanState(missed.session), .missed)
        XCTAssertEqual(CalendarActivityRow.detail(missed), "Nesplněno, 45\u{00A0}min")
        // October 2026 starts on a Thursday: three empty cells first.
        let grid = ISODay.monthGrid("2026-10-15")
        XCTAssertEqual(grid.first?.prefix(4).map { $0 ?? "" }, ["", "", "", "2026-10-01"])
        XCTAssertEqual(grid.flatMap { $0 }.compactMap { $0 }.count, 31)
        XCTAssertEqual(ISODay.addMonths("2026-12-20", 1), "2027-01-01")
        XCTAssertEqual(ISODay.monthEnd("2026-02-10"), "2026-02-28")
        XCTAssertEqual(ISODay.weekdayIndex("2026-10-12"), 0)
        XCTAssertEqual(ISODay.monthTitle("2026-10-01"), "Říjen 2026")
        XCTAssertFalse(DemoData.calendarByDate.isEmpty)
    }

    func testRoundThreeLogic() {
        XCTAssertEqual(StageTotals.note(share: 0.19, wakeups: 3), "19 %")
        XCTAssertEqual(StageTotals.note(share: nil, wakeups: 3), "3×")
        let entry = FoodSnapshot.Entry(id: 1, name: "Jogurt", time: "08:00", meal: "breakfast", kcal: 133, protein: 14, carbs: 6, fat: 5,
                                       amount: "140 g", brand: "Madeta", fiber: nil, sugar: 6, salt: 0.15)
        XCTAssertEqual(FoodEntryCard.detail(entry), "140 g, Madeta, " + ClockText.format("08:00"))
        XCTAssertEqual(FoodEntryCard.extras(entry), "vláknina –, cukry 6,0 g, sůl 0,15 g")
    }

    func testRoundThreeScreens() throws {
        let model = AppModel(demo: true)
        let today = DemoData.training.date
        try render("training-calendar", glow: Palette.Glow.training, height: 700) {
            NavigationStack {
                VStack(spacing: 16) {
                    TrainingCalendarCard(today: today, onPick: { _ in })
                    CalendarDayList(date: ISODay.shift(today, -2), today: today, day: DemoData.calendarByDate[ISODay.shift(today, -2)])
                }
                .padding(24)
            }
            .environment(model)
        }
        try render("training-month", glow: Palette.Glow.training, height: 844) {
            TrainingMonthSheet(today: today, selected: today) { _ in }.environment(model)
        }
        try render("calendar-days", glow: Palette.Glow.training, height: 140) {
            HStack(spacing: 0) {
                ForEach(-2...2, id: \.self) { i in
                    let date = ISODay.shift(today, i)
                    DayCircle(date: date, today: today, selected: i == 0, day: DemoData.calendarByDate[date])
                }
            }
            .padding(20)
        }
        let breakfast = try XCTUnwrap(DemoData.food.meals.first)
        try render("meal-detail", glow: Palette.Glow.food, height: 1100) {
            MealDetailContent(meal: breakfast).environment(model)
        }
        try render("library-widget", glow: Palette.Glow.training, height: 220) {
            NavigationStack { LibraryWidget().padding(24) }
        }
        try render("watch-settings", glow: Palette.Glow.training, height: 1100) {
            NavigationStack { WatchSettingsView() }
        }
    }

    func testRoundFourLogic() {
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/library")!), .library)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/library/gym")!), .workoutLibrary("gym"))
        let presets = DrinkPrefs.presets(favorites: ["water", "coffee", "tea"], saved: { $0 == "tea" ? [300, 400, 500] : nil })
        XCTAssertEqual(presets.map(\.id), ["water.250", "water.500", "coffee.200", "tea.300", "tea.400"])
        XCTAssertEqual(DrinkPrefs.presets(favorites: DrinkKind.all.map(\.id), saved: { _ in nil }).count, 8, "at most eight choices")
        XCTAssertEqual(LibrarySport.find("run")?.label, "Běh")
        XCTAssertEqual(LibrarySport.all.map(\.id), ["ride", "run", "swim", "gym", "tri"], "the app's order Ride, Run, Swim, Gym; bricks after them (604)")
        XCTAssertEqual(LibrarySport.single.map(\.id), ["ride", "run", "swim", "gym"], "one workout: no bricks")
        XCTAssertNil(LibrarySport.find("rowing"))
        XCTAssertEqual(DrinkFigureKind.from("octopus"), .octopus)
        XCTAssertEqual(DrinkFigureKind.from("dragon"), .whale, "an unknown figure falls back to the whale")
        XCTAssertEqual(DrinksCard.remaining(ml: 1200, target: 2500), "ještě 1,3\u{00A0}l do cíle")
        XCTAssertEqual(DrinksCard.remaining(ml: 2600, target: 2500), "cíl splněn")
    }

    func testDataAgeLoadNoteAndWristTemperature() throws {
        let calendar = Calendar.current
        let now = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 10, day: 8, hour: 20)))
        XCTAssertNil(DataAgePill.text(last: now.addingTimeInterval(-2 * 3600), now: now), "fresh data: nothing")
        let today = try XCTUnwrap(DataAgePill.text(last: now.addingTimeInterval(-5 * 3600), now: now))
        XCTAssertTrue(today.hasPrefix("data z "), today)
        let yesterday = try XCTUnwrap(DataAgePill.text(last: now.addingTimeInterval(-23 * 3600), now: now))
        XCTAssertTrue(yesterday.hasPrefix("data ze včera "), yesterday)
        let older = try XCTUnwrap(DataAgePill.text(last: now.addingTimeInterval(-3 * 86400), now: now))
        XCTAssertTrue(older.hasPrefix("data z 5. 10. "), older)
        // Every source in Settings → Data sources says how old its data are; orange after 12 h (Today audit 20).
        XCTAssertTrue(DataAgePill.age(last: now.addingTimeInterval(-2 * 3600), now: now).hasPrefix("data z "))
        XCTAssertFalse(IntegrationCard.stale(now.addingTimeInterval(-11 * 3600), now: now))
        XCTAssertTrue(IntegrationCard.stale(now.addingTimeInterval(-13 * 3600), now: now))
        // Google Health and the other server sources get the pill on Today after the same 12 h (wave 4, 28.3).
        let iso = ISO8601DateFormatter()
        let sources = [DataSource(provider: "google", name: "Google Health", lastSuccessAt: iso.string(from: now.addingTimeInterval(-13 * 3600))),
                       DataSource(provider: "whoop", name: "WHOOP", lastSuccessAt: iso.string(from: now.addingTimeInterval(-11 * 3600))),
                       DataSource(provider: "intervals", name: nil, lastSuccessAt: nil)]
        let stale = DataAgePill.stale(sources, now: now)
        XCTAssertEqual(stale.count, 1, "\(stale)")
        XCTAssertTrue(stale[0].hasPrefix("Google Health, data z "), stale[0])

        // In words, no ratio (Today audit D4).
        let raised = TrainingSnapshot.ACWR(level: "above")
        let monotonous = TrainingSnapshot.Monotony(value: 2.3, strain: 900, high: true)
        let normal = TrainingSnapshot.Monotony(value: 1.2, strain: 500, high: false)
        XCTAssertEqual(FormWidget.loadNote(acwr: raised, monotony: monotonous), "Posledních 7 dní vs. obvyklých 28: Nad obvyklou, jednotvárný týden")
        XCTAssertEqual(FormWidget.loadNote(acwr: raised, monotony: normal), "Posledních 7 dní vs. obvyklých 28: Nad obvyklou")
        XCTAssertEqual(FormWidget.loadNote(acwr: TrainingSnapshot.ACWR(level: "below"), monotony: monotonous), "Jednotvárný týden")
        XCTAssertNil(FormWidget.loadNote(acwr: TrainingSnapshot.ACWR(level: "wellBelow"), monotony: normal))
        XCTAssertNil(FormWidget.loadNote(acwr: TrainingSnapshot.ACWR(level: "usual"), monotony: nil))

        let week: [Point] = [Point(date: "2026-10-01", value: 1), Point(date: "2026-10-02", value: 2), Point(date: "2026-10-08", value: 3)]
        XCTAssertEqual(week.lastDays(7).map(\.date), ["2026-10-02", "2026-10-08"])

        let nights = (0..<14).map { i in Point(date: ISODay.shift("2026-10-08", i - 13), value: i == 13 ? 0.9 : (i == 12 ? 0.4 : Double(i % 3) * 0.1 - 0.1)) }
        let wrist = HealthSnapshot.WristTemp(value: 36.9, deviation: 0.9, series: [], deviations: nights)
        try render("health-wrist-temperature", glow: Palette.Glow.health) {
            VStack(spacing: 12) {
                WristTempWidget(wrist: wrist, size: .medium)
                WristTempWidget(wrist: HealthSnapshot.WristTemp(value: 36.3, deviation: nil, series: []), size: .small)
            }
            .padding(24)
        }
    }

    func testMuscleScreens() throws {
        let model = AppModel(demo: true)
        // Fresh once the ready day comes, recovering the day before, tired earlier.
        XCTAssertEqual(Freshness.of(readyDate: "2026-11-21", rested: false, on: "2026-11-20"), .recovering)
        XCTAssertEqual(Freshness.of(readyDate: "2026-11-22", rested: false, on: "2026-11-20"), .tired)
        XCTAssertEqual(Freshness.of(readyDate: "2026-11-20", rested: false, on: "2026-11-20"), .fresh)
        XCTAssertEqual(Freshness.of(readyDate: "2026-11-25", rested: true, on: "2026-11-20"), .fresh)
        let muscles = DemoData.muscles
        XCTAssertEqual(muscles.freshnessGroups.first.map { $0.state(on: muscles.date) }, .tired)
        XCTAssertEqual(Freshness.allCases.map { muscles.freshnessCount($0) }.reduce(0, +), muscles.freshnessGroups.count)
        try render("muscles-widgets", glow: Palette.Glow.training, height: 1500) {
            VStack(spacing: 12) {
                HStack(alignment: .top, spacing: 12) {
                    MusclesWidget(figure: true, size: .small)
                    MusclesWidget(figure: false, size: .small)
                }
                MusclesWidget(figure: true, size: .medium)
                MusclesWidget(figure: false, size: .medium)
                MusclesWidget(figure: true, size: .large)
            }
            .padding(24).environment(model)
        }
        try render("muscles", glow: Palette.Glow.training, height: 1500) {
            NavigationStack { MusclesView() }.environment(model)
        }
        try render("muscle-detail", glow: Palette.Glow.training, height: 1300) {
            NavigationStack { MuscleDetailView(id: "quads", detail: DemoData.muscleDetail("quads")) }.environment(model)
        }
        try render("gym-builder-muscles", glow: Palette.Glow.training, height: 1100) {
            NavigationStack { GymBuilderView(date: DemoData.training.date) }.environment(model)
        }
    }

    func testRoundFourScreens() throws {
        let model = AppModel(demo: true)
        try render("training-tools", glow: Palette.Glow.training, height: 330) {
            NavigationStack { TrainingTools(today: DemoData.training.date).padding(24) }.environment(model)
        }
        try render("drinks-card", glow: Palette.Glow.food, height: 460) {
            DrinksCard(water: DemoData.food.water).environment(model).padding(24)
        }
        try render("drink-figures", glow: Palette.Glow.food, height: 760) {
            VStack(spacing: 6) {
                ForEach(DrinkFigureKind.allCases) { kind in
                    HStack(spacing: 12) {
                        Text(kind.label).font(.caption).frame(width: 80, alignment: .leading)
                        ForEach([0.0, 0.5, 1.0], id: \.self) { DrinkFigure(kind: kind, fraction: $0, size: 80, animate: false) }
                    }
                }
            }
            .padding(20)
        }
        try render("library-choice", glow: Palette.Glow.training, height: 1100) {
            NavigationStack { TrainingLibraryView() }.environment(model)
        }
        try render("library-sport-discs", glow: Palette.Glow.training, height: 120) {
            HStack(spacing: 12) { ForEach(LibrarySport.all) { LibrarySportDisc(sport: $0.id, size: 52) } }.padding(20)
        }
        // The week's dots: done wins over planned, a missed one is nothing; tri has none of its own.
        XCTAssertEqual(LibraryDayMark.of(nil, sport: "ride"), .none)
        if let day = DemoData.calendarByDate.values.first(where: { $0.activities.contains { $0.sport == "strength" && $0.status == "done" } }) {
            XCTAssertEqual(LibraryDayMark.of(day, sport: "gym"), .done)
        }
        XCTAssertTrue(LibrarySport.matches("gym", "strength"))
        XCTAssertFalse(LibrarySport.matches("tri", "ride"))
        let ride = try XCTUnwrap(LibrarySport.find("ride"))
        XCTAssertEqual(LibrarySportRow.spoken(ride, [.done, .none, .planned, .none, .none, .none, .none]), L10n.f("%@, tento týden hotovo %@, naplánováno %@", L10n.tr("Kolo"), "1", "1"))
        XCTAssertEqual(LibraryWeekDots.letters.count, 7)
        // The sport page (602 points 135 to 145): one length format, the name without its length, zones by % FTP.
        XCTAssertEqual(LengthControl.short(45), "45\u{00A0}min")
        XCTAssertEqual(LengthControl.short(60), "1\u{00A0}h")
        XCTAssertEqual(LengthControl.short(90), "1\u{00A0}h\u{00A0}30\u{00A0}min")
        XCTAssertEqual(LengthControl.short(65), "1\u{00A0}h\u{00A0}5\u{00A0}min")
        XCTAssertEqual(LibraryWorkoutCard.shownName("Endurance with cadence drills, 60 min"), "Endurance with cadence drills")
        XCTAssertEqual(LibraryWorkoutCard.shownName("Over-unders 3 × 10"), "Over-unders 3 × 10")
        XCTAssertEqual(LibraryStepsBar.zone(50), 0)
        XCTAssertEqual(LibraryStepsBar.zone(100), 3)
        XCTAssertEqual(LibraryStepsBar.zone(160), 6)
        let card = Data(#"{"id":"w1","name":"Over-unders 3 × 10, 70 min","primary_system":"threshold","duration_minutes":70,"target_load":62,"intensity_factor":0.9,"difficulty":7,"description":"3 × 10 min switching 229 and 262 W","source_name":null,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":50,"percentHigh":65}]},{"repeats":3,"steps":[{"durationSeconds":120,"percentLow":95,"percentHigh":105},{"durationSeconds":60,"percentLow":105,"percentHigh":110},{"durationSeconds":300,"percentLow":50,"percentHigh":55,"rest":true}]},{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":45,"percentHigh":55}]}]}"#.utf8)
        let workout = try JSONDecoder().decode(LibraryWorkout.self, from: card)
        try render("library-workout-card", glow: Palette.Glow.training, height: 170) {
            LibraryWorkoutCard(workout: workout).padding(20)
        }
        try render("library-ride", glow: Palette.Glow.training, height: 1000) {
            NavigationStack { TrainingLibraryView(sport: "ride") }.environment(model)
        }
        // The gym page (602 points 153 to 158): focus tiles map to the builder's focus, rows don't repeat the name.
        try render("library-gym", glow: Palette.Glow.training, height: 1200) {
            NavigationStack { TrainingLibraryView(sport: "gym") }.environment(model)
        }
        XCTAssertEqual(GymFocus.allCases.count, 9)
        XCTAssertEqual(GymFocus.legs.builderFocus, "lower")
        XCTAssertEqual(GymFocus.push.builderFocus, "muscles")
        XCTAssertLessThanOrEqual(BodyFigure.choiceCount(Set(GymFocus.push.ids)), 5, "the builder takes at most five muscles")
        XCTAssertLessThanOrEqual(BodyFigure.choiceCount(Set(GymFocus.upper.ids)), 8)
        for f in GymFocus.allCases where f.builderFocus == "muscles" { XCTAssertLessThanOrEqual(BodyFigure.choiceCount(Set(f.ids)), 5, f.rawValue) }
        // Tri (602 points 151, 152): a brick's legs read in one line that never breaks a number from its unit.
        let brick = try JSONDecoder().decode(LibraryBrick.self, from: Data(#"{"id":"b1","name":"Ride to run, race pace","note":"","minutes":80,"legs":[{"sport":"ride","workoutId":"r1","minutes":60,"steps":[{"repeats":1,"steps":[{"durationSeconds":3600,"percentLow":80,"percentHigh":90}]}]},{"sport":"run","workoutId":"u1","minutes":20,"steps":[{"repeats":1,"steps":[{"durationSeconds":1200,"percentLow":95,"percentHigh":100}]}]}]}"#.utf8))
        XCTAssertEqual(LibraryBrickCard.legsLine(brick), L10n.tr("Kolo") + "\u{00A0}1\u{00A0}h, " + L10n.f("pak %@", L10n.tr("Běh").lowercased(with: Fmt.locale) + "\u{00A0}20\u{00A0}min"))
        XCTAssertGreaterThan(LibraryBrickCard.strain(brick), 0)
        XCTAssertEqual(BrickLibrarySection.pair(brick), "ride+run")
        try render("library-brick-card", glow: Palette.Glow.training, height: 150) { LibraryBrickCard(brick: brick).padding(20) }
        try render("my-workouts", glow: Palette.Glow.training, height: 600) {
            NavigationStack { MyWorkoutsView(friends: false) }.environment(model)
        }
    }

    func testZonesActiveEnergyAndWeather() throws {
        let zones = try XCTUnwrap(DemoData.training.zones)
        let weeks = try XCTUnwrap(zones.weeks)
        XCTAssertEqual(weeks.count, 4)
        XCTAssertEqual(weeks[3].counted, 62 + 2 * (16 + 1), "vigorous and peak minutes count twice")
        XCTAssertEqual(weeks[3].status, "chybí 54 min")
        XCTAssertEqual(weeks[0].status, "doporučení splněno")
        XCTAssertEqual(DemoData.training.activeCalories?.days?.count, 27)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/zones")!), .zones)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/active-energy")!), .activeEnergy)
        let weather = try XCTUnwrap(DemoData.today.weather)
        XCTAssertEqual(weather.place, "Praha")
        XCTAssertTrue(AppleWeather.credited(weather))
        XCTAssertEqual(WeatherText.symbol(weather.code), "cloud.sun.fill")
        XCTAssertEqual(WeatherText.symbol(95), "cloud.bolt.rain.fill")
        XCTAssertEqual(WeatherText.description(63), "déšť")
        XCTAssertEqual(WeatherText.windWord(18) != nil, true)
        XCTAssertNil(WeatherText.compass(nil))

        let model = AppModel(demo: true)
        try render("training-zones", glow: Palette.Glow.training) {
            ZonesDetailContent(zones: zones).padding(.horizontal, 24).padding(.bottom, 40)
        }
        try render("training-active-energy", glow: Palette.Glow.health) {
            HealthValueContent(value: .constant(.activeEnergy), period: .constant(.days30)).padding(16).environment(model)
        }
        try render("weather-details", height: 900) {
            NavigationStack { WeatherDetails(weather: weather, clock: ("2026-10-08", 9)) }.environment(model)
        }
    }

    /// Pití dnes: the day's drinks by kind (most hydrating first) and by part of the day.
    func testDrinkHistoryGroups() throws {
        let drinks = try XCTUnwrap(DemoData.food.water.drinks)
        let kinds = DrinkHistory.byKind(drinks)
        XCTAssertEqual(kinds.map(\.kind), ["water", "coffee"])
        XCTAssertEqual(kinds[0].count, 2)
        XCTAssertEqual(kinds[0].ml, 1400)
        XCTAssertEqual(kinds[1].hydrationMl, 100)
        let parts = DrinkHistory.byPart(drinks)
        XCTAssertEqual(parts.map(\.title), ["Ráno", "Odpoledne"])
        XCTAssertEqual(parts[0].drinks.map(\.id), [11, 12])
    }

    /// The offer (part Pro): the demo with the coach first, then the offer with
    /// the plans, with and without the free week, and with the AI note of the setup.
    func testPaywallTour() throws {
        // One conversation with the coach in three scenes (Pro concept v29), each sliding in over the one before.
        XCTAssertEqual(ProDemo.moment(0.5).scene, 0)
        XCTAssertNil(ProDemo.moment(0.2).before)
        let second = ProDemo.moment(ProDemo.length(0) + 0.2)
        XCTAssertEqual(second.scene, 1)
        XCTAssertEqual(second.before?.scene, 0)
        XCTAssertEqual(ProDemo.moment(ProDemo.length(0) + ProDemo.length(1) + 0.5).scene, 2)
        let again = ProDemo.moment(ProDemo.loop + 0.2)
        XCTAssertEqual(again.scene, 0)
        XCTAssertEqual(again.before?.scene, 2)
        XCTAssertEqual(DemoCurve.slide(0), 0)
        XCTAssertEqual(DemoCurve.slide(1), 1)
        XCTAssertEqual(DemoCurve.linear(0.5), 0.5, accuracy: 0.001)
        let one = ProDemo.length(0), two = one + ProDemo.length(1)
        let moments: [(String, Double)] = [
            ("opening", 0.5), ("answer", ProDemo.key(0) + 0.5), ("start", ProDemo.key(0) + 2.0), ("plan", ProDemo.key(0) + 4.5),
            ("training", ProDemo.key(0) + 6.5), ("food-question", one + ProDemo.key(1) - 0.3), ("camera", one + ProDemo.key(1) + 1.0),
            ("photo", one + ProDemo.key(1) + 2.5), ("food", one + ProDemo.key(1) + 5.5), ("age", two + ProDemo.key(2) + 2.5)
        ]
        for (name, time) in moments {
            try render("paywall-\(name)", height: 844, window: true) { PaywallView(close: {}, frozenTime: time, store: ProStore()) }
        }
        try render("paywall-plans", height: 844, window: true) { PaywallView(close: {}, frozenTime: 3, step: 1, store: ProStore()) }
        try render("paywall-plans-trial", height: 844, window: true) { PaywallView(close: {}, frozenTime: 3, step: 1, store: ProStore(trialEligible: true)) }
        // The end of the first setup with the AI features left off: the note that AI is optional,
        // at the safe-area height of a 6.1" iPhone (852 − 59 − 34).
        try render("paywall-setup-end-ai", height: 759, window: true) { PaywallView(close: {}, frozenTime: 3, step: 1, store: ProStore(trialEligible: true), allowAI: {}, setupEnd: true) }
        // "View more plans" (variant 8c): where the year can be paid monthly (CZ) and where it can't (US).
        // The App Store prices (Aurin.storekit): 1 990 Kč a year, 179 Kč a month for 12 months, 249 Kč a month.
        let czech = ProOffer.plans(yearly: "1 990 Kč", monthly: "249 Kč", perMonth: "166 Kč",
                                   commitment: ProStore.Commitment(monthly: "179 Kč", total: "2 148 Kč"), trial: true)
        try render("paywall-all-plans", height: 900, window: true) {
            AllProPlans(offers: czech, selected: .constant(.yearMonthly), buying: false, start: {}, redeem: {}, restore: {})
                .background(Palette.background)
        }
        try render("paywall-all-plans-monthly", height: 900, window: true) {
            AllProPlans(offers: czech, selected: .constant(.monthly), buying: false, start: {}, redeem: {}, restore: {})
                .background(Palette.background)
        }
        try render("paywall-all-plans-large-text", height: 1400, typeSize: .accessibility3, window: true) {
            AllProPlans(offers: czech, selected: .constant(.yearMonthly), buying: false, start: {}, redeem: {}, restore: {})
                .background(Palette.background)
        }
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs"); UserDefaults.standard.removeObject(forKey: "AppleLanguages") }
        let american = ProOffer.plans(yearly: "$59.99", monthly: "$6.99", perMonth: "$5.00", commitment: nil, trial: true)
        // The free week's reminder is told with the offer, only where there is a free week.
        let reminder = L10n.tr("Když máš zapnutá oznámení, připomeneme ti konec 3 dny předem.")
        XCTAssertTrue(american[0].terms(trialDays: true).hasSuffix(reminder))
        XCTAssertFalse(american[0].terms(trialDays: false).contains(reminder))
        XCTAssertFalse(american[1].terms(trialDays: american[1].trial).contains(reminder))
        try render("paywall-all-plans-us-en", height: 900, window: true) {
            AllProPlans(offers: american, selected: .constant(.yearOnce), buying: false, start: {}, redeem: {}, restore: {})
                .background(Palette.background).environment(\.locale, L10n.locale)
        }
    }

    /// What each plan saves against paying monthly (variant 8c): only the yearly plans, in whole percent.
    func testPlanSavings() throws {
        let czech = ProOffer.plans(yearly: "1\u{202F}490,00\u{00A0}Kč", monthly: "199,00\u{00A0}Kč", perMonth: "124\u{00A0}Kč",
                                   commitment: ProStore.Commitment(monthly: "149,00\u{00A0}Kč", total: "1\u{202F}788,00\u{00A0}Kč"), trial: true)
        XCTAssertEqual(czech.map(\.kind), [.yearMonthly, .yearOnce, .monthly])
        XCTAssertEqual(czech.map(\.save), [25, 37, nil], "149 vs 199, 1 490 vs 12 × 199 (37.6, rounded down), monthly none")
        let american = ProOffer.plans(yearly: "$59.99", monthly: "$6.99", perMonth: "$5.00", commitment: nil, trial: true)
        XCTAssertEqual(american.map(\.save), [28, nil])
        // An English phone in Czechia or Germany: the same numbers, never "SAVE 100%".
        let english = ProOffer.plans(yearly: "CZK 1,490", monthly: "CZK 199", perMonth: nil,
                                     commitment: ProStore.Commitment(monthly: "CZK 149.00", total: "CZK 1,788.00"), trial: true)
        XCTAssertEqual(english.map(\.save), [25, 37, nil])
        XCTAssertEqual(ProStore.number("1.490,00 €"), 1490)
        XCTAssertEqual(ProStore.number("1\u{202F}490\u{00A0}Kč"), 1490)
        XCTAssertEqual(ProStore.number("$59.99"), Decimal(string: "59.99"))
        XCTAssertEqual(ProStore.number("5,99 €"), Decimal(string: "5.99"))
        XCTAssertNil(ProStore.number("Kč"))
        XCTAssertNil(ProOffer.saving(Decimal(string: "1.49"), months: 12, against: Decimal(199)), "a price read wrong, no label")
        XCTAssertNil(ProOffer.saving(Decimal(199), months: 1, against: Decimal(199)), "no saving, no label")
        XCTAssertNil(ProOffer.saving(nil, months: 12, against: Decimal(199)), "a price without a number, no label")
    }

    /// Settings → Aurin Pro in night violet: active, the free week on day 3,
    /// the year paid monthly at payment 3 of 12, extra messages, the week running
    /// low with none, and the packs page with purchases.
    @MainActor
    /// The heart rate sheet with a paired band: AirPods or watch picked, then the band.
    func testHeartRateSensor() throws {
        let sensor = HeartRateSensor.shared
        sensor.forget()
        defer { sensor.forget() }
        sensor.pair(HeartRateSensor.Found(id: UUID(), name: "Google Fitbit Air"))
        try render("heart-rate-sensor-band", height: 800, window: true) { HeartRateSensorView() }
        sensor.setEnabled(false)
        try render("heart-rate-sensor-airpods", height: 800, window: true) { HeartRateSensorView() }
    }

    func testProSettings() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let day = { (m: Int, d: Int, y: Int) in calendar.date(from: DateComponents(year: y, month: m, day: d, hour: 9))! }
        let extra = CoachAllowance(limit: 30, used: 12, left: 55, weekLeft: 18, extra: 37, resetsOn: "2026-11-09", near: false)
        let low = CoachAllowance(limit: 30, used: 27, left: 3, weekLeft: 3, extra: 0, resetsOn: "2026-11-09", near: true)
        let active = ProPageState(hasPro: true, unlocked: true, renewal: "Obnoví se 5. listopadu", allowance: extra, packsOnSale: true, loaded: true)
        try render("pro-settings-active", height: 1100, window: true) { ProPage(state: active, calendar: calendar) }
        var week = active
        week.freeWeek = DateInterval(start: day(10, 29, 2026), end: day(11, 5, 2026))
        week.firstPayment = "Čt 5. 11., 179 Kč"
        week.allowance = nil
        try render("pro-settings-free-week", height: 1000, window: true) { ProPage(state: week, now: day(10, 31, 2026), calendar: calendar) }
        var monthly = active
        monthly.payments = ProStore.Payments(number: 3, total: 12, next: day(2, 5, 2027), ends: day(11, 5, 2027))
        monthly.allowance = low
        try render("pro-settings-paid-monthly", height: 1250, window: true) { ProPage(state: monthly, calendar: calendar) }
        // Without Pro (the list with sparkles, the way to the offer) and during the pilot (all ticked).
        let free = ProPageState(loaded: true, trial: true)
        try render("pro-settings-free", height: 1150, window: true) { ProPage(state: free, calendar: calendar) }
        let pilot = ProPageState(unlocked: true, pilot: true, loaded: true)
        try render("pro-settings-pilot", height: 1150, window: true) { ProPage(state: pilot, calendar: calendar) }
        let purchases = [
            CoachPacks.Purchase(productId: "health.aurin.app.coach.messages100", messages: 100, counted: true, environment: "Production", price: 7.99, currency: "EUR", purchasedAt: "2026-11-02T00:12:00.000Z", refunded: false),
            CoachPacks.Purchase(productId: "health.aurin.app.coach.messages40", messages: 40, counted: true, environment: "Production", price: 3.99, currency: "EUR", purchasedAt: "2026-10-12T10:00:00Z", refunded: false),
            CoachPacks.Purchase(productId: "health.aurin.app.coach.messages40", messages: 40, counted: false, environment: "Sandbox", price: 3.99, currency: "EUR", purchasedAt: "2026-09-28T10:00:00Z", refunded: false)
        ]
        let prices = ["health.aurin.app.coach.messages40": "€3.99", "health.aurin.app.coach.messages100": "€7.99"]
        try render("pro-packs", height: 900, window: true) {
            CoachPacksPage(left: 137, purchases: purchases, price: { prices[$0] }, chosen: .constant("health.aurin.app.coach.messages100"), added: 100)
        }
    }

    func testPaymentDotsMonths() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let ends = try XCTUnwrap(calendar.date(from: DateComponents(year: 2027, month: 11, day: 5)))
        let first = try XCTUnwrap(calendar.date(byAdding: .month, value: -12, to: ends))
        XCTAssertEqual(calendar.dateComponents([.year, .month], from: first), DateComponents(year: 2026, month: 11), "12 payments from Nov 2026")
    }

    /// 602 point 71: the axis counts back from the next payment, so payment 1
    /// with the next due Nov 21, 2026 starts in Oct 2026, not a year earlier.
    func testPaymentDotsFirstMonthFromNextPayment() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let next = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 21)))
        let ends = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 10, day: 30)))
        let payments = ProStore.Payments(number: 1, total: 12, next: next, ends: ends)
        let first = PaymentDots.firstMonth(payments, calendar: calendar)
        XCTAssertEqual(calendar.dateComponents([.year, .month], from: first), DateComponents(year: 2026, month: 10))
    }

    func testFreeWeekDates() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let bought = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 10, day: 29, hour: 21)))
        let first = PaywallView.firstPayment(from: bought, calendar: calendar)
        XCTAssertEqual(calendar.dateComponents([.month, .day], from: first), DateComponents(month: 11, day: 5), "Thursday to Thursday")
        // The reminder (ProStore, day 5) comes before the first payment.
        XCTAssertLessThan(try XCTUnwrap(ProStore.trialReminderDate(purchased: bought, calendar: calendar)), first)
        // Three days before, as the offer and the notification say ("2 days" was wrong).
        let fire = try XCTUnwrap(ProStore.trialReminderDate(purchased: bought, calendar: calendar))
        XCTAssertEqual(calendar.dateComponents([.day], from: calendar.startOfDay(for: fire), to: calendar.startOfDay(for: first)).day, 3)
    }

    @MainActor
    func testOffersWithoutMonthlyPayments() throws {
        // No "Monthly with 12-Month Commitment" here (older iOS, the US, the simulator): yearly and monthly.
        let plans = ProOffer.main(ProStore(trialEligible: true))
        XCTAssertEqual(plans.map(\.kind), [.yearOnce, .monthly])
        XCTAssertEqual(plans.map(\.trial), [true, false], "the free week only on the yearly plan")
    }

    /// Training plans: before the start, the running plan, a week and the result.
    /// "Splnění plánu": the card under a ride's numbers, its sheet with the
    /// plan against what was done, a run well over the plan and the colours.
    func testPlanComplianceScreens() throws {
        func step(_ label: String, _ role: String, _ min: Double, _ lo: Double?, _ hi: Double?, _ v: Double?, _ status: String?) -> PlanCompliance.Step {
            PlanCompliance.Step(label: label, role: role, seconds: min * 60, plannedSeconds: min * 60, lo: lo, hi: hi, value: v,
                                text: v.map { "\(Int(min)):00, \(Int($0)) W" }, status: status)
        }
        let ride = PlanCompliance(percent: 92, word: "Podle plánu",
            rows: [.init(kind: "tss", done: 73, plan: 79, percent: 92), .init(kind: "time", done: 68, plan: 60, percent: 113)],
            steps: .init(unit: "W", inBand: 3, of: 4, steps: [
                step("Rozjetí", "warmup", 10, 150, 195, 175, "in"), step("Práh 1", "work", 8, 285, 300, 291, "in"), step("Pauza", "rest", 4, 150, 180, 165, "in"),
                step("Práh 2", "work", 8, 285, 300, 294, "in"), step("Pauza", "rest", 4, 150, 180, 160, "in"), step("Práh 3", "work", 8, 285, 300, 288, "in"),
                step("Pauza", "rest", 4, 150, 180, 168, "in"), step("Práh 4", "work", 8, 285, 300, 264, "under"), step("Vyjetí", "cooldown", 6, 135, 180, nil, "missing")]),
            target: "Cíl prahu byl 95–100 %, tedy zhruba 285–300 W při FTP 300 W.")
        let run = PlanCompliance(percent: 140, word: "Výrazně víc",
            rows: [.init(kind: "tss", done: 63, plan: 45, percent: 140), .init(kind: "time", done: 62, plan: 45, percent: 138), .init(kind: "distance", done: 11.4, plan: 8, percent: 143)])
        try render("plan-compliance", glow: Palette.Glow.training) {
            VStack(spacing: 14) {
                PlanComplianceCard(compliance: ride) {}
                PlanComplianceCard(compliance: run, run: true) {}
            }
            .padding(24).padding(.top, 30)
        }
        try render("plan-compliance-sheet", glow: Palette.Glow.training) { PlanComplianceSheet(compliance: ride, title: "Práh 4×8 min") }
        try render("plan-colors-legend", glow: Palette.Glow.training, height: 900) { PlanColorsLegend() }
    }

    func testTrainingPlanScreens() throws {
        // Many screens in one test; on a busy runner it went over the 5-minute default (410 s).
        executionTimeAllowance = 600
        func block(_ minutes: Double, _ low: Double, _ high: Double, repeats: Int = 1) -> String {
            #"{"repeats":\#(repeats),"steps":[{"durationSeconds":\#(minutes * 60),"percentLow":\#(low),"percentHigh":\#(high)}]}"#
        }
        let ss = "[" + [block(12, 50, 60), block(15, 88, 92), block(5, 50, 55), block(15, 88, 92), block(13, 45, 55)].joined(separator: ",") + "]"
        let thr = "[" + [block(12, 50, 60), block(8, 96, 100), block(4, 50, 55), block(8, 96, 100), block(4, 50, 55), block(8, 96, 100), block(12, 45, 55)].joined(separator: ",") + "]"
        let z2 = "[" + [block(10, 50, 60), block(55, 65, 72), block(10, 45, 55)].joined(separator: ",") + "]"
        let phases: [(String, String, Double, [String])] = [
            ("test", "Test FTP", 1, ["Test FTP", "Sweet spot 2×15"]), ("build", "Budování", 1.04, ["Práh 3×8", "Sweet spot 2×20"]),
            ("build", "Budování", 1.07, ["Práh 4×8", "Nad/pod prahem 3×12"]), ("recovery", "Odpočinek", 0.65, ["Tempo 2×15"]),
            ("build", "Budování", 1.04, ["Práh 3×12", "Sweet spot 2×25"]), ("build", "Budování", 1.07, ["Práh 2×20", "Nad/pod prahem 3×9"]),
            ("peak", "Vrchol", 1.1, ["Práh 2×20", "Nad/pod prahem 3×15"]), ("test", "Test FTP", 0.7, ["Test FTP"])]
        let minutes = [290, 305, 315, 190, 305, 315, 325, 205]
        let weeks = phases.enumerated().map { i, p in
            #"{"week":\#(i + 1),"phase":"\#(p.0)","phaseLabel":"\#(p.1)","load":\#(p.2),"keys":[\#(p.3.map { "\"\($0)\"" }.joined(separator: ","))],"longMinutes":null,"race":false}"#
        }.joined(separator: ",")
        let template = #"{"id":"ride-ftp","sport":"ride","name":"Kolo: FTP","goal":"Vyšší FTP za 8 týdnů","description":"","level":"intermediate","weeksCount":8,"days":[3,6],"race":null,"weeks":[\#(weeks)]}"#
        let plansJSON = #"{"templates":[\#(template)],"active":{"id":7,"templateId":"ride-ftp","name":"Kolo: FTP","startDate":"2026-10-20","firstDay":null,"endDate":"2026-12-14","raceDate":null,"raceKm":null,"week":3,"weeksCount":8,"phaseLabel":"Budování","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"weekDays":null,"completion":{"1":97,"2":84},"template":\#(template)},"activeGym":null,"started":null}"#
        let previewWeeks = phases.enumerated().map { i, p in
            #"{"week":\#(i + 1),"phase":"\#(p.0)","phaseLabel":"\#(p.1)","keys":[],"race":false,"sessions":\#(i == 3 || i == 7 ? 3 : 4),"minutes":\#(minutes[i]),"tss":\#(minutes[i] * 86 / 100)}"#
        }.joined(separator: ",")
        let previewJSON = #"{"startDate":"2026-10-20","firstDay":null,"endDate":"2026-12-14","days":[1,3,5,6],"weeks":[\#(previewWeeks)],"totals":{"sessions":30,"minutes":2250,"tss":1935}}"#
        func session(_ date: String, _ name: String, _ kind: String, _ minutes: Int, _ load: Int, _ steps: String, done: Bool) -> String {
            #"{"date":"\#(date)","label":"\#(name)","kind":"\#(kind)","minutes":\#(minutes),"workoutId":"w-\#(date)","done":\#(done),"editable":\#(!done),"edited":false,"workout":{"name":"\#(name)","sport":"ride","environment":"outdoor","duration_minutes":\#(minutes),"target_load":\#(load),"intensity_factor":0.8,"description":null,"steps":\#(steps)}}"#
        }
        let weekJSON = #"{"week":3,"weeksCount":8,"monday":"2026-11-03","phaseLabel":"Budování","weekDays":null,"sessions":["# + [
            session("2026-11-04", "Práh 4×8", "quality", 75, 86, thr, done: true),
            session("2026-11-06", "Z2 1 h 15", "easy", 75, 55, z2, done: false),
            session("2026-11-08", "Nad/pod prahem 3×12", "quality", 90, 98, ss, done: false),
            session("2026-11-09", "Z2 1 h 30", "long", 90, 64, z2, done: false)].joined(separator: ",") + "]}"
        let resultJSON = #"{"id":7,"templateId":"ride-ftp","name":"Kolo: FTP","sport":"ride","startDate":"2026-10-20","endDate":"2026-12-14","ftpStart":248,"ftpEnd":263,"ctlStart":52,"ctlEnd":61,"sessionsDone":28,"sessionsPlanned":30,"minutesDone":2110,"minutesPlanned":2250,"completion":{"1":97,"2":84,"3":100,"4":92,"5":71,"6":88,"7":95,"8":100},"weeks":[\#(weeks)],"next":[{"id":"ride-vo2","name":"Kolo: VO₂max blok","goal":"Vyšší strop aerobního výkonu"}]}"#
        let decoder = JSONDecoder()
        let plans = try decoder.decode(TrainingPlans.self, from: Data(plansJSON.utf8))
        let preview = try decoder.decode(PlanPreview.self, from: Data(previewJSON.utf8))
        let week = try decoder.decode(PlanWeekDetail.self, from: Data(weekJSON.utf8))
        let result = try decoder.decode(PlanResult.self, from: Data(resultJSON.utf8))
        let active = try XCTUnwrap(plans.active)
        let model = AppModel(demo: true)
        try render("plan-card", glow: Palette.Glow.training, height: 260) { ActivePlanSummary(active: active).padding(24) }
        try render("plan-preview", glow: Palette.Glow.training, height: 1150) {
            PlanPreviewContent(template: active.template, preview: preview) {}.padding(.horizontal, 24).environment(model)
        }
        // A plan of Aurin Pro without Pro: the adaptive plan card and "Začít s Aurin Pro" instead of "Začít plán".
        var locked = active.template
        locked.locked = true
        try render("plan-preview-locked", glow: Palette.Glow.training, height: 1250) {
            PlanPreviewContent(template: locked, preview: preview) {}.padding(.horizontal, 24).environment(model)
        }
        try render("plan-preview-failed", glow: Palette.Glow.training, height: 1150) {
            PlanPreviewContent(template: active.template, preview: nil, failed: true, canStart: false) {}.padding(.horizontal, 24).environment(model)
        }
        try render("plan-active", glow: Palette.Glow.training, height: 1500) {
            NavigationStack { ActivePlanContent(active: active, preview: preview, week: week).padding(.horizontal, 24) }.environment(model)
        }
        try render("plan-week", glow: Palette.Glow.training, height: 1000) {
            NavigationStack { PlanWeekContent(week: active.template.weeks[2], sport: "ride", detail: week).padding(.horizontal, 24) }.environment(model)
        }
        try render("plan-week-days", height: 700) { WeekDaysSheet(week: week, usual: 4).environment(model) }
        // Every changed session says why; its detail shows the reason and the session it was.
        let movedJSON = #","change":{"kind":"moved","line":"Přesunuto z út","text":"V úterý zůstal nesplněný, proto je přesunutý sem.","original":{"label":"Nad/pod prahem 3×12","minutes":90,"date":"2026-11-04"}}}"#
        let shorterJSON = #","change":{"kind":"shorter","line":"Kratší: na 60 min je volno","text":"Volný čas toho dne na něj nechává 60 min, proto je kratší než 75 min v plánu.","original":{"label":"Z2 1 h 15","minutes":75,"date":"2026-11-06"}}}"#
        var changedJSON = weekJSON
        if let r = changedJSON.range(of: #""steps":"# + z2 + "}}") { changedJSON.replaceSubrange(r, with: #""steps":"# + z2 + "}" + shorterJSON) }
        if let r = changedJSON.range(of: #""steps":"# + ss + "}}") { changedJSON.replaceSubrange(r, with: #""steps":"# + ss + "}" + movedJSON) }
        let changed = try decoder.decode(PlanWeekDetail.self, from: Data(changedJSON.utf8))
        XCTAssertEqual(changed.sessions.compactMap(\.change).map(\.kind), ["shorter", "moved"])
        try render("plan-week-changed", glow: Palette.Glow.training, height: 1000) {
            NavigationStack { PlanWeekContent(week: active.template.weeks[2], sport: "ride", detail: changed).padding(.horizontal, 24) }.environment(model)
        }
        // The plan follows the trend: a lighter week sooner (with the HRV line) and a level up.
        let lighterJSON = #"{"type":"lighter","title":"Plán upraven","headline":"Tento týden je lehčí","text":"Tvoje HRV bylo 5 dní z posledních 7 pod tvým obvyklým rozmezím a spal jsi v průměru 6 h 10 min. Odpočinkový týden se posouvá z 8. týdne na teď.","options":[{"id":"ok","label":"OK","date":null,"recommended":true}],"days":null,"button":"OK","keep":"Nechat plán","chart":{"values":[58,60,57,59,58,61,57,52,49,47,48,46,null,47],"low":52,"high":64}}"#
        let lighter = try decoder.decode(TodaySnapshot.PlanProposal.self, from: Data(lighterJSON.utf8))
        try render("plan-adapted-lighter", height: 520) { PlanProposalCard(proposal: lighter).padding(24).environment(model) }
        let harder = try decoder.decode(TodaySnapshot.PlanProposal.self, from: Data(#"{"type":"harder","title":"Plán upraven","headline":"Zlepšuješ se rychle","text":"Všechny klíčové tréninky posledních 3 týdnů máš hotové a šly ti lehčeji, než plán čekal. HRV je stabilní. Od příštího týdne jsou klíčové tréninky o úroveň těžší a týden o 5 % delší.","options":[{"id":"ok","label":"OK","date":null,"recommended":true}],"days":null,"button":"OK","keep":"Nechat jak bylo"}"#.utf8))
        try render("plan-adapted-harder", height: 420) { PlanProposalCard(proposal: harder).padding(24).environment(model) }
        let movedChange = try XCTUnwrap(changed.sessions[2].change)
        try render("plan-session-changed", height: 420) { PlanChangeCard(change: movedChange).padding(24) }
        // Free time by weekday, two weeks in turn, this week only and the plan's days.
        let timeJSON = #"{"days":[45,60,0,60,0,180,240],"total":585,"daysB":[0,90,90,0,90,240,120],"totalB":630,"alternate":"2026-10-26","suits":[300,420],"short":false}"#
        let time = try decoder.decode(PlanPreview.Time.self, from: Data(timeJSON.utf8))
        try render("plan-free-time", height: 900) { FreeTimeSheet(time: time, planDays: [1, 3, 5, 6]).environment(model) }
        let weekWithTime = try decoder.decode(PlanWeekDetail.self, from: Data(weekJSON.replacingOccurrences(of: #""weekDays":null,"#, with: #""weekDays":null,"time":{"days":[45,60,0,45,0,120,180],"own":true,"weekB":false},"#).utf8))
        try render("plan-time-this-week", height: 900) { TimeThisWeekSheet(week: weekWithTime, planDays: [1, 3, 5, 6], usual: 4).environment(model) }
        let long = try decoder.decode(PlanPreview.Long.self, from: Data(#"{"day":5,"auto":5,"own":false}"#.utf8))
        try render("plan-days-and-time", height: 700) { DaysAndTimeSheet(sport: "ride", range: 3...6, initial: [1, 3, 5, 6], time: time, long: long).environment(model) }
        try render("plan-long-day", height: 600) { NavigationStack { LongDayPicker(sport: "run", days: [1, 3, 5, 6], time: time, auto: 5, selection: .constant(6)) } }
        try render("plan-time-short", height: 120) { PlanTimeNote(text: L10n.tr("Na tento plán je času málo. Klíčové jízdy zůstanou, lehké se zkrátí a odhad cíle bude opatrnější.")).padding(16) }
        // The "Úpravy" tiles must fit: an iPhone SE in both languages, and the largest text (one tile a row).
        let language = L10n.language
        defer { L10n.setLanguage(language) }
        for name in ["cs", "en"] {
            L10n.setLanguage(name)
            try render("plan-active-se-\(name)", glow: Palette.Glow.training, height: 1500, width: 320) {
                NavigationStack { ActivePlanContent(active: active, preview: preview, week: weekWithTime).padding(.horizontal, 16) }.environment(model).environment(\.locale, L10n.locale)
            }
            try render("plan-active-xxxl-\(name)", glow: Palette.Glow.training, height: 2600, width: 320, typeSize: .accessibility3) {
                NavigationStack { ActivePlanContent(active: active, preview: preview, week: weekWithTime).padding(.horizontal, 16) }.environment(model).environment(\.locale, L10n.locale)
            }
        }
        try render("plan-choose", height: 900) { TrainingPlansSheet(plans: plans).environment(model) }
        try render("plan-move", height: 340) { MoveSessionSheet(session: week.sessions[2], detail: week) { _ in } }
        try render("plan-result", glow: Palette.Glow.today, height: 1150) {
            NavigationStack { PlanResultContent(result: result, plans: plans).padding(.horizontal, 24) }.environment(model)
        }

        // A cycling race: the countdown on Training and the race's power and time.
        let gfWeeks = ["base", "base", "build", "recovery", "build", "build", "build", "recovery", "peak", "peak", "taper", "race"].enumerated().map { i, p in
            #"{"week":\#(i + 1),"phase":"\#(p)","phaseLabel":"\#(p)","load":1,"keys":["Sweet spot 3×15"],"longMinutes":null,"race":\#(p == "race")}"#
        }.joined(separator: ",")
        let gf = #"{"id":"ride-granfondo","sport":"ride","name":"Gran fondo","goal":"Dlouhý závod 100–200 km","description":"","level":"intermediate","weeksCount":12,"days":[3,6],"race":{"km":160,"options":[100,160,200],"kind":"granfondo"},"weeks":[\#(gfWeeks)]}"#
        let raceDay = ISODay.shift(APIClient.localToday(), 9)
        let ridePlan = #"{"templates":[\#(gf)],"active":{"id":8,"templateId":"ride-granfondo","name":"Gran fondo","startDate":"2026-10-19","raceDate":"\#(raceDay)","raceKm":160,"week":11,"weeksCount":12,"phaseLabel":"Ladění","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"completion":{"1":100,"2":92,"3":88,"4":100,"5":76,"6":95,"7":90,"8":100,"9":84,"10":97},"race":{"km":160,"kind":"granfondo","minutes":298,"low":163,"high":188,"share":70,"estimated":false},"template":\#(gf)},"activeGym":null,"started":null}"#
        let ride = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(ridePlan.utf8)).active)
        try render("plan-race-card", glow: Palette.Glow.training, height: 330) { ActivePlanSummary(active: ride).padding(24) }
        try render("plan-race-ride", glow: Palette.Glow.training, height: 700) {
            NavigationStack { ActivePlanContent(active: ride, preview: nil, week: nil).padding(.horizontal, 24) }.environment(model)
        }
        // A running race with a goal time: the goal, the estimate and the wheels to change it.
        let half = #"{"id":"run-half","sport":"run","name":"Půlmaraton","goal":"Půlmaraton v cílovém čase","description":"","level":"intermediate","weeksCount":10,"days":[4,5],"race":{"km":21.1,"options":null},"weeks":[\#(weeks)]}"#
        let runPlan = #"{"templates":[\#(half)],"active":{"id":9,"templateId":"run-half","name":"Půlmaraton","startDate":"2026-10-19","raceDate":"2027-04-04","raceKm":21.1,"week":6,"weeksCount":10,"phaseLabel":"Budování","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"target":6120,"race":{"km":21.1,"estimate":6190,"estimateStart":6270,"target":6120,"goalPace":290,"verdict":"bold"},"template":\#(half)},"activeGym":null,"started":null}"#
        let run = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(runPlan.utf8)).active)
        try render("plan-race-run", glow: Palette.Glow.training, height: 700) {
            NavigationStack { ActivePlanContent(active: run, preview: nil, week: nil, editGoal: {}).padding(.horizontal, 24) }.environment(model)
        }
        // Checked every Monday: on track with the paces, and behind with a realistic goal.
        let checkedOn = #""race":{"km":21.1,"estimate":6400,"estimateStart":6550,"target":6300,"goalPace":299,"verdict":"real","history":[{"week":1,"seconds":6550},{"week":3,"seconds":6500},{"week":5,"seconds":6430}],"projected":6250,"status":"on_track","badge":"Podle plánu","note":"Zbývá stáhnout 1:40 za 6 týdnů, tempem, jakým se zlepšuješ. Z tvého prahového tempa, kontrola každé pondělí.","weeksLeft":6,"checked":"2026-11-23","paces":{"race":299,"threshold":289,"thresholdBefore":292,"easy":[355,375]}}"#
        let onTrack = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(runPlan.replacingOccurrences(of: #""race":{"km":21.1,"estimate":6190,"estimateStart":6270,"target":6120,"goalPace":290,"verdict":"bold"}"#, with: checkedOn).utf8)).active)
        XCTAssertEqual(onTrack.race?.status, "on_track")
        try render("plan-race-goal-on-track", glow: Palette.Glow.training, height: 1000) {
            NavigationStack { ActivePlanContent(active: onTrack, preview: nil, week: nil, editGoal: {}).padding(.horizontal, 24) }.environment(model)
        }
        let checkedOff = #""race":{"km":21.1,"estimate":6430,"estimateStart":6500,"target":6000,"goalPace":284,"verdict":"hard","history":[{"week":1,"seconds":6500},{"week":4,"seconds":6460}],"projected":6390,"status":"behind","behind":390,"realistic":6420,"badge":"o 7 min pomaleji než cíl","note":"Zbývají 4 týdny. Držet 4:44 /km by znamenalo běhat každý trénink moc tvrdě. Cíl 1:47:00 sedí na tvou formu a pořád tě potáhne.","weeksLeft":4,"paces":{"race":284,"threshold":290}}"#
        let behind = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(runPlan.replacingOccurrences(of: #""race":{"km":21.1,"estimate":6190,"estimateStart":6270,"target":6120,"goalPace":290,"verdict":"bold"}"#, with: checkedOff).utf8)).active)
        XCTAssertEqual(behind.race?.realistic, 6420)
        try render("plan-race-goal-behind", glow: Palette.Glow.training, height: 1000) {
            NavigationStack { ActivePlanContent(active: behind, preview: nil, week: nil, editGoal: {}).padding(.horizontal, 24) }.environment(model)
        }
        try render("plan-goal-time", height: 620) { GoalTimeSheet(km: 21.1, estimate: 6270, weeks: 10, initial: 6120) { _ in } }
        // Multisport in English, as the post on X shows it (the server's English
        // templates, src/training-plans.js): a sprint duathlon (its race's sports, run,
        // ride, run on race day, the same race as the watch's -race) and a plan without
        // a race with picked sports, each sheet with its overview instead of the spinner.
        L10n.setLanguage("en")
        typealias PlanWeek = (phase: String, label: String, load: Double, keys: [String], sessions: Int, minutes: Int, tss: Int)
        func planWeekJSON(_ list: [PlanWeek]) -> String {
            list.enumerated().map { i, w in
                #"{"week":\#(i + 1),"phase":"\#(w.phase)","phaseLabel":"\#(w.label)","load":\#(w.load),"keys":[\#(w.keys.map { "\"\($0)\"" }.joined(separator: ","))],"longMinutes":null,"race":\#(w.phase == "race")}"#
            }.joined(separator: ",")
        }
        func previewWeekJSON(_ list: [PlanWeek]) -> String {
            list.enumerated().map { i, w in
                #"{"week":\#(i + 1),"phase":"\#(w.phase)","phaseLabel":"\#(w.label)","keys":[\#(w.keys.map { "\"\($0)\"" }.joined(separator: ","))],"race":\#(w.phase == "race"),"sessions":\#(w.sessions),"minutes":\#(w.minutes),"tss":\#(w.tss)}"#
            }.joined(separator: ",")
        }
        let duWeekList: [PlanWeek] = [
            ("base", "Base", 1, ["Tempo 2×10", "Fartlek pyramid 1-2-3-2-1"], 5, 365, 315),
            ("base", "Base", 1.03, ["Tempo 2×15", "Hills 6×90 s"], 5, 375, 324),
            ("base", "Base", 1.06, ["Tempo 2×15", "Fartlek pyramid 1-2-3-4-3-2-1"], 5, 390, 337),
            ("recovery", "Recovery", 0.7, [], 5, 260, 225),
            ("build", "Build", 1.04, ["Sweet Spot 3×15", "Threshold intervals 3×10 min"], 5, 365, 315),
            ("peak", "Peak", 1.08, ["Threshold 2×20", "Sub-threshold 4×8 min"], 5, 385, 333),
            ("peak", "Peak", 1.08, ["Threshold 2×20", "Sub-threshold 4×8 min"], 5, 390, 337),
            ("recovery", "Recovery", 0.7, [], 5, 255, 220),
            ("taper", "Taper", 0.72, ["Threshold 3×10", "Threshold intervals 3×8 min"], 5, 250, 216),
            ("race", "Race", 0.5, [], 5, 165, 143)]
        let du = #"{"id":"du-sprint","sport":"triathlon","name":"Sprint duathlon","goal":"5 km run, 20 km ride, 2.5 km run","description":"","level":"beginner","weeksCount":10,"days":[4,6],"race":{"km":27.5,"options":null,"kind":"du-sprint","legList":[{"sport":"run","km":5},{"sport":"ride","km":20},{"sport":"run","km":2.5}]},"perSport":{"ride":2,"run":3},"sports":["ride","run"],"weeks":[\#(planWeekJSON(duWeekList))]}"#
        let duPlan = #"{"templates":[\#(du)],"active":{"id":11,"templateId":"du-sprint","name":"Sprint duathlon","startDate":"2026-10-05","raceDate":"2026-12-13","raceKm":27.5,"week":5,"weeksCount":10,"phaseLabel":"Build","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"sports":["ride","run"],"perSport":{"ride":2,"run":3},"completion":{"1":100,"2":94,"3":88,"4":100},"race":{"km":27.5,"kind":"du-sprint","minutes":80,"legList":[{"sport":"run","km":5,"minutes":22},{"sport":"ride","km":20,"minutes":36},{"sport":"run","km":2.5,"minutes":12}]},"template":\#(du)},"activeGym":null,"started":null}"#
        let duathlon = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(duPlan.utf8)).active)
        try render("plan-race-duathlon", glow: Palette.Glow.training, height: 700) {
            NavigationStack { ActivePlanContent(active: duathlon, preview: nil, week: nil).padding(.horizontal, 24) }.environment(model).environment(\.locale, L10n.locale)
        }
        let duPreview = try decoder.decode(PlanPreview.self, from: Data(#"{"startDate":"2026-11-09","firstDay":null,"endDate":"2027-01-17","days":[1,2,4,5,6],"weeks":[\#(previewWeekJSON(duWeekList))],"totals":{"sessions":50,"minutes":3200,"tss":2765}}"#.utf8))
        try render("plan-start-duathlon", height: 1500) { StartPlanSheet(template: duathlon.template, initial: duPreview).environment(model).environment(\.locale, L10n.locale) }
        let multiWeekList: [PlanWeek] = [
            ("base", "Base", 1, ["Tempo 2×10", "Fartlek pyramid 1-2-3-2-1"], 6, 365, 315),
            ("base", "Base", 1.03, ["Tempo 2×10", "Hills 6×90 s"], 6, 375, 324),
            ("base", "Base", 1.06, ["Tempo 2×15", "Fartlek pyramid 1-2-3-2-1"], 6, 390, 337),
            ("recovery", "Recovery", 0.7, [], 6, 260, 225),
            ("base", "Base", 1, ["Tempo 2×15", "Fartlek pyramid 1-2-3-4-3-2-1"], 6, 355, 307),
            ("build", "Build", 1.06, ["Threshold 2×15", "Tempo run 25 min"], 6, 375, 324),
            ("build", "Build", 1.08, ["Sweet Spot 3×15", "Threshold intervals 4×8 min"], 6, 385, 333),
            ("recovery", "Recovery", 0.7, [], 6, 255, 220),
            ("build", "Build", 1.04, ["Sweet Spot 3×15", "Threshold intervals 3×10 min"], 6, 360, 311),
            ("peak", "Peak", 1.08, ["Threshold 2×20", "Sub-threshold 4×8 min"], 6, 375, 324),
            ("peak", "Peak", 1.08, ["Threshold 2×20", "Sub-threshold 4×8 min"], 6, 380, 328),
            ("recovery", "Recovery", 0.7, [], 6, 250, 216)]
        let multi = try decoder.decode(TrainingPlans.Template.self, from: Data(#"{"id":"multi-base","sport":"triathlon","name":"Multisport","goal":"Fitness in two or three sports","description":"","level":"intermediate","weeksCount":12,"days":[4,7],"race":null,"perSport":{"ride":2,"run":2,"swim":2},"sports":["ride","run","swim"],"choose":true,"weeks":[\#(planWeekJSON(multiWeekList))]}"#.utf8))
        let multiPreview = try decoder.decode(PlanPreview.self, from: Data(#"{"startDate":"2026-11-09","firstDay":null,"endDate":"2027-01-31","days":[1,2,4,5,6],"sports":["ride","run"],"weeks":[\#(previewWeekJSON(multiWeekList))],"totals":{"sessions":72,"minutes":4125,"tss":3564}}"#.utf8))
        try render("plan-start-multisport", height: 1700) { StartPlanSheet(template: multi, initial: multiPreview).environment(model).environment(\.locale, L10n.locale) }
        try render("plan-sports", height: 420) { PlanSportsSheet(initial: ["ride", "swim"]).environment(model) }
        // A gym plan with its strength tests, and its result with the lifts before and after.
        let testKeys = "\"Dřep, bench, mrtvý tah: odhad maxima\"", workKeys = "\"5 × 5\",\"RPE 8\""
        let strengthWeeks = (1...12).map { (i: Int) -> String in
            let test = i == 1 || i == 12
            let phase = test ? "test" : i == 4 || i == 8 ? "recovery" : "build", label = test ? "Test síly" : "Síla", keys = test ? testKeys : workKeys
            return #"{"week":\#(i),"phase":"\#(phase)","phaseLabel":"\#(label)","load":1,"keys":[\#(keys)],"longMinutes":null,"race":false}"#
        }.joined(separator: ",")
        let strength = try decoder.decode(TrainingPlans.Template.self, from: Data(#"{"id":"gym-strength","sport":"gym","name":"Síla","goal":"Těžší dřep, bench a mrtvý tah","description":"12 týdnů, obvykle tři tréninky týdně.","level":"intermediate","weeksCount":12,"days":[3,4],"race":null,"tests":true,"weeks":[\#(strengthWeeks)]}"#.utf8))
        try render("plan-gym-strength", height: 1500) {
            NavigationStack { PlanDetailView(template: strength, active: nil, days: [0, 2, 4]) }.environment(model)
        }
        // Gym five times a week: push, pull and legs, each day's time up to 90 minutes.
        let gymPreviewJSON = #"{"startDate":"2026-11-02","endDate":"2027-01-24","days":[0,1,2,3,4],"weeks":[],"totals":{"sessions":0,"minutes":0,"tss":0},"added":[1,3],"gym":{"perWeek":5,"usual":3,"range":[2,7],"split":"Tlaky / tahy / nohy","days":[{"day":0,"part":"push","label":"tlaky","minutes":60},{"day":1,"part":"pull","label":"tahy","minutes":45},{"day":2,"part":"legs","label":"nohy","minutes":90},{"day":3,"part":"push","label":"tlaky","minutes":60},{"day":4,"part":"pull","label":"tahy","minutes":75}]}}"#
        let gymPreview = try decoder.decode(PlanPreview.self, from: Data(gymPreviewJSON.utf8))
        try render("plan-gym-five", height: 2000) {
            NavigationStack { PlanDetailView(template: strength, active: nil, days: [0, 1, 2, 3, 4], gymPreview: gymPreview) }.environment(model)
        }
        let gymResultJSON = #"{"id":10,"templateId":"gym-strength","name":"Síla","sport":"gym","startDate":"2026-10-19","endDate":"2027-01-10","ftpStart":null,"ftpEnd":null,"ctlStart":null,"ctlEnd":null,"sessionsDone":33,"sessionsPlanned":34,"minutesDone":0,"minutesPlanned":null,"completion":{"1":100,"2":100,"3":67,"4":100,"5":100,"6":100,"7":100,"8":100,"9":67,"10":100,"11":100,"12":100},"weeks":[\#(strengthWeeks)],"next":[],"lifts":[{"exercise":"Barbell Back Squat","before":136,"after":148},{"exercise":"Barbell Bench Press","before":104,"after":110},{"exercise":"Barbell Deadlift","before":158,"after":171}]}"#
        let gymResult = try decoder.decode(PlanResult.self, from: Data(gymResultJSON.utf8))
        try render("plan-result-gym", glow: Palette.Glow.today, height: 1100) {
            NavigationStack { PlanResultContent(result: gymResult).padding(.horizontal, 24) }.environment(model)
        }
        // An open-water race: one swim leg, the time estimated from CSS.
        let ow = #"{"id":"swim-open-water","sport":"swim","name":"Závod ve volné vodě","goal":"Závod 1,5 až 5 km ve volné vodě","description":"","level":"intermediate","weeksCount":12,"days":[3,4],"race":{"km":3.8,"options":[1.5,3.8,5],"swim":true},"weeks":[\#(weeks)]}"#
        let owPlan = #"{"templates":[\#(ow)],"active":{"id":12,"templateId":"swim-open-water","name":"Závod ve volné vodě","startDate":"2026-10-19","raceDate":"2027-01-10","raceKm":3.8,"week":6,"weeksCount":12,"phaseLabel":"Budování","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"race":{"km":3.8,"kind":"swim","minutes":76,"estimated":false,"legList":[{"sport":"swim","meters":3800,"minutes":76}]},"template":\#(ow)},"activeGym":null,"started":null}"#
        let openWater = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(owPlan.utf8)).active)
        try render("plan-race-open-water", glow: Palette.Glow.training, height: 700) {
            NavigationStack { ActivePlanContent(active: openWater, preview: nil, week: nil).padding(.horizontal, 24) }.environment(model)
        }
        // Faster swimming: the result with CSS before and after.
        let swimResultJSON = #"{"id":13,"templateId":"swim-css","name":"Rychlejší plavání","sport":"swim","startDate":"2026-10-19","endDate":"2026-12-27","ftpStart":null,"ftpEnd":null,"cssStart":112,"cssEnd":105,"ctlStart":31,"ctlEnd":38,"sessionsDone":28,"sessionsPlanned":30,"minutesDone":1290,"minutesPlanned":1350,"completion":{"1":100,"2":100,"3":67,"4":100,"5":100,"6":100,"7":100,"8":100},"weeks":[\#(weeks)],"next":[]}"#
        let swimResult = try decoder.decode(PlanResult.self, from: Data(swimResultJSON.utf8))
        try render("plan-result-swim", glow: Palette.Glow.today, height: 1150) {
            NavigationStack { PlanResultContent(result: swimResult).padding(.horizontal, 24) }.environment(model)
        }
    }

    /// App Store pages per sport (Ride, Run, Swim, Gym): whole screens in English at the
    /// 6.9-inch width (440 pt), from the same views and sample data as the tests above.
    /// Pictures only, files appstore-<sport>-<screen>.
    func testAppStoreSportScreens() throws {
        executionTimeAllowance = 600
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let model = AppModel(demo: true)
        let decoder = JSONDecoder()
        let width: CGFloat = 440, height: CGFloat = 956
        func page<V: View>(_ name: String, _ glow: Color, @ViewBuilder _ content: () -> V) throws {
            try render("appstore-\(name)", glow: glow, height: height, width: width, window: true, scale: 3) {
                ScrollView { content().padding(.top, 64).padding(.bottom, 40) }.scrollIndicators(.hidden)
                    .environment(model).environment(\.locale, L10n.locale)
            }
        }
        // Coach workout cards: real catalog workouts as the server sends them (athleteSteps, FTP, threshold pace 4:49, CSS 1:45).
        let rideCards = [
            #"{"type":"workout","date":"2026-10-13","sport":"ride","minutes":90,"kind":"sweet_spot","draftId":501,"reason":"","preview":{"workout":{"id":"pfd-ss-3x12-90","name":"Sweet Spot 3×12","primary_system":"sweet_spot","duration_minutes":90,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":900,"percentLow":58,"percentHigh":58,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"progressive","zone":null,"intensity":"warmup"}]},{"repeats":3,"note":null,"steps":[{"durationSeconds":720,"percentLow":91,"percentHigh":91,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"88-95","note":null,"zone":null,"intensity":"interval"},{"durationSeconds":300,"percentLow":55,"percentHigh":55,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":840,"percentLow":65,"percentHigh":65,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"85-95","note":"aerobic finish","zone":null,"intensity":"active"}]},{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":50,"percentHigh":50,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-16","sport":"ride","minutes":90,"kind":"endurance","draftId":502,"reason":"","preview":{"workout":{"id":"pfd-z2-90","name":"Endurance","primary_system":"endurance","duration_minutes":90,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":50,"percentHigh":60,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"warm-up","zone":null,"intensity":"warmup"}]},{"repeats":1,"steps":[{"durationSeconds":4200,"percentLow":64,"percentHigh":74,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"85-95","note":null,"zone":null,"intensity":"active"}]},{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":45,"percentHigh":55,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-18","sport":"ride","minutes":75,"kind":"vo2max","draftId":507,"reason":"","preview":{"workout":{"id":"pfd-vo2-5x4x112-75","name":"VO₂ 5×4","primary_system":"vo2max","duration_minutes":75,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":720,"percentLow":58,"percentHigh":58,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"progressive","zone":null,"intensity":"warmup"}]},{"repeats":3,"note":null,"steps":[{"durationSeconds":30,"percentLow":110,"percentHigh":110,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"100","note":null,"zone":null,"intensity":"interval"},{"durationSeconds":90,"percentLow":55,"percentHigh":55,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":null,"zone":null,"intensity":"recovery"}]},{"repeats":5,"note":null,"steps":[{"durationSeconds":240,"percentLow":112,"percentHigh":112,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"95-105","note":null,"zone":null,"intensity":"interval"},{"durationSeconds":240,"percentLow":50,"percentHigh":50,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":420,"percentLow":65,"percentHigh":65,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"85-95","note":"aerobic finish","zone":null,"intensity":"active"}]},{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":50,"percentHigh":50,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-19","sport":"ride","minutes":45,"kind":"recovery","draftId":508,"reason":"","preview":{"workout":{"id":"pfd-recovery-45","name":"Recovery","primary_system":"recovery","duration_minutes":45,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":300,"percentLow":48,"percentHigh":48,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"warmup"}]},{"repeats":1,"steps":[{"durationSeconds":2100,"percentLow":52,"percentHigh":52,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"85-95","note":null,"zone":null,"intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":300,"percentLow":48,"percentHigh":48,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":"90","note":"easy","zone":null,"intensity":"cooldown"}]}]}}}"#
        ]
        let runCards = [
            #"{"type":"workout","date":"2026-10-14","sport":"run","minutes":60,"kind":"tempo","draftId":503,"reason":"","preview":{"workout":{"id":"run-tempo-2x15-60","name":"Tempo run 2×15","primary_system":"tempo","duration_minutes":60,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":720,"percentLow":74,"percentHigh":82,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"warm-up jog","zone":null,"paceSlow":"6:31","paceFast":"5:52","intensity":"warmup"}]},{"repeats":2,"note":null,"steps":[{"durationSeconds":900,"percentLow":89,"percentHigh":95,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":null,"zone":null,"paceSlow":"5:25","paceFast":"5:04","intensity":"interval"},{"durationSeconds":180,"percentLow":68,"percentHigh":76,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"jog","zone":null,"paceSlow":"7:05","paceFast":"6:20","intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":240,"percentLow":78,"percentHigh":86,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"easy jog","zone":null,"paceSlow":"6:11","paceFast":"5:36","intensity":"active"}]},{"repeats":1,"steps":[{"durationSeconds":480,"percentLow":72,"percentHigh":80,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"cool-down jog","zone":null,"paceSlow":"6:41","paceFast":"6:01","intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-17","sport":"run","minutes":105,"kind":"endurance","draftId":504,"reason":"","preview":{"workout":{"id":"run-long-105","name":"Long run","primary_system":"endurance","duration_minutes":105,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":600,"percentLow":74,"percentHigh":82,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"warm-up jog","zone":null,"paceSlow":"6:31","paceFast":"5:52","intensity":"warmup"}]},{"repeats":1,"steps":[{"durationSeconds":5700,"percentLow":75,"percentHigh":83,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"easy, steady","zone":null,"paceSlow":"6:25","paceFast":"5:48","intensity":"active"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-18","sport":"run","minutes":66,"kind":"vo2max","draftId":509,"reason":"","preview":{"workout":{"id":"run-public-yasso-6x800","name":"Yasso 800s, 6×800 m","primary_system":"vo2max","duration_minutes":66,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":720,"percentLow":74,"percentHigh":82,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"warm-up jog","zone":null,"paceSlow":"6:31","paceFast":"5:52","intensity":"warmup"}]},{"repeats":4,"note":null,"steps":[{"durationSeconds":20,"percentLow":113,"percentHigh":117,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"stride – quick and relaxed","zone":null,"paceSlow":"4:16","paceFast":"4:07","intensity":"interval"},{"durationSeconds":40,"percentLow":61,"percentHigh":69,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"easy / walk","zone":null,"paceSlow":"7:54","paceFast":"6:59","intensity":"recovery"}]},{"repeats":6,"note":null,"steps":[{"durationSeconds":210,"percentLow":105,"percentHigh":109,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":null,"zone":null,"paceSlow":"4:35","paceFast":"4:25","intensity":"interval"},{"durationSeconds":210,"percentLow":64,"percentHigh":72,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"jog","zone":null,"paceSlow":"7:32","paceFast":"6:41","intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":480,"percentLow":72,"percentHigh":80,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"cool-down jog","zone":null,"paceSlow":"6:41","paceFast":"6:01","intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-19","sport":"run","minutes":40,"kind":"endurance","draftId":510,"reason":"","preview":{"workout":{"id":"run-easy-40","name":"Easy run","primary_system":"endurance","duration_minutes":40,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":300,"percentLow":74,"percentHigh":82,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"warm-up jog","zone":null,"paceSlow":"6:31","paceFast":"5:52","intensity":"warmup"}]},{"repeats":1,"steps":[{"durationSeconds":2100,"percentLow":75,"percentHigh":83,"wattsLow":null,"wattsHigh":null,"free":false,"ramp":false,"cadence":null,"note":"easy, conversational pace","zone":null,"paceSlow":"6:25","paceFast":"5:48","intensity":"active"}]}]}}}"#
        ]
        let swimCards = [
            #"{"type":"workout","date":"2026-10-15","sport":"swim","minutes":29,"kind":"threshold","draftId":505,"reason":"","preview":{"workout":{"id":"swim-css-8x100","name":"Threshold 8×100 m","primary_system":"threshold","duration_minutes":29,"distance_meters":1400,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":244,"meters":200,"percentLow":84,"percentHigh":88,"paceSlow":"2:05","paceFast":"1:59","note":"warm-up, easy","intensity":"warmup"}]},{"repeats":1,"note":null,"steps":[{"durationSeconds":60,"meters":50,"percentLow":null,"percentHigh":null,"paceSlow":null,"paceFast":null,"drill":true,"note":"single arm","intensity":"recovery"},{"durationSeconds":20,"rest":true,"note":null,"intensity":"rest"},{"durationSeconds":60,"meters":50,"percentLow":null,"percentHigh":null,"paceSlow":null,"paceFast":null,"drill":true,"note":"6-1-6","intensity":"recovery"},{"durationSeconds":20,"rest":true,"note":null,"intensity":"rest"}]},{"repeats":8,"note":null,"steps":[{"durationSeconds":105,"meters":100,"percentLow":98,"percentHigh":102,"paceSlow":"1:47","paceFast":"1:43","note":"threshold pace (CSS)","intensity":"interval"},{"durationSeconds":15,"rest":true,"note":null,"intensity":"rest"}]},{"repeats":1,"steps":[{"durationSeconds":244,"meters":200,"percentLow":84,"percentHigh":88,"paceSlow":"2:05","paceFast":"1:59","note":"easy, pull buoy (not with a sore shoulder)","intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":125,"meters":100,"percentLow":82,"percentHigh":86,"paceSlow":"2:08","paceFast":"2:02","note":"cool-down","intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-18","sport":"swim","minutes":38,"kind":"endurance","draftId":506,"reason":"","preview":{"workout":{"id":"swim-open-water-2000","name":"Open water ≈ 2000 m","primary_system":"endurance","duration_minutes":38,"distance_meters":2000,"environment":"outdoor","steps":[{"repeats":1,"steps":[{"durationSeconds":244,"meters":200,"percentLow":84,"percentHigh":88,"paceSlow":"2:05","paceFast":"1:59","note":"warm-up, get used to the water","intensity":"warmup"}]},{"repeats":6,"note":null,"steps":[{"durationSeconds":55,"meters":50,"percentLow":94,"percentHigh":98,"paceSlow":"1:52","paceFast":"1:47","note":"look ahead every 6 strokes","intensity":"interval"},{"durationSeconds":60,"meters":50,"percentLow":86,"percentHigh":90,"paceSlow":"2:02","paceFast":"1:57","note":"easy","intensity":"recovery"}]},{"repeats":1,"steps":[{"durationSeconds":1216,"meters":1100,"percentLow":93,"percentHigh":97,"paceSlow":"1:53","paceFast":"1:48","note":"steady at race effort","intensity":"active"}]},{"repeats":1,"steps":[{"durationSeconds":125,"meters":100,"percentLow":82,"percentHigh":86,"paceSlow":"2:08","paceFast":"2:02","note":"cool-down","intensity":"cooldown"}]}]}}}"#,
            #"{"type":"workout","date":"2026-10-19","sport":"swim","minutes":33,"kind":"endurance","draftId":511,"reason":"","preview":{"workout":{"id":"swim-endurance-4x300","name":"Endurance 4×300 m","primary_system":"endurance","duration_minutes":33,"distance_meters":1600,"environment":"indoor","steps":[{"repeats":1,"steps":[{"durationSeconds":244,"meters":200,"percentLow":84,"percentHigh":88,"paceSlow":"2:05","paceFast":"1:59","note":"warm-up, easy","intensity":"warmup"}]},{"repeats":1,"note":null,"steps":[{"durationSeconds":60,"meters":50,"percentLow":null,"percentHigh":null,"paceSlow":null,"paceFast":null,"drill":true,"note":"catch-up: one hand waits for the other","intensity":"recovery"},{"durationSeconds":20,"rest":true,"note":null,"intensity":"rest"},{"durationSeconds":60,"meters":50,"percentLow":null,"percentHigh":null,"paceSlow":null,"paceFast":null,"drill":true,"note":"fingertip drag","intensity":"recovery"},{"durationSeconds":20,"rest":true,"note":null,"intensity":"rest"}]},{"repeats":4,"note":null,"steps":[{"durationSeconds":339,"meters":300,"percentLow":91,"percentHigh":95,"paceSlow":"1:55","paceFast":"1:51","note":"steady, even pace","intensity":"active"},{"durationSeconds":30,"rest":true,"note":null,"intensity":"rest"}]},{"repeats":1,"steps":[{"durationSeconds":125,"meters":100,"percentLow":82,"percentHigh":86,"paceSlow":"2:08","paceFast":"2:02","note":"cool-down","intensity":"cooldown"}]}]}}}"#
        ]
        func actions(_ list: [String]) throws -> [CoachAction] {
            try decoder.decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"","chatId":1,"actions":[\#(list.joined(separator: ","))]}"#.utf8)).actions ?? []
        }
        for (sport, list) in [("ride", rideCards), ("run", runCards), ("swim", swimCards)] {
            let cards = try actions(list)
            try page("\(sport)-coach", Palette.Glow.training) {
                VStack(spacing: 14) { ForEach(cards) { ActionCard(action: $0, result: nil, decide: { _ in }) } }.padding(.horizontal, 24)
            }
        }
        // Plans with a race: a 160 km gran fondo, a half marathon on track, open water 3.8 km.
        let phases = ["base", "base", "build", "recovery", "build", "build", "build", "recovery", "peak", "peak", "taper", "race"]
        let labels = ["base": "Base", "build": "Build", "recovery": "Recovery", "peak": "Peak", "taper": "Taper", "race": "Race"]
        func weeks(_ key: String) -> String {
            phases.enumerated().map { i, p in #"{"week":\#(i + 1),"phase":"\#(p)","phaseLabel":"\#(labels[p] ?? p)","load":1,"keys":["\#(key)"],"longMinutes":null,"race":\#(p == "race")}"# }.joined(separator: ",")
        }
        let completion = #"{"1":100,"2":92,"3":88,"4":100,"5":76,"6":95,"7":90,"8":100,"9":84,"10":97}"#
        let gf = #"{"id":"ride-granfondo","sport":"ride","name":"Gran fondo","goal":"Long race 100–200 km","description":"","level":"intermediate","weeksCount":12,"days":[3,6],"race":{"km":160,"options":[100,160,200],"kind":"granfondo"},"weeks":[\#(weeks("Sweet spot 3×15"))]}"#
        let ridePlan = #"{"templates":[\#(gf)],"active":{"id":8,"templateId":"ride-granfondo","name":"Gran fondo","startDate":"2026-10-19","raceDate":"\#(ISODay.shift(APIClient.localToday(), 23))","raceKm":160,"week":9,"weeksCount":12,"phaseLabel":"Peak","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"completion":\#(completion),"race":{"km":160,"kind":"granfondo","minutes":298,"low":163,"high":188,"share":70,"estimated":false},"template":\#(gf)},"activeGym":null,"started":null}"#
        let half = #"{"id":"run-half","sport":"run","name":"Half marathon","goal":"Half marathon at your goal time","description":"","level":"intermediate","weeksCount":12,"days":[4,5],"race":{"km":21.1,"options":null},"weeks":[\#(weeks("Tempo run 2×15"))]}"#
        let runRace = #"{"km":21.1,"estimate":6352,"estimateStart":6594,"target":6300,"goalPace":299,"verdict":"real","history":[{"week":1,"seconds":6594},{"week":3,"seconds":6484},{"week":5,"seconds":6396},{"week":6,"seconds":6352}],"projected":6110,"status":"on_track","badge":"On track","note":"0:52 to gain in 6 weeks, at the pace you are improving. From your threshold pace, checked every Monday.","weeksLeft":6,"checked":"2026-11-23","paces":{"race":299,"threshold":289,"thresholdBefore":292,"easy":[355,375]}}"#
        let runPlan = #"{"templates":[\#(half)],"active":{"id":9,"templateId":"run-half","name":"Half marathon","startDate":"2026-10-19","raceDate":"2027-01-17","raceKm":21.1,"week":6,"weeksCount":12,"phaseLabel":"Build","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"completion":\#(completion),"target":6300,"race":\#(runRace),"template":\#(half)},"activeGym":null,"started":null}"#
        let ow = #"{"id":"swim-open-water","sport":"swim","name":"Open water race","goal":"A 1.5 to 5 km open water race","description":"","level":"intermediate","weeksCount":12,"days":[3,4],"race":{"km":3.8,"options":[1.5,3.8,5],"swim":true},"weeks":[\#(weeks("CSS 8×100 m"))]}"#
        let swimPlan = #"{"templates":[\#(ow)],"active":{"id":12,"templateId":"swim-open-water","name":"Open water race","startDate":"2026-10-19","raceDate":"2027-01-10","raceKm":3.8,"week":6,"weeksCount":12,"phaseLabel":"Build","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"completion":\#(completion),"race":{"km":3.8,"kind":"swim","minutes":76,"estimated":false,"legList":[{"sport":"swim","meters":3800,"minutes":76}]},"template":\#(ow)},"activeGym":null,"started":null}"#
        for (sport, json) in [("ride", ridePlan), ("run", runPlan), ("swim", swimPlan)] {
            let active = try XCTUnwrap(try decoder.decode(TrainingPlans.self, from: Data(json.utf8)).active)
            try render("appstore-\(sport)-plan", glow: Palette.Glow.training, height: height, width: width, window: true, scale: 3) {
                NavigationStack { ScrollView { ActivePlanContent(active: active, preview: nil, week: nil, editGoal: sport == "run" ? ({ } as (() -> Void)) : nil).padding(.horizontal, 24).padding(.top, 40) }.scrollIndicators(.hidden) }
                    .environment(model).environment(\.locale, L10n.locale)
            }
        }
        // Faster swimming done: CSS before and after.
        let swimResultJSON = #"{"id":13,"templateId":"swim-css","name":"Faster swimming","sport":"swim","startDate":"2026-06-08","endDate":"2026-08-30","ftpStart":null,"ftpEnd":null,"cssStart":112,"cssEnd":105,"ctlStart":31,"ctlEnd":38,"sessionsDone":28,"sessionsPlanned":30,"minutesDone":1290,"minutesPlanned":1350,"completion":{"1":100,"2":100,"3":67,"4":100,"5":100,"6":100,"7":100,"8":100},"weeks":[\#(weeks("CSS 8×100 m"))],"next":[]}"#
        let swimResult = try decoder.decode(PlanResult.self, from: Data(swimResultJSON.utf8))
        try render("appstore-swim-result", glow: Palette.Glow.today, height: height, width: width, window: true, scale: 3) {
            NavigationStack { ScrollView { PlanResultContent(result: swimResult).padding(.horizontal, 24).padding(.top, 40) }.scrollIndicators(.hidden) }
                .environment(model).environment(\.locale, L10n.locale)
        }
        // A done ride and a done run with power, heart rate and zones (as activity-done).
        func done(_ name: String, _ type: String, distance: Int, seconds: Int, watts: Int?, hr: Int, speed: Double, kcal: Int, load: Int, shares: [Double] = [0.37, 0.45, 0.13, 0.05, 0.004]) throws -> ActivityDetail {
            let bounds = [#""max":135"#, #""min":136,"max":148"#, #""min":149,"max":157"#, #""min":158,"max":167"#, #""min":168,"max":181"#]
            let zones = shares.enumerated().map { #"{"zone":\#($0.offset + 1),"seconds":\#(Int(Double(seconds) * $0.element)),"percent":\#($0.element * 100),\#(bounds[$0.offset])}"# }.joined(separator: ",")
            let hrPoints = (0..<120).map { i in #"{"t":\#(i * seconds / 120),"v":\#(hr - 18 + (i % 30) + i / 6)}"# }.joined(separator: ",")
            let wattStream = watts.map { w in #"{"type":"watts","points":["# + (0..<120).map { i in #"{"t":\#(i * seconds / 120),"v":\#(w - 40 + (i % 12) * 7)}"# }.joined(separator: ",") + "]}," } ?? ""
            let power = watts.map { #""average_watts":\#($0),"icu_normalized_watts":\#($0 + 16),"average_cadence":86,"# } ?? #""average_cadence":172,"#
            let json = #"{"activity":{"name":"\#(name)","type":"\#(type)","distance":\#(distance),"moving_time":\#(seconds),"total_elevation_gain":410,\#(power)"average_heartrate":\#(hr),"max_heartrate":\#(hr + (watts == nil ? 24 : 32)),"icu_training_load":\#(load),"icu_intensity":0.78,"average_speed":\#(speed),"calories":\#(kcal)},"analysis":null,"intervals":null,"hrr":null,"#
                + #""streams":[\#(wattStream){"type":"heartrate","points":[\#(hrPoints)]}],"#
                + #""hrZones":[\#(zones)]}"#
            return try decoder.decode(ActivityDetail.self, from: Data(json.utf8))
        }
        let ride = try done("Sweet Spot 3×12", "Ride", distance: 42600, seconds: 5520, watts: 196, hr: 138, speed: 7.72, kcal: 980, load: 84)
        let runDone = try done("Tempo run 2×15", "Run", distance: 11600, seconds: 3600, watts: nil, hr: 152, speed: 3.22, kcal: 720, load: 71, shares: [0.12, 0.33, 0.38, 0.15, 0.02])
        for (sport, detail) in [("ride", ride), ("run", runDone)] {
            try page("\(sport)-done", Palette.Glow.training) { ActivityDetailContent(detail: detail).padding(.horizontal, 24) }
        }
        // The gym: the live workout on the sample day.
        try render("appstore-gym-live", glow: Palette.Glow.gym, height: height, width: width, window: true, scale: 3) {
            TrainingModeView(date: "2026-10-08").environment(model).environment(\.locale, L10n.locale)
        }
        // The product page's own slides, English, at the same 1320 x 2868.
        try page("today", Palette.Glow.today) { TodayContent(today: DemoData.today) }
        try page("week", Palette.Glow.training) { TrainingContent(training: DemoData.training) }
        let health = DemoData.health
        try page("sleep", Palette.Glow.health) { SleepDetailContent(health: health, detail: DemoData.night).padding(.horizontal, 24) }
        try page("aurinage", Palette.Glow.health) { AurinAgeDetailContent(health: health, period: .constant(.months3)).padding(.horizontal, 16) }
        try page("food", Palette.Glow.food) { FoodContent(food: DemoData.food) }
        try page("gym-sets", Palette.Glow.training) {
            VStack(spacing: 12) { ForEach(DemoData.gym.exercises) { ExerciseCard(exercise: $0, onSet: { _, _, _, _ in }, onUndo: { _ in }, onTechnique: {}, onAlternatives: {}, open: true) } }
                .padding(.horizontal, 24)
        }
        try render("appstore-muscles", glow: Palette.Glow.training, height: height, width: width, window: true, scale: 3) {
            NavigationStack { MusclesView() }.environment(model).environment(\.locale, L10n.locale)
        }
        var answer = CoachView.Bubble(mine: false, text: "Your legs have yesterday's 14 km and this morning's run in them.\n\n**So squats are just 2 sets with 2 to 3 reps in reserve, and the upper body does the work tonight.**")
        answer.answeredIn = 6
        answer.steps = [CoachStep(id: "a", icon: "figure.run", title: "Looked at this morning's run and your week", text: nil, status: "done", view: nil),
                        CoachStep(id: "b", icon: "checkmark", title: "Checked it against your plan", text: nil, status: "done", view: nil)]
        var plan = CoachView.Bubble(mine: false, text: "Friday works. **An easy 90 minutes keeps Saturday's long run fresh.**")
        plan.actions = [try actions(rideCards)[1]]
        try render("appstore-coach", height: height, width: width, window: true, scale: 3) {
            CoachView(preview: [CoachView.Bubble(mine: true, text: "Why upper body tonight and not legs?"), answer,
                                CoachView.Bubble(mine: true, text: "Can you put an easy ride on Friday?"), plan])
                .environment(model).environment(\.locale, L10n.locale)
        }
    }

    /// `window`: draw from a window, as for a NavigationStack; ImageRenderer leaves a
    /// ScrollView empty (the Aurin Pro pages showed only their background).
    private func render<V: View>(_ name: String, glow: Color = Palette.Glow.today, height: CGFloat? = nil, width: CGFloat = 390, typeSize: DynamicTypeSize = .large, window: Bool = false, scale: CGFloat = 2, @ViewBuilder _ content: () -> V) throws {
        try FileManager.default.createDirectory(at: outputDirectory, withIntermediateDirectories: true)
        for (suffix, scheme) in [("light", ColorScheme.light), ("dark", ColorScheme.dark)] {
            let view = content()
                .dynamicTypeSize(typeSize)
                .frame(width: width, height: height)
                .background { ScreenBackground(glow: glow) }
                .environment(\.colorScheme, scheme)
            let image: UIImage?
            let type = String(reflecting: V.self)
            if window || type.contains("NavigationStack") || type.contains("Sheet") {
                // ImageRenderer stops the whole test run on iOS 27 ("no current update
                // to enqueue action to") when the view holds a NavigationStack, which it
                // cannot flatten; such a screen, and every sheet (most open with their
                // own NavigationStack), is drawn from a window instead.
                image = hosted(view, width: width, height: height, scheme: scheme, scale: scale)
            } else {
                let renderer = ImageRenderer(content: view)
                renderer.scale = 2
                image = renderer.uiImage
            }
            // A long screen right after the heavy window renders can miss its image
            // provider's deadline ("timed out while waiting for phase 6", seen on the
            // base branch too) and come back empty: draw it once more before failing.
            var data = image?.pngData()
            if data == nil, !(window || type.contains("NavigationStack") || type.contains("Sheet")) {
                let again = ImageRenderer(content: view)
                again.scale = 2
                data = again.uiImage?.pngData()
            }
            let png = try XCTUnwrap(data, "\(name) did not render")
            try png.write(to: outputDirectory.appending(path: "\(name)-\(suffix).png"))
        }
    }

    /// The view in a window of the test host, drawn as the screen shows it.
    private func hosted<V: View>(_ view: V, width: CGFloat, height: CGFloat?, scheme: ColorScheme, scale: CGFloat = 2) -> UIImage? {
        let controller = UIHostingController(rootView: view)
        controller.safeAreaRegions = []
        controller.overrideUserInterfaceStyle = scheme == .dark ? .dark : .light
        controller.view.backgroundColor = .clear
        // Without a set height the view's own height, as ImageRenderer measured it;
        // a view that takes any height it gets stops at a long phone screen.
        let fitted = height ?? controller.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
        let size = CGSize(width: width, height: fitted.isFinite && fitted > 0 ? min(ceil(fitted), 4000) : 1600)
        guard let scene = ProStore.anchorScene() else { return nil }
        let window = UIWindow(windowScene: scene)
        window.frame = CGRect(origin: .zero, size: size)
        window.rootViewController = controller
        window.isHidden = false
        defer {
            window.isHidden = true
            window.rootViewController = nil
        }
        controller.view.frame = window.bounds
        controller.view.layoutIfNeeded()
        // SwiftUI's first update and the async images settle.
        RunLoop.main.run(until: Date().addingTimeInterval(0.3))
        controller.view.layoutIfNeeded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = false
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            _ = controller.view.drawHierarchy(in: CGRect(origin: .zero, size: size), afterScreenUpdates: true)
        }
    }
}
