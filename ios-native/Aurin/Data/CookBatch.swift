import Foundation

/// One person's share of a dish: how many of the recipe's servings they eat of
/// the dish itself and of its side.
struct Eater: Codable, Equatable, Hashable, Identifiable {
    static let me = "me"
    static func partner(_ name: String) -> String { "p:" + name }

    let id: String
    let name: String
    var base: Double
    var carb: Double
}

/// One meal the pot feeds.
struct CookMeal: Codable, Equatable, Hashable, Identifiable {
    let date: String
    let meal: String
    var eaters: [Eater]
    var id: String { date + ":" + meal }
}

/// What is cooked at once and for whom. The first meal is the one on the table
/// now, the rest goes to the fridge. Pure numbers, so the shopping list, the
/// recipe and the cooking screens always agree.
struct CookBatch: Codable, Equatable, Hashable {
    let dishId: String
    var meals: [CookMeal]
    /// The side is cooked on its own, fresh for each meal.
    var freshSide: Bool

    var servings: Double { meals.flatMap(\.eaters).map(\.base).reduce(0, +) }
    /// The side for the meal on the table now, or for the whole pot when it cooks in it.
    var carbServings: Double { freshSide ? (meals.first?.eaters ?? []).map(\.carb).reduce(0, +) : meals.flatMap(\.eaters).map(\.carb).reduce(0, +) }
    /// How many people's meals the pot makes, as the plan says it ("6 servings").
    var plates: Int { meals.map(\.eaters.count).reduce(0, +) }
    var boxes: [CookMeal] { Array(meals.dropFirst()) }

    /// The dish planned on `date` with the meals it covers from there on.
    /// `eaters`: who eats that meal and how much, the ones away left out.
    static func of(_ dish: PlannedDish, date: String, meal: String, eaters: (_ date: String, _ meal: String) -> [Eater]) -> CookBatch {
        let covers = dish.batch?.covers ?? []
        let from = covers.firstIndex { $0.date == date && $0.meal == meal }
        let list = from.map { Array(covers[$0...]) } ?? [PlannedDish.Cover(date: date, meal: meal)]
        let meals = list.map { CookMeal(date: $0.date, meal: $0.meal, eaters: eaters($0.date, $0.meal)) }
        // The meal opened stays first, also when nobody is home for it.
        return CookBatch(dishId: dish.id, meals: [meals[0]] + meals.dropFirst().filter { !$0.eaters.isEmpty }, freshSide: dish.freshSide == true)
    }
}

extension [Eater] {
    /// A box divided again: the user takes `share` of their planned part and the others split the rest, so the box stays as big.
    func dividing(mine share: Double, freshSide: Bool) -> [Eater] {
        guard abs(share - 1) > 0.001, let me = first(where: { $0.id == Eater.me }) else { return self }
        let others = filter { $0.id != Eater.me }.map(\.base).reduce(0, +)
        let left = others > 0 ? Swift.max(0, others - me.base * (share - 1)) / others : 1
        return map { eater in
            let by = eater.id == Eater.me ? share : left
            // A fresh side is cooked for each on its own.
            return Eater(id: eater.id, name: eater.name, base: eater.base * by, carb: eater.carb * (eater.id == Eater.me || !freshSide ? by : 1))
        }
    }
}

/// What changed in the pot because something was missing.
struct CookChange: Codable, Equatable {
    /// The food named in a line under the batch.
    enum Kind: String, Codable { case less, none, swapped }
    let ingredient: Int
    let kind: Kind
    /// What is there, in grams.
    var grams: Double = 0
    var instead: CookGuide.Instead? = nil
}

/// The pot after the changes: who still gets a portion and how big.
struct CookOutcome: Equatable {
    enum Note: Equatable {
        /// Enough for tonight, the boxes get what is left.
        case dinnerFirst
        /// Enough for tonight only.
        case dinnerOnly
        /// Not even for tonight: everyone's portion is smaller.
        case smallerPortions
        /// Only the side is short.
        case shareSide
        /// Fat or seasoning: the portions stay.
        case keepPortions
        /// Another main food took its place.
        case keepProtein
    }

    var batch: CookBatch
    /// Ingredient id → grams that go in; a missing one is 0.
    var grams: [Int: Double]
    var note: Note?
}

