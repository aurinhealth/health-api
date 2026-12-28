import SwiftUI
import UserNotifications

// MARK: - Goals

/// Cíle: every goal in one place (concept 10, D-NAST-1). The main goal is the
/// onboarding's choice (Race, Strength, Lose weight, Fitness; approved goals); a race takes its name,
/// sport, day and distance, losing weight its pace and target weight. Training
/// has one time to train (the week plan's free time, Plan settings) and what
/// the athlete trains now (Auto from the records, or own hours), which sets
/// the calories. "Uložit" saves; leaving with changes asks first.
struct GoalsSettingsView: View {
    @Environment(AppModel.self) private var model
    let store: SettingsStore
    @State private var goalType = ""
    @State private var goal = ""
    @State private var targetWeight = ""
    @State private var activity = ""
    @State private var trainingNow = "auto"
    @State private var sportHours = ""
    @State private var sportGoal = ""
    @State private var eventName = ""
    @State private var eventSport = ""
    @State private var eventKm = ""
    /// nil: the race has no day yet.
    @State private var eventDate: Date?
    /// A running race's goal time in seconds.
    @State private var eventTarget: Int?
    @State private var pickingTime = false
    /// The race's sport and length when its sheet opened.
    @State private var raceBefore: (String, Double?)?
    @State private var weeklyHours = ""
    @State private var original: JSONObject = [:]
    @State private var filled = false
    /// The usual week's own minutes per weekday (-1 not set), from the week plan.
    @State private var freeTime: [Int]?
    @State private var planSettings = false
    /// The day's steps to reach (10,000 unless set).
    @State private var steps = ""
    /// The gym plan's weekdays (0 = Monday), changed with "Save goals".
    @State private var gymDays: [Int] = []
    @State private var savedGymDays: [Int] = []
    @State private var savingDays = false
    @State private var error: String?
    @State private var editingRace = false
    @State private var pickingDate = false
    @State private var ownWords = false
    /// A changed goal with sessions planned ahead: the offer to plan them again.
    @State private var rebuild: GoalRebuild?

