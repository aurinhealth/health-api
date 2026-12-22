import Foundation

// The gym builder, equipment, the workout library, drinks and the first setup.
extension APIClient {
    // MARK: Equipment

    func gymEquipment() async throws -> GymEquipment {
        try await get("/app/api/gym/equipment", cacheKey: "gym-equipment")
    }

    func saveGymEquipment(equipment: String, stations: [String], gymName: String, gymUrl: String, dumbbellWeights: [Double] = []) async throws -> GymEquipment {
        defer { Self.forgetGymLists() }
        return try await send("/app/api/gym/equipment", method: "POST",
                       body: ["equipment": JSONValue.string(equipment), "stations": .array(stations.map { .string($0) }),
                              "gymName": .string(gymName), "gymUrl": .string(gymUrl),
                              "dumbbellWeights": .array(dumbbellWeights.map { .number($0) })])
    }

    /// All the saved places and the one the plan follows.
    func saveGymPlaces(_ places: [GymPlace], active: String) async throws -> GymEquipment {
        defer { Self.forgetGymLists() }
        return try await send("/app/api/gym/equipment", method: "POST",
                       body: ["places": JSONValue.array(places.map(\.json)), "activePlace": .string(active)])
    }

    /// AI reads photos of the gym (JPEG) or its web page and picks the stations.
    func detectGymEquipment(photos: [Data], url: String) async throws -> GymDetectResult {
        var body: JSONObject = ["images": .array(photos.map { .string("data:image/jpeg;base64," + $0.base64EncodedString()) })]
        if !url.isEmpty { body["url"] = .string(url) }
        return try await send("/app/api/gym/equipment/detect", method: "POST", body: body, timeout: 180)
    }

    // MARK: Muscles

    /// Trénink → Svaly: how tired each muscle is and when it is rested (src/muscle-fatigue.js).
    func muscles() async throws -> MuscleFatigue {
        try await get("/app/api/muscles", cacheKey: "muscles")
    }

    /// Svaly → one muscle: strength over 8 weeks and how often (src/muscle-detail.js).
    func muscleDetail(id: String) async throws -> MuscleDetailData {
        try await get("/app/api/muscles/detail?id=" + (id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? id))
    }

    // MARK: Activity type

    /// Every sport a done activity can be (src/activity-type.js).
    func activityTypes() async throws -> [ActivityTypeOption] {
        let r: ActivityTypesResponse = try await get("/app/api/activity/types", cacheKey: "activity-types")
        return r.types ?? []
    }

    /// The list as last loaded, from the phone (SnapshotCache).
    func keptActivityTypes() -> [ActivityTypeOption]? {
        SnapshotCache.load(ActivityTypesResponse.self, key: "activity-types")?.value.types
    }

    /// Another type for a done activity; Intervals.icu gets it too.
    func changeActivityType(id: String, type: String) async throws -> ActivityTypeChange {
        try await send("/app/api/activity/type", method: "POST", body: ["id": JSONValue.string(id), "type": .string(type)])
    }

    // MARK: Calories and deleting (src/activity-edits.js)

    /// Where a done activity can be deleted: "app" (everywhere the app put it),
    /// "intervals" (here, or in Intervals.icu too) or "watch" (here only).
    func activityDeleteOptions(id: String) async throws -> ActivityDeleteOptions {
        try await get("/app/api/activity/delete?id=" + (id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? id))
    }

    func deleteActivity(id: String, everywhere: Bool) async throws {
        let _: JSONValue = try await send("/app/api/activity/delete", method: "POST", body: ["id": JSONValue.string(id), "everywhere": .bool(everywhere)])
    }

    /// The calories Aurin counts for a done activity; nil goes back to the device's.
    func setActivityKcal(id: String, kcal: Int?) async throws {
        let value: JSONValue = kcal.map { JSONValue.number(Double($0)) } ?? .null
        let _: JSONValue = try await send("/app/api/activity/kcal", method: "POST", body: ["id": JSONValue.string(id), "kcal": value])
    }

    /// Two devices' records of one workout as one (src/workout-merge.js): the
    /// record whose calories and heart rate stay, and the time ("both" or a record's id).
    func mergeWorkouts(ids: [String], energy: String, span: String) async throws {
        let _: JSONValue = try await send("/app/api/activity/merge", method: "POST",
                                          body: ["ids": JSONValue.array(ids.map { .string($0) }), "energy": .string(energy), "span": .string(span)])
    }

