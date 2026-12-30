import SwiftUI

/// Training (approved look-training): the goal card under the week strip, on the
/// race's or the plan's photo. "WEEK 9 OF 12, BUILD", the name, the race day with
/// its countdown and a bar for every week. Without a plan "At your own pace" with
/// Start a workout and Choose a plan; once closed, only "Choose a plan" beside the
/// Today title. A planned workout has its own Start, so that day shows no card and
/// the title row offers Week plan and the plans (TrainingContent).
struct PlanSummaryCard: View {
    @Environment(AppModel.self) private var model
    let training: TrainingSnapshot
    /// A planned workout still waits today: its card has the Start button.
    var workoutToday = false
    /// No plan and no card about it here: Training's title row offers the plans.
    @Binding var noPlan: Bool
    /// The card without a plan was closed: it never comes back.
    @AppStorage("training.ownPaceClosed") private var closed = false
    /// The last plan's picture, so the photo doesn't change once the plans load.
    @AppStorage("training.planPicture") private var lastPicture = ""
    @State private var plans: TrainingPlans?
    @State private var tried = false

    var body: some View {
        VStack(spacing: 0) {
            if let card {
                RouteLink(route: .trainingPlan) { PlanCardBody(card: card) }
            } else if let race {
                // A race saved without a plan: its day, and the way to a plan for it.
                RouteLink(route: .choosePlan, before: keep) { PlanCardBody(card: race) }
            } else if offersPlans, !closed, !workoutToday {
                OwnPaceCard(start: { model.open(.trainingMode(training.date)) },
                            choose: { keep(); model.push(.choosePlan) },
                            close: { withMotion(.snappy) { closed = true } })
            }
        }
        .onChange(of: failed || offersPlans && (closed || workoutToday), initial: true) { _, now in noPlan = now }
        .task {
            guard !model.demo else { return }
            await load()
        }
        // Back from a plan (started, stopped, finished): its state again.
        .onAppear { if tried, !model.demo { Task { await load() } } }
    }

    /// The running plan once loaded; before that (and in the sample day) the
    /// race from the training answer, so the card never jumps in later.
    private var card: PlanCardData? {
        if let plans {
            if let active = plans.active ?? plans.activeGym { return .init(active: active, event: training.event) }
            return nil
        }
        guard var card = training.event.flatMap({ PlanCardData(event: $0, sample: model.demo) }) else { return nil }
        if !model.demo, let last = PlanPicture(rawValue: lastPicture) { card.picture = last }
        return card
    }

    /// Only once the plans are loaded: no card about a missing plan before a plan shows.
    private var offersPlans: Bool { (plans != nil || model.demo) && card == nil && race == nil }

    /// The plans did not load and no race stands in for them: no card, only the way to them.
    private var failed: Bool { tried && plans == nil && card == nil }

    private var race: PlanCardData? { plans == nil ? nil : training.event.flatMap(PlanCardData.init(saved:)) }

    /// Choose a plan opens with the plans already loaded here.
    private func keep() { model.trainingPlans = plans ?? model.trainingPlans }

    private func load() async {
        if let fresh = try? await model.api.trainingPlans() {
            plans = fresh
            // Choose a plan opens with them, also from the title row.
            keep()
            lastPicture = card?.picture.rawValue ?? ""
        }
        tried = true
    }
}

/// What the plan card shows, from the running plan or from the race alone.
struct PlanCardData: Equatable {
    struct Phase: Equatable {
        /// Its weeks, a bar each; nil when the server doesn't say how long it was.
        let weeks: Int?
        /// "done", "now" or "next".
        let state: String
        /// The current phase: which of its weeks runs now (1 is the first).
        var week: Int? = nil
    }

    let name: String
    /// "week 9 of 12, Build".
    let line: String
    var daysLeft: Int? = nil
    var raceDate: String? = nil
    let phases: [Phase]
    var picture: PlanPicture = .trail

    /// Every week of the plan as "done", "now" or "next".
    var weeks: [String] {
        phases.flatMap { phase -> [String] in
            guard let count = phase.weeks, count > 0 else { return [] }
            guard phase.state == "now", let week = phase.week else { return Array(repeating: phase.state, count: count) }
            return (1...count).map { $0 < week ? "done" : $0 == week ? "now" : "next" }
        }
    }

    init(name: String, line: String, daysLeft: Int? = nil, raceDate: String? = nil, phases: [Phase], picture: PlanPicture = .trail) {
        self.name = name
        self.line = line
        self.daysLeft = daysLeft
        self.raceDate = raceDate
        self.phases = phases
        self.picture = picture
    }

    /// A popular race's own photo, by its name.
    private static func picture(race name: String?) -> PlanPicture? { PopularRace.all.first { $0.name == name }?.picture }

