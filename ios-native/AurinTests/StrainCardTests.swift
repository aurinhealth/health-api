import SwiftUI
import XCTest
@testable import Aurin

/// The top card of Strain (approved screen `strain`): what it says in each
/// state, that its numbers add up and that its labels never cover the arc.
/// The pictures (strain-card-*) stand next to the approved ones.
@MainActor
final class StrainCardTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    // MARK: The approved states

    private static let target = 10.3...13.3
    private static let run = StrainDay.Part(title: "Run", value: 7.1)
    private static let rest = StrainDay.Part(title: "Daily movement", value: 1.3)
    private static func gym(_ value: Double) -> StrainDay.Part { StrainDay.Part(title: "Gym", value: value) }

    private static let states: [(name: String, day: StrainDay, note: String)] = [
        ("morning", StrainDay(score: 8.4, target: target, planned: 4, plannedSports: ["strength"], parts: [run, rest]), "Within target after the gym"),
        ("done", StrainDay(score: 12.4, target: target, parts: [run, gym(4), rest]), "Within target"),
        ("zero", StrainDay(score: 0, target: target), "No strain recorded yet"),
        ("over", StrainDay(score: 15, target: target, parts: [run, gym(6.6), rest]), "1.7 above target"),
        ("noplan", StrainDay(score: 8.4, target: target, parts: [run, rest]), "Below target")
    ]

    func testEveryStateSaysItsLine() {
        for state in Self.states { XCTAssertEqual(state.day.note, state.note, state.name) }
        XCTAssertEqual(Self.states.filter { $0.day.within }.map { $0.name }, ["done"])
        XCTAssertEqual(Self.states[0].day.planText, "Gym 12.4")
        XCTAssertEqual(Self.states[0].day.targetText, "Target 10.3–13.3")
        XCTAssertEqual(Self.states[0].day.spoken, "Strain 8.4 of 21. target 10.3 to 13.3. Below target. Within target after the gym, Gym 12.4")
    }

    /// The server adds the workouts and the steps on one curve: after 60 TSS a
    /// day at 8.4 ends at 14.5, not at 8.4 + 10.2.
    func testAWorkoutAddsLessToABusierDay() {
        XCTAssertEqual(StrainDetailContent.strain(adding: 60, to: 0), StrainDetailContent.strain(tss: 60), accuracy: 0.001)
        XCTAssertEqual(8.4 + StrainDetailContent.strain(adding: 60, to: 8.4), 14.53, accuracy: 0.01)
        XCTAssertEqual(StrainDetailContent.strain(tss: 40) + StrainDetailContent.strain(adding: 60, to: StrainDetailContent.strain(tss: 40)),
                       StrainDetailContent.strain(tss: 100), accuracy: 0.001)
        XCTAssertEqual(StrainDetailContent.strain(adding: 0, to: 8.4), 0)
        XCTAssertEqual(StrainDetailContent.strain(adding: 60, to: 21), 0)
    }

    /// Already above the target: the workout ahead is not what takes the day there.
    func testADayAboveItsTargetSaysSoWithAPlanAhead() {
        let day = StrainDay(score: 15, target: Self.target, planned: 2, plannedSports: ["strength"])
        XCTAssertEqual(day.note, "1.7 above target")
        XCTAssertEqual(day.planText, "Gym 17.0")
        XCTAssertFalse(day.within)
    }

    func testAPastDayWithoutStrain() {
        XCTAssertEqual(StrainDay(score: 0, past: true).note, "No strain recorded")
        XCTAssertEqual(StrainDay(score: 0).note, "No strain recorded yet")
    }

    func testThePlanMayMissTheTarget() {
        func note(_ planned: Double, _ sports: [String]) -> String? {
            StrainDay(score: 8.4, target: Self.target, planned: planned, plannedSports: sports).note
        }
        XCTAssertEqual(note(1, ["swim"]), "Below target after the swim")
        XCTAssertEqual(note(7, ["ride"]), "Above target after the ride")
        XCTAssertEqual(note(3, ["ride", "run"]), "Within target after today’s plan")
        // Two of one sport are not "the ride".
        XCTAssertEqual(note(3, ["ride", "ride"]), "Within target after today’s plan")
        XCTAssertEqual(StrainDay(score: 8.4, planned: 3, plannedSports: ["ride", "run"]).planText, "Plan 11.4")
        XCTAssertEqual(StrainDay(score: 8.4, planned: 3, plannedSports: ["other"]).planText, "Plan 11.4")
    }

    /// The words follow the shown numbers: 13.34 reads 13.3, the target's end.
    func testTheEdgesOfTheTarget() {
        XCTAssertEqual(StrainDay(score: 13.34, target: Self.target).note, "Within target")
        XCTAssertEqual(StrainDay(score: 10.26, target: Self.target).note, "Within target")
        XCTAssertEqual(StrainDay(score: 8.4, target: Self.target, planned: 4.94, plannedSports: ["run"]).note, "Within target after the run")
        XCTAssertEqual(StrainDay(score: 20, planned: 5).estimate, 21)
    }

    func testWithoutATarget() {
        let day = StrainDay(score: 8.4)
        XCTAssertNil(day.note)
        XCTAssertNil(day.targetText)
        XCTAssertFalse(day.within)
        XCTAssertEqual(StrainDay(score: 0).note, "No strain recorded yet")
    }

    // MARK: What it is made of

    private func session(_ sport: String, tss: Double?) -> WeekSession {
        WeekSession(id: sport, kind: "activity", status: "done", date: "2026-10-08", time: nil, title: sport, sport: sport, minutes: 40, tss: tss, activityId: sport, eventId: nil)
    }

    func testThePartsAddUpInTheAppsOrder() {
        let parts = StrainDay.parts(score: 12.4, training: 11.1, done: [session("strength", tss: 31), session("yoga", tss: 7), session("run", tss: 52), session("ride", tss: 17)])
        XCTAssertEqual(parts.map(\.title), ["Ride", "Run", "Gym", "Other", "Daily movement"])
        XCTAssertEqual(parts.map(\.value).reduce(0, +), 12.4, accuracy: 0.001)
        for part in parts { XCTAssertEqual(part.value * 10, (part.value * 10).rounded(), accuracy: 0.0001) }
        for (score, training) in [(8.4, 7.1), (9.9, 3.33), (20.7, 20.7), (0.3, 0.1)] {
            let two = StrainDay.parts(score: score, training: training, done: [session("run", tss: 40), session("swim", tss: 23)])
            XCTAssertEqual(two.map(\.value).reduce(0, +), score, accuracy: 0.001, "\(score)")
        }
    }

    func testNoPartsWithoutAWorkoutsLoad() {
        XCTAssertTrue(StrainDay.parts(score: 3.1, training: 0, done: []).isEmpty)
        XCTAssertTrue(StrainDay.parts(score: 3.1, training: 0, done: [session("run", tss: nil)]).isEmpty)
    }

    // MARK: The labels

    /// Every target and plan of the scale, at normal and at large text: no label
    /// leaves the card, covers the arc or lies over the other one.
    func testLabelsNeverCoverTheArc() {
        for width in [335.0, 362, 440] {
            let arc = StrainArc(width: width)
            let edge = stride(from: 0.0, through: 21, by: 0.1).map { arc.point($0, offset: arc.thickness / 2) }
            func clear(_ r: CGRect) -> Bool {
                r.minX >= 0 && r.maxX <= width && r.minY >= 0 && !edge.contains { r.contains($0) }
            }
            for (target, plan) in [(CGSize(width: 121, height: 18), CGSize(width: 66, height: 18)), (CGSize(width: 170, height: 26), CGSize(width: 180, height: 26))] {
                for low in stride(from: 1.0, through: 18, by: 1) {
                    let over = arc.targetLabel(target, target: low...min(low + 3, 20))
                    XCTAssertTrue(clear(over), "target \(low) at \(width)")
                    for score in stride(from: 0.0, through: 18, by: 3) {
                        for estimate in stride(from: score + 0.5, through: 21, by: 1) {
                            let both = arc.labels(target: (target, low...min(low + 3, 20)), plan: (plan, estimate), score: score)
                            guard let label = both.plan, let over = both.target else { continue }
                            XCTAssertTrue(clear(label.frame) && clear(over) && !label.frame.intersects(over), "plan \(estimate) over \(low) at \(width)")
                        }
                    }
                }
            }
        }
    }

    /// The approved morning keeps its label on the arc, right of the circle.
    func testTheApprovedLabelStaysOnTheArc() throws {
        let labels = StrainArcLabels(day: Self.states[0].day, width: 354, typeSize: .large)
        let plan = try XCTUnwrap(labels.plan)
        XCTAssertGreaterThan(plan.frame.minX, StrainArc(width: 354).point(12.4).x)
        XCTAssertEqual(plan.leader.count, 3)
    }

    /// An ordinary day ending in its target names the plan on the arc.
    func testAPlanInTheTargetHasItsLabel() {
        for (score, estimate, range) in [(8.0, 10.5, 10.0...13.0), (4, 12.5, 12...15), (0, 7.4, 6.8...9.8), (8.4, 12.4, 10.3...13.3), (6, 11, 9...12)] {
            for width in [335.0, 362, 398] {
                let day = StrainDay(score: score, target: range, planned: estimate - score, plannedSports: ["strength"])
                XCTAssertNotNil(StrainArcLabels(day: day, width: width, typeSize: .large).plan, "\(estimate) in \(range)")
            }
        }
    }

    // MARK: The opening

    func testTheSunClimbsThenTheTargetAndThePlanShow() {
        func value(_ left: Double, from: Double = 0) -> Double {
            StrainArcDrawing(day: Self.states[1].day, from: from, first: true, left: left).value
        }
        XCTAssertEqual(value(1), 0, accuracy: 0.001)
        XCTAssertEqual(value(1, from: 8.4), 8.4, accuracy: 0.001)
        XCTAssertGreaterThan(value(0.7), 6)
        // The sun is up before the target and the plan fade in.
        XCTAssertEqual(value(0.44), 12.4, accuracy: 0.001)
        XCTAssertEqual(value(0), 12.4, accuracy: 0.001)
    }

    // MARK: Pictures

    func testPictures() throws {
        for state in Self.states { try render("strain-card-\(state.name)", StrainCard(day: state.day)) }
        try render("strain-card-large", VStack(spacing: 20) {
            StrainCard(day: Self.states[0].day)
            StrainCard(day: Self.states[1].day)
        }, typeSize: .accessibility1)
        try render("strain-card-other", VStack(spacing: 20) {
            StrainCard(day: StrainDay(score: 0, target: 6.8...9.8, planned: 7.4, plannedSports: ["ride"]))
            StrainCard(day: StrainDay(score: 4.2, target: 13...16, planned: 11.6, plannedSports: ["swim", "run"]))
            StrainCard(day: StrainDay(score: 18.9, target: 1.5...4.5, parts: StrainDay.parts(score: 18.9, training: 17.2, done: [
                session("strength", tss: 40), session("swim", tss: 40), session("run", tss: 50), session("ride", tss: 60)
            ])))
            StrainCard(day: StrainDay(score: 8.4))
        })
        try render("strain-card-duo", StrainCard(day: Self.states[0].day), width: 951)
        L10n.setLanguage("de")
        try render("strain-card-de", StrainCard(day: StrainDay(score: 8.4, target: Self.target, planned: 4, plannedSports: ["strength"], parts: [
            .init(title: "Laufen", value: 7.1), .init(title: "Alltagsbewegung", value: 1.3)
        ])), typeSize: .xxxLarge)
    }

    /// The whole page on the sample day, and on a past day.
    func testPage() throws {
        for past in [false, true] {
            try render(past ? "strain-page-past" : "strain-page",
                       StrainDetailContent(today: DemoData.today, training: DemoData.training, past: past).environment(AppModel(demo: true)))
        }
    }

    private func render(_ name: String, _ content: some View, width: CGFloat = 402, typeSize: DynamicTypeSize = .large) throws {
        let path = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"]
        let folder = path.map { URL(fileURLWithPath: $0) } ?? FileManager.default.temporaryDirectory.appending(path: "snapshots")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let scene = try XCTUnwrap(ProStore.anchorScene())
        for (suffix, style) in [("light", UIUserInterfaceStyle.light), ("dark", .dark)] {
            let view = content
                .padding(20)
                .frame(width: width)
                .background { ScreenBackground(glow: Palette.Glow.today) }
                .environment(\.strainCardMoves, false)
                .environment(\.locale, L10n.locale)
                .dynamicTypeSize(typeSize)
            let controller = UIHostingController(rootView: view)
            controller.safeAreaRegions = []
            controller.overrideUserInterfaceStyle = style
            // A first pass at the real width: the card knows only then whether the plan goes under the picture.
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 2000)
            controller.view.layoutIfNeeded()
            let fitted = controller.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
            let size = CGSize(width: width, height: min(ceil(fitted), 4000))
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: size)
            window.rootViewController = controller
            window.isHidden = false
            controller.view.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.3))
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
