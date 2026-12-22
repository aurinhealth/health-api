import Foundation
import Observation
import StoreKit
import UIKit
import UserNotifications

/// Aurin Pro from the App Store (StoreKit 2): the subscription group "Aurin
/// Pro" with a monthly and a yearly plan, a free week on the yearly one for
/// whoever has not had it (Apple's introductory offer) and offer codes. The
/// yearly plan can also be paid monthly for 12 months (Apple's "Monthly with
/// 12-Month Commitment" billing plan, iOS 26.4 and later, not in every country).
/// Packs of extra coach messages are consumables: the server adds them to the
/// account (src/coach-packs.js) and only then is the transaction finished. Every
/// transaction goes to the server (POST /app/api/subscription/transaction),
/// which checks Apple's signature and unlocks AI for the account
/// (src/app-store.js); Apple tells it about renewals, refunds and expiry
/// itself. The purchase carries the account's appAccountToken, so the server
/// knows whose it is. During the pilot the server gives everyone AI anyway,
/// so a test purchase in TestFlight only shows the flow.
/// Aurin.storekit (the Aurin scheme) answers in the simulator: its
/// transactions are signed by Xcode, not Apple, so they stay on the phone.
@MainActor
@Observable
final class ProStore {
    static let shared = ProStore()

    nonisolated static let monthlyID = "health.aurin.app.pro.monthly"
    nonisolated static let yearlyID = "health.aurin.app.pro.yearly"
    nonisolated static let ids = [yearlyID, monthlyID]
    /// Extra coach messages, by product id.
    nonisolated static let packs: [String: Int] = ["health.aurin.app.coach.messages40": 40, "health.aurin.app.coach.messages100": 100]
    nonisolated static var packIDs: [String] { packs.keys.sorted { (packs[$0] ?? 0) < (packs[$1] ?? 0) } }
    /// The day-5 reminder of the free week (Reminders keeps its own prefix).
    nonisolated static let trialReminderID = "aurin-trial-day5"

    /// By product id, once the App Store answered.
    private(set) var products: [String: Product] = [:]
    /// The yearly plan starts with the free week for this Apple ID.
    private(set) var trialEligible = false
    /// The yearly plan paid monthly, where the App Store offers it: "149 Kč" a
    /// month and "1 788 Kč" for the 12 months; nil elsewhere.
    private(set) var commitment: Commitment?
    struct Commitment: Equatable {
        let monthly: String
        let total: String
    }
    /// An Aurin Pro subscription is active on this Apple ID.
    private(set) var entitled = false
    /// The free week running on this Apple ID: from the purchase to its end.
    private(set) var freeWeek: DateInterval?
    /// The free week turns into the yearly plan (the renewal is not turned off).
    private(set) var freeWeekRenews = true
    /// The yearly plan paid monthly: payment 3 of 12, the next one and the end.
    private(set) var payments: Payments?
    struct Payments: Equatable {
        let number: Int
        let total: Int
        /// When the next payment is due (the end of this month's period).
        let next: Date?
        /// The end of the 12 months.
        let ends: Date
    }
    private(set) var purchasing = false
    /// Plans the day-5 reminder when a free week starts, with its text (the tests plan nothing).
    @ObservationIgnored var trialReminder: @MainActor (Date, String) async -> Void = { await ProStore.remindTrialEnd(purchased: $0, body: $1) }
    /// Finishes a pack's transaction. The pack test records it: StoreKit's test
    /// session on iOS 27 can keep listing a finished pack in Transaction.unfinished.
    @ObservationIgnored var finishTransaction: @MainActor (Transaction) async -> Void = { await $0.finish() }

    @ObservationIgnored private var api: APIClient?
    @ObservationIgnored private var updates: Task<Void, Never>?
    @ObservationIgnored private var intents: Task<Void, Never>?
    @ObservationIgnored private var accountToken: UUID?

    /// The app is the host of the unit tests (AurinTests), not used on a phone.
    /// The smoke test (AurinUITests) runs the app on its own, without this.
    nonisolated static let hostsUnitTests = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    init(trialEligible: Bool = false) {
        self.trialEligible = trialEligible
    }

