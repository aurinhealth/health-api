import Foundation

/// GET /app/api/today → recovery (src/recovery-today.js): "Regenerace na dnes"
/// after a training day, nil on other days.
struct RecoveryToday: Decodable, Equatable {
    let title: String?
    /// The coach's sentence: what the session loaded and what tomorrow brings.
    let text: String?
    let items: [Item]
    var suggestion: Suggestion? = nil

    struct Suggestion: Decodable, Equatable {
        let area: String
        let minutes: Int
        let automatic: Bool
        let reason: String
    }

    struct Preferences: Decodable, Sendable {
        let mode: String
        let days: [Int]
        let minutes: Int
    }

    struct Item: Decodable, Hashable, Identifiable {
        /// "stretch", "sauna" or "bedtime".
        let kind: String
        let title: String
        let detail: String?
        let done: Bool?
        /// Stretch: the sport and focus the routine was picked for (sent back when saving).
        let sport: String?
        let focus: String?
        let routine: Routine?
        /// Sauna: the saved row once done, so a tap by mistake can be taken back.
        var savedId: Int? = nil

        var id: String { kind }
        var isDone: Bool { done ?? false }
    }

    struct Routine: Decodable, Hashable {
        let title: String?
        let minutes: Int?
        let items: [Exercise]
    }

    struct Exercise: Decodable, Hashable, Identifiable {
        let key: String
        let name: String
        /// "40 s na stranu", "10×".
        let dose: String?
        let cue: String?
        /// The time of the move itself (both sides), for the timer.
        let seconds: Int?
        let sides: Bool?
        var steps: [String]? = nil
        var photos: [String]? = nil
        var video: String? = nil

        var id: String { key }
    }
}

/// GET /app/api/today → recoveryTime (src/recovery-time.js): Regenerace,
/// when hard training (intervals, heavy legs) is fine again after the last
/// days' sessions and what makes it take that long.
struct RecoveryTime: Decodable, Equatable {
    /// ISO times: ready for hard training, the session it counts from, easy
    /// training (nil: already now).
    let readyAt: String
    let from: String
    let lightAt: String?
    /// Hours left, and the share of the time already behind (0–1).
    let hours: Int
    let progress: Double
    let causes: [Cause]

    struct Cause: Decodable, Equatable, Hashable {
        /// "ride", "run", "walk", "gym", or a morning sign: "sleep", "hrv", "restingHR".
        let kind: String
        let title: String?
        /// "74 TSS" for a session.
        let detail: String?
        /// The session's day.
        let date: String?
        let hours: Int
        /// A session: when it alone is recovered from (ISO), without the morning's signs.
        var readyAt: String? = nil
        /// Sleep: minutes slept and the night's need.
        var minutes: Int? = nil
        var need: Int? = nil
        /// HRV (ms) and resting heart rate (bpm) against their usual range.
        var value: Int? = nil
        var low: Int? = nil
        var high: Int? = nil

        var isSession: Bool { ["ride", "run", "swim", "walk", "gym"].contains(kind) }
        var ready: Date? { readyAt.flatMap(RecoveryTime.date) }
    }

    var ready: Date? { Self.date(readyAt) }
    var start: Date? { Self.date(from) }
    var light: Date? { lightAt.flatMap(Self.date) }
    /// The main session works the legs (anything but a swim or a gym day that spared them).
    var legsTired: Bool { causes.first.map { $0.kind != "swim" && $0.kind != "gym" || ($0.title ?? "").contains("nohy") || ($0.title ?? "").contains("legs") } ?? false }

    static func date(_ iso: String) -> Date? {
        fractional.date(from: iso) ?? whole.date(from: iso)
    }

    // ISO8601DateFormatter is thread-safe; made once, as the card draws.
    nonisolated(unsafe) private static let fractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    nonisolated(unsafe) private static let whole: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    /// The day it counts for: after 22:00 the next morning's. Regenerace
    /// shows half a day at most, never a clock time or hours (Petr,
    /// 2026-10-15; Today audit 15: no model of it is validated, Stanley 2013
    /// gives days).
    private static func day(_ date: Date) -> Date {
        Calendar.current.component(.hour, from: date) >= 22 ? date.addingTimeInterval(6 * 3600) : date
    }

