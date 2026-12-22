import SwiftUI

/// The amounts each drink is usually drunk in, kept on the phone. The one-tap
/// buttons themselves are the shelf (DrinkShelf.swift).
enum DrinkPrefs {
    static let favoritesKey = "drinkFavorites"
    static let defaultFavorites = "water,coffee,tea"

    /// The amounts a drink comes in, ml.
    static let usual: [String: [Int]] = [
        "water": [250, 330, 500, 750], "tea": [250, 330, 500], "coffee": [60, 150, 200, 300],
        "juice": [200, 250, 330], "milk": [200, 250, 330], "sport": [500, 750],
        "soda": [330, 500], "beer": [300, 500], "wine": [100, 150, 200], "other": [250, 500]
    ]
    static let choices = [30, 60, 100, 150, 200, 250, 300, 330, 400, 500, 600, 750, 1000]

    static func list(_ text: String) -> [String] {
        text.split(separator: ",").map(String.init).filter { DrinkKind.find($0) != nil }
    }

    static func amountsKey(_ kind: String) -> String { "drinkAmounts." + kind }

    static func amounts(_ kind: String) -> [Int] {
        let saved = UserDefaults.standard.string(forKey: amountsKey(kind)).map { $0.split(separator: ",").compactMap { Int($0) } } ?? []
        return saved.isEmpty ? usual[kind] ?? [250, 500] : saved.sorted()
    }

    static func setAmounts(_ kind: String, _ values: [Int]) {
        UserDefaults.standard.set(Array(Set(values)).sorted().map(String.init).joined(separator: ","), forKey: amountsKey(kind))
        if kind == "water" { WidgetBridge.updateGlass() }
    }

    /// The glass a drink is usually drunk in, for the one-tap choices.
    static let quick: [String: [Int]] = [
        "water": [250, 500], "tea": [250], "coffee": [200], "juice": [250], "milk": [250],
        "sport": [500], "soda": [330], "beer": [500], "wine": [150], "other": [250]
    ]

    /// The one-tap choices in Jídlo → Pití: the favourite drinks in the glasses
    /// they are usually drunk in (the amounts saved for a drink win), at most 8.
    /// Only the way to the shelf for who chose them before 1.2.
    static func presets(favorites: [String], saved: (String) -> [Int]? = DrinkPrefs.savedAmounts) -> [DrinkPreset] {
        let all = favorites.flatMap { kind -> [DrinkPreset] in
            glasses(kind, saved: saved).map { DrinkPreset(kind: kind, ml: $0) }
        }
        return Array(all.prefix(8))
    }

    /// A drink's one-tap amounts, the same in Jídlo → Pití and over its "+"
    /// tile (617 C8: 250/330/500 there, 250/500 here).
    static func glasses(_ kind: String, saved: (String) -> [Int]? = DrinkPrefs.savedAmounts) -> [Int] {
        let own = saved(kind) ?? []
        return own.isEmpty ? quick[kind] ?? [250] : Array(own.prefix(2))
    }

    static func savedAmounts(_ kind: String) -> [Int]? {
        UserDefaults.standard.string(forKey: amountsKey(kind)).map { $0.split(separator: ",").compactMap { Int($0) }.sorted() }
    }
}

struct DrinkPreset: Hashable, Identifiable {
    /// The DrinkChoice on the shelf (espresso), and the kind it is logged as (coffee).
    let drink: String
    let kind: String
    var ml: Int
    var id: String { drink + "." + String(ml) }
    var label: String { DrinkChoice.find(drink)?.label ?? DrinkKind.find(kind)?.label ?? kind }

    init(kind: String, ml: Int) {
        drink = kind
        self.kind = kind
        self.ml = ml
    }

    init(drink: DrinkChoice, ml: Int) {
        self.drink = drink.id
        kind = drink.kind
        self.ml = ml
    }
}

/// Jídlo → Pití: the favourite drinks in their usual glasses, one tap adds one.
struct DrinkPresetRow: View {
    /// true when the drink was saved (or waits for signal).
    let add: (Int, String) async -> Bool
    @AppStorage(DrinkPrefs.shelfKey) private var shelf = ""
    @State private var busy: String?
    @State private var done: String?

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                // By place: two places may hold the same drink and amount.
                ForEach(Array(DrinkPrefs.shelf(shelf).enumerated()), id: \.offset) { preset($0.element) }
            }
            .padding(.vertical, 1)
        }
        .scrollIndicators(.hidden)
    }

    private func preset(_ p: DrinkPreset) -> some View {
        Button {
            Task {
                busy = p.id
                let saved = await add(p.ml, p.kind)
                busy = nil
                // The tick only when it was saved; the error shows on top.
                guard saved else { return }
                withMotion(.easeOut(duration: 0.2)) { done = p.id }
                try? await Task.sleep(nanoseconds: 1_200_000_000)
                withMotion(.easeOut(duration: 0.2)) { if done == p.id { done = nil } }
            }
        } label: {
            // Text only, "Water 250 ml", 44 pt tall (redesign J, Plus thread 2026-11-14).
            HStack(spacing: 6) {
                if busy == p.id { ProgressView().controlSize(.small) }
                else if done == p.id { Image(systemName: "checkmark").scaledFont(13, weight: .bold, cap: .denseCap).foregroundStyle(Palette.blue) }
                Text(verbatim: L10n.tr(p.label) + " " + Units.volumeText(Double(p.ml)))
                    .font(.footnote.weight(.medium).monospacedDigit()).foregroundStyle(Palette.ink).lineLimit(1)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(Palette.track, in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(busy != nil)
        .accessibilityLabel(L10n.f("Přidat %@ %@", L10n.tr(p.label).inSentence, Units.volumeText(Double(p.ml))))
    }
}
