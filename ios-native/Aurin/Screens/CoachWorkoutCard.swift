import SwiftUI

// Every workout the coach builds comes as Training's workout card (Petr
// 2026-12-23), with one line above it that says what holds: a proposal and what
// it replaces, the confirmed workout with Undo, or the day left as it was.

/// What a workout card says.
struct CoachCardContent: Equatable {
    /// "ride", "run", "swim" or "strength".
    let sport: String
    /// "Gym, 17:30 – 18:16".
    let label: String
    let title: String
    let cells: [WorkoutNumberRow.Cell]
    var strain: CoachStrain? = nil
}

/// What a tap on the card opens: a sheet of its own or a screen in the chat.
enum CoachCardTarget {
    case action(() -> Void)
    case route(AppRoute)
}

/// A workout as Training's card: the sport and time, the serif name, three
/// numbers and where it takes today's strain.
struct CoachWorkoutCard<Extra: View, Buttons: View>: View {
    let content: CoachCardContent
    var target: CoachCardTarget? = nil
    @ViewBuilder var extra: Extra
    @ViewBuilder var buttons: Buttons

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 22, style: .continuous) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            switch target {
            case .action(let open):
                Button(action: open) { info(opens: true) }.buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Otevře celý trénink"))
                    .accessibilityIdentifier("coach.gym-card")
            case .route(let route):
                NavigationLink(value: route) { info(opens: true) }.buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Otevře celý trénink"))
            case nil:
                info(opens: false)
            }
            extra
            if let strain = content.strain { strainRow(strain) }
            buttons
        }
        .padding(.horizontal, 15).padding(.top, 14).padding(.bottom, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            shape.fill(LinearGradient(stops: [.init(color: CoachLook.wash, location: 0), .init(color: CoachLook.paper, location: 0.9)],
                                      startPoint: .topLeading, endPoint: .bottomTrailing))
                .shadow(color: Color(light: 0x241D10, dark: 0x000000, alpha: 0.05, darkAlpha: 0.2), radius: 9, y: 6)
        }
        .overlay(shape.strokeBorder(CoachLook.cardEdge, lineWidth: 1).allowsHitTesting(false))
    }

    private func info(opens: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Image(systemName: SportIcon.symbol(content.sport))
                            .scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(CoachLook.sport)
                            .frame(width: 32, height: 32).background(CoachLook.paper, in: Circle())
                            .accessibilityHidden(true)
                        Text(verbatim: content.label.uppercased(with: Fmt.locale))
                            .font(Typo.caption.weight(.bold)).tracking(1).foregroundStyle(CoachLook.ink)
                    }
                    Text(verbatim: content.title).font(Typo.heading(33, relativeTo: .title)).foregroundStyle(CoachLook.ink)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                if opens {
                    Image(systemName: "chevron.right").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(CoachLook.sport)
                        .frame(width: 36, height: 36).background(CoachLook.paper, in: Circle())
                        .accessibilityHidden(true)
                }
            }
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(content.cells.enumerated()), id: \.offset) { i, cell in
                    if i > 0 { Rectangle().fill(CoachLook.line).frame(width: 1, height: 48) }
                    VStack(spacing: 3) {
                        Text(verbatim: cell.label).font(Typo.caption.weight(.medium)).foregroundStyle(CoachLook.cardMuted)
                        HStack(alignment: .firstTextBaseline, spacing: 3) {
                            Text(verbatim: cell.value).font(Typo.number(cell.unit == nil ? 29 : 24))
                            if let unit = cell.unit { Text(verbatim: unit).font(Typo.caption.weight(.medium)) }
                        }
                        .foregroundStyle(CoachLook.ink)
                        .frame(minHeight: 36)
                    }
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .contentShape(Rectangle())
    }

    /// "Strain 8.4 → 11.1, In range", "Target 10.3–13.3" and how it is counted.
    private func strainRow(_ strain: CoachStrain) -> some View {
        NavigationLink(value: AppRoute.strain) {
            HStack(spacing: 8) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { strainText(strain); Spacer(minLength: 0); targetText(strain) }
                    VStack(alignment: .leading, spacing: 2) { strainText(strain); targetText(strain) }
                }
                Spacer(minLength: 0)
                Image(systemName: "info.circle").scaledFont(17, cap: .denseCap).foregroundStyle(CoachLook.info)
                    .accessibilityHidden(true)
            }
            .font(Typo.small).foregroundStyle(CoachLook.ink)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.top, 6)
    }

    private func strainText(_ s: CoachStrain) -> some View {
        (Text(verbatim: L10n.pick("Námaha", "Strain") + " " + Fmt.decimal(s.now, digits: 1) + " → ")
            + Text(verbatim: Fmt.decimal(s.after, digits: 1) + ", " + s.place).bold())
    }

    private func targetText(_ s: CoachStrain) -> some View {
        Text(verbatim: L10n.pick("Cíl", "Target") + " " + Fmt.decimal(s.low, digits: 1) + "–" + Fmt.decimal(s.high, digits: 1))
    }
}

