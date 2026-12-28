import SwiftUI

/// A new recipe filled in from a meal: its foods for one serving, named after
/// the first three.
struct RecipeDraft: Identifiable {
    let id = UUID()
    let name: String
    let items: [(product: FoodProduct, amount: Double)]

    init(items: [(product: FoodProduct, amount: Double)]) {
        self.items = items
        let names = items.prefix(3).map { $0.product.name }
        name = (names.prefix(1) + names.dropFirst().map(\.midSentence)).joined(separator: ", ")
    }

    init(photo items: [PhotoItem]) {
        self.init(items: items.map { (product: $0.product, amount: $0.amount) })
    }

    /// The foods of a logged meal. One counted in servings or pieces, or whose
    /// amount the app doesn't know, goes in by the piece.
    init(meal entries: [FoodSnapshot.Entry]) {
        self.init(items: entries.compactMap { e -> (product: FoodProduct, amount: Double)? in
            let logged = FoodEntryEditSheet.amount(e.amount), weighed = logged.map { ["g", "ml"].contains($0.unit) } ?? false
            let ingredient = FoodRecipe.Ingredient(name: e.name, quantity: logged?.value ?? 1, unit: weighed ? logged?.unit : "piece", calories: e.kcal,
                                                   protein_g: e.protein, carbs_g: e.carbs, fat_g: e.fat, sugar_g: e.sugar, fiber_g: e.fiber, salt_g: e.salt)
            guard var product = ingredient.product, let quantity = ingredient.quantity else { return nil }
            if e.estimate == true { product.source = "ai-estimate" }
            return (product: product, amount: quantity)
        })
    }
}