    private static func format(_ date: Date, _ pattern: String) -> String {
        DateFormatters.make(pattern, locale: L10n.locale, timeZone: .current).string(from: date)
    }

    /// 0 morning (till noon), 1 afternoon (till 17:00), 2 evening.
    private static func slot(_ date: Date) -> Int {
        let hour = Calendar.current.component(.hour, from: date)
        return hour < 12 ? 0 : hour < 17 ? 1 : 2
    }

    private static func days(from today: String, to date: Date) -> Int {
        let utc = TimeZone(identifier: "UTC")!
        let f = DateFormatters.iso(timeZone: utc)
        guard let a = f.date(from: today), let b = f.date(from: AppModel.localDate(date)) else { return 0 }
        return Int((b.timeIntervalSince(a) / 86400).rounded())
    }

    /// "dnes odpoledne", "zítra dopoledne", "čtvrtek" / "this afternoon",
    /// "tomorrow morning", "Thu": the day, not "in 4 days" (improvement pass
    /// 2026-11-20); "už teď" once it has passed (an older Today kept on the phone).
    static func part(_ date: Date, today: String, now: Date? = nil) -> String {
        let d = day(date), ahead = days(from: today, to: d)
        if ahead < 0 || now.map({ date <= $0 }) == true { return L10n.tr("už teď") }
        if ahead >= 2 { return format(d, L10n.isEnglish ? "EEE" : "EEEE") }
        let parts = ahead == 1 ? ["zítra dopoledne", "zítra odpoledne", "zítra večer"] : ["dnes dopoledne", "dnes odpoledne", "dnes večer"]
        return L10n.tr(parts[slot(d)])
    }

    /// A day ahead for Regenerace's page: "zítra dopoledne" within a day, then
    /// "v sobotu" / "Saturday", with the half day when partOfDay: "v sobotu
    /// dopoledne" / "Saturday morning". "už teď" once passed.
    static func when(_ date: Date, today: String, now: Date? = nil, partOfDay: Bool = false) -> String {
        let d = day(date), ahead = days(from: today, to: d)
        if ahead < 2 || now.map({ date <= $0 }) == true { return part(date, today: today, now: now) }
        let weekday = Calendar.current.component(.weekday, from: d) - 1
        let name = L10n.isEnglish ? format(d, "EEEE") : ["v neděli", "v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu"][weekday]
        return partOfDay ? name + " " + L10n.tr(["dopoledne", "odpoledne", "večer"][slot(d)]) : name
    }

    /// A past session's day that can't be read as one ahead: "dnes", "včera",
    /// "minulý pátek" / "last Friday".
    static func pastDay(_ iso: String, today: String) -> String {
        if iso == today { return L10n.tr("dnes") }
        if Fmt.relativeDay(iso, today: today) == L10n.tr("včera") { return L10n.tr("včera") }
        let utc = TimeZone(identifier: "UTC")!
        guard let date = DateFormatters.iso(timeZone: utc).date(from: iso) else { return iso }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = utc
        let weekday = calendar.component(.weekday, from: date) - 1
        if L10n.isEnglish {
            return L10n.added(["last Sunday", "last Monday", "last Tuesday", "last Wednesday", "last Thursday", "last Friday", "last Saturday"][weekday])
        }
        return ["minulou neděli", "minulé pondělí", "minulé úterý", "minulou středu", "minulý čtvrtek", "minulý pátek", "minulou sobotu"][weekday]
    }

    /// A session's day: "dnes", "včera", "neděle" / "Sunday".
    static func dayName(_ iso: String, today: String) -> String {
        if iso == today { return L10n.tr("dnes") }
        if Fmt.relativeDay(iso, today: today) == L10n.tr("včera") { return L10n.tr("včera") }
        let utc = TimeZone(identifier: "UTC")!
        guard let date = DateFormatters.iso(timeZone: utc).date(from: iso) else { return iso }
        return DateFormatters.make("EEEE", locale: L10n.locale, timeZone: utc).string(from: date)
    }
}

