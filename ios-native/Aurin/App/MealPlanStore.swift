import Foundation
import Observation

/// The week's meals: what the server planned, who eats and how much, and what
/// is left to buy. One for the app, so Food, Meals this week, the recipe and the
/// shopping list never differ. People without an account and the days away are
/// on this phone only (HouseholdPeople).
@MainActor
@Observable
final class MealPlanStore {
    static let shared = MealPlanStore()
    static let weekKey = "meal-week"

    private(set) var week: MealWeek?
    /// The last loading failed; `week` is then the last saved one, or nil.
    private(set) var failed = false
    private(set) var household: SharedHousehold?
    private(set) var inviteURL: URL?
    private(set) var marks: RecipeMarks?
    /// Boxes eaten at dinner instead of lunch ("Eat this at"), by day. Only on
    /// this phone: the dish and the pot stay the same.
    private(set) var swapped: Set<String> = []
    /// My share of a box when I set its weight: "2026-10-09:lunch" → factor.
    private(set) var shares: [String: Double] = [:]
    private static let swappedKey = "meals.swapped.v1", sharesKey = "meals.shares.v1", invitedKey = "meals.invited.v1"

    let people: HouseholdPeople
    private let defaults: UserDefaults
    @ObservationIgnored private var revision = -1

    init(people: HouseholdPeople = .shared, defaults: UserDefaults = .standard) {
        self.people = people
        self.defaults = defaults
        swapped = Set(defaults.stringArray(forKey: Self.swappedKey) ?? [])
        shares = defaults.dictionary(forKey: Self.sharesKey) as? [String: Double] ?? [:]
    }

    // MARK: Loading

    /// This week, Monday to Sunday. What was saved shows at once.
    func load(_ model: AppModel, force: Bool = false) async {
        guard !model.demo else { return }
        let monday = AppModel.monday(of: AppModel.localDate(Date()))
        if week?.start != monday { week = SnapshotCache.load(MealWeek.self, key: Self.weekKey)?.value }
        guard force || revision != model.dataRevision || week?.start != monday || failed else { return }
        let asked = model.dataRevision
        do {
            async let shared = try? model.api.household()
            let fresh = try await model.api.mealWeek(date: monday, cacheKey: Self.weekKey)
            if let answer = await shared {
                household = answer.household
                inviteURL = answer.pendingInvite.flatMap { URL(string: $0.url) }
                // They joined with their own account: the person kept on this phone would count twice.
                if household?.partners.isEmpty == false, let id = defaults.string(forKey: Self.invitedKey) {
                    if let person = people.people.first(where: { $0.id.uuidString == id }) { people.remove(person) }
                    defaults.removeObject(forKey: Self.invitedKey)
                }
            }
            week = fresh
            revision = asked
            failed = false
        } catch {
            guard !AppModel.isCancellation(error) else { return }
            failed = true
        }
    }

    /// Everything that shows the plan again after a change to it.
    func changed(_ model: AppModel) async {
        await load(model, force: true)
        await model.refreshFood()
    }

    func loadMarks(_ model: AppModel) async {
        guard !model.demo, let fresh = try? await model.api.recipeMarks() else { return }
        marks = fresh
    }

    func reset() {
        week = nil
        failed = false
        household = nil
        inviteURL = nil
        marks = nil
        swapped = []
        shares = [:]
        revision = -1
        defaults.removeObject(forKey: Self.swappedKey)
        defaults.removeObject(forKey: Self.sharesKey)
        defaults.removeObject(forKey: Self.invitedKey)
    }

    /// For the tests' pictures and the demo.
    func show(_ week: MealWeek?, household: SharedHousehold? = nil, failed: Bool = false, marks: RecipeMarks? = nil) {
        self.week = week
        self.household = household
        self.failed = failed
        self.marks = marks
    }

    // MARK: The week

    var isSetUp: Bool { week?.cooking?.days != nil }

    /// A day as it will be eaten: a box moved to dinner trades places with the day's dinner.
    func day(_ date: String) -> FoodSnapshot? { week?.day(date).map(arranged) }

