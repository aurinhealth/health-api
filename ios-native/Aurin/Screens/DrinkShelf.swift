import Foundation

/// A drink that can stand on the shelf of Favorite drinks. Espresso, cola and
/// green tea are logged as the kind the server knows (coffee, soda, tea).
struct DrinkChoice: Identifiable {
    let id: String
    let kind: String
    let label: String
    /// Resources/Drinks/drink-<picture>.webp
    let picture: String
    let range: ClosedRange<Int>
    /// The amounts it is usually drunk in, ml.
    let usual: [Int]
    /// What it starts with when it takes a place on the shelf.
    let start: Int

    static let all: [DrinkChoice] = [
        DrinkChoice(id: "water", kind: "water", label: "Voda", picture: "water", range: 100...1000, usual: [250, 330, 500, 750], start: 330),
        DrinkChoice(id: "coffee", kind: "coffee", label: "Káva", picture: "coffee", range: 30...400, usual: [60, 150, 200, 300], start: 200),
        DrinkChoice(id: "tea", kind: "tea", label: "Čaj", picture: "black-tea", range: 100...750, usual: [250, 330, 500], start: 250),
        DrinkChoice(id: "juice", kind: "juice", label: "Džus", picture: "orange-juice", range: 100...750, usual: [200, 250, 330], start: 200),
        DrinkChoice(id: "milk", kind: "milk", label: "Mléko", picture: "milk", range: 100...750, usual: [200, 250, 330], start: 250),
        DrinkChoice(id: "cola", kind: "soda", label: "Cola", picture: "cola", range: 100...750, usual: [250, 330, 500], start: 330),
        DrinkChoice(id: "espresso", kind: "coffee", label: "Espresso", picture: "espresso", range: 30...400, usual: [60, 150, 200, 300], start: 60),
        DrinkChoice(id: "greentea", kind: "tea", label: "Zelený čaj", picture: "green-tea", range: 100...750, usual: [250, 330, 500], start: 250),
        DrinkChoice(id: "beer", kind: "beer", label: "Pivo", picture: "beer", range: 100...750, usual: [330, 500], start: 500),
        // The app had these before the shelf: whoever drinks them keeps them.
        DrinkChoice(id: "sport", kind: "sport", label: "Ionťák", picture: "sports-drink", range: 100...1000, usual: [500, 750], start: 500),
        DrinkChoice(id: "soda", kind: "soda", label: "Limonáda", picture: "drink", range: 100...750, usual: [250, 330, 500], start: 330),
        DrinkChoice(id: "wine", kind: "wine", label: "Víno", picture: "red-wine", range: 50...400, usual: [100, 150, 200], start: 150),
        DrinkChoice(id: "other", kind: "other", label: "Jiné", picture: "drink", range: 30...1000, usual: [250, 500], start: 250)
    ]

    static func find(_ id: String) -> DrinkChoice? { all.first { $0.id == id } }

    /// The scale's step: 10 ml, or a fluid ounce.
    static func step(imperial: Bool) -> Double { imperial ? Units.mlPerFluidOunce : 10 }

    /// The scale for an amount: an older button may hold one outside the drink's
    /// range (30 to 1,000 ml until 1.2) and must not jump on the first tap.
    func scale(for ml: Int) -> ClosedRange<Int> { range.contains(ml) ? range : 30...1000 }

    /// To the scale's step and inside its range.
    func fit(_ ml: Double, in range: ClosedRange<Int>? = nil, imperial: Bool = Units.imperial) -> Int {
        let range = range ?? self.range
        let step = Self.step(imperial: imperial)
        let whole = Int(((ml / step).rounded() * step).rounded())
        return min(max(whole, range.lowerBound), range.upperBound)
    }

    /// While dragging, the scale stops at the usual amounts.
    func snap(_ ml: Double, in range: ClosedRange<Int>? = nil, imperial: Bool = Units.imperial) -> Int {
        let near = imperial ? 15.0 : 10
        if let usual = usual.first(where: { abs(Double($0) - ml) <= near }) { return usual }
        return fit(ml, in: range, imperial: imperial)
    }

    /// One tap on − or +.
    func stepped(_ ml: Int, by direction: Int, imperial: Bool = Units.imperial) -> Int {
        fit(Double(ml) + Double(direction) * Self.step(imperial: imperial), in: scale(for: ml), imperial: imperial)
    }
}

