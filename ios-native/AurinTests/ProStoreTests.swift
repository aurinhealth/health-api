import StoreKit
import StoreKitTest
import UIKit
import XCTest
@testable import Aurin

/// Aurin Pro against StoreKit/Aurin.storekit (the plans, the free week on the
/// yearly one, an offer code), as the simulator buys it from the Aurin scheme.
@MainActor
final class ProStoreTests: XCTestCase {
    override func setUp() async throws {
        // The simulator's first test purchase can take close to a minute on
        // CI (51 s seen with the app's own App Store calls already off), so a
        // purchase gets five minutes; one that StoreKit never answers fails
        // then (ios-native.yml turns test timeouts on) instead of holding CI.
        executionTimeAllowance = 300
        // The purchase sheet needs the app's window to anchor to; the host app
        // may still be starting when the first test runs.
        for _ in 0..<100 where ProStore.anchorScene() == nil {
            try await Task.sleep(for: .milliseconds(200))
        }
        XCTAssertNotNil(ProStore.anchorScene(), "the host app has no window scene for the purchase sheet")
        XCTAssertTrue(ProStore.hostsUnitTests, "the host app leaves the App Store alone while the tests buy")
        if !Self.warmedUp {
            Self.warmedUp = true
            try await warmUp()
        }
    }

    private static var warmedUp = false

    /// On the iOS 27 simulator every purchase in the first test process after the
    /// simulator boots stops at a system "Sign in to Apple Account" alert and never
    /// returns; in the next process they go straight to the test store (CI's
    /// screenshots, 2026-11-02). ios-native.yml therefore runs one short test
    /// first, whose process makes this purchase and leaves it waiting. A message
    /// pack, so a late answer never touches the subscriptions' free week.
    private func warmUp() async throws {
        let session = try await makeSession()
        let store = ProStore()
        await store.load()
        guard let product = ProStore.packIDs.first.flatMap({ store.products[$0] }) else { return }
        let start = Date()
        let answer = Answer()
        Task.detached {
            // Finished, so the pack test finds no transaction left open.
            if case .success(.verified(let transaction)) = try? await product.purchase() {
                await transaction.finish()
            }
            await answer.set()
        }
        for _ in 0..<30 where !answer.done {
            try await Task.sleep(for: .milliseconds(500))
        }
        print("ProStoreTests warm-up purchase after \(String(format: "%.1f", Date().timeIntervalSince(start))) s: \(answer.done ? "answered" : "still waiting")")
        session.clearTransactions()
    }

    @MainActor private final class Answer {
        private(set) var done = false
        func set() { done = true }
    }

