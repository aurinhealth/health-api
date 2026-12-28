import Foundation

// The coach's planning from the web app: the week's sessions, the morning
// check-in, the AI review of a day and the records (src/entrypoint.js).

struct CoachCheckIn: Decodable {
    let advice: Advice?

    struct Advice: Decodable, Equatable {
        let id: String?
        let headline: String?
        let reasons: [String]?
        let message: String?
        /// "memory_check": a passing memory ("bolí mě koleno") to confirm or forget;
        /// "status_check": Nemoc or Zranění for days without an end day, back to Active or not yet;
        /// "easier_day": several night values outside the usual range (src/night-check.js).
        var kind: String? = nil
        var memory: String? = nil
        /// easier_day: each value against the usual.
        var rows: [Row]? = nil
        /// swap, easier_day: the offer for today, the session now and the easier one.
        var date: String? = nil
        var from: String? = nil
        var to: String? = nil

        struct Row: Decodable, Equatable, Identifiable {
            let id: String
            let label: String
            let value: String
        }
    }
}

/// What the coach's push offered and how it ended (src/coach-push.js).
struct CoachNudge: Decodable {
    /// "pending", "kept" or "swapped".
    let status: String
    let to: Replacement?

    struct Replacement: Decodable {
        let name: String?
        let minutes: Int?
    }
}

private struct CoachMemoriesResponse: Decodable {
    let memories: [CoachMemory]?
}

struct WeekProposalResponse: Decodable {
    let start: String?
    let proposal: Proposal?
    /// The server took `replan` (an older one leaves it out).
    var replan: Bool? = nil
    /// The server saves the week as one step (saveWeek).
    var save: Bool? = nil
    /// With `replan` as a list of days: whether those days touch the workouts kept around them.
    var affects: ReplanAffects? = nil

    /// "hard_in_a_row" (dates: the two days), "key_lost", "volume_down" or "volume_up" (dates: the days changed).
    struct ReplanAffects: Decodable, Equatable {
        let kind: String
        let dates: [String]
    }

    struct Proposal: Decodable {
        let prefs: JSONValue?
        let items: [Item]?
        let warnings: [Warning]?
        let missingAvailability: Bool?
        /// The chosen days and sports that got no workout (an older server leaves it out).
        var open: [OpenDay]? = nil
    }

    /// A day and sport the athlete chose that ends without a workout: why, and
    /// what works instead (src/week-open-days.js).
    struct OpenDay: Codable, Equatable, Identifiable {
        let date: String
        let sport: String
        let kind: String
        let reason: String
        var shorter: Shorter? = nil
        var move: Move? = nil
        /// The n-th workout of the sport that day.
        var slot: Int? = nil
        var id: String { date + "|" + sport + "|" + String(slot ?? 0) }

        struct Shorter: Codable, Equatable { let minutes: Int; var environment: String? = nil }
        struct Move: Codable, Equatable { let date: String; let minutes: Int; var environment: String? = nil }
    }

    struct Item: Decodable, Identifiable, Hashable {
        let date: String
        let sport: String
        let minutes: Int?
        let environment: String?
        let label: String?
        let reason: String?
        let role: String?
        /// The n-th session of this sport that day in the week plan.
        let slot: Int?
        var id: String { date + "|" + sport + "|" + String(slot ?? 0) + "|" + (role ?? "") }

        enum CodingKeys: String, CodingKey { case date, sport, minutes, environment, label, reason, role, slot }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            date = try c.decode(String.self, forKey: .date)
            sport = try c.decode(String.self, forKey: .sport)
            minutes = (try? c.decodeIfPresent(Double.self, forKey: .minutes)).flatMap { $0 }.map { Int($0.rounded()) }
            environment = try? c.decodeIfPresent(String.self, forKey: .environment)
            label = try? c.decodeIfPresent(String.self, forKey: .label)
            reason = try? c.decodeIfPresent(String.self, forKey: .reason)
            role = try? c.decodeIfPresent(String.self, forKey: .role)
            slot = (try? c.decodeIfPresent(Double.self, forKey: .slot)).flatMap { $0 }.map { Int($0) }
        }
    }

    struct Warning: Decodable, Hashable {
        let date: String?
        let text: String?
    }
}

/// GET/POST /app/api/coach/revision (src/week-revision.js).
struct WeekRevisionResponse: Decodable {
    let revision: WeekRevision?
}

