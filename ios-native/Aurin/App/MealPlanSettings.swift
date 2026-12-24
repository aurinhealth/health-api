import Foundation
import Observation

/// What the meal plan is made of: the meals, which of them are recipes, the
/// cook days and what the user does not eat (profile meals, recipeMeals,
/// cookDays, dietAvoid). Every change is saved at once and the week planned again.
@MainActor
@Observable
final class MealPlanSettings {
    enum Row: String, CaseIterable, Identifiable {
        case breakfast, lunch, dinner, snacks
        var id: String { rawValue }
        var slots: [String] { self == .snacks ? ["snack_am", "snack_pm"] : [rawValue] }
        var title: String {
            switch self {
            case .breakfast: "Snídaně"
            case .lunch: "Oběd"
            case .dinner: "Večeře"
            case .snacks: "Svačiny"
            }
        }
    }

    /// Thursday and Sunday, until the user picks their own.
    static let usualDays = [3, 6]
    static let usualRecipes: Set<String> = ["lunch", "dinner"]
    /// The server keeps at most 40 (src/diet.js AVOID_MAX).
    static let maxAvoid = 40

    private(set) var settings: SettingsStore?
    var meals: Set<String> = Set(MealSlot.usual)
    var recipes: Set<String> = MealPlanSettings.usualRecipes
    var days: [Int] = MealPlanSettings.usualDays
    var avoid: [String] = []
    /// Pausing the health data cleared the list: nothing of it is saved until Done on "I don't eat".
    private(set) var asks = false
    var pausesLoss = false
    private(set) var losing = false
    private(set) var ready = false
    /// Nothing is saved until the setup's last step.
    var draft = false
    private(set) var problem: String?

    func load(_ model: AppModel, store: MealPlanStore) async {
        guard !ready else { return }
        let fresh = SettingsStore(api: model.api, demo: model.demo)
        await fresh.loadProfile()
        guard fresh.profileLoaded || model.demo else { problem = fresh.errorMessage; return }
        let profile = fresh.profile
        let slots = Self.list(profile["meals"]).filter { id in MealSlot.all.contains { $0.id == id } }
        if !slots.isEmpty { meals = Set(slots) }
        if case .array? = profile["recipeMeals"] { recipes = Set(Self.list(profile["recipeMeals"])) }
        if let chosen = store.week?.cooking?.days ?? store.household?.cookDays { days = chosen }
        avoid = Self.list(profile["dietAvoid"])
        asks = profile["avoidAsk"] == .bool(true)
        losing = profile["goal"]?.string?.hasPrefix("lose") == true
        pausesLoss = profile["deficitSkipWeek"]?.string == AppModel.monday(of: AppModel.localDate(Date()))
        settings = fresh
        problem = nil
        ready = true
    }

    /// For the tests' pictures.
    func show(avoid: [String] = [], days: [Int] = MealPlanSettings.usualDays, losing: Bool = true) {
        self.avoid = avoid
        self.days = days
        self.losing = losing
        ready = true
    }

    private static func list(_ value: JSONValue?) -> [String] {
        if case .array(let values)? = value { return values.compactMap(\.string) }
        return []
    }

    // MARK: The choices

    func eats(_ row: Row) -> Bool { row.slots.contains { meals.contains($0) } }
    /// At least two meals stay in the plan.
    func canDrop(_ row: Row) -> Bool { meals.subtracting(row.slots).count >= 2 }

    /// The usual lunches from a box need the pot of dinner.
    func isRecipe(_ row: Row) -> Bool { eats(row) && row.slots.contains { recipes.contains($0) } }

    func toggleMeal(_ row: Row) {
        if eats(row) {
            guard canDrop(row) else { return }
            meals.subtract(row.slots)
        } else { meals.formUnion(row.slots) }
    }

    func toggleRecipe(_ row: Row) { if isRecipe(row) { recipes.subtract(row.slots) } else { recipes.formUnion(row.slots) } }

