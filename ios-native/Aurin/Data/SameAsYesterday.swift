import Foundation

/// "Jako včera" on Food: yesterday's same meal in one tap.
enum SameAsYesterday {
    /// The foods to copy. None when yesterday had nothing in the meal, or some of
    /// it came from another app: it will come from there again and count twice.
    static func entries(_ yesterday: FoodSnapshot?, meal: String, today: String) -> [FoodSnapshot.Entry]? {
        guard let yesterday, yesterday.date == AppModel.shift(today, by: -1),
              let entries = yesterday.meals.first(where: { $0.type == meal })?.entries,
              !entries.isEmpty, entries.allSatisfy({ $0.app == nil && $0.id > 0 }) else { return nil }
        return entries
    }

    /// "Oats, banana, 420 kcal", from three foods on "Oats +4 more, 610 kcal".
    static func line(_ entries: [FoodSnapshot.Entry]) -> String {
        let kcal = Fmt.int(entries.compactMap(\.kcal).reduce(0, +)), first = entries.first?.name ?? ""
        if entries.count > 2 { return L10n.f("%@ +%@ dalších, %@ kcal", first, String(entries.count - 1), kcal) }
        return ([first] + entries.dropFirst().map(\.name.midSentence)).joined(separator: ", ") + ", " + kcal + " kcal"
    }
}

/// A food added by "Jako včera": the id it has on the phone and what it was copied from.
struct CopiedFood: Equatable {
    let id: Int
    let day: String
    let meal: String
    let original: FoodSnapshot.Entry

    /// Still as copied. The phone's own row has no amount until the server's comes.
    func isUntouched(_ entry: FoodSnapshot.Entry) -> Bool {
        func same(_ a: Double?, _ b: Double?) -> Bool { abs((a ?? 0) - (b ?? 0)) < 0.5 }
        return entry.name == original.name && entry.meal == meal && (entry.amount == nil || entry.amount == original.amount)
            && same(entry.kcal, original.kcal) && same(entry.protein, original.protein)
            && same(entry.carbs, original.carbs) && same(entry.fat, original.fat)
    }
}

extension String {
    /// A food's name inside a sentence: "Pork loin" as "pork loin"; "BBQ sauce" stays,
    /// and so does everything in German, where nouns keep their capital.
    var midSentence: String {
        guard L10n.language != "de", let first, first.isUppercase, let second = dropFirst().first, second.isLowercase else { return self }
        return first.lowercased() + dropFirst()
    }
}
