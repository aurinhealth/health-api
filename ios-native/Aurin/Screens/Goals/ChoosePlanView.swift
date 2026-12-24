import SwiftUI

// "Choose a plan" (aurin-domov design/schvalene.md, choose-plan and goals): what
// the athlete wants to achieve, then the race or the plan for it. Each goal
// opens its own sheet; what is picked there opens as a page once it closes.

/// What a plan is started from: its id, the race it is for and picked sports.
struct PlanPick: Hashable {
    var templateId: String
    var race: RaceDraft? = nil
    /// A multisport plan without a race: its two or three sports.
    var sports: [String] = []
    /// It doesn't change the saved goal: it goes with losing weight, or was not picked as a goal.
    var beside = false
}

struct ChoosePlanView: View {
    @Environment(AppModel.self) private var model
    @State private var failed = false
    @State private var sheet: PlanGoal?
    /// Picked in the sheet, opened after it has closed.
    @State private var next: AppRoute?
    @State private var profile: JSONObject?

    var body: some View {
        DetailScreen(glow: Palette.Glow.ghost, title: L10n.tr("Vyber plán")) {
            ChoosePlanContent(plans: model.trainingPlans, profile: profile, failed: failed, retry: load, focus: { model.push(.trainingFocus) }) { goal in
                if goal == .lose { model.push(.loseWeight) } else { sheet = goal }
            }
        }
        .task { await load() }
        // "Choose another race" from a race with too little time.
        .onAppear { if model.choosingRace { model.choosingRace = false; sheet = .race } }
        .sheet(item: $sheet, onDismiss: { if let route = next { next = nil; model.push(route) } }) { goal in
            PlanGoalSheet(goal: goal, profile: profile) { route in next = route; sheet = nil }
        }
    }

    private func load() async {
        guard !model.demo else { return }
        async let saved = try? model.api.profile()
        do { try await model.freshPlans(); failed = false } catch { failed = model.trainingPlans == nil }
        if let saved = await saved { profile = saved }
    }
}

/// The four goals of the approved screen, in its order.
enum PlanGoal: String, CaseIterable, Identifiable {
    case race, strength, lose, fitness
    var id: String { rawValue }

    var title: String { L10n.tr(["race": "Závod", "strength": "Síla", "lose": "Zhubnout", "fitness": "Kondice"][rawValue] ?? "") }
    var line: String {
        switch self {
        case .race: L10n.tr("Připrav se na den závodu")
        case .strength: L10n.tr("Naber svaly nebo zvedej víc")
        case .lose: L10n.tr("Zhubni a udrž si kondici")
        case .fitness: L10n.tr("Zlepši se i bez závodu")
        }
    }
    var picture: PlanPicture {
        switch self {
        case .race: .newyork
        case .strength: .plates
        case .lose: .trail
        case .fitness: .road
        }
    }

    /// As the profile keeps it (goalType, src/athlete-focus.js GOAL_TYPES).
    var profile: String { self == .strength ? "muscle" : rawValue }

    /// The goal into the profile, like Settings → Goals. The athlete's own words stay.
    func applied(to profile: JSONObject) -> JSONObject {
        var next = profile
        next["goalType"] = .string(self.profile)
        let words = next["sportGoal"]?.string ?? ""
        if words.isEmpty || FocusChoice.goalTexts.values.contains(words) { next["sportGoal"] = .string(FocusChoice.goalTexts[self.profile] ?? "") }
        return next
    }

    /// The saved goal; before the profile is here (or without one) what the running
    /// plan is for. A gym plan beside another one is an addition to it.
    static func current(_ plans: TrainingPlans?, profile: JSONObject? = nil) -> PlanGoal? {
        if let type = profile?["goalType"]?.string, let goal = allCases.first(where: { $0.profile == type }) { return goal }
        if let active = plans?.active { return active.template.race != nil ? .race : .fitness }
        return plans?.activeGym == nil ? nil : .strength
    }
}

/// The page without its scroll view and sheets, so tests render it whole.
struct ChoosePlanContent: View {
    let plans: TrainingPlans?
    var profile: JSONObject? = nil
    var failed = false
    var retry: () async -> Void = {}
    var focus: () -> Void = {}
    let pick: (PlanGoal) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: L10n.tr("Vyber plán")).font(Typo.heading(36, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader).padding(.top, 18)
            Text(verbatim: L10n.tr("Čeho chceš dosáhnout?")).font(Typo.body).foregroundStyle(Palette.muted).padding(.bottom, 6)
            let current = PlanGoal.current(plans, profile: profile)
            ForEach(PlanGoal.allCases) { goal in
                Button { pick(goal) } label: {
                    PlanPhoto(picture: goal.picture, title: goal.title, subtitle: goal.line, top: current == goal ? L10n.tr("Tvůj cíl teď") : nil, style: .goal)
                }
                .buttonStyle(PressableCardStyle())
                .accessibilityIdentifier("goal.\(goal.rawValue)")
            }
            if failed {
                RetryRow(message: "Plány se nepodařilo načíst.", retry: retry)
            } else if current != nil {
                Button(action: focus) {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: L10n.tr("Nechat si cíl")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text(verbatim: L10n.tr("Změnit sporty, zkušenost nebo čas")).font(Typo.body).foregroundStyle(Palette.muted)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 13)
                    .cardSurface(cornerRadius: 24).contentShape(Rectangle())
                }
                .buttonStyle(PressableCardStyle())
                .padding(.top, 8)
            }
        }
    }
}

