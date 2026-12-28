import Foundation
import Observation

/// Someone the user cooks for who has no Aurin account. Kept only on this
/// phone: the server gets how many servings to count and, with a request, the
/// foods nobody at the table eats (X-Food-Avoid-Secret), never a name.
struct HouseholdPerson: Codable, Equatable, Identifiable, Hashable {
    enum Size: String, Codable, CaseIterable, Hashable {
        case small, medium, large

        var factor: Double {
            switch self {
            case .small: 0.8
            case .medium: 1
            case .large: 1.2
            }
        }

        var label: String {
            switch self {
            case .small: "Malá"
            case .medium: "Běžná"
            case .large: "Velká"
            }
        }
    }

    /// Shares of an adult portion by the energy children of that age need.
    enum Age: String, Codable, CaseIterable, Hashable {
        case from4, from7, from11, from15

        var factor: Double {
            switch self {
            case .from4: 0.55
            case .from7: 0.7
            case .from11: 0.9
            case .from15: 1
            }
        }

        var label: String {
            switch self {
            case .from4: "4–6 let"
            case .from7: "7–10 let"
            case .from11: "11–14 let"
            case .from15: "15+ let"
            }
        }
    }

    var id = UUID()
    var name: String
    var child = false
    var size = Size.medium
    var age = Age.from7
    var avoid: [String] = []

    var factor: Double { child ? age.factor : size.factor }
    var sizeLabel: String { L10n.tr(child ? age.label : size.label) }
    var eaterId: String { "l:" + id.uuidString }
}

/// The days someone does not eat at home. The dish stays in the plan, only the
/// number of servings changes, so it never leaves the phone either.
struct AwayDates: Codable, Equatable, Identifiable {
    var id = UUID()
    var from: String
    var to: String
    /// Eater ids: "me", "p:" and the partner's name, or a person's own id.
    var who: [String]

    func covers(_ date: String) -> Bool { date >= from && date <= to }
}

@MainActor
@Observable
final class HouseholdPeople {
    static let shared = HouseholdPeople()
    nonisolated static let peopleKey = "household.people.v1"
    static let awayKey = "household.away.v1"
    static let setUpKey = "household.setUp"

    private let defaults: UserDefaults
    var people: [HouseholdPerson] { didSet { Self.save(people, Self.peopleKey, defaults) } }
    var away: [AwayDates] { didSet { Self.save(away, Self.awayKey, defaults) } }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        people = Self.load(Self.peopleKey, defaults) ?? []
        away = Self.load(Self.awayKey, defaults) ?? []
    }

    func isAway(_ eater: String, on date: String) -> Bool {
        away.contains { $0.covers(date) && $0.who.contains(eater) }
    }

    func put(_ person: HouseholdPerson) {
        if let i = people.firstIndex(where: { $0.id == person.id }) { people[i] = person } else { people.append(person) }
    }

    func remove(_ person: HouseholdPerson) {
        people.removeAll { $0.id == person.id }
        drop(person.eaterId)
    }

    /// Someone who left the household has no days away any more.
    func drop(_ eater: String) {
        away = away.compactMap { dates in
            var kept = dates
            kept.who.removeAll { $0 == eater }
            return kept.who.isEmpty ? nil : kept
        }
    }

    func reset() {
        people = []
        away = []
    }

    private static func save<T: Encodable>(_ value: T, _ key: String, _ defaults: UserDefaults) {
        if let data = try? JSONEncoder().encode(value) { defaults.set(data, forKey: key) }
    }

    private nonisolated static func load<T: Decodable>(_ key: String, _ defaults: UserDefaults) -> T? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    /// X-Food-Avoid-Secret of the plan's requests: what the people on this phone don't eat, without names.
    nonisolated static func avoidHeader(_ defaults: UserDefaults = .standard) -> String? {
        // Nothing about what anyone doesn't eat while the health data are paused.
        guard !defaults.bool(forKey: AppModel.healthPausedKey) else { return nil }
        let people: [HouseholdPerson] = load(peopleKey, defaults) ?? []
        let keys = Set(people.flatMap(\.avoid)).sorted().prefix(60)
        return keys.isEmpty ? nil : keys.joined(separator: ",")
    }
}
