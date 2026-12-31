import Foundation
import SwiftUI
import WatchConnectivity
import WatchKit

/// The coach on the watch: the question goes to the iPhone, which asks the
/// server in the app's chat (WatchShared/WatchCoach.swift); what it is doing
/// and the answer come back as messages. Without the iPhone in reach, the
/// watch asks the server on its own internet (WatchAPI).
@MainActor
final class CoachStore: ObservableObject {
    static let shared = CoachStore()
    private static let chatKey = "coachChat"

    struct Turn: Identifiable, Equatable {
        let id: String
        let question: String
        /// Where it was asked ("today", "gym"), for Try again.
        var view = "today"
        var answer: String?
        var failed = false
        var proposal = false
        /// The seconds the answer took: "Odpověď za 8 s".
        var seconds: Int?
    }

    @Published private(set) var turns: [Turn] = []
    @Published private(set) var progress: String?
    @Published private(set) var waiting = false
    /// When the question went: the seconds while waiting.
    @Published private(set) var askedAt: Date?

    /// The chat the watch continues, for the rest of the day.
    private var chatId: Int? {
        get {
            let saved = UserDefaults.standard.dictionary(forKey: Self.chatKey)
            guard saved?["date"] as? String == WatchStore.localDate(Date()) else { return nil }
            return saved?["id"] as? Int
        }
        set {
            if let newValue {
                UserDefaults.standard.set(["id": newValue, "date": WatchStore.localDate(Date())], forKey: Self.chatKey)
            }
        }
    }

    /// The sample day's answer, for the screenshots (WatchDemo -answer).
    func showSample() {
        turns = [Turn(id: "sample", question: W.tr("Mám přidat váhu?", "Should I add weight?"), view: "gym",
                      answer: W.tr("Příští sérii nech na 65 kg. Dal jsi všech 8 opakování a 2 ti zbývala.",
                                   "Keep 65 kg for the next set. You got all 8 reps with 2 more in reserve."))]
    }

    func ask(_ text: String, view: String = "today") {
        let question = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !question.isEmpty, !waiting else { return }
        let id = UUID().uuidString
        turns.append(Turn(id: id, question: question, view: view))
        waiting = true
        progress = nil
        askedAt = Date()
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isReachable,
              let data = WatchCoach.Ask(id: id, text: question, chatId: chatId, view: view).encoded() else {
            askServer(id, question, view: view)
            return
        }
        WCSession.default.sendMessage([WatchCoach.askKey: data], replyHandler: { _ in }, errorHandler: { _ in
            Task { @MainActor in CoachStore.shared.askServer(id, question, view: view) }
        })
        // The iPhone took the question but no answer came (it went out of
        // reach, or the app was stopped): not "thinking" for ever (watch review 2026-11-25).
        Task {
            try? await Task.sleep(for: .seconds(Self.answerWait))
            guard waiting, let turn = turns.last, turn.id == id, turn.answer == nil else { return }
            fail(id, W.tr("Kouč neodpověděl včas.", "The coach didn't answer in time."))
        }
    }

    /// The longest an answer through the iPhone may take before Try again.
    static let answerWait = 150

    /// Without the iPhone: the watch asks the server itself (WatchAPI).
    private func askServer(_ id: String, _ question: String, view: String) {
        guard WatchAPI.signedIn else {
            fail(id, W.tr("Hodinky nejsou přihlášené. Otevři jednou Aurin v iPhonu.", "The watch isn't signed in. Open Aurin on your iPhone once."))
            return
        }
        progress = W.tr("Ptám se kouče přes internet hodinek…", "Asking the coach over the watch's internet…")
        Task {
            do {
                var chat = chatId
                if chat == nil { chat = await WatchAPI.recentChat() }
                let result = try await WatchAPI.askCoach(question, chatId: chat, view: view)
                guard let data = WatchCoach.Answer(id: id, text: result.text, chatId: result.chatId ?? chat,
                                                   failed: false, proposal: result.proposal).encoded() else { return }
                received(answer: data)
            } catch let failure as WatchAPI.Failure {
                fail(id, failure.text)
            } catch {
                fail(id, W.tr("Kouč teď neodpověděl.", "The coach didn't answer just now."))
            }
        }
    }

    func received(progress text: String) {
        guard waiting else { return }
        progress = text
    }

    func received(answer data: Data) {
        guard let answer = WatchCoach.Answer.decode(data), let index = turns.firstIndex(where: { $0.id == answer.id }) else { return }
        turns[index].answer = answer.text
        turns[index].failed = answer.failed
        turns[index].proposal = answer.proposal
        if let askedAt { turns[index].seconds = max(1, Int(Date().timeIntervalSince(askedAt).rounded())) }
        if let chat = answer.chatId { chatId = chat }
        waiting = false
        progress = nil
        arrived(answer.text, failed: answer.failed)
    }

    /// Watch audit G3: the answer taps the wrist and VoiceOver reads it, as
    /// the watch is often down while the coach thinks.
    private func arrived(_ text: String, failed: Bool) {
        WKInterfaceDevice.current().play(failed ? .failure : .notification)
        AccessibilityNotification.Announcement(text).post()
    }

    /// Try again under an answer that didn't come: the same question, asked anew.
    func retry(_ id: String) {
        guard !waiting, let index = turns.firstIndex(where: { $0.id == id && $0.failed }) else { return }
        let turn = turns.remove(at: index)
        ask(turn.question, view: turn.view)
    }

    private func fail(_ id: String, _ text: String) {
        if let index = turns.firstIndex(where: { $0.id == id }) {
            turns[index].answer = text
            turns[index].failed = true
        }
        waiting = false
        progress = nil
        arrived(text, failed: true)
    }

    /// The iPhone signed out: nothing of the chat stays on the watch.
    func clear() {
        turns = []
        waiting = false
        progress = nil
    }
}
