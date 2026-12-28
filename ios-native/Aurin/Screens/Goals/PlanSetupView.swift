import SwiftUI

// A plan before it starts (aurin-domov design/schvalene.md, goals): its picture,
// the weeks as a chart, what it is set up with and the first week. "Start plan"
// stays at the bottom. A race without a day or with too little time says what to do.

struct PlanSetupView: View {
    @Environment(AppModel.self) private var model
    let pick: PlanPick
    @State private var setup: PlanSetup?
    @State private var failed = false

    var body: some View {
        Group {
            if let setup {
                PlanSetupPage(setup: setup)
            } else {
                DetailScreen(glow: Palette.Glow.training) {
                    if failed { RetryRow(message: "Plány se nepodařilo načíst.") { await load() }.padding(.top, 24) }
                    else { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
                }
            }
        }
        .task { if setup == nil { await load() } }
    }

    private func load() async {
        if model.trainingPlans == nil { model.trainingPlans = try? await model.api.trainingPlans() }
        guard let template = model.trainingPlans?.templates.first(where: { $0.id == pick.templateId }) else { failed = true; return }
        setup = PlanSetup(pick: pick, template: template)
    }
}

private struct PlanSetupPage: View {
    @Environment(AppModel.self) private var model
    @Bindable var setup: PlanSetup
    @State private var editingDays = false
    @State private var confirming = false
    @State private var addingGym = false
    @State private var choosingTestDay = false
    @State private var saving = false

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: setup.title) {
            PlanSetupContent(setup: setup, gymPlan: model.trainingPlans?.activeGym,
                             editRace: { model.push(.racePlan(draft)) }, chooseRace: { model.choosingRace = true; model.paths[.training] = [.choosePlan] },
                             withoutRace: withoutRace, editDays: { editingDays = true }, addGym: { addingGym = true },
                             editTime: { model.push(.trainingTime) }, makeRoom: { day in Task { await makeRoom(day) } }, otherDay: { choosingTestDay = true }, equipment: { model.push(.equipment) }, retry: { await setup.load(model.api) })
                // Started: only what was not saved is left, the plan itself is changed on its page.
                .disabled(setup.busy || setup.makingRoom || setup.started)
        }
        .pinnedButton {
            VStack(spacing: 10) {
                // By the button: under the first week nobody would see it.
                if let error = setup.error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true) }
                button
            }
        }
        .task(id: setup.key) {
            guard !model.demo else { return }
            // Several taps in a row load once.
            if setup.preview != nil { try? await Task.sleep(for: .milliseconds(250)) }
            if !Task.isCancelled { await setup.load(model.api) }
        }
        // Back from Time for training: the preview counts the new time.
        .onAppear { if setup.preview != nil { setup.timeSaved += 1 } }
        .sheet(isPresented: $editingDays) { PlanDaysSheet(setup: setup) }
        .sheet(isPresented: $addingGym) { AddGymPlanSheet(sport: setup.template.sport, chosen: setup.gymPlan, choose: { setup.gymPlan = $0 }) }
        .sheet(isPresented: $choosingTestDay) {
            if let room = setup.preview?.testRoom { TestDaySheet(room: room) { day in Task { await makeRoom(day) } } }
        }
        .sheet(isPresented: $confirming) {
            ChangeGoalSheet { Task { await start() } }
        }
    }

    private func makeRoom(_ day: PlanPreview.TestRoom.Day) async {
        guard !model.demo else { return }
        await setup.makeRoom(day, model.api)
        await model.refreshTraining()
    }

    private var draft: RaceDraft {
        var race = setup.pick.race ?? .own(setup.template.sport)
        race.date = setup.raceDate
        race.target = setup.target
        return race
    }

    @ViewBuilder private var button: some View {
        if setup.waiting {
            PrimaryButton(title: L10n.tr("Uložit cíl"), busy: saving) { Task { await saveGoal() } }.disabled(saving || model.demo)
        } else if setup.template.locked == true {
            ProPlanOffer()
        } else if setup.blocked == nil {
            PrimaryButton(title: L10n.tr("Začít plán"), busy: setup.busy) { Task { await decide() } }
                .disabled(setup.busy || setup.makingRoom || model.demo || !setup.started && (setup.preview == nil || setup.failed))
        }
    }

    /// Whether another plan would end is asked of the server now: the plans of
    /// this page may be from before one started or stopped elsewhere.
    private func decide() async {
        if setup.started { await start(); return }
        setup.busy = true
        do {
            let plans = try await model.freshPlans()
            setup.busy = false
            setup.error = nil
            if plans.active(for: setup.template.sport) != nil { confirming = true } else { await start() }
        } catch {
            setup.busy = false
            setup.error = error.localizedDescription
        }
    }

    private func start() async {
        guard await setup.begin(model) else { return }
        model.open(.trainingPlan)
    }

    private func saveGoal() async {
        saving = true
        defer { saving = false }
        do {
            try await model.saveRace(draft, title: setup.title, km: setup.planKm ?? 0)
            await model.refreshTraining()
            model.paths[.training] = []
        } catch { setup.error = error.localizedDescription }
    }

    /// The same plan without its race: the plan's own start, its last day is the goal's.
    private func withoutRace() {
        model.push(.planPreview(PlanPick(templateId: setup.template.id)))
    }
}

