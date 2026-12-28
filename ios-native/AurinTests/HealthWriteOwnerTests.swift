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
    /// The one set for the whole phone, as an older version kept it.
    private func keepOld() throws { defaults.set(try JSONEncoder().encode(on), forKey: "appleHealth.export") }

    func testEachAccountHasItsOwnSwitches() {
        signIn(1)
        XCTAssertTrue(AppleHealthExport.keep(on, defaults))
        signIn(2)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
        XCTAssertTrue(AppleHealthExport.keep(.off, defaults))
        // Back on this iPhone, the first account goes on.
        signIn(1)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), on)
    }

    func testAnUpdateKeepsWritingForTheSignedInAccountOnly() throws {
        signIn(1)
        try keepOld()
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), on)
        signIn(2)
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    func testAnUpdateDoesNotAdoptWritingWhenAnotherAccountConnectedAppleHealth() throws {
        signIn(2)
        try keepOld()
        defaults.set("1", forKey: "appleHealth.owner")
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
        // Not after connecting Apple Health later either.
        defaults.set("2", forKey: "appleHealth.owner")
        AppleHealthExport.adoptWrites(defaults)
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    func testAnUnknownAccountCannotSwitchOn() {
        XCTAssertFalse(AppleHealthExport.keep(on, defaults))
        signIn(1)
        defaults.set(true, forKey: AppModel.accountUncheckedKey)
        XCTAssertFalse(AppleHealthExport.keep(on, defaults))
        XCTAssertEqual(AppleHealthExport.savedPrefs(defaults), .off)
    }

    private func prefs(_ health: SyncHealth, workouts: Bool = false, forward: [String]? = nil) -> SyncPrefs {
        SyncPrefs(pushPlanned: false, pushActivities: workouts, pullActivities: false, health: health, forward: forward)
    }

    func testTheServerOnlyTurnsOff() {
        let server = prefs(.some(["weight", "sleep"]), workouts: true, forward: ["wahoo"])
        // Another iPhone's Wahoo, sleep and workouts do not start here.
        XCTAssertEqual(AppleHealthExport.limited(prefs(.some(["weight"]), forward: []), by: server), prefs(.some(["weight"]), forward: []))
        XCTAssertEqual(AppleHealthExport.limited(.off, by: server), .off)
        // Google disconnected on the server: its workouts end here.
        XCTAssertEqual(AppleHealthExport.limited(prefs(.all, forward: ["wahoo", "google"]), by: server).forward, ["wahoo"])
        XCTAssertEqual(AppleHealthExport.limited(prefs(.all), by: server).health, .some(["weight", "sleep"]))
    }

    func testAChangeHereKeepsTheOtherPhonesSwitches() {
        let server = prefs(.some(["sleep"]), workouts: true, forward: ["wahoo"])
        XCTAssertEqual(AppleHealthExport.merged(server, before: .off, next: prefs(.some(["weight"]))),
                       prefs(.some(["sleep", "weight"]), workouts: true, forward: ["wahoo"]))
        // Turned off here: withdrawn for the account.
        XCTAssertEqual(AppleHealthExport.merged(server, before: prefs(.some(["sleep"]), forward: ["wahoo"]), next: prefs(.some([]), forward: [])),
                       prefs(.some([]), workouts: true, forward: []))
        XCTAssertEqual(AppleHealthExport.merged(prefs(.all), before: .off, next: prefs(.some(["weight"]))).health, .all)
        // One type off here leaves the rest of another iPhone's "all".
        XCTAssertEqual(AppleHealthExport.merged(prefs(.all), before: prefs(.some(["weight"])), next: .off).health,
                       .some(AppleHealthExport.healthTypes.filter { $0 != "weight" }))
        // Weight switched on here without signal goes with the next change.
        XCTAssertEqual(AppleHealthExport.merged(server, before: prefs(.some(["weight"])), next: prefs(.some(["weight", "water"]))).health, .some(["sleep", "weight", "water"]))
    }
}