// MARK: - The sheets

/// One goal's plans: the races, the gym plans or the plans without a race.
struct PlanGoalSheet: View {
    @Environment(AppModel.self) private var model
    let goal: PlanGoal
    var profile: JSONObject? = nil
    let pick: (AppRoute) -> Void
    @State private var sport = "ride"

    var body: some View {
        SheetFrame(title: goal == .race ? "Vyber závod" : goal == .strength ? "Síla" : "Kondice", fitted: goal == .strength) {
            if let plans = model.trainingPlans {
                PlanGoalList(goal: goal, plans: plans, profile: profile, sport: $sport, pick: pick)
            } else {
                PlansLoading()
            }
        }
        .glassSheetBackground()
        .onAppear { sport = Self.firstSport(model.trainingPlans, goal: goal) }
    }

    /// The running plan's sport, else the athlete's race list starts with Ride.
    static func firstSport(_ plans: TrainingPlans?, goal: PlanGoal) -> String { plans?.active?.template.sport ?? "ride" }
}

/// The plans on their way into a sheet; without a network it offers to try again.
struct PlansLoading: View {
    @Environment(AppModel.self) private var model
    @State private var failed = false

    var body: some View {
        Group {
            if failed { RetryRow(message: "Plány se nepodařilo načíst.") { await load() } }
            else { ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40) }
        }
        .task { await load() }
    }

    private func load() async {
        guard !model.demo else { return }
        do { try await model.freshPlans(); failed = false } catch { failed = !Task.isCancelled }
    }
}

struct PlanGoalList: View {
    let goal: PlanGoal
    let plans: TrainingPlans
    var profile: JSONObject? = nil
    @Binding var sport: String
    var today = AppModel.localDate(Date())
    let pick: (AppRoute) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            switch goal {
            case .race: races
            case .strength: cards(["gym-muscle", "gym-strength", "gym-home"])
            default:
                SportChips(sport: $sport)
                cards(Self.fitness[sport] ?? [])
            }
        }
    }

    /// The plans without a race by sport.
    static let fitness = ["ride": ["ride-base", "ride-ftp", "ride-vo2"], "run": ["run-maintain", "run-5k-start"], "swim": ["swim-400", "swim-1500", "swim-css"], "triathlon": ["multi-base"]]

    private var gated: Bool { plans.templates.contains { $0.locked == true } }

    @ViewBuilder private var races: some View {
        Text(verbatim: L10n.tr("Sport")).font(Typo.body).foregroundStyle(Palette.ink)
        SportChips(sport: $sport)
        heading("Vlastní závod")
        let own = RaceDraft.own(sport)
        Button { pick(.racePlan(own)) } label: {
            PlanPhoto(picture: own.picture, title: SportChips.name(sport),
                      subtitle: L10n.tr(sport == "run" ? "Zadej vzdálenost, datum a cílový čas" : "Zadej vzdálenost a datum"), style: .own)
        }
        .buttonStyle(PressableCardStyle())
        heading("Oblíbené závody")
        ForEach(PopularRace.all.filter { $0.sport == sport }) { race in
            let template = plans.templates.first { $0.id == race.plan }
            Button { pick(isCurrent(race) && plans.active?.templateId == race.plan ? .trainingPlan : .racePlan(RaceDraft(race, today: today))) } label: {
                PlanPhoto(picture: race.picture, title: race.name, subtitle: Self.line(race, today: today),
                          badge: isCurrent(race) ? L10n.tr("Současný") : nil,
                          pro: gated && !isCurrent(race) ? template?.locked == true : nil)
            }
            .buttonStyle(PressableCardStyle())
        }
    }

    /// The athlete's saved race; before the profile is here the running plan's day.
    private func isCurrent(_ race: PopularRace) -> Bool { Self.isCurrent(race, plans: plans, profile: profile) }

    static func isCurrent(_ race: PopularRace, plans: TrainingPlans, profile: JSONObject?) -> Bool {
        if let profile { return profile["goalType"]?.string == "race" && profile["eventName"]?.string == race.name }
        guard let day = plans.active?.raceDate, plans.active?.templateId == race.plan else { return false }
        return race.date.map { day >= $0 && day <= (race.end ?? $0) } ?? false
    }

    /// "Jul 11, 2027, 154 km", "Jul 3–9, 2027" or "Expected Sep 2027". A
    /// marathon's length is in its name; the others say theirs.
    static func line(_ race: PopularRace, today: String) -> String {
        var parts: [String] = []
        if let day = race.upcoming(today) {
            parts.append(race.end.map { Fmt.dayRangeYear(day, $0) } ?? Fmt.dayMonthYear(day))
        } else if let month = race.expected, month > String(today.prefix(7)) {
            parts.append(L10n.f("Očekává se %@", Fmt.monthYear(month + "-01")))
        } else {
            parts.append(L10n.tr("Datum zadáš ty"))
        }
        if let km = race.km, km != 42.195 { parts.append(raceDistance(km)) }
        return parts.joined(separator: ", ")
    }

    private func heading(_ text: String) -> some View {
        Text(verbatim: L10n.tr(text)).font(Typo.heading(25, relativeTo: .title2)).foregroundStyle(Palette.ink)
            .accessibilityAddTraits(.isHeader).padding(.top, 8)
    }

    @ViewBuilder private func cards(_ ids: [String]) -> some View {
        ForEach(ids, id: \.self) { id in
            if let template = plans.templates.first(where: { $0.id == id }) {
                let current = plans.active?.templateId == id || plans.activeGym?.templateId == id
                Button { pick(current ? .trainingPlan : .planPreview(PlanPick(templateId: id))) } label: {
                    PlanPhoto(picture: .plan(id), title: PlanWords.name(template), subtitle: PlanWords.goal(template) + "\n" + PlanWords.length(template),
                              badge: current ? L10n.tr("Současný") : nil, pro: gated && !current ? template.locked == true : nil)
                }
                .buttonStyle(PressableCardStyle())
            }
        }
    }
}