/// Where a workout takes today's strain and the day's target.
struct CoachStrain: Equatable {
    let now: Double
    let after: Double
    let low: Double
    let high: Double

    var place: String {
        after < low ? L10n.pick("Pod cílem", "Below") : after > high ? L10n.pick("Nad cílem", "Above") : L10n.pick("V rozmezí", "In range")
    }

    /// Only for a workout today with the day's strain and target known.
    @MainActor static func of(_ workout: Double?, date: String, today: TodaySnapshot?) -> CoachStrain? {
        guard let workout, let today, today.date == date, let now = today.strain.score, let target = today.strain.target else { return nil }
        return CoachStrain(now: now, after: NextSession.dayStrain(now, adding: workout), low: target.low, high: target.high)
    }
}

/// What a workout card's numbers say, from a proposal or from Training.
@MainActor enum CoachWorkoutFacts {
    static func planned(_ minutes: Int?) -> [WorkoutNumberRow.Cell] {
        guard let minutes, minutes > 0 else { return [] }
        let clock = GymCoach.clock(minutes)
        return [.init(label: L10n.pick("Plán", "Planned"), value: clock.value, unit: clock.unit)]
    }

    /// A ride, run or swim: the length, then the distance and pace in the pool,
    /// or the load and how hard its hardest part is.
    static func cells(_ workout: LibraryWorkout, sport: String, minutes: Int?, openWater: Bool) -> [WorkoutNumberRow.Cell] {
        var cells = planned(workout.duration_minutes.map { Int($0.rounded()) } ?? minutes)
        let segments = WorkoutProfile.segments(workout.steps ?? [])
        if sport == "swim" {
            if let meters = workout.distance_meters, meters > 0 {
                cells.append(.init(label: L10n.tr("Vzdálenost"), value: (openWater ? "≈ " : "") + Fmt.int(meters), unit: "m"))
            }
            if !openWater, let top = segments.filter({ $0.step.rest != true }).max(by: { $0.percent < $1.percent })?.step,
               let slow = top.paceSlow, let fast = top.paceFast {
                cells.append(.init(label: L10n.pick("Tempo", "Pace"), value: ZonesSettingsView.pace((slow + fast) / 2), unit: "/100 m"))
            }
            return cells
        }
        if let load = workout.target_load, load > 0 {
            cells.append(.init(label: L10n.pick("Zátěž", "Load"), value: String(Int(load.rounded())), unit: "TSS"))
        }
        if sport == "ride", let top = segments.max(by: { $0.percent < $1.percent })?.step, let high = top.percentHigh ?? top.percentLow {
            let low = top.percentLow ?? high
            cells.append(.init(label: L10n.pick("Intenzita", "Intensity"), value: low == high ? "\(Int(high))" : "\(Int(low))–\(Int(high))", unit: "% FTP"))
        }
        return cells
    }

