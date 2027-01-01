import Foundation
import Security

/// The watch's own requests, with the sign-in the iPhone handed over
/// (WatchShared/WatchSession.swift): the coach answers on the watch's Wi-Fi
/// or cellular when the iPhone is out of reach. The sign-in stays in the
/// watch's Keychain and goes when the iPhone signs out.
@MainActor
enum WatchAPI {
    private static let service = "health.aurin.watch.session"
    private static let chatTimeout: TimeInterval = 180

    struct Failure: Error {
        let text: String
    }

    struct CoachResult {
        var text: String
        var chatId: Int?
        var proposal: Bool
    }

    // MARK: - The sign-in

    /// True when another account than the last one signed in on the iPhone.
    static func store(_ data: Data?) -> Bool {
        // The account stays after the iPhone signs out: what the watch still
        // queues belongs to it.
        let last = UserDefaults.standard.object(forKey: accountKey) as? Int
        let account = data.flatMap(WatchSession.decode)?.account
        if let account { UserDefaults.standard.set(account, forKey: accountKey) }
        let another = last != nil && account != nil && account != last
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        SecItemDelete(query as CFDictionary)
        guard let data else { return another }
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
        return another
    }

    static var session: WatchSession? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                    kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data,
              let session = WatchSession.decode(data) else { return nil }
        if let expires = session.expires, expires < Date() { return nil }
        return session
    }

    static var signedIn: Bool { session != nil }

    private static let accountKey = "watchAccount"

    /// A message for the iPhone with the account it was written in.
    static func owned(_ message: [String: Any]) -> [String: Any] {
        guard let account = UserDefaults.standard.object(forKey: accountKey) as? Int else { return message }
        var message = message
        message[WatchSession.accountKey] = account
        return message
    }

    // MARK: - Requests

    private static func request(_ path: String, method: String = "GET", session: WatchSession) -> URLRequest? {
        guard let url = URL(string: session.server + path) else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("\(session.name)=\(session.value)", forHTTPHeaderField: "Cookie")
        request.setValue(TimeZone.current.identifier, forHTTPHeaderField: "X-Time-Zone")
        request.setValue(session.language, forHTTPHeaderField: "X-Interface-Language")
        request.setValue(session.imperial ? "imperial" : "metric", forHTTPHeaderField: "X-Units")
        request.setValue(String(session.apiLevel), forHTTPHeaderField: "X-Aurin-Api")
        if let change = session.foodWeek { request.setValue(change, forHTTPHeaderField: "X-Food-Week") }
        // Writes with the session cookie must come from the site's own origin.
        if method != "GET" { request.setValue(session.server, forHTTPHeaderField: "Origin") }
        return request
    }

    private static let urlSession: URLSession = {
        let config = URLSessionConfiguration.default
        // The cookie goes by hand; the watch keeps none of its own.
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    /// A GET with the watch's sign-in; nil without one, offline or on an error.
    static func get(_ path: String) async -> Data? {
        guard let session, let request = request(path, session: session) else { return nil }
        guard let (data, response) = try? await urlSession.data(for: request) else {
            WatchReport.failed("GET " + path, message: "no connection")
            return nil
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { store(nil) }
        if status != 200 { WatchReport.failed("GET " + path, status: status, message: serverMessage(data)) }
        return status == 200 ? data : nil
    }

    /// The server's "message" in a refusal, for WatchReport.
    private static func serverMessage(_ data: Data) -> String? {
        (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["message"] as? String
    }

    /// The chat the app was written in during the last 6 hours, so the watch continues it.
    static func recentChat() async -> Int? {
        guard let session, let request = request("/app/api/assistant/chats", session: session),
              let (data, response) = try? await urlSession.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let latest = (object["chats"] as? [[String: Any]])?.first,
              let id = (latest["id"] as? NSNumber)?.intValue,
              let updated = latest["updatedAt"] as? String, recent(updated) else { return nil }
        return id
    }

    /// Asks the coach as the app does, the answer in one piece.
    static func askCoach(_ text: String, chatId: Int?, view: String) async throws -> CoachResult {
        guard let session, var request = request("/app/api/assistant", method: "POST", session: session) else {
            throw Failure(text: W.tr("Hodinky nejsou přihlášené. Otevři Aurin v iPhonu.", "The watch isn't signed in. Open Aurin on your iPhone."))
        }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = chatTimeout
        var body: [String: Any] = ["message": text, "stream": false, "mode": "auto",
                                   "appContext": ["view": view, "date": WatchStore.localDate(Date())]]
        if let chatId { body["chatId"] = chatId }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await urlSession.data(for: request)
        } catch {
            WatchReport.failed("POST /app/api/assistant", message: error.localizedDescription)
            throw Failure(text: W.tr("Hodinky nejsou připojené k internetu ani k iPhonu.", "The watch has no internet and no iPhone nearby."))
        }
        let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            WatchReport.failed("POST /app/api/assistant", status: status, message: object["message"] as? String)
            if status == 401 {
                store(nil)
                throw Failure(text: W.tr("Přihlášení vypršelo. Otevři Aurin v iPhonu.", "Your sign-in expired. Open Aurin on your iPhone."))
            }
            throw Failure(text: object["message"] as? String ?? W.tr("Kouč teď neodpověděl.", "The coach didn't answer just now."))
        }
        let actions = object["actions"] as? [Any] ?? []
        return CoachResult(text: plain(object["answer"] as? String ?? ""),
                           chatId: (object["chatId"] as? NSNumber)?.intValue,
                           proposal: !actions.isEmpty || object["kind"] as? String == "food_draft")
    }

    /// A ride's or run's steps as Training's session detail on the iPhone asks for them.
    static func plan(_ plan: WatchPlan.Request) async -> WatchPlan? {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "id", value: plan.eventId)]
        if plan.date == WatchStore.localDate(Date()) { query.queryItems?.append(URLQueryItem(name: "date", value: plan.date)) }
        guard let session, let q = query.percentEncodedQuery,
              let request = request("/app/api/workouts/planned?" + q, session: session) else { return nil }
        guard let (data, response) = try? await urlSession.data(for: request) else {
            WatchReport.failed("GET /app/api/workouts/planned", message: "no connection")
            return nil
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            WatchReport.failed("GET /app/api/workouts/planned", status: status, message: serverMessage(data))
            return nil
        }
        return WatchPlan.parse(data, english: session.language == "en")
    }

    // MARK: - The gym without the iPhone (GymStore)

    /// A day's gym sheet, without the history the iPhone loads with it.
    static func gymSheet(date: String) async -> GymDay? {
        guard let data = await get("/app/api/gym?lite=1&date=" + date) else { return nil }
        let day = try? JSONDecoder().decode(GymDay.self, from: data)
        return day?.status == "partial" ? nil : day
    }

    /// Saves the day's sheet as the iPhone does (POST /app/api/gym): the sets
    /// into the history, the whole sheet for the next load. False offline or on an error.
    static func saveGym(_ day: GymDay, date: String) async -> Bool {
        guard let session, var request = request("/app/api/gym", method: "POST", session: session) else { return false }
        var body = day.saveBody
        body["date"] = .string(date)
        body["lite"] = .bool(true)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        guard let json = try? JSONEncoder().encode(body) else { return false }
        guard let (data, response) = try? await urlSession.upload(for: request, from: json) else {
            WatchReport.failed("POST /app/api/gym", message: "no connection")
            return false
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { store(nil) }
        if !(200..<300).contains(status) { WatchReport.failed("POST /app/api/gym", status: status, message: serverMessage(data)) }
        return (200..<300).contains(status)
    }

    /// The cable a past session was done on (1 full weight, 2 half), as the iPhone sends it.
    static func setCableRatio(date: String, exercise: String, ratio: Double) async -> Bool {
        await post("/app/api/gym/cable-ratio", ["date": .string(date), "exercise": .string(exercise), "ratio": .number(ratio)])
    }

    /// A JSON POST with the watch's sign-in; false offline or on an error.
    private static func post(_ path: String, _ body: [String: JSONValue]) async -> Bool {
        guard let session, var request = request(path, method: "POST", session: session),
              let json = try? JSONEncoder().encode(body) else { return false }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        guard let (data, response) = try? await urlSession.upload(for: request, from: json) else {
            WatchReport.failed("POST " + path, message: "no connection")
            return false
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { store(nil) }
        if !(200..<300).contains(status) { WatchReport.failed("POST " + path, status: status, message: serverMessage(data)) }
        return (200..<300).contains(status)
    }

    /// The day's workout discarded without the iPhone, as Zahodit trénink does
    /// (the plan, the logged sets and the Intervals.icu event go).
    static func discardGym(date: String) async -> Bool {
        await post("/app/api/gym", ["date": .string(date), "action": .string("discard")])
    }

    /// How the workout felt (good or bad, "Too hard"), as the iPhone's
    /// rating after a workout (POST /app/api/feedback/workout).
    static func rateGym(date: String, rating: String, text: String) async -> Bool {
        await post("/app/api/feedback/workout", ["date": .string(date), "sessionId": .string("gym:" + date), "sport": .string("strength"),
                                                 "rating": .string(rating), "text": .string(text)])
    }

    /// Exercises to swap in for `exercise` that fit the athlete's gym, with
    /// the load from their history (GET /app/api/gym/alternatives).
    static func gymAlternatives(date: String, exercise: String, inPlan: [String]) async -> [WatchGym.Option] {
        struct Response: Decodable { let alternatives: [Found]? }
        guard let data = await alternatives(date: date, inPlan: inPlan, [URLQueryItem(name: "exercise", value: exercise)]),
              let list = (try? JSONDecoder().decode(Response.self, from: data))?.alternatives else { return [] }
        return list.prefix(20).map { option($0) }
    }

    /// Three swaps for each of `exercises` in one request, kept on the watch
    /// for a swap without the iPhone or internet (GymStore.keepSwaps); nil
    /// offline or from an older server.
    static func gymSwaps(date: String, exercises: [String], inPlan: [String]) async -> [String: [WatchGym.Option]]? {
        struct Response: Decodable { let byExercise: [String: [Found]]? }
        guard let data = await alternatives(date: date, inPlan: inPlan, [URLQueryItem(name: "exercises", value: json(exercises))]),
              let found = (try? JSONDecoder().decode(Response.self, from: data))?.byExercise else { return nil }
        return found.mapValues { list in list.prefix(3).map { option($0) } }
    }

    /// An exercise in GET /app/api/gym/alternatives' answer.
    private struct Found: Decodable {
        let name: String; let kg: Double?; let sets: JSONValue?; let reps: JSONValue?
        let note: String?; let isolation: Bool?; let warmup: Bool?
    }

    private static func option(_ found: Found) -> WatchGym.Option {
        var out = option(found.name, kg: found.kg, sets: found.sets, reps: found.reps)
        out.note = found.note
        out.isolation = found.isolation
        out.warmup = found.warmup
        // Swaps from the plan (?exercises=) come without a note, and the rest is in it:
        // without one the old exercise's stays, as before.
        out.swap = found.note == nil ? nil : true
        return out
    }

    /// GET /app/api/gym/alternatives with the day, the plan's exercises and `items`.
    private static func alternatives(date: String, inPlan: [String], _ items: [URLQueryItem]) async -> Data? {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "date", value: date), URLQueryItem(name: "inPlan", value: json(inPlan))] + items
        // "+" would reach the server as a space.
        guard let q = query.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B") else { return nil }
        return await get("/app/api/gym/alternatives?" + q)
    }

    private static func json(_ names: [String]) -> String {
        (try? JSONEncoder().encode(names)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
    }

    /// An exercise's technique steps (GET /app/api/gym/technique, the iPhone's
    /// technique sheet): none for an exercise outside the catalog, nil offline.
    static func gymTechnique(_ exercise: String) async -> [String]? {
        guard let (status, technique) = await fetchTechnique(exercise) else { return nil }
        switch status {
        case 200: return (technique?.steps ?? []).filter { !$0.isEmpty }
        // Not in the catalog: nothing to show, and nothing to ask again.
        case 404: return []
        default: return nil
        }
    }

    /// The athlete's thumb for the exercise (true, false, nil), read fresh
    /// with the technique: the steps are kept on the watch, the thumb is not.
    static func exerciseLiked(_ exercise: String) async -> Bool? {
        guard let (status, technique) = await fetchTechnique(exercise), status == 200 else { return nil }
        return technique?.liked
    }

    private struct Technique: Decodable {
        let steps: [String]?
        let liked: Bool?
    }

    private static func fetchTechnique(_ exercise: String) async -> (Int, Technique?)? {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "exercise", value: exercise)]
        guard let session, let q = query.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B"),
              let request = request("/app/api/gym/technique?" + q, session: session),
              let (data, response) = try? await urlSession.data(for: request) else { return nil }
        struct Response: Decodable { let technique: Technique? }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { store(nil) }
        return (status, status == 200 ? (try? JSONDecoder().decode(Response.self, from: data))?.technique : nil)
    }

    /// A thumb up (true), down (false) or none (nil) for an exercise, as on
    /// the iPhone (POST /app/api/feedback/exercise): the next plans leave out
    /// the disliked ones.
    static func rateExercise(_ exercise: String, liked: Bool?) async -> Bool {
        await post("/app/api/feedback/exercise", ["exercise": .string(exercise), "liked": liked.map { JSONValue.bool($0) } ?? .null])
    }

    /// Exercises whose names hold `query`, the ones the gym allows first (GET /app/api/gym/exercises?q=).
    static func gymSearch(_ text: String, inPlan: [String]) async -> [WatchGym.Option] {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "q", value: text)]
        struct Found: Decodable { let name: String; let sets: JSONValue?; let reps: JSONValue? }
        struct Response: Decodable { let exercises: [Found]? }
        guard let q = query.percentEncodedQuery, let data = await get("/app/api/gym/exercises?" + q),
              let list = (try? JSONDecoder().decode(Response.self, from: data))?.exercises else { return [] }
        return list.filter { !inPlan.contains($0.name) }.map { option($0.name, kg: nil, sets: $0.sets, reps: $0.reps) }
    }

    private static func option(_ name: String, kg: Double?, sets: JSONValue?, reps: JSONValue?) -> WatchGym.Option {
        WatchGym.Option(name: name, shown: ExerciseName.shown(name), kg: kg,
                        sets: sets?.number.map { Int($0) },
                        reps: reps?.string)
    }

    /// The answer without Markdown, as Siri reads it (SiriAnswer.coach on the iPhone).
    static func plain(_ answer: String) -> String {
        var text = answer
        for mark in ["**", "__", "`"] { text = text.replacingOccurrences(of: mark, with: "") }
        text = text.split(separator: "\n", omittingEmptySubsequences: true).map { line in
            var line = line.trimmingCharacters(in: .whitespaces)
            while let first = line.first, "#-*•".contains(first) { line = String(line.dropFirst()).trimmingCharacters(in: .whitespaces) }
            return line
        }.filter { !$0.isEmpty }.joined(separator: "\n")
        return text.isEmpty ? W.tr("Kouč teď neodpověděl.", "The coach didn't answer just now.") : text
    }

    private static func recent(_ text: String) -> Bool {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let sqlite = DateFormatter()
        sqlite.locale = Locale(identifier: "en_US_POSIX")
        sqlite.timeZone = TimeZone(identifier: "UTC")
        sqlite.dateFormat = "yyyy-MM-dd HH:mm:ss"
        guard let date = iso.date(from: text) ?? ISO8601DateFormatter().date(from: text) ?? sqlite.date(from: text) else { return false }
        return Date().timeIntervalSince(date) < 6 * 3600
    }
}