    /// The two stay apart; the proposal does not come back.
    func keepWorkoutsApart(ids: [String]) async throws {
        let _: JSONValue = try await send("/app/api/activity/merge", method: "POST", body: ["ids": JSONValue.array(ids.map { .string($0) }), "separate": .bool(true)])
    }

    // MARK: Exercises and the AI builder

    private struct ExercisesResponse: Decodable { let exercises: [GymCatalogExercise]? }
    private static let exercisesKey = "gym-exercises-2"

    /// The exercise list of the gym. The copy on the phone answers at once and
    /// is refreshed behind (at most once a minute); without one, the server.
    /// Petr 2026-12-10: no spinner on a swap or in the library.
    func gymExercises() async throws -> [GymCatalogExercise] {
        if let kept = SnapshotCache.load(ExercisesResponse.self, key: Self.exercisesKey), let list = kept.value.exercises, !list.isEmpty {
            if Date().timeIntervalSince(kept.savedAt) > 60 {
                Task.detached { [self] in let _: ExercisesResponse? = try? await get("/app/api/gym/exercises", cacheKey: Self.exercisesKey) }
            }
            return list
        }
        let r: ExercisesResponse = try await get("/app/api/gym/exercises", cacheKey: Self.exercisesKey)
        return r.exercises ?? []
    }

    /// A new gym, new equipment or a thumb or pain on an exercise: the kept lists are out of date.
    static func forgetGymLists() {
        SnapshotCache.remove(key: exercisesKey)
        SnapshotCache.remove(key: "gym-equipment")
    }

    /// Muscle group id → weight for each exercise (the body figure).
    func gymMuscles(names: [String]) async throws -> [String: [String: Double]] {
        struct Response: Decodable { let muscles: [String: [String: Double]]? }
        let list = String(data: try JSONEncoder().encode(names), encoding: .utf8) ?? "[]"
        let r: Response = try await get("/app/api/gym/muscles?names=" + Self.query(list))
        return r.muscles ?? [:]
    }

    /// A proposal for the day (not saved): the length, and either a focus
    /// ("upper", "lower") or 1–5 muscle groups to work.
    /// fromWeek: the focus is the week plan's role ("Posilovna, s rezervou"),
    /// which keeps a full body with lighter legs, not the athlete's "upper body".
    /// gymDays and weekSessions: the week plan's other gym days (all of their
    /// dates, and the rows of those built so far), so the days follow on from
    /// each other instead of repeating one session.
    func previewGym(date: String, minutes: Int, focus: String?, muscles: [String], fromWeek: Bool = false,
                    gymDays: [String] = [], weekSessions: [(date: String, rows: [[JSONValue]])] = [],
                    autoLength: Bool = false, usualMinutes: Int? = nil, avoidExercises: [String] = []) async throws -> GymProposal {
        var body: JSONObject = ["date": .string(date), "durationMinutes": .number(Double(minutes)), "preview": .bool(true), "userInitiated": .bool(true)]
        // The quick workout from Svaly: the server takes the usual length, capped by the day's free time.
        if autoLength {
            body["durationMinutes"] = nil
            body["autoLength"] = .bool(true)
            if let usualMinutes { body["usualMinutes"] = .number(Double(usualMinutes)) }
        }
        if !gymDays.isEmpty { body["gymDays"] = .array(gymDays.map { .string($0) }) }
        if !weekSessions.isEmpty {
            body["weekSessions"] = .array(weekSessions.map { .object(["date": .string($0.date), "rows": .array($0.rows.map { .array($0) })]) })
        }
        // "Jiný návrh": the exercises shown so far come last where there is another choice.
        if !avoidExercises.isEmpty { body["avoidExercises"] = .array(avoidExercises.suffix(60).map { .string($0) }) }
        if !muscles.isEmpty { body["focusMuscles"] = .array(muscles.map { .string($0) }) }
        else if let focus { body["focus"] = .string(focus); if fromWeek { body["focusSource"] = .string("week") } }
        let r: GymPreviewResponse = try await send("/app/api/gym/generate", method: "POST", body: body)
        guard let plan = r.plan else { throw APIError.message(r.message ?? L10n.tr("Trénink se nepodařilo sestavit.")) }
        return GymProposal(draftId: r.draftId, planName: plan.planName ?? "Silový trénink", rationale: plan.rationale, rows: plan.rows, muscles: r.muscles ?? [:], minutes: r.minutes)
    }

