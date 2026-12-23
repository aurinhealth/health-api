import SwiftUI
import XCTest
@testable import Aurin

/// The widgets and pages of `app-widgets` (approved 22 December 2026).
@MainActor
final class ApprovedWidgetTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }
    override func tearDown() async throws { L10n.setLanguage("en") }

    func testTheSampleNightsAddUpToTheDebt() throws {
        let health = DemoData.health
        let nights = DebtNights(health.sleep, to: health.date)
        XCTAssertEqual(nights.nights.count, 7)
        XCTAssertEqual(nights.nights.compactMap(\.short).reduce(0, +), try XCTUnwrap(health.sleep.debt).minutes)
        XCTAssertEqual(nights.sentence, "You fell short on 6 of the last 7 nights.")
        XCTAssertEqual(SleepShortfall.minutes(health.sleep), nights.nights.last?.short)
    }

    func testANightWithoutSleepMeasuredIsNotShort() {
        let sleep = DemoData.health.sleep
        // Two days later the last two nights are missing.
        let nights = DebtNights(sleep, to: ISODay.shift(DemoData.health.date, 2))
        XCTAssertEqual(nights.nights.suffix(2).map(\.short), [nil, nil])
        XCTAssertEqual(nights.measuredCount, 5)
    }

    func testFormWordsAndScale() {
        XCTAssertEqual(FormScale.words(6), "Fitness above fatigue")
        XCTAssertEqual(FormScale.words(-4), "Fatigue above fitness")
        XCTAssertEqual(FormScale.words(0.3), "Fitness and fatigue even")
        XCTAssertEqual(FormScale.range(6), -15...10)
        XCTAssertEqual(FormScale.range(-22), -25...10)
        XCTAssertEqual(FormScale.range(13), -15...15)
    }

    func testEnergyNeverSaysBelowDuringTheDay() {
        XCTAssertEqual(EnergyBar.words(today: 300, usual: 525), "225 to a usual day")
        XCTAssertEqual(EnergyBar.words(today: 520, usual: 525), "About a usual day")
        XCTAssertEqual(EnergyBar.words(today: 700, usual: 525), "More than usual")
        XCTAssertNil(EnergyBar.words(today: 300, usual: nil))
    }

    /// One value off its range in its own words, several by their names.
    func testBodyValuesNameEveryValueOff() {
        func dial(_ id: HealthValue, _ label: String, _ state: MetricState) -> HealthMonitorCard.Dial {
            HealthMonitorCard.Dial(id: id, label: label, value: 1, text: "1", unit: "", low: 0, high: 2, state: state)
        }
        let hrv = dial(.hrv, "HRV", .off(above: true)), pulse = dial(.restingHR, "Tep v klidu", .off(above: true)), breath = dial(.respiration, "Dech", .within)
        XCTAssertEqual(HealthMonitorCard.title([hrv, breath]), "HRV " + MetricState.off(above: true).words)
        XCTAssertEqual(HealthMonitorCard.title([pulse, hrv, breath]), "Outside your usual range: " + L10n.tr("Tep v klidu") + ", HRV")
    }

    func testMusclesWord() {
        XCTAssertEqual(MuscleFatigue.freshWord(1), "group fresh")
        XCTAssertEqual(MuscleFatigue.freshWord(5), "groups fresh")
    }

    // MARK: Pictures

    func testPictures() throws {
        try OpenedPictures.render("approved-widgets") { widgets }
        // The largest sizes the board draws (PanelWidgetView): small widgets, then the others.
        try OpenedPictures.render("approved-widgets-largest-small", typeSize: .denseCap) { widgets }
        try OpenedPictures.render("approved-widgets-largest", typeSize: .screenCap) { widgets }
        try OpenedPictures.render("sleep-debt") { debt }
        try OpenedPictures.render("sleep-debt-ax5", typeSize: .accessibility5) { debt }
        try OpenedPictures.render("sleep-opened") {
            SleepDetailContent(health: DemoData.health, detail: DemoData.night).padding(PageGrid.margin).background(Palette.background).environment(model)
        }
        try OpenedPictures.render("muscles-opened", height: 874) { NavigationStack { MusclesView() }.environment(model) }
        for code in ["de", "fr", "es", "cs"] {
            L10n.setLanguage(code)
            try OpenedPictures.render("approved-widgets-\(code)") { widgets }
            try OpenedPictures.render("sleep-debt-\(code)") { debt }
        }
    }

    /// The timeline is there already: the pictures don't wait for a load.
    private var model: AppModel {
        let model = AppModel(demo: true)
        if let night = DemoData.health.sleep.night { model.nightDetails[AppModel.nightKey(night)] = DemoData.night }
        return model
    }

    private var debt: some View {
        SleepDebtContent(health: DemoData.health).padding(PageGrid.margin).background(Palette.background).environment(model)
    }

    @ViewBuilder private var widgets: some View {
        let health = DemoData.health, training = DemoData.training, today = DemoData.today
        VStack(spacing: 12) {
            SleepWidget(sleep: health.sleep)
            HStack(alignment: .top, spacing: 12) {
                SleepWidget(sleep: health.sleep, size: .small)
                if let debt = health.sleep.debt { SleepDebtWidget(sleep: health.sleep, debt: debt, date: health.date) }
            }
            HStack(alignment: .top, spacing: 12) {
                StepsWidget(steps: today.steps, size: .small)
                if let form = training.form { FormWidget(form: form) }
            }
            HStack(alignment: .top, spacing: 12) {
                if let vo2 = training.vo2max { VO2maxWidget(vo2: vo2) }
                if let active = training.activeCalories { ActiveCaloriesWidget(active: active, size: .small) }
            }
            HStack(alignment: .top, spacing: 12) {
                if let zones = training.zones { ZonesWidget(zones: zones, size: .small) }
                Color.clear.frame(height: 1)
            }
            TodayStepsCard(steps: today.steps)
            HealthMonitorCard(health: health)
            SleepNightCard(sleep: health.sleep)
        }
        .padding(PageGrid.margin)
        .background(Palette.background)
        .environment(model)
    }
}