/// The page without its scroll view and sheets, so tests render it whole.
struct PlanSetupContent: View {
    @Bindable var setup: PlanSetup
    /// The gym plan running beside this one.
    var gymPlan: TrainingPlans.Active? = nil
    var editRace: () -> Void = {}
    var chooseRace: () -> Void = {}
    var withoutRace: () -> Void = {}
    var editDays: () -> Void = {}
    var addGym: () -> Void = {}
    var editTime: () -> Void = {}
    var makeRoom: (PlanPreview.TestRoom.Day) -> Void = { _ in }
    var otherDay: () -> Void = {}
    var equipment: () -> Void = {}
    var retry: () async -> Void = {}
    @State var week = 1

    private var template: TrainingPlans.Template { setup.template }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            PlanPhoto(picture: setup.pick.race?.picture ?? .plan(template.id), title: setup.title, subtitle: subtitle,
                      top: setup.blocked == nil && !setup.waiting && setup.preview?.testRoom == nil ? setup.preview.map { L10n.f("Začíná %@", startText($0)) } : nil, style: .hero)
                .accessibilityAddTraits(.isHeader)
            if setup.waiting { waiting } else if let reason = setup.blocked { blocked(reason) } else { plan }
        }
        .padding(.top, 6)
    }

    /// "May 9, 2027, 213 days to go", "Expected Sep 2027" or what the plan is for.
    private var subtitle: String? {
        guard template.race != nil else { return PlanWords.goal(template) }
        guard let race = setup.pick.race else { return setup.preview?.raceDate.map { L10n.f("Den cíle %@", Fmt.dayMonthYear($0)) } }
        guard let day = setup.raceDate else {
            return race.when ?? L10n.tr("Datum zatím není")
        }
        guard let a = ISODay.date(AppModel.localDate(Date())), let b = ISODay.date(day) else { return Fmt.dayMonthYear(day) }
        return Fmt.dayMonthYear(day) + ", " + L10n.plural("zbývá %lld dní", Int((b.timeIntervalSince(a) / 86400).rounded()))
    }

    private func startText(_ preview: PlanPreview) -> String {
        let monday = PlanSetup.firstMonday(preview), day = (preview.firstWeek ?? 1) == 1 ? preview.firstDay ?? monday : monday
        // Next year's start says its year.
        return day.prefix(4) == AppModel.localDate(Date()).prefix(4) ? Fmt.weekdayDayMonthShort(day) : Fmt.weekdayDayMonthYearShort(day)
    }

    // MARK: A race with no day or no time

    @ViewBuilder private var waiting: some View {
        raceRow(title: PlanWords.name(template))
        ActionCapsule(title: "Zadat datum závodu", action: editRace)
        ActionCapsule(title: "Začít bez závodu", action: withoutRace)
    }

    @ViewBuilder private func blocked(_ reason: String) -> some View {
        AurinSays(text: reason)
        SettingsGroup {
            Button(action: editRace) { SettingsRow(title: L10n.tr("Vybrat jiné datum")) }.buttonStyle(.plain)
            SettingsDivider()
            Button(action: chooseRace) { SettingsRow(title: L10n.tr("Vybrat jiný závod")) }.buttonStyle(.plain)
        }
        ActionCapsule(title: "Začít bez závodu", action: withoutRace)
    }

    private func raceRow(title: String) -> some View {
        PlanRow(title: title, subtitle: setup.target.map { L10n.f("Cílový čas %@", raceTime($0)) },
                value: raceDistance(setup.pick.race?.km ?? setup.planKm ?? 0), action: editRace)
    }

    // MARK: The plan

    @ViewBuilder private var plan: some View {
        if let room = setup.preview?.testRoom {
            // First the hour for the test, then the rest of the plan.
            if setup.failed { RetryRow(message: "Tréninky plánu se nepodařilo načíst.", retry: retry) }
            TestRoomCard(room: room, busy: setup.makingRoom, addTime: { makeRoom(.init(day: room.day)) }, otherDay: otherDay)
        } else if let preview = setup.preview {
            let weeks = PlanSetup.weeks(preview, withoutRace: template.race != nil && setup.pick.race == nil), skipped = max(0, (preview.firstWeek ?? 1) - 1)
            // The numbers below are from before the last change.
            if setup.failed { RetryRow(message: "Tréninky plánu se nepodařilo načíst.", retry: retry) }
            if skipped > 0 { AurinSays(text: L10n.f("Do závodu je méně času, plán proto vynechá první část: %@.", L10n.plural("%lld týdnů", skipped))) }
            if setup.pick.race != nil { raceRow(title: setup.pick.race?.name.isEmpty == false ? PlanWords.name(template) : L10n.tr("Závod")) }
            PlanLoadChart(weeks: weeks, start: PlanSetup.firstMonday(preview), firstDay: skipped == 0 ? preview.firstDay : nil, gymIncluded: false, selected: $week)
            if let km = setup.pick.race?.km, let planned = setup.planKm, km > planned * 1.02 {
                note(L10n.f("Plán tě připraví na %@. Závod má %@.", raceDistance(planned), raceDistance(km)))
            }
            if template.race != nil {
                note(L10n.f(setup.pick.race == nil ? "Týden %@ je bez cílového výkonu." : "Týden %@ je bez samotného závodu.", String(weeks.count)))
            }
            if template.id == "gym-strength" { note(L10n.f("V týdnech 1 a %@ otestuješ dřep, bench a mrtvý tah.", String(weeks.count))) }
            if let text = raceNote(preview) { note(text) }
            options(preview)
            if let first = preview.first, !first.isEmpty { FirstWeekCard(sessions: first, monday: PlanSetup.firstMonday(preview)).padding(.top, 8) }
            else if let reason = Self.waits(preview.paused) { note(reason) }
        } else if setup.failed {
            RetryRow(message: "Tréninky plánu se nepodařilo načíst.", retry: retry)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
        }
    }

    @ViewBuilder private func options(_ preview: PlanPreview) -> some View {
        if setup.gym {
            label("Tréninkové dny")
            PlanDayRow(days: setup.days) { setup.toggle($0) }
            if let gym = preview.gym {
                note(L10n.f("Vyber 2 až 7 dní, obvykle %@.", String(gym.usual)))
                if let text = gym.note { note(text) }
            }
            if template.id == "gym-home" { note(L10n.tr("Vybavení nepotřebuješ.")) } else { PlanRow(title: L10n.tr("Vybavení"), action: equipment) }
        } else {
            if template.choose == true {
                label("Vyber dva nebo tři sporty")
                HStack(spacing: 6) {
                    ForEach(PlanSportChips.order, id: \.self) { sport in
                        ChoiceCapsule(title: PlanSportChips.name(sport), on: setup.sports.contains(sport)) { setup.toggleSport(sport) }
                    }
                }
            }
            if !setup.multi {
                PlanRow(title: L10n.tr("Začátek a dny"), subtitle: preview.days.map { Fmt.weekdaysFromMonday[$0] }.joined(separator: ", "), action: editDays)
            }
            if let gymPlan {
                note(L10n.f("Posilovna běží vedle: %@.", PlanWords.name(gymPlan.templateId, gymPlan.name)))
            } else if let gym = setup.gymPlan {
                PlanRow(title: PlanWords.name(gym), subtitle: L10n.tr("Začne zároveň s plánem."), action: addGym)
            } else {
                PlanRow(title: L10n.tr("Přidat plán posilovny"), subtitle: L10n.tr("Celé tělo dvakrát týdně."), action: addGym)
            }
        }
        PlanRow(title: L10n.tr("Čas na trénink"), value: L10n.plural("%lld dní k dispozici", available(preview)), action: editTime)
        if preview.time?.short == true, let text = preview.time?.note { PlanTimeNote(text: text) }
        if let other = preview.other {
            note(L10n.f("Volný čas sdílí s plánem %@ (%@).", other.name, other.days.map { Fmt.weekdaysFromMonday[$0] }.joined(separator: " ")))
        }
    }

    /// The days of the week with time to train: a day without a set time has no
    /// limit, a rest day has none. Without any set time the plan's days.
    private func available(_ preview: PlanPreview) -> Int {
        guard let days = preview.time?.days, days.contains(where: { $0 != nil }) else { return preview.days.count }
        return days.filter { ($0 ?? 1) > 0 }.count
    }

    /// Sick, injured or on a break: why there is no first week yet.
    static func waits(_ status: String?) -> String? {
        switch status {
        case "sick": L10n.tr("Máš zapnutou nemoc. První týden uvidíš, až budeš zpátky.")
        case "injured": L10n.tr("Máš zapnuté zranění. První týden uvidíš, až budeš zpátky.")
        case nil: nil
        default: L10n.tr("Máš zapnutou pauzu. První týden uvidíš, až budeš zpátky.")
        }
    }

    /// Under the chart: a running race's estimate and goal pace, a cycling race's power and time.
    private func raceNote(_ preview: PlanPreview) -> String? {
        guard let race = preview.race else { return nil }
        if let legs = race.legsText { return L10n.f("Odhad: %@.", legs) }
        if template.sport == "run" {
            guard let estimate = race.estimate else { return nil }
            let pace = Units.paceText(Double(setup.planTarget ?? estimate) / max(race.km, 1))
            return L10n.f("Teď zhruba %@. Cílové tempo %@, plán ho během týdnů zpřesní.", raceTime(estimate), pace)
        }
        guard let low = race.low, let high = race.high, let minutes = race.minutes else { return nil }
        var text = L10n.f("Na závod %@ W, odhad času %@.", "\(low)–\(high)", "~" + planDuration(minutes))
        if race.kind == "climb" { text += " " + L10n.tr("Odhad platí pro stoupání se sklonem 6 %.") }
        if race.estimated == true { text += " " + L10n.tr("Bez FTP počítám s 2,5 W/kg.") }
        return text
    }

    private func label(_ text: String) -> some View {
        Text(verbatim: L10n.tr(text)).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 6)
    }

    private func note(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 1)
    }
}

