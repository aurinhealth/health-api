import SwiftUI

// The first-run setup's training pages after "O tobě" (SetupFlowView): the
// sports (several may be main), the goal and the time on each weekday. They ask what "Zaměření"
// (FocusSheet) asks and save it the same way (the profile and the usual week),
// so the first Aktivita dne and the first proposals already know them. Each
// page can be skipped; the card on Training stays for whoever does.

/// What the three pages chose, against what the server had, so only a change is saved.
struct SetupFocus: Equatable {
    var sports = SportsChoice()
    var goal = ""
    var swims100: Bool?
    var eventName = ""
    var eventDate: Date?
    /// The race's sport (ride, run, swim, tri) and distance, as Nastavení → Cíle saves them.
    var eventSport = ""
    var eventKm = ""

    /// From the saved profile (an earlier start on the web, or Zaměření).
    init(profile: JSONObject = [:]) {
        sports = SportsChoice(profile: profile)
        let text = profile["sportGoal"]?.string ?? ""
        goal = FocusChoice.goalTexts.first { $0.value == text.trimmingCharacters(in: .whitespaces).lowercased() }?.key ?? ""
        if case .bool(let can)? = profile["swims100"] { swims100 = can }
        eventName = profile["eventName"]?.string ?? ""
        eventDate = profile["eventDate"]?.string.flatMap(Self.date)
        eventSport = profile["eventSport"]?.string ?? ""
        eventKm = (profile["eventKm"]?.number).map(SetupGoalPage.kmText) ?? ""
    }

    /// The profile with these answers (FocusChoice.applying, plus the race for "Závod").
    func applied(to profile: JSONObject) -> JSONObject {
        var next = FocusChoice.applying(profile, sports: sports, goal: goal, swims100: swims100)
        if goal == "race" {
            next["eventName"] = .string(eventName.trimmingCharacters(in: .whitespaces))
            if let eventDate { next["eventDate"] = .string(Self.day(eventDate)) }
            if !eventSport.isEmpty { next["eventSport"] = .string(eventSport) }
            next["eventKm"] = .field(eventKm)
        }
        return next
    }

    /// "2027-06-13": the race's day in the phone's own calendar, as Nastavení → Cíle saves it.
    static func day(_ date: Date) -> String {
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// The saved day back at noon in the phone's time zone; nil when it is not one.
    static func date(_ iso: String) -> Date? {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar(identifier: .gregorian).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }
}

/// "Uplaveš 100 m bez zastavení?" under the sports, when swimming is one of them.
struct SwimLevelGroup: View {
    @Binding var swims100: Bool?

    var body: some View {
        SettingsGroup(footer: swims100 == false ? "Začneme krátkými délkami a technikou v bazénu. Pár lekcí s trenérem plavání ti pomůže nejvíc." : "Když ne, začneme krátkými délkami a technikou.") {
            HStack(spacing: 12) {
                Text("Uplaveš 100 m bez zastavení?").font(.body).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Picker("Uplaveš 100 m bez zastavení?", selection: $swims100) {
                    Text("Ano").tag(Bool?.some(true))
                    Text("Ne").tag(Bool?.some(false))
                }
                .pickerStyle(.segmented).fixedSize()
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
        }
    }
}

/// "Jaký je tvůj cíl?": FocusSheet's four goals; a race also takes its name and day.
struct SetupGoalPage: View {
    @Binding var focus: SetupFocus