    func arranged(_ day: FoodSnapshot) -> FoodSnapshot {
        guard swapped.contains(day.date), let lunch = day.meals.firstIndex(where: { $0.type == "lunch" }), let dinner = day.meals.firstIndex(where: { $0.type == "dinner" }),
              day.meals[lunch].recipe?.batch?.leftover == true, day.meals[dinner].recipe?.kind != "batch" else { return day }
        var day = day
        let a = day.meals[lunch], b = day.meals[dinner]
        day.meals[lunch].recipe = b.recipe
        day.meals[lunch].swaps = b.swaps
        day.meals[lunch].simple = b.simple
        day.meals[lunch].simpleSwaps = b.simpleSwaps
        day.meals[dinner].recipe = a.recipe
        day.meals[dinner].swaps = a.swaps
        day.meals[dinner].simple = nil
        day.meals[dinner].simpleSwaps = nil
        return day
    }

    func canMove(_ date: String) -> Bool {
        guard let day = week?.day(date) else { return false }
        return day.meals.first { $0.type == "lunch" }?.recipe?.batch?.leftover == true && day.meals.contains { $0.type == "dinner" && $0.recipe?.kind != "batch" }
    }

    func eat(_ date: String, atDinner: Bool, share: Double) {
        if atDinner { swapped.insert(date) } else { swapped.remove(date) }
        shares[date + ":lunch"] = abs(share - 1) < 0.005 ? nil : share
        let old = AppModel.shift(AppModel.localDate(Date()), by: -7) ?? ""
        swapped = swapped.filter { $0 >= old }
        shares = shares.filter { $0.key >= old }
        defaults.set(Array(swapped), forKey: Self.swappedKey)
        defaults.set(shares, forKey: Self.sharesKey)
    }

    static func isLogged(_ meal: FoodSnapshot.Meal) -> Bool { !meal.entries.isEmpty }

    /// The days a pot cooked on `day` feeds, for the week strip.
    func batchDays(_ day: String) -> [String] {
        guard let dish = week?.meal(day, "dinner")?.recipe, let batch = dish.batch, batch.cook == day else { return [] }
        return batch.covers.map(\.date)
    }

    /// Cook days of the shown week, moves included.
    var cookDates: [String] { (week?.days ?? []).map(\.date).filter { !batchDays($0).isEmpty } }

    var counts: (batches: Int, quick: Int) {
        let dishes = (week?.days ?? []).flatMap(\.meals).compactMap(\.recipe)
        return (cookDates.count, dishes.filter { $0.kind == "quick" || $0.kind == "recipe" }.count)
    }

    // MARK: Who eats

    var myName: String {
        household?.me.name ?? UserDefaults.standard.string(forKey: AppModel.displayNameKey)?.split(separator: " ").first.map(String.init)?.nilIfBlank ?? L10n.tr("Ty")
    }

    /// Everyone at the table with their usual share, the user first.
    var table: [Eater] {
        [Eater(id: Eater.me, name: myName, base: 1, carb: 1)]
            + (household?.partners ?? []).map { Eater(id: Eater.partner($0.name), name: $0.name, base: 1, carb: 1) }
            + people.people.map { Eater(id: $0.eaterId, name: $0.name, base: $0.factor, carb: $0.factor) }
    }

    var alone: Bool { table.count == 1 }

    /// Who eats this meal and how many servings; the ones away are left out.
    /// Breakfasts and snacks are planned for the user only.
    func eaters(_ date: String, _ meal: String) -> [Eater] {
        let shared = meal == "lunch" || meal == "dinner"
        let dish = week?.meal(date, meal)?.recipe
        return table.compactMap { person in
            guard !people.isAway(person.id, on: date), shared || person.id == Eater.me else { return nil }
            var eater = person
            if person.id == Eater.me {
                let share = shares[date + ":" + meal] ?? 1
                eater.base = (dish?.myBase ?? 1) * share
                eater.carb = (dish?.myCarb ?? 1) * share
            } else if let theirs = dish?.partnerPortions?.first(where: { Eater.partner($0.name) == person.id }) {
                eater.base = theirs.base
                eater.carb = theirs.carb
            }
            return eater
        }
    }