struct WeekRevision: Decodable, Equatable {
    let date: String
    /// "pending", "applied" (or "kept", which the server does not show again).
    let status: String?
    let summary: String?
    let changes: [Change]?
    /// A step harder (src/week-revision.js levelStep): the level of the done
    /// workout's type before and after, for the bar over the change.
    var level: Level? = nil

    struct Level: Decodable, Equatable {
        let system: String
        let from: Double
        let to: Double
    }

    struct Change: Decodable, Equatable, Identifiable {
        let eventId: String
        let date: String
        let sport: String
        let from: Side?
        let to: Side?
        let reason: String?
        let applied: Bool?
        var id: String { eventId }
    }

    struct Side: Decodable, Equatable {
        let name: String?
        let minutes: Int?

        enum CodingKeys: String, CodingKey { case name, minutes }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            name = try? c.decodeIfPresent(String.self, forKey: .name)
            minutes = (try? c.decodeIfPresent(Double.self, forKey: .minutes)).flatMap { $0 }.map { Int($0.rounded()) }
        }
    }
}

/// GET /app/api/week-plan (src/week-planner.js): the week's plan with the
/// time per weekday, and the load the week aims for.
struct WeekPlanResponse: Decodable {
    let start: String?
    /// Kept whole: the editor changes a few keys and sends the object back.
    let prefs: JSONValue?
    let targets: Targets?
    /// Nastavení → Sporty k navrhování; nil when the athlete never chose.
    let sports: [String]?

    struct Targets: Decodable {
        let status: String?
        let target: Double?
        let committed: Double?
        let recovery: Bool?
    }
}

struct DayReviewResponse: Decodable {
    let reviews: [Entry]?

    struct Entry: Decodable {
        let review: Review?
        let error: String?
    }

    struct Review: Decodable {
        /// "go", "adjust", "rest" and the like.
        let verdict: String?
        let headline: String?
        let reasons: [String]?
        let changes: [Change]?
        let missing: String?
    }

    struct Change: Decodable, Hashable {
        let what: String?
        let why: String?
    }
}

struct PinnedExercises: Decodable {
    let pinned: [String]
}

struct FitnessInsights: Decodable {
    let cardioFocus: CardioFocus?
    let records: Records?
    /// Race times from the threshold pace, efforts and races from FTP (src/race-estimate.js).
    var estimates: Estimates? = nil

    struct Estimates: Decodable {
        let run: Run?
        let ride: Ride?
        var swim: Swim? = nil
    }

    /// The best 100, 200 and 400 m of the last 12 months (Intervals.icu pace curve).
    struct Swim: Decodable {
        let best: [SwimBest]
    }

    struct SwimBest: Decodable {
        let meters: Int
        let seconds: Int
        let per100: Double
    }

    struct Run: Decodable {
        let thresholdPace: Double?
        let races: [RunRace]
    }

    struct RunRace: Decodable {
        let km: Double
        let seconds: Int
        let pace: Double
    }

    struct Ride: Decodable {
        let ftp: Double?
        let efforts: [Effort]
        let races: [PlanRace?]?
    }

    struct Effort: Decodable {
        let minutes: Int
        let watts: Int
        let wkg: Double?
    }

    struct CardioFocus: Decodable {
        let days: Int?
        let activities: Int?
        let minutes: Int?
        let focus: String?
        let percent: Percent?
    }

    struct Percent: Decodable {
        let low: Double?
        let high: Double?
        let anaerobic: Double?
    }

    struct Records: Decodable {
        let strength: [Strength]?
        let cardio: [String: Record?]?
        let trends: Trends?
    }

    /// Records over a period (1, 3, 6 months, a year, all): the best value in
    /// it and the change against the best before it.
    struct Trends: Decodable {
        let periods: [String: Period]?
        let cardio: [String: Metric?]?
    }

    struct Period: Decodable {
        let kind: String?
        let label: String?
        let year: Int?
    }

    struct Metric: Decodable {
        let unit: String?
        let change: [String: Change?]?
    }

    /// basis "before": against the best before the period; "first": the
    /// period holds the first data, so the change means little.
    struct Change: Decodable {
        let value: Double?
        let date: String?
        let delta: Double?
        let basis: String?
    }

    struct Record: Decodable {
        let value: Double?
        let unit: String?
        let date: String?
        let name: String?
    }

    struct Strength: Decodable, Identifiable {
        let exercise: String
        let last: String?
        let e1rm: Lift?
        let heaviest: Lift?
        let setReps: Lift?
        let recent: [String]?
        var id: String { exercise }
    }

    struct Lift: Decodable {
        let value: Double?
        let date: String?
        let kg: Double?
        let reps: Double?
    }
}

