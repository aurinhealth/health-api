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

    struct HouseholdEater: Equatable, Identifiable, Sendable {
        let id: String
        let name: String
        let baseFactor: Double
        let carbFactor: Double
        let estimated: Bool
        let isMe: Bool
    }

    struct ShareRow: Equatable, Identifiable, Sendable {
        let id: String
        let name: String
        let basePercent: Int
        let carbSideGrams: Int?
        let estimated: Bool
    }

    /// Combines the signed-in user, any linked Aurin partner(s), and active
    /// non-Aurin members stored on this device. Falls back cleanly to a plain
    /// integer household count when no named partners or local members exist.
    static func eaters(
        meName: String = L10n.tr("Ty"),
        myPortion: LibraryRecipe.Portion?,
        partners: [HouseholdPartnerPortion],
        localMembers: [LocalHouseholdMember],
        fallbackHouseholdCount: Int = 1
    ) -> [HouseholdEater] {
        let myBase = max(0.25, myPortion?.whole ?? 1)
        let myCarb = max(0.25, myPortion?.whole ?? myPortion?.side ?? 1)
        var list: [HouseholdEater] = [
            HouseholdEater(id: "me", name: meName, baseFactor: myBase, carbFactor: myCarb, estimated: false, isMe: true)
        ]
        for (idx, p) in partners.enumerated() {
            list.append(HouseholdEater(
                id: "partner:\(idx):\(p.name)",
                name: p.name,
                baseFactor: max(0.25, p.base),
                carbFactor: max(0.25, p.carb),
                estimated: p.estimated ?? false,
                isMe: false
            ))
        }
        for member in localMembers where !member.away {
            let f = max(0.25, member.effectiveFactor)
            list.append(HouseholdEater(
                id: "local:\(member.id.uuidString)",
                name: member.name,
                baseFactor: f,
                carbFactor: f,
                estimated: false,
                isMe: false
            ))
        }
        if partners.isEmpty && localMembers.filter({ !$0.away }).isEmpty && fallbackHouseholdCount > 1 {
            for i in 2...fallbackHouseholdCount {
                list.append(HouseholdEater(
                    id: "guest:\(i)",
                    name: L10n.f("Další (%lld)", i),
                    baseFactor: 1.0,
                    carbFactor: 1.0,
                    estimated: false,
                    isMe: false
                ))
            }
        }
        return list
    }

    /// Distributes base-pot shares using largest-remainder integer rounding so
    /// percentages always sum to 100%, and computes raw carb side grams per person.
    static func breakdown(eaters: [HouseholdEater], rawCarbSideGramsPerBaseServing: Double?) -> [ShareRow] {
        guard !eaters.isEmpty else { return [] }
        let totalBase = eaters.map(\.baseFactor).reduce(0, +)
        guard totalBase > 0 else { return [] }

        let exact = eaters.map { ($0.baseFactor / totalBase) * 100.0 }
        var floors = exact.map { Int(floor($0)) }
        var remainder = max(0, 100 - floors.reduce(0, +))
        let sortedIndices = exact.indices.sorted { (exact[$0] - Double(floors[$0])) > (exact[$1] - Double(floors[$1])) }
        for idx in sortedIndices where remainder > 0 {
            floors[idx] += 1
            remainder -= 1
        }

        let sideBase = (rawCarbSideGramsPerBaseServing ?? 0) > 0 ? rawCarbSideGramsPerBaseServing : nil
        return eaters.enumerated().map { idx, eater in
            let sideGrams: Int? = sideBase.map { raw in
                let scaled = raw * eater.carbFactor
                let rounded = scaled >= 20 ? (scaled / 5).rounded() * 5 : scaled.rounded()
                return max(1, Int(rounded))
            }
            return ShareRow(
                id: eater.id,
                name: eater.name,
                basePercent: floors[idx],
                carbSideGrams: sideGrams,
                estimated: eater.estimated
            )
        }
    }

    /// Everything for this many servings (integer overload kept for callers).
    static func cook(_ recipe: LibraryRecipeDetail, servings: Int, carbServings: Int? = nil) -> [String] {
        cook(recipe, servings: Double(servings), carbServings: carbServings.map(Double.init))
    }

    /// Exact fractional household scaling: uses sum of everyone's portion
    /// factors; batch recipes list the carb side for one day (`carbServings`).
    static func cook(_ recipe: LibraryRecipeDetail, servings: Double, carbServings: Double? = nil) -> [String] {
        let base = max(1.0, recipe.servings_base ?? 1)
        return (recipe.components ?? []).flatMap { component in
            (component.items ?? []).compactMap { item -> String? in
                let n = component.role == "carb" ? (carbServings ?? servings) : servings
                let count = item.pantry == true && n > 4 ? 4.0 + (n - 4.0) * 0.7 : n
                return abs(n - base) < 0.01 ? item.display : line(item, factor: count / base)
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

    /// Raw carb-side grams for 1 base recipe serving, or nil for one-pot dishes.
    static func rawCarbSideGrams(_ recipe: LibraryRecipeDetail) -> Double? {
        let base = max(1.0, recipe.servings_base ?? 1)
        let total = (recipe.components ?? [])
            .filter { $0.role == "carb" }
            .flatMap { $0.items ?? [] }
            .compactMap(\.grams)
            .reduce(0, +)
        return total > 0 ? total / base : nil
    }

    /// Calm on-device notes when an active local member avoids a specific allergen
    /// or ingredient that sits in a recipe's carb side or garnish, or generally.
    @MainActor
    static func sideAllergenNotes(
        recipe: LibraryRecipeDetail,
        localMembers: [LocalHouseholdMember]
    ) -> [String] {
        let recipeAllergens = Set(recipe.allergens ?? [])
        let sideText = (recipe.components ?? [])
            .filter { $0.role == "carb" || $0.role == "side" || $0.role == "topping" || $0.role == "garnish" }
            .flatMap { $0.items ?? [] }
            .compactMap { ($0.name ?? $0.display) }
            .joined(separator: " ")
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)

        var notes: [String] = []
        for member in localMembers where !member.away && !member.avoid.isEmpty {
            let matching = member.avoid.filter { token in
                if recipeAllergens.contains(token) { return true }
                let plain = token.components(separatedBy: ":").last ?? token
                let folded = plain.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
                return folded.count >= 3 && sideText.contains(folded)
            }
            if !matching.isEmpty {
                let names = matching.map { token in
                    AvoidSettingsView.allergens.contains(token) ? RecipeDetailView.allergen(token)
                        : AvoidSettingsView.groups.contains(token) ? AvoidSettingsView.group(token).lowercased() : token
                }.joined(separator: ", ")
                notes.append(L10n.f("%@ nejí %@ — zkontroluj přílohu a složení.", member.name, names))
            }
        }
        return notes
    }

    /// "1 porce", "3 porce", "6 porcí" ("6 servings").
    static func servings(_ n: Int) -> String {
        n >= 2 && n <= 4 ? L10n.f("%lld porce", n) : n == 1 ? L10n.tr("1 porce") : L10n.f("%lld porcí", n)
    }

    static func servingsFormatted(_ n: Double) -> String {
        let rounded = (n * 10).rounded() / 10
        if abs(rounded - rounded.rounded()) < 0.05 {
            return servings(max(1, Int(rounded.rounded())))
        }
        return L10n.f("%@ porce", Fmt.decimal(rounded, digits: 1))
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
