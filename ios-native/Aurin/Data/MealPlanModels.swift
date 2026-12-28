import Foundation

/// A dish the server planned for a meal (src/cook-plan.js), or offers for Swap.
struct PlannedDish: Codable, Equatable, Hashable, Identifiable {
    let id: String
    let title: String
    var minutes: Int? = nil
    var kcal: Double? = nil
    var protein: Double? = nil
    var carbs: Double? = nil
    var fat: Double? = nil
    var saved: Bool? = nil
    /// The heaviest foods, for the dish's picture.
    var plate: [String]? = nil
    /// The day and meal the dish is stored under: a lunch from a batch points at the cook day's dinner.
    var plan: String? = nil
    var planMeal: String? = nil
    /// The side is cooked on its own: the boxes of a batch get it fresh each day.
    var freshSide: Bool? = nil
    /// "batch", "quick" or "recipe".
    var kind: String? = nil
    var batch: Batch? = nil
    var portion: Portion? = nil
    var partnerPortions: [PartnerPortion]? = nil
    /// The meal is logged or gone; the dish is only the way back to its recipe.
    var done: Bool? = nil

    struct Batch: Codable, Equatable, Hashable {
        let cook: String
        let days: Int
        /// nil from a plan made before the cook days.
        var covers: [Cover]? = nil
        /// This meal comes from the fridge.
        var leftover: Bool? = nil
    }

    struct Cover: Codable, Equatable, Hashable {
        let date: String
        let meal: String
    }

    /// Today's portion (src/meal-plan.js portion): the carb side's factor or the whole dish's.
    struct Portion: Codable, Equatable, Hashable {
        var side: Double? = nil
        var whole: Double? = nil
        var kcal: Double? = nil
        var carbs: Double? = nil
        var protein: Double? = nil
        var fat: Double? = nil
        var short: Bool? = nil
        var reason: String? = nil
    }

    /// How much of the dish a linked partner eats: factors only, nothing about their body.
    struct PartnerPortion: Codable, Equatable, Hashable {
        let name: String
        let base: Double
        let carb: Double
        var estimated: Bool? = nil
    }

    var eatKcal: Double? { portion?.kcal ?? kcal }
    var eatCarbs: Double? { portion?.carbs ?? carbs }
    var eatProtein: Double? { portion?.protein ?? protein }
    var eatFat: Double? { portion?.fat ?? fat }
    /// How many of the recipe's servings the user eats of the dish and of its carb side.
    var myBase: Double { portion?.whole ?? 1 }
    var myCarb: Double { portion?.whole ?? portion?.side ?? 1 }

    /// The dish with my part of the box: its numbers times `share`, the plan's servings as they were.
    func sized(_ share: Double) -> PlannedDish {
        var dish = self, part = portion ?? Portion()
        part.kcal = eatKcal.map { $0 * share }
        part.protein = eatProtein.map { $0 * share }
        part.carbs = eatCarbs.map { $0 * share }
        part.fat = eatFat.map { $0 * share }
        dish.portion = part
        return dish
    }
}

/// A meal of plain foods for one portion (src/simple-meals.js).
struct SimpleMeal: Codable, Equatable, Hashable, Identifiable {
    let id: String
    let title: String
    var minutes: Int? = nil
    var steps: String? = nil
    let foods: [Food]
    var allergens: [String]? = nil
    var mayContain: [String]? = nil
    var kcal: Double? = nil
    var carbs: Double? = nil
    var protein: Double? = nil
    var fat: Double? = nil
    var plan: String? = nil
    var planMeal: String? = nil

    struct Food: Codable, Equatable, Hashable, Identifiable {
        let k: String
        let name: String
        var en: String? = nil
        let grams: Double
        var unit: String? = nil
        var kcal: Double? = nil
        var carbs: Double? = nil
        var protein: Double? = nil
        var fat: Double? = nil
        var id: String { k }

        /// The food to log: its values for 100 g, so another amount can be set later.
        var product: FoodProduct {
            let by = grams > 0 ? 100 / grams : 0
            var p = FoodProduct(name: name, calories_100g: kcal.map { $0 * by }, protein_100g: protein.map { $0 * by },
                                carbs_100g: carbs.map { $0 * by }, fat_100g: fat.map { $0 * by }, nutrition_basis: unit == "ml" ? "ml" : "g")
            p.catalog_key = k
            return p
        }
    }
}

/// The plan's setup as Food needs it; `days` is nil until the user chose when they cook.
struct CookSetup: Codable, Equatable {
    /// Monday 0 to Sunday 6.
    var days: [Int]? = nil
    /// This week only: a cook day's date → the day it moved to.
    var moves: [String: String]? = nil
    var meals: [String]? = nil
}

