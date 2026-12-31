import XCTest
@testable import Aurin

/// Redesign part D (Today): the line under the readiness only describes the
/// numbers, and the morning question becomes one row after an answer and goes with the ✕.
@MainActor
final class TodayRedesignTests: XCTestCase {
    /// Every key of src/day-verdict.js NUMBERS_LINE_KEYS has its line, and no
    /// line tells the athlete what to do (D-DNES-2: advice is the coach card's).
    func testNumbersLineCoversServerKeys() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let keys = ["hard", "steady", "easy", "signs", "usual", "paused"]
        for key in keys {
            let line = ReadinessText.numbersLine(key)
            XCTAssertNotNil(line, key)
            XCTAssertFalse(line?.lowercased().hasPrefix("go ") ?? true, key)
            XCTAssertFalse(line?.contains("Good day") ?? true, key)
        }
        XCTAssertEqual(ReadinessText.numbersLine("hard"), "Your numbers are in your usual range or better")
        // Green with sleep under its range names it (review 2026-11-25).
        XCTAssertEqual(ReadinessText.numbersLine("hard", off: ["sleep"]), "Short sleep")
        XCTAssertNil(ReadinessText.numbersLine(nil))
        XCTAssertNil(ReadinessText.numbersLine("legs"))
    }

    /// The zone's word before the line (Petr 2026-11-28): always relative to
    /// the athlete's usual, none with temperature/breathing signs or a pause.
    func testVerdictWordFollowsZone() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        XCTAssertEqual(ReadinessText.verdictWord("green", key: "hard")?.0, "Good.")
        XCTAssertEqual(ReadinessText.verdictWord("yellow", key: "steady")?.0, "Lower than usual.")
        XCTAssertEqual(ReadinessText.verdictWord("red", key: "easy")?.0, "Low for you today.")
        XCTAssertEqual(ReadinessText.verdictWord("green", key: nil)?.0, "Good.")
        XCTAssertNil(ReadinessText.verdictWord("yellow", key: "signs"))
        XCTAssertNil(ReadinessText.verdictWord("green", key: "paused"))
        XCTAssertNil(ReadinessText.verdictWord(nil, key: "usual"))
        // Today's card (1.2): a usual day has no line under the numbers.
        XCTAssertEqual(ReadinessText.shortWord("green", key: "hard", off: nil), L10n.tr("V obvyklém rozmezí"))
        XCTAssertNil(ReadinessText.noteLine("hard", off: nil))
        XCTAssertEqual(ReadinessText.shortWord("green", key: "hard", off: ["sleep"]), String(L10n.tr("Dobrá.").dropLast()))
        XCTAssertEqual(ReadinessText.noteLine("hard", off: ["sleep"]), ReadinessText.offLine(["sleep"]))
        XCTAssertNil(ReadinessText.shortWord("yellow", key: "signs", off: nil))
        XCTAssertNotNil(ReadinessText.noteLine("signs", off: nil))
        // Yellow and red differ in words, not only in colour (Petr 2026-11-30).
        XCTAssertEqual(ReadinessText.pill("yellow")?.0, "partly below your usual range")
        XCTAssertEqual(ReadinessText.pill("red")?.0, "below your usual range")
    }

    /// Night by Apple's daylight at the place, by the phone's clock without it;
    /// no forecast shows no sun (audit T6).
    func testWeatherNightAndMissingForecast() throws {
        func weather(_ json: String) throws -> TodaySnapshot.Weather {
            try JSONDecoder().decode(TodaySnapshot.Weather.self, from: Data(json.utf8))
        }
        let noon = Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: Date())!
        XCTAssertTrue(WeatherText.isNight(try weather(#"{"now": {"temp": 2, "code": 0, "daylight": false}}"#), now: noon))
        XCTAssertFalse(WeatherText.isNight(try weather(#"{"now": {"temp": 2, "code": 0}}"#), now: noon))
        let evening = Calendar.current.date(bySettingHour: 21, minute: 0, second: 0, of: Date())!
        XCTAssertFalse(WeatherText.isNight(try weather(#"{"now": {"temp": 20, "code": 0, "daylight": true}}"#), now: evening))
        XCTAssertTrue(WeatherText.isNight(try weather("{}"), now: evening))
        XCTAssertEqual(WeatherText.symbol(nil, night: false), "thermometer.medium")
        XCTAssertEqual(WeatherText.symbol(0, night: true), "moon.stars.fill")
    }

    /// The old advice key alone (an older server) shows no line: the verdict
    /// is advice, and the redesign never says it under the number.
    func testVerdictAloneShowsNoLine() throws {
        let json = #"{"score": 78, "zone": "green", "verdict": "hard"}"#
        let readiness = try JSONDecoder().decode(TodaySnapshot.Readiness.self, from: Data(json.utf8))
        XCTAssertNil(ReadinessText.numbersLine(readiness.numbersLine))
    }

    /// The morning question: three answers, no Sick (that is the status pill
    /// and the Journal); gone once answered or closed for the day, back the next.
    func testMorningQuestionShows() {
        XCTAssertEqual(TodayMorningQuestion.options.map(\.id), ["fresh", "normal", "tired"])
        XCTAssertTrue(TodayMorningQuestion.shows(feeling: nil, closedOn: "", date: "2026-11-12"))
        XCTAssertFalse(TodayMorningQuestion.shows(feeling: "tired", closedOn: "", date: "2026-11-12"))
        XCTAssertFalse(TodayMorningQuestion.shows(feeling: nil, closedOn: "2026-11-12", date: "2026-11-12"))
        XCTAssertTrue(TodayMorningQuestion.shows(feeling: nil, closedOn: "2026-11-11", date: "2026-11-12"))
    }

    /// After an answer one row says what happens with it: Tired is weighed by
    /// the rules also without the AI, the others reach only the coach.
    func testMorningAnswerRow() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        XCTAssertEqual(TodayMorningQuestion.answered("tired")?.id, "tired")
        XCTAssertNil(TodayMorningQuestion.answered(nil))
        XCTAssertNil(TodayMorningQuestion.answered("sick"), "Sick comes from the Journal, not from this question")
        XCTAssertEqual(TodayMorningQuestion.use("tired", aiAllowed: false), "Counts in today's advice")
        XCTAssertEqual(TodayMorningQuestion.use("fresh", aiAllowed: true), "Your coach knows this")
        XCTAssertEqual(TodayMorningQuestion.use("fresh", aiAllowed: false), "Saved for today")
        XCTAssertEqual(TodayMorningQuestion.use("normal", aiAllowed: nil), "Saved for today")
    }

    private func whyDay(_ why: String) throws -> TodaySnapshot {
        let json = """
        {"status":"ok","date":"2026-10-08","why":\(why),"readiness":{"score":78,"zone":"green","missing":[],"flags":[]},
         "sleep":{"minutes":340,"inBedMinutes":360,"index":70,"need":485,"start":null,"end":null},
         "strain":{"score":null,"planned":13.1},"hrv":{"value":64,"baseline":58,"low":null,"high":null,"trend":null,"series":[]},
         "restingHR":{"value":47,"baseline":50,"series":[]},"summary":null,
         "nutrition":{"kcal":null,"target":null,"trainingBonus":null,"protein":{"eaten":null,"target":null},"carbs":{"eaten":null,"target":null},
         "fat":{"eaten":null,"target":null},"water":{"ml":null,"target":null}},"plan":[],"tonight":null,
         "steps":{"today":null,"goal":10000,"week":[],"hourly":null,"usual":null,"hour":12},"weight":null}
        """
        return try JSONDecoder().decode(TodaySnapshot.self, from: Data(json.utf8))
    }

    /// "Why?": the server's reason and at most four numbers; the night is not
    /// said twice, and without a reason (an older server) there is no row.
    func testWhyRows() throws {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let good = try XCTUnwrap(TodayWhy(whyDay("\"Nothing in your numbers holds you back today.\"")))
        XCTAssertEqual(good.rows.map(\.label), ["HRV", "Sleep", "Resting heart rate", "Planned strain"])
        XCTAssertEqual(good.rows.map { $0.value.replacingOccurrences(of: "\u{00A0}", with: " ") },
                       ["64 ms, usually 58 ms", "5 h 40 min of 8 h 5 min needed", "47, usually 50", "13.1"])
        let short = try XCTUnwrap(TodayWhy(whyDay("\"A short night: 5 h 40 min of the 8 h 5 min you need.\"")))
        XCTAssertEqual(short.rows.map(\.label), ["HRV", "Resting heart rate", "Planned strain"])
        XCTAssertNil(try TodayWhy(whyDay("null")))
    }

    /// The dials' lines: lengths as "6 h 54", the night against its need, the
    /// strain target and the usual HRV in words with numbers.
    func testDialLines() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        XCTAssertEqual(TodayDials.length(414), "6\u{00A0}h\u{00A0}54\u{00A0}min")
        XCTAssertEqual(TodayDials.length(425), "7\u{00A0}h\u{00A0}5\u{00A0}min")
        XCTAssertEqual(TodayDials.length(45), "45\u{00A0}min")
        XCTAssertEqual(TodayDials.length(420), "7\u{00A0}h")
        let dials = TodayDials(today: DemoData.today)
        // The need in the same "8 h 05" as the dial.
        XCTAssertEqual(dials.sleep.note, "of 8\u{00A0}h\u{00A0}5\u{00A0}min needed")
        XCTAssertEqual(dials.sleep.spokenNote, "53\u{00A0}min short of 8\u{00A0}h\u{00A0}5\u{00A0}min")
        XCTAssertNotNil(dials.strain.note)
        XCTAssertTrue(dials.strain.note?.hasPrefix("target ") ?? false)
    }

    /// Weather sheet: the time of the forecast only when it is old (DATA-4).
    func testWeatherTimeOnlyWhenStale() {
        let now = ISO8601DateFormatter().date(from: "2026-11-20T12:00:00Z")!
        XCTAssertNil(WeatherDetails.staleSince("2026-11-20T10:30:00Z", now: now))
        XCTAssertNotNil(WeatherDetails.staleSince("2026-11-20T08:30:00Z", now: now))
        XCTAssertNil(WeatherDetails.staleSince(nil, now: now))
    }

    /// Weather sheet: the best hours outside and feels like.
    func testWeatherOutdoors() throws {
        let weather = try XCTUnwrap(DemoData.today.weather)
        XCTAssertEqual(weather.week?.first?.outdoors?.ride, .init(start: 11, end: 15))
        XCTAssertEqual(weather.week?.first?.outdoors?.run, .init(start: 9, end: 17))
        XCTAssertEqual(weather.now?.feelsLike, 10)
        // An ended window goes; another day's first row shows nothing.
        let day = try XCTUnwrap(weather.week?.first)
        XCTAssertEqual(WeatherDetails.remaining(day, today: day.date, hour: 15)?.ride, nil)
        XCTAssertEqual(WeatherDetails.remaining(day, today: day.date, hour: 15)?.run, .init(start: 9, end: 17))
        XCTAssertNil(WeatherDetails.remaining(day, today: "2026-10-09", hour: 8))
    }

    /// Tapwright 2026-11-19: no "−0.0".
    func testSignedZero() {
        XCTAssertFalse(Fmt.signed(-0.04, digits: 1).hasPrefix("−"))
        XCTAssertFalse(Fmt.signed(-0.0, digits: 1).hasPrefix("+"))
        XCTAssertTrue(Fmt.signed(-0.06, digits: 1).hasPrefix("−"))
        XCTAssertTrue(Fmt.signed(2).hasPrefix("+"))
    }

    func testGreeting() {
        XCTAssertEqual(TodayGreeting.greeting(hour: 4), L10n.tr("Dobré ráno"))
        XCTAssertEqual(TodayGreeting.greeting(hour: 12), L10n.tr("Dobré odpoledne"))
        XCTAssertEqual(TodayGreeting.greeting(hour: 18), L10n.tr("Dobrý večer"))
        XCTAssertEqual(TodayGreeting.greeting(hour: 1), L10n.tr("Dobrý večer"))
        XCTAssertEqual(TodayGreeting.firstName("Jan Novak"), "Jan")
        XCTAssertNil(TodayGreeting.firstName("jan@example.com"))
        XCTAssertNil(TodayGreeting.firstName(" "))
    }

    func testRecoveryHoursOnToday() throws {
        let time = try XCTUnwrap(DemoData.today.recoveryTime)
        let ready = try XCTUnwrap(time.ready)
        XCTAssertEqual(time.short(zone: "green", now: ready.addingTimeInterval(-7.5 * 3600))?.value, "≈8\u{00A0}h")
        // Nothing to wait for: Readiness stands alone.
        XCTAssertNil(time.short(zone: "green", now: ready))
        // A yellow or red morning never says it is ready, whatever the hours.
        XCTAssertEqual(time.short(zone: "red", now: ready)?.value, L10n.tr("Ještě ne"))
        XCTAssertEqual(time.short(zone: "yellow", now: ready.addingTimeInterval(-3600))?.note, L10n.tr("do tvrdého tréninku, při zelené"))
    }
}
