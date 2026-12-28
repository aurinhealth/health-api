import Foundation
import os

enum APIError: LocalizedError, Equatable {
    case unauthorized
    case message(String)
    /// A plan can't be prepared as asked (400 of the plan's preview): too close to the race, too far.
    case planRefused(String)
    /// AI features need the user's AI consent first (403 ai_consent_required).
    case aiConsentRequired(String)
    /// The server no longer serves this version of the app (426, src/app-version.js).
    case updateRequired(String)
    /// The AI feature needs the AI subscription (402 subscription_required).
    case subscriptionRequired(String)
    /// This week's messages to the coach are used up (429 coach_allowance_used).
    case coachAllowanceUsed(String, CoachAllowance?)
    /// The passkey used to sign in belongs to no account (401 unknownCredential, src/passkeys.js).
    case unknownPasskey(String)
    /// The account has no invite to Aurin (not_invited, src/apple-login.js, src/google-login.js).
    case notInvited(String)
    /// A sensitive change needs "Confirm it's you" first (403 step_up_required, src/step-up.js).
    case stepUpRequired(String, StepUpInfo)
    /// The coach's answer stream ended without "done" or "error" (the server
    /// always sends one): the connection was cut, the server goes on.
    case interrupted
    /// The account has not connected Apple Health (409 apple_health_not_connected, src/apple-health.js).
    case appleHealthNotConnected(String)

    var errorDescription: String? {
        switch self {
        case .unauthorized: return L10n.tr("Přihlášení vypršelo. Přihlas se znovu.")
        case .message(let text), .planRefused(let text): return text
        case .aiConsentRequired(let text): return text
        case .updateRequired(let text): return text
        case .subscriptionRequired(let text): return text
        case .coachAllowanceUsed(let text, _): return text
        case .unknownPasskey(let text): return text
        case .notInvited(let text): return text
        case .stepUpRequired(let text, _): return text
        case .appleHealthNotConnected(let text): return text
        case .interrupted: return L10n.tr("Spojení se přerušilo a odpověď se nedokončila.")
        }
    }
}

/// The Aurin server (the Cloudflare Worker in src/). The session is the
/// pfd_session cookie, which URLSession keeps in the shared cookie storage for
/// this run of the app and SessionKeychain keeps in the Keychain.
final class APIClient: @unchecked Sendable {
    static let sessionCookie = "pfd_session"
    /// The version of the server's API this app reads, sent as X-Aurin-Api.
    /// Raise it together with MIN_APP_API in src/app-version.js when a server
    /// change breaks what installed apps expect; older apps then ask for an update.
    /// 2: the coach's gym_add and gym_remove cards (src/coach-actions.js).
    /// 3: the redesign's coach cards, "Plan around your knee?" (plan_around).
    /// 4: the coach's card adding an own practice or match to a day (other_event).
    /// 5: the coach's food and drink cards (food_delete, food_move, food_portion, fluid_add).
    /// 6: the coach's Zapsat trénink card (activity_log); the app writes it to Apple Health and takes it back on Vrátit.
    /// 7: the coach's Ranní odpověď and Pocit z tréninku cards (feeling, effort).
    /// 8: the coach's Odebrat z týdenního plánu and Zase navrhovat cards (week_sport_remove, sport_on).
    /// 9: the coach's Zapsat váhu and Zapsat do deníku cards (weight, journal).
    /// 10: the coach's Zítra vstávání and Změnit typ aktivity cards (sleep_wake, activity_type).
    /// 11: the coach's Ukončit plán, Posunout závod, Přidat do vybavení, Vypnout oznámení and Venku/Uvnitř cards.
    /// 13: the coach's Zapsat prášek and Zrušit záznam prášku cards (pill_log, pill_clear).
    /// 14: the exercise names of 1.1.2; older apps still get the old ones (src/exercise-names-for-app.js).
    static let apiLevel = 14

    /// An AI feature answered 402: AppModel shows the Aurin Pro offer.
    var onSubscriptionRequired: (@Sendable () -> Void)?

    /// Called on the first 426: AppModel swaps the screens for the update notice.
    var onUpdateRequired: (@Sendable () -> Void)?

    /// 403 health_paused (src/health-pause.js): health data was paused, also on
    /// another device; AppModel shows the paused screen and stops Apple Health.
    var onHealthPaused: (@Sendable () -> Void)?

    /// 403 health_consent_required (src/health-pause.js consentRefusal): the account
    /// has not given the consent to health data; AppModel asks for it again.
    var onHealthConsentRequired: (@Sendable () -> Void)?

    /// A client made without an address follows Nastavení → Testování → Server,
    /// also when it is switched while the client lives (AppDelegate's, Apple Health's).
    private let fixedBaseURL: URL?
    var baseURL: URL { fixedBaseURL ?? Self.server }
    private let session: URLSession
    private let decoder = JSONDecoder()

    /// The server's address (ServerChoice.swift).
    static var server: URL { ServerChoice.current.url }

    /// protocols: a stand-in server for the tests (URLProtocol), asked first.
    init(baseURL: URL? = nil, protocols: [AnyClass] = []) {
        self.fixedBaseURL = baseURL
        let config = URLSessionConfiguration.default
        if !protocols.isEmpty { config.protocolClasses = protocols + (config.protocolClasses ?? []) }
        config.httpCookieStorage = .shared
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.timeoutIntervalForRequest = 30
        session = URLSession(configuration: config)
        SessionKeychain.start()
    }

    /// The cookie in storage is a copy without an expiry date; the Keychain knows when it runs out.
    var hasSession: Bool {
        let expires = baseURL.host().flatMap(SessionKeychain.expires) ?? .distantFuture
        return expires > Date() && (HTTPCookieStorage.shared.cookies(for: baseURL) ?? []).contains {
            $0.name == Self.sessionCookie && ($0.expiresDate ?? .distantFuture) > Date()
        }
    }

    func today(date: String? = nil) async throws -> TodaySnapshot {
        var path = "/app/api/today"
        if let date { path += "?date=" + date }
        return try await get(path, cacheKey: date == nil ? "today" : nil)
    }

    /// Today with the answer as it came, for the writes waiting for signal (OutboxPatch).
    func todayData(date: String? = nil) async throws -> (TodaySnapshot, Data) {
        var path = "/app/api/today"
        if let date { path += "?date=" + date }
        return try await getWithData(path, cacheKey: SnapshotCache.dayKey("today", date))
    }

    func training() async throws -> TrainingSnapshot {
        try await get("/app/api/training", cacheKey: "training")
    }

    // MARK: - Coach

    /// "Odpovědět" on a coach push: the request CoachReplyUpload sends in the
    /// background (POST /app/api/assistant/push-reply, the session cookie and
    /// the app's language and zone like every request).
    func pushReplyRequest() throws -> URLRequest {
        var request = makeRequest("/app/api/assistant/push-reply", method: "POST")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 200
        // A background session may leave the shared cookies out: the session goes along by hand.
        for (name, value) in HTTPCookie.requestHeaderFields(with: HTTPCookieStorage.shared.cookies(for: baseURL) ?? []) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        return request
    }