    /// "Gym, 17:30 – 18:16" today, "Mon, 17:30 – 18:09" another day; without a time the sport alone.
    static func label(sport: String, date: String, today: String, time: String?, minutes: Int?) -> String {
        let name = L10n.tr(PlanAroundBlock.names[sport] ?? "Trénink")
        let start = time.flatMap(minute)
        let hours = start.map { from in
            ClockText.format(minutes: from) + (minutes.map { $0 > 0 ? " – " + ClockText.format(minutes: from + $0) : "" } ?? "")
        }
        if date == today { return [name, hours].compactMap { $0 }.joined(separator: ", ") }
        return Fmt.weekdayBrief(date) + ", " + (hours ?? name)
    }

    /// "17:30" as minutes after midnight; midnight is a plan without an hour.
    static func minute(_ clock: String) -> Int? {
        let parts = clock.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2, parts[0] * 60 + parts[1] > 0 else { return nil }
        return parts[0] * 60 + parts[1]
    }

    /// "Full body, 1 h 8 min".
    static func name(_ title: String, _ minutes: Int?) -> String {
        [title, minutes.flatMap { $0 > 0 ? Fmt.duration($0) : nil }].compactMap { $0 }.joined(separator: ", ")
    }

    /// The gym still planned for the day, which a new one takes the place of.
    static func gym(on date: String, in training: TrainingSnapshot?) -> WeekSession? {
        (training?.sessions ?? []).first { $0.date == date && $0.status == "planned" && ($0.kind == "gym" || $0.sport == "strength") }
    }
}

/// The one line above a workout card.
@MainActor enum CoachProposalLine {
    enum State: String { case open, confirmed, rejected, undone, expired }

    /// `replaces`: the day's workout the proposal takes the place of; "" when the
    /// day was known to be empty, nil when it isn't known.
    static func text(_ state: State, name: String, replaces: String?, date: String, today: String, time: String?) -> String {
        let evening = (time.flatMap(CoachWorkoutFacts.minute) ?? 0) >= 17 * 60
        let old = replaces?.nilIfBlank
        switch state {
        case .open:
            if let old { return String(format: L10n.pick("Návrh, nahradí %@", "Proposal, replaces %@"), old) }
            if date != today { return String(format: L10n.pick("Návrh na %@", "Proposal for %@"), Fmt.weekdayDayMonth(date)) }
            return evening ? L10n.pick("Návrh na dnešní večer", "Proposal for tonight") : L10n.pick("Návrh na dnešek", "Proposal for today")
        case .confirmed:
            if date != today { return String(format: L10n.pick("Přidáno na %@", "Added to %@"), Fmt.weekdayDayMonth(date)) }
            if replaces == "" { return evening ? L10n.pick("Přidáno na dnešní večer", "Added to tonight") : L10n.pick("Přidáno na dnešek", "Added to today") }
            return String(format: evening ? L10n.pick("Dnes večer je teď %@", "Tonight is now %@") : L10n.pick("Dnes je teď %@", "Today is now %@"), name)
        case .rejected:
            if date != today { return String(format: L10n.pick("%@ zůstává, jak je", "%@ stays as it was"), Fmt.weekdayTitle(date)) }
            if let old { return String(format: evening ? L10n.pick("Dnes večer zůstává %@", "Tonight stays %@") : L10n.pick("Dnes zůstává %@", "Today stays %@"), old) }
            return evening ? L10n.pick("Na dnešní večer se nic nepřidalo", "Nothing added tonight") : L10n.pick("Na dnešek se nic nepřidalo", "Nothing added today")
        case .undone: return L10n.tr("Vráceno")
        case .expired: return L10n.tr("Návrh už neplatí.")
        }
    }
}

