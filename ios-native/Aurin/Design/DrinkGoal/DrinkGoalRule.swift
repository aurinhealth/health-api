import Foundation

/// When a drink is celebrated: it brings the day over its water goal, and only once for each day.
enum DrinkGoalRule {
    static let storageKey = "drinkGoalDays"

    static func reaches(before: Double, after: Double, target: Double) -> Bool {
        target > 0 && before < target && after >= target
    }

    /// True the first time for the day. A drink taken back and logged again does not repeat it.
    static func first(_ day: String, in defaults: UserDefaults = .standard) -> Bool {
        let days = defaults.stringArray(forKey: storageKey) ?? []
        guard !days.contains(day) else { return false }
        defaults.set(Array((days + [day]).suffix(14)), forKey: storageKey)
        return true
    }
}
