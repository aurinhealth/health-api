import SwiftUI

/// "Training focus" (approved training-focus): the goal on its picture, the
/// sports of the week, how experienced the athlete is and the time to train.
/// "Save" writes the profile (sports, mainSports, mainSport) and the
/// experience; turning Gym on or off beside a running plan asks about its plan.
struct TrainingFocusView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var profile: JSONObject?
    @State private var sports = SportsChoice()
    @State private var level: String?
    @State private var firstLevel: String?
    @State private var prefs: JSONValue?
    @State private var swims100: Bool?
    @State private var firstSwims100: Bool?
    @State private var hadGym = false
    @State private var failed = false
    @State private var saving = false
    @State private var error: String?
    @State private var addingGym = false
    @State private var stoppingGym = false

    private var plans: TrainingPlans? { model.trainingPlans }

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: L10n.tr("Zaměření tréninku")) {
            if let profile {
                TrainingFocusContent(goal: .init(plans: plans, profile: profile), sports: $sports, level: $level, swims100: $swims100, prefs: prefs,
                                     change: { model.push(.choosePlan) }, time: { model.push(.trainingTime) })
                    .disabled(saving)
                if let error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true).padding(.top, 14) }
            } else if failed {
                RetryRow(message: "Nastavení se nepodařilo načíst.") { await load() }.padding(.top, 24)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            }
        }
        .pinnedButton {
            PrimaryButton(title: L10n.tr("Uložit"), busy: saving) { Task { await save() } }
                .disabled(saving || model.demo || profile == nil || sports.kinds.isEmpty)
        }
        .task { if profile == nil { await load() } }
        // Back from Time for training.
        .onAppear { if profile != nil { Task { await loadWeek() } } }
        .sheet(isPresented: $addingGym, onDismiss: { dismiss() }) { AddGymPlanSheet(sport: plans?.active?.template.sport ?? "ride") }
        .confirmationDialog(L10n.tr("Ukončit i plán do posilovny?"), isPresented: $stoppingGym, titleVisibility: .visible) {
            Button(L10n.tr("Ukončit plán"), role: .destructive) { Task { await save(stopGym: true) } }
        } message: {
            Text(verbatim: L10n.tr("Zapsané tréninky a výsledky zůstanou v historii."))
        }
    }

    private func load() async {
        guard !model.demo else { profile = [:]; sports = SportsChoice(kinds: ["ride", "run", "strength"], mains: ["ride"]); return }
        do {
            async let saved = model.api.profile()
            async let gym = model.api.gymPreferences()
            async let running = model.freshPlans()
            let p = try await saved
            // Without them the card shows the profile's goal; Save asks for them again.
            _ = try? await running
            sports = SportsChoice(profile: p)
            hadGym = sports.kinds.contains("strength")
            // The race's sport leads the week, also when it was never ticked.
            if let race = TrainingFocusContent.Goal(plans: plans, profile: p).raceSport {
                sports = SportsChoice(kinds: sports.kinds + [race], mains: sports.mains.contains(race) ? sports.mains : [race])
            }
            if case .bool(let can)? = p["swims100"] { swims100 = can }
            firstSwims100 = swims100
            if let g = try? await gym {
                let main = leading(p)
                let own = g.experienceBySport?[main]
                level = own?.level ?? (g.experience == "auto" ? g.autoExperience : g.experience)
                firstLevel = level
            }
            profile = p
            failed = false
        } catch { failed = true }
        await loadWeek()
    }

    /// The sport the experience is asked about: the race's, else the first main one.
    private func leading(_ profile: JSONObject) -> String {
        TrainingFocusContent.Goal(plans: plans, profile: profile).raceSport ?? sports.mains.first ?? sports.kinds.first ?? "strength"
    }

    private func loadWeek() async {
        guard !model.demo else { return }
        if let week = try? await model.api.weekPlan(start: nil) { prefs = week.prefs }
    }

    private func save(stopGym: Bool = false) async {
        guard profile != nil else { return }
        let gym = sports.kinds.contains("strength")
        saving = true
        defer { saving = false }
        do {
            let running = try await model.freshPlans()
            if !gym, running.activeGym != nil, !stopGym { stoppingGym = true; return }
            let choice = sports, swims = swims100
            let next = try await model.editProfile { saved in
                var next = choice.applied(to: saved)
                if let swims, choice.swims { next["swims100"] = .bool(swims) }
                // Never saved a goal: getting fitter, until another one is chosen.
                if (next["sportGoal"]?.string ?? "").isEmpty { next["sportGoal"] = .string(FocusChoice.goalTexts["fitness"] ?? "") }
                if (next["goalType"]?.string ?? "").isEmpty, next["sportGoal"]?.string == FocusChoice.goalTexts["fitness"] { next["goalType"] = .string("fitness") }
                return next
            }
            self.profile = next
            // An experience picked for swimming now is more than "can swim 100 m".
            let pickedForSwim = level != nil && level != firstLevel && leading(next) == "swim"
            if let level, level != firstLevel {
                _ = try await model.api.saveGymPreferences(["experienceBySport": .object([leading(next): .string(level)])])
                firstLevel = level
            }
            try await FocusChoice.saveSwimLevel(model.api, sports: sports, swims100: swims100 != firstSwims100 && !(pickedForSwim && swims100 == true) ? swims100 : nil)
            firstSwims100 = swims100
            if stopGym { model.trainingPlans = try await model.api.trainingPlanAction(["action": .string("stop"), "sport": .string("gym")]) }
            await model.refreshTraining()
            // Gym on beside a plan without one: its gym plan is offered.
            if gym, running.active != nil, running.activeGym == nil, !hadGym { addingGym = true } else { dismiss() }
        } catch { self.error = error.localizedDescription }
    }
}

