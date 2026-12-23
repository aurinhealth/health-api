import SwiftUI
import XCTest
@testable import Aurin

/// Patterns (approved screen `patterns`): the order, what counts as clear and
/// how far a habit stands from the middle. The pictures (patterns-*) stand next to the approved ones.
@MainActor
final class PatternsTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        UserDefaults.standard.removeObject(forKey: WidgetLayoutStore.patternsRemovedKey)
    }

    private func habit(_ name: String, _ effect: Int, _ yes: Int, _ no: Int) -> JournalImpact.Ranked {
        JournalImpact.Ranked(key: name, name: name, icon: "circle", effect: effect, yes: yes, no: no)
    }

    /// The approved ten habits.
    private var approved: JournalImpact {
        JournalImpact(metric: "readiness", items: [
            habit("Sauna", 11, 9, 54), habit("Alcohol", -17, 11, 52), habit("Regular bedtime", 8, 38, 25), habit("Late dinner", -9, 14, 49),
            habit("Morning light", 6, 31, 32), habit("Evening training", -5, 12, 51), habit("Phone in bed", 1, 27, 36), habit("Coffee after 14:00", -2, 16, 47)
        ], waiting: [
            JournalImpact.Waiting(key: "s", name: "Stretching", icon: "circle", yes: 3, no: 60, text: "2 more days with this habit"),
            JournalImpact.Waiting(key: "n", name: "Nap", icon: "circle", yes: 4, no: 59, text: "1 more day with this habit")
        ])
    }

    func testTheOrderAndTheCount() {
        let patterns = Patterns(approved)
        XCTAssertEqual(patterns.ranked.map(\.effect), [-17, -9, -5, 6, 8, 11])
        XCTAssertEqual(patterns.unclear.map(\.name), ["Phone in bed", "Coffee after 14:00"])
        XCTAssertEqual(patterns.summary, "6 clear links, 10 habits tracked")
        XCTAssertEqual(patterns.strongest.map(\.effect), [-17, -9, 8, 11])
    }

    func testFewHabits() {
        let one = Patterns(JournalImpact(metric: "readiness", items: [habit("Sauna", 11, 9, 54)], waiting: []))
        XCTAssertEqual(one.summary, "1 clear link, 1 habit tracked")
        XCTAssertEqual(one.strongest.count, 1)
        // Only better ones: two of them, never a worse one made up.
        let better = Patterns(JournalImpact(metric: "readiness", items: (5...10).map { habit("h\($0)", $0, 9, 9) }, waiting: []))
        XCTAssertEqual(better.strongest.map(\.effect), [9, 10])
        XCTAssertEqual(Patterns(JournalImpact(metric: "readiness", items: [], waiting: [])).summary, "No clear links yet, 0 habits tracked")
    }

    func testTheStrongestReachesTheEnd() {
        let items = Patterns(approved).ranked
        XCTAssertEqual(PatternsCurve.reach(items[0], in: items), -1)
        XCTAssertEqual(PatternsCurve.reach(items[5], in: items), 11 / 17, accuracy: 0.001)
    }

    /// Health gets the card last, once, and a removed one doesn't come back.
    func testTheCardOnHealth() {
        let old = #"[{"kind":"body","size":"medium"},{"kind":"journal","size":"medium"}]"#
        XCTAssertEqual(WidgetLayoutStore.decode(old, panel: .health).filter { $0.kind == .patterns }.count, 1)
        XCTAssertEqual(WidgetLayoutStore.decode("", panel: .health).last?.kind, .patterns)
        XCTAssertFalse(WidgetLayoutStore.decode("", panel: .today).contains { $0.kind == .patterns })
        UserDefaults.standard.set(true, forKey: WidgetLayoutStore.patternsRemovedKey)
        XCTAssertFalse(WidgetLayoutStore.decode(old, panel: .health).contains { $0.kind == .patterns })
    }

    func testPictures() throws {
        try OpenedPictures.render("patterns-widget") { PatternsWidget(impact: approved).padding(20).background(Palette.background) }
        try OpenedPictures.render("patterns-page") { page(approved) }
        try OpenedPictures.render("patterns-page-ax5", typeSize: .accessibility5) { page(approved) }
        try OpenedPictures.render("patterns-page-empty") { page(JournalImpact(metric: "readiness", items: [], waiting: approved.waiting)) }
        L10n.setLanguage("de")
        try OpenedPictures.render("patterns-page-de") { page(approved) }
    }

    private func page(_ impact: JournalImpact) -> some View {
        OpenedPageBody(line: L10n.pick("Deník, posledních 90 dní", "Journal, last 90 days")) {
            PatternsContent(metric: .constant("readiness"), impact: impact, error: nil)
        }
        .padding(20)
        .background(alignment: .top) { OpenedLight(tint: .patterns) }
        .background(Palette.background)
        .environment(AppModel(demo: true))
    }
}