    static let subtitles = ["fitness": "Víc energie, postupné zlepšení", "race": "Datum a vzdálenost", "lose": "Jídlo i trénink k tomu", "muscle": "Víc bílkovin, malý přebytek"]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SetupPageTitle(title: "Jaký je tvůj cíl?", subtitle: "Kouč podle něj skládá tvůj týden. Změníš ho kdykoli.")
            ForEach(FocusChoice.goals, id: \.0) { item in
                ChoiceCard(title: item.1, subtitle: Self.subtitles[item.0], selected: focus.goal == item.0) {
                    withMotion(.snappy) {
                        focus.goal = item.0
                        if item.0 == "race", focus.eventDate == nil {
                            focus.eventDate = Calendar.current.date(byAdding: .month, value: 3, to: Date())
                        }
                        if item.0 == "race", focus.eventSport.isEmpty { pickSport(Self.mainSport(focus.sports)) }
                    }
                }
            }
            if focus.goal == "race" {
                // One card: name, sport, day and distance (concept v38, audit 29).
                SettingsGroup(title: "Hlavní závod", footer: weeksToRace) {
                    SettingsField(title: "Název", text: $focus.eventName, keyboard: .default, placeholder: L10n.tr("Pražský půlmaraton"))
                    SettingsDivider()
                    SettingsPicker(title: "Sport", selection: Binding(get: { focus.eventSport }, set: { pickSport($0) }), options: GoalsSettingsView.raceSports)
                    SettingsDivider()
                    DatePicker("Datum", selection: Binding(get: { focus.eventDate ?? Date() }, set: { focus.eventDate = $0 }),
                               in: Date()..., displayedComponents: .date)
                        .environment(\.locale, Fmt.locale)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 50)
                    SettingsDivider()
                    SettingsPicker(title: "Vzdálenost", selection: distanceChoice, options: distanceOptions)
                    if distanceChoice.wrappedValue == "own" {
                        SettingsDivider()
                        SettingsField(title: "Vlastní vzdálenost", text: $focus.eventKm, unit: "km")
                    }
                }
                .padding(.top, 6)
            }
            if focus.goal == "muscle" {
                Text(L10n.tr(FocusChoice.muscleNote)).font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 16).padding(.top, 2)
            }
        }
        .sensoryFeedback(.selection, trigger: focus.goal)
        // A race saved before without a sport (an older app, the web) gets the main one.
        .onAppear { if focus.goal == "race", focus.eventSport.isEmpty { pickSport(Self.mainSport(focus.sports)) } }
    }

    /// The usual distances of a race in each sport, in km (the server's race classes).
    static let distances: [String: [(Double, String?)]] = [
        "run": [(5, nil), (10, nil), (21.1, "Půlmaraton"), (42.2, "Maraton")],
        "ride": [(50, nil), (100, nil), (160, nil)],
        "swim": [(1.5, nil), (3.8, nil), (10, nil)],
        "tri": [(25.75, "Sprint"), (51.5, "Olympijský"), (113, "Poloviční"), (226, "Dlouhý")]
    ]
    /// What a new race in the sport starts with.
    private static let usual = ["run": 21.1, "ride": 100, "swim": 3.8, "tri": 51.5]

    /// Triathlon when Ride, Run and Swim are all main, else the first main endurance sport; Run without one.
    static func mainSport(_ sports: SportsChoice) -> String {
        let mains = sports.mains
        if ["ride", "run", "swim"].allSatisfy({ mains.contains($0) }) { return "tri" }
        return mains.first { ["ride", "run", "swim"].contains($0) } ?? "run"
    }

    @State private var ownDistance = false

    private func pickSport(_ sport: String) {
        guard sport != focus.eventSport else { return }
        focus.eventSport = sport
        ownDistance = false
        focus.eventKm = Self.usual[sport].map(Self.kmText) ?? ""
    }

    /// "21,1", "25,75", "100": the field's own text, no grouping.
    static func kmText(_ km: Double) -> String { km.formatted(.number.precision(.fractionLength(0...2)).grouping(.never).locale(Fmt.locale)) }

    private var presets: [(Double, String?)] { Self.distances[focus.eventSport] ?? [] }

    /// "Půlmaraton, 21,1 km" or "10 km", and Vlastní last.
    private var distanceOptions: [(String, String)] {
        presets.map { km, name in (Self.kmText(km), name.map { L10n.tr($0) + ", " + raceDistance(km) } ?? raceDistance(km)) }
            + [("own", L10n.tr("Vlastní"))]
    }

    /// The preset that matches the km, or Vlastní (which opens the field).
    private var distanceChoice: Binding<String> {
        Binding(get: {
            let km = Double(focus.eventKm.replacingOccurrences(of: ",", with: "."))
            if !ownDistance, let km, let match = presets.first(where: { abs($0.0 - km) < 0.01 }) { return Self.kmText(match.0) }
            return "own"
        }, set: { value in
            ownDistance = value == "own"
            if !ownDistance { focus.eventKm = value }
        })
    }

    /// "13 weeks to race day. The coach builds up to it and eases off before."
    private var weeksToRace: String? {
        guard let date = focus.eventDate else { return nil }
        let days = Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: Date()), to: Calendar.current.startOfDay(for: date)).day ?? 0
        guard days >= 7 else { return nil }
        return L10n.f("%@ do závodu. Kouč k němu postupně přidává a před ním ubere.", L10n.plural("%lld týdnů", days / 7))
    }
}