// MARK: - Parts

/// A row that opens something: its name, a big serif value or a line under it.
struct PlanRow: View {
    let title: String
    var subtitle: String? = nil
    var value: String? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: title).font(.body.weight(value == nil ? .medium : .regular)).foregroundStyle(Palette.ink)
                    if let value { Text(verbatim: value).font(Typo.number(25)).foregroundStyle(Palette.ink) }
                    if let subtitle { Text(verbatim: subtitle).font(Typo.body).foregroundStyle(Palette.muted) }
                }
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink)
            }
            .padding(.horizontal, 16).padding(.vertical, 12).frame(minHeight: 56)
            .cardSurface(cornerRadius: 22).contentShape(Rectangle())
        }
        .buttonStyle(PressableCardStyle())
    }
}

/// A second choice under the main one: amber words in an outline.
struct ActionCapsule: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).font(Typo.bodyStrong).foregroundStyle(Palette.amber)
                .frame(maxWidth: .infinity, minHeight: 46)
                .overlay { Capsule().stroke(Palette.ink.opacity(0.14), lineWidth: 1) }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// One sentence from Aurin on a plan's page.
struct AurinSays: View {
    let text: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                TwoLights(size: 20)
                Text(verbatim: "Aurin").font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
            }
            Text(verbatim: text).font(Typo.coach(19)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
    }
}

