import Charts
import SwiftUI

// MARK: - The week's sessions

/// Training → Tento týden: every session of the week, tap for its detail.
struct WeekSessionsList: View {
    @Environment(AppModel.self) private var model
    let sessions: [WeekSession]
    let today: String
    /// The result of a move or a cancel with its undo, shown by the screen at the bottom.
    var toast: Binding<PlanToast?> = .constant(nil)
    @State private var changing: WeekSession?
    @State private var cancelling: WeekSession?
    @State private var moving: WeekSession?
    /// "Hned po sobě, nebo zvlášť" of a joined pair (BrickSheet).
    @State private var joining: WeekSession?
    /// Cancelled sessions leave the list at once; the server hears of it when the undo is gone.
    @State private var hidden: Set<String> = []
    @State private var error: String?

    /// A joined pair's second leg right under its first.
    private var shown: [WeekSession] { PlanLinks.joined(sessions.filter { !hidden.contains($0.id) }) }

    @ViewBuilder private func link(_ session: WeekSession) -> some View {
        let after = session.after.flatMap { a in sessions.first { $0.eventId == a }?.sport }
        if let route = Self.destination(session) {
            RouteButton(route: route) { SessionRow(session: session, today: today, afterSport: after) }.buttonStyle(.plain)
        } else {
            SessionRow(session: session, today: today, afterSport: after)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(shown.enumerated()), id: \.element.id) { index, session in
                HStack(spacing: 0) {
                    link(session)
                    let upcoming = PlanSessionActions.upcoming(session)
                    let missed = PlanSessionActions.missed(session)
                    let changeable = GymPlanActions.changeable(session) && !upcoming
                    let candidates = pairCandidates(session)
                    let joinable = PlanLinks.candidates(for: session, in: sessions)
                    let paired = PlanLinks.pair(of: session, in: sessions) != nil
                    if (upcoming || missed || changeable || !candidates.isEmpty || session.unpairTarget != nil) && !model.demo {
                        Menu {
                            if missed {
                                Button { moving = session } label: { Label("Přesunout", systemImage: "arrow.right") }
                            }
                            if upcoming {
                                Button { moving = session } label: { Label("Přesunout", systemImage: "arrow.right") }
                                if paired {
                                    Button { joining = session } label: { Label("Hned po sobě, nebo zvlášť", systemImage: "link") }
                                }
                                // Another session of the day this one can go right after (a brick).
                                ForEach(joinable) { other in
                                    Button { Task { await join(session, after: other) } } label: {
                                        Label(L10n.f("Hned po: %@", other.title), systemImage: "link")
                                    }
                                }
                                if let route = Self.destination(session) {
                                    Button { model.paths[model.tab, default: []].append(route) } label: { Label("Upravit", systemImage: "pencil") }
                                }
                            }
                            if changeable {
                                if session.status == "missed" {
                                    Button { moving = session } label: { Label("Přesunout", systemImage: "arrow.right") }
                                }
                                Button { changing = session } label: { Label("Změnit trénink", systemImage: "calendar") }
                            }
                            // When the automatic pairing missed it: the activity that fulfilled this plan.
                            if !candidates.isEmpty {
                                Menu {
                                    ForEach(candidates) { activity in
                                        Button(activity.title + (activity.time.map { ", " + ClockText.format($0) } ?? "")) {
                                            Task { await pair(plannedId: session.id, activityId: activity.id, date: session.date) }
                                        }
                                    }
                                } label: { Label("Spárovat s aktivitou", systemImage: "link") }
                            }
                            // Paired with a plan or the day's gym plan: apart again.
                            if let target = session.unpairTarget {
                                Button { Task { await pair(plannedId: target, activityId: nil, date: session.date) } } label: {
                                    Label("Zrušit spárování", systemImage: "link.badge.plus")
                                }
                            }
                            // A session ahead, or a missed one, leaves the list in one step.
                            if upcoming || missed || (changeable && session.status == "missed") {
                                Button(role: .destructive) { cancelling = session } label: { Label("Zrušit trénink", systemImage: "xmark") }
                            }
                        } label: {
                            Image(systemName: "ellipsis")
                                .scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                                .frame(width: 36, height: 44)
                                .contentShape(Rectangle())
                        }
                        .accessibilityLabel(L10n.tr("Změnit trénink"))
                    }
                }
                if index < shown.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust).padding(.top, 8) }
        }
        .sheet(item: $changing) { s in
            GymPlanActionsSheet(date: s.date, title: s.title, eventId: s.eventId)
        }
        .sheet(item: $moving) { s in
            MovePlannedSheet(session: s, today: today, onSwapped: { other, note in swapped(s, with: other, note: note) },
                             onShifted: { date, note, other, freeDay in moved(s, to: date, note: note, shifted: (other, freeDay)) }) { date, note in moved(s, to: date, note: note) }
        }
        .sheet(item: $joining) { s in
            if let p = PlanLinks.pair(of: s, in: sessions) {
                BrickSheet(first: p.0, second: p.1) { Task { await reload() } }
            }
        }
        .confirmationDialog(cancelling.map { L10n.f("Zrušit %@?", $0.title) } ?? "",
                            isPresented: Binding(get: { cancelling != nil }, set: { if !$0 { cancelling = nil } }),
                            titleVisibility: .visible, presenting: cancelling) { s in
            Button("Zrušit trénink", role: .destructive) { cancel(s) }
            Button("Nechat", role: .cancel) {}
        } message: { _ in
            Text("Plán týdne se přepočítá.")
        }
    }

    /// The day's done sessions a plan can be paired with by hand.
    private func pairCandidates(_ s: WeekSession) -> [WeekSession] {
        guard s.kind == "planned", s.id.hasPrefix("planned:"), s.date <= today else { return [] }
        return sessions.filter { $0.kind == "activity" && $0.date == s.date }
    }

    private func pair(plannedId: String, activityId: String?, date: String) async {
        do {
            try await model.api.pairActivity(plannedId: plannedId, activityId: activityId, date: date)
            error = nil
            await reload()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// "Hned po": this session right after the other one of the day.
    private func join(_ s: WeekSession, after other: WeekSession) async {
        guard let id = s.eventId, let first = other.eventId else { return }
        do {
            try await model.api.linkPlanned(eventId: id, after: first)
            error = nil
            await reload()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func reload() async {
        async let training: Void = model.refreshTraining()
        await model.refresh()
        await training
    }

    /// Moved: the toast says where, "Zpět" moves it back.
    /// shifted: the day's other session that went to a free day; Undo brings it back after this one.
    private func moved(_ s: WeekSession, to date: String, note: String?, shifted: (WeekSession, String)? = nil) {
        // The undo may run after this screen is gone: the model is taken now.
        let model: AppModel = self.model
        Task { await reload() }
        toast.wrappedValue = PlanToast(
            title: L10n.f("Přesunuto na %@", Fmt.weekdayName(date)),
            note: note,
            cancelled: false,
            undo: {
                do {
                    try await PlanSessionActions.moveBack(model, session: s, from: date)
                    if let shifted {
                        try await PlanSessionActions.moveBack(model, session: shifted.0, from: shifted.1)
                    }
                    error = nil
                } catch {
                    self.error = error.localizedDescription
                }
                async let training: Void = model.refreshTraining()
                await model.refresh()
                await training
            })
    }

    /// Swapped: the toast names the other session, "Zpět" swaps them back.
    private func swapped(_ s: WeekSession, with other: WeekSession, note: String?) {
        let model: AppModel = self.model
        Task { await reload() }
        toast.wrappedValue = PlanToast(
            title: L10n.f("Prohozeno s %@", other.title),
            note: note,
            cancelled: false,
            undo: {
                do {
                    try await PlanSessionActions.swapBack(model, session: s, other: other)
                    error = nil
                } catch {
                    self.error = error.localizedDescription
                }
                async let training: Void = model.refreshTraining()
                await model.refresh()
                await training
            })
    }

    /// Cancelled: gone from the list now, deleted once the undo is gone.
    private func cancel(_ s: WeekSession) {
        hidden.insert(s.id)
        let model: AppModel = self.model
        let tss: Double = s.tss ?? 0
        let note: String? = tss > 0 ? L10n.f("Týden má o %@ TSS méně.", Fmt.int(tss)) : nil
        toast.wrappedValue = PlanToast(
            title: L10n.tr("Trénink zrušen"),
            note: note,
            cancelled: true,
            undo: {
                _ = hidden.remove(s.id)
            },
            commit: {
                do {
                    try await GymPlanActions.cancel(model, date: s.date, eventId: s.eventId)
                    error = nil
                } catch {
                    _ = hidden.remove(s.id)
                    self.error = error.localizedDescription
                }
                async let training: Void = model.refreshTraining()
                await model.refresh()
                await training
            })
    }

    /// Where a session opens (also Today → Plán dne).
    static func destination(_ s: WeekSession) -> AppRoute? {
        // A done lifting session opens the day's gym sheet too, wherever it was
        // recorded (Google Health has no detail of its own): the sets and weights.
        // A gym session typed in by hand (Zapsat trénink) has no sheet yet:
        // its detail is the planned one, where it can move or be deleted.
        if s.kind == "planned", let id = s.eventId, id.hasPrefix("planned:local-"), s.sport == "strength" { return .planned(s) }
        // Unpaired from the day's gym plan: an activity of its own, the plan opens apart.
        if s.kind == "activity" && s.sport == "strength" && s.status == "done" && s.unpaired != true { return .gymSession(s) }
        if s.kind == "gym" || (s.sport == "strength" && s.unpaired != true) { return .gym(s.date) }
        // An activity from another source (typed in) opens too: its
        // numbers from the list, with the ⋯ to delete it.
        if s.kind == "activity" { return .activity(s) }
        if s.kind == "planned", s.eventId != nil { return .planned(s) }
        return nil
    }
}

struct SessionRow: View {
    let session: WeekSession
    let today: String
    /// Joined right after a session of this sport (a brick): "Hned po kole".
    var afterSport: String? = nil

    var body: some View {
        let state = PlanState(session)
        HStack(spacing: 14) {
            // The plan's colours: green kept to it, amber done differently, rust
            // missed, a dashed grey ring still ahead, blue outside the plan.
            PlanStateIcon(symbol: SportIcon.symbol(session.sport, type: session.type), state: state, percent: session.compliance)
                .accessibilityLabel(L10n.tr(state.title))
            VStack(alignment: .leading, spacing: 2) {
                Text(session.title).font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(1)
                Text(subtitle).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                if let afterSport, session.status == "planned" {
                    Label(PlanLinks.afterText(afterSport), systemImage: "link").font(Typo.caption.weight(.medium)).foregroundStyle(Palette.amber).lineLimit(1)
                }
                // Only a session done differently says why; one with a percent shows just that.
                if state == .off, session.compliance == nil, let reason = session.adherenceReason, !reason.isEmpty {
                    Text(reason).font(Typo.caption).foregroundStyle(Palette.amber).lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            if let percent = session.compliance, session.status == "done" {
                Text(verbatim: "\(percent)" + Fmt.percentSign).font(Typo.bodyStrong).foregroundStyle(ComplianceScale.color(percent))
                    .accessibilityLabel(L10n.f("%@ %% plánu", String(percent)))
            } else if let tss = session.tss, tss > 0 {
                Text(Fmt.int(tss)).font(Typo.number(18)).foregroundStyle(Palette.ink)
            }
            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
        }
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }

    private var subtitle: String {
        var parts = [session.date < today ? Fmt.weekdayShort(session.date) + " " + Fmt.dayMonth(session.date)
                                          : Fmt.capitalized(Fmt.relativeDay(session.date, today: today))]
        if let t = session.time { parts.append(ClockText.format(t)) }
        if let m = session.minutes { parts.append(Fmt.duration(m)) }
        return parts.joined(separator: ", ")
    }
}

enum SportIcon {
    /// The icon of a sport group, or of an Intervals.icu type when the
    /// session has one (src/activity-type.js ACTIVITY_TYPES).
    static func symbol(_ sport: String, type: String? = nil) -> String {
        if let type, let symbol = byType[type] { return symbol }
        switch sport {
        case "ride": return "figure.outdoor.cycle"
        case "run": return "figure.run"
        case "strength": return "dumbbell.fill"
        case "swim": return "figure.pool.swim"
        case "walk": return "figure.walk"
        default: return "figure.mixed.cardio"
        }
    }

    private static let byType: [String: String] = [
        "Hike": "figure.hiking", "Snowshoe": "figure.hiking",
        "VirtualRide": "figure.indoor.cycle",
        "OpenWaterSwim": "figure.open.water.swim",
        "Crossfit": "figure.cross.training", "HighIntensityIntervalTraining": "figure.highintensity.intervaltraining",
        "Rowing": "figure.rower", "VirtualRow": "figure.rower",
        "Kayaking": "oar.2.crossed", "Canoeing": "oar.2.crossed", "StandUpPaddling": "oar.2.crossed",
        "Surfing": "figure.surfing", "Windsurf": "figure.surfing", "Kitesurf": "figure.surfing", "Sail": "figure.sailing",
        "NordicSki": "figure.skiing.crosscountry", "RollerSki": "figure.skiing.crosscountry", "BackcountrySki": "figure.skiing.crosscountry",
        "AlpineSki": "figure.skiing.downhill", "Snowboard": "figure.snowboarding",
        "IceSkate": "figure.skating", "InlineSkate": "figure.skating", "RockClimbing": "figure.climbing",
        "Yoga": "figure.yoga", "Pilates": "figure.pilates", "Elliptical": "figure.elliptical", "StairStepper": "figure.stair.stepper",
        "Tennis": "figure.tennis", "Padel": "figure.tennis", "Squash": "figure.squash", "Badminton": "figure.badminton",
        "TableTennis": "figure.table.tennis", "Pickleball": "figure.pickleball",
        "Soccer": "figure.soccer", "Hockey": "figure.hockey", "Rugby": "figure.rugby", "Golf": "figure.golf",
        "Basketball": "figure.basketball", "Volleyball": "figure.volleyball", "Handball": "figure.handball",
        "Baseball": "figure.baseball", "Softball": "figure.softball", "AmericanFootball": "figure.american.football",
        "AustralianFootball": "figure.australian.football", "Cricket": "figure.cricket", "Lacrosse": "figure.lacrosse",
        "Racquetball": "figure.racquetball", "Boxing": "figure.boxing", "Kickboxing": "figure.kickboxing",
        "MartialArts": "figure.martial.arts", "Wrestling": "figure.wrestling", "Fencing": "figure.fencing",
        "Dance": "figure.dance", "Barre": "figure.barre", "TaiChi": "figure.taichi", "MindAndBody": "figure.mind.and.body",
        "Flexibility": "figure.flexibility", "Cooldown": "figure.cooldown", "JumpRope": "figure.jumprope",
        "StepTraining": "figure.step.training", "Gymnastics": "figure.gymnastics", "TrackAndField": "figure.track.and.field",
        "Archery": "figure.archery", "Bowling": "figure.bowling", "Curling": "figure.curling", "DiscSports": "figure.disc.sports",
        "EquestrianSports": "figure.equestrian.sports", "Fishing": "figure.fishing", "Hunting": "figure.hunting",
        "WaterPolo": "figure.waterpolo", "WaterFitness": "figure.water.fitness", "Handcycle": "figure.hand.cycling",
        "Wheelchair": "figure.roll", "Play": "figure.play", "FitnessGaming": "gamecontroller"
    ]
}

// MARK: - Activity detail

struct ActivityDetailView: View {
    @Environment(AppModel.self) private var model
    let session: WeekSession
    @State private var detail: ActivityDetail?
    @State private var error: String?
    @State private var feedback = false
    /// Counts closed "Jak to šlo?" sheets, so the row under the numbers reloads.
    @State private var feedbackClosed = 0
    @State private var changingType = false
    @State private var deleting = false
    @State private var unpairing = false
    @State private var editingKcal = false
    /// No source detail to load: the numbers Training lists.
    @State private var basicOnly = false
    /// An Apple Health workout's route, read on the iPhone.
    @State private var localRoute: [ActivityDetail.StreamPoint] = []
    /// A pool swim's sets from Apple Health, read on the iPhone (b36).
    @State private var swimSets: SwimSets?
    /// The minute picked under the map or in a chart. Never read in this body.
    @State private var cursor = WorkoutCursor()
    @State private var sharing = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: Self.kind(session.sport).uppercased(with: Fmt.locale), pinTitle: true,
                     coach: session.status == "done" ? .activity(model.liveSession(session)) : nil,
                     info: session.status == "done" && detail != nil ? ChromeAction(systemImage: "square.and.arrow.up", label: "Sdílet", action: { sharing = true }) : nil) {
            VStack(alignment: .leading, spacing: 0) {
                // The concept's header (wdone): the sport's disc, its kind over the name, when and who recorded it.
                // The pinned bar already names the kind ("RIDE"): not again over the name (617 #49).
                WorkoutHero(sport: session.sport, type: detail?.activity.type,
                            title: detail?.activity.name ?? session.title, line: whenLine) {
                    if let origin = detail?.origin { ActivityOriginLine(origin: origin).padding(.top, 4) }
                }
                .padding(.top, 24)
                if let detail {
                    ActivityRouteMap(detail: detail, localRoute: localRoute, cursor: cursor)
                    ActivityDetailContent(detail: detail, kcal: countedKcal, kcalNote: kcalNote,
                                          compliance: session.plannedId == nil ? nil : AnyView(ActivityComplianceSection(session: session)),
                                          rating: model.demo ? nil : AnyView(FeedbackRow(session: session, reload: feedbackClosed) { feedback = true }),
                                          comparison: comparisonSection,
                                          swimSets: swimSets.map { sets in AnyView(SwimSetsSection(sets: sets) { await loadSwimSets() }) },
                                          swimPace: swimSets.map(\.secondsPer100), cursor: cursor)
                    // Device calories that look like a measurement error (src/activity-energy-check.js).
                    if !model.demo { KcalCheck(session: model.liveSession(session), date: session.date) }
                } else if basicOnly {
                    BasicActivityNumbers(session: model.liveSession(session), kcal: countedKcal)
                } else if let error {
                    Text(error).font(Typo.small).foregroundStyle(Palette.rust).padding(.top, 16)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 50)
                }
                // A ride or run done to a plan: its sections kept or sent on.
                if let planned = session.plannedId, session.sport == "ride" || session.sport == "run" {
                    PlannedTemplateButtons(eventId: planned).padding(.top, 28)
                }
                if !model.demo, session.status == "done" { doneActions.padding(.top, 18) }
            }
        }
        .activityEditing(id: session.id, title: detail?.activity.name ?? session.title, kcal: countedKcal ?? detail?.activity.calories,
                         edited: model.liveSession(session).kcalEdited == true, deleting: $deleting, editingKcal: $editingKcal) { dismiss() }
        .activityUnpairing(session: model.liveSession(session), asking: $unpairing)
        .sheet(isPresented: $feedback, onDismiss: { feedbackClosed += 1 }) { FeedbackSheet(session: session) }
        .sheet(isPresented: $sharing) { ShareSheet(source: .activity(model.liveSession(session), withRoute)) }
        .sheet(isPresented: $changingType) {
            ActivityTypeSheet(activityId: session.id, current: detail?.activity.type, source: typeSource) { dismiss() }
        }
        .task { await load() }
    }

    /// "Ride", "Run", "Walk" over the name and in the pinned bar.
    static func kind(_ sport: String) -> String {
        switch sport {
        case "ride": return L10n.tr("Jízda")
        case "run": return L10n.tr("Běh")
        case "swim": return L10n.tr("Plavání")
        case "walk": return L10n.tr("Chůze")
        default: return L10n.tr("Aktivita")
        }
    }

    /// "Monday, November 9, 16:05 to 17:37": the day, the start and the end.
    private var whenLine: String {
        let day = Fmt.capitalized(Fmt.weekdayDayMonth(session.date))
        guard let time = session.time else { return day }
        let parts = time.split(separator: ":").compactMap { Int($0) }
        let minutes = detail?.activity.moving_time.map { Int(($0 / 60).rounded()) } ?? session.minutes
        guard parts.count >= 2, let minutes, minutes > 0 else { return day + ", " + ClockText.format(time) }
        let end = (parts[0] * 60 + parts[1] + minutes) % 1440
        return day + ", " + L10n.f("%@ až %@", ClockText.format(time), ClockText.format(minutes: end))
    }

    /// What the three-dot menu held, as quiet rows under the workout (no menu, 604 retest).
    private var doneActions: some View {
        VStack(spacing: 0) {
            if typeSource != nil { quietAction("Změnit typ aktivity") { changingType = true } }
            quietAction("Upravit kalorie") { editingKcal = true }
            if model.liveSession(session).unpairTarget != nil { quietAction("Odpárovat od plánu") { unpairing = true } }
            quietAction("Smazat aktivitu", color: Palette.red) { deleting = true }
        }
        .frame(maxWidth: .infinity)
    }

    private func quietAction(_ title: LocalizedStringKey, color: Color = Palette.muted, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(Typo.small.weight(.medium)).foregroundStyle(color)
                .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// "Minule vs dnes" of a ride or run from Intervals.icu (its work intervals).
    private var comparisonSection: AnyView? {
        guard let id = session.activityId, session.sport == "ride" || session.sport == "run" else { return nil }
        return AnyView(ActivityComparisonSection(activityId: id))
    }

    /// Where Změnit typ aktivity goes: Intervals.icu, or the watch's own record
    /// (Google Health, Apple Health, Wahoo), whose change stays in Aurin.
    private var typeSource: String? {
        if session.activityId != nil { return "intervals" }
        if let watch = session.watch, watch.id == session.id { return watch.source }
        return nil
    }

    /// The detail with the iPhone's own route when it has none.
    private var withRoute: ActivityDetail? {
        guard var detail else { return nil }
        if !localRoute.isEmpty, !(detail.streams ?? []).contains(where: { $0.type == "latlng" }) {
            detail.streams = (detail.streams ?? []) + [ActivityDetail.Stream(type: "latlng", points: localRoute)]
        }
        return detail
    }

    /// The calories Aurin counts for it: set in Aurin, the estimate the user
    /// chose for a flagged number, else the device's (the week's copy, fresher
    /// than the detail).
    private var countedKcal: Double? {
        let live = model.liveSession(session)
        if KcalChoiceStore.shared.choice(for: live) == "estimate", let estimate = live.kcalEstimate?.value { return estimate }
        return live.kcal
    }
    /// "upraveno, zařízení 772" under a number set in Aurin.
    private var kcalNote: String? {
        let live = model.liveSession(session)
        if live.kcalEdited == true { return live.kcalDevice.map { L10n.f("upraveno, zařízení %@", Fmt.int($0)) } ?? L10n.tr("upraveno") }
        if KcalChoiceStore.shared.choice(for: live) == "estimate", let device = live.kcal { return L10n.f("odhad, hodinky %@", Fmt.int(device)) }
        return nil
    }

    /// Intervals.icu's detail (with the watch's heart rate and route where it
    /// has none) or the watch (or Wahoo) workout's own; an Apple route from the iPhone.
    private func load() async {
        guard detail == nil else { return }
        if model.demo { error = L10n.tr("V ukázce se detail nenačítá."); return }
        guard session.activityId != nil || session.watch != nil else { basicOnly = true; return }
        let key = session.activityId.map { "intervals:" + $0 } ?? session.watch.map { "watch:" + $0.source + ":" + $0.id }
        // Opened before in this launch: at once, and asked again only when data changed since.
        if let key, let kept = ActivityDetailMemory.values[key] {
            detail = kept.detail
            if kept.revision != model.dataRevision, let fresh = try? await fetch() {
                detail = fresh
                ActivityDetailMemory.keep(fresh, key: key, revision: model.dataRevision)
            }
        } else {
            do {
                detail = try await fetch()
                if let key, let detail { ActivityDetailMemory.keep(detail, key: key, revision: model.dataRevision) }
            } catch {
                self.error = error.localizedDescription
                return
            }
        }
        // Apple Health is the route's source when it has one (it stays on the iPhone).
        if let uuid = detail?.watch?.appleUUID { localRoute = await AppleWorkoutRoute.points(workout: uuid) }
        await loadSwimSets()
    }

    private func loadSwimSets() async {
        guard session.sport == "swim", let uuid = detail?.watch?.appleUUID else { return }
        swimSets = await SwimSets.load(workout: uuid)
    }

    private func fetch() async throws -> ActivityDetail? {
        if let id = session.activityId { return try await model.api.activityDetail(id: id) }
        if let watch = session.watch { return try await model.api.watchDetail(watch) }
        return nil
    }
}

/// Under an activity's name: the logo and name of what recorded it.
struct ActivityOriginLine: View {
    let origin: ActivityDetail.Origin

    var body: some View {
        HStack(spacing: 8) {
            if let logo = origin.logo { IntegrationIcon(id: logo, size: 20) }
            Text(verbatim: origin.name).font(Typo.small).foregroundStyle(Palette.muted)
        }
        .accessibilityElement(children: .combine)
    }
}

/// An activity without a source detail (typed in): time, load and energy.
private struct BasicActivityNumbers: View {
    let session: WeekSession
    var kcal: Double?

    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 16) {
            if let m = session.minutes { stat("Čas", Fmt.duration(m)) }
            if let t = session.tss { stat("Zátěž", Fmt.int(t) + " TSS") }
            if let k = kcal { stat("Energie", Fmt.int(k) + " kcal") }
        }
        .padding(.top, 22)
    }

    private func stat(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(verbatim: value).font(Typo.number(24)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
        }
    }
}

/// Activity details opened in this launch (the last 20), so opening a workout
/// again shows it at once.
@MainActor
enum ActivityDetailMemory {
    static var values: [String: (detail: ActivityDetail, revision: Int, at: Date)] = [:]

    static func keep(_ detail: ActivityDetail, key: String, revision: Int) {
        values[key] = (detail, revision, Date())
        if values.count > 20, let oldest = values.min(by: { $0.value.at < $1.value.at })?.key { values[oldest] = nil }
    }
}

struct ActivityDetailContent: View {
    let detail: ActivityDetail
    /// What Aurin counts, when it differs from the source's number, and why.
    var kcal: Double?
    var kcalNote: String?
    /// "Splnění plánu" of a session done to a plan, right under the numbers.
    var compliance: AnyView?
    /// "Jak to šlo?" under the numbers (and the plan's percent).
    var rating: AnyView?
    /// "Minule vs dnes" under them: the same workout done before.
    var comparison: AnyView?
    /// A pool swim's sets (b36), in place of the lap table.
    var swimSets: AnyView?
    /// Its pace without the rests, seconds per 100 m, for the numbers on top.
    var swimPace: Double?
    /// The intervals after the first five, opened and closed in place by a tap.
    @State private var allLaps = false
    /// The minute picked, shared by the charts and the strip under the route map.
    private let cursor: WorkoutCursor
    /// Lifting the finger keeps the minute, so it is still there after scrolling to the map or the other chart.
    private var picked: Binding<Double?> { Binding(get: { cursor.minute }, set: { if let minute = $0 { cursor.minute = minute } }) }
    /// The charts' points, made once: dragging the cursor redraws the body every frame.
    private let watts: [StreamChart.Sample]
    private let hr: [StreamChart.Sample]
    /// The lowest and highest heart rate of every point, not of the averaged chart points.
    private let hrRange: (min: Double, max: Double)?

    init(detail: ActivityDetail, kcal: Double? = nil, kcalNote: String? = nil, compliance: AnyView? = nil, rating: AnyView? = nil, comparison: AnyView? = nil,
         swimSets: AnyView? = nil, swimPace: Double? = nil, cursor: WorkoutCursor = WorkoutCursor()) {
        self.cursor = cursor
        self.swimSets = swimSets
        self.swimPace = swimPace
        self.detail = detail
        self.kcal = kcal
        self.kcalNote = kcalNote
        self.compliance = compliance
        self.rating = rating
        self.comparison = comparison
        watts = Self.samples("watts", in: detail)
        hr = Self.samples("heartrate", in: detail)
        let beats = (detail.streams?.first { $0.type == "heartrate" }?.points ?? []).compactMap(\.v).filter { $0 > 0 }
        hrRange = beats.min().flatMap { low in beats.max().map { (min: low, max: $0) } }
    }

    /// The workout's minutes, rounded as Training's row rounds them, one value
    /// for the numbers and the zones (device test 604: 47 against 48).
    private var minutes: Int? { detail.activity.moving_time.map { Int(($0 / 60).rounded()) } }

    var body: some View {
        let a = detail.activity
        VStack(alignment: .leading, spacing: 0) {
            // Workout details (concept wdone): the six numbers in two columns.
            SectionLabel(text: "Podrobnosti tréninku").padding(.top, 28)
            WorkoutStatsCard(cells: cells).padding(.top, 10)
            if let compliance { compliance.padding(.top, 18) }
            if let rating { rating.padding(.top, compliance == nil ? 18 : 12) }
            if let comparison { comparison }

            let span = max(watts.last?.minute ?? 0, hr.last?.minute ?? 0, 1)
            if a.average_heartrate != nil || hr.count > 10 {
                SectionLabel(text: "Srdce").padding(.top, 28)
                if hr.count > 10 {
                    StreamChart(title: "Tep", unit: "bpm", color: Palette.rust, samples: hr, span: span, floorZero: false, cursor: picked,
                                average: a.average_heartrate, bands: heartBands, top: AnyView(heartNumbers))
                        .padding(.top, 10)
                } else {
                    Card { heartNumbers }.padding(.top, 10)
                }
            }
            if let zones = detail.hrZones, !zones.isEmpty {
                SectionLabel(text: "Tepové zóny").padding(.top, 28)
                Card { ZoneGrid(rows: zoneRows(zones, unit: "bpm"), rangeTitle: "bpm") }.padding(.top, 10)
            }
            if watts.count > 10 {
                SectionLabel(text: "Výkon").padding(.top, 28)
                StreamChart(title: "Výkon", unit: "W", color: Palette.amberBar, samples: watts, span: span, floorZero: true, cursor: picked)
                    .padding(.top, 10)
            }
            if let zones = detail.analysis?.zones, zones.contains(where: { ($0.seconds ?? 0) >= 30 }) {
                HStack(alignment: .firstTextBaseline) {
                    SectionLabel(text: "Výkonové zóny")
                    Spacer()
                    if let ftp = detail.analysis?.ftp { Text(verbatim: "FTP " + Fmt.int(ftp) + " W").font(Typo.caption).foregroundStyle(Palette.faint) }
                }
                .padding(.top, 28)
                Card { ZoneGrid(rows: zoneRows(zones, unit: nil).filter { $0.seconds >= 30 }, rangeTitle: nil) }.padding(.top, 10)
            }

            if let swimSets { swimSets }
            if swimSets == nil, let laps = detail.intervals, !laps.isEmpty {
                let hasWatts = laps.contains { $0.watts != nil }, hasHr = laps.contains { $0.hr != nil }
                let showPace = !hasWatts && (isRun || isSwim) && laps.contains { ($0.speed ?? 0) > 0 }
                HStack(spacing: 0) {
                    Text("Úsek").frame(maxWidth: .infinity, alignment: .leading)
                    Text("Čas").frame(width: 56, alignment: .trailing)
                    if hasWatts { Text("Výkon").frame(width: 70, alignment: .trailing) }
                    if showPace { Text(L10n.pick("Tempo", "Pace")).frame(width: paceWidth, alignment: .trailing) }
                    if hasHr { Text(verbatim: L10n.pick("Tep", "HR")).frame(width: 48, alignment: .trailing) }
                }
                .font(.caption.weight(.medium)).tracking(1.2).textCase(.uppercase).foregroundStyle(Palette.muted)
                .padding(.top, 28).padding(.bottom, 8)
                VStack(spacing: 0) {
                    ForEach(Array(laps.prefix(allLaps ? laps.count : Self.lapsShown(of: laps.count)).enumerated()), id: \.offset) { i, lap in
                        HStack(spacing: 0) {
                            Text(verbatim: lap.label ?? "\(i + 1)").font(.subheadline).foregroundStyle(Palette.ink).lineLimit(1)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Text(verbatim: lap.seconds.map { clock($0) } ?? "").font(Typo.caption).foregroundStyle(Palette.muted)
                                .frame(width: 56, alignment: .trailing)
                            if hasWatts { Text(verbatim: lap.watts.map { Fmt.int($0) + " W" } ?? "").font(Typo.number(17)).frame(width: 70, alignment: .trailing) }
                            if showPace { Text(verbatim: pace(lap.speed) ?? "").font(Typo.number(17)).lineLimit(1).minimumScaleFactor(0.8).frame(width: paceWidth, alignment: .trailing) }
                            if hasHr { Text(verbatim: lap.hr.map { Fmt.int($0) } ?? "").font(Typo.number(17)).foregroundStyle(Palette.rust).frame(width: 48, alignment: .trailing) }
                        }
                        .padding(.vertical, 10)
                        .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    }
                    if Self.lapsShown(of: laps.count) < laps.count {
                        ScrollViewReader { proxy in
                            Button {
                                withMotion(.snappy) {
                                    allLaps.toggle()
                                    // Closed from its end, a long list would leave the reader far below it.
                                    if !allLaps { proxy.scrollTo("laps.more", anchor: .center) }
                                }
                            } label: {
                                HStack(spacing: 8) {
                                    Text(verbatim: allLaps ? L10n.tr("Zobrazit méně") : Self.moreLapsText(sent: laps.count, count: detail.intervalCount)).multilineTextAlignment(.center)
                                    Image(systemName: allLaps ? "chevron.up" : "chevron.down").scaledFont(13, weight: .semibold).accessibilityHidden(true)
                                }
                                .font(Typo.bodyStrong).foregroundStyle(Palette.amber)
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                            .id("laps.more")
                        }
                    }
                }
            }

            if let hrr = detail.hrr, let drop = hrr.drop {
                StatRow(title: "Pokles tepu po poslední zátěži", value: Fmt.int(drop), unit: L10n.f("tepů za %@ s", Fmt.int(hrr.seconds ?? 60)))
                    .padding(.top, 18)
            }

            if !more.isEmpty {
                SectionLabel(text: "Více z tréninku").padding(.top, 28)
                Card {
                    VStack(spacing: 0) {
                        ForEach(Array(more.enumerated()), id: \.offset) { i, row in
                            HStack(alignment: .firstTextBaseline) {
                                Text(LocalizedStringKey(row.label)).font(Typo.body).foregroundStyle(Palette.ink)
                                Spacer()
                                NumberText(value: row.value, unit: row.unit, size: 20)
                            }
                            .padding(.vertical, 11)
                            .overlay(alignment: .top) { if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
                .padding(.top, 10)
                if a.icu_training_load != nil || a.icu_normalized_watts != nil || a.icu_intensity != nil {
                    PowerTermsButton().padding(.top, 10)
                }
            }
        }
    }

    /// How many intervals show before a tap: up to eight all of them, else the first five.
    static func lapsShown(of count: Int) -> Int { count <= 8 ? count : 5 }

    /// "Show all 42 intervals", or "Show 60 of 84" when the server sent only the first of them.
    static func moreLapsText(sent: Int, count: Int?) -> String {
        if let count, count > sent { return L10n.f("Zobrazit %@ z %@", String(sent), String(count)) }
        return L10n.f("Zobrazit všech %@ úseků", String(sent))
    }

    /// Duration, distance, speed or pace, heart rate, power and energy, as the concept's six.
    private var cells: [WorkoutStatsCard.Cell] {
        let a = detail.activity
        var cells: [WorkoutStatsCard.Cell] = []
        if let m = minutes {
            cells.append(m >= 60 ? .init(label: "Trvání", value: Fmt.duration(m)) : .init(label: "Trvání", value: String(m), unit: "min"))
        }
        if let d = a.distance, d > 0 {
            let (value, unit) = Self.split(isSwim ? Units.swimDistanceText(d) : Units.distanceText(d / 1000))
            cells.append(.init(label: "Vzdálenost", value: value, unit: unit))
        }
        if let swimPace, swimPace > 0 {
            // The swim's pace without the rests in the wall (b36).
            cells.append(.init(label: "Tempo plavání", value: SwimSetsSection.clock(Units.swimPace(swimPace)), unit: Units.swimPaceUnit, note: L10n.tr("bez odpočinku")))
        } else if let text = pace(a.average_speed) {
            let (value, unit) = Self.split(text)
            cells.append(.init(label: "Prům. tempo", value: value, unit: unit))
        } else if let v = a.average_speed, v > 0 {
            cells.append(.init(label: "Prům. rychlost", value: Fmt.decimal(Units.distance(v * 3.6), digits: 1), unit: Units.imperial ? "mph" : "km/h"))
        }
        if let hr = a.average_heartrate { cells.append(.init(label: "Prům. tep", value: Fmt.int(hr), unit: "bpm")) }
        if let w = a.average_watts ?? a.icu_normalized_watts {
            cells.append(.init(label: a.average_watts != nil ? "Prům. výkon" : "NP", value: Fmt.int(w), unit: "W"))
        }
        if let c = kcal ?? a.calories { cells.append(.init(label: "Aktivní energie", value: Fmt.int(c), unit: "kcal", note: kcalNote)) }
        return cells
    }

    /// The concept's "More from this ride": what the six leave out.
    private var more: [(label: String, value: String, unit: String?)] {
        let a = detail.activity
        var rows: [(label: String, value: String, unit: String?)] = []
        if let e = a.total_elevation_gain, e > 0 { rows.append(("Převýšení", Fmt.int(Units.imperial ? e * 3.28084 : e), Units.imperial ? "ft" : "m")) }
        if let c = a.average_cadence, c > 0 { rows.append(("Prům. kadence", Fmt.int(c), isRun ? "spm" : "rpm")) }
        if a.average_watts != nil, let np = a.icu_normalized_watts { rows.append(("NP", Fmt.int(np), "W")) }
        if let i = a.icu_intensity { rows.append(("IF", Fmt.decimal(i > 2 ? i / 100 : i, digits: 2), nil)) }
        if let h = detail.recoveryHours { rows.append(("Regenerace, odhad", Self.recoveryDays(h), nil)) }
        return rows
    }

    /// The concept's hr3: average, lowest and highest heart rate.
    private var heartNumbers: some View {
        let a = detail.activity
        return HStack(spacing: 0) {
            heartCell("Prům.", a.average_heartrate)
            heartCell("Min.", hrRange?.min)
            heartCell("Max", a.max_heartrate ?? hrRange?.max)
        }
    }

    /// The zones' bpm ranges as bands behind the heart-rate line.
    private var heartBands: [(lo: Double, hi: Double, color: Color)] {
        (detail.hrZones ?? []).enumerated().compactMap { i, z in
            guard z.min != nil || z.max != nil else { return nil }
            return (lo: z.min ?? 0, hi: (z.max ?? 250) + 1, color: Palette.Zone.color(i))
        }
    }

    private func heartCell(_ label: String, _ value: Double?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(LocalizedStringKey(label)).font(Typo.caption).foregroundStyle(Palette.muted)
            NumberText(value: value.map { Fmt.int($0) } ?? "–", unit: value == nil ? nil : "bpm", size: 24)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    /// "42,6 km" as "42,6" and "km"; "5:12 /km" as "5:12" and "/km".
    static func split(_ text: String) -> (String, String?) {
        guard let space = text.firstIndex(of: " ") else { return (text, nil) }
        return (String(text[..<space]), String(text[text.index(after: space)...]))
    }

    private var isRun: Bool { (detail.activity.type ?? "").lowercased().contains("run") }
    private var isSwim: Bool { (detail.activity.type ?? "").lowercased().contains("swim") }
    /// "1:55 /100 m" or "1:45 /100 yd" needs more room than "5:12 /km".
    private var paceWidth: CGFloat { isSwim ? 96 : 70 }

    /// A speed in m/s as a run's "5:12 /km" or a swim's "1:55 /100 m" ("/100 yd" in imperial); other sports have none.
    private func pace(_ speed: Double?) -> String? {
        guard let v = speed, v > 0 else { return nil }
        if isSwim { return Units.swimSpeedText(v) }
        return isRun ? Units.paceText(1000 / v) : nil
    }

    /// 36 h → "≈ 1,5 dne": half days at least, an estimate like Today's (not exact hours).
    static func recoveryDays(_ hours: Int) -> String {
        let halves = max(1, Int((Double(hours) / 12).rounded()))
        return "≈ " + (halves % 2 == 0 ? L10n.plural("%lld dní", halves / 2) : L10n.f("%@ dne", Fmt.decimal(Double(halves) / 2)))
    }

    /// The zones from the highest down, as the concept's grid lists them.
    private func zoneRows(_ zones: [ActivityDetail.Zone], unit: String?) -> [ZoneGrid.Row] {
        let total = max(zones.compactMap(\.seconds).reduce(0, +), 1)
        return zones.enumerated().map { i, z in
            var range: String? = nil
            if unit != nil {
                if let lo = z.min, let hi = z.max { range = L10n.f("%@ až %@", Fmt.int(lo), Fmt.int(hi)) }
                else if let hi = z.max { range = L10n.f("do %@", Fmt.int(hi)) }
                else if let lo = z.min { range = L10n.f("%@ a víc", Fmt.int(lo)) }
            }
            let seconds = z.seconds ?? 0
            return ZoneGrid.Row(id: i, range: range, seconds: seconds, percent: z.percent ?? seconds / total * 100)
        }
        .reversed()
        .map { $0 }
    }

    /// About 240 averaged points with their minute, enough for a phone-wide line.
    private static func samples(_ type: String, in detail: ActivityDetail) -> [StreamChart.Sample] {
        StreamChart.averaged((detail.streams?.first { $0.type == type }?.points ?? []).compactMap { p in p.v.map { (t: p.t, v: $0) } })
    }

    /// 600 → "10:00", 3725 → "1:02:05".
    private func clock(_ seconds: Double) -> String {
        let s = Int(seconds.rounded())
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// Power or heart rate over the ride with minutes and values on the axes. Hold
/// and drag a finger to read the value at that moment; the cursor is shared
/// with the other chart of the same activity.
struct StreamChart: View {
    struct Sample: Identifiable {
        let id: Int
        let minute: Double
        let value: Double
    }

    let title: String
    let unit: String
    let color: Color
    let samples: [Sample]
    let span: Double
    let floorZero: Bool
    @Binding var cursor: Double?
    /// The workout's own average (the number above it), drawn as a dashed line.
    var average: Double? = nil
    /// Heart rate zones as soft bands behind the line (concept wdone).
    var bands: [(lo: Double, hi: Double, color: Color)] = []
    /// Shown in place of the title row's name (the Heart card's Avg/Min/Max).
    var top: AnyView? = nil

    var body: some View {
        let values = samples.map(\.value)
        let average = self.average ?? values.reduce(0, +) / Double(max(values.count, 1))
        let highest = values.max() ?? 1, bottom = values.min() ?? 0
        let lo = floorZero ? 0 : max(0, (bottom - 8).rounded(.down))
        let hi = floorZero ? highest * 1.05 : highest + 5
        let picked: Sample? = cursor.flatMap { c in samples.min { abs($0.minute - c) < abs($1.minute - c) } }

        Card {
            if let top { top }
            HStack(alignment: .firstTextBaseline) {
                if top == nil { Text(title).font(Typo.bodyStrong).foregroundStyle(color) }
                Spacer()
                if let picked {
                    Text(verbatim: Self.clock(picked.minute) + "   " + Fmt.int(picked.value) + " " + unit)
                        .font(Typo.number(17)).foregroundStyle(Palette.ink)
                } else if top == nil {
                    Text(verbatim: L10n.f("prům. %@ %@", Fmt.int(average), unit)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
            Chart {
                ForEach(Array(bands.enumerated()), id: \.offset) { _, band in
                    if band.hi > lo, band.lo < hi {
                        RectangleMark(xStart: .value("Minuta", 0), xEnd: .value("Minuta", span),
                                      yStart: .value("Spodek", max(band.lo, lo)), yEnd: .value("Vršek", min(band.hi, hi)))
                            .foregroundStyle(band.color.opacity(0.1))
                    }
                }
                ForEach(samples) { s in
                    AreaMark(x: .value("Minuta", s.minute), yStart: .value("Spodek", lo), yEnd: .value(title, s.value))
                        .foregroundStyle(color.opacity(0.12))
                    LineMark(x: .value("Minuta", s.minute), y: .value(title, s.value))
                        .foregroundStyle(color)
                        .lineStyle(StrokeStyle(lineWidth: 1.4, lineJoin: .round))
                }
                if self.average != nil {
                    RuleMark(y: .value("Průměr", average))
                        .foregroundStyle(Palette.muted.opacity(0.7))
                        .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 3]))
                }
                if let picked {
                    RuleMark(x: .value("Minuta", picked.minute)).foregroundStyle(Palette.faint.opacity(0.6))
                    PointMark(x: .value("Minuta", picked.minute), y: .value(title, picked.value))
                        .foregroundStyle(color).symbolSize(40)
                }
            }
            .chartXScale(domain: 0...span)
            .chartYScale(domain: lo...max(hi, lo + 1))
            .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: 5)) { value in
                    AxisGridLine().foregroundStyle(Palette.hairline)
                    AxisValueLabel {
                        if let minute = value.as(Double.self) { Text(verbatim: Self.hours(minute)).foregroundStyle(Palette.faint) }
                    }
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { _ in
                    AxisGridLine().foregroundStyle(Palette.hairline)
                    AxisValueLabel().foregroundStyle(Palette.faint)
                }
            }
            .chartXSelection(value: $cursor)
            .frame(height: 150)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: L10n.tr(title) + ", " + L10n.f("prům. %@ %@", Fmt.int(average), unit)))
    }

    /// About 240 averaged points with their minute.
    static func averaged(_ points: [(t: Double, v: Double)]) -> [Sample] {
        let step = max(1, points.count / 240)
        return stride(from: 0, to: points.count, by: step).map { i in
            let slice = points[i..<min(points.count, i + step)]
            return Sample(id: i, minute: points[i].t / 60, value: slice.reduce(0.0) { $0 + $1.v } / Double(slice.count))
        }
    }

    /// The time axis as the concept writes it: 30 → "0:30", 92 → "1:32".
    static func hours(_ minute: Double) -> String {
        let m = Int(minute.rounded())
        return String(format: "%d:%02d", m / 60, m % 60)
    }

    /// 31.5 → "31:30".
    static func clock(_ minute: Double) -> String {
        let s = Int((minute * 60).rounded())
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// Time in each zone as the concept's grid (wdone `zgrid`): the zone's dot and
/// number, its range, a bar in the zone's colour, the share and the time.
struct ZoneGrid: View {
    struct Row: Identifiable {
        /// From 0 (Z1).
        let id: Int
        let range: String?
        let seconds: Double
        let percent: Double
    }

    let rows: [Row]
    /// "bpm" over the ranges; nil hides the column.
    var rangeTitle: String?

    var body: some View {
        let top = max(rows.map(\.percent).max() ?? 1, 1)
        Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 10) {
            GridRow {
                header("Zóna")
                if let rangeTitle { header(rangeTitle) }
                Color.clear.frame(height: 1).gridCellUnsizedAxes(.vertical)
                header("Podíl").gridColumnAlignment(.trailing)
                header("Čas").gridColumnAlignment(.trailing)
            }
            ForEach(rows) { r in
                Rectangle().fill(Palette.hairline).frame(height: 1).gridCellUnsizedAxes(.horizontal)
                GridRow {
                    HStack(spacing: 6) {
                        Circle().fill(Palette.Zone.color(r.id)).frame(width: 8, height: 8)
                        Text(verbatim: "\(r.id + 1)").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    }
                    if rangeTitle != nil { Text(verbatim: r.range ?? "").font(Typo.small).foregroundStyle(Palette.muted).lineLimit(1) }
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Palette.track)
                            Capsule().fill(Palette.Zone.color(r.id)).frame(width: max(3, geo.size.width * r.percent / top))
                        }
                    }
                    .frame(height: 6)
                    Text(verbatim: (r.percent > 0 && r.percent < 1 ? "<1" : Fmt.int(r.percent)) + Fmt.percentSign)
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Text(verbatim: Self.time(r.seconds)).font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
        }
    }

    private func header(_ text: String) -> some View {
        Text(LocalizedStringKey(text)).font(Typo.caption).foregroundStyle(Palette.faint)
    }

    /// "20 s" under a minute, else "41 min" or "1 h 05".
    static func time(_ seconds: Double) -> String {
        seconds < 60 ? Fmt.int(seconds) + " s" : Fmt.duration(Int((seconds / 60).rounded()))
    }
}

/// Time in each zone on its own row: the zone, its range, minutes and share.
struct ZoneList: View {
    struct Row: Identifiable {
        let id: Int
        let name: String
        let range: String?
        let seconds: Double
        let percent: Double
    }

    let rows: [Row]
    var bars = true

    static let powerNames = ["Regenerace", "Vytrvalost", "Tempo", "Práh", "VO2max", "Anaerobní", "Neuromuskulární"]

    static func heartNames(_ count: Int) -> [String] {
        count >= 7 ? ["Regenerace", "Vytrvalost", "Tempo", "Pod prahem", "Nad prahem", "VO2max", "Anaerobní"]
            : ["Regenerace", "Vytrvalost", "Tempo", "Práh", "VO2max", "Anaerobní"]
    }

    static func color(_ i: Int) -> Color {
        let colors = [Palette.sand, Palette.green.opacity(0.5), Palette.amberBar.opacity(0.6), Palette.amberBar, Palette.rust, Palette.indigo, Palette.ink]
        return colors[min(i, colors.count - 1)]
    }

    /// "Z4" on the light amber stays dark: white on it is only 3.5 : 1 (redesign review 18).
    static func label(_ i: Int) -> Color {
        i > 3 ? Palette.onAccent : i == 3 ? Color(light: 0x1B1A17, dark: 0x0A0B0C) : Palette.ink
    }

    var body: some View {
        let top = max(rows.map(\.percent).max() ?? 1, 1)
        VStack(spacing: 0) {
            ForEach(rows) { r in
                VStack(spacing: 10) {
                    HStack(spacing: 12) {
                        Text(verbatim: "Z\(r.id + 1)").scaledFont(13, weight: .semibold, cap: .denseCap)
                            .foregroundStyle(Self.label(r.id))
                            .frame(width: 30, height: 30)
                            .background(Self.color(r.id), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                        VStack(alignment: .leading, spacing: 1) {
                            Text(LocalizedStringKey(r.name)).font(.body).foregroundStyle(Palette.ink)
                            if let range = r.range { Text(verbatim: range).font(Typo.caption).foregroundStyle(Palette.muted) }
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 1) {
                            Text(verbatim: Fmt.duration(Int((r.seconds / 60).rounded()))).font(Typo.number(20)).foregroundStyle(Palette.ink)
                            if bars { Text(verbatim: Fmt.int(r.percent) + Fmt.percentSign).font(Typo.caption).foregroundStyle(Palette.muted) }
                        }
                    }
                    if bars {
                        GeometryReader { geo in
                            ZStack(alignment: .leading) {
                                Capsule().fill(Palette.track)
                                Capsule().fill(Self.color(r.id)).frame(width: max(4, geo.size.width * r.percent / top))
                            }
                        }
                        .frame(height: 7)
                    }
                }
                .padding(.vertical, 11)
                .overlay(alignment: .top) { if r.id != rows.first?.id { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

// MARK: - Planned session

struct PlannedWorkoutView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let session: WeekSession
    @State private var plan: PlannedWorkout?
    @State private var loadedPlan = false
    @State private var moveDate = Date()
    @State private var moving = false
    /// The change under way, so only its own button turns into a spinner.
    @State private var working: Change?
    enum Change: Equatable { case move, indoor, outdoor }
    /// The place picked here, before the plan comes back with it.
    @State private var environmentSet: String?
    /// Bumped by a change the server took or refused: the haptic.
    @State private var changed = 0
    @State private var failed = 0
    @State private var error: String?
    @State private var confirmDelete = false
    @State private var rating = false
    @State private var ratingClosed = 0
    /// A ride, run or swim: the sports with sections, a place and a send sheet.
    static func endurance(_ sport: String) -> Bool { ["ride", "run", "swim"].contains(sport) }
    /// The time of day set here (Čas): .some(nil) after "Bez času".
    @State private var timeSet: String??
    @State private var pickingTime = false

    private var libraryId: String? { plan?.source == "library" ? plan?.workout.id?.string : nil }
    /// A pool swim in metres (open water goes by time): drawn as sets (b24).
    private var poolSwim: Bool {
        session.sport == "swim" && SwimPlanSets.fits(plan?.workout.steps ?? []) && plan?.workout.environment != "outdoor"
    }

    /// Today's or a past session can be rated: it may be done without being paired yet.
    /// Not one missed: nothing was done to ask about (611 retest, point 4).
    private var ratable: Bool { session.date <= AppModel.localDate(Date()) && !model.demo && !missed }

    /// A past day's plan nothing was done for.
    private var missed: Bool { session.status == "missed" }

    private var shownTime: String? { timeSet ?? session.time }

    /// A session still ahead on the calendar can get a time of day of its own,
    /// optional (Oznámení → Trénink reminds an hour before it).
    private var timeEditable: Bool { session.eventId != nil && PlanSessionActions.upcoming(session) && !model.demo }

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: session.title, coach: session.status != "done" ? .planned(session) : nil) {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    SectionLabel(text: Fmt.capitalized(Fmt.relativeDay(session.date, today: AppModel.localDate(Date()))) + (shownTime.map { ", " + ClockText.format($0) } ?? ""))
                    Spacer()
                }
                .padding(.top, 24)
                Text(session.title).font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink).padding(.top, 10)
                HStack(spacing: 18) {
                    if let m = session.minutes { meta("Délka", Fmt.duration(m)) }
                    // Missed: only its length; the load and IF of what was not done say nothing.
                    if !missed, let t = session.tss { meta("Zátěž", Fmt.int(t) + " TSS") }
                    if !missed, let f = plan?.workout.intensity_factor { meta("IF", Fmt.decimal(f, digits: 2)) }
                    if timeEditable { timeMeta }
                }
                .padding(.top, 16)
                if !missed, let heat = plan?.heat { HeatLine(text: heat).padding(.top, 14) }
                if !missed, let fuel = plan?.fuel { fuelLine(fuel).padding(.top, 14) }
                if ratable {
                    FeedbackRow(session: session, workoutId: libraryId, reload: ratingClosed) { rating = true }.padding(.top, 16)
                }
                if !missed, poolSwim, let blocks = plan?.workout.steps {
                    // A pool swim: its swimming, rests and main set on top, as the swim's summary afterwards (b24).
                    SwimPlanSets(blocks: blocks, part: .overview).padding(.top, 16)
                } else if !missed, let blocks = plan?.workout.steps, !WorkoutProfile.segments(blocks).isEmpty, Self.endurance(session.sport) {
                    Card { WorkoutProfile(blocks: blocks, sport: session.sport) }.padding(.top, 16)
                } else if !missed, plan == nil, session.eventId != nil, Self.endurance(session.sport), !model.demo {
                    // Loading: the chart's place kept, so nothing under it jumps.
                    Card { Color.clear.frame(height: 130) }.padding(.top, 16)
                }
                if missed {
                    // One coach sentence instead of the plan's text: that is the
                    // event's description for Intervals.icu (src/intervals-strength.js).
                    // Serif with the green italic key sentence, as every coach card.
                    (Text("Tenhle trénink nebyl splněn.").font(Typo.coach(20)).foregroundStyle(Palette.ink) + Text(verbatim: " ")
                     + Text("Přesuň ho na jiný den, nebo ho smaž z plánu.").font(Typo.sentenceItalic(20)).foregroundStyle(Palette.green))
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 16)
                } else if poolSwim, let blocks = plan?.workout.steps, let drill = SwimPlanSets.drill(blocks) {
                    // The swim's one drill says what it is for, instead of the general text (b24).
                    SwimFocusCard(drill: drill).padding(.top, 16)
                } else if let description = plan?.workout.description, !description.isEmpty {
                    Text(description).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
                }
                if !missed, let blocks = plan?.workout.steps, !blocks.isEmpty {
                    if poolSwim {
                        HStack(alignment: .firstTextBaseline) {
                            SectionLabel(text: "Průběh")
                            Spacer()
                            let metres = SwimPlanSets.rows(blocks).reduce(0) { $0 + $1.metres * Double($1.repeats) }
                            Text(verbatim: Fmt.int(metres) + " m").font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        .padding(.top, 26)
                        SwimPlanSets(blocks: blocks, part: .rows).padding(.top, 10)
                    } else {
                        SectionLabel(text: "Průběh").padding(.top, 26)
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                                StepBlockRow(block: block)
                            }
                        }
                        .padding(.top, 10)
                    }
                    if let workout = plan?.workout, Self.endurance(session.sport), !model.demo {
                        SendToButton(workout: workout, session: session).padding(.top, 18)
                    }
                    if let id = session.eventId, Self.endurance(session.sport) {
                        PlannedTemplateButtons(eventId: id, date: session.date).padding(.top, 10)
                    }
                }

                if session.sport == "strength", session.date == AppModel.localDate(Date()), !model.demo {
                    NavigationLink(value: AppRoute.trainingMode(session.date)) {
                        Label("Začít trénink", systemImage: "play.fill")
                            .font(Typo.bodyStrong).foregroundStyle(Palette.onAccent)
                            .frame(maxWidth: .infinity).frame(height: 54)
                            .background(Palette.green, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 28)
                }

                SectionLabel(text: "Změnit").padding(.top, 30)
                VStack(spacing: 10) {
                    if moving {
                        // The calendar itself, so the first tap already picks the day (611, point 4).
                        DatePicker("Nový den", selection: $moveDate, in: Date()..., displayedComponents: .date)
                            .datePickerStyle(.graphical)
                            .environment(\.locale, Fmt.locale)
                        Button { Task { await move() } } label: { action("Přesunout na tento den", filled: true, busy: working == .move) }
                    } else {
                        Button { moving = true } label: { action("Přesunout na jiný den", filled: false) }
                    }
                    if !missed, Self.endurance(session.sport), session.eventId != nil {
                        // The place it is now is filled with a tick; a tap on the other one moves it there.
                        HStack(spacing: 10) {
                            place(indoor: true, title: session.sport == "swim" ? "Bazén" : "Uvnitř")
                            place(indoor: false, title: session.sport == "swim" ? "Volná voda" : "Venku")
                        }
                    }
                    Button(role: .destructive) { confirmDelete = true } label: {
                        Text("Smazat z plánu").font(Typo.bodyStrong).foregroundStyle(Palette.rust).frame(maxWidth: .infinity).frame(height: 46)
                    }
                }
                .disabled(working != nil || model.demo)
                .padding(.top, 10)
                if let error {
                    Label(error, systemImage: "exclamationmark.circle")
                        .font(Typo.small).foregroundStyle(Palette.rust)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 8)
                }
            }
        }
        .sheet(isPresented: $rating, onDismiss: { ratingClosed += 1 }) { FeedbackSheet(session: session, workoutId: libraryId) }
        .sheet(isPresented: $pickingTime) { PlannedTimeSheet(initial: shownTime) { await saveTime($0) } }
        .confirmationDialog("Smazat „\(session.title)“ z plánu?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Smazat", role: .destructive) { Task { await delete() } }
        } message: {
            Text("Zmizí i z kalendáře v Intervals.icu.")
        }
        .sensoryFeedback(.success, trigger: changed)
        .sensoryFeedback(.error, trigger: failed)
        // The plan the Training card loaded: the chart and Send to are there at once (638: they came 0.7 s later and pushed the page down).
        .onAppear { if plan == nil, let id = session.eventId { plan = PlannedCache.byEvent[id] } }
        .task {
            guard !loadedPlan else { return }
            loadedPlan = true
            await loadPlan()
        }
    }

    private func loadPlan() async {
        guard let id = session.eventId, !model.demo else { return }
        let today = session.date == AppModel.localDate(Date())
        if let fresh = try? await model.api.plannedWorkout(eventId: id, date: today ? session.date : nil, time: today ? shownTime : nil) {
            plan = fresh
            PlannedCache.byEvent[id] = fresh
        }
    }

    /// "indoor" or "outdoor"; nil until the plan is loaded.
    private var environmentNow: String? { environmentSet ?? plan?.workout.environment }

    /// Uvnitř / Venku (Bazén / Volná voda): the current one filled with a tick.
    private func place(indoor: Bool, title: String) -> some View {
        let current = environmentNow == (indoor ? "indoor" : "outdoor")
        return Button { Task { await environment(indoor: indoor) } } label: {
            action(title, filled: current, busy: working == (indoor ? .indoor : .outdoor), tick: current)
        }
        // Until the plan says where it is, the Undo would not know where to go back.
        .disabled(environmentNow == nil)
        .accessibilityAddTraits(current ? .isSelected : [])
    }

    /// "Sacharidy 60 g/h, asi 90 g na celý trénink" and the server's guide line;
    /// an experienced rider's long ride says it can go up to 120 g/h.
    private func fuelLine(_ fuel: PlannedWorkout.Fuel) -> some View {
        let total = session.minutes.map { Double($0) / 60 * fuel.perHour }.map { (($0 / 10).rounded() * 10) }
        let first = total.map { L10n.f("Sacharidy %@ g/h, asi %@ g na celý trénink.", Fmt.int(fuel.perHour), Fmt.int($0)) }
            ?? L10n.f("Sacharidy %@ g/h.", Fmt.int(fuel.perHour))
        let top = fuel.upTo.map { L10n.f("Pokud jsi zvyklý, až %@ g/h.", Fmt.int($0)) + (fuel.practise.map { " " + $0 } ?? "") }
        return VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: first).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            ForEach([top, fuel.note].compactMap { $0 }, id: \.self) { line in
                Text(verbatim: line).font(Typo.small).foregroundStyle(Palette.secondary)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func meta(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(value).font(Typo.number(22)).foregroundStyle(Palette.ink)
        }
    }

    /// "Čas": the session's time, or "+ přidat" while it has none.
    private var timeMeta: some View {
        Button { pickingTime = true } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text("Čas").font(Typo.caption).foregroundStyle(Palette.muted)
                if let time = shownTime {
                    Text(verbatim: ClockText.format(time)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                } else {
                    Label("přidat", systemImage: "plus")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.amber)
                        .frame(minHeight: 28)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(working != nil)
    }

    /// value "" leaves the day without a time. The screen stays open.
    private func saveTime(_ value: String) async -> Bool {
        guard let id = session.eventId else { return false }
        do {
            let _: PlannedChange = try await model.api.reschedulePlanned(eventId: id, to: session.date, time: value)
            timeSet = .some(value.isEmpty ? nil : value)
            error = nil
            async let training: Void = model.refreshTraining()
            await model.refresh()
            await training
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }

    /// busy: a spinner in place of the title while the server works on it.
    private func action(_ title: String, filled: Bool, busy: Bool = false, tick: Bool = false) -> some View {
        HStack(spacing: 6) {
            if busy {
                ProgressView().tint(filled ? Palette.onButton : Palette.ink)
            } else {
                if tick { Image(systemName: "checkmark").font(Typo.caption.weight(.bold)) }
                Text(title)
            }
        }
        .font(Typo.bodyStrong).foregroundStyle(filled ? Palette.onButton : Palette.ink)
        .frame(maxWidth: .infinity).frame(height: 46)
        .background(filled ? Palette.button : .clear, in: Capsule())
        .overlay { Capsule().stroke(Palette.ink.opacity(filled ? 0 : 0.2), lineWidth: 1) }
        .animation(.snappy, value: busy)
        .accessibilityLabel(busy ? L10n.tr("Ukládám…") : L10n.tr(title))
    }

    /// Moved: the screen closes and the toast says where, with "Vrátit" (no
    /// haptic: the screen is gone before it would play).
    private func move() async {
        let date = AppModel.localDate(moveDate)
        working = .move
        error = nil
        defer { working = nil }
        do {
            let note = try await PlanSessionActions.move(model, session: session, to: date, time: nil)
            let model: AppModel = self.model, session = self.session, time = shownTime
            model.undoToast = PlanToast(title: L10n.f("Přesunuto na %@", Fmt.weekdayName(date)), note: note, cancelled: false, undo: {
                do {
                    // Back to the day and the time it had here (Čas may have changed it).
                    if let eventId = session.eventId {
                        let _: PlannedChange = try await model.api.reschedulePlanned(eventId: eventId, to: session.date, time: time ?? "",
                                                                                      back: session.status == "missed")
                    } else {
                        try await PlanSessionActions.moveBack(model, session: session, from: date)
                    }
                } catch {
                    model.notice = error.localizedDescription
                }
                async let training: Void = model.refreshTraining()
                await model.refresh()
                await training
            })
            Task { await reload(model) }
            dismiss()
        } catch {
            failed += 1
            self.error = error.localizedDescription
        }
    }

    private func reload(_ model: AppModel) async {
        async let training: Void = model.refreshTraining()
        await model.refresh()
        await training
    }

    /// Gone from the screen now, from the server after "Zpět" had its 6 s.
    private func delete() async {
        guard let id = session.eventId else { return }
        let model = model
        model.deleteLater(L10n.tr("Trénink smazán"), hide: id) {
            do { try await model.api.deletePlanned(eventId: id) } catch { model.notice = error.localizedDescription }
            async let training: Void = model.refreshTraining()
            await model.refresh()
            await training
        }
        dismiss()
    }

    /// The place changes on this screen: its button fills, the plan comes back
    /// drawn for it (indoor FTP, no heat advice) and the toast offers "Vrátit".
    private func environment(indoor: Bool) async {
        guard let id = session.eventId, let before = environmentNow, before != (indoor ? "indoor" : "outdoor") else { return }
        working = indoor ? .indoor : .outdoor
        error = nil
        defer { working = nil }
        do {
            try await model.api.setPlannedEnvironment(eventId: id, indoor: indoor)
            environmentSet = indoor ? "indoor" : "outdoor"
            changed += 1
            let swim = session.sport == "swim"
            let title = indoor ? (swim ? "Teď v bazénu" : "Teď uvnitř") : (swim ? "Teď ve volné vodě" : "Teď venku")
            let model: AppModel = self.model
            model.undoToast = PlanToast(title: L10n.tr(title), note: nil, cancelled: false, symbol: "checkmark", undo: {
                do {
                    try await model.api.setPlannedEnvironment(eventId: id, indoor: before == "indoor")
                    environmentSet = before
                    await loadPlan()
                } catch {
                    model.notice = error.localizedDescription
                }
                await reload(model)
            })
            await loadPlan()
            Task { await reload(model) }
        } catch {
            failed += 1
            self.error = error.localizedDescription
        }
    }
}

/// "Čas tréninku": a wheel for the planned session's time of day; "Bez času"
/// takes a time set earlier off. Empty until the athlete picks one.
struct PlannedTimeSheet: View {
    @Environment(\.dismiss) private var dismiss
    let initial: String?
    /// "HH:MM", or "" for no time; true when the server took it.
    let onSave: (String) async -> Bool
    @State private var picked: Date
    @State private var busy = false

    init(initial: String?, onSave: @escaping (String) async -> Bool) {
        self.initial = initial
        self.onSave = onSave
        let parts = (initial ?? "17:00").split(separator: ":").compactMap { Int($0) }
        let hour = parts.first ?? 17, minute = parts.count > 1 ? parts[1] : 0
        _picked = State(initialValue: Calendar.current.date(bySettingHour: hour, minute: minute, second: 0, of: Date()) ?? Date())
    }

    private var clock: String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: picked)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    var body: some View {
        VStack(spacing: 0) {
            Text("Čas tréninku").font(Typo.bodyStrong).foregroundStyle(Palette.ink).padding(.top, 8)
            DatePicker("", selection: $picked, displayedComponents: .hourAndMinute)
                .datePickerStyle(.wheel)
                .labelsHidden()
                .frame(maxWidth: .infinity)
                .environment(\.locale, Fmt.locale)
            PrimaryButton(title: L10n.f("Uložit %@", ClockText.format(clock)), busy: busy) { save(clock) }
            if initial != nil {
                Button { save("") } label: {
                    Text("Bez času").font(Typo.bodyStrong).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity).frame(height: 46)
                }
                .buttonStyle(.plain)
                .disabled(busy)
            }
        }
        .padding(24)
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
    }

    private func save(_ value: String) {
        Task {
            busy = true
            let saved = await onSave(value)
            busy = false
            if saved { dismiss() }
        }
    }
}

/// "3×, 12 min 88–94 %" for one block of a structured workout.
struct StepBlockRow: View {
    let block: PlannedWorkout.Block
    /// The bullet's centre above the text's baseline: half the footnote's x-height.
    @ScaledMetric(relativeTo: .footnote) private var bulletLift: CGFloat = 3.5

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            // "3×" or a bullet, at the right of its column, next to the text.
            Group {
                if let repeats = block.repeats, repeats > 1 {
                    Text(verbatim: "\(repeats)×").font(Typo.number(18))
                } else {
                    Circle().frame(width: 5, height: 5)
                        .alignmentGuide(.firstTextBaseline) { $0.height / 2 + bulletLift }
                }
            }
            .foregroundStyle(Palette.amber)
            .frame(width: 30, alignment: .trailing)
            .accessibilityHidden((block.repeats ?? 1) <= 1)
            VStack(alignment: .leading, spacing: 2) {
                ForEach(Array((block.steps ?? []).enumerated()), id: \.offset) { _, step in
                    Text(Self.describe(step)).font(Typo.small).foregroundStyle(Palette.secondary)
                }
                if let note = block.note { Text(note).font(Typo.caption).foregroundStyle(Palette.muted) }
            }
        }
    }

    static func describe(_ s: PlannedWorkout.Step) -> String {
        var parts: [String] = []
        if s.rest == true {
            return [L10n.f("%@ pauza", Fmt.int(s.durationSeconds) + " s"), s.note].compactMap { $0 }.joined(separator: ", ")
        }
        // A swim: metres, the pace per 100 m.
        if let m = s.meters {
            parts.append(Fmt.int(m) + " m")
            if let slow = s.paceSlow, let fast = s.paceFast { parts.append(Self.range(ZonesSettingsView.pace(fast), ZonesSettingsView.pace(slow)) + " /100 m") }
            if let note = s.note { parts.append(note) }
            return parts.joined(separator: ", ")
        }
        if let d = s.durationSeconds { parts.append(d >= 60 ? Fmt.duration(Int(d / 60)) : Fmt.int(d) + " s") }
        if let lo = s.wattsLow, let hi = s.wattsHigh { parts.append(Self.range(Fmt.int(lo), Fmt.int(hi)) + " W") }
        else if let lo = s.percentLow, let hi = s.percentHigh { parts.append(Self.range(Fmt.int(lo), Fmt.int(hi)) + Fmt.percentSign) }
        // Two steps at the same power can differ only in cadence (low-cadence sets).
        switch s.cadence {
        case .string(let c)?: parts.append(L10n.f("%@ ot/min", c))
        case .number(let c)?: parts.append(L10n.f("%@ ot/min", Fmt.int(c)))
        default: break
        }
        if let slow = s.paceSlow, let fast = s.paceFast { parts.append(Self.range(ZonesSettingsView.pace(Units.pace(fast)), ZonesSettingsView.pace(Units.pace(slow))) + " " + Units.paceUnit) }
        if let note = s.note { parts.append(note) }
        return parts.joined(separator: ", ")
    }

    /// "143 W" when both ends read the same, else "130–150 W".
    static func range(_ low: String, _ high: String) -> String {
        low == high ? low : low + "–" + high
    }
}

// MARK: - Feedback and manual entry

/// "Jak to šlo?": RPE 1–10 and a note. A library workout from the calendar is
/// rated through /app/api/workouts/feedback (paired with its activity, the RPE
/// written to Intervals.icu, the coach asked in the background); any other
/// session goes to the coach directly (/app/api/coach/reflections). The
/// coach's note on the session shows under the form. Below the note: how well
/// the generated workout fitted (/app/api/feedback/workout), for any sport.
struct FeedbackSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let session: WeekSession
    /// The library workout of a planned session, when its plan names one.
    var workoutId: String? = nil
    /// The effort, once chosen: a note alone is saved without one.
    @State private var rpe: Int?
    @State private var notes = ""
    @State private var link: ScheduledWorkout?
    @State private var reflection: CoachReflection?
    @State private var known = 0
    @State private var loading = true
    @State private var saving = false
    @State private var saved = false
    @State private var waiting = false
    @State private var status: String?
    @State private var error: String?
    @State private var fit: String?
    @State private var fitText = ""

    /// The library workout and its calendar day, when the session has one.
    private var target: (id: String, date: String)? {
        if let link, !link.workoutId.isEmpty { return (link.workoutId, link.scheduledDate) }
        if let workoutId, !workoutId.isEmpty { return (workoutId, session.date) }
        return nil
    }

    /// Neither an effort, a note nor how the plan fitted: nothing to save.
    private var nothing: Bool { rpe == nil && fit == nil && notes.nilIfBlank == nil }

    var body: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 16) {
                Text("Jak to šlo?").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                Text(session.title).font(Typo.small).foregroundStyle(Palette.muted)
                if loading {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 30)
                } else {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Náročnost").font(.body)
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(verbatim: (rpe.map(String.init) ?? "–") + " / 10").font(Typo.number(24))
                            Text(verbatim: Self.effortText(rpe)).font(Typo.small.weight(.medium)).foregroundStyle(rpe == nil ? Palette.muted : Palette.amber)
                        }
                    }
                    EffortGrid(rpe: $rpe).disabled(saved)
                    TextField("Poznámka pro kouče (nohy těžké, spal jsem málo…)", text: $notes, axis: .vertical)
                        .lineLimit(3...6)
                        .padding(12)
                        .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .disabled(saved)
                    Text("Sedělo ti sestavení tréninku?").font(.body).padding(.top, 4)
                    PlanFitPicker(rating: $fit).disabled(saved)
                    if fit != nil {
                        TextField("Co nesedělo? (nepovinné)", text: $fitText, axis: .vertical)
                            .lineLimit(2...5)
                            .padding(12)
                            .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .disabled(saved)
                    }
                    if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
                    if let status { Text(status).font(Typo.small).foregroundStyle(Palette.muted) }
                    if saved {
                        PrimaryButton(title: "Hotovo") { dismiss() }
                    } else {
                        PrimaryButton(title: saving ? "Ukládám…" : "Uložit", busy: saving) { Task { await save() } }
                            .disabled(saving || nothing)
                    }
                    coachNote
                }
            }
            .padding(24)
        }
        .presentationDetents([.large])
        .presentationBackground(Palette.sheet)
        .task { await load() }
    }

    @ViewBuilder private var coachNote: some View {
        if waiting {
            CoachThinking(text: L10n.tr("Kouč píše zpětnou vazbu…")).padding(.top, 8)
        } else if let text = reflection?.text {
            VStack(alignment: .leading, spacing: 10) {
                SectionLabel(text: "Kouč")
                CoachMarkdown(text: text)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 18)
            .padding(.top, 8)
        }
    }

    /// The calendar link (with a rating saved before) and the coach's notes on the day.
    private func load() async {
        defer { loading = false }
        guard !model.demo else { return }
        let api = model.api, date = session.date
        async let links = try? api.scheduledWorkouts()
        async let notesOfDay = try? api.coachReflections(date: date)
        async let ratingsOfDay = try? api.workoutRatings(date: date)
        let allLinks: [ScheduledWorkout] = (await links) ?? []
        let reflections: [CoachReflection] = (await notesOfDay) ?? []
        let ratings: [WorkoutRating] = (await ratingsOfDay) ?? []
        if let own = ratings.first(where: { $0.sessionId == session.id }) {
            fit = own.rating
            fitText = own.text ?? ""
        }
        // The day's other sessions: a rating is never taken from one of them.
        await model.loadCalendar(from: date, to: date)
        let day = model.calendar[date]
        link = ScheduledWorkout.link(for: session, day: day, in: allLinks)
        known = reflections.count
        reflection = CoachReflection.own(for: session, workoutId: target?.id, day: day, in: reflections)
        rpe = (link?.feedbackRpe ?? reflection?.rpe).map { min(10, max(1, Int($0.rounded()))) }
        if let n = reflection?.notes?.nilIfBlank { notes = n }
    }

    private func save() async {
        if model.demo { dismiss(); return }
        saving = true
        error = nil
        defer { saving = false }
        let text = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            if let fit {
                try await model.api.rateWorkout(date: session.date, sessionId: session.id, sport: session.sport, rating: fit,
                                                text: fitText.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            // Only how the plan fitted: no rating and no note for the coach.
            if rpe == nil, text.isEmpty {
                saved = true
                return
            }
            // The library workout is rated once: a note alone leaves that for the
            // effort, unless it is what completes a session kept only in the app.
            if let target, link?.rated != true, rpe != nil || link?.local == true {
                do {
                    // A session kept only in the app has no activity: its planned length counts.
                    let minutes: Int? = link?.local == true ? (session.minutes ?? link?.durationMinutes.map { Int($0) }) : nil
                    let result = try await model.api.workoutFeedback(workoutId: target.id, scheduledDate: target.date, rpe: rpe, notes: text, minutes: minutes)
                    saved = true
                    status = Self.intervalsText(result.intervals)
                    if let rpe { await AppleHealthExport.shared.saveEffort(rpe, session: session) }
                    await model.refreshTraining()
                    if result.reflection == "pending" { await awaitReflection(date: target.date) }
                    return
                } catch where session.kind == "activity" {
                    // The plan did not pair with this activity: the note still goes to the coach.
                }
            }
            if let note = try await model.api.coachReflection(date: session.date, sessionId: session.id, rpe: rpe, notes: text) { reflection = note }
            saved = true
            if let rpe { await AppleHealthExport.shared.saveEffort(rpe, session: session) }
            await model.refreshTraining()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// The coach writes in the background: the day's notes are asked again for a while.
    private func awaitReflection(date: String) async {
        waiting = true
        defer { waiting = false }
        for _ in 0..<8 {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if Task.isCancelled { return }
            if let list = try? await model.api.coachReflections(date: date), list.count > known, let newest = list.first {
                reflection = newest
                return
            }
        }
    }

    /// What each step of the effort scale (RPE, Borg CR10) means.
    /// Both languages written here: the same Czech words mean other things elsewhere in the app.
    static func effortWord(_ rpe: Int) -> String {
        let words = L10n.isEnglish
            ? ["Very easy", "Easy", "Comfortable", "Moderate", "Somewhat hard", "Hard",
               "Very hard", "Really hard", "Near max", "Max effort"].map(L10n.added)
            : ["Velmi lehké", "Lehké", "Pohodové", "Mírně náročné", "Střední", "Náročné",
               "Hodně náročné", "Velmi těžké", "Na hraně", "Maximum"]
        return words[min(10, max(1, rpe)) - 1]
    }

    /// The word of the chosen effort, or that none was chosen.
    static func effortText(_ rpe: Int?) -> String { rpe.map(effortWord) ?? L10n.tr("Bez hodnocení") }

    static func intervalsText(_ intervals: WorkoutFeedbackResult.Intervals?) -> String? {
        switch intervals?.status {
        case "ok": return L10n.tr("RPE je uložené i v Intervals.icu.")
        case "error": return L10n.f("RPE je uložené, zápis do Intervals.icu selhal: %@", intervals?.message ?? "")
        default: return nil
        }
    }
}

/// The effort from 1 to 10 as ten buttons, nothing chosen until a tap; a tap
/// on the chosen one takes it back.
struct EffortGrid: View {
    @Binding var rpe: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 5), spacing: 8) {
                ForEach(1...10, id: \.self) { value in
                    let on = rpe == value
                    Button { rpe = on ? nil : value } label: {
                        Text("\(value)").font(Typo.bodyStrong).monospacedDigit()
                            .foregroundStyle(on ? Palette.onButton : Palette.ink)
                            .frame(maxWidth: .infinity).frame(height: 44)
                            .background(on ? Palette.button : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: "\(value), " + FeedbackSheet.effortWord(value).inSentence))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            // The ends of the scale, as WHOOP and Apple Fitness label them (D-PLUS-4).
            HStack {
                Text("1 Velmi lehké")
                Spacer()
                Text("10 Maximum")
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            .accessibilityHidden(true)
        }
    }
}

/// "+" → Log workout (concept 14-plus): a workout already done. Ride, Run,
/// Swim, Gym or any type under More; the day, the start (ending now unless
/// moved) and the length on a slider; the heart rate and calories of that
/// window from Apple or Google Health, else how hard it was from 1 to 10.
struct ManualWorkoutSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// ride, run, swim, gym, or other with a type picked under More.
    @State private var sport = "gym"
    @State private var other: ActivityTypeOption?
    @State private var pickingType = false
    @State private var minutes = 60
    /// The day and the clock time of the start, once picked.
    @State private var day: Date?
    @State private var start = Date()
    @State private var startMoved = false
    @State private var pickingStart = false
    @State private var draft = ManualWorkoutDraft()
    // Keep the default end fixed while the sheet is open, including across minute changes.
    @State private var openedAt = Date()
    private var window: ManualWorkoutDraft.Window { .init(start: startAt, minutes: minutes) }
    private var heart: WindowHeartRate? { draft.result(for: window)?.heart }
    private var watch: WatchMatch? { draft.result(for: window)?.watch }
    @State private var pair = true
    /// The effort, once chosen: the workout is saved without one otherwise.
    @State private var rpe: Int?
    @State private var saving = false
    @State private var error: String?
    @State private var minutesMoved = false

    /// Ride, Run, Swim, Gym: the sport order everywhere in the app.
    static let sports: [(id: String, title: String, symbol: String, color: Color)] = [
        ("ride", "Kolo", "bicycle", Palette.Sport.ride), ("run", "Běh", "figure.run", Palette.Sport.run),
        ("swim", "Plavání", "figure.pool.swim", Palette.Sport.swim), ("gym", "Posilovna", "dumbbell.fill", Palette.Sport.gym)
    ]
    static let defaults: [String: Int] = ["ride": 90, "run": 45, "swim": 45, "gym": 60, "other": 45]
    /// The slider's end: a long ride or an ultra fits, a swim or the gym in 4 h.
    static let longest: [String: Int] = ["ride": 600, "run": 360, "swim": 240, "gym": 240, "other": 600]
    private var longest: Int { Self.longest[sport] ?? 600 }

    private var startAt: Date {
        ManualWorkoutDraft.start(day: day, clock: startMoved ? start : nil, minutes: minutes, now: openedAt)
    }
    private var endAt: Date { window.end }
    private var clock: Date.FormatStyle { Date.FormatStyle(date: .omitted, time: .shortened).locale(Fmt.locale) }

    var body: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 18) {
                HStack(alignment: .center) {
                    Text("Zapsat trénink").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
                }
                sportTiles
                SettingsGroup {
                    // The day it is saved on: just after midnight that is yesterday.
                    DatePicker("Datum", selection: Binding(get: { startAt }, set: { day = $0 }), in: ...Date(), displayedComponents: .date)
                        .environment(\.locale, Fmt.locale)
                        .padding(.horizontal, 16).frame(minHeight: 50)
                    SettingsDivider()
                    startRow
                    SettingsDivider()
                    durationRow
                }
                watchCard
                heartCard
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
                PrimaryButton(title: saving ? "Ukládám…" : "Uložit", busy: saving) { Task { await save() } }
                    .disabled(saving)
                    .accessibilityIdentifier("log.save")
            }
            .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 30)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .tint(Palette.ink)
        .task(id: window) { [window] in await loadHeart(for: window) }
        .sheet(isPresented: $pickingType) {
            ActivityTypeSheet(pick: { option in
                other = option
                choose("other")
            })
        }
    }

    // MARK: Sport

    private var sportTiles: some View {
        HStack(spacing: 8) {
            ForEach(Self.sports, id: \.id) { s in
                sportTile(id: s.id, title: L10n.tr(s.title), symbol: s.symbol, color: s.color) { choose(s.id) }
            }
            sportTile(id: "other", title: other?.name ?? L10n.tr("Další"),
                      symbol: other.map { SportIcon.symbol($0.group, type: $0.type) } ?? "ellipsis", color: other == nil ? Palette.muted : Palette.Sport.other) {
                pickingType = true
            }
        }
    }

    private func choose(_ id: String) {
        sport = id
        // A length already set on the slider stays (within the sport's range).
        minutes = minutesMoved ? min(minutes, Self.longest[id] ?? 600) : Self.defaults[id] ?? 60
    }

    /// The sport's icon on its pale colour; the one picked has an ink frame and a tick.
    private func sportTile(id: String, title: String, symbol: String, color: Color, action: @escaping () -> Void) -> some View {
        let on = sport == id
        return Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: symbol).scaledFont(16, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(color)
                    .frame(width: 36, height: 36)
                    .tapTarget(width: 36, height: 36)
                    .background(color.opacity(0.16), in: Circle())
                Text(verbatim: title).font(.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                    .lineLimit(2).minimumScaleFactor(0.92).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity).frame(minHeight: 76)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(on ? Palette.ink : Color.clear, lineWidth: 2) }
            .overlay(alignment: .topTrailing) {
                if on {
                    Image(systemName: "checkmark.circle.fill").font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(Palette.onButton, Palette.button)
                        .offset(x: 5, y: -5)
                        .accessibilityHidden(true)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: title))
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("log.sport." + id)
    }

    // MARK: When and how long

    @ViewBuilder private var startRow: some View {
        Button {
            if !startMoved { start = startAt }
            withMotion(.snappy) { pickingStart.toggle() }
        } label: {
            HStack {
                Text("Začátek").foregroundStyle(Palette.ink)
                Spacer()
                Text(startAt.formatted(clock)).foregroundStyle(Palette.ink).monospacedDigit()
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
                    .rotationEffect(.degrees(pickingStart ? 90 : 0))
            }
            .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        if pickingStart {
            // On the day shown: a length changed later never moves it to another one.
            DatePicker("Začátek", selection: Binding(get: { start }, set: { day = startAt; start = $0; startMoved = true }), displayedComponents: .hourAndMinute)
                .datePickerStyle(.wheel).labelsHidden()
                .environment(\.locale, Fmt.locale)
                .frame(maxWidth: .infinity)
        }
    }

    private var durationRow: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text("Doba trvání").foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: Self.length(minutes)).font(Typo.number(26)).foregroundStyle(Palette.ink)
            }
            Slider(value: Binding(get: { Double(minutes) }, set: { minutes = Int($0); minutesMoved = true }), in: 5...Double(longest), step: 5)
                .accessibilityValue(Text(verbatim: Self.length(minutes)))
            HStack {
                Text(verbatim: Self.length(5))
                Spacer()
                Text(verbatim: Self.length(longest))
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            .accessibilityHidden(true)
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    /// "55 min", "1 h 30 min", "4 h" (Fmt.duration).
    nonisolated static func length(_ minutes: Int) -> String {
        Fmt.duration(minutes)
    }

    // MARK: Heart rate or effort

    /// The watch already recorded this workout: pair with it, not twice.
    @ViewBuilder private var watchCard: some View {
        if let watch {
            SettingsGroup {
                Toggle(isOn: $pair) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Spárovat se záznamem z hodinek").foregroundStyle(Palette.ink)
                        Text(verbatim: watchText(watch)).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
                .tint(Palette.green)
                .padding(.horizontal, 16).padding(.vertical, 10).frame(minHeight: 50)
            }
        }
    }

    private func watchText(_ watch: WatchMatch) -> String {
        let f = ISO8601DateFormatter()
        guard let a = watch.start.flatMap({ f.date(from: $0) }), let b = watch.end.flatMap({ f.date(from: $0) }) else { return watch.name ?? "" }
        return [watch.name, a.formatted(clock) + "–" + b.formatted(clock)].compactMap { $0 }.joined(separator: ", ")
    }

    @ViewBuilder private var heartCard: some View {
        if let heart, heart.avgHr != nil {
            VStack(alignment: .leading, spacing: 10) {
                Label("Tep během tréninku", systemImage: "heart").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .symbolRenderingMode(.monochrome)
                HStack(alignment: .firstTextBaseline, spacing: 24) {
                    heartValue("Prům. tep", heart.avgHr)
                    heartValue("Max.", heart.maxHr)
                    heartValue("Kalorie", heart.kcal)
                }
                Text(L10n.f("Tep z %@–%@", startAt.formatted(clock), endAt.formatted(clock))).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 18)
        } else {
            // No watch on: how hard it felt stands in for the heart rate.
            effortGrid
        }
    }

    private var effortGrid: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: L10n.tr("Jak náročné to bylo").uppercased(with: Fmt.locale))
                .font(.caption.weight(.semibold)).tracking(1.2).foregroundStyle(Palette.muted)
                .accessibilityAddTraits(.isHeader)
            EffortGrid(rpe: $rpe)
            Text(verbatim: rpe.map { "\($0), " + FeedbackSheet.effortWord($0).inSentence } ?? FeedbackSheet.effortText(nil)).font(Typo.small).foregroundStyle(Palette.secondary)
        }
    }

    private func heartValue(_ title: String, _ value: Int?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(value.map(String.init) ?? "–").font(Typo.number(24)).foregroundStyle(Palette.ink)
        }
    }

    private func loadHeart(for requested: ManualWorkoutDraft.Window) async {
        if model.demo { return }
        try? await Task.sleep(for: .milliseconds(250))
        if Task.isCancelled { return }
        let found = await WorkoutHeartRate.window(start: requested.start, end: requested.end, api: model.api, appleHealth: AppleHealth.shared.enabled)
        guard !Task.isCancelled, requested == window else { return }
        if found.watch?.key != draft.reading?.watch?.key { pair = true }
        draft.reading = (requested, found.heart, found.watch)
    }

    // MARK: Save

    private func save() async {
        if model.demo { dismiss(); return }
        guard !saving else { return }
        saving = true
        defer { saving = false }
        // Saved before the heart rate was read: read it now, so a watch's record is still paired.
        let requested = window
        if draft.result(for: requested) == nil { await loadHeart(for: requested) }
        guard let current = draft.result(for: window) else { return }
        let type = sport == "other" ? other?.type : nil
        let title = sport == "other" ? (other?.name ?? L10n.tr("Trénink")) : L10n.tr(["ride": "Jízda", "run": "Běh", "swim": "Plavání"][sport] ?? "Posilovna")
        let start = startAt, date = AppModel.localDate(start)
        let measured = current.heart?.avgHr != nil ? current.heart : nil
        let effort = measured == nil ? rpe : nil
        let pairWith = pair ? current.watch?.key : nil
        do {
            let result = try await model.api.manualWorkout(requestId: draft.requestId, name: title, date: date, sport: sport, type: type, minutes: minutes, completed: true, rpe: effort, notes: "",
                                                           start: start, heart: measured, pairWith: pairWith)
            // Today draws the day's workouts from its own data: without this it came only with Today's next load.
            Task { await model.reloadToday() }
            // Paired: the watch put it in Apple or Google Health already.
            if pairWith != nil {
                await model.refreshTraining()
                dismiss()
                return
            }
            // Done: to the apps chosen in Zdroje dat (Aurin posílá) (the server sent its part already).
            let activity = ActivityToSync(key: result.activityKey ?? "manual:" + UUID().uuidString, sport: sport, name: title, date: date,
                                          start: start, minutes: minutes, notes: "", rpe: effort, type: type)
            await model.shareActivity(activity, sends: result.sends ?? [])
            await model.refreshTraining()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// "Co znamenají TSS, NP, IF a FTP" under a workout's numbers (and next to FTP in
/// Records): opens one sentence for each abbreviation.
struct PowerTermsButton: View {
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            Label("Co znamenají TSS, NP, IF a FTP", systemImage: "info.circle")
                .font(Typo.caption).foregroundStyle(Palette.muted)
                .frame(minHeight: 32).tapTarget(width: 44, height: 32)
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $open) { PowerTermsSheet() }
    }
}

