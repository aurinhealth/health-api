import XCTest
@testable import Aurin

/// The coach chat cache keeps only the last 14 days, and a time it cannot read counts as old.
final class CoachChatCacheTests: XCTestCase {
    private func stamp(daysAgo: Double) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return f.string(from: Date().addingTimeInterval(-daysAgo * 86400))
    }

    func testWindowKeepsRecentAndDropsOldOrUnknown() {
        XCTAssertTrue(CoachChatCache.withinWindow(stamp(daysAgo: 1)))
        XCTAssertFalse(CoachChatCache.withinWindow(stamp(daysAgo: 15)))
        XCTAssertFalse(CoachChatCache.withinWindow(nil))
        XCTAssertFalse(CoachChatCache.withinWindow("yesterday"))
        XCTAssertTrue(CoachChatCache.withinWindow(ISO8601DateFormatter().string(from: Date())))
    }
}