/// A ride, run, swim or gym session among the day's meals (src/food-workouts.js).
struct FoodWorkout: Codable, Equatable, Identifiable {
    let id: String
    let title: String
    var sport: String? = nil
    var status: String? = nil
    var minutes: Double? = nil
    let time: String
    var fuel: Fuel? = nil

    struct Fuel: Codable, Equatable {
        var eatKcal: Double? = nil
        var carbsPerHour: Double? = nil
        var eatKcalPerHour: Double? = nil
        var drinkMlPerHour: Double? = nil
    }
}

/// GET /app/api/food/week-plan: seven days as Food shows them, with their dishes.
struct MealWeek: Decodable, Equatable {
    let start: String
    /// How many Aurin accounts share the plan.
    var household: Int? = nil
    var cooking: CookSetup? = nil
    /// Pausing the health data cleared "I don't eat": no recipes until the user checks the list.
    var avoidCheck: Bool? = nil
    var days: [FoodSnapshot]

    func day(_ date: String) -> FoodSnapshot? { days.first { $0.date == date } }
    func meal(_ date: String, _ type: String) -> FoodSnapshot.Meal? { day(date)?.meals.first { $0.type == type } }

    /// The week with foods logged or taken away on the phone since it loaded.
    func logging(_ foods: [OutboxOverlay]) -> MealWeek {
        var week = self
        for food in foods {
            guard let id = food.id, let d = week.days.firstIndex(where: { $0.date == food.date }) else { continue }
            switch food.kind {
            case .food:
                guard let m = week.days[d].meals.firstIndex(where: { $0.type == food.meal }), !week.days[d].meals[m].entries.contains(where: { $0.id == id }) else { continue }
                week.days[d].meals[m].entries.append(FoodSnapshot.Entry(id: id, name: food.name ?? "", time: food.time, meal: food.meal ?? "", kcal: food.kcal, protein: food.protein,
                                                                        carbs: food.carbs, fat: food.fat, amount: nil, brand: nil))
                week.days[d].meals[m].kcal = (week.days[d].meals[m].kcal ?? 0) + (food.kcal ?? 0)
            case .removeFood:
                for m in week.days[d].meals.indices {
                    guard let e = week.days[d].meals[m].entries.firstIndex(where: { $0.id == id }) else { continue }
                    let gone = week.days[d].meals[m].entries.remove(at: e)
                    week.days[d].meals[m].kcal = max(0, (week.days[d].meals[m].kcal ?? 0) - (gone.kcal ?? 0))
                }
            default: break
            }
        }
        return week
    }
}

/// GET /app/api/recipes/<id>/cook: ingredients and steps for the servings being cooked (src/cook-guide.js).
struct CookGuide: Codable, Equatable {
    let id: String
    let title: String
    let servings: Double
    let carbServings: Double
    var minutes: Int? = nil
    var allergens: [String] = []
    /// Allergens some brands of its ingredients have.
    var mayContain: [String]? = nil
    /// At least twice the recipe: more pans or a bigger pot.
    var bigger: Bool? = nil
    let cookedPerServing: Cooked
    var ingredients: [Ingredient]
    var steps: [Step]
    var storage: String? = nil
    var fridgeDays: Int? = nil
    var freezer: Bool? = nil
    var reheat: Bool? = nil

    struct Cooked: Codable, Equatable {
        let dish: Double
        let carb: Double
    }

    struct Ingredient: Codable, Equatable, Identifiable {
        let id: Int
        var k: String? = nil
        var name: String
        var en: String? = nil
        var role: String? = nil
        /// protein, main, carb, fat or extra: what having less of it means (CookBatch.missing).
        var kind: String
        var grams: Double
        var exact: Double
        var toTaste: Bool? = nil
        var dry: Bool? = nil
        var cookedYield: Double? = nil
        var count: Double? = nil
        var unitKey: String? = nil
        var gramPerUnit: Double? = nil
        var per100: Per100? = nil
        var instead: [Instead] = []
    }

    struct Per100: Codable, Equatable {
        let kcal: Double
        let protein: Double
        let carbs: Double
        let fat: Double
    }

    struct Instead: Codable, Equatable, Identifiable {
        let k: String
        let name: String
        var per100: Per100? = nil
        /// What it brings to the dish (soy in tofu).
        var allergens: [String]? = nil
        var id: String { k }
    }

    struct Step: Codable, Equatable {
        var phase: String? = nil
        let title: String
        var minutes: Int? = nil
        var lines: [String]
        var ingredients: [Int]
        var timers: [StepTimer] = []
        var heat: Heat? = nil
    }