/// "Nový recept": a name, how many portions it makes and the ingredients
/// (found among the own foods and the catalog) with their amounts. One portion
/// then adds in one tap from Recepty. With a recipe: "Upravit recept" (audit F17).
struct RecipeEditorView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var recipe: FoodRecipe? = nil
    var draft: RecipeDraft? = nil
    @FocusState private var naming: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    var saved: () -> Void = {}
    @State private var name = ""
    @State private var servings = 2.0
    @State private var items: [Item] = []
    @State private var picking = false
    @State private var saving = false
    @State private var error: String?

    struct Item: Identifiable {
        let id = UUID()
        let product: FoodProduct
        var amount: String
        /// Saved as incomplete before (the food it came from is not kept).
        var incomplete = false
        var value: Double { Double(amount.replacingOccurrences(of: ",", with: ".")) ?? 0 }
        var lacksValues: Bool { incomplete || RecipeEditorView.lacksValues(product) }
    }

    /// Energy, protein, carbs or fat unknown: the recipe's sum counts it as 0 (audit F11).
    static func lacksValues(_ p: FoodProduct) -> Bool {
        [p.calories_100g, p.protein_100g, p.carbs_100g, p.fat_100g].contains { $0 == nil }
    }

    private static func text(_ amount: Double) -> String {
        // No thousands separator: Item.value reads "1500", not "1,500" or "1 500".
        amount.formatted(.number.grouping(.never).precision(.fractionLength(0...1)).locale(L10n.locale))
    }

    private func total(_ key: (FoodProduct, Double) -> Double?) -> Double {
        items.reduce(0) { $0 + (key($1.product, $1.value) ?? 0) }
    }

    private var portionKcal: String {
        let kcal: Double = total { p, q in p.kcal(for: q) } / servings
        return Fmt.int(kcal) + " kcal"
    }

    private var portionMacros: String {
        let protein: Double = total { p, q in p.grams(p.protein_100g, for: q) } / servings
        let carbs: Double = total { p, q in p.grams(p.carbs_100g, for: q) } / servings
        let fat: Double = total { p, q in p.grams(p.fat_100g, for: q) } / servings
        return L10n.f("bílkoviny %@ g, sacharidy %@ g, tuky %@ g", Fmt.int(protein), Fmt.int(carbs), Fmt.int(fat))
    }

    var body: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 18) {
                BackSlot { dismiss() }
                Text(verbatim: L10n.tr(recipe == nil ? "Nový recept" : "Upravit recept")).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                SettingsGroup {
                    nameField
                    SettingsDivider()
                    NumberStepper(title: "Porcí", value: $servings, range: 1...20, step: 1, unit: "")
                }

                SectionLabel(text: "Suroviny")
                VStack(spacing: 0) {
                    ForEach($items) { $item in
                        // In large text the amount goes under the name.
                        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 10))
                        layout {
                            HStack(spacing: 10) {
                                FoodThumb(product: item.product)
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                                        Text(item.product.name).font(.body.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(large ? 2 : 1)
                                        if item.product.isEstimate { AIEstimateTag().fixedSize() }
                                    }
                                    Text(Fmt.int(item.product.kcal(for: item.value)) + " kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            HStack(spacing: 10) {
                                TextField("100", text: $item.amount).keyboardType(.decimalPad).multilineTextAlignment(large ? .leading : .trailing)
                                    .font(Typo.number(20)).frame(width: 70)
                                    .accessibilityLabel(L10n.f("%@: %@", item.product.name, L10n.tr("Množství")))
                                Text(verbatim: L10n.tr(item.product.perPortion ? "ks" : item.product.unit)).font(Typo.caption).foregroundStyle(Palette.muted)
                                if large { Spacer(minLength: 0) }
                                Button { items.removeAll { $0.id == item.id } } label: {
                                    Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.faint).tapTarget(width: 20, height: 20)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(L10n.f("Odebrat %@", item.product.name))
                            }
                        }
                        .padding(.vertical, 10)
                        .overlay(alignment: .bottom) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    }
                }
                Button { picking = true } label: {
                    Label("Přidat surovinu", systemImage: "plus").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 44)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                }
                .buttonStyle(.plain)

                if !items.isEmpty {
                    Card {
                        WidgetHeader(title: "Jedna porce", color: Palette.amberBar)
                        Text(portionKcal).font(Typo.number(26)).foregroundStyle(Palette.ink)
                        Text(portionMacros).font(Typo.caption).foregroundStyle(Palette.muted)
                        if items.contains(where: \.lacksValues) {
                            Text("Některé suroviny nemají všechny hodnoty, součet je jen přibližný.")
                                .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
                        }
                    }
                }

                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
                PrimaryButton(title: saving ? "Ukládám…" : "Uložit recept", systemImage: "checkmark", busy: saving) { Task { await save() } }
                    .disabled(saving || name.trimmingCharacters(in: .whitespaces).isEmpty || items.isEmpty || items.contains { $0.value <= 0 })
            }
            .padding(24)
        }
        .background { Palette.background.ignoresSafeArea() }
        .floatingBack { dismiss() }
        .navBarVisibility(.hidden)
        .onAppear {
            if let draft, items.isEmpty, name.isEmpty {
                name = draft.name
                servings = 1
                items = draft.items.map { Item(product: $0.product, amount: Self.text($0.amount)) }
                return
            }
            guard let recipe, items.isEmpty, name.isEmpty else { return }
            name = recipe.name
            servings = recipe.servings ?? 1
            items = (recipe.ingredients ?? []).compactMap { i in
                i.product.map { Item(product: $0, amount: Self.text(i.quantity ?? 0), incomplete: i.incomplete == true) }
            }
        }
        .sheet(isPresented: $picking) {
            // The same search as logging a meal: own foods first, then the catalog and AI.
            AddFoodSheet(meal: MealSlot.now(slots: model.food?.mealSlots), pick: { product, amount in
                items.append(Item(product: product, amount: Self.text(amount)))
                picking = false
            })
        }
    }

    private var large: Bool { typeSize >= .xxLarge }

    /// The name under its label, over more lines when it is long. A name filled
    /// in from a meal opens selected, so typing writes over it.
    private var nameField: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Název").font(.body).foregroundStyle(Palette.ink)
            TextField(L10n.tr("Kuřecí rizoto"), text: $name, axis: .vertical)
                .lineLimit(1...3)
                .font(.body).foregroundStyle(Palette.ink)
                .submitLabel(.done)
                .focused($naming)
                .selectsAllOnOpen($naming, when: draft != nil)
                .accessibilityLabel(Text("Název"))
                // Return in a field of more lines would add a line: it closes the keyboard.
                .onChange(of: name) { old, text in
                    guard text.contains("\n") else { return }
                    name = Self.nameAfterReturn(text, before: old)
                    naming = false
                }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    /// Return pressed in the name, or lines pasted into it. Over the whole name
    /// selected (as it opens) Return would erase it: the name stays.
    static func nameAfterReturn(_ text: String, before old: String) -> String {
        if text == "\n" || text.replacingOccurrences(of: "\n", with: "") == old { return old }
        return text.split(separator: "\n").joined(separator: " ")
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let ingredients: [JSONValue] = items.map { item in
            let p = item.product, q = item.value
            var values: JSONObject = [
                "name": .string(p.name), "quantity": .number(q), "unit": .string(p.perPortion ? "piece" : p.unit),
                "calories": .number(p.kcal(for: q) ?? 0), "protein_g": .number(p.grams(p.protein_100g, for: q) ?? 0),
                "carbs_g": .number(p.grams(p.carbs_100g, for: q) ?? 0), "fat_g": .number(p.grams(p.fat_100g, for: q) ?? 0)
            ]
            // Sugars, fibre and salt only when the food has them.
            for (key, per100) in [("sugar_g", p.sugars_100g), ("fiber_g", p.fiber_100g), ("salt_g", p.salt_100g)] {
                if let g = p.grams(per100, for: q) { values[key] = .number(g) }
            }
            if item.lacksValues { values["incomplete"] = .bool(true) }
            return .object(values)
        }
        do {
            try await model.api.saveRecipe(id: recipe?.id, name: name.trimmingCharacters(in: .whitespaces), servings: servings, ingredients: ingredients)
            error = nil
            saved()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

extension View {
    /// The field opens with the keyboard and its text selected, once.
    func selectsAllOnOpen(_ focused: FocusState<Bool>.Binding, when on: Bool) -> some View {
        modifier(SelectsAllOnOpen(focused: focused, on: on))
    }
}

private struct SelectsAllOnOpen: ViewModifier {
    let focused: FocusState<Bool>.Binding
    let on: Bool
    @State private var done = false

    func body(content: Content) -> some View {
        content.task {
            guard on, !done else { return }
            done = true
            // The sheet takes the focus only once it is up; then the field needs
            // a moment to become the one the keyboard writes to.
            for _ in 0..<10 where !focused.wrappedValue {
                focused.wrappedValue = true
                try? await Task.sleep(for: .milliseconds(100))
            }
            try? await Task.sleep(for: .milliseconds(100))
            guard focused.wrappedValue, !Task.isCancelled else { return }
            UIApplication.shared.sendAction(#selector(UIResponder.selectAll(_:)), to: nil, from: nil, for: nil)
        }
    }
}
