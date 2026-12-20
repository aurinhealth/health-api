import SwiftUI

/// GET /app/api/plans (src/training-plans.js): the plans to choose from, the
/// active one and a finished plan's result. The plan sets the week (key
/// sessions, the long one, the load); the coach still decides each day from
/// readiness.
struct TrainingPlans: Decodable, Equatable {
    struct Week: Decodable, Equatable, Identifiable {
        var id: Int { week }
        let week: Int
        let phase: String
        let phaseLabel: String
        let load: Double
        let keys: [String]
        let longMinutes: Int?
        let race: Bool
    }

    struct Race: Decodable, Equatable {
        let km: Double
        let options: [Double]?
        /// A cycling race: granfondo, mtb, tt or climb; a multisport race: sprint,
        /// olympic, half, full, du-sprint, du-standard, aquabike or aquathlon.
        var kind: String? = nil
        /// A multisport race's legs in order ("run", 10 km; "ride", 40 km; …).
        var legList: [RaceLeg]? = nil
    }

    struct RaceLeg: Decodable, Equatable {
        let sport: String
        var meters: Int? = nil
        var km: Double? = nil

        /// "1 500 m", "40 km".
        var distance: String { meters.map { Fmt.int(Double($0)) + " m" } ?? raceDistance(km ?? 0) }
    }

    struct Template: Decodable, Equatable, Identifiable {
        let id: String
        let sport: String
        let name: String
        let goal: String
        let description: String
        let level: String
        let weeksCount: Int
        let days: [Int]
        let race: Race?
        let weeks: [Week]
        /// Tests in the plan (an FTP test, a strength test).
        var tests: Bool? = nil
        /// A multisport plan's sessions a week per sport ("ride", "run", "swim").
        var perSport: [String: Int]? = nil
        /// A multisport plan's sports (its race's, Ride, Run, Swim order).
        var sports: [String]? = nil
        /// The athlete picks two or three sports (a multisport plan without a race).
        var choose: Bool? = nil
        /// A plan of Aurin Pro and this account has no Pro (once payments are on):
        /// the way to the offer instead of "Začít plán". Every sport has one free plan.
        var locked: Bool? = nil
    }

    struct Active: Decodable, Equatable {
        var id: Int? = nil
        let templateId: String
        let name: String
        let startDate: String
        /// Started mid-week: the first week runs from this day.
        var firstDay: String? = nil
        var endDate: String? = nil
        let raceDate: String?
        let raceKm: Double?
        let week: Int
        let weeksCount: Int
        let phaseLabel: String?
        let started: Bool
        /// Sick, injured or on a break: the plan waits, then goes on.
        let paused: Bool?
        /// Weeks the plan moved later (a break, a week of missed sessions).
        let shiftedWeeks: Int?
        /// A lighter week after a break in a race plan.
        let returning: Bool?
        /// Fewer training days chosen for this week.
        var weekDays: Int? = nil
        /// Each past week done, in % (keys are week numbers).
        var completion: [String: Int]? = nil
        /// A running race's goal time in seconds.
        var target: Int? = nil
        /// The race: its estimate and goal, or a cycling race's power and time.
        var race: PlanRace? = nil
        /// A gym plan: its sessions this week and the split ("Tlaky / tahy / nohy").
        var perWeek: Int? = nil
        var split: String? = nil
        /// A multisport plan: its sports and their sessions a week.
        var sports: [String]? = nil
        var perSport: [String: Int]? = nil
        /// A change the plan made on its own (a lighter week sooner, a level up): OK or keep the plan.
        var proposal: TodaySnapshot.PlanProposal? = nil
        let template: Template

        func done(_ week: Int) -> Int? { completion?[String(week)] }
    }

    struct Started: Decodable, Equatable {
        let firstWeek: Int
        let addedDays: [Int]
    }

    let templates: [Template]
    let active: Active?
    /// The gym plan runs beside a ride or run plan.
    let activeGym: Active?
    var finished: PlanResult? = nil
    /// A finished gym plan's result.
    var finishedGym: PlanResult? = nil
    let started: Started?

    func active(for sport: String) -> Active? { sport == "gym" ? activeGym : active }
}

/// GET /app/api/plans/preview: the plan's weeks before it starts (or the
/// running plan's with ?active=1), an estimate from the athlete's days and fitness.
struct PlanPreview: Decodable, Equatable {
    struct Week: Decodable, Equatable, Identifiable {
        var id: Int { week }
        let week: Int
        let phase: String
        let phaseLabel: String
        let keys: [String]
        let race: Bool
        let sessions: Int
        let minutes: Int
        let tss: Int
        /// The free time limited the week.
        var capped: Bool? = nil
        /// Shift work: a week B.
        var weekB: Bool? = nil
    }
    /// The free time the plan works with: minutes per weekday (null: no
    /// limit), week B with shift work, the range that suits the plan.
    struct Time: Decodable, Equatable {
        let days: [Int?]
        var total: Int? = nil
        var daysB: [Int?]? = nil
        var totalB: Int? = nil
        /// A Monday of a week A.
        var alternate: String? = nil
        var suits: [Int]? = nil
        var short: Bool? = nil
        var note: String? = nil
    }
    /// A gym plan: sessions a week (2–7), the split and each day's part and time.
    struct Gym: Decodable, Equatable {
        struct Day: Decodable, Equatable, Identifiable {
            var id: Int { day }
            let day: Int
            let part: String?
            let label: String
            let minutes: Int
        }
        let perWeek: Int
        let usual: Int
        let split: String
        let days: [Day]
        var short: Bool? = nil
        var noRest: Bool? = nil
        var note: String? = nil
    }
    /// The long ride's or run's day: the plan's now, the automatic one, and whether it is the athlete's own.
    struct Long: Decodable, Equatable {
        var day: Int? = nil
        var auto: Int? = nil
        let own: Bool
    }
    /// The other running plan that shares the free time.
    struct Other: Decodable, Equatable {
        let name: String
        let sport: String
        let days: [Int]
    }
    struct Totals: Decodable, Equatable {
        let sessions: Int
        let minutes: Int
        let tss: Int
    }
    let startDate: String
    var firstDay: String? = nil
    let endDate: String
    let days: [Int]
    let weeks: [Week]
    let totals: Totals
    var raceDate: String? = nil
    var race: PlanRace? = nil
    var time: Time? = nil
    var gym: Gym? = nil
    /// Days the plan adds to the usual week (shown dashed until chosen).
    var added: [Int]? = nil
    var other: Other? = nil
    var long: Long? = nil
    /// A multisport plan without a race: the sports it plans for.
    var sports: [String]? = nil
}

