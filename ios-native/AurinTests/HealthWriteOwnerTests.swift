import XCTest
@testable import Aurin

/// Writing to Apple Health belongs to the account that switched it on on this iPhone:
/// iOS keeps its permission through a sign-out, so another account's kept settings must not start it.
@MainActor
final class HealthWriteOwnerTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "HealthWriteOwnerTests"
    private let on = SyncPrefs(pushPlanned: false, pushActivities: true, pullActivities: false, health: .some(["weight"]), forward: ["wahoo"])

    override func setUp() async throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() async throws { defaults.removePersistentDomain(forName: suite) }

    private func signIn(_ id: Int) { defaults.set(id, forKey: AvatarStore.idKey) }
    private func keep(_ prefs: SyncPrefs) throws { defaults.set(try JSONEncoder().encode(prefs), forKey: "appleHealth.export") }

    func testAnotherAccountsRestoredSettingsWriteNothing() throws {
        signIn(1)
        try keep(on)
        AppleHealthExport.claimWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), on)
        signIn(2)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
        // Back on this iPhone, the first account goes on.
        signIn(1)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), on)
    }

    func testSettingsRestoredOnANewPhoneWriteNothingUntilSwitchedOn() throws {
        signIn(1)
        AppleHealthExport.adoptWrites(defaults)
        try keep(on)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
        // Not at the next launch either.
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    func testAnUpdateKeepsWritingForTheSignedInAccount() throws {
        signIn(1)
        try keep(on)
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), on)
    }

    func testAnUpdateDoesNotAdoptWritingWhenAnotherAccountConnectedAppleHealth() throws {
        signIn(2)
        try keep(on)
        defaults.set("1", forKey: "appleHealth.owner")
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    func testNobodySignedInWritesNothing() throws {
        try keep(on)
        AppleHealthExport.claimWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    func testTheSwitchesOfAnotherPhoneShowOffHere() {
        let shown = AppleHealthExport.notHere(on)
        XCTAssertFalse(shown.pushActivities)
        XCTAssertFalse(shown.health.any)
        XCTAssertFalse(AppleHealthExport.forwards(shown))
    }
}