struct TrainingFocusContent: View {
    /// The goal's card: a race, a plan or the profile's goal.
    struct Goal: Equatable {
        let title: String
        let picture: PlanPicture
        /// A race of one sport: that sport stays in the week.
        var raceSport: String? = nil

        init(title: String, picture: PlanPicture, raceSport: String? = nil) {
            self.title = title; self.picture = picture; self.raceSport = raceSport
        }

        init(plans: TrainingPlans?, profile: JSONObject) {
            let name = profile["eventName"]?.string ?? ""
            let popular = PopularRace.all.first { $0.name == name }
            if let active = plans?.active ?? plans?.activeGym {
                let race = active.template.race != nil
                // The race's own name when the plan leads to its day.
                let named = race && !name.isEmpty && profile["eventDate"]?.string == active.raceDate
                self.init(title: named ? name : PlanWords.name(active.templateId, active.name), picture: named ? popular?.picture ?? .plan(active.templateId) : .plan(active.templateId),
                          raceSport: race && active.template.sport != "triathlon" ? active.template.sport : nil)
            } else if profile["goalType"]?.string == "race", !name.isEmpty {
                let sport = profile["eventSport"]?.string
                self.init(title: name, picture: popular?.picture ?? .trail, raceSport: sport == "tri" ? nil : sport)
            } else {
                let goal: PlanGoal = switch profile["goalType"]?.string { case "lose": .lose; case "muscle": .strength; case "race": .race; default: .fitness }
                self.init(title: goal.title, picture: goal.picture)
            }
        }
    }

    let goal: Goal
    @Binding var sports: SportsChoice
    @Binding var level: String?
    @Binding var swims100: Bool?
    let prefs: JSONValue?
    var change: () -> Void = {}
    var time: () -> Void = {}