/// Seven days to tap, the chosen ones black.
struct PlanDayRow: View {
    let days: [Int]
    let toggle: (Int) -> Void

    var body: some View {
        HStack(spacing: 5) {
            ForEach(0..<7, id: \.self) { i in
                let on = days.contains(i)
                Button { toggle(i) } label: {
                    Text(verbatim: Fmt.weekdaysFromMonday[i]).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
                        .foregroundStyle(on ? Palette.onButton : Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(on ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(FreeTime.weekdayNames[i])
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: days)
    }
}

/// "First week": its time (and sets) and what is on each day.
struct FirstWeekCard: View {
    let sessions: [PlanPreview.Session]
    let monday: String

    var body: some View {
        let sets = sessions.compactMap(\.sets).reduce(0, +)
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: L10n.tr("První týden")).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink).accessibilityAddTraits(.isHeader)
            Text(verbatim: Fmt.dayMonthShort(monday) + " – " + Fmt.dayMonthShort(ISODay.shift(monday, 6))).font(Typo.body).foregroundStyle(Palette.muted)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                TimeText(minutes: sessions.reduce(0) { $0 + $1.minutes }, size: 30)
                if sets > 0 { Text(verbatim: L10n.plural("%lld sérií", sets)).font(Typo.number(24)).foregroundStyle(Palette.secondary) }
            }
            VStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    day(i)
                }
            }
            .padding(.horizontal, 14).padding(.vertical, 4)
            .cardSurface(cornerRadius: 24)
            .padding(.top, 6)
        }
    }

    @ViewBuilder private func day(_ i: Int) -> some View {
        let date = ISODay.shift(monday, i), list = sessions.filter { $0.date == date }
        if list.isEmpty {
            HStack {
                Text(verbatim: Fmt.weekdaysFromMonday[i]).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: L10n.tr("volno").sentenceStart).foregroundStyle(Palette.ink)
            }
            .font(Typo.body).frame(minHeight: 50)
            .accessibilityElement(children: .combine)
        } else {
            VStack(spacing: 0) {
                ForEach(Array(list.enumerated()), id: \.offset) { k, session in
                    HStack(spacing: 10) {
                        Text(verbatim: k == 0 ? Fmt.weekdaysFromMonday[i] : "").font(Typo.body).foregroundStyle(Palette.muted).frame(width: 34, alignment: .leading)
                        SportDisc(sport: session.sport == "gym" ? "strength" : session.sport, state: .ahead, size: 28)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(verbatim: Fmt.capitalized(session.label)).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                            if session.key == true { Text(verbatim: L10n.tr("Klíčový trénink")).font(.footnote).foregroundStyle(Palette.amber) }
                        }
                        Spacer(minLength: 8)
                        TimeText(minutes: session.minutes)
                    }
                    .frame(minHeight: 50).padding(.vertical, 2)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

// MARK: - Sheets

/// When the plan starts and on which days (a ride, run or swim plan).
struct PlanDaysSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var setup: PlanSetup
    var today = AppModel.localDate(Date())
    @State private var picked = Date()

    private var range: ClosedRange<Int> { let d = setup.template.days; return (d.first ?? 3)...max(d.first ?? 3, d.last ?? 3) }

    var body: some View {
        SheetFrame(title: "Začátek a dny") {
            VStack(alignment: .leading, spacing: 22) {
                if setup.template.race == nil {
                    SettingsGroup {
                        DatePicker(L10n.tr("Začátek"), selection: $picked, in: Date()...(Calendar.current.date(byAdding: .day, value: 120, to: Date()) ?? Date()), displayedComponents: .date)
                            .environment(\.locale, Fmt.locale)
                            .padding(.horizontal, 16).frame(minHeight: 52)
                    }
                    .onChange(of: picked) { _, day in setup.start = AppModel.localDate(day) }
                }
                if range.count > 1 {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(verbatim: L10n.tr("Tréninků týdně")).font(Typo.body).foregroundStyle(Palette.muted)
                        HStack(spacing: 6) {
                            ForEach(Array(range), id: \.self) { n in
                                ChoiceCapsule(title: String(n), on: n == (setup.count ?? setup.days.count)) { setup.count = n; setup.ownDays = false }
                            }
                        }
                    }
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: L10n.tr("Tréninkové dny")).font(Typo.body).foregroundStyle(Palette.muted)
                    PlanDayRow(days: setup.days) { setup.toggle($0) }
                }
                PrimaryButton(title: L10n.tr("Hotovo")) { dismiss() }
            }
        }
        .glassSheetBackground()
        .onAppear {
            let day = setup.start ?? setup.preview?.firstDay ?? setup.preview?.startDate ?? today
            if let date = SetupFocus.date(max(day, today)) { picked = date }
        }
    }
}

