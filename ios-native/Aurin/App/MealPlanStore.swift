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
    /// Dishes cooked to the last step here, also when nobody logged them: "2026-10-08:chicken".
    private(set) var cooked: Set<String> = []
    /// The person on this phone the open invitation is for.
    private(set) var invited: String?
    /// The accounts were disconnected from the other side; said once.
    private(set) var ended = false
    private static let swappedKey = "meals.swapped.v1", sharesKey = "meals.shares.v1", invitedKey = "meals.invited.v1",
                       cookedKey = "meals.cooked.v1", partnersKey = "meals.partners.v1", endedKey = "meals.ended.v1"

    let people: HouseholdPeople
    private let defaults: UserDefaults
    /// The phone's date; the tests set their own.
    private let today: () -> String
    @ObservationIgnored private var revision = -1
    /// Loads in the order they started and the newest that answered.
    @ObservationIgnored private var started = 0
    @ObservationIgnored private var landed = 0
    /// What was logged on this phone and the loaded week does not count yet.
    @ObservationIgnored private weak var writes: WriteQueue?

    init(people: HouseholdPeople = .shared, defaults: UserDefaults = .standard, today: @escaping () -> String = { AppModel.localDate(Date()) }) {
        self.people = people
        self.defaults = defaults
        self.today = today
        swapped = Set(defaults.stringArray(forKey: Self.swappedKey) ?? [])
        shares = defaults.dictionary(forKey: Self.sharesKey) as? [String: Double] ?? [:]
        cooked = Set(defaults.stringArray(forKey: Self.cookedKey) ?? [])
        invited = defaults.string(forKey: Self.invitedKey)
        ended = defaults.bool(forKey: Self.endedKey)
    }

    // MARK: Loading

    /// This week, Monday to Sunday. What was saved shows at once.
    func load(_ model: AppModel, force: Bool = false) async {
        guard !model.demo else { return }
        // An unchecked sign-in may be someone else: nothing kept here is shown or sent for them.
        guard !AppModel.accountUnconfirmed else { failed = true; return }
        writes = model.writes
        let monday = AppModel.monday(of: today())
        if week?.start != monday { week = SnapshotCache.load(MealWeek.self, key: Self.weekKey)?.value }
        guard force || revision != model.dataRevision || week?.start != monday || failed else { return }
        let asked = model.dataRevision, account = model.scope, counted = Set(model.writes.sentFoods.map(\.id))
        started += 1
        let mine = started
        do {
            async let shared = try? model.api.household()
            let fresh = try await model.api.mealWeek(date: monday, cacheKey: Self.weekKey)
            let answer = await shared
            // A later load already landed: this answer is older.
            guard model.stillSignedIn(account), mine > landed else { return }
            landed = mine
            if let answer { take(answer) }
            week = fresh
            model.writes.forgetFoods(counted)
            revision = asked
            failed = false
        } catch {
            guard !AppModel.isCancellation(error), model.stillSignedIn(account), mine > landed else { return }
            failed = true
        }
    }

    private func take(_ answer: HouseholdAnswer) {
        household = answer.household
        inviteURL = answer.pendingInvite.flatMap { URL(string: $0.url) }
        let before = defaults.stringArray(forKey: Self.partnersKey) ?? [], now = household?.partners.map(\.name) ?? []
        if !before.isEmpty, now.isEmpty {
            for name in before { people.drop(Eater.partner(name)) }
            setEnded(true)
        }
        defaults.set(now, forKey: Self.partnersKey)
        if !now.isEmpty {
            // They joined with their own account: the person kept on this phone would count twice.
            if let invited, let person = people.people.first(where: { $0.id.uuidString == invited }) { people.remove(person) }
            setInvited(nil)
            setEnded(false)
        } else if inviteURL == nil { setInvited(nil) }
    }

    private func setInvited(_ id: String?) {
        invited = id
        defaults.set(id, forKey: Self.invitedKey)
    }

    func setEnded(_ on: Bool) {
        ended = on
        defaults.set(on, forKey: Self.endedKey)
    }

    /// Everything that shows the plan again after a change to it.
    func changed(_ model: AppModel) async {
        await load(model, force: true)
        await model.refreshFood()
    }

    func loadMarks(_ model: AppModel) async {
        let account = model.scope
        guard !model.demo, let fresh = try? await model.api.recipeMarks(), model.stillSignedIn(account) else { return }
        marks = fresh
    }

    /// Leaves the screens; what is kept on the phone waits for the same account
    /// (an expired session, paused health data).
    func hide() {
        week = nil
        failed = false
        household = nil
        inviteURL = nil
        marks = nil
        revision = -1
    }

    /// Nothing stays for the next account.
    func reset() {
        hide()
        swapped = []
        shares = [:]
        cooked = []
        invited = nil
        ended = false
        for key in [Self.swappedKey, Self.sharesKey, Self.cookedKey, Self.invitedKey, Self.partnersKey, Self.endedKey] { defaults.removeObject(forKey: key) }
    }

    /// For the tests' pictures and the demo.
    func show(_ week: MealWeek?, household: SharedHousehold? = nil, failed: Bool = false, marks: RecipeMarks? = nil, writes: WriteQueue? = nil) {
        self.writes = writes
        self.week = week
        self.household = household
        self.failed = failed
        self.marks = marks
    }

    // MARK: The week

    var isSetUp: Bool { week?.cooking?.days != nil }

    /// The week with what was logged on this phone since it loaded.
    var current: MealWeek? {
        guard let week, let foods = writes?.foods, !foods.isEmpty else { return week }
        return week.logging(foods)
    }

    /// A day as it will be eaten: a box moved to dinner trades places with the
    /// day's dinner, and a box whose weight I set gives what is in it.
    func day(_ date: String) -> FoodSnapshot? { current?.day(date).map(arranged) }

    func arranged(_ day: FoodSnapshot) -> FoodSnapshot {
        var day = day
        if let share = shares[day.date + ":lunch"], let i = day.meals.firstIndex(where: { $0.type == "lunch" }), let dish = day.meals[i].recipe, dish.batch?.leftover == true {
            day.meals[i].recipe = dish.sized(share)
        }
        guard swapped.contains(day.date), let lunch = day.meals.firstIndex(where: { $0.type == "lunch" }), let dinner = day.meals.firstIndex(where: { $0.type == "dinner" }),
              day.meals[lunch].recipe?.batch?.leftover == true, day.meals[dinner].recipe?.kind != "batch" else { return day }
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
        let old = AppModel.shift(today(), by: -7) ?? ""
        swapped = swapped.filter { $0 >= old }
        shares = shares.filter { $0.key >= old }
        defaults.set(Array(swapped), forKey: Self.swappedKey)
        defaults.set(shares, forKey: Self.sharesKey)
    }

    static func isLogged(_ meal: FoodSnapshot.Meal) -> Bool { !meal.entries.isEmpty }

    /// The days a pot cooked on `day` feeds, for the week strip.
    func batchDays(_ day: String) -> [String] {
        guard let dish = week?.meal(day, "dinner")?.recipe, let batch = dish.batch, batch.cook == day else { return [] }
        return (batch.covers ?? []).map(\.date)
    }

    /// `dish`: the one shown or bought; its meal may have traded places with a box.
    func isCooked(_ date: String, _ dish: PlannedDish?) -> Bool { dish.map { cooked.contains(date + ":" + $0.id) } ?? false }
    /// The day's dinner as the plan has it.
    func isDinnerCooked(_ date: String) -> Bool { isCooked(date, week?.meal(date, "dinner")?.recipe) }

    /// The last step is done: the plan offers to log it, not to cook it again.
    func finished(_ session: CookSession) {
        let old = AppModel.shift(today(), by: -7) ?? ""
        cooked = cooked.filter { $0 >= old }.union([session.date + ":" + session.dish.id])
        defaults.set(Array(cooked), forKey: Self.cookedKey)
    }

    /// Cook days of the shown week, moves included.
    var cookDates: [String] { (week?.days ?? []).map(\.date).filter { !batchDays($0).isEmpty } }

    var counts: (batches: Int, quick: Int) {
        let dishes = (week?.days ?? []).flatMap(\.meals).compactMap(\.recipe)
        return (cookDates.count, dishes.filter { $0.kind == "quick" || $0.kind == "recipe" }.count)
    }

    // MARK: Who eats

    var myName: String { household?.me.name ?? ownName ?? L10n.tr("Ty") }
    var hasMyName: Bool { household?.me.name != nil || ownName != nil }

    /// My first name for the other person, nil when the app does not know it.
    var ownName: String? {
        [AppModel.displayNameKey, AvatarStore.nameKey].lazy.compactMap { UserDefaults.standard.string(forKey: $0)?.split(separator: " ").first.map(String.init)?.nilIfBlank }.first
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
        let list = table.compactMap { person -> Eater? in
            guard !people.isAway(person.id, on: date), shared || person.id == Eater.me else { return nil }
            var eater = person
            if person.id == Eater.me {
                eater.base = dish?.myBase ?? 1
                eater.carb = dish?.myCarb ?? 1
            } else if let theirs = dish?.partnerPortions?.first(where: { Eater.partner($0.name) == person.id }) {
                eater.base = theirs.base
                eater.carb = theirs.carb
            }
            return eater
        }
        guard dish?.batch?.leftover == true, let share = shares[date + ":" + meal] else { return list }
        return list.dividing(mine: share, freshSide: dish?.freshSide == true)
    }

    /// Everyone's lunches and dinners this week, the days away not counted.
    var mealCounts: [(name: String, meals: Int)] {
        table.map { person in
            (person.name, (week?.days ?? []).reduce(0) { sum, day in
                sum + (people.isAway(person.id, on: day.date) ? 0 : day.meals.filter { $0.type == "lunch" || $0.type == "dinner" }.count)
            })
        }
    }

    /// The plan's meal of what is eaten at `meal` that day.
    func planned(_ date: String, _ meal: String) -> String {
        guard swapped.contains(date), canMove(date) else { return meal }
        return meal == "lunch" ? "dinner" : meal == "dinner" ? "lunch" : meal
    }

    /// `meal`: where it is eaten; a box moved to dinner is still the plan's lunch.
    func batch(_ dish: PlannedDish, date: String, meal: String) -> CookBatch {
        CookBatch.of(dish, date: date, meal: planned(date, meal)) { self.eaters($0, $1) }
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
        let url = try await model.api.inviteToHousehold(name: ownName)
        inviteURL = url
        setInvited(person?.id.uuidString)
        return url
    }

    func cancelInvite(_ model: AppModel) async throws {
        try await model.api.cancelInvite()
        inviteURL = nil
        setInvited(nil)
    }

    func joined(_ answer: HouseholdAnswer) { household = answer.household }

    func leave(_ model: AppModel) async -> String? {
        await change(model) {
            try await model.api.leaveHousehold()
            for partner in household?.partners ?? [] { people.drop(Eater.partner(partner.name)) }
            defaults.removeObject(forKey: Self.partnersKey)
            household = nil
        }
    }

    // MARK: Logging

    /// One portion as the dish's own entry, with Undo above the tab bar.
    func log(_ model: AppModel, _ meal: FoodSnapshot.Meal, date: String) {
        guard !model.demo else { return }
        var ids: [Int] = [], names: [String] = []
        if let dish = meal.recipe {
            ids = [log(model, dish, meal: meal.type, date: date)]
            names = [dish.title]
        } else if let simple = meal.simple {
            ids = simple.foods.map { model.loggedFood(product: $0.product, amount: $0.grams, meal: meal.type, day: date) }
            names = [simple.title]
        }
        model.confirmFood(names, meal: meal.type, day: date, ids: ids)
    }

    /// `values`: what one portion gives after something was missing.
    @discardableResult
    func log(_ model: AppModel, _ dish: PlannedDish, values: CookGuide.Per100? = nil, meal: String, date: String) -> Int {
        var portion = FoodProduct(name: dish.title, calories_100g: values?.kcal ?? dish.eatKcal, protein_100g: values?.protein ?? dish.eatProtein,
                                  carbs_100g: values?.carbs ?? dish.eatCarbs, fat_100g: values?.fat ?? dish.eatFat, nutrition_basis: "portion")
        // Not kept as a food of the user's own.
        portion.source = "composed"
        return model.loggedFood(product: portion, amount: 1, meal: meal, day: date)
    }

    // MARK: Shopping

    /// What to buy from today to the end of the week, or nil with no plan.
    var shoppingRequest: ShoppingRequest? {
        guard var week = current, week.cooking?.days != nil else { return nil }
        // A pot cooked here but not logged needs no shopping either.
        for d in week.days.indices { for m in week.days[d].meals.indices where isCooked(week.days[d].date, week.days[d].meals[m].recipe) { week.days[d].meals[m].recipe?.done = true } }
        return MealShopping.request(week, today: today(), logged: Self.isLogged) { self.eaters($0, $1) }
    }
}
