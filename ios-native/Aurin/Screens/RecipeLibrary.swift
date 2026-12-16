import SwiftUI

/// The recipe library of the food version (src/recipes.js): Jídlo → Recepty
/// lists the saved recipes and the library with search; a recipe shows its
/// portion, ingredients, steps and allergens, saves with the bookmark and logs one
/// portion. The server answers only where the library is on (staging, and the
/// owner's account on the live server until the food version ships), so Jídlo
/// shows "Recepty" only when the saved recipes load (Petr 2026-11-27, build N.2).
/// No photos yet.
extension EnvironmentValues {
    /// Jídlo shows "Recepty" (FoodView loads the saved recipes once).
    @Entry var recipesOn = false
}

struct LibraryRecipe: Decodable, Hashable, Identifiable {
    let id: String
    let title: String
    let slot: String?
    let minutes: Int?
    let allergens: [String]?
    let kcal: Double?
    let protein: Double?
    let carbs: Double?
    let fat: Double?
    /// A batch dish of the meal plan (src/meal-plan.js cookPeriod): cooked on
    /// "cook" for "days" days from "from".
    var shared: FoodHome.SharedMeal? = nil
    var kept: Bool? = nil
    var overBudget: Bool? = nil
    var change: String? = nil
    var stockGrams: Double? = nil
    var useFirst: String? = nil
    var batch: Batch? = nil
    var difficulty: Int? = nil
    var freezeAfter: Int? = nil
    var wholeDelta: Double? = nil
    var proteinDelta: Double? = nil
    /// Today's portion (src/meal-plan.js portion): the carb side's factor
    /// ("side") or the whole dish's ("whole"), and what it gives.
    var portion: Portion? = nil
    /// What of the user's "Nejím" list the recipe has (src/recipes.js avoidHits).
    var avoid: [String]? = nil
    /// The first day of the cooking period the dish belongs to (Swap keeps it there).
    var plan: String? = nil

    struct Portion: Decodable, Hashable {
        let side: Double?
        let whole: Double?
        let kcal: Double?
        let carbs: Double?
        let protein: Double?
        let fat: Double?
        /// Even the largest portion leaves the meal short of carbs: add a side.
        var short: Bool? = nil
        var proteinFactor: Double? = nil
        /// Why it is bigger today ("Víc přílohy na dnešní jízdu (3 h).").
        var reason: String? = nil
    }

    struct Batch: Decodable, Hashable {
        let cook: String
        let from: String
        let days: Int
    }
}

struct LibraryRecipePage: Decodable {
    let recipes: [LibraryRecipe]
    let total: Int?
    let next: String?
}

struct RecipeMarks: Decodable, Equatable {
    var saved: [String]
    var hidden: [String]
}

/// One recipe in the app's language (the library's whole record).
struct LibraryRecipeDetail: Decodable, Equatable {
    let id: String
    let title: String
    let total_min: Int?
    let servings_base: Double?
    let allergens: [String]?
    let components: [Component]?
    let phases: [Phase]?
    let nutrition_per_serving: Nutrition?
    var adjustedMicros: [String: Double]? = nil
    var storage_note: String? = nil
    var ingredientBindings: [IngredientBinding]? = nil
    struct IngredientBinding: Decodable, Equatable {
        let step: String
        let token: String
        let prefix: String
        let amount: Double
        let role: String
        let pantry: Bool
    }
    var waterBindings: [WaterBinding]? = nil
    struct WaterBinding: Decodable, Equatable { let step: String; let token: String; let ml: Int; let side: Bool }
    var one_pot: Bool? = nil
    var nutrition_per_component: [Part]? = nil
    struct Part: Decodable, Equatable { let role: String; let fibre: Double?; let salt: Double?; var sugar_g: Double? = nil; var kcal, protein, carbs, fat: Double? }
    var avoid: [String]? = nil