    func toggleDay(_ day: Int) { days = days.contains(day) ? days.filter { $0 != day } : (days + [day]).sorted() }

    func toggleAvoid(_ key: String) {
        if avoid.contains(key) { avoid.removeAll { $0 == key } } else if avoid.count < Self.maxAvoid { avoid.append(key) }
    }

    /// The days no pot covers: a batch feeds its dinner and the next two lunches.
    static func uncovered(_ days: [Int]) -> [Int] {
        guard !days.isEmpty else { return [] }
        return (0..<7).filter { day in !days.contains { ($0...($0 + 2)).contains(day) || ($0...($0 + 2)).contains(day + 7) } }
    }

    // MARK: Saving

    private func save(_ model: AppModel, _ store: MealPlanStore, _ changes: JSONObject) async -> Bool {
        guard !model.demo, let settings else { return model.demo }
        let ok = await settings.saveProfile(changes)
        problem = ok ? nil : settings.errorMessage
        if ok { await store.changed(model) }
        return ok
    }

    private static func json(_ list: [String]) -> JSONValue { .array(list.map { .string($0) }) }
    private var orderedMeals: JSONValue { Self.json(MealSlot.all.map(\.id).filter { meals.contains($0) }) }
    private var orderedRecipes: JSONValue { Self.json(MealSlot.all.map(\.id).filter { recipes.contains($0) }) }
    private var dayList: JSONValue { .array(days.map { .number(Double($0)) }) }

    func saveMeals(_ model: AppModel, _ store: MealPlanStore) async {
        guard !draft else { return }
        _ = await save(model, store, ["meals": orderedMeals, "recipeMeals": orderedRecipes])
    }

    func saveDays(_ model: AppModel, _ store: MealPlanStore) async {
        guard !draft, !model.demo else { return }
        guard store.household != nil else { _ = await save(model, store, ["cookDays": dayList]); return }
        // Two accounts share the pot: the household holds the days.
        do {
            store.joined(try await model.api.saveHousehold(["cookDays": dayList]))
            problem = nil
            await store.changed(model)
        } catch { problem = error.localizedDescription }
    }

    /// The whole list as the user sees it. Without avoidChecked the server only adds
    /// foods, so an old copy of the profile can't clear them; nothing else sends it.
    private var checkedAvoid: JSONObject { ["dietAvoid": Self.json(avoid), "avoidChecked": .bool(true)] }

    /// What went wrong, nil when it is saved; the list then stays as it was.
    func save(avoid next: [String], _ model: AppModel, _ store: MealPlanStore) async -> String? {
        let last = avoid
        avoid = next
        guard !draft, !asks else { return nil }
        if await save(model, store, checkedAvoid) { return nil }
        avoid = last
        return problem ?? L10n.tr("Nepovedlo se")
    }

    /// Done on "I don't eat" while the list waits for a check: only this plans recipes again.
    func confirmAvoid(_ model: AppModel, _ store: MealPlanStore) async -> String? {
        guard !draft, asks else { return nil }
        guard await save(model, store, checkedAvoid) else { return problem ?? L10n.tr("Nepovedlo se") }
        asks = false
        return nil
    }

    /// Only this week: the target holds the weight, the goal stays.
    func savePause(_ model: AppModel, _ store: MealPlanStore) async {
        _ = await save(model, store, ["deficitSkipWeek": .string(pausesLoss ? AppModel.monday(of: AppModel.localDate(Date())) : "")])
    }

    /// The end of the setup: from now on the plan cooks by days.
    func finish(_ model: AppModel, _ store: MealPlanStore) async -> Bool {
        var changes: JSONObject = ["meals": orderedMeals, "recipeMeals": orderedRecipes, "cookDays": dayList, "dietAvoid": Self.json(avoid)]
        changes.merge(checkedAvoid) { $1 }
        let ok = await save(model, store, changes)
        if ok, store.household != nil { _ = try? await model.api.saveHousehold(["cookDays": dayList]) }
        if ok { draft = false }
        return ok
    }
}