/// Another plan runs: starting this one ends it.
struct ChangeGoalSheet: View {
    @Environment(\.dismiss) private var dismiss
    let change: () -> Void

    var body: some View {
        SheetFrame(title: "Změnit cíl?") {
            VStack(alignment: .leading, spacing: 12) {
                Text(verbatim: L10n.tr("Tvůj současný plán skončí. Zapsané tréninky a výsledky zůstanou v historii."))
                    .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.bottom, 4)
                PrimaryButton(title: L10n.tr("Změnit cíl")) { dismiss(); change() }
                ActionCapsule(title: "Nechat současný cíl") { dismiss() }
            }
        }
        .glassSheetBackground()
    }
}

/// The gym plan that goes with a sport, beside the main plan.
struct AddGymPlanSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// ride, run, swim or triathlon.
    let sport: String
    /// Before the main plan starts the gym plan is only picked: it starts with it.
    var chosen: TrainingPlans.Template? = nil
    var choose: ((TrainingPlans.Template?) -> Void)? = nil
    @State private var busy = false
    @State private var error: String?

    static func plan(for sport: String) -> String { ["run": "gym-running", "swim": "gym-swimming"][sport] ?? "gym-cycling" }

    var body: some View {
        SheetFrame(title: "Přidat plán posilovny") {
            VStack(alignment: .leading, spacing: 14) {
                if let template = model.trainingPlans?.templates.first(where: { $0.id == Self.plan(for: sport) }) {
                    PlanPhoto(picture: .plan(template.id), title: PlanWords.name(template),
                              subtitle: [PlanWords.goal(template), PlanWords.length(template), L10n.tr("Den před klíčovým tréninkem bez těžkých nohou.")].joined(separator: "\n"))
                    if let error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust) }
                    if chosen != nil {
                        PrimaryButton(title: L10n.tr("Odebrat plán posilovny")) { choose?(nil); dismiss() }
                    } else if template.locked == true { ProPlanOffer() } else {
                        PrimaryButton(title: L10n.tr("Přidat plán posilovny"), busy: busy) { Task { await add(template) } }.disabled(busy || model.demo)
                    }
                } else {
                    PlansLoading()
                }
            }
        }
        .glassSheetBackground()
    }

    private func add(_ template: TrainingPlans.Template) async {
        if let choose { choose(template); dismiss(); return }
        busy = true
        defer { busy = false }
        do {
            // Added elsewhere meanwhile: starting it again would begin it anew.
            if try await model.freshPlans().activeGym == nil {
                model.trainingPlans = try await model.api.trainingPlanAction(["action": .string("start"), "templateId": .string(template.id)])
                await model.refreshTraining()
            }
            dismiss()
        } catch { self.error = error.localizedDescription }
    }
}
