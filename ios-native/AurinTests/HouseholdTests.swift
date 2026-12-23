import XCTest
@testable import Aurin

/// The meal plan around the pot: whose turn it is, what the days cover and where links lead.
@MainActor
final class HouseholdTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "household-tests"

    override func setUp() async throws {
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() async throws { defaults.removePersistentDomain(forName: suite) }

    private func week(lunchBox: Bool = true) throws -> MealWeek {
        let covers = #"[{"date":"2026-10-08","meal":"dinner"},{"date":"2026-10-09","meal":"lunch"}]"#
        func pot(_ box: Bool) -> String { #"{"id":"pot","title":"Pot","kind":"batch","kcal":700,"protein":50,"carbs":80,"fat":20,"batch":{"cook":"2026-10-08","days":2,"covers":\#(covers),"leftover":\#(box)}}"# }
        let quick = #"{"id":"quick","title":"Quick","kind":"quick"}"#
        func meal(_ type: String, _ dish: String) -> String { #"{"type":"\#(type)","label":"\#(type)","time":"12:00","kcal":0,"entries":[],"suggestion":null,"recipe":\#(dish)}"# }
        func day(_ date: String, _ meals: [String]) -> String {
            #"{"date":"\#(date)","target":2500,"macros":{"carbs":{},"protein":{},"fat":{}},"water":{"entries":0},"meals":[\#(meals.joined(separator: ","))]}"#
        }
        let days = [day("2026-10-08", [meal("dinner", pot(false))]), day("2026-10-09", [meal("lunch", lunchBox ? pot(true) : quick), meal("dinner", quick)])]
        return try JSONDecoder().decode(MealWeek.self, from: Data(#"{"start":"2026-10-05","cooking":{"days":[3]},"days":[\#(days.joined(separator: ","))]}"#.utf8))
    }

    private func store(_ week: MealWeek) -> MealPlanStore {
        let store = MealPlanStore(people: HouseholdPeople(defaults: defaults), defaults: defaults)
        store.show(week)
        return store
    }

    func testBoxMovedToDinnerTradesPlaces() throws {
        let store = store(try week())
        XCTAssertTrue(store.canMove("2026-10-09"))
        store.eat("2026-10-09", atDinner: true, share: 1)
        let meals = try XCTUnwrap(store.day("2026-10-09")?.meals)
        XCTAssertEqual(meals.map(\.type), ["lunch", "dinner"])
        XCTAssertEqual(meals.compactMap { $0.recipe?.id }, ["quick", "pot"])
        store.eat("2026-10-09", atDinner: false, share: 1)
        XCTAssertEqual(store.day("2026-10-09")?.meals.compactMap { $0.recipe?.id }, ["pot", "quick"])
        XCTAssertFalse(self.store(try week(lunchBox: false)).canMove("2026-10-09"))
    }

    func testEveryoneAtTheTableAndTheOnesAway() throws {
        let store = store(try week())
        let child = HouseholdPerson(name: "Tom", child: true, age: .from7, avoid: ["fish"])
        store.people.put(child)
        XCTAssertEqual(store.eaters("2026-10-08", "dinner").map(\.base), [1, 0.7])
        // Breakfast is planned for the user only.
        XCTAssertEqual(store.eaters("2026-10-08", "breakfast").map(\.id), [Eater.me])
        store.people.away = [AwayDates(from: "2026-10-08", to: "2026-10-08", who: [Eater.me])]
        XCTAssertEqual(store.eaters("2026-10-08", "dinner").map(\.name), ["Tom"])
        XCTAssertEqual(HouseholdPeople.avoidHeader(defaults), "fish")
        store.people.remove(child)
        XCTAssertNil(HouseholdPeople.avoidHeader(defaults))
    }

    func testBatchDaysAndCounts() throws {
        let store = store(try week())
        XCTAssertEqual(store.cookDates, ["2026-10-08"])
        XCTAssertEqual(store.batchDays("2026-10-08"), ["2026-10-08", "2026-10-09"])
        XCTAssertEqual(store.counts.batches, 1)
        XCTAssertEqual(store.counts.quick, 1)
    }

    func testDaysNoPotCovers() {
        // Thursday and Sunday: only Wednesday is left.
        XCTAssertEqual(MealPlanSettings.uncovered([3, 6]), [2])
        XCTAssertEqual(MealPlanSettings.uncovered(Array(0..<7)), [])
        XCTAssertEqual(MealPlanSettings.uncovered([]), [])
    }

    func testTwoMealsStay() {
        let plan = MealPlanSettings()
        plan.draft = true
        plan.toggleMeal(.snacks)
        plan.toggleMeal(.breakfast)
        XCTAssertEqual(plan.meals, ["lunch", "dinner"])
        plan.toggleMeal(.lunch)
        XCTAssertEqual(plan.meals, ["lunch", "dinner"])
    }

    func testTimerSurvivesPauseAndAnotherMinute() throws {
        let batch = CookBatch(dishId: "pot", meals: [], freshSide: false)
        let guide = CookGuide(id: "pot", title: "Pot", servings: 1, carbServings: 1, cookedPerServing: .init(dish: 1, carb: 0), ingredients: [], steps: [])
        let now = CookingNow(defaults: defaults, notifies: false)
        now.start(CookSession(dish: PlannedDish(id: "pot", title: "Pot"), date: "2026-10-08", meal: "dinner", planned: batch, plannedGuide: guide, guide: guide))
        now.startTimer("Rice", seconds: 600, step: 0)
        let id = try XCTUnwrap(now.session?.timers.first?.id)
        now.pause(id)
        now.addMinute(id)
        XCTAssertEqual(try XCTUnwrap(now.session?.timers.first?.left), 660, accuracy: 2)
        // The pot is still on after the app was closed.
        XCTAssertEqual(CookingNow(defaults: defaults, notifies: false).session?.timers.first?.id, id)
        now.stop()
        XCTAssertNil(CookingNow(defaults: defaults, notifies: false).session)
    }

    func testInviteLinks() {
        XCTAssertEqual(AppRoute(url: URL(string: "https://aurin.health/h/abcdefgh12345678")!), .householdInvite("abcdefgh12345678"))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/household/abcdefgh12345678")!), .householdInvite("abcdefgh12345678"))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/meals")!), .mealWeek)
        XCTAssertNil(AppRoute(url: URL(string: "https://aurin.health/h/..%2Fx")!))
    }
}
