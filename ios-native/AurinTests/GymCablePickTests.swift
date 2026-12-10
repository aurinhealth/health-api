import XCTest
@testable import Aurin

/// The cable chip's pick (Full weight 1:1, Half weight 2:1, Not sure) on
/// today's weights and on Last time, also with the sets by sides. Petr
/// 2026-12-10: always on 2:1 and never labelled, picking 2:1 doubled both.
final class GymCablePickTests: XCTestCase {
    private let name = "Cable curl"

    private func row(_ number: String, kg: String = "30", side: String = "", ratio: String = "", done: Bool = false) -> [JSONValue] {
        ["WORK", name, number, kg, "8-15", done ? kg : "", done ? "12" : "", "", done ? "TRUE" : "FALSE", "", "", "FALSE", "", side, "", ratio].map { JSONValue.string($0) }
    }

    private func day(_ rows: [[JSONValue]]) -> GymDay {
        var head: [[JSONValue]] = Array(repeating: [], count: GymDay.firstSetRow - 1)
        head.append(GymDay.columns.map { JSONValue.string($0) })
        return GymDay(date: "2026-12-10", values: head + rows, cancelled: nil)
    }

    private func last(_ ratio: Double?) -> GymHistory.Session {
        var lift = GymHistory.Lift(kg: 30, reps: 12, target: nil, rpe: nil)
        lift.ratio = ratio
        return .init(date: "2026-12-03", sets: [lift, lift, lift])
    }

    /// Today's planned kg and Last time as the table shows them after the pick.
    private func after(_ ratio: Double?, today: String = "", last session: GymHistory.Session, sides: Bool = false) -> (plan: [String?], lastTime: [Double?], label: Double?) {
        var d = day([row("1", ratio: today), row("2", ratio: today), row("3", ratio: today)])
        if sides { d.setSides(at: 0, true) }
        d.pickCable(name, ratio, history: .init(name: name, sessions: [session]), step: 2.5)
        let shown = d.cableRatio(name).map { GymCable.shown(session, today: $0, step: 2.5) } ?? session
        return (d.exercises[0].sets.map(\.plannedKg), shown.sets.map(\.kg), d.cableRatio(name))
    }

    func testNeverLabelledAPickChangesNoNumber() {
        for ratio in [1.0, 2.0] {
            let out = after(ratio, last: last(nil))
            XCTAssertEqual(out.plan, ["30", "30", "30"], "\(ratio)")
            XCTAssertEqual(out.lastTime, [30, 30, 30], "\(ratio)")
            XCTAssertEqual(out.label, ratio)
        }
    }

    func testLastTimeOnTheOtherCableIsConverted() {
        // Last time labelled 1:1, today picked 2:1: twice the plates for the same pull.
        let up = after(2, last: last(1))
        XCTAssertEqual(up.plan, ["60", "60", "60"])
        XCTAssertEqual(up.lastTime, [60, 60, 60])
        // Last time labelled 2:1, today picked 1:1: half.
        let down = after(1, last: last(2))
        XCTAssertEqual(down.plan, ["15", "15", "15"])
        XCTAssertEqual(down.lastTime, [15, 15, 15])
    }

    func testLastTimeOnTheSameCableStays() {
        for ratio in [1.0, 2.0] {
            let out = after(ratio, last: last(ratio))
            XCTAssertEqual(out.plan, ["30", "30", "30"], "\(ratio)")
            XCTAssertEqual(out.lastTime, [30, 30, 30], "\(ratio)")
        }
    }

    func testTodayRelabelledFromOneCableToTheOther() {
        XCTAssertEqual(after(2, today: "1", last: last(nil)).plan, ["60", "60", "60"])
        XCTAssertEqual(after(1, today: "2", last: last(nil)).plan, ["15", "15", "15"])
        // Last time without a ratio stays as typed whatever today is.
        XCTAssertEqual(after(2, today: "1", last: last(nil)).lastTime, [30, 30, 30])
    }

    func testNotSureKeepsTheNumbersAndClearsTheLabel() {
        let out = after(nil, today: "2", last: last(2))
        XCTAssertEqual(out.plan, ["30", "30", "30"])
        XCTAssertEqual(out.lastTime, [30, 30, 30])
        XCTAssertNil(out.label)
    }

    func testNotSureAndBackConvertsOnce() {
        // Last time on 2:1 at 30 kg: 1:1 is 15, Not sure is 30 again, 1:1 again 15 (not 7,5).
        let history = GymHistory.Exercise(name: name, sessions: [last(2)])
        var d = day([row("1"), row("2"), row("3")])
        for (pick, kg) in [(1.0 as Double?, "15"), (nil, "30"), (1, "15"), (2, "30"), (nil, "30"), (2, "30")] {
            d.pickCable(name, pick, history: history, step: 2.5)
            XCTAssertEqual(d.exercises[0].sets.map(\.plannedKg), [kg, kg, kg], "\(String(describing: pick))")
        }
    }

    func testTheFirstTimeOnACableHoldsLastTime() {
        // The plan stepped up to 32,5 on 1:1; the first time on 2:1 it is last time's 30 doubled, not 65.
        var d = day([row("1", kg: "32.5"), row("2", kg: "32.5")])
        d.pickCable(name, 2, history: .init(name: name, sessions: [last(1)]), step: 2.5)
        XCTAssertEqual(d.exercises[0].sets.map(\.plannedKg), ["60", "60"])
    }

    func testBySidesBothSidesFollowThePick() {
        // Each side: six rows (L and P of three sets), all labelled and converted alike.
        let same = after(2, last: last(nil), sides: true)
        XCTAssertEqual(same.plan, Array(repeating: "30", count: 6))
        let other = after(2, last: last(1), sides: true)
        XCTAssertEqual(other.plan, Array(repeating: "60", count: 6))
        XCTAssertEqual(other.lastTime, [60, 60, 60])
    }

    func testADoneSetKeepsItsWeight() {
        var d = day([row("1", ratio: "1", done: true), row("2", ratio: "1"), row("3", ratio: "1")])
        d.pickCable(name, 2, history: .init(name: name, sessions: [last(1)]), step: 2.5)
        XCTAssertEqual(d.exercises[0].sets[0].kg, "30")
        XCTAssertEqual(d.exercises[0].sets.filter { !$0.done }.map(\.plannedKg), ["60", "60"])
    }
}