    /// Everyone's lunches and dinners this week, the days away not counted.
    var mealCounts: [(name: String, meals: Int)] {
        table.map { person in
            (person.name, (week?.days ?? []).reduce(0) { sum, day in
                sum + (people.isAway(person.id, on: day.date) ? 0 : day.meals.filter { $0.type == "lunch" || $0.type == "dinner" }.count)
            })
        }
    }

    /// `meal`: where it is eaten; a box moved to dinner is still the plan's lunch.
    func batch(_ dish: PlannedDish, date: String, meal: String) -> CookBatch {
        let moved = swapped.contains(date) && canMove(date)
        let plan = !moved ? meal : meal == "lunch" ? "dinner" : meal == "dinner" ? "lunch" : meal
        return CookBatch.of(dish, date: date, meal: plan) { self.eaters($0, $1) }
    }

    // MARK: Changes

    func swap(_ model: AppModel, date: String, meal: String, to id: String) async -> String? {
        await change(model) { try await model.api.planDish(date: date, meal: meal, id: id) }
    }

    func moveCookDay(_ model: AppModel, from: String, to: String) async -> String? {
        await change(model) { try await model.api.moveCookDay(from: from, to: to) }
    }

    func mark(_ model: AppModel, _ id: String, _ mark: String?) async -> String? {
        do {
            marks = try await model.api.markRecipe(id: id, mark: mark)
            return nil
        } catch { return error.localizedDescription }
    }

    /// nil when it worked, else what to show.
    private func change(_ model: AppModel, _ body: () async throws -> Void) async -> String? {
        do {
            try await body()
            await changed(model)
            return nil
        } catch { return error.localizedDescription }
    }

    /// `person`: whom on this phone the link is for; they give way to the account once it joins.
    func invite(_ model: AppModel, person: HouseholdPerson? = nil) async throws -> URL {
        let url = try await model.api.inviteToHousehold(name: myName)
        inviteURL = url
        if let person { defaults.set(person.id.uuidString, forKey: Self.invitedKey) }
        return url
    }

    func joined(_ answer: HouseholdAnswer) { household = answer.household }

    func leave(_ model: AppModel) async -> String? {
        await change(model) {
            try await model.api.leaveHousehold()
            for partner in household?.partners ?? [] { people.drop(Eater.partner(partner.name)) }
            household = nil
        }
    }

    // MARK: Logging

    /// One portion as the dish's own entry, with Undo above the tab bar.
    func log(_ model: AppModel, _ meal: FoodSnapshot.Meal, date: String) {
        var ids: [Int] = [], names: [String] = []
        if let dish = meal.recipe {
            let share = shares[date + ":lunch"].flatMap { dish.batch?.leftover == true ? $0 : nil } ?? 1
            ids = [log(model, dish, amount: share, meal: meal.type, date: date)]
            names = [dish.title]
        } else if let simple = meal.simple {
            ids = simple.foods.map { model.loggedFood(product: $0.product, amount: $0.grams, meal: meal.type, day: date) }
            names = [simple.title]
        }
        model.confirmFood(names, meal: meal.type, day: date, ids: ids)
    }

    /// `values`: what one portion gives after something was missing.
    @discardableResult
    func log(_ model: AppModel, _ dish: PlannedDish, values: CookGuide.Per100? = nil, amount: Double = 1, meal: String, date: String) -> Int {
        var portion = FoodProduct(name: dish.title, calories_100g: values?.kcal ?? dish.eatKcal, protein_100g: values?.protein ?? dish.eatProtein,
                                  carbs_100g: values?.carbs ?? dish.eatCarbs, fat_100g: values?.fat ?? dish.eatFat, nutrition_basis: "portion")
        // Not kept as a food of the user's own.
        portion.source = "composed"
        return model.loggedFood(product: portion, amount: amount, meal: meal, day: date)
    }

    // MARK: Shopping

    /// What to buy from today to the end of the week, or nil with no plan.
    var shoppingRequest: ShoppingRequest? {
        guard let week, week.cooking?.days != nil else { return nil }
        return MealShopping.request(week, today: AppModel.localDate(Date()), logged: Self.isLogged) { self.eaters($0, $1) }
    }
}
