import SwiftUI
import XCTest
@testable import Aurin

/// Cycle (approved screens `cycle-opened` and `health-cycle-tonight`): what each
/// day shows and says. The pictures (cycle-*, tonight-*) stand next to the approved ones.
@MainActor
final class CyclePageTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    private let today = "2026-10-08"

    private func months(pill: Bool) -> [String: [CycleDay]] {
        var out: [String: [CycleDay]] = [:]
        for date in ISODay.range("2026-09-01", "2026-11-30") {
            var day = CycleDay(date: date, flow: date >= "2026-09-25" && date <= "2026-09-27" ? 2 : 0, symptoms: date == "2026-10-06" ? ["fatigue"] : [])
            if pill, date >= "2026-09-30" {
                let index = CycleHealth.daysBetween("2026-09-30", date) % 28
                day.pill = index >= 21 ? "pause" : date <= today && date != "2026-10-04" ? "taken" : "planned"
            }
            out[String(date.prefix(7)), default: []].append(day)
        }
        return out
    }

    private func settings(pill: Bool) -> CycleSettings {
        CycleSettings(enabled: true, lastPeriod: "2026-09-25", cycleLength: 28, periodLength: nil, contraception: pill ? "pill" : "none", adaptTraining: false,
                      pillPack: "21+7", packStart: pill ? "2026-09-30" : nil, pillReminder: pill, pillReminderTime: "08:00", pillReminderInPause: false)
    }

    private var natural: CycleDays {
        CycleDays(state: CycleState(date: today, contraception: "none", hormonal: false, cycleDay: 14, phase: "ovulation", length: 28, learned: false, periodLength: 5,
                                    lastStart: "2026-09-25", ovulation: "2026-10-08",
                                    next: CycleState.Next(start: "2026-10-23", from: "2026-10-22", to: "2026-10-24", late: false), daysToNext: 15),
                  settings: settings(pill: false), months: months(pill: false))
    }

    private var pill: CycleDays {
        CycleDays(state: CycleState(date: today, contraception: "pill", hormonal: true, daysSinceBleeding: 11,
                                    pill: PillDay(pack: "21+7", number: 9, of: 21, pause: false, taken: "08:02")),
                  settings: settings(pill: true), months: months(pill: true))
    }

    func testNaturalCycle() {
        let days = natural
        XCTAssertEqual(days.words(today).big, "Day 14")
        XCTAssertEqual(days.words(today).line, "Likely ovulation")
        XCTAssertEqual(days.words("2026-09-26").line, "Period")
        XCTAssertEqual(days.words("2026-10-23").line, "Next period, estimate")
        XCTAssertEqual(days.words("2026-09-10").line, "Previous cycle")
        XCTAssertEqual(["2026-09-26", "2026-10-06", "2026-10-07", "2026-10-09", "2026-10-10", "2026-10-22", "2026-10-25"].map(days.mark),
                       [.flow, .none, .ovulation, .ovulation, .none, .expected, .none])
        XCTAssertEqual(days.lastPeriod?.from, "2026-09-25")
        XCTAssertEqual(days.lastPeriod?.to, "2026-09-27")
        XCTAssertEqual(days.ahead, CycleDays.Ahead(pause: false, start: "2026-10-23", from: "2026-10-22", to: "2026-10-24", inDays: 15))
        XCTAssertEqual(CycleDays.weeks(days.ahead!).first, "2026-10-12")
        XCTAssertEqual(CycleDays.weeks(days.ahead!).count, 14)
    }

    /// Past the expected days: no date, no estimate, no comment.
    func testLatePeriodHasNoDate() {
        var state = natural.state
        state.next = CycleState.Next(start: "2026-10-04", from: "2026-10-03", to: "2026-10-05", late: true)
        state.ovulation = "2026-09-20"
        state.cycleDay = 33
        state.lastStart = "2026-09-06"
        let days = CycleDays(state: state, settings: nil, months: [:])
        XCTAssertNil(days.ahead)
        XCTAssertEqual(days.words(today).line, "Log your period when it starts.")
        XCTAssertEqual(days.mark("2026-10-09"), .none)
    }

    /// A day without bleeding inside a period does not split it.
    func testAGapDoesNotSplitThePeriod() {
        var state = natural.state
        state.lastStart = "2026-09-25"
        let month = ISODay.range("2026-09-01", "2026-10-08").map {
            CycleDay(date: $0, flow: ["2026-09-01", "2026-09-03", "2026-09-25", "2026-09-26", "2026-09-28"].contains($0) ? 2 : 0, symptoms: [])
        }
        let days = CycleDays(state: state, settings: nil, months: ["2026-09": month])
        XCTAssertEqual(days.lastPeriod?.from, "2026-09-25")
        XCTAssertEqual(days.lastPeriod?.to, "2026-09-28")
    }

    /// Perimenopause: the range of days, never "in about 3 days".
    func testPerimenopauseShowsTheRange() {
        var state = natural.state
        state.phase = nil
        state.ovulation = nil
        state.next = CycleState.Next(start: "2026-10-23", from: "2026-10-11", to: "2026-11-06", late: false)
        state.daysToNext = 3
        let days = CycleDays(state: state, settings: nil, months: months(pill: false))
        XCTAssertEqual(days.words(today).line, "Estimated start, " + ShareText.range("2026-10-11", "2026-11-06"))
    }

    func testPillPack() {
        let days = pill
        XCTAssertEqual(days.words(today).big, "Pill 9")
        XCTAssertEqual(days.words(today).line, L10n.f("Vzato %@", ClockText.format("08:02")))
        XCTAssertEqual(days.words("2026-10-04").line, "Not logged")
        XCTAssertEqual(days.words("2026-10-22").big, "Break")
        XCTAssertEqual(days.words("2026-10-22").line, "Day 2 of 7")
        XCTAssertEqual(days.words("2026-10-28").big, "Pill 1")
        XCTAssertEqual(["2026-10-04", "2026-10-05", today, "2026-10-09", "2026-10-21"].map(days.mark), [.unlogged, .taken, .taken, .none, .none])
        XCTAssertEqual(days.ahead, CycleDays.Ahead(pause: true, start: "2026-10-21", from: "2026-10-21", to: "2026-10-27", inDays: 13))
        let runs = CycleDays.runs(ISODay.range("2026-09-24", "2026-10-29"), days.part)
        XCTAssertEqual(runs.map(\.part), [.none, .flow, .none, .pack, .pause, .pack])
        XCTAssertEqual(runs.map(\.count), [1, 3, 2, 21, 7, 2])
    }

    /// A break under way: its first day behind, its last ahead.
    func testBreakUnderWay() {
        let state = CycleState(date: "2026-10-23", contraception: "pill", hormonal: true, pill: PillDay(pack: "21+7", number: nil, of: 21, pause: true, pauseDay: 3))
        let days = CycleDays(state: state, settings: nil, months: [:])
        XCTAssertEqual(days.ahead, CycleDays.Ahead(pause: true, start: "2026-10-21", from: "2026-10-21", to: "2026-10-27", inDays: 0))
        XCTAssertEqual(days.words("2026-10-23").line, "Day 3 of 7")
    }

    func testOtherContraceptionCountsFromTheBleeding() {
        let state = CycleState(date: today, contraception: "implant", hormonal: true, daysSinceBleeding: 11)
        let days = CycleDays(state: state, settings: nil, months: months(pill: false))
        XCTAssertEqual(days.words(today).big, "11 days")
        XCTAssertEqual(days.words("2026-10-07").big, "10 days")
        XCTAssertNil(days.ahead)
        XCTAssertEqual(days.mark("2026-10-07"), .none)
    }

    func testTheNightOnTheDial() {
        XCTAssertEqual(NightDial.share(bed: 22 * 60 + 10, wake: 7 * 60 + 15), 545 / 1440, accuracy: 0.0001)
        XCTAssertEqual(NightDial.point(0, radius: 0.4).y, 0.1, accuracy: 0.0001)
        XCTAssertEqual(NightDial.point(6 * 60, radius: 0.4).x, 0.9, accuracy: 0.0001)
    }

    func testPictures() throws {
        try OpenedPictures.render("cycle-page") { page(natural) }
        try OpenedPictures.render("cycle-page-pill") { page(pill) }
        try OpenedPictures.render("cycle-page-ax5", typeSize: .accessibility5) { page(natural) }
        try OpenedPictures.render("cycle-tonight-widgets") { widgets(natural) }
        try OpenedPictures.render("cycle-tonight-widgets-pill") { widgets(pill) }
        L10n.setLanguage("de")
        try OpenedPictures.render("cycle-page-de") { page(pill) }
        try OpenedPictures.render("cycle-tonight-widgets-de") { widgets(natural) }
    }

    private func page(_ days: CycleDays) -> some View {
        let model = AppModel(demo: true)
        return OpenedPageBody(line: Fmt.weekdayDayMonthShort(today), openLine: {}) {
            CycleContent(days: days, health: model.health, asks: false, chosen: .constant(today), log: { _ in })
        }
        .padding(20)
        .background(alignment: .top) { OpenedLight(tint: .cycle) }
        .background(Palette.background)
        .environment(model)
    }

    private func widgets(_ days: CycleDays) -> some View {
        let model = AppModel(demo: true)
        model.cycle = CycleResponse(available: true, settings: days.settings, state: days.state)
        model.cycleMonths = Dictionary(grouping: days.logged.values) { String($0.date.prefix(7)) }
        let cycle = TodayCycle(ask: false, hormonal: days.state.hormonal, cycleDay: days.state.cycleDay, phase: days.state.phase, flow: 0, symptoms: [], pill: days.state.pill, eased: false)
        let tonight = HealthSnapshot.Tonight(need: 510, base: 480, strain: 20, hrv: 0, debt: 10, naps: 0, bedtime: "22:10", wake: "07:15")
        return VStack(spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                CycleWidget(cycle: cycle, date: today, size: .small)
                TonightWidget(tonight: tonight, size: .small)
            }
            CycleWidget(cycle: cycle, date: today)
            TonightWidget(tonight: tonight)
        }
        .padding(20)
        .background(Palette.background)
        .environment(model)
    }
}