    /// Once, after launch: listens for transactions (renewals, codes redeemed
    /// in the App Store, purchases approved by a parent) and loads the plans.
    /// No api with the sample data: purchases from Aurin.storekit stay on the phone.
    func start(api: APIClient?) {
        // The unit tests run inside the app: its own App Store calls at launch
        // (the plans, what is active, AppTransaction) would go to the real App
        // Store, which has no account in the simulator, and StoreKit makes the
        // tests' purchases from Aurin.storekit wait behind them, sometimes forever.
        guard !Self.hostsUnitTests else { return }
        self.api = api
        guard updates == nil else { return }
        updates = Task { [weak self] in
            for await result in Transaction.updates { await self?.handle(result) }
        }
        intents = Task { [weak self] in
            for await intent in PurchaseIntent.intents { await self?.handle(intent) }
        }
        Task {
            await load()
            await refresh()
            // A pack the server has not heard of yet (no signal last time).
            for await result in Transaction.unfinished { await handle(result) }
            await reportInstall()
        }
    }

    /// Signed out or another account: the next purchase asks for its token again,
    /// and the next account hears where this app came from.
    func forgetAccount() {
        generation += 1
        accountToken = nil
        UserDefaults.standard.removeObject(forKey: Self.accountTokenKey)
        pendingIntent = nil
        // The next account's Pro is its own (refresh at its sign-in).
        entitled = false
        freeWeek = nil
        freeWeekRenews = true
        payments = nil
        UserDefaults.standard.removeObject(forKey: Self.installSentKey)
        // This account's free week ends nowhere for the next one (Reminders.cancelAll keeps its own prefix).
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.trialReminderID])
    }

    /// A promoted purchase tapped in the App Store before anyone signed in:
    /// it waits for the account (signedIn calls resumePendingPurchase), so the
    /// purchase always carries the account's token and lands on its Pro.
    @ObservationIgnored private var pendingIntent: PurchaseIntent?

    /// One per account: an answer that comes back after sign-out is the last account's and is dropped.
    @ObservationIgnored private var generation = 0

    /// Purchases the server has not heard of yet (no signal or nobody signed in when
    /// they were made, a pack or a code redeemed before sign-in): sent now, not only
    /// at the next start. The server counts each transaction once.
    func sendUnfinished() async {
        guard !Self.hostsUnitTests else { return }
        for await result in Transaction.unfinished { await handle(result) }
    }

    /// The purchase from the App Store that waited for sign-in, now with the account.
    func resumePendingPurchase() async {
        guard let intent = pendingIntent else { return }
        pendingIntent = nil
        await handle(intent)
    }

    /// Promoted in-app purchase tapped directly in the App Store.
    private func handle(_ intent: PurchaseIntent) async {
        let id = intent.product.id
        if products[id] == nil { products[id] = intent.product }
        // Nobody signed in yet: the purchase waits for the account, so it lands
        // on its Pro. Signed in, it goes ahead even when the account's token
        // didn't load (no signal): the transaction still reaches the server.
        if AppModel.live?.phase != .signedIn, await accountUUID() == nil {
            pendingIntent = intent
            AppModel.live?.notice = L10n.tr("Přihlas se a nákup se dokončí.")
            return
        }
        if Self.ids.contains(id) {
            _ = try? await purchase(id)
        } else if Self.packs[id] != nil {
            _ = try? await buyPack(id)
        }
    }

    // MARK: - Where the app came from

    /// What reportInstall last told the server: the build and its environment.
    nonisolated static let installSentKey = "proStore.installSent"

    /// Tells the server whether this app is a TestFlight build or the App
    /// Store one (POST /app/api/subscription/install), with the AppTransaction
    /// Apple signed: a tester without a test purchase then counts with
    /// TestFlight for AI (src/ai-limit-share.js). Once per build and account;
    /// a failure tries again at the next start or sign-in.
    func reportInstall() async {
        guard !Self.hostsUnitTests, let api, let result = try? await AppTransaction.shared, case .verified(let app) = result else { return }
        // Xcode signs with its own key, which the server never accepts.
        guard app.environment == .sandbox || app.environment == .production else { return }
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        let sent = "\(build)|\(app.environment.rawValue)"
        let defaults = UserDefaults.standard
        guard defaults.string(forKey: Self.installSentKey) != sent else { return }
        do {
            let _: JSONValue = try await api.send("/app/api/subscription/install", method: "POST",
                                                  body: ["signedAppTransaction": JSONValue.string(result.jwsRepresentation)])
            defaults.set(sent, forKey: Self.installSentKey)
        } catch {
            // Signed out or no signal: the next start or sign-in tries again.
        }
    }

    /// The App Store's prices didn't come (offline): the paywall says so and offers another try.
    private(set) var pricesFailed = false

    func load() async {
        // Both plans and the packs, not just any product: a half answer loads again (Astra check of 677, app review O9).
        guard (Self.ids + Self.packIDs).contains(where: { products[$0] == nil }) else { return }
        do {
            let found = try await Product.products(for: Self.ids + Self.packIDs)
            // Merged: a second, partial answer keeps what the first one brought.
            products.merge(found.map { ($0.id, $0) }, uniquingKeysWith: { _, new in new })
            pricesFailed = Self.ids.contains { products[$0] == nil }
            if let yearly = products[Self.yearlyID], yearly.subscription?.introductoryOffer?.paymentMode == .freeTrial {
                trialEligible = await yearly.subscription?.isEligibleForIntroOffer ?? false
            } else {
                trialEligible = false
            }
            commitment = products[Self.yearlyID].flatMap(Self.commitmentPlan)
        } catch {
            pricesFailed = true
            ErrorLog.add(path: "StoreKit products", status: nil, message: error.localizedDescription)
        }
    }

    /// What is active now; also sends it to the server again, in case the
    /// last time had no signal. Another account's purchase goes to the server
    /// only when the person asks to restore (all): sent on its own, a test
    /// server that never saw that account gave it to whoever signed in (Petr 2026-12-10).
    func refresh(all: Bool = false) async {
        var active = false, week: DateInterval?, paid: Payments?
        let started = generation
        let mine = await accountUUID()
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result, Self.ids.contains(transaction.productID) else { continue }
            // Another account's purchase on this Apple ID unlocks nothing here (test 667):
            // the server binds a purchase to the account whose token it carries.
            // No token (a code, a purchase before sign-in): whoever sends it first keeps
            // it, so only Restore sends it from here; its Pro then comes from the server.
            // (Xcode's StoreKit testing has no server: its purchases stay on the phone.)
            // A Sandbox one unlocked Pro on a new staging account (TF 671, Petr 2026-12-10).
            let own: Bool
            if transaction.appAccountToken == nil {
                var kept: Bool?
                if all || transaction.environment == .xcode { kept = await post(result, transaction) }
                own = Self.owns(nil, account: mine, kept: kept)
            } else {
                let tokenMine = Self.owns(transaction.appAccountToken, account: mine, kept: nil)
                var kept: Bool?
                if tokenMine || all { kept = await post(result, transaction) }
                // Restore: a deleted account's purchase the server kept for this one
                // is this one's Pro too (it refuses another living account's, 409).
                own = tokenMine || (all && kept == true)
            }
            if transaction.revocationDate == nil, own {
                active = true
                week = week ?? Self.freeWeek(transaction)
                paid = paid ?? Self.payments(transaction)
            }
        }
        guard started == generation else { return }
        entitled = active
        freeWeek = week
        payments = paid
        // The renewal turned off before the free week ended: no reminder that it ends.
        if let statuses = try? await products[Self.yearlyID]?.subscription?.status,
           statuses.contains(where: { if case .verified(let info) = $0.renewalInfo { return !info.willAutoRenew } else { return false } }) {
            freeWeekRenews = false
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.trialReminderID])
        } else {
            freeWeekRenews = true
        }
        await planTrialReminder()
    }

    /// The day-5 reminder for a free week that started without the purchase
    /// sheet's answer (approved by a parent, bought on another iPhone), and once
    /// notifications are turned on later: the offer promised it. Never asks for
    /// permission, and planned again it only replaces itself.
    func planTrialReminder() async {
        guard !Self.hostsUnitTests, let due = trialReminderDue() else { return }
        let started = generation
        await Self.remindTrialEnd(purchased: due.purchased, body: due.body, asks: false)
        // Signed out or the renewal turned off meanwhile: its removal may have come before the plan.
        if started != generation || trialReminderDue() == nil {
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.trialReminderID])
        }
    }

    /// The running free week that turns into the yearly plan, with the reminder's text.
    func trialReminderDue(now: Date = Date()) -> (purchased: Date, body: String)? {
        guard entitled, freeWeekRenews, let week = freeWeek, week.end > now, let yearly = products[Self.yearlyID]?.displayPrice else { return nil }
        return (week.start, Self.trialEndText(price: yearly, monthly: payments == nil ? nil : commitment))
    }

    /// The free week ends within two days and nothing follows it (the renewal
    /// is off): when it ends, for Today's coach card (Today audit 40).
    func freeWeekEnding(now: Date = Date()) -> Date? {
        guard let week = freeWeek, !freeWeekRenews, week.end > now, week.end.timeIntervalSince(now) <= 2 * 86_400 else { return nil }
        return week.end
    }

    enum Outcome: Equatable {
        case purchased(trial: Bool)
        /// Waiting for a parent's approval (Ask to Buy) or the bank.
        case pending
        case cancelled
    }

    /// monthly: the yearly plan paid monthly for 12 months (when `commitment` is there).
    func purchase(_ id: String, monthly: Bool = false) async throws -> Outcome {
        guard let product = products[id] else {
            throw APIError.message(L10n.tr("App Store teď tarify nenačetl. Zkus to za chvíli znovu."))
        }
        purchasing = true
        defer { purchasing = false }
        var options: Set<Product.PurchaseOption> = []
        if let token = await accountUUID() { options.insert(.appAccountToken(token)) }
        let paidMonthly = monthly && id == Self.yearlyID ? commitment : nil
        if #available(iOS 26.4, *), paidMonthly != nil { options.insert(.billingPlanType(.monthly)) }
        switch try await Self.presentPurchase(product, options: options) {
        case .success(let result):
            guard case .verified(let transaction) = result else {
                throw APIError.message(L10n.tr("App Store nákup nepotvrdil. Zkus Obnovit nákup."))
            }
            let trial = transaction.offer?.type == .introductory && transaction.offer?.paymentMode == .freeTrial
            await handle(result)
            if trial { await trialReminder(transaction.purchaseDate, Self.trialEndText(price: product.displayPrice, monthly: paidMonthly)) }
            trialEligible = false
            return .purchased(trial: trial)
        case .pending:
            return .pending
        case .userCancelled:
            return .cancelled
        @unknown default:
            return .cancelled
        }
    }

    /// A pack of extra coach messages: bought, sent to the server and finished.
    /// Returns the messages the account has now, or nil when it was not bought
    /// (cancelled, waiting for approval); once the server has it, the pack is there.
    func buyPack(_ id: String) async throws -> Int? {
        guard Self.packs[id] != nil, let product = products[id] else {
            throw APIError.message(L10n.tr("App Store teď balíčky nenačetl. Zkus to za chvíli znovu."))
        }
        purchasing = true
        defer { purchasing = false }
        var options: Set<Product.PurchaseOption> = []
        if let token = await accountUUID() { options.insert(.appAccountToken(token)) }
        guard case .success(let result) = try await Self.presentPurchase(product, options: options) else { return nil }
        guard case .verified(let transaction) = result else {
            throw APIError.message(L10n.tr("App Store nákup nepotvrdil. Zkus to znovu."))
        }
        // Xcode's StoreKit testing: the server never accepts its signature.
        if transaction.environment == .xcode { await finishTransaction(transaction); return Self.packs[id] }
        guard let left = await sendPack(result) else {
            // Kept unfinished: it goes to the server on the next start.
            throw APIError.message(L10n.tr("Nákup proběhl, zprávy se přidají, jakmile bude spojení se serverem."))
        }
        await finishTransaction(transaction)
        return left
    }

    /// The purchase sheet is shown over the app's window. Without a scene to
    /// anchor it, StoreKit logs "Could not find a UI anchor" and the purchase
    /// can wait forever (seen in the simulator right after the app starts).
    private static func presentPurchase(_ product: Product, options: Set<Product.PurchaseOption>) async throws -> Product.PurchaseResult {
        if let scene = anchorScene() { return try await product.purchase(confirmIn: scene, options: options) }
        return try await product.purchase(options: options)
    }

    /// The free week of a transaction still in it.
    nonisolated static func freeWeek(_ transaction: Transaction) -> DateInterval? {
        guard transaction.offer?.type == .introductory, transaction.offer?.paymentMode == .freeTrial,
              let end = transaction.expirationDate, end > transaction.purchaseDate else { return nil }
        return DateInterval(start: transaction.purchaseDate, end: end)
    }

    /// Where a yearly plan paid monthly is in its 12 payments (iOS 26.4 and later).
    nonisolated static func payments(_ transaction: Transaction) -> Payments? {
        guard #available(iOS 26.4, *), let info = transaction.commitmentInfo, info.totalBillingPeriods > 0 else { return nil }
        return Payments(number: Int(info.billingPeriodNumber), total: Int(info.totalBillingPeriods),
                        next: Int(info.billingPeriodNumber) < Int(info.totalBillingPeriods) ? transaction.expirationDate : nil,
                        ends: info.expirationDate)
    }

    /// The window scene the purchase sheet appears over: the one in front,
    /// else any scene with a window.
    static func anchorScene() -> UIWindowScene? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first { $0.activationState == .foregroundActive && $0.keyWindow != nil }
            ?? scenes.first { $0.activationState == .foregroundActive }
            ?? scenes.first { !$0.windows.isEmpty }
            ?? scenes.first
    }

    /// Obnovit nákup: asks the App Store for this Apple ID's purchases (it may
    /// ask for the password) and says what it found.
    func restore() async -> String {
        do {
            try await AppStore.sync()
        } catch {
            if let error = error as? StoreKitError, case .userCancelled = error {
                return L10n.tr("Obnovení nákupu bylo zrušeno.")
            }
            return L10n.f("Nákupy se nepodařilo obnovit: %@", error.localizedDescription)
        }
        await refresh(all: true)
        return entitled ? L10n.tr("Aurin Pro je obnovené a aktivní.") : L10n.tr("Na tomto Apple ID jsme žádné aktivní předplatné Aurin Pro nenašli.")
    }

    // MARK: - Prices

    /// "1 490 Kč" from the App Store, or the fixed one.
    func price(_ id: String) -> String? { products[id]?.displayPrice }


    /// The yearly price a month, in the store's currency: "124 Kč", "5,00 €".
    func perMonth(_ id: String) -> String? {
        guard let product = products[id] else { return nil }
        let style = product.priceFormatStyle
        var price = product.price
        // StoreKit on iOS 27.1 can hand the price cut at the thousands separator (1 for "1 490,00 Kč"),
        // so when the number does not match the shown price, the shown price wins.
        if price.formatted(style) != product.displayPrice, let shown = Self.amount(product.displayPrice, locale: style.locale), shown > 0 {
            price = shown
        }
        let monthly = price / 12
        // A whole yearly price (1 490 Kč) a month in whole units, else with cents.
        let whole = NSDecimalNumber(decimal: price).doubleValue.truncatingRemainder(dividingBy: 1) == 0
        // Written like Apple's own price ("124 Kč" next to "1 490,00 Kč"): the format style's
        // locale is the phone's, which can name the currency differently ("124 CZK").
        return Self.reprice(product.displayPrice, monthly, fractionDigits: whole ? 0 : 2)
            ?? monthly.formatted(style.precision(.fractionLength(whole ? 0 : 2)))
    }

    /// `value` written the way `shown` writes its amount: the same currency symbol, decimal
    /// and thousands separators ("1 490,00 Kč", 124.17, 0 → "124 Kč"); nil without digits.
    nonisolated static func reprice(_ shown: String, _ value: Decimal, fractionDigits: Int) -> String? {
        let characters = Array(shown)
        guard let first = characters.firstIndex(where: \.isNumber),
              let last = characters.lastIndex(where: \.isNumber) else { return nil }
        let span = Array(characters[first...last])
        let separators = span.indices.filter { !span[$0].isNumber }
        // The last separator is the decimal one when one or two digits follow it.
        let decimal = separators.last.flatMap { span.count - $0 - 1 <= 2 ? span[$0] : nil }
        let grouping = separators.map { span[$0] }.first { $0 != decimal } ?? (decimal == "," ? "\u{00A0}" : ",")
        var input = value, rounded = Decimal()
        NSDecimalRound(&rounded, &input, fractionDigits, .plain)
        let parts = NSDecimalNumber(decimal: rounded).stringValue.split(separator: ".", omittingEmptySubsequences: false)
        let whole = Array(parts[0])
        var number = ""
        for (index, digit) in whole.enumerated() {
            if index > 0, (whole.count - index) % 3 == 0 { number.append(grouping) }
            number.append(digit)
        }
        if fractionDigits > 0 {
            let fraction = parts.count > 1 ? String(parts[1]) : ""
            number.append(decimal ?? (grouping == "," ? "." : ","))
            number += fraction.padding(toLength: fractionDigits, withPad: "0", startingAt: 0)
        }
        return String(characters[..<first]) + number + String(characters[(last + 1)...])
    }

    /// The number in a shown price whatever the phone's locale, by the rule reprice
    /// uses: the last separator is the decimal one when one or two digits follow it,
    /// any other groups thousands. 1490 from "CZK 1,490", "1 490 Kč" and "1.490,00 €";
    /// 59.99 from "$59.99"; 149 from "149,00 Kč".
    nonisolated static func number(_ shown: String) -> Decimal? {
        let characters = Array(shown)
        guard let first = characters.firstIndex(where: \.isNumber),
              let last = characters.lastIndex(where: \.isNumber) else { return nil }
        let span = Array(characters[first...last])
        let decimal = span.indices.last(where: { !span[$0].isNumber }).flatMap { span.count - $0 - 1 <= 2 ? $0 : nil }
        var number = ""
        for (index, character) in span.enumerated() {
            if let digit = character.wholeNumberValue, character.isNumber { number += String(digit) }
            else if index == decimal { number += "." }
        }
        return number.isEmpty ? nil : Decimal(string: number, locale: Locale(identifier: "en_US_POSIX"))
    }

    /// The number in a shown price: 1490 from "1 490,00 Kč", 59.99 from "$59.99", 1490 from "1.490,00 €" (de).
    nonisolated static func amount(_ shown: String, locale: Locale) -> Decimal? {
        let separator = locale.decimalSeparator ?? "."
        var number = ""
        for character in shown {
            if let digit = character.wholeNumberValue, character.isNumber { number += String(digit) }
            else if String(character) == separator, !number.isEmpty { number += "." }
        }
        return number.isEmpty ? nil : Decimal(string: number, locale: Locale(identifier: "en_US_POSIX"))
    }

    /// The App Store's commitment billing plan of the yearly product, if any.
    private static func commitmentPlan(_ product: Product) -> Commitment? {
        guard #available(iOS 26.4, *),
              let terms = product.subscription?.pricingTerms.first(where: { $0.billingPlanType == .monthly }) else { return nil }
        return Commitment(monthly: terms.billingDisplayPrice, total: terms.commitmentInfo.displayPrice)
    }

    // MARK: - Transactions

    private func handle(_ result: VerificationResult<Transaction>) async {
        guard case .verified(let transaction) = result else { return }
        if Self.packs[transaction.productID] != nil {
            // Another account's pack (its token, not this one's) is not sent from here:
            // it stays for that account's next sign-in on this phone. Not known yet
            // whose it is (offline, nobody signed in): it comes again.
            if let token = transaction.appAccountToken, await accountUUID() != token { return }
            var sent = transaction.environment == .xcode
            if !sent { sent = await sendPack(result) != nil }
            if sent { await transaction.finish() }
            return
        }
        guard Self.ids.contains(transaction.productID) else { await transaction.finish(); return }
        let started = generation
        let mine = await accountUUID()
        if let token = transaction.appAccountToken {
            // Not known yet whose it is (offline, nobody signed in): it comes again.
            guard let mine else { return }
            // Another account's (maybe on the other server, which this one cannot
            // check): never sent from here, Apple tells the server itself (TF 671).
            guard token == mine else { await transaction.finish(); return }
        } else if !Self.claims(id: transaction.id, originalID: transaction.originalID) {
            // A renewal without a token is an old purchase on this Apple ID, not this
            // account's new one: Apple tells the server itself.
            await transaction.finish()
            return
        }
        let answer = await post(result, transaction)
        // Finished only once the server kept it: a refusal or a server error comes again.
        if answer == true { await transaction.finish() }
        let own = Self.owns(transaction.appAccountToken, account: mine, kept: answer)
        if started == generation, transaction.revocationDate == nil, (transaction.expirationDate ?? .distantFuture) > Date(), own {
            entitled = true
            if let week = Self.freeWeek(transaction) {
                freeWeek = week
                payments = Self.payments(transaction)
                await planTrialReminder()
            }
        }
    }

    /// true: the server kept it for this account; false: refused (another
    /// account's purchase) or a server error, Apple tells the server itself;
    /// nil: no signal or no session, it comes again.
    private func post(_ result: VerificationResult<Transaction>, _ transaction: Transaction) async -> Bool? {
        // Xcode's StoreKit testing signs with its own key, which the server never accepts.
        if transaction.environment == .xcode { return true }
        guard let api else { return nil }
        do {
            let _: JSONValue = try await api.send("/app/api/subscription/transaction", method: "POST",
                                                  body: ["signedTransaction": JSONValue.string(result.jwsRepresentation)])
            return true
        } catch let error as APIError {
            return error == .unauthorized ? nil : false
        } catch {
            return nil
        }
    }

    /// The pack to the server; the messages the account has then, nil without an answer.
    private func sendPack(_ result: VerificationResult<Transaction>) async -> Int? {
        guard let api else { return nil }
        struct Saved: Decodable { let left: Int? }
        let saved: Saved? = try? await api.send("/app/api/subscription/transaction", method: "POST",
                                                 body: ["signedTransaction": JSONValue.string(result.jwsRepresentation)])
        return saved.map { $0.left ?? 0 }
    }

    /// A purchase is this account's when it carries this account's token. One
    /// without a token (a code, a purchase before sign-in) only once the server
    /// kept it for this account (kept true; false refused, nil no answer). A
    /// token while the account's is unknown is nobody's here. Both unlocked the
    /// phone's Sandbox Pro on a new staging account (TF 671, Petr 2026-12-10).
    static func owns(_ token: UUID?, account: UUID?, kept: Bool?) -> Bool {
        guard let token else { return kept == true }
        return token == account
    }

    /// A transaction without a token is claimed for the signed-in account only when it
    /// is new (a code just redeemed, a purchase before sign-in), not a renewal.
    static func claims(id: UInt64, originalID: UInt64) -> Bool { id == originalID }

    /// The account's token as last heard, so offline the account keeps its own Pro.
    static let accountTokenKey = "pro.accountToken"

    /// The account's UUID from the server (/app/api/subscription), else the one
    /// kept from the last answer for this account (offline).
    private func accountUUID() async -> UUID? {
        if let accountToken { return accountToken }
        let started = generation
        if let api, let text = (try? await api.subscription())?.appAccountToken, let uuid = UUID(uuidString: text) {
            guard started == generation else { return nil }
            accountToken = uuid
            UserDefaults.standard.set(text, forKey: Self.accountTokenKey)
            return uuid
        }
        return UserDefaults.standard.string(forKey: Self.accountTokenKey).flatMap(UUID.init(uuidString:))
    }

    /// Day 5 of the free week at 10:00: it ends in three days (bought on the 1st, reminded on the 5th, paid on the 8th). Asks for
    /// notifications now if nobody has yet, since the offer promised it;
    /// turned off, nothing is planned (planTrialReminder does it once they are on).
    static func remindTrialEnd(purchased: Date, body: String, asks: Bool = true) async {
        let center = UNUserNotificationCenter.current()
        var status = await center.notificationSettings().authorizationStatus
        if status == .notDetermined, asks { status = await Reminders.requestPermission() ? .authorized : .denied }
        guard status == .authorized || status == .provisional else { return }
        let calendar = Calendar.current
        guard let fire = trialReminderDate(purchased: purchased, calendar: calendar), fire > Date() else { return }
        let content = UNMutableNotificationContent()
        content.title = L10n.tr("Týden zdarma končí za 3 dny")
        content.body = body
        content.sound = .default
        let trigger = UNCalendarNotificationTrigger(dateMatching: calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire), repeats: false)
        try? await center.add(UNNotificationRequest(identifier: trialReminderID, content: content, trigger: trigger))
    }

    /// What the plan costs once the free week ends: the yearly price, or for the
    /// year paid monthly the monthly payment, not the yearly price paid at once.
    static func trialEndText(price: String, monthly: Commitment?) -> String {
        if let monthly {
            return L10n.f("Pak začne Aurin Pro za %@ měsíčně po 12 měsíců. Zrušit ho můžeš v Nastavení → Aurin Pro.", monthly.monthly)
        }
        return L10n.f("Pak začne roční předplatné Aurin Pro za %@. Zrušit ho můžeš v Nastavení → Aurin Pro.", price)
    }

    /// 10:00 on day 5 of the free week, the day of the purchase being day 1.
    nonisolated static func trialReminderDate(purchased: Date, calendar: Calendar) -> Date? {
        calendar.date(byAdding: .day, value: 4, to: purchased).flatMap { calendar.date(bySettingHour: 10, minute: 0, second: 0, of: $0) }
    }
}
