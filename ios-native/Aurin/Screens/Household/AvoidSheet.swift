import SwiftUI

/// A food people leave out: an EU allergen or a group of the recipe library (src/recipes.js).
enum AvoidFood {
    static let allergens = ["gluten", "milk", "eggs", "peanuts", "tree_nuts", "fish", "crustaceans", "soy", "sesame", "celery", "mustard", "lupin", "molluscs", "sulphites"]
    static let groups = ["pork", "beef", "mushrooms", "coriander"]
    /// Chosen in an older version; shown only when they are on.
    static let more = ["offal", "olives", "spicy"]

    static func name(_ key: String) -> String {
        switch key {
        case "gluten": L10n.tr("Lepek")
        case "crustaceans": L10n.tr("Korýši")
        case "eggs": L10n.tr("Vejce")
        case "fish": L10n.tr("Ryby")
        case "peanuts": L10n.tr("Arašídy")
        case "soy": L10n.tr("Sója")
        case "milk": L10n.tr("Mléko")
        case "tree_nuts": L10n.tr("Ořechy")
        case "celery": L10n.tr("Celer")
        case "mustard": L10n.tr("Hořčice")
        case "sesame": L10n.tr("Sezam")
        case "sulphites": L10n.tr("Siřičitany")
        case "lupin": L10n.tr("Vlčí bob")
        case "molluscs": L10n.tr("Měkkýši")
        case "pork": L10n.tr("Vepřové")
        case "beef": L10n.tr("Hovězí")
        case "mushrooms": L10n.tr("Houby")
        case "coriander": L10n.tr("Koriandr")
        case "offal": L10n.tr("Vnitřnosti")
        case "olives": L10n.tr("Olivy")
        case "spicy": L10n.tr("Pálivé")
        default: UserDefaults.standard.dictionary(forKey: namesKey)?[key] as? String ?? (key.contains(":") ? L10n.tr("Surovina") : key)
        }
    }

    private static let namesKey = "avoid.names.v1"

    /// The names of the library's foods on someone's list, for the screens that don't load the library.
    static func remember(_ names: [String: String]) {
        guard !names.isEmpty else { return }
        let kept = UserDefaults.standard.dictionary(forKey: namesKey) as? [String: String] ?? [:]
        UserDefaults.standard.set(kept.merging(names) { $1 }, forKey: namesKey)
    }

    static func forgetNames() { UserDefaults.standard.removeObject(forKey: namesKey) }

    static func picture(_ key: String) -> String? {
        ["gluten": "bread", "milk": "milk", "eggs": "egg", "peanuts": "peanuts", "tree_nuts": "almonds", "fish": "salmon", "crustaceans": "shrimp",
         "soy": "edamame", "sesame": "sesame", "celery": "celery", "mustard": "mustard", "pork": "pork-chop", "beef": "beef-steak",
         "mushrooms": "mushrooms", "olives": "olives"][key]
    }

    /// "Medium, no fish", "Medium, no fish and 2 more".
    static func summary(_ keys: [String]) -> String? {
        guard let first = keys.first else { return nil }
        let name = name(first).lowercased(with: Fmt.locale)
        return keys.count == 1 ? L10n.f("nejí: %@", name) : L10n.f("nejí: %1$@ a další (%2$@)", name, String(keys.count - 1))
    }
}

/// The library's ingredients for the search (GET /app/api/recipes/index).
struct RecipeIndex: Decodable {
    struct Ingredient: Decodable, Identifiable {
        let k: String
        let name: String
        var recipes: Int? = nil
        var id: String { k }
    }
    let ingredients: [Ingredient]
}

extension APIClient {
    func recipeIndex() async throws -> RecipeIndex { try await get("/app/api/recipes/index", cacheKey: "recipe-index") }
}