extension CookBatch {
    /// The batch with the changes in place. `guide` is for the batch as planned.
    /// Whoever is served first keeps a whole portion: tonight's plates, then
    /// the boxes in the order they are eaten.
    func outcome(_ guide: CookGuide, changes: [CookChange]) -> CookOutcome {
        var meals = meals, note: CookOutcome.Note?
        let planned = servings, plannedSide = carbServings
        guard planned > 0 else { return CookOutcome(batch: self, grams: [:], note: nil) }
        let foods = Dictionary(uniqueKeysWithValues: guide.ingredients.map { ($0.id, $0) })

        // The food that is most short decides how far the pot goes.
        var share = 1.0, side = 1.0
        for change in changes {
            guard let food = foods[change.ingredient], food.exact > 0 else { continue }
            let have = change.kind == .less ? min(1, max(0, change.grams / food.exact)) : 0
            switch (change.kind, food.kind) {
            case (.swapped, let kind):
                note = kind == "protein" ? .keepProtein : note ?? .keepPortions
            case (_, "fat"), (_, "extra"):
                note = note ?? .keepPortions
            case (_, "carb") where freshSide:
                side = min(side, have)
            case (.none, _):
                // Cooked without it: the rest of the dish keeps its size.
                note = note ?? .keepPortions
            default:
                share = min(share, have)
            }
        }

        if share < 1 {
            var left = planned * share
            var kept: [CookMeal] = []
            for (index, meal) in meals.enumerated() {
                var fed: [Eater] = []
                for eater in meal.eaters {
                    guard left + 0.005 >= eater.base else { left = index == 0 ? left : 0; break }
                    fed.append(eater)
                    left -= eater.base
                }
                if index == 0, fed.count < meal.eaters.count {
                    // Not enough for tonight: the same share for everybody.
                    let need = meal.eaters.map(\.base).reduce(0, +), by = need > 0 ? planned * share / need : 0
                    kept = [CookMeal(date: meal.date, meal: meal.meal, eaters: meal.eaters.map { Eater(id: $0.id, name: $0.name, base: $0.base * by, carb: $0.carb) })]
                    note = .smallerPortions
                    left = 0
                    break
                }
                if index == 0 || !fed.isEmpty { kept.append(CookMeal(date: meal.date, meal: meal.meal, eaters: fed)) }
                if fed.count < meal.eaters.count { break }
            }
            meals = kept
            if note != .smallerPortions { note = kept.count > 1 ? .dinnerFirst : .dinnerOnly }
        }
        if side < 1, let first = meals.first {
            meals[0].eaters = first.eaters.map { Eater(id: $0.id, name: $0.name, base: $0.base, carb: $0.carb * side) }
            if share == 1 { note = .shareSide }
        }

        var batch = self
        batch.meals = meals
        let by = batch.servings / planned, sideBy = plannedSide > 0 ? batch.carbServings / plannedSide : 0
        var grams: [Int: Double] = [:]
        for food in guide.ingredients {
            let full = food.exact * (food.kind == "carb" ? sideBy : by)
            grams[food.id] = switch changes.last(where: { $0.ingredient == food.id }) {
            case let change? where change.kind == .none: 0
            case let change? where change.kind == .less: min(full, change.grams)
            default: full
            }
        }
        return CookOutcome(batch: batch, grams: grams, note: note)
    }

    /// What one planned serving gives after the changes. nil when a food
    /// that matters has no known values, so no number is made up.
    static func nutrition(_ dish: PlannedDish, guide: CookGuide, batch: CookBatch, changes: [CookChange]) -> CookGuide.Per100? {
        guard let kcal = dish.kcal, let protein = dish.protein, let carbs = dish.carbs, let fat = dish.fat, batch.servings > 0 else { return nil }
        var sum = (kcal: kcal, protein: protein, carbs: carbs, fat: fat)
        for change in changes {
            guard let food = guide.ingredients.first(where: { $0.id == change.ingredient }), food.toTaste != true, change.kind != .less || ["fat", "extra"].contains(food.kind) else { continue }
            guard let old = food.per100 else { return nil }
            let perServing = food.exact / max(food.kind == "carb" ? batch.carbServings : batch.servings, 0.01) / 100
            let kept = change.kind == .less ? min(1, change.grams / max(food.exact, 0.01)) : 0
            var new = (kcal: 0.0, protein: 0.0, carbs: 0.0, fat: 0.0)
            if change.kind == .swapped {
                guard let to = change.instead?.per100 else { return nil }
                new = (to.kcal, to.protein, to.carbs, to.fat)
            } else {
                new = (old.kcal * kept, old.protein * kept, old.carbs * kept, old.fat * kept)
            }
            sum.kcal += (new.kcal - old.kcal) * perServing
            sum.protein += (new.protein - old.protein) * perServing
            sum.carbs += (new.carbs - old.carbs) * perServing
            sum.fat += (new.fat - old.fat) * perServing
        }
        return CookGuide.Per100(kcal: max(0, sum.kcal), protein: max(0, sum.protein), carbs: max(0, sum.carbs), fat: max(0, sum.fat))
    }
}