/// The favourite drinks: the one-tap buttons under Water, on the watch and what
/// a tap on the drink figure adds. Three to start with; someone who had more
/// (up to eight before 1.2) keeps every one.
extension DrinkPrefs {
    static let shelfKey = "drinkShelf"
    /// The glass of water Siri and the Water widget add, once the shelf was edited.
    static let glassKey = PendingDrinks.glassKey
    static let mostOnShelf = 8
    static let firstShelf = [DrinkPreset(kind: "water", ml: 330), DrinkPreset(kind: "water", ml: 750), DrinkPreset(kind: "coffee", ml: 200)]
    private static let settledKey = "drinkShelf.settled"

    static func decode(_ text: String) -> [DrinkPreset] {
        let all = text.split(separator: ",").compactMap { part -> DrinkPreset? in
            let bits = part.split(separator: ":")
            guard bits.count == 2, let drink = DrinkChoice.find(String(bits[0])), let ml = Int(bits[1]), ml > 0 else { return nil }
            return DrinkPreset(drink: drink, ml: ml)
        }
        return Array(all.prefix(mostOnShelf))
    }

    static func encode(_ shelf: [DrinkPreset]) -> String {
        shelf.map { $0.drink + ":" + String($0.ml) }.joined(separator: ",")
    }

    /// What is on the shelf. `stored` is the value of `shelfKey`, passed by a
    /// view that has to redraw when it changes.
    static func shelf(_ stored: String? = nil, in defaults: UserDefaults = .standard) -> [DrinkPreset] {
        let saved = decode(stored ?? defaults.string(forKey: shelfKey) ?? "")
        if !saved.isEmpty { return saved }
        // The amounts alone can be left from an account that signed out.
        return defaults.string(forKey: favoritesKey) != nil ? before(defaults) : firstShelf
    }

    /// `edited`: in Favorite drinks, where the water's glass is chosen too.
    static func save(_ shelf: [DrinkPreset], in defaults: UserDefaults = .standard) {
        guard !shelf.isEmpty else { return }
        defaults.set(encode(Array(shelf.prefix(mostOnShelf))), forKey: shelfKey)
        if let glass = shelf.filter({ $0.kind == "water" }).map(\.ml).min() { defaults.set(glass, forKey: glassKey) }
        if defaults == .standard { WidgetBridge.updateGlass() }
    }

    /// Once on this phone, before any screen: whoever used the app before the
    /// shelf keeps the very buttons they had, also when they never set them.
    static func settle(_ defaults: UserDefaults = .standard) {
        guard !defaults.bool(forKey: settledKey) else { return }
        defaults.set(true, forKey: settledKey)
        guard defaults.string(forKey: shelfKey) == nil,
              choseBefore(defaults) || defaults.object(forKey: AvatarStore.idKey) != nil else { return }
        defaults.set(encode(before(defaults)), forKey: shelfKey)
    }

    /// The buttons as they were made before the shelf.
    private static func before(_ defaults: UserDefaults) -> [DrinkPreset] {
        let kinds = list(defaults.string(forKey: favoritesKey) ?? defaultFavorites)
        let made = presets(favorites: kinds) { kind in
            defaults.string(forKey: amountsKey(kind)).map { $0.split(separator: ",").compactMap { Int($0) }.sorted() }
        }
        return made.isEmpty ? firstShelf : made
    }

    private static func choseBefore(_ defaults: UserDefaults) -> Bool {
        defaults.string(forKey: favoritesKey) != nil || DrinkKind.all.contains { defaults.string(forKey: amountsKey($0.id)) != nil }
    }

    /// The amounts over a drink's tile in "+": those on the shelf, else its usual glasses.
    static func pours(_ kind: String) -> [Int] {
        var own: [Int] = []
        for ml in shelf().filter({ $0.kind == kind }).map(\.ml) where !own.contains(ml) { own.append(ml) }
        return own.isEmpty ? glasses(kind) : Array(own.sorted().prefix(2))
    }

    /// The star in Add drink: the drink joins the shelf with this amount, or
    /// all of its places go. The last drink stays.
    static func toggle(_ kind: String, ml: Int, on shelf: [DrinkPreset]) -> [DrinkPreset] {
        let rest = shelf.filter { $0.kind != kind }
        if rest.count < shelf.count { return rest.isEmpty ? shelf : rest }
        return shelf.count < mostOnShelf ? shelf + [DrinkPreset(kind: kind, ml: ml)] : shelf
    }
}