/// GET /app/api/coach-text?screen= (src/screen-texts.js): the coach's sentence
/// on Today, Training and Food. source "ai" with the text, else "rules": the
/// screen keeps its own rule-based text.
struct CoachText: Decodable, Equatable {
    /// Today's text of a screen on the phone: "coach-today-2026-12-10".
    static func cacheKey(_ screen: String) -> String { SnapshotCache.dayKey("coach-" + screen, AppModel.localDate(Date())) }

    let source: String?
    let text: String?
    let advice: String?
    let chips: [String]?
    let basis: [Basis]?
    /// When the AI wrote it, "07:12".
    let time: String?
    /// Why the rule-based text: "pro" without Aurin Pro once the paywall is on
    /// (Today shows where the personal word is), "consent", "fallback", …
    var reason: String? = nil
    /// The paywall is on for this account (src/subscription.js paywallOn).
    var paywall: Bool? = nil
    /// The AI is still writing a new text (src/screen-texts.js FOREGROUND_WAIT_MS):
    /// the rule-based text shows now and the card asks again a moment later.
    var writing: Bool? = nil

    struct Basis: Decodable, Equatable, Hashable {
        let label: String
        let value: String
    }

    var isAI: Bool { source == "ai" && !(text ?? "").isEmpty }
}

extension APIClient {
    func mobilitySettings() async throws -> RecoveryToday.Preferences {
        try await get("/app/api/recovery?preferences=1")
    }

    func setMobilitySettings(mode: String, days: Set<Int>, minutes: Int) async throws -> RecoveryToday.Preferences {
        let body: JSONObject = ["mode": .string(mode), "minutes": .number(Double(minutes)),
                                "days": .array(days.sorted().map { .number(Double($0)) })]
        return try await send("/app/api/recovery?preferences=1", method: "PUT", body: body)
    }

    func skipMobility(date: String) async throws {
        let body: JSONObject = ["skip": .string(date)]
        let _: JSONValue = try await send("/app/api/recovery?preferences=1", method: "PUT", body: body)
    }

    func mobilityPreview(area: String, minutes: Int) async throws -> RecoveryToday.Item {
        try await get("/app/api/recovery?mobility=\(area)&minutes=\(minutes)")
    }

    func saveMobility(date: String, area: String, minutes: Int, token: String, done: Bool) async throws {
        let body: JSONObject = ["date": .string(date), "kind": .string("mobility"), "area": .string(area),
                                "minutes": .number(Double(minutes)), "token": .string(token), "done": .bool(done)]
        let _: JSONValue = try await send("/app/api/recovery", method: "POST", body: body)
    }

    func finishMobility(id: Int) async throws {
        let body: JSONObject = ["id": .number(Double(id)), "done": .bool(true)]
        let _: JSONValue = try await send("/app/api/recovery", method: "PATCH", body: body)
    }

    /// Saves a finished stretching routine or a sauna into the day's plan as done.
    func saveRecoveryDone(date: String, kind: String, sport: String?, focus: String?) async throws {
        var body: JSONObject = ["date": .string(date), "kind": .string(kind), "done": .bool(true)]
        if let sport { body["sport"] = .string(sport) }
        if let focus { body["focus"] = .string(focus) }
        let _: JSONValue = try await send("/app/api/recovery", method: "POST", body: body)
    }

    /// Removes a saved stretching or sauna from its day (Plán dne, a sauna ticked by mistake).
    func deleteRecovery(id: Int) async throws {
        let body: JSONObject = ["id": .number(Double(id))]
        let _: JSONValue = try await send("/app/api/recovery", method: "DELETE", body: body)
    }

    func coachText(screen: String) async throws -> CoachText {
        // Kept on the phone for the day, so the card shows it at once after a restart.
        try await get("/app/api/coach-text?screen=" + screen, cacheKey: CoachText.cacheKey(screen))
    }
}
