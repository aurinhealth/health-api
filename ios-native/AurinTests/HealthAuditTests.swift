import XCTest
@testable import Aurin

/// The Health points of the audit of 2026-12-19 (H*) and the ones across the app (X*).
@MainActor
final class HealthAuditTests: XCTestCase {
    private func health(_ parts: String, week: String = "[]") throws -> HealthSnapshot {
        try JSONDecoder().decode(HealthSnapshot.self, from: Data("""
        {"status":"ok","date":"2026-12-10","readiness":{"score":null,"zone":null,"missing":[],"flags":[],"parts":[],"hrv":null,"restingHR":null,"sleepMinutes":null,"strainYesterday":null,"history":[]},
         "sleep":{"night":null,"week":\(week),"need":480,"tonight":{"need":480,"base":480,"strain":0,"hrv":0,"debt":0,"naps":0,"bedtime":null,"wake":null},"debt":null,"regularity":null},
         "skinTemp":null,"oxygen":null,"weight":null,\(parts)}
        """.utf8))
    }

    // H15: the card's range is the server's, the chart's; an older server sent only the baseline.
    func testRespirationRangeIsTheServers() throws {
        let new = try health(#""hrv":null,"restingHR":null,"respiration":{"value":14.2,"baseline":14,"elevated":false,"low":13.2,"high":14.9,"series":[]}"#)
        XCTAssertEqual(new.respiration?.usual, 13.2...14.9)
        let old = try health(#""hrv":null,"restingHR":null,"respiration":{"value":14.2,"baseline":14,"elevated":false,"series":[]}"#)
        XCTAssertEqual(old.respiration?.usual, 13.5...14.5)
    }

    // H10: without today's value HRV shows its last night as breathing does, not after two weeks.
    func testMonitorShowsTheLastMeasuredNight() throws {
        func hrv(_ day: String) -> String {
            #""restingHR":null,"respiration":null,"hrv":{"value":null,"baseline":null,"low":null,"high":null,"trend":null,"week":null,"series":[{"date":"\#(day)","value":61}]}"#
        }
        let dials = HealthMonitorCard.dials(try health(hrv("2026-12-08")))
        XCTAssertEqual(dials.map(\.id), [.hrv])
        XCTAssertEqual(dials.first?.value, 61)
        XCTAssertEqual(dials.first?.measured, "2026-12-08")
        XCTAssertTrue(HealthMonitorCard.dials(try health(hrv("2026-12-08")), older: false).isEmpty)
        XCTAssertTrue(HealthMonitorCard.dials(try health(hrv("2026-11-20"))).isEmpty)
    }

    // H19: each night against its own need.
    func testNightsCountAgainstTheirOwnNeed() throws {
        let h = try health(#""hrv":null,"restingHR":null,"respiration":null"#,
                           week: #"[{"date":"2026-12-08","value":450,"need":440},{"date":"2026-12-09","value":470,"need":500},{"date":"2026-12-10","value":470}]"#)
        XCTAssertEqual(DebtNights(h.sleep, to: "2026-12-10").nights.filter { $0.short == 0 }.map(\.date), ["2026-12-08"])
        XCTAssertEqual(h.sleep.need(on: "2026-12-09"), 500)
        XCTAssertNil(h.sleep.need(on: "2026-12-01"))
    }

    // H16: the week before the period gives the table its "30 days ago" row and stays out of the chart.
    func testWeekBeforeThePeriodGivesTheOldestRow() throws {
        let day = { (i: Int) in ISODay.shift("2026-12-10", -i) }
        let json = { (range: Range<Int>) in "[" + range.reversed().map { #"{"date":"\#(day($0))","value":50}"# }.joined(separator: ",") + "]" }
        let series = try JSONDecoder().decode(HealthSeries.self, from: Data(#"{"points":\#(json(0..<30)),"before":\#(json(30..<37))}"#.utf8))
        XCTAssertEqual(series.points.count, 30)
        XCTAssertEqual(TrendMath.rows(series.points, today: "2026-12-10").map(\.lag), [7, 14])
        XCTAssertEqual(TrendMath.rows(series.before + series.points, today: "2026-12-10").map(\.lag), [7, 14, 30])
    }

    // H17: the back arrow only to a period with a line in it.
    func testBackArrowNeedsALine() {
        let start = "2026-09-11"
        let monday = ChartPoint(date: "2026-09-07", value: 50)
        XCTAssertFalse(DetailChart.hasOlder([monday, ChartPoint(date: "2026-09-14", value: 51)], period: .months3, start: start))
        XCTAssertTrue(DetailChart.hasOlder([ChartPoint(date: "2026-08-31", value: 49), monday], period: .months3, start: start))
        XCTAssertTrue(DetailChart.hasOlder([monday], period: .days30, start: start, measurements: true))
        // Behind an empty period the older data stays reachable.
        XCTAssertTrue(DetailChart.hasOlder([ChartPoint(date: "2026-07-10", value: 49), ChartPoint(date: "2026-07-11", value: 50)], period: .days30, start: start))
    }

    // H14: a reading in the night's sleep counts for the day it ends, from before midnight too.
    func testHRVFromTheNightsSleep() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        func at(_ day: Int, _ hour: Int, _ minute: Int = 0) throws -> Date {
            try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute)))
        }
        let nights = HealthReader.sleepNights([
            DateInterval(start: try at(9, 22, 30), end: try at(10, 2)),
            DateInterval(start: try at(10, 2, 20), end: try at(10, 6)),
            // A nap is not a night.
            DateInterval(start: try at(10, 14), end: try at(10, 15))
        ])
        XCTAssertEqual(nights, [DateInterval(start: try at(9, 22, 30), end: try at(10, 6))])
        let evening = HealthReader.hrvSlot(try at(9, 23), nights: nights, calendar: calendar)
        XCTAssertEqual(evening.part, .sleep)
        XCTAssertEqual(calendar.component(.day, from: evening.day), 10)
        XCTAssertEqual(HealthReader.hrvSlot(try at(10, 7), nights: nights, calendar: calendar).part, .morning)
        XCTAssertEqual(HealthReader.hrvSlot(try at(10, 14, 30), nights: nights, calendar: calendar).part, .rest)
    }

    // X4: a drink from the watch while the app does not run stays in the outbox until it can go.
    func testWatchDrinkWaitsInTheOutbox() async {
        OutboxStore.clear()
        defer { OutboxStore.clear() }
        let api = APIClient(baseURL: URL(string: "https://stub.test")!, protocols: [ScriptedServer.self])
        var item = AppModel.drinkItem(ml: 250, kind: "water", date: "2026-12-10")
        // Signed out: it is no one's.
        item.owner = nil
        await WatchBridge.keepAndSend(item, api: api)
        XCTAssertTrue(OutboxStore.load().isEmpty)
        // An expired session keeps the account: it waits.
        item.owner = 1
        await WatchBridge.keepAndSend(item, api: api)
        XCTAssertEqual(OutboxStore.load().map(\.id), [item.id])
    }

    // Food: drinks inside meals are in the day's total, so the list names them too.
    func testDrinksInMealsMakeUpTheTotal() throws {
        let json = #"{"ml":1230,"target":2500,"entries":1,"drunkMl":1250,"drinks":[{"id":3,"kind":"water","ml":1000,"hydrationMl":1000}]}"#
        let meals = DrinkHistory.inMeals(try JSONDecoder().decode(FoodSnapshot.Water.self, from: Data(json.utf8)))
        XCTAssertEqual(meals?.ml, 250)
        XCTAssertEqual(meals?.hydrationMl, 230)
        let plain = json.replacingOccurrences(of: "1250", with: "1000")
        XCTAssertNil(DrinkHistory.inMeals(try JSONDecoder().decode(FoodSnapshot.Water.self, from: Data(plain.utf8))))
    }

    // Training: the way back of a half-done swap is tried again.
    func testSwapsWayBackIsTriedAgain() async throws {
        var calls = 0
        try await PlanSessionActions.persist(pause: .zero) { calls += 1; if calls < 3 { throw URLError(.timedOut) } }
        XCTAssertEqual(calls, 3)
        do {
            try await PlanSessionActions.persist(pause: .zero) { calls += 1; throw URLError(.timedOut) }
            XCTFail("no error")
        } catch { XCTAssertEqual(calls, 6) }
    }
}
