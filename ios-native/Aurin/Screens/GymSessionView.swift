import SwiftUI
import WebKit
import UIKit

/// Today's gym session: the exercises and their sets. Tick a set to record it
/// (the planned weight and reps unless changed), swap an exercise, see how to
/// do it. Without a plan it builds one for the chosen length.
struct GymSessionView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    /// The done activity it was opened from: a day can have several lifting
    /// sessions (two merged, one more), and ⋯ changes this one.
    var session: WeekSession? = nil
    @State private var day: GymDay?
    @State private var loading = true
    /// Gone into the live workout: back here, the day is read again (638: Close showed the plan from before, 0/2 sets).
    @State private var leftForWorkout = false
    @State private var saving = false
    @State private var error: String?
    @State private var technique: String?
    @State private var alternativesFor: String?
    @State private var minutes = 60
    /// The day's parts as changed in Dnešní trénink (GymDayParts).
    @AppStorage(GymDayParts.storageKey) private var dayParts = ""
    @State private var muscles: [String: [String: Double]] = [:]
    @State private var changing = false
    @State private var rating = false
    @State private var ratingDone = false
    @State private var finishing = false
    /// Opened on a workout already done: its sets as a table to fix (GymLog.swift).
    @State private var doneMode = false
    @State private var changingType = false
    /// What the warm-up and stretching add to each length, shown under the length picker.
    @State private var extra: [String: GymPreferences.Extra]?
    @State private var deleting = false
    @State private var unpairing = false
    @State private var editingKcal = false
    /// The set whose letter is being chosen (IntensitySheet), as in Režim tréninku.
    @State private var intensityFor: SetRef?
    @State private var history: GymHistory = .empty
    /// The planned detail's sheets: Why this workout, Reorder (Edit exercises), Add exercise.
    @State private var whyOpen = false
    @State private var reordering = false
    /// Shortened in Edit exercises: the day before it (Undo shortening) and the
    /// new whole length, until Training loads it.
    @State private var whole: GymDay?
    @State private var newMinutes: Int?
    /// The planned minutes before the first shortening (0: none written).
    @State private var uncut: Int?
    @State private var adding = false
    @State private var catalog: [GymCatalogExercise] = []
    /// The exercise just swapped, for Undo (Petr 15 Nov: Undo after swap outside the live workout too).
    @State private var swapUndo: GymSwapUndo?

    init(date: String, session: WeekSession? = nil) {
        self.date = date
        self.session = session
    }

    /// Tests: the screen with this day and its muscles, nothing loaded.
    init(date: String, preview: GymDay, muscles: [String: [String: Double]] = [:]) {
        self.date = date
        _day = State(initialValue: preview)
        _muscles = State(initialValue: muscles)
        _loading = State(initialValue: false)
        _doneMode = State(initialValue: Self.isDone(preview, date: date))
        previewing = true
    }

    private var previewing = false
    /// A coach proposal opened from its card in the chat (1.1.2, Petr 2026-12-10):
    /// the same planned detail to look at (technique, history, sets), nothing saved
    /// from here; Confirm takes the proposal as the card's Confirm does.
    private var proposal = false
    private var onConfirm: (() -> Void)? = nil
    /// The proposal's whole length (the card's "1 h 15 min"), not the plan's in Training.
    private var proposalMinutes: Int? = nil

    init(date: String, proposal day: GymDay, minutes: Int?, confirm: (() -> Void)?) {
        self.init(date: date, preview: day)
        proposal = true
        proposalMinutes = minutes
        onConfirm = confirm
    }

    /// A plan to do (not done, not cancelled away): the concept's planned detail.
    private var planned: Bool { !showsDone && day?.exercises.isEmpty == false }

    /// The lifting session from the watch or Intervals.icu that day.
    /// One done outside the plan (before it was saved, or unpaired) is not the
    /// plan's: the plan opens to start (TF 671: it opened as that done session).
    private var doneSession: WeekSession? {
        if let session { return model.liveSession(session) }
        guard let found = model.doneStrengthSession(on: date) else { return nil }
        let begun = day?.exercises.contains { $0.sets.contains(where: \.done) } == true
        return found.adherence == "offplan" && day?.exercises.isEmpty == false && !begun ? nil : found
    }

    /// What Smazat aktivitu and Upravit kalorie change: the done activity, so
    /// deleting one of the day's sessions leaves the exercises with the others;
    /// the plan saved in the app (gym:<date>, its sets hidden too) only without one.
    private var editTarget: (id: String, app: Bool)? {
        if let s = doneSession { return (s.id, s.id.hasPrefix("gym:")) }
        if !(day?.exercises.isEmpty ?? true) { return ("gym:" + date, true) }
        return nil
    }

    /// What Změnit typ aktivity changes: the plan saved in the app, else the watch's or Intervals.icu's session.
    private var typeTarget: (id: String, type: String?, source: String?)? {
        if !(day?.exercises.isEmpty ?? true) { return ("gym:" + date, "WeightTraining", "app") }
        guard let s = doneSession else { return nil }
        if s.activityId != nil { return (s.id, nil, "intervals") }
        if let watch = s.watch { return (watch.id, nil, watch.source) }
        return nil
    }

    /// A lifting session done that day shows as done even when the day's plan
    /// was cancelled: the workout happened, the cancellation is only the plan's.
    private var showsDone: Bool {
        if doneSession != nil { return true }
        return doneMode && day?.cancelled != true
    }

    /// Done: every set ticked, or a past day with sets ticked.
    private static func isDone(_ day: GymDay, date: String) -> Bool {
        let sets = day.exercises.flatMap { $0.sets }
        guard sets.contains(where: { $0.done }) else { return false }
        return date < AppModel.localDate(Date()) || sets.allSatisfy { $0.done }
    }

    private var load: [String: Double] {
        muscles.values.reduce(into: [String: Double]()) { out, map in for (k, v) in map { out[k] = max(out[k] ?? 0, v) } }
    }

    /// The plan note starts with "Zvolené partie: …." the figure shows instead.
    static func withoutMuscleList(_ note: String?) -> String? {
        guard var text = note else { return nil }
        if text.hasPrefix("Zvolené partie:") || text.hasPrefix("Chosen muscle groups:"), let end = text.firstIndex(of: ".") {
            text = String(text[text.index(after: end)...]).trimmingCharacters(in: .whitespaces)
        }
        return text.nilIfBlank
    }

    var body: some View {
        DetailScreen(glow: planned || showsDone ? Palette.Glow.gym : Palette.Glow.training,
                     title: overview ? (proposal ? L10n.pick("Návrh kouče", "Coach proposal") : L10n.pick("Před startem", "Before the start"))
                         : planned || showsDone ? L10n.tr("Posilovna").uppercased(with: Fmt.locale) : day?.planName ?? "Posilovna",
                     pinTitle: planned || showsDone, training: overview) {
            content
        }
        // Start workout pinned at the bottom as an ink pill (concept K04/017).
        .overlay(alignment: .bottom) {
            VStack(spacing: 0) {
                if planned, let swapUndo, swapUndo.after == day { undoSwapStrip(swapUndo) }
                if proposal { if let onConfirm { confirmPill(onConfirm) } } else if planned, let day, !model.demo || previewing { startPill(day) }
            }
        }
        // Without the pill the Undo strip takes its own room at the bottom, so it
        // never covers Finish workout or the last rows (promo recording 2026-12-08).
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !planned, let swapUndo, swapUndo.after == day { undoSwapStrip(swapUndo).padding(.bottom, 8) }
        }
        .task {
            if !previewing { await load() } else if proposal { await loadForProposal() }
        }
        .onAppear {
            guard leftForWorkout else { return }
            leftForWorkout = false
            Task { await load(quiet: true) }
        }
        // Thrown away while this is open: its sets go, and no change here saves them back.
        .onReceive(NotificationCenter.default.publisher(for: .gymDiscarded)) { note in
            guard !previewing, note.object as? String == date else { return }
            doneMode = false
            Task { await load(quiet: true) }
        }
        .sheet(isPresented: $whyOpen) { GymWhySheet(reasons: GymWhy.reasons(day?.note)) }
        .sheet(isPresented: $reordering) {
            if let day {
                EditExercisesSheet(day: day, catalog: catalog, current: nil, load: load, before: beforeStart(day),
                                   kgFor: { name in GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { c in c.name == name }).work.first?.kg }) { edited, original in
                    self.day = self.day.map { edited.carryingProgress(from: $0, since: original) } ?? edited
                    if edited.plannedMinutes != original.plannedMinutes {
                        // Undo shortening: Training's own length again.
                        if uncut == nil { uncut = original.plannedMinutes ?? 0 }
                        newMinutes = (edited.plannedMinutes ?? 0) == uncut ? nil : edited.plannedMinutes.map { $0 + otherMinutes(edited) }
                    }
                    Task { await save() }
                }
            }
        }
        .sheet(isPresented: $adding) {
            GymExerciseSearch(date: date, history: history, catalog: catalog, used: Set(day?.exercises.map(\.name) ?? [])) { name in
                Task { await add(name) }
            }
        }
        .sheet(item: $intensityFor) { ref in
            let set: GymSet? = day?.exercises.flatMap(\.sets).first(where: { $0.row == ref.id })
            IntensitySheet(title: set.map { $0.drop ? L10n.tr("Dropset") : $0.warmup ? L10n.tr("Rozcvička") : L10n.f("Série %@", $0.number) } ?? "",
                           selected: set?.intensity) { letter in
                Task { await pickIntensity(ref.id, letter) }
            }
        }
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { item in
            techniqueSheet(item.name)
        }
        // Replace exercise (concept 07, 16 Nov): one sheet with search, filters and Coach recommends.
        .sheet(item: Binding(get: { alternativesFor.map { Named(name: $0) } }, set: { alternativesFor = $0?.name })) { item in
            let sets = day?.exercises.filter { $0.name == item.name }.flatMap(\.sets).filter { !$0.warmup } ?? []
            ReplaceExerciseSheet(date: date, exercise: item.name, catalog: catalog, history: history,
                                 inPlan: day?.exercises.map(\.name) ?? [], done: sets.filter(\.done).count, total: sets.count) { alt, _ in
                Task { await replace(item.name, with: alt) }
            }
            .task { await loadCatalog() }
        }
        .sheet(isPresented: $changing) {
            GymPlanActionsSheet(date: date, title: day?.planName, cancelled: day?.cancelled == true) { Task { await load() } }
        }
        // Rated or skipped: the workout is done, back to where it was opened.
        .sheet(isPresented: $rating, onDismiss: { dismiss() }) {
            GymRatingSheet(date: date, exercises: day?.exerciseNames ?? [])
        }
        .sheet(isPresented: $ratingDone) {
            GymRatingSheet(date: date, exercises: day?.exerciseNames ?? [])
        }
    }

    @ViewBuilder
    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The planned workout has its own hero (concept K04/017); the label and
            // ⋯ stay for a done one and for a day without a plan.
            if !planned && !showsDone {
                HStack(alignment: .firstTextBaseline) {
                    SectionLabel(text: L10n.tr("Posilovna") + ", " + Fmt.relativeDay(date, today: AppModel.localDate(Date())))
                    Spacer()
                    // Move or cancel the day's session (GymPlanActions.swift).
                    if !model.demo && !showsDone && (day?.cancelled == true || !(day?.exercises.isEmpty ?? true)) {
                        Button { changing = true } label: {
                            Text("Změnit").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.muted)
                        }
                        .accessibilityLabel("Změnit trénink")
                    }
                }
                .padding(.top, 24)
            }
            if loading && day == nil {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            } else if showsDone {
                GymDoneDetail(date: date,
                              day: Binding(get: { day ?? GymDay(date: date, values: [], cancelled: nil) }, set: { day = $0 }),
                              session: doneSession,
                              save: { await save() })
                // Muscles (concept wgym): the share of the session by muscle group.
                if let day, !Self.shares(day, muscles: muscles).isEmpty { doneMuscles(day).padding(.top, 28) }
                // Only a paused workout goes on; a finished one never offers Resume (device test 602).
                if !model.demo, date == AppModel.localDate(Date()), LiveWorkout.shared.running, LiveWorkout.shared.pausedAt != nil {
                    Button {
                        TrainingModeView.resumeOnOpen = date
                        leftForWorkout = true
                        model.push(.trainingMode(date))
                    } label: {
                        Label("Pokračovat v tréninku", systemImage: "play.fill")
                            .font(Typo.bodyStrong).foregroundStyle(Palette.onAccent)
                            .frame(maxWidth: .infinity).frame(height: 54)
                            .background(Palette.green, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 24)
                }
                // A session done live, logged by hand or from the watch can be rated too.
                if !model.demo, !(day?.exerciseNames.isEmpty ?? true) {
                    Button { ratingDone = true } label: {
                        Label("Ohodnotit", systemImage: "hand.thumbsup")
                            .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 24)
                }
                // A done workout is kept or sent on too, without its weights.
                if let day, !day.exercises.isEmpty {
                    let kept = WorkoutTemplate.from(day, minutes: nil)
                    if !kept.isEmpty {
                        SaveWorkoutButton(template: kept).padding(.top, 24)
                        ShareWorkoutButton(template: kept, date: nil, groups: WorkoutSharing.groups(muscles, template: kept)).padding(.top, 10)
                    }
                }
                if !model.demo { doneActions.padding(.top, 18) }
            } else if let day, !day.exercises.isEmpty, overview {
                overviewPage(day)
            } else if let day, !day.exercises.isEmpty {
                plannedDetail(day)
            } else {
                Text(day?.cancelled == true ? "Dnešní posilovna je zrušená." : "Na tento den není posilovna v plánu.")
                    .font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink).padding(.top, 16)
                Picker("Délka", selection: $minutes) {
                    ForEach([30, 45, 60, 75, 90], id: \.self) { Text("\($0) min").tag($0) }
                }
                .pickerStyle(.segmented)
                .padding(.top, 18)
                .task { if !model.demo, extra == nil { extra = (try? await model.api.gymPreferences())?.extraMinutes } }
                if let added = extra?[String(minutes)], added.warmup + (added.cardio ?? 0) + added.stretching > 0 {
                    // The chosen time is the whole session: the routines are inside it (Petr 2026-12-10).
                    Text("Z toho").font(.caption).foregroundStyle(Palette.muted).padding(.top, 10)
                    HStack(spacing: 8) {
                        if added.warmup > 0 { ExtraMinutesPill(text: L10n.f("%@ min rozcvička", String(added.warmup)), color: Palette.amber) }
                        if let cardio = added.cardio, cardio > 0 { ExtraMinutesPill(text: L10n.f("%@ min kardio", String(cardio)), color: Palette.rust) }
                        if added.stretching > 0 { ExtraMinutesPill(text: L10n.f("%@ min protažení", String(added.stretching)), color: Palette.indigo) }
                    }
                    .padding(.top, 4)
                }
                Button { Task { await generate() } } label: {
                    Text(saving ? "Sestavuji…" : "Sestavit trénink").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 50).background(Palette.button, in: Capsule())
                }
                .disabled(saving || model.demo || day?.cancelled == true)
                .padding(.top, 14)
                NavigationLink(value: AppRoute.gymBuilder) {
                    Label("Vybrat partie a sestavit trénink", systemImage: "sparkles").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 46)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                }
                .buttonStyle(.plain)
                .padding(.top, 10)
            }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.red).padding(.top, 12) }
        }
    }

    // MARK: The workout before its start (approved screen training-overview)

    /// Not started and not a past day (that one is logged afterwards in the cards under it).
    private var overview: Bool {
        guard planned, let day else { return false }
        return proposal || (!Self.started(day) && date >= AppModel.localDate(Date()))
    }

    private func overviewPage(_ day: GymDay) -> some View {
        let editable = !proposal && (!model.demo || previewing)
        let reasons = GymWhy.reasons(day.note)
        return GymOverviewPage(day: day, date: date, minutes: wholeMinutes(day), when: overviewDay,
                               load: load, history: history,
                               onEdit: editable ? { Task { await loadCatalog(); reordering = true } } : nil,
                               onReplace: editable ? { alternativesFor = $0 } : nil,
                               onPlan: editable ? { row, kg, reps in
                                   self.day?.plan(row: row, kg: kg, reps: reps)
                                   whole = nil
                                   Task { await save() }
                               } : nil,
                               onTechnique: { technique = $0 }) {
            VStack(spacing: 10) {
                VStack(spacing: 0) {
                    if !reasons.isEmpty { GymOverviewLink(title: L10n.tr("Proč tenhle trénink")) { whyOpen = true } }
                    if !reasons.isEmpty, !model.demo { Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.horizontal, 18) }
                    // Move or cancel the day's session (GymPlanActions.swift).
                    if !model.demo { GymOverviewLink(title: L10n.tr("Změnit trénink")) { changing = true } }
                }
                .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                // The day's workout without weights: kept in Moje tréninky or sent to a friend.
                let kept = WorkoutTemplate.from(day, minutes: nil)
                SaveWorkoutButton(template: kept)
                ShareWorkoutButton(template: kept, date: date, groups: WorkoutSharing.groups(muscles, template: kept))
                // Room for the pinned Start workout.
                Color.clear.frame(height: 84)
            }
        }
    }

    /// The warm-up's, stretching's and cardio's minutes that are on today.
    private func otherMinutes(_ day: GymDay) -> Int {
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        return (parts.before(day) + parts.after(day)).reduce(0) { $0 + parts.minutes($1, day: day) }
    }

    /// The length the Training card shows; the parts' sum without one.
    private func wholeMinutes(_ day: GymDay) -> Int? {
        newMinutes ?? planEntry.minutes ?? day.plannedMinutes.map { $0 + otherMinutes(day) }
    }

    /// Shorten workout and Sections: only for a workout not started.
    private func beforeStart(_ day: GymDay) -> EditExercisesSheet.BeforeStart? {
        guard !Self.started(day) else { return nil }
        return .init(date: date, minutes: wholeMinutes(day), other: otherMinutes(day), whole: $whole)
    }

    /// Another day than today: "Tomorrow at 17:30"; today the page says when it would end.
    private var overviewDay: String? {
        let today = AppModel.localDate(Date())
        guard date != today else { return nil }
        let day = Fmt.capitalized(Fmt.relativeDay(date, today: today))
        // A plan without its own hour comes at midnight ("00:00"): only the day then.
        guard let time = planEntry.time, time != "00:00", let clock = ClockText.format(optional: time) else { return day }
        return L10n.f("%@ v %@", day, clock)
    }

    // MARK: The planned workout under way or logged afterwards (concept K04/017)

    @ViewBuilder
    private func plannedDetail(_ day: GymDay) -> some View {
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        // Sets tick once the workout is under way, and on a past day (logged afterwards,
        // no live workout for it); today's plan before the start is only to look at.
        let started = Self.started(day) || date < AppModel.localDate(Date())
        ScrollViewReader { proxy in
            VStack(alignment: .leading, spacing: 0) {
                hero(day, parts)
                    .padding(.top, 8)
                if let line = GymWhy.coachLine(GymWhy.reasons(day.note)) {
                    Button { whyOpen = true } label: {
                        HStack(alignment: .center, spacing: 10) {
                            Text(verbatim: line).font(Typo.body).foregroundStyle(Palette.ink)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 4)
                            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                                .accessibilityHidden(true)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .frame(minHeight: 44)
                    .accessibilityHint(L10n.tr("Proč tenhle trénink"))
                    .padding(.top, 14)
                }
                GymPartsCard(day: day, date: date, total: planEntry.minutes,
                             onExercises: { withMotion(.snappy) { proxy.scrollTo(Self.exercisesID, anchor: .top) } },
                             onEditExercises: !proposal && (!model.demo || previewing) ? { Task { await loadCatalog(); reordering = true } } : nil)
                    .padding(.top, 22)
                // One Edit for the workout (D-TRENINK-12): the exercises' order is in its Edit.
                SectionLabel(text: "Cviky")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 26)
                .id(Self.exercisesID)
                GymExerciseCards(day: day) { card(day, $0, started: started) }
                    .padding(.top, 8)
                if !proposal && (!model.demo || previewing) {
                    Button { Task { await loadCatalog(); adding = true } } label: {
                        Text(verbatim: "+ " + L10n.tr("Přidat cvik")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            .frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 6)
                }
                if !muscles.isEmpty { GymWorkedCard(load: load).padding(.top, 22) }
                // Sets ticked here: finished here. While the live workout runs it finishes there
                // (finishing here would leave its Apple Health workout running).
                if started && !LiveWorkout.shared.running {
                    PrimaryButton(title: L10n.tr("Dokončit trénink"), busy: finishing) {
                        Task { await finish() }
                    }
                    .disabled(finishing)
                    .padding(.top, 24)
                }
                // The day's workout without weights: kept in Moje tréninky or sent to a friend.
                let kept = WorkoutTemplate.from(day, minutes: nil)
                SaveWorkoutButton(template: kept).padding(.top, 24)
                ShareWorkoutButton(template: kept, date: date, groups: WorkoutSharing.groups(muscles, template: kept)).padding(.top, 10)
                // Move or cancel the day's session (GymPlanActions.swift).
                if !model.demo {
                    Button { changing = true } label: {
                        Text("Změnit trénink").font(Typo.bodyStrong).foregroundStyle(Palette.muted)
                            .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 6)
                }
                // Room for the pinned Start workout (52 pt and its fade).
                Color.clear.frame(height: 84)
            }
        }
    }

    private static let exercisesID = "gym-exercises"

    /// What the page fades into under the pinned button.
    private var pinned: Color { overview ? TrainingLook.paper : Palette.background }

    /// A set ticked: the workout is under way.
    static func started(_ day: GymDay) -> Bool { day.exercises.contains { $0.sets.contains(where: \.done) } }

    /// The sport's disc, the name in serif, "Today at 17:30, 45 min, about 4.2 strain".
    private func hero(_ day: GymDay, _ parts: GymDayParts) -> some View {
        WorkoutHero(sport: "strength", title: day.planName ?? L10n.tr("Silový trénink"), line: heroLine(day, parts))
    }

    /// A done workout's changes, quiet under it (no "…" menu): another kind of
    /// activity (Crossfit, HIIT…), its calories, apart from the plan, delete.
    @ViewBuilder private var doneActions: some View {
        if let typeTarget, let editTarget {
            VStack(spacing: 0) {
                quietAction("Změnit typ aktivity") { changingType = true }
                if !editTarget.app { quietAction("Upravit kalorie") { editingKcal = true } }
                // Paired with the day's gym plan or a plan: apart again, the activity stays.
                if doneSession?.unpairTarget != nil { quietAction("Odpárovat od plánu") { unpairing = true } }
                quietAction("Smazat aktivitu", color: Palette.red) { deleting = true }
            }
            .frame(maxWidth: .infinity)
            .sheet(isPresented: $changingType) {
                ActivityTypeSheet(activityId: typeTarget.id, current: typeTarget.type, source: typeTarget.source) { dismiss() }
            }
            .activityEditing(id: editTarget.id, title: day?.planName ?? doneSession?.title ?? L10n.tr("Posilovna"),
                             kcal: doneSession?.kcal, edited: doneSession?.kcalEdited == true,
                             deleting: $deleting, editingKcal: $editingKcal) { dismiss() }
            .activityUnpairing(session: doneSession, asking: $unpairing) { dismiss() }
        }
    }

    private func quietAction(_ title: LocalizedStringKey, color: Color = Palette.muted, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(Typo.small.weight(.medium)).foregroundStyle(color)
                .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func heroLine(_ day: GymDay, _ parts: GymDayParts) -> String {
        let today = AppModel.localDate(Date())
        var words: [String] = []
        let when = Fmt.capitalized(Fmt.relativeDay(date, today: today))
        let plan = planEntry
        // A plan without its own hour comes at midnight ("00:00"): only the day then.
        if let time = plan.time, time != "00:00", let clock = ClockText.format(optional: time) {
            words.append(L10n.f("%@ v %@", when, clock))
        } else {
            words.append(when)
        }
        // The length the Training card shows; the parts' sum without one.
        let extra = (parts.before(day) + parts.after(day)).reduce(0) { $0 + parts.minutes($1, day: day) }
        if let minutes = plan.minutes ?? day.plannedMinutes.map({ $0 + extra }) { words.append(Fmt.duration(minutes)) }
        if let strain = plan.strain { words.append(L10n.f("asi %@ námahy", Fmt.decimal(strain, digits: 1))) }
        return words.joined(separator: ", ")
    }

    /// The day's gym session in Training: its hour and its strain estimate.
    private var planEntry: (time: String?, strain: Double?, minutes: Int?) {
        if proposal { return (nil, nil, proposalMinutes) }
        let training = model.training
        let cards = (training?.todaySessions ?? []) + [training?.next].compactMap { $0 }
        let card = cards.first { $0.date == date && $0.sport == "strength" }
        let week = training?.sessions?.first { $0.date == date && $0.sport == "strength" && $0.status != "done" }
        return (card?.time ?? week?.time, card?.strain, card?.minutes ?? week?.minutes)
    }

    /// The muscle groups by how hard they work, each once ("Chest", "Back", "Triceps"),
    /// as the concept names them: not every head of the shoulder.
    /// Each muscle group's share of a done session, in percent, biggest first:
    /// the done work sets of each exercise times how much it works the muscle.
    static func shares(_ day: GymDay, muscles: [String: [String: Double]]) -> [(name: String, percent: Double)] {
        var groups: [String: Double] = [:]
        for exercise in day.exercises {
            let sets = Double(exercise.sets.filter { $0.work && $0.done && $0.side != "P" }.count)
            guard sets > 0 else { continue }
            for (muscle, weight) in muscles[exercise.name] ?? [:] {
                let g = group[muscle].map { L10n.tr($0) } ?? BodyFigure.label(muscle)
                groups[g, default: 0] += sets * weight
            }
        }
        let total = groups.values.reduce(0, +)
        guard total > 0 else { return [] }
        return groups.map { (name: $0.key, percent: $0.value / total * 100) }
            .sorted { $0.percent == $1.percent ? $0.name < $1.name : $0.percent > $1.percent }
    }

    /// Muscles of a done session (concept wgym): the figure shaded by share,
    /// then the biggest groups with their share of the whole session.
    private func doneMuscles(_ day: GymDay) -> some View {
        let all = Self.shares(day, muscles: muscles)
        let shares = Array(all.prefix(6))
        let top = max(shares.first?.percent ?? 1, 1)
        // The figure shows the listed groups, shaded as their rows (the same share, one hue).
        let shaded = Dictionary(uniqueKeysWithValues: Self.group.compactMap { muscle, name in
            shares.first { $0.name == name }.map { (muscle, $0.percent / top) }
        })
        let region = Self.region(all)
        return VStack(alignment: .leading, spacing: 8) {
            SectionLabel(text: "Zapojené svaly")
            VStack(alignment: .leading, spacing: 0) {
                if let region {
                    HStack(spacing: 14) {
                        ZStack {
                            Circle().stroke(Palette.track, lineWidth: 6)
                            Circle().trim(from: 0, to: region.percent / 100)
                                .stroke(Palette.rust, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                            Text(verbatim: Fmt.int(region.percent)).font(Typo.number(20)).foregroundStyle(Palette.ink)
                        }
                        .frame(width: 60, height: 60)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: region.name).font(Typo.heading(26)).foregroundStyle(Palette.ink)
                            Text(verbatim: L10n.f("%@ zátěže tohoto tréninku: %@", Fmt.int(region.percent) + Fmt.percentSign, region.groups))
                                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .accessibilityElement(children: .combine)
                    .padding(.bottom, 16)
                }
                BodyMap(load: shaded, height: 200, share: true).padding(.bottom, 12)
                SectionLabel(text: "Podle svalu, podíl z celého tréninku").padding(.bottom, 4)
                ForEach(Array(shares.enumerated()), id: \.element.name) { index, share in
                    let shade = Palette.rust.opacity(0.3 + 0.7 * share.percent / top)
                    HStack(spacing: 10) {
                        RoundedRectangle(cornerRadius: 3, style: .continuous).fill(shade).frame(width: 10, height: 10)
                        Text(verbatim: share.name).font(Typo.body).foregroundStyle(Palette.ink)
                            .frame(width: 118, alignment: .leading).lineLimit(1).minimumScaleFactor(0.8)
                        GeometryReader { geo in
                            ZStack(alignment: .leading) {
                                Capsule().fill(Palette.track)
                                Capsule().fill(shade).frame(width: max(4, geo.size.width * share.percent / top))
                            }
                        }
                        .frame(height: 6)
                        NumberText(value: share.percent < 1 ? "<1" : Fmt.int(share.percent), unit: "%", size: 18)
                            .frame(width: 52, alignment: .trailing)
                    }
                    .frame(minHeight: 42)
                    .overlay(alignment: .top) { if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(18)
            .cardSurface(cornerRadius: 20)
            Text("Podíl zátěže tréninku podle svalu, odhadnutý ze zapsaných sérií. Čím sytější barva, tím větší podíl.")
                .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
        }
    }

    /// The body part with most of a done session's load (concept wgym's "70 Legs"):
    /// legs, core or upper body, its share and its biggest groups in words.
    static func region(_ shares: [(name: String, percent: Double)]) -> (name: String, percent: Double, groups: String)? {
        let legs = Set(["Stehna", "Zadní stehna", "Hýždě", "Lýtka"].map { L10n.tr($0) })
        let core = L10n.tr("Střed těla")
        func part(_ name: String) -> String { legs.contains(name) ? "Nohy" : name == core ? "Střed těla" : "Horní část těla" }
        var parts: [String: Double] = [:]
        for share in shares { parts[part(share.name), default: 0] += share.percent }
        guard let best = parts.max(by: { $0.value < $1.value }), best.value > 0 else { return nil }
        let list = ListFormatter()
        list.locale = Fmt.locale
        let names = shares.filter { part($0.name) == best.key }.prefix(3).map { $0.name.inSentence }
        return (L10n.tr(best.key), best.value, list.string(from: names) ?? names.joined(separator: ", "))
    }

    static func names(_ load: [String: Double]) -> [String] {
        var groups: [String: Double] = [:]
        for (muscle, value) in load { let g = group[muscle].map { L10n.tr($0) } ?? BodyFigure.label(muscle); groups[g] = max(groups[g] ?? 0, value) }
        return groups.sorted { $0.value == $1.value ? $0.key < $1.key : $0.value > $1.value }.map(\.key)
    }

    /// Translated when read, not once: the names stayed in the language the app had at their first use (667 check).
    private static let group: [String: String] = [
        "chest": "Hrudník", "upper_back": "Záda", "lats": "Záda", "lower_back": "Záda", "traps": "Záda",
        "front_delts": "Ramena", "side_delts": "Ramena", "rear_delts": "Ramena", "biceps": "Biceps", "triceps": "Triceps",
        "forearms": "Předloktí", "abs": "Střed těla", "obliques": "Střed těla", "hips": "Hýždě", "quads": "Stehna",
        "hamstrings": "Zadní stehna", "calves": "Lýtka"
    ]

    /// The proposal's history and worked muscles; the plan itself stays the proposal's.
    private func loadForProposal() async {
        guard !model.demo else { history = DemoGymHistory.history; return }
        let names = day?.exercises.map(\.name) ?? []
        if !names.isEmpty { muscles = (try? await model.api.gymMuscles(names: names)) ?? [:] }
        history = await model.gymHistory()
    }

    private func confirmPill(_ confirm: @escaping () -> Void) -> some View {
        Button { confirm(); dismiss() } label: {
            Text(verbatim: L10n.pick("Potvrdit trénink", "Confirm workout"))
        }
        .buttonStyle(TrainingMainButton())
        .accessibilityIdentifier("gym.proposal-confirm")
        .padding(.horizontal, 16)
        .padding(.top, 28)
        .padding(.bottom, 12)
        .background(LinearGradient(colors: [pinned.opacity(0), pinned], startPoint: .top, endPoint: .init(x: 0.5, y: 0.45)))
    }

    /// Start workout (today) or Resume workout (the live workout still running), pinned.
    @ViewBuilder
    private func startPill(_ day: GymDay) -> some View {
        if date < AppModel.localDate(Date()) && day.cancelled != true {
            // A plan of a past day nothing was done for (missed): its pill moves it (Petr 2026-11-22).
            Button { changing = true } label: {
                Text(verbatim: L10n.tr("Přesunout trénink")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .frame(maxWidth: .infinity).frame(height: 52)
                    .background(Palette.button, in: Capsule())
                    .shadow(color: .black.opacity(0.22), radius: 10, y: 6)
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("gym.move-missed")
            .padding(.horizontal, 16)
            .padding(.top, 28)
            .padding(.bottom, 12)
            .background(LinearGradient(colors: [pinned.opacity(0), pinned], startPoint: .top, endPoint: .init(x: 0.5, y: 0.45)))
        } else if date == AppModel.localDate(Date()) {
            // Resume only while the live workout runs (paused or not), never after it is finished.
            let resume = LiveWorkout.shared.running
            NavigationLink(value: AppRoute.trainingMode(date)) {
                Text(verbatim: L10n.tr(resume ? "Pokračovat v tréninku" : "Začít trénink"))
            }
            .buttonStyle(TrainingMainButton())
            // Start workout opens with 3, 2, 1 and starts (concept 08); a started one goes on.
            .simultaneousGesture(TapGesture().onEnded {
                if resume { TrainingModeView.resumeOnOpen = date } else { TrainingModeView.startOnOpen = date }
                leftForWorkout = true
            })
            .padding(.horizontal, 16)
            .padding(.top, 28)
            .padding(.bottom, 12)
            // The page fades out under the pill, so the last row never sits behind it unreadable.
            .background(LinearGradient(colors: [pinned.opacity(0), pinned], startPoint: .top, endPoint: .init(x: 0.5, y: 0.45)))
        }
    }

    private func loadCatalog() async {
        guard catalog.isEmpty, !model.demo else { return }
        catalog = (try? await model.api.gymExercises()) ?? []
    }

    /// An exercise added from the library: its sets as the coach suggests.
    private func add(_ name: String) async {
        guard var next = day else { return }
        let suggestion = GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { $0.name == name })
        next.appendExercise(name, suggestion: suggestion, sides: GymSides.oneSided(name))
        day = next
        await save()
        if !model.demo, let names = day?.exercises.map(\.name) {
            muscles = (try? await model.api.gymMuscles(names: names)) ?? muscles
        }
    }

    private func card(_ day: GymDay, _ exercise: GymExercise, started: Bool) -> some View {
        // The exercise's place in the plan (the cards may be regrouped by superset).
        let offset: Int? = day.exercises.firstIndex { $0.id == exercise.id }
        let add: (() -> Void)? = offset.map { (at: Int) -> () -> Void in { Task { await addSet(at: at) } } }
        let remove: ((GymSet) -> Void)? = offset.map { (_: Int) -> (GymSet) -> Void in { set in Task { await deleteSet(set) } } }
        return ExerciseCard(exercise: exercise,
                            failure: Set(exercise.sets.map { $0.row }.filter { day.isToFailure(row: $0) }),
                            last: history.last(exercise.name, before: date),
                            started: started,
                            onSet: { set, kg, reps, rpe in Task { await record(set, kg: kg, reps: reps, rpe: rpe) } },
                            onUndo: { set in Task { await undo(set) } },
                            onIntensity: { set in intensityFor = SetRef(id: set.row) },
                            onTechnique: { technique = exercise.name },
                            onAlternatives: proposal ? nil : { alternativesFor = exercise.name },
                            onAddSet: add,
                            onRemoveSet: remove)
    }

    /// quiet: read again behind what shows, no spinner (back from the workout).
    private func load(quiet: Bool = false) async {
        if model.demo { day = DemoData.gym; history = DemoGymHistory.history; loading = false; return }
        if !quiet { loading = true }
        defer { loading = false }
        do {
            day = try await model.gymDay(date: date)
            if let loaded = day, !doneMode { doneMode = Self.isDone(loaded, date: date) }
            if let names = day?.exercises.map(\.name), !names.isEmpty {
                muscles = (try? await model.api.gymMuscles(names: names)) ?? [:]
            }
            history = await model.gymHistory()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func save() async {
        guard let day, !model.demo else { return }
        saving = true
        defer { saving = false }
        do {
            try await model.saveGym(day, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription)
        }
    }

    private func record(_ set: GymSet, kg: String, reps: String, rpe: String) async {
        day?.complete(row: set.row, kg: kg, reps: reps, rpe: rpe)
        await save()
    }

    private func pickIntensity(_ row: Int, _ letter: String) async {
        if letter == "D" {
            day?.addDrop(after: row)
        } else if day?.exercises.flatMap(\.sets).first(where: { $0.row == row })?.drop != true {
            day?.setIntensity(row: row, letter)
        }
        await save()
    }

    private func undo(_ set: GymSet) async {
        day?.undo(row: set.row)
        await save()
    }

    /// One set more, like the last one.
    private func addSet(at offset: Int) async {
        day?.addSet(at: offset)
        await save()
    }

    /// The set swiped away, just that one (with its drop sets).
    private func deleteSet(_ set: GymSet) async {
        day?.deleteSet(row: set.row)
        await save()
    }

    /// Everything ticked is saved already; the last save goes out, the week
    /// shows the session done, then the rating.
    private func finish() async {
        finishing = true
        defer { finishing = false }
        await save()
        guard error == nil else { return }
        if !model.demo { await model.refreshTraining() }
        rating = true
    }

    private func replace(_ exercise: String, with alt: GymAlternative) async {
        let before = day
        whole = nil
        day?.replace(exercise: exercise, with: alt.name, kg: alt.kg.flatMap { $0 > 0 ? GymCoach.kgText($0) : nil }, note: alt.note ?? "", reps: alt.reps?.string,
            isolation: alt.isolation, warmup: alt.warmup)
        await save()
        await load()
        if let before, error == nil { withMotion(.snappy) { swapUndo = GymSwapUndo(from: exercise, to: alt.name, before: before, after: day) } }
    }

    /// "Front squat instead of Back squat" with Undo over Start workout; gone after a few seconds.
    private func undoSwapStrip(_ undo: GymSwapUndo) -> some View {
        HStack(spacing: 8) {
            Text(verbatim: L10n.f("Nahrazeno: %@ místo %@", ExerciseCatalog.shownName(undo.to), ExerciseCatalog.shownName(undo.from)))
                .font(Typo.small).foregroundStyle(Palette.muted).lineLimit(2)
            Spacer(minLength: 8)
            Button {
                withMotion(.snappy) { swapUndo = nil }
                day = undo.before
                Task { await save(); await load() }
            } label: {
                Text(verbatim: L10n.tr("Vrátit")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 14).frame(minHeight: 36)
                    .tapTarget(width: 44, height: 36)
                    .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
            }
            .buttonStyle(.plain)
            .tapTarget(width: 44, height: 44)
            .accessibilityLabel(L10n.f("Vrátit výměnu, zpět na %@", ExerciseCatalog.shownName(undo.from)))
        }
        .padding(.leading, 16).padding(.trailing, 6).padding(.vertical, 4)
        .cardSurface(cornerRadius: 22)
        .padding(.horizontal, 16)
        .transition(.opacity)
        .task(id: undo.id) {
            try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? 20 : TrainingModeView.undoRemoveSeconds))
            if swapUndo?.id == undo.id { withMotion(.snappy) { swapUndo = nil } }
        }
    }

    private func generate() async {
        saving = true
        defer { saving = false }
        do {
            try await model.api.generateGym(date: date, minutes: minutes)
            await load()
            await model.refreshTraining()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// A day's exercises as cards in order, a superset's together: a pair clasped as
/// in the live workout (violet edges, "Superset A" on the seam), more under their
/// mark. The planned detail and the builder's proposal (GymBuilderView) share it.
struct GymExerciseCards<Card: View>: View {
    let day: GymDay
    @ViewBuilder let card: (GymExercise) -> Card

    var body: some View {
        let all = day.exercises
        let list: [KeyedExercise] = ExerciseOrder.grouped(all.map { $0.superset }).map { KeyedExercise(all, at: $0) }
        let groups: [String?] = list.map { $0.exercise.superset }
        VStack(spacing: 12) {
            ForEach(ExerciseOrder.runs(groups), id: \.lowerBound) { (run: Range<Int>) in
                let items = Array(list[run])
                if let letter = ExerciseOrder.letter(groups[run.lowerBound]), items.count == 2 {
                    LiveSupersetClasp(letter: letter) {
                        card(items[0].exercise)
                    } second: {
                        card(items[1].exercise)
                    }
                } else if let letter = ExerciseOrder.letter(groups[run.lowerBound]) {
                    SupersetGroup(letter: letter, spacing: 12) {
                        ForEach(items, id: \.key) { (item: KeyedExercise) in card(item.exercise) }
                    }
                } else {
                    ForEach(items, id: \.key) { (item: KeyedExercise) in card(item.exercise) }
                }
            }
        }
    }

    /// An exercise named by its name and which time it comes in the plan, not by
    /// its first row (GymExercise.id): a set added or removed in an exercise above
    /// moves the rows, and the weights typed here must stay.
    private struct KeyedExercise {
        let key: String
        let exercise: GymExercise
        init(_ all: [GymExercise], at index: Int) {
            exercise = all[index]
            key = exercise.name + "#" + String(all[..<index].filter { $0.name == all[index].name }.count)
        }
    }
}

/// What you'll work: the figure, the Primary muscles filled, the Secondary
/// outlined. The planned detail and the builder's proposal share it.
struct GymWorkedCard: View {
    let load: [String: Double]
    /// Off in its own sheet, which has the title.
    var titled = true

    var body: some View {
        let primary = GymSessionView.names(load.filter { $0.value >= BodyMap.primary })
        // A group already primary (one of its muscles) is not secondary again.
        let secondary = GymSessionView.names(load.filter { $0.value >= BodyMap.secondary && $0.value < BodyMap.primary }).filter { !primary.contains($0) }
        VStack(alignment: .leading, spacing: 8) {
            if titled { SectionLabel(text: "Co procvičíš") }
            VStack(alignment: .leading, spacing: 12) {
                BodyMap(load: load, height: 200)
                if !primary.isEmpty { muscleTags("Hlavně", primary, filled: true) }
                if !secondary.isEmpty { muscleTags("Pomocně", secondary, filled: false) }
            }
            .padding(18)
            .cardSurface(cornerRadius: 20)
        }
    }

    private func muscleTags(_ title: String, _ names: [String], filled: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                // The figure's colours: rust for primary, amber for secondary.
                Circle().fill(filled ? Palette.rust : Palette.amberBar).frame(width: 7, height: 7)
                Text(L10n.tr(title)).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            FlowLayout(spacing: 6) {
                ForEach(names, id: \.self) { name in
                    Text(verbatim: name).font(Typo.caption.weight(filled ? .semibold : .medium)).foregroundStyle(filled ? Palette.ink : Palette.muted)
                        .padding(.horizontal, 13).frame(minHeight: 32)
                        .background(filled ? Palette.rust.opacity(0.16) : .clear, in: Capsule())
                        .overlay { if !filled { Capsule().stroke(Palette.amberBar.opacity(0.7), lineWidth: 1.5) } }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct Named: Identifiable {
    let name: String
    var id: String { name }
}

extension GymSessionView {
    /// The exercise sheet with this workout's plan: "4 × 5–8, 52.5 kg", and its
    /// sets and reps for History's Next time (611.1: 2 sets against the plan's 4).
    fileprivate func techniqueSheet(_ name: String) -> some View {
        let planned = day?.exercises.first { $0.name == name }
        let work = planned?.sets.filter(\.work) ?? []
        return TechniqueSheet(exercise: name, replace: { Task { try? await Task.sleep(for: .milliseconds(450)); alternativesFor = name } },
                              plan: planned.map(ExerciseCard.summary), planSets: work.isEmpty ? nil : work.count,
                              planReps: work.first?.plannedReps, rates: false)
    }
}

struct ExerciseCard: View {
    let exercise: GymExercise
    /// The rows of the sets that go to failure.
    var failure: Set<Int> = []
    /// The exercise last time (GymHistory), for Minule.
    var last: GymHistory.Session? = nil
    /// The workout is under way (a set ticked): the set at hand is marked and
    /// ticks; before that the sets are the plan to look at (concept K04/017).
    var started = true
    var onSet: (GymSet, String, String, String) -> Void
    var onUndo: (GymSet) -> Void
    /// The letter tapped: how hard the set was (IntensitySheet).
    var onIntensity: ((GymSet) -> Void)? = nil
    var onTechnique: () -> Void
    /// nil: no swap (a coach proposal, swapped from its card in the chat).
    var onAlternatives: (() -> Void)? = nil
    var onAddSet: (() -> Void)? = nil
    var onRemoveSet: ((GymSet) -> Void)? = nil
    /// Cards start folded (Petr 2026-11-16); the sets unfold under the name.
    @State var open = false
    /// Under SwipeToDelete (the builder): the lift that ends a swipe opens nothing.
    @Environment(\.swipeTapGate) private var gate
    @State private var kg = ""
    @State private var reps = ""

    /// The note the server gives the first set of an exercise it has no weight for
    /// (strength-generator.js TEST_SET_NOTE).
    static func isTestSet(_ note: String) -> Bool { note.hasPrefix("zkušební série") || note.hasPrefix("test set") }

    /// "4 × 6–8, 62.5 kg" or "3 × 45 s, body weight": the work sets, their
    /// reps and the first one's weight.
    static func summary(_ exercise: GymExercise) -> String {
        let work = exercise.sets.filter(\.work)
        guard let first = work.first else { return L10n.plural("%lld sérií", exercise.sets.count) }
        let reps = Fmt.range(first.plannedReps ?? first.reps ?? "")
        let count = reps.isEmpty ? L10n.plural("%lld sérií", work.count) : "\(work.count) × " + reps
        let pounds = LiftUnits.pounds(exercise.name)
        // 0 kg is body weight ("Decline Sit-Up 3 × 10–15, 0 kg", 611.1).
        let kg = (first.plannedKg ?? first.kg).flatMap { (LiftWeight.number($0) ?? 0) > 0 ? $0 : nil }
        let weight = LiftWeight.shown(kg, machineLb: pounds).map { $0 + " " + LiftWeight.unit(machineLb: pounds) }
        return count + ", " + (weight ?? L10n.tr("vlastní váha"))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 4) {
                Button { tapped { withMotion(.snappy) { open.toggle() } } } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(exercise.name).font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(2)
                        Text(verbatim: started ? L10n.plural("%lld/%lld sérií", exercise.doneCount, exercise.workCount) : Self.summary(exercise))
                            .font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr(open ? "Sbalí cvik" : "Otevře cvik"))
                if let onAlternatives { round("arrow.up.arrow.down", label: "Nahradit cvik", action: onAlternatives) }
                round("info", label: "Technika", action: onTechnique)
                Button { tapped { withMotion(.snappy) { open.toggle() } } } label: {
                    Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(Palette.faint)
                        .frame(width: 28, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHidden(true)
            }
            .padding(.leading, 14).padding(.trailing, 6).padding(.vertical, 4)
            if open {
                VStack(alignment: .leading, spacing: 6) {
                    if !failure.isEmpty { GymTag.failure }
                    // No weight to start from (an exercise the app doesn't know): the test set's advice.
                    if let first = exercise.sets.first(where: { !$0.warmup }), !first.done, let note = first.note, Self.isTestSet(note) {
                        Text(Fmt.capitalized(note)).font(Typo.caption).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    // The same rows as Režim tréninku (GymSetRow): one way to log a set.
                    VStack(spacing: 2) {
                        // The unit of this exercise (LiftUnits): "lb" over a machine in pounds.
                        GymSetTableHeader(pounds: LiftUnits.pounds(exercise.name), planOnly: !started)
                        // By place in the exercise: rows renumbered elsewhere keep what is typed.
                        ForEach(Array(exercise.sets.enumerated()), id: \.offset) { _, set in
                            // Swiped left: just this set goes away.
                            row(set, current: started ? exercise.sets.first { !$0.done } : nil)
                                .modifier(SwipeToDelete(enabled: onRemoveSet != nil) { onRemoveSet?(set) })
                        }
                    }
                    // Fixed columns: past xLarge the "Last time" column is left too narrow on a 402 pt iPhone.
                    .dynamicTypeSize(...DynamicTypeSize.xLarge)
                    .padding(.horizontal, -4)
                    if let onAddSet {
                        Button(action: onAddSet) {
                            Text(verbatim: "+ " + L10n.tr("Přidat sérii")).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.muted)
                                .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 14).padding(.bottom, 6)
                .transition(.opacity)
            }
        }
        .cardSurface(cornerRadius: 16)
    }

    private func tapped(_ action: () -> Void) {
        if gate?.lets ?? true { action() }
    }

    private func round(_ systemImage: String, label: String, action: @escaping () -> Void) -> some View {
        Button { tapped(action) } label: {
            Image(systemName: systemImage).font(.footnote.weight(.semibold)).foregroundStyle(Palette.secondary)
                .frame(width: 32, height: 32).background(Palette.track, in: Circle())
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }

    private func row(_ s: GymSet, current: GymSet?) -> GymSetRow {
        let phase: GymSetRow.Phase = s.done ? .done : (s.row == current?.row ? .current : .next)
        // Before the start the plan is only to look at: no effort letter, no tick.
        let pick = started ? onIntensity : nil
        return GymSetRow(label: s.warmup ? (s.side == "P" ? "" : "W") : s.drop ? "↳" : s.side == "P" ? "" : s.number, side: s.side,
                         lastTime: GymSessionMath.lastTime(s, in: exercise, last: last),
                         kg: LiftWeight.shown(s.done ? s.kg : s.plannedKg, machineLb: LiftUnits.pounds(exercise.name)) ?? "",
                         reps: Fmt.range((s.done ? s.reps : s.plannedReps) ?? ""),
                         state: phase, kgText: $kg, repsText: $reps, repsHint: s.plannedReps.map(Fmt.range),
                         drop: s.drop, intensity: s.done ? s.intensity ?? GymIntensity.from(rpe: s.rpe) : s.intensity, planned: !s.done,
                         onIntensity: pick == nil ? nil : { pick?(s) }, planOnly: !started) {
            switch phase {
            case .done: onUndo(s)
            case .current:
                onSet(s, kgValue(kg, s.plannedKg), value(reps, firstNumber(s.plannedReps)), "")
                kg = ""
                reps = ""
            case .next: break
            }
        }
    }

    /// Typed in the chosen unit (kg or lb, also this machine's lb), recorded in kg:
    /// 85 typed on a machine in pounds was saved as 85 kg (audit pestrosti 2026-11-30, chyba 4).
    private func kgValue(_ typed: String, _ planned: String?) -> String {
        let t = typed.trimmingCharacters(in: .whitespaces), pounds = LiftUnits.pounds(exercise.name)
        // The planned weight taken as shown: on a machine in pounds the shown 85 lb, not the plan's 37.5 kg.
        if t.isEmpty { return pounds ? LiftWeight.shown(planned, machineLb: true).map { LiftWeight.kgText($0, machineLb: true) } ?? "" : planned ?? "" }
        return LiftWeight.kgText(t, machineLb: pounds)
    }

    private func value(_ typed: String, _ planned: String?) -> String {
        let t = typed.trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? (planned ?? "") : t.replacingOccurrences(of: ",", with: ".")
    }

    /// "8-10" → "10" is too optimistic; the lower end is what was planned for sure.
    private func firstNumber(_ text: String?) -> String? {
        guard let text else { return nil }
        let digits = text.prefix { $0.isNumber }
        return digits.isEmpty ? nil : String(digits)
    }
}

/// The one exercise sheet (concept a-knihovna 039) wherever an exercise opens:
/// Like and Dislike (from the library) and Swap, then How to (photos, video, muscles, steps) and
/// History (records and sessions), and Remove from workout in a workout.
struct TechniqueSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let exercise: String
    /// "Nahradit": only where the exercise can be swapped (a generated workout,
    /// a plan, Režim tréninku). The sheet closes first, then this runs.
    var replace: (() -> Void)?
    /// Under the name: "4 × 6–8, 62.5 kg" of the workout or the library.
    var plan: String?
    /// The same plan's work sets and reps ("6-8") for History's Next time.
    var planSets: Int?
    var planReps: String?
    /// The history when the caller has it; loaded here otherwise.
    var history: GymHistory?
    /// In a running workout: History without "Next time".
    var inWorkout: Bool
    /// Like and Dislike belong to the exercise library, not to a workout (Petr 2026-12-22).
    var rates: Bool
    /// "Odebrat z tréninku": only in a workout, for an exercise with sets left.
    var remove: (() -> Void)?
    @State private var technique: GymTechnique?
    @State private var fetched: GymHistory?
    @State private var error: String?
    /// 0: how it's done, 1: the history.
    @State private var page: Int
    /// The technique video playing over the card (617 review p9).
    @State private var playing = false
    @State private var confirmRemove = false
    @State private var writingNote = false
    /// The thumb: true, false or nil, saved at once (src/exercise-feedback.js).
    @State private var liked: Bool?
    @Environment(\.dynamicTypeSize) private var textSize

    init(exercise: String, replace: (() -> Void)? = nil, showHistory: Bool = false, plan: String? = nil,
         planSets: Int? = nil, planReps: String? = nil,
         history: GymHistory? = nil, inWorkout: Bool = false, rates: Bool = true, remove: (() -> Void)? = nil) {
        self.exercise = exercise
        self.replace = replace
        self.plan = plan
        self.planSets = planSets
        self.planReps = planReps
        self.history = history
        self.inWorkout = inWorkout
        self.rates = rates
        self.remove = remove
        _page = State(initialValue: showHistory ? 1 : 0)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                // The largest text: Close over the name, so the name keeps the whole line.
                if textSize.isAccessibilitySize {
                    close.frame(maxWidth: .infinity, alignment: .trailing)
                    name
                } else {
                    HStack(alignment: .firstTextBaseline) { name; Spacer(); close }
                }
                if let plan = plan?.nilIfBlank {
                    Text(verbatim: plan).font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 24)
            if rates || replace != nil { taste.padding(.horizontal, PageGrid.margin) }
            Picker("Zobrazit", selection: $page) {
                Text("Technika").tag(0)
                Text("Historie").tag(1)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, PageGrid.margin)
            TabView(selection: $page) {
                PageScroll { howTo.padding(.horizontal, PageGrid.margin).padding(.bottom, 24) }.tag(0)
                PageScroll { historyPage.padding(.horizontal, PageGrid.margin).padding(.bottom, 24) }.tag(1)
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if remove != nil {
                Button { confirmRemove = true } label: {
                    Text("Odebrat z tréninku").font(Typo.bodyStrong).foregroundStyle(Palette.rust)
                        .frame(maxWidth: .infinity).frame(minHeight: 48)
                        .background(Palette.card, in: Capsule())
                        .overlay { Capsule().stroke(Palette.cardEdge, lineWidth: 1) }
                }
                .buttonStyle(.plain)
                .padding(.horizontal, PageGrid.margin).padding(.top, 8).padding(.bottom, 8)
                .background(Palette.background)
            }
        }
        .confirmationDialog(L10n.f("Odebrat %@ z tréninku?", exercise), isPresented: $confirmRemove, titleVisibility: .visible) {
            Button("Odebrat", role: .destructive) {
                dismiss()
                remove?()
            }
        } message: {
            Text("Hotové série zůstanou uložené.")
        }
        .presentationDetents([.large])
        .presentationBackground(Palette.sheet)
        .sheet(isPresented: $writingNote) { ExerciseNoteSheet(exercise: exercise) }
        .fullScreenCover(isPresented: $playing) {
            if let id = videoId { ExerciseVideoPlayer(id: id) }
        }
        .task {
            if history == nil { fetched = await model.gymHistory() }
        }
        .task { await MuscleModelStore.shared.load(api: model.demo ? nil : model.api) }
        .task {
            await ExerciseNotes.shared.load(api: model.api, demo: model.demo)
            guard !model.demo else { error = "V ukázce se technika nenačítá."; return }
            do {
                technique = try await model.api.gymTechnique(exercise: exercise)
                liked = technique?.liked
            } catch { self.error = error.localizedDescription }
        }
    }

    /// Historie: the same records and sessions as the history sheet.
    @ViewBuilder private var historyPage: some View {
        if let all = history ?? fetched {
            ExerciseHistorySheet(name: exercise, exercise: all.exercise(exercise), inWorkout: inWorkout, embedded: true,
                                 planSets: planSets, planReps: planReps)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    private var name: some View {
        Text(exercise).font(Typo.heading(28, relativeTo: .title2)).foregroundStyle(Palette.ink)
            // Always the whole name: the pages under it give way, not the title.
            .fixedSize(horizontal: false, vertical: true)
            .dynamicTypeSize(...DynamicTypeSize.accessibility3)
    }

    private var close: some View {
        Button("Zavřít") { dismiss() }.font(.subheadline).foregroundStyle(Palette.muted)
    }

    /// Líbí, Nelíbí (in the library) and Nahradit under the name: a disliked exercise stays out
    /// of the next plans, and Nahradit opens the swap sheet straight away.
    private var taste: some View {
        VStack(alignment: .leading, spacing: 8) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    if rates { tasteButton(up: true); tasteButton(up: false) }
                    if replace != nil { Spacer(minLength: 0) }
                    replaceButton
                }
                VStack(alignment: .leading, spacing: 8) {
                    if rates { tasteButton(up: true); tasteButton(up: false) }
                    replaceButton
                }
            }
            if rates, liked == false {
                Text("V dalších plánech už nebude. Vrátit to jde v Nastavení → Posilovna → Cviky.")
                    .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
            // A thumb that did not save (a load error shows in the page itself).
            if technique != nil, let error { Text(error).font(Typo.small).foregroundStyle(Palette.red) }
        }
    }

    @ViewBuilder private var replaceButton: some View {
        if let replace {
            let strong = rates && liked == false
            Button {
                dismiss()
                replace()
            } label: {
                Label("Nahradit", systemImage: "arrow.triangle.2.circlepath")
                    .font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize()
                    .foregroundStyle(strong ? Palette.onButton : Palette.ink)
                    .padding(.horizontal, 14).frame(minHeight: 38)
                    .background(strong ? Palette.button : Palette.card, in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }

    private func tasteButton(up: Bool) -> some View {
        let on = liked == up
        let tint: Color = on ? (up ? Palette.green : Palette.rust) : Palette.ink
        return Button { Task { await rate(on ? nil : up) } } label: {
            Label(L10n.tr(up ? "Líbí" : "Nelíbí"), systemImage: up ? (on ? "hand.thumbsup.fill" : "hand.thumbsup") : (on ? "hand.thumbsdown.fill" : "hand.thumbsdown"))
                .font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize().foregroundStyle(tint)
                .padding(.horizontal, 14).frame(minHeight: 38)
                .background(on ? tint.opacity(0.16) : Palette.card, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// The thumb moves at once; a failed save puts it back.
    private func rate(_ value: Bool?) async {
        let before = liked
        liked = value
        guard !model.demo else { return }
        do { try await model.api.rateExercises([(exercise: exercise, liked: value)]) } catch {
            liked = before
            self.error = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription)
        }
    }

    private var videoId: String? { technique?.video?.id.flatMap { $0.isEmpty ? nil : $0 } }

    @ViewBuilder private var howTo: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let t = technique {
                photo
                video
                muscles(t)
                ownNote
                list("Příprava", t.setup)
                list("Provedení", t.steps)
                list("Časté chyby", t.mistakes)
                if let b = t.breathing, !b.isEmpty { list("Dýchání", [b]) }
                list("Kde to cítit", t.feel)
            } else if let error {
                Text(error).font(Typo.small).foregroundStyle(Palette.red)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
            }
        }
        .padding(.top, 6)
    }

    /// Svaly: the body map (as in the library) over the chips; nothing when the exercise has none.
    @ViewBuilder
    private func muscles(_ t: GymTechnique) -> some View {
        let primary = t.primaryMuscles ?? [], secondary = t.secondaryMuscles ?? []
        if !primary.isEmpty || !secondary.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(text: "Svaly")
                if let figure = MuscleModelStore.shared.figure {
                    // Our 3D figure from the front and from behind (Petr 2026-11-28); the flat map until it loads.
                    MuscleFigureFixedPair(figure: figure, colors: Self.figureColors(primary: primary, secondary: secondary))
                        .frame(height: 260)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(BodyMap.accessibilityText(load: Self.load(primary: primary, secondary: secondary)))
                } else {
                    BodyMap(load: Self.load(primary: primary, secondary: secondary), height: 220)
                }
                muscleChips("Hlavní svaly", primary, primary: true)
                muscleChips("Pomocné svaly", secondary, primary: false)
            }
            .padding(.top, 6)
        }
    }

    /// The 3D figure's colours: main muscles rust, helping ones amber, as on the flat map.
    static func figureColors(primary: [String], secondary: [String]) -> [String: Color] {
        var out = MuscleFigureFixedPair.colors(Dictionary(secondary.map { ($0, Palette.amberBar) }, uniquingKeysWith: { a, _ in a }))
        out.merge(MuscleFigureFixedPair.colors(Dictionary(primary.map { ($0, Palette.rust) }, uniquingKeysWith: { a, _ in a }))) { _, main in main }
        return out
    }

    static func load(primary: [String], secondary: [String]) -> [String: Double] {
        var out: [String: Double] = [:]
        for id in secondary { out[id] = BodyMap.secondary }
        for id in primary { out[id] = BodyMap.primary }
        return out
    }

    /// The video under the photos (617 review p9, Petr 2026-11-23): one block
    /// with the video's frame and a play mark, "Technique video" and its source;
    /// a tap plays it over the card. An exercise without a video has no block.
    @ViewBuilder private var video: some View {
        if let id = videoId {
            Button { playing = true } label: {
                HStack(spacing: 14) {
                    AsyncImage(url: URL(string: "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg")) { image in
                        image.resizable().scaledToFill()
                    } placeholder: {
                        Rectangle().fill(Palette.track)
                    }
                    .frame(width: 96, height: 54)
                    .overlay(Color.black.opacity(0.25))
                    .overlay {
                        Image(systemName: "play.fill").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
                            .frame(width: 32, height: 32)
                            .background(Color.black.opacity(0.55), in: Circle())
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Video techniky").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(verbatim: technique?.video?.similar == true ? L10n.tr("YouTube, podobný cvik") : "YouTube")
                            .font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    Spacer(minLength: 0)
                }
                .padding(10)
                .frame(maxWidth: .infinity, minHeight: 74, alignment: .leading)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(L10n.tr("Video techniky"))
            .accessibilityValue(technique?.video?.similar == true ? L10n.tr("YouTube, podobný cvik") : "YouTube")
            .accessibilityAddTraits(.isButton)
            .accessibilityHint(L10n.tr("Přehraje video"))
        }
    }

    /// Hlavní svaly as solid rust chips (the body map's colour), Pomocné svaly outlined; nothing when the exercise has none.
    @ViewBuilder
    private func muscleChips(_ title: String, _ ids: [String]?, primary: Bool) -> some View {
        if let ids, !ids.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(text: title)
                FlowLayout(spacing: 7) {
                    ForEach(ids, id: \.self) { id in
                        HStack(spacing: 7) {
                            if primary { Circle().fill(Palette.rust).frame(width: 7, height: 7) }
                            Text(BodyFigure.label(id))
                        }
                        .font(Typo.small.weight(primary ? .semibold : .medium))
                        .foregroundStyle(primary ? Palette.rust : Palette.secondary)
                        .padding(.horizontal, 13).frame(minHeight: 32)
                        .background(primary ? Palette.rust.opacity(0.16) : .clear, in: Capsule())
                        .overlay { if !primary { Capsule().stroke(Palette.rust.opacity(0.3), lineWidth: 1.5) } }
                    }
                }
            }
            .padding(.top, 6)
        }
    }

    /// Moje poznámka: the athlete's note on the exercise, the pencil changes it.
    private var ownNote: some View {
        VStack(alignment: .leading, spacing: 6) {
            SectionLabel(text: "Moje poznámka")
            if let note = ExerciseNotes.shared.note(exercise) {
                Button { writingNote = true } label: {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "note.text").foregroundStyle(Palette.brown)
                        Text(note).font(Typo.body).foregroundStyle(Palette.ink).multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "pencil").foregroundStyle(Palette.muted)
                    }
                    .padding(14)
                    .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr("Upravit poznámku"))
            } else {
                ExerciseNoteLine(note: nil) { writingNote = true }
            }
        }
        .padding(.top, 6)
    }

    /// Photos of the start and end position, swiped between: only from the
    /// Free Exercise DB or RepDB. Without them none, never frames of someone's
    /// video, which carried their logos (sebastianfinis.com, 22 Dec 2026).
    @ViewBuilder private var photo: some View {
        if let photos = technique?.photos, photos.count >= 2 {
            ExercisePhotos(urls: photos.compactMap { URL(string: $0) }, aspect: CGFloat(technique?.photoAspect ?? 1.5))
        }
    }

    @ViewBuilder
    private func list(_ title: String, _ items: [String]?) -> some View {
        if let items, !items.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                SectionLabel(text: title)
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("•").foregroundStyle(Palette.faint)
                        Text(item).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .padding(.top, 6)
        }
    }
}

/// "i" by an exercise: what it is and how to do it (TechniqueSheet).
struct ExerciseInfoButton: View {
    let name: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "info.circle").scaledFont(18, cap: .denseCap).foregroundStyle(Palette.muted)
                .frame(width: 32, height: 32).tapTarget(width: 32, height: 32)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(L10n.f("Jak na %@", name))
    }
}

/// A small coloured mark: "Supersérie A" or "Do selhání".
struct GymTag: View {
    let text: String
    let systemImage: String
    let color: Color

    static func superset(_ letter: String) -> GymTag {
        GymTag(text: L10n.f("Supersérie %@", letter), systemImage: "link", color: Palette.indigo)
    }

    static var failure: GymTag { GymTag(text: L10n.tr("Do selhání"), systemImage: "flame.fill", color: Palette.rust) }

    var body: some View {
        Label(text, systemImage: systemImage)
            .font(Typo.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .frame(height: 22)
            .background(color.opacity(0.12), in: Capsule())
    }
}

/// The exercises of a superset, one right after the other: a bar along them
/// and the mark above.
struct SupersetGroup<Content: View>: View {
    let letter: String
    var spacing: CGFloat = 0
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) {
            GymTag.superset(letter)
                .padding(.top, spacing == 0 ? 10 : 0)
            content
        }
        .padding(.leading, 12)
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2, style: .continuous).fill(Palette.indigo).frame(width: 4)
        }
    }
}

/// The technique video over the whole screen on black, so a tall video and a
/// wide one both fit (617: a tall one played in a 16:9 frame with bars), with
/// the X in a circle top right as the other sheets close (617 review p9).
struct ExerciseVideoPlayer: View {
    let id: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.ignoresSafeArea()
            YouTubePlayer(id: id).padding(.top, 56)
            ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
                .frame(width: 44, height: 44)
                .padding(.trailing, 16).padding(.top, 6)
        }
        .preferredColorScheme(.dark)
    }
}

/// The exercise's YouTube video played inside the app. Only a video id
/// (eleven letters, digits, - and _) makes the page, and the page cannot go
/// anywhere else: the video plays in its frame, nothing else opens.
struct YouTubePlayer: UIViewRepresentable {
    let id: String

    static func isVideoId(_ id: String) -> Bool {
        id.count == 11 && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = .black
        view.scrollView.isScrollEnabled = false
        view.navigationDelegate = context.coordinator
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        guard context.coordinator.loaded != id, Self.isVideoId(id) else { return }
        context.coordinator.loaded = id
        let html = """
        <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>html,body{margin:0;height:100%;background:#000}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head>
        <body><iframe src="https://www.youtube-nocookie.com/embed/\(id)?playsinline=1&rel=0&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>
        """
        context.coordinator.pageLoads = true
        // YouTube's player wants to know which site embeds it (without it, error 153).
        view.loadHTMLString(html, baseURL: APIClient.server)
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate {
        var loaded: String?
        /// The page itself is loading; after it, the page stays where it is.
        var pageLoads = false

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
            // The video's own frame navigates freely; the page and new windows do not.
            guard let frame = navigationAction.targetFrame else { return .cancel }
            if !frame.isMainFrame { return .allow }
            let allow = pageLoads
            pageLoads = false
            return allow ? .allow : .cancel
        }
    }
}

/// The start and end position of an exercise, one photo per page.
struct ExercisePhotos: View {
    let urls: [URL]
    /// Začátek and Konec on the photos (a stretch's two photos are one position).
    var labeled = true
    /// 16:9 for video frames: the bars YouTube pads them with fall outside.
    var aspect: CGFloat = 3 / 2
    @State private var page = 0

    var body: some View {
        VStack(spacing: 10) {
            TabView(selection: $page) {
                ForEach(Array(urls.enumerated()), id: \.offset) { index, url in
                    // The photo fills a fixed frame: on its own, scaledToFill grows past the
                    // page and the label slid off its left edge ("art" for Start, 611.1).
                    Color.clear
                        .overlay {
                            AsyncImage(url: url) { image in
                                image.resizable().scaledToFill()
                            } placeholder: {
                                Rectangle().fill(Palette.track)
                            }
                        }
                    .clipped()
                    .overlay(alignment: .bottomLeading) {
                        if labeled {
                        Text(index == 0 ? L10n.tr("Začátek") : L10n.tr("Konec"))
                            .font(Typo.caption)
                            .foregroundStyle(Palette.ink)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Palette.background.opacity(0.65), in: Capsule())
                            .padding(10)
                        }
                    }
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .aspectRatio(aspect, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            HStack(spacing: 8) {
                ForEach(0..<urls.count, id: \.self) { i in
                    Circle().fill(i == page ? Palette.ink : Palette.faint).frame(width: 7, height: 7)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr("Fotky začátku a konce cviku"))
    }
}

/// A swap on the planned gym detail and the day before it, for Undo: offered
/// while the day is still as the swap left it (`after`).
struct GymSwapUndo {
    let id = UUID()
    let from: String
    let to: String
    let before: GymDay
    let after: GymDay?
}
