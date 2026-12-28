import Foundation

/// The races offered under "Popular races". Only dates the organisers have
/// published (checked 23 December 2026); the others say the month they are
/// expected in and the athlete sets the day. A race whose day has passed asks
/// for its date too.
struct PopularRace: Identifiable, Equatable {
    /// The event's own name, the same in every language.
    let name: String
    let picture: PlanPicture
    /// Which list it is in: ride, run, swim or triathlon.
    let sport: String
    /// The plan it is prepared with (src/training-plans.js).
    let plan: String
    /// The race's own length; nil: the athlete picks one of the plan's.
    var km: Double? = nil
    /// "2027-04-19".
    var date: String? = nil
    /// "2027-04-25" for a race on two or more days.
    var end: String? = nil
    /// "2027-09": the month it is expected in.
    var expected: String? = nil
    /// The lengths of a meet with several, in km: the athlete picks theirs.
    var lengths: [Double] = []

    var id: String { name }

    /// The race's day while it is still ahead.
    func upcoming(_ today: String) -> String? { date.flatMap { $0 > today ? $0 : nil } }

    /// In the approved order.
    static let all: [PopularRace] = [
        PopularRace(name: "L’Étape du Tour 2027", picture: .alps, sport: "ride", plan: "ride-granfondo", km: 154, date: "2027-07-11"),
        PopularRace(name: "Leadville Trail 100 MTB", picture: .leadville, sport: "ride", plan: "ride-mtb", km: 161, expected: "2027-08"),
        PopularRace(name: "Maratona dles Dolomites", picture: .dolomites, sport: "ride", plan: "ride-granfondo", km: 138, date: "2027-07-04"),
        PopularRace(name: "L’Étape Praha", picture: .valley, sport: "ride", plan: "ride-granfondo", km: 130, expected: "2027-06"),
        PopularRace(name: "New York City Marathon", picture: .newyork, sport: "run", plan: "run-marathon", km: 42.195, expected: "2027-11"),
        PopularRace(name: "Boston Marathon", picture: .boston, sport: "run", plan: "run-marathon", km: 42.195, date: "2027-04-19"),
        PopularRace(name: "Berlin Marathon", picture: .berlin, sport: "run", plan: "run-marathon", km: 42.195, expected: "2027-09"),
        PopularRace(name: "London Marathon", picture: .london, sport: "run", plan: "run-marathon", km: 42.195, date: "2027-04-24", end: "2027-04-25"),
        PopularRace(name: "Tokyo Marathon", picture: .tokyo, sport: "run", plan: "run-marathon", km: 42.195, date: "2027-03-07"),
        PopularRace(name: "Chicago Marathon", picture: .chicago, sport: "run", plan: "run-marathon", km: 42.195, date: "2027-10-10"),
        PopularRace(name: "Prague Marathon", picture: .prague, sport: "run", plan: "run-marathon", km: 42.195, date: "2027-05-02"),
        PopularRace(name: "UTMB Mont-Blanc", picture: .utmb, sport: "run", plan: "run-ultra", km: 170, expected: "2027-08"),
        PopularRace(name: "Chianti Marathon Trail", picture: .chianti, sport: "run", plan: "run-marathon", km: 46, date: "2027-03-20"),
        PopularRace(name: "Balaton Crossing", picture: .balaton, sport: "swim", plan: "swim-open-water", km: 5.2, expected: "2027-07"),
        PopularRace(name: "Budapest Masters", picture: .budapest, sport: "swim", plan: "swim-open-water", date: "2027-07-03", end: "2027-07-09", lengths: [0.05, 0.1, 0.2, 0.4, 0.8, 1.5]),
        PopularRace(name: "Challenge Roth", picture: .roth, sport: "triathlon", plan: "tri-full", date: "2027-07-04")
    ]
}

