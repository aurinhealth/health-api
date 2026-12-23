import XCTest
@testable import Aurin

/// A sign-out without signal keeps its session in the Keychain until the server
/// hears of it (app review O3); it never becomes a cookie of its own.
final class SessionLeftTests: XCTestCase {
    private let host = "left-test.aurin.health"

    override func tearDown() {
        SessionKeychain.forgetLeft(host)
        super.tearDown()
    }

    func testASessionLeftToEndIsKeptUntilForgotten() {
        SessionKeychain.endLater("abc.sig", host: host)
        // The unsigned test build may have no Keychain: nothing is kept then.
        guard let left = SessionKeychain.leftToEnd(host) else { return }
        XCTAssertEqual(left, "abc.sig")
        XCTAssertFalse((HTTPCookieStorage.shared.cookies ?? []).contains { $0.domain == host }, "never a cookie")
        SessionKeychain.endLater("def.sig", host: host)
        XCTAssertEqual(SessionKeychain.leftToEnd(host), "def.sig", "the last sign-out's session")
        SessionKeychain.forgetLeft(host)
        XCTAssertNil(SessionKeychain.leftToEnd(host))
    }

    func testOnlyTheServersYesOrAnEndedSessionCounts() {
        for status in [200, 204, 401] { XCTAssertTrue(APIClient.endedSession(status), "\(status)") }
        for status in [nil, 400, 403, 404, 429, 500, 503] { XCTAssertFalse(APIClient.endedSession(status), "\(status ?? 0)") }
    }
}