    /// The AI changes the proposal by the athlete's words ("bez dřepů, víc ramen").
    /// minutes: the session's length, which the changed plan must still fit.
    func adjustGym(rows: [[JSONValue]], request: String, minutes: Int? = nil) async throws -> (rows: [[JSONValue]], answer: String?, muscles: [String: [String: Double]]) {
        var body: JSONObject = ["rows": JSONValue.array(rows.map { .array($0) }), "request": .string(request)]
        if let minutes { body["minutes"] = .number(Double(minutes)) }
        let r: GymAdjustResponse = try await send("/app/api/gym/adjust", method: "POST", body: body)
        return (r.rows ?? rows, r.answer, r.muscles ?? [:])
    }

    /// Saves the proposal as the day's plan (and to Intervals.icu).
    func confirmGym(draftId: Int, rows: [[JSONValue]]) async throws {
        let _: JSONValue = try await send("/app/api/gym/confirm", method: "POST",
                                          body: ["draftId": JSONValue.number(Double(draftId)), "rows": .array(rows.map { .array($0) })])
    }

    // MARK: Workout library

    /// The ride or run library: a length with its ± tolerance, the type and a
    /// difficulty band (1–10, src/workout-model.js difficultyFromStructure).
    func searchWorkouts(sport: String, minutes: Int?, tolerance: Int? = nil, system: String?, indoor: Bool,
                        difficulty: ClosedRange<Double>? = nil) async throws -> WorkoutSearchResponse {
        try await get("/app/api/workouts/search?" + libraryQuery(sport: sport, minutes: minutes, tolerance: tolerance, system: system,
                                                                 indoor: indoor, difficulty: difficulty) + "&limit=40")
    }

    /// The AI's own workout for the same filters, when the library has few of
    /// the chosen type (the search's `compose`). The same choice on the same
    /// day gives the same workout; a higher variant asks for another.
    func composeWorkout(sport: String, minutes: Int?, tolerance: Int? = nil, system: String?, indoor: Bool,
                        difficulty: ClosedRange<Double>? = nil, variant: Int) async throws -> ComposedWorkout {
        try await send("/app/api/workouts/compose?" + libraryQuery(sport: sport, minutes: minutes, tolerance: tolerance, system: system,
                                                                  indoor: indoor, difficulty: difficulty) + "&variant=\(variant)",
                       method: "POST", body: JSONObject(), timeout: 90)
    }

    /// The coach changes a library ride or run in the athlete's own words
    /// (Knihovna → About this workout); the new version is a workout of its own.
    func editWorkout(id: String, request: String, sport: String, indoor: Bool) async throws -> EditedWorkout {
        try await send("/app/api/workouts/edit?sport=" + sport + "&environment=" + (indoor ? "indoor" : "outdoor"),
                       method: "POST", body: ["workoutId": id, "request": request], timeout: 90)
    }

    private func libraryQuery(sport: String, minutes: Int?, tolerance: Int?, system: String?, indoor: Bool,
                              difficulty: ClosedRange<Double>?) -> String {
        var query = "sport=" + sport + "&environment=" + (indoor ? "indoor" : "outdoor")
        if let minutes { query += "&duration=\(minutes)" }
        if let tolerance, minutes != nil { query += "&durationTolerance=\(tolerance)" }
        if let system { query += "&system=" + system }
        if let difficulty { query += "&minDifficulty=\(difficulty.lowerBound)&maxDifficulty=\(difficulty.upperBound)" }
        return query
    }