/// A plan's words on the approved cards: shorter than the server's ("Higher
/// FTP", not "Cycling: FTP"). Plans not listed here keep the server's.
enum PlanWords {
    static func name(_ template: TrainingPlans.Template) -> String { name(template.id, template.name) }

    static func name(_ id: String, _ name: String) -> String {
        switch id {
        case "ride-base": L10n.tr("Základ")
        case "ride-ftp": L10n.tr("Vyšší FTP")
        case "ride-vo2": L10n.tr("Blok VO₂max")
        case "tri-sprint": L10n.tr("Sprint triatlon")
        case "run-ultra": L10n.tr("Ultramaraton")
        default: name
        }
    }

    static func goal(_ template: TrainingPlans.Template) -> String {
        switch template.id {
        case "gym-muscle": L10n.tr("Naber svaly na celém těle, 8–12 opakování.")
        case "gym-strength": L10n.tr("Zvedni víc ve dřepu, benchi a mrtvém tahu.")
        case "gym-home": L10n.tr("Posiluj s vlastní vahou.")
        case "gym-cycling": L10n.tr("Silnější a stabilnější nohy.")
        case "gym-running": L10n.tr("Síla a kontrola na jedné noze.")
        case "gym-swimming": L10n.tr("Silnější ramena a střed těla.")
        case "ride-base": L10n.tr("Vytrvalost na delší jízdy.")
        case "ride-ftp": L10n.tr("Udrž vyšší výkon déle.")
        case "ride-vo2": L10n.tr("Krátké a tvrdé úseky.")
        case "run-5k-start": L10n.tr("Začni krátkým během a chůzí.")
        case "run-maintain": L10n.tr("Udrž si běhání mezi závody.")
        case "swim-400": L10n.tr("Spoj krátké délky do jednoho plavání.")
        case "swim-1500": L10n.tr("Dopracuj se k 1 500 m vcelku.")
        case "swim-css": L10n.tr("Zrychli díky sériím na čas.")
        case "multi-base": L10n.tr("Každý týden dva nebo tři sporty.")
        default: template.goal
        }
    }

    /// "10 weeks, 3 times a week".
    static func length(_ template: TrainingPlans.Template) -> String {
        let sessions = template.perSport.map { $0.values.reduce(0, +) } ?? template.days.first ?? 0
        let weeks = L10n.plural("%lld týdnů", template.weeksCount)
        return sessions > 0 ? weeks + ", " + L10n.plural("%lld× týdně", sessions) : weeks
    }
}

/// Ride, Run, Swim, Multisport: one of them, on black. Two rows with a big text.
struct SportChips: View {
    @Binding var sport: String
    @Environment(\.dynamicTypeSize) private var typeSize

    static let ids = ["ride", "run", "swim", "triathlon"]
    static func name(_ id: String) -> String { id == "triathlon" ? "Multisport" : PlanSportChips.name(id) }

    var body: some View {
        if typeSize.isAccessibilitySize {
            VStack(spacing: 6) { row(Array(Self.ids.prefix(2))); row(Array(Self.ids.suffix(2))) }
        } else {
            row(Self.ids)
        }
    }

    private func row(_ ids: [String]) -> some View {
        HStack(spacing: 6) {
            ForEach(ids, id: \.self) { id in
                ChoiceCapsule(title: Self.name(id), on: sport == id) { sport = id }
            }
        }
        .sensoryFeedback(.selection, trigger: sport)
    }
}

/// One choice of a row: black when chosen, a card otherwise. As wide as its share.
struct ChoiceCapsule: View {
    let title: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button { withMotion(.snappy, action) } label: {
            Text(verbatim: title).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                .foregroundStyle(on ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(on ? Palette.button : Palette.card, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
