import SwiftUI

/// Food → My recipes (approved `household`): saved and own recipes, and the
/// ones not to suggest, with the way back.
struct MyRecipesView: View {
    @Environment(AppModel.self) private var model
    var store: MealPlanStore = .shared
    @State var saved: [PlannedDish] = []
    @State var hidden: [PlannedDish] = []
    @State private var own: [FoodRecipe] = []
    @State private var found: [PlannedDish] = []
    @State private var query = ""
    /// What `found` answers.
    @State private var searched = ""
    @State private var editing: Editing?
    @State private var loaded = false
    @State private var failed = false
    @State private var problem: String?

    /// nil: a new recipe.
    struct Editing: Identifiable {
        var recipe: FoodRecipe?
        var id: String { recipe?.id ?? "new" }
    }

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: L10n.tr("Moje recepty")) {
            VStack(alignment: .leading, spacing: 0) {
                MealTitle(text: L10n.tr("Moje recepty"))
                TextField("", text: $query, prompt: Text("Hledat recepty").foregroundStyle(Palette.muted))
                    .scaledFont(17).foregroundStyle(Palette.ink).autocorrectionDisabled().submitLabel(.search)
                    .padding(.horizontal, 16).frame(minHeight: 50).cardSurface(cornerRadius: 18)
                    .accessibilityLabel(L10n.tr("Hledat recepty"))
                    .padding(.top, 16)
                if !search.isEmpty {
                    if found.isEmpty, searched == search {
                        Text("Nic se nenašlo.").font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 22)
                    } else if !found.isEmpty { group(L10n.tr("Nalezené")) { rows(found) } }
                } else {
                    AddLink(title: "Přidat recept") { editing = Editing() }.disabled(model.demo).padding(.top, 12)
                    if failed, saved.isEmpty, hidden.isEmpty {
                        RetryRow(message: "Recepty se nepodařilo načíst") { await load() }.padding(18).cardSurface(cornerRadius: 22).padding(.top, 20)
                    } else if loaded || !saved.isEmpty {
                        if saved.isEmpty, own.isEmpty {
                            Text("Uložené recepty najdeš tady. Uložíš je záložkou v receptu.").font(Typo.body).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true).padding(.top, 18)
                        }
                        if !saved.isEmpty { group(L10n.tr("Uložené")) { rows(saved) } }
                        if !own.isEmpty { group(L10n.tr("Moje vlastní")) { ownRows } }
                        if !hidden.isEmpty { hiddenRows }
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                if let problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.rust).padding(.top, 14) }
            }
        }
        .task { await load() }
        .task(id: search) {
            guard !search.isEmpty, !model.demo else { found = []; return }
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled, let list = try? await model.api.recipes(matching: search), !Task.isCancelled else { return }
            found = list
            searched = search
        }
        .sheet(item: $editing) { item in
            NavigationStack {
                RecipeEditorView(recipe: item.recipe, saved: {
                    editing = nil
                    Task { await load() }
                })
            }
            .presentationBackground(Palette.sheet)
        }
    }

    private var search: String { query.trimmingCharacters(in: .whitespaces) }

    private func load() async {
        guard !model.demo else { loaded = true; return }
        await store.load(model)
        await store.loadMarks(model)
        guard let marks = store.marks else { failed = true; return }
        do {
            // The newest first.
            async let keep = model.api.recipes(ids: marks.saved.reversed())
            async let drop = model.api.recipes(ids: marks.hidden.reversed())
            async let mine = try? model.api.recipes()
            (saved, hidden) = try await (keep, drop)
            own = await mine ?? own
            loaded = true
            failed = false
        } catch { if !AppModel.isCancellation(error) { failed = true } }
    }

    private func group(_ title: String, @ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(title)
            content()
        }
        .padding(.top, 26)
    }

    /// Where a recipe from here goes: the next pot not cooked yet, or tonight.
    private func preview(_ dish: PlannedDish) -> DishPreview {
        let today = AppModel.localDate(Date())
        func open(_ day: String) -> Bool { day >= today && store.week?.meal(day, "dinner").map { !MealPlanStore.isLogged($0) } == true }
        let day = store.cookDates.first(where: open) ?? store.week?.days.map(\.date).first(where: open) ?? today
        let now = store.week?.meal(day, "dinner")
        return DishPreview(date: day, meal: "dinner", dish: dish, replaces: now?.recipe?.id ?? now?.simple?.id)
    }

    private func rows(_ list: [PlannedDish]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, dish in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                Button { model.push(.dishPreview(preview(dish))) } label: {
                    HStack(spacing: 10) {
                        FoodCluster(names: dish.plate ?? [dish.title], size: 44)
                        Text(verbatim: dish.title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                        if let minutes = dish.minutes { Text(verbatim: Fmt.duration(minutes)).scaledFont(15).foregroundStyle(Palette.muted) }
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                    }
                    .multilineTextAlignment(.leading).padding(.vertical, 10).frame(minHeight: 66).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
    }

    private var ownRows: some View {
        VStack(spacing: 0) {
            ForEach(Array(own.enumerated()), id: \.element.id) { i, recipe in
                if i > 0 { SettingsDivider() }
                Button { editing = Editing(recipe: recipe) } label: { SettingsRow(title: recipe.name, value: recipe.servings.map { L10n.plural("%lld porcí", Int($0.rounded())) }) }
                    .buttonStyle(.plain)
            }
        }
        .cardSurface(cornerRadius: 22)
    }

    private var hiddenRows: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Skryté recepty"), String(hidden.count))
            Text("Co už je v plánu, tam zůstane.").font(Typo.body).foregroundStyle(Palette.muted)
            VStack(spacing: 0) {
                ForEach(Array(hidden.enumerated()), id: \.element.id) { i, dish in
                    if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    HStack(spacing: 10) {
                        Text(verbatim: dish.title).scaledFont(16).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Button {
                            Task {
                                problem = await store.mark(model, dish.id, nil)
                                if problem == nil { withMotion { hidden.removeAll { $0.id == dish.id } } }
                            }
                        } label: {
                            Text("Obnovit").scaledFont(15, weight: .medium).foregroundStyle(MealLook.onMint).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel(L10n.f("Obnovit: %@", dish.title))
                    }
                    .frame(minHeight: 50)
                }
            }
            .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
            Text("Obnovené recepty se zase mohou objevit v dalších plánech.").font(Typo.body).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 26)
    }
}