extension APIClient {
    /// The coach's own word when several signs say to slow down (nil otherwise).
    func coachCheckIn() async throws -> CoachCheckIn.Advice? {
        let r: CoachCheckIn = try await get("/app/api/coach/check-in", cacheKey: CoachThings.key("check-in"))
        return r.advice
    }

    /// Hides one check-in advice until the signs change.
    func dismissAdvice(id: String) async throws {
        let _: JSONValue = try await send("/app/api/athlete-state", method: "POST", body: ["dismiss": JSONValue.string(id)])
    }

    /// The coach's own message the chat posts when it opens: "race-week",
    /// "week-summary" or "gap-checkin" (src/entrypoint.js). The new chat's id,
    /// nil when there was nothing to post (or it was posted before).
    func postedCoachChat(_ kind: String) async throws -> Int? {
        struct Posted: Decodable { let chatId: Int }
        struct Response: Decodable { let posted: Posted?; let question: Posted? }
        let r: Response = try await send("/app/api/coach/" + kind, method: "POST", body: JSONObject())
        return (r.posted ?? r.question)?.chatId
    }

    /// The chat with the week's summary, made now or before (`open`): nil when there is none
    /// (a week with nothing in it, or the athlete deleted the chat).
    func weekChat() async throws -> Int? {
        struct Posted: Decodable { let chatId: Int }
        struct Response: Decodable { let posted: Posted?; let pending: Bool? }
        for wait in [0, 2, 5] {
            // Another request is making it right now.
            if wait > 0 { try await Task.sleep(for: .seconds(wait)) }
            let r: Response = try await send("/app/api/coach/week-summary", method: "POST", body: ["open": JSONValue.bool(true)])
            if let id = r.posted?.chatId { return id }
            if r.pending != true { return nil }
        }
        throw URLError(.timedOut)
    }

    /// The card under the coach's Sunday message: the week from its Monday.
    func weekSummary(start: String) async throws -> WeekSummary {
        struct Response: Decodable { let summary: WeekSummary }
        let r: Response = try await get("/app/api/coach/week-summary?start=" + start)
        return r.summary
    }

    /// The Sunday message's next step (src/entrypoint.js, week-summary/next-week):
    /// "swap" moves a missed day in next week's proposal only, "keep" or "next_week"
    /// shows the proposal as it is. Free, no AI.
    func weekDraftStart(chatId: Int, decision: String, label: String, from: Int?, to: Int?) async throws -> WeekDraftReply {
        var body: [String: JSONValue] = ["chatId": .number(Double(chatId)), "decision": .string(decision), "userText": .string(label)]
        if let from, let to { body["swap"] = .object(["fromWeekday": .number(Double(from)), "toWeekday": .number(Double(to))]) }
        return try await send("/app/api/coach/week-summary/next-week", method: "POST", body: body)
    }

    /// Your week's "One focus for next week" (nil clears it); the coach keeps it in mind that week.
    func setWeekFocus(start: String, id: String?) async throws {
        let _: JSONValue = try await send("/app/api/coach/week-summary/focus", method: "POST", body: ["start": JSONValue.string(start), "id": id.map(JSONValue.string) ?? .null])
    }

    /// A quick change of the proposal: "lighter", "fewer_days" or "move_long".
    func weekDraftAdjust(draftId: Int, chip: String) async throws -> WeekDraftReply {
        try await send("/app/api/coach/week-summary/adjust", method: "POST", body: ["draftId": JSONValue.number(Double(draftId)), "chip": .string(chip)])
    }

    /// "Days I can't": the whole set of days, 0 = Monday, in place of the one before.
    func weekDraftAdjust(draftId: Int, cantDays: [Int]) async throws -> WeekDraftReply {
        try await send("/app/api/coach/week-summary/adjust", method: "POST",
                       body: ["draftId": JSONValue.number(Double(draftId)), "cantDays": .array(cantDays.map { .number(Double($0)) })])
    }

    /// "I can't on Tuesday" in the athlete's words; `understood` false when it says anything else.
    func weekDraftCannot(draftId: Int, text: String) async throws -> WeekDraftReply {
        try await send("/app/api/coach/week-summary/adjust", method: "POST",
                       body: ["draftId": JSONValue.number(Double(draftId)), "text": .string(text), "only": .string("cannot")])
    }