    init(active: TrainingPlans.Active, event: TrainingSnapshot.Event?) {
        let current = active.started ? active.week : 0
        var phases: [Phase] = []
        var run: (phase: String, weeks: Int, first: Int)?
        func close() {
            guard let r = run else { return }
            let last = r.first + r.weeks - 1
            let state = last < current ? "done" : r.first <= current ? "now" : "next"
            phases.append(.init(weeks: r.weeks, state: state, week: state == "now" ? current - r.first + 1 : nil))
        }
        for week in active.template.weeks {
            if run?.phase == week.phase { run?.weeks += 1 } else { close(); run = (week.phase, 1, week.week) }
        }
        close()
        let label = active.paused == true ? L10n.tr("pozastaveno") : active.template.weeks.first { $0.week == active.week }?.phaseLabel
        let line = active.started
            ? L10n.f("týden %@ z %@", String(active.week), String(active.weeksCount)) + (label.map { ", " + $0 } ?? "")
            : L10n.f("Plán od %@", Fmt.dayMonth(active.firstDay ?? active.startDate))
        var days: Int?
        if active.template.race != nil, let race = active.raceDate, let day = ISODay.date(race), let today = ISODay.date(APIClient.localToday()) {
            days = Int((day.timeIntervalSince(today) / 86400).rounded())
        }
        // The race's own name and photo when the plan leads to its day (as TrainingFocusContent.Goal).
        let race = active.template.race != nil && active.raceDate != nil && event?.date == active.raceDate ? event?.name?.nilIfBlank : nil
        self.init(name: race ?? active.name, line: line, daysLeft: days.flatMap { $0 >= 0 ? $0 : nil } ?? (active.template.race != nil ? event?.daysLeft : nil),
                  raceDate: active.raceDate, phases: phases, picture: Self.picture(race: race) ?? .plan(active.template.id))
    }

    /// The race alone (the sample day, or until the plans load). The server sends
    /// the first phase without its length: outside the sample there is then no
    /// week and no bars, rather than a number that changes with the plan.
    init?(event: TrainingSnapshot.Event, sample: Bool = true) {
        guard let name = event.name, !event.phases.isEmpty else { return nil }
        let now = event.phases.first { $0.state == "now" }
        let phases = event.phases.map { Phase(weeks: $0.weeks ?? Self.weeks(from: $0.from, to: $0.to), state: $0.state, week: $0.week) }
        let known = sample || phases.allSatisfy { $0.weeks != nil }
        // The same words and count as the bars under them.
        let bars = known ? PlanCardData(name: name, line: "", phases: phases).weeks : []
        var line = now?.label ?? L10n.tr("Plán")
        if let week = bars.firstIndex(of: "now") { line = L10n.f("týden %@ z %@", String(week + 1), String(bars.count)) + ", " + line }
        self.init(name: name, line: line, daysLeft: event.daysLeft, raceDate: event.date,
                  phases: known ? phases : [], picture: Self.picture(race: name) ?? .trail)
    }

    /// Whole weeks between two days, both included.
    private static func weeks(from: String?, to: String?) -> Int? {
        guard let from = from.flatMap({ ISODay.date($0) }), let to = to.flatMap({ ISODay.date($0) }), to >= from else { return nil }
        return max(1, Int(((to.timeIntervalSince(from) / 86400 + 1) / 7).rounded()))
    }
}

extension PlanCardData {
    /// A race without a plan: no weeks and no phases to show.
    init?(saved event: TrainingSnapshot.Event) {
        guard let name = event.name, !name.isEmpty else { return nil }
        self.init(name: name, line: L10n.tr("Závod bez plánu"), daysLeft: event.daysLeft, raceDate: event.date, phases: [], picture: Self.picture(race: name) ?? .trail)
    }
}

struct PlanCardBody: View {
    let card: PlanCardData

    var body: some View {
        PlanPhoto(picture: card.picture, title: card.name, subtitle: when, top: card.line, style: .running, weeks: card.weeks)
            // In the two columns of a wide window it would take all the height offered.
            .fixedSize(horizontal: false, vertical: true)
    }

    /// "Nov 1, 24 days to go", "race today".
    private var when: String? {
        guard let days = card.daysLeft else { return nil }
        guard days > 0 else { return Fmt.capitalized(L10n.tr("závod dnes")) }
        let left = String(days) + "\u{00A0}" + L10n.f("%@ do závodu", L10n.plural("dní", days))
        return card.raceDate.map { Fmt.dayMonthShort($0) + ", " + left } ?? left
    }
}

/// No plan (1.2 concept): a quiet landscape, "At your own pace", a workout to
/// start right away and the way to the plans. The ✕ closes it for good.
struct OwnPaceCard: View {
    let start: () -> Void
    let choose: () -> Void
    let close: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Landscape(tone: .sand, band: 70...225)
                .saturation(0.4)
                .overlay(LinearGradient(colors: [Palette.card.opacity(0), Palette.card], startPoint: .init(x: 0.5, y: 0.6), endPoint: .bottom))
                .frame(height: 122)
                .clipped()
            VStack(alignment: .leading, spacing: 6) {
                Text(verbatim: L10n.tr("Vlastním tempem")).font(Typo.heading(34, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(verbatim: L10n.tr("Začni trénink, kdykoli chceš. Nepotřebuješ plán ani hodinky.")).font(Typo.body).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Button(action: start) {
                    Text(verbatim: L10n.tr("Začít cvičit")).font(Typo.bodyStrong).foregroundStyle(Palette.onAccent)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(Palette.green, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 12)
                .accessibilityIdentifier("training.ownPace.start")
                Button(action: choose) {
                    Text(verbatim: L10n.tr("Vybrat plán")).font(Typo.bodyStrong).foregroundStyle(Palette.Tab.training)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("training.ownPace.plans")
            }
            .padding(.horizontal, 17).padding(.top, 8).padding(.bottom, 8)
        }
        .overlay(alignment: .topTrailing) {
            Button(action: close) {
                Image(systemName: "xmark").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                    .frame(width: 32, height: 32)
                    .background(Palette.card, in: Circle())
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(6)
            .accessibilityLabel(L10n.tr("Zavřít nabídku plánu"))
            .accessibilityIdentifier("training.ownPace.close")
        }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
    }
}
