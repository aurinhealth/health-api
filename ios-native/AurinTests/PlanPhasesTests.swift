import XCTest
@testable import Aurin

/// The plan by its phases (audit 8): weeks in a row of one phase, recovery,
/// test and race weeks stay with the phase before them.
@MainActor
final class PlanPhasesTests: XCTestCase {
    private func week(_ n: Int, _ phase: String) -> TrainingPlans.Week {
        TrainingPlans.Week(week: n, phase: phase, phaseLabel: phase.capitalized, load: 1, keys: [], longMinutes: nil, race: phase == "race")
    }

    func testRecoveryAndRaceStayWithTheirPhase() {
        let weeks = [week(1, "test"), week(2, "base"), week(3, "base"), week(4, "recovery"), week(5, "build"), week(6, "build"),
                     week(7, "recovery"), week(8, "peak"), week(9, "taper"), week(10, "race")]
        let phases = ActivePlanContent.phases(weeks)
        XCTAssertEqual(phases.map { $0.map(\.week) }, [[1, 2, 3, 4], [5, 6, 7], [8], [9, 10]])
        XCTAssertEqual(phases.map { ActivePlanContent.main($0)?.phase }, ["base", "build", "peak", "taper"])
    }
}