    static let levels = [("beginner", "Začátečník"), ("regular", "Mírně pokročilý"), ("experienced", "Pokročilý")]
    private var perSport: [String: Int] {
        WeekPlanPrefs.days(prefs).flatMap { $0 }.reduce(into: [:]) { $0[$1 == "gym" ? "strength" : $1, default: 0] += 1 }
    }
    private var sessions: Int { sports.kinds.reduce(0) { $0 + (perSport[$1] ?? 0) } }
    /// The one sport that leads: the race's, else the first main one.
    private var main: String? { goal.raceSport ?? sports.mains.first }
    /// A triathlete keeps more than one main sport.
    private func leads(_ kind: String) -> Bool { goal.raceSport.map { $0 == kind } ?? sports.mains.contains(kind) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr("Zaměření tréninku")).font(Typo.heading(36, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader).padding(.top, 18)
            HStack {
                heading("Tvůj cíl")
                Spacer()
                Button(action: change) {
                    Text(verbatim: L10n.tr("Změnit")).font(Typo.bodyStrong).foregroundStyle(Palette.amber).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 4)
            Button(action: change) {
                PlanPhoto(picture: goal.picture, title: goal.title, subtitle: sessions > 0 ? L10n.plural("%lld tréninků týdně", sessions) : nil, style: .goal)
            }
            .buttonStyle(PressableCardStyle())
            if goal.raceSport == nil {
                HStack {
                    heading("Hlavní sport")
                    Spacer()
                    if let main { Text(verbatim: often(main)).font(Typo.body).foregroundStyle(Palette.muted) }
                }
                .padding(.top, 18).padding(.bottom, 8)
                HStack(spacing: 6) { ForEach(SportsChoice.all, id: \.0) { item in tile(item.0) } }
                    .sensoryFeedback(.selection, trigger: sports)
            }
            // The gym as the only main sport: the week is the gym plan's. Other ticked sports stay saved.
            if goal.raceSport != nil || sports.mains != ["strength"] {
                heading(goal.raceSport == nil ? "Také v týdnu" : "Ve tvém týdnu").padding(.top, 18).padding(.bottom, 8)
                VStack(spacing: 0) {
                    let rows = SportsChoice.all.map(\.0).filter { goal.raceSport != nil || !leads($0) }
                    ForEach(Array(rows.enumerated()), id: \.element) { i, kind in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        row(kind)
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 2)
                .cardSurface(cornerRadius: 24)
            }
            if sports.swims { SwimLevelGroup(swims100: $swims100).padding(.top, 14) }
            heading("Tvoje zkušenost").padding(.top, 18).padding(.bottom, 8)
            HStack(spacing: 6) {
                ForEach(Self.levels, id: \.0) { item in ChoiceCapsule(title: L10n.tr(item.1), on: level == item.0) { level = item.0 } }
            }
            timeRow.padding(.top, 18)
        }
    }

    private func heading(_ text: String) -> some View {
        Text(verbatim: L10n.tr(text)).font(Typo.bodyStrong).foregroundStyle(Palette.ink).accessibilityAddTraits(.isHeader)
    }

    private func often(_ kind: String) -> String {
        guard let n = perSport[kind], n > 0 else { return L10n.tr("V týdnu") }
        return L10n.plural("%lld tréninků týdně", n)
    }

    /// A tap on a main sport: it leads alone. With several main sports (a
    /// triathlete's) a tap adds or removes just that one.
    static func led(_ sports: SportsChoice, by kind: String) -> SportsChoice {
        guard sports.mains.count > 1 else { return SportsChoice(kinds: sports.kinds + [kind], mains: [kind]) }
        var next = sports
        next.toggleMain(kind)
        return next
    }

    private func tile(_ kind: String) -> some View {
        let on = leads(kind)
        return Button { withMotion(.snappy) { sports = Self.led(sports, by: kind) } } label: {
            VStack(spacing: 5) {
                Image(systemName: SportsChoice.symbol(kind)).scaledFont(20, weight: .medium, cap: .denseCap).frame(height: 26)
                Text(verbatim: SportsChoice.name(kind)).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .foregroundStyle(on ? Palette.onButton : Palette.ink)
            .frame(maxWidth: .infinity).padding(.vertical, 11).padding(.horizontal, 4)
            .background(on ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    @ViewBuilder private func row(_ kind: String) -> some View {
        let leads = leads(kind), on = leads || sports.kinds.contains(kind)
        let words = VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: SportsChoice.name(kind)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            Text(verbatim: leads ? L10n.tr("Hlavní sport") : !on ? L10n.tr("Není v týdnu") : goal.raceSport != nil ? L10n.tr("Je v týdnu") : often(kind)).font(Typo.body).foregroundStyle(Palette.muted)
        }
        HStack(spacing: 13) {
            Image(systemName: SportsChoice.symbol(kind)).scaledFont(19, weight: .medium, cap: .denseCap)
                .foregroundStyle(on ? Palette.amber : Palette.muted).frame(width: 28).accessibilityHidden(true)
            if leads {
                words
                Spacer(minLength: 0)
            } else {
                Toggle(isOn: Binding(get: { sports.kinds.contains(kind) }, set: { on in
                    let kinds = on ? sports.kinds + [kind] : sports.kinds.filter { $0 != kind }
                    sports = SportsChoice(kinds: kinds, mains: sports.mains.isEmpty ? main.map { [$0] } ?? [] : sports.mains)
                })) { words }
                .tint(Palette.amberBar)
            }
        }
        .frame(minHeight: 58)
    }

    private var timeRow: some View {
        let shown = WeekPlanPrefs.available(prefs), set = shown.contains { $0 >= 0 }
        return Button(action: time) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: L10n.tr("Čas na trénink")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    if set { Text(verbatim: TimeForTrainingContent.caption(shown)).font(Typo.body).foregroundStyle(Palette.muted) }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 8)
                if set { TimeText(minutes: shown.reduce(0) { $0 + max(0, $1) }, size: 27) }
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink)
            }
            .padding(.horizontal, 16).padding(.vertical, 13)
            .cardSurface(cornerRadius: 24).contentShape(Rectangle())
        }
        .buttonStyle(PressableCardStyle())
    }
}