    var body: some View {
        SettingsPage(title: "Cíle") {
            VStack(alignment: .leading, spacing: 14) {
                Text(verbatim: L10n.tr("Cíle")).font(Typo.heading(36, relativeTo: .largeTitle)).foregroundStyle(Palette.ink).accessibilityAddTraits(.isHeader)
                label("Tvůj cíl")
                FlowLayout(spacing: 6) {
                    ForEach(PlanGoal.allCases, id: \.self) { item in
                        GoalCapsule(title: item.title, on: goalType == item.profile) { pick(item.profile) }
                    }
                }
                .sensoryFeedback(.selection, trigger: goalType)
                mainGoal
                BigValueRow(title: L10n.tr("Kroky"), typed: true) {
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        TextField(Fmt.int(10_000), text: $steps).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                            .font(Typo.number(34)).frame(maxWidth: 140).accessibilityLabel(L10n.tr("Kroky"))
                    }
                }
                Button { editing = .kcal } label: {
                    BigValueRow(title: L10n.tr("Denní kalorie")) {
                        Text(verbatim: store.profile["kcalGoal"]?.number.map { Fmt.int($0) } ?? L10n.tr("Auto")).font(Typo.number(34))
                            .foregroundStyle(store.profile["kcalGoal"]?.number == nil ? Palette.muted : Palette.ink)
                    }
                }
                .buttonStyle(.plain)
                Button { editing = .water } label: {
                    BigValueRow(title: L10n.tr("Pití")) {
                        Text(verbatim: SettingsGoalsCard.waterGoal(store, model.todayGoals?.waterMl).map(waterText) ?? L10n.tr("Auto")).font(Typo.number(34))
                    }
                }
                .buttonStyle(.plain)
                SettingsGroup {
                    NavigationLink { SleepSettingsView(given: store) } label: { SettingsRow(title: "Nastavení spánku", value: sleepValue) }.buttonStyle(.plain)
                    SettingsDivider()
                    NavigationLink { SportsSettingsView(store: store) } label: { SettingsRow(title: "Sporty", value: sportsValue) }.buttonStyle(.plain)
                    SettingsDivider()
                    Button { planSettings = true } label: { SettingsRow(title: "Čas na trénink", value: freeTimeValue) }
                        .buttonStyle(.plain).disabled(model.demo)
                    SettingsDivider()
                    Button { ownWords = true } label: {
                        SettingsRow(title: "Vlastní cíl tréninku", subtitle: sportGoal.isEmpty ? nil : sportGoal)
                    }
                    .buttonStyle(.plain)
                }
                // What the calories are worked out from.
                SettingsGroup(title: "Výpočet kalorií", footer: "Kolik trénuješ teď, počítá kalorie a první týden plánu.") {
                    if goalType != "lose" {
                        SettingsPicker(title: "Váha", selection: $goal, options: goalOptions.filter { !$0.0.hasPrefix("lose_") || $0.0 == goal })
                        SettingsDivider()
                    }
                    SettingsPicker(title: "Běžný den", selection: $activity, options: activityOptions)
                    SettingsDivider()
                    SettingsPicker(title: "Teď trénuješ", selection: $trainingNow, options: trainingNowOptions)
                    if trainingNow == "own" {
                        SettingsDivider()
                        SettingsField(title: "Hodin týdně", text: $weeklyHours, unit: "h")
                    }
                }
                .padding(.top, 8)
                if store.profile["mainSport"]?.string == "triathlon", !split.isEmpty {
                    SettingsGroup(title: "Jak je týden rozdělený", footer: splitReason) {
                        ForEach(Array(split.enumerated()), id: \.element.sport.id) { index, row in
                            if index > 0 { SettingsDivider() }
                            SettingsRow(icon: SettingsIcon(systemImage: row.sport.symbol, color: row.sport.color), title: L10n.tr(row.sport.label), value: row.value, chevron: false)
                        }
                    }
                }
            }
        }
        .pinnedButton {
            VStack(spacing: 10) {
                // By the button, so it is seen from anywhere on the page.
                if let message = store.errorMessage ?? error {
                    Text(verbatim: message).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true)
                }
                PrimaryButton(title: L10n.tr("Uložit cíle"), busy: store.saving || savingDays) { Task { await save() } }
                    .disabled(!dirty || store.saving || savingDays)
            }
        }
        .settingsSaveBar(enabled: dirty, saving: store.saving, bar: false) { Task { await save() } }
        .sheet(isPresented: $ownWords) {
            SheetFrame(title: "Vlastní cíl tréninku") {
                VStack(spacing: 16) {
                    TextField("Cíl vlastními slovy, třeba „zaběhnout půlmaraton pod 1:40“", text: $sportGoal, axis: .vertical)
                        .lineLimit(2...4).font(.body).padding(16).cardSurface(cornerRadius: 20)
                    PrimaryButton(title: L10n.tr("Hotovo")) { ownWords = false }
                }
            }
            .glassSheetBackground()
        }
        .sheet(isPresented: $editingRace, onDismiss: {
            // Another sport or length: the goal time was for the old one.
            if let before = raceBefore, before.0 != eventSport || !RaceDraft.sameLength(before.1, raceKm) { eventTarget = nil }
            raceBefore = nil
        }) {
            SheetFrame(title: "Závod") {
                VStack(spacing: 16) {
                    SettingsGroup {
                        SettingsField(title: "Název", text: $eventName, keyboard: .default, placeholder: L10n.tr("Pražský půlmaraton"))
                        SettingsDivider()
                        SettingsPicker(title: "Sport", selection: $eventSport, options: Self.raceSports)
                        SettingsDivider()
                        SettingsField(title: "Vzdálenost", text: $eventKm, unit: Units.distanceUnit)
                    }
                    PrimaryButton(title: L10n.tr("Hotovo")) { editingRace = false }
                }
            }
            .glassSheetBackground()
        }
        .sheet(isPresented: $pickingDate) { RaceDateSheet(date: eventDate.map { Self.isoDay.string(from: $0) }) { eventDate = Self.isoDay.date(from: $0) ?? eventDate } }
        .sheet(isPresented: $pickingTime) { GoalTimeSheet(km: raceKm ?? 10, estimate: raceEstimate, weeks: weeksLeft, initial: eventTarget) { eventTarget = $0 } }
        .sheet(item: $editing) { goal in
            switch goal {
            case .kcal: CalorieGoalSheet(store: store, auto: model.settingsToday?.nutrition.autoTarget ?? model.todayGoals?.ownKcal)
            case .water: WaterGoalSheet(store: store, water: model.settingsToday?.nutrition.water, goalMl: model.todayGoals?.waterMl, today: AppModel.localDate(Date()))
            }
        }
        // The one screen of the time by weekday: Plan settings (week plan), here as there.
        .sheet(isPresented: $planSettings) {
            let monday = WeekPlanView.monday(), today = APIClient.localToday()
            WeekPlanSettingsView(monday: monday, today: today, calendar: model.calendar) { days in
                Task {
                    if let days {
                        _ = await WeekPlanGenerator.replan(model, weeks: [monday, ISODay.shift(monday, 7)], today: today, days: days.isEmpty ? nil : days, calendar: model.calendar)
                        await model.refreshTraining()
                    }
                    await loadFreeTime()
                }
            }
        }
        .sheet(item: $rebuild) { GoalRebuildSheet(offer: $0) }
        // A changed goal shows on Today and in the rows above.
        .onChange(of: store.profile) { old, new in
            if ["stepsGoal", "kcalGoal", "waterMode", "waterGoal", "waterStart", "waterStep"].contains(where: { old[$0] != new[$0] }) {
                Task { await model.goalsChanged() }
            }
        }
        // Once: coming back from Spánek keeps what was typed here.
        .onAppear { if !filled { fill(); filled = true } }
        .task { await loadFreeTime() }
    }

    private func label(_ text: String) -> some View {
        Text(verbatim: L10n.tr(text)).font(Typo.body).foregroundStyle(Palette.muted)
    }

    /// What the chosen goal needs: the race and its day, the gym days and the
    /// equipment, or the weight to reach and the pace.
    @ViewBuilder private var mainGoal: some View {
        switch goalType {
        case "race":
            PlanRow(title: eventName.isEmpty ? L10n.tr("Závod") : eventName,
                    subtitle: eventKm.isEmpty ? L10n.tr("Název, sport a vzdálenost") : nil,
                    value: raceKm.map(raceDistance)) { raceBefore = (eventSport, raceKm); editingRace = true }
            label("Datum závodu")
            Button { pickingDate = true } label: {
                HStack {
                    Text(verbatim: eventDate.map { Fmt.dayMonthYear(Self.isoDay.string(from: $0)) } ?? L10n.tr("Vybrat datum")).font(.body)
                        .foregroundStyle(eventDate == nil ? Palette.muted : Palette.ink)
                    Spacer(minLength: 8)
                    Image(systemName: "calendar").scaledFont(15, weight: .medium).foregroundStyle(Palette.ink)
                }
                .padding(.horizontal, 16).frame(minHeight: 50).cardSurface(cornerRadius: 20).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if let weeksToRace { Text(verbatim: weeksToRace).font(Typo.body).foregroundStyle(Palette.muted) }
            if eventSport == "run" {
                label("Cílový čas, nepovinný")
                Button { pickingTime = true } label: {
                    HStack {
                        Text(verbatim: eventTarget.map(raceTime) ?? "h:mm:ss").font(.body).foregroundStyle(eventTarget == nil ? Palette.muted : Palette.ink)
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                    }
                    .padding(.horizontal, 16).frame(minHeight: 50).cardSurface(cornerRadius: 20).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr("Cílový čas, nepovinný"))
            }
        case "muscle":
            gymDaysAndKit
            Text(verbatim: L10n.tr(FocusChoice.muscleNote)).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        case "lose":
            LoseWeightFields(weight: model.settingsToday?.weight?.latest, target: $targetWeight, pace: Binding(get: { pace }, set: { goal = LosePace.id($0) }))
            if model.trainingPlans?.activeGym != nil { gymDaysAndKit }
        default:
            EmptyView()
        }
    }

    /// The typed length (in the shown unit) in kilometres.
    private var raceKm: Double? { Self.metric(eventKm, Self.km, scale: 10).number }
    private static func kmText(_ km: Double) -> String {
        let shown = Units.distance(km)
        return Fmt.decimal(shown, digits: abs(shown - shown.rounded()) < 0.05 ? 0 : 1)
    }
    private static func km(_ shown: Double) -> Double { shown / Units.distance(1) }

    private var pace: Double { Double(goal.dropFirst(5)) ?? 0.5 }

    @ViewBuilder private var gymDaysAndKit: some View {
        if model.trainingPlans?.activeGym != nil, !gymDays.isEmpty {
            HStack(alignment: .firstTextBaseline) {
                label("Tréninkové dny")
                Spacer()
                Text(verbatim: String(gymDays.count)).font(Typo.number(30)).foregroundStyle(Palette.ink)
                    + Text(verbatim: " " + L10n.tr("ze 7")).font(Typo.number(21)).foregroundStyle(Palette.muted)
            }
            PlanDayRow(days: gymDays) { day in
                if gymDays.contains(day) { if gymDays.count > 2 { gymDays.removeAll { $0 == day } } } else { gymDays = (gymDays + [day]).sorted() }
            }
            Text(verbatim: L10n.tr("Vyber 2 až 7 dní, obvykle 3.")).font(Typo.body).foregroundStyle(Palette.muted)
        }
        NavigationLink { RouteScreen(route: .equipment) } label: {
            HStack {
                Text(verbatim: L10n.tr("Vybavení")).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink)
            }
            .padding(.horizontal, 16).frame(minHeight: 56).cardSurface(cornerRadius: 22).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var dirty: Bool { changes != original || gymDays != savedGymDays }

    /// The main goal: losing weight starts at a pace (half a kilo, or a quarter
    /// under 50 kg); away from it a losing pace becomes maintain. Strength and
    /// muscle gains a quarter kilo a week; away from it gaining becomes maintain.
    private func pick(_ type: String) {
        withMotion(.snappy) {
            let before = goalType
            goalType = type
            if type == "lose", !goal.hasPrefix("lose_") {
                // Back to the saved pace, else half a kilo.
                let saved = original["goal"]?.string ?? ""
                goal = saved.hasPrefix("lose_") ? saved : goalOptions.contains { $0.0 == "lose_0.5" } ? "lose_0.5" : "lose_0.25"
            } else if type != "lose", goal.hasPrefix("lose_") {
                goal = "maintain"
            }
            if type == "muscle", !goal.hasPrefix("gain_") {
                goal = "gain_0.25"
            } else if before == "muscle", type != "muscle", goal.hasPrefix("gain_") {
                goal = "maintain"
            }
        }
    }

    static let raceSports = [("ride", "Kolo"), ("run", "Běh"), ("swim", "Plavání"), ("tri", "Triatlon")]

    /// "13 weeks to race day.": whole weeks from today.
    private var weeksToRace: String? {
        guard let eventDate else { return nil }
        let days = Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: Date()), to: Calendar.current.startOfDay(for: eventDate)).day ?? 0
        guard days >= 7 else { return nil }
        return L10n.f("%@ do závodu.", L10n.plural("%lld týdnů", days / 7))
    }

    /// "23 h 30 min týdně", the week plan's own time, or "–" before it is set.
    private var freeTimeValue: String {
        guard let freeTime, freeTime.contains(where: { $0 >= 0 }) else { return "–" }
        return L10n.f("%@ týdně", Fmt.duration(freeTime.reduce(0) { $0 + max(0, $1) }))
    }

    /// "Auto, ≈ 4 h 30" from the last four weeks, or Vlastní.
    private var trainingNowOptions: [(String, String)] {
        let hours = history["weeklyHours"]?.number
        let auto = L10n.tr("Auto") + (hours.map { ", ≈ " + Fmt.duration(Int(($0 * 60).rounded())) } ?? "")
        return [("auto", auto), ("own", L10n.tr("Vlastní"))]
    }

    private func loadFreeTime() async {
        guard !model.demo else { freeTime = [60, 0, 60, 45, 0, 120, 90]; return }
        // As the plans are now: the goal time may have changed on the plan's page or another device.
        let shown = eventTarget
        if (try? await model.freshPlans()) != nil, changes["eventTarget"] == original["eventTarget"], eventTarget == shown {
            eventTarget = Self.goalTime(store.profile, plan: model.trainingPlans?.active)
            original["eventTarget"] = changes["eventTarget"]
        }
        if let plan = try? await model.api.weekPlan(start: nil) {
            freeTime = WeekPlanPrefs.minutes(plan.prefs)
            let days = WeekPlanPrefs.days(plan.prefs), gym = days.indices.filter { days[$0].contains("gym") }
            if gymDays == savedGymDays { gymDays = gym }
            savedGymDays = gym
        }
    }

    enum OwnGoal: String, Identifiable { case kcal, water; var id: String { rawValue } }
    @State private var editing: OwnGoal?

    /// "7 h 30", or "Auto (dnes 8 h 30 min)" while the goal follows age and the day.
    private var sleepValue: String {
        if let goal = store.profile["sleepGoal"]?.number { return Fmt.duration(Int(goal.rounded())) }
        // Auto shows tonight's need too, the number Settings shows (review 2026-11-25).
        guard let need = model.settingsToday?.tonight?.need else { return L10n.tr("Auto") }
        return L10n.f("Auto (dnes %@)", Fmt.duration(need))
    }

    static let activities = [("sedentary", "Sedavá práce"), ("light", "Lehce aktivní"), ("active", "Aktivní"), ("heavy", "Fyzicky náročná práce")]
    /// "hubnout 0,5 kg týdně", in pounds when the units are imperial.
    static var goals: [(String, String)] {
        func lose(_ kg: Double, _ digits: Int) -> String {
            L10n.f("hubnout %@ týdně", Units.weightText(kg, digits: Units.imperial ? 1 : digits))
        }
        func gain(_ kg: Double, _ digits: Int) -> String {
            L10n.f("nabrat %@ týdně", Units.weightText(kg, digits: Units.imperial ? 1 : digits))
        }
        return [("lose_0.25", lose(0.25, 2)), ("lose_0.5", lose(0.5, 1)), ("lose_0.75", lose(0.75, 2)), ("lose_1", lose(1, 0)),
                ("maintain", L10n.tr("udržovat váhu")), ("gain_0.25", gain(0.25, 2)), ("gain_0.5", gain(0.5, 1))]
    }

    /// No pace of losing above 1 % of the body weight a week (55 kg: 0,25 and
    /// 0,5 kg); the server caps it there anyway (src/energy-profile.js
    /// weeklyGoalKg). A saved faster goal stays listed.
    private var goalOptions: [(String, String)] {
        guard let weight = model.settingsToday?.weight?.latest, weight > 0 else { return Self.goals }
        let saved = store.profile["goal"]?.string
        return Self.goals.filter { option in
            guard option.0.hasPrefix("lose_"), let kg = Double(option.0.dropFirst(5)) else { return true }
            return kg <= weight * 0.01 + 0.0001 || option.0 == saved
        }
    }

    /// "Auto, Aktivní": the usual day Aurin reads from the steps (one "Auto" wording, D-NAST-9).
    private var activityOptions: [(String, String)] {
        let guess = store.suggestions["activity"]?.string.flatMap { id in Self.activities.first { $0.0 == id }?.1 }
        return [("", Self.auto(guess.map { L10n.tr($0) }))] + Self.activities
    }

    private static func auto(_ value: String?) -> String {
        value.map { L10n.tr("Auto") + ", " + $0 } ?? L10n.tr("Auto")
    }

    /// A value typed in the chosen unit, sent in metric (rounded to 1/scale).
    static func metric(_ text: String, _ toMetric: (Double) -> Double, scale: Double) -> JSONValue {
        let value = JSONValue.field(text)
        guard Units.imperial, case .number(let shown) = value else { return value }
        return .number((toMetric(shown) * scale).rounded() / scale)
    }

    private var history: JSONObject {
        if case .object(let h)? = store.suggestions["trainingHistory"] { return h }
        return [:]
    }


    /// "Kolo, Běh, Posilovna", or "všechny" while the athlete never chose.
    private var sportsValue: String {
        guard case .array(_)? = store.profile["sports"] else { return L10n.tr("všechny") }
        let kinds = SportsChoice(profile: store.profile).kinds
        return kinds.isEmpty ? L10n.tr("žádný") : kinds.map(SportsChoice.name).joined(separator: ", ")
    }

    /// A triathlete's week (src/triathlon-split.js): "2×, 3 h" per sport, ride, run, swim.
    private var split: [(sport: LibrarySport, value: String)] {
        guard case .object(let s)? = store.suggestions["triathlonSplit"], case .object(let sessions)? = s["sessions"] else { return [] }
        let minutes: JSONObject = { if case .object(let m)? = s["minutes"] { return m }; return [:] }()
        return ["ride", "run", "swim"].compactMap { id in
            guard let sport = LibrarySport.find(id), let count = sessions[id]?.number, count > 0 else { return nil }
            return (sport, "\(Int(count))×" + (minutes[id]?.number.map { ", " + Fmt.duration(Int($0)) } ?? ""))
        }
    }

    private var splitReason: String? {
        guard case .object(let s)? = store.suggestions["triathlonSplit"] else { return nil }
        return s["reason"]?.string
    }

    private static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// The hours a bucket of the older "Sport týdně" stood for (src/energy-profile.js
    /// SPORT_HOURS): shown as own hours, and saved as them on the next save.
    /// The server counted the bucket before any hours typed beside it, so the
    /// bucket wins here too and the calories stay the same.
    static let bucketHours: [String: Double] = ["0": 0, "1-3": 2, "3-6": 4.5, "6-10": 8, "10+": 12]

    private func fill() {
        let p = store.profile
        let words = p["sportGoal"]?.string ?? ""
        let fromWords = FocusChoice.goalTexts.first { $0.value == words.trimmingCharacters(in: .whitespaces).lowercased() }?.key
        goalType = p["goalType"]?.string.flatMap { FocusChoice.goalTexts[$0] != nil ? $0 : nil } ?? fromWords ?? ""
        // The goal's own words, not the onboarding's choice kept as words.
        sportGoal = fromWords == nil ? words : ""
        goal = p["goal"]?.string ?? ""
        targetWeight = (p["targetWeight"]?.number).map { (kg: Double) -> String in
            let shown = Units.weight(kg)
            return Fmt.decimal(shown, digits: shown.rounded() == shown ? 0 : 1)
        } ?? ""
        activity = p["activity"]?.string ?? ""
        sportHours = p["sportHours"]?.string ?? ""
        var hours = p["weeklyHours"]?.number
        trainingNow = sportHours == "auto" || (sportHours.isEmpty && hours == nil) ? "auto" : "own"
        if let bucket = Self.bucketHours[sportHours] { hours = bucket }
        weeklyHours = hours.map { Fmt.decimal($0, digits: $0.rounded() == $0 ? 0 : 1) } ?? ""
        eventName = p["eventName"]?.string ?? ""
        // An older race without a sport: the main sport, so its distance is kept.
        let mains = SportsChoice(profile: p).mains
        let mainSport = ["ride", "run", "swim"].allSatisfy { mains.contains($0) } ? "tri" : mains.first { ["ride", "run", "swim"].contains($0) }
        eventSport = p["eventSport"]?.string.flatMap { $0.isEmpty ? nil : $0 } ?? mainSport ?? ""
        eventKm = p["eventKm"]?.number.map(Self.kmText) ?? ""
        let date = p["eventDate"]?.string.flatMap { Self.isoDay.date(from: $0) }
        // An older race saved without the choice: still a race, until its day passed.
        if goalType.isEmpty, let date, date >= Calendar.current.startOfDay(for: Date()) { goalType = "race" }
        // Never no choice: a losing pace means Lose weight, anything else Get fitter.
        if goalType.isEmpty { goalType = goal.hasPrefix("lose_") ? "lose" : "fitness" }
        steps = Fmt.int(p["stepsGoal"]?.number ?? model.settingsToday.map { Double($0.steps.goal) } ?? 10_000)
        eventDate = date
        eventTarget = Self.goalTime(p, plan: model.trainingPlans?.active)
        original = changes
    }

    /// The running plan that prepares for the profile's race: its day, and the length a plan for it would take.
    static func plan(of profile: JSONObject, _ active: TrainingPlans.Active?) -> TrainingPlans.Active? {
        guard let active, active.template.sport == "run", active.race != nil, let day = active.raceDate,
              profile["eventSport"]?.string == "run", profile["eventDate"]?.string == day, let race = active.race else { return nil }
        if let km = profile["eventKm"]?.number, !RaceDraft.sameLength(km, race.km) {
            // Longer than any of the plan's lengths (170 km on a plan for 100): still its race.
            guard let options = active.template.race?.options, let least = options.min(), km >= least, RaceDraft.planKm(km, options: options, usual: race.km) == race.km else { return nil }
        }
        return active
    }

    /// The race's goal time: its plan's (it can change there), else the one saved with the race.
    static func goalTime(_ profile: JSONObject, plan active: TrainingPlans.Active?) -> Int? {
        let saved = profile["eventTarget"]?.number.map { Int($0) }
        guard let race = plan(of: profile, active)?.race else { return saved }
        let km = profile["eventKm"]?.number ?? race.km
        // Unchanged in the plan (the plan's length rounds it), or over a day at the plan's pace: as saved.
        if let saved, RaceDraft.target(saved, from: km, to: race.km) == race.target { return saved }
        guard let seconds = race.target else { return nil }
        return Double(seconds) * km / race.km > 86_400 ? saved : RaceDraft.target(seconds, from: race.km, to: km)
    }

    /// The plan's estimate now, for the same length only.
    private var raceEstimate: Int? {
        guard let race = Self.plan(of: store.profile, model.trainingPlans?.active)?.race, RaceDraft.sameLength(raceKm, race.km) else { return nil }
        return race.estimate
    }

    private var weeksLeft: Int {
        guard let eventDate else { return 12 }
        return max(1, (Calendar.current.dateComponents([.day], from: Date(), to: eventDate).day ?? 84) / 7)
    }

    static let stepsRange = 1000...100_000
    private var typedSteps: Int? { Int(steps.filter(\.isNumber)) }

    private var changes: JSONObject {
        let race = goalType == "race"
        let day = eventDate.map { Self.isoDay.string(from: $0) } ?? ""
        // The saved length while its text is the same: 400 m shown as 0.2 mi would come back as 300 m.
        let savedKm = store.profile["eventKm"]?.number
        let km: JSONValue = savedKm.map { Self.kmText($0) == eventKm } == true ? .number(savedKm ?? 0) : Self.metric(eventKm, Self.km, scale: 10)
        let own = sportGoal.trimmingCharacters(in: .whitespacesAndNewlines)
        var body: JSONObject = [
            "goal": .string(goal), "targetWeight": Self.metric(targetWeight, Units.kg, scale: 10),
            "activity": .string(activity),
            // Auto counts the recorded training; own hours replace an older bucket
            // ("0" stays a bucket: the server keeps no zero hours).
            "sportHours": .string(trainingNow == "auto" ? "auto" : Double(weeklyHours.replacingOccurrences(of: ",", with: ".")) == 0 ? "0" : ""),
            // Older apps read the choice from these words when no own words are set.
            "sportGoal": .string(own.isEmpty ? FocusChoice.goalTexts[goalType] ?? "" : own),
            "eventName": .string(race ? eventName : ""),
            "eventDate": .string(race ? day : ""),
            "eventSport": .string(race ? eventSport : ""),
            "eventKm": race ? km : .null,
            "eventTarget": race && eventSport == "run" ? eventTarget.map { .number(Double($0)) } ?? .null : .null,
            // Auto: no hours, so the server counts the recorded training.
            "weeklyHours": trainingNow == "auto" ? .null : .field(weeklyHours)
        ]
        if let count = typedSteps, Self.stepsRange.contains(count) { body["stepsGoal"] = .number(Double(count)) }
        if !goalType.isEmpty { body["goalType"] = .string(goalType) }
        return body
    }

    private func save() async {
        error = nil
        if !steps.isEmpty, !Self.stepsRange.contains(typedSteps ?? 0) {
            error = L10n.f("Zadej kroky od %@ do %@.", Fmt.int(Double(Self.stepsRange.lowerBound)), Fmt.int(Double(Self.stepsRange.upperBound)))
            return
        }
        // Only a changed weight goal: an older one must not stop the other goals from saving.
        let weightGoal = changes["goalType"] != original["goalType"] || changes["targetWeight"] != original["targetWeight"]
        if goalType == "lose", weightGoal, let problem = LosePace.problem(weight: model.settingsToday?.weight?.latest, target: LoseWeightFields.kg(targetWeight), height: store.profile["height"]?.number), !targetWeight.isEmpty {
            error = problem
            return
        }
        if gymDays != savedGymDays {
            savingDays = true
            defer { savingDays = false }
            do {
                model.trainingPlans = try await model.api.trainingPlanAction(["action": .string("days"), "sport": .string("gym"), "days": .array(gymDays.map { .number(Double($0)) }), "from": .string("next")])
                savedGymDays = gymDays
                await model.refreshTraining()
            } catch { self.error = error.localizedDescription; return }
        }
        guard changes != original else { return }
        // The running plan of this race prepares for the new time too.
        if changes["eventTarget"] != original["eventTarget"], goalType == "race", eventSport == "run", !model.demo {
            savingDays = true
            defer { savingDays = false }
            do {
                // Which plan runs is asked of the server now: another one may have started elsewhere.
                if let race = Self.plan(of: changes, try await model.freshPlans().active)?.race {
                    let seconds = RaceDraft.target(eventTarget, from: raceKm, to: race.km)
                    model.trainingPlans = try await model.api.trainingPlanAction(["action": .string("target"), "targetSeconds": seconds.map { .number(Double($0)) } ?? .null])
                }
            } catch { self.error = error.localizedDescription; return }
        }
        let before = original, saved = changes
        guard await store.saveProfile(saved) else { return }
        fill()
        guard GoalRebuild.changed(from: before, to: saved), !model.demo else { return }
        let monday = WeekPlanView.monday(), today = APIClient.localToday()
        await model.loadCalendar(from: today, to: ISODay.shift(monday, 13), force: true)
        rebuild = GoalRebuild.offer(from: before, to: saved, calendar: model.calendar, today: today, monday: monday)
    }
}

/// One goal of the row on Goals, as wide as its words.
private struct GoalCapsule: View {
    let title: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button { withMotion(.snappy, action) } label: {
            Text(verbatim: title).font(.subheadline.weight(.medium)).foregroundStyle(on ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 17).frame(minHeight: 44)
                .background(on ? Palette.button : Palette.card, in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