    /// The coach's workout for today (POST /app/api/workouts/generate): the
    /// library workout that fits the readiness, load and week plan best.
    /// Another variant gives the next of its few best picks. The first pick
    /// of today is the AI's among the safe candidates (ai-workout-pick.js).
    /// background: the coach may write its own after the answer (aiPending).
    func generateWorkout(sport: String, minutes: Int?, indoor: Bool, variant: Int, background: Bool = false) async throws -> GeneratedWorkout {
        var body: JSONObject = ["date": .string(AppModel.localDate(Date())), "sport": .string(sport),
                                "environment": .string(indoor ? "indoor" : "outdoor"), "variant": .number(Double(variant)), "ai": .bool(true)]
        if background { body["background"] = .bool(true) }
        if let minutes { body["availabilityMinutes"] = .number(Double(minutes)); body["userInitiated"] = .bool(true) }
        return try await send("/app/api/workouts/generate", method: "POST", body: body)
    }

    /// Returns the calendar's event id ("planned:local-…"), when the server says.
    /// time: "HH:MM" chosen in the week plan; nil for the day without a time.
    @discardableResult
    /// Knihovna → Tri: the bricks, their steps for the trainer or outside.
    func libraryBricks(indoor: Bool) async throws -> [LibraryBrick] {
        let r: BricksResponse = try await get("/app/api/workouts/bricks?environment=" + (indoor ? "indoor" : "outdoor"))
        return r.bricks
    }

    /// "Add to plan" under the coach's load sentence (src/load-advice.js):
    /// one easy endurance session of the sport on the day, written now.
    func addEasySession(sport: String, date: String) async throws {
        let r: JSONValue = try await send("/app/api/workouts/add-easy", method: "POST",
                                          body: ["sport": JSONValue.string(sport), "date": .string(date)])
        // Saving to the calendar can fail with 200 and its reason (scheduleWorkoutInIntervals).
        if case .object(let o) = r, o["status"]?.string == "error" {
            throw APIError.message(o["message"]?.string ?? L10n.tr("Nepodařilo se uložit."))
        }
    }

    func scheduleWorkout(id: String, date: String, indoor: Bool, time: String? = nil) async throws -> String? {
        var body: JSONObject = ["workoutId": .string(id), "date": .string(date), "confirm": .bool(true),
                                "environment": .string(indoor ? "indoor" : "outdoor")]
        if let time { body["startTime"] = .string(time) }
        let r: JSONValue = try await send("/app/api/workouts/schedule", method: "POST", body: body)
        guard case .object(let o) = r else { return nil }
        return o["eventId"]?.string
    }

    /// One session right after another of the same day (after: its event id),
    /// or done separately again (after nil). src/planned-links.js.
    func linkPlanned(eventId: String, after: String?) async throws {
        let _: JSONValue = try await send("/app/api/planned/link", method: "POST",
                                          body: ["eventId": .string(eventId), "after": after.map { JSONValue.string($0) } ?? .null])
    }

    // MARK: Drinks

    func deleteFluid(id: Int) async throws {
        let _: JSONValue = try await send("/app/api/fluids?id=\(id)", method: "DELETE", body: JSONObject())
    }

    // MARK: First setup

    func onboarding() async throws -> OnboardingStatus {
        try await get("/app/api/onboarding")
    }

    func onboardingCompleted() async throws -> Bool {
        try await onboarding().completed ?? false
    }

    func completeOnboarding(profile: JSONObject, weightKg: Double?, training: JSONObject) async throws {
        var body: JSONObject = ["profile": .object(profile), "training": .object(training)]
        if let weightKg { body["weightKg"] = .number(weightKg) }
        let _: JSONValue = try await send("/app/api/onboarding", method: "POST", body: body)
    }
}

// The training calendar and drinks changed afterwards.
extension APIClient {
    func trainingCalendar(start: String, end: String) async throws -> TrainingCalendar {
        try await get("/app/api/training/calendar?start=" + start + "&end=" + end)
    }

    /// Your training grid: the year's days with what was done.
    func trainingYear(_ year: Int) async throws -> TrainingYear {
        try await get("/app/api/training/year?year=" + String(year))
    }

    func updateFluid(id: Int, ml: Int, kind: String) async throws {
        let _: JSONValue = try await send("/app/api/fluids", method: "PATCH",
                                          body: ["id": JSONValue.number(Double(id)), "ml": .number(Double(ml)), "kind": .string(kind)])
    }
}

private struct ActivityTypesResponse: Decodable { let types: [ActivityTypeOption]? }
