import XCTest
@testable import Aurin

/// Your training grid (year grid, approved 2026-11-30): colour, filter and counts.
@MainActor
final class YearGridTests: XCTestCase {
    private let json = #"{"year":2026,"today":"2026-03-10","drawFrom":"2026-01-01","days":[{"date":"2026-03-02","sports":{"ride":90,"run":40}},{"date":"2026-03-03","sports":{"gym":50}},{"date":"2026-03-09","sports":{"run":30}},{"date":"2026-02-27","sports":{"other":30}}]}"#

    func testDecodeAndLead() throws {
        let year = try JSONDecoder().decode(TrainingYear.self, from: Data(json.utf8))
        XCTAssertEqual(year.days.count, 4)
        // The sport with the most time, among the chosen ones.
        XCTAssertEqual(YearGrid.lead(year.days[0], filter: []), "ride")
        XCTAssertEqual(YearGrid.lead(year.days[0], filter: ["run", "gym"]), "run")
        XCTAssertNil(YearGrid.lead(year.days[1], filter: ["ride"]))
    }

    func testCounts() throws {
        let days = try JSONDecoder().decode(TrainingYear.self, from: Data(json.utf8)).days
        let march = YearGrid.active(days, from: "2026-03-01", to: "2026-03-31", filter: [])
        XCTAssertEqual(march.count, 3)
        XCTAssertEqual(YearGrid.active(days, from: "2026-03-01", to: "2026-03-31", filter: ["run"]).count, 2)
        XCTAssertEqual(YearGrid.perSport(march), ["ride": 1, "run": 2, "gym": 1])
        // 2 and 3 March are one week, 9 March the next; 27 February the week before.
        XCTAssertEqual(YearGrid.weeks(days), 3)
        XCTAssertEqual(YearGrid.several(march, filter: []), 1)
        XCTAssertEqual(YearGrid.several(march, filter: ["ride"]), 0)
    }

    func testSpokenMonth() throws {
        L10n.setLanguage("en")
        defer { L10n.setLanguage("cs") }
        let days = try JSONDecoder().decode(TrainingYear.self, from: Data(json.utf8)).days
        XCTAssertEqual(YearGrid.spoken(month: "2026-03-01", days: YearGrid.active(days, from: "2026-03-01", to: "2026-03-31", filter: [])),
                       "March, 3 active days: run 2, ride 1, gym 1")
        XCTAssertEqual(YearGrid.spoken(month: "2026-04-01", days: []), "April, no workouts")
    }
}
