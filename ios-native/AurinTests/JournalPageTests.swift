import SwiftUI
import XCTest
@testable import Aurin

/// Journal (approved screens `journal` and `journal-widget`): what is asked and
/// what the data fill in. The pictures (journal-*) stand next to the approved ones.
@MainActor
final class JournalPageTests: XCTestCase {
    override func setUp() async throws { L10n.setLanguage("en") }

    override func tearDown() async throws {
        L10n.setLanguage("cs")
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
    }

    private func item(_ key: String, _ name: String, _ type: String = "yesno", icon: String = "circle", auto: Bool = false, answer: Int? = nil,
                      time: String? = nil, short: String? = nil, own: Bool = false) -> JournalItem {
        JournalItem(key: key, name: name, category: "recovery", type: type, icon: icon, auto: auto, answered: answer != nil, answer: answer, time: time, short: short,
                    fromData: auto && answer != nil && !own)
    }

    /// The approved Wednesday: three questions left, six rows from the data.
    private func day(_ date: String = "2026-10-07", today: String = "2026-10-08", answered: Bool = false) -> JournalDay {
        var sauna = item("sauna", "Sauna", answer: 1)
        sauna.follow = [JournalFollow(key: "minutes", label: "Minutes", kind: "stepper", unit: "min", low: 5, high: 90, step: 5, initial: 15),
                        JournalFollow(key: "temp", label: "Temperature", kind: "chips", unit: "°C", options: [70, 80, 90], initial: 80)]
        let items = [
            item("morning_light", "Morning light", auto: true, answer: 1, time: "07:35"),
            item("coffee_cups", "Coffee", "amount", auto: true, answer: 1, time: "14:30", short: "2 cups"),
            item("late_caffeine", "Caffeine after 2 pm", auto: true, answer: 1, time: "14:30"),
            item("nap", "Nap", answer: answered ? 0 : nil),
            item("evening_training", "Evening training", "time", auto: true, answer: 0),
            item("late_meal", "Late meal", "time", auto: true, answer: 1, time: "20:45"),
            item("alcohol", "Alcohol", "amount", auto: true, answer: answered ? 0 : nil),
            sauna,
            item("stretching", "Stretching", answer: answered ? 1 : nil),
            item("phone_in_bed", "Phone in bed", answer: 0),
            item("regular_bedtime", "Same bedtime as usual", auto: true, answer: 1, time: "23:33"),
            item("magnesium", "Magnesium", "amount", icon: "capsule.portrait", answer: 1, short: "300 mg")
        ]
        let states = ["done", "done", "partial", "empty", "future", "future", "future"]
        return JournalDay(date: date, today: today, week: states.enumerated().map { JournalWeekDay(date: ISODay.shift("2026-10-05", $0), state: $1) },
                          answered: items.filter(\.isAnswered).count, total: items.count, sections: [JournalSection(key: "day", title: "Day", items: items)])
    }

    func testYesterdayAsksWhatTheDataLeftOpen() {
        let lists = JournalLists(day())
        XCTAssertEqual(lists.own.map(\.key), ["nap", "alcohol", "sauna", "stretching", "phone_in_bed", "magnesium"])
        XCTAssertEqual(lists.data.map(\.key), ["morning_light", "coffee_cups", "late_caffeine", "evening_training", "late_meal", "regular_bedtime"])
        XCTAssertEqual(lists.left, 3)
        XCTAssertEqual(lists.question(day()), "How was yesterday?")
        XCTAssertEqual(lists.question(day("2026-10-06")), "How was Tuesday?")
        let done = JournalLists(day(answered: true))
        XCTAssertEqual(done.question(day(answered: true)), "Yesterday is done")
        XCTAssertEqual(done.question(day("2026-10-06", answered: true)), "Tuesday is done")
    }

    /// An answered question stays among the questions on this visit.
    func testAnAnsweredRowStaysInItsPlace() {
        XCTAssertTrue(JournalLists(day(answered: true)).data.contains { $0.key == "alcohol" })
        XCTAssertTrue(JournalLists(day(answered: true), asked: JournalLists.asks(day())).own.contains { $0.key == "alcohol" })
    }

    /// Today's data still arrive: they are not counted as questions.
    func testTodayWaitsForItsData() {
        let today = day("2026-10-08")
        let lists = JournalLists(today)
        XCTAssertTrue(lists.data.contains { $0.key == "alcohol" })
        XCTAssertEqual(lists.left, 2)
        XCTAssertEqual(lists.question(today), "How is today going?")
    }

    func testTheWordsUnderAName() {
        XCTAssertEqual(JournalLists.dataValue(item("c", "Coffee", "amount", auto: true, answer: 1, time: "14:30", short: "2 cups")), "2 cups, " + ClockText.format("14:30"))
        XCTAssertEqual(JournalLists.dataValue(item("t", "Training", auto: true, answer: 0)), "No")
        XCTAssertEqual(JournalLists.dataValue(item("t", "Training", auto: true, answer: 1, own: true)), "Yes, changed by you")
        XCTAssertNil(JournalLists.value(item("n", "Nap", answer: 1)))
    }

    /// Every picture named in the map is in the app.
    func testThePicturesAreThere() {
        for name in ["morning-light", "nap", "training", "late-dinner", "sauna", "stretching", "phone-in-bed", "bedtime", "late-coffee", "coffee", "red-wine"] {
            XCTAssertNotNil(JournalPicture.image("journal-" + name), name)
        }
        for name in ["green-tea", "water", "milk"] { XCTAssertNotNil(JournalPicture.image("drink-" + name), name) }
    }

    func testPictures() throws {
        try OpenedPictures.render("journal-page") { page(day()) }
        try OpenedPictures.render("journal-page-today") { page(day("2026-10-08")) }
        try OpenedPictures.render("journal-page-ax5", typeSize: .accessibility5) { page(day()) }
        try OpenedPictures.render("journal-widget") { widgets }
        L10n.setLanguage("de")
        try OpenedPictures.render("journal-page-de") { page(day()) }
        try OpenedPictures.render("journal-widget-de") { widgets }
    }

    private var widgets: some View {
        VStack(spacing: 12) {
            JournalWidgetFace(open: 3, day: day(), fill: {})
            JournalWidgetFace(open: 0, day: day(answered: true), fill: {})
        }
        .padding(20)
        .background(Palette.background)
    }

    private func page(_ day: JournalDay) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            JournalTitle()
            JournalDayEditor(date: day.date, inSheet: false, day: day)
            JournalRows {}.padding(.top, 20)
        }
        .padding(20)
        .background(Palette.background)
        .environment(AppModel(demo: true))
    }
}
