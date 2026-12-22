import XCTest
@testable import Aurin

/// "+" (redesign N): the nine spots, saved or the concept's default card.
final class PlusMenuTests: XCTestCase {
    func testManualWorkoutRetryKeepsIdentityUntilNewDraft() {
        var draft = ManualWorkoutDraft()
        let first = draft.requestId
        draft.reading = (.init(start: Date(), minutes: 30), nil, nil)
        XCTAssertEqual(draft.requestId, first)
        XCTAssertNotEqual(ManualWorkoutDraft().requestId, first)
    }

    func testManualWorkoutUsesOnlyTheCurrentHeartAndWatchWindow() {
        var draft = ManualWorkoutDraft()
        let original = ManualWorkoutDraft.Window(start: Date(), minutes: 60)
        let changed = ManualWorkoutDraft.Window(start: original.end, minutes: 60)
        let heart = WindowHeartRate(avgHr: 140, maxHr: 170, kcal: 400)
        let watch = WatchMatch(source: "apple", id: "1", start: nil, end: nil, minutes: 60, name: nil)
        draft.reading = (original, heart, watch)
        XCTAssertEqual(draft.result(for: original)?.heart, heart)
        XCTAssertEqual(draft.result(for: original)?.watch, watch)
        XCTAssertNil(draft.result(for: changed))
        XCTAssertNil(draft.result(for: .init(start: original.start, minutes: 30)))
        draft.reading = (changed, nil, nil)
        XCTAssertNotNil(draft.result(for: changed)) // No samples: manual effort remains available.
        XCTAssertNil(draft.result(for: changed)?.heart)
        XCTAssertNil(draft.result(for: original))
    }

    /// 45 min logged at 0:24 is yesterday's from 23:39, and the date shown is the start's own.
    func testManualWorkoutStartsOnTheDayItIsSavedOn() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        func at(_ day: Int, _ hour: Int, _ minute: Int) -> Date {
            calendar.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute)) ?? .distantPast
        }
        func start(day: Date? = nil, clock: Date? = nil, now: Date) -> Date {
            ManualWorkoutDraft.start(day: day, clock: clock, minutes: 45, now: now, calendar: calendar)
        }
        let midnight = at(22, 0, 24), noon = at(22, 12, 0)
        XCTAssertEqual(start(now: midnight), at(21, 23, 39))
        XCTAssertEqual(start(clock: at(21, 20, 0), now: midnight), at(21, 20, 0))
        XCTAssertEqual(start(day: at(20, 9, 0), now: midnight), at(20, 23, 39))
        XCTAssertEqual(start(now: noon), at(22, 11, 15))
        XCTAssertEqual(start(day: at(20, 9, 0), now: noon), at(20, 11, 15))
        XCTAssertEqual(start(day: at(20, 9, 0), clock: at(22, 7, 30), now: noon), at(20, 7, 30))
        // 21:00 picked for yesterday stays there when a shorter length would fit today.
        XCTAssertEqual(start(day: at(21, 23, 50), clock: at(21, 21, 0), now: at(22, 0, 50)), at(21, 21, 0))
        // Never in the future.
        XCTAssertEqual(start(clock: at(22, 18, 0), now: noon), at(22, 11, 15))
    }

    func testNothingSavedGivesPetrsDefaultCard() {
        let card = PlusItem.card(stored: "")
        XCTAssertEqual(PlusItem.withCoach(card), ["photo", "search", "barcode", "start", "coach", "log", "water", "journal", "weight"])
    }

    func testOldPlusDoesNotCarryOver() {
        // The pre-redesign "+" (plusMenu.items) is ignored: everyone starts from the concept's card.
        UserDefaults.standard.set("start,log,pick,library,photo,search,drink", forKey: "plusMenu.items")
        defer { UserDefaults.standard.removeObject(forKey: "plusMenu.items") }
        XCTAssertEqual(PlusItem.card(stored: ""), PlusItem.defaults)
    }

    /// Every action removed and saved: the card stays empty, the defaults don't come back.
    func testEmptySavedCardStaysEmpty() {
        XCTAssertEqual(PlusItem.card(stored: "-"), [])
        XCTAssertEqual(PlusItem.withCoach([]), ["coach"])
    }

    func testSavedCardIsKeptAndCleaned() {
        XCTAssertEqual(PlusItem.card(stored: "water,period,coach,nothing,water"), ["water", "period"])
    }

    func testEveryActionHasAnIconAndOnlyDrinksPour() {
        XCTAssertEqual(PlusItem.all.count, 26)
        XCTAssertEqual(Set(PlusItem.all.map(\.id)).count, 26)
        for item in PlusItem.all where item.asset != nil {
            XCTAssertNotNil(UIImage(named: item.asset!, in: Bundle(for: AppModel.self), compatibleWith: nil), item.id)
        }
        XCTAssertTrue(PlusItem.find("water")!.pours)
        XCTAssertFalse(PlusItem.find("other")!.pours)
        XCTAssertFalse(PlusItem.find("journal")!.pours)
    }

    func testWorkoutLength() {
        XCTAssertEqual(ManualWorkoutSheet.length(55), "55\u{00A0}min")
        XCTAssertEqual(ManualWorkoutSheet.length(90), "1\u{00A0}h\u{00A0}30\u{00A0}min")
        XCTAssertEqual(ManualWorkoutSheet.length(240), "4\u{00A0}h")
    }
}
