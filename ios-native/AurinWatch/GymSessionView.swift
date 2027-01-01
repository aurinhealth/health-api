import SwiftUI
import WatchKit

/// The gym session on the watch (mockups 19 and 20): the set with its weight
/// and reps (tap a tile, turn the crown), Set done, then the rest with −15 s,
/// Skip and +15 s and how the set went (mockup 8B), a pause (mockup 7), the
/// list of exercises under ≡ and the summary at the end.
/// Each set goes to the iPhone at once (GymStore); the workout runs in
/// HealthKit (GymWorkout) for the heart rate and calories.
struct GymSessionView: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var store = GymStore.shared
    @ObservedObject private var workout = GymWorkout.shared

    @State private var exercise = 0
    @State private var kg: Double = 0
    /// The weight and reps the screen itself put in (a new set, the iPhone's
    /// draft): not sent back to the iPhone. Sent, they wrote the watch's older
    /// plan over a weight just changed on the iPhone (Petr 2026-11-09).
    @State private var putIn: [Double]?
    @State private var reps: Double = 8
    @State private var row: Int?
    /// The set the crown's numbers were loaded for (Lift.fieldKey).
    @State private var loaded: String?
    @State private var restEnd: Date?
    @State private var restTotal: Double = 90
    @State private var now = Date()
    @State private var list = false
    /// The coach's card during the workout (watch concept 06, point 10).
    @State private var coach = false
    @State private var summary = false
    /// Ended by itself after 30 min without a set: what was saved, until Done.
    @State private var autoSaved: AutoSaved?
    /// End workout on "Still working out?": the workout ends at the last set.
    @State private var idleStop: Date?

    struct AutoSaved {
        let minutes: Int
        let sets: Int
        let calories: Double
        let end: Date
    }
    /// The cardio, warm-up or stretching on the screen and how far it got.
    @StateObject private var run = GymPartRun()
    /// An exercise picked in ≡ before the first set: the parts before the exercises wait.
    @State private var skipBefore = false
    /// A part before them ended: the exercises wait for Start gym ("Up next").
    @State private var gymWaits = false
    /// The set just done, rated during the rest that follows it.
    @State private var rated: Rated?
    /// The tile the crown turns: the weight, or the reps after a tap on them.
    @State private var selected: Field = .kg
    /// The side tapped in the set's LEFT / RIGHT (mockup "strany"): that side first.
    @State private var picked: Int?
    /// Discard workout in ≡: the question before the workout goes (mockup 8).
    @State private var discarding = false
    /// The exercise whose technique and note are open (a tap on its name).
    @State private var info: Info?
    /// The exercise whose "Which cable was that on?" is open.
    @State private var cableAsking: Int?
    /// The crown is on the tiles (not scrolling the screen).
    @FocusState private var crown: Bool
    /// Gym workouts begun on this watch, for the crown hint in the first three.
    @AppStorage("gymCrownHintWorkouts") private var hintWorkouts = 0
    /// Until when the crown stays on the tiles without a turn (holdCrown).
    @State private var crownUntil: Date?
    /// The wrist lowered (Always On): the crown lets go of the tiles.
    @Environment(\.isLuminanceReduced) private var dimmed

    private enum Field { case kg, reps }

    struct Info: Identifiable {
        let exercise: WatchGym.Exercise
        let index: Int
        var id: String { exercise.name }
    }

    struct Rated: Identifiable {
        let row: Int
        var id: Int { row }
        var rir: Int?
    }
    /// The numbers when a tile was tapped, for the ✕ that takes the turn back.
    @State private var adjusting: [Double]?
    /// The plan's sets counted once, before the first is done (GymPlanned).
    @State private var counted = false
    /// Sets done just before it with no rest between (a superset's partner, the
    /// other side): rated and undone in the same place.
    @State private var earlier: [Rated] = []
    @State private var rested = true
    /// A set done, its weight and reps open for a correction.
    @State private var fixing: Fixing?
    struct Fixing: Identifiable {
        let row: Int
        let title: String
        let lb: Bool
        let kg: Double
        let reps: Double
        var id: Int { row }
    }
    private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            Group {
                if let autoSaved {
                    saved(autoSaved)
                } else if discarding {
                    discardQuestion
                } else if workout.askStill, !summary {
                    stillWorking
                } else if summary {
                    GymSummary(finish: finish, keepTraining: keepTraining, lastSets: AnyView(ratings(nil)))
                } else if workout.pausedAt != nil {
                    paused
                } else if let part = shownPart, let day = store.sheetDay, let parts = store.dayParts {
                    GymPartView(run: run, part: part, parts: parts, day: day) {
                        if store.gym?.allDone == true {
                            if nextAfter == nil { summary = true }
                        } else {
                            gymWaits = true
                        }
                    }
                    .id(part)
                } else if store.gym?.allDone == true {
                    GymSummary(finish: finish, lastSets: AnyView(ratings(nil)))
                } else if gymWaits, let gym = store.gym, !gym.exercises.isEmpty {
                    gymReady(gym)
                } else if let end = restEnd, end > now {
                    rest(until: end)
                } else if let gym = store.gym, gym.exercises.isEmpty {
                    emptyWorkout
                } else if let gym = store.gym, let lift = currentLift(in: gym) {
                    setScreen(gym, lift)
                } else {
                    ProgressView()
                }
            }
            // The stack does not hand it on to what is in it.
            .environment(\.isLuminanceReduced, dimmed)
            .toolbar {
                if !dimmed, autoSaved == nil, !discarding, !workout.askStill, !summary, workout.pausedAt == nil, store.gym?.allDone != true || shownPart != nil {
                    // In the cover's own corner: at .topBarLeading the cover's ✕
                    // took its place (and closed the screen with the workout running).
                    // During the rest too (watch audit B4); the coach is under ≡.
                    ToolbarItem(placement: .cancellationAction) {
                        if let adjusting, restEnd == nil {
                            Button { cancelAdjusting(adjusting) } label: { Image(systemName: "xmark") }
                                .accessibilityLabel(W.tr("Zrušit změnu", "Cancel the change"))
                        } else {
                            Button { workout.pause() } label: { Image(systemName: "pause.fill") }
                                .accessibilityLabel(W.tr("Pauza", "Pause"))
                        }
                    }
                }
                if !dimmed, autoSaved == nil, !discarding, summary || workout.pausedAt == nil {
                    // The coach top right, as on every page (watch concept 06); the
                    // exercises open from "Exercise 1 of 7 ›" under the name.
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { coach = true } label: { WatchCoachLights() }
                            .accessibilityLabel(W.tr("Kouč, AI", "Coach, AI"))
                    }
                }
            }
            .sheet(isPresented: $list) {
                NavigationStack {
                    GymExerciseList(current: exercise, running: shownPart) { picked in
                        exercise = picked
                        restEnd = nil
                        skipBefore = true
                        gymWaits = false
                        run.close()
                        list = false
                    } moved: { current in
                        exercise = current
                    } openPart: { part in
                        store.reopenPart(part)
                        restEnd = nil
                        run.open(part, minutes: store.dayParts?.choice(part).minutes ?? 0, begun: true)
                        list = false
                    } end: {
                        list = false
                        run.close()
                        summary = true
                    } discard: {
                        list = false
                        discarding = true
                    }
                }
            }
            .sheet(isPresented: $coach) {
                NavigationStack { CoachView(view: "gym") }
            }
            .sheet(item: $info) { info in
                NavigationStack {
                    // Swap from the info, as in ≡ (mockup "hodinky detail cviku").
                    GymExerciseInfo(exercise: info.exercise) { option in
                        store.change(.swap, exercise: info.index, option: option)
                        self.info = nil
                    }
                }
            }
            // Here, not in the rest: it ends (or the wrist goes down) while a number is being put right.
            .sheet(item: $fixing) { set in
                GymDoneSetEdit(title: set.title, unit: set.lb ? "lb" : W.weightUnit, step: set.lb ? 1 : W.weightStep, top: Self.topKg(set.lb),
                               kg: set.kg, reps: set.reps) { kg, reps in
                    store.complete(row: set.row, kg: GymText.kgOf(kg, machineLb: set.lb), reps: reps)
                }
            }
            .alert(W.tr("Aktualizuj Aurin v iPhonu", "Update Aurin on your iPhone"), isPresented: $store.oldPhone) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(W.tr("Tahle verze v iPhonu neumí sérii vrátit.", "This version on your iPhone can't undo a set."))
            }
            .alert(W.tr("iPhone je mimo dosah", "iPhone out of reach"), isPresented: $store.failedChange) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(W.tr("Tuhle změnu udělá iPhone. Měj ho u sebe a zkus to znovu.", "Your iPhone makes this change. Keep it close and try again."))
            }
        }
        .task {
            if let current = store.gym?.current { exercise = current.exercise }
            if WatchDemo.on {
                workout.demo()
                // -rest: the rest after the squat's first set.
                if WatchDemo.flag("-rest") {
                    restTotal = 150
                    restEnd = Date().addingTimeInterval(84)
                    rated = Rated(row: 8, rir: store.rir(row: 8))
                }
                // -adjust: the weight being turned, with the plates. -paused: the pause.
                if WatchDemo.flag("-adjust") {
                    try? await Task.sleep(for: .milliseconds(300))
                    adjusting = [kg, reps]
                }
                if WatchDemo.flag("-paused") { workout.pause() }
                // -cardio (over, under): the opening cardio 5:34 in; -warmup: its second move.
                if WatchDemo.flag("-cardio") {
                    run.open(.cardioStart, minutes: 10)
                    run.planned = 10
                    run.started = Date().addingTimeInterval(-334)
                }
                if WatchDemo.flag("-warmup") {
                    run.open(.warmup, minutes: 0, begun: true)
                    run.hold = 1
                    run.holdEnd = Date().addingTimeInterval(30)
                }
                if WatchDemo.flag("-list") { list = true }
                return
            }
            await workout.begin()
        }
        // While up, this screen ends the workout (idle, the iPhone's end);
        // closed, GymStore.endWithoutScreen does.
        .onAppear {
            store.screenOpen = true
            if hintWorkouts <= 3 { hintWorkouts += 1 }
        }
        .onDisappear { store.screenOpen = false }
        .onChange(of: store.endedOnPhone) { _, ended in
            // Finished in Training mode on the iPhone: saved here, as one workout.
            guard ended else { return }
            store.endedOnPhone = false
            end(onPhone: true)
        }
        // A set, a change or a pause here or on the iPhone: "Still working out?"
        // waits another 10 min (GymWorkout.worked).
        .onChange(of: store.gym, initial: true) { old, new in
            countPlanned(new)
            workout.worked()
            // Another set stands in the rated set's row now.
            if old?.exercises.map(\.name) != new?.exercises.map(\.name) { rated = nil; earlier = [] }
        }
        // A set done (here or on the iPhone): the exercises waiting for Start gym have begun.
        .onChange(of: store.gym?.setsDone ?? 0) { before, after in if after > before { gymWaits = false } }
        .onChange(of: exercise) { _, _ in workout.worked() }
        .onChange(of: kg) { _, _ in workout.worked(); if crown { holdCrown() } }
        .onChange(of: reps) { _, _ in workout.worked(); if crown { holdCrown() } }
        .onChange(of: dimmed) { _, dimmed in if dimmed { crown = false; adjusting = nil } }
        // No set and no answer for 30 min: saved, ended at the last set.
        .onChange(of: workout.idleEnd) { _, idle in
            guard let idle, autoSaved == nil else { return }
            autoSaved = AutoSaved(minutes: Int(max(0, idle.timeIntervalSince(workout.clockStart ?? idle))) / 60,
                                  sets: store.gym?.setsDone ?? 0, calories: workout.calories, end: idle)
            summary = false
            end(onPhone: false, at: idle, keepOpen: true)
        }
        // The next part before the first set or after the last, from its start.
        .onChange(of: shownPart, initial: true) { _, part in
            guard let part, run.part != part else { return }
            // The workout begins with it: it runs at once; one after another part waits for its Start.
            run.open(part, minutes: store.dayParts?.choice(part).minutes ?? 0, begun: nothingDoneYet)
        }
        .onChange(of: workout.pausedAt) { _, at in run.paused(at != nil); workout.worked() }
        // The rest the same as in Training mode on the iPhone, both ways.
        .onChange(of: restEnd) { _, end in sendRest(end); workout.worked() }
        .onChange(of: store.phoneRest) { _, rest in
            guard let rest, let gym = store.gym, rest.date == gym.date, !summary else { return }
            if let name = rest.exercise, let at = gym.exercises.firstIndex(where: { $0.name == name }) { exercise = at }
            now = Date()
            if let end = rest.end, end > now {
                restTotal = Double(max(1, rest.total))
                restEnd = end
            } else {
                restEnd = nil
            }
        }
        // Each part's and exercise's own time (GymWorkout.segments).
        .onChange(of: focusKey ?? "", initial: true) { _, key in if !key.isEmpty { workout.focus(key) } }
        .onReceive(tick) { date in
            // Only the rest counts down; the set screen stays still between taps.
            guard restEnd != nil else { return }
            now = date
            if let end = restEnd, end <= date {
                restEnd = nil
                // Settings → Apple Watch → When rest ends.
                switch WatchStore.shared.settings.restEnd {
                case "none": break
                case "tap": WKInterfaceDevice.current().play(.directionUp)
                default: WKInterfaceDevice.current().play(.stop)
                }
            }
        }
    }

    /// The sets the workout begins with, for the score at its end; an exercise
    /// taken out on the way still counts, as on the iPhone.
    private func countPlanned(_ gym: WatchGym?) {
        guard !counted, let gym else { return }
        counted = true
        guard gym.setsDone == 0, let day = store.sheetDay else { return }
        GymPlanned.save(day.exercises.reduce(0) { $0 + $1.workCount }, toFailure: GymScore.toFailure(day.exercises), date: gym.date)
    }

    /// The part on the screen: one opened from ≡, else the next one turned on
    /// before the first set (until an exercise is picked) or after the last.
    private var shownPart: GymDayPart? {
        if let part = run.part { return part }
        guard let gym = store.gym, let day = store.sheetDay, let parts = store.dayParts else { return nil }
        let started = gym.exercises.contains { $0.lifts.contains(where: \.done) }
        if !started, !skipBefore, let part = parts.before(day).first(where: { !store.partFinished($0) }) { return part }
        return gym.allDone ? nextAfter : nil
    }

    /// What is on the screen, for each part's and exercise's own time.
    private var focusKey: String? {
        guard workout.start != nil, !summary else { return nil }
        // Up next, waiting for its Start: the time goes to no part meanwhile.
        if let part = shownPart {
            let waits: Bool = part.isCardio ? run.started == nil : !run.begun
            if waits, run.part == part { return Self.waitKey }
            return part.rawValue
        }
        if gymWaits, store.gym?.allDone != true { return Self.waitKey }
        guard let gym = store.gym, let lift = currentLift(in: gym),
              let e = gym.exercises.first(where: { $0.lifts.contains { $0.row == lift.row } }) else { return nil }
        // The rest before an exercise not begun yet: its own time starts when the rest ends.
        if restEnd != nil, !e.lifts.contains(where: \.done) { return Self.waitKey }
        return GymWorkout.exerciseKey(e)
    }

    /// The time between a part's end and the next one's Start (GymWorkout.segments): no row shows it.
    static let waitKey = "_waiting"

    /// Nothing done or skipped yet: the workout begins with the part on the screen.
    private var nothingDoneYet: Bool {
        guard let gym = store.gym, let day = store.sheetDay, let parts = store.dayParts else { return true }
        // Step by step, not one && line: Xcode 27.1's optimiser crashed on such a Bool getter (#760).
        if gym.exercises.contains(where: { $0.lifts.contains(where: \.done) }) { return false }
        if parts.visible(day).contains(where: { store.partFinished($0) }) { return false }
        return true
    }

    /// "Up next, Gym": the exercises came on after the part before and wait for Start gym.
    private func gymReady(_ gym: WatchGym) -> some View {
        let left = gym.exercises.filter { $0.lifts.contains { !$0.done } }
        let sets = left.reduce(0) { $0 + $1.lifts.filter { !$0.done && !$0.warmup }.count }
        let first = currentLift(in: gym).flatMap { lift in gym.exercises.first { $0.lifts.contains { $0.row == lift.row } } }
        let exercises = W.tr("\(left.count) \(left.count == 1 ? "cvik" : (2...4).contains(left.count) ? "cviky" : "cviků")",
                             "\(left.count) \(left.count == 1 ? "exercise" : "exercises")")
        let setsLine = W.tr("\(sets) \((1...4).contains(sets) ? "série" : "sérií")", "\(sets) \(sets == 1 ? "set" : "sets")")
        return ScrollView {
            VStack(spacing: 6) {
                VStack(spacing: 0) {
                    Text(W.tr("Na řadě", "Up next")).watchFont(13, .semibold).foregroundStyle(W.onSilk)
                    Text(verbatim: first?.title ?? W.tr("Posilovna", "Gym")).font(.system(size: W.small ? 21 : 25, weight: .bold)).foregroundStyle(.white)
                        .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
                }
                .accessibilityElement(children: .combine)
                Text(exercises + ", " + setsLine).watchFont(13, .medium).foregroundStyle(W.onSilk)
                    .padding(.bottom, 4)
                Button(W.tr("Začít posilovnu", "Start gym")) {
                    gymWaits = false
                    workout.worked()
                    WKInterfaceDevice.current().play(.start)
                }
                .buttonStyle(.watch(.go))
                .doubleTap()
            }
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
    }

    /// The next part after the exercises not done or skipped yet.
    private var nextAfter: GymDayPart? {
        guard let day = store.sheetDay, let parts = store.dayParts else { return nil }
        return parts.after(day).first { !store.partFinished($0) }
    }

    /// The set on the screen: the first not done of the chosen exercise, else the next one with sets left.
    private func currentLift(in gym: WatchGym) -> WatchGym.Lift? {
        if let picked, gym.exercises[safe: exercise]?.lifts.contains(where: { $0.row == picked && !$0.done }) == true,
           let lift = gym.lift(row: picked) {
            return lift
        }
        if gym.exercises.indices.contains(exercise), let lift = gym.exercises[exercise].lifts.first(where: { !$0.done }) {
            return lift
        }
        return gym.current?.lift
    }

    // MARK: The set

    private func setScreen(_ gym: WatchGym, _ lift: WatchGym.Lift) -> some View {
        let e = gym.exercises.firstIndex { $0.lifts.contains { $0.row == lift.row } } ?? exercise
        let ex = gym.exercises[e]
        // Set done in the same scroll as the set, never over the tiles (Petr's
        // watch 2026-11-27: a superset tag and "last time" pushed the tiles under
        // a pinned Set done). Everything from the name to Set done fits the
        // display; with the cable's question above the tiles it starts at the
        // bottom, so the tiles and Set done always show.
        let asks = store.cableAsk(ex) != nil
        return ScrollView {
            VStack(alignment: .leading, spacing: adjusting == nil ? 4 : 7) {
                setStack(gym, lift, ex, e)
                if adjusting != nil {
                    Button(W.tr("Hotovo", "Done")) { crown = false; adjusting = nil }
                        .buttonStyle(.watch(.light, height: W.small ? 40 : 42))
                } else if !dimmed {
                    setDone(gym, lift)
                    // The small watch has room for the line only under the button.
                    if W.small { underLine(gym, lift, ex, e) }
                }
            }
        }
        .defaultScrollAnchor(asks ? .bottom : .top)
        .trainingPage()
        .id(asks)
        .background { (adjusting == nil ? WatchSilk.set : WatchSilk.gear).ignoresSafeArea() }
        // The crown starts on the weight, also when the tiles come back after a rest.
        .defaultFocus($crown, true)
        .onAppear { load(lift, of: ex.name, in: gym) }
        .onChange(of: lift.fieldKey(in: ex.name)) { _, _ in load(lift, of: ex.name, in: gym) }
        // The weight and reps the same on the iPhone at once, both ways.
        .onChange(of: kg) { _, _ in sendDraft(gym) }
        .onChange(of: reps) { _, _ in sendDraft(gym) }
        .onChange(of: store.phoneDraft) { _, draft in
            guard let draft, draft.date == gym.date, draft.row == row else { return }
            let shown = GymText.shown(draft.kg, machineLb: gym.machineLb(row: row))
            if abs(shown - kg) >= 0.05 { kg = shown }
            if Double(draft.reps) != reps { reps = Double(draft.reps) }
            putIn = [kg, reps]
        }
    }

    private func setDone(_ gym: WatchGym, _ lift: WatchGym.Lift) -> some View {
        Button {
            done(lift, in: gym)
        } label: {
            Label(W.tr("Série hotová", "Set done"), systemImage: "checkmark")
        }
        .buttonStyle(.watch(.go, height: W.small ? 40 : 42))
        .doubleTap()
    }

    /// The one line about the set (underTiles).
    @ViewBuilder private func underLine(_ gym: WatchGym, _ lift: WatchGym.Lift, _ ex: WatchGym.Exercise, _ e: Int) -> some View {
        if let line = underTiles(gym, lift, ex, e, machineLb: gym.machineLb(row: lift.row)) {
            Text(line).watchFont(13, .medium).foregroundStyle(W.onSilk)
                .lineLimit(1).minimumScaleFactor(0.65)
                .frame(maxWidth: .infinity)
        }
    }

    private func cableQuestion(_ ask: WatchGym.CableAsk, _ e: Int, machineLb: Bool) -> some View {
        let text = W.tr("Minule jsi dal \(GymText.weight(ask.kg, machineLb: machineLb)). Na jaké kladce to bylo?",
                        "Last time you did \(GymText.weight(ask.kg, machineLb: machineLb)). Which cable was that on?")
        return Button { cableAsking = e } label: {
            Text(text).watchFont(12, .medium).foregroundStyle(W.amber)
                .lineLimit(2).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, minHeight: 28, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .confirmationDialog(text, isPresented: Binding(get: { cableAsking == e }, set: { if !$0 { cableAsking = nil } })) {
            Button(W.tr("Plná váha 1:1", "Full weight 1:1")) { store.answerCable(exercise: e, ratio: 1) }
            Button(W.tr("Poloviční váha 2:1", "Half weight 2:1")) { store.answerCable(exercise: e, ratio: 2) }
            Button(W.tr("Nevím", "Not sure")) { store.answerCable(exercise: e, ratio: nil) }
        }
    }

    private func setStack(_ gym: WatchGym, _ lift: WatchGym.Lift, _ ex: WatchGym.Exercise, _ e: Int) -> some View {
        let lb = gym.machineLb(row: lift.row)
        return VStack(alignment: .leading, spacing: 4) {
            if adjusting == nil {
                // A tap on the name: its technique, the record and my note (mockup "u cviku" 5).
                Button {
                    info = Info(exercise: ex, index: e)
                } label: {
                    HStack(spacing: 4) {
                        Text(ex.title).font(.system(size: W.small ? 18 : 20, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        if !dimmed { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).accessibilityHidden(true) }
                    }
                    .foregroundStyle(dimmed ? W.secondary : .white)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(W.tr("Technika a poznámka", "Technique and note"))
                segments(lift, in: ex).opacity(dimmed ? 0.6 : 1)
                // "Exercise 1 of 5 ›": the exercises, in place of the ≡ button (watch concept 06, point 1).
                if !dimmed {
                    HStack(spacing: 4) {
                        Button { list = true } label: {
                            HStack(spacing: 3) {
                                Text(W.tr("Cvik \(e + 1) z \(gym.exercises.count)", "Exercise \(e + 1) of \(gym.exercises.count)"))
                                    .lineLimit(1).minimumScaleFactor(0.7)
                                Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold)).accessibilityHidden(true)
                            }
                            .watchFont(13, .semibold).foregroundStyle(W.ink)
                            .frame(minHeight: 18)
                            // A 28 pt tap area (watchOS's minimum) without making the row taller.
                            .padding(.vertical, 5)
                            .contentShape(Rectangle())
                            .padding(.vertical, -5)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(progress(gym, lift, ex, e))
                        .accessibilityHint(W.tr("Seznam cviků", "The exercises"))
                        Spacer(minLength: 4)
                        if lift.side != nil { sides(lift, in: gym, e) }
                        heart
                    }
                    .disabled(store.changing)
                }
                // The last session's cable is not known (GymCable): asked as on the iPhone.
                if !dimmed, let ask = store.cableAsk(ex) {
                    cableQuestion(ask, e, machineLb: lb)
                }
            }
            // One crown for both fields, turning the one tapped last. A focusable
            // tile each (build 380) left the reps out of reach: a tap never
            // moved the crown off the weight.
            // Detents: the value moves only by whole steps (0.5 kg or 1 lb, one rep),
            // never through the in-between values the plain rotation shows.
            // `kg` holds the weight as shown, in pounds with imperial units or on a machine in lb.
            GymNumberTiles {
                tile(GymText.kg(kg), unit: lb ? "lb" : W.weightUnit, field: .kg, value: $kg, step: lb ? 1 : W.weightStep, top: Self.topKg(lb))
            } reps: {
                tile("× \(Int(reps))", unit: nil, field: .reps, value: $reps, step: 1, top: 100)
            }
            .focusable(true)
            .focused($crown)
            .focusEffectDisabled()
            .digitalCrownRotation(detent: crownValue, from: 0, through: selected == .kg ? Self.topKg(lb) : 100,
                                  by: selected == .kg ? (lb ? 1 : W.weightStep) : 1, sensitivity: selected == .kg ? .medium : .low,
                                  isContinuous: false, isHapticFeedbackEnabled: true)
            if adjusting != nil {
                loadPicture(ex, lift, machineLb: lb)
            } else if !dimmed, !W.small {
                underLine(gym, lift, ex, e)
            }
        }
        // Up under the two buttons: the room between them and the page is free.
        .padding(.top, -6)
    }

    /// The exercise's work sets: done mint, the one at hand amber.
    private func segments(_ lift: WatchGym.Lift, in ex: WatchGym.Exercise) -> some View {
        let work = ex.lifts.filter(\.work)
        let numbers = work.map(\.number).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        return HStack(spacing: 4) {
            ForEach(numbers, id: \.self) { number in
                let done = work.filter { $0.number == number }.allSatisfy(\.done)
                Capsule().fill(done ? W.lightMint : lift.work && number == lift.number ? W.lightAmber : Color.white.opacity(0.24))
                    .frame(height: 5)
            }
        }
        .accessibilityHidden(true)
    }

    private var heart: some View {
        HStack(spacing: 3) {
            Image(systemName: "heart.fill").foregroundStyle(Color(hex: 0xFF8992)).accessibilityHidden(true)
            // A bare dash told nothing (Petr 2026-11-09).
            Text(workout.heartRate.map { W.number($0) } ?? (workout.noHealth ? W.tr("Povol ve Zdraví", "Allow in Health") : "–"))
                .foregroundStyle(W.ink).monospacedDigit()
                .accessibilityLabel(W.tr("Tep", "Heart rate"))
                .accessibilityValue(workout.heartRate.map { W.number($0) + " bpm" } ?? "–")
        }
        .watchFont(13, .semibold)
        .lineLimit(1).minimumScaleFactor(0.7)
    }

    /// The one line under the tiles: what a tile does in the first workouts,
    /// what this set is, what follows in a superset, else the plan and last time.
    private func underTiles(_ gym: WatchGym, _ lift: WatchGym.Lift, _ ex: WatchGym.Exercise, _ e: Int, machineLb: Bool) -> String? {
        if !lift.work { return label(lift, in: ex) }
        if let line = supersetLine(gym, lift, e) { return line }
        // The crown turns a tile only after a tap (Petr 2026-11-12): said in the first three workouts.
        if hintWorkouts <= 3 { return W.tr("Klepni na číslo, pak otoč korunkou", "Tap a number, then turn the crown") }
        var parts: [String] = []
        if let rir = store.rir(row: lift.row) { parts.append("RIR " + GymRIR.text(rir)) }
        if let last = lift.last {
            parts.append(W.tr("minule ", "last time ") + GymText.lift(last, machineLb: machineLb))
        } else if Self.repsUnit(lift.plannedReps).contains("–") {
            parts.append(Self.repsUnit(lift.plannedReps))
        }
        let line = parts.joined(separator: ", ")
        return line.isEmpty ? nil : line.prefix(1).uppercased() + String(line.dropFirst())
    }

    /// While a number is being set: what goes on each side of the bar, or the plan's reps.
    @ViewBuilder private func loadPicture(_ ex: WatchGym.Exercise, _ lift: WatchGym.Lift, machineLb: Bool) -> some View {
        let plates = ex.bar.map { PlateLoad.plates(for: kg, bar: $0, sizes: W.imperial ? PlateLoad.lbSizes : PlateLoad.kgSizes) } ?? []
        if selected == .kg, !machineLb, let bar = ex.bar {
            let exact = PlateLoad.exact(kg, bar: bar, sizes: W.imperial ? PlateLoad.lbSizes : PlateLoad.kgSizes)
            let side = VStack(alignment: .leading, spacing: 1) {
                Text(W.tr("Na každou stranu", "Each side")).watchFont(12, .medium)
                Text(exact.map(GymText.plateList) ?? "–").watchFont(14, .bold)
            }
            .foregroundStyle(W.ink)
            .lineLimit(1).minimumScaleFactor(0.6)
            .accessibilityElement(children: .combine)
            if ex.straightBar == true {
                ZStack(alignment: .topLeading) {
                    GymBarPicture(plates: plates)
                    side.frame(maxWidth: 64, alignment: .leading)
                    Text(W.tr("Osa ", "Bar ") + GymText.kg(bar) + " " + W.weightUnit).watchFont(12, .medium).foregroundStyle(W.ink)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                }
                .frame(height: W.small ? 54 : 66)
            } else {
                side.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            }
        } else if selected == .reps {
            Text(Self.repsUnit(lift.plannedReps)).watchFont(14, .semibold).foregroundStyle(W.ink)
                .frame(maxWidth: .infinity, minHeight: 28)
        }
    }

    private func cancelAdjusting(_ before: [Double]) {
        crown = false
        adjusting = nil
        guard before.count == 2 else { return }
        kg = before[0]
        reps = before[1]
    }

    /// "Exercise 1 of 7, set 2 of 4".
    private func progress(_ gym: WatchGym, _ lift: WatchGym.Lift, _ ex: WatchGym.Exercise, _ e: Int) -> String {
        let set = label(lift, in: ex, superset: gym.superset(of: e) != nil, side: false)
        let lower: String = set.prefix(1).lowercased() + String(set.dropFirst())
        return W.tr("Cvik \(e + 1) z \(gym.exercises.count), ", "Exercise \(e + 1) of \(gym.exercises.count), ") + lower
    }

    /// "Then Seated row, no rest", or after the round's last exercise the rest
    /// that follows it; nil outside a superset.
    private func supersetLine(_ gym: WatchGym, _ lift: WatchGym.Lift, _ e: Int) -> String? {
        guard !lift.warmup, gym.superset(of: e) != nil, let next = gym.next(after: lift.row), next.exercise != e || next.turn != nil else { return nil }
        switch next.turn {
        case .partner?: return W.tr("Pak \(gym.exercises[next.exercise].title), bez pauzy", "Then \(gym.exercises[next.exercise].title), no rest")
        case .round?: return W.tr("Pak pauza \(lift.rest) s", "Then rest \(lift.rest) s")
        case nil: return W.tr("Pak pauza \(gym.restBefore(next.exercise)) s", "Then rest \(gym.restBefore(next.exercise)) s")
        }
    }

    /// LEFT / RIGHT of a one-sided set: the side at hand lit, a tap takes the
    /// other side first (when it is not done yet).
    private func sides(_ lift: WatchGym.Lift, in gym: WatchGym, _ e: Int) -> some View {
        let other = gym.otherSide(of: lift, in: e)
        return ViewThatFits(in: .horizontal) {
            sidePill(lift.side, short: false)
            sidePill(lift.side, short: true)
        }
        // 28 pt to tap around the 20 pt pill, without moving the row (watch audit G2).
        .contentShape(Rectangle().inset(by: -4))
        .onTapGesture {
            guard let other else { return }
            WKInterfaceDevice.current().play(.click)
            picked = other.row
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(lift.side == "L" ? W.tr("Levá strana", "Left side") : W.tr("Pravá strana", "Right side"))
        .accessibilityHint(other == nil ? "" : W.tr("Klepnutím druhá strana", "Tap for the other side"))
        .accessibilityAddTraits(other == nil ? [] : .isButton)
    }

    private func sidePill(_ side: String?, short: Bool) -> some View {
        HStack(spacing: 0) {
            ForEach(["L", "P"], id: \.self) { s in
                let on = side == s
                Text(s == "L" ? (short ? "L" : W.tr("LEVÁ", "LEFT")) : (short ? W.tr("P", "R") : W.tr("PRAVÁ", "RIGHT")))
                    .watchFont(12, .bold)
                    .foregroundStyle(on ? .black : W.secondary)
                    .lineLimit(1)
                    .fixedSize()
                    .padding(.horizontal, short ? 6 : 5)
                    .frame(height: 18)
                    .background(on ? W.ink : .clear, in: Capsule())
            }
        }
        .padding(1)
        .background(W.tile, in: Capsule())
    }

    /// "série 2/4" ("kolo 2/4" in a superset), "zahřívací série", "drop", with the side of a one-sided set.
    private func label(_ lift: WatchGym.Lift, in e: WatchGym.Exercise, superset: Bool = false, side: Bool = true) -> String {
        var text: String
        if lift.warmup {
            // Not "Rozcvička": that is the day's warm-up part (GymPartView).
            text = W.tr("Rozcvičovací série", "Warm-up set")
        } else if lift.drop {
            text = "Drop"
        } else {
            let numbers = e.lifts.filter(\.work).map(\.number).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
            let at = (numbers.firstIndex(of: lift.number) ?? 0) + 1
            text = (superset ? W.tr("Kolo", "Round") : W.tr("Série", "Set")) + " \(at)" + W.tr(" z ", " of ") + "\(numbers.count)"
        }
        if side, let side = lift.side { text += ", " + (side == "L" ? "L" : W.tr("P", "R")) }
        return text
    }

    private static func topKg(_ machineLb: Bool) -> Double { W.imperial || machineLb ? 1100 : 500 }

    /// "reps", or with the plan's range as the iPhone shows it: "8–12 reps".
    static func repsUnit(_ planned: String?) -> String {
        let unit = W.tr("opak.", "reps")
        guard let planned = planned?.trimmingCharacters(in: .whitespaces), !planned.isEmpty else { return unit }
        let range = planned.replacingOccurrences(of: "-", with: "–").replacingOccurrences(of: " ", with: "")
        guard range.contains("–") else { return unit }
        return range + " " + unit
    }

    /// What the crown turns: the selected tile's value.
    private var crownValue: Binding<Double> {
        Binding(get: { selected == .kg ? kg : reps },
                set: { if selected == .kg { kg = $0 } else { reps = $0 } })
    }

    private func tile(_ value: String, unit: String?, field: Field, value number: Binding<Double>, step: Double, top: Double) -> some View {
        GymNumberTile(place: field == .kg ? .left : .right, value: value, unit: unit, selected: selected == field && adjusting != nil)
            .onTapGesture {
                selected = field
                if adjusting == nil { adjusting = [kg, reps] }
                focusCrown()
            }
            // VoiceOver: one element that a swipe up or down changes, as the crown does.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(field == .kg ? W.tr("Váha", "Weight") : W.tr("Opakování", "Reps"))
            .accessibilityValue(field == .kg ? value + " " + (unit ?? "") : "\(Int(number.wrappedValue))")
            .accessibilityAdjustableAction { direction in
                let next = number.wrappedValue + (direction == .increment ? step : -step)
                number.wrappedValue = min(top, max(0, next))
            }
    }

    /// The set at hand as it is now, to the iPhone; not what came from it.
    private func sendDraft(_ gym: WatchGym) {
        guard let row, putIn != [kg, reps] else { return }
        putIn = nil
        store.sendDraft(WatchGym.Draft(date: gym.date, row: row, kg: GymText.kgOf(kg, machineLb: gym.machineLb(row: row)), reps: Int(reps)))
    }

    private func load(_ lift: WatchGym.Lift, of exercise: String, in gym: WatchGym) {
        guard loaded != lift.fieldKey(in: exercise) else { return }
        loaded = lift.fieldKey(in: exercise)
        row = lift.row
        kg = GymText.shown(lift.kg ?? 0, machineLb: gym.machineLb(row: lift.row))
        // Last time's reps before a made-up 8 (watch review 2026-11-25).
        reps = Double(lift.reps ?? lift.last?.reps ?? 8)
        // What the iPhone already has in its fields for this set, when it came
        // before the watch moved on to it (the iPhone sends it as it moves on).
        if let draft = store.phoneDraft, draft.date == gym.date, draft.row == lift.row {
            kg = GymText.shown(draft.kg, machineLb: gym.machineLb(row: lift.row))
            reps = Double(draft.reps)
        }
        putIn = [kg, reps]
        // Each new set starts on the weight, but the crown turns it only after
        // a tap on a tile: the crown pressed against the hand during a set
        // changed the weight unasked (Petr 2026-11-12).
        selected = .kg
        crown = false
        adjusting = nil
    }

    /// The crown onto the tiles. Asked for while the screen before (the
    /// warm-up's list, the start) still held the crown, the focus never came,
    /// and a tap set an already true `crown` again, which moved nothing: the
    /// first set of the workout (often a warm-up set) could not be changed.
    /// So it is let go and asked for again once the tiles are on the screen.
    private func focusCrown() {
        crown = false
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(80))
            crown = true
            holdCrown()
        }
    }

    /// The crown lets go of the tiles 5 s after the tap or the last turn, so
    /// a bent wrist later in the set doesn't move the weight.
    private func holdCrown() {
        let until = Date().addingTimeInterval(5)
        crownUntil = until
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(5))
            if crownUntil == until { crown = false; adjusting = nil }
        }
    }

    private func done(_ lift: WatchGym.Lift, in gym: WatchGym) {
        let next = gym.next(after: lift.row)
        picked = nil
        let done = GymText.kgOf(kg, machineLb: gym.machineLb(row: lift.row))
        store.complete(row: lift.row, kg: done, reps: Int(reps))
        earlier = rested ? [] : Array((earlier + [rated].compactMap { $0 }).filter { $0.row != lift.row }.suffix(3))
        rested = false
        rated = lift.work ? Rated(row: lift.row, rir: store.rir(row: lift.row)) : nil
        adjusting = nil
        WKInterfaceDevice.current().play(.success)
        guard let next else {
            // The cardio or stretching after the exercises first, then the summary.
            if nextAfter == nil { summary = true }
            return
        }
        exercise = next.exercise
        // No rest before a drop set or the other side of the same set.
        let otherSide = !next.newExercise && next.lift.number == lift.number && next.lift.side != nil && next.lift.side != lift.side
        let seconds: Int
        switch next.turn {
        // A superset: its partner straight on, the set's rest after each round (as on the iPhone).
        case .partner?: seconds = 0
        case .round?: seconds = lift.rest
        case nil: seconds = next.newExercise ? gym.restBefore(next.exercise) : (next.lift.drop || otherSide ? 0 : lift.rest)
        }
        if seconds > 0 {
            rested = true
            restTotal = Double(seconds)
            restEnd = Date().addingTimeInterval(Double(seconds))
            now = Date()
        }
    }

    // MARK: The pause

    /// Paused with the time standing still and the sets so far, then Resume,
    /// End workout and Discard (asked again) under each other.
    private var paused: some View {
        let sets = store.gym.map { ($0.setsDone, $0.setsDone + $0.setsLeft) }
        let cardio: GymDayPart? = run.started != nil ? run.part : nil
        return ScrollView {
            VStack(spacing: 4) {
                VStack(spacing: 1) {
                    Text(W.tr("Pozastaveno", "Paused")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                    HStack(spacing: 8) {
                        if let cardio {
                            Text(cardioLine(cardio)).monospacedDigit()
                        } else {
                            Text(GymText.elapsed(workout.elapsed)).monospacedDigit()
                            if let sets { Text(W.tr("\(sets.0) z \(sets.1) sérií", "\(sets.0) of \(sets.1) sets")) }
                        }
                    }
                    .watchFont(13, .medium).foregroundStyle(W.ink)
                }
                .padding(.top, -4)
                .accessibilityElement(children: .combine)
                Button(W.tr("Pokračovat", "Resume")) { workout.resume() }
                    .buttonStyle(.watch(.go, height: 40))
                    .doubleTap()
                if cardio != nil {
                    HStack(spacing: 5) {
                        if run.minutes > 0 { Button("+5 min") { run.minutes += 5 }.buttonStyle(.watch(.glass, height: 40, size: 15)) }
                        Button(W.tr("Konec kardia", "End cardio")) {
                            run.endAsked = true
                            workout.resume()
                        }
                        .buttonStyle(.watch(.glass, height: 40, size: 15))
                    }
                }
                Button(W.tr("Ukončit trénink", "End workout")) { summary = true }
                    .buttonStyle(.watch(cardio == nil ? .glass : .bare, height: 40))
                Button(role: .destructive) { discarding = true } label: {
                    Text(W.tr("Zahodit", "Discard")).foregroundStyle(W.discard)
                }
                .buttonStyle(.watch(.bare, height: 34))
            }
        }
        .trainingPage()
        .background { WatchSilk.plain.ignoresSafeArea() }
    }

    /// "Bike, 4:26 left" while the cardio stands still.
    private func cardioLine(_ part: GymDayPart) -> String {
        let machine = GymPartView.machine(store.dayParts?.choice(part).type ?? "")
        let time = GymText.elapsed(Double(run.cardioSeconds(at: run.pausedAt ?? Date())))
        return machine + ", " + time + (run.minutes > 0 ? W.tr(" zbývá", " left") : "")
    }

    // MARK: The rest

    /// The countdown read from a bench away, the next set and its plates, then
    /// −15, Start set 3 and +15; below, how many reps were left and Undo.
    /// Always-On: the countdown and the next set.
    private func rest(until end: Date) -> some View {
        let left = max(0, end.timeIntervalSince(now))
        let gym = store.gym
        let lift = gym.flatMap { currentLift(in: $0) }
        let e = lift.flatMap { lift in gym?.exercises.first { $0.lifts.contains { $0.row == lift.row } } }
        return ScrollView {
            VStack(spacing: 4) {
                countdown(left)
                if let gym, let lift, let e { nextUp(lift, in: e, gym) }
                if !dimmed {
                    HStack(spacing: 4) {
                        Button("−15") { shift(-15) }
                            .buttonStyle(.watch(.glass, height: W.small ? 40 : 42, size: 14)).frame(width: 46)
                            .accessibilityLabel(W.tr("O 15 sekund méně", "15 seconds less"))
                        Button(startLabel(lift, in: e)) { restEnd = nil }
                            .buttonStyle(.watch(.go, height: W.small ? 40 : 42, size: 15))
                            .doubleTap()
                        Button("+15") { shift(15) }
                            .buttonStyle(.watch(.glass, height: W.small ? 40 : 42, size: 14)).frame(width: 46)
                            .accessibilityLabel(W.tr("O 15 sekund víc", "15 seconds more"))
                    }
                    ratings(left)
                }
            }
            .padding(.top, -6)
        }
        // -rated: the picture of the rating under the countdown.
        .defaultScrollAnchor(WatchDemo.flag("-rated") ? .bottom : .top)
        .trainingPage()
        .background { WatchSilk.rest.ignoresSafeArea() }
    }

    private func countdown(_ left: TimeInterval) -> some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        let part: Double = restTotal > 0 ? min(1, left / restTotal) : 0
        return VStack(spacing: 2) {
            if !dimmed {
                HStack(spacing: 4) {
                    if let line = doneLine {
                        Image(systemName: "checkmark").foregroundStyle(W.lightMint).accessibilityHidden(true)
                        Text(line).foregroundStyle(W.onSilk).lineLimit(1).minimumScaleFactor(0.7)
                    } else {
                        Text(W.tr("Pauza", "Rest")).foregroundStyle(W.onSilk)
                    }
                    Spacer(minLength: 4)
                    heart
                }
                .watchFont(13, .semibold)
            }
            if dimmed, let doneLine { Text(doneLine).watchFont(14, .semibold).foregroundStyle(W.lightMint.opacity(0.65)).lineLimit(1) }
            Text(GymText.elapsed(left.rounded(.up)))
                .font(.system(size: W.small ? 46 : 54, weight: .bold)).monospacedDigit()
                .foregroundStyle(dimmed ? W.secondary : .white)
                .lineLimit(1).fixedSize()
                // The figures' height, not the font's line.
                .frame(height: W.small ? 38 : 45)
                .accessibilityLabel(W.tr("Pauza", "Rest"))
                .accessibilityValue(W.tr("zbývá ", "") + W.spoken(seconds: left.rounded(.up)) + W.tr("", " left"))
            if !dimmed {
                GeometryReader { space in
                    Capsule().fill(.white.opacity(0.19))
                    Capsule().fill(W.lightMint).frame(width: space.size.width * part)
                        .animation(.linear(duration: 1), value: left)
                }
                .frame(height: 7)
                .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 6)
        .frame(maxWidth: .infinity)
        .background {
            if !dimmed {
                shape.fill(LinearGradient(colors: [Color(hex: 0x2B8468), Color(hex: 0x1C5A47)], startPoint: .topLeading, endPoint: .bottomTrailing))
            }
        }
    }

    /// "Set 2 done".
    private var doneLine: String? {
        guard let rated, let at = setNumber(row: rated.row) else { return nil }
        return W.tr("Série \(at) hotová", "Set \(at) done")
    }

    /// Which work set of its exercise a row is, from 1.
    private func setNumber(row: Int) -> Int? {
        guard let e = store.gym?.exercises.first(where: { $0.lifts.contains { $0.row == row } }), let lift = e.lifts.first(where: { $0.row == row }) else { return nil }
        let numbers = e.lifts.filter(\.work).map(\.number).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        return numbers.firstIndex(of: lift.number).map { $0 + 1 }
    }

    /// "Next 65 kg × 8", with the exercise's name when it is another one, and the plates to put on.
    @ViewBuilder private func nextUp(_ lift: WatchGym.Lift, in e: WatchGym.Exercise, _ gym: WatchGym) -> some View {
        // A bodyweight set or one without a weight: its reps alone, never "0 kg × 0".
        let set: String = if let kg = lift.kg, kg > 0 {
            GymText.weight(kg, machineLb: e.pounds == true) + (lift.reps.map { " × \($0)" } ?? "")
        } else {
            lift.reps.map { "\($0) " + Self.repsUnit(nil) } ?? label(lift, in: e)
        }
        let before = rated.flatMap { rated in gym.exercises.first { $0.lifts.contains { $0.row == rated.row } } }
        let side: String = lift.side.map { ", " + ($0 == "L" ? W.tr("levá", "left") : W.tr("pravá", "right")) } ?? ""
        // The plates to put on while resting, as the iPhone's loader has them.
        let plates: [Double]? = if let bar = e.bar, e.pounds != true, let kg = lift.kg {
            PlateLoad.exact(W.weight(kg), bar: bar, sizes: W.imperial ? PlateLoad.lbSizes : PlateLoad.kgSizes)
        } else {
            nil
        }
        VStack(spacing: 1) {
            // Never a third line: Start would fall off the display.
            if before?.name != e.name {
                Text(W.tr("Další ", "Next ") + e.title).watchFont(14, .bold)
                Text(set + side + (plates.map { W.tr(", na stranu ", ", each side ") + GymText.plateList($0) } ?? "")).watchFont(13, .medium)
            } else {
                (Text(W.tr("Další ", "Next ")) + Text(set).bold() + Text(side)).watchFont(15)
                if let plates { Text(W.tr("Na každou stranu ", "Each side ") + GymText.plateList(plates)).watchFont(13, .medium).foregroundStyle(W.onSilk) }
            }
        }
        .foregroundStyle(dimmed ? W.secondary : W.ink)
        .lineLimit(1).minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    /// The set just done and those before it without a rest: in the rest (its
    /// countdown beside the first) and after the last set in the summary.
    private func ratings(_ left: TimeInterval?) -> some View {
        let sets = ([rated].compactMap { $0 } + earlier.reversed()).filter { store.gym?.lift(row: $0.row)?.done == true }
        return VStack(spacing: 6) {
            ForEach(sets) { set in
                if let done = store.gym?.lift(row: set.row) { rating(set, done, set.row == rated?.row ? left : nil) }
            }
        }
    }

    /// A set done: its numbers to put right, the reps left in reserve, and Undo.
    private func rating(_ rated: Rated, _ done: WatchGym.Lift, _ left: TimeInterval?) -> some View {
        let lb = store.gym?.machineLb(row: rated.row) == true
        let numbers = GymText.lift(WatchGym.Last(kg: done.kg, reps: done.reps ?? 0), machineLb: lb)
        let title = W.tr("Série ", "Set ") + (setNumber(row: rated.row).map { "\($0): " } ?? "") + numbers
        return VStack(spacing: 8) {
            HStack(spacing: 4) {
                Button {
                    fixing = Fixing(row: rated.row, title: title, lb: lb, kg: GymText.shown(done.kg ?? 0, machineLb: lb), reps: Double(done.reps ?? 0))
                } label: {
                    HStack(spacing: 4) {
                        Text(title).lineLimit(1).minimumScaleFactor(0.7)
                        Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)).accessibilityHidden(true)
                    }
                    .foregroundStyle(.white)
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(W.tr("Opravit váhu a opakování", "Correct the weight and reps"))
                Spacer(minLength: 4)
                if let left {
                    Text(GymText.elapsed(left.rounded(.up))).monospacedDigit().foregroundStyle(W.lightMint).fixedSize().accessibilityHidden(true)
                }
            }
            .watchFont(15, .bold)
            GymRIRPicker(selected: rated.rir) { rate(rated.row, $0) }
            Button(W.tr("Vrátit sérii", "Undo set") + (setNumber(row: rated.row).map { " \($0)" } ?? "")) { undo(rated.row) }
                .buttonStyle(.watch(.glass))
                .disabled(store.changing)
        }
        .padding(.top, 14)
    }

    /// Ticked by mistake: back to that set, the rest over.
    private func undo(_ row: Int) {
        guard let at = store.gym?.exercises.firstIndex(where: { $0.lifts.contains { $0.row == row } }) else { return }
        WKInterfaceDevice.current().play(.click)
        exercise = at
        picked = row
        if rated?.row == row { rated = nil } else { earlier.removeAll { $0.row == row } }
        restEnd = nil
        // From the summary back to the sets, with the numbers it was done with.
        summary = false
        loaded = nil
        store.undo(row: row)
    }

    /// "Start set 3", or "Start" before a warm-up or a drop set.
    private func startLabel(_ lift: WatchGym.Lift?, in e: WatchGym.Exercise?) -> String {
        guard let lift, let e, lift.work, !lift.drop else { return W.tr("Začít", "Start") }
        let numbers = e.lifts.filter(\.work).map(\.number).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        let at = (numbers.firstIndex(of: lift.number) ?? 0) + 1
        return W.tr("Začít sérii \(at)", "Start set \(at)")
    }

    /// A tap rates the set, another number changes it. The weight of the next
    /// set stays as planned: no step up or down without an approved method
    /// (watch review 2026-11-25).
    private func rate(_ row: Int, _ rir: Int) {
        if rated?.row == row { rated?.rir = rir } else if let at = earlier.firstIndex(where: { $0.row == row }) { earlier[at].rir = rir }
        WKInterfaceDevice.current().play(.click)
        store.rate(row: row, rir: rir)
    }

    /// The rest to Training mode on the iPhone, unless it came from there.
    private func sendRest(_ end: Date?) {
        guard let gym = store.gym else { return }
        let rest = WatchGym.Rest(date: gym.date, end: end, total: Int(restTotal.rounded()),
                                 exercise: gym.exercises.indices.contains(exercise) ? gym.exercises[exercise].name : nil)
        guard !rest.same(store.phoneRest) else { return }
        store.phoneRest = nil
        store.sendRest(rest)
    }

    private func shift(_ seconds: Double) {
        guard let end = restEnd else { return }
        let next = end.addingTimeInterval(seconds)
        restTotal = max(1, restTotal + seconds)
        restEnd = next > Date() ? next : nil
    }

    private func finish() { end(onPhone: false, at: idleStop) }

    /// Keep training on a summary reached by End workout with sets left: back
    /// to the sets (out of the pause), the workout never ended.
    private func keepTraining() {
        idleStop = nil
        summary = false
        if workout.pausedAt != nil { workout.resume() }
    }

    /// Finished here (the summary) or in Training mode on the iPhone; finished
    /// here, the iPhone hears of it. `at`: an idle workout's end at its last
    /// set; `keepOpen`: the screen says it was saved until Done.
    private func end(onPhone: Bool, at end: Date? = nil, keepOpen: Bool = false) {
        let save = (store.gym?.setsDone ?? 0) > 0
        if !onPhone { store.finished(at: end ?? Date()) }
        Task {
            await workout.finish(save: save, at: end)
            // After the end here, so the iPhone's answer (gymEnd) finds nothing running.
            if !onPhone { workout.endOnPhone() }
            guard !keepOpen else { return }
            store.openedFromPhone = false
            dismiss()
        }
    }

    // MARK: Empty workout and discarding (mockups "jen hodinky" 6 and 8)

    /// An empty workout (no plan today): its first exercise, from the catalog.
    private var emptyWorkout: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(W.tr("Prázdný trénink", "Empty workout")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                Text(W.tr("Přidej první cvik.", "Add your first exercise.")).watchFont(13).foregroundStyle(W.onSilk)
                NavigationLink {
                    GymOptionsView(title: W.tr("Přidat cvik", "Add exercise"), exercise: nil) { option in
                        store.change(.addExercise, exercise: 0, option: option)
                    }
                } label: {
                    Label(W.tr("Přidat cvik", "Add exercise"), systemImage: "plus")
                }
                .buttonStyle(.watch(.go))
                .disabled(store.changing)
                .padding(.top, 6)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
    }

    /// Mockup 8: what goes, Discard (nothing to Apple Health) or Keep training.
    private var discardQuestion: some View {
        let sets = store.gym?.setsDone ?? 0
        return ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Zahodit trénink?", "Discard workout?")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                Text(sets > 0
                     ? W.tr("Dnešní hotové série (\(sets)) se smažou a do Zdraví nic nepůjde.", sets == 1 ? "The set done today is deleted and nothing goes to Apple Health." : "The \(sets) sets done today are deleted and nothing goes to Apple Health.")
                     : W.tr("Trénink zmizí z dneška a do Zdraví nic nepůjde.", "The workout leaves today and nothing goes to Apple Health."))
                    .watchFont(13).foregroundStyle(W.onSilk)
                    .fixedSize(horizontal: false, vertical: true)
                Button(role: .destructive) { discard() } label: {
                    Text(W.tr("Zahodit", "Discard")).foregroundStyle(W.discard)
                }
                .buttonStyle(.watch(.glass))
                .padding(.top, 8)
                Button(W.tr("Pokračovat v tréninku", "Keep training")) { discarding = false }
                    .buttonStyle(.watch(.light))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .trainingPage()
        .background { WatchSilk.plain.ignoresSafeArea() }
    }

    /// The workout ends without a workout in Apple Health and leaves the day
    /// here, on the iPhone (its Training mode closes) and on the server.
    private func discard() {
        restEnd = nil
        run.close()
        WKInterfaceDevice.current().play(.click)
        store.discard()
        Task {
            await workout.finish(save: false)
            store.openedFromPhone = false
            dismiss()
        }
    }

    // MARK: Left running (mockup baterie 1 and 2)

    /// No set for 10 min: End workout goes to the summary, Keep going waits 10 min more.
    private var stillWorking: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Pořád cvičíš?", "Still working out?")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                Text("\(Int(workout.elapsed / 60)) min. " + W.tr("Žádná série 10 minut.", "No set for 10 min.")).watchFont(13).foregroundStyle(W.onSilk)
                Button(W.tr("Ještě cvičím", "Keep going")) { workout.worked() }
                    .buttonStyle(.watch(.go))
                    .padding(.top, 8)
                Button(W.tr("Ukončit trénink", "End workout")) {
                    idleStop = workout.lastWork
                    workout.dismissAsk()
                    summary = true
                }
                .buttonStyle(.watch(.glass))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .trainingPage()
        .background { WatchSilk.plain.ignoresSafeArea() }
    }

    /// Ended by itself: saved with its end at the last set; Done closes it.
    private func saved(_ s: AutoSaved) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Trénink uložen", "Workout saved")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                Text(W.tr("Konec při poslední sérii, ", "Ended at your last set, ") + W.dateFormatter("H:mm", posix: true).string(from: s.end) + ".")
                    .watchFont(13).foregroundStyle(W.onSilk)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 4) {
                    savedTile(W.tr("Čas", "Time"), "\(s.minutes) min")
                    savedTile(W.tr("Série", "Sets"), "\(s.sets)")
                    savedTile("kcal", W.number(s.calories))
                }
                .padding(.top, 4)
                Button(W.tr("Hotovo", "Done")) {
                    autoSaved = nil
                    store.openedFromPhone = false
                    dismiss()
                }
                .buttonStyle(.watch(.go))
                .padding(.top, 6)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
    }

    private func savedTile(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label).watchFont(12).foregroundStyle(W.onSilk)
            Text(value).font(.system(size: 17, weight: .bold)).monospacedDigit().foregroundStyle(.white)
        }
        .lineLimit(1).minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 9).padding(.vertical, 5)
        .background(Color.white.opacity(0.13), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// ≡: the parts of the day in order (mockup "části"): the cardio, warm-up and
/// stretching with their switches among the exercises; a tap runs a part or
/// jumps to an exercise, swipe an exercise for Swap and Remove, touch and hold
/// to drag either to another place. A part goes before or after the exercises.
struct GymExerciseList: View {
    @ObservedObject private var store = GymStore.shared
    let current: Int
    /// The part on the session's screen.
    let running: GymDayPart?
    let pick: (Int) -> Void
    /// The exercise on the screen after a move, at its new place.
    let moved: (Int) -> Void
    let openPart: (GymDayPart) -> Void
    let end: () -> Void
    let discard: () -> Void
    @State private var swap: Int?
    /// A removed exercise, hidden here and sent only after a few seconds in
    /// which Undo keeps it (as a drink on the Food page).
    @State private var removing: Removing?

    private struct Removing: Equatable {
        let key: String
        let title: String
    }

    /// One line of the list: a part, or an exercise by its key.
    private enum Line: Hashable {
        case part(GymDayPart)
        case exercise(String)

        var isExercises: Bool {
            switch self {
            case .exercise, .part(.exercises): return true
            default: return false
            }
        }
    }

    /// The day's parts in order with the exercises in the place of Cviky
    /// (that word itself only while there are none).
    private func lines(_ gym: WatchGym) -> [Line] {
        guard let day = store.sheetDay, let parts = store.dayParts else { return gym.exercises.map { .exercise($0.key) } }
        return parts.visible(day).flatMap { part -> [Line] in
            guard part == .exercises else { return [.part(part)] }
            return gym.exercises.isEmpty ? [.part(.exercises)] : gym.exercises.map { .exercise($0.key) }
        }
    }

    var body: some View {
        List {
            if let gym = store.gym {
                Text(W.tr("Cviky", "Exercises")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                    .accessibilityAddTraits(.isHeader)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 6, bottom: 0, trailing: 6))
                if let removing {
                    Button { self.removing = nil } label: {
                        Label(W.tr("Vrátit: ", "Undo: ") + removing.title, systemImage: "arrow.uturn.backward")
                            .foregroundStyle(W.amber).lineLimit(2)
                    }
                }
                Section {
                    // By the line, not its place: a removed or moved exercise takes its swipe along.
                    ForEach(lines(gym), id: \.self) { line in
                        switch line {
                        case .part(let part):
                            if part == .exercises {
                                Text(W.tr("Cviky", "Exercises")).watchFont(14).foregroundStyle(W.secondary)
                            } else {
                                partLine(part)
                            }
                        case .exercise(let key):
                            if key != removing?.key, let index = gym.exercises.firstIndex(where: { $0.key == key }) {
                                exerciseLine(gym.exercises[index], index)
                            }
                        }
                    }
                    .onMove { from, to in move(gym, from: from, to: to) }
                    if let parts = store.dayParts, let off = [GymDayPart.cardioEnd, .cardioStart].first(where: { !parts.isOn($0) }) {
                        Button {
                            var next = parts
                            next.off.removeAll { $0 == off }
                            store.setParts(next)
                        } label: {
                            Label(W.tr("Přidat kardio", "Add cardio"), systemImage: "plus").foregroundStyle(W.amber)
                        }
                    }
                    NavigationLink {
                        GymOptionsView(title: W.tr("Přidat cvik", "Add exercise"), exercise: nil) { option in
                            store.change(.addExercise, exercise: max(0, gym.exercises.count - 1), option: option)
                        }
                    } label: {
                        Label(W.tr("Přidat cvik", "Add exercise"), systemImage: "plus").foregroundStyle(W.green)
                    }
                } footer: {
                    Text(W.tr("Potáhni cvik doprava: série navíc nebo méně. Doleva: vyměnit nebo odebrat. Podrž a přetáhni: jiné pořadí.", "Swipe an exercise right for one set more or fewer, left to swap or remove it. Touch and hold to drag it to another place."))
                }
            }
            // The coach, here since the pause took its corner in the rest (watch audit B4); it knows the workout is on.
            NavigationLink { CoachView(view: "gym") } label: {
                Label(W.tr("Kouč", "Coach"), systemImage: "bubble.left.and.text.bubble.right")
            }
            Button(role: .destructive) { end() } label: {
                Text(W.tr("Ukončit trénink", "End workout"))
            }
            // Last in the list, asked again before anything goes (mockup "jen hodinky" 8).
            Button(role: .destructive) { discard() } label: {
                Text(W.tr("Zahodit trénink", "Discard workout")).foregroundStyle(W.red)
            }
        }
        .scrollContentBackground(.hidden)
        .background { WatchSilk.plain.ignoresSafeArea() }
        .navigationDestination(item: $swap) { index in
            if let e = store.gym?.exercises[safe: index] {
                GymOptionsView(title: W.tr("Vyměnit cvik", "Swap exercise"), exercise: e.name) { option in
                    store.change(.swap, exercise: index, option: option)
                }
            }
        }
    }

    /// Hidden at once, sent after 5 s unless Undo took it back; by its key,
    /// since its place may change meanwhile.
    private func remove(_ e: WatchGym.Exercise) {
        if let earlier = removing { send(earlier) }
        let item = Removing(key: e.key, title: e.title)
        removing = item
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(5))
            guard removing == item else { return }
            send(item)
        }
    }

    private func send(_ item: Removing) {
        if removing == item { removing = nil }
        guard let index = store.gym?.exercises.firstIndex(where: { $0.key == item.key }) else { return }
        store.change(.removeExercise, exercise: index)
    }

    private func exerciseLine(_ e: WatchGym.Exercise, _ index: Int) -> some View {
        Button { pick(index) } label: {
            let here = index == current && running == nil
            let work = Dictionary(grouping: e.lifts.filter(\.work), by: \.number), done = work.values.filter { $0.allSatisfy(\.done) }.count
            let seconds = GymWorkout.shared.seconds(of: GymWorkout.exerciseKey(e))
            HStack(spacing: 6) {
                // A superset's exercises under their letter, as on the iPhone.
                if let letter = e.superset, store.gym?.superset(of: index) != nil {
                    Text(letter).watchFont(13, .bold).foregroundStyle(W.lightAmber)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text(e.title).watchFont(15, .semibold).foregroundStyle(.white).lineLimit(2)
                    HStack(spacing: 8) {
                        if done > 0, done == work.count {
                            Label(Self.sets(work.count), systemImage: "checkmark").labelStyle(.titleAndIcon).foregroundStyle(W.lightMint)
                        } else {
                            Text(done > 0 ? W.tr("\(done) z \(work.count) sérií", "\(done) of \(work.count) sets") : Self.sets(work.count))
                        }
                        if seconds > 0 { Text(GymText.elapsed(Double(seconds))).monospacedDigit() }
                    }
                    .watchFont(12, .medium).foregroundStyle(W.onSilk).lineLimit(1).minimumScaleFactor(0.7)
                }
                Spacer(minLength: 2)
                Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(W.onSilk).accessibilityHidden(true)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(here ? .isSelected : [])
        }
        .listRowBackground(Self.card(here: index == current && running == nil))
        // One set more or fewer, here since − and + left the set screen (watch concept 06).
        .swipeActions(edge: .leading) {
            Button {
                store.change(.addSet, exercise: index)
            } label: {
                Label(W.tr("O sérii víc", "One set more"), systemImage: "plus")
            }
            .tint(W.green)
            Button {
                store.change(.removeSet, exercise: index)
            } label: {
                Label(W.tr("O sérii méně", "One set fewer"), systemImage: "minus")
            }
        }
        .swipeActions(edge: .trailing) {
            Button(role: .destructive) {
                remove(e)
            } label: {
                Label(W.tr("Odebrat", "Remove"), systemImage: "trash")
            }
            Button {
                swap = index
            } label: {
                Label(W.tr("Vyměnit", "Swap"), systemImage: "arrow.triangle.2.circlepath")
            }
            .tint(W.indigo)
        }
    }

    private static func sets(_ count: Int) -> String {
        W.english ? "\(count) set" + (count == 1 ? "" : "s") : W.czech(count, "série", "série", "sérií")
    }

    /// The row's glass; the exercise or part at hand with an amber rim.
    private static func card(here: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
        return shape.fill(.white.opacity(0.1)).overlay { if here { shape.strokeBorder(W.lightAmber, lineWidth: 2) } }
    }

    /// A part with its switch: off, it is passed over and stays in the list;
    /// a tap runs it (again, when done).
    @ViewBuilder private func partLine(_ part: GymDayPart) -> some View {
        if let parts = store.dayParts, let day = store.sheetDay {
            let on = parts.isOn(part)
            let done = store.partFinished(part)
            HStack(spacing: 6) {
                Button { openPart(part) } label: {
                    HStack(spacing: 4) {
                        if done { Image(systemName: "checkmark").watchFont(12, .bold).foregroundStyle(W.green) }
                        VStack(alignment: .leading, spacing: 0) {
                            Text(GymPartView.name(part)).watchFont(15, .semibold)
                                .foregroundStyle(on ? .white : W.muted).lineLimit(1)
                            Text(subtitle(part, parts: parts, day: day)).watchFont(12, .medium).foregroundStyle(on ? W.onSilk : W.muted)
                                .lineLimit(1).minimumScaleFactor(0.7)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // Its time once it ran; the switch only before that.
                let seconds = GymWorkout.shared.seconds(of: part.rawValue)
                if seconds > 0 {
                    Text(GymText.elapsed(Double(seconds))).watchFont(13).monospacedDigit().foregroundStyle(W.ink)
                } else {
                    Toggle("", isOn: Binding(get: { on }, set: { value in
                        var next = parts
                        next.off.removeAll { $0 == part }
                        if !value { next.off.append(part) }
                        store.setParts(next)
                    }))
                    .labelsHidden()
                    .tint(W.green)
                    .fixedSize()
                    .accessibilityLabel(GymPartView.name(part))
                }
            }
            .listRowBackground(Self.card(here: part == running))
        }
    }

    /// "Bike, no limit", "5 moves", "6 min".
    private func subtitle(_ part: GymDayPart, parts: GymDayParts, day: GymDay) -> String {
        if part.isCardio {
            let choice = parts.choice(part)
            return GymPartView.machine(choice.type) + ", " + (choice.minutes > 0 ? "\(choice.minutes) min" : W.tr("bez limitu", "no limit"))
        }
        let routine = parts.moves(part, day: day)
        if part == .warmup {
            let count = routine?.items.count ?? 0
            return W.english ? "\(count) move" + (count == 1 ? "" : "s") : W.czech(count, "cvik", "cviky", "cviků")
        }
        return "\(routine?.minutes ?? 0) min"
    }

    /// A part dragged goes before the exercises, or after them when dropped
    /// anywhere below the first; an exercise moves among the exercises.
    private func move(_ gym: WatchGym, from: IndexSet, to: Int) {
        guard let source = from.first else { return }
        var list = lines(gym)
        let line = list[source]
        list.move(fromOffsets: from, toOffset: to)
        switch line {
        case .part(let part) where part != .exercises:
            guard var parts = store.dayParts, let first = list.firstIndex(where: { $0 != line && $0.isExercises }) else { return }
            var before: [GymDayPart] = [], after: [GymDayPart] = []
            for (i, l) in list.enumerated() {
                guard case .part(let p) = l, p != .exercises else { continue }
                if i < first { before.append(p) } else { after.append(p) }
            }
            let shown = before + [.exercises] + after
            parts.order = shown + parts.order.filter { !shown.contains($0) }
            store.setParts(parts)
        case .exercise(let key):
            guard let was = gym.exercises.firstIndex(where: { $0.key == key }) else { return }
            let keys = list.compactMap { l -> String? in if case .exercise(let k) = l { return k } else { return nil } }
            guard let place = keys.firstIndex(of: key), place != was else { return }
            var order = Array(gym.exercises.indices)
            let offset = place > was ? place + 1 : place
            order.move(fromOffsets: IndexSet(integer: was), toOffset: offset)
            if let at = order.firstIndex(of: current) { moved(at) }
            store.change(.move, exercise: was, to: offset)
        default:
            return
        }
    }
}

extension Array {
    subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}

extension WatchGym.Exercise {
    /// Who the exercise is in the list: its name and its first row, unique in the sheet.
    var key: String { name + "#" + String(lifts.first?.row ?? -1) }
}

/// Exercises from the iPhone to swap in (similar to the one swapped) or to
/// add; Search takes a name said or written on the watch. A swap shows the
/// three kept with the day's plan at once ("Saved for offline") until the
/// iPhone or the server answers, and keeps them when neither does.
struct GymOptionsView: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    let exercise: String?
    let chosen: (WatchGym.Option) -> Void
    @State private var options: [WatchGym.Option] = []
    /// The swaps kept with the day's plan, shown until a fresher list comes.
    @State private var kept: [WatchGym.Option] = []
    @State private var loading = true
    @State private var query = ""
    /// The newest load: an older one that answers late changes nothing.
    @State private var asked = 0

    private var saved: Bool { !kept.isEmpty && options == kept }

    var body: some View {
        List {
            TextField(W.tr("Hledat", "Search"), text: $query)
                .onSubmit { Task { await load() } }
            if loading && options.isEmpty {
                ProgressView().frame(maxWidth: .infinity)
            } else if options.isEmpty {
                Text(W.tr("Nic jsem nenašel. Měj iPhone u sebe.", "Nothing found. Keep your iPhone close."))
                    .watchFont(13).foregroundStyle(W.secondary)
            }
            if saved, !options.isEmpty {
                Text(W.tr("Uloženo pro offline", "Saved for offline"))
                    .watchFont(12).foregroundStyle(W.secondary)
                    .listRowBackground(Color.clear)
            }
            ForEach(options) { option in
                Button {
                    chosen(option)
                    dismiss()
                } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(option.shown).watchFont(14).foregroundStyle(W.ink).lineLimit(2)
                        if let line = line(option) {
                            Text(line).watchFont(12).foregroundStyle(W.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle(title)
        .task { await load() }
    }

    private func line(_ o: WatchGym.Option) -> String? {
        var parts: [String] = []
        if let sets = o.sets { parts.append("\(sets) × " + (o.reps ?? "–")) }
        if let kg = o.kg, kg > 0 { parts.append(GymText.weight(kg)) }
        return parts.isEmpty ? nil : parts.joined(separator: ", ")
    }

    private func load() async {
        asked += 1
        let mine = asked
        loading = true
        kept = query.isEmpty ? exercise.map { GymStore.shared.savedSwaps(for: $0) } ?? [] : []
        options = kept
        let found = await GymStore.shared.options(exercise: exercise, query: query.isEmpty ? nil : query)
        guard mine == asked else { return }
        // Neither the iPhone nor the server answered: the kept ones stay.
        if !found.isEmpty || kept.isEmpty { options = found }
        loading = false
    }
}

/// The end by 1.2: the iPhone's score against the plan, new records, the time,
/// heart rate and calories, then "How did it feel?"; below them each exercise and part.
struct GymSummary: View {
    @ObservedObject private var store = GymStore.shared
    @ObservedObject private var workout = GymWorkout.shared
    let finish: () -> Void
    /// Back to the sets: only while some are left (End workout came early).
    var keepTraining: (() -> Void)? = nil
    /// The last sets, to rate, put right or undo: no rest follows them.
    var lastSets: AnyView? = nil
    /// "How did it feel?", after the numbers.
    @State private var asking = WatchDemo.flag("-feel")
    @State private var feel: Feel?
    /// Rate exercises: a thumb for each exercise done, as on the iPhone's summary.
    @State private var rateOpen = false

    /// The iPhone's three answers and what it saves for them (WorkoutFeelCard).
    private enum Feel: CaseIterable {
        case easy, right, hard

        var czech: String { self == .easy ? "Moc lehké" : self == .right ? "Tak akorát" : "Moc těžké" }
        var english: String { self == .easy ? "Too easy" : self == .right ? "About right" : "Too hard" }
        var rating: String { self == .right ? "good" : "bad" }
    }

    var body: some View {
        Group {
            if asking { question } else { numbers }
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
        .navigationDestination(isPresented: $rateOpen) {
            GymRateExercises(exercises: (store.gym?.exercises ?? []).filter { $0.lifts.contains { $0.done && $0.work } })
        }
    }

    // MARK: How it went

    private var numbers: some View {
        let result = GymResult(store.gym, day: store.sheetDay)
        return ScrollView {
            VStack(alignment: .leading, spacing: 5) {
                Text(result.title).font(.system(size: 18, weight: .bold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7)
                    .accessibilityAddTraits(.isHeader)
                HStack(spacing: 10) {
                    dial(result)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(result.headline).font(.system(size: 20, weight: .bold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
                        Text(result.line).watchFont(13).foregroundStyle(W.ink).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                // Sets still open: going on is the main way, at the top (concept 06); Finish waits at the end.
                if let keepTraining, setsLeft > 0 {
                    Button(W.tr("Cvičit dál", "Keep training"), action: keepTraining).buttonStyle(.watch(.go))
                }
                ForEach(store.gym?.newRecords ?? []) { recordCard($0) }
                HStack(spacing: 10) {
                    Text("\(Int(workout.elapsed / 60)) min")
                    if let average = workout.averageHeartRate { Text(W.number(average) + " bpm").accessibilityLabel(W.tr("Průměrný tep ", "Average heart rate ") + W.number(average)) }
                    Text(W.number(workout.calories) + " kcal")
                }
                .watchFont(13, .medium).foregroundStyle(W.ink).lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity)
                if keepTraining != nil, setsLeft > 0 {
                    Button(W.tr("Dokončit", "Finish"), action: next).buttonStyle(.watch(.glass))
                } else {
                    Button(W.tr("Hotovo", "Done"), action: next).buttonStyle(.watch(.go)).doubleTap()
                }
                lastSets
                exerciseRows
                partRows
                if (store.gym?.setsDone ?? 0) > 0 {
                    Button { rateOpen = true } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "hand.thumbsup")
                            Text(W.tr("Ohodnotit cviky", "Rate exercises"))
                        }
                    }
                    .buttonStyle(.watch(.glass, size: 15))
                }
            }
        }
    }

    private func dial(_ result: GymResult) -> some View {
        ZStack {
            Circle().stroke(.white.opacity(0.19), lineWidth: 7)
            Circle().trim(from: 0, to: result.part).stroke(W.lightMint, style: StrokeStyle(lineWidth: 7, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(result.number).font(.system(size: result.score == nil ? 19 : 27, weight: .bold)).monospacedDigit().foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal, 10)
        }
        .padding(3.5)
        .frame(width: 64, height: 64)
        .accessibilityLabel(result.score.map { W.tr("Známka \($0.total) ze 100", "Score \($0.total) of 100") } ?? result.number)
    }

    private func recordCard(_ record: WatchGym.NewRecord) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(W.tr("Nový rekord, ", "New record, ") + record.title).watchFont(13, .semibold).lineLimit(1).minimumScaleFactor(0.7)
            HStack(alignment: .firstTextBaseline) {
                Text(GymText.weight(record.set.kg ?? 0) + " × \(record.set.reps)").font(.system(size: 19, weight: .bold))
                Spacer(minLength: 4)
                if let was = store.gym?.exercises.first(where: { $0.name == record.name })?.record {
                    Text(W.tr("předtím ", "was ") + (was.kg == record.set.kg ? "× \(was.reps)" : GymText.weight(was.kg ?? 0))).watchFont(13, .medium)
                }
            }
            .lineLimit(1).minimumScaleFactor(0.6)
        }
        .foregroundStyle(W.onAmber)
        .padding(.horizontal, 14).padding(.vertical, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(LinearGradient(colors: [Color(hex: 0xFFE7A8), Color(hex: 0xF0BB55)], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    /// The exercises with a set done and the volume, one row each.
    @ViewBuilder private var exerciseRows: some View {
        if let gym = store.gym {
            let done: [(title: String, line: String)] = gym.exercises.compactMap { e in
                let lifts = e.lifts.filter { $0.done && $0.work }
                return lifts.isEmpty ? nil : (e.title, Self.summaryLine(lifts))
            }
            if !done.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(done.indices, id: \.self) { index in row(done[index].title, done[index].line) }
                    if gym.volume > 0 { row(W.tr("Objem", "Volume"), GymText.volume(gym.volume)) }
                }
                .summaryCard()
            }
        }
    }

    private func row(_ title: String, _ line: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).watchFont(14, .semibold).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
            Text(line).watchFont(12, .medium).foregroundStyle(W.onSilk).lineLimit(1).minimumScaleFactor(0.7)
        }
        .accessibilityElement(children: .combine)
    }

    /// An exercise in the summary: "3 sets, best 100 kg × 6"; both sides of a
    /// set count once, and the best set is the heaviest, its own reps with it.
    static func summaryLine(_ done: [WatchGym.Lift]) -> String {
        let sets = Set(done.map(\.number)).count
        let setsText = W.tr("\(sets) \((1...4).contains(sets) ? "série" : "sérií")", "\(sets) \(sets == 1 ? "set" : "sets")")
        guard let best = done.max(by: { ($0.kg ?? 0, $0.reps ?? 0) < ($1.kg ?? 0, $1.reps ?? 0) }) else { return setsText }
        let set: String? = if let kg = best.kg, kg > 0 {
            GymText.weight(kg) + (best.reps.map { " × \($0)" } ?? "")
        } else {
            best.reps.map { "\($0) " + GymSessionView.repsUnit(nil) }
        }
        return setsText + (set.map { W.tr(", nejlépe ", ", best ") + $0 } ?? "")
    }

    /// Each part and exercise with its time, calories and heart rate, in the day's order.
    @ViewBuilder private var partRows: some View {
        let stats = workout.partStats()
        let rows = lines.filter { (stats[$0.key]?.seconds ?? 0) > 0 }
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(rows, id: \.key) { row in
                    let part = stats[row.key] ?? GymWorkout.PartStats()
                    self.row(row.name, GymText.elapsed(Double(part.seconds)) + ", " + W.number(part.kcal) + " kcal"
                             + (part.heartRate.map { ", " + W.number($0) + " bpm" } ?? ""))
                }
            }
            .summaryCard()
        }
    }

    private struct Line {
        let key: String
        let name: String
    }

    /// The parts before the exercises, the exercises, the parts after them.
    private var lines: [Line] {
        let exercises = (store.gym?.exercises ?? []).map { Line(key: GymWorkout.exerciseKey($0), name: $0.title) }
        guard let day = store.sheetDay, let parts = store.dayParts else { return exercises }
        return parts.visible(day).flatMap { part -> [Line] in
            part == .exercises ? exercises : [Line(key: part.rawValue, name: GymPartView.name(part))]
        }
    }

    private var setsLeft: Int { store.gym?.setsLeft ?? 0 }

    // MARK: How it felt

    /// One tap for the coach; Done alone skips it.
    private var question: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Jaké to bylo?", "How did it feel?")).font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                    .lineLimit(1).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
                ForEach(Feel.allCases, id: \.self) { item in
                    let on = feel == item
                    Button(W.tr(item.czech, item.english)) {
                        feel = on ? nil : item
                        WKInterfaceDevice.current().play(.click)
                    }
                    .buttonStyle(.watch(on ? .light : .glass, height: W.small ? 31 : 34))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
                Button(W.tr("Hotovo", "Done"), action: done).buttonStyle(.watch(.go, height: W.small ? 31 : 34))
            }
            .padding(.top, -6)
        }
    }

    private func next() {
        if (store.gym?.setsDone ?? 0) > 0 { asking = true } else { finish() }
    }

    private func done() {
        // "About right" needs no words beside it.
        if let feel, let date = store.gym?.date { store.rateWorkout(feel.rating, text: feel == .right ? "" : W.tr(feel.czech, feel.english), date: date) }
        finish()
    }
}

private extension View {
    func summaryCard() -> some View {
        frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
    }
}

/// How the workout went against the plan, with the iPhone's score and words (GymScore, WorkoutComplete).
@MainActor
struct GymResult {
    let score: GymScore?
    let title: String
    let headline: String
    let line: String
    /// In the ring: the score, else "9/16", else the sets.
    let number: String
    /// How far the ring goes, 0 to 1.
    let part: Double

    init(_ gym: WatchGym?, day: GymDay?) {
        var day = day
        // The last set can be done here before the iPhone's sheet has it.
        for lift in gym?.exercises.flatMap(\.lifts) ?? [] where lift.done {
            guard let set = day?.exercises.flatMap(\.sets).first(where: { $0.row == lift.row }), !set.done else { continue }
            day?.complete(row: lift.row, kg: GymDay.kgText(lift.kg ?? 0), reps: String(lift.reps ?? 0), rpe: set.rpe ?? "")
        }
        let exercises = day?.exercises ?? [], date = gym?.date ?? ""
        let done = day == nil ? gym?.setsDone ?? 0 : exercises.reduce(0) { $0 + $1.doneCount }
        let all = day == nil ? done + (gym?.setsLeft ?? 0) : exercises.reduce(0) { $0 + $1.workCount }
        let started = GymPlanned.sets(date)
        let planned = max(done, started.flatMap { $0 > 0 ? $0 : nil } ?? all)
        let early = (gym?.setsLeft ?? 0) > 0
        let free = started == 0 || (day != nil && !exercises.contains { $0.sets.contains { $0.work && !($0.plannedReps ?? "").isEmpty } })
        let first = gym?.first == true
        let score = early || free || first ? nil : GymScore(exercises, planned: planned, toFailure: GymPlanned.toFailure(date))
        self.score = score
        title = early ? W.tr("Trénink uložený", "Workout saved") : W.tr("Trénink dokončen", "Workout complete")
        let sets = W.tr("\(done) z \(planned) sérií", "\(done) of \(planned) sets")
        number = score.map { String($0.total) } ?? (free ? String(done) : "\(done)/\(planned)")
        part = score.map { Double($0.total) / 100 } ?? (free ? 1 : Double(done) / Double(max(1, planned)))
        if let score {
            headline = score.total >= 90 ? W.tr("Výborně", "Excellent") : score.total >= 75 ? W.tr("Silný výkon", "Strong")
                : score.total >= 60 ? W.tr("Dobrá práce", "Solid") : W.tr("Zapsáno", "Logged")
            let short = score.done - score.onTarget
            line = sets + ", " + (short == 0 ? W.tr("všechny podle plánu", "all on target") : W.tr("\(short) pod plánem", "\(short) short of target"))
        } else if first {
            headline = W.tr("Dobrý začátek", "Good start")
            line = W.tr("Máš uloženo, odkud začínáš.", "Your starting point is saved.")
        } else if free {
            headline = W.english ? "\(done) set" + (done == 1 ? "" : "s") : W.czech(done, "série", "série", "sérií")
            line = W.tr("Bez plánu, proto bez známky.", "No plan, so no score.")
        } else if early {
            headline = W.tr("Část hotová", "Part done")
            line = W.tr("Co máš hotové, se počítá.", "What you did counts.")
        } else {
            headline = W.tr("Hotovo", "All done")
            line = sets
        }
    }
}

/// Rate exercises from the summary: a thumb up or down for each exercise
/// done, saved at once (POST /app/api/feedback/exercise); the next plans
/// leave out the disliked ones.
struct GymRateExercises: View {
    let exercises: [WatchGym.Exercise]
    @State private var liked: [String: Bool] = [:]
    @State private var failed = false

    var body: some View {
        List {
            ForEach(exercises, id: \.name) { e in
                HStack(spacing: 4) {
                    Text(e.title).watchFont(13, .medium).foregroundStyle(W.ink).lineLimit(2)
                    Spacer(minLength: 2)
                    thumb(e.name, up: true)
                    thumb(e.name, up: false)
                }
            }
            Text(failed ? W.tr("Bez připojení se neuložilo.", "Not saved: no connection.")
                        : W.tr("Uloží se hned. Cviky s palcem dolů v dalších plánech nebudou.", "Saved right away. Disliked exercises stay out of your next plans."))
                .watchFont(12).foregroundStyle(W.muted)
                .listRowBackground(Color.clear)
        }
        .navigationTitle(W.tr("Cviky", "Exercises"))
    }

    private func thumb(_ name: String, up: Bool) -> some View {
        let on = liked[name] == up
        let tint: Color = up ? W.green : W.red
        return Button {
            let before = liked[name]
            let value: Bool? = on ? nil : up
            liked[name] = value
            failed = false
            WKInterfaceDevice.current().play(.click)
            Task {
                guard await WatchAPI.rateExercise(name, liked: value) else {
                    liked[name] = before
                    failed = true
                    return
                }
            }
        } label: {
            Image(systemName: up ? (on ? "hand.thumbsup.fill" : "hand.thumbsup") : (on ? "hand.thumbsdown.fill" : "hand.thumbsdown"))
                .watchFont(14, .semibold)
                .foregroundStyle(on ? tint : W.muted)
                .frame(width: 40, height: 36)
                .background(on ? tint.opacity(0.22) : W.tile, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel((up ? W.tr("Baví mě", "I like it") : W.tr("Nebaví mě", "I don't like it")) + ", " + name)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Mockup "u cviku" 5, a tap on the exercise's name: the best set before
/// today, the technique's steps (GET /app/api/gym/technique, kept on the
/// watch) and my note on the exercise (Moje poznámka on the iPhone).
struct GymExerciseInfo: View {
    let exercise: WatchGym.Exercise
    /// Swap for another exercise (GymOptionsView), while it has sets to do.
    var swap: ((WatchGym.Option) -> Void)? = nil
    @State private var steps: [String]?
    @State private var loading = true
    /// The thumb, saved at once; a failed save puts it back.
    @State private var liked: Bool?
    @State private var failed = false
    @State private var swapping = false

    private var canSwap: Bool { swap != nil && exercise.lifts.contains { !$0.done } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 3) {
                Text(exercise.title).watchFont(15, .semibold).foregroundStyle(W.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let record = exercise.record {
                    Text(W.tr("Rekord ", "Record ") + GymText.lift(record))
                        .watchFont(12, .semibold).foregroundStyle(W.amber)
                }
                taste
                // An exercise outside the catalog has no steps: no heading either.
                if loading || steps != [] {
                    heading(W.tr("TECHNIKA", "TECHNIQUE"))
                }
                if loading {
                    ProgressView().frame(maxWidth: .infinity)
                } else if let steps {
                    if !steps.isEmpty {
                        Text(steps.enumerated().map { "\($0.offset + 1). \($0.element)" }.joined(separator: "\n"))
                            .watchFont(12).foregroundStyle(W.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } else {
                    Text(W.tr("Bez připojení se technika nenačetla.", "No connection to load the technique."))
                        .watchFont(12).foregroundStyle(W.muted)
                }
                if let note = exercise.note {
                    heading(W.tr("MOJE POZNÁMKA", "MY NOTE"))
                    Text(note).watchFont(12, .medium).foregroundStyle(W.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(W.tile, in: RoundedRectangle(cornerRadius: 10))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .task {
            async let thumb = WatchAPI.exerciseLiked(exercise.name)
            steps = await GymStore.shared.technique(exercise.name)
            loading = false
            liked = await thumb
        }
        .navigationDestination(isPresented: $swapping) {
            GymOptionsView(title: W.tr("Vyměnit cvik", "Swap exercise"), exercise: exercise.name) { option in swap?(option) }
        }
    }

    /// 👍, 👎 and Swap under the name; after 👎, Swap stands out.
    private var taste: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 5) {
                thumb(up: true)
                thumb(up: false)
                if canSwap {
                    Button { swapping = true } label: {
                        Label(W.tr("Vyměnit", "Swap"), systemImage: "arrow.triangle.2.circlepath")
                            .watchFont(12, .semibold).lineLimit(1).minimumScaleFactor(0.7)
                            .foregroundStyle(liked == false ? Color.black : W.ink)
                            .frame(maxWidth: .infinity, minHeight: 34)
                            .background(liked == false ? W.ink : W.tile, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            if failed {
                Text(W.tr("Bez připojení se neuložilo.", "Not saved: no connection."))
                    .watchFont(12).foregroundStyle(W.muted)
            } else if liked == false {
                Text(W.tr("V dalších plánech už nebude.", "Won't be in your next plans."))
                    .watchFont(12).foregroundStyle(W.muted)
            }
        }
        .padding(.top, 5)
    }

    private func thumb(up: Bool) -> some View {
        let on = liked == up
        let tint: Color = up ? W.green : W.red
        return Button {
            let before = liked
            let value: Bool? = on ? nil : up
            liked = value
            failed = false
            WKInterfaceDevice.current().play(.click)
            Task {
                guard await WatchAPI.rateExercise(exercise.name, liked: value) else {
                    liked = before
                    failed = true
                    return
                }
            }
        } label: {
            Image(systemName: up ? (on ? "hand.thumbsup.fill" : "hand.thumbsup") : (on ? "hand.thumbsdown.fill" : "hand.thumbsdown"))
                .watchFont(15, .semibold)
                .foregroundStyle(on ? tint : W.ink)
                .frame(width: 44, height: 34)
                .background(on ? tint.opacity(0.22) : W.tile, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(up ? W.tr("Baví mě", "I like it") : W.tr("Nebaví mě", "I don't like it"))
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func heading(_ text: String) -> some View {
        Text(text).watchFont(12, .semibold).foregroundStyle(W.muted).padding(.top, 6)
    }
}