/// The training abbreviations in plain words, one line each.
struct PowerTermsSheet: View {
    static let terms: [(String, String)] = [
        ("TSS", "Zátěž tréninku z jeho délky a intenzity. 100 TSS je zhruba hodina na prahu."),
        ("NP", "Normalizovaný výkon: kolik tě jízda stála, jako bys jel rovnoměrně. Tvrdé úseky váží víc, proto bývá vyšší než průměr v grafu."),
        ("IF", "Intenzita: NP vydělený FTP. Kolem 0,75 je klidná vytrvalost, 1,0 je hodina naplno."),
        ("FTP", "Funkční prahový výkon: nejvyšší výkon, který udržíš zhruba hodinu. Počítají se z něj zóny, IF i TSS.")
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Co znamenají zkratky")
                    .font(Typo.heading(28, relativeTo: .title))
                    .foregroundStyle(Palette.ink)
                    .padding(.bottom, 12)
                ForEach(Array(Self.terms.enumerated()), id: \.offset) { index, term in
                    if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: term.0).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(verbatim: L10n.tr(term.1)).font(Typo.caption).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.vertical, 10)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
    }
}

/// Planned workouts this run of the app loaded, by event: the ride detail and
/// the Training card show the plan at once and refresh it behind (638).
@MainActor
enum PlannedCache {
    static var byEvent: [String: PlannedWorkout] = [:]
}