    struct Component: Decodable, Equatable { var role: String? = nil; let items: [Item]? }
    struct Item: Decodable, Equatable { var cooked_yield: Double? = nil; let display: String?; let grams: Double?; var name: String? = nil; var pantry: Bool? = nil; var k: String? = nil; var untracked: String? = nil }
    struct Phase: Decodable, Equatable { let title: String?; let steps: [String]? }
    struct Nutrition: Decodable, Equatable { let kcal: Double?; let protein: Double?; let carbs: Double?; let fat: Double?
        var fibre: Double? = nil
        var salt: Double? = nil
        var sugar_g: Double? = nil
        var micros: [String: Double?]? = nil
    }

    /// One portion to log, named as the recipe ("composed": not saved again as a food).
    var product: FoodProduct { product(nil) }

    /// Today's portion when the plan changed it, else the recipe's.
    func product(_ portion: LibraryRecipe.Portion?) -> FoodProduct {
        let n = nutrition_per_serving
        var p = FoodProduct(name: title, calories_100g: portion?.kcal ?? n?.kcal, protein_100g: portion?.protein ?? n?.protein,
                            carbs_100g: portion?.carbs ?? n?.carbs, fat_100g: portion?.fat ?? n?.fat)
        let whole = portion?.whole ?? 1
        let side = portion?.side ?? 1
        let protein = portion?.proteinFactor ?? 1
        func adjusted(_ value: Double?, _ key: KeyPath<Part, Double?>) -> Double? {
            guard let value else { return nil }
            if side == 1 && protein == 1 { return value * whole }
            guard let parts = nutrition_per_component, !parts.isEmpty else { return nil }
            var sum = 0.0
            for part in parts {
                guard let amount = part[keyPath: key] else { return nil }
                sum += amount * (part.role == "carb" ? side : part.role == "protein" ? protein : 1)
            }
            return sum / max(1, servings_base ?? 1)
        }
        p.fiber_100g = adjusted(n?.fibre, \.fibre)
        p.salt_100g = adjusted(n?.salt, \.salt)
        p.sugars_100g = adjusted(n?.sugar_g, \.sugar_g)
        // Each recorded meal carries a language-independent recipe identifier.
        p.catalog_key = "aurin-recipe:" + id
        let sides = components?.filter { $0.role == "carb" } ?? []
        let parts = nutrition_per_component?.filter { $0.role == "carb" } ?? []
        if one_pot != true, sides.count == 1, parts.count == 1,
           let items = sides.first?.items, items.count == 1, let rice = items.first,
           ["usda_sr_legacy:168877", "usda_sr_legacy:169703"].contains(rice.k ?? ""),
           let grams = rice.grams, let yieldFactor = rice.cooked_yield, yieldFactor > 1,
           let part = parts.first, let energy = part.kcal, let carbs = part.carbs,
           let fat = part.fat, let protein = part.protein {
            let scale = (portion?.side ?? whole) / max(1, servings_base ?? 1)
            p.riceSide = ["grams": (grams * yieldFactor * scale).rounded(), "kcal": energy * scale,
                          "carbs": carbs * scale, "fat": fat * scale, "protein": protein * scale,
                          "fiber": (part.fibre ?? 0) * scale, "sugar": (part.sugar_g ?? 0) * scale, "salt": (part.salt ?? 0) * scale]
        }
        // The catalogue has micronutrients only for the whole dish.
        if side == 1 && protein == 1 {
            p.micros_100g = n?.micros?.compactMapValues { value in value.map { $0 * whole } }
        }
        if side != 1 || protein != 1 { p.micros_100g = adjustedMicros }
        p.nutrition_basis = "portion"
        p.source = "composed"
        return p
    }
}

extension APIClient {
    func libraryRecipes(query: String, cursor: String? = nil) async throws -> LibraryRecipePage {
        guard APIClient.foodBuild != nil else { throw APIError.unauthorized }
        var items = [URLQueryItem(name: "limit", value: "30")]
        if !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        var parts = URLComponents()
        parts.queryItems = items
        return try await get("/app/api/recipes" + (parts.url?.absoluteString ?? ""))
    }

