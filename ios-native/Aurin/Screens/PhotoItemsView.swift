import SwiftUI

/// One food of a meal photo: the product (per 100 g, or one portion of an own
/// recipe) and how much of it is on the plate.
struct PhotoItem: Identifiable {
    let id = UUID()
    var product: FoodProduct
    var amount: Double
    /// Matched to one of the user's own foods, whose values it took.
    var mine = false
    /// "150 g": the amount before a food counted in servings took this one's
    /// place, shown until the amount changes.
    var was: String? = nil

    static func isMine(_ product: FoodProduct) -> Bool {
        ["personal", "manual", "recipe", "composed"].contains(product.source ?? "")
    }

    static func amountText(_ amount: Double, _ product: FoodProduct) -> String {
        guard product.perPortion else { return FoodAmountView.text(amount) + " " + product.unit }
        return amount == 1 ? L10n.tr("1 porce") : L10n.f("%@ porce", FoodAmountView.text(amount))
    }

    /// The amount another food starts at here: grams stay grams; 150 g never
    /// becomes 150 servings, nor one serving 1 g.
    func startAmount(for other: FoodProduct) -> Double {
        product.perPortion == other.perPortion ? amount : other.perPortion ? 1 : other.defaultAmount
    }

    /// Another food in this one's place.
    func replaced(by other: FoodProduct) -> PhotoItem {
        PhotoItem(product: other, amount: startAmount(for: other), mine: Self.isMine(other),
                  was: product.perPortion == other.perPortion ? nil : Self.amountText(amount, product))
    }
}

/// A meal photo with several foods on the plate (src/food-photo.js mealItems).
struct PhotoMeal: Hashable {
    let id = UUID()
    let photo: UIImage?
    let items: [PhotoItem]

    static func == (a: PhotoMeal, b: PhotoMeal) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// "Z fotky": the foods AI found on the plate, each with its own amount, then
/// the total and "Přidat k obědu", which logs every food on its own. A tap on
/// the name finds another food for it, one on the amount (or the pencil) opens
/// the amount screen; a swipe removes it.
struct PhotoItemsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let meal: PhotoMeal
    let mealType: String
    var recipeSaved: () -> Void = {}
    var done: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var items: [PhotoItem] = []
    @State private var filled = false
    @State private var chosenMeal: String?
    @State private var editing: PhotoItem?
    @State private var replacing: PhotoItem?
    @State private var recipe: RecipeDraft?
    /// What the recipe was saved from; a change to the list offers it again.
    @State private var savedRecipe: [String]?
    @State private var adding = false
    @State private var saving = false

    private var target: String { chosenMeal ?? mealType }