/// A race plan's race (src/race-estimate.js): a running race's estimate now,
/// at the start and the goal time (seconds); a cycling race's power (W) and
/// time (minutes) on its course.
struct PlanRace: Decodable, Equatable {
    let km: Double
    var kind: String? = nil
    var minutes: Int? = nil
    var low: Int? = nil
    var high: Int? = nil
    var share: Int? = nil
    /// Without FTP the power is a guess from 2.5 W/kg.
    var estimated: Bool? = nil
    var estimate: Int? = nil
    var estimateStart: Int? = nil
    var target: Int? = nil
    var goalPace: Int? = nil
    /// How bold the goal is: easy, real, bold or hard.
    var verdict: String? = nil
    /// A triathlon: each leg's distance and estimated minutes.
    var legs: Legs? = nil
    /// A multisport race: every leg in its order (a duathlon's two runs too).
    var legList: [Leg]? = nil
    /// A running race plan, checked every Monday (src/race-estimate.js goalCheck):
    /// the estimate each week so far, where it ends on race day, on_track or
    /// behind with its badge and sentence, a realistic goal when the goal is
    /// out of reach, and the paces.
    var history: [Point]? = nil
    var projected: Int? = nil
    var status: String? = nil
    var badge: String? = nil
    var note: String? = nil
    var realistic: Int? = nil
    var weeksLeft: Int? = nil
    /// The Monday the paces were checked.
    var checked: String? = nil
    var paces: Paces? = nil

    struct Point: Decodable, Equatable {
        let week: Int
        let seconds: Int
    }

    struct Paces: Decodable, Equatable {
        let race: Int
        var threshold: Int? = nil
        var thresholdBefore: Int? = nil
        var easy: [Int]? = nil
    }

    struct Legs: Decodable, Equatable {
        let swim: Leg
        let ride: Leg
        let run: Leg
    }

    struct Leg: Decodable, Equatable {
        var sport: String? = nil
        var meters: Int? = nil
        var km: Double? = nil
        let minutes: Int

        var distance: String { meters.map { Fmt.int(Double($0)) + " m" } ?? raceDistance(km ?? 0) }
    }

    /// The legs in the race's order: a triathlon's from `legs` when the server sends only those.
    var orderedLegs: [Leg] {
        if let legList { return legList }
        guard let legs else { return [] }
        return [Leg(sport: "swim", meters: legs.swim.meters, minutes: legs.swim.minutes), Leg(sport: "ride", km: legs.ride.km, minutes: legs.ride.minutes), Leg(sport: "run", km: legs.run.km, minutes: legs.run.minutes)]
    }

    /// "Plavání ~29 min, kolo ~1:03 h, běh ~50 min".
    var legsText: String? {
        let list = orderedLegs
        guard !list.isEmpty else { return nil }
        return list.enumerated().map { i, leg in
            let name = L10n.tr(["swim": "plavání", "ride": "kolo", "run": "běh"][leg.sport ?? ""] ?? "")
            return (i == 0 ? name.prefix(1).uppercased() + name.dropFirst() : name) + " ~" + planDuration(leg.minutes)
        }.joined(separator: ", ")
    }
}

/// "160 km", "21,1 km": a race's distance.
func raceDistance(_ km: Double) -> String {
    // Whole in the shown unit: "10 km", but "6.2 mi" for the same race.
    let shown = Units.distance(km)
    return Units.distanceText(km, digits: abs(shown - shown.rounded()) < 0.05 ? 0 : 1)
}

/// "1:44:30", "47:10": a race time.
func raceTime(_ seconds: Int) -> String {
    let h = seconds / 3600, m = seconds % 3600 / 60, s = seconds % 60
    return h > 0 ? "\(h):" + String(format: "%02d:%02d", m, s) : "\(m):" + String(format: "%02d", s)
}

/// A finished plan: FTP and fitness before and after, what was done.
struct PlanResult: Decodable, Equatable {
    struct Next: Decodable, Equatable, Identifiable {
        let id: String
        let name: String
        let goal: String
    }
    let id: Int
    let templateId: String
    let name: String
    let sport: String
    let startDate: String
    let endDate: String
    let ftpStart: Double?
    let ftpEnd: Double?
    let ctlStart: Double?
    let ctlEnd: Double?
    let sessionsDone: Int
    let sessionsPlanned: Int?
    let minutesDone: Int
    let minutesPlanned: Int?
    let completion: [String: Int]
    let weeks: [TrainingPlans.Week]
    let next: [Next]
    /// A gym plan: the estimated max of its main lifts at the start and the end.
    var lifts: [Lift]? = nil
    /// A swim plan: CSS in seconds per 100 m at the start and now.
    var cssStart: Double? = nil
    var cssEnd: Double? = nil

    struct Lift: Decodable, Equatable, Identifiable {
        var id: String { exercise }
        let exercise: String
        let before: Double
        let after: Double
    }
}

extension APIClient {
    func trainingPlans() async throws -> TrainingPlans {
        try await get("/app/api/plans")
    }

    func trainingPlanAction(_ body: JSONObject) async throws -> TrainingPlans {
        try await send("/app/api/plans", method: "POST", body: body)
    }

    func trainingPlanPreview(templateId: String? = nil, startDate: String? = nil, days: [Int]? = nil, raceDate: String? = nil, raceKm: Double? = nil, targetSeconds: Int? = nil, count: Int? = nil, perWeek: Int? = nil, sports: [String]? = nil) async throws -> PlanPreview {
        var query = templateId == nil ? ["active=1"] : ["templateId=" + templateId!]
        if let sports, !sports.isEmpty { query.append("sports=" + sports.joined(separator: ",")) }
        if let count { query.append("count=" + String(count)) }
        if let perWeek { query.append("perWeek=" + String(perWeek)) }
        if let startDate { query.append("startDate=" + startDate) }
        if let days, !days.isEmpty { query.append("days=" + days.map(String.init).joined(separator: ",")) }
        if let raceDate { query.append("raceDate=" + raceDate) }
        if let raceKm, raceKm > 0 { query.append("raceKm=" + String(raceKm)) }
        if let targetSeconds { query.append("targetSeconds=" + String(targetSeconds)) }
        return try await get("/app/api/plans/preview?" + query.joined(separator: "&"))
    }
}

