import SwiftUI
import XCTest
@testable import Aurin

/// Steps opened (approved screen `steps-opened`): its numbers add up in every
/// range, and nothing is said that the phone does not know. The pictures
/// (steps-*) stand next to the approved ones.
@MainActor
final class StepsPageTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    private static let zeros = Array(repeating: 0.0, count: 24)

    private func steps(_ total: Double?, hourly: [Double]? = nil, hour: Int? = 15, week: [TodaySnapshot.Point] = [], month: [TodaySnapshot.Point]? = nil) -> TodaySnapshot.Steps {
        TodaySnapshot.Steps(today: total, goal: 10_000, week: week, hourly: hourly, usual: nil, hour: hour, month: month)
    }

    /// The sample day (8 October 2026, a run at 7:30) with other steps.
    private func summary(_ steps: TodaySnapshot.Steps, counted: [String: Double] = [:]) -> StepsSummary? {
        var today = DemoData.today
        today.steps = steps
        return StepsSummary(today, counted: counted)
    }

    func testTheDayAddsUp() throws {
        let day = try XCTUnwrap(StepsSummary(DemoData.today, counted: StepsContent.demoCounted))
        XCTAssertEqual(day.total, 6420)
        XCTAssertEqual(day.hourly?.reduce(0, +), day.total)
        XCTAssertEqual(day.toGo, 3580)
        XCTAssertEqual(day.percent, 64)
        XCTAssertEqual(day.walks.map(\.steps), [5240])
        XCTAssertEqual(day.otherSteps, 1180)
        XCTAssertEqual(day.firstHour, 6)
        // The run is at 7:30 for 42 minutes.
        XCTAssertEqual(day.strongHours, [7, 8])
    }

    /// Without the run's own steps the page doesn't make up the rest.
    func testUnknownStepsOfAWorkoutAreNotGuessed() throws {
        let day = try XCTUnwrap(StepsSummary(DemoData.today))
        XCTAssertEqual(day.walks.count, 1)
        XCTAssertNil(day.walks[0].steps)
        XCTAssertNil(day.otherSteps)
        // More steps than the whole day has come from another source.
        let more = try XCTUnwrap(StepsSummary(DemoData.today, counted: ["activity:demo-run": 7000]))
        XCTAssertNil(more.walks[0].steps)
        XCTAssertNil(more.otherSteps)
    }

    func testTheGoal() throws {
        let almost = try XCTUnwrap(summary(steps(9_999)))
        XCTAssertEqual(almost.percent, 99)
        XCTAssertEqual(almost.toGo, 1)
        let over = try XCTUnwrap(summary(steps(12_400)))
        XCTAssertEqual(over.percent, 124)
        XCTAssertNil(over.toGo)
        XCTAssertEqual(over.fraction, 1)
        XCTAssertNil(summary(steps(nil)))
        XCTAssertEqual(try XCTUnwrap(summary(steps(0))).percent, 0)
    }

    func testStepsBeforeSixShowTheWholeNight() throws {
        var hourly = Self.zeros
        hourly[2] = 300
        hourly[12] = 900
        XCTAssertEqual(try XCTUnwrap(summary(steps(1_200, hourly: hourly))).firstHour, 0)
        // A list that isn't a whole day is left out.
        XCTAssertNil(try XCTUnwrap(summary(steps(1_200, hourly: [1, 2]))).hourly)
    }

    func testTheWeekLeavesTodayOutOfItsAverage() throws {
        let week = [TodaySnapshot.Point(date: "2026-10-06", value: 8_000), TodaySnapshot.Point(date: "2026-10-07", value: 12_000)]
        let day = try XCTUnwrap(summary(steps(2_000, week: week)))
        let bars = day.dayBars(7)
        XCTAssertEqual(bars.map(\.date).first, "2026-10-02")
        XCTAssertEqual(bars.map(\.value), [nil, nil, nil, nil, 8_000, 12_000, 2_000])
        XCTAssertEqual(day.average(bars), 10_000)
        // Only today: its own steps.
        let first = try XCTUnwrap(summary(steps(2_000)))
        XCTAssertEqual(first.average(first.dayBars(7)), 2_000)
        // A finished day counts.
        let past = try XCTUnwrap(summary(steps(4_000, hour: nil, week: week)))
        XCTAssertEqual(past.average(past.dayBars(7)), 8_000)
    }

    /// The week of 28 September: three days in September, four in October.
    func testAWeekOverTwoMonthsCountsInBoth() {
        let year = StepsSummary.months([ChartPoint(date: "2026-09-21", value: 7_000), ChartPoint(date: "2026-09-28", value: 14_000)], today: "2026-10-08")
        XCTAssertEqual(year.bars.count, 12)
        XCTAssertEqual(year.bars.first?.date, "2025-11-01")
        XCTAssertEqual(year.bars.last?.date, "2026-10-01")
        XCTAssertEqual(year.bars[11].value, 14_000)
        XCTAssertEqual(try XCTUnwrap(year.bars[10].value), 9_100, accuracy: 0.01)
        XCTAssertNil(year.bars[0].value)
        XCTAssertEqual(try XCTUnwrap(year.average), 10_500, accuracy: 0.01)
        XCTAssertNil(StepsSummary.months([], today: "2026-10-08").average)
    }

    // MARK: Pictures

    func testPictures() throws {
        for (name, range) in [("day", StepsRange.day), ("week", .week), ("month", .month), ("year", .year)] {
            try render("steps-\(name)") { page(range) }
        }
        let goal = AppModel(demo: true)
        var reached = DemoData.today
        reached.steps = steps(12_400, hourly: DemoData.today.steps.hourly)
        goal.today = reached
        try render("steps-day-goal") { page(.day, model: goal) }
        try render("steps-day-ax5", typeSize: .accessibility5) { page(.day) }
        try render("steps-week-ax5", typeSize: .accessibility5) { page(.week) }
        try render("steps-page", height: 874) { NavigationStack { StepsPage() }.environment(AppModel(demo: true)) }
        for code in ["de", "fr", "es", "cs"] {
            L10n.setLanguage(code)
            try render("steps-day-\(code)") { page(.day) }
        }
    }

    private func page(_ range: StepsRange, model: AppModel = AppModel(demo: true)) -> some View {
        OpenedPageBody(line: StepsContent.line(range, date: "2026-10-08", today: "2026-10-08", demo: true)) {
            StepsContent(range: .constant(range), year: StepsContent.demoYear, counted: StepsContent.demoCounted)
        }
        .padding(.horizontal, PageGrid.margin)
        .padding(.vertical, 24)
        .background(alignment: .top) { OpenedLight(tint: .steps) }
        .background(Palette.background)
        .environment(model)
    }

    private func render(_ name: String, height: CGFloat? = nil, typeSize: DynamicTypeSize = .large, @ViewBuilder _ content: () -> some View) throws {
        let path = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"]
        let folder = path.map { URL(fileURLWithPath: $0) } ?? FileManager.default.temporaryDirectory.appending(path: "snapshots")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let scene = try XCTUnwrap(ProStore.anchorScene())
        let width: CGFloat = 402
        for (suffix, style) in [("light", UIUserInterfaceStyle.light), ("dark", .dark)] {
            let view = content()
                .frame(width: width)
                .environment(\.openedPageMoves, false)
                .environment(\.locale, L10n.locale)
                .dynamicTypeSize(typeSize)
            let controller = UIHostingController(rootView: view)
            if height == nil { controller.safeAreaRegions = [] }
            controller.overrideUserInterfaceStyle = style
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 2000)
            controller.view.layoutIfNeeded()
            let fitted = height ?? controller.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
            let size = CGSize(width: width, height: min(ceil(fitted), 4000))
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: size)
            window.rootViewController = controller
            window.isHidden = false
            controller.view.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.4))
            controller.view.layoutIfNeeded()
            let format = UIGraphicsImageRendererFormat()
            format.scale = 2
            let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                _ = controller.view.drawHierarchy(in: CGRect(origin: .zero, size: size), afterScreenUpdates: true)
            }
            window.isHidden = true
            window.rootViewController = nil
            try XCTUnwrap(image.pngData(), name).write(to: folder.appending(path: "\(name)-\(suffix).png"))
        }
    }
}