    /// The coach's own proposal for next week. `chat`: asked from the open chat, where
    /// the server also reads the athlete's state again before a later save.
    func weekProposal(chat: Bool = false) async throws -> WeekProposal {
        for wait in [6, 10, 0] {
            let r: WeekProposal = try await send("/app/api/coach/week-summary/proposal", method: "POST", body: ["chat": JSONValue.bool(chat)])
            guard r.pending == true, wait > 0 else { return r }
            try await Task.sleep(for: .seconds(wait))
        }
        return WeekProposal()
    }

    /// Writes the proposal to Training ("Save to Training"): session by session, so it gets longer than 30 s.
    func weekDraftConfirm(draftId: Int, label: String) async throws -> WeekDraftReply {
        try await send("/app/api/coach/week-summary/confirm", method: "POST", body: ["draftId": JSONValue.number(Double(draftId)), "userText": .string(label)], timeout: 90)
    }

    /// Puts back the plan from before "Save to Training".
    func weekDraftUndo(draftId: Int) async throws -> WeekDraftReply {
        try await send("/app/api/coach/week-summary/undo", method: "POST", body: ["draftId": JSONValue.number(Double(draftId))], timeout: 90)
    }

    /// The race week's cards (fuel, pacing); nil outside the race week.
    func raceWeek() async throws -> RaceWeek? {
        struct Response: Decodable { let raceWeek: RaceWeek? }
        let r: Response = try await get("/app/api/coach/race-week")
        return r.raceWeek
    }

    /// What the coach remembers about the athlete.
    func coachMemories() async throws -> [CoachMemory] {
        let r: CoachMemoriesResponse = try await get("/app/api/athlete-state")
        return r.memories ?? []
    }

    /// The whole memory screen: memories by group, Past, Recent chats and "Use memory".
    func coachMemoryScreen() async throws -> CoachMemoryScreen {
        try await get("/app/api/athlete-state")
    }

    /// Any change on the memory screen; answers the screen as the server keeps it.
    @discardableResult
    func changeMemoryScreen(_ body: [String: JSONValue]) async throws -> CoachMemoryScreen {
        try await send("/app/api/athlete-state", method: "POST", body: body)
    }

    @discardableResult
    func addMemory(_ text: String, group: String? = nil) async throws -> [CoachMemory] {
        var body: [String: JSONValue] = ["memory": .string(text)]
        if let group { body["group"] = .string(group) }
        return try await changeMemories(body)
    }

    @discardableResult
    func editMemory(from: String, to: String) async throws -> [CoachMemory] {
        try await changeMemories(["edit": .object(["from": .string(from), "to": .string(to)])])
    }

    /// toPast: "no longer true" about a pain keeps it under Past; without it the memory is erased.
    @discardableResult
    func forgetMemory(_ text: String, toPast: Bool = false) async throws -> [CoachMemory] {
        try await changeMemories(["forget": .string(text), "toPast": .bool(toPast)])
    }

    /// A passing memory still holds: the coach asks again in two weeks.
    @discardableResult
    func keepMemory(_ text: String) async throws -> [CoachMemory] {
        try await changeMemories(["keep": .string(text)])
    }

    /// The coach's push "… vyměním za lehkou jízdu 60 min?": "swap" or "keep".
    /// Answers the easy session put in its place.
    func answerCoachNudge(date: String, decision: String) async throws -> CoachNudge? {
        struct Response: Decodable { let nudge: CoachNudge? }
        let r: Response = try await send("/app/api/coach/nudge", method: "POST", body: ["date": JSONValue.string(date), "decision": .string(decision)])
        return r.nudge
    }

    /// "Vrátit původní" of the plans the coach eased this morning, in Wahoo
    /// and Intervals.icu too (POST /app/api/coach/eased).
    func restoreEasedPlans() async throws {
        struct Response: Decodable { let status: String? }
        let _: Response = try await send("/app/api/coach/eased", method: "POST", body: ["action": JSONValue.string("restore")])
    }

    /// The answer to "Still tired?" before the session: "better", "lighter" or
    /// "keep" (POST /app/api/coach/tired). Go lighter eases today's rides, runs and swims.
    func answerTired(_ answer: String) async throws {
        struct Response: Decodable { let status: String? }
        let _: Response = try await send("/app/api/coach/tired", method: "POST", body: ["answer": JSONValue.string(answer)])
    }

    /// How a session back from Sick felt: "fine", "hard" or "symptoms"
    /// (POST /app/api/coach/return). The message when the plan paused again.
    func answerReturn(_ answer: String) async throws -> String? {
        struct Response: Decodable { let status: String?; let message: String? }
        let r: Response = try await send("/app/api/coach/return", method: "POST", body: ["answer": JSONValue.string(answer)])
        return r.message
    }