/// "Meals this week" under Food's Today card, with what comes next.
struct MealsWeekRow: View {
    @Environment(AppModel.self) private var model
    let food: FoodSnapshot
    var store: MealPlanStore = .shared

    private var dinner: FoodSnapshot.Meal? { food.meals.first { $0.type == "dinner" } }

    private var line: String {
        if food.cooking?.days == nil { return L10n.tr("Dokončit nastavení") }
        guard let dinner else { return L10n.tr("Podívat se na týden") }
        if MealPlanStore.isLogged(dinner) { return L10n.tr("Večeře zapsána") }
        if let dish = dinner.recipe, dish.batch?.cook == food.date {
            let plates = L10n.plural("%lld porcí", store.batch(dish, date: food.date, meal: "dinner").plates)
            return food.date == AppModel.localDate(Date()) ? L10n.f("Dnes vaříš, %@", plates) : L10n.f("Vaření, %@", plates)
        }
        return MealLook.title(dinner).nilIfBlank.map { L10n.f("Večeře: %@", $0) } ?? L10n.tr("Podívat se na týden")
    }

    var body: some View {
        Button { model.push(food.cooking?.days == nil ? .mealPlanSetup : .mealWeek) } label: {
            HStack(spacing: 14) {
                FoodCluster(names: dinner.map(MealLook.foods) ?? [], size: 48)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Jídla tento týden").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                    Text(verbatim: line).scaledFont(15).foregroundStyle(MealLook.onMint)
                }
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
            }
            .padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .cardSurface(cornerRadius: 22).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("food.mealWeek")
    }
}