    func libraryRecipe(id: String, portion: LibraryRecipe.Portion? = nil) async throws -> LibraryRecipeDetail {
        struct Response: Decodable { let recipe: LibraryRecipeDetail }
        let encoded = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        let query = "?side=" + String(portion?.side ?? 1) + "&protein=" + String(portion?.proteinFactor ?? 1)
        let response: Response = try await get("/app/api/recipes/" + encoded + query)
        return response.recipe
    }

    func recipeMarks() async throws -> RecipeMarks {
        guard APIClient.foodBuild != nil else { throw APIError.unauthorized }
        return try await get("/app/api/recipes/marks")
    }

    /// "saved", "hidden" or nil (no mark).
    func markRecipe(id: String, mark: String?) async throws -> RecipeMarks {
        let body: JSONObject = ["id": .string(id), "mark": mark.map { .string($0) } ?? .null]
        return try await send("/app/api/recipes/marks", method: "PUT", body: body)
    }

    /// Swap for the meal plan: this dish on the meal for its cooking period.
    func planRecipe(start: String, meal: String, id: String?) async throws {
        struct Response: Decodable { let status: String? }
        let body: JSONObject = ["start": .string(start), "meal": .string(meal), "id": id.map { .string($0) } ?? .null]
        let _: Response = try await send("/app/api/recipes/plan", method: "PUT", body: body)
    }
}

/// Jídlo → Recepty: search, the saved recipes, then the library.
struct RecipesView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @AppStorage("food.recipeIntro.v1") private var introSeen = false
    @State private var query = ""
    @State private var marks: RecipeMarks?
    @State private var saved: [LibraryRecipe] = []
    @State private var list: [LibraryRecipe] = []
    @State private var next: String?
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Recepty", back: { dismiss() })
                    if !introSeen {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Jak vybírám jídla").font(Typo.bodyStrong)
                            Text("Porci upravím podle tréninku a toho, co už máš zapsané. V týdnu najdeš plán vaření a nákup. Jídlo se do deníku započítá až po zapsání.")
                                .font(Typo.body).fixedSize(horizontal: false, vertical: true)
                            NavigationLink { AvoidSettingsView() } label: { Text("Nejím") }
                            NavigationLink { MealSlotsSettingsView() } label: { Text("Jídla dne") }
                            Button("Rozumím") { introSeen = true }
                        }.padding(16).cardSurface(cornerRadius: 22).padding(.top, 14)
                    }
                    HStack(spacing: 10) {
                        Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
                        TextField("Hledat recept", text: $query)
                            .scaledFont(19)
                            .submitLabel(.search)
                            .autocorrectionDisabled()
                        if loading { ProgressView() }
                    }
                    .frame(height: 48)
                    .overlay(alignment: .bottom) { Rectangle().fill(Palette.ink.opacity(0.25)).frame(height: 1) }
                    .padding(.top, 18)

                    if let error {
                        Text(error).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 16)
                    }
                    if query.isEmpty && !saved.isEmpty {
                        SectionLabel(text: "Uložené").padding(.top, 24).padding(.horizontal, 4)
                        rows(saved)
                    }
                    SectionLabel(text: query.isEmpty ? "Knihovna" : "Výsledky").padding(.top, 24).padding(.horizontal, 4)
                    if list.isEmpty && !loading && error == nil {
                        Text("Žádný recept to nenašlo.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 12)
                    } else {
                        rows(list, more: next != nil)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Recepty", pinTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task(id: query) {
            if !query.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
            guard !Task.isCancelled else { return }
            await load(reset: true)
        }
        .task { await loadSaved() }
    }

    /// The saved rows after a bookmark on a recipe page, without reading them again.
    private func keep(_ rows: [LibraryRecipe], _ recipe: LibraryRecipe, _ marks: RecipeMarks) -> [LibraryRecipe] {
        let all = rows.contains { $0.id == recipe.id } ? rows : [recipe] + rows
        return all.filter { marks.saved.contains($0.id) }
    }

    private func rows(_ recipes: [LibraryRecipe], more: Bool = false) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(recipes.enumerated()), id: \.element.id) { index, recipe in
                // The Food tab's path holds AppRoute only, so the detail is pushed as a destination.
                NavigationLink {
                    RecipeDetailView(row: recipe, changed: { new in marks = new; saved = keep(saved, recipe, new) })
                } label: { RecipeRow(recipe: recipe, saved: marks?.saved.contains(recipe.id) == true) }
                    .buttonStyle(.plain)
                if index < recipes.count - 1 || more { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            if more {
                Button { Task { await load(reset: false) } } label: {
                    Text("Další recepty").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 48)
                }
                .buttonStyle(.plain)
                .disabled(loading)
            }
        }
        .padding(.horizontal, 16)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func load(reset: Bool) async {
        loading = true
        do {
            let page = try await model.api.libraryRecipes(query: query.trimmingCharacters(in: .whitespaces), cursor: reset ? nil : next)
            list = reset ? page.recipes : list + page.recipes
            next = page.next
            error = nil
            loading = false
        } catch {
            // A newer search cancelled this one: the newer one shows its own answer.
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            self.error = error.localizedDescription
            loading = false
        }
    }

    /// The saved recipes, newest first: one detail read each (the list route has no ids filter), at most 20.
    private func loadSaved() async {
        do {
            let marks = try await model.api.recipeMarks()
            self.marks = marks
            var rows: [LibraryRecipe] = []
            for id in marks.saved.prefix(20) {
                if let d = try? await model.api.libraryRecipe(id: id) {
                    let n = d.nutrition_per_serving
                    rows.append(LibraryRecipe(id: d.id, title: d.title, slot: nil, minutes: d.total_min, allergens: d.allergens,
                                              kcal: n?.kcal, protein: n?.protein, carbs: n?.carbs, fat: n?.fat))
                }
            }
            saved = rows
        } catch { }
    }
}

