import SwiftUI

/// The food version's recipe in a meal still ahead (src/meal-plan.js, mockup
/// jidlo-meals-detail-v10): the recipe's name and kcal open the recipe; the
/// next meal also has "Log" (one portion into this meal) and "Swap" (the
/// saved recipes first, then the library). A swap shows at once from this
/// phone and is sent to the server, which keeps it for the cooking period.
struct MealRecipe: View {
    @Environment(AppModel.self) private var model
    let meal: FoodSnapshot.Meal
    let date: String
    /// The first meal still ahead: it gets the buttons.
    var next = false
    @State private var keeping = false
    @State private var swapping = false
    @State private var detail: LibraryRecipeDetail?
    @State private var loading = false
    @State private var failed: String?
    @AppStorage(RecipeSwaps.key) private var stored = ""

    private var choices: [LibraryRecipe] { [meal.recipe].compactMap { $0 } + (meal.swaps ?? []) }
    /// The recipe shown: the one swapped in on this phone, else the server's.
    private var shown: LibraryRecipe? {
        let id = RecipeSwaps.read(stored)[RecipeSwaps.slot(date, meal.type)]
        return choices.first { $0.id == id } ?? meal.recipe
    }

    var body: some View {
        if let recipe = shown {
            VStack(alignment: .leading, spacing: 12) {
                Rectangle().fill(Palette.hairline).frame(height: 1)
                NavigationLink { RecipeDetailView(row: recipe, meal: meal.type) } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: recipe.title).font(Typo.body).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        if let kcal = recipe.portion?.kcal ?? recipe.kcal {
                            Text(verbatim: Fmt.int(kcal) + " kcal").font(Typo.small).foregroundStyle(Palette.muted)
                        }
                        if recipe.overBudget == true {
                            Text(homeText("Tahle porce přesahuje zbývající denní cíl.", "This portion exceeds your remaining daily target.")).font(Typo.small).foregroundStyle(Palette.rust)
                        }
                        if let ingredient = recipe.useFirst {
                            let amount = recipe.stockGrams.map { Fmt.int($0) + " g · " } ?? ""
                            Text(homeText("Doma máš asi ", "You may have ") + amount + ingredient).font(Typo.small).foregroundStyle(Palette.green)
                        }
                        if let why = recipe.portion?.reason {
                            Text(verbatim: why).font(Typo.small).foregroundStyle(Palette.muted)
                        }
                        if let shared = recipe.shared {
                            Text(homeText("Společné jídlo · tvoje porce", "Shared meal · your portion")).font(Typo.small)
                            if shared.cooked { Text(homeText("Uvařeno", "Cooked")).font(Typo.caption) }
                        }
                        if let batch = recipe.batch {
                            Text(verbatim: Self.batchLine(batch, today: AppModel.localDate(Date()))).font(Typo.small).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if next {
                    HStack(spacing: 10) {
                        Button { Task { await log(recipe) } } label: {
                            Group {
                                if loading { ProgressView().tint(Palette.onButton) } else { Text("Zapsat") }
                            }
                            .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .background(Palette.button, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(loading || model.demo)
                        if recipe.batch?.cook == date || recipe.shared?.cooked == false {
                            NavigationLink { RecipeDetailView(row: recipe, meal: meal.type, cook: true) } label: { CookPill(height: 48) }
                                .buttonStyle(.plain)
                        }
                        if choices.count > 1 {
                            Button { swapping = true } label: {
                                Text("Vyměnit").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                    .padding(.horizontal, 22).frame(height: 48)
                                    .background(Palette.track, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                if recipe.useFirst != nil {
                    NavigationLink { FoodHomeView() } label: {
                        Text(homeText("Zkontrolovat zásoby", "Check stock")).font(Typo.small)
                    }
                }
                if recipe.batch == nil && recipe.shared == nil {
                    Button {
                        guard !keeping else { return }
                        keeping = true
                        Task {
                            defer { keeping = false }
                            do {
                                try await model.api.planRecipe(start: date, meal: meal.type, id: recipe.kept == true ? nil : recipe.id)
                                failed = nil
                                await model.refreshFood()
                            } catch { failed = homeText("Změnu se nepodařilo uložit.", "Couldn’t save the change.") }
                        }
                    } label: {
                        Label(recipe.kept == true ? homeText("Zrušit připnutí", "Unpin meal") : homeText("Ponechat jídlo", "Keep meal"), systemImage: recipe.kept == true ? "pin.fill" : "pin")
                            .font(Typo.small)
                    }
                    .disabled(keeping || model.demo)
                }
                if let failed { Text(failed).font(Typo.small).foregroundStyle(Palette.muted) }
            }
            .sheet(isPresented: $swapping) {
                NavigationStack {
                    SwapRecipeList(choices: choices, current: recipe.id) { picked in
                        swapping = false
                        let start = meal.recipe?.plan ?? meal.recipe?.batch?.from ?? date, type = meal.type
                        Task {
                            // The server's plan holds the swap for the whole cooking period; only
                            // once it took it does the day drop an older swap kept on the phone.
                            guard (try? await model.api.planRecipe(start: start, meal: type, id: picked.id)) != nil else {
                                failed = L10n.tr("Výměna se nepovedla. Zkus to znovu.")
                                return
                            }
                            failed = nil
                            stored = RecipeSwaps.write(stored, date: date, meal: type, id: nil)
                            await model.refreshFood()
                        }
                    }
                }
                .presentationDetents([.medium, .large])
            }
            .sheet(item: $detail) { recipe in
                NavigationStack {
                    FoodAmountView(product: recipe.product(shown?.portion), meal: meal.type, done: { detail = nil })
                }
            }
        }
    }

    /// "Vař dnes na pondělí až středu", "Uvařeno v neděli na pondělí až středu".
    static func batchLine(_ batch: LibraryRecipe.Batch, today: String) -> String {
        let to = ISODay.shift(batch.from, batch.days - 1)
        if batch.cook >= today {
            return L10n.f("Vař %@ na %@ až %@", Fmt.relativeDay(batch.cook, today: today), Fmt.weekdayName(batch.from), Fmt.weekdayName(to))
        }
        return L10n.f("V plánu bylo vaření %@ na %@ až %@", Fmt.onWeekday(batch.cook), Fmt.weekdayName(batch.from), Fmt.weekdayName(to))
    }

    private func log(_ recipe: LibraryRecipe) async {
        loading = true
        defer { loading = false }
        do {
            failed = nil
            detail = try await model.api.libraryRecipe(id: recipe.id, portion: recipe.portion)
        } catch {
            if !(error is CancellationError) { failed = L10n.tr("Recept teď nejde načíst.") }
        }
    }
}

extension LibraryRecipeDetail: Identifiable {}

/// "Swap": the recipes that fit this meal today, saved ones first.
private struct SwapRecipeList: View {
    @Environment(\.dismiss) private var dismiss
    let choices: [LibraryRecipe]
    let current: String
    let pick: (LibraryRecipe) -> Void

    @State private var priority = 0

    private var ranked: [LibraryRecipe] {
        switch priority {
        case 3: return choices.filter { $0.change == "side" }
        case 4: return choices.filter { $0.change == "meat" }
        case 1: return choices.sorted { ($0.minutes ?? Int.max) < ($1.minutes ?? Int.max) }
        case 2: return choices.sorted { ($0.portion?.protein ?? $0.protein ?? 0) > ($1.portion?.protein ?? $1.protein ?? 0) }
        default: return choices
        }
    }

    var body: some View {
        List {
            Picker("Seřadit podle", selection: $priority) {
                Text("Doporučené").tag(0)
                Text("Nejrychlejší").tag(1)
                Text("Nejvíc bílkovin").tag(2)
                if choices.contains(where: { $0.change == "side" }) { Text(homeText("Jiná příloha", "Different side")).tag(3) }
                if choices.contains(where: { $0.change == "meat" }) { Text(homeText("Jiné maso", "Different meat")).tag(4) }
            }
            ForEach(ranked) { recipe in
            Button { pick(recipe) } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: recipe.title).font(Typo.body).foregroundStyle(Palette.ink)
                        if let kcal = recipe.portion?.kcal ?? recipe.kcal {
                            Text(verbatim: Fmt.int(kcal) + " kcal").font(Typo.small).foregroundStyle(Palette.muted)
                        }
                    }
                    Spacer(minLength: 8)
                    if let grams = recipe.portion?.protein ?? recipe.protein {
                        Text(L10n.f("%lld g bílkovin", Int(grams.rounded()))).font(Typo.caption)
                    }
                    if let minutes = recipe.minutes {
                        Text(Fmt.duration(minutes)).font(Typo.caption)
                    }
                    if recipe.id == current { Image(systemName: "checkmark").foregroundStyle(Palette.ink) }
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            }
        }
        .navigationTitle(L10n.tr("Vyměnit recept"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("Zavřít")) { dismiss() } }
        }
    }
}

/// The recipes swapped in on this phone: "2026-11-29:lunch" → recipe id, as JSON;
/// days gone by are dropped on every write.
enum RecipeSwaps {
    static let key = "recipeSwaps"
    static func slot(_ date: String, _ meal: String) -> String { date + ":" + meal }
    static func read(_ text: String) -> [String: String] {
        (try? JSONDecoder().decode([String: String].self, from: Data(text.utf8))) ?? [:]
    }
    static func write(_ text: String, date: String, meal: String, id: String?) -> String {
        var all = read(text).filter { String($0.key.prefix(10)) >= date }
        all[slot(date, meal)] = id
        let data = (try? JSONEncoder().encode(all)) ?? Data("{}".utf8)
        return String(decoding: data, as: UTF8.self)
    }
}

/// "Uvařit" (Food, Week): opens the recipe on "Na uvaření", servings for the whole household.
struct CookPill: View {
    var height: CGFloat = 44
    var body: some View {
        Text("Uvařit").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            .padding(.horizontal, 22).frame(height: height)
            .background(Palette.track, in: Capsule())
    }
}
