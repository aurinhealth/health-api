import SwiftUI

// MARK: - Week plan (redesign W, concept 05 "H")
//
// One screen in a sheet with [Coach, X]: this week's strip (the Training strip,
// DayCircle), "X of Y planned workouts done", the pills Show next week and Plan
// settings, then This week and Next week as two identical cards that fold their
// days. Days before today wait behind Show earlier days, so today comes first.
// A done workout is the Training row (result, time, % of plan, chevron to its
// detail); a planned one opens in place: Workout details (the Training detail,
// back to the same spot), the day tiles to move it (no dragging, Petr
// 2026-11-15), its length and Remove from the plan with Undo. Plan settings
// (WeekPlanSettings.swift) sets the sports, rest days and time; Generate there
// replans the two weeks here (WeekPlanGenerator).

/// One week of the plan, from the training calendar, so the strip and the list agree.
struct WeekPlanWeek: Equatable {
    let monday: String
    let today: String
    let days: [String]
    /// The workouts of the week by day: done ones first, then the planned and the missed.
    /// A walk counts only when it fulfils a plan.
    let sessions: [CalendarActivity]

    init(monday: String, today: String, calendar: [String: CalendarDay], hidden: Set<String> = []) {
        self.monday = monday
        self.today = today
        days = (0..<7).map { ISODay.shift(monday, $0) }
        sessions = days.flatMap { date -> [CalendarActivity] in
            let list = (calendar[date]?.activities ?? []).filter { a in
                !hidden.contains(a.id) && (a.sport != "walk" || a.plannedId != nil)
            }
            let rank = ["done": 0, "planned": 1, "missed": 2]
            return list.enumerated().sorted { x, y in
                let a = rank[x.element.status] ?? 3, b = rank[y.element.status] ?? 3
                return a == b ? x.offset < y.offset : a < b
            }.map(\.element)
        }
    }

    var sunday: String { days[6] }
    var count: Int { sessions.count }
    var minutes: Int { sessions.reduce(0) { $0 + Int(($1.minutes ?? 0).rounded()) } }
    /// The planned minutes still ahead, today included.
    var minutesToGo: Int {
        sessions.filter { $0.status == "planned" && $0.date >= today }.reduce(0) { $0 + Int(($1.minutes ?? 0).rounded()) }
    }
    var hasPlanned: Bool { sessions.contains { $0.status == "planned" } }
    /// Days before today with a workout: they wait behind "Show earlier days".
    var hasEarlier: Bool { sessions.contains { $0.date < today } }

    func sessions(on date: String) -> [CalendarActivity] { sessions.filter { $0.date == date } }
}

/// The screen's sentences, in one place for the tests.
enum WeekPlanText {
    /// "Nov 9 to Nov 15".
    static func range(_ monday: String) -> String {
        L10n.f("%@ až %@", Fmt.dayMonthShort(monday), Fmt.dayMonthShort(ISODay.shift(monday, 6)))
    }

    /// "8 workouts, 7 h 22".
    static func summary(count: Int, minutes: Int) -> String {
        guard count > 0 else { return L10n.tr("Žádný trénink") }
        return L10n.plural("%lld tréninků", count) + (minutes > 0 ? ", " + planDuration(minutes) : "")
    }

    /// The one count of the week, the same as Training's (server thisWeek).
    static func done(_ done: Int, of planned: Int) -> String {
        L10n.f("%@ z %@ naplánovaných tréninků hotovo", String(done), String(planned))
    }

    static func toGo(_ minutes: Int) -> String { L10n.f("zbývá %@", planDuration(minutes)) }

    /// The line under Generate: what it changes and what it keeps.
    static func replans(from today: String, to end: String) -> String {
        L10n.f("Přeplánuje %@ až %@. Hotové tréninky zůstanou.", Fmt.dayMonthShort(today), Fmt.dayMonthShort(end))
    }

    /// Why the coach offers Recalculate after Generate (rules in src/adaptive-week.js replanAffects); planning words only.
    static func affects(_ a: WeekProposalResponse.ReplanAffects) -> String {
        switch a.kind {
        case "hard_in_a_row" where a.dates.count == 2:
            return L10n.f("%@ a %@ jsou teď dva náročné dny po sobě.", Fmt.weekdayDayMonthShort(a.dates[0]), Fmt.weekdayDayMonthShort(a.dates[1]))
        case "key_lost": return L10n.tr("Týden teď nemá žádný klíčový trénink.")
        case "volume_down": return L10n.tr("Týden má teď o dost méně tréninku než v plánu.")
        case "volume_up": return L10n.tr("Týden má teď o dost víc tréninku než v plánu.")
        default: return L10n.tr("Změna se dotkne i ostatních tréninků.")
        }
    }

    /// "I'd recalculate Nov 26 to Dec 6 and keep your sports."
    static func recalculateAdvice(from: String, to: String) -> String {
        L10n.f("Přepočítal bych %@ až %@ a nechal tvoje sporty.", Fmt.dayMonthShort(from), Fmt.dayMonthShort(to))
    }

    static func recalculateWarning(from: String, to: String) -> String {
        L10n.f("Tréninky %@ až %@ se nahradí novými, i s tvými úpravami. Sporty dnů a hotové tréninky zůstanou.", Fmt.dayMonthShort(from), Fmt.dayMonthShort(to))
    }

    /// "Today" or "Fr", over the day's number.
    static func dayWord(_ date: String, today: String) -> String {
        date == today ? L10n.tr("Dnes") : Fmt.weekdayShort(date)
    }
}

// MARK: - The sheet

/// Week plan as Training opens it: a sheet with its own stack, so Workout
/// details pushes inside it and comes back to the same spot.
struct WeekPlanSheet: View {
    /// The week to open on (WeekPlanView.init).
    var week: String? = nil

    var body: some View {
        NavigationStack {
            WeekPlanView(week: week).appRoutes()
        }
        // Its links push here, not on the tab underneath.
        .environment(\.cardZoom, nil)
        .presentationDragIndicator(.visible)
    }
}

/// A link that opens Week plan as its sheet (Training's "Week plan", "Plan week").
struct WeekPlanLink<Label: View>: View {
    @ViewBuilder let label: () -> Label
    @State private var open = false