struct RecipeRow: View {
    let recipe: LibraryRecipe
    var saved = false

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(recipe.title).font(.body.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(2)
                    .multilineTextAlignment(.leading)
                if let minutes = recipe.minutes {
                    Text(Fmt.duration(minutes)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                if let level = recipe.difficulty, (1...3).contains(level) {
                    Label(String(level) + "/3", systemImage: "chef.hat").font(Typo.caption).foregroundStyle(Palette.muted)
                }
                if let avoid = recipe.avoid, !avoid.isEmpty {
                    Text(RecipeDetailView.avoidLine(avoid)).font(Typo.caption).foregroundStyle(Palette.rust)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            if saved {
                Image(systemName: "bookmark.fill").scaledFont(14).foregroundStyle(Palette.ink)
                    .accessibilityLabel(L10n.tr("Uložený"))
            }
            if let kcal = recipe.kcal {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(Fmt.int(kcal)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                    Text("kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
        }
        .padding(.vertical, 14)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }
}

/// One library recipe: the portion's kcal and macros, the ingredients, what it
/// contains, the steps; the bookmark saves it, "Zapsat" logs one portion.
struct RecipeDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let row: LibraryRecipe
    /// nil until the saved recipes load; the bookmark waits for it.
    @State private var saved: Bool?
    var changed: (RecipeMarks) -> Void = { _ in }
    @State private var recipe: LibraryRecipeDetail?
    @State private var error: String?
    @State private var logging = false
    /// "Na uvaření": the ingredients for this many servings.
    @State private var cooking = false
    @State private var servings: Int?
    @State private var batchRow: LibraryRecipe?
    @State private var cookMode = false
    /// "Nenabízet" (NAVRH.md: Don't suggest again, with undo): nil until the marks load.
    @State private var hidden: Bool?

    /// The meal it was suggested for (Food's meal row); else the meal of the time of day.
    var meal: String? = nil
    /// After logging, from the "+" sheet: close the sheet too.
    var done: (() -> Void)? = nil

    /// cook: opened from "Uvařit" (Food, Week), so it starts on "Na uvaření" for the whole household.
    init(row: LibraryRecipe, meal: String? = nil, cook: Bool = false, done: (() -> Void)? = nil, changed: @escaping (RecipeMarks) -> Void = { _ in }) {
        self.row = row
        _cooking = State(initialValue: cook)
        self.meal = meal
        self.done = done
        self.changed = changed
    }

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "", back: { dismiss() })
                    Text(recipe?.title ?? row.title).font(Typo.heading(31, relativeTo: .title)).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 8)
                    if let minutes = recipe?.total_min ?? row.minutes {
                        Text(Fmt.duration(minutes)).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 6)
                    }
                    if let avoid = recipe?.avoid ?? row.avoid, !avoid.isEmpty {
                        Text(Self.avoidLine(avoid)).font(Typo.small).foregroundStyle(Palette.rust)
                            .fixedSize(horizontal: false, vertical: true).padding(.top, 6)
                    }
                    macros.padding(.top, 18)

                    Button { logging = true } label: {
                        Text("Zapsat").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(recipe == nil || model.demo)
                    .padding(.top, 18)

                    if let error {
                        Text(error).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 16)
                    }
                    if let recipe {
                        content(recipe)
                    } else if error == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "",
                      trailing: ChromeAction(systemImage: saved == true ? "bookmark.fill" : "bookmark",
                                             label: saved == true ? "Odebrat z uložených" : "Uložit recept", text: nil,
                                             enabled: saved != nil && !model.demo) { Task { await toggleSaved() } },
                      coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .sheet(isPresented: $logging) {
            if let recipe {
                NavigationStack {
                    FoodAmountView(product: recipe.product(row.portion), meal: meal ?? MealSlot.now(slots: model.food?.mealSlots), done: { logging = false; done?() })
                }
            }
        }
        .task { await load() }
        .task(id: cooking) {
            guard cooking, batchRow == nil, row.wholeDelta == nil, (row.batch?.days ?? 1) > 1 else { return }
            let today = AppModel.localDate(Date())
            if let week: CookingWeek = try? await model.api.get("/app/api/food/week-plan?date=" + today),
               !Task.isCancelled, week.days.count == 7 {
                batchRow = row.forCooking(in: week.days)
            }
        }
    }