    private func changeMemories(_ body: [String: JSONValue]) async throws -> [CoachMemory] {
        let r: CoachMemoriesResponse = try await send("/app/api/athlete-state", method: "POST", body: body)
        return r.memories ?? []
    }

    /// The sessions the coach would put into the rest of the week.
    /// With `replanFrom` the proposal counts the planned workouts from that day on
    /// as gone (Vygenerovat plán deletes them only once it has the new ones); with
    /// `replanDays` only those days' ones, and the answer says what that touches.
    func weekProposal(start: String, replanFrom: String? = nil, replanDays: [String]? = nil) async throws -> WeekProposalResponse {
        var body: JSONObject = ["start": .string(start)]
        if let replanDays { body["replan"] = .array(replanDays.map { .string($0) }) } else if let replanFrom { body["replan"] = .string(replanFrom) }
        return try await send("/app/api/coach/week", method: "POST", body: body)
    }

    /// Generate's workouts in place of the days' old ones, all or nothing (src/week-save.js).
    /// The requestId keeps one week when it goes out twice, so a lost answer asks once more.
    /// Returns how many went in: a gym with sets in it already stays, and its new one is left out.
    @discardableResult
    func saveWeek(add: [JSONObject], remove: [JSONObject]) async throws -> Int {
        let body: JSONObject = ["add": .array(add.map { .object($0) }), "remove": .array(remove.map { .object($0) }),
                                "requestId": .string(UUID().uuidString)]
        do {
            let r: WeekSaved = try await send("/app/api/coach/week-save", method: "POST", body: body, timeout: 90)
            return r.saved
        } catch let error as URLError where [.networkConnectionLost, .timedOut].contains(error.code) {
            // Still being saved (503): the second answer comes a moment later.
            try await Task.sleep(for: .seconds(3))
            let r: WeekSaved = try await send("/app/api/coach/week-save", method: "POST", body: body, timeout: 90)
            return r.saved
        }
    }
    private struct WeekSaved: Decodable { let saved: Int }

    /// The usual week's plan, or with `start` the plan of that one week.
    func weekPlan(start: String?) async throws -> WeekPlanResponse {
        try await get("/app/api/week-plan" + (start.map { "?start=" + $0 } ?? ""), cacheKey: Self.weekPlanKey(start))
    }

    /// The week at the end, so SnapshotCache.prune drops old weeks.
    static func weekPlanKey(_ start: String?) -> String { "week-plan-" + (start ?? "usual") }

    /// The plan as last loaded, from the phone (SnapshotCache).
    func keptWeekPlan(start: String?) -> WeekPlanResponse? {
        SnapshotCache.load(WeekPlanResponse.self, key: Self.weekPlanKey(start))?.value
    }

    /// Saves the plan (days, roles and time per weekday): for one week with
    /// `start`, else as the usual week.
    @discardableResult
    func saveWeekPlan(start: String?, prefs: JSONValue) async throws -> WeekPlanResponse {
        let saved: WeekPlanResponse = try await send("/app/api/week-plan" + (start.map { "?start=" + $0 } ?? ""), method: "POST", body: prefs)
        forgetKeptWeekPlans(start)
        return saved
    }

    /// After a save the kept copies are old: the next open shows the server's plan, not the one before the save.
    private func forgetKeptWeekPlans(_ start: String?) {
        SnapshotCache.remove(key: Self.weekPlanKey(nil))
        if start != nil { SnapshotCache.remove(key: Self.weekPlanKey(start)) }
    }

    /// Drops one week's own plan, so the usual week applies again.
    @discardableResult
    func resetWeekPlan(start: String) async throws -> WeekPlanResponse {
        let reset: WeekPlanResponse = try await send("/app/api/week-plan?start=" + start, method: "DELETE", body: JSONObject())
        forgetKeptWeekPlans(start)
        return reset
    }

    /// One planned ride or run of the week: the coach's pick for its day and length.
    func generateWorkout(date: String, sport: String, minutes: Int?, environment: String?) async throws -> GeneratedWorkout {
        var body: JSONObject = ["date": .string(date), "sport": .string(sport), "environment": .string(environment ?? "auto")]
        if let minutes { body["availabilityMinutes"] = .number(Double(minutes)) }
        return try await send("/app/api/workouts/generate", method: "POST", body: body)
    }

