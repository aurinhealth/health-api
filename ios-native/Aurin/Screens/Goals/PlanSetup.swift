import SwiftUI

/// What a plan starts with, while it is being previewed: the start, the days,
/// the race and the goal time. Every change loads the preview again
/// (GET /app/api/plans/preview); "Start plan" sends it (POST /app/api/plans).
@MainActor @Observable
final class PlanSetup {
    let pick: PlanPick
    let template: TrainingPlans.Template
    var preview: PlanPreview?
    /// The server's reason why this race can't be prepared for (too close, too far).
    var blocked: String?
    var failed = false
    var busy = false
    /// Saving an hour for the FTP test.
    private(set) var makingRoom = false
    var error: String?
    /// The day the athlete chose to start; nil: the plan's own.
    var start: String?
    var days: [Int] = []
    /// The days picked by hand; until then the plan picks them.
    var ownDays = false
    /// Rides, runs or swims a week, or gym sessions; nil: the plan's usual.
    var count: Int?
    var sports: [String]
    var raceDate: String?
    /// The goal time over the race's own length.
    var target: Int?
    /// The gym plan to start beside this one.
    var gymPlan: TrainingPlans.Template?
    /// The plan runs; what comes after it (the race, the goal, the gym plan) may still wait for the network.
    private(set) var started = false
    /// Counts saved times for training: the preview loads again.
    var timeSaved = 0

    var gym: Bool { template.sport == "gym" }
    var multi: Bool { template.sport == "triathlon" }

    init(pick: PlanPick, template: TrainingPlans.Template, preview: PlanPreview? = nil) {
        self.pick = pick
        self.template = template
        self.preview = preview
        days = preview?.days ?? []
        sports = !pick.sports.isEmpty ? pick.sports : preview?.sports ?? Array((template.sports ?? []).prefix(2))
        raceDate = pick.race?.date
        target = pick.race?.target
    }

    /// The race's length the plan prepares for.
    var planKm: Double? { template.race.map { RaceDraft.planKm(pick.race?.km, options: $0.options, usual: $0.km) } }

    /// The goal time over the plan's own length, at the same pace.
    var planTarget: Int? {
        guard let target else { return nil }
        guard let own = pick.race?.km, own > 0, let planKm else { return target }
        return min(86_400, max(600, Int((Double(target) * planKm / own).rounded())))
    }

    /// A race without a day yet, and no plan without a race asked for.
    var waiting: Bool { pick.race != nil && raceDate == nil }

    var key: String {
        [start ?? "", ownDays ? days.map(String.init).joined(separator: ",") : "", String(count ?? 0), sports.joined(separator: ","), raceDate ?? "", String(planTarget ?? 0), String(timeSaved)].joined(separator: "|")
    }

    func load(_ api: APIClient) async {
        guard !waiting else { return }
        do {
            let fresh = try await api.trainingPlanPreview(templateId: template.id, startDate: template.race == nil ? start : nil, days: !multi && ownDays && !days.isEmpty ? days : nil,
                                                          raceDate: raceDate, raceKm: planKm, targetSeconds: planTarget, count: !gym && !multi && !ownDays ? count : nil,
                                                          perWeek: gym ? count : nil, sports: template.choose == true ? sports : nil, first: true)
            preview = fresh
            if !ownDays { days = fresh.days }
            failed = false
            blocked = nil
        } catch APIError.planRefused(let text) where raceDate != nil {
            // The server's own words are about the race: too close or too far.
            blocked = text
            failed = false
        } catch is CancellationError {
        } catch let problem as URLError where problem.code == .cancelled {
        } catch {
            failed = true
            blocked = nil
        }
    }

    /// An hour for the FTP test on that day, the other days as they are, then the preview again. The usual week gets it;
    /// a first week with its own time (or shift work, two weeks in turn) only that week.
    func makeRoom(_ day: PlanPreview.TestRoom.Day, _ api: APIClient) async {
        guard let preview, let room = preview.testRoom, !busy, !makingRoom else { return }
        makingRoom = true
        defer { makingRoom = false }
        do {
            let monday = Self.firstMonday(preview), prefs = try await api.weekPlan(start: monday).prefs
            if let minutes = Self.minutes(WeekPlanPrefs.minutes(prefs), on: day.day, needed: room.needed) {
                let days = WeekPlanPrefs.days(prefs).map { Array($0.prefix(WeekPlanPrefs.maxPerDay)) }
                try await api.saveWeekPlan(start: Self.ownWeek(prefs) ? monday : nil,
                                           prefs: WeekPlanPrefs.edited(prefs, minutes: minutes, days: days, weeklyActivities: WeekPlanPrefs.weeklyActivities(prefs)))
            }
            if let plan = day.plan { ownDays = true; days = plan; count = nil }
            error = nil
            await load(api)
        } catch { self.error = error.localizedDescription }
    }

    /// The week's minutes with enough on that day; nil when it has enough or no limit.
    static func minutes(_ minutes: [Int], on day: Int, needed: Int) -> [Int]? {
        guard minutes.indices.contains(day), minutes[day] >= 0, minutes[day] < needed else { return nil }
        var next = minutes
        next[day] = needed
        return next
    }

