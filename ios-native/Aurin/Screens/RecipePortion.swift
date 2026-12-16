import SwiftUI

/// The ingredient lines of a library recipe for today's portion and for
/// cooking (NAVRH.md §2, zadani-receptu.md: grams are master, the cooked
/// weight is never shown as exact).
// The same quantities are used by the recipe detail and full-screen cooking.
struct RecipeAmounts {
    let recipe: LibraryRecipeDetail
    let whole: Double
    let carb: Double
    let protein: Double
    let cooking: Bool

    init(_ recipe: LibraryRecipeDetail, row: LibraryRecipe, cooking: Bool, servings: Int, people: Int, manual: Bool) {
        self.recipe = recipe
        self.cooking = cooking
        let base = max(1, recipe.servings_base ?? 1)
        let portion = row.portion
        let count = cooking ? Double(servings) : 1
        let wholeChange = (portion?.whole ?? 1) - 1
        let proteinChange = (portion?.proteinFactor ?? 1) - 1
        let batch = cooking && row.batch != nil
        let total = count + (manual ? 0 : (batch ? row.wholeDelta ?? wholeChange : wholeChange))
        whole = total / base
        protein = (total + (manual ? 0 : (batch ? row.proteinDelta ?? proteinChange : proteinChange))) / base
        let separate = batch && recipe.one_pot != true
        let sideCount = separate ? Double(min(people, servings)) : total
        carb = (sideCount + (manual ? 0 : (portion?.side ?? 1) - 1)) / base
    }

    private func water(_ part: LibraryRecipeDetail.WaterBinding) -> Int {
        max(1, Int((Double(part.ml) * (part.side ? carb : whole)).rounded()))
    }

    func step(_ text: String) -> String {
        var result = text
        for binding in recipe.waterBindings ?? [] where binding.step == text {
            let suffix = binding.token.drop(while: { $0.isNumber })
            result = result.replacingOccurrences(of: binding.token, with: String(water(binding)) + String(suffix))
        }
        return result
    }

    var needsNote: Bool {
        guard whole != 1 || carb != 1 || protein != 1 else { return false }
        return (recipe.phases ?? []).flatMap { $0.steps ?? [] }.contains { text in
            var remainder = text
            for binding in recipe.waterBindings ?? [] where binding.step == text {
                remainder = remainder.replacingOccurrences(of: binding.token, with: "")
            }
            return remainder.range(of: #"[0-9]\s*(g|ml|l|kg)\b"#, options: .regularExpression) != nil
        }
    }

    var ingredients: [String] {
        (recipe.components ?? []).flatMap { component in
            (component.items ?? []).compactMap { item -> String? in
                if item.k == "usda_sr_legacy:173647", let parts = recipe.waterBindings, !parts.isEmpty {
                    let ml = parts.reduce(0) { $0 + water($1) }
                    return (item.name ?? "") + " " + String(ml) + " ml"
                }
                var factor = component.role == "carb" ? carb : component.role == "protein" ? protein : whole
                let base = max(1, recipe.servings_base ?? 1)
                if cooking && item.pantry == true && factor * base > 4 {
                    factor = (4 + (factor * base - 4) * 0.7) / base
                }
                return factor == 1 ? item.display : RecipePortion.line(item, factor: factor)
            }
        }
    }
}

enum RecipePortion {
    /// "rýže 120 g": the plain name with the grams, rounded to 5 g from 20 g up.
    static func line(_ item: LibraryRecipeDetail.Item, factor: Double) -> String? {
        guard let grams = item.grams, grams > 0 else { return item.display }
        let raw = grams * factor, rounded = raw >= 20 ? (raw / 5).rounded() * 5 : raw.rounded()
        let name = item.name ?? item.untracked ?? item.display ?? ""
        return name + " " + Fmt.int(max(1, rounded)) + "\u{00A0}g"
    }

    /// The parts of a shared pot: the user's portion against one recipe
    /// portion for each other person, as rounded percentages.
    static func share(mine: Double?, base: Double?, people: Int) -> (mine: Int, other: Int)? {
        guard let mine, let base, mine > 0, base > 0, people > 1 else { return nil }
        let total = mine + base * Double(people - 1)
        return (Int((mine / total * 100).rounded()), Int((base / total * 100).rounded()))
    }

    /// "1 porce", "3 porce", "6 porcí" ("6 servings").
    static func servings(_ n: Int) -> String {
        n >= 2 && n <= 4 ? L10n.f("%lld porce", n) : n == 1 ? L10n.tr("1 porce") : L10n.f("%lld porcí", n)
    }
}

/// A count with minus and plus (servings, people).
struct CountRow: View {
    let title: LocalizedStringKey
    let value: Int
    let range: ClosedRange<Int>
    let set: (Int) -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(title).font(.body).foregroundStyle(Palette.ink)
            Spacer()
            button("minus", label: "Méně", enabled: value > range.lowerBound) { set(value - 1) }
            Text(verbatim: String(value)).font(Typo.number(22)).foregroundStyle(Palette.ink).monospacedDigit().frame(minWidth: 28)
            button("plus", label: "Více", enabled: value < range.upperBound) { set(value + 1) }
        }
        .frame(minHeight: 56)
    }

    private func button(_ symbol: String, label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 44, height: 44).background(Palette.track, in: Circle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(L10n.tr(label))
    }
}