    /// One session of the week plan: its kind (`focus`, src/week-ai.js FOCUS_OF)
    /// and length as the athlete or the AI chose them, or an existing workout
    /// made `resizeTo` minutes long.
    func generateWeekSession(date: String, sport: String, minutes: Int, environment: String?, focus: String?,
                             insisted: Bool = false, resize workoutId: String? = nil) async throws -> GeneratedWorkout {
        var body: JSONObject = ["date": .string(date), "sport": .string(sport), "environment": .string(environment ?? "auto"),
                                "availabilityMinutes": .number(Double(minutes)), "userInitiated": .bool(true)]
        if let focus { body["focus"] = .string(focus) }
        if insisted { body["insisted"] = .bool(true) }
        if let workoutId { body["workoutId"] = .string(workoutId); body["resizeTo"] = .number(Double(minutes)) }
        return try await send("/app/api/workouts/generate", method: "POST", body: body)
    }

    /// "Revize po tréninku": the coach's changes to the next sessions after
    /// today's (or a waiting yesterday's) ride or run; nil when there is none.
    func weekRevision() async throws -> WeekRevision? {
        let r: WeekRevisionResponse = try await get("/app/api/coach/revision", cacheKey: CoachThings.key("revision"))
        return r.revision
    }

    /// "Upravit" (apply) or "Nechat" (keep).
    func decideRevision(date: String, apply: Bool) async throws -> WeekRevision? {
        let r: WeekRevisionResponse = try await send("/app/api/coach/revision", method: "POST",
                                                     body: ["date": JSONValue.string(date), "decision": .string(apply ? "apply" : "keep")])
        return r.revision
    }

    /// The AI's review of a day: what to keep, what to change and why.
    func reviewDay(date: String) async throws -> DayReviewResponse.Review {
        let r: DayReviewResponse = try await send("/app/api/coach/review", method: "POST", body: ["date": JSONValue.string(date)])
        if let review = r.reviews?.first?.review { return review }
        throw APIError.message(r.reviews?.first?.error ?? L10n.tr("Kouč den nezhodnotil."))
    }

    func fitnessInsights() async throws -> FitnessInsights {
        try await get("/app/api/fitness-insights", cacheKey: "fitness-insights")
    }

    /// Rekordy: the exercises pinned to the top, at most five.
    func pinnedExercises() async throws -> [String] {
        let r: PinnedExercises = try await get("/app/api/gym/pinned")
        return r.pinned
    }

    func savePinnedExercises(_ names: [String]) async throws {
        let _: PinnedExercises = try await send("/app/api/gym/pinned", method: "PUT", body: ["pinned": names])
    }
}

/// Welcome back after a training gap (src/coach-gap-checkin.js welcomeBack,
/// Petr 2026-11-26): one question per gap with our statuses in a fixed order,
/// none preselected, and the easier week after "Took a break" of 14 days or more.
struct WelcomeBack: Decodable, Identifiable {
    struct Answer: Decodable, Hashable { let id: String; let label: String }
    let key: String
    let days: Int
    var ended: Bool? = nil
    let title: String
    let text: String
    let answers: [Answer]
    var outcomes: String? = nil
    var later: String? = nil
    var note: String? = nil
    var id: String { key }
}

/// The plan's sessions from today with the R2 changes; `was` is the plan's own.
struct EasierWeek: Decodable, Equatable {
    struct Row: Decodable, Equatable, Hashable {
        struct Was: Decodable, Equatable, Hashable { let name: String?; let minutes: Int? }
        let date: String
        let sport: String?
        let name: String?
        let minutes: Int?
        var was: Was? = nil
    }
    let rows: [Row]
    let minutes: Int
    let planMinutes: Int
}

extension APIClient {
    /// The question after a gap, or nil (GET /app/api/coach/welcome-back); the
    /// week comes along when a Rest with an end date ended (no question then).
    func welcomeBack() async throws -> (WelcomeBack?, EasierWeek?) {
        struct Response: Decodable { let question: WelcomeBack?; let week: EasierWeek? }
        let r: Response = try await get("/app/api/coach/welcome-back")
        return (r.question, r.week)
    }

    /// Saves the answer once per gap: elsewhere, break, sick, injured, later or keep.
    func answerWelcomeBack(_ answer: String) async throws -> (String?, EasierWeek?) {
        struct Response: Decodable { let coach: String?; let week: EasierWeek? }
        let r: Response = try await send("/app/api/coach/welcome-back", method: "POST", body: ["answer": JSONValue.string(answer)])
        return (r.coach, r.week)
    }
}
