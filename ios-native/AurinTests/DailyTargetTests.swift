import SwiftUI
import XCTest
@testable import Aurin

@MainActor
final class DailyTargetTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }
    override func tearDown() async throws { L10n.setLanguage("en") }

    private func at(_ hour: Int) -> Date { Calendar.current.date(bySettingHour: hour, minute: 0, second: 0, of: Date())! }

    func testTheNextEmptyMealWaitsAndTheRestIsLeft() throws {
        let food = DemoData.food
        let day = try XCTUnwrap(DailyTarget(food, now: at(16), today: food.date))
        XCTAssertEqual(day.left, 1_270)
        XCTAssertEqual(day.over, 0)
        XCTAssertEqual(day.slots.map(\.type), ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"])
        XCTAssertEqual(day.slots.filter(\.next).map(\.type), ["snack_pm"])
        XCTAssertEqual(day.slots.map { $0.kcal != nil }, [true, true, true, false, false])
        // At lunch time with lunch logged, the next empty one.
        XCTAssertEqual(try XCTUnwrap(DailyTarget(food, now: at(12), today: food.date)).slots.filter(\.next).map(\.type), ["snack_pm"])
        // A day gone by waits for nothing.
        XCTAssertTrue(try XCTUnwrap(DailyTarget(food, now: at(16), today: ISODay.shift(food.date, 1))).slots.allSatisfy { !$0.next })
        XCTAssertLessThanOrEqual(day.plate.count, DailyPlate.places.count)
    }

    func testThePartsAddUpToTheTarget() throws {
        let food = DemoData.food
        let parts = DailyTarget.parts(food.targetParts, week: 0)
        XCTAssertEqual(parts.map(\.kind), [.base, .done, .planned])
        XCTAssertEqual(parts.map(\.kcal).reduce(0, +), try XCTUnwrap(food.target))
        XCTAssertEqual(plain(parts[1].note), "42 min, 200 of 520 kcal counted")
        XCTAssertEqual(plain(parts[2].note), "Planned, 45 min")
        XCTAssertEqual(DailyTarget.parts(food.targetParts, week: -120).last?.kcal, -120)
        // A goal set by hand has no breakdown.
        XCTAssertTrue(DailyTarget.parts(nil, week: 0).isEmpty)
        // Without the single workouts their sums stand in.
        let sums = FoodSnapshot.TargetParts(base: 2_300, workouts: 200, planned: 0)
        XCTAssertEqual(DailyTarget.parts(sums, week: 0).map(\.kind), [.base, .done])
    }

    func testDotsAreTwoPercentEach() {
        XCTAssertEqual(MacroDots.filled(0), 0)
        XCTAssertEqual(MacroDots.filled(0.5), 25)
        XCTAssertEqual(MacroDots.filled(1.4), 50)
    }

    // MARK: Pictures

    func testPictures() throws {
        let food = DemoData.food
        try OpenedPictures.render("daily-target") { page(food) }
        try OpenedPictures.render("daily-target-over") { page(changed(food) { $0["kcal"] = 2_830 }) }
        try OpenedPictures.render("daily-target-empty") { page(changed(food) { day in
            day["kcal"] = 0
            day["meals"] = (day["meals"] as? [[String: Any]] ?? []).map { meal in meal.merging(["entries": [Any](), "kcal": NSNull()]) { $1 } }
        }) }
        try OpenedPictures.render("daily-target-ax5", typeSize: .accessibility5) { page(food) }
        try OpenedPictures.render("daily-target-page", height: 874) { NavigationStack { DailyTargetPage(food: food) }.environment(AppModel(demo: true)) }
        for code in ["de", "fr", "es", "cs"] {
            L10n.setLanguage(code)
            try OpenedPictures.render("daily-target-\(code)") { page(food) }
        }
    }

    /// The sample day with a part of its server answer changed.
    private func changed(_ food: FoodSnapshot, _ change: (inout [String: Any]) -> Void) -> FoodSnapshot {
        var json = (try? JSONSerialization.jsonObject(with: Data(DemoData.foodJSON.utf8))) as? [String: Any] ?? [:]
        change(&json)
        return (try? JSONDecoder().decode(FoodSnapshot.self, from: JSONSerialization.data(withJSONObject: json))) ?? food
    }

    private func page(_ food: FoodSnapshot) -> some View {
        OpenedPageBody(line: "Today, Thu, Oct 8") {
            if let target = DailyTarget(food, now: at(16), today: food.date) {
                DailyTargetContent(food: food, target: target, week: DemoData.foodWeek)
            }
        }
        .padding(.horizontal, PageGrid.margin)
        .padding(.vertical, 24)
        .background(alignment: .top) { OpenedLight(tint: .target) }
        .background(Palette.background)
        .environment(AppModel(demo: true))
    }

    /// The app keeps a number with its unit by a no-break space.
    private func plain(_ text: String?) -> String? { text?.replacingOccurrences(of: "\u{a0}", with: " ") }
}