/// The race being prepared for: a popular one or the athlete's own.
struct RaceDraft: Hashable {
    /// ride, run, swim or triathlon: the plans to pick from.
    var sport: String
    /// The plan's id.
    var plan: String
    /// Its own name; empty for the athlete's own race, which is called by its plan.
    var name = ""
    var date: String? = nil
    var km: Double? = nil
    /// The goal time in seconds (running races).
    var target: Int? = nil
    var picture: PlanPicture
    /// "2027-09" while the organiser has no date.
    var expected: String? = nil
    /// The first and last day of a race on several days: the athlete picks theirs.
    var from: String? = nil
    var to: String? = nil
    /// A meet's lengths to pick from; empty when the race has one.
    var lengths: [Double] = []

    /// "Jul 3–9, 2027" or "Expected Sep 2027" while the athlete's day is not set.
    var when: String? {
        if let from, let to { return Fmt.dayRangeYear(from, to) }
        return expected.map { L10n.f("Očekává se %@", Fmt.monthYear($0 + "-01")) }
    }

    /// Its own race of a sport: the picture and the first plan of the approved screens.
    static func own(_ sport: String) -> RaceDraft {
        switch sport {
        case "ride": RaceDraft(sport: sport, plan: "ride-granfondo", km: 100, picture: .ride)
        case "swim": RaceDraft(sport: sport, plan: "swim-open-water", km: 1.5, picture: .lake)
        case "triathlon": RaceDraft(sport: sport, plan: "tri-sprint", picture: .tri)
        default: RaceDraft(sport: "run", plan: "run-half", picture: .trail)
        }
    }

    init(sport: String, plan: String, name: String = "", date: String? = nil, km: Double? = nil, target: Int? = nil, picture: PlanPicture, expected: String? = nil) {
        self.sport = sport; self.plan = plan; self.name = name; self.date = date
        self.km = km; self.target = target; self.picture = picture; self.expected = expected
    }

    init(_ race: PopularRace, today: String) {
        let day = race.upcoming(today)
        self.init(sport: race.sport, plan: race.plan, name: race.name, date: race.end == nil ? day : nil, km: race.km, picture: race.picture, expected: race.expected)
        if day != nil, let end = race.end { from = day; to = end }
        lengths = race.lengths
    }

    /// Under 2 % apart (42.2 and 42.195 km) it is the same race.
    static func sameLength(_ a: Double?, _ b: Double?) -> Bool {
        guard let a, let b else { return a == b }
        return abs(a - b) <= 0.02 * max(a, b)
    }

    /// A goal time over another length at the same pace: a plan prepares for its own closest one.
    /// The same length keeps the same time.
    static func target(_ seconds: Int?, from km: Double?, to other: Double) -> Int? {
        guard let seconds else { return nil }
        guard let km, km > 0, other > 0, !sameLength(km, other) else { return seconds }
        return min(86_400, max(600, Int((Double(seconds) * other / km).rounded())))
    }

    /// The length sent to the plan: the plan's own closest to the race's.
    static func planKm(_ km: Double?, options: [Double]?, usual: Double) -> Double {
        guard let km, let options, !options.isEmpty else { return usual }
        return options.min { abs($0 - km) < abs($1 - km) } ?? usual
    }

    /// The race as Settings → Goals keeps it, so the coach knows it with or without a plan.
    func applied(to profile: JSONObject, title: String, km: Double) -> JSONObject {
        var next = profile
        next["goalType"] = .string("race")
        if (next["sportGoal"]?.string ?? "").isEmpty || FocusChoice.goalTexts.values.contains(next["sportGoal"]?.string ?? "") {
            next["sportGoal"] = .string(FocusChoice.goalTexts["race"] ?? "")
        }
        next["eventName"] = .string(title)
        next["eventDate"] = .string(date ?? "")
        next["eventSport"] = .string(sport == "triathlon" ? "tri" : sport)
        next["eventKm"] = .number(self.km ?? km)
        next["eventTarget"] = sport == "run" ? target.map { .number(Double($0)) } ?? .null : .null
        // The race's sports join the athlete's week; without a list every sport counts already.
        if case .array(let list)? = next["sports"] {
            let had = list.compactMap(\.string), needed = sport == "triathlon" ? ["ride", "run", "swim"] : [sport]
            next["sports"] = .array(SportsChoice(kinds: had + needed).kinds.map { .string($0) })
        }
        return next
    }
}
