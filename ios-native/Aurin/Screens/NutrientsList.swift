import Foundation

/// One tab of the Nutrients page (approved screen `nutrients`) sorted into what
/// is still low, what is enough, what has a limit and what has no value yet.
struct NutrientsList: Equatable {
    static let groups = ["main", "min", "vit"]
    /// From 90 % of the target a nutrient counts as enough.
    static let enough = 0.9

    let low: [NutrientItem]
    let full: [NutrientItem]
    let limits: [NutrientItem]
    let missing: [NutrientItem]

    init(_ items: [NutrientItem], group: String) {
        let items = items.filter { $0.group == group && !$0.locked }
        let known = items.filter { !$0.limit && $0.known != false && ($0.target ?? 0) > 0 }
        low = known.filter { $0.share < Self.enough }.sorted { $0.share < $1.share }
        full = known.filter { $0.share >= Self.enough }
        limits = items.filter { $0.limit && $0.known != false }
        missing = items.filter { $0.known == false || !$0.limit && ($0.target ?? 0) <= 0 }
    }

    /// Targets met and all of those with a value.
    var met: (count: Int, of: Int) { (full.count, full.count + low.count) }
}

extension NutrientItem {
    /// How much of its target is eaten; 0 without a target.
    var share: Double { target.map { $0 > 0 ? (eaten ?? 0) / $0 : 0 } ?? 0 }

    /// A food rich in it, for its row's picture (Resources/Food).
    var picture: String {
        switch key {
        case "fiber": "lentils"
        case "sugar": "banana"
        case "salt": "salt"
        case "fe": "lentils"
        case "ca": "milk"
        case "mg": "pumpkin-seeds"
        case "k": "potatoes"
        case "zn": "beef-steak"
        case "p": "cheddar"
        case "se": "brazil-nuts"
        case "iod": "cod"
        case "vitd", "b12": "salmon"
        case "vitc": "red-pepper"
        case "fol": "spinach"
        case "vita": "carrot"
        case "vite": "almonds"
        case "vitk": "kale"
        case "b1": "pork-chop"
        case "b2": "egg"
        case "b3", "b6": "chicken-breast"
        default: "plate"
        }
    }
}
