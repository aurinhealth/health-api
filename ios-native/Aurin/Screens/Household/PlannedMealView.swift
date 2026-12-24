import SwiftUI

/// A dish or plain foods picked in Swap, before they take the meal.
struct DishPreview: Hashable {
    let date: String
    let meal: String
    var dish: PlannedDish? = nil
    var simple: SimpleMeal? = nil
    /// What the plan has now, for Undo.
    var replaces: String? = nil

    var id: String { dish?.id ?? simple?.id ?? "" }
    var title: String { dish?.title ?? simple?.title ?? "" }
}

/// A planned meal opened from Meals this week: what it gives, who gets what,
/// its ingredients and steps (approved `household`). With `preview`, the dish
/// from Swap and one button that puts it in the plan.
struct PlannedMealView: View {
    @Environment(AppModel.self) private var model
    let date: String
    let meal: String
    var preview: DishPreview? = nil
    var store: MealPlanStore = .shared
    @State var guide: CookGuide? = nil
    @State private var failed = false
    @State private var cooking: DishPick?
    @State private var swapping = false
    @State private var hiding = false
    @State private var problem: String?
    @State private var saving = false

    private var planned: FoodSnapshot.Meal? { store.day(date)?.meals.first { $0.type == meal } }
    private var dish: PlannedDish? {
        guard let preview else { return planned?.recipe }
        guard var dish = preview.dish else { return nil }
        // It feeds the same meals as the dish it would replace.
        if dish.batch == nil { dish.batch = planned?.recipe?.batch }
        return dish
    }
    private var simple: SimpleMeal? { preview.map { $0.simple } ?? (dish == nil ? planned?.simple : nil) }
    private var batch: CookBatch? { dish.map { store.batch($0, date: date, meal: meal) } }
    private var target: FoodSnapshot.Suggestion? { planned?.target }
    private var logged: Bool { planned.map(MealPlanStore.isLogged) ?? false }
    private var leftover: Bool { preview == nil && dish?.batch?.leftover == true }
    /// Cooked to the last step on this phone, not logged yet.
    private var cooked: Bool { preview == nil && store.isCooked(date, dish) }
    private var id: String { dish?.id ?? simple?.id ?? "" }
    private var saved: Bool { store.marks?.saved.contains(id) ?? dish?.saved ?? false }

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: dish?.title ?? simple?.title, info: dish == nil ? nil : bookmark) {
            VStack(alignment: .leading, spacing: 0) {
                head
                if let dish { recipe(dish) } else if let simple { foods(simple) }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if preview != nil {
                PrimaryButton(title: useTitle, busy: saving, action: use).disabled(saving)
                    .padding(.horizontal, PageGrid.margin).padding(.top, 14).padding(.bottom, PageGrid.tabBottom)
            }
        }
        .task(id: guideKey) { await loadGuide() }
        .task(id: model.dataRevision) {
            await store.load(model)
            if store.marks == nil { await store.loadMarks(model) }
        }
        .fullScreenCover(item: $cooking) { CookingScreen(date: $0.date, meal: $0.meal) }
        .sheet(isPresented: $swapping) { SwapSheet(date: date, meal: meal, store: store) }
        .alert(L10n.tr("Skrýt recept?"), isPresented: $hiding) {
            Button(L10n.tr("Skrýt recept"), role: .destructive) { hide() }
            Button(L10n.tr("Zrušit"), role: .cancel) {}
        } message: {
            Text("Recept z tvého plánu nezmizí, jen ho příště nenavrhneme. Vrátíš ho v Mých receptech.")
        }
        .alert(L10n.tr("Nepovedlo se"), isPresented: Binding(get: { problem != nil }, set: { if !$0 { problem = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(verbatim: problem ?? "") }
    }

    private var bookmark: ChromeAction {
        ChromeAction(systemImage: saved ? "bookmark.fill" : "bookmark", label: L10n.tr(saved ? "Odebrat z uložených" : "Uložit recept"), enabled: !model.demo) {
            Task { problem = await store.mark(model, id, saved ? nil : "saved") }
        }
    }

    // MARK: The numbers

    private var head: some View {
        let kcal = dish?.eatKcal ?? simple?.kcal
        let goal = target?.kcal ?? planned?.suggestion?.kcal
        return VStack(spacing: 6) {
            Text(verbatim: dish?.title ?? simple?.title ?? "").font(Typo.heading(33, relativeTo: .title)).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Text(verbatim: line).font(Typo.body).foregroundStyle(Palette.muted)
            if let kcal {
                VStack(spacing: 0) {
                    HStack(alignment: .lastTextBaseline, spacing: 8) {
                        Text(verbatim: Fmt.int(kcal)).font(Typo.number(62))
                        Text(verbatim: "kcal").font(Typo.number(27))
                    }
                    .foregroundStyle(Palette.ink)
                    .padding(.bottom, Typo.numberTrim(62))
                    if let goal { Text(verbatim: L10n.f("z %@ kcal", Fmt.int(goal))).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 8) }
                }
                .accessibilityElement(children: .combine)
                ZStack {
                    TickRing(fraction: goal.map { $0 > 0 ? kcal / $0 : 1 } ?? 1)
                    DishPlate(names: dish.map { $0.plate ?? [$0.title] } ?? simple?.foods.map(\.name) ?? [], size: 180)
                }
                .padding(.top, 10)
                HStack(alignment: .top, spacing: 18) {
                    MealMacroDots(title: "Sacharidy", grams: dish?.eatCarbs ?? simple?.carbs ?? 0, target: target?.carbs, color: Palette.carbs)
                    MealMacroDots(title: "Bílkoviny", grams: dish?.eatProtein ?? simple?.protein ?? 0, target: target?.protein, color: Palette.protein)
                    MealMacroDots(title: "Tuky", grams: dish?.eatFat ?? simple?.fat ?? 0, target: target?.fat, color: Palette.fat)
                }
                .padding(16).cardSurface(cornerRadius: 22).padding(.top, 14)
            }
            if let reason = dish?.portion?.reason {
                Text(verbatim: reason).scaledFont(13).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            }
            if preview == nil { buttons.padding(.top, 10) }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }

    /// "Thu 8 Oct, dinner 19:00, 41 min".
    private var line: String {
        let name = L10n.tr(MealSlot.labels[meal] ?? "Jídlo").lowercased(with: Fmt.locale)
        let time = planned.map(MealLook.time)?.nilIfBlank
        return [Fmt.weekdayDayMonthShort(date), [name, time].compactMap { $0 }.joined(separator: " "), (dish?.minutes ?? simple?.minutes).map { Fmt.duration($0) }]
            .compactMap { $0 }.joined(separator: ", ")
    }

    private var buttons: some View {
        HStack(spacing: 8) {
            if logged {
                Label("Zapsáno", systemImage: "checkmark").scaledFont(16, weight: .semibold).foregroundStyle(MealLook.onMint)
                    .frame(maxWidth: .infinity, minHeight: 46).background(MealLook.mint, in: Capsule())
            } else {
                if dish != nil, !leftover, !cooked { SoftButton(title: "Vařit", strong: true, onCard: false) { cooking = DishPick(date: date, meal: meal) } }
                SoftButton(title: "Zapsat", strong: dish == nil || leftover || cooked, onCard: false) { if let planned { store.log(model, planned, date: date) } }.disabled(model.demo)
                // A box is swapped with its pot, from the cook day.
                if !leftover, !cooked { SoftButton(title: "Vyměnit", onCard: false) { swapping = true } }
            }
        }
    }

    // MARK: A recipe

    @ViewBuilder private func recipe(_ dish: PlannedDish) -> some View {
        if let batch, batch.servings <= 0 {
            Text("Tohle jídlo teď nikdo nejí, všichni jsou mimo domov.").font(Typo.body).foregroundStyle(Palette.secondary)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 30)
        } else if leftover, let guide, let batch { box(dish, guide, batch) } else if let guide, let batch {
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Kdo co dostane"), when)
                if let first = batch.meals.first { PortionsCard(meal: first, guide: guide, names: dish.plate ?? [], freshSide: batch.freshSide) }
                if batch.freshSide, guide.cookedPerServing.carb > 0 {
                    Text("Zvaž uvařenou přílohu a rozděl ji ve stejném poměru. Uvařená váha se může trochu lišit.")
                        .scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.top, 30)
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Suroviny"), L10n.plural("%lld porcí", batch.plates))
                VStack(spacing: 0) {
                    ForEach(Array(guide.ingredients.enumerated()), id: \.element.id) { i, item in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        IngredientRow(item: item, note: batch.freshSide && item.kind == "carb" && batch.boxes.count > 0 ? L10n.tr("na teď") : nil)
                    }
                }
                .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
                LabelNote(contains: guide.allergens, mayContain: guide.mayContain ?? [], estimate: true)
            }
            .padding(.top, 30)
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Postup"))
                VStack(alignment: .leading, spacing: 18) {
                    ForEach(Array(guide.steps.enumerated()), id: \.offset) { i, step in
                        VStack(alignment: .leading, spacing: 5) {
                            Text(verbatim: "\(i + 1). " + step.title + (step.minutes.map { ", " + Fmt.duration($0) } ?? ""))
                                .scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                            Text(verbatim: step.lines.joined(separator: " ")).font(Typo.body).foregroundStyle(Palette.secondary)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityElement(children: .combine)
                    }
                    if let storage = guide.storage {
                        Text(verbatim: storage).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(18).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
            }
            .padding(.top, 30)
        } else if failed {
            RetryRow(message: "Recept se nepodařilo načíst") { await loadGuide() }.padding(18).cardSurface(cornerRadius: 22).padding(.top, 30)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
        if preview == nil {
            Button { hiding = true } label: {
                Text("Tento recept nenavrhovat").scaledFont(16, weight: .medium).foregroundStyle(Palette.rust)
                    .frame(maxWidth: .infinity, minHeight: 48)
            }
            .buttonStyle(.plain).disabled(model.demo).padding(.top, 18)
        }
    }

    /// A meal from the fridge: whose box, the fresh side and how to warm it. What went into the pot is on the cook day.
    @ViewBuilder private func box(_ dish: PlannedDish, _ guide: CookGuide, _ batch: CookBatch) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Kdo co dostane"), when)
            if let first = batch.meals.first { PortionsCard(meal: first, guide: guide, names: dish.plate ?? [], box: true, freshSide: batch.freshSide) }
            LabelNote(contains: guide.allergens, mayContain: guide.mayContain ?? [], estimate: true)
        }
        .padding(.top, 30)
        // Without "reheat" the recipe does not say how it is eaten, so nothing is made up.
        let how = [guide.reheat == true ? L10n.tr("Ohřej na 74 °C.") : nil, batch.freshSide ? L10n.tr("Podávej s čerstvě uvařenou přílohou.") : nil, guide.storage].compactMap { $0 }
        if !how.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Příprava jídla"))
                Text(verbatim: how.joined(separator: " "))
                    .font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    .padding(18).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
            }
            .padding(.top, 30)
        }
    }

    private var when: String {
        date != AppModel.localDate(Date()) ? Fmt.weekdayDayMonthShort(date) : L10n.tr(meal == "dinner" ? "Dnes večer" : "Dnes")
    }

    // MARK: Plain foods

    @ViewBuilder private func foods(_ simple: SimpleMeal) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Potraviny"), L10n.tr("Tvoje porce"))
            VStack(spacing: 0) {
                ForEach(Array(simple.foods.enumerated()), id: \.element.id) { i, food in
                    if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    HStack(spacing: 12) {
                        FoodThumb(name: food.name)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(verbatim: food.name).scaledFont(16, weight: .medium).foregroundStyle(Palette.ink)
                            MacroLine(carbs: food.carbs, protein: food.protein, fat: food.fat)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(verbatim: Fmt.int(food.grams) + " " + (food.unit ?? "g")).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                    }
                    .padding(.vertical, 12)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
            LabelNote(contains: simple.allergens ?? [], mayContain: simple.mayContain ?? [], estimate: true)
        }
        .padding(.top, 30)
        if let steps = simple.steps {
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Příprava jídla"))
                Text(verbatim: steps).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    .padding(18).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
            }
            .padding(.top, 30)
        }
        let eaters = store.eaters(date, store.planned(date, meal))
        if eaters.count > 1 {
            VStack(alignment: .leading, spacing: 10) {
                MealHeading(L10n.tr("Kdo co dostane"))
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(eaters.enumerated()), id: \.element.id) { i, eater in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        VStack(alignment: .leading, spacing: 4) {
                            Text(verbatim: eater.name).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                            Text(verbatim: simple.foods.map { $0.name + " " + Fmt.int(($0.grams * eater.base).rounded()) + " " + ($0.unit ?? "g") }.joined(separator: ", "))
                                .font(Typo.body).foregroundStyle(Palette.muted)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.vertical, 14)
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
            }
            .padding(.top, 30)
        }
    }

    // MARK: Actions

    private var guideKey: String { [id, batch.map { String(format: "%.2f-%.2f", $0.servings, $0.carbServings) } ?? ""].joined(separator: "|") }

    private func loadGuide() async {
        guard !model.demo, let dish, let batch, batch.servings > 0 else { return }
        failed = false
        do {
            guide = try await model.api.cookGuide(id: dish.id, servings: batch.servings, carb: batch.carbServings)
        } catch {
            if guide == nil, !AppModel.isCancellation(error) { failed = true }
        }
    }

    private var useTitle: String {
        let covers = batch?.meals ?? []
        guard covers.count > 1, let last = covers.last else {
            return L10n.f("Použít na %@", place(date, meal))
        }
        return L10n.f("Použít na %1$@ až %2$@", place(date, meal), place(last.date, last.meal))
    }

    /// "Thu dinner".
    private func place(_ date: String, _ meal: String) -> String {
        Fmt.weekdayShort(date) + " " + L10n.tr(MealSlot.labels[meal] ?? "Jídlo").lowercased(with: Fmt.locale)
    }

    private func use() {
        guard let preview, !saving else { return }
        saving = true
        let model = model, store = store
        Task {
            problem = await store.swap(model, date: date, meal: meal, to: preview.id)
            saving = false
            guard problem == nil else { return }
            model.closeDish()
            model.undoToast = PlanToast(title: L10n.f("Změněno na: %@", preview.title), note: L10n.tr("Nákupní seznam je upravený"), cancelled: false, symbol: "checkmark") {
                guard let old = preview.replaces else { return }
                _ = await store.swap(model, date: preview.date, meal: preview.meal, to: old)
            }
        }
    }

    private func hide() {
        let id = id
        let model = model
        Task {
            problem = await store.mark(model, id, "hidden")
            guard problem == nil else { return }
            // Where it can be brought back.
            model.closeDish()
            model.push(.myRecipes)
        }
    }
}

