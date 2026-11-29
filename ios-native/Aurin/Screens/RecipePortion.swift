import SwiftUI

/// The ingredient lines of a library recipe for today's portion and for
/// cooking (NAVRH.md §2, zadani-receptu.md: grams are master, the cooked
/// weight is never shown as exact).
enum RecipePortion {
    /// One person's portion: the recipe's lines for one serving (a recipe
    /// written for 4 shows a quarter), with only the carb side (or the whole
    /// one-pot dish) in today's grams.
    static func today(_ recipe: LibraryRecipeDetail, portion: LibraryRecipe.Portion?) -> [String] {
        let base = max(1, recipe.servings_base ?? 1)
        return (recipe.components ?? []).flatMap { component in
            (component.items ?? []).compactMap { item -> String? in
                let factor = portion?.whole ?? (component.role == "carb" ? portion?.side : nil) ?? 1
                return factor == 1 && base == 1 ? item.display : line(item, factor: factor / base)
            }
        }
    }

    /// Everything for this many servings. A batch cooks the carb side each
    /// day by that day's portion (NAVRH.md §2), so it is listed for one day
    /// ("carbServings"), not for the whole batch.
    static func cook(_ recipe: LibraryRecipeDetail, servings: Int, carbServings: Int? = nil) -> [String] {
        let base = max(1, recipe.servings_base ?? 1)
        return (recipe.components ?? []).flatMap { component in
            (component.items ?? []).compactMap { item -> String? in
                let n = component.role == "carb" ? (carbServings ?? servings) : servings
                // Oil, salt and spices: each serving above 4 adds 0.7 of one (zadani-receptu.md scaling).
                let count = item.pantry == true && n > 4 ? 4 + Double(n - 4) * 0.7 : Double(n)
                return n == Int(base) ? item.display : line(item, factor: count / base)
            }
        }
    }

    /// "rýže 120 g": the plain name with the grams, rounded to 5 g from 20 g up.
    static func line(_ item: LibraryRecipeDetail.Item, factor: Double) -> String? {
        guard let grams = item.grams, grams > 0 else { return item.display }
        let raw = grams * factor, rounded = raw >= 20 ? (raw / 5).rounded() * 5 : raw.rounded()
        let name = item.name ?? item.display ?? ""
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