    var body: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 16) {
                BackSlot { dismiss() }
                HStack(spacing: 14) {
                    if let photo = meal.photo {
                        Image(uiImage: photo).resizable().scaledToFill()
                            .frame(width: 72, height: 72).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .accessibilityHidden(true)
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Z fotky").font(Typo.caption.weight(.medium)).foregroundStyle(Palette.muted).textCase(.uppercase)
                        Text(verbatim: L10n.plural("%lld položek na fotce", items.count)).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    }
                }
                VStack(spacing: 0) {
                    ForEach($items) { $item in
                        SwipeRow(edit: { editing = item }, delete: { remove(item.id) }) { row($item) }
                            .overlay(alignment: .top) { if item.id != items.first?.id { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                    }
                    if items.count < 6 {
                        Button { adding = true } label: {
                            Label("Přidat položku", systemImage: "plus").font(Typo.bodyStrong).foregroundStyle(Palette.green)
                                .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 12)
                        }
                        .buttonStyle(.plain)
                        .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 4)
                .cardSurface(cornerRadius: 22)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Celkem").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Spacer()
                        Text(Fmt.int(total(\.calories_100g))).font(Typo.number(28)).foregroundStyle(Palette.ink)
                        Text("kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    Text(verbatim: L10n.f("%@ g bílkovin, %@ g sacharidů, %@ g tuků", Fmt.int(total(\.protein_100g)), Fmt.int(total(\.carbs_100g)), Fmt.int(total(\.fat_100g))))
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                }
                DayLeftLine(day: model.writeDay, kcal: total(\.calories_100g), protein: total(\.protein_100g), carbs: total(\.carbs_100g))
                MissingMacrosLine(missing: missingMacros)
                Label("Množství jsou odhad z fotky. Omáčky a olej jsou nejméně přesné.", systemImage: "sparkles")
                    .font(Typo.caption).foregroundStyle(Palette.amber).fixedSize(horizontal: false, vertical: true)
                MealDayRow(selection: Binding(get: { target }, set: { chosenMeal = $0 }))
                Button { Task { await save() } } label: {
                    Text(saving ? L10n.tr("Ukládám…") : MealSlot.addText(target)).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 50).background(Palette.button, in: Capsule())
                }
                .disabled(saving || items.isEmpty)
                if !items.isEmpty && !model.demo {
                    SaveAsRecipeLink(saved: savedRecipe == contents, note: L10n.f("%@ ještě není v deníku", L10n.tr(MealSlot.labels[target] ?? "Jídlo"))) {
                        recipe = RecipeDraft(photo: items)
                    }
                    .padding(.top, -8)
                }
            }
            .padding(24)
        }
        .background { Palette.background.ignoresSafeArea() }
        .navBarVisibility(.hidden)
        .onAppear { if !filled { filled = true; items = meal.items } }
        .sheet(item: $editing) { item in
            NavigationStack {
                FoodAmountView(product: item.product, meal: target, start: item.amount, pick: { product, amount in
                    if let i = items.firstIndex(where: { $0.id == item.id }) {
                        items[i].product = product
                        items[i].amount = amount
                        items[i].was = nil
                    }
                    editing = nil
                })
            }
            .presentationBackground(Palette.sheet)
        }
        .sheet(isPresented: $adding) {
            AddFoodSheet(meal: target, pick: { product, amount in
                items.append(PhotoItem(product: product, amount: amount, mine: PhotoItem.isMine(product)))
                adding = false
            })
        }
        .sheet(item: $replacing) { item in
            AddFoodSheet(meal: target, pick: { product, amount in
                // A photo with more foods hands them over one by one: the first takes the place.
                if replacing != nil, let i = items.firstIndex(where: { $0.id == item.id }) {
                    items[i] = PhotoItem(product: product, amount: amount, mine: PhotoItem.isMine(product))
                    replacing = nil
                } else {
                    items.append(PhotoItem(product: product, amount: amount, mine: PhotoItem.isMine(product)))
                }
            }, replacing: AddFoodSheet.Replacing(name: item.product.name, amount: { item.startAmount(for: $0) }, choose: { product in
                if let i = items.firstIndex(where: { $0.id == item.id }) { items[i] = item.replaced(by: product) }
                replacing = nil
            }))
        }
        .sheet(item: $recipe) { draft in
            NavigationStack {
                RecipeEditorView(draft: draft, saved: {
                    savedRecipe = contents
                    recipe = nil
                    recipeSaved()
                })
            }
            .presentationBackground(Palette.sheet)
        }
    }

    /// The foods with their amounts and values: a corrected one offers the recipe again.
    private var contents: [String] { items.map { Self.content($0) } }

    static func content(_ item: PhotoItem) -> String {
        let p = item.product
        let numbers: [Double?] = [item.amount, p.calories_100g, p.protein_100g, p.carbs_100g, p.fat_100g]
        return p.id + "|" + numbers.map { n in n.map { String($0) } ?? "-" }.joined(separator: "|")
    }

    private func row(_ item: Binding<PhotoItem>) -> some View {
        let product = item.wrappedValue.product, amount = item.wrappedValue.amount
        // In large text the amount goes under the name.
        let layout = typeSize >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            Button { replacing = item.wrappedValue } label: {
                HStack(spacing: 10) {
                    FoodThumb(product: product)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(alignment: .firstTextBaseline, spacing: 5) {
                            Text(product.name).font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(2)
                                .multilineTextAlignment(.leading)
                            Image(systemName: "chevron.right").font(.caption2.weight(.semibold)).foregroundStyle(Palette.muted)
                                .accessibilityHidden(true)
                        }
                        if item.wrappedValue.mine || item.wrappedValue.was != nil || product.source == "ai-estimate" {
                            HStack(spacing: 6) {
                                if item.wrappedValue.mine {
                                    MyFoodTag(meal: ["recipe", "composed"].contains(product.source ?? ""))
                                } else if product.source == "ai-estimate" { AIEstimateTag() }
                                if let was = item.wrappedValue.was {
                                    Text(verbatim: L10n.f("bylo %@", was)).font(.caption2).foregroundStyle(Palette.muted).lineLimit(1)
                                }
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(Text(verbatim: L10n.f("Nahradit %@", product.name.midSentence)))
            HStack(spacing: 8) {
                stepper(item)
                if typeSize >= .xxLarge { Spacer(minLength: 0) }
                Text(Fmt.int(product.kcal(for: amount))).font(.subheadline.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(Palette.ink).frame(minWidth: 36, alignment: .trailing)
                    .accessibilityLabel(Fmt.int(product.kcal(for: amount)) + " kcal")
            }
        }
        .padding(.vertical, 6)
    }

    private func stepper(_ item: Binding<PhotoItem>) -> some View {
        let portion = item.wrappedValue.product.perPortion, step = portion ? 0.5 : 10
        let amount = item.wrappedValue.amount
        return HStack(spacing: 6) {
            stepButton("minus", L10n.tr("Méně"), item.wrappedValue) { set(item, max(step, amount - step)) }
            Button { editing = item.wrappedValue } label: {
                Text(verbatim: PhotoItem.amountText(amount, item.wrappedValue.product))
                    .font(.footnote).foregroundStyle(Palette.ink).monospacedDigit().lineLimit(1).frame(minWidth: 48, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("Upravit množství")
            stepButton("plus", L10n.tr("Více"), item.wrappedValue) { set(item, min(portion ? 10 : 2000, amount + step)) }
        }
    }

    private func set(_ item: Binding<PhotoItem>, _ amount: Double) {
        item.wrappedValue.amount = amount
        item.wrappedValue.was = nil
    }

    private func stepButton(_ symbol: String, _ label: String, _ item: PhotoItem, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(11, weight: .bold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 26, height: 26).background(Palette.track, in: Circle())
                .tapTarget(width: 26, height: 26)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label + ", " + item.product.name)
        .accessibilityValue(PhotoItem.amountText(item.amount, item.product))
    }

    private func remove(_ id: UUID) {
        withMotion(.snappy) { items.removeAll { $0.id == id } }
    }

    /// The macros some food on the plate has no value for, each named once.
    private var missingMacros: [String] {
        var seen = Set<String>()
        return items.flatMap(\.product.missingMacros).filter { seen.insert($0).inserted }
    }

    private func total(_ key: KeyPath<FoodProduct, Double?>) -> Double {
        items.reduce(0) { $0 + ($1.product.grams($1.product[keyPath: key], for: $1.amount) ?? 0) }
    }

    /// Every food on its own, so each can be corrected in the diary later.
    private func save() async {
        saving = true
        defer { saving = false }
        if !model.demo {
            let day = model.writeDay
            let ids = items.map { model.loggedFood(product: $0.product, amount: $0.amount, meal: target, day: day, send: false) }
            model.confirmFood(items.map(\.product.name), meal: target, day: day, ids: ids)
        }
        Task { await model.sendOutbox(reloadToday: true) }
        done()
    }
}

/// "Uložit jako recept" under a meal's foods; once saved it says so in its
/// place, with a note that the meal itself is still to be added.
struct SaveAsRecipeLink: View {
    var saved = false
    var note: String? = nil
    let action: () -> Void

    var body: some View {
        Group {
            if saved {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Image(systemName: "checkmark").font(.footnote.weight(.semibold)).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Recept uložen").font(.footnote.weight(.medium))
                        if let note { Text(verbatim: note).font(Typo.caption).foregroundStyle(Palette.muted) }
                    }
                }
                .foregroundStyle(Palette.green)
                .accessibilityElement(children: .combine)
            } else {
                Button(action: action) {
                    Label("Uložit jako recept", systemImage: "book").font(.footnote.weight(.medium)).foregroundStyle(Palette.green)
                        .padding(.horizontal, 16).frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44)
    }
}

/// "Moje potravina": a food from the photo matched to one of the user's own.
struct MyFoodTag: View {
    /// An own recipe: "moje jídlo".
    var meal = false

    var body: some View {
        Text(verbatim: L10n.tr(meal ? "moje jídlo" : "moje potravina")).font(.caption2.weight(.semibold)).foregroundStyle(Palette.green).lineLimit(1)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(Palette.greenSoft, in: Capsule())
    }
}
