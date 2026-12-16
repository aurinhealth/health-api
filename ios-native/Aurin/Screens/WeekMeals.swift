import SwiftUI

/// Jídlo → Týden (food version, Petr 2026-11-29): the next seven days of the
/// meal plan, a day under another. A day you cook on says what to cook and
/// for how many days (src/meal-plan.js cookPeriod); each meal shows its dish.
/// Read as the Food screen of each day, so it always matches it.
struct WeekMealsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var days: [FoodSnapshot] = []
    @State private var failed = false
    /// Days that did not load after a second try: said under the list, never left out silently.
    @State private var missing = 0
    @State private var home: FoodHome?
    @State private var updating = false
    @State private var planError: String?
    @State private var selection: SharedChoice?
    private struct SharedChoice: Identifiable {
        let id = UUID()
        let date: String
        let meal: FoodSnapshot.Meal
        let shared: FoodHome.SharedMeal?
        let action: String
        var destination: String? = nil
        var selected: [String]? = nil
    }

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Týden", back: { dismiss() })
                    // The shopping list, and the settings the plan follows (Petr 2026-11-29: hard to find in Settings).
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            if days.count == 7 && missing == 0 { pill("Nákupní seznam") { ShoppingListView(items: shopping) } }
                            pill(LocalizedStringKey(homeText("Domácnost", "Household"))) { FoodHomeView() }
                            pill("Nejím") { AvoidSettingsView() }
                            pill("Jídla dne") { MealSlotsSettingsView() }
                        }
                    }
                    .padding(.top, 12)
                    if let home, home.people > 1 || home.planning?.manual.isEmpty == false {
                        Text(homeText("V Domácnosti nastav společná jídla. Tady můžeš změnit, kdo bude jíst.", "Choose shared meals in Household. Adjust who’s eating here."))
                            .font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 12)
                        Button(homeText("Obnovit společný plán", "Refresh shared plan")) { Task { await load() } }
                    }
                    if let planError { Text(planError).font(Typo.small).foregroundStyle(Palette.rust) }
                    FoodPlanNote(plan: days.first?.plan) { days = []; await load() }.padding(.top, 12)
                    if days.isEmpty {
                        Group {
                            if failed { Text("Plán teď nejde načíst.").font(Typo.small).foregroundStyle(Palette.muted) } else { ProgressView() }
                        }
                        .frame(maxWidth: .infinity).padding(.top, 40)
                    }
                    ForEach(days, id: \.date) { day in
                        SectionLabel(text: Fmt.weekdayDayMonth(day.date)).padding(.top, 24).padding(.horizontal, 4)
                        dayCard(day)
                    }
                    if failed || missing > 0 {
                        Button("Zkusit znovu") { Task { await load() } }.padding(.top, 16)
                    }
                    if missing > 0, !days.isEmpty {
                        Text("Některé dny se teď nenačetly. Zkus to za chvíli znovu.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 16)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Týden", pinTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task { await load() }
        .disabled(updating)
        .alert(homeText("Společné jídlo", "Shared meal"), isPresented: Binding(get: { selection != nil }, set: { if !$0 { selection = nil } }), presenting: selection) { choice in
            Button(homeText("Potvrdit", "Confirm")) { submit(choice) }
            Button(homeText("Zrušit", "Cancel"), role: .cancel) {}
        } message: { choice in
            let name = choice.shared?.title ?? choice.meal.recipe?.title ?? ""
            let note = ["skipMeal", "deleteSlot"].contains(choice.action)
                ? homeText("Tvoje porce se odebere ze společného nákupu.", "Your portion will be removed from household shopping.")
                : homeText("Ostatní uvidí recept a velikost porce. Deník, tréninky a cíle zůstanou soukromé.", "Others will see the recipe and portion split. Your diary, training and targets stay private.")
            let refresh = home?.hasList == true ? homeText(" Aktualizuje se i tvoje část nákupu.", " Your shopping contribution will also update.") : ""
            let move = choice.destination.map { homeText("Přesunout na ", "Move to ") + $0 + homeText(" a nahradit návrh pro tento den?", " and replace that day’s suggestion?") }
            Text(name + "\n" + (move ?? note) + refresh)
        }
    }

    private func pill<Destination: View>(_ title: LocalizedStringKey, @ViewBuilder _ destination: @escaping () -> Destination) -> some View {
        NavigationLink { destination() } label: {
            HStack(spacing: 6) {
                Text(title)
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold)
            }
            .linkPill()
        }
        .buttonStyle(.plain)
    }

    /// What the coming cooking needs: each dish not cooked yet, for everyone
    /// at home and every day it covers; the user's carb side by each day's
    /// portion (a day past this week counts as the recipe's).
    private var shopping: [ShoppingItem] {
        let today = AppModel.localDate(Date())
        var dishes: [String: (id: String, days: Int, people: Int, mine: [Double], carbs: [Double], proteins: [Double])] = [:], order: [String] = []
        for day in days {
            let people = max(1, day.household ?? 1)
            for meal in day.meals {
                guard let recipe = meal.recipe, recipe.shared == nil else { continue }
                let cook = recipe.batch?.cook ?? day.date
                guard cook >= today else { continue }
                let key = recipe.id + ":" + (recipe.batch?.from ?? day.date)
                if dishes[key] == nil { dishes[key] = (recipe.id, recipe.batch?.days ?? 1, people, [], [], []); order.append(key) }
                dishes[key]?.proteins.append(recipe.portion?.whole ?? recipe.portion?.proteinFactor ?? 1)
                dishes[key]?.mine.append(recipe.portion?.whole ?? 1)
                dishes[key]?.carbs.append(recipe.portion?.whole ?? recipe.portion?.side ?? 1)
            }
        }
        var items: [ShoppingItem] = []
        for key in order {
            guard let dish = dishes[key] else { continue }
            let others = Double((dish.people - 1) * dish.days), rest = Double(max(0, dish.days - dish.mine.count))
            let servings = others + dish.mine.reduce(0, +) + rest
            let protein = others + dish.proteins.reduce(0, +) + rest
            let carb = others + dish.carbs.reduce(0, +) + rest
            if let i = items.firstIndex(where: { $0.id == dish.id }) { items[i].servings += servings; items[i].carb += carb; items[i].protein += protein }
            else { items.append(ShoppingItem(id: dish.id, servings: servings, carb: carb, protein: protein)) }
        }
        return items
    }

    /// The dishes cooked on this day, each once: what the batch covers.
    private func cooking(on date: String) -> [LibraryRecipe] {
        var seen = Set<String>()
        return days.flatMap { $0.meals.compactMap(\.recipe) }
            .filter { $0.batch?.cook == date && seen.insert($0.id).inserted }
            .map { $0.forCooking(in: days) }
    }

    private func planned(_ date: String, _ type: String) -> FoodHome.SharedMeal? {
        home?.meals?.first { $0.date == date && $0.meal == type }
    }

    private func submit(_ choice: SharedChoice) {
        guard let home, !updating else { return }
        let id = choice.shared?.recipe ?? choice.meal.recipe?.id ?? ""
        updating = true
        Task {
            defer { updating = false }
            do {
                let confirmed = try await model.api.sharedMeal(home, action: choice.action, date: choice.date,
                    meal: choice.meal.type, recipe: id, token: choice.shared?.token,
                    target: choice.meal.suggestion ?? choice.meal.target, destination: choice.destination, selected: choice.selected)
                self.home = confirmed
                planError = nil
                await model.refreshFood()
                await load()
                // An existing personal list still contains the replaced meal.
                // Rebuild only the participant's already published contribution.
                if home.hasList == true, let latest = self.home, latest.revision == confirmed.revision,
                   days.count == 7, !failed, missing == 0 {
                    let personal = shopping
                    var changes: [FoodHome.Change] = []
                    if !personal.isEmpty {
                        let list = try await model.api.shoppingList(personal)
                        changes = list.sections.flatMap { $0.items }.map { FoodHome.Change(k: $0.k, grams: $0.required ?? $0.grams) }
                    }
                    self.home = try await model.api.updateHome(latest, "list", changes)
                }
                return
            } catch {
                planError = homeText("Změnu se nepodařilo uložit. Zkontroluj aktuální plán a svoje omezení.", "Couldn’t save. Check the latest plan and your food preferences.")
            }
            await load()
        }
    }

    private func canMove(_ type: String, from: String, to: String) -> Bool {
        guard from != to, planned(to, type) == nil else { return false }
        let meal = days.first(where: { $0.date == to })?.meals.first(where: { $0.type == type })
        return meal?.entries.isEmpty == true && meal?.recipe?.kept != true
    }

    @ViewBuilder private func sharing(_ date: String, _ meal: FoodSnapshot.Meal) -> some View {
        let shared = planned(date, meal.type)
        if let home, home.people > 1 || home.planning?.manual.isEmpty == false || shared != nil || home.planning?.removed.contains(date + "/" + meal.type) == true {
            VStack(alignment: .leading, spacing: 6) {
                if let shared {
                    Text(meal.label + " · " + shared.title).font(Typo.small)
                    if let cook = shared.cook, cook != date {
                        Text(homeText("Plánované vaření · ", "Planned cooking · ") + cook).font(Typo.caption)
                    }
                    Text(homeText("Potvrzené porce · ", "Confirmed portions · ") + String(shared.parts.count)).font(Typo.caption)
                }
                if shared?.cooked == true {
                    Text(homeText("Uvařeno", "Cooked")).font(Typo.caption)
                } else {
                    if meal.entries.isEmpty, ((meal.suggestion ?? meal.target)?.kcal ?? 0) > 0, home.people > 1 || home.planning?.manual.isEmpty == false {
                        let label = shared == nil ? homeText("Navrhnout domácnosti", "Suggest to household")
                            : shared?.joined == true ? homeText("Přepočítat mou porci", "Recalculate my portion") : homeText("Přidat se", "Join meal")
                        Button(label) { selection = SharedChoice(date: date, meal: meal, shared: shared, action: "shareMeal") }
                    }
                    if let shared, let plan = home.planning, plan.owner, !plan.manual.isEmpty {
                        Menu(homeText("Kdo bude jíst?", "Who’s eating?")) {
                            ForEach(plan.manual) { person in
                                let ids = shared.parts.compactMap(\.localID)
                                let on = ids.contains(person.id)
                                Button {
                                    let next = on ? ids.filter { $0 != person.id } : ids + [person.id]
                                    selection = SharedChoice(date: date, meal: meal, shared: shared, action: "attendees", selected: next)
                                } label: { Label(person.name, systemImage: on ? "checkmark.circle.fill" : "circle") }
                            }
                        }
                    }
                    if home.planning?.removed.contains(date + "/" + meal.type) == true {
                        Button(homeText("Obnovit · ", "Restore · ") + meal.label) {
                            selection = SharedChoice(date: date, meal: meal, shared: shared, action: "restoreSlot")
                        }
                    }
                    if shared?.joined == true {
                        Menu(homeText("Přesunout mou porci", "Move my portion")) {
                            ForEach(days.map(\.date), id: \.self) { target in
                                if canMove(meal.type, from: date, to: target) {
                                    Button(target) { selection = SharedChoice(date: date, meal: meal, shared: shared, action: "moveSlot", destination: target) }
                                }
                            }
                        }
                        Button(homeText("Smazat mou porci", "Delete my portion")) {
                            selection = SharedChoice(date: date, meal: meal, shared: shared, action: "deleteSlot")
                        }
                        Button(homeText("Vynechat společné jídlo", "Leave this meal")) {
                            selection = SharedChoice(date: date, meal: meal, shared: shared, action: "skipMeal")
                        }
                    }
                }
            }.font(Typo.small).padding(.bottom, 12)
        }
    }

    private func dayCard(_ day: FoodSnapshot) -> some View {
        let cook = cooking(on: day.date), meals = day.meals.filter { $0.recipe != nil || planned(day.date, $0.type) != nil || home?.planning?.removed.contains(day.date + "/" + $0.type) == true }
        return VStack(alignment: .leading, spacing: 0) {
            if !cook.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Vaříš").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    ForEach(cook) { recipe in
                        HStack(spacing: 12) {
                            Text(verbatim: recipe.title + ", " + RecipePortion.servings(max(1, day.household ?? 1) * (recipe.batch?.days ?? 1)))
                                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 8)
                            NavigationLink { RecipeDetailView(row: recipe, cook: true) } label: {
                                CookPill()
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.vertical, 14)
                if !meals.isEmpty { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            ForEach(Array(meals.enumerated()), id: \.element.id) { index, meal in
                if let recipe = meal.recipe {
                    NavigationLink { RecipeDetailView(row: recipe, meal: meal.type) } label: {
                        // The same type as the recipe in a Food cell (MealRecipe): name, then kcal.
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: meal.label + ", " + ClockText.format(meal.time)).font(Typo.caption).foregroundStyle(Palette.muted)
                            Text(verbatim: recipe.title).font(Typo.body).foregroundStyle(Palette.ink)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            if let kcal = recipe.portion?.kcal ?? recipe.kcal {
                                Text(verbatim: Fmt.int(kcal) + " kcal").font(Typo.small).foregroundStyle(Palette.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                sharing(day.date, meal)
                if index < meals.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            if meals.isEmpty && cook.isEmpty {
                Text("Na tenhle den žádný recept.").font(Typo.small).foregroundStyle(Palette.muted).padding(.vertical, 14)
            }
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func load() async {
        let today = AppModel.localDate(Date()), api = model.api
        failed = false
        missing = 0
        // Load one consistent snapshot before offering a shopping list.
        struct Week: Decodable { let days: [FoodSnapshot] }
        if let week: CookingWeek = try? await api.get("/app/api/food/week-plan?date=" + today),
           week.days.map(\.date) == (0..<7).map({ ISODay.shift(today, $0) }) {
            home = try? await api.foodHome()
            if !Task.isCancelled { days = week.days }
            return
        }
        // One day after another: the first day of a cooking period stores its
        // dish, and the period's other days then read it (at once they would
        // each pick their own).
        var loaded: [FoodSnapshot] = [], skipped = 0
        for offset in 0..<7 {
            let date = ISODay.shift(today, offset)
            // One more try before a day is left out.
            if let day = try? await api.food(date: date) { loaded.append(day) }
            else if let day = try? await api.food(date: date) { loaded.append(day) }
            else { skipped += 1 }
            if Task.isCancelled { return }
        }
        home = try? await api.foodHome()
        days = loaded
        missing = skipped
        failed = loaded.isEmpty
    }
}

/// Food version: why the plan holds back (W1 to W3) and "Skip this week" for a
/// losing goal (src/deficit-guard.js). Nothing without either.
struct FoodPlanNote: View {
    @Environment(AppModel.self) private var model
    let plan: FoodSnapshot.Plan?
    let changed: () async -> Void
    @State private var busy = false

    var body: some View {
        let skipped = plan?.skipWeek == true
        if let plan, plan.note != nil || plan.skipWeek != nil {
            VStack(alignment: .leading, spacing: 10) {
                if let note = plan.note {
                    Text(verbatim: note).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if skipped {
                    Text("Tento týden plán drží udržování.").font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if plan.skipWeek != nil {
                    Button {
                        busy = true
                        Task {
                            try? await model.api.skipFoodWeek(!skipped)
                            await changed()
                            busy = false
                        }
                    } label: {
                        Group {
                            if skipped { Text("Zpět k cíli") } else { Text("Tento týden vynechat") }
                        }
                        .linkPill()
                    }
                    .buttonStyle(.plain)
                    .disabled(busy)
                    .frame(minHeight: 44)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
    }
}

struct CookingWeek: Decodable { let days: [FoodSnapshot] }

extension LibraryRecipe {
    func forCooking(in days: [FoodSnapshot]) -> LibraryRecipe {
        guard let batch else { return self }
        let planned = days.flatMap { $0.meals.compactMap(\.recipe) }.filter {
            $0.id == self.id && $0.batch?.from == batch.from
        }
        guard !planned.isEmpty else { return self }
        var result = self
        result.wholeDelta = planned.reduce(0.0) { $0 + ($1.portion?.whole ?? 1) - 1 }
        result.proteinDelta = planned.reduce(0.0) { $0 + ($1.portion?.proteinFactor ?? 1) - 1 }
        return result
    }
}