    var body: some View {
        Button { open = true } label: { label() }
            .buttonStyle(.plain)
            .sheet(isPresented: $open) { WeekPlanSheet() }
    }
}

struct WeekPlanView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var plans: TrainingPlans?
    /// The two weeks' plans (sports per day, time) and the usual week.
    @State private var weekPlans: [String: WeekPlanResponse] = [:]
    @State private var showNext = false
    /// The weeks unfolded; nil until the first tap: this week open.
    @State private var openWeeks: Set<String>?
    @State private var showEarlier = false
    /// The planned workout opened in place.
    @State private var opened: String?
    /// "Add workout": the week it adds to, then the sport.
    @State private var adding: String?
    @State private var addSport: String?
    @State private var working: String?
    @State private var error: String?
    @Environment(\.scenePhase) private var scenePhase
    @State private var toast: PlanToast?
    /// Removed, waiting for the toast to go without Undo.
    @State private var hidden: Set<String> = []
    @State private var settings = false
    /// Generate from Plan settings: the weeks are being built; a failure says so.
    @State private var generating = false
    @State private var generateFailed = false
    /// The days Generate plans again (Plan settings: the days changed; nil: the whole plan); Try again keeps them.
    @State private var generateDays: [String]?
    /// The first day Generate plans from when it plans all (Recalculate: tomorrow); Try again keeps it.
    @State private var generateFrom: String?
    /// Generate's days touched the workouts kept around them: the coach offers Recalculate / Keep as is
    /// until either, the next Generate or leaving the screen (Petr 2026-11-25).
    @State private var affects: WeekProposalResponse.ReplanAffects?
    @State private var confirmRecalculate = false
    /// The chosen days Generate made no workout for, with the reason.
    @State private var openDays: [WeekProposalResponse.OpenDay] = []

    /// `week`: a later week's Monday ("Plan next week" under the coach's
    /// Sunday summary) opens with next week shown and unfolded.
    init(week: String? = nil) {
        if let week, week > Self.monday() {
            _showNext = State(initialValue: true)
            _openWeeks = State(initialValue: [week])
        }
    }

    private var today: String { model.demo ? (model.training?.date ?? AppModel.localDate(Date())) : AppModel.localDate(Date()) }
    private var monday: String { FreeTime.monday(today) }
    private var nextMonday: String { ISODay.shift(monday, 7) }
    private var thisWeek: WeekPlanWeek { WeekPlanWeek(monday: monday, today: today, calendar: model.calendar, hidden: hidden) }
    private var nextWeek: WeekPlanWeek { WeekPlanWeek(monday: nextMonday, today: today, calendar: model.calendar, hidden: hidden) }
    private var unfolded: Set<String> { openWeeks ?? [monday] }
    private var hasPlan: Bool {
        thisWeek.hasPlanned || nextWeek.hasPlanned || plans?.active != nil
            || [thisWeek, nextWeek].contains { week in week.days.contains { !openRows(week, date: $0).isEmpty } }
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            ScreenBackground(glow: Palette.Glow.training)
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        header
                        strip(thisWeek) { date in jump(date, proxy) }
                            .padding(.top, 16)
                        if showNext && hasPlan && !generating {
                            nextStripLabel.padding(.top, 10)
                            strip(nextWeek) { date in jump(date, proxy) }
                        }
                        if hasPlan && !generating { caption.padding(.top, 8) }
                        if hasPlan && !generating { pills.padding(.top, 14) }
                        if let affects, !generating, !generateFailed { recalculateCard(affects).padding(.top, 18) }
                        // Missed sessions this week: the same offer as Today and Training, with the day choice (Petr 2026-12-07).
                        if affects == nil, !generating, let recalc = model.weekRecalc {
                            WeekRecalcCard(recalc: recalc).padding(.top, 18)
                        }
                        content.padding(.top, 22)
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 20)
                    .padding(.bottom, hasPlan && !generating ? 60 : 120)
                }
                .scrollDismissesKeyboard(.interactively)
            }
            if !hasPlan && !generating {
                bottomButton(L10n.tr("Nastavit můj plán")) { settings = true }
            }
            if let toast {
                PlanToastView(toast: toast) { settle(toast, undo: true) }
                    .padding(.horizontal, 16).padding(.bottom, 16)
                    .motionTransition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .navBarVisibility(.hidden)
        .task { await load() }
        // The app going away settles the toast: a removal waiting for it is sent
        // now, not lost with the app (review 2026-11-24 point 9, as MissedWorkoutBlock).
        .onChange(of: scenePhase) { _, phase in if phase != .active, let toast { settle(toast, undo: false) } }
        .sheet(isPresented: $settings) {
            WeekPlanSettingsView(monday: monday, today: today, calendar: model.calendar) { days in
                Task {
                    // Generate shows its building state at once; the reload runs under it (Petr 2026-11-28:
                    // the old week stayed for seconds before anything started).
                    if let days { generateDays = days.isEmpty ? nil : days; generateFrom = nil; await runGenerate(reloadFirst: true) } else { await reload() }
                }
            }
        }
    }

    // MARK: Header

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: L10n.tr("Plán týdne")).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                if let subtitle {
                    Text(verbatim: subtitle).font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
            Spacer(minLength: 8)
            CoachEntry(view: "training", companion: ChromeAction(systemImage: "xmark", label: "Zavřít") {
                // A removal waiting for its toast goes through (pushing Workout details keeps it pending).
                if let toast { settle(toast, undo: false) }
                dismiss()
            })
        }
    }

    /// "Half marathon, week 8 of 13, Build"; "No plan yet" without one.
    private var subtitle: String? {
        if let active = plans?.active ?? plans?.activeGym, active.started {
            let phase = active.template.weeks.first { $0.week == active.week }?.phaseLabel
            return [active.name, L10n.f("týden %@ z %@", String(active.week), String(active.weeksCount)), phase].compactMap { $0 }.joined(separator: ", ")
        }
        return hasPlan ? nil : L10n.tr("Zatím bez plánu")
    }

    // MARK: Strip

    /// The Training strip literally (DayCircle): today in its oval, a tap jumps to the day.
    private func strip(_ week: WeekPlanWeek, pick: @escaping (String) -> Void) -> some View {
        HStack(spacing: 0) {
            ForEach(week.days, id: \.self) { date in
                Button { pick(date) } label: {
                    DayCircle(date: date, today: today, selected: date == today, day: model.calendar[date],
                              own: date >= today ? ownEvents(week, date: date, sessions: week.sessions(on: date)).first?.type : nil)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var nextStripLabel: some View {
        VStack(alignment: .leading, spacing: 8) {
            Rectangle().fill(Palette.hairline).frame(height: 1)
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: L10n.tr("Příští týden")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: WeekPlanText.range(nextMonday)).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
    }

    /// "4 of 8 planned workouts done" and "4 h to go"; while building, what is built.
    private var caption: some View {
        HStack(alignment: .firstTextBaseline) {
            if !generating, let week = model.training?.thisWeek, week.planned > 0 {
                Text(verbatim: WeekPlanText.done(week.done, of: week.planned)).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.secondary)
            }
            Spacer(minLength: 8)
            if !generating, thisWeek.minutesToGo > 0 {
                Text(verbatim: WeekPlanText.toGo(thisWeek.minutesToGo)).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .padding(.horizontal, 4)
    }

    /// Side by side; on a narrow phone or with large text one under the other.
    private var pills: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) { pillPair }.frame(maxWidth: .infinity)
            VStack(spacing: 8) { pillPair }.frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private var pillPair: some View {
        pill(showNext ? L10n.tr("Skrýt příští týden") : L10n.tr("Ukázat příští týden")) {
            withMotion(.snappy) { showNext.toggle() }
        }
        pill(L10n.tr("Nastavení plánu")) { settings = true }
    }

    // MARK: Content

    @ViewBuilder private var content: some View {
        if generating {
            building
        } else if generateFailed {
            failed
        } else if hasPlan {
            VStack(spacing: 14) {
                weekCard(thisWeek, title: L10n.tr("Tento týden"))
                weekCard(nextWeek, title: L10n.tr("Příští týden"))
                // Concept Week plan (2026-11-16): where a change goes, under the days.
                Text(verbatim: L10n.tr("Změny se hned propíšou do kalendáře, Apple Watch a Wahoo."))
                    .font(Typo.caption).foregroundStyle(Palette.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
                if let error {
                    Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true)
                }
            }
        } else {
            empty
        }
    }

    /// No plan: one sentence and the button; done workouts still show (D-PLAN-4).
    private var empty: some View {
        VStack(spacing: 8) {
            Text(verbatim: L10n.tr("Zatím žádné naplánované tréninky")).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                .multilineTextAlignment(.center)
            Text(verbatim: L10n.tr("Nastav si další dva týdny. Vyber dny a čas, nebo nech všechno na kouči."))
                .font(Typo.small).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if !thisWeek.sessions.isEmpty {
                VStack(spacing: 8) { dayRows(thisWeek, earlier: true) }.padding(.top, 18)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }

    /// D-PLAN-5: one heading, the weeks' time, and grey rows in the shape of workouts.
    private var building: some View {
        VStack(spacing: 8) {
            Text(verbatim: L10n.tr("Sestavuji tvé tréninky")).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr("Dva týdny podle tvého nastavení")).font(Typo.small).foregroundStyle(Palette.muted)
            VStack(spacing: 10) {
                ForEach(0..<3, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Palette.track).frame(height: 62)
                }
            }
            .padding(.top, 16)
            .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
    }

    private var failed: some View {
        VStack(spacing: 12) {
            Text(verbatim: L10n.tr("Plán se nepodařilo sestavit. Nastavení je uložené."))
                .font(Typo.body).foregroundStyle(Palette.ink).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            pill(L10n.tr("Zkusit znovu")) { Task { await runGenerate() } }
                .disabled(model.offline)
            if model.offline {
                Text(verbatim: L10n.tr("Jsi offline. Připoj se a plán se sestaví.")).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }

    // MARK: A week

    private func weekCard(_ week: WeekPlanWeek, title: String) -> some View {
        let open = unfolded.contains(week.monday)
        return VStack(spacing: 8) {
            Button {
                withMotion(.snappy) {
                    var set = unfolded
                    if open { set.remove(week.monday) } else { set.insert(week.monday) }
                    openWeeks = set
                }
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: title).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(verbatim: WeekPlanText.summary(count: week.count, minutes: week.minutes)).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    Spacer(minLength: 8)
                    Text(verbatim: WeekPlanText.range(week.monday)).font(Typo.caption).foregroundStyle(Palette.muted)
                    Image(systemName: "chevron.up").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
                        .rotationEffect(.degrees(open ? 0 : 180))
                }
                .padding(.horizontal, 16).frame(minHeight: 58)
                .cardSurface(cornerRadius: 20)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(Text(verbatim: L10n.tr(open ? "Rozbaleno" : "Sbaleno")))
            .accessibilityHint(Text(verbatim: L10n.tr(open ? "Sbalí týden" : "Rozbalí týden")))
            .id(week.monday)

            if open {
                if week.monday == monday && week.hasEarlier {
                    pill(showEarlier ? L10n.tr("Skrýt dřívější dny") : L10n.tr("Ukázat dřívější dny")) {
                        withMotion(.snappy) { showEarlier.toggle() }
                    }
                }
                dayRows(week, earlier: week.monday != monday || showEarlier)
                addPanel(week)
            }
        }
    }

    @ViewBuilder private func dayRows(_ week: WeekPlanWeek, earlier: Bool) -> some View {
        ForEach(week.days.filter { earlier || $0 >= today }, id: \.self) { date in
            let list = week.sessions(on: date)
            let own = ownEvents(week, date: date, sessions: list)
            let left = openRows(week, date: date)
            if !list.isEmpty || !own.isEmpty || !left.isEmpty {
                HStack(alignment: .top, spacing: 10) {
                    VStack(spacing: 1) {
                        Text(verbatim: WeekPlanText.dayWord(date, today: today))
                            .scaledFont(11, weight: date == today ? .bold : .medium, cap: .denseCap)
                            .foregroundStyle(date == today ? Palette.ink : Palette.muted)
                        Text(verbatim: ISODay.day(date)).font(Typo.number(18)).foregroundStyle(Palette.ink)
                    }
                    .frame(width: 40)
                    .padding(.top, 14)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: Fmt.capitalized(Fmt.weekdayName(date)) + " " + Fmt.dayMonth(date)))
                    VStack(spacing: 8) {
                        ForEach(Array(own.enumerated()), id: \.offset) { _, event in OtherSportRow(event: event) }
                        ForEach(list) { activity in row(activity, week: week) }
                        ForEach(left) { day in
                            WeekOpenDayRow(day: day, building: working == Self.openKey(day),
                                           shorter: { short in Task { await fill(day, on: day.date, minutes: short.minutes, environment: short.environment) } },
                                           move: { target in Task { await fill(day, on: target.date, minutes: target.minutes, environment: target.environment) } },
                                           change: { settings = true })
                                .disabled(working != nil || model.demo)
                        }
                    }
                }
                .id(date)
            }
        }
    }

    /// The day's chosen sports still without a workout.
    private func openRows(_ week: WeekPlanWeek, date: String) -> [WeekProposalResponse.OpenDay] {
        guard !openDays.isEmpty, let plan = weekPlans[week.monday] else { return [] }
        return WeekOpenDays.shown(openDays, on: date, today: today, chosen: WeekPlanPrefs.days(plan.prefs)[ISODay.weekdayIndex(date)],
                                  sessions: week.sessions(on: date).map(\.sport))
    }

    private static func openKey(_ day: WeekProposalResponse.OpenDay) -> String { "open|" + day.id }

    /// The athlete's own practice or match that day (Plan settings), until a workout of that sport is recorded.
    private func ownEvents(_ week: WeekPlanWeek, date: String, sessions: [CalendarActivity]) -> [OtherSportEvent] {
        let events = OtherSports.events(weekPlans[week.monday]?.prefs)[ISODay.weekdayIndex(date)]
        // Recorded by a watch under its own type or a general one (Hockey for IceSkate, Other): the record stands for it.
        let recorded = sessions.filter { $0.status == "done" && !["ride", "run", "swim", "strength", "walk"].contains($0.sport) }
        return recorded.isEmpty ? events : []
    }

    /// The forecast's day for a planned ride or run, where it has one (Today's seven days).
    private func weather(_ a: CalendarActivity) -> TodaySnapshot.Weather.Day? {
        guard a.status == "planned", a.sport == "ride" || a.sport == "run" else { return nil }
        return model.today?.weather?.week?.first { $0.date == a.date }
    }

    @ViewBuilder private func row(_ a: CalendarActivity, week: WeekPlanWeek) -> some View {
        if a.status == "done" || a.status == "missed" || !PlanSessionActions.upcoming(a.session) {
            if let route = CalendarDayList.route(a) {
                RouteButton(route: route, bare: true) { WeekPlanRow(activity: a, open: nil, weather: weather(a)) }.buttonStyle(.plain)
            } else {
                WeekPlanRow(activity: a, open: nil, weather: weather(a))
            }
        } else {
            let open = opened == a.id
            VStack(spacing: 8) {
                Button {
                    withMotion(.snappy) { opened = open ? nil : a.id }
                } label: { WeekPlanRow(activity: a, open: open, weather: weather(a)) }
                .buttonStyle(.plain)
                if open {
                    WeekPlanEditor(activity: a, days: week.days, today: today, busy: working == a.id,
                                   move: { date in Task { await move(a, to: date) } },
                                   resize: { minutes in Task { await resize(a, minutes: minutes) } },
                                   remove: { remove(a) })
                }
            }
        }
    }

    // MARK: Add workout

    @ViewBuilder private func addPanel(_ week: WeekPlanWeek) -> some View {
        if adding == week.monday {
            VStack(alignment: .leading, spacing: 10) {
                SectionLabel(text: "Přidat trénink")
                HStack(spacing: 8) {
                    ForEach(enabledSports, id: \.self) { sport in
                        SportTile(sport: sport, selected: addSport == sport) { addSport = sport }
                    }
                }
                if let sport = addSport {
                    WeekDayTiles(days: week.days, today: today, selected: nil) { date in Task { await add(sport, on: date) } }
                        .disabled(working != nil)
                    Text(verbatim: L10n.f("Vyber den. Kouč přidá jeden trénink (%@), který se k němu hodí.", WeekPlanSport.name(sport).inSentence))
                        .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                } else {
                    Text(verbatim: L10n.tr("Nejdřív vyber sport.")).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                if working == "add" { CoachThinking(text: L10n.tr("Kouč sestavuje trénink…")) }
            }
            .padding(14)
            .cardSurface(cornerRadius: 20)
            pill(L10n.tr("Zrušit")) { withMotion(.snappy) { adding = nil; addSport = nil } }
                .disabled(working == "add")
        } else {
            pill(L10n.tr("Přidat trénink")) {
                withMotion(.snappy) { adding = week.monday; addSport = nil; opened = nil }
            }
            .disabled(model.demo)
        }
    }

    /// The sports the athlete has on (Settings → Sports), Ride, Run, Swim, Gym.
    private var enabledSports: [String] {
        let chosen = (weekPlans[monday]?.sports ?? []).map { $0 == "strength" ? "gym" : $0 }
        let all = WeekPlanPrefs.sports
        return chosen.isEmpty ? all : all.filter { chosen.contains($0) }
    }

    // MARK: Pieces

    private func pill(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                .padding(.horizontal, 16).frame(minHeight: 44)
                .background(Palette.track, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func bottomButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                .frame(maxWidth: .infinity).frame(height: 54)
                .background(Palette.button, in: Capsule())
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 20).padding(.bottom, 12)
    }

    private func jump(_ date: String, _ proxy: ScrollViewProxy) {
        let week = date >= nextMonday ? nextMonday : monday
        withMotion(.snappy) {
            openWeeks = unfolded.union([week])
            if date < today { showEarlier = true }
        }
        Task {
            try? await Task.sleep(for: .milliseconds(120))
            withMotion(.snappy) { proxy.scrollTo(date, anchor: .top) }
        }
    }

    // MARK: Loading

    private func load() async {
        await model.loadCalendar(from: monday, to: ISODay.shift(nextMonday, 6))
        guard !model.demo else { return }
        openDays = WeekOpenDays.load()
        async let recalc: Void = model.loadWeekRecalc()
        plans = try? await model.api.trainingPlans()
        let a = try? await model.api.weekPlan(start: monday), b = try? await model.api.weekPlan(start: nextMonday)
        // The names of the athlete's own practice and match rows, before they show.
        if [a, b].contains(where: { OtherSports.events($0?.prefs).contains { !$0.isEmpty } }) { await OtherSports.loadNames(model.api) }
        if let a { weekPlans[monday] = a }
        if let b { weekPlans[nextMonday] = b }
        await recalc
    }

    private func reload() async {
        guard !model.demo else { return }
        async let recalc: Void = model.loadWeekRecalc()
        await model.loadCalendar(from: monday, to: ISODay.shift(nextMonday, 6), force: true)
        await model.refreshTraining()
        if let a = try? await model.api.weekPlan(start: monday) { weekPlans[monday] = a }
        if let b = try? await model.api.weekPlan(start: nextMonday) { weekPlans[nextMonday] = b }
        await recalc
    }

    // MARK: Changes

    private func move(_ a: CalendarActivity, to date: String) async {
        guard date != a.date, !model.demo else { return }
        working = a.id
        defer { working = nil }
        // Onto a day with one planned session: the two swap days (Petr 2026-12-07).
        let others = (model.calendar[date]?.activities ?? []).filter { $0.status == "planned" && $0.id != a.id }
        if others.count == 1, let other = others.first, PlanSessionActions.canSwap(a.session, today: today) {
            do {
                let note = try await PlanSessionActions.swap(model, session: a.session, with: other.session, time: nil)
                error = nil
                opened = nil
                await reload()
                show(PlanToast(title: L10n.f("Prohozeno s %@", other.title), note: note, cancelled: false, undo: {
                    do { try await PlanSessionActions.swapBack(model, session: a.session, other: other.session) } catch {
                        self.error = error.localizedDescription
                    }
                    await reload()
                }))
            } catch {
                self.error = error.localizedDescription
                await reload()
            }
            return
        }
        do {
            let note = try await PlanSessionActions.move(model, session: a.session, to: date, time: nil)
            error = nil
            opened = nil
            await reload()
            show(PlanToast(title: L10n.f("Přesunuto na %@", Fmt.weekdayName(date)), note: note, cancelled: false, undo: {
                try? await PlanSessionActions.moveBack(model, session: a.session, from: date)
                await reload()
            }))
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func resize(_ a: CalendarActivity, minutes: Int) async {
        guard !model.demo else { return }
        working = a.id
        defer { working = nil }
        do {
            try await WeekPlanGenerator.resize(model, a, minutes: minutes)
            error = nil
            await reload()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Gone from the list at once; it leaves the plan when the toast goes without Undo.
    private func remove(_ a: CalendarActivity) {
        guard !model.demo else { return }
        withMotion(.snappy) {
            hidden.insert(a.id)
            opened = nil
        }
        show(PlanToast(title: L10n.tr("Trénink odebrán"), note: nil, cancelled: true, undo: {
            withMotion(.snappy) { _ = hidden.remove(a.id) }
        }, commit: {
            do {
                if a.sport == "strength" {
                    try await GymPlanActions.cancel(model, date: a.date, eventId: a.eventId)
                } else if let eventId = a.eventId {
                    try await model.api.deletePlanned(eventId: eventId)
                }
                await reload()
            } catch {
                self.error = error.localizedDescription
            }
            hidden.remove(a.id)
        }))
    }

    private func add(_ sport: String, on date: String) async {
        working = "add"
        defer { working = nil }
        let available = weekPlans[date >= nextMonday ? nextMonday : monday].map { WeekPlanPrefs.available($0.prefs)[ISODay.weekdayIndex(date)] } ?? -1
        do {
            if sport == "gym", let refusal = WeekPlanGenerator.refusal(sport, there: try await sessions(sport, on: date)) { throw APIError.message(refusal) }
            try await WeekPlanGenerator.add(model, sport: sport, date: date, available: available)
            error = nil
            withMotion(.snappy) { adding = nil; addSport = nil }
            await reload()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// An open day gets its workout: a short one the same day, or one on another
    /// day (the plan's settings then follow it there). The week is read again
    /// first: the offer may be old, and a workout whose answer got lost must not
    /// be added twice. A failure leaves the plan and the open day as they were.
    private func fill(_ day: WeekProposalResponse.OpenDay, on date: String, minutes: Int, environment: String?) async {
        guard working == nil, !model.demo else { return }
        working = Self.openKey(day)
        defer { working = nil }
        let week = date >= nextMonday ? nextMonday : monday, moving = date != day.date
        let account = model.scope
        do {
            let prefs = try await model.api.weekPlan(start: week).prefs
            let planned = try await sessions(day.sport, on: date)
            let weekday = ISODay.weekdayIndex(date), chosen = WeekPlanPrefs.days(prefs)[weekday]
            let used = (model.calendar[date]?.activities ?? []).filter { ["done", "planned"].contains($0.status) }.reduce(0) { $0 + ($1.minutes ?? 0) }
            let there = moving && !planned.isEmpty && !chosen.contains(day.sport)
            if !there {
                guard moving ? WeekOpenDays.fits(day.sport, minutes: minutes, chosen: chosen, available: WeekPlanPrefs.available(prefs)[weekday], used: used)
                    : !WeekOpenDays.shown([day], on: date, today: today, chosen: chosen, sessions: planned.map(\.sport)).isEmpty else {
                    throw APIError.message(L10n.tr("Týden se mezitím změnil. Vygeneruj ho znovu v Nastavení plánu."))
                }
                try await WeekPlanGenerator.add(model, sport: day.sport, date: date, available: minutes, environment: environment)
            }
            let before = Set(planned.map(\.id))
            if moving {
                do {
                    try await saveDays(week, prefs) { WeekOpenDays.moved($0, sport: day.sport, from: ISODay.weekdayIndex(day.date), to: weekday) }
                } catch {
                    // The plan would still ask for the old day: the new workout goes again. If not
                    // even that gets through, the next tap finds it there and only moves the day.
                    if !there { try? await remove(day.sport, on: date, except: before) }
                    throw error
                }
            }
            guard model.stillSignedIn(account) else { return }
            openDays.removeAll { $0.id == day.id }
            WeekOpenDays.save(openDays)
            error = nil
            await reload()
            guard !there else { return }
            show(PlanToast(title: moving ? L10n.f("Přesunuto na %@", Fmt.weekdayName(date)) : L10n.tr("Trénink přidán"), note: nil, cancelled: false, undo: {
                do {
                    try await remove(day.sport, on: date, except: before)
                    if moving {
                        // A week that followed the usual one follows it again.
                        if WeekPlanPrefs.source(prefs) == "week" { try await saveDays(week, prefs) { $0 } } else { _ = try await model.api.resetWeekPlan(start: week) }
                    }
                    guard model.stillSignedIn(account) else { return }
                    openDays.append(day)
                    WeekOpenDays.save(openDays)
                } catch {
                    self.error = error.localizedDescription
                }
                await reload()
            }))
        } catch {
            self.error = error.localizedDescription
            await reload()
        }
    }

    /// The day's done and planned workouts of the plan's sport, read from the server now.
    private func sessions(_ sport: String, on date: String) async throws -> [CalendarActivity] {
        let account = model.scope
        let days = try await model.api.trainingCalendar(start: date, end: date).days
        guard model.stillSignedIn(account) else { throw CancellationError() }
        for d in days { model.calendar[d.date] = d }
        return (days.first { $0.date == date }?.activities ?? []).filter {
            $0.sport == WeekOpenDays.calendarSport(sport) && ["done", "planned"].contains($0.status)
        }
    }

    /// Takes back the workout of the sport added to the day (the ones in `except` were there before).
    private func remove(_ sport: String, on date: String, except before: Set<String>) async throws {
        guard let made = try await sessions(sport, on: date).first(where: { $0.status == "planned" && !before.contains($0.id) }) else {
            throw APIError.message(L10n.tr("Trénink se nepodařilo vrátit. Smaž ho v plánu."))
        }
        if let eventId = made.eventId { try await model.api.deletePlanned(eventId: eventId) } else if sport == "gym" { try await model.api.cancelGym(date: date) }
    }

    /// The week's sports per day, the time and everything else as they were.
    private func saveDays(_ week: String, _ prefs: JSONValue?, _ change: ([[String]]) -> [[String]]) async throws {
        let edited = WeekPlanPrefs.edited(prefs, minutes: WeekPlanPrefs.minutes(prefs), days: change(WeekPlanPrefs.days(prefs)),
                                          weeklyActivities: WeekPlanPrefs.weeklyActivities(prefs))
        try await model.api.saveWeekPlan(start: week, prefs: edited)
    }

    private func runGenerate(reloadFirst: Bool = false) async {
        guard !model.demo else { return }
        withMotion(.snappy) { generating = true; generateFailed = false; opened = nil; adding = nil; affects = nil }
        // The saved settings and the calendar Generate replaces from.
        if reloadFirst { await reload() }
        let result = await WeekPlanGenerator.replan(model, weeks: [monday, nextMonday], today: today, from: generateFrom, days: generateDays, calendar: model.calendar)
        await reload()
        withMotion(.snappy) {
            generating = false
            generateFailed = !result.ok
            affects = result.ok ? result.affects : nil
            openWeeks = [monday, nextMonday]
            openDays = WeekOpenDays.load()
        }
    }

    /// Recalculate: every planned workout from tomorrow to next Sunday again; the
    /// sports set per day stay (they are the plan's settings), the finished ones too.
    private func recalculate() async {
        generateDays = nil
        generateFrom = ISODay.shift(today, 1)
        await runGenerate()
    }

    // MARK: Recalculate

    /// The coach's card after Generate when the days planned again touch the rest:
    /// the reason, the advice in green, Recalculate and Keep as is.
    private func recalculateCard(_ affects: WeekProposalResponse.ReplanAffects) -> some View {
        let from = ISODay.shift(today, 1), to = ISODay.shift(nextMonday, 6)
        return VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                TwoLights(size: 18, live: false).accessibilityHidden(true)
                Text("Kouč").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            }
            (Text(verbatim: WeekPlanText.affects(affects) + " ")
             + Text(verbatim: WeekPlanText.recalculateAdvice(from: from, to: to)).font(Typo.sentenceItalic(21)).foregroundColor(Palette.green))
                .font(Typo.coach(21)).foregroundStyle(Palette.ink).lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 10) {
                Button { confirmRecalculate = true } label: {
                    Text(verbatim: L10n.tr("Přepočítat")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(minHeight: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("week-plan.recalculate")
                Button { withMotion(.snappy) { self.affects = nil } } label: {
                    Text(verbatim: L10n.tr("Nechat, jak je")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(minHeight: 44)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .disabled(model.offline || model.demo)
            .confirmationDialog(L10n.tr("Přepočítat plán?"), isPresented: $confirmRecalculate, titleVisibility: .visible) {
                Button(L10n.tr("Přepočítat"), role: .destructive) { Task { await recalculate() } }
                Button(L10n.tr("Zrušit"), role: .cancel) {}
            } message: {
                Text(verbatim: WeekPlanText.recalculateWarning(from: from, to: to))
            }
        }
        .padding(16)
        .cardSurface(cornerRadius: 22)
        .transition(.opacity)
    }

    // MARK: Toast

    /// One toast at a time: a new one settles the one before (its remove goes through).
    private func show(_ next: PlanToast) {
        if let toast { settle(toast, undo: false) }
        withMotion(.snappy) { toast = next }
        Task {
            try? await Task.sleep(for: PlanToast.shownFor)
            if toast?.id == next.id { settle(next, undo: false) }
        }
    }

    private func settle(_ t: PlanToast, undo: Bool) {
        if toast?.id == t.id { withMotion(.snappy) { toast = nil } }
        if let action = t.settle(undo: undo) { Task { await action() } }
    }

    /// This week's Monday (the plan's weeks start on Monday).
    static func monday(_ date: Date = Date()) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.firstWeekday = 2
        let start = calendar.dateInterval(of: .weekOfYear, for: date)?.start ?? date
        return AppModel.localDate(start)
    }
}

// MARK: - Rows

/// One workout of the week. Done: the Training row (sport, result under the
/// name, time, % of plan, chevron). Planned: the pale sport, its time of day,
/// its length and a chevron that opens it in place.
/// "Football match", "your own", 1 h 30 min: a practice or match the athlete set
/// in Plan settings. The plan works around it; it changes there, not here.
struct OtherSportRow: View {
    let event: OtherSportEvent

    var body: some View {
        HStack(spacing: 12) {
            SportDisc(sport: "other", type: event.type, state: .ahead, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: OtherSports.title(event)).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(2)
                Text(verbatim: L10n.tr("Tvůj vlastní, změníš v Nastavení plánu")).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(2)
            }
            Spacer(minLength: 8)
            Text(verbatim: planDuration(event.minutes)).font(Typo.number(20)).foregroundStyle(Palette.ink)
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .frame(minHeight: 60)
        .cardSurface(cornerRadius: 18)
        .accessibilityElement(children: .combine)
    }
}

/// A chosen day without a workout: the reason, and a day or a length that works;
/// with neither, Plan settings.
struct WeekOpenDayRow: View {
    let day: WeekProposalResponse.OpenDay
    let building: Bool
    let shorter: (WeekProposalResponse.OpenDay.Shorter) -> Void
    let move: (WeekProposalResponse.OpenDay.Move) -> Void
    let change: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                SportDisc(sport: day.sport == "gym" ? "strength" : day.sport, state: .ahead, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: L10n.f("%@: zatím bez tréninku", WeekPlanSport.name(day.sport))).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Text(verbatim: day.reason).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
            if building {
                CoachThinking(text: L10n.tr("Kouč sestavuje trénink…"))
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { choices }
                    VStack(alignment: .leading, spacing: 8) { choices }
                }
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 18)
    }

    @ViewBuilder private var choices: some View {
        if let target = day.move {
            pill(L10n.f("Přesunout na %@", Fmt.weekdayName(target.date))) { move(target) }
        }
        if let short = day.shorter {
            pill(L10n.f("Zkrátit na %@", planDuration(short.minutes))) { shorter(short) }
        }
        // An illness, a pause or a sport off is not changed in the plan's settings.
        if day.move == nil && day.shorter == nil && !["status", "off", "paused"].contains(day.kind) {
            pill(L10n.tr("Nastavení plánu"), action: change)
        }
    }

    private func pill(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                .padding(.horizontal, 14).frame(minHeight: 44)
                .background(Palette.track, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct WeekPlanRow: View {
    let activity: CalendarActivity
    /// nil for a row that opens its detail; else whether it is open in place.
    let open: Bool?
    /// The forecast's day for a planned ride or run, where there is one.
    var weather: TodaySnapshot.Weather.Day? = nil

    var body: some View {
        HStack(spacing: 12) {
            // The concept's sport disc (as the week strip): pale while ahead, never a dashed ring.
            SportDisc(sport: activity.sport, type: activity.type, state: SportDisc.State(status: activity.status), size: 40)
            VStack(alignment: .leading, spacing: 2) {
                // Three lines: "Push: chest, shoulders, triceps" next to the duration was cut after two (620).
                Text(verbatim: activity.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(3)
                if let line {
                    HStack(spacing: 6) {
                        // Two lines: "60.5 km, 1,688 kcal" of a long ride was cut after "1,688 k" on one.
                        Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(2)
                        // Concept Weather: the day's icon and high next to an outdoor ride or run.
                        if let weather, activity.environment == "outdoor", weather.max != nil {
                            HStack(spacing: 3) {
                                Image(systemName: WeatherText.symbol(weather.code)).symbolRenderingMode(.multicolor)
                                    .scaledFont(12, cap: .denseCap)
                                Text(verbatim: WeatherText.degrees(weather.max)).font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(Text(verbatim: [WeatherText.description(weather.code), L10n.f("nejvýš %@", WeatherText.degrees(weather.max))].compactMap { $0 }.joined(separator: ", ")))
                        }
                    }
                }
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                if let m = activity.minutes, m > 0 {
                    Text(verbatim: planDuration(Int(m.rounded()))).font(Typo.number(20)).foregroundStyle(Palette.ink)
                }
                if activity.status == "done", let percent = activity.compliance {
                    Text(verbatim: L10n.f("%@ %% plánu", String(percent)))
                        .font(Typo.caption.weight(.semibold)).foregroundStyle(ComplianceScale.color(percent))
                } else if activity.status == "missed" {
                    Text(verbatim: L10n.tr(PlanState.missed.title)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
            Image(systemName: open == nil ? "chevron.right" : "chevron.down")
                .scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
                .rotationEffect(.degrees(open == true ? 180 : 0))
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .frame(minHeight: 60)
        .cardSurface(cornerRadius: 18)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityValue(Text(verbatim: accessibilityState))
    }

    /// "Planned, collapsed" for VoiceOver; a done row says its % of plan already.
    private var accessibilityState: String {
        guard activity.status == "planned" else { return "" }
        let state = L10n.tr("Naplánováno")
        guard let open else { return state }
        return state + ", " + L10n.tr(open ? "Rozbaleno" : "Sbaleno")
    }

    /// Under the name: the result of a done one ("8.2 km, 520 kcal"), the time of a planned one.
    private var line: String? {
        if activity.status == "done" {
            let parts = [activity.km.flatMap { $0 > 0 ? Units.distanceText($0) : nil }, activity.kcal.flatMap { $0 > 0 ? Fmt.int($0) + " kcal" : nil }]
            let text = parts.compactMap { $0 }.joined(separator: ", ")
            return text.isEmpty ? nil : text
        }
        // A planned ride or run says where (concept Weather): "7:00, Outdoors".
        let place = activity.status == "planned" ? activity.environment.map { L10n.tr($0 == "indoor" ? "Uvnitř" : "Venku") } : nil
        let parts = [activity.time.map { ClockText.format($0) }, place].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: ", ")
    }
}

/// A planned workout opened in place: Workout details, the day tiles, the
/// length and Remove from the plan (concept 019, D-PLAN-7).
struct WeekPlanEditor: View {
    let activity: CalendarActivity
    let days: [String]
    let today: String
    let busy: Bool
    let move: (String) -> Void
    let resize: (Int) -> Void
    let remove: () -> Void
    @State private var length: Double = 60
    @State private var dragging = false
    /// VoiceOver's swipes change the value without a drag: saved after a pause.
    @State private var pending: Task<Void, Never>?

    private var sport: String { activity.sport == "strength" ? "gym" : activity.sport }
    private var range: ClosedRange<Double> {
        let current = activity.minutes ?? 60
        return Double(WeekPlanSport.minMinutes(sport))...max(Double(WeekPlanSport.maxMinutes(sport)), current)
    }
    /// The workout's length on the slider; one shorter than the slider starts at its beginning
    /// and opening it changes nothing.
    private var current: Double { min(max(activity.minutes ?? 60, range.lowerBound), range.upperBound) }
    /// The length changes for a ride, run or swim with its event, and for a gym plan.
    private var resizable: Bool { activity.eventId != nil || sport == "gym" }

    var body: some View {
        VStack(spacing: 8) {
            if let route = CalendarDayList.route(activity) {
                RouteButton(route: route) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: L10n.tr("Detail tréninku")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text(verbatim: L10n.tr(sport == "gym" ? "Cviky, série a váhy" : "Kroky, cíle a poznámky")).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
                    }
                    .padding(.horizontal, 14).frame(minHeight: 58)
                    .cardSurface(cornerRadius: 18)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            VStack(alignment: .leading, spacing: 10) {
                SectionLabel(text: "Den")
                WeekDayTiles(days: days, today: today, selected: activity.date) { move($0) }
                Text(verbatim: L10n.tr("Klepni na jiný den a trénink se přesune.")).font(Typo.caption).foregroundStyle(Palette.muted)
                if resizable {
                    HStack(alignment: .firstTextBaseline) {
                        SectionLabel(text: "Délka")
                        Spacer()
                        Text(verbatim: planDuration(Int(length))).font(Typo.number(20)).foregroundStyle(Palette.ink)
                            .contentTransition(.numericText()).animation(.snappy, value: Int(length))
                    }
                    .padding(.top, 6)
                    Slider(value: $length, in: range, step: 5, onEditingChanged: { editing in
                        dragging = editing
                        if !editing { commitLength() }
                    })
                    .tint(Palette.ink)
                    .accessibilityLabel(Text(verbatim: L10n.tr("Délka")))
                    .accessibilityValue(Text(verbatim: planDuration(Int(length))))
                    HStack {
                        Text(verbatim: planDuration(Int(range.lowerBound)))
                        Spacer()
                        Text(verbatim: planDuration(Int(range.upperBound)))
                    }
                    .font(Typo.caption).foregroundStyle(Palette.faint)
                    .accessibilityHidden(true)
                }
                if busy { CoachThinking(text: L10n.tr("Kouč upravuje trénink…")) }
            }
            .padding(14)
            .cardSurface(cornerRadius: 20)
            .disabled(busy)
            Button(action: remove) {
                Text(verbatim: L10n.tr("Odebrat z plánu")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 16).frame(minHeight: 44)
                    .background(Palette.track, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(busy)
        }
        .onAppear { length = current }
        // Refused, or the nearest length there is: the slider shows what the plan has.
        .onChange(of: busy) { if !busy { length = current } }
        .onChange(of: length) {
            guard !dragging else { return }
            pending?.cancel()
            pending = Task {
                try? await Task.sleep(for: .milliseconds(900))
                if !Task.isCancelled { commitLength() }
            }
        }
    }

    private func commitLength() {
        pending?.cancel()
        if Int(length) != Int(current.rounded()) { resize(Int(length)) }
    }
}

/// The week's seven days to pick one; days before today are greyed and not
/// tappable. 44 pt tall (D-PLAN-7).
struct WeekDayTiles: View {
    let days: [String]
    let today: String
    let selected: String?
    let pick: (String) -> Void

    var body: some View {
        HStack(spacing: 4) {
            ForEach(days, id: \.self) { date in
                let on = date == selected, past = date < today
                Button { pick(date) } label: {
                    VStack(spacing: 1) {
                        Text(verbatim: Fmt.weekdayShort(date)).scaledFont(11, weight: .medium, cap: .denseCap)
                        Text(verbatim: ISODay.day(date)).font(Typo.number(17))
                    }
                    .foregroundStyle(on ? Palette.onButton : Palette.ink)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(on ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .opacity(past ? 0.4 : 1)
                }
                .buttonStyle(.plain)
                .disabled(past || on)
                .accessibilityLabel(Text(verbatim: Fmt.capitalized(Fmt.weekdayName(date)) + " " + Fmt.dayMonth(date)))
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityHint(past ? Text(verbatim: L10n.tr("Minulý den, nejde změnit")) : Text(verbatim: ""))
            }
        }
    }
}

/// A sport to pick: its tinted disc and name (Add workout, Plan settings).
struct SportTile: View {
    let sport: String
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 5) {
                WeekPlanSport.disc(sport, size: 32)
                Text(verbatim: WeekPlanSport.name(sport)).scaledFont(11, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(selected ? Palette.ink : .clear, lineWidth: 2) }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// The plan's four sports: names, discs and the lengths the server takes.
enum WeekPlanSport {
    static func name(_ sport: String) -> String {
        L10n.tr(["ride": "Kolo", "run": "Běh", "swim": "Plavání", "gym": "Posilovna", "strength": "Posilovna"][sport] ?? sport)
    }

    /// The sport's disc as in Training's strip: the colour tinted, the glyph in the colour.
    static func disc(_ sport: String, size: CGFloat) -> some View {
        let color = Palette.Sport.color(sport == "gym" ? "strength" : sport)
        return Image(systemName: SportIcon.symbol(sport == "gym" ? "strength" : sport))
            .font(.system(size: size * 0.45, weight: .medium))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background(color.opacity(0.14), in: Circle())
    }

    /// The server's shortest (src/week-ai.js MIN_MINUTES).
    static func minMinutes(_ sport: String) -> Int { ["ride": 30, "run": 20, "swim": 15, "gym": 30][sport] ?? 20 }

    /// The slider's end: long rides and runs fit, a swim and the gym stay short.
    static func maxMinutes(_ sport: String) -> Int { ["ride": 480, "run": 360, "swim": 120, "gym": 120][sport] ?? 180 }

    /// A new workout's length when the day's time is not set.
    static func usualMinutes(_ sport: String) -> Int { ["ride": 60, "run": 45, "swim": 45, "gym": 45][sport] ?? 45 }
}
