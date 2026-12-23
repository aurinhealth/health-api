import SwiftUI
import XCTest
@testable import Aurin

/// This week (approved screen `training-this-week`): its counts, and that the
/// capsules of any week fit their track. The pictures (this-week-*) stand next to the approved ones.
@MainActor
final class ThisWeekTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    private func session(_ id: String, _ sport: String, _ date: String, _ minutes: Int?, _ status: String = "done", type: String? = nil) -> WeekSession {
        WeekSession(id: id, kind: status == "done" ? "activity" : "planned", status: status, date: date, time: nil, title: sport, sport: sport,
                    type: type, minutes: minutes, tss: nil, activityId: nil, eventId: nil)
    }

    private func training(_ sessions: [WeekSession]) -> TrainingSnapshot {
        var training = DemoData.training
        training.sessions = sessions
        training.thisWeek = TrainingSnapshot.ThisWeek(done: sessions.filter { $0.status == "done" }.count, planned: sessions.filter { $0.status == "planned" }.count,
                                                      doneLoad: 0, plannedLoad: 0)
        return training
    }

    /// The approved second week: two workouts on Tuesday, three on Thursday.
    private var full: TrainingSnapshot {
        training([session("a", "ride", "2026-10-05", 50), session("b", "run", "2026-10-06", 40), session("c", "strength", "2026-10-06", 45),
                  session("d", "run", "2026-10-07", 35), session("f", "strength", "2026-10-08", 68, "planned"), session("e", "run", "2026-10-08", 42),
                  session("g", "swim", "2026-10-08", 32), session("h", "ride", "2026-10-10", 90, "planned")])
    }

    func testTheSampleWeek() {
        let week = ThisWeek(DemoData.training)
        XCTAssertEqual(week.days.map(\.date).first, "2026-10-05")
        XCTAssertEqual(week.days.map(\.parts.count), [1, 1, 1, 1, 1, 1, 1])
        XCTAssertEqual(week.done, 3)
        XCTAssertEqual(plain(week.note), "3 h 12 min completed, 4 planned")
        XCTAssertEqual(plain(week.aheadText), "Still planned: 4 workouts, 5 h 7 min.")
        XCTAssertEqual(ThisWeek.word(1), "workout")
        XCTAssertEqual(ThisWeek.word(3), "workouts")
    }

    func testDoneWorkoutsStandUnderThePlanned() {
        let week = ThisWeek(full)
        XCTAssertEqual(week.days[3].parts.map(\.id), ["e", "g", "f"])
        XCTAssertEqual(plain(week.note), "4 h 4 min completed, 2 planned")
        XCTAssertEqual(plain(week.aheadText), "Still planned: Gym (1 h 8 min), Ride (1 h 30 min).")
    }

    /// As the server counts: a walk of its own isn't a workout, a hike is; a missed one isn't drawn.
    func testWhatIsNotAWorkoutOfTheWeek() {
        let week = ThisWeek(training([session("w", "walk", "2026-10-05", 30), session("h", "walk", "2026-10-06", 90, type: "Hike"),
                                      session("m", "run", "2026-10-07", 60, "missed"), session("o", "run", "2026-10-06", 60, "planned")]))
        XCTAssertEqual(week.days.flatMap(\.parts).map(\.id), ["h"])
        XCTAssertEqual(week.doneMinutes, 90)
        // Also by its name alone.
        var named = session("n", "walk", "2026-10-06", 80, type: "Walk")
        named = WeekSession(id: named.id, kind: named.kind, status: named.status, date: named.date, time: nil, title: "Ranní túra", sport: named.sport,
                            type: named.type, minutes: named.minutes, tss: nil, activityId: nil, eventId: nil)
        XCTAssertEqual(ThisWeek(training([named])).doneMinutes, 80)
        XCTAssertNil(week.aheadText)
        XCTAssertEqual(ThisWeek(training([])).note, "No workouts yet")
        XCTAssertTrue(ThisWeek(training([])).isEmpty)
    }

    func testCapsulesFitTheirTrack() {
        func heights(_ minutes: [Int?]) -> [CGFloat] {
            let parts = minutes.enumerated().map { ThisWeek.Part(id: String($0.offset), sport: "run", type: nil, minutes: $0.element, done: true) }
            return ThisWeek.heights([ThisWeek.Day(date: "2026-10-05", parts: parts)], track: 128, least: 28)[0]
        }
        for day in [[60], [nil], [5, 5, 5, 5, 5, 5], [180, 5, 5], [30, 30]] as [[Int?]] {
            let h = heights(day)
            XCTAssertLessThanOrEqual(h.reduce(0, +) + 3 * CGFloat(h.count - 1), 128.01, "\(day)")
        }
        XCTAssertEqual(heights([nil]), [28])
        XCTAssertEqual(heights([]), [])
    }

    func testPictures() throws {
        for (name, data) in [("usual", DemoData.training), ("two", full), ("empty", training([]))] {
            try OpenedPictures.render("this-week-\(name)") { ThisWeekWidget(training: data).padding(20).background(Palette.background) }
        }
        try OpenedPictures.render("this-week-small") {
            ThisWeekWidget(training: full, size: .small).frame(width: 175).padding(20).background(Palette.background)
        }
        try OpenedPictures.render("this-week-ax5", typeSize: .accessibility5) { ThisWeekWidget(training: full).padding(20).background(Palette.background) }
        try OpenedPictures.render("this-week-page") {
            NavigationStack {
                OpenedPageBody(line: WeekPlanText.range("2026-10-05")) { ThisWeekContent(training: full, openLast: {}) }
                    .padding(20)
                    .background(alignment: .top) { OpenedLight(tint: .training) }
                    .background(Palette.background)
            }
            .frame(height: 1100)
            .environment(AppModel(demo: true))
        }
    }

    /// The app keeps a number with its unit by a no-break space.
    private func plain(_ text: String?) -> String? { text?.replacingOccurrences(of: "\u{a0}", with: " ") }
}