/// The line itself: a tick when it is done, and one button at its end.
struct CoachStateLine: View {
    let text: String
    var done = false
    var button: (title: String, action: () -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: 8) {
            if done {
                Image(systemName: "checkmark").scaledFont(14, weight: .bold, cap: .denseCap).foregroundStyle(CoachLook.green)
                    .accessibilityHidden(true)
            }
            Text(verbatim: text).font(Typo.body.weight(.medium)).foregroundStyle(done ? CoachLook.ink : CoachLook.muted)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let button {
                Button(action: button.action) {
                    Text(verbatim: button.title).font(Typo.body.weight(.semibold)).foregroundStyle(CoachLook.ink)
                        .padding(.horizontal, 8).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .fixedSize()
            }
        }
        .frame(minHeight: 44)
        .padding(.horizontal, 4).padding(.vertical, typeSize.isAccessibilitySize ? 8 : 0)
    }
}

/// A workout the coach proposes: the line, the card with Confirm and Not now,
/// and the quick changes under it.
struct CoachWorkoutProposal: View {
    @Environment(AppModel.self) private var model: AppModel?
    let action: CoachAction
    let preview: CoachAction.Preview
    /// The preview before the last quick change: a changed weight shows "old → new".
    var before: CoachAction.Preview? = nil
    let state: CoachProposalLine.State
    /// What the day held before Confirm (CoachProposalLine.text).
    var replaced: String? = nil
    /// The coach proposed something newer for the same day.
    var superseded = false
    var failure: String? = nil
    var canUndo = false
    var adjusting: String? = nil
    var busy = false
    var decide: (Bool) -> Void
    var undo: () -> Void = {}
    var reopen: () -> Void = {}
    var adjust: (String, String?) -> Void = { _, _ in }
    var start: ((String) -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var pickingDay = false
    @State private var open = false

    private var today: String { model?.demo == true ? model?.today?.date ?? AppModel.localDate(Date()) : AppModel.localDate(Date()) }
    private var date: String { action.date ?? today }
    private var sport: String { action.sport == "gym" ? "strength" : action.sport ?? "ride" }
    private var isGym: Bool { preview.workout == nil }
    private var minutes: Int? { action.minutes.map { Int($0) } }

    private var proposal: GymProposal {
        GymProposal(draftId: nil, planName: preview.plan?.planName ?? "", rationale: preview.plan?.rationale, rows: preview.plan?.rows ?? [], muscles: [:])
    }

    private var title: String {
        (isGym ? preview.plan?.planName : preview.workout?.name)?.nilIfBlank ?? action.workoutName?.nilIfBlank ?? L10n.tr("Trénink")
    }

    /// The gym planned for that day now: before Confirm what goes, after it the workout itself.
    private var gym: WeekSession? { isGym ? CoachWorkoutFacts.gym(on: date, in: model?.training) : nil }

    private var line: String {
        let name = CoachWorkoutFacts.name(title, minutes)
        let now = isGym && model?.training != nil ? gym.map { CoachWorkoutFacts.name($0.title, $0.minutes) } ?? "" : nil
        return CoachProposalLine.text(state, name: name, replaces: state == .confirmed ? replaced : now, date: date, today: today, time: gym?.time)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if superseded {
                CoachStateLine(text: L10n.pick("Novější odpověď je níž", "See the newer answer below"))
            } else {
                CoachStateLine(text: line, done: state == .confirmed, button: lineButton)
                    .disabled(busy)
                if state == .open || state == .confirmed { card }
                if state == .open {
                    if let change = action.quickChange {
                        CoachStateLine(text: change, done: true, button: (L10n.tr("Vrátit"), { adjust("undo", nil) }))
                            .disabled(adjusting != nil || busy)
                    }
                    if let quick = action.quick { choices(quick) }
                    if adjusting != nil { CoachThinkingRow(text: L10n.tr("Kouč upravuje trénink…")) }
                }
                if let failure {
                    Text(failure).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 4).padding(.top, 6)
                }
            }
        }
        .sheet(isPresented: $open) {
            NavigationStack {
                GymSessionView(date: date, proposal: proposal.day, minutes: minutes,
                               confirm: state == .open && action.draftId != nil ? { decide(true) } : nil)
            }
        }
    }

    private var lineButton: (title: String, action: () -> Void)? {
        if state == .confirmed, canUndo { return (L10n.tr("Vrátit"), undo) }
        if state == .rejected, action.draftId != nil { return (L10n.pick("Ukázat návrh", "Show proposal"), reopen) }
        return nil
    }

    private var content: CoachCardContent {
        .init(sport: sport,
              label: CoachWorkoutFacts.label(sport: sport, date: date, today: today, time: gym?.time, minutes: minutes),
              title: title,
              cells: preview.workout.map { CoachWorkoutFacts.cells($0, sport: sport, minutes: minutes, openWater: action.openWater == true) }
                  ?? CoachGymCard.cells(proposal, minutes: minutes),
              strain: counted ? nil : CoachStrain.of(preview.strain, date: date, today: model?.today))
    }

    /// Confirmed and no longer planned: the day's strain already has it.
    private var counted: Bool { state == .confirmed && planned == nil && gym == nil }

    /// The confirmed ride, run or swim in the week.
    private var planned: WeekSession? {
        (model?.training?.sessions ?? []).first { $0.date == date && $0.sport == sport && $0.status == "planned" && $0.title == title }
    }

    private var target: CoachCardTarget? {
        if isGym { return .action { open = true } }
        // A confirmed ride, run or swim is in the week: the same detail as in Training.
        guard state == .confirmed, let planned, let route = WeekSessionsList.destination(planned) else { return nil }
        return .route(route)
    }

    private var card: some View {
        CoachWorkoutCard(content: content, target: target) { AnyView(details) } buttons: { AnyView(buttons) }
    }

    @ViewBuilder private var details: some View {
        if let workout = preview.workout {
            if let steps = workout.steps, !WorkoutProfile.segments(steps).isEmpty {
                WorkoutProfile(blocks: steps, sport: sport, compact: true).padding(.top, 10)
            }
            if action.openWater == true {
                Text("Nikdy neplav sám, výrazná čepice a bójka.").font(Typo.small).foregroundStyle(Palette.amber).padding(.top, 8)
            }
        } else {
            ForEach(Array(CoachGymCard.changes(proposal, before: before?.plan).enumerated()), id: \.offset) { _, change in
                HStack {
                    Text(verbatim: change.name).foregroundStyle(CoachLook.ink)
                    Spacer(minLength: 8)
                    Text(verbatim: "\(LiftWeight.shown(change.old) ?? change.old) → \(LiftWeight.shown(change.new) ?? change.new) \(LiftWeight.unit())")
                        .foregroundStyle(CoachLook.green).fontWeight(.semibold).monospacedDigit()
                }
                .font(Typo.small)
                .padding(.top, 8)
            }
        }
    }

    @ViewBuilder private var buttons: some View {
        if state == .open, action.draftId != nil {
            let row = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 6))
            row {
                Button { decide(true) } label: { Text("Potvrdit") }.buttonStyle(CoachMainButton())
                Button { decide(false) } label: {
                    Text("Teď ne").font(Typo.body.weight(.semibold)).foregroundStyle(CoachLook.ink)
                        .padding(.horizontal, 16).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 8)
            .disabled(busy || adjusting != nil)
        } else if state == .confirmed, startable, let start {
            Button { start(date) } label: { Text("Začít trénink") }.buttonStyle(CoachMainButton()).padding(.top, 8)
        }
    }

    /// Start workout opens the day's plan: only while that is this workout.
    private var startable: Bool {
        guard isGym, date == today, gym != nil, let plan = model?.training?.todaySessions?.first(where: { $0.date == date && $0.sport == "strength" }) else { return false }
        return (plan.lines?.count ?? plan.exercises.count) == proposal.exercises.count
    }

    /// Shorter, Longer, Easier, Harder and Another day; what doesn't fit the day is grey.
    @ViewBuilder private func choices(_ quick: CoachAction.Quick) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 4) {
                choice("Kratší", quick.shorter) { adjust("shorter", nil) }
                choice("Delší", quick.longer) { adjust("longer", nil) }
                choice("Lehčí", quick.easier) { adjust("easier", nil) }
                choice("Těžší", quick.harder) { adjust("harder", nil) }
                choice("Jiný den", quick.day) { withMotion { pickingDay.toggle() } }
            }
            .padding(.horizontal, 12)
        }
        .scrollIndicators(.hidden)
        .padding(.horizontal, -20).padding(.top, 6)
        if pickingDay {
            ScrollView(.horizontal) {
                HStack(spacing: 5) {
                    ForEach(quick.days, id: \.self) { day in
                        Button {
                            pickingDay = false
                            adjust("day", day.date)
                        } label: {
                            VStack(spacing: 1) {
                                Text(verbatim: Fmt.weekdayShort(day.date)).font(Typo.caption.weight(.medium))
                                Text(verbatim: Fmt.dayMonth(day.date)).scaledFont(11, cap: .denseCap)
                            }
                            .foregroundStyle(day.fits ? CoachLook.ink : CoachLook.muted.opacity(0.55))
                            .padding(.horizontal, 8).frame(minWidth: 56, minHeight: 44)
                            .background(day.fits ? CoachLook.card : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(CoachLook.line, lineWidth: 1) }
                        }
                        .buttonStyle(.plain)
                        .disabled(!day.fits || adjusting != nil || busy)
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
    }

    private func choice(_ title: String, _ enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(L10n.tr(title)).font(.footnote.weight(.medium))
                .foregroundStyle(enabled ? CoachLook.green : CoachLook.muted.opacity(0.55))
                .padding(.horizontal, 9).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled || adjusting != nil || busy)
    }
}

/// "What is my next workout?": Training's next workout, with Start workout for today's gym.
struct CoachNextWorkout: View {
    @Environment(AppModel.self) private var model: AppModel?
    let session: TrainingSnapshot.Session
    let training: TrainingSnapshot
    var start: ((String) -> Void)? = nil

    private var isGym: Bool { session.sport == "strength" }

    private var match: WeekSession? {
        (training.sessions ?? []).first { w in
            if let id = session.eventId { return w.eventId == id }
            return isGym && w.kind == "gym" && w.date == session.date
        }
    }

    private var target: CoachCardTarget? {
        if let route = match.flatMap({ WeekSessionsList.destination($0) }) { return .route(route) }
        return isGym ? .route(.gym(session.date)) : nil
    }

    private var cells: [WorkoutNumberRow.Cell] {
        var cells = CoachWorkoutFacts.planned(session.minutes)
        if isGym, let lines = session.lines, !lines.isEmpty {
            cells.append(.init(label: L10n.tr("Cviky"), value: String(lines.count)))
            cells.append(.init(label: L10n.tr("Série"), value: String(lines.reduce(0) { $0 + $1.sets })))
        } else if let load = session.tss, load > 0 {
            cells.append(.init(label: L10n.pick("Zátěž", "Load"), value: String(Int(load.rounded())), unit: "TSS"))
        }
        return cells
    }

    var body: some View {
        CoachWorkoutCard(content: .init(sport: session.sport ?? "other",
                                        label: CoachWorkoutFacts.label(sport: session.sport ?? "other", date: session.date, today: training.date, time: session.time, minutes: session.minutes),
                                        title: session.title, cells: cells,
                                        strain: CoachStrain.of(session.strain, date: session.date, today: model?.today)),
                         target: target) { EmptyView() } buttons: {
            AnyView(startButton)
        }
        .accessibilityIdentifier("coach.nextWorkout")
    }

    @ViewBuilder private var startButton: some View {
        if isGym, session.date == training.date, let start {
            Button { start(session.date) } label: { Text("Začít trénink") }.buttonStyle(CoachMainButton()).padding(.top, 8)
        }
    }
}
