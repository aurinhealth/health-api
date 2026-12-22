import Foundation

// The AI subscription (src/subscription.js). During the invitation-only pilot
// everything is free (mode "pilot"); once AI_PAYWALL_ENABLED is on, AI features
// answer 402 without the "ai" plan and the app offers the subscription.
// Aurin Pro is bought in the app (ProStore.swift); the server keeps what the
// App Store says about it (purchase, src/app-store.js).

struct SubscriptionStatus: Decodable, Equatable {
    /// "pilot" (all free) or "paid" (AI needs the plan).
    let mode: String?
    /// "free" or "ai".
    let plan: String?
    let aiAccess: Bool?
    let aiConsent: Bool?
    let billingActive: Bool?
    /// The App Store is set up on the server (src/app-store.js).
    let checkoutAvailable: Bool?
    let features: [Feature]?
    let terms: String?
    /// Coach message packs can be bought now (not in the free week); nil from
    /// an older server, which only had checkoutAvailable.
    var packsOnSale: Bool? = nil
    /// This week's messages to the coach; nil for the owner.
    var coachAllowance: CoachAllowance? = nil
    /// The account's UUID that every purchase carries, so the server knows whose it is.
    var appAccountToken: String? = nil
    /// Aurin Pro as the App Store last told the server; nil when never bought.
    var purchase: Purchase? = nil
    /// The month's free AI photos of food without Pro (src/food-photo-trial.js);
    /// nil with Pro, in the pilot and from an older server.
    var photoTrial: PhotoTrial? = nil
    /// The Aurin Pro banner on Today (src/pro-banner.js); nil from an older server.
    var proBanner: ProBanner? = nil

    struct ProBanner: Decodable, Equatable {
        let show: Bool
        /// "trial" (the free week was never used) or "get".
        let offer: String?
    }

    struct PhotoTrial: Decodable, Equatable {
        let limit: Int
        let used: Int
        let left: Int
    }

    struct Purchase: Decodable, Equatable {
        let active: Bool
        let productId: String?
        /// ISO 8601: the end of the paid period (or of the free week).
        let expiresAt: String?
        /// "Production" or "Sandbox" (TestFlight).
        let environment: String?
        let autoRenew: Bool?
    }

    struct Feature: Decodable, Equatable, Hashable {
        let name: String
        /// Part of the AI plan; false: free for everyone.
        let ai: Bool
    }

    var pilot: Bool { mode != "paid" }
    var packsBuyable: Bool { (packsOnSale ?? checkoutAvailable) == true }
    var hasAI: Bool { plan == "ai" }
    /// AI may read a photo of food: Pro (or the pilot), or a free photo left this month.
    var photoAI: Bool { aiAccess == true || (aiConsent == true && (photoTrial?.left ?? 0) > 0) }
    /// Aurin Pro bought (or its free week); in the pilot everyone has AI without it.
    var purchased: Bool { purchase?.active == true || (!pilot && hasAI) }

    static let demo = SubscriptionStatus(mode: "pilot", plan: "free", aiAccess: true, aiConsent: true, billingActive: false, checkoutAvailable: false,
        features: [Feature(name: "Profil, kalorické cíle a přehledy", ai: false), Feature(name: "Ruční zápis jídla, váhy a tréninků", ai: false),
                   Feature(name: "Propojení a synchronizace služeb", ai: false), Feature(name: "AI trenér a úpravy plánů vlastními slovy", ai: true),
                   Feature(name: "Rozpoznání jídla a etikety z fotky pomocí AI", ai: true)],
        terms: nil)
}

/// The weekly allowance of messages to the coach (src/coach-allowance.js).
/// The app says nothing about it until 75 % is used.
struct CoachAllowance: Decodable, Equatable {
    let limit: Int
    let used: Int
    /// This week's and the bought messages together.
    let left: Int
    /// This week's messages alone and the bought ones (src/coach-packs.js); nil from an older server.
    var weekLeft: Int? = nil
    var extra: Int? = nil
    /// The Monday a new week's messages come, "YYYY-MM-DD".
    let resetsOn: String?
    /// 75 % used: the counter and the Settings line show.
    let near: Bool
    /// On the answer that crossed into the last quarter: the line in the chat, once.
    var notice: Bool? = nil
    /// false once not even the running conversation can go on.
    var more: Bool? = nil

    var usedUp: Bool { left <= 0 }

    /// The new messages come tomorrow: by the server's day (audit K3), on a
    /// Sunday when it sent none.
    static func tomorrow(_ resetsOn: String?, now: Date = Date()) -> Bool {
        guard let resetsOn else { return Calendar.current.component(.weekday, from: now) == 1 }
        return resetsOn == AppModel.shift(AppModel.localDate(now), by: 1)
    }

    /// "3 coach messages left this week" above the field, from 4 left (AI-4);
    /// the bought ones apart: "1 coach message left this week. Extra messages: 2."
    var counter: String {
        guard let extra, extra > 0 else { return weekLine }
        return weekLine + " " + L10n.f("Zprávy navíc: %lld.", extra)
    }
    /// This week's own messages, without the bought ones.
    private var weekLine: String {
        let week = weekLeft ?? left
        return week > 0 ? L10n.plural("Tento týden zbývá %lld zpráv koučovi.", week) : L10n.tr("Zprávy koučovi na tento týden jsou vyčerpané.")
    }
    /// Settings → Aurin Pro: nothing under 75 %, then what is left and when it renews.
    var settingsLine: String? {
        if usedUp { return L10n.tr("Zprávy koučovi na tento týden jsou vyčerpané.") + "\n" + Self.comesBack(resetsOn) }
        guard near else { return nil }
        return weekLine + "\n" + L10n.tr(Self.tomorrow(resetsOn) ? "Obnoví se zítra." : "Obnoví se v pondělí.")
    }
    static func comesBack(_ resetsOn: String?) -> String { L10n.tr(tomorrow(resetsOn) ? "Další přibudou zítra." : "Další přibudou v pondělí.") }
    static func placeholder(_ resetsOn: String?) -> String { L10n.tr(tomorrow(resetsOn) ? "Další zprávy zítra" : "Další zprávy v pondělí") }
}

/// Extra coach messages bought in the app: what is left and the purchases (src/coach-packs.js).
struct CoachPacks: Decodable, Equatable {
    let left: Int
    let purchases: [Purchase]

    struct Purchase: Decodable, Equatable {
        let productId: String
        let messages: Int
        /// false: a test purchase (TestFlight) that added nothing on this server.
        let counted: Bool
        let environment: String?
        /// What it cost, in `currency` ("EUR", "CZK").
        let price: Double?
        let currency: String?
        /// ISO 8601.
        let purchasedAt: String
        let refunded: Bool
    }
}

extension APIClient {
    func subscription() async throws -> SubscriptionStatus {
        try await get("/app/api/subscription")
    }

    /// ✕ on the Pro banner: back in 7 days, after the third close in 30.
    func closeProBanner() async throws -> SubscriptionStatus.ProBanner? {
        struct Answer: Decodable { let proBanner: SubscriptionStatus.ProBanner? }
        let answer: Answer = try await send("/app/api/pro-banner/close", method: "POST", body: [String: String]())
        return answer.proBanner
    }

    func coachPacks() async throws -> CoachPacks {
        try await get("/app/api/coach-packs")
    }
}