/// The week's shopping: every pot cooked from today on and the plain foods of the other meals.
enum MealShopping {
    /// `eaters`: who eats a meal; `mine`: only the user's breakfasts and snacks are planned.
    static func request(_ week: MealWeek, today: String, logged: (FoodSnapshot.Meal) -> Bool,
                        eaters: (_ date: String, _ meal: String) -> [Eater]) -> ShoppingRequest {
        var dishes: [String: ShoppingRequest.Dish] = [:], foods: [String: ShoppingRequest.Food] = [:], order: [String] = [], foodOrder: [String] = []
        for day in week.days where day.date >= today {
            for meal in day.meals where !logged(meal) {
                if let dish = meal.recipe, dish.done != true, dish.batch?.leftover != true {
                    let batch = CookBatch.of(dish, date: day.date, meal: meal.type, eaters: eaters)
                    guard batch.servings > 0 else { continue }
                    // The boxes' fresh side is bought too, although it is cooked later.
                    let carb = batch.meals.flatMap(\.eaters).map(\.carb).reduce(0, +)
                    var row = dishes[dish.id] ?? ShoppingRequest.Dish(id: dish.id, servings: 0, carb: 0, todayServings: 0, todayCarb: 0)
                    if dishes[dish.id] == nil { order.append(dish.id) }
                    row.servings += batch.servings
                    row.carb += carb
                    if day.date == today {
                        row.todayServings += batch.servings
                        row.todayCarb += batch.carbServings
                    }
                    dishes[dish.id] = row
                } else if let simple = meal.simple {
                    let share = eaters(day.date, meal.type).map(\.base).reduce(0, +)
                    guard share > 0 else { continue }
                    for food in simple.foods {
                        let isToday = day.date == today, key = food.k + (isToday ? "|today" : "")
                        if foods[key] == nil { foodOrder.append(key) }
                        foods[key] = ShoppingRequest.Food(k: food.k, grams: (foods[key]?.grams ?? 0) + food.grams * share, today: isToday)
                    }
                }
            }
        }
        return ShoppingRequest(dishes: order.compactMap { dishes[$0] }, foods: foodOrder.compactMap { foods[$0] })
    }
}

extension CookGuide.Instead {
    /// Chicken and turkey breast (PROTEIN in src/cook-guide.js): never served under 74 °C.
    var isPoultry: Bool { ["usda_sr_legacy:171077", "usda_sr_legacy:171098"].contains(k) }
}

extension CookGuide {
    static let poultryHeat = 74

    /// Poultry in place of a steak or a salmon: their lower temperature, in the check and in the text, is raised,
    /// and a recipe without one gets the check at the last step with the meat.
    private mutating func cookThrough(_ ingredient: Int) {
        guard let first = steps.firstIndex(where: { $0.ingredients.contains(ingredient) }), let last = steps.lastIndex(where: { $0.ingredients.contains(ingredient) }) else { return }
        var checks = steps.indices.filter { $0 >= first && steps[$0].heat != nil }
        if checks.isEmpty { checks = [last] }
        for s in checks {
            if let old = steps[s].heat?.celsius, old < Self.poultryHeat {
                steps[s].lines = steps[s].lines.map { $0.replacingOccurrences(of: "\\b\(old)(\\s?°C)", with: "\(Self.poultryHeat)$1", options: .regularExpression) }
            }
            steps[s].heat = Heat(celsius: max(Self.poultryHeat, steps[s].heat?.celsius ?? 0), place: "thickest")
            steps[s].lines.insert(L10n.f("Propeč na %@ °C v nejsilnějším místě.", String(Self.poultryHeat)), at: 0)
        }
    }

    /// The guide for what is really in the pot. `self` is the server's guide for
    /// the new number of servings; it knows the amounts, not what was missing.
    func adjusted(_ changes: [CookChange]) -> CookGuide {
        var guide = self
        for change in changes {
            guard let i = guide.ingredients.firstIndex(where: { $0.id == change.ingredient }) else { continue }
            let food = guide.ingredients[i]
            let line: String?
            switch change.kind {
            case .less:
                guide.ingredients[i].exact = min(food.exact, change.grams)
                guide.ingredients[i].grams = guide.ingredients[i].exact
                line = nil
            case .none:
                line = L10n.f("Bez suroviny: %@", food.name)
                guide.ingredients.remove(at: i)
            case .swapped:
                guard let to = change.instead else { continue }
                line = L10n.f("%1$@ místo: %2$@", to.name, food.name)
                guide.ingredients[i].k = to.k
                guide.ingredients[i].name = to.name
                guide.ingredients[i].per100 = to.per100
                // A clove or a piece of the old food says nothing about the new one.
                guide.ingredients[i].unitKey = nil
                guide.ingredients[i].gramPerUnit = nil
                guide.ingredients[i].cookedYield = nil
                guide.ingredients[i].grams = food.exact
                let brings = to.allergens ?? []
                guide.allergens += brings.filter { !guide.allergens.contains($0) }
                guide.mayContain?.removeAll { brings.contains($0) }
                // The temperature is for the meat it replaces.
                if food.kind == "protein", to.k == "extra:tofu_firm" {
                    for s in guide.steps.indices where guide.steps[s].ingredients.contains(change.ingredient) { guide.steps[s].heat = nil }
                }
                if to.isPoultry { guide.cookThrough(change.ingredient) }
            }
            for s in guide.steps.indices where guide.steps[s].ingredients.contains(change.ingredient) {
                if let line { guide.steps[s].lines.insert(line, at: 0) }
                if change.kind == .none { guide.steps[s].ingredients.removeAll { $0 == change.ingredient } }
            }
        }
        return guide
    }
}
