import SwiftUI

/// Training (1.2 look): the goal card under the week strip, on a landscape.
/// "WEEK 9 OF 12, BUILD", the plan's name, the race day with its countdown and
/// a bar for every week (done tinted, the current one strong, the rest pale).
/// Without a plan "At your own pace" with Start a workout and Choose a plan;
/// on a day with a planned workout only one row, so the workout stays on top.
struct PlanSummaryCard: View {
    @Environment(AppModel.self) private var model
    let training: TrainingSnapshot
    /// A planned workout still waits today: its card has the Start button.
    var workoutToday = false
    @State private var plans: TrainingPlans?
    @State private var tried = false
    @State private var choosing = false

    var body: some View {
        VStack(spacing: 0) {
            if let card {
                RouteLink(route: .trainingPlan) { PlanCardBody(card: card) }
            } else if (tried || model.demo) && !workoutToday {
                OwnPaceCard(start: { model.open(.trainingMode(training.date)) }, choose: open)
            } else if tried || model.demo {
                // Only once the plans are loaded: no "Žádný tréninkový plán" flash before a plan shows.
                Button(action: open) {
                    HStack(spacing: 8) {
                        Text(verbatim: L10n.tr("Žádný tréninkový plán")).font(Typo.body).foregroundStyle(Palette.muted)
                        Spacer(minLength: 8)
                        Text(verbatim: L10n.tr("Vybrat plán")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
                    }
                    .padding(.horizontal, 16).frame(minHeight: 52)
                    .cardSurface(cornerRadius: 18)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressableCardStyle())
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isButton)
            }
        }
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

    /// The running plan once loaded; before that (and in the sample day) the
    /// race from the training answer, so the card never jumps in later.
    private var card: PlanCardData? {
        if let plans {
            if let active = plans.active ?? plans.activeGym { return .init(active: active, event: training.event) }
            return nil
        }
        return training.event.flatMap(PlanCardData.init(event:))
    }

    private func open() {
        if plans != nil { choosing = true; return }
        Task { await load(); choosing = plans != nil }
    }

    private func load() async {
        if let fresh = try? await model.api.trainingPlans() { plans = fresh }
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

    /// Every week of the plan as "done", "now" or "next".
    var weeks: [String] {
        phases.flatMap { phase -> [String] in
            guard let count = phase.weeks, count > 0 else { return [] }
            guard phase.state == "now", let week = phase.week else { return Array(repeating: phase.state, count: count) }
            return (1...count).map { $0 < week ? "done" : $0 == week ? "now" : "next" }
        }
    }

    init(name: String, line: String, daysLeft: Int? = nil, raceDate: String? = nil, phases: [Phase]) {
        self.name = name
        self.line = line
        self.daysLeft = daysLeft
        self.raceDate = raceDate
        self.phases = phases
    }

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
        self.init(name: active.name, line: line, daysLeft: days.flatMap { $0 >= 0 ? $0 : nil } ?? (active.template.race != nil ? event?.daysLeft : nil),
                  raceDate: active.raceDate, phases: phases)
    }

    /// The race alone (the sample day, or until the plans load).
    init?(event: TrainingSnapshot.Event) {
        guard let name = event.name, !event.phases.isEmpty else { return nil }
        let now = event.phases.first { $0.state == "now" }
        // The week inside the phase, as the server counts it: how long the whole
        // plan is comes only with the plan.
        var line = now?.label ?? L10n.tr("Plán")
        if let week = now?.week, let weeks = now?.weeks { line += ", " + L10n.f("týden %@ z %@", String(week), String(weeks)) }
        self.init(name: name, line: line, daysLeft: event.daysLeft, raceDate: event.date,
                  phases: event.phases.map { .init(weeks: $0.weeks ?? Self.weeks(from: $0.from, to: $0.to), state: $0.state, week: $0.week) })
    }

    /// Whole weeks between two days, both included.
    private static func weeks(from: String?, to: String?) -> Int? {
        guard let from = from.flatMap({ ISODay.date($0) }), let to = to.flatMap({ ISODay.date($0) }), to >= from else { return nil }
        return max(1, Int(((to.timeIntervalSince(from) / 86400 + 1) / 7).rounded()))
    }
}

struct PlanCardBody: View {
    let card: PlanCardData

    private static let ink = Color(light: 0x2D2117, dark: 0xFFF5E3)

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: card.line).font(.caption.weight(.semibold)).textCase(.uppercase).tracking(0.9)
                .fixedSize(horizontal: false, vertical: true)
            Text(verbatim: card.name).font(Typo.heading(33, relativeTo: .title))
                .lineLimit(3).minimumScaleFactor(0.7)
                .fixedSize(horizontal: false, vertical: true)
            if let when { Text(verbatim: when).font(Typo.bodyStrong).fixedSize(horizontal: false, vertical: true) }
            if !card.weeks.isEmpty {
                HStack(spacing: 3) {
                    ForEach(Array(card.weeks.enumerated()), id: \.offset) { _, state in
                        Capsule().fill(color(state)).frame(height: 5)
                    }
                }
                .padding(.top, 10)
                .accessibilityHidden(true)
            }
        }
        .foregroundStyle(Self.ink)
        .padding(.horizontal, 17).padding(.vertical, 16)
        .frame(maxWidth: .infinity, minHeight: 142, alignment: .bottomLeading)
        .background {
            Landscape(tone: .sand)
                // The words stand on the paper side of the picture.
                .overlay(LinearGradient(stops: [.init(color: Self.veil.opacity(0.96), location: 0),
                                                .init(color: Self.veil.opacity(0.7), location: 0.55),
                                                .init(color: Self.veil.opacity(0), location: 1)],
                                        startPoint: .leading, endPoint: .trailing))
        }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private static let veil = Color(light: 0xFFEFD8, dark: 0x241A14)

    /// "Nov 1, 24 days to go", "race today".
    private var when: String? {
        guard let days = card.daysLeft else { return nil }
        guard days > 0 else { return Fmt.capitalized(L10n.tr("závod dnes")) }
        let left = String(days) + "\u{00A0}" + L10n.f("%@ do závodu", L10n.plural("dní", days))
        return card.raceDate.map { Fmt.dayMonthShort($0) + ", " + left } ?? left
    }

    private func color(_ state: String) -> Color {
        switch state {
        case "done": return Color(light: 0xA45621, dark: 0xFBAD5F, alpha: 0.66)
        case "now": return Color(light: 0x713607, dark: 0xFFFFFF)
        default: return Color(light: 0xFFFFFF, dark: 0xFFFFFF, alpha: 0.66, darkAlpha: 0.25)
        }
    }
}

/// No plan (1.2 concept): a quiet landscape, "At your own pace", a workout to
/// start right away and the way to the plans.
struct OwnPaceCard: View {
    let start: () -> Void
    let choose: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Landscape(tone: .sand, band: 70...225)
                .saturation(0.4)
                .overlay(LinearGradient(colors: [Palette.card.opacity(0), Palette.card], startPoint: .init(x: 0.5, y: 0.6), endPoint: .bottom))
                .frame(height: 122)
            VStack(alignment: .leading, spacing: 6) {
                Text(verbatim: L10n.tr("Vlastním tempem")).font(Typo.heading(34, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(verbatim: L10n.tr("Začni trénink, kdykoli chceš. Nepotřebuješ plán ani hodinky.")).font(Typo.body).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Button(action: start) {
                    Text(verbatim: L10n.tr("Začít cvičit")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(Palette.button, in: Capsule())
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
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
    }
}
