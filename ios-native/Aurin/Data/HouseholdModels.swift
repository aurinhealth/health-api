import Foundation
import Observation

/// Non-Aurin member living in the household (partner or child without an Aurin
/// account). Stored exclusively on this iPhone in UserDefaults so their data
/// never leaves the device — only transient `extraExclude` food filter tokens
/// are sent on meal-plan reads while not marked away.
struct LocalHouseholdMember: Codable, Equatable, Identifiable, Hashable, Sendable {
    enum AdultPortion: String, Codable, CaseIterable, Equatable, Hashable, Sendable {
        case small
        case medium
        case large

        var factor: Double {
            switch self {
            case .small: return 0.80
            case .medium: return 1.00
            case .large: return 1.25
            }
        }

        var label: String {
            switch self {
            case .small: return L10n.tr("Malá (0,8×)")
            case .medium: return L10n.tr("Střední (1×)")
            case .large: return L10n.tr("Velká (1,25×)")
            }
        }

        var shortLabel: String {
            switch self {
            case .small: return L10n.tr("Malá porce")
            case .medium: return L10n.tr("Střední porce")
            case .large: return L10n.tr("Velká porce")
            }
        }
    }

    enum ChildAgeBand: String, Codable, CaseIterable, Equatable, Hashable, Sendable {
        case age4to6
        case age7to10
        case age11to14
        case age15plus

        var factor: Double {
            switch self {
            case .age4to6: return 0.55
            case .age7to10: return 0.70
            case .age11to14: return 0.90
            case .age15plus: return 1.00
            }
        }

        var label: String {
            switch self {
            case .age4to6: return L10n.tr("4–6 let (0,55×)")
            case .age7to10: return L10n.tr("7–10 let (0,7×)")
            case .age11to14: return L10n.tr("11–14 let (0,9×)")
            case .age15plus: return L10n.tr("15+ let (1×)")
            }
        }

        var shortLabel: String {
            switch self {
            case .age4to6: return L10n.tr("4–6 let")
            case .age7to10: return L10n.tr("7–10 let")
            case .age11to14: return L10n.tr("11–14 let")
            case .age15plus: return L10n.tr("15+ let")
            }
        }
    }

    enum Kind: Codable, Equatable, Hashable, Sendable {
        case adult(AdultPortion)
        case child(ChildAgeBand)

        var factor: Double {
            switch self {
            case .adult(let p): return p.factor
            case .child(let b): return b.factor
            }
        }

        var isChild: Bool {
            if case .child = self { return true }
            return false
        }

        var summary: String {
            switch self {
            case .adult(let p): return L10n.tr("Dospělý") + " · " + p.shortLabel
            case .child(let b): return L10n.tr("Dítě") + " · " + b.shortLabel
            }
        }
    }

    var id: UUID
    var name: String
    var kind: Kind
    var avoid: [String]
    var away: Bool

    init(id: UUID = UUID(), name: String, kind: Kind = .adult(.medium), avoid: [String] = [], away: Bool = false) {
        self.id = id
        self.name = name
        self.kind = kind
        self.avoid = avoid
        self.away = away
    }

    var factor: Double { kind.factor }
    var effectiveFactor: Double { away ? 0 : kind.factor }
}

/// Device-only persistence for non-Aurin household members. Never synced to the
/// server, never backs up to iCloud SettingsBackup, and contains zero sensitive
/// body metrics (no weight, height, sex, or calorie counts).
@MainActor
@Observable
final class LocalHouseholdStore {
    static let shared = LocalHouseholdStore()
    static let storageKey = "aurin.localHouseholdMembers.v1"