// MARK: - Colours

/// The plan's colours: weeks ahead by their phase, past weeks by how much was done.
enum PlanColors {
    static func phase(_ phase: String) -> Color {
        switch phase {
        case "test": Palette.blue
        case "peak": Palette.amber
        case "recovery", "taper": Palette.sand
        case "race": Palette.green
        default: Palette.amberBar
        }
    }

    /// 90 % and more green, 75–89 gold, 50–74 amber, less rust.
    static func done(_ percent: Int) -> Color {
        percent >= 90 ? Palette.green : percent >= 75 ? Palette.gold : percent >= 50 ? Palette.amber : Palette.rust
    }
}

/// "4,8 h" over a bar: hours with one decimal.
private func hoursLabel(_ minutes: Int) -> String {
    let hours = Double(minutes) / 60
    let text = hours.rounded() == hours ? String(Int(hours)) : String(format: "%.1f", locale: Fmt.locale, hours)
    return text + " h"
}

/// "4 h 50 min" in the plan's rows (Fmt.duration).
func planDuration(_ minutes: Int) -> String {
    Fmt.duration(minutes)
}

// MARK: - The weeks as bars

/// One bar a week: its height the time (or the load), past weeks coloured by
/// how much was done with the % above, weeks ahead by phase with the hours.
struct PlanWeeksChart: View {
    struct Bar: Identifiable {
        var id: Int { week }
        let week: Int
        let phase: String
        let value: Double
        let minutes: Int?
        let done: Int?
    }
    let bars: [Bar]
    var current = 0
    /// On Training's card: the bars only.
    var compact = false