    /// The week keeps its own time: set for it alone, or one of two weeks in turn.
    static func ownWeek(_ prefs: JSONValue?) -> Bool {
        WeekPlanPrefs.source(prefs) == "week" || WeekPlanPrefs.object(prefs)["alternate"]?.string?.isEmpty == false
    }

    var body: JSONObject {
        var body: JSONObject = ["action": .string("start"), "templateId": .string(template.id)]
        if !multi, !days.isEmpty { body["days"] = .array(days.map { .number(Double($0)) }) }
        if template.choose == true { body["sports"] = .array(sports.map { .string($0) }) }
        if gym, let n = count ?? preview?.gym?.perWeek { body["perWeek"] = .number(Double(n)) }
        if template.race != nil {
            if let raceDate { body["raceDate"] = .string(raceDate) }
            if let planKm { body["raceKm"] = .number(planKm) }
            if let planTarget { body["targetSeconds"] = .number(Double(planTarget)) }
        } else if let start = start ?? preview?.firstDay ?? preview?.startDate {
            body["startDate"] = .string(start)
        }
        return body
    }

    /// Starts it, then saves its race or goal into the profile (the coach and
    /// Training go by it) and starts the gym plan beside it. When one of those
    /// fails, the page says so and the next tap does only what is left.
    func begin(_ model: AppModel) async -> Bool {
        busy = true
        defer { busy = false }
        do {
            if !started {
                model.trainingPlans = try await model.api.trainingPlanAction(body)
                started = true
            }
            if let race = pick.race, let raceDate {
                var named = race
                named.date = raceDate
                named.target = target
                try await model.saveRace(named, title: title, km: planKm ?? 0)
            } else if let goal = Self.goal(for: pick, sport: template.sport, plans: model.trainingPlans) {
                try await model.editProfile { goal.applied(to: $0) }
            }
            if let gymPlan {
                // Running already (another device, an answer lost on the way): starting it again would begin it anew.
                if try await model.freshPlans().activeGym == nil {
                    model.trainingPlans = try await model.api.trainingPlanAction(["action": .string("start"), "templateId": .string(gymPlan.id)])
                }
                self.gymPlan = nil
            }
            await model.refreshTraining()
            error = nil
            return true
        } catch {
            self.error = started ? L10n.f("Plán běží, zbytek se ale neuložil: %@", error.localizedDescription) : error.localizedDescription
            return false
        }
    }

    /// The goal a started plan stands for; nil when the goal stays: a plan that
    /// goes with losing weight, or the gym beside another plan.
    static func goal(for pick: PlanPick, sport: String, plans: TrainingPlans?) -> PlanGoal? {
        if pick.beside { return nil }
        if sport == "gym" { return plans?.active == nil ? .strength : nil }
        return .fitness
    }

    /// The race's own name, else the plan's.
    var title: String {
        if let name = pick.race?.name, !name.isEmpty { return name }
        return PlanWords.name(template)
    }

    func toggle(_ day: Int) {
        ownDays = true
        if days.contains(day) { if days.count > (gym ? 2 : 1) { days.removeAll { $0 == day } } } else { days = (days + [day]).sorted() }
        // A gym day is a session: the days picked are the sessions a week.
        count = gym ? min(7, max(2, days.count)) : nil
    }

    /// Two or three sports: the last two stay on.
    func toggleSport(_ sport: String) {
        if sports.contains(sport) { if sports.count > 2 { sports.removeAll { $0 == sport } } }
        else { sports = PlanSportChips.order.filter { sports.contains($0) || $0 == sport } }
    }

    /// The chart's weeks from the first one the plan really starts with.
    /// Without a race its last day is a goal's.
    static func weeks(_ preview: PlanPreview, withoutRace: Bool = false) -> [PlanLoadChart.Week] {
        let tones = PlanTone.tones(preview.weeks.map { ($0.phase, $0.phaseLabel) }), first = max(1, preview.firstWeek ?? 1)
        return zip(preview.weeks, tones).filter { $0.0.week >= first }.enumerated().map { i, item in
            PlanLoadChart.Week(number: i + 1, label: withoutRace && item.0.phase == "race" ? L10n.tr("Cílový den") : item.0.phaseLabel, tone: item.1, minutes: item.0.minutes, sessions: item.0.sessions, sets: item.0.sets)
        }
    }

    /// The Monday of the first week the plan really starts with.
    static func firstMonday(_ preview: PlanPreview) -> String { ISODay.shift(preview.startDate, 7 * (max(1, preview.firstWeek ?? 1) - 1)) }
}

extension AppModel {
    /// The plans as they are now, not as they were when a page opened: what
    /// runs decides whether starting one ends another. Throws offline.
    @discardableResult func freshPlans() async throws -> TrainingPlans {
        let plans = try await api.trainingPlans()
        trainingPlans = plans
        return plans
    }

    /// A few keys into the profile as it is now, so a change made elsewhere meanwhile stays.
    @discardableResult func editProfile(_ change: (JSONObject) -> JSONObject) async throws -> JSONObject {
        let next = change(try await api.profile())
        try await api.saveProfile(next)
        return next
    }

    /// The race into the profile (its name, day, sport and length): the coach and Training go by it.
    func saveRace(_ race: RaceDraft, title: String, km: Double) async throws {
        try await editProfile { race.applied(to: $0, title: title, km: km) }
    }
}