/// A setup page's title with the line under it.
private struct SetupPageTitle: View {
    let title: String
    let subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            Text(subtitle).font(Typo.small).foregroundStyle(Palette.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.bottom, 8)
    }
}

/// "Kdy můžeš trénovat?" from Finish setting up (concept v38 part O, audit 30): the week's
/// total, a slider per weekday (the usual week, as Plan settings saves it), how much one
/// trains now and Build my week, which saves both and plans this week and the next.
struct SetupTimePage: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// Built: the week plan was saved and planned.
    let onBuilt: () -> Void

    @State private var loaded = false
    @State private var usualPrefs: JSONValue?
    @State private var minutes = Array(repeating: -1, count: 7)
    @State private var profile: JSONObject = [:]
    /// Hours a week now; saved only once changed, so Auto (the records) stays otherwise.
    @State private var hoursNow = 5.0
    @State private var hoursTouched = false
    @State private var saving = false
    @State private var error: String?
    /// The week or the profile did not load: nothing to save over them.
    @State private var failed = false
    /// The server's week and profile came (not only the copy on the phone): Build saves over them.
    @State private var serverLoaded = false
    /// A slider moved before the server's week came.
    private var touched: Bool { loaded && minutes != WeekPlanPrefs.minutes(usualPrefs) }

    private var total: Int { minutes.reduce(0) { $0 + max(0, $1) } }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                ScreenBackground(glow: Palette.Glow.training)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        SetupPageTitle(title: "Kdy můžeš trénovat?", subtitle: "Posuň den na čas, který máš. Aurin plánuje v něm a když potřebuješ odpočinek, vezme si méně.")
                        if !loaded && !model.demo {
                            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                        } else {
                            days
                            NumberStepper(title: L10n.tr("Teď trénuješ"), value: Binding(get: { hoursNow }, set: { hoursNow = $0; hoursTouched = true }),
                                          range: 0...20, step: 1, unit: "h")
                            Text(verbatim: L10n.tr("Kolik hodin týdně trénuješ teď, aby ti první týden seděl."))
                                .font(Typo.caption).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4)
                            if let error {
                                Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 120)
                }
                Button { Task { await build() } } label: {
                    Group {
                        if saving { ProgressView().tint(Palette.onButton) } else {
                            Text(verbatim: L10n.tr("Postav můj týden")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        }
                    }
                    .frame(maxWidth: .infinity).frame(height: 54)
                    .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(saving || model.offline || failed || (!loaded && !model.demo))
                .padding(.horizontal, 20).padding(.vertical, 12)
                .background(Palette.background.opacity(0.94).ignoresSafeArea(edges: .bottom))
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zavřít") { dismiss() }
                }
            }
        }
        .task { await load() }
    }

    /// The week's total on top, then Monday to Sunday (Plan settings' sliders and scale).
    private var days: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: Fmt.duration(total)).font(Typo.number(28)).foregroundStyle(Palette.ink).monospacedDigit()
                Text(verbatim: L10n.tr("týdně můžeš trénovat")).font(Typo.small).foregroundStyle(Palette.muted)
            }
            .accessibilityElement(children: .combine)
            ForEach(0..<7, id: \.self) { i in
                HStack(spacing: 10) {
                    Text(verbatim: Fmt.weekdayShort(ISODay.shift(WeekPlanView.monday(), i))).scaledFont(12, weight: .medium, cap: .denseCap)
                        .foregroundStyle(Palette.muted).frame(width: 30, alignment: .leading)
                    Slider(value: Binding(get: { Double(max(0, minutes[i])) }, set: { minutes[i] = Int($0) }), in: 0...360, step: 15)
                        .tint(Palette.ink)
                        .accessibilityLabel(Text(verbatim: FreeTime.weekdayNames[i]))
                        .accessibilityValue(Text(verbatim: WeekPlanSettingsText.day(minutes[i])))
                    Text(verbatim: WeekPlanSettingsText.day(minutes[i])).font(Typo.number(15)).foregroundStyle(Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.8)
                        .frame(width: 66, alignment: .trailing)
                        .accessibilityHidden(true)
                }
            }
        }
        .padding(16)
        .cardSurface(cornerRadius: 22)
        .disabled(saving)
    }

    private func load() async {
        guard !loaded, !model.demo else { return }
        // The week and hours from last time at once (no waiting, 2026-12-10); Build waits for the server's.
        if let plan = model.api.keptWeekPlan(start: nil), let kept = SnapshotCache.load(ProfileResponse.self, key: "profile")?.value.profile {
            usualPrefs = plan.prefs
            minutes = WeekPlanPrefs.minutes(plan.prefs)
            if let hours = kept["weeklyHours"]?.number { hoursNow = hours }
            loaded = true
        }
        do {
            async let planAsk = model.api.weekPlan(start: nil)
            // The server keeps the whole profile: without it loaded, the hours would replace it.
            async let profileAsk = model.api.profile()
            let (plan, fresh) = try await (planAsk, profileAsk)
            profile = fresh
            // Sliders moved on the copy meanwhile stay.
            if !touched {
                usualPrefs = plan.prefs
                minutes = WeekPlanPrefs.minutes(plan.prefs)
                if !hoursTouched, let hours = fresh["weeklyHours"]?.number { hoursNow = hours }
            } else if usualPrefs == nil {
                usualPrefs = plan.prefs
            }
            serverLoaded = true
        } catch {
            self.error = error.localizedDescription
            failed = true
        }
        loaded = true
    }

    /// The usual week and the hours now, then this week and the next planned again.
    private func build() async {
        // The sample data saves nothing; the step is done.
        guard !model.demo else { onBuilt(); dismiss(); return }
        guard !failed else { return }
        // Tapped on the copy before the server answered: the real profile first.
        if !serverLoaded {
            guard let fresh = try? await model.api.profile() else { error = L10n.tr("Profil se nepodařilo načíst, takže ho teď nejde uložit. Zkus to znovu za chvíli."); return }
            profile = fresh
            serverLoaded = true
        }
        saving = true
        defer { saving = false }
        do {
            let prefs = WeekPlanPrefs.edited(usualPrefs, minutes: minutes, days: WeekPlanPrefs.days(usualPrefs),
                                             weeklyActivities: WeekPlanPrefs.weeklyActivities(usualPrefs))
            try await model.api.saveWeekPlan(start: nil, prefs: prefs)
            if hoursTouched {
                var next = profile
                next["weeklyHours"] = .number(hoursNow)
                next["sportHours"] = .string(hoursNow == 0 ? "0" : "")
                try await model.api.saveProfile(next)
            }
            error = nil
            let monday = WeekPlanView.monday(), day = APIClient.localToday()
            onBuilt()
            dismiss()
            _ = await WeekPlanGenerator.replan(model, weeks: [monday, ISODay.shift(monday, 7)], today: day, calendar: model.calendar)
            await model.refreshTraining()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