    private let defaults: UserDefaults
    var members: [LocalHouseholdMember] {
        didSet { save() }
    }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.members = Self.loadMembers(from: defaults)
    }

    var activeMembers: [LocalHouseholdMember] { members.filter { !$0.away } }
    var totalActiveFactor: Double { activeMembers.map(\.effectiveFactor).reduce(0, +) }
    var hasAny: Bool { !members.isEmpty }

    func add(_ member: LocalHouseholdMember) {
        members.append(member)
    }

    func update(_ member: LocalHouseholdMember) {
        guard let idx = members.firstIndex(where: { $0.id == member.id }) else { return }
        members[idx] = member
    }

    func remove(id: UUID) {
        members.removeAll { $0.id == id }
    }

    func toggleAway(id: UUID) {
        guard let idx = members.firstIndex(where: { $0.id == id }) else { return }
        members[idx].away.toggle()
    }

    private func save() {
        Self.saveMembers(members, to: defaults)
    }

    nonisolated static func loadMembers(from defaults: UserDefaults = .standard) -> [LocalHouseholdMember] {
        guard let data = defaults.data(forKey: storageKey),
              let decoded = try? JSONDecoder().decode([LocalHouseholdMember].self, from: data) else {
            return []
        }
        return decoded
    }

    nonisolated static func saveMembers(_ list: [LocalHouseholdMember], to defaults: UserDefaults = .standard) {
        guard let data = try? JSONEncoder().encode(list) else { return }
        defaults.set(data, forKey: storageKey)
    }

    /// Combined transient `extraExclude` tokens for active (not-away) local members.
    nonisolated static func extraExcludeTokens(from defaults: UserDefaults = .standard) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for member in loadMembers(from: defaults) where !member.away {
            for raw in member.avoid {
                let token = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !token.isEmpty else { continue }
                let normalized = token.contains(":") ? token : token.lowercased()
                if seen.insert(normalized).inserted { out.append(normalized) }
            }
        }
        return Array(out.prefix(60))
    }
}

// MARK: - Linked Aurin Household DTOs

struct HouseholdInfo: Decodable, Equatable, Hashable, Sendable {
    struct PartnerSummary: Decodable, Equatable, Hashable, Sendable {
        let name: String
    }

    let linked: Bool
    let id: String?
    let cookOften: String?
    let partners: [PartnerSummary]
}

struct HouseholdPartnerPortion: Decodable, Equatable, Hashable, Sendable {
    let name: String
    let base: Double
    let carb: Double
    var estimated: Bool? = nil
}

struct RemindersOwnerInfo: Decodable, Equatable, Hashable, Sendable {
    let userId: Int?
    let deviceName: String?
    let deviceId: String?
}

struct ServerHouseholdMe: Decodable, Equatable, Sendable {
    let name: String
    let shareAvoid: Bool
}

struct ServerHouseholdPartner: Decodable, Equatable, Identifiable, Sendable {
    let name: String
    let shareAvoid: Bool
    let avoid: [String]?
    let joinedAt: String?

    var id: String { name + "|" + (joinedAt ?? "") }
}

struct ServerHousehold: Decodable, Equatable, Sendable {
    let id: String
    let cookOften: String
    let me: ServerHouseholdMe
    let partners: [ServerHouseholdPartner]
    let remindersOwner: RemindersOwnerInfo?
}

struct HouseholdPendingInvite: Decodable, Equatable, Sendable {
    let token: String
    let url: String
    let inviterName: String
    let expiresAt: String
}

struct HouseholdResponse: Decodable, Equatable, Sendable {
    let status: String?
    let household: ServerHousehold?
    let pendingInvite: HouseholdPendingInvite?
}

struct HouseholdInvitePreview: Decodable, Equatable, Sendable {
    let status: String?
    let valid: Bool
    let inviterName: String
    let expiresAt: String
    let alreadyInHousehold: Bool
    let isSelf: Bool
}

struct HouseholdAcceptResponse: Decodable, Equatable, Sendable {
    let status: String?
    let household: ServerHousehold?
}

struct HouseholdMeResponse: Decodable, Equatable, Sendable {
    let status: String?
    let household: ServerHousehold?
}

struct HouseholdInviteCreateResponse: Decodable, Equatable, Sendable {
    let status: String?
    let token: String
    let url: String
    let expiresAt: String
}

struct ShoppingStateUpdate: Encodable, Equatable, Sendable {
    let key: String
    var checked: Bool? = nil
    var haveGrams: Double? = nil
}

struct ShoppingStateResponse: Decodable, Equatable, Sendable {
    let status: String?
    let shoppingKey: String
    let checked: [String]
    let haveGrams: [String: Double]
    let remindersOwner: RemindersOwnerInfo?
    let remindersMap: [String: String]?
}

struct RemindersOwnerResponse: Decodable, Equatable, Sendable {
    let status: String?
    let remindersOwner: RemindersOwnerInfo?
    let remindersMap: [String: String]?
}

struct FoodWeekPlanResponse: Decodable, Equatable {
    let status: String?
    let start: String
    let household: Int?
    let householdInfo: HouseholdInfo?
    let days: [FoodSnapshot]
}

