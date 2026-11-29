import SwiftUI

/// Nastavení → Strava → Nejím (NAVRH.md, Petr 2026-11-24, 2026-11-29): the 14
/// EU allergens, foods people often leave out, and any ingredient of the
/// recipe library found by search. A recipe with any of them is never
/// suggested (profile dietAvoid, src/recipes.js). Only in the food version:
/// the library's index answers only there.
struct AvoidSettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var store: SettingsStore?
    @State private var chosen: [String] = []
    @State private var index: RecipeIndex?
    @State private var query = ""

    static let allergens = ["gluten", "crustaceans", "eggs", "fish", "peanuts", "soy", "milk", "tree_nuts",
                            "celery", "mustard", "sesame", "sulphites", "lupin", "molluscs"]
    static let groups = ["pork", "beef", "mushrooms", "offal", "coriander", "olives", "spicy"]
    /// The server keeps at most 40 (src/diet.js AVOID_MAX).
    static let maximum = 40

    var body: some View {
        SettingsPage(title: "Nejím") {
            Text("Recept s čímkoli z tohohle seznamu ti Aurin nikdy nenabídne. Alergeny vždy zkontroluj i na etiketě.")
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
            SettingsGroup(title: "Alergeny") {
                ForEach(Array(Self.allergens.enumerated()), id: \.element) { i, key in
                    if i > 0 { SettingsDivider() }
                    SettingsToggle(title: Self.capitalized(RecipeDetailView.allergen(key)), isOn: binding(key))
                }
            }
            SettingsGroup(title: "Další, co nejím") {
                ForEach(Array(Self.groups.enumerated()), id: \.element) { i, key in
                    if i > 0 { SettingsDivider() }
                    SettingsToggle(title: Self.group(key), isOn: binding(key))
                }
            }
            SettingsGroup(title: "Suroviny") {
                HStack(spacing: 10) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
                    TextField("Hledat surovinu", text: $query)
                        .autocorrectionDisabled()
                }
                .padding(.horizontal, 16).frame(minHeight: 50)
                ForEach(ingredientsChosen, id: \.k) { item in
                    SettingsDivider()
                    SettingsToggle(title: item.name, isOn: binding(item.k))
                }
                ForEach(found, id: \.k) { item in
                    SettingsDivider()
                    SettingsToggle(title: item.name, isOn: binding(item.k))
                }
            }
            if chosen.count >= Self.maximum {
                Text(L10n.f("Víc než %lld položek nejde přidat.", Self.maximum)).font(Typo.small).foregroundStyle(Palette.muted)
            }
            if let error = store?.errorMessage {
                Text(error).font(Typo.small).foregroundStyle(Palette.rust)
            }
        }
        .task {
            guard store == nil else { return }
            async let loaded = try? model.api.recipeIndex()
            let s = SettingsStore(api: model.api, demo: model.demo)
            await s.load()
            if case .array(let values)? = s.profile["dietAvoid"] { chosen = values.compactMap(\.string) }
            store = s
            index = await loaded
        }
    }

    /// The ingredients already chosen, by their names.
    private var ingredientsChosen: [RecipeIndex.Ingredient] {
        guard let index else { return [] }
        return chosen.filter { $0.contains(":") }.compactMap { key in index.ingredients.first { $0.k == key } }
    }

    /// Up to 20 ingredients whose name has every typed word, the most used first.
    private var found: [RecipeIndex.Ingredient] {
        let words = AddFoodSheet.fold(query).split(separator: " ")
        guard let index, !words.isEmpty else { return [] }
        return index.ingredients
            .filter { item in !chosen.contains(item.k) && words.allSatisfy { AddFoodSheet.fold(item.name).contains($0) } }
            .sorted { ($0.recipes ?? 0) > ($1.recipes ?? 0) }
            .prefix(20).map { $0 }
    }

    private func binding(_ key: String) -> Binding<Bool> {
        Binding(get: { chosen.contains(key) }, set: { on in
            if on { guard !chosen.contains(key), chosen.count < Self.maximum else { return }; chosen.append(key) }
            else { chosen.removeAll { $0 == key } }
            save()
        })
    }

    private func save() {
        guard let store else { return }
        let next = chosen
        Task {
            guard await store.saveProfile(["dietAvoid": .array(next.map { .string($0) })]) else { return }
            await model.refreshFood()
        }
    }

    static func capitalized(_ text: String) -> String { text.prefix(1).uppercased() + text.dropFirst() }

    static func group(_ key: String) -> String {
        switch key {
        case "pork": return L10n.tr("Vepřové")
        case "beef": return L10n.tr("Hovězí")
        case "mushrooms": return L10n.tr("Houby")
        case "offal": return L10n.tr("Vnitřnosti")
        case "coriander": return L10n.tr("Koriandr")
        case "olives": return L10n.tr("Olivy")
        default: return L10n.tr("Pálivé")
        }
    }
}

/// The library's ingredients for "Nejím" search (GET /app/api/recipes/index).
struct RecipeIndex: Decodable {
    struct Ingredient: Decodable { let k: String; let name: String; let recipes: Int? }
    let ingredients: [Ingredient]
}

extension APIClient {
    func recipeIndex() async throws -> RecipeIndex {
        try await get("/app/api/recipes/index")
    }
}