extension AppModel {
    /// Back to Meals this week after Swap, whatever was opened from it.
    func closeDish() {
        while let last = paths[tab]?.last {
            switch last {
            case .plannedMeal, .dishPreview: paths[tab]?.removeLast()
            default: return
            }
        }
    }
}

struct IngredientRow: View {
    let item: CookGuide.Ingredient
    var note: String? = nil
    var grams: Double? = nil

    var body: some View {
        HStack(spacing: 12) {
            FoodThumb(name: item.name)
            Text(verbatim: item.name + (note.map { ", " + $0 } ?? "")).scaledFont(16).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: FoodAmountText.needed(item, grams: grams)).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink).multilineTextAlignment(.trailing)
        }
        .padding(.vertical, 10).frame(minHeight: 60)
        .accessibilityElement(children: .combine)
    }
}

/// Swap: other dishes for the same meal, near its calories and without what anyone does not eat.
struct SwapSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    let meal: String
    let store: MealPlanStore

    private var planned: FoodSnapshot.Meal? { store.day(date)?.meals.first { $0.type == meal } }

    private var choices: [DishPreview] {
        guard let planned else { return [] }
        let now = planned.recipe?.id ?? planned.simple?.id
        if planned.recipe != nil { return (planned.swaps ?? []).map { DishPreview(date: date, meal: meal, dish: $0, replaces: now) } }
        return (planned.simpleSwaps ?? []).map { DishPreview(date: date, meal: meal, simple: $0, replaces: now) }
    }

    var body: some View {
        SheetFrame(title: "Vyměnit") {
            if choices.isEmpty {
                VStack(alignment: .leading, spacing: 14) {
                    Text("Žádná výměna teď nevyhovuje tomu, co všichni jedí. Zkus upravit, co nejíte.")
                        .font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    SoftButton(title: "Upravit, co nejíte", onCard: false) {
                        dismiss()
                        model.push(.mealPlan)
                    }
                }
                .padding(.bottom, 20)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(choices.enumerated()), id: \.element) { i, choice in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        Button {
                            dismiss()
                            model.push(.dishPreview(choice))
                        } label: { row(choice) }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
                .padding(.bottom, 20)
            }
        }
    }

    private func row(_ choice: DishPreview) -> some View {
        let minutes = choice.dish?.minutes ?? choice.simple?.minutes, kcal = choice.dish?.eatKcal ?? choice.simple?.kcal
        return HStack(spacing: 12) {
            FoodCluster(names: choice.dish.map { $0.plate ?? [$0.title] } ?? choice.simple?.foods.map(\.name) ?? [], size: 46)
            VStack(alignment: .leading, spacing: 5) {
                Text(verbatim: choice.title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                Text(verbatim: [minutes.map { Fmt.duration($0) }, kcal.map { Fmt.int($0) + " kcal" }].compactMap { $0 }.joined(separator: ", "))
                    .scaledFont(14).foregroundStyle(Palette.muted)
                MacroLine(carbs: choice.dish?.eatCarbs ?? choice.simple?.carbs, protein: choice.dish?.eatProtein ?? choice.simple?.protein, fat: choice.dish?.eatFat ?? choice.simple?.fat)
            }
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
        }
        .padding(.vertical, 16)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