    struct StepTimer: Codable, Equatable {
        let seconds: Int
        var until: Int? = nil
        var eachSide: Bool? = nil
        var label: String? = nil
        var ingredient: Int? = nil
    }

    /// The temperature inside the food, as the recipe says it.
    struct Heat: Codable, Equatable {
        let celsius: Int
        /// "thickest" or "middle".
        var place: String? = nil
    }
}

/// POST /app/api/recipes/shopping.
struct ShoppingRequest: Encodable, Equatable {
    struct Dish: Encodable, Equatable {
        let id: String
        var servings: Double
        var carb: Double
        var todayServings: Double
        var todayCarb: Double
    }

    struct Food: Encodable, Equatable {
        let k: String
        var grams: Double
        let today: Bool
    }

    var dishes: [Dish]
    var foods: [Food]
    var isEmpty: Bool { dishes.isEmpty && foods.isEmpty }
}

struct ShoppingAnswer: Codable, Equatable {
    var sections: [Section]
    var pantry: [Pantry]

    struct Section: Codable, Equatable, Identifiable {
        let key: String
        let title: String
        var items: [Item]
        var id: String { key }
    }

    struct Item: Codable, Equatable, Identifiable {
        let k: String
        let name: String
        let grams: Double
        var today: Double? = nil
        /// "2 tins of 400 g", from the server.
        var packs: String? = nil
        var tin: Tin? = nil
        var count: Double? = nil
        var unitKey: String? = nil
        var gramPerUnit: Double? = nil
        var id: String { k }
    }

    struct Tin: Codable, Equatable {
        let size: Double
        let unit: String
        var drained: Bool? = nil
    }

    struct Pantry: Codable, Equatable, Identifiable {
        let k: String
        let name: String
        var id: String { k }
    }

    var items: [Item] { sections.flatMap(\.items) }
}

struct RecipeMarks: Codable, Equatable {
    var saved: [String]
    var hidden: [String]
}

struct RecipePage: Decodable {
    let recipes: [PlannedDish]
    var next: String? = nil
}

extension APIClient {
    func mealWeek(date: String? = nil, cacheKey: String? = nil) async throws -> MealWeek {
        try await get("/app/api/food/week-plan" + (date.map { "?date=" + $0 } ?? ""), cacheKey: cacheKey)
    }

    func cookGuide(id: String, servings: Double, carb: Double) async throws -> CookGuide {
        struct Response: Decodable { let guide: CookGuide }
        let name = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        let amounts = String(format: "?servings=%.2f&carb=%.2f", locale: Locale(identifier: "en_US_POSIX"), servings, carb)
        let response: Response = try await get("/app/api/recipes/" + name + "/cook" + amounts)
        return response.guide
    }

    func shopping(_ request: ShoppingRequest) async throws -> ShoppingAnswer {
        try await send("/app/api/recipes/shopping", method: "POST", body: request, repeatable: true)
    }

    /// Swap: this dish on the meal of that day (a batch's lunches follow).
    func planDish(date: String, meal: String, id: String) async throws {
        let body: JSONObject = ["start": .string(date), "meal": .string(meal), "id": .string(id)]
        let _: JSONValue = try await send("/app/api/recipes/plan", method: "PUT", body: body, repeatable: true)
    }

    func moveCookDay(from: String, to: String) async throws {
        let body: JSONObject = ["from": .string(from), "to": .string(to)]
        let _: JSONValue = try await send("/app/api/recipes/cook-day", method: "PUT", body: body)
    }

    /// The rows of My recipes.
    func recipes(ids: [String]) async throws -> [PlannedDish] {
        guard !ids.isEmpty else { return [] }
        let list = ids.prefix(50).joined(separator: ",")
        let page: RecipePage = try await get("/app/api/recipes?limit=50&ids=" + (list.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? list))
        return page.recipes
    }

    /// The library's recipes with these words, for the search in My recipes.
    func recipes(matching text: String) async throws -> [PlannedDish] {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-_")
        let page: RecipePage = try await get("/app/api/recipes?limit=20&q=" + (text.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""))
        return page.recipes
    }

    func recipeMarks() async throws -> RecipeMarks { try await get("/app/api/recipes/marks") }

    /// "saved", "hidden" or nil (no mark).
    func markRecipe(id: String, mark: String?) async throws -> RecipeMarks {
        let body: JSONObject = ["id": .string(id), "mark": mark.map { .string($0) } ?? .null]
        return try await send("/app/api/recipes/marks", method: "PUT", body: body, repeatable: true)
    }
}
