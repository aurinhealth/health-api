import Foundation

// A saved gym plan without its Intervals.icu event (POST /app/api/gym):
// cancel it, put it back, move it to another day. A session that is an
// Intervals.icu event goes through movePlanned / deletePlanned instead.
extension APIClient {
    /// The plan and the logged sets stay saved; the session leaves the week.
    func cancelGym(date: String) async throws {
        let _: JSONValue = try await send("/app/api/gym", method: "POST",
                                          body: ["date": JSONValue.string(date), "action": .string("cancel")])
    }

    /// Zahodit trénink: the plan, its Intervals.icu event and the logged sets
    /// leave the day.
    func discardGym(date: String) async throws {
        let _: JSONValue = try await send("/app/api/gym", method: "POST",
                                          body: ["date": JSONValue.string(date), "action": .string("discard")])
    }

    func uncancelGym(date: String) async throws {
        let _: JSONValue = try await send("/app/api/gym", method: "POST",
                                          body: ["date": JSONValue.string(date), "action": .string("uncancel")])
    }

    /// To today or later; the server refuses (409) a plan with logged sets or a day that has its own plan unless overwrite is true.
    /// back: the undo of a missed session's move, to its past day.
    /// Returns the server's note when the Intervals.icu calendar kept the old day (stayed), else nil.
    @discardableResult
    func moveGym(from: String, to: String, overwrite: Bool = false, back: Bool = false) async throws -> String? {
        var body: JSONObject = ["date": JSONValue.string(from), "action": .string("move"), "to": .string(to)]
        if overwrite { body["overwrite"] = .bool(true) }
        if back { body["back"] = .bool(true) }
        let answer: JSONValue = try await send("/app/api/gym", method: "POST", body: body)
        return Self.calendarNote(answer)
    }

    /// Two gym days trade their plans and strength events (src/routes-gym.js action "swap").
    @discardableResult
    func swapGym(from: String, to: String) async throws -> String? {
        let body: JSONObject = ["date": .string(from), "action": .string("swap"), "to": .string(to)]
        let answer: JSONValue = try await send("/app/api/gym", method: "POST", body: body)
        return Self.calendarNote(answer)
    }

    /// The server's message only when the move missed the Intervals.icu calendar (Astra check of 677).
    static func calendarNote(_ answer: JSONValue) -> String? {
        guard case .object(let o) = answer, case .bool(true)? = o["stayed"] else { return nil }
        return o["message"]?.string
    }
}

// MARK: - Feedback (POST /app/api/feedback/exercise and /workout, src/exercise-feedback.js)

/// How well a generated workout fitted: "good", "ok" or "bad", with an optional note.
struct WorkoutRating: Decodable, Equatable {
    let date: String
    let sessionId: String
    let sport: String?
    let rating: String
    let text: String?
}

extension APIClient {
    /// Thumbs up (true), down (false) or none (nil) per exercise; the gym plans
    /// leave out the disliked ones.
    func rateExercises(_ items: [(exercise: String, liked: Bool?)]) async throws {
        let list: [JSONValue] = items.map { (item: (exercise: String, liked: Bool?)) -> JSONValue in
            let liked: JSONValue = item.liked.map { JSONValue.bool($0) } ?? JSONValue.null
            return JSONValue.object(["exercise": JSONValue.string(item.exercise), "liked": liked])
        }
        let _: JSONValue = try await send("/app/api/feedback/exercise", method: "POST", body: ["items": JSONValue.array(list)])
        Self.forgetGymLists()
    }

    func rateWorkout(date: String, sessionId: String, sport: String, rating: String, text: String) async throws {
        let body: JSONObject = ["date": .string(date), "sessionId": .string(sessionId), "sport": .string(sport),
                                "rating": .string(rating), "text": .string(text)]
        let _: JSONValue = try await send("/app/api/feedback/workout", method: "POST", body: body)
    }

    func workoutRatings(date: String) async throws -> [WorkoutRating] {
        struct Response: Decodable { let ratings: [WorkoutRating]? }
        let r: Response = try await get("/app/api/feedback/workout?date=" + date)
        return r.ratings ?? []
    }
}