    private var macros: some View {
        let n = recipe?.nutrition_per_serving, p = row.portion
        let values: [(String, Double?, String, Color?)] = [
            ("kcal", p?.kcal ?? n?.kcal ?? row.kcal, "", nil),
            ("Sacharidy", p?.carbs ?? n?.carbs ?? row.carbs, " g", Palette.carbs),
            ("Bílkoviny", p?.protein ?? n?.protein ?? row.protein, " g", Palette.protein),
            ("Tuky", p?.fat ?? n?.fat ?? row.fat, " g", Palette.fat)
        ]
        return VStack(alignment: .leading, spacing: 8) {
            Text(p == nil ? "Jedna porce" : "Tvoje porce dnes").font(Typo.caption).foregroundStyle(Palette.muted)
            HStack(alignment: .top, spacing: 0) {
                ForEach(values.indices, id: \.self) { index in
                    let (label, value, unit, color) = values[index]
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 5) {
                            if let color { Circle().fill(color).frame(width: 6, height: 6) }
                            Text(L10n.tr(label)).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Text(value.map { Fmt.int($0) + unit } ?? "–").font(Typo.number(24)).foregroundStyle(Palette.ink)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .padding(16)
        .cardSurface(cornerRadius: 22)
    }

    /// A number stays on the line of what follows it ("1.5 l", "20 cm"), and a
    /// range stays whole ("2–3 minutes").
    static func keepUnits(_ text: String) -> String {
        text.replacing(#/(\d) /#) { "\($0.1)\u{00A0}" }
            .replacing(#/(\d)–(\d)/#) { "\($0.1)–\u{2060}\($0.2)" }
    }

    /// How many people the user cooks for (Settings → Jídla dne).
    private var household: Int { max(1, model.food?.household ?? 1) }
    /// The servings to cook: everyone, for every day of the batch, up to eight people for seven days.
    private var cookServings: Int { servings ?? household * (row.batch?.days ?? 1) }

    @ViewBuilder private func content(_ recipe: LibraryRecipeDetail) -> some View {
        let amounts = RecipeAmounts(recipe, row: batchRow ?? row, cooking: cooking, servings: cookServings, people: household, manual: cooking && servings != nil)
        let items = amounts.ingredients
        SectionLabel(text: "Suroviny").padding(.top, 26).padding(.horizontal, 4)
        Picker("", selection: $cooking) {
            Text(row.portion == nil ? "Jedna porce" : "Tvoje porce dnes").tag(false)
            Text("Na uvaření").tag(true)
        }
        .pickerStyle(.segmented)
        .padding(.top, 8)
        if cooking, let shared = row.shared {
            SharedPortions(shared: shared)
        } else if cooking {
            CountRow(title: "Porcí", value: cookServings, range: 1...56) { servings = $0 == household * (row.batch?.days ?? 1) ? nil : $0 }
                .padding(.horizontal, 16)
                .cardSurface(cornerRadius: 22)
                .padding(.top, 8)
            if row.batch != nil && recipe.one_pot != true && recipe.components?.contains(where: { $0.role == "carb" }) == true {
                Text("Přílohu vař každý den zvlášť, podle porce toho dne.").font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 10).padding(.horizontal, 4)
            }

        } else if row.portion?.short == true {
            Text("I po úpravě má jídlo méně sacharidů, než vychází na trénink. Můžeš si vybrat jiný recept.").font(Typo.small).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 10).padding(.horizontal, 4)
        } else if let reason = row.portion?.reason {
            Text(verbatim: reason).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 10).padding(.horizontal, 4)
        } else if let side = row.portion?.side, side > 1 {
            Text("Víc přílohy na dnešní trénink.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 10).padding(.horizontal, 4)
        }
        if cooking, row.shared == nil, household > 1, let share = RecipePortion.share(mine: row.portion?.kcal ?? recipe.nutrition_per_serving?.kcal, base: recipe.nutrition_per_serving?.kcal, people: household) {
            Text(L10n.f("Dnes při dělení: ty cca %lld %%, každý další cca %lld %%.", share.mine, share.other))
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.top, 10).padding(.horizontal, 4)
        }
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                Text(Self.keepUnits(item)).font(Typo.body).foregroundStyle(Palette.ink).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 11)
                if index < items.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
        }
        .padding(.horizontal, 16)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
        if let allergens = recipe.allergens, !allergens.isEmpty {
            Text(L10n.f("Obsahuje: %@. Zkontroluj etiketu.", allergens.map(Self.allergen).joined(separator: ", ")))
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.top, 10).padding(.horizontal, 4)
        }
        if amounts.needsNote { Text("Množství v původním postupu se může lišit. Řiď se přepočítaným seznamem surovin.").font(Typo.small).foregroundStyle(Palette.rust) }
        if let limit = row.freezeAfter {
            Text(L10n.f("Porce na další dny dej rovnou do mrazáku. V lednici počítej nejvýš s %lld dny. Řiď se pokyny pro jednotlivé suroviny.", limit))
                .font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true)
        }
        if let note = recipe.storage_note, !note.isEmpty {
            Label(note, systemImage: "snowflake").font(Typo.small).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 12)
        }
        HStack(alignment: .firstTextBaseline) {
            SectionLabel(text: "Postup")
            Spacer()
            if !(recipe.phases ?? []).isEmpty {
                Button { cookMode = true } label: {
                    HStack(spacing: 6) {
                        Text("Režim vaření")
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold)
                    }
                    .linkPill()
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, 26).padding(.horizontal, 4)
        .fullScreenCover(isPresented: $cookMode) {
            CookModeView(recipe: recipe, ingredients: items, amounts: amounts, shared: cooking ? row.shared : nil)
        }
        VStack(alignment: .leading, spacing: 14) {
            ForEach(Array((recipe.phases ?? []).enumerated()), id: \.offset) { _, phase in
                VStack(alignment: .leading, spacing: 8) {
                    if let title = phase.title { Text(title).font(Typo.bodyStrong).foregroundStyle(Palette.ink) }
                    ForEach(Array((phase.steps ?? []).enumerated()), id: \.offset) { _, step in
                        Text(Self.keepUnits(amounts.step(step))).font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
        if let hidden, !model.demo {
            VStack(alignment: .leading, spacing: 6) {
                if hidden {
                    Text("Tenhle recept už nenabídneme. Vrátit ho jde i v Nastavení → Výživa → Strava → Skryté recepty.")
                        .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
                Button { Task { await toggleHidden() } } label: {
                    Text(hidden ? "Znovu nabízet" : "Nenabízet tento recept").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 48)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 22)
        }
    }

    /// "Obsahuje lepek a vepřové, které nejíš." (Settings → Diet → I don't eat).
    static func avoidLine(_ avoid: [String]) -> String {
        let names = avoid.map { key in
            AvoidSettingsView.allergens.contains(key) ? allergen(key)
                : AvoidSettingsView.groups.contains(key) ? AvoidSettingsView.group(key).lowercased() : key
        }
        let list = names.count > 1 ? names.dropLast().joined(separator: ", ") + " " + L10n.tr("a") + " " + names[names.count - 1] : names.first ?? ""
        return L10n.f("Obsahuje %@, které nejíš.", list)
    }

    static func allergen(_ key: String) -> String {
        switch key {
        case "gluten": return L10n.tr("lepek")
        case "crustaceans": return L10n.tr("korýši")
        case "eggs": return L10n.tr("vejce")
        case "fish": return L10n.tr("ryby")
        case "peanuts": return L10n.tr("arašídy")
        case "soy": return L10n.tr("sója")
        case "milk": return L10n.tr("mléko")
        case "tree_nuts": return L10n.tr("ořechy")
        case "celery": return L10n.tr("celer")
        case "mustard": return L10n.tr("hořčice")
        case "sesame": return L10n.tr("sezam")
        case "sulphites": return L10n.tr("siřičitany")
        case "lupin": return L10n.tr("vlčí bob")
        case "molluscs": return L10n.tr("měkkýši")
        default: return key
        }
    }

    private func load() async {
        async let marks = try? model.api.recipeMarks()
        do { recipe = try await model.api.libraryRecipe(id: row.id, portion: row.portion); error = nil }
        catch { self.error = error.localizedDescription }
        if let marks = await marks { saved = marks.saved.contains(row.id); hidden = marks.hidden.contains(row.id) }
    }

    /// Don't suggest again, or suggest again (the undo).
    private func toggleHidden() async {
        guard let now = hidden else { return }
        hidden = !now
        do {
            let marks = try await model.api.markRecipe(id: row.id, mark: now ? nil : "hidden")
            saved = marks.saved.contains(row.id)
            changed(marks)
            await model.refreshFood()
        }
        catch { hidden = now; self.error = error.localizedDescription }
    }

    private func toggleSaved() async {
        guard let now = saved else { return }
        let want = !now
        saved = want
        do {
            let marks = try await model.api.markRecipe(id: row.id, mark: want ? "saved" : nil)
            changed(marks)
        }
        catch { saved = now; self.error = error.localizedDescription }
    }
}