    /// Asks the coach; yields the answer as it grows and the final result.
    /// `appContext` replaces the screen and day when the coach is asked about a
    /// detail (CoachSubject.appContext). `ghost`: a temporary chat the coach
    /// doesn't remember (src/assistant-chats.js). `reply`: the coach message whose
    /// question chip `message` is (src/coach-questions.js), a free answer.
    func askCoach(_ message: String, chatId: Int?, view: String, date: String? = nil, image: String? = nil, appContext: JSONObject? = nil, ghost: Bool = false, reply: Int? = nil) -> AsyncThrowingStream<AssistantEvent, Error> {
        AsyncThrowingStream { continuation in
            let stopped = TemporaryChatStop()
            let task = Task {
                do {
                    var request = makeRequest("/app/api/assistant", method: "POST")
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.setValue("application/x-ndjson, application/json", forHTTPHeaderField: "Accept")
                    request.timeoutInterval = 180
                    var body: JSONObject = ["message": .string(message), "stream": .bool(true), "mode": .string("auto"),
                                            "appContext": .object(appContext ?? ["view": .string(view), "date": .string(date ?? Self.localToday())])]
                    if let chatId { body["chatId"] = .number(Double(chatId)) }
                    if let image { body["image"] = .string(image) }
                    if ghost { body["ghost"] = .bool(true) }
                    if let reply { body["reply"] = .object(["messageId": .number(Double(reply)), "chip": .string(message)]) }
                    request.httpBody = try JSONEncoder().encode(body)
                    let (bytes, response) = try await session.bytes(for: request)
                    let http = response as? HTTPURLResponse
                    let streaming = (http?.value(forHTTPHeaderField: "Content-Type") ?? "").contains("ndjson")
                    if !streaming {
                        // Gate failures and the short answers come as plain JSON.
                        var data = Data()
                        for try await byte in bytes { data.append(byte) }
                        try check(response, data)
                        let result = try decoder.decode(AssistantResult.self, from: data)
                        // A food sentence names its chat only here: stopped before it, the temporary chat goes now.
                        if ghost, chatId == nil, let id = result.chatId, stopped.named() { try? await deleteChat(id: id); return }
                        FirstDays.mark(FirstDays.coachKey)
                        continuation.yield(.done(result))
                        continuation.finish()
                        return
                    }
                    var finished = false
                    for try await line in bytes.lines {
                        guard let data = line.data(using: .utf8),
                              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
                        switch object["type"] as? String {
                        case "progress": continuation.yield(.progress(object["message"] as? String ?? ""))
                        case "answer": continuation.yield(.answer(object["answer"] as? String ?? ""))
                        case "chat":
                            if let id = object["chatId"] as? Int {
                                // Stopped before the server named it: nobody will leave this temporary chat, so it goes now.
                                if ghost, stopped.named() { try? await deleteChat(id: id); return }
                                continuation.yield(.chat(id))
                            }
                        case "step":
                            if let step = object["step"], let data = try? JSONSerialization.data(withJSONObject: step),
                               let decoded = try? decoder.decode(CoachStep.self, from: data) { continuation.yield(.step(decoded)) }
                        case "error": throw APIError.message(object["message"] as? String ?? L10n.tr("Kouč teď neodpověděl."))
                        case "done":
                            let data = try JSONSerialization.data(withJSONObject: object["result"] ?? [:])
                            let result = try decoder.decode(AssistantResult.self, from: data)
                            if ghost, chatId == nil, let id = result.chatId, stopped.named() { try? await deleteChat(id: id); return }
                            FirstDays.mark(FirstDays.coachKey)
                            continuation.yield(.done(result))
                            finished = true
                        default: break
                        }
                    }
                    // A cut answer must not look finished.
                    guard finished else { throw APIError.interrupted }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: Self.readable(error))
                }
            }
            continuation.onTermination = { _ in
                // A new temporary chat without its id yet: listen on until the id comes and it can be deleted.
                // The phone may be locked right after Stop, so the wait has its own time in the background.
                if ghost, chatId == nil, stopped.waits() {
                    Task { @MainActor in
                        let background = FinishInBackground("Temporary chat")
                        await task.value
                        background.end()
                    }
                    return
                }
                task.cancel()
            }
        }
    }

    /// The server's line ("Návrh potvrzen.", "Smazáno") and, for a change of a
    /// done activity, the token "Vrátit" sends back.
    /// `sports`: on "Plan around your knee?", the sports that rest (the card's ticked chips).
    func decideCoachAction(draftId: Int, confirm: Bool, sports: [String]? = nil) async throws -> (message: String?, undo: String?, logged: CoachLoggedWorkout?) {
        struct Response: Decodable { let message: String?; let undo: String?; let result: CoachLoggedWorkout? }
        var body: JSONObject = ["draftId": .number(Double(draftId)), "decision": .string(confirm ? "confirm" : "reject")]
        if let sports { body["sports"] = .array(sports.map { .string($0) }) }
        let r: Response = try await send("/app/api/assistant/action", method: "POST", body: body)
        return (r.message, r.undo, r.result?.activityKey == nil ? nil : r.result)
    }

    /// Kratší, Delší, Lehčí, Těžší, Jiný den ("day" with `date`) or "undo" on a
    /// coach's workout card: the card as changed, and what the coach remembered.
    func adjustCoachAction(draftId: Int, chip: String, date: String? = nil) async throws -> (action: CoachAction, memory: AssistantResult.MemoryChanges?) {
        struct Response: Decodable { let action: CoachAction; let memoryChanges: AssistantResult.MemoryChanges? }
        var body: JSONObject = ["draftId": .number(Double(draftId)), "decision": .string("adjust"), "chip": .string(chip)]
        if let date { body["date"] = .string(date) }
        let r: Response = try await send("/app/api/assistant/action", method: "POST", body: body)
        return (r.action, r.memoryChanges)
    }

    /// "Show proposal" after Not now: the workout is a proposal again, with Confirm.
    func reopenCoachAction(draftId: Int) async throws {
        struct Response: Decodable { let reopened: Bool?; let message: String? }
        let r: Response = try await send("/app/api/assistant/action", method: "POST", body: ["draftId": JSONValue.number(Double(draftId)), "decision": .string("reopen")])
        // An older server knows only Confirm and Not now: it answers without opening anything.
        guard r.reopened == true else { throw APIError.message(r.message ?? L10n.tr("Návrh už neplatí.")) }
    }

    /// "Vrátit" under a confirmed change: the Apple Health key of a workout the
    /// coach logged, whose copy goes too, and whether the proposal is open again.
    @discardableResult
    func undoActivityChange(token: String) async throws -> (activityKey: String?, reopened: Bool) {
        struct Response: Decodable { let activityKey: String?; let reopened: Bool? }
        let r: Response = try await send("/app/api/activity/undo", method: "POST", body: ["token": JSONValue.string(token)])
        return (r.activityKey, r.reopened == true)
    }

    func chats() async throws -> [ChatSummary] {
        struct Response: Decodable { let chats: [ChatSummary]? }
        let gen = CoachChatCache.generation
        let (r, data): (Response, Data) = try await getWithData("/app/api/assistant/chats")
        let list = r.chats ?? []
        CoachChatCache.saveList(data, chats: list, generation: gen)
        return list
    }

    /// A word in the athlete's own chats; POST keeps it out of the request logs.
    func searchChats(_ query: String) async throws -> [ChatSearchResult] {
        struct Body: Encodable { let q: String }
        struct Response: Decodable { let results: [ChatSearchResult]? }
        let r: Response = try await send("/app/api/assistant/chats/search", method: "POST", body: Body(q: query))
        return r.results ?? []
    }

    func chat(id: Int) async throws -> ChatDetail {
        struct Response: Decodable { let chat: ChatDetail }
        let gen = CoachChatCache.generation
        let (r, data): (Response, Data) = try await getWithData("/app/api/assistant/chats/\(id)")
        if r.chat.ghost != true { CoachChatCache.saveChat(data, id: id, chat: r.chat, generation: gen) }
        return r.chat
    }

    /// The thumb under a coach answer ("up", "down" or nil to take it back) and,
    /// with down, a reason from AnswerFeedbackReason. Only these are stored.
    func rateAnswer(messageId: Int, rating: String?, reason: String? = nil) async throws {
        var body: JSONObject = ["messageId": .number(Double(messageId)), "rating": rating.map { .string($0) } ?? .null]
        if let reason { body["reason"] = .string(reason) }
        let _: JSONValue = try await send("/app/api/assistant/feedback", method: "POST", body: body)
    }

    /// A topic question answered from the athlete's own data, no AI, not counted
    /// (src/coach-data-answers.js); only its intent goes, never text.
    func dataAnswer(intent: String, range: String?, chatId: Int?, ghost: Bool) async throws -> DataAnswer {
        var body: JSONObject = ["intent": .string(intent), "ghost": .bool(ghost)]
        if let range { body["range"] = .string(range) }
        if let chatId { body["chatId"] = .number(Double(chatId)) }
        let answer: DataAnswer = try await send("/app/api/assistant/data-answer", method: "POST", body: body)
        if answer.card != nil { FirstDays.mark(FirstDays.coachKey) }
        return answer
    }

    func deleteChat(id: Int) async throws {
        CoachChatCache.removeChat(id: id)
        let _: JSONValue = try await send("/app/api/assistant/chats/\(id)", method: "DELETE", body: JSONObject())
    }

    /// Every chat of the account (DELETE /app/api/assistant/chats); the phone's copy goes after.
    func deleteAllChats() async throws {
        let _: JSONValue = try await send("/app/api/assistant/chats", method: "DELETE", body: JSONObject())
        CoachChatCache.clear()
    }

    func coaches(date: String) async throws -> CoachesSnapshot {
        try await get("/app/api/coaches?date=" + date)
    }

    /// Whether the AI features are allowed (GET /app/api/me → consent).
    func aiAllowed() async throws -> Bool {
        struct Consent: Decodable { let aiAllowed: Bool? }
        struct Me: Decodable { let consent: Consent? }
        let me: Me = try await get("/app/api/me")
        return me.consent?.aiAllowed ?? false
    }

    /// The signed-in account's name, e-mail and id (GET /app/api/me → user).
    /// The id stays when the e-mail is changed in Settings → Účet.
    func account() async throws -> (name: String?, email: String?, id: Int?) {
        struct User: Decodable { let name: String?; let email: String?; let id: Int? }
        struct Me: Decodable { let user: User? }
        let me: Me = try await get("/app/api/me")
        return (me.user?.name?.nilIfBlank, me.user?.email?.nilIfBlank, me.user?.id)
    }

    /// An internal tester, who may switch the server (GET /app/api/me →
    /// internalTester), and the app's owner, who approves food corrections.
    func roles() async throws -> (internalTester: Bool, owner: Bool) {
        struct User: Decodable { let isOwner: Bool? }
        struct Me: Decodable { let internalTester: Bool?; let user: User? }
        let me: Me = try await get("/app/api/me")
        return (me.internalTester ?? false, me.user?.isOwner ?? false)
    }

    /// E-mails about new Aurin features (src/consent.js productEmails): true or
    /// false as chosen, nil when the account was never asked.
    func productEmails() async throws -> Bool? {
        struct Consent: Decodable { let productEmails: Bool? }
        struct Me: Decodable { let consent: Consent? }
        let me: Me = try await get("/app/api/me")
        return me.consent?.productEmails
    }

    /// The same wrapped, so a failed read (nil from try?) differs from never asked (.some(nil)).
    func productEmailsChoice() async throws -> Bool?? { .some(try await productEmails()) }

    /// "Share usage data" (src/usage-stats.js): true while counted, false once
    /// turned off, .some(nil) while the app has not told this account yet.
    func usageSharing() async throws -> Bool?? {
        struct Consent: Decodable { let usage: Bool? }
        struct Me: Decodable { let consent: Consent? }
        let me: Me = try await get("/app/api/me")
        return .some(me.consent?.usage)
    }

    func setUsageSharing(_ on: Bool) async throws {
        let _: JSONValue = try await send("/app/api/consent", method: "POST", body: ["usage": JSONValue.bool(on)])
    }

    func setProductEmails(_ wanted: Bool) async throws {
        let _: JSONValue = try await send("/app/api/consent", method: "POST", body: ["productEmails": JSONValue.bool(wanted)])
    }

    func setAI(_ allowed: Bool) async throws {
        let _: JSONValue = try await send("/app/api/consent", method: "POST", body: ["ai": JSONValue.bool(allowed), "aiText": .string(AIConsentText.version)])
    }

    /// My form: whether this account has it (GET /app/api/me → myForm; a server
    /// from before it says internalTester) and the choice on sharing measurements
    /// (consent.formShare: nil when never asked).
    func formAccess() async throws -> (on: Bool, share: Bool?) {
        struct User: Decodable { let isOwner: Bool? }
        struct Consent: Decodable { let formShare: Bool? }
        struct Me: Decodable { let internalTester: Bool?; let myForm: Bool?; let user: User?; let consent: Consent? }
        let me: Me = try await get("/app/api/me")
        return ((me.myForm ?? me.internalTester ?? false) || (me.user?.isOwner ?? false), me.consent?.formShare)
    }

    /// false also deletes what was shared (src/consent.js).
    func setFormShare(_ on: Bool) async throws {
        let _: JSONValue = try await send("/app/api/consent", method: "POST", body: ["formShare": JSONValue.bool(on)])
    }

    /// One filmed set's measurements (FormShareBody), only after the tester said yes.
    func shareFormSet(_ body: JSONValue) async throws {
        let _: JSONValue = try await send("/app/api/gym/form/share", method: "POST", body: body)
    }

    /// All the account's data as an NDJSON file in the temporary folder, to
    /// share (one JSON object per line: a header, then a line per record).
    /// A long-used account runs to hundreds of megabytes, so the server
    /// streams it and the app downloads it straight to a file.
    func exportData() async throws -> URL {
        var request = makeRequest("/app/api/account/export")
        request.setValue("application/x-ndjson, application/json", forHTTPHeaderField: "Accept")
        request.timeoutInterval = 300
        let (downloaded, response) = try await session.download(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if !(200..<300).contains(status) {
            // Errors come as a short JSON message.
            let data = (try? Data(contentsOf: downloaded)) ?? Data()
            try? FileManager.default.removeItem(at: downloaded)
            try check(response, data)
            throw APIError.message(L10n.f("Server odpověděl chybou %@.", String(status)))
        }
        let url = FileManager.default.temporaryDirectory.appending(path: Self.exportPrefix + Self.localToday() + ".ndjson")
        try? FileManager.default.removeItem(at: url)
        try FileManager.default.moveItem(at: downloaded, to: url)
        // Readable only while the phone is unlocked; it goes when Soukromí a data closes (removeExports).
        try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
        return url
    }

    private static let exportPrefix = "aurin-data-"

    /// The exported account leaves the phone: when Soukromí a data closes, on
    /// signing out or deleting the account, and at launch (one left by an app that ended).
    static func removeExports() {
        let dir = FileManager.default.temporaryDirectory
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { return }
        for name in names where name.hasPrefix(exportPrefix) && name.hasSuffix(".ndjson") {
            try? FileManager.default.removeItem(at: dir.appending(path: name))
        }
    }

    /// Deletes the account and everything in it (after "Confirm it's you" in Soukromí a data, src/step-up.js).
    func deleteAccount() async throws {
        let _: JSONValue = try await send("/app/api/account/delete", method: "POST", body: ["confirm": JSONValue.string("SMAZAT")])
        signOut()
    }

    /// Turns on the AI features (the user's consent, as in the web settings).
    func allowAI() async throws {
        let _: JSONValue = try await send("/app/api/consent", method: "POST", body: ["ai": JSONValue.bool(true), "aiText": .string(AIConsentText.version)])
    }

    // MARK: - Workouts

    /// The day's sheet alone (lite): GymDay reads only the sheet, so the 500
    /// rows of history and the muscles the web page draws stay on the server.
    func gym(date: String) async throws -> GymDay {
        try await get("/app/api/gym?lite=1&date=" + date)
    }

    /// Saves the whole plan (the server keeps the sheet and the history of sets).
    func saveGym(_ day: GymDay, date: String) async throws {
        let _: JSONValue = try await send("/app/api/gym", method: "POST", body: Self.gymBody(day, date: date))
    }

    static func gymBody(_ day: GymDay, date: String) -> JSONObject {
        var body = day.saveBody
        body["date"] = .string(date)
        // The answer is not read: without lite the server reads 500 rows of
        // history after every set and sends them back for nothing.
        body["lite"] = .bool(true)
        // The place the sets were done at: their cable ratio is that gym's.
        if let place = GymCable.place { body["placeId"] = .string(place) }
        return body
    }

    /// Builds the day's gym plan (deterministic, not AI) and puts it in Intervals.icu.
    func generateGym(date: String, minutes: Int) async throws {
        let _: JSONValue = try await send("/app/api/gym/generate", method: "POST",
                                          body: ["date": JSONValue.string(date), "durationMinutes": .number(Double(minutes)), "userInitiated": .bool(true)])
    }

    func gymTechnique(exercise: String) async throws -> GymTechnique {
        struct Response: Decodable { let technique: GymTechnique }
        let r: Response = try await get("/app/api/gym/technique?exercise=" + Self.query(exercise))
        return r.technique
    }

    /// Replacements that fit the active place, without the exercises already in
    /// the plan (`inPlan`: a proposal not saved yet).
    func gymAlternatives(date: String, exercise: String, inPlan: [String] = []) async throws -> [GymAlternative] {
        struct Response: Decodable { let alternatives: [GymAlternative]? }
        var path = "/app/api/gym/alternatives?date=" + date + "&exercise=" + Self.query(exercise)
        if !inPlan.isEmpty, let data = try? JSONEncoder().encode(inPlan), let json = String(data: data, encoding: .utf8) {
            path += "&inPlan=" + Self.query(json)
        }
        let r: Response = try await get(path)
        return r.alternatives ?? []
    }

    /// The load of an exercise picked from the whole catalog in place of
    /// another (GET /app/api/gym/estimate): from the history, else the
    /// catalogue's start. Nil when there is none or the request fails.
    func gymEstimate(exercise: String) async -> Double? {
        struct Response: Decodable { let kg: Double? }
        let r: Response? = try? await get("/app/api/gym/estimate?exercise=" + Self.query(exercise))
        return r?.kg.flatMap { $0 > 0 ? $0 : nil }
    }

    /// Today's loads of exercises the athlete starts themselves (the watch's
    /// Repeat last, an exercise added in the live gym), worked out on the
    /// server, which knows the day: a red or ill morning, a paused status and
    /// a remembered pain (GET /app/api/gym/next; load ramp-back review C2).
    /// Nil offline or on an older server: the local suggestion stays.
    func gymNext(date: String, exercises: [String]) async -> GymNext? {
        guard !exercises.isEmpty else { return nil }
        let names = exercises.prefix(15).map { "&exercise=" + Self.query($0) }.joined()
        return try? await get("/app/api/gym/next?date=" + Self.query(date) + names)
    }

    func activityDetail(id: String) async throws -> ActivityDetail {
        try await get("/app/api/activity-detail?id=" + Self.query(id))
    }

    /// A workout from the watch (Apple Health, Google Health).
    func watchDetail(_ ref: WatchRef) async throws -> ActivityDetail {
        try await get("/app/api/activity-detail/watch?source=" + Self.query(ref.source) + "&id=" + Self.query(ref.id))
    }

    /// The day and time ask for the heat advice of today's session.
    func plannedWorkout(eventId: String, date: String? = nil, time: String? = nil) async throws -> PlannedWorkout {
        var path = "/app/api/workouts/planned?id=" + Self.query(eventId)
        if let date { path += "&date=" + Self.query(date) }
        if let time { path += "&time=" + Self.query(time) }
        return try await get(path)
    }

    /// "Minule vs dnes": the same workout done before (src/activity-compare.js).
    func activityComparison(id: String) async throws -> ActivityComparison? {
        let response: ActivityComparisonResponse = try await get("/app/api/activity-compare?id=" + Self.query(id))
        return response.comparison
    }

    func movePlanned(eventId: String, to date: String, overwrite: Bool = false) async throws {
        var body: JSONObject = ["eventId": JSONValue.string(eventId), "date": .string(date)]
        if overwrite { body["overwrite"] = .bool(true) }
        let _: JSONValue = try await send("/app/api/planned/move", method: "POST", body: body, repeatable: true)
    }

    /// Another day and the time of day: time "" leaves the day without one,
    /// "HH:MM" sets it, nil keeps it. The answer may carry a note about other changes.
    /// back: the undo of a missed session's move, to its past day.
    func reschedulePlanned(eventId: String, to date: String, time: String?, back: Bool = false, overwrite: Bool = false) async throws -> PlannedChange {
        var body: JSONObject = ["eventId": .string(eventId), "date": .string(date)]
        if back { body["back"] = .bool(true) }
        if overwrite { body["overwrite"] = .bool(true) }
        if let time { body["time"] = time.isEmpty ? JSONValue.null : JSONValue.string(time) }
        let change: PlannedChange = try await send("/app/api/planned/move", method: "POST", body: body, repeatable: true)
        return change
    }

    /// Today's missed workout: "Skip it" (skip true) and its undo (src/missed-workout.js).
    func decideMissed(key: String, skip: Bool) async throws {
        let _: JSONValue = try await send("/app/api/planned/missed", method: "POST", body: ["key": JSONValue.string(key), "skip": .bool(skip)], repeatable: true)
    }

    func deletePlanned(eventId: String) async throws {
        let _: JSONValue = try await send("/app/api/planned/delete", method: "POST", body: ["eventId": JSONValue.string(eventId)])
    }

    func setPlannedEnvironment(eventId: String, indoor: Bool) async throws {
        let _: JSONValue = try await send("/app/api/planned/environment", method: "POST",
                                          body: ["eventId": JSONValue.string(eventId), "environment": .string(indoor ? "indoor" : "outdoor")], repeatable: true)
    }

    /// How a session went (RPE 1–10 and a note) for the coach.
    func reflection(date: String, rpe: Int, notes: String) async throws {
        let _: JSONValue = try await send("/app/api/coach/reflections", method: "POST",
                                          body: ["date": JSONValue.string(date), "rpe": .number(Double(rpe)), "notes": .string(notes)])
    }

    /// A session typed in: sport ride, run or gym; done (past) or planned (future).
    /// A done one comes back with where it was sent (Aurin posílá).
    @discardableResult
    /// `type`: an Intervals.icu type picked under More (sport "other") or a kind of the sport itself.
    func manualWorkout(requestId: UUID, name: String, date: String, sport: String, type: String? = nil, minutes: Int, completed: Bool, rpe: Int?, notes: String,
                       start: Date? = nil, heart: WindowHeartRate? = nil, pairWith: String? = nil) async throws -> ManualWorkoutResult {
        var body: JSONObject = ["name": .string(name), "date": .string(date), "sport": .string(sport), "minutes": .number(Double(minutes)),
                                "completed": .bool(completed), "notes": .string(notes), "requestId": .string(requestId.uuidString)]
        if let type { body["type"] = .string(type) }
        if let rpe { body["rpe"] = .number(Double(rpe)) }
        if let start {
            // The window the heart rate was read for; the start's clock time in the phone's zone.
            let iso = ISO8601DateFormatter()
            body["start"] = .string(iso.string(from: start))
            body["end"] = .string(iso.string(from: start.addingTimeInterval(Double(minutes) * 60)))
            let clock = Calendar.current.dateComponents([.hour, .minute], from: start)
            body["time"] = .string(String(format: "%02d:%02d", clock.hour ?? 12, clock.minute ?? 0))
        }
        if let v = heart?.avgHr { body["avgHr"] = .number(Double(v)) }
        if let v = heart?.maxHr { body["maxHr"] = .number(Double(v)) }
        if let v = heart?.kcal { body["kcal"] = .number(Double(v)) }
        // The watch's record it is paired with: nothing is sent anywhere then.
        if let pairWith { body["pairWith"] = .string(pairWith) }
        return try await send("/app/api/workouts/manual", method: "POST", body: body)
    }

    /// Today's date in the phone's zone, usable off the main actor.
    static func localToday() -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date())
    }

    static func query(_ text: String) -> String {
        text.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed.subtracting(CharacterSet(charactersIn: "&=+?#"))) ?? text
    }

    // MARK: - Health

    func health(date: String? = nil) async throws -> HealthSnapshot {
        try await get("/app/api/health" + (date.map { "?date=" + $0 } ?? ""), cacheKey: SnapshotCache.dayKey("health", date))
    }

    func night(date: String) async throws -> NightDetail {
        try await get("/app/api/night?date=" + date)
    }

    func addWeight(kg: Double) async throws {
        let _: JSONValue = try await send("/app/api/weight", method: "POST", body: ["kg": JSONValue.number(kg)])
    }

    // MARK: - Food

    func food(date: String? = nil) async throws -> FoodSnapshot {
        try await get("/app/api/food-today" + (date.map { "?date=" + $0 } ?? ""), cacheKey: date == nil ? "food" : nil)
    }

    func foodData(date: String? = nil) async throws -> (FoodSnapshot, Data) {
        try await getWithData("/app/api/food-today" + (date.map { "?date=" + $0 } ?? ""), cacheKey: SnapshotCache.dayKey("food", date))
    }

    /// Živiny: the day (days 1) or the last 7 days up to date.
    func nutrients(date: String, days: Int) async throws -> NutrientsPage {
        try await get("/app/api/food/nutrients?date=\(date)&days=\(days)", cacheKey: Self.nutrientsKey(date: date, days: days))
    }

    /// The day at the end, so SnapshotCache.prune drops old days.
    static func nutrientsKey(date: String, days: Int) -> String { "nutrients\(days)-" + date }

    func nutrientDetail(key: String, date: String) async throws -> NutrientDetail {
        try await get("/app/api/food/nutrients?date=\(date)&key=\(key)")
    }

    /// Up to three nutrients shown on Jídlo (Pro).
    func saveNutrientFavorites(_ keys: [String]) async throws {
        let _: JSONValue = try await send("/app/api/food/nutrients/favorites", method: "POST", body: ["favorites": keys])
    }

    /// Personal foods, the shared catalog and recipes; with a barcode, that code.
    func searchFood(name: String, barcode: String? = nil) async throws -> [FoodProduct] {
        var body: JSONObject = ["name": .string(name), "market": .string(FoodRegion.market)]
        if let barcode { body["barcode"] = .string(barcode) }
        let response: FoodSearchResponse = try await send("/app/api/food/search", method: "POST", body: body)
        return response.candidates ?? response.product.map { [$0] } ?? []
    }

    /// Foods saved before: the newest first, or the most often logged.
    func personalFoods(frequent: Bool = false, limit: Int = 50) async throws -> [FoodProduct] {
        struct Response: Decodable { let products: [FoodProduct]? }
        let response: Response = try await get("/app/api/food/personal?limit=\(limit)" + (frequent ? "&sort=frequent" : ""))
        return response.products ?? []
    }

    func recipes() async throws -> [FoodRecipe] {
        struct Response: Decodable { let recipes: [FoodRecipe]? }
        let response: Response = try await get("/app/api/food/recipes")
        return response.recipes ?? []
    }

    /// A new recipe, or a saved one changed (id): the ingredients with their values for the amount used.
    func saveRecipe(id: String? = nil, name: String, servings: Double, ingredients: [JSONValue]) async throws {
        var body: JSONObject = ["name": .string(name), "servings": .number(servings), "ingredients": .array(ingredients)]
        if let id { body["id"] = .string(id) }
        let _: JSONValue = try await send("/app/api/food/recipes", method: "POST", body: body)
    }

    func deleteRecipe(id: String) async throws {
        let _: JSONValue = try await send("/app/api/food/recipes", method: "DELETE", body: ["id": JSONValue.string(id)])
    }

    /// AI lookup of a food by name or barcode (counts against the AI allowance).
    /// estimate: when the web has no such product, typical values marked as
    /// an AI estimate (source "ai-estimate").
    func lookupFood(name: String, barcode: String? = nil, estimate: Bool = true) async throws -> FoodProduct? {
        var body: JSONObject = ["name": .string(name), "estimate": .bool(estimate), "market": .string(FoodRegion.market)]
        if let barcode { body["barcode"] = .string(barcode) }
        let response: FoodLookupResponse = try await send("/app/api/food/ai-lookup", method: "POST", body: body)
        return response.status == "ok" ? response.product : nil
    }

    /// Reads a photo with AI: "label" (the nutrition table, per 100 g/ml) or
    /// "portion" (a plate of food or a portion, the whole portion).
    /// The product name and brand on the front of a package; nil when AI can't read them.
    func readPackageFront(_ jpeg: Data) async throws -> (name: String, brand: String?)? {
        struct Response: Decodable { let status: String?; let kind: String?; let name: String?; let brand: String? }
        let body: JSONObject = ["image": .string("data:image/jpeg;base64," + jpeg.base64EncodedString()), "mode": .string("front")]
        let r: Response = try await send("/app/api/food/photo", method: "POST", body: body, timeout: 120)
        guard r.status == "ok", let name = r.name?.trimmingCharacters(in: .whitespaces), !name.isEmpty else { return nil }
        return (name, r.brand?.trimmingCharacters(in: .whitespaces).nilIfBlank)
    }

    /// warning: the energy doesn't match the macros (src/food-photo.js
    /// nutritionConsistency), also part of note.
    func readFoodPhoto(_ jpeg: Data, mode: String) async throws -> (product: FoodProduct, note: String?, warning: String?, items: [PhotoItem]) {
        struct Values: Decodable { let calories_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, sugars_100g, salt_100g: Double? }
        struct Item: Decodable { let name: String; let grams: Double; let calories_100g, protein_100g, carbs_100g, fat_100g: Double? }
        struct Response: Decodable { let status: String?; let kind: String?; let name: String?; let basis: String?; let values: Values?; let servingSize: String?; let note: String?; let warning: String?; let message: String?; let items: [Item]? }
        let body: JSONObject = ["image": .string("data:image/jpeg;base64," + jpeg.base64EncodedString()), "mode": .string(mode)]
        let r: Response = try await send("/app/api/food/photo", method: "POST", body: body, timeout: 180)
        guard r.status == "ok", let v = r.values else { throw APIError.message(r.message ?? L10n.tr("Na fotce se hodnoty nepodařilo přečíst.")) }
        var product = FoodProduct(name: (r.name?.isEmpty == false ? r.name! : L10n.tr("Jídlo z fotky")), calories_100g: v.calories_100g, protein_100g: v.protein_100g,
                                  carbs_100g: v.carbs_100g, fat_100g: v.fat_100g,
                                  nutrition_basis: r.basis == "portion" ? "portion" : r.basis == "100ml" ? "ml" : "g",
                                  serving_size: r.servingSize.flatMap { $0.isEmpty ? nil : JSONValue.string($0) },
                                  // A photographed dish is AI's estimate ("AI odhad"); a label or a
                                  // screenshot of a portion is read, not estimated.
                                  source: r.kind == "meal_photo" ? "ai-estimate" : mode == "portion" ? "photo" : "package_label")
        product.fiber_100g = v.fiber_100g
        product.sugars_100g = v.sugars_100g
        product.salt_100g = v.salt_100g
        // A plate with several foods (src/food-photo.js mealItems): each one per 100 g, an AI estimate.
        let items = (r.items ?? []).map { i in
            PhotoItem(product: FoodProduct(name: i.name, calories_100g: i.calories_100g, protein_100g: i.protein_100g, carbs_100g: i.carbs_100g,
                                           fat_100g: i.fat_100g, source: "ai-estimate"), amount: i.grams)
        }
        return (product, [r.note, r.warning].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: " ").nilIfBlank, r.warning?.nilIfBlank, items)
    }

    func logFood(_ request: FoodLogRequest) async throws {
        let _: JSONValue = try await send("/app/api/food/log", method: "POST", body: request)
        FirstDays.mark(FirstDays.mealKey)
    }

    func deleteFoodEntry(id: Int) async throws {
        let _: JSONValue = try await send("/app/api/food/entry", method: "DELETE", body: ["id": JSONValue.number(Double(id))])
    }

    /// water, coffee, tea, juice, milk, sport or other.
    func addFluid(ml: Int, kind: String = "water", date: String? = nil) async throws {
        var body: JSONObject = ["ml": .number(Double(ml)), "kind": .string(kind)]
        if let date { body["date"] = .string(date) }
        let _: JSONValue = try await send("/app/api/fluids", method: "POST", body: body)
    }

    /// Pairs a planned session with the activity that fulfilled it; nil
    /// keeps the plan unpaired (src/manual-pairs.js).
    func pairActivity(plannedId: String, activityId: String?, date: String) async throws {
        let body: JSONObject = ["plannedId": .string(plannedId), "activityId": activityId.map { .string($0) } ?? .null, "date": .string(date)]
        let _: JSONValue = try await send("/app/api/training/pair", method: "POST", body: body)
    }

    /// Back to the automatic pairing of a plan (or gym:<date>).
    func resetPair(plannedId: String, date: String) async throws {
        let body: JSONObject = ["plannedId": .string(plannedId), "reset": .bool(true), "date": .string(date)]
        let _: JSONValue = try await send("/app/api/training/pair", method: "POST", body: body)
    }

    // MARK: - Settings

    func profile() async throws -> JSONObject {
        try await profileWithSuggestions().profile ?? [:]
    }

    func profileWithSuggestions() async throws -> ProfileResponse {
        try await get("/app/api/profile", cacheKey: "profile")
    }

    /// The server stores the whole profile, so this sends all of it.
    func saveProfile(_ profile: JSONObject) async throws {
        let _: JSONValue = try await send("/app/api/profile", method: "POST", body: profile)
        // The kept copy is from before the save.
        SnapshotCache.remove(key: "profile")
    }

    func trainingProfile() async throws -> TrainingProfileResponse {
        try await get("/app/api/training-profile", cacheKey: "training-profile")
    }

    func saveTrainingProfile(_ profile: JSONObject) async throws -> TrainingProfileResponse {
        let saved: TrainingProfileResponse = try await send("/app/api/training-profile", method: "POST", body: profile)
        SnapshotCache.remove(key: "training-profile")
        return saved
    }

    func connections() async throws -> ConnectionsResponse {
        try await get("/app/api/connections")
    }

    func syncStatus() async throws -> SyncStatus {
        try await get("/app/api/sync")
    }

    /// Starts a sync of all sources; the server answers 202 and works on.
    func startSync() async throws {
        let _: JSONValue = try await send("/app/api/sync", method: "POST", body: JSONObject())
    }

    /// Step 3 of the sign-in handoff (see AuthService): token + verifier for the cookie.
    func exchangeHandoff(token: String, verifier: String) async throws {
        var request = makeRequest("/auth/app/session", method: "POST")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["token": token, "verifier": verifier])
        let (data, response) = try await load(request)
        try check(response, data)
        guard hasSession else { throw APIError.message(L10n.tr("Server nevrátil přihlášení. Zkus to znovu.")) }
    }

    /// Sign in with Apple in the app: Apple's identity token and one-time code
    /// for the session cookie (POST /auth/app/apple).
    func appleLogin(identityToken: String, authorizationCode: String?, nonce: String, name: String?) async throws {
        var body: [String: JSONValue] = ["identityToken": .string(identityToken), "nonce": .string(nonce)]
        if let authorizationCode { body["authorizationCode"] = .string(authorizationCode) }
        if let name, !name.isEmpty { body["name"] = .string(name) }
        let _: JSONValue = try await send("/auth/app/apple", method: "POST", body: body)
        guard hasSession else { throw APIError.message(L10n.tr("Server nevrátil přihlášení. Zkus to znovu.")) }
    }

    /// Whether the server signs in by e-mail code at all (GET /auth/email); the test server sends no e-mail.
    func emailLoginEnabled() async throws -> Bool {
        struct Answer: Decodable { let enabled: Bool }
        let answer: Answer = try await get("/auth/email")
        return answer.enabled
    }

    /// E-mail sign-in, step 1: a six-digit code goes to the address (when it has access).
    func startEmailLogin(email: String) async throws {
        let _: JSONValue = try await send("/auth/email/start", method: "POST", body: ["email": JSONValue.string(email)])
    }

    /// Step 2: the code for the session cookie.
    func verifyEmailLogin(email: String, code: String) async throws {
        let _: JSONValue = try await send("/auth/email/verify", method: "POST", body: ["email": JSONValue.string(email), "code": .string(code)])
        guard hasSession else { throw APIError.message(L10n.tr("Server nevrátil přihlášení. Zkus to znovu.")) }
    }

    /// Settings → Účet → Změnit e-mail, step 1: a six-digit code goes to the
    /// new address (src/email-login.js handleEmailChange).
    func startEmailChange(email: String) async throws {
        let _: JSONValue = try await send("/app/api/account/email/start", method: "POST", body: ["email": JSONValue.string(email)])
    }

    /// Step 2: the code moves the account to the new address; returns it. The
    /// account, its data and subscription stay; every other device is signed
    /// out (and gets no more notifications) and this one gets a fresh cookie.
    func verifyEmailChange(email: String, code: String) async throws -> String {
        struct Changed: Decodable { let email: String? }
        let changed: Changed = try await send("/app/api/account/email/verify", method: "POST",
                                              body: ["email": JSONValue.string(email), "code": .string(code), "pushToken": PushRegistration.sentToken])
        return changed.email?.nilIfBlank ?? email
    }

    // MARK: - Data sources

    /// A short-lived link that opens the provider's consent in the browser
    /// sheet, signed in as this user (src/native-connect.js).
    func connectLink(provider: String) async throws -> URL {
        struct Response: Decodable { let url: String }
        let r: Response = try await send("/app/api/connect/start", method: "POST", body: ["provider": JSONValue.string(provider)])
        guard let url = URL(string: r.url) else { throw APIError.message(L10n.tr("Odkaz na připojení je neplatný.")) }
        return url
    }

    /// One Reads from switch under Zdroje dat → Health data (src/source-reading.js).
    func saveReadSwitch(provider: String, type: String, on: Bool) async throws {
        let _: JSONValue = try await send("/app/api/sources/reading", method: "POST",
                                          body: ["provider": JSONValue.string(provider), "type": .string(type), "on": .bool(on)])
    }

    /// The types each service the server reads sent in the last week (src/source-sending.js).
    func sourcesSending() async throws -> SourcesSending {
        try await get("/app/api/sources/sending")
    }

    func saveSourcePriority(_ priority: SourcePriority) async throws {
        let _: JSONValue = try await send("/app/api/sources/priority", method: "POST", body: priority)
    }

    func disconnect(provider: String) async throws {
        let _: JSONValue = try await send("/app/api/connections", method: "DELETE", body: ["provider": JSONValue.string(provider)])
    }

    /// Ends the session on the server too; the cookie goes either way.
    func logout() async {
        let value = HTTPCookieStorage.shared.cookies(for: baseURL)?.first { $0.name == Self.sessionCookie }?.value
        let answer = try? await session.data(for: makeRequest("/app/logout", method: "POST"))
        let heard = Self.endedSession((answer?.1 as? HTTPURLResponse)?.statusCode)
        // No signal: the server ends that session at the next one (endLeftSession).
        if !heard, let value, let host = baseURL.host() { SessionKeychain.endLater(value, host: host) }
        signOut()
    }

    /// A sign-out that had no signal ends its session now. Only while this phone
    /// has no session of its own: the server's sign-out ends every session of the
    /// account, so a sign-in made since keeps working (it replaced that session here).
    /// Each sign-in waits for it (AppModel.signIn), so it is not left behind by a new session.
    func endLeftSession() async {
        guard let host = baseURL.host(), let value = SessionKeychain.leftToEnd(host) else { return }
        guard !hasSession else { SessionKeychain.forgetLeft(host); return }
        var request = makeRequest("/app/logout", method: "POST")
        request.timeoutInterval = 10
        request.httpShouldHandleCookies = false
        request.setValue("\(Self.sessionCookie)=\(value)", forHTTPHeaderField: "Cookie")
        guard let (_, response) = try? await session.data(for: request), Self.endedSession((response as? HTTPURLResponse)?.statusCode) else { return }
        SessionKeychain.forgetLeft(host)
    }

    /// The server ended the session, or it had ended before (401). Anything else is tried again.
    static func endedSession(_ status: Int?) -> Bool {
        status.map { (200..<300).contains($0) || $0 == 401 } ?? false
    }

    func signOut() {
        for cookie in HTTPCookieStorage.shared.cookies(for: baseURL) ?? [] where cookie.name == Self.sessionCookie {
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
        if let host = baseURL.host() { SessionKeychain.delete(host) }
    }

    // MARK: - Plumbing

    /// With a cache key the answer is also kept on disk (SnapshotCache).
    func get<T: Decodable>(_ path: String, cacheKey: String? = nil) async throws -> T {
        let (value, _): (T, Data) = try await getWithData(path, cacheKey: cacheKey)
        return value
    }

    /// The decoded answer and its JSON as it came.
    func getWithData<T: Decodable>(_ path: String, cacheKey: String? = nil) async throws -> (T, Data) {
        let generation = SnapshotCache.generation
        let (data, response) = try await load(makeRequest(path))
        try check(response, data)
        let value: T
        do {
            value = try decoder.decode(T.self, from: data)
        } catch {
            ErrorLog.add(path: "GET \(path)", status: nil, message: ErrorLog.describe(error))
            throw APIError.message(L10n.tr("Odpověď serveru se nepodařilo přečíst."))
        }
        if let cacheKey { SnapshotCache.save(data, key: cacheKey, generation: generation) }
        return (value, data)
    }

    /// A file as it came, not JSON (Svaly's 3D figure, Muscle3D.swift).
    func getData(_ path: String) async throws -> Data {
        var request = makeRequest(path)
        request.setValue("application/octet-stream", forHTTPHeaderField: "Accept")
        request.timeoutInterval = 60
        let (data, response) = try await load(request)
        try check(response, data)
        return data
    }

    /// Sends a write that may have waited for signal (Outbox). A missing
    /// connection throws the URLError; an answer other than 2xx throws
    /// OutboxRefusal (.rejected for 4xx, never accepted; .retry for 5xx; .outdated for 426
    /// and for 403 health_consent_required, which waits for the consent).
    /// The server's answer (the new entry's id, for a meal or drink).
    @discardableResult
    func sendQueued(_ item: OutboxItem) async throws -> Data {
        var request = makeRequest(item.path, method: item.method)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = item.body
        request.timeoutInterval = 20
        let (data, response) = try await load(request)
        guard let http = response as? HTTPURLResponse else { throw OutboxRefusal.retry(L10n.tr("Server neodpověděl.")) }
        if http.statusCode == 401 { throw APIError.unauthorized }
        guard (200..<300).contains(http.statusCode) else {
            let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            let message = json?["message"] as? String ?? L10n.f("Server odpověděl chybou %@.", String(http.statusCode))
            // Too old an app: the write waits for the new version instead of being dropped.
            if http.statusCode == 426 {
                onUpdateRequired?()
                throw OutboxRefusal.outdated(message)
            }
            if json?["status"] as? String == "health_paused" { onHealthPaused?() }
            // No health consent yet: the write waits for it instead of being dropped.
            if json?["status"] as? String == "health_consent_required" {
                onHealthConsentRequired?()
                throw OutboxRefusal.outdated(message)
            }
            // A timeout or too many requests at the server: later, as with a server error.
            if (400..<500).contains(http.statusCode), ![408, 429].contains(http.statusCode) { throw OutboxRefusal.rejected(message) }
            throw OutboxRefusal.retry(message)
        }
        return data
    }

    /// timeout: longer for AI that reads photos, which may wait in line on the
    /// server behind the user's other AI calls (src/ai-usage.js claimAiSlot).
    /// repeatable: a write that does the same when sent twice (set a place, move
    /// to a day) goes once more when the connection dropped under it. On mobile
    /// data iOS often reuses a connection the network has already closed, and
    /// unlike a GET it does not resend a POST by itself.
    func send<T: Decodable, B: Encodable>(_ path: String, method: String, body: B, timeout: TimeInterval? = nil, repeatable: Bool = false) async throws -> T {
        var request = makeRequest(path, method: method)
        if let timeout { request.timeoutInterval = timeout }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let data: Data, response: URLResponse
        do {
            (data, response) = try await load(request)
        } catch let error as URLError where repeatable && error.code == .networkConnectionLost {
            (data, response) = try await load(request)
        }
        try check(response, data)
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            // Writes whose answer the app does not read may answer with nothing.
            if let ignored = JSONValue.null as? T { return ignored }
            ErrorLog.add(path: "\(method) \(path)", status: nil, message: ErrorLog.describe(error))
            throw APIError.message(L10n.tr("Odpověď serveru se nepodařilo přečíst."))
        }
    }

    /// Every request but the sign-out: what fails lands in ErrorLog, which
    /// "Nahlásit problém" sends with the report, and the last few in RequestTrail.
    private func load(_ request: URLRequest) async throws -> (Data, URLResponse) {
        let started = Date()
        do {
            let (data, response) = try await session.data(for: request)
            RequestTrail.add(request, status: (response as? HTTPURLResponse)?.statusCode, started: started)
            if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
                let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
                ErrorLog.add(request, status: http.statusCode, message: json?["message"] as? String)
            }
            return (data, response)
        } catch {
            // A screen that went away cancels its requests; that is no failure.
            if (error as? URLError)?.code != .cancelled, !(error is CancellationError) {
                RequestTrail.add(request, status: nil, started: started)
                ErrorLog.add(request, status: nil, message: error.localizedDescription)
            }
            throw Self.readable(error)
        }
    }

    /// iOS words connection failures for engineers ("Chyba TLS způsobila
    /// selhání zabezpečeného připojení"). This keeps the URLError and its code,
    /// so Outbox and the offline notice still see it, and says what to do.
    static func readable(_ error: Error) -> Error {
        guard let url = error as? URLError else { return error }
        let text: String
        switch url.code {
        case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasUnknownRoot,
             .serverCertificateHasBadDate, .serverCertificateNotYetValid, .clientCertificateRejected:
            text = L10n.tr("Síť blokuje spojení. Přihlas se do Wi-Fi, nebo přepni na data.")
        case .notConnectedToInternet, .dataNotAllowed:
            text = L10n.tr("Telefon není připojený k internetu.")
        case .internationalRoamingOff:
            text = L10n.tr("Mobilní data v roamingu jsou vypnutá.")
        case .timedOut:
            text = L10n.tr("Server neodpověděl včas. Zkus to za chvíli znovu.")
        case .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .networkConnectionLost:
            text = L10n.tr("Nepodařilo se spojit se serverem Aurinu. Zkontroluj připojení a zkus to znovu.")
        default:
            return error
        }
        var info = url.userInfo
        info[NSLocalizedDescriptionKey] = text
        return URLError(url.code, userInfo: info)
    }

    private func makeRequest(_ path: String, method: String = "GET") -> URLRequest {
        let resolved = URL(string: path, relativeTo: baseURL)?.absoluteURL
            ?? path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed).flatMap { URL(string: $0, relativeTo: baseURL)?.absoluteURL }
            ?? baseURL
        var request = URLRequest(url: resolved)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        // The server counts days in the user's zone and writes its texts in the
        // app's language and units.
        request.setValue(TimeZone.current.identifier, forHTTPHeaderField: "X-Time-Zone")
        request.setValue(L10n.language, forHTTPHeaderField: "X-Interface-Language")
        request.setValue(Units.imperial ? "imperial" : "metric", forHTTPHeaderField: "X-Units")
        request.setValue(String(Self.apiLevel), forHTTPHeaderField: "X-Aurin-Api")
        // What Food → Week adds to the days' calorie targets.
        if let change = WeekTarget.header() { request.setValue(change, forHTTPHeaderField: "X-Food-Week") }
        // The meal plan leaves out what the people without an own account don't eat.
        if Self.plansMeals(path), let avoid = HouseholdPeople.avoidHeader() { request.setValue(avoid, forHTTPHeaderField: "X-Food-Avoid-Secret") }
        // Writes with the session cookie must come from the site's own origin.
        if method != "GET" && (path.hasPrefix("/app/") || path.hasPrefix("/auth/")) {
            request.setValue(baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")), forHTTPHeaderField: "Origin")
        }
        return request
    }

    /// The requests whose answer picks dishes for the whole table.
    static func plansMeals(_ path: String) -> Bool {
        ["/app/api/food/week-plan", "/app/api/food-today", "/app/api/recipes/"].contains { path.hasPrefix($0) }
    }

    private func check(_ response: URLResponse, _ data: Data) throws {
        guard let http = response as? HTTPURLResponse else { throw APIError.message(L10n.tr("Server neodpověděl.")) }
        guard (200..<300).contains(http.statusCode) else {
            let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            let message = json?["message"] as? String
            if json?["error"] as? String == "not_invited" {
                throw APIError.notInvited(message ?? L10n.tr("Tento účet nemá do Aurinu pozvánku. Aurin je teď jen pro pozvané."))
            }
            if http.statusCode == 401 {
                // A refused sign-in (/auth/…) says why; elsewhere 401 is an expired session.
                if json?["unknownCredential"] as? Bool == true { throw APIError.unknownPasskey(message ?? "") }
                if let message, http.url?.path().hasPrefix("/auth/") == true { throw APIError.message(message) }
                throw APIError.unauthorized
            }
            if http.statusCode == 426 {
                onUpdateRequired?()
                throw APIError.updateRequired(message ?? L10n.tr("Tahle verze Aurinu už není podporovaná. Nainstaluj novější verzi."))
            }
            if json?["status"] as? String == "health_paused" { onHealthPaused?() }
            if json?["status"] as? String == "health_consent_required" { onHealthConsentRequired?() }
            if json?["status"] as? String == "apple_health_not_connected" {
                throw APIError.appleHealthNotConnected(message ?? "")
            }
            if json?["status"] as? String == "ai_consent_required" {
                throw APIError.aiConsentRequired(message ?? L10n.tr("AI funkce potřebují tvůj souhlas."))
            }
            if json?["status"] as? String == "coach_allowance_used" {
                struct Used: Decodable { let coachAllowance: CoachAllowance? }
                throw APIError.coachAllowanceUsed(message ?? L10n.tr("Zprávy koučovi na tento týden jsou vyčerpané."), (try? decoder.decode(Used.self, from: data))?.coachAllowance)
            }
            if json?["status"] as? String == "step_up_required" {
                struct Required: Decodable { let stepUp: StepUpInfo }
                let info = (try? decoder.decode(Required.self, from: data))?.stepUp ?? StepUpInfo(passkey: false, email: nil)
                throw APIError.stepUpRequired(message ?? L10n.tr("Nejdřív potvrď, že jsi to ty."), info)
            }
            if http.statusCode == 402 {
                onSubscriptionRequired?()
                throw APIError.subscriptionRequired(message ?? L10n.tr("Tahle AI funkce je součástí Aurin Pro."))
            }
            if http.statusCode == 400, let message, http.url?.path() == "/app/api/plans/preview" { throw APIError.planRefused(message) }
            throw APIError.message(message ?? L10n.f("Server odpověděl chybou %@.", String(http.statusCode)))
        }
    }
}


