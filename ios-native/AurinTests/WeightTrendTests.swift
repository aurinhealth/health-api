import XCTest
@testable import Aurin

/// Health → Weight (1.2): the server's trend and pace in words, the goal's
/// line and the fields of GET /app/api/health/series?metric=weight.
final class WeightTrendTests: XCTestCase {
    func testSeriesCarriesTheTrend() throws {
        let json = #"{"status":"ok","metric":"weight","points":[{"date":"2026-10-06","value":82.7,"trend":82.83},{"date":"2026-10-08","value":82.4,"trend":82.75}],"trend":82.75,"pace":-0.24}"#
        let series = try JSONDecoder().decode(HealthSeries.self, from: Data(json.utf8))
        XCTAssertEqual(series.trend, 82.75)
        XCTAssertEqual(series.pace, -0.24)
        XCTAssertEqual(series.points.last?.trend, 82.75)
        XCTAssertTrue(DetailChart.hasTrend(series.points))
        XCTAssertFalse(DetailChart.hasTrend([ChartPoint(date: "2026-10-08", value: 82.4, trend: 82.4)]))
    }

    func testAServerWithoutTheTrendSaysNothing() {
        XCTAssertNil(WeightTrend.line(trend: nil, pace: nil, latest: "2026-10-08", today: "2026-10-08"))
    }

    func testPaceInWords() throws {
        let down = try XCTUnwrap(WeightTrend.line(trend: 82.75, pace: -0.24, latest: "2026-10-08", today: "2026-10-08"))
        let up = try XCTUnwrap(WeightTrend.line(trend: 82.75, pace: 0.24, latest: "2026-10-08", today: "2026-10-08"))
        let still = try XCTUnwrap(WeightTrend.line(trend: 82.75, pace: -0.02, latest: "2026-10-08", today: "2026-10-08"))
        XCTAssertEqual(Set([down.text, up.text, still.text]).count, 3)
        XCTAssertEqual(still.text, L10n.f("Trend %@, beze změny", Fmt.decimal(Units.weight(82.75), digits: 1) + " " + Units.weightUnit))
        XCTAssertEqual(down.note, L10n.tr("Tempo za poslední 4 týdny"))
    }

    func testWithoutAPaceItSaysWhatIsMissing() {
        let few = WeightTrend.line(trend: 82.4, pace: nil, latest: "2026-10-08", today: "2026-10-08")
        let old = WeightTrend.line(trend: 82.4, pace: nil, latest: "2026-09-20", today: "2026-10-08")
        XCTAssertEqual(few?.note, L10n.tr("Týdenní tempo potřebuje 5 dní s vážením během 2 týdnů."))
        XCTAssertEqual(old?.note, L10n.tr("Za poslední 2 týdny žádné vážení."))
    }

    func testAFarGoalStaysOutOfTheChart() {
        let points = [83.3, 82.4].map { ChartPoint(date: "2026-10-08", value: Units.weight($0)) }
        XCTAssertTrue(WeightTrend.fits(goal: Units.weight(80), points: points))
        XCTAssertTrue(WeightTrend.fits(goal: Units.weight(86), points: points))
        XCTAssertFalse(WeightTrend.fits(goal: Units.weight(70), points: points))
        XCTAssertFalse(WeightTrend.fits(goal: Units.weight(80), points: []))
    }
}
