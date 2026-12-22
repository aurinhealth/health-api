import Foundation

/// When a drink is celebrated: it brings the day over its water goal, and only once for each day.
enum DrinkGoalRule {
    static let storageKey = "drinkGoalDays"

    static func reaches(before: Double, after: Double, target: Double) -> Bool {
        target > 0 && before < target && after >= target
    }

    static func celebrated(_ day: String, in defaults: UserDefaults = .standard) -> Bool {
        (defaults.stringArray(forKey: storageKey) ?? []).contains(day)
    }

    /// True the first time for the day. A drink taken back and logged again does not repeat it.
    static func first(_ day: String, in defaults: UserDefaults = .standard) -> Bool {
        guard !celebrated(day, in: defaults) else { return false }
        defaults.set(Array(((defaults.stringArray(forKey: storageKey) ?? []) + [day]).suffix(14)), forKey: storageKey)
        return true
    }
}
