import XCTest
@testable import Aurin

/// The coach's topics and the answers from data (CoachTopics.swift, src/coach-data-answers.js).
@MainActor final class CoachTopicsTests: XCTestCase {
    func testEveryTopicHasThreeQuestionsAndOnlyKnownIntents() {
        let intents: Set<String> = ["sleep_avg", "hrv_rhr", "training_week", "plan_compliance", "weight", "next_workout"]
        for topic in CoachTopic.allCases {
            for sport in ["ride", "run", "swim"] {
                let prompts = topic.prompts(sport: sport, weighs: true, planned: true)
                XCTAssertEqual(prompts.count, 3, topic.rawValue)
                for intent in prompts.compactMap(\.intent) { XCTAssertTrue(intents.contains(intent), intent) }
            }
        }
        // Your numbers is free: every question answered from data.
        XCTAssertTrue(CoachTopic.numbers.prompts(sport: "ride", weighs: false, planned: false).allSatisfy { $0.intent != nil })
        XCTAssertEqual(CoachTopic.numbers.prompts(sport: "ride", weighs: false, planned: false).last?.intent, "training_week")
        XCTAssertEqual(CoachTopic.plan.prompts(sport: "run", weighs: false, planned: false)[1].intent, "training_week")
        // Aurin Age and the gym are the coach's (AI).
        XCTAssertTrue(CoachTopic.age.prompts(sport: "ride", weighs: true, planned: true).allSatisfy { $0.intent == nil })
    }

    /// "Your numbers" asks only what the data can answer; a newcomer gets no such topic (audit K17).
    func testNumbersTopicNeedsData() {
        func intents(sleeps: Bool, hrv: Bool, weighs: Bool, trained: Bool) -> [String?] {
            CoachTopic.numbers.prompts(sport: "ride", weighs: weighs, planned: false, sleeps: sleeps, hrv: hrv, trained: trained).map(\.intent)
        }
        XCTAssertEqual(intents(sleeps: false, hrv: false, weighs: false, trained: false), [])
        XCTAssertEqual(intents(sleeps: false, hrv: true, weighs: false, trained: true), ["hrv_rhr", "training_week"])
        XCTAssertEqual(intents(sleeps: true, hrv: true, weighs: true, trained: true), ["sleep_avg", "hrv_rhr", "weight"])
    }

    /// The week's messages used up: only the free questions from data stay.
    func testOnlyDataQuestionsAfterTheLimit() {
        func offered(_ topic: CoachTopic, usedUp: Bool) -> [CoachTopicPrompt] {
            CoachTopic.offered(topic.prompts(sport: "ride", weighs: true, planned: true), usedUp: usedUp)
        }
        XCTAssertEqual(offered(.numbers, usedUp: true).count, 3)
        XCTAssertEqual(offered(.plan, usedUp: true).map(\.intent), ["next_workout", "plan_compliance"])
        XCTAssertTrue(offered(.age, usedUp: true).isEmpty)
        XCTAssertTrue(offered(.gym, usedUp: true).isEmpty)
        for topic in CoachTopic.allCases { XCTAssertEqual(offered(topic, usedUp: false).count, 3) }
    }

    /// A question answered from data does not keep a conversation running after the limit.
    func testDataAnswerIsNoCoachTurn() throws {
        let chat = try JSONDecoder().decode(ChatDetail.self, from: Data(#"{"id":4,"title":"t","messages":[{"id":90,"role":"user","content":"a","createdAt":"2026-11-04 18:00:00"},{"id":91,"role":"assistant","content":"b","createdAt":"2026-11-04 18:00:09"},{"id":92,"role":"user","content":"c","createdAt":"2026-11-04 19:00:00"},{"id":93,"role":"assistant","content":"d","createdAt":"2026-11-04 19:00:00"}]}"#.utf8))
        XCTAssertEqual(CoachView.lastCoachTurn(chat.messages, dataAnswers: []), ChatsPanel.date("2026-11-04 19:00:00"))
        XCTAssertEqual(CoachView.lastCoachTurn(chat.messages, dataAnswers: [93]), ChatsPanel.date("2026-11-04 18:00:09"))
        XCTAssertNil(CoachView.lastCoachTurn(Array(chat.messages.suffix(2)), dataAnswers: [93]))
    }

    /// The renewal by the server's day and the bought messages apart (audit K3).
    func testAllowanceRenewalAndCounter() {
        L10n.setLanguage("en")
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        let now = Date(), today = AppModel.localDate(now)
        XCTAssertTrue(CoachAllowance.tomorrow(AppModel.shift(today, by: 1), now: now))
        XCTAssertFalse(CoachAllowance.tomorrow(AppModel.shift(today, by: 3), now: now))
        func counter(week: Int?, extra: Int?, left: Int) -> String {
            CoachAllowance(limit: 30, used: 0, left: left, weekLeft: week, extra: extra, resetsOn: nil, near: true).counter
        }
        XCTAssertEqual(counter(week: 3, extra: 0, left: 3), "3 coach messages left this week.")
        XCTAssertEqual(counter(week: 1, extra: 2, left: 3), "1 coach message left this week. Extra messages: 2.")
        XCTAssertEqual(counter(week: 0, extra: 2, left: 2), "Your coach messages for this week are used up. Extra messages: 2.")
        XCTAssertEqual(counter(week: nil, extra: nil, left: 4), "4 coach messages left this week.")
    }

    /// Data that did not load is said, with no card and nothing for the AI.
    func testDataAnswerFailure() throws {
        let failed = try JSONDecoder().decode(DataAnswer.self, from: Data(#"{"status":"failed","kind":"data","message":"Couldn't load your data right now. Try again."}"#.utf8))
        XCTAssertNil(failed.card)
        XCTAssertEqual(failed.failure, "Couldn't load your data right now. Try again.")
        let ok = try JSONDecoder().decode(DataAnswer.self, from: Data(#"{"status":"ok","question":"Q"}"#.utf8))
        XCTAssertNil(ok.failure)
    }

    func testDataAnswerDecodesAndOpensOnlyAMatchingScreen() throws {
        let json = #"{"status":"ok","kind":"data","question":"Q","chatId":5,"messageId":9,"card":{"intent":"hrv_rhr","value":"48 ms","sentence":"S","source":"From Apple Health, as of today","open":{"metric":"hrv","period":"30d"},"why":"W"}}"#
        let answer = try JSONDecoder().decode(DataAnswer.self, from: Data(json.utf8))
        XCTAssertEqual(answer.chatId, 5)
        XCTAssertEqual(answer.card?.value, "48 ms")
        XCTAssertEqual(CoachDataCard.route(answer.card!)?.0, .metric(.hrv))
        let sixMonths = DataAnswer.Card(intent: "hrv_rhr", value: "48 ms", sentence: "S", source: nil, open: .init(metric: "hrv", period: "6m"), why: nil)
        XCTAssertNil(CoachDataCard.route(sixMonths))
        let sleep = DataAnswer.Card(intent: "sleep_avg", value: "7 h", sentence: "S", source: nil, open: .init(route: "sleep"), why: nil)
        XCTAssertEqual(CoachDataCard.route(sleep)?.0, .sleep)
        let none = DataAnswer.Card(intent: "next_workout", empty: true, value: nil, sentence: "S", source: nil, open: nil, why: nil)
        XCTAssertNil(CoachDataCard.route(none))
    }
}
