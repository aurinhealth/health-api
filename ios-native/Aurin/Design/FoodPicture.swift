import Foundation

/// Which picture a food has (approved 22 Dec 2026, `food-pictures` in
/// aurin-domov design/schvalene.md): its own, else one of its kind, else an
/// empty plate. The server sends only a food's name, so the name decides, by
/// the words in Resources/Food/food-pictures.json (scripts/build-food-pictures.mjs).
struct FoodPicture: Decodable, Sendable {
    /// Whole names of the basic foods, Czech and English.
    let names: [String: String]
    /// A word of these decides over any other in the name: "chicken soup" is a soup.
    let dishes: [String: String]
    let foods: [String: String]
    /// A word of these gives only the kind.
    let kinds: [String: String]
    /// "sugar free cola" is not sugar.
    let ignore: [String]

    static let plate = "plate"
    static let meal = "ready-meal"

    static let shared: FoodPicture? = {
        guard let url = Bundle.main.url(forResource: "food-pictures", withExtension: "json"), let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(FoodPicture.self, from: data)
    }()

    /// `own`: the athlete's own meal, a full plate when its name says nothing.
    func id(_ name: String, own: Bool = false) -> String {
        let words = Self.words(name)
        if let whole = names[words.joined(separator: " ")] { return whole }
        // "Rice with chicken" is rice; what comes after "with" decides only when nothing before it does.
        let cut = words.dropFirst().firstIndex(where: Self.joining.contains) ?? words.count
        return find(Array(words[..<cut])) ?? (cut < words.count ? find(Array(words[(cut + 1)...])) : nil) ?? (own ? Self.meal : Self.plate)
    }

    /// An ingredient before cooking: its raw picture when there is one ("Chicken breast").
    func raw(_ name: String) -> String {
        let words = Self.words(name)
        return ["raw", "syrova"].lazy.compactMap { names[(words + [$0]).joined(separator: " ")] }.first ?? id(name)
    }

    private static let joining: Set<String> = ["with", "without", "in", "s", "se", "v", "ve", "na", "bez", "mit", "ohne", "avec", "sans", "con", "sin", "and", "a"]

    /// "Káva, překapávaná" → ["kava", "prekapavana"].
    static func words(_ text: String) -> [String] {
        text.lowercased().replacingOccurrences(of: "œ", with: "oe").replacingOccurrences(of: "ß", with: "ss")
            .decomposedStringWithCompatibilityMapping.unicodeScalars
            .filter { !$0.properties.isDiacritic && $0.properties.generalCategory != .nonspacingMark }
            .split { !(("a"..."z").contains($0) || ("0"..."9").contains($0)) }
            .map { String(String.UnicodeScalarView($0)) }
    }

    /// The best of the foods named in the words: a dish before a food before a
    /// kind, then the longer name, then the first one.
    private func find(_ words: [String]) -> String? {
        var best: (rank: Int, length: Int, picture: String)?
        var at = 0
        while at < words.count {
            var step = 1
            for length in stride(from: min(4, words.count - at), through: 1, by: -1) {
                let part = words[at..<(at + length)].joined(separator: " ")
                if ignore.contains(part) {
                    step = length
                    break
                }
                guard let (rank, picture) = known(part) else { continue }
                if best.map({ (rank, length) > ($0.rank, $0.length) }) ?? true { best = (rank, length, picture) }
                step = length
                break
            }
            at += step
        }
        return best?.picture
    }

    private func known(_ part: String) -> (Int, String)? {
        if let dish = dishes[part] { return (2, dish) }
        if let food = foods[part] { return (1, food) }
        if let kind = kinds[part] { return (0, kind) }
        // "cokoladov*": every ending of a Czech word.
        guard !part.contains(" ") else { return nil }
        return Self.endings(kinds).first { part.hasPrefix($0.start) }.map { (0, $0.picture) }
    }

    private static func endings(_ kinds: [String: String]) -> [(start: String, picture: String)] {
        kinds.filter { $0.key.hasSuffix("*") }.map { (String($0.key.dropLast()), $0.value) }
    }
}