/// GET /app/api/gym/next: the day's warning (red or ill morning, a paused
/// status) and each exercise's load for today, pain:true where a remembered
/// pain leaves it out.
struct GymNext: Decodable, Equatable {
    struct Item: Decodable, Equatable {
        let name: String
        let kg: Double?
        let pain: Bool?
    }
    let warning: String?
    let exercises: [Item]

    func item(_ name: String) -> Item? { exercises.first { $0.name == name } }
    func pain(_ name: String) -> Bool { item(name)?.pain == true }

    /// The local suggestion with the server's load and the reason in its
    /// line: a pain first, then the day's warning, then the changed load.
    func adjust(_ name: String, _ local: GymSuggestion) -> GymSuggestion {
        var out = local
        let localKg = local.work.first?.kg
        if let kg = item(name)?.kg, kg > 0, localKg != nil, kg != localKg {
            out.work = local.work.map { GymSuggestion.Planned(kg: kg, reps: $0.reps) }
            out.warmups = GymCoach.warmups(for: kg, known: local.known, machine: local.machine)
            out.line = L10n.f("Dnes %@ %@ podle tvých posledních tréninků.", GymCoach.shown(kg), Units.weightUnit)
        }
        if let warning, !warning.isEmpty { out.line = warning }
        if pain(name) { out.line = L10n.tr("Tenhle cvik zatěžuje místo, které tě bolí. Když to bolí, vynech ho.") }
        return out
    }
}

/// Stop in a new temporary chat can come before the server says which chat it
/// opened. The two meet here: whichever is second knows about the first.
final class TemporaryChatStop: Sendable {
    private enum State { case open, named, stopped }
    private let state = OSAllocatedUnfairLock(initialState: State.open)

    /// The server named the chat; true when the athlete had stopped already.
    func named() -> Bool {
        state.withLock { state in
            if state == .stopped { return true }
            state = .named
            return false
        }
    }

    /// The athlete stopped or left; true while the chat has no name yet.
    func waits() -> Bool {
        state.withLock { state in
            if state == .named { return false }
            state = .stopped
            return true
        }
    }
}
