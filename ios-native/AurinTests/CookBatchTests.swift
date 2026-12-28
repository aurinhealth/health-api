import XCTest
@testable import Aurin

/// Who gets what from one pot, also when something is missing (CookBatch.swift).
final class CookBatchTests: XCTestCase {
    private func eaters(_ date: String, _ meal: String) -> [Eater] {
        [Eater(id: Eater.me, name: "Petr", base: 1.2, carb: 1.2), Eater(id: "l:1", name: "Marie", base: 1, carb: 1)]
    }

    private let dish: PlannedDish = {
        var d = PlannedDish(id: "chicken", title: "Chicken with green beans, cashews and rice", minutes: 41, kcal: 757, protein: 54, carbs: 79, fat: 25)
        d.freshSide = true
        d.batch = .init(cook: "2026-10-08", days: 3, covers: [.init(date: "2026-10-08", meal: "dinner"), .init(date: "2026-10-09", meal: "lunch"), .init(date: "2026-10-10", meal: "lunch")])
        return d
    }()

    private var batch: CookBatch { CookBatch.of(dish, date: "2026-10-08", meal: "dinner", eaters: eaters) }

    /// For the 6.6 servings of the batch; the rice is for tonight's 2.2.
    private let guide = CookGuide(id: "chicken", title: "Chicken", servings: 6.6, carbServings: 2.2, cookedPerServing: .init(dish: 280, carb: 180), ingredients: [
        .init(id: 0, k: "c", name: "Chicken breast", kind: "protein", grams: 990, exact: 990, per100: .init(kcal: 120, protein: 22.5, carbs: 0, fat: 2.6),
              instead: [.init(k: "t", name: "Turkey breast", per100: .init(kcal: 114, protein: 23.7, carbs: 0.1, fat: 1.5))]),
        .init(id: 1, k: "o", name: "Olive oil", kind: "fat", grams: 66, exact: 66, per100: .init(kcal: 884, protein: 0, carbs: 0, fat: 100)),
        .init(id: 2, k: "r", name: "Rice", kind: "carb", grams: 135, exact: 135),
        .init(id: 3, k: "n", name: "Cashews", kind: "extra", grams: 99, exact: 99)
    ], steps: [])

    /// Tofu instead of chicken: its soy is on the list, the meat's temperature is gone.
    func testSwapBringsItsAllergens() {
        var guide = guide
        guide.allergens = ["tree_nuts"]
        guide.mayContain = ["soy", "celery"]
        guide.steps = [.init(title: "Cook", lines: ["Fry."], ingredients: [0], heat: .init(celsius: 74, place: "thickest"))]
        let tofu = CookGuide.Instead(k: "extra:tofu_firm", name: "Tofu", allergens: ["soy"])
        let next = guide.adjusted([CookChange(ingredient: 0, kind: .swapped, instead: tofu)])
        XCTAssertEqual(next.allergens, ["tree_nuts", "soy"])
        XCTAssertEqual(next.mayContain, ["celery"])
        XCTAssertNil(next.steps[0].heat)
    }

    /// Turkey in place of a steak or pork: cooked through, never to the old temperature.
    func testPoultryIsCookedThrough() {
        var guide = guide
        guide.steps = [.init(title: "Get ready", lines: ["Trim."], ingredients: [0]),
                       .init(title: "Cook", lines: ["Fry to 63 °C in the thickest part."], ingredients: [0], heat: .init(celsius: 63, place: "thickest"))]
        let swap = CookChange(ingredient: 0, kind: .swapped, instead: .init(k: "usda_sr_legacy:171098", name: "Turkey breast"))
        let next = guide.adjusted([swap])
        XCTAssertNil(next.steps[0].heat)
        XCTAssertEqual(next.steps[1].heat?.celsius, 74)
        XCTAssertFalse(next.steps[1].lines.contains { $0.contains("63") })
        guide.steps[1].heat = nil
        XCTAssertEqual(guide.adjusted([swap]).steps[1].heat?.celsius, 74)
    }

    func testDividingABox() {
        let box = eaters("2026-10-09", "lunch")
        let mine = box.dividing(mine: 1.5, freshSide: true)
        XCTAssertEqual(mine.map(\.base).reduce(0, +), 2.2, accuracy: 0.001)
        XCTAssertEqual(mine[0].base, 1.8, accuracy: 0.001)
        XCTAssertEqual(mine[1].carb, 1)
        XCTAssertEqual(box.dividing(mine: 1, freshSide: true), box)
    }

    func testServings() {
        XCTAssertEqual(batch.servings, 6.6, accuracy: 0.001)
        XCTAssertEqual(batch.carbServings, 2.2, accuracy: 0.001)
        XCTAssertEqual(batch.plates, 6)
        XCTAssertEqual(batch.boxes.map(\.date), ["2026-10-09", "2026-10-10"])
        var pot = dish
        pot.freshSide = nil
        XCTAssertEqual(CookBatch.of(pot, date: "2026-10-08", meal: "dinner", eaters: eaters).carbServings, 6.6, accuracy: 0.001)
    }

    func testAwayTakesOnlyTheirServings() {
        let b = CookBatch.of(dish, date: "2026-10-08", meal: "dinner") { date, meal in
            date == "2026-10-09" ? [] : self.eaters(date, meal).filter { date != "2026-10-10" || $0.id != Eater.me }
        }
        XCTAssertEqual(b.meals.map(\.date), ["2026-10-08", "2026-10-10"])
        XCTAssertEqual(b.servings, 3.2, accuracy: 0.001)
    }

