import Foundation

/// People with their own Aurin account who share the plan (src/household.js).
struct SharedHousehold: Codable, Equatable {
    let id: String
    var cookDays: [Int]? = nil
    let me: Me
    let partners: [Partner]
    var remindersOwner: RemindersOwner? = nil

    struct Me: Codable, Equatable {
        let name: String
        let shareAvoid: Bool
    }

    struct Partner: Codable, Equatable, Identifiable {
        let name: String
        let shareAvoid: Bool
        var avoid: [String]? = nil
        var joinedAt: String? = nil
        var id: String { name + (joinedAt ?? "") }
    }
}

/// The phone that keeps the list in Reminders; the others only see it is taken.
struct RemindersOwner: Codable, Equatable {
    var deviceName: String? = nil
    /// Only on the account whose phone it is; nil is the other person's phone.
    var deviceId: String? = nil
}

struct HouseholdAnswer: Decodable {
    var household: SharedHousehold? = nil
    var pendingInvite: Invite? = nil

    struct Invite: Decodable, Equatable {
        let url: String
        let expiresAt: String
    }
}

struct InvitePreview: Decodable, Equatable {
    let valid: Bool
    let inviterName: String
    let alreadyInHousehold: Bool
    let isSelf: Bool
}

struct ShoppingTick: Codable, Equatable {
    let key: String
    var checked: Bool? = nil
    var haveGrams: Double? = nil
}

struct ShoppingTicks: Decodable, Equatable {
    var checked: [String] = []
    var haveGrams: [String: Double] = [:]
    var remindersOwner: RemindersOwner? = nil
    var remindersMap: [String: String]? = nil
}

extension APIClient {
    func household() async throws -> HouseholdAnswer { try await get("/app/api/household") }

    /// The date of the text in HouseholdConsent, kept with the consent (HOUSEHOLD_CONSENT_VERSIONS in src/household.js).
    static let householdConsentVersion = "2026-12-24"

    /// Call only after the consent (householdConsent), also for acceptHousehold.
    func inviteToHousehold(name: String?) async throws -> URL {
        struct Response: Decodable { let url: String }
        var body: JSONObject = ["avoidConsent": .string(Self.householdConsentVersion)]
        if let name { body["name"] = .string(name) }
        let response: Response = try await send("/app/api/household/invite", method: "POST", body: body)
        guard let url = URL(string: response.url) else { throw APIError.message(L10n.tr("Pozvánku se nepodařilo vytvořit.")) }
        return url
    }

    /// The link sent earlier stops working.
    func cancelInvite() async throws {
        let _: JSONValue = try await send("/app/api/household/invite", method: "DELETE", body: JSONObject())
    }

    func householdInvite(_ token: String) async throws -> InvitePreview {
        try await get("/app/api/household/invite/" + token)
    }

    func acceptHousehold(_ token: String, name: String?, shareAvoid: Bool) async throws -> HouseholdAnswer {
        var body: JSONObject = ["token": .string(token), "shareAvoid": .bool(shareAvoid), "avoidConsent": .string(Self.householdConsentVersion)]
        if let name { body["name"] = .string(name) }
        return try await send("/app/api/household/accept", method: "POST", body: body)
    }

    func saveHousehold(_ changes: JSONObject) async throws -> HouseholdAnswer {
        try await send("/app/api/household/me", method: "PATCH", body: changes)
    }

    func leaveHousehold() async throws {
        let _: JSONValue = try await send("/app/api/household", method: "DELETE", body: JSONObject())
    }

    func shoppingTicks(_ key: String) async throws -> ShoppingTicks {
        try await get("/app/api/household/shopping-state?key=" + key)
    }

    func saveShoppingTicks(_ key: String, _ updates: [ShoppingTick]) async throws -> ShoppingTicks {
        struct Body: Encodable { let shoppingKey: String; let updates: [ShoppingTick] }
        return try await send("/app/api/household/shopping-state", method: "PUT", body: Body(shoppingKey: key, updates: updates), repeatable: true)
    }

    func takeReminders(deviceId: String, deviceName: String, release: Bool, map: [String: String]?) async throws {
        struct Body: Encodable { let deviceId: String; let deviceName: String; let release: Bool; let remindersMap: [String: String]? }
        let _: JSONValue = try await send("/app/api/household/reminders-owner", method: "PUT",
                                          body: Body(deviceId: deviceId, deviceName: deviceName, release: release, remindersMap: map))
    }
}