/// The search, allergens and other foods as cells with pictures.
struct AvoidChoice: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    let chosen: [String]
    let toggle: (String) -> Void
    @State private var index: RecipeIndex?
    @State private var query = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TextField("", text: $query, prompt: Text("Hledat surovinu").foregroundStyle(Palette.muted))
                .scaledFont(17).foregroundStyle(Palette.ink).autocorrectionDisabled()
                .padding(.horizontal, 16).frame(minHeight: 50).cardSurface(cornerRadius: 18)
                .accessibilityLabel(L10n.tr("Hledat surovinu"))
            if !found.isEmpty { cells(found.map { ($0.k, $0.name) }) }
            section(L10n.tr("Alergeny"), AvoidFood.allergens)
            section(L10n.tr("Další, co nejím"), AvoidFood.groups + AvoidFood.more.filter { chosen.contains($0) } + chosen.filter { $0.contains(":") })
        }
        .task {
            if index == nil, !model.demo { index = try? await model.api.recipeIndex() }
            remember()
        }
        .onChange(of: chosen) { _, _ in remember() }
    }

    private func remember() {
        AvoidFood.remember(Dictionary((index?.ingredients ?? []).filter { $0.k.contains(":") && chosen.contains($0.k) }.map { ($0.k, $0.name) }, uniquingKeysWith: { a, _ in a }))
    }

    private var found: [RecipeIndex.Ingredient] {
        let words = AddFoodSheet.fold(query).split(separator: " ")
        guard let index, !words.isEmpty else { return [] }
        return index.ingredients.filter { item in words.allSatisfy { AddFoodSheet.fold(item.name).contains($0) } }
            .sorted { ($0.recipes ?? 0) > ($1.recipes ?? 0) }.prefix(12).map { $0 }
    }

    private func section(_ title: String, _ keys: [String]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(title, L10n.f("vybráno %@", String(keys.filter { chosen.contains($0) }.count)))
            cells(keys.map { key in (key, index?.ingredients.first { $0.k == key }?.name ?? AvoidFood.name(key)) })
        }
    }

    private func cells(_ items: [(key: String, name: String)]) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: typeSize.isAccessibilitySize ? 1 : 2), spacing: 8) {
            ForEach(items, id: \.key) { item in
                let on = chosen.contains(item.key)
                Button { toggle(item.key) } label: {
                    HStack(spacing: 8) {
                        if let image = picture(item) { Image(uiImage: image).resizable().scaledToFit().frame(width: 38, height: 38) }
                        Text(verbatim: item.name).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(2).minimumScaleFactor(0.8)
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        ZStack {
                            if on {
                                Circle().fill(Palette.button)
                                Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Palette.onButton)
                            } else { Circle().strokeBorder(Palette.muted, lineWidth: 1.3) }
                        }
                        .frame(width: 22, height: 22)
                    }
                    .padding(.leading, 10).padding(.trailing, 12).frame(minHeight: 58)
                    .background(Palette.cardLift, in: RoundedRectangle(cornerRadius: 29, style: .continuous))
                    .overlay { if on { RoundedRectangle(cornerRadius: 29, style: .continuous).strokeBorder(Palette.button, lineWidth: 1.5) } }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(item.name)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: chosen)
    }

    private func picture(_ item: (key: String, name: String)) -> UIImage? {
        if let id = AvoidFood.picture(item.key) { return FoodThumb.image(id) }
        guard item.key.contains(":"), let id = FoodPicture.shared?.id(item.name), id != FoodPicture.plate else { return nil }
        return FoodThumb.image(id)
    }
}

/// "I don't eat", or what someone else at the table does not eat.
struct AvoidSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let title: String
    @State var chosen: [String]
    let store: MealPlanStore
    /// Saves; the plan is loaded again before it returns. What went wrong, nil when it is saved.
    let save: ([String]) async -> String?
    /// Done, after everything is saved.
    var done: () async -> String? = { nil }
    @State private var changed: Int?
    @State private var problem: String?
    @State private var closing = false
    /// A change is on its way.
    @State private var pending = false
    @State private var saving: Task<Void, Never>?
    /// The list as it was last saved.
    @State private var saved: [String]?

    var body: some View {
        SheetFrame(title: title, fitted: false) {
            VStack(alignment: .leading, spacing: 14) {
                Text("Je to přání, ne záruka. Vždy zkontroluj složení na obalu.").scaledFont(14).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let changed {
                    Text(verbatim: changed == 0 ? L10n.tr("Jídla v plánu zůstala") : L10n.plural("Změněno %lld jídel", changed))
                        .scaledFont(15, weight: .semibold).foregroundStyle(MealLook.onMint)
                        .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(MealLook.mint, in: Capsule())
                }
                if let problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true) }
                AvoidChoice(chosen: chosen, toggle: toggle)
            }
            .padding(.bottom, 20)
        }
        .pinnedButton { PrimaryButton(title: L10n.tr("Hotovo"), busy: closing, action: finish).disabled(closing) }
        .interactiveDismissDisabled(closing || pending)
    }

    /// Closes only when the list is saved: a food someone must not eat is never lost without a word.
    private func finish() {
        closing = true
        problem = nil
        Task {
            await saving?.value
            if problem == nil { problem = await done() }
            closing = false
            if problem == nil { dismiss() }
        }
    }

    private var dishes: [String: String] {
        Dictionary((store.week?.days ?? []).flatMap { day in day.meals.compactMap { meal in (meal.recipe?.id ?? meal.simple?.id).map { (day.date + meal.type, $0) } } }, uniquingKeysWith: { a, _ in a })
    }

    private func toggle(_ key: String) {
        guard !closing else { return }
        if saved == nil { saved = chosen }
        let last = chosen
        problem = nil
        if chosen.contains(key) { chosen.removeAll { $0 == key } } else if chosen.count < MealPlanSettings.maxAvoid { chosen.append(key) }
        pending = true
        let next = chosen, earlier = saving
        saving = Task {
            await earlier?.value
            // Only the last of several quick taps plans the week again.
            guard next == chosen else { return }
            let before = dishes
            if let failed = await save(next) {
                problem = failed
                changed = nil
                pending = false
                // Also when the sheet is already closed: the food is not on the list.
                model.notice = failed
                // Back to what is saved, unless something was tapped meanwhile.
                if next == chosen { chosen = saved ?? last }
                return
            }
            saved = next
            problem = nil
            pending = false
            let after = dishes
            withMotion { changed = store.failed || store.week?.cooking?.days == nil || store.week?.avoidCheck == true ? nil : after.filter { before[$0.key] != nil && before[$0.key] != $0.value }.count }
        }
    }
}