    /// How long each StoreKit step took, in the CI log, so a slow one is named.
    private func step<T>(_ name: String, _ work: () async throws -> T) async rethrows -> T {
        let start = Date()
        print("ProStoreTests \(name): started")
        // A step still waiting after a minute names what the purchase sheet would
        // anchor to: the scene's state and what its window shows.
        let watch = Task { @MainActor in
            try await Task.sleep(for: .seconds(60))
            for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
                let shown = scene.windows.map { window in
                    let presented = window.rootViewController?.presentedViewController.map { "\(type(of: $0))" } ?? "none"
                    return "\(type(of: window)) key=\(window.isKeyWindow) presented=\(presented)"
                }
                print("ProStoreTests \(name) after 60 s: scene \(scene.activationState.rawValue), windows \(shown)")
            }
        }
        defer {
            watch.cancel()
            print("ProStoreTests \(name): \(String(format: "%.1f", Date().timeIntervalSince(start))) s")
        }
        return try await work()
    }

    private func makeSession() async throws -> SKTestSession {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "Aurin", withExtension: "storekit"))
        let session = try SKTestSession(contentsOf: url)
        session.resetToDefaultState()
        session.disableDialogs = true
        session.clearTransactions()
        // The test store answers with its storefront (CZE, Aurin.storekit); until
        // then the tests wait.
        var storefront = await Storefront.current?.countryCode
        for _ in 0..<60 where storefront != "CZE" {
            try await Task.sleep(for: .seconds(1))
            storefront = await Storefront.current?.countryCode
        }
        print("ProStoreTests storefront: \(storefront ?? "none")")
        XCTAssertEqual(storefront, "CZE", "StoreKit answers from Aurin.storekit, not the App Store")
        // On iOS 27 the yearly plan's free week comes back a moment after the
        // purchases are cleared (an earlier test bought the monthly plan).
        var eligible = false
        for _ in 0..<40 {
            let yearly = try? await Product.products(for: [ProStore.yearlyID]).first
            eligible = await yearly?.subscription?.isEligibleForIntroOffer ?? false
            if eligible { break }
            try await Task.sleep(for: .milliseconds(500))
        }
        print("ProStoreTests free week available: \(eligible)")
        return session
    }

    func testPlansFreeWeekAndPurchase() async throws {
        let session = try await makeSession()
        let store = ProStore()
        var reminded: String?
        store.trialReminder = { _, price in reminded = price }
        await step("load") { await store.load() }
        XCTAssertEqual(Set(store.products.keys), Set(ProStore.ids + ProStore.packIDs))
        XCTAssertTrue(store.trialEligible, "a new Apple ID starts the yearly plan with the free week")
        let yearly = try XCTUnwrap(store.price(ProStore.yearlyID))
        XCTAssertTrue(yearly.contains("990"), yearly)
        let perMonth = try XCTUnwrap(store.perMonth(ProStore.yearlyID))
        let yearlyProduct = try XCTUnwrap(store.products[ProStore.yearlyID])
        XCTAssertTrue(perMonth.contains("166"), "\(perMonth): price \(yearlyProduct.price), shown \(yearlyProduct.displayPrice)")

        let outcome = try await step("purchase yearly") { try await store.purchase(ProStore.yearlyID) }
        XCTAssertEqual(outcome, .purchased(trial: true))
        XCTAssertEqual(reminded, ProStore.trialEndText(price: yearly, monthly: nil), "the day-5 reminder names the price")
        XCTAssertTrue(reminded?.contains(yearly) == true, reminded ?? "no reminder")
        XCTAssertTrue(store.entitled)
        XCTAssertFalse(store.trialEligible, "the free week once per Apple ID")
        XCTAssertEqual(session.allTransactions().count, 1)

        // The same reminder without the purchase sheet's answer: a parent's approval, notifications turned on later.
        await step("refresh") { await store.refresh() }
        let due = try XCTUnwrap(store.trialReminderDue(), "a running free week still has its reminder to plan")
        XCTAssertEqual(due.purchased, store.freeWeek?.start)
        XCTAssertEqual(due.body, reminded)
        XCTAssertNil(store.trialReminderDue(now: .distantFuture), "nothing to remind of after the week")
    }

    func testMonthlyHasNoFreeWeek() async throws {
        let session = try await makeSession()
        let store = ProStore()
        var reminded = false
        store.trialReminder = { _, _ in reminded = true }
        await step("load") { await store.load() }
        let outcome = try await step("purchase monthly") { try await store.purchase(ProStore.monthlyID) }
        XCTAssertEqual(outcome, .purchased(trial: false))
        XCTAssertFalse(reminded)
        await step("refresh") { await store.refresh() }
        XCTAssertTrue(store.entitled)
        XCTAssertNil(store.trialReminderDue(), "no free week, no reminder")
        _ = session
    }

    func testPackIsBoughtAndFinished() async throws {
        let session = try await makeSession()
        let store = ProStore()
        await step("load") { await store.load() }
        XCTAssertEqual(ProStore.packIDs, ["health.aurin.app.coach.messages40", "health.aurin.app.coach.messages100"])
        XCTAssertTrue(try XCTUnwrap(store.price("health.aurin.app.coach.messages40")).contains("99"))
        // buyPack finishes the transaction it bought. That is read from the finish
        // call itself: on CI (3 Nov, iOS 27) Transaction.unfinished still listed the
        // pack bought and finished in this step (same ID), so the list is only logged.
        var finished: [(id: UInt64, product: String)] = []
        store.finishTransaction = { transaction in
            finished.append((id: transaction.id, product: transaction.productID))
            await transaction.finish()
        }
        // Xcode's test purchase never reaches the server: the pack's own messages come back.
        let left = try await step("buy pack") { try await store.buyPack("health.aurin.app.coach.messages100") }
        XCTAssertEqual(left, 100)
        XCTAssertFalse(store.entitled, "a pack is not Aurin Pro")
        XCTAssertEqual(finished.map { $0.product }, ["health.aurin.app.coach.messages100"], "the bought pack is finished")
        for await result in Transaction.unfinished {
            let transaction = result.unsafePayloadValue
            print("ProStoreTests open transaction: \(transaction.productID) \(transaction.id), bought \(transaction.purchaseDate); finished here: \(finished.map { $0.id })")
        }
        _ = session
    }

    /// The year paid monthly: the reminder names the monthly payment, not the
    /// yearly price paid at once (Aurin.storekit has no commitment plan to buy).
    func testTrialEndTextForTheYearPaidMonthly() {
        let commitment = ProStore.Commitment(monthly: "149 Kč", total: "1 788 Kč")
        let monthly = ProStore.trialEndText(price: "1 490 Kč", monthly: commitment)
        XCTAssertTrue(monthly.contains("149 Kč"), monthly)
        XCTAssertFalse(monthly.contains("1 490"), monthly)
        XCTAssertTrue(ProStore.trialEndText(price: "1 490 Kč", monthly: nil).contains("1 490 Kč"))
    }

    func testTrialReminderOnDayFive() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        let bought = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 13, hour: 21, minute: 40)))
        let fire = try XCTUnwrap(ProStore.trialReminderDate(purchased: bought, calendar: calendar))
        XCTAssertEqual(calendar.dateComponents([.month, .day, .hour, .minute], from: fire), DateComponents(month: 11, day: 17, hour: 10, minute: 0))
    }

    func testAmountFromShownPrice() {
        let cs = Locale(identifier: "cs_CZ"), de = Locale(identifier: "de_DE"), us = Locale(identifier: "en_US")
        XCTAssertEqual(ProStore.amount("1\u{202F}490,00\u{00A0}Kč", locale: cs), 1490)
        XCTAssertEqual(ProStore.amount("1 490 Kč", locale: cs), 1490)
        XCTAssertEqual(ProStore.amount("1.490,00 €", locale: de), 1490)
        XCTAssertEqual(ProStore.amount("5,99 €", locale: de), Decimal(string: "5.99"))
        XCTAssertEqual(ProStore.amount("$59.99", locale: us), Decimal(string: "59.99"))
        XCTAssertEqual(ProStore.amount("$1,490.00", locale: us), 1490)
        XCTAssertNil(ProStore.amount("Kč", locale: cs))
    }

    func testMonthWrittenLikeApplesPrice() {
        XCTAssertEqual(ProStore.reprice("1\u{202F}490,00\u{00A0}Kč", Decimal(1490) / 12, fractionDigits: 0), "124\u{00A0}Kč")
        XCTAssertEqual(ProStore.reprice("69,99 €", Decimal(string: "69.99")! / 12, fractionDigits: 2), "5,83 €")
        XCTAssertEqual(ProStore.reprice("$59.99", Decimal(string: "59.99")! / 12, fractionDigits: 2), "$5.00")
        XCTAssertEqual(ProStore.reprice("$1,490.00", Decimal(string: "124.17")!, fractionDigits: 2), "$124.17")
        XCTAssertEqual(ProStore.reprice("1.490,00 €", Decimal(1490), fractionDigits: 2), "1.490,00 €")
        XCTAssertEqual(ProStore.reprice("¥12,000", Decimal(1000), fractionDigits: 0), "¥1,000")
        XCTAssertEqual(ProStore.reprice("199,00 Kč", Decimal(1490), fractionDigits: 0), "1\u{00A0}490 Kč")
        XCTAssertNil(ProStore.reprice("Kč", 1, fractionDigits: 0))
    }

    /// Another account's subscription on the same Apple ID unlocks nothing (test 667, TF 671).
    func testPurchaseBelongsToItsAccount() {
        let mine = UUID(), other = UUID()
        XCTAssertTrue(ProStore.owns(mine, account: mine, kept: nil))
        XCTAssertFalse(ProStore.owns(other, account: mine, kept: nil), "another account's purchase")
        XCTAssertFalse(ProStore.owns(other, account: mine, kept: true), "the server's answer never makes another token ours")
        XCTAssertFalse(ProStore.owns(other, account: nil, kept: nil), "the account's token not known yet")
        XCTAssertFalse(ProStore.owns(mine, account: nil, kept: nil), "no account (signed out): nobody's")
        // No token (a Sandbox purchase, a code): only what the server kept for this account.
        XCTAssertTrue(ProStore.owns(nil, account: mine, kept: true))
        XCTAssertFalse(ProStore.owns(nil, account: mine, kept: false), "refused: another account holds it")
        XCTAssertFalse(ProStore.owns(nil, account: mine, kept: nil), "no answer (offline, no session)")
        XCTAssertFalse(ProStore.owns(nil, account: nil, kept: nil), "before sign-in")
        // Without a token, only a new transaction is claimed, never a renewal of an old one.
        XCTAssertTrue(ProStore.claims(id: 7, originalID: 7), "a code just redeemed, a purchase before sign-in")
        XCTAssertFalse(ProStore.claims(id: 9, originalID: 7), "a renewal of an older purchase on this Apple ID")
    }

    /// Signing out forgets the account's token and its Pro: the next account starts free.
    func testSignOutForgetsTheAccount() {
        UserDefaults.standard.set(UUID().uuidString, forKey: ProStore.accountTokenKey)
        ProStore.shared.forgetAccount()
        XCTAssertNil(UserDefaults.standard.string(forKey: ProStore.accountTokenKey))
    }
}