@MainActor
@Observable
final class HouseholdState {
    static let shared = HouseholdState()

    var household: ServerHousehold?
    var pendingInvite: HouseholdPendingInvite?
    var loading = false
    var errorMessage: String?

    var isLinked: Bool { household != nil }

    func refresh(api: APIClient, demo: Bool = false) async {
        guard !demo else { return }
        loading = true
        defer { loading = false }
        do {
            let res = try await api.household()
            household = res.household
            pendingInvite = res.pendingInvite
            errorMessage = nil
        } catch {
            if !AppModel.isCancellation(error) {
                errorMessage = error.localizedDescription
            }
        }
    }

    func reset() {
        household = nil
        pendingInvite = nil
        loading = false
        errorMessage = nil
    }
}

// MARK: - APIClient Household & Week Plan Endpoints

extension APIClient {
    func household() async throws -> HouseholdResponse {
        try await get("/app/api/household")
    }

    func createHouseholdInvite(name: String? = nil) async throws -> HouseholdInviteCreateResponse {
        var body: JSONObject = [:]
        if let name, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            body["name"] = .string(name.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return try await send("/app/api/household/invite", method: "POST", body: body)
    }

    func cancelHouseholdInvite() async throws {
        let _: JSONValue = try await send("/app/api/household/invite", method: "DELETE", body: JSONObject())
    }

    func previewHouseholdInvite(token: String) async throws -> HouseholdInvitePreview {
        let encoded = token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? token
        return try await get("/app/api/household/invite/" + encoded)
    }

    func acceptHouseholdInvite(token: String, name: String? = nil, shareAvoid: Bool = false) async throws -> HouseholdAcceptResponse {
        var body: JSONObject = ["token": .string(token), "shareAvoid": .bool(shareAvoid)]
        if let name, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            body["name"] = .string(name.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return try await send("/app/api/household/accept", method: "POST", body: body)
    }

    func updateHouseholdMe(name: String? = nil, shareAvoid: Bool? = nil, cookOften: String? = nil) async throws -> HouseholdMeResponse {
        var body: JSONObject = [:]
        if let name { body["name"] = .string(name) }
        if let shareAvoid { body["shareAvoid"] = .bool(shareAvoid) }
        if let cookOften { body["cookOften"] = .string(cookOften) }
        return try await send("/app/api/household/me", method: "PATCH", body: body)
    }

    func disconnectHousehold() async throws {
        let _: JSONValue = try await send("/app/api/household", method: "DELETE", body: JSONObject())
    }

    func shoppingState(key: String) async throws -> ShoppingStateResponse {
        var parts = URLComponents()
        parts.queryItems = [URLQueryItem(name: "key", value: key)]
        return try await get("/app/api/household/shopping-state" + (parts.url?.absoluteString ?? ""))
    }

    func saveShoppingState(key: String, updates: [ShoppingStateUpdate]) async throws -> ShoppingStateResponse {
        struct Body: Encodable {
            let shoppingKey: String
            let updates: [ShoppingStateUpdate]
        }
        return try await send("/app/api/household/shopping-state", method: "PUT", body: Body(shoppingKey: key, updates: updates))
    }

    func updateRemindersOwner(deviceId: String, deviceName: String, release: Bool = false, remindersMap: [String: String]? = nil) async throws -> RemindersOwnerResponse {
        struct Body: Encodable {
            let deviceId: String
            let deviceName: String
            let release: Bool
            let remindersMap: [String: String]?
        }
        return try await send("/app/api/household/reminders-owner", method: "PUT", body: Body(deviceId: deviceId, deviceName: deviceName, release: release, remindersMap: remindersMap))
    }

    func foodWeekPlan(date: String? = nil, extraExclude: [String] = LocalHouseholdStore.extraExcludeTokens()) async throws -> FoodWeekPlanResponse {
        var items: [URLQueryItem] = []
        if let date { items.append(URLQueryItem(name: "date", value: date)) }
        if !extraExclude.isEmpty { items.append(URLQueryItem(name: "extraExclude", value: extraExclude.joined(separator: ","))) }
        var parts = URLComponents()
        parts.queryItems = items.isEmpty ? nil : items
        let query = parts.url?.absoluteString ?? ""
        return try await get("/app/api/food/week-plan" + query)
    }
}
