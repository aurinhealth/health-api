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
    var target: Int?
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

    /// A race without a day yet, and no plan without a race asked for.
    var waiting: Bool { pick.race != nil && raceDate == nil }

    var key: String {
        [start ?? "", ownDays ? days.map(String.init).joined(separator: ",") : "", String(count ?? 0), sports.joined(separator: ","), raceDate ?? "", String(target ?? 0), String(timeSaved)].joined(separator: "|")
    }

    func load(_ api: APIClient) async {
        guard !waiting else { return }
        do {
            let fresh = try await api.trainingPlanPreview(templateId: template.id, startDate: template.race == nil ? start : nil, days: !multi && ownDays && !days.isEmpty ? days : nil,
                                                          raceDate: raceDate, raceKm: planKm, targetSeconds: target, count: !gym && !multi && !ownDays ? count : nil,
                                                          perWeek: gym ? count : nil, sports: template.choose == true ? sports : nil, first: true)
            preview = fresh
            if !ownDays { days = fresh.days }
            failed = false
            blocked = nil
        } catch APIError.message(let text) where raceDate != nil {
            // The server's own words are about the race: too close or too far.
            blocked = text
        } catch is CancellationError {
        } catch let problem as URLError where problem.code == .cancelled {
        } catch { failed = true }
    }

    var body: JSONObject {
        var body: JSONObject = ["action": .string("start"), "templateId": .string(template.id)]
        if !multi, !days.isEmpty { body["days"] = .array(days.map { .number(Double($0)) }) }
        if template.choose == true { body["sports"] = .array(sports.map { .string($0) }) }
        if gym, let n = count ?? preview?.gym?.perWeek { body["perWeek"] = .number(Double(n)) }
        if template.race != nil {
            if let raceDate { body["raceDate"] = .string(raceDate) }
            if let planKm { body["raceKm"] = .number(planKm) }
            if let target { body["targetSeconds"] = .number(Double(target)) }
        } else if let start = start ?? preview?.firstDay ?? preview?.startDate {
            body["startDate"] = .string(start)
        }
        return body
    }

    /// Starts it. The race goes to the profile too, so the coach and Training call it by its name.
    func begin(_ model: AppModel) async -> Bool {
        busy = true
        defer { busy = false }
        do {
            _ = try await model.api.trainingPlanAction(body)
            if let race = pick.race, let raceDate {
                var named = race
                named.date = raceDate
                try? await model.saveRace(named, title: title, km: planKm ?? 0)
            }
            await model.refreshTraining()
            error = nil
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }

    /// The race's own name, else the plan's.
    var title: String {
        if let name = pick.race?.name, !name.isEmpty { return name }
        return PlanWords.name(template)
    }

    func toggle(_ day: Int) {
        ownDays = true
        if days.contains(day) { if days.count > 1 { days.removeAll { $0 == day } } } else { days = (days + [day]).sorted() }
        // A gym day is a session: the days picked are the sessions a week.
        count = gym ? min(7, max(2, days.count)) : nil
    }

    /// Two or three sports: the last two stay on.
    func toggleSport(_ sport: String) {
        if sports.contains(sport) { if sports.count > 2 { sports.removeAll { $0 == sport } } }
        else { sports = PlanSportChips.order.filter { sports.contains($0) || $0 == sport } }
    }

    /// The chart's weeks from the first one the plan really starts with.
    static func weeks(_ preview: PlanPreview) -> [PlanLoadChart.Week] {
        let tones = PlanTone.tones(preview.weeks.map { ($0.phase, $0.phaseLabel) }), first = max(1, preview.firstWeek ?? 1)
        return zip(preview.weeks, tones).filter { $0.0.week >= first }.enumerated().map { i, item in
            PlanLoadChart.Week(number: i + 1, label: item.0.phaseLabel, tone: item.1, minutes: item.0.minutes, sessions: item.0.sessions, sets: item.0.sets)
        }
    }

    /// The Monday of the first week the plan really starts with.
    static func firstMonday(_ preview: PlanPreview) -> String { ISODay.shift(preview.startDate, 7 * (max(1, preview.firstWeek ?? 1) - 1)) }
}

extension AppModel {
    /// The race into the profile (its name, day, sport and length): the coach and Training go by it.
    func saveRace(_ race: RaceDraft, title: String, km: Double) async throws {
        let profile = try await api.profile()
        try await api.saveProfile(race.applied(to: profile, title: title, km: km))
    }
}