    var body: some View {
        let top = max(bars.map(\.value).max() ?? 1, 0.01)
        let height: CGFloat = compact ? 40 : 96
        HStack(alignment: .bottom, spacing: compact ? 4 : 6) {
            ForEach(bars) { bar in
                let color = bar.done.map(PlanColors.done) ?? PlanColors.phase(bar.phase)
                VStack(spacing: 6) {
                    VStack(spacing: 4) {
                        Spacer(minLength: 0)
                        // Past 10 weeks a bar is too narrow for "100 %" (it read "10…"): the bars alone.
                        if !compact, bars.count <= 10, let label = bar.done.map({ "\($0)" + Fmt.percentSign }) ?? bar.minutes.map(hoursLabel) {
                            Text(label)
                                .scaledFont(11, weight: .semibold)
                                .foregroundStyle(bar.done != nil ? color : Palette.secondary)
                                .lineLimit(1).minimumScaleFactor(0.7)
                        }
                        RoundedRectangle(cornerRadius: compact ? 5 : 7, style: .continuous)
                            .fill(color)
                            .frame(height: max(4, height * CGFloat(bar.value / top)))
                            .overlay {
                                if bar.week == current {
                                    RoundedRectangle(cornerRadius: compact ? 5 : 7, style: .continuous).stroke(Palette.ink, lineWidth: 2)
                                }
                            }
                    }
                    .frame(height: height + (compact ? 0 : 18))
                    if !compact {
                        Text(String(bar.week))
                            .font(.caption.weight(bar.week == current ? .semibold : .medium).monospacedDigit())
                            .foregroundStyle(bar.week == current ? Palette.ink : Palette.faint)
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
        .accessibilityHidden(true)
    }

    /// The plan's weeks; with a preview the bars are the time, else the load.
    static func bars(weeks: [TrainingPlans.Week], preview: PlanPreview? = nil, active: TrainingPlans.Active? = nil, completion: [String: Int]? = nil) -> [Bar] {
        weeks.map { w in
            let minutes = preview?.weeks.first { $0.week == w.week }?.minutes
            let done = (completion ?? active?.completion)?[String(w.week)]
            return Bar(week: w.week, phase: w.phase, value: minutes.map(Double.init) ?? w.load, minutes: minutes, done: done)
        }
    }
}

/// The phases the colours stand for, under the chart before the start.
struct PlanLegend: View {
    let weeks: [TrainingPlans.Week]

    var body: some View {
        let phases = weeks.reduce(into: [TrainingPlans.Week]()) { list, w in
            if !list.contains(where: { $0.phase == w.phase }) { list.append(w) }
        }
        // Long plans have more phases than one line holds: they wrap.
        FlowLayout(spacing: 14) {
            ForEach(phases, id: \.phase) { w in
                HStack(spacing: 6) {
                    Circle().fill(PlanColors.phase(w.phase)).frame(width: 8, height: 8)
                    Text(w.phaseLabel).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                }
            }
        }
    }
}

/// A row of a week: its number (coloured once done), phase, key sessions and
/// either the sessions and time or how much was done.
struct PlanWeekRow: View {
    let week: Int
    let phase: String
    let phaseLabel: String
    let keys: [String]
    var sessions: Int? = nil
    var minutes: Int? = nil
    var done: Int? = nil
    var current = false
    var chevron = false

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(String(week))
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(done != nil || current ? Palette.onAccent : Palette.ink)
                .frame(width: 28, height: 28)
                .background(done.map(PlanColors.done) ?? (current ? Palette.button : Palette.track), in: Circle())
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(phaseLabel).font(Typo.bodyStrong)
                        .foregroundStyle(phase == "recovery" || phase == "taper" ? Palette.muted : Palette.ink)
                    Spacer(minLength: 8)
                    if let done {
                        Text("\(done)" + Fmt.percentSign).font(.footnote.weight(.semibold)).foregroundStyle(PlanColors.done(done))
                    } else if let sessions, let minutes {
                        Text("\(sessions)×, " + planDuration(minutes)).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
                if !keys.isEmpty {
                    Text(keys.joined(separator: ", ")).font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            if chevron {
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint).padding(.top, 2)
            }
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

// MARK: - On Training

/// On Training: the active plan (a tap opens it), a finished plan's result,
/// or a button to choose one.
struct TrainingPlanCard: View {
    @Environment(AppModel.self) private var model
    @State private var plans: TrainingPlans?
    @State private var choosing = false
    /// Loaded or failed: "Vybrat plán" shows only then, so an active plan does not flash it.
    @State private var tried = false

    var body: some View {
        // A container that is always there: on an empty Group the task below
        // never runs, so the plans never loaded and the card stayed hidden.
        VStack(spacing: 12) {
            if let plans, let active = plans.active {
                NavigationLink { ActivePlanView(plans: plans) } label: { ActivePlanSummary(active: active) }
                    .buttonStyle(.plain)
            } else if let result = plans?.finished {
                NavigationLink { PlanResultView(result: result, plans: plans) } label: { finishedCard(result) }
                    .buttonStyle(.plain)
            }
            if let plans, let gym = plans.activeGym {
                NavigationLink { PlanDetailView(template: gym.template, active: gym) } label: { ActivePlanSummary(active: gym) }
                    .buttonStyle(.plain)
            } else if let result = plans?.finishedGym {
                NavigationLink { PlanResultView(result: result, plans: plans) } label: { finishedCard(result) }
                    .buttonStyle(.plain)
            }
            if tried && plans?.active == nil && plans?.activeGym == nil && plans?.finished == nil && plans?.finishedGym == nil {
                Button { open() } label: { choose }.buttonStyle(.plain)
            }
        }
        .task {
            guard !model.demo else { return }
            await load()
        }
        .onAppear { if tried, !model.demo { Task { await load() } } }
        .sheet(isPresented: $choosing, onDismiss: { Task { await load() } }) {
            if let plans { TrainingPlansSheet(plans: plans) }
        }
    }

    /// Opens the list; when the plans have not loaded yet (no signal), tries again first.
    private func open() {
        if plans != nil { choosing = true; return }
        Task { await load(); choosing = plans != nil }
    }

    private var choose: some View {
        Card {
            WidgetHeader(title: L10n.tr("Tréninkový plán"), color: Palette.amberBar)
            HStack {
                Text("Vybrat plán").font(Typo.heading(22)).foregroundStyle(Palette.ink)
                Spacer()
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
        }
    }

    private func finishedCard(_ result: PlanResult) -> some View {
        Card {
            WidgetHeader(title: L10n.tr("Plán splněn"), color: Palette.green)
            HStack {
                Text(result.name).font(Typo.heading(22)).foregroundStyle(Palette.ink)
                Spacer()
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
        }
    }

    private func load() async {
        if let fresh = try? await model.api.trainingPlans() { plans = fresh }
        tried = true
    }
}

/// Training's tools grid: "Tréninkový plán" opens the running plan (or the
/// gym plan, or a finished plan's result), both when two run, else the
/// choice of plans.
struct TrainingPlanTile: View {
    @Environment(AppModel.self) private var model
    @State private var plans: TrainingPlans?
    @State private var choosing = false
    @State private var tried = false

    private var tile: some View {
        ToolTile(symbol: "flag.fill", title: L10n.tr("Tréninkový plán"), color: Palette.amberBar)
    }

    var body: some View {
        Group {
            if let plans, plans.active != nil || plans.activeGym != nil || plans.finished != nil || plans.finishedGym != nil {
                NavigationLink { destination(plans) } label: { tile }
                    .buttonStyle(PressableCardStyle())
            } else {
                Button { open() } label: { tile }
                    .buttonStyle(PressableCardStyle())
            }
        }
        .accessibilityLabel(L10n.tr("Tréninkový plán"))
        .task {
            guard !model.demo else { return }
            await load()
        }
        // Back from a plan (started, stopped, finished): its state again.
        .onAppear { if tried, !model.demo { Task { await load() } } }
        .sheet(isPresented: $choosing, onDismiss: { Task { await load() } }) {
            if let plans { TrainingPlansSheet(plans: plans) }
        }
    }

    @ViewBuilder
    private func destination(_ plans: TrainingPlans) -> some View {
        if plans.active != nil, plans.activeGym == nil {
            ActivePlanView(plans: plans)
        } else if let gym = plans.activeGym, plans.active == nil {
            PlanDetailView(template: gym.template, active: gym)
        } else if plans.active == nil, let result = plans.finished {
            PlanResultView(result: result, plans: plans)
        } else if plans.active == nil, plans.activeGym == nil, let result = plans.finishedGym {
            PlanResultView(result: result, plans: plans)
        } else {
            DetailScreen(glow: Palette.Glow.training, title: L10n.tr("Tréninkový plán")) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Tréninkový plán").font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink)
                        .padding(.top, 24).padding(.bottom, 16)
                    TrainingPlanCard()
                }
            }
        }
    }

    /// The list of plans; when they have not loaded yet (no signal), tries again first.
    private func open() {
        if plans != nil { choosing = true; return }
        Task { await load(); choosing = plans != nil }
    }

    private func load() async {
        if let fresh = try? await model.api.trainingPlans() { plans = fresh }
        tried = true
    }
}

/// The running plan opened from the coach's chat: the plans load first, then
/// the same screen as Training's tile opens.
struct TrainingPlanRouteView: View {
    @Environment(AppModel.self) private var model
    @State private var plans: TrainingPlans?
    @State private var failed = false

    var body: some View {
        Group {
            if let plans, let gym = plans.activeGym, plans.active == nil {
                PlanDetailView(template: gym.template, active: gym)
            } else if let plans, plans.active != nil {
                ActivePlanView(plans: plans)
            } else {
                DetailScreen(glow: Palette.Glow.training, title: L10n.tr("Tréninkový plán")) {
                    if failed {
                        Text("Plán se nepodařilo načíst.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 24)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    }
                }
            }
        }
        .task {
            guard !model.demo, plans == nil else { return }
            do { plans = try await model.api.trainingPlans() } catch { failed = true }
        }
    }
}

/// The active plan on Training: its name, the weeks as small bars (past ones
/// coloured by how much was done) and this week's key sessions.
struct ActivePlanSummary: View {
    let active: TrainingPlans.Active

    var body: some View {
        Card {
            WidgetHeader(title: L10n.tr("Plán"), color: Palette.amberBar,
                         trailing: active.paused == true ? L10n.tr("pozastaveno") : active.started ? L10n.f("týden %@/%@", String(active.week), String(active.weeksCount)) : L10n.f("od %@", Fmt.dayMonth(active.firstDay ?? active.startDate)))
            Text(active.name).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
            PlanWeeksChart(bars: PlanWeeksChart.bars(weeks: active.template.weeks, active: active), current: active.started ? active.week : 0, compact: true)
            if active.started, let week = active.template.weeks.first(where: { $0.week == active.week }) {
                Text(([active.returning == true ? L10n.tr("návrat") : week.phaseLabel] + week.keys.prefix(active.returning == true ? 1 : week.keys.count)).joined(separator: ", "))
                    .font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            }
            if let countdown {
                Rectangle().fill(Palette.hairline).frame(height: 1)
                HStack(spacing: 12) {
                    Image(systemName: "flag.checkered").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.green)
                        .frame(width: 32, height: 32).background(Palette.greenSoft, in: Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: countdown.0).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(verbatim: countdown.1).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// A race plan: "Závod za 9 dní" and "sobota 13. června, 160 km".
    private var countdown: (String, String)? {
        guard active.template.race != nil, let race = active.raceDate, let day = ISODay.date(race),
              let today = ISODay.date(APIClient.localToday()) else { return nil }
        let days = Int((day.timeIntervalSince(today) / 86400).rounded())
        guard days >= 0 else { return nil }
        let title = days == 0 ? L10n.tr("Závod dnes") : days == 1 ? L10n.tr("Závod zítra") : L10n.plural("Závod za %lld dní", days)
        let km = active.raceKm ?? active.template.race?.km
        let heading = Fmt.dayHeading(race)
        return (title, (L10n.isEnglish ? heading.capitalized : heading.lowercased()) + (km.map { ", " + raceDistance($0) } ?? ""))
    }
}

/// Choosing a plan: running, cycling or the gym, and the plans with their goal.
struct TrainingPlansSheet: View {
    @Environment(\.dismiss) private var dismiss
    let plans: TrainingPlans
    @State private var sport = "ride"

    var body: some View {
        NavigationStack {
            SettingsPage(title: "Tréninkové plány") {
                // The sports as tiles in the library's order (Kolo, Běh, Plavání, triatlon, Posilovna).
                HStack(spacing: 6) {
                    ForEach(Self.sports.indices, id: \.self) { i in sportTile(Self.sports[i]) }
                }
                let list = plans.templates.filter { $0.sport == sport }
                let gated = plans.templates.contains { $0.locked == true }
                let raced = list.filter { $0.race != nil }, open = list.filter { $0.race == nil }
                // Plans with a race date apart from the others.
                if !raced.isEmpty && !open.isEmpty {
                    SettingsGroup(title: L10n.tr("Se závodem")) { rows(raced, gated) }
                    SettingsGroup(title: L10n.tr("Bez závodu")) { rows(open, gated) }
                } else {
                    SettingsGroup { rows(list, gated) }
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zavřít") { dismiss() } }
            }
        }
        .onAppear { sport = plans.active?.template.sport ?? "ride" }
    }

    /// gated: some plans need Pro, so every row says FREE or PRO.
    @ViewBuilder private func rows(_ list: [TrainingPlans.Template], _ gated: Bool) -> some View {
        ForEach(Array(list.enumerated()), id: \.element.id) { index, template in
            if index > 0 { SettingsDivider() }
            NavigationLink {
                if template.sport == "gym" {
                    PlanDetailView(template: template, active: plans.activeGym)
                } else {
                    PlanPreviewView(template: template, replacing: plans.active, done: { dismiss() })
                }
            } label: { row(template, gated) }
            .buttonStyle(.plain)
        }
    }

    /// Ride, run, swim, multisport (triathlon, duathlon, aquabike, aquathlon), gym: the sport order everywhere in the app.
    static let sports: [(id: String, symbol: String, color: Color)] = [
        ("ride", "bicycle", Palette.Sport.ride), ("run", "figure.run", Palette.Sport.run), ("swim", "figure.pool.swim", Palette.Sport.swim),
        ("triathlon", "figure.open.water.swim", Palette.Sport.other), ("gym", "dumbbell.fill", Palette.Sport.gym)
    ]

    private func sportTile(_ item: (id: String, symbol: String, color: Color)) -> some View {
        let on = sport == item.id
        let title = item.id == "triathlon" ? "Multi" : L10n.tr(["ride": "Kolo", "run": "Běh", "swim": "Plavání", "gym": "Posilovna"][item.id] ?? "")
        return Button { withMotion(.snappy) { sport = item.id } } label: {
            VStack(spacing: 6) {
                Image(systemName: item.symbol).scaledFont(15, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(on ? Palette.onAccent : item.color)
                    .frame(width: 32, height: 32)
                    .background(on ? item.color : item.color.opacity(0.14), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                Text(verbatim: title).font(.caption2.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 10).padding(.horizontal, 2)
            .cardSurface(cornerRadius: 18)
            .overlay { if on { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(item.color, lineWidth: 1.5) } }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func row(_ template: TrainingPlans.Template, _ gated: Bool) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                // "Cycling: VO₂max block" next to "8 weeks" broke over two lines and the
                // goal was cut ("Aerobic base and endura…"): the name shrinks a little, the goal wraps.
                Text(template.name).font(.body).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.85)
                Text(template.goal).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(2).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if gated { PlanBadge(pro: template.locked == true) }
            Text(L10n.plural("%lld týdnů", template.weeksCount)).font(.body).foregroundStyle(Palette.muted).fixedSize()
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .contentShape(Rectangle())
    }
}

/// A gym plan: its weeks, and starting it or ending it when it is the active one.
struct PlanDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let template: TrainingPlans.Template
    let active: TrainingPlans.Active?
    @State private var busy = false
    @State private var error: String?
    @State private var started: TrainingPlans.Started?
    @State private var startDate: String?
    @State private var confirmStop = false
    /// The gym days of the week (0 = Monday), from the usual week until changed.
    @State var days: [Int] = []
    /// The days picked by hand; until then they follow the sessions a week.
    @State private var ownDays = false
    /// Sessions a week (2–7), the split and each day's part and time.
    @State var gymPreview: PlanPreview? = nil
    @State private var perWeekChoice: Int?
    @State private var editingDays = false

    private var isActive: Bool { active?.templateId == template.id }
    /// The plan's usual sessions a week until the preview brings the chosen
    /// ones. Not from the week keys: "5 × 5" there is sets × reps, which read
    /// as "5× a week" next to "usually three".
    private var perWeek: Int { template.days.first ?? 0 }
    private var tests: Int { template.weeks.filter { $0.phase == "test" }.count }
    private var weekdays: [String] { Fmt.weekdaysFromMonday }

    var body: some View {
        SettingsPage(title: template.name) {
            VStack(alignment: .leading, spacing: 6) {
                Text(template.goal).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                Text(template.description).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            }
            HStack(alignment: .top, spacing: 28) {
                stat(String(template.weeksCount), L10n.plural("týdnů", template.weeksCount))
                if let n = gymPreview?.gym?.perWeek ?? (perWeek > 0 ? perWeek : nil) { stat("\(n)×", L10n.tr("týdně")) }
                if tests > 0 { stat(String(tests), L10n.plural("testů síly", tests)) }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 4)
            if let gym = gymPreview?.gym {
                GymWeekCard(gym: gym) { n in
                    perWeekChoice = n
                    if isActive { Task { await setPerWeek(n) } } else { ownDays = false }
                }
                if isActive {
                    Button { editingDays = true } label: {
                        HStack(spacing: 12) {
                            Text("Dny a čas").font(.body).foregroundStyle(Palette.ink)
                            Spacer()
                            Text(verbatim: gym.days.map { weekdays[$0.day] }.joined(separator: " ")).font(.body).foregroundStyle(Palette.muted).lineLimit(1)
                            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                        }
                        .padding(.horizontal, 16).frame(minHeight: 52)
                        .cardSurface(cornerRadius: 22)
                    }
                    .buttonStyle(.plain)
                }
            }
            SettingsGroup {
                ForEach(Array(template.weeks.enumerated()), id: \.element.id) { index, week in
                    if index > 0 { SettingsDivider() }
                    PlanWeekRow(week: week.week, phase: week.phase, phaseLabel: week.phaseLabel, keys: week.keys,
                                current: isActive && active?.started == true && active?.week == week.week)
                        .padding(.horizontal, 16)
                }
            }
            if let started {
                Card {
                    WidgetHeader(title: L10n.tr("Plán začíná"), color: Palette.green)
                    Text(started.firstWeek > 1 ? L10n.f("Začínáš týdnem %@.", String(started.firstWeek)) : L10n.f("První týden od %@.", Fmt.dayMonth(startDate ?? "")))
                        .font(Typo.sentence(20)).foregroundStyle(Palette.ink)
                }
            } else if isActive {
                SecondaryButton(title: "Ukončit plán", systemImage: "xmark") { confirmStop = true }
                    .disabled(busy || model.demo)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    SectionLabel(text: "Dny v posilovně")
                    PlanDayChips(days: days, added: ownDays ? [] : gymPreview?.added ?? [], toggle: toggle)
                    if consecutive, (gymPreview?.gym?.perWeek ?? 3) <= 3 {
                        Text("Mezi silovými tréninky nech den volna: dva dny po sobě plán počítá jako jeden.")
                            .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                if template.locked == true { ProPlanOffer() } else {
                PrimaryButton(title: L10n.tr(active == nil ? "Začít plán" : "Začít tento plán"), systemImage: "flag", busy: busy) {
                    var body: JSONObject = ["action": .string("start"), "templateId": .string(template.id)]
                    if !days.isEmpty { body["days"] = .array(days.map { .number(Double($0)) }) }
                    if let n = perWeekChoice ?? gymPreview?.gym?.perWeek { body["perWeek"] = .number(Double(n)) }
                    Task { await act(body) }
                }
                .disabled(busy || model.demo)
                }
            }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
        }
        .confirmationDialog("Ukončit plán?", isPresented: $confirmStop, titleVisibility: .visible) {
            Button("Ukončit plán", role: .destructive) { Task { await act(["action": .string("stop"), "sport": .string(template.sport)]) } }
        }
        .sheet(isPresented: $editingDays, onDismiss: { Task { await loadGym() } }) {
            DaysAndTimeSheet(sport: "gym", range: 2...7, initial: gymPreview?.gym?.days.map(\.day) ?? days, time: gymPreview?.time)
        }
        .task(id: [perWeekChoice ?? 0] + (ownDays ? days : [])) {
            guard !model.demo else { return }
            await loadGym()
        }
    }

    private func loadGym() async {
        guard let preview = try? await model.api.trainingPlanPreview(templateId: template.id, days: ownDays ? days : nil, perWeek: perWeekChoice) else { return }
        gymPreview = preview
        if !ownDays && !isActive { days = preview.days }
    }

    private func setPerWeek(_ n: Int) async {
        busy = true
        defer { busy = false }
        do {
            _ = try await model.api.trainingPlanAction(["action": .string("perWeek"), "perWeek": .number(Double(n))])
            await model.refreshTraining()
            error = nil
            await loadGym()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Two chosen days in a row (Sunday and Monday too).
    private var consecutive: Bool { days.contains { days.contains(($0 + 1) % 7) } }

    private func toggle(_ i: Int) {
        ownDays = true
        if days.contains(i) { if days.count > 1 { days.removeAll { $0 == i } } } else { days = (days + [i]).sorted() }
        // A gym day is a session: the days picked are the sessions a week.
        perWeekChoice = min(7, max(2, days.count))
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(Typo.number(26)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(Typo.caption).foregroundStyle(Palette.muted)
        }
    }

    private func act(_ body: JSONObject) async {
        busy = true
        defer { busy = false }
        do {
            let result = try await model.api.trainingPlanAction(body)
            error = nil
            await model.refreshTraining()
            if let s = result.started {
                startDate = result.activeGym?.startDate
                started = s
            } else {
                dismiss()
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - The plan asks (Today)

/// On Today: what the plan proposes (a missed session moved, last week
/// repeated, a lighter week back from a break). Nothing changes until the
/// athlete chooses; the change can be undone. A thing in the coach's card
/// (CoachThingsCard), so plain there.
struct PlanProposalCard: View {
    @Environment(AppModel.self) private var model
    let proposal: TodaySnapshot.PlanProposal
    var plain = false
    /// After an answer: the screen showing it loads again (the plan's screen).
    var changed: () async -> Void = {}
    @State private var choice: String?
    @State private var picking = false
    @State private var busy = false
    @State private var done: String?
    @State private var error: String?

    private var selected: TodaySnapshot.PlanProposal.Option? {
        proposal.options.first { $0.id == (choice ?? proposal.options.first { $0.recommended == true }?.id ?? proposal.options.first?.id) }
    }

    var body: some View {
        MaybeCard(plain: plain) {
            if let done {
                HStack(spacing: 12) {
                    Image(systemName: "checkmark").scaledFont(13, weight: .bold, cap: .denseCap).foregroundStyle(Palette.onAccent)
                        .frame(width: 28, height: 28).background(Palette.green, in: Circle())
                    Text(done).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Spacer()
                    Button { Task { await undo() } } label: {
                        Label("Zpět", systemImage: "arrow.uturn.backward").font(Typo.bodyStrong).foregroundStyle(Palette.amber)
                    }
                    .disabled(busy)
                }
            } else {
                WidgetHeader(title: proposal.title, color: proposal.type == "harder" ? Palette.blue : Palette.amberBar)
                if let headline = proposal.headline {
                    // A change the plan made already (approved mockup 1-trend-misto-jednoho-rana, 3 Nov 2026).
                    Text(headline).font(Typo.heading(24)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                    Text(proposal.text).font(.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    if let chart = proposal.chart { PlanHRVChart(chart: chart) }
                } else {
                    Text(proposal.text).font(Typo.coach(20)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                }
                if proposal.options.count > 1 {
                    VStack(spacing: 0) {
                        ForEach(Array(proposal.options.enumerated()), id: \.element.id) { index, option in
                            if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                            Button { choice = option.id } label: { row(option) }.buttonStyle(.plain)
                        }
                    }
                }
                HStack(spacing: 10) {
                    PrimaryButton(title: selected?.id == "pick" ? L10n.tr("Vybrat den") : proposal.button, busy: busy) {
                        if selected?.id == "pick" { picking = true } else if proposal.keep != nil { Task { await send(["choice": .string("ok")], done: nil) } } else { Task { await apply(selected) } }
                    }
                    if let keep = proposal.keep {
                        SecondaryButton(title: keep) { Task { await send(["choice": .string("keep")], done: nil) } }
                    } else {
                        SecondaryButton(title: "Nechat") { Task { await send(["choice": .string("keep")], done: nil) } }
                            .frame(width: 120)
                    }
                }
                .disabled(busy || model.demo)
            }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
        }
        .sheet(isPresented: $picking) {
            PlanDayPicker(title: proposal.text, days: proposal.days ?? []) { date in
                picking = false
                Task { await send(["choice": .string("move"), "date": .string(date)], done: L10n.f("Přesunuto na %@", Fmt.dayMonth(date))) }
            }
            .presentationDetents([.height(300)])
        }
    }

    private func row(_ option: TodaySnapshot.PlanProposal.Option) -> some View {
        let on = option.id == selected?.id
        return HStack(spacing: 12) {
            Image(systemName: on ? "checkmark.circle.fill" : "circle")
                .scaledFont(21).foregroundStyle(on ? Palette.amberBar : Palette.faint)
            Text(option.label).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            if option.recommended == true {
                Text("doporučeno").font(.caption2.weight(.medium)).foregroundStyle(Palette.amber)
                    .padding(.horizontal, 7).padding(.vertical, 2).background(Palette.amberSoft, in: Capsule())
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 11)
        .contentShape(Rectangle())
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func apply(_ option: TodaySnapshot.PlanProposal.Option?) async {
        guard let option else { return }
        var body: JSONObject = ["choice": .string(option.id)]
        if let date = option.date { body["date"] = .string(date) }
        await send(body, done: option.label)
    }

    private func send(_ body: JSONObject, done label: String?) async {
        busy = true
        defer { busy = false }
        do {
            var b = body
            b["action"] = .string("proposal")
            // The server applies the answer only to this card's kind of proposal.
            b["type"] = .string(proposal.type)
            _ = try await model.api.trainingPlanAction(b)
            error = nil
            if let label { done = label } else { await model.refresh() }
            await model.refreshTraining()
            await changed()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func undo() async {
        busy = true
        defer { busy = false }
        do {
            _ = try await model.api.trainingPlanAction(["action": .string("undo")])
            done = nil
            await model.refresh()
            await model.refreshTraining()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// The last 14 mornings of HRV against the athlete's usual range: the line
/// turns amber where it runs below the band.
struct PlanHRVChart: View {
    let chart: TodaySnapshot.PlanProposal.Chart

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            GeometryReader { geo in
                let known = chart.values.compactMap { $0 }
                let lo = min(chart.low, known.min() ?? chart.low) * 0.92, hi = max(chart.high, known.max() ?? chart.high) * 1.05
                let y: (Double) -> CGFloat = { v in geo.size.height * CGFloat(1 - (v - lo) / max(1, hi - lo)) }
                let x: (Int) -> CGFloat = { i in geo.size.width * CGFloat(i) / CGFloat(max(1, chart.values.count - 1)) }
                ZStack(alignment: .topLeading) {
                    Rectangle().fill(Palette.track).frame(height: max(2, y(chart.low) - y(chart.high))).offset(y: y(chart.high))
                    ForEach(Array(chart.values.indices.dropLast()), id: \.self) { i in
                        if let a = chart.values[i], let b = chart.values[i + 1] {
                            Path { p in p.move(to: CGPoint(x: x(i), y: y(a))); p.addLine(to: CGPoint(x: x(i + 1), y: y(b))) }
                                .stroke(b < chart.low ? Palette.amberBar : Palette.muted, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                        }
                    }
                }
            }
            .frame(height: 64)
            HStack {
                Text(verbatim: "HRV, " + L10n.plural("%lld dní", chart.values.count)).font(Typo.caption).foregroundStyle(Palette.muted)
                Spacer()
                Text("pás = obvyklé rozmezí").font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: L10n.tr("HRV za 14 dní proti obvyklému rozmezí")))
    }
}

/// The days left in the week for a missed session, and its time (any time).
struct PlanDayPicker: View {
    let title: String
    let days: [String]
    let pick: (String) -> Void
    @State private var day: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Přesunout trénink").font(.headline).foregroundStyle(Palette.ink)
            HStack(spacing: 8) {
                ForEach(days, id: \.self) { d in
                    Button { day = d } label: {
                        VStack(spacing: 2) {
                            Text(Fmt.weekdayShort(d)).font(.caption.weight(.medium))
                            Text(String(Int(d.suffix(2)) ?? 0)).font(Typo.number(22))
                        }
                        .foregroundStyle(day == d ? Palette.onAccent : Palette.ink)
                        .frame(maxWidth: .infinity).padding(.vertical, 8)
                        .background(day == d ? Palette.amberBar : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                }
            }
            PrimaryButton(title: day.map { L10n.f("Přesunout na %@", Fmt.weekdayShort($0)) } ?? L10n.tr("Vyber den")) {
                if let day { pick(day) }
            }
            .disabled(day == nil)
        }
        .padding(20)
        .onAppear { day = days.first }
    }
}

/// On Today while sick, injured or on a break with a plan: the plan waits;
/// back to training, or the status for longer.
struct PlanPausedCard: View {
    @Environment(AppModel.self) private var model
    @State private var editing = false
    @State private var busy = false

    var body: some View {
        let status = model.athleteStatus ?? .active
        let kind = AthleteStatusKind.from(status.status)
        Card {
            WidgetHeader(title: L10n.tr("Stav"), color: kind.color)
            Text(kind.title + (status.statusUntil.map { " " + AthleteStatusSheet.untilText($0) } ?? ""))
                .font(Typo.sentence(20)).foregroundStyle(Palette.ink)
            HStack(spacing: 10) {
                SecondaryButton(title: "Už jsem v pořádku") {
                    Task {
                        busy = true
                        defer { busy = false }
                        try? await model.setAthleteStatus("active", until: nil, note: nil)
                    }
                }
                SecondaryButton(title: "Prodloužit") { editing = true }
            }
            .disabled(busy || model.demo)
        }
        .sheet(isPresented: $editing) { AthleteStatusSheet(current: status) }
    }
}

// MARK: - One session of the plan

/// One session of the plan: its profile, steps and sending it to the watch.
struct PlanSessionView: View {
    @Environment(AppModel.self) private var model
    let session: PlanWeekDetail.Session
    let sport: String

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: session.workout?.name ?? session.label) {
            VStack(alignment: .leading, spacing: 0) {
                SectionLabel(text: Fmt.capitalized(Fmt.weekdayShort(session.date)) + " " + Fmt.dayMonth(session.date)).padding(.top, 24)
                Text(session.workout?.name ?? session.label ?? "").font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink).padding(.top, 10)
                HStack(spacing: 18) {
                    if let m = session.workout?.duration_minutes ?? session.minutes { meta("Délka", Fmt.duration(Int(m))) }
                    if let t = session.workout?.target_load { meta("Zátěž", Fmt.int(t) + " TSS") }
                    if let f = session.workout?.intensity_factor { meta("IF", Fmt.decimal(f, digits: 2)) }
                }
                .padding(.top, 16)
                if let change = session.change { PlanChangeCard(change: change).padding(.top, 16) }
                if let blocks = session.workout?.steps, !WorkoutProfile.segments(blocks).isEmpty {
                    Card { WorkoutProfile(blocks: blocks, sport: sport) }.padding(.top, 16)
                    SectionLabel(text: "Průběh").padding(.top, 26)
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in StepBlockRow(block: block) }
                    }
                    .padding(.top, 10)
                }
                if let description = session.workout?.description, !description.isEmpty {
                    Text(description).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
                }
                if let workout = session.workout, !model.demo {
                    WatchWorkoutButton(workout: workout, title: workout.name ?? session.label ?? "").padding(.top, 18)
                }
            }
        }
    }

    private func meta(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(LocalizedStringKey(title)).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(value).font(Typo.number(22)).foregroundStyle(Palette.ink)
        }
    }
}

/// Why the session changed and the session it was (approved mockup
/// 3-proc-se-trenink-zmenil, 3 Nov 2026).
struct PlanChangeCard: View {
    let change: PlanWeekDetail.Change

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: change.symbol).scaledFont(17, weight: .semibold).foregroundStyle(change.color)
                Text(change.text).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(16)
            .background(change.color.opacity(0.12), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            if let original = change.original, let label = original.label {
                SectionLabel(text: "Původně").padding(.top, 20)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: label).strikethrough(change.kind != "shorter").font(Typo.bodyStrong).foregroundStyle(Palette.muted)
                    Text(verbatim: originalLine(original)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
                .cardSurface(cornerRadius: 22)
                .padding(.top, 10)
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// "55 min, út 10. 3.": the original length and its day.
    private func originalLine(_ o: PlanWeekDetail.Change.Original) -> String {
        var parts: [String] = []
        if let m = o.minutes { parts.append(planDuration(Int(m.rounded()))) }
        if let d = o.date { parts.append(Fmt.weekdayShort(d) + " " + Fmt.dayMonth(d)) }
        if let now = o.now { parts.append(L10n.f("teď %@", Fmt.weekdayShort(now) + " " + Fmt.dayMonth(now))) }
        return parts.joined(separator: ", ")
    }
}

/// FREE or PRO beside a plan in the list, once some plans need Pro.
struct PlanBadge: View {
    let pro: Bool

    var body: some View {
        Text(verbatim: L10n.tr(pro ? "PRO" : "ZDARMA"))
            .scaledFont(11, weight: .bold, cap: .denseCap).tracking(0.6)
            .foregroundStyle(pro ? Night.lilac : Palette.green)
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background((pro ? Night.lilac : Palette.green).opacity(0.16), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityLabel(L10n.tr(pro ? "v Aurin Pro" : "zdarma"))
    }
}

/// A plan of Aurin Pro without Pro, instead of "Začít plán": what an adaptive
/// plan does and the way to the offer (approved mockup 2-zamcene-plany, 3 Nov 2026).
struct ProPlanOffer: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    PlanBadge(pro: true)
                    Text("Adaptivní tréninkový plán").font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                }
                Text("Každý trénink se řídí tvou regenerací, pokrokem a časem, který máš.")
                    .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(LinearGradient(colors: [Night.lilac.opacity(0.2), Night.mint.opacity(0.08)], startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Night.lilac.opacity(0.3)))
            Button { Paywall.present(model) } label: {
                Text("Začít s Aurin Pro").font(Typo.bodyStrong).foregroundStyle(Night.violet)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(Night.lavender, in: Capsule())
            }
            .buttonStyle(.plain)
            if ProStore.shared.trialEligible {
                Text("7denní zkouška zdarma na 12měsíčním tarifu").font(.footnote).foregroundStyle(Palette.muted)
            }
        }
    }
}