    func testBoxesFollowTheMealOpened() {
        XCTAssertEqual(CookBatch.of(dish, date: "2026-10-09", meal: "lunch", eaters: eaters).meals.count, 2)
    }

    func testLessMeatServesDinnerFirst() {
        // 700 g feeds 4.67 servings: tonight, Friday, nobody whole on Saturday.
        let out = batch.outcome(guide, changes: [.init(ingredient: 0, kind: .less, grams: 700)])
        XCTAssertEqual(out.note, .dinnerFirst)
        XCTAssertEqual(out.batch.meals.map(\.date), ["2026-10-08", "2026-10-09"])
        XCTAssertEqual(out.batch.servings, 4.4, accuracy: 0.001)
        // The beans-like foods go down with the servings, tonight's rice stays.
        XCTAssertEqual(out.grams[1]!, 44, accuracy: 0.1)
        XCTAssertEqual(out.grams[2]!, 135, accuracy: 0.1)
        XCTAssertEqual(out.grams[0]!, 660, accuracy: 0.1)
    }

    func testDinnerOnlyAndSmallerPortions() {
        XCTAssertEqual(batch.outcome(guide, changes: [.init(ingredient: 0, kind: .less, grams: 330)]).note, .dinnerOnly)
        let short = batch.outcome(guide, changes: [.init(ingredient: 0, kind: .less, grams: 165)])
        XCTAssertEqual(short.note, .smallerPortions)
        XCTAssertEqual(short.batch.meals.count, 1)
        XCTAssertEqual(short.batch.servings, 1.1, accuracy: 0.001)
        XCTAssertEqual(short.batch.meals[0].eaters[0].base / short.batch.meals[0].eaters[1].base, 1.2, accuracy: 0.001)
    }

    func testOnePersonOfABoxStillGetsIt() {
        // 600 g is 4 servings: tonight (2.2) and Petr's Friday box (1.2).
        let out = batch.outcome(guide, changes: [.init(ingredient: 0, kind: .less, grams: 600)])
        XCTAssertEqual(out.batch.meals.last?.eaters.map(\.name), ["Petr"])
    }

    func testSideAndFat() {
        let rice = batch.outcome(guide, changes: [.init(ingredient: 2, kind: .less, grams: 67.5)])
        XCTAssertEqual(rice.note, .shareSide)
        XCTAssertEqual(rice.batch.servings, 6.6, accuracy: 0.001)
        XCTAssertEqual(rice.grams[2]!, 67.5, accuracy: 0.1)
        let oil = batch.outcome(guide, changes: [.init(ingredient: 1, kind: .less, grams: 30)])
        XCTAssertEqual(oil.note, .keepPortions)
        XCTAssertEqual(oil.grams[1]!, 30, accuracy: 0.1)
        XCTAssertEqual(batch.outcome(guide, changes: [.init(ingredient: 3, kind: .none)]).grams[3], 0)
    }

    func testNutritionAfterASwap() throws {
        let turkey = CookChange(ingredient: 0, kind: .swapped, instead: guide.ingredients[0].instead[0])
        let n = try XCTUnwrap(CookBatch.nutrition(dish, guide: guide, batch: batch, changes: [turkey]))
        XCTAssertEqual(n.kcal, 748, accuracy: 0.5)
        XCTAssertEqual(n.protein, 55.8, accuracy: 0.1)
        // Rice has no values here, so there is no number to show.
        XCTAssertNil(CookBatch.nutrition(dish, guide: guide, batch: batch, changes: [.init(ingredient: 2, kind: .none)]))
    }

    func testShoppingCountsAPotOnce() {
        var box = dish
        box.batch?.leftover = true
        let toast = SimpleMeal(id: "s:toast", title: "Toast", foods: [.init(k: "b", name: "Bread", grams: 80)])
        func day(_ date: String, _ meals: [FoodSnapshot.Meal]) -> FoodSnapshot {
            let none = FoodSnapshot.Amount(eaten: nil, target: nil)
            return FoodSnapshot(date: date, kcal: nil, target: nil, trainingBonus: nil, sentence: nil, macros: .init(carbs: none, protein: none, fat: none),
                                meals: meals, water: .init(ml: nil, target: nil, entries: 0))
        }
        func meal(_ type: String, dish: PlannedDish? = nil, simple: SimpleMeal? = nil) -> FoodSnapshot.Meal {
            FoodSnapshot.Meal(type: type, label: type, time: "12:00", kcal: nil, entries: [], suggestion: nil, recipe: dish, simple: simple)
        }
        let week = MealWeek(start: "2026-10-05", days: [
            day("2026-10-07", [meal("breakfast", simple: toast)]),
            day("2026-10-08", [meal("breakfast", simple: toast), meal("dinner", dish: dish)]),
            day("2026-10-09", [meal("breakfast", simple: toast), meal("lunch", dish: box)])
        ])
        let request = MealShopping.request(week, today: "2026-10-08", logged: { _ in false }) { date, meal in
            meal == "breakfast" ? [Eater(id: Eater.me, name: "", base: 1, carb: 1)] : self.eaters(date, meal)
        }
        XCTAssertEqual(request.dishes.count, 1)
        XCTAssertEqual(request.dishes[0].servings, 6.6, accuracy: 0.001)
        XCTAssertEqual(request.dishes[0].carb, 6.6, accuracy: 0.001)
        XCTAssertEqual(request.dishes[0].todayCarb, 2.2, accuracy: 0.001)
        XCTAssertEqual(request.foods, [.init(k: "b", grams: 80, today: true), .init(k: "b", grams: 80, today: false)])
    }
}
