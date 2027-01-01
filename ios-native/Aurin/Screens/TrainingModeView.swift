import SwiftUI
import TipKit
import UIKit

/// Režim tréninku: one exercise and one set at a time, big enough to use
/// between sets. "Hotovo" records the set (the planned weight and reps unless
/// changed, how hard it was in words) and starts the rest (the lengths from
/// Nastavení, longer before the next exercise); after the last set comes the
/// next exercise. The plan can be reordered, shortened or extended on the way.
/// The screen stays on meanwhile.
struct TrainingModeView: View {
    /// The day whose finished workout goes on as it opens (GymSessionView).
    static var resumeOnOpen: String?
    /// The day whose Start workout was tapped (the training card, the
    /// detail): it opens with 3, 2, 1 and starts, no second Start (concept 08).
    static var startOnOpen: String?
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    let date: String
    @State private var day: GymDay?
    @State private var loading = true
    @State private var error: String?
    @State private var index = 0
    @State private var kg = ""
    @State private var reps = ""
    /// The exercise the weight and reps fields were filled for (prefill).
    @State private var fieldsFor: String?
    /// The set whose letter is being chosen (IntensitySheet).
    @State private var intensityFor: SetRef?
    /// Sets whose letter was chosen here: shown solid, not as the plan's.
    @State private var picked: Set<Int> = []
    /// The plan's letter of a set still to do whose letter was chosen here
    /// ("" for none): that set's own weight and ✦ line keep following it.
    @State private var planLetters: [Int: String] = [:]
    /// Done sets whose change to the next weight was taken with a tap ("+2,5 kg").
    @State private var applied: Set<Int> = []
    /// Sets to come whose weight or reps were typed in ahead: they keep them.
    @State private var typed = GymSessionMath.Typed()
    /// Exercises in pounds while the app is in kilos (LiftUnits): a machine in lb.
    @State private var pounds = LiftUnits.all
    @AppStorage("restSets") private var restSets = GymRestSettingsView.byExercise
    @AppStorage("restExercises") private var restExercises = 120
    @State private var restEnd: Date?
    @State private var restTotal = 90
    @State private var restStart: Date?
    /// The rest the watch sent last: not sent back to it.
    @State private var watchRest: WatchGym.Rest?
    /// The last weight and reps from the watch (not sent back).
    @State private var watchDraft: WatchGym.Draft?
    @State private var catalog: [GymCatalogExercise] = []
    @State private var dumbbells: [Double] = []
    /// The places and the active one: the cable ratio of each exercise (GymCable).
    @State private var gym: GymEquipment?
    /// The exercise whose pick set the gym's cable this workout: picking it again changes it.
    @State private var cableDefaultBy: String?
    /// The ratio today's plan of an exercise was converted from (CableConvertedRow).
    @State private var cableFrom: [String: Double] = [:]
    /// A "Not sure" answer: the card goes.
    @State private var cableTick = 0
    @State private var editing = false
    @State private var muscles: [String: [String: Double]] = [:]
    @State private var history: GymHistory = .empty
    /// How each exercise was done last time: "sides" or "both".
    @State private var sideChoices: [String: String] = [:]
    /// The heart rate zones' lower bounds (Nastavení → Tréninkové zóny).
    @State private var zoneLows: [Double] = []
    @State private var technique: String?
    @State private var historyFor: String?
    /// My form films this exercise's next set (Check form); formOn: owner and internal testers in TestFlight.
    @State private var filming: String?
    @State private var formOn = false
    /// "Odebrat tento cvik" from the menu, waiting for the yes.
    @State private var confirmRemove: String?
    /// The exercise to swap ("Nahradit cvik"), its sets still to do.
    @State private var swapping: String?
    /// The day's swaps, for "Vyměněno dnes" in the summary (GymSwaps).
    @State private var swaps: [GymSwap] = []
    /// The last swap, undoable at the top of the exercise until its first set
    /// is done (Petr decision 7: never beside Set done).
    @State private var lastSwap: SwapUndo?
    /// The alternative just swapped in, while its 4 s line shows.
    @State private var swapToast: String?
    /// An exercise removed just now (the card, a swipe or "…"): Undo over the
    /// pinned buttons for a few seconds, the same for every way (617 C7).
    @State private var lastRemoved: (name: String, day: GymDay, after: GymDay, id: UUID)?
    /// With VoiceOver long enough to get to it.
    static var undoRemoveSeconds: Double { UIAccessibility.isVoiceOverRunning ? 20 : 6 }
    /// The exercise whose Moje poznámka is being written.
    @State private var noteFor: String?
    /// The barbell set whose plates are being loaded.
    @State private var loadingBar: PlateTarget?
    private var notes: ExerciseNotes { .shared }
    @State private var saving = false
    /// After Dokončit: each app's state of the sending (nil until the answer),
    /// when it started, and Zavřít free once the workout is saved or after `closeWait`.
    @State private var sendRows: [SyncReport.Row]?
    @State private var sendStarted: Date?
    @State private var closeReady = true
    /// Dokončit could not save the workout: Zkusit znovu, and Zavřít asks first.
    @State private var saveFailed = false
    @State private var confirmUnsaved = false
    /// Only the save is waited for (usually under 1 s): the sending goes on after
    /// Zavřít through the queue, and a failed one keeps its toast. At most this long.
    static let closeWait: TimeInterval = 10
    /// Dokončit trénink was tapped: the summary shows the totals.
    @State private var finishedSession = false
    /// Dokončit is at work: a second one (the button and the end that comes by itself) waits out.
    @State private var finishing = false
    @State private var totals: (minutes: Int, kcal: Double?, avgHr: Double?, maxHr: Double?, saved: Bool)?
    /// The day as it was before this screen, for Zahodit trénink.
    @State private var original: GymDay?
    /// A day from the watch came while this screen loaded: newer than the load.
    @State private var watchTook = false
    @State private var confirmClose = false
    /// Dokončit in the header with sets still left.
    @State private var confirmFinish = false
    /// Zahodit trénink in the summary, after Dokončit.
    @State private var confirmDiscard = false
    /// Opened on a workout already finished: its summary, with the rating and
    /// Pokračovat v tréninku (Zahodit has no earlier day to go back to).
    @State private var reopened = false
    /// Pokračovat v tréninku tapped while Dokončit still saves and sends.
    @State private var resumeAfterFinish = false
    /// The workout ended itself 30 min after the last set (IdleWorkout).
    @State private var endedIdle = false
    @State private var ratingExercises = false
    @State private var picking = false
    /// The heart rate sensors, from the heart in the header.
    @State private var sensors = false
    /// "Začít trénink" tapped (the sample day has no recording to show it).
    @State private var startTapped = false
    /// Hidden with the arrow: the workout goes on, only the screen closes.
    @State private var minimizing = false
    /// An exercise other than the one under way opened in place (concept part 4).
    @State private var viewing: Int?
    /// The keyboard is up (a weight or reps typed): the pinned button steps aside.
    @State private var keyboardUp = false
    /// Bumped to bring the set at hand to the middle of the list: Set done on
    /// the phone, another exercise coming on, a tap on the header (Petr 2026-11-27).
    @State private var focusTick = 0
    /// The green "3 done" row and the "6 upcoming" row unfolded.
    /// The set the rest running now follows, and each rest taken today (by
    /// the row of the set before it), shown between the rows.
    @State private var restAfter: Int?
    @State private var restTaken: [Int: Int] = [:]
    /// "…" → Workout settings: the rests and the sound and vibration.
    @State private var workoutSettings = false
    /// Workout settings, Keep the screen on: off lets the phone sleep as usual.
    @AppStorage("gym.keepScreenOn") private var keepScreenOn = true
    /// The one-time line under the first table: what the letter is for (D-ZIVY-3).
    @AppStorage("gym.effortHintSeen") private var effortHintSeen = false
    /// The warm-up's stretches ticked (StretchingCard): all of them done, the
    /// card makes way for the first exercise.
    @AppStorage("gym.stretching.done") private var stretchesDone = ""
    /// The day's parts, their order and switches (GymDayParts).
    @AppStorage(GymDayParts.storageKey) private var dayParts = ""
    /// The warm-up, cardio or stretching running in this screen; nil: the exercise.
    @State private var activePart: GymDayPart?
    /// The loaded day stands where the workout was left (load).
    @State private var placed = false
    /// Its cardio starts at once (tapped), not when it came on after the last set.
    @State private var partAutoStart = true
    /// The part or the exercises on hand came on after the one before and wait
    /// for their own Start ("Na řadě"); only Začít trénink or a tap starts one at once.
    @State private var waiting = false
    /// Start workout: the 3, 2, 1 over the screen (StartCountdown).
    @State private var countingDown = false
    /// Edit warm-up, cardio or stretching open in place of the part (concept 08), until Done.
    @State private var editingPart: LivePartDraft?
    /// −1, Done or +1 under a running cardio, passed to it.
    @State private var cardioCommand: UUID?
    /// The warm-up's or stretching's move on screen (the header's title) and Next stretch's taps.
    @State private var partMove: String?
    /// The warm-up or stretching on screen, for the header (GuidedPart.swift).
    @State private var guided: GuidedRun?
    /// The run the hidden workout kept, until another part or exercise comes.
    @State private var guidedBack: GuidedRun?
    /// The running cardio's interval and how many there are.
    @State private var cardioInterval: (at: Int, of: Int)?
    /// The running cardio's start and end (nil: no limit), for the lock screen.
    @State private var cardioClock: CardioClock?
    /// The set a lock-screen Série hotová is saving (a second tap waits for it).
    @State private var completing: Int?
    @Environment(\.scenePhase) private var scenePhase
    private var live: LiveWorkout { LiveWorkout.shared }
    /// The clock, heart rate and recording run only after "Začít trénink" (or
    /// for a workout already under way); opening the workout starts nothing.
    private var started: Bool { live.running || startTapped }

    /// The header, the exercise or part on hand, the summary: out of body, whose
    /// modifier chain is already long for the type checker.
    private var screen: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Over the running cardio, whose colour goes up behind it.
            header.zIndex(1)
            if loading && day == nil {
                Spacer()
                ProgressView().frame(maxWidth: .infinity)
                Spacer()
            } else if let day, !day.exercises.isEmpty {
                let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
                if !finishedSession, let part = activePart, let routine = parts.routine(part, day: day) {
                    // A warm-up, cardio or stretching in this screen: the workout's
                    // time and heart rate above it, the day's parts under it. Its
                    // Edit lies over it, the runner going on underneath.
                    let free = LivePartDraft.isFree(routine)
                    let editing = editingPart?.part == part
                    ZStack(alignment: .top) {
                    // The cardio keeps its own start card; a routine waits on the card under this.
                    if part.isCardio || !free && !waiting {
                        Group { if part.isCardio { cardioRunner(part, routine, day) } else { guidedPart(part, routine, day) } }
                            .opacity(editing ? 0 : 1)
                            .allowsHitTesting(!editing)
                            .accessibilityHidden(editing)
                    } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 0) {
                            // The part's own card shows its time and heart rate (concept 08): no panel over it.
                            if waiting {
                                readyCard(.part(part), day, parts)
                            } else {
                                FreeTimeRunner(kind: part.kind, key: part.rawValue).cardSurface(cornerRadius: 22).padding(.top, 14)
                            }
                            if free {
                                Text(part.kind == .warmup ? "Rozcvič se po svém. Až budeš hotový, ťukni na Hotovo." : "Protáhni se po svém. Až budeš hotový, ťukni na Hotovo.")
                                    .font(Typo.small).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                                    .frame(maxWidth: .infinity).padding(.top, 14)
                            }
                            editPill(part, day)
                            partsList(day, parts)
                            Text(verbatim: L10n.tr("Ťukni na část a přepneš na ni."))
                                .font(Typo.caption).foregroundStyle(Palette.muted)
                                .frame(maxWidth: .infinity).padding(.top, 8)
                        }
                        .padding(.bottom, 24)
                        .opacity(paused ? 0.42 : 1)
                        .disabled(paused)
                    }
                    .scrollIndicators(.hidden)
                    // Paused in a part too: Resume under it (its own buttons stay dimmed).
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        if paused {
                            PrimaryButton(title: "Pokračovat v tréninku", systemImage: "play.fill") { live.resumeFromPause(); syncActivity() }
                                .padding(.top, 8).padding(.bottom, 6)
                        } else if free, !waiting {
                            // Free time: stopped by hand, and the workout goes on.
                            PrimaryButton(title: L10n.tr("Hotovo")) {
                                tick(part, id: LivePartDraft.freeId)
                                go(step(after: part, day), auto: false)
                            }
                            .padding(.top, 8).padding(.bottom, 6)
                        }
                    }
                    .opacity(editing ? 0 : 1)
                    .allowsHitTesting(!editing)
                    .accessibilityHidden(editing)
                    }
                    if editing, let draft = editingPart { partEditor(draft, day) }
                    }
                } else if !finishedSession, let exercise = current(day) {
                    // The workout's time, heart rate and calories stay over the list.
                    if live.running {
                        LiveStatsPanel(live: live, zoneLows: zoneLows).padding(.top, 12)
                    }
                    ScrollViewReader { reader in
                        ScrollView {
                            VStack(alignment: .leading, spacing: 0) {
                                if !started, showsParts(day, parts) {
                                    // Before Začít trénink: the whole workout in order, one start for all of it.
                                    partsList(day, parts)
                                } else if waiting {
                                    readyCard(.exercise(index), day, parts)
                                    partsList(day, parts)
                                } else {
                                    workout(day, exercise, parts)
                                }
                            }
                            .padding(.bottom, 24)
                            // Paused: the workout waits under Resume workout (concept 08).
                            .opacity(paused ? 0.42 : 1)
                            .disabled(paused)
                            .animation(.easeInOut(duration: 0.2), value: paused)
                        }
                        .scrollIndicators(.hidden)
                        // The set at hand to the middle: one rule for Set done, the next
                        // exercise and the header's tap. A frame later, once a closed
                        // card or the keyboard has left the layout.
                        .onChange(of: index) { _, _ in focusTick += 1 }
                        .onChange(of: focusTick) { _, _ in
                            Task { @MainActor in
                                try? await Task.sleep(for: .milliseconds(60))
                                withMotion(.snappy) { reader.scrollTo(Self.atHandID, anchor: .center) }
                            }
                        }
                    }
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        VStack(spacing: 8) {
                            // Undo of a removed exercise over the buttons, out of the list's scroll (617 C7).
                            undoRemoveRow(day)
                            // While a number is typed the keyboard lifts the pinned button over the
                            // next rows (Petr 2026-11-28): it steps aside, the set's own tick
                            // beside the fields is Set done, the rest counts down between the rows.
                            if !keyboardUp { pinned(day, exercise, parts) }
                        }
                        .background { LivePinnedBackground().padding(.horizontal, -20) }
                    }
                    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardUp = true }
                    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboardUp = false }
                } else if finishedSession {
                    // The summary (concept 08): Close stays at the bottom.
                    ScrollView { doneSummary(day).padding(.bottom, 24) }
                    .scrollIndicators(.hidden)
                    // The pinned paper behind Close and its line, as under the live buttons:
                    // "Anything still sending…" was drawn over the swaps (636 check).
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        closeButton(day).padding(.top, 8).padding(.bottom, 6)
                            .background { LivePinnedBackground().padding(.horizontal, -20) }
                    }
                } else {
                    ScrollView { finished(day).padding(.bottom, 24) }
                    .scrollIndicators(.hidden)
                }
            } else if day == nil, let error {
                loadFailed(error)
            } else {
                empty
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
        .overlay {
            if countingDown, let day { countdown(day) }
        }
        // Another part came on (the watch, a tap in the list): its Edit isn't open.
        .onChange(of: activePart) { _, _ in editingPart = nil }
    }

    private func countdown(_ day: GymDay) -> StartCountdown {
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        let part: GymDayPart? = showsParts(day, parts) ? parts.before(day).first { !partDone($0, day) } : nil
        let title: String = part.map { L10n.tr($0.kind.title) } ?? L10n.tr("Posilovna")
        let first: String? = part.map { parts.routine($0, day: day)?.items.first?.name } ?? current(day)?.name
        return StartCountdown(title: title, first: first, live: live,
                              onStart: { guard countingDown else { return }; countingDown = false; beginFromCountdown(day) },
                              onCancel: { guard countingDown else { return }; countingDown = false; dismiss() },
                              onConnect: { sensors = true }, paused: sensors)
    }

    /// The countdown ran out or was tapped: as Začít trénink.
    private func beginFromCountdown(_ day: GymDay) {
        if showsParts(day, GymDayParts.resolved(day, stored: dayParts, date: date)) { startWhole(day) } else { Task { await start() } }
    }

    var body: some View {
        ZStack {
            TrainingBackground()
            // The Live Activity follows the heart rate from here: read in this
            // screen's body, every beat redrew the whole workout.
            HeartRateWatch(live: live) { syncActivity(quiet: true) }
            // A part on or off, its move or its clock: the lock screen follows
            // (here, not on the chain below: it is at the type checker's limit).
            Color.clear.frame(width: 0, height: 0).accessibilityHidden(true)
                .onChange(of: activityPart) { _, _ in syncActivity() }
                .onChange(of: live.pausedAt) { _, _ in syncActivity() }
            // Another exercise came on without Set done (a set or drop set swiped
            // away, the watch, a step tapped): its own weight and reps in the
            // fields, never the last exercise's (Petr 2026-11-29: 10 kg of the
            // lateral raise in the first set of the triceps extension at 30 kg).
            Color.clear.frame(width: 0, height: 0).accessibilityHidden(true)
                .onChange(of: Self.atHandExercise(day?.exercises, index)) { _, name in refillFields(for: name) }
            // The Apple Watch's gym, 1:1 (its own view: the chain below is long enough).
            WatchGymHooks(live: live, restEnd: restEnd, sendRest: sendRest, received: receiveRest, ended: finishIfEndedOnWatch,
                          back: { Task { await catchUpWithWatch() } })
            // A weight or reps typed before the set: the lock screen shows it too (Petr 2026-11-24).
            WatchDraftHooks(kg: kg, reps: reps, row: atHand?.row, send: { sendDraft(); syncActivity() }, received: receiveDraft)
            GymReturnHook(date: date, part: activePart, guided: guided, waiting: waiting, take: takeBack)
            screen
        }
        .navBarVisibility(.hidden)
        .task { await load(); finishIfEndedOnWatch() }
        // A set or a change from the Apple Watch (WatchGymBridge.swift).
        .onReceive(NotificationCenter.default.publisher(for: .watchGym)) { note in
            guard let change = note.object as? WatchBridge.GymChange, change.date == date else { return }
            takeFromWatch(change.day)
        }
        // Discarded on the Apple Watch: the day has no workout any more.
        .onReceive(NotificationCenter.default.publisher(for: .watchGymDiscarded)) { note in
            guard note.object as? String == date else { return }
            restEnd = nil
            leave()
        }
        .onAppear {
            if keepScreenOn { ScreenAwake.hold("training") }
            minimizing = false
            model.immersive = true
            GymActivityInbox.handler = { activityAction($0) }
            // The paired sensor connects already when the workout opens, so the
            // heart shows it before Začít trénink.
            if !model.demo { HeartRateSensor.shared.connectSaved() }
        }
        .onDisappear {
            ScreenAwake.release("training"); model.immersive = false
            // Left another way than the arrow (the edge swipe, a link) while the
            // workout runs: it goes on hidden, as with the arrow.
            if !minimizing, live.running, !finishedSession, let day, current(day) != nil || activePart != nil {
                keepMinimized(day)
                minimizing = true
            }
            if minimizing {
                // The rest alarm and the Live Activity stay; their taps wait in the bar.
                let model = model
                GymActivityInbox.handler = { Self.minimizedAction($0, model: model) }
            } else {
                Task { await Reminders.restEnds(at: nil) }
                GymActivityInbox.handler = nil
                GymLiveActivity.end(all: true)
                if !live.running { HeartRateSensor.shared.disconnect() }
            }
        }
        .onChange(of: restEnd) { old, end in
            Task { await Reminders.restEnds(at: end) }
            syncActivity()
            // Over (ran out, skipped or a set began): its length stays between the rows.
            if let old, end == nil { keepRest(until: old) }
        }
        // The rest's ticks and end, whatever is open on the screen.
        .task(id: restEnd) { if let end = restEnd { await runRest(end) } }
        // A set ticked or a change: "Still working out?" waits another 10 min (IdleWorkout).
        .onChange(of: day) { _, _ in syncActivity(); live.worked() }
        .onChange(of: index) { _, _ in syncActivity(); live.worked() }
        .onChange(of: finishedSession) { _, _ in syncActivity() }
        // Each part's and exercise's own time (LiveWorkout.segments).
        // Keyed with the recording too: it starts a moment after Začít trénink.
        .onChange(of: "\(live.running)|\(focusKey ?? "")", initial: true) { _, _ in if let key = focusKey { live.focus(key) } }
        // Back from the lock screen after the rest ran out: straight to the set.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, let end = restEnd, end <= Date() { restEnd = nil }
            // Back in the app: a Live Activity iOS refused in the background starts now.
            if phase == .active { syncActivity() }
        }
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { techniqueSheet($0) }
        .sheet(item: Binding(get: { historyFor.map { Named(name: $0) } }, set: { historyFor = $0?.name })) { techniqueSheet($0, history: true) }
        .modifier(FormEntry(filming: $filming, on: $formOn))
        // Zavřít waits for the sending, at most closeWait.
        .task(id: sendStarted) { await freeCloseLater() }
        .confirmationDialog("Ukončit trénink?", isPresented: $confirmClose, titleVisibility: .visible) {
            // Later: the clock and heart rate stop now and start again on return.
            Button("Pokračovat později") { live.reset(); dismiss() }
            Button("Zahodit trénink", role: .destructive) { Task { await discard() } }
        } message: {
            // Resumed after Dokončit too: the sets finished before go with it.
            if day?.exercises.contains(where: { $0.sets.contains(where: \.done) }) == true { Text("Zahodit trénink smaže i hotové série.") }
        }
        .confirmationDialog("Dokončit trénink?", isPresented: $confirmFinish, titleVisibility: .visible) {
            Button("Dokončit trénink") { Task { await finish() } }
            Button("Pokračovat v tréninku", role: .cancel) {}
        } message: {
            Text("Ještě nemáš hotové všechny série.")
        }
        .confirmationDialog("Trénink není uložený", isPresented: $confirmUnsaved, titleVisibility: .visible) {
            Button("Zkusit uložit znovu") { Task { await retrySave() } }
            Button("Zavřít") { live.reset(); dismiss() }
            Button("Zrušit", role: .cancel) {}
        } message: {
            Text("Série zůstávají v telefonu, ale na serveru ani v týdnu trénink zatím není.")
        }
        .confirmationDialog("Zahodit trénink?", isPresented: $confirmDiscard, titleVisibility: .visible) {
            Button("Zahodit trénink", role: .destructive) { Task { await discard() } }
        } message: {
            Text("Trénink zmizí z plánu dne, smažou se zapsané série i trénink uložený do Apple Health.")
        }
        .sheet(isPresented: $picking) {
            GymExerciseSearch(date: date, history: history, catalog: catalog, used: Set(day?.exercises.map(\.name) ?? [])) { name in
                Task { await add(name) }
            }
        }
        .sheet(item: $intensityFor) { ref in
            let set: GymSet? = day?.exercises.flatMap(\.sets).first(where: { $0.row == ref.id })
            let remove: (() -> Void)? = set?.drop == true && set?.done == false ? { Task { await removeDrop(ref.id) } } : nil
            IntensitySheet(title: set.map { $0.drop ? L10n.tr("Dropset") : $0.warmup ? L10n.tr("Rozcvička") : L10n.f("Série %@", $0.number) } ?? "",
                           selected: set?.intensity, onRemoveDrop: remove) { letter in
                Task { await pickIntensity(ref.id, letter) }
            }
        }
        .sheet(isPresented: $workoutSettings) { workoutSettingsSheet }
        .sheet(isPresented: $sensors) {
            NavigationStack { HeartRateSensorView() }
                .presentationDetents([.medium, .large])
        }
        // Replace exercise (concept 07, 16 Nov): search, filters and Coach recommends in one sheet.
        .sheet(item: Binding(get: { swapping.map { Named(name: $0) } }, set: { swapping = $0?.name })) { item in
            let sets = day?.exercises.filter { $0.name == item.name }.flatMap(\.sets).filter { !$0.warmup } ?? []
            ReplaceExerciseSheet(date: date, exercise: item.name, catalog: catalog, history: history,
                                 inPlan: day?.exercises.map(\.name) ?? [], done: sets.filter(\.done).count, total: sets.count,
                                 fromPlan: swaps.first { $0.to == item.name }?.from, everyWorkout: true) { alt, every in
                Task {
                    await swapExercise(item.name, for: alt)
                    // "Replace in every workout": as "Next time too" in the summary.
                    if every, let swap = swaps.first(where: { $0.to == alt.name }) { await keepSwap(swap, true) }
                }
            }
            .task { if let day { await loadMuscles(day) } }
        }
        .sheet(item: Binding(get: { noteFor.map { Named(name: $0) } }, set: { noteFor = $0?.name })) { item in
            ExerciseNoteSheet(exercise: item.name)
        }
        .onChange(of: catalog) { _, list in
            // The bars of the lifts with plates, for the watch's rest too.
            for e in list { if let bar = PlateBar.usual(e.stations ?? []) { PlateBar.known[e.name] = bar } }
            if let day, !model.demo { WatchBridge.shared.gymSaved(day, date: date) }
        }
        .sheet(item: $loadingBar) { target in
            MachineLoadSheet(target: target, pounds: lb(target.exercise), setPounds: { on in
                if let exercise = day?.exercises.first(where: { $0.name == target.exercise }) { setPounds(exercise, on) }
            }) { total in loaded(total, on: target) }
        }
        .sheet(isPresented: $editing) {
            if let day {
                EditExercisesSheet(day: day, catalog: catalog, current: index,
                                   kgFor: { name in GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { c in c.name == name }).work.first?.kg }) { edited, original in
                    // Sets ticked on the watch while the sheet was open stay ticked.
                    let merged = self.day.map { edited.carryingProgress(from: $0, since: original) } ?? edited
                    Task { await saveEdited(merged) }
                }
            }
        }
    }

    /// The concept's header: a grab handle (drag down hides the workout, it goes
    /// on in the bar), the exercise or part in serif with its own time under it,
    /// Finish, and the capsule [Coach, …] top right (coach first, Petr's "B").
    /// The dashes under it are the exercises: done green, under way amber.
    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            if canHide {
                Capsule().fill(Palette.faint.opacity(0.45)).frame(width: 36, height: 5)
                    .frame(maxWidth: .infinity, minHeight: 20)
                    .contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 10).onEnded { drag in
                        if drag.translation.height > 40 { minimize() }
                    })
                    .accessibilityElement()
                    .accessibilityLabel(L10n.tr("Skrýt trénink"))
                    .accessibilityAddTraits(.isButton)
                    .accessibilityAction { minimize() }
            }
            HStack(alignment: .top, spacing: 8) {
                // The summary closes with Done.
                if !canHide, !finishedSession {
                    CircleButton(systemImage: "xmark", label: L10n.tr("Ukončit režim tréninku")) { close() }
                        .disabled(closeLocked).opacity(closeLocked ? 0.35 : 1)
                }
                // The summary has its own title: nothing above it.
                if let day, !day.exercises.isEmpty, !finishedSession {
                    if let draft = editingPart, draft.part == activePart {
                        editHead(draft)
                    } else if let part = activePart, part.isCardio, let cardioInterval, !waiting {
                        CardioHead(at: cardioInterval.at, of: cardioInterval.of) { edit(part, day) }
                    } else if let guided, let part = activePart, !waiting {
                        GuidedHead(run: guided, kind: part.kind) {
                            Button { edit(part, day) } label: { Label(L10n.tr(Self.editTitle(part)), systemImage: "pencil") }
                        }
                    } else {
                        headTitleBlock(day)
                            .contentShape(Rectangle())
                            .onTapGesture { backToSet() }
                            .accessibilityAction(named: L10n.tr("Na aktuální sérii")) { backToSet() }
                    }
                    Spacer(minLength: 4)
                    if let draft = editingPart, draft.part == activePart {
                        // Edit: Done keeps the change for today.
                        Button { applyEdit() } label: {
                            Text("Hotovo").font(.subheadline.weight(.semibold)).foregroundStyle(draft.canSave ? Palette.green : Palette.muted)
                                .padding(.horizontal, 14).frame(height: 40)
                                .chromeGlass(in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .tapTarget(width: 60, height: 40)
                        .disabled(!draft.canSave)
                    } else if started, current(day) != nil || activePart != nil {
                        // Sets still left here: asked first, a tap by mistake ends nothing.
                        Button { if current(day) != nil { confirmFinish = true } else { Task { await finish() } } } label: {
                            Text("Dokončit").font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                                .padding(.horizontal, 15).frame(height: 44)
                                .chromeGlass(in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .tapTarget(width: 60, height: 40)
                        .disabled(saving)
                    }
                    if let exercise = current(day) {
                        CoachEntry(subject: .workout(day, exercise: exercise, resting: restEnd != nil, restSeconds: restTotal, date: date),
                                   menu: AnyView(menuItems(day, exercise)), hint: false)
                            // On the capsule with "…": its popover points at the menu it came from (617 C21).
                            .modifier(removeDialog)
                    }
                } else if finishedSession, let day, !day.exercises.isEmpty {
                    // The summary: its title, the coach about this workout top right.
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: doneTitle(day)).scaledFont(32, weight: .bold).tracking(-1.4).foregroundStyle(TrainingLook.ink)
                            .lineLimit(2).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
                        Text(verbatim: title(day)).font(.footnote).foregroundStyle(TrainingLook.muted)
                    }
                    Spacer(minLength: 8)
                    CoachEntry(subject: doneSubject(day), hint: false)
                } else {
                    Spacer()
                }
            }
            if let day, !finishedSession, started, day.exercises.count > 1, activePart == nil || waiting {
                ExerciseSegments(exercises: day.exercises, current: activePart == nil ? index : nil)
                    // The thin dashes get a finger's height (44 pt) to tap.
                    .contentShape(Rectangle().inset(by: -20))
                    .onTapGesture { backToSet() }
                    .accessibilityAddTraits(.isButton)
            }
        }
    }

    /// The exercise or part in serif, its own time under it.
    private func headTitleBlock(_ day: GymDay) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            // The whole name on up to two lines (Petr 2026-11-22: always see
            // which exercise it is); only a name longer still shrinks a little.
            LiveTitle(text: headTitle(day))
            HStack(spacing: 8) {
                if let part = activePart, headTitle(day) != L10n.tr(part.kind.title) {
                    Text(verbatim: L10n.tr(part.kind.title)).font(Typo.small).foregroundStyle(Palette.secondary)
                }
                if live.running, let key = headKey(day) { HeadClock(live: live, key: key, exercise: activePart == nil) }
                if activePart == nil, let letter = ExerciseOrder.letter(current(day)?.superset) {
                    Text(verbatim: L10n.f("Supersérie %@", letter)).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.indigo)
                }
            }
        }
    }

    /// Edit warm-up / cardio / stretching, for today only.
    private func editHead(_ draft: LivePartDraft) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: L10n.tr(Self.editTitle(draft.part))).font(Typo.heading(27, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                .lineLimit(2).minimumScaleFactor(0.8)
            Text("Jen dnes").font(Typo.small).foregroundStyle(Palette.secondary)
        }
    }

    /// The workout runs: the grab handle hides it, no close button.
    private var canHide: Bool {
        guard started, !finishedSession, let day else { return false }
        return current(day) != nil || activePart != nil
    }

    /// The exercise under way, or the warm-up, cardio or stretching on screen.
    private func headTitle(_ day: GymDay) -> String {
        if let part = activePart {
            // The cardio by its machine ("Exercise bike"), as concept 08.
            if part.isCardio { return GymCardio.name(GymDayParts.resolved(day, stored: dayParts, date: date).choice(part).type) }
            // The move on screen ("Hip flexor stretch"), the part under it; Free time has none.
            if !waiting, let partMove, !LivePartDraft.isFree(GymDayParts.resolved(day, stored: dayParts, date: date).routine(part, day: day)) {
                return partMove
            }
            return L10n.tr(part.kind.title)
        }
        return current(day)?.name ?? title(day)
    }

    /// Whose time runs under the title.
    private func headKey(_ day: GymDay) -> String? {
        activePart?.rawValue ?? current(day)?.name
    }

    /// "…": the whole workout's actions in a small menu under the button. The
    /// exercise's history is a tab on its card, the sound in Workout settings.
    /// "…" → Workout settings: rests, sound and vibration, the gym's equipment, the screen.
    private var workoutSettingsSheet: some View {
        NavigationStack {
            SettingsPage(title: "Nastavení tréninku") {
                GymRestGroup()
                GymSignalsGroup()
                SettingsGroup(title: "Posilovna") {
                    NavigationLink { EquipmentView() } label: { SettingsRow(title: "Vybavení posilovny") }
                        .buttonStyle(.plain)
                }
                SettingsGroup(title: "Obrazovka") {
                    SettingsToggle(title: "Nechat obrazovku zapnutou", isOn: $keepScreenOn)
                        // Here, not on the screen's long chain (its type-check time).
                        .onChange(of: keepScreenOn) { _, on in if on { ScreenAwake.hold("training") } else { ScreenAwake.release("training") } }
                }
            }
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Hotovo") { workoutSettings = false } }
            }
        }
        .presentationDetents([.large])
    
    }

    private var paused: Bool { live.pausedAt != nil }

    @ViewBuilder
    private func menuItems(_ day: GymDay, _ exercise: GymExercise) -> some View {
        if live.canPause, !paused {
            Button { live.pause(); syncActivity() } label: { Label("Pozastavit trénink", systemImage: "pause.fill") }
        }
        if nextSet(exercise) != nil {
            Button { swapping = exercise.name } label: { Label("Vyměnit tento cvik", systemImage: "arrow.up.arrow.down") }
            Button { confirmRemove = exercise.name } label: { Label("Odebrat tento cvik", systemImage: "minus.circle") }
        }
        Button { editing = true } label: { Label("Upravit cviky", systemImage: "list.bullet") }
        // A warm-up skipped at the start, cardio or stretching: the row under the sets holds only exercises.
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        ForEach((parts.before(day) + parts.after(day)).filter { !partDone($0, day) }) { part in
            Button { go(.part(part), auto: true) } label: { Label(L10n.tr(part.kind.title), systemImage: part.kind.symbol) }
        }
        Button { sensors = true } label: {
            Label {
                Text("Zdroj tepu")
                if let source = live.heartSource { Text(verbatim: source) }
            } icon: {
                Image(systemName: "heart")
            }
        }
        Button { workoutSettings = true } label: { Label("Nastavení tréninku", systemImage: "gearshape") }
        Divider()
        Button(role: .destructive) { confirmDiscard = true } label: { Label("Zahodit trénink", systemImage: "trash") }
    }

    private func title(_ day: GymDay) -> String {
        day.planName?.nilIfBlank ?? L10n.tr("Posilovna")
    }

    // MARK: The exercise

    /// Where the exercise under way is in the list, to scroll it under the panel.
    static let runningID = "running"
    /// The row of the set at hand (one at a time).
    static let atHandID = "atHand"

    /// A tap on the header: the keyboard down (what was typed stays), another
    /// open exercise closed, and the set at hand to the middle. Nothing while a
    /// part runs, before the start or with every set done.
    private func backToSet() {
        guard activePart == nil, started, !waiting, atHand != nil else { return }
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        if viewing != nil { withMotion(.snappy) { viewing = nil } }
        focusTick += 1
    }

    /// The exercise under way with its sets, and every exercise in one row
    /// under them (approved screen training-set).
    @ViewBuilder
    private func workout(_ day: GymDay, _ exercise: GymExercise, _ parts: GymDayParts) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            undoSwapRow(day, exercise)
            if let end = restEnd, viewing != nil || restRow(exercise) == nil, let set = nextSet(exercise) {
                restCell(set, in: exercise, end: end)
            }
            // A tap in the row under it shows another exercise's sets here.
            if let at = viewing, let other = day.exercises[safe: at] {
                card(other, offset: at, running: false)
            } else {
                card(exercise, offset: index, running: true).id(Self.runningID)
            }
            if let note = GymSides.note(exercise), viewing == nil { CoachNote(text: note) }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.red) }
            exerciseRow(day)
        }
        .padding(.top, 12)
        .onChange(of: day.exercises.count) { _, count in if let v = viewing, v >= count { viewing = nil } }
        .task(id: exercise.name) { await loadMuscles(day) }
    }

    /// "Odebrat tento cvik" from the menu: the yes, with the done sets kept.
    private var removeDialog: RemoveExerciseDialog {
        RemoveExerciseDialog(name: $confirmRemove) { name in Task { await removeExercise(name) } }
    }

    private func exerciseRow(_ day: GymDay) -> some View {
        let items: [LiveExercise] = day.exercises.enumerated().map { at, e in
            let top = e.sets.last { $0.work } ?? e.sets.last
            let kg = top.flatMap { LiftWeight.shown($0.done ? $0.kg : carried($0, in: e)?.kg ?? $0.plannedKg, machineLb: lb(e.name)) }
            return LiveExercise(id: at, name: ExerciseCatalog.shownName(e.name), sets: e.workCount, weight: kg?.nilIfBlank ?? "–",
                         phase: at == index ? .now : e.sets.allSatisfy(\.done) ? .done : .ahead, superset: ExerciseOrder.letter(e.superset))
        }
        return LiveExerciseRow(items: items, open: viewing) { at in
            withMotion(.snappy) { viewing = at == index || at == viewing ? nil : at }
        } menu: { at in
            if let e = day.exercises[safe: at] {
                Button { Task { await doNow(e.name) } } label: { Label(L10n.pick("Udělat teď", "Do it now"), systemImage: "arrow.uturn.up") }
                Button { technique = e.name } label: { Label("Technika", systemImage: "info.circle") }
                Button { swapping = e.name } label: { Label("Vyměnit tento cvik", systemImage: "arrow.up.arrow.down") }
                Button { editing = true } label: { Label("Upravit cviky", systemImage: "list.bullet") }
            }
        }
    }

    /// The machine is taken: this exercise (with its superset) comes first, the
    /// one under way stays right behind it.
    private func doNow(_ name: String) async {
        guard var next = day else { return }
        let rows = next.bringForward(name, before: index)
        // Within one superset nothing moves: the partner is only opened.
        if next != day { moveState { rows[$0] } }
        viewing = nil
        index = next.exercises.firstIndex { $0.name == name } ?? index
        // Before the save: a weight typed while it runs stays.
        if let e = next.exercises[safe: index] { prefill(nextSet(e), in: e) }
        await saveDay(next)
        syncActivity()
    }

    /// An exercise's sets on the two layers. The one under way has no title:
    /// the header carries it, and a title put in when a list opened made the
    /// card jump (617 C22).
    private func card(_ exercise: GymExercise, offset: Int, running: Bool) -> some View {
        let named = !running
        return VStack(alignment: .leading, spacing: 8) {
            // Before the first set, the warm-up too: how to move (without a rest its cell is not there to say it).
            if running, restEnd == nil, !exercise.sets.contains(where: \.done), let cue = cue(exercise) {
                HStack(spacing: 8) {
                    TwoLights(size: 14).accessibilityHidden(true)
                    Text(verbatim: cue).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                }
                .padding(.horizontal, 8)
            }
            LiveSetCard(title: named ? exercise.name : nil,
                        onSettings: { workoutSettings = true },
                        onHistory: { historyFor = exercise.name },
                        onTechnique: { technique = exercise.name },
                        onFilm: formOn && FormExercise.of(exercise.name) != nil ? { filming = exercise.name } : nil,
                        // Each side only for a one-sided exercise (or one done by sides): never on a push-up (617 C15).
                        sidesOn: sidesOpen(exercise) && showsSides(exercise) ? exercise.sidesAhead : nil,
                        onSides: { Task { await setSides(exercise, !exercise.sidesAhead) } },
                        help: running ? reserveHelp(exercise) : nil,
                        onAddSet: { Task { await addSet(at: offset) } },
                        disabled: saving,
                        cable: cableChip(exercise)) {
                setTable(exercise, offset: offset, current: running ? nextSet(exercise) : nil)
            }
        }
    }

    /// Swapped just now (D-VYM-1, decision 7): for 4 s a line "Swapped for
    /// Front squat" under the header, and the old exercise folded at the top
    /// like a done one, "Back squat, 2 sets done, replaced", with Undo, far
    /// from Set done.
    @ViewBuilder
    private func undoSwapRow(_ day: GymDay, _ exercise: GymExercise) -> some View {
        if let undo = lastSwap, undo.to == exercise.name, Self.canUndo(undo, in: day) {
            if swapToast == undo.to {
                Text(verbatim: L10n.f("Nahrazeno cvikem %@", ExerciseCatalog.shownName(undo.to)))
                    .font(Typo.small).foregroundStyle(Palette.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .transition(.opacity)
                    .task(id: undo.to) {
                        try? await Task.sleep(for: .seconds(4))
                        withMotion(.easeOut) { if swapToast == undo.to { swapToast = nil } }
                    }
            }
            HStack(spacing: 8) {
                Text(verbatim: Self.replacedLine(undo))
                    .font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(2)
                Spacer(minLength: 8)
                Button { Task { await undoSwap() } } label: {
                    Text(verbatim: L10n.tr("Vrátit")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .padding(.horizontal, 14).frame(minHeight: 36)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                        .tapTarget(width: 44, height: 36)
                }
                .buttonStyle(.plain)
                .tapTarget(width: 44, height: 44)
                .accessibilityLabel(L10n.f("Vrátit výměnu, zpět na %@", ExerciseCatalog.shownName(undo.from)))
            }
            .padding(.leading, 12).padding(.trailing, 4).frame(minHeight: 44)
            .background(Palette.greenSoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }

    /// "Back squat, 2 sets done, replaced", or "Back squat, replaced" before any set.
    static func replacedLine(_ undo: SwapUndo) -> String {
        let done = undo.day.exercises.filter { $0.name == undo.from }.flatMap(\.sets).filter(\.done).count
        let name = ExerciseCatalog.shownName(undo.from)
        return done > 0 ? L10n.f("%@, %@ hotovo, nahrazeno", name, L10n.plural("%lld sérií", done)) : L10n.f("%@, nahrazeno", name)
    }

    /// Undo is offered while the exercises and their sets are as the removal
    /// left them: the watch's echo or the start and end times may change the
    /// day (it hid the row at once, 617 C7), but nothing Undo would take back.
    static func canUndoRemove(after: GymDay, now: GymDay?) -> Bool {
        guard let now else { return false }
        return now.exercises == after.exercises
    }

    @ViewBuilder
    private func undoRemoveRow(_ day: GymDay) -> some View {
        if let removed = lastRemoved, Self.canUndoRemove(after: removed.after, now: day) {
            HStack(spacing: 8) {
                Text(verbatim: L10n.f("Odebráno: %@", ExerciseCatalog.shownName(removed.name)))
                    .font(Typo.small).foregroundStyle(Palette.muted).lineLimit(2)
                Spacer(minLength: 8)
                Button { Task { await undoRemove() } } label: {
                    Text(verbatim: L10n.tr("Vrátit")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .padding(.horizontal, 14).frame(minHeight: 36)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                        .tapTarget(width: 44, height: 36)
                }
                .buttonStyle(.plain)
                .tapTarget(width: 44, height: 44)
                .accessibilityLabel(L10n.f("Vrátit %@ do tréninku", ExerciseCatalog.shownName(removed.name)))
            }
            .padding(.leading, 16).padding(.trailing, 6).padding(.vertical, 4)
            .cardSurface(cornerRadius: 22)
            .motionTransition(.move(edge: .bottom).combined(with: .opacity))
            .task(id: removed.id) {
                try? await Task.sleep(for: .seconds(Self.undoRemoveSeconds))
                if lastRemoved?.id == removed.id { withMotion(.snappy) { lastRemoved = nil } }
            }
        }
    }

    /// Takes an exercise out of today's workout: the sets done stay recorded
    /// (removeExercise), one not begun goes with its superset mark (deleteExercise).
    private func removeExercise(_ name: String) async {
        guard var next = day, let at = next.exercises.firstIndex(where: { $0.name == name }) else { return }
        let before = next
        if next.exercises[at].sets.contains(where: \.done) { next.removeExercise(at: at) } else { next.deleteExercise(at: at) }
        guard next != before else { return }
        viewing = nil
        withMotion(.snappy) { lastRemoved = (name, before, next, UUID()) }
        await saveEdited(next)
    }

    private func undoRemove() async {
        guard let removed = lastRemoved, Self.canUndoRemove(after: removed.after, now: day) else { lastRemoved = nil; return }
        lastRemoved = nil
        await saveEdited(removed.day)
    }

    /// The pinned button: Start before the start, Set done, the rest's
    /// countdown with −15 s and +15 s, or back to the exercise under way.
    @ViewBuilder
    private func pinned(_ day: GymDay, _ exercise: GymExercise, _ parts: GymDayParts) -> some View {
        Group {
            if !started {
                Button {
                    if showsParts(day, parts) { startWhole(day) } else { Task { await start() } }
                } label: {
                    Text("Začít trénink")
                }
                .buttonStyle(TrainingMainButton())
            } else if paused {
                Button { live.resumeFromPause(); syncActivity() } label: { Text("Pokračovat v tréninku") }
                    .buttonStyle(TrainingMainButton())
            } else if waiting {
                EmptyView()
            } else if let end = restEnd {
                LiveRestButton(end: end, shift: { shiftRest($0) }) {
                    viewing = nil
                    restEnd = nil
                }
            } else if viewing != nil {
                Button { withMotion(.snappy) { viewing = nil } } label: { Text(verbatim: L10n.f("Zpět na %@", exercise.name)) }
                    .buttonStyle(TrainingMainButton())
            } else if let set = nextSet(exercise) {
                Button { Task { await complete(set) } } label: { Text(verbatim: L10n.tr(saving ? "Ukládám…" : "Série hotová")) }
                .buttonStyle(TrainingMainButton())
                .disabled(saving)
                // VoiceOver hears which set of which exercise (617 C14).
                .accessibilityLabel(L10n.f("Série hotová: %@, %@", exercise.name,
                                           set.warmup ? L10n.tr("rozcvička") : set.drop ? L10n.tr("dropset") : L10n.f("Série %@", set.number)))
            }
        }
        .padding(.top, 8).padding(.bottom, 6)
    }

    /// The done set the running rest's cell stands under in the exercise's
    /// table: the one the rest began after, with a set still to do after it.
    private func restRow(_ exercise: GymExercise) -> Int? {
        guard restEnd != nil, let row = restAfter, exercise.sets.contains(where: { $0.row == row }),
              exercise.sets.first(where: { $0.row > row })?.done == false else { return nil }
        return row
    }

    /// "RIR 2 means you could do 2 more reps." under the table until the first choice.
    private func reserveHelp(_ exercise: GymExercise) -> String? {
        guard !effortHintSeen, restEnd == nil, let rir = nextSet(exercise).flatMap(GymRIR.of) else { return nil }
        return "RIR " + GymRIR.text(rir) + ": " + GymRIR.meaning(rir) + "."
    }

    /// The rest's cell (approved screen training-set): the time left, the next
    /// set's weight and reps to change right here, and the offered weight.
    private func restCell(_ set: GymSet, in exercise: GymExercise, end: Date) -> some View {
        let pounds = lb(exercise.name)
        let first = !exercise.sets.contains(where: \.done)
        let label: String = set.warmup ? L10n.tr("Rozcvička")
            : first ? String(format: L10n.pick("Série %@ z %@", "Set %@ of %@"), set.number, String(exercise.workCount))
            : L10n.tr("Další série") + " " + set.number
        var weightTap: (() -> Void)? = nil
        if let target = plateTarget(set, in: exercise, shown: kg.isEmpty ? restKg(set, in: exercise) : kg) { weightTap = { loadingBar = target } }
        let tip = advice(set, in: exercise)
        return LiveRestCell(end: end, total: restTotal, label: label, kg: noWeight(exercise) ? nil : $kg, reps: $reps,
                            unit: LiftWeight.unit(machineLb: pounds), repsHint: (carried(set, in: exercise)?.reps ?? set.plannedReps).map(Fmt.range) ?? "",
                            cue: cue(exercise), advice: tip, onWeight: weightTap,
                            onRIR: { rir in if let row = tip?.row { Task { await pickRIR(row, rir) } } },
                            onTake: { if let row = tip?.row { takeAdvice(row, in: exercise) } })
    }

    /// "Lower in 2–3 s, explode up": the tempo the plan gives the exercise's work sets (GymCue).
    private func cue(_ exercise: GymExercise) -> String? {
        GymCue.tempo(exercise.sets.first { $0.work }?.note)
    }

    private func showsSides(_ exercise: GymExercise) -> Bool {
        exercise.bySides || GymSides.oneSided(exercise.name) || sideChoices[exercise.name] == "sides"
    }

    /// Sets left to do: the sides can still change.
    private func sidesOpen(_ exercise: GymExercise) -> Bool {
        !exercise.switchable.isEmpty
    }

    private func setSides(_ exercise: GymExercise, _ on: Bool) async {
        guard var next = day, let offset = next.exercises.firstIndex(where: { $0.id == exercise.id }) else { return }
        let moved = next.setSides(at: offset, on)
        if on { rowsBack(moved) } else { rowsGone(moved) }
        day = next
        sideChoices[exercise.name] = on ? "sides" : "both"
        GymSides.pickedBoth(exercise.name, !on)
        guard !model.demo else { return }
        saving = true
        defer { saving = false }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// The sets, with no rest lines between the rows (set screen v13): the
    /// rest running now is a cell under the set just done, with the next set's
    /// target. Without a rest the coach's change for the set at hand ("Set 1
    /// only 6 of 8. Next one lighter.") is under its row.
    private func setTable(_ exercise: GymExercise, offset: Int, current set: GymSet?) -> some View {
        let last = cableShown(history.last(exercise.name, before: date), exercise)
        // The rest after one of these sets: its cell says how the next set's weight moved.
        let resting = restEnd != nil && exercise.sets.contains { $0.row == restAfter }
        return VStack(spacing: 0) {
            if let asked = cableAsks(exercise), let top = asked.sets.compactMap(\.kg).max() {
                CableLastTimeCard(kg: (LiftWeight.shown(GymDay.kgText(top), machineLb: lb(exercise.name)) ?? "") + " " + LiftWeight.unit(machineLb: lb(exercise.name))) { r in
                    Task { await relabelLast(exercise, asked.date, r) }
                }
                .padding(.bottom, 6)
            }
            GymSetTableHeader(exercise: exercise.name, pounds: lb(exercise.name), effort: true,
                              noWeight: noWeight(exercise)) { on in setPounds(exercise, on) }
            ForEach(tableRows(exercise, current: set)) { s in
                // Swiped left: just this set goes away (a done one, a warm-up too).
                setRow(s, exercise, current: set, last: last, offset: offset)
                    .modifier(SwipeToDelete(enabled: !saving) { Task { await deleteSet(s) } })
                    .id(s.row == set?.row ? Self.atHandID : "set\(s.row)")
                if !resting, s.row == set?.row, let tip = advice(s, in: exercise), tip.delta != nil {
                    LiveAdviceLine(advice: tip) { takeAdvice(tip.row, in: exercise) }.padding(.horizontal, 12).padding(.vertical, 6)
                } else if !resting, s.row == set?.row, let change = warmupMoved(s, in: exercise) {
                    AdjustmentNote(text: change.text, keep: change.keep) { keepPlan(in: exercise) }
                        .padding(.horizontal, 8).padding(.vertical, 2)
                }
                if let end = restEnd, viewing == nil, restRow(exercise) == s.row, let next = exercise.sets.first(where: { $0.row > s.row }) {
                    // The next set is in the cell: its row comes back when the rest is over.
                    restCell(next, in: exercise, end: end).id(Self.atHandID)
                        .padding(.horizontal, 4).padding(.vertical, 4)
                    if let change = warmupMoved(next, in: exercise) {
                        AdjustmentNote(text: change.text, keep: change.keep) { keepPlan(in: exercise) }
                            .padding(.horizontal, 8).padding(.vertical, 2)
                    }
                } else if s.row != exercise.sets.last?.row {
                    Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.horizontal, 8)
                        .accessibilityHidden(true)
                }
            }
            if let from = cableFrom[exercise.name], let last = history.last(exercise.name, before: date) {
                CableConvertedRow(from: from) { r in Task { await relabelLast(exercise, last.date, r) } }
            }
        }
        // Fixed columns: past xLarge the "Last time" column is left too narrow on a 402 pt iPhone.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .padding(.horizontal, 4)
    }

    /// The table's rows: the warm-ups step aside once a work set is at hand,
    /// and the set the running rest leads to is in the rest's cell.
    private func tableRows(_ exercise: GymExercise, current set: GymSet?) -> [GymSet] {
        let resting = viewing == nil ? restRow(exercise) : nil
        return exercise.sets.filter { s in
            if s.warmup, s.done, set?.warmup == false, s.row != resting { return false }
            return resting == nil || s.row != set?.row
        }
    }

    /// The rest the app gives after a set (as Set done starts it): none into a
    /// drop set, the plan's switch into the other side, a minute after a warm-up, the longer one
    /// before the next exercise after the last set.
    private func plannedRest(after s: GymSet, next: GymSet?, offset: Int) -> Int? {
        guard let next else {
            guard let day, let after = Self.nextUndone(day.exercises, after: offset), after > offset else { return nil }
            return GymRestSettingsView.before(day.exercises[safe: after], setting: restExercises)
        }
        if next.drop && next.side == s.side { return 0 }
        if s.side == "L" && next.side == "P" && next.number == s.number && next.warmup == s.warmup && next.drop == s.drop { return s.plannedSideRest ?? 0 }
        return s.warmup ? 60 : GymRestSettingsView.between(s, setting: restSets)
    }

    private func lb(_ name: String) -> Bool { pounds.contains(name) }

    /// No kg column: no weight anywhere in the sheet and a bodyweight exercise
    /// by the catalog (only the floor), so a new lift without a plan keeps it.
    private func noWeight(_ exercise: GymExercise) -> Bool {
        guard GymSessionMath.noWeight(exercise),
              let stations = catalog.first(where: { $0.name == exercise.name })?.stations else { return false }
        return !stations.isEmpty && Set(stations).isSubset(of: ["floor_mats"])
    }

    /// An exercise switched to pounds or back: the weight typed for the set at
    /// hand stays the same weight, and the watch gets it with the plan.
    private func setPounds(_ exercise: GymExercise, _ on: Bool) {
        guard lb(exercise.name) != on else { return }
        // The machine is in pounds, not one exercise: the others on the same
        // machine follow (Petr 2026-12-11: Abduction machine forward lean came back in kg).
        let stations = catalog.first { $0.name == exercise.name }?.stations ?? []
        let machine = stations.count == 1 && !LiftUnits.notMachines.contains(stations[0])
        let names = machine ? catalog.filter { $0.stations == stations }.map(\.name) : []
        let switched = Set(names + [exercise.name])
        // The fields are the current exercise's, tapped or on the same machine:
        // switched from a finished one, 40 kg typed here was saved as 40 lb.
        if let name = day.flatMap(current)?.name, switched.contains(name), lb(name) != on {
            kg = LiftWeight.shown(LiftWeight.kgText(kg, machineLb: lb(name)).nilIfBlank, machineLb: on) ?? ""
        }
        for name in switched { LiftUnits.set(name, pounds: on) }
        pounds = LiftUnits.all
        if let day, !model.demo { WatchBridge.shared.gymSaved(day, date: date) }
    }

    // MARK: Cable ratio (GymCable)

    private var place: GymPlace? { gym?.places?.first { $0.id == gym?.activePlace } }

    private func onCables(_ name: String) -> Bool { GymCable.on(catalog.first { $0.name == name }?.stations) }

    private func cableStep(_ name: String) -> Double { GymCable.step(pounds: lb(name) || Units.weightUnit == "lb") }

    /// The ratio today's planned kg are in: the sheet's, else the last
    /// session's own. A last session without a ratio: not known, so a pick
    /// labels the numbers and converts nothing.
    private func planRatio(_ name: String, in day: GymDay) -> Double? {
        day.cableRatio(name) ?? history.last(name, before: date)?.sets.compactMap(\.ratio).first
    }

    private func cableChip(_ exercise: GymExercise) -> LiveCableChip? {
        guard onCables(exercise.name), let place, let day else { return nil }
        let name = ExerciseCatalog.shownName(exercise.name)
        let header = place.cableRatio == nil
            ? L10n.f("Nastaví kladku pro všechny cviky v posilovně %@. Jednotlivé cviky můžeš změnit později.", place.name)
            : L10n.f("%@ v posilovně %@.", name, place.name)
        return LiveCableChip(ratio: day.cableRatio(exercise.name), header: header) { r in
            Task { await pickCable(exercise.name, r) }
        }
    }

    /// The last session with no ratio while today's is known: asked once above the table.
    private func cableAsks(_ exercise: GymExercise) -> GymHistory.Session? {
        guard onCables(exercise.name), day?.cableRatio(exercise.name) != nil, cableTick >= 0 else { return nil }
        return GymCable.asks(history.exercise(exercise.name), before: date)
    }

    /// Last time in the numbers of today's cable.
    private func cableShown(_ last: GymHistory.Session?, _ exercise: GymExercise) -> GymHistory.Session? {
        guard let last, let today = day?.cableRatio(exercise.name), onCables(exercise.name) else { return last }
        return GymCable.shown(last, today: today, step: cableStep(exercise.name))
    }

    /// Each cable exercise on today's ratio of the place: the sets not done
    /// yet converted from the plan's ratio; not sure: no ratio on its sets
    /// (the server's guess is not saved as if picked).
    private func applyCable() async {
        guard var next = day, !model.demo, place != nil else { return }
        for e in next.exercises where onCables(e.name) && e.sets.contains(where: { !$0.done }) {
            let today = GymCable.ratio(e.name, at: place), sheet = next.cableRatio(e.name)
            guard sheet != today else { continue }
            let from = planRatio(e.name, in: next)
            let step = cableStep(e.name), entry = history.exercise(e.name)
            next.setCable(e.name, today) { kg, work in
                guard let from, let today else { return kg }
                return GymCable.plan(kg, from: from, to: today, history: entry, step: step, work: work)
            }
            if let from, let today, from != today { cableFrom[e.name] = from }
        }
        guard next != day else { return }
        await saveCable(next)
    }

    /// The chip's pick: all of today's sets of the exercise. The first pick
    /// at a gym (or a new pick on that exercise this workout) is the gym's;
    /// any other is the exercise's own. Only Settings changes the gym's after.
    private func pickCable(_ name: String, _ ratio: Double?) async {
        guard var next = day, var g = gym, let i = g.places?.firstIndex(where: { $0.id == g.activePlace }) else { return }
        let before = history.exercise(name).map { GymHistory.Exercise(name: $0.name, sessions: $0.sessions.filter { $0.date < date }) }
        next.pickCable(name, ratio, history: before, step: cableStep(name))
        var p = g.places![i]
        if (p.cableRatio == nil && cableDefaultBy == nil && ratio != nil) || cableDefaultBy == name {
            p.cableRatio = ratio.map { Int($0) }
            p.cableOwn?[name] = nil
            cableDefaultBy = name
        } else {
            p.cableOwn = (p.cableOwn ?? [:]).merging([name: ratio.map { Int($0) } ?? 0]) { $1 }
        }
        g.places![i] = p
        gym = g
        cableFrom[name] = nil
        day = next
        // The gym's ratio now: the other cable exercises of the day follow it.
        await applyCable()
        if day == next { await saveCable(next) }
        if let saved = try? await model.api.saveGymPlaces(g.places ?? [], active: g.activePlace ?? p.id) { gym = saved }
    }

    /// "Which cable was that on?": that one session gets the ratio (the
    /// server's history too); today's plan follows what it was really on.
    private func relabelLast(_ exercise: GymExercise, _ when: String, _ ratio: Double?) async {
        guard var next = day, let today = next.cableRatio(exercise.name) else { return }
        // Not sure: asked no more for that session (it stays without a ratio).
        guard let ratio else { GymCable.answeredNotSure(exercise.name, when); cableFrom[exercise.name] = nil; cableTick += 1; return }
        try? await model.api.setCableRatio(date: when, exercise: exercise.name, ratio: ratio)
        let assumed = cableFrom[exercise.name] ?? today
        if ratio != assumed {
            let step = cableStep(exercise.name)
            next.setCable(exercise.name, today) { kg, _ in GymCable.convert(kg, from: ratio, to: assumed, step: step) }
            cableFrom[exercise.name] = ratio == today ? nil : ratio
            await saveCable(next)
        }
        history = await model.gymHistory()
    }

    private func saveCable(_ next: GymDay) async {
        day = next
        if let e = next.exercises[safe: index], fieldsFor == e.name { prefill(nextSet(e), in: e) }
        do { try await model.saveGym(next, date: date) } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    private func setRow(_ s: GymSet, _ exercise: GymExercise, current: GymSet?, last: GymHistory.Session?, offset: Int) -> GymSetRow {
        let phase: GymSetRow.Phase = s.done ? .done : (s.row == current?.row ? .current : .next)
        // The sets to come show what the set before was done with.
        let carry = s.done ? nil : carried(s, in: exercise)
        let shownKg: String = LiftWeight.shown(s.done ? s.kg : carry?.kg ?? s.plannedKg, machineLb: lb(exercise.name)) ?? ""
        let shownReps: String = Fmt.range((s.done ? s.reps : carry?.reps ?? s.plannedReps) ?? "")
        // By sides the number shows on the L row only.
        // A warm-up set done without a letter shows W, as its sheet names the kind of set.
        let letter = s.done ? s.intensity ?? GymIntensity.from(rpe: s.rpe) ?? (s.warmup ? "W" : nil) : s.intensity
        var plateTap: (() -> Void)? = nil
        if let target = plateTarget(s, in: exercise, shown: kg.isEmpty ? shownKg : kg) {
            plateTap = { loadingBar = target }
        }
        // A done set fixed afterwards, a set to come typed in ahead.
        var edit: ((String, String) -> Void)? = nil
        if s.done {
            edit = { k, r in Task { await editDone(s, kg: k, reps: r) } }
        } else if phase == .next {
            edit = { k, r in Task { await typeAhead(s, kg: k, reps: r, shown: (kg: shownKg, reps: shownReps)) } }
        }
        return GymSetRow(label: s.warmup ? (s.side == "P" ? "" : "W") : s.drop ? "↳" : s.side == "P" ? "" : s.number, side: s.side,
                         lastTime: GymSessionMath.lastTime(s, in: exercise, last: last),
                         kg: shownKg, reps: shownReps, state: phase,
                         kgText: $kg, repsText: $reps, kgHint: shownKg, repsHint: s.plannedReps.map(Fmt.range),
                         drop: s.drop, intensity: letter, planned: !s.done && !picked.contains(s.row),
                         onIntensity: { intensityFor = SetRef(id: s.row) },
                         rir: GymRIR.of(s),
                         onRIR: s.work && phase != .next ? { rir in effortHintSeen = true; Task { await pickRIR(s.row, rir) } } : nil,
                         onEdit: edit,
                         onKgTap: plateTap,
                         large: true, noWeight: noWeight(exercise)) {
            switch phase {
            case .done: Task { await undo(s) }
            case .current: Task { await complete(s) }
            case .next:
                // The first set of an exercise opened in place: ticked, it
                // becomes the exercise under way (concept part 4).
                guard offset != index, s.row == exercise.sets.first(where: { !$0.done })?.row else { break }
                index = offset
                viewing = nil
                prefill(s, in: exercise)
                Task { await complete(s) }
            }
        }
    }

    /// The bar (or plate-loaded machine) an exercise is done with: its weight is
    /// loaded as plates. Nil for dumbbells, cables and stack machines.
    private func usualBar(_ exercise: GymExercise) -> PlateBar? {
        // The plates are in kilos: a machine in pounds is typed in.
        guard !lb(exercise.name) else { return nil }
        return PlateBar.usual(catalog.first { $0.name == exercise.name }?.stations ?? [])
    }

    /// A set's weight loaded as plates or picked on a machine's weight stack
    /// (a weight as shown); nil when neither goes with the exercise.
    private func plateTarget(_ set: GymSet, in exercise: GymExercise, shown: String) -> PlateTarget? {
        let stations = catalog.first { $0.name == exercise.name }?.stations ?? []
        let machine = WeightStack.machine(stations)
        let stack = machine && WeightStack.uses(exercise.name, stations: stations)
        // Plates are in kilos: a plate-loaded machine in pounds is typed in, a stack is not.
        let usual: PlateBar? = usualBar(exercise) ?? (stack || (machine && !lb(exercise.name)) ? .machine : nil)
        let hand = usual == nil && !lb(exercise.name) ? HandWeight.usual(stations) : nil
        guard usual != nil || hand != nil else { return nil }
        let name = ExerciseCatalog.shownName(exercise.name)
        return PlateTarget(id: set.row, exercise: exercise.name, title: set.warmup ? name : L10n.f("%@, série %@", name, set.number),
                           kg: LiftWeight.number(LiftWeight.kgText(shown, machineLb: lb(exercise.name))), usual: usual ?? PlateBar.none, stack: machine ? stack : nil,
                           oneSide: PlateBar.onePeg(exercise.name, stations: stations), stations: stations,
                           hand: hand, rack: hand?.rack(pounds: Units.imperial, own: dumbbells) ?? [])
    }

    /// The bar loaded: the set at hand takes the weight, and so do the work
    /// sets still to do (a warm-up and a weight held in the hand keep it to
    /// themselves: the next set follows by itself, one planned heavier stays). In the rest the set
    /// waits: its weight is typed in ahead, as under Teď.
    private func loaded(_ total: Double, on target: PlateTarget) {
        let text = GymCoach.kgText(total)
        let shown = LiftWeight.shown(text, machineLb: lb(target.exercise)) ?? text
        guard let exercise = day?.exercises.first(where: { $0.name == target.exercise }),
              let set = exercise.sets.first(where: { $0.row == target.id }) else { return }
        if restEnd != nil, !set.done {
            // The rest's cell shows it at once.
            if set.row == atHand?.row { kg = shown }
            Task { await typeAhead(set, kg: shown, reps: "", shown: (kg: restKg(set, in: exercise), reps: "")) }
            return
        }
        kg = shown
        guard set.work, target.hand == nil else { return }
        Task { await setWeight(text, of: exercise) }
    }

    /// "Kotouče: 20 + 10 na stranu" for a lift done with plates, at a weight as shown.
    private func platesText(_ exercise: GymExercise, _ weight: String) -> String? {
        guard let usual = usualBar(exercise), let shown = LiftWeight.number(weight) else { return nil }
        let bar = PlateBar.saved(exercise.name) ?? usual
        // One sleeve (a T-bar row): the plates are the weight, counted once.
        if bar == .machine, PlateBar.onePeg(exercise.name, stations: catalog.first(where: { $0.name == exercise.name })?.stations ?? []) {
            return PlateLoad.perSide(shown * 2, bar: 0, sizes: PlateLoad.sizes).map { L10n.f("Kotouče: %@", $0) }
        }
        guard shown > bar.weight, let plates = PlateLoad.perSide(shown, bar: bar.weight, sizes: PlateLoad.sizes) else { return nil }
        return L10n.f("Kotouče: %@ na stranu", plates)
    }

    /// "15 kg × 5–8, 3 série": the first set still to do and the sets left.
    private func nextLoad(_ next: GymExercise) -> String {
        let left: Int = next.workCount - next.doneCount
        let count: String = L10n.plural("%lld sérií", left)
        guard let set = next.sets.first(where: { !$0.done && $0.work }) else { return count }
        return GymLiveActivity.load(set, in: next) + ", " + count
    }

    /// A weight typed under Další: all its sets still to do take it.
    private func setWeight(_ kg: String, of exercise: GymExercise) async {
        guard !kg.isEmpty, var next = day else { return }
        next.replan(exercise.sets.filter { !$0.done && $0.work }.map(\.row), kg: kg, keep: typed.kg)
        guard next != day else { return }
        day = next
        guard !model.demo else { return }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    // MARK: The rest

    /// The rest ends now (a set began during it).
    private func endRest() {
        if let end = restEnd { keepRest(until: end) }
        restEnd = nil
    }

    /// A rest that ended: how long it was (never past its end, though it was
    /// cleared later, e.g. back from the lock screen) under the set before it.
    private func keepRest(until end: Date) {
        guard let row = restAfter, let start = restStart else { return }
        restTaken[row] = max(1, Int(min(Date(), end).timeIntervalSince(start).rounded()))
        restAfter = nil
    }

    /// Rows moved (a set deleted, a drop set added or removed): the rests follow their sets.
    private func moveRests(_ to: (Int) -> Int?) {
        restTaken = Dictionary(restTaken.compactMap { row, seconds in to(row).map { ($0, seconds) } }, uniquingKeysWith: { a, _ in a })
        restAfter = restAfter.flatMap(to)
    }

    /// The rest's ticks and its end, whatever is on screen (the countdown
    /// shows between the set rows and in the pinned button).
    private func runRest(_ end: Date) async {
        // The tones are planned ahead, so they sound with the phone locked too.
        let planned = GymSignals.planRest(until: end)
        // Each whole second to the end: the last ones tick (Nastavení → Posilovna).
        while true {
            let left = end.timeIntervalSinceNow
            let second = max(0, left.rounded(.up) - 1)
            if left > second { try? await Task.sleep(for: .seconds(left - second)) }
            guard !Task.isCancelled, restEnd == end else {
                // Skipped or changed: its tones stop (a new end plans its own).
                if restEnd != end { GymSignals.stopRest(end) }
                return
            }
            if second == 0 { break }
            if GymSignals.counts(Int(second)) { GymSignals.play(.tick, withSound: !planned) }
        }
        GymSignals.play(.end, withSound: !planned)
        // The rest is over: the button turns back to Set done.
        restEnd = nil
    }

    /// Every move of a part ticked (by hand or by its timer).
    private func routineDone(_ routine: GymStretching, kind: GymRoutineKind) -> Bool {
        let done = StretchingCard.done(stretchesDone, date: date)
        return !routine.items.isEmpty && routine.items.allSatisfy { done.contains(kind.key + $0.id) }
    }

    // MARK: The day's parts (one workout: warm-up, cardio, the exercises, stretching)

    /// Where the workout is: a part of the day, or an exercise by its index.
    enum Step: Equatable {
        case part(GymDayPart)
        case exercise(Int)
    }

    /// What is in front, for each part's and exercise's own time (only while the workout runs).
    private var focusKey: String? {
        guard started, !finishedSession, let day else { return nil }
        // Waiting for its Start: the time goes to no part meanwhile.
        if waiting { return Self.waitKey }
        if let part = activePart { return part.rawValue }
        // The rest before an exercise not begun yet (after the last set of the one
        // before): its own time starts when the rest ends, not with the rest.
        if restEnd != nil, let exercise = current(day), !exercise.sets.contains(where: \.done) { return Self.waitKey }
        return current(day)?.name
    }

    /// The time between a part's end and the next one's Start (LiveWorkout.segments): no row shows it.
    static let waitKey = "_waiting"

    /// A part whose every move (or its cardio) is ticked today.
    private func partDone(_ part: GymDayPart, _ day: GymDay) -> Bool {
        guard let routine = GymDayParts.resolved(day, stored: dayParts, date: date).routine(part, day: day) else { return true }
        return routineDone(routine, kind: part.kind)
    }

    /// The next exercise with sets left after `index`, else one left out before
    /// it (its machine was taken, so another came first).
    static func nextUndone(_ list: [GymExercise], after index: Int) -> Int? {
        list.indices.first { $0 > index && list[$0].sets.contains { !$0.done } }
            ?? list.indices.first { $0 < index && list[$0].sets.contains { !$0.done } }
    }

    /// The first part after the exercises not done yet (after `part` when given).
    private func nextAfterPart(_ day: GymDay, after part: GymDayPart? = nil) -> GymDayPart? {
        let after = GymDayParts.resolved(day, stored: dayParts, date: date).after(day)
        let from = part.flatMap { after.firstIndex(of: $0) }.map { $0 + 1 } ?? 0
        return after.dropFirst(from).first { !partDone($0, day) }
    }

    /// What follows `part`: the next part before the exercises, the exercises,
    /// then the parts after them; done ones are left out.
    private func step(after part: GymDayPart, _ day: GymDay) -> Step? {
        let before = GymDayParts.resolved(day, stored: dayParts, date: date).before(day)
        if let i = before.firstIndex(of: part) {
            if let next = before.dropFirst(i + 1).first(where: { !partDone($0, day) }) { return .part(next) }
            if let first = Self.nextUndone(day.exercises, after: -1) { return .exercise(first) }
            return nextAfterPart(day).map { .part($0) }
        }
        if let next = nextAfterPart(day, after: part) { return .part(next) }
        return Self.nextUndone(day.exercises, after: -1).map { .exercise($0) }
    }

    private func stepName(_ step: Step?, _ day: GymDay) -> String? {
        switch step {
        case .part(let part)?: return L10n.tr(part.kind.title)
        case .exercise(let at)?: return day.exercises[safe: at]?.name
        case nil: return nil
        }
    }

    /// Turns to a part or an exercise; `auto`: it starts at once (tapped),
    /// else it waits for its Start (it came on after the one before).
    /// During a rest a part tapped waits for its Start and the rest runs on,
    /// so back on the exercise it is still there (Petr 2026-11-24).
    private func go(_ step: Step?, auto: Bool) {
        let resting = restEnd.map { $0 > Date() } ?? false
        var auto = auto
        if case .part? = step, resting { auto = false }
        if step == nil || !resting { restEnd = nil }
        // The new part's runner names its first move when it appears.
        partMove = nil
        guided = nil
        guidedBack = nil
        cardioInterval = nil
        cardioClock = nil
        waiting = !auto && step != nil
        switch step {
        case .part(let part)?:
            partAutoStart = auto
            activePart = part
        case .exercise(let at)?:
            activePart = nil
            index = at
        case nil:
            activePart = nil
        }
    }

    /// Začít trénink with the day's parts: the time and heart rate start, and
    /// the first part not done yet comes on (or the part or exercise tapped).
    private func startWhole(_ day: GymDay, from step: Step? = nil) {
        Task { await start() }
        let first = GymDayParts.resolved(day, stored: dayParts, date: date).before(day).first { !partDone($0, day) }
        if let target = step ?? first.map({ Step.part($0) }) { go(target, auto: true) }
    }

    /// A move or the cardio done: ticked as on the gym day (StretchingCard).
    private func tick(_ part: GymDayPart, id: String) {
        let key = part.kind.key + id
        if !StretchingCard.done(stretchesDone, date: date).contains(key) {
            stretchesDone = StretchingCard.toggled(stretchesDone, date: date, id: key)
            if part.kind == .stretching, let day,
               let routine = GymDayParts.resolved(day, stored: dayParts, date: date).routine(part, day: day),
               routineDone(routine, kind: .stretching) {
                UserDefaults.standard.set(date, forKey: "gym.cooldown.completed")
            }
        }
    }

    static func editTitle(_ part: GymDayPart) -> String {
        switch part.kind {
        case .warmup: return "Upravit rozcvičku"
        case .stretching: return "Upravit protažení"
        case .cardio: return "Upravit kardio"
        }
    }

    private func edit(_ part: GymDayPart, _ day: GymDay) {
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        withMotion(.snappy) { editingPart = LivePartDraft.start(part, parts: parts, day: day) }
    }

    /// Edit warm-up, Edit cardio, Edit stretching under the part (concept 08).
    private func editPill(_ part: GymDayPart, _ day: GymDay) -> some View {
        Button { edit(part, day) } label: {
            Text(verbatim: L10n.tr(Self.editTitle(part))).font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                .padding(.horizontal, 16).frame(height: 36)
                .background(Palette.ink.opacity(0.08), in: Capsule())
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
    }

    /// The part's Edit screen in its place.
    @ViewBuilder
    private func partEditor(_ draft: LivePartDraft, _ day: GymDay) -> some View {
        // A change that arrives after the edit closed (a routine still loading) is dropped.
        let binding = Binding<LivePartDraft>(get: { editingPart ?? draft }, set: { if editingPart?.part == $0.part { editingPart = $0 } })
        if draft.part.isCardio {
            LiveCardioEditor(choice: binding.cardio)
        } else {
            LiveRoutineEditor(draft: binding, day: day, date: date, done: StretchingCard.done(stretchesDone, date: date))
                .padding(.horizontal, -20)
        }
    }

    /// Done: the change kept for today (the watch gets it with the day's plan).
    private func applyEdit() {
        guard let draft = editingPart, let day else { editingPart = nil; return }
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        // Done without a change keeps the plan's own (its length, later plan updates).
        if draft != LivePartDraft.start(draft.part, parts: parts, day: day), draft.canSave {
            dayParts = GymDayParts.saving(draft.applied(to: parts), date: date, into: dayParts)
        }
        withMotion(.snappy) { editingPart = nil }
    }

    /// The warm-up or stretching movement by movement (approved screen training-guided).
    private func guidedPart(_ part: GymDayPart, _ routine: GymStretching, _ day: GymDay) -> some View {
        let done = StretchingCard.done(stretchesDone, date: date)
        let close: () -> Void = {
            guard let day = self.day else { return }
            go(step(after: part, day), auto: false)
        }
        // Another set of movements after Edit: a new run with them. Taken back while
        // the part is already on screen: the kept run in place of the new one.
        let moves: String = routine.items.map { "\($0.id) \($0.seconds) \($0.sides)" }.joined(separator: ",")
        let kept: String = guidedBack.map { "\(ObjectIdentifier($0).hashValue)" } ?? ""
        let run: String = "\(part.rawValue)\(moves) \(routine.holds.count) \(kept)"
        return GuidedPartHost(routine, kind: part.kind, skip: Set(routine.items.map(\.id).filter { done.contains(part.kind.key + $0) }),
                              back: guidedBack,
                              after: stepName(step(after: part, day), day) ?? L10n.pick("Souhrn tréninku", "Workout summary"),
                              onItemDone: { tick(part, id: $0) }, onClose: close,
                              shown: { guided = $0; partMove = $1 })
            .id(run)
    }

    /// The cardio: its start card, then its time and heart rate on the whole screen.
    @ViewBuilder
    private func cardioRunner(_ part: GymDayPart, _ routine: GymStretching, _ day: GymDay) -> some View {
        if let item = routine.items.first {
            let clock = live.partClock(part.rawValue)
            let choice = GymDayParts.resolved(day, stored: dayParts, date: date).choice(part)
            CardioTimerView(item: item, date: date, onDone: { tick(part, id: item.id) },
                            inline: CardioTimerView.Inline(since: clock?.start, paused: clock?.paused ?? 0,
                                                           autoStart: partAutoStart, next: stepName(step(after: part, day), day),
                                                           close: {
                                                               guard let day = self.day else { return }
                                                               go(step(after: part, day), auto: false)
                                                           },
                                                           started: { waiting = false; restEnd = nil }, zoneLows: zoneLows, target: choice.target,
                                                           change: { change in
                                                               var parts = GymDayParts.resolved(day, stored: dayParts, date: date)
                                                               var choice = parts.choice(part)
                                                               change(&choice)
                                                               parts.cardio[part.rawValue] = choice
                                                               dayParts = GymDayParts.saving(parts, date: date, into: dayParts)
                                                           },
                                                           machine: choice.type, interval: { cardioInterval = ($0, $1) },
                                                           command: cardioCommand,
                                                           clock: { cardioClock = $0 }))
                .id(part.rawValue)
        }
    }

    struct PartRow: Identifiable {
        let id: String
        let step: Step
        /// The key of its time (LiveWorkout.segments).
        let key: String
        let symbol: String
        let color: Color
        let name: String
        let detail: String
        let done: Bool
        /// The warm-up, cardio or stretching (nil: an exercise).
        var part: GymDayPart? { if case .part(let part) = step { return part }; return nil }
    }

    /// The parts before the exercises, each exercise, the parts after them;
    /// `withOff`: the parts switched off for the day too (the list before the start).
    private func partRows(_ day: GymDay, _ parts: GymDayParts, withOff: Bool = false) -> [PartRow] {
        func row(_ part: GymDayPart) -> PartRow {
            PartRow(id: part.rawValue, step: .part(part), key: part.rawValue, symbol: part.kind.symbol, color: part.kind.color,
                    name: L10n.tr(part.kind.title), detail: parts.subtitle(part, day: day), done: partDone(part, day))
        }
        let exercises: [PartRow] = day.exercises.enumerated().map { at, exercise in
            PartRow(id: "\(at)-" + exercise.name, step: .exercise(at), key: exercise.name, symbol: "dumbbell", color: Palette.secondary,
                    name: exercise.name, detail: L10n.plural("%lld/%lld sérií", exercise.doneCount, exercise.workCount),
                    done: exercise.sets.allSatisfy(\.done))
        }
        let shown = parts.visible(day)
        guard withOff, let i = shown.firstIndex(of: .exercises) else {
            return parts.before(day).map(row) + exercises + parts.after(day).map(row)
        }
        return shown[..<i].map(row) + exercises + shown[(i + 1)...].map(row)
    }

    /// Before Začít trénink: the list with the switches, also when every part is
    /// off but the plan made a warm-up or stretching (else it could not come back on).
    /// Nothing switched on and none made (all off in Nastavení): straight to the exercise.
    private func showsParts(_ day: GymDay, _ parts: GymDayParts) -> Bool {
        !parts.before(day).isEmpty || !parts.after(day).isEmpty || day.warmup != nil || day.stretching != nil
    }

    /// A part switched on or off for the day, as in GymPartsCard.
    private func setPart(_ part: GymDayPart, on: Bool, _ parts: GymDayParts) {
        var next = parts
        next.off.removeAll { $0 == part }
        if !on { next.off.append(part) }
        dayParts = GymDayParts.saving(next, date: date, into: dayParts)
    }

    /// The day's parts in order, each with its time so far; a tap turns to it
    /// (before Začít trénink: starts the workout with it, and the warm-up,
    /// cardio and stretching have their switch for the day).
    private func partsList(_ day: GymDay, _ parts: GymDayParts) -> some View {
        let rows = partRows(day, parts, withOff: !started)
        let now: String? = activePart?.rawValue ?? (started ? current(day)?.name : nil)
        return VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr(started ? "Trénink" : "Dnešní trénink"))
                .font(Typo.caption).foregroundStyle(Palette.muted).textCase(.uppercase)
                .padding(.top, 12).padding(.bottom, 2)
            TimelineView(.periodic(from: .now, by: 1)) { context in
                VStack(spacing: 0) {
                    ForEach(rows) { row in
                        if row.id != rows.first?.id { Divider().overlay(Palette.hairline) }
                        let on = row.part.map(parts.isOn) ?? true
                        HStack(spacing: 10) {
                            Button {
                                if started { go(row.step, auto: true) } else { startWhole(day, from: row.step) }
                            } label: {
                                partRow(row, now: row.key == now, waits: waiting && row.key == now,
                                        seconds: started ? live.seconds(of: row.key, at: context.date) : 0)
                                    // Off stays readable: only the row fades, the switch keeps its colours.
                                    .opacity(on ? 1 : 0.55)
                            }
                            .buttonStyle(.plain)
                            .disabled(!on)
                            if !started, let part = row.part {
                                Toggle(isOn: Binding(get: { on }, set: { setPart(part, on: $0, parts) })) { EmptyView() }
                                    .toggleStyle(AurinToggleStyle())
                                    .fixedSize()
                                    .accessibilityLabel(Text(verbatim: row.name))
                            }
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 4)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 14)
    }

    /// Names and details in the lists: one line, all of it in the largest text.
    private var nameLines: Int? { textSize.isAccessibilitySize ? nil : 1 }

    private func partRow(_ row: PartRow, now: Bool, waits: Bool = false, seconds: Int) -> some View {
        HStack(spacing: 12) {
            Image(systemName: row.symbol).scaledFont(15, cap: .denseCap).foregroundStyle(row.color)
                .frame(width: 34, height: 34).background(row.color.opacity(0.12), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: row.name).font(now ? Typo.bodyStrong : .body).foregroundStyle(row.done && !now ? Palette.muted : Palette.ink).lineLimit(nameLines)
                Text(verbatim: row.detail).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(nameLines)
            }
            Spacer(minLength: 8)
            if waits {
                Text(verbatim: L10n.tr("nezačato")).font(Typo.small).foregroundStyle(Palette.muted)
            } else if seconds > 0 {
                Text(verbatim: Self.clock(seconds)).font(Typo.small).monospacedDigit().foregroundStyle(now ? Palette.ink : Palette.muted)
            }
            if waits {
                EmptyView()
            } else if now {
                Circle().fill(Palette.rust).frame(width: 8, height: 8).accessibilityHidden(true)
            } else if row.done {
                Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Palette.green)
            }
        }
        .frame(minHeight: 52)
        .contentShape(Rectangle())
        .accessibilityAddTraits(row.done ? .isSelected : [])
    }

    /// "Na řadě": the warm-up, stretching or the exercises came on after the
    /// part before and wait for their Start; the warm-up and stretching can be
    /// skipped (the cardio waits in its own screen, CardioTimerView).
    private func readyCard(_ target: Step, _ day: GymDay, _ parts: GymDayParts) -> some View {
        let part: GymDayPart? = { if case .part(let part) = target { return part }; return nil }()
        let symbol = part?.kind.symbol ?? "dumbbell"
        let color = part?.kind.color ?? Palette.secondary
        let label = L10n.tr("Na řadě") + ", " + L10n.tr(part?.kind.title ?? "Posilovna")
        let name = part.map { L10n.tr($0.kind.title) } ?? current(day)?.name ?? L10n.tr("Posilovna")
        let left: [GymExercise] = day.exercises.filter { $0.sets.contains { !$0.done } }
        let setsLeft: Int = left.reduce(0) { $0 + $1.workCount - $1.doneCount }
        let gymLine: String = L10n.plural("%lld cviků", left.count) + ", " + L10n.plural("%lld sérií", setsLeft)
        let detail: String = part.map { parts.subtitle($0, day: day) } ?? gymLine
        let start: String = part?.kind == .stretching ? "Spustit protažení" : part?.kind == .warmup ? "Spustit rozcvičku" : "Spustit posilku"
        return VStack(spacing: 14) {
            HStack(spacing: 12) {
                Image(systemName: symbol).scaledFont(19, cap: .denseCap).foregroundStyle(color)
                    .frame(width: 44, height: 44).background(color.opacity(0.14), in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: label).font(Typo.caption).foregroundStyle(color).textCase(.uppercase)
                    Text(verbatim: name).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(2)
                    Text(verbatim: detail).font(Typo.small).foregroundStyle(Palette.muted).lineLimit(nameLines)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
            PrimaryButton(title: L10n.tr(start), systemImage: "play.fill") {
                waiting = false
                // A part begun ends a rest that ran on (go).
                if part != nil { restEnd = nil }
                live.worked()
            }
            if let part {
                Button { go(step(after: part, day), auto: false) } label: {
                    Text(verbatim: L10n.tr("Přeskočit sekci")).font(Typo.bodyStrong).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity).frame(minHeight: 44)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 14)
    }

    /// "Další: Protažení": what comes after the last exercise; a tap starts it here.
    private func nextPartCard(_ part: GymDayPart, _ day: GymDay) -> some View {
        Button { go(.part(part), auto: true) } label: {
            HStack(spacing: 12) {
                Image(systemName: part.kind.symbol).scaledFont(15, cap: .denseCap).foregroundStyle(part.kind.color)
                    .frame(width: 34, height: 34).background(part.kind.color.opacity(0.14), in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    // "Next", not the "More" the shared Další key reads in English.
                    Text(verbatim: L10n.pick("Další", "Next")).font(Typo.caption).foregroundStyle(Palette.muted)
                    Text(verbatim: L10n.tr(part.kind.title)).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(nameLines)
                    Text(verbatim: GymDayParts.resolved(day, stored: dayParts, date: date).subtitle(part, day: day))
                        .font(Typo.small).foregroundStyle(Palette.secondary).lineLimit(nameLines)
                }
                Spacer(minLength: 4)
                Image(systemName: "play.fill").font(.footnote).foregroundStyle(Palette.muted).accessibilityHidden(true)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .cardSurface(cornerRadius: 22)
    }


    /// "7:12" or "1:02:05".
    static func clock(_ seconds: Int) -> String {
        let h = seconds / 3600, m = seconds / 60 % 60, s = seconds % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }

    /// "80 kg × 8".
    private func plannedLine(_ set: GymSet, in exercise: GymExercise) -> String {
        let carry = carried(set, in: exercise)
        let pounds = lb(exercise.name)
        let weight: String = LiftWeight.shown(carry?.kg ?? set.plannedKg, machineLb: pounds).map { $0 + " " + LiftWeight.unit(machineLb: pounds) + " × " } ?? ""
        return weight + Fmt.range(carry?.reps ?? set.plannedReps ?? "")
    }

    /// The weight of plannedLine, as shown ("80"); "" with none.
    private func restKg(_ set: GymSet, in exercise: GymExercise) -> String {
        let carry = carried(set, in: exercise)
        return LiftWeight.shown(carry?.kg ?? set.plannedKg, machineLb: lb(exercise.name)) ?? ""
    }

    // MARK: The end

    /// Every set done, not finished yet: the totals so far, what is left after
    /// the exercises and Dokončit trénink. Once finished, doneSummary.
    private func finished(_ day: GymDay) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            // Not done yet: the clock and heart rate run until Finish (records and changes are on the summary).
            VStack(spacing: 8) {
                SectionLabel(text: "Všechny série hotové")
                Text(title(day)).font(Typo.heading(34, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.center)
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    Text(L10n.f("Trénink běží %@", Self.clock(Int(live.elapsed(at: context.date)))))
                        .font(Typo.small).foregroundStyle(Palette.muted).monospacedDigit()
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 22)
            .padding(.bottom, 8)
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.red) }
            addExerciseButton
            // What comes after the exercises, before the session is closed (GymDayParts).
            let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
            ForEach(parts.after(day).filter { !partDone($0, day) }) { part in nextPartCard(part, day) }
            PrimaryButton(title: L10n.tr("Dokončit trénink"), systemImage: "flag.checkered", busy: saving) { Task { await finish() } }
                .disabled(saving)
        }
        // Swaps from the Apple Watch come in while the workout is open.
        .onAppear { swaps = GymSwaps.list(date) }
    }

    /// The finished workout (approved screen training-summary): the score,
    /// records, muscles and exercises, the rating, then what the phone adds:
    /// the heart rate, today's swaps, what didn't send and the way to throw it
    /// away. Resume and Done are pinned.
    private func doneSummary(_ day: GymDay) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if endedIdle {
                // It ended itself (no set for 30 min): said, Resume is beside Done (617 C4).
                Text("Trénink se ukončil sám, 30 minut po poslední sérii.")
                    .font(Typo.small).foregroundStyle(TrainingLook.muted)
                    .padding(.horizontal, 4)
            }
            workoutComplete(day)
            WorkoutFeelCard(date: date)
            // The curve with the time in zones, from the readings this phone saw.
            if let start = day.startedAt, let end = day.finishedAt, live.trail.contains(where: { $0.date >= start && $0.date <= end }) {
                WorkoutHeartCard(trail: live.trail, start: start, end: end, avg: totals?.avgHr, max: totals?.maxHr, zoneLows: zoneLows)
                    .padding(.top, 10)
            }
            // A swap made today (often on the watch): only today, or from now on.
            swapsCard
            // Only what failed to send: the rest is quiet (Close's line says it goes on).
            if shownSendRows.contains(where: { $0.status == .error }) { sendCard }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.red) }
            if !reopened {
                Button(role: .destructive) { confirmDiscard = true } label: {
                    Text("Zahodit trénink").font(Typo.bodyStrong).foregroundStyle(Palette.rust)
                        .frame(maxWidth: .infinity).frame(minHeight: 46)
                }
                .buttonStyle(.plain)
                .disabled(saving)
            }
        }
        .onAppear { swaps = GymSwaps.list(date) }
        .sheet(isPresented: $ratingExercises) {
            let names = day.exerciseNames
            GymRatingSheet(date: date, exercises: names, before: catalog.reduce(into: [:]) { out, item in if names.contains(item.name) { out[item.name] = item.liked } },
                           asksFit: false) { items in
                for item in items { if let j = catalog.firstIndex(where: { $0.name == item.exercise }) { catalog[j].liked = item.liked } }
            }
        }
        // The saved workout in the week's load and the muscles' recovery.
        .task(id: day.finishedAt) {
            guard !model.demo, day.finishedAt != nil else { return }
            await model.refreshTraining()
            await model.loadMuscles()
        }
    }

    /// Ended by itself or with sets left: the way back in. All sets done: no Resume (617 C16).
    private func canResume(_ day: GymDay) -> Bool {
        !model.demo && (endedIdle || day.exercises.contains { $0.sets.contains { !$0.done } })
    }

    private func workoutComplete(_ day: GymDay) -> WorkoutComplete {
        let kind = doneKind(day)
        let done: Int = day.exercises.reduce(0) { $0 + $1.doneCount }
        let planned: Int = GymPlanned.sets(date).flatMap { $0 > 0 ? $0 : nil } ?? day.exercises.reduce(0) { $0 + $1.workCount }
        let records = kind == .first ? [] : newRecords(day)
        let loads = WorkoutMuscles.sets(day.exercises, muscles: muscles).map {
            WorkoutComplete.Load(muscle: $0.muscle, sets: $0.sets, ready: readyText($0.muscle))
        }
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        let also = (parts.before(day) + parts.after(day)).filter { part in
            parts.routine(part, day: day).map { routineDone($0, kind: part.kind) } ?? false
        }.map { L10n.tr($0.kind.title) }
        return WorkoutComplete(kind: kind, score: kind == .planned ? GymScore(day.exercises, planned: planned, toFailure: GymPlanned.toFailure(date)) : nil,
                               doneSets: done, plannedSets: max(planned, done), numbers: doneNumbers(day), records: records.map(doneRecord),
                               loads: loads, exercises: doneExercises(day, kind: kind, records: Set(records.map(\.name))), also: also,
                               onRate: { ratingExercises = true }, onExercise: { historyFor = $0 })
    }

    private func doneTitle(_ day: GymDay) -> String {
        switch doneKind(day) {
        case .first: return L10n.pick("První trénink zapsaný", "First workout logged")
        case .early: return L10n.pick("Trénink uložený", "Workout saved")
        case .planned, .free: return L10n.pick("Trénink dokončen", "Workout complete")
        }
    }

    private func doneKind(_ day: GymDay) -> WorkoutComplete.Kind {
        // Only a history the server gave can say this is the first workout, not a failed load.
        if !model.demo, let kept = GymHistoryCache.load(), !kept.exercises.contains(where: { $0.sessions.contains { $0.date < date } }) { return .first }
        if GymPlanned.sets(date) == 0 || !day.exercises.contains(where: { $0.sets.contains { $0.work && !($0.plannedReps ?? "").isEmpty } }) { return .free }
        return day.exercises.contains { $0.doneCount < $0.workCount } ? .early : .planned
    }

    private func doneNumbers(_ day: GymDay) -> [WorkoutComplete.Number] {
        var out: [WorkoutComplete.Number] = []
        if let minutes = totals?.minutes ?? day.loggedMinutes {
            out.append(.init(label: L10n.tr("Čas"), value: String(minutes), unit: "min"))
        }
        if let strain = doneStrain(day) { out.append(.init(label: L10n.tr("Námaha"), value: Fmt.decimal(strain, digits: 1))) }
        if let bpm = totals?.avgHr { out.append(.init(label: L10n.pick("Průměrný tep", "Avg heart rate"), value: Fmt.int(bpm), unit: "bpm")) }
        if let kcal = totals?.kcal { out.append(.init(label: L10n.tr("Kalorie"), value: Fmt.int(kcal), unit: "kcal")) }
        if out.count < 3 {
            out.append(.init(label: L10n.tr("Cviky"), value: String(day.exercises.filter { $0.doneCount > 0 }.count)))
        }
        return out
    }

    /// "Ready", "Tomorrow", "Fri": when the server expects the muscle rested.
    private func readyText(_ muscle: String) -> String? {
        let today = AppModel.localDate(Date())
        let dates = (model.muscles?.muscles ?? []).filter { WorkoutMuscles.ids(muscle).contains($0.id) }.compactMap(\.readyDate)
        // The shoulder has three parts: the one rested last.
        guard let ready = dates.max() else { return nil }
        if ready <= today { return L10n.pick("Odpočatý", "Ready") }
        return ready == ISODay.shift(today, 1) ? L10n.tr("Zítra") : Fmt.capitalized(Fmt.weekdayShort(ready))
    }

    private func doneExercises(_ day: GymDay, kind: WorkoutComplete.Kind, records: Set<String>) -> [WorkoutComplete.Exercise] {
        day.exercises.filter { $0.doneCount > 0 }.map { exercise in
            let last = history.last(exercise.name, before: date)
            let grade = GymGrade.of(exercise, known: kind != .first && last != nil, record: records.contains(exercise.name),
                                    change: GymSessionMath.change(exercise, last: last))
            return WorkoutComplete.Exercise(id: exercise.id, name: exercise.name, grade: grade, sets: doneSetsText(exercise), next: nextText(exercise))
        }
    }

    /// "2 sets of 16 kg × 8, 16 kg × 7"
    private func doneSetsText(_ exercise: GymExercise) -> String {
        let pounds = lb(exercise.name)
        var groups: [(count: Int, label: String)] = []
        for set in GymScore.doneSets(exercise) {
            var sides: [String] = []
            for lift in GymSessionMath.lifts(GymExercise(name: exercise.name, superset: nil, sets: set)) {
                let label = liftText(lift, pounds: pounds)
                if !label.isEmpty, !sides.contains(label) { sides.append(label) }
            }
            let label = sides.joined(separator: " / ")
            if let at = groups.indices.last, groups[at].label == label { groups[at].count += 1 } else { groups.append((1, label)) }
        }
        return groups.map { group in
            if group.label.isEmpty { return L10n.plural("%lld sérií", group.count) }
            return group.count == 1 ? group.label : String(format: L10n.pick("%@× %@", "%@ sets of %@"), String(group.count), group.label)
        }.joined(separator: ", ")
    }

    /// The weight and reps for next time, as the exercise's history says it.
    private func nextText(_ exercise: GymExercise) -> String? {
        let lifts = GymSessionMath.lifts(exercise)
        guard !lifts.isEmpty else { return nil }
        let pounds = lb(exercise.name)
        let session = GymHistory.Session(date: date, sets: lifts)
        let next = GymCoach.nextTime(session, step: GymSessionMath.step(exercise, history: history.exercise(exercise.name)),
                                     sets: exercise.workCount, reps: GymSessionMath.repRange(exercise.sets.first(where: \.work)?.plannedReps),
                                     server: GymCoach.serverNext(exercise.name, history: history, last: session))
        guard let kg = next.kg, kg > 0 else { return L10n.plural("%lld opakování", next.reps) }
        return GymCoach.shown(kg, machineLb: pounds) + " " + LiftWeight.unit(machineLb: pounds) + " × " + String(next.reps)
    }

    /// "Today, 17:30 to 18:25" from the times in the sheet.
    private func doneWhen(_ day: GymDay) -> String? {
        guard let start = day.startedAt, let end = day.finishedAt else { return nil }
        let today = AppModel.localDate(Date())
        let dayText = Fmt.capitalized(Fmt.relativeDay(date, today: today))
        let clock: (Date) -> String = { $0.formatted(Date.FormatStyle(date: .omitted, time: .shortened).locale(Fmt.locale)) }
        return dayText + ", " + L10n.f("%@ až %@", clock(start), clock(end))
    }

    /// What this workout added to today's strain, once the server has it (today
    /// only): the done gym workout of Today that began within 20 min of this one.
    private func doneStrain(_ day: GymDay) -> Double? {
        guard date == AppModel.localDate(Date()), let today = model.today,
              let start = day.startedAt else { return nil }
        let startMinute = Calendar.current.component(.hour, from: start) * 60 + Calendar.current.component(.minute, from: start)
        let item = today.plan.first { item in
            guard item.kind == "workout", item.done, item.sport == "strength", let time = item.time ?? item.session?.time else { return false }
            let parts = time.split(separator: ":").compactMap { Int($0) }
            guard parts.count >= 2 else { return false }
            return abs(parts[0] * 60 + parts[1] - startMinute) <= 20
        }
        return item?.strain.flatMap { $0 > 0 ? $0 : nil }
    }

    private func doneRecord(_ record: NewRecord) -> WorkoutComplete.Record {
        let pounds = lb(record.name)
        // Whole lifts ("100 kg × 2"): records go by the estimated max, not the weight alone.
        return WorkoutComplete.Record(name: ExerciseCatalog.shownName(record.name), value: liftText(record.lift, pounds: pounds),
                                      was: liftText(record.old, pounds: pounds))
    }

    /// "65 kg × 8", without a weight "12 reps".
    private func liftText(_ lift: GymHistory.Lift, pounds: Bool) -> String {
        guard let kg = lift.kg, kg > 0 else { return lift.reps.map { L10n.plural("%lld opakování", Int($0)) } ?? "" }
        let weight = GymCoach.shown(kg, machineLb: pounds) + " " + LiftWeight.unit(machineLb: pounds)
        return weight + (lift.reps.map { " × " + Fmt.int($0) } ?? "")
    }

    /// The coach about this finished workout.
    private func doneSubject(_ day: GymDay) -> CoachSubject {
        let sets = day.exercises.reduce(0) { $0 + $1.doneCount }
        return CoachSubject(kind: .activity, title: title(day),
                            line: [doneWhen(day), L10n.plural("%lld sérií", sets)].compactMap { $0 }.joined(separator: ", "),
                            date: date, sport: "gym", view: "workouts", symbol: "dumbbell", color: Palette.Sport.gym,
                            questions: ["Jak se mi tahle posilovna povedla?", "Kolik mám dát příště?", "Co mám dát zítra?"])
    }

    struct NewRecord: Identifiable {
        let name: String
        let lift: GymHistory.Lift
        /// The record before today.
        let old: GymHistory.Lift
        var id: String { name }
    }

    private func newRecords(_ day: GymDay) -> [NewRecord] {
        var out: [NewRecord] = []
        for exercise in day.exercises {
            let lifts = GymSessionMath.lifts(exercise)
            guard let best = lifts.max(by: { GymSessionMath.e1rm($0) < GymSessionMath.e1rm($1) }),
                  let old = GymSessionMath.record(history.exercise(exercise.name), before: date) else { continue }
            // Compared as shown: 100 lb today (45.36 kg) and 100 lb saved as 45.3 kg are the same lift.
            let shown = { (lift: GymHistory.Lift) in GymSessionMath.shown(lift, machineLb: lb(exercise.name)) }
            if GymSessionMath.e1rm(shown(best)) > GymSessionMath.e1rm(shown(old)) + 0.01 { out.append(NewRecord(name: exercise.name, lift: best, old: old)) }
        }
        return out
    }

    /// "Vyměněno dnes": each swap of the workout, kept only today or next time too.
    @ViewBuilder
    private var swapsCard: some View {
        if !swaps.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(text: "Vyměněno dnes").padding(.horizontal, 4).padding(.top, 4)
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(swaps) { swap in swapRow(swap, first: swap.id == swaps.first?.id) }
                }
                .padding(.horizontal, 16)
                .cardSurface(cornerRadius: 22)
            }
        }
    }

    private func swapRow(_ swap: GymSwap, first: Bool) -> some View {
        let to = ExerciseCatalog.shownName(swap.to)
        return VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: ExerciseCatalog.shownName(swap.from) + " → " + to)
                .font(Typo.bodyStrong).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            Picker(L10n.f("Výměna za %@", to), selection: Binding(get: { swap.nextTime }, set: { next in Task { await keepSwap(swap, next) } })) {
                Text("Jen dnes").tag(false)
                Text("I příště").tag(true)
            }
            .pickerStyle(.segmented)
            if swap.nextTime {
                Text(L10n.f("Další tréninky dají místo něj %@. Vrátit to jde v Nastavení → Posilovna → Cviky.", to))
                    .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.vertical, 14)
        .overlay(alignment: .top) { if !first { Rectangle().fill(Palette.hairline).frame(height: 1) } }
    }

    /// "I příště": the old exercise thumbs down, the new one up, so the plans
    /// give the new one (src/exercise-feedback.js). "Jen dnes" puts back the
    /// thumbs they had before. One write, no AI.
    private func keepSwap(_ swap: GymSwap, _ next: Bool) async {
        guard let i = swaps.firstIndex(where: { $0.id == swap.id }), swaps[i].nextTime != next else { return }
        let old = swaps
        // The switch moves at once; the thumbs from before are read meanwhile.
        swaps[i].nextTime = next
        if next, !model.demo {
            if catalog.isEmpty { catalog = (try? await model.api.gymExercises()) ?? [] }
            if let j = swaps.firstIndex(where: { $0.id == swap.id }) {
                swaps[j].fromBefore = catalog.first { $0.name == swap.from }?.liked
                swaps[j].toBefore = catalog.first { $0.name == swap.to }?.liked
            }
        }
        GymSwaps.save(swaps, date: date)
        guard !model.demo else { return }
        let before = swaps.first { $0.id == swap.id } ?? swap
        let items: [(exercise: String, liked: Bool?)] = next
            ? [(exercise: swap.from, liked: false), (exercise: swap.to, liked: true)]
            : [(exercise: swap.from, liked: before.fromBefore), (exercise: swap.to, liked: before.toBefore)]
        do {
            try await model.api.rateExercises(items)
            for item in items { if let j = catalog.firstIndex(where: { $0.name == item.exercise }) { catalog[j].liked = item.liked } }
            error = nil
        } catch {
            swaps = old
            GymSwaps.save(old, date: date)
            self.error = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription)
        }
    }

    // Out of the body's modifier chain, which is too long to type-check with closures inside.
    /// Nahradit: the swap sheet once this one is gone, while the exercise has sets to do (as Vyměnit).
    /// The one exercise sheet, on How to (Technika) or History (Historie).
    private func techniqueSheet(_ item: Named, history showHistory: Bool = false) -> some View {
        let exercise = day?.exercises.first(where: { $0.name == item.name })
        let left = exercise?.sets.contains(where: { !$0.done }) == true
        return TechniqueSheet(exercise: item.name, replace: left ? { Task { try? await Task.sleep(for: .milliseconds(450)); swapping = item.name } } : nil,
                              showHistory: showHistory, plan: exercise.map { nextLoad($0) }, history: history, inWorkout: true, rates: false,
                              remove: left ? { Task { await removeExercise(item.name) } } : nil)
    }

    /// Zavřít free at the latest closeWait after the sending started.
    private func freeCloseLater() async {
        guard let started = sendStarted else { return }
        try? await Task.sleep(for: .seconds(max(0, started.addingTimeInterval(Self.closeWait).timeIntervalSinceNow)))
        if sendStarted == started { closeReady = true }
    }

    /// Zavřít and the X wait while the workout is saved and sent, at most closeWait.
    private var closeLocked: Bool { finishedSession && saving && !closeReady }

    /// Done, with Resume beside it: grey while the workout is saved; what still sends goes on in the background.
    private func closeButton(_ day: GymDay) -> some View {
        VStack(spacing: 8) {
            if saveFailed {
                PrimaryButton(title: L10n.tr("Zkusit uložit znovu")) { Task { await retrySave() } }
                    .disabled(saving)
                SecondaryButton(title: "Zavřít") { close() }
                Text("Trénink zatím není uložený na serveru. Zůstává v telefonu.")
                    .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            } else {
                HStack(spacing: 10) {
                    if canResume(day) {
                        // Finish by mistake or ended by itself: back to the workout, the clock from its start.
                        Button { if saving { resumeAfterFinish = true } else { Task { await resume() } } } label: {
                            Text(verbatim: L10n.pick("Pokračovat", "Resume")).font(.headline).foregroundStyle(TrainingLook.onChoice).lineLimit(1).minimumScaleFactor(0.7)
                                .padding(.horizontal, 22).frame(minHeight: 54)
                                .background(TrainingLook.choice, in: Capsule()).contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(resumeAfterFinish).opacity(resumeAfterFinish ? 0.4 : 1)
                    }
                    Button { close() } label: { Text("Hotovo") }
                        .buttonStyle(TrainingMainButton())
                        .disabled(closeLocked)
                }
            }
            if closeLocked {
                Text("Ukládám…")
            } else if saving {
                Text("Co ještě běží, dojede na pozadí.")
            }
        }
        .font(Typo.caption).foregroundStyle(Palette.muted)
        .padding(.top, 4)
    }

    /// Where the workout goes: Apple Health and the apps from Zdroje dat
    /// (Aurin posílá), each with its state while it is sent.
    @ViewBuilder
    private var sendCard: some View {
        let rows = shownSendRows
        if !rows.isEmpty {
            VStack(spacing: 0) {
                ForEach(rows) { row in sendRow(row, first: row.id == rows.first?.id) }
            }
            .padding(.horizontal, 16)
            .cardSurface(cornerRadius: 22)
        }
    }

    /// The answer once there, else the apps it is on its way to.
    private var shownSendRows: [SyncReport.Row] {
        var rows: [SyncReport.Row] = sendRows ?? []
        if sendRows == nil, saving {
            let ids = UserDefaults.standard.stringArray(forKey: AppModel.activityDestinationsKey) ?? []
            rows = ids.map { SyncReport.Row(destination: $0, status: .pending) }
            if totals?.saved != true, AppleHealthExport.shared.writesWorkouts { rows.append(SyncReport.Row(destination: "apple", status: .pending)) }
        }
        // The live workout was written to Apple Health by Dokončit itself.
        if totals?.saved == true, !rows.contains(where: { $0.destination == "apple" }) { rows.append(SyncReport.Row(destination: "apple", status: .sent)) }
        return rows.sorted { (SyncApp.order.firstIndex(of: $0.destination) ?? 9) < (SyncApp.order.firstIndex(of: $1.destination) ?? 9) }
    }

    private func sendRow(_ row: SyncReport.Row, first: Bool) -> some View {
        HStack(spacing: 12) {
            SyncAppIcon(id: row.destination, size: 26)
            Text(verbatim: SyncApp.name(row.destination)).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
            Spacer(minLength: 6)
            Group {
                switch row.status {
                case .sent:
                    Label(row.destination == "apple" ? L10n.tr("Uloženo") : L10n.tr("Odesláno"), systemImage: "checkmark")
                        .foregroundStyle(Palette.green)
                case .error:
                    Label(L10n.tr("Neodesláno"), systemImage: "exclamationmark.circle.fill").foregroundStyle(Palette.red)
                case .pending:
                    if sendRows == nil {
                        HStack(spacing: 6) {
                            ProgressView().controlSize(.small)
                            Text(L10n.tr("Odesílám…"))
                        }
                        .foregroundStyle(Palette.muted)
                    } else {
                        Label(L10n.tr("Odesílá se"), systemImage: "clock").foregroundStyle(Palette.muted)
                    }
                }
            }
            .font(.footnote.weight(.semibold))
            .lineLimit(1)
        }
        .padding(.vertical, 12)
        .overlay(alignment: .top) { if !first { Rectangle().fill(Palette.hairline).frame(height: 1) } }
    }

    /// The day didn't load (no signal and no copy on the phone, a server error):
    /// not Prázdný trénink, whose Přidat cvik would save a sheet over the plan.
    /// Again, or back, as in GymLive.
    private func loadFailed(_ message: String) -> some View {
        VStack(spacing: 12) {
            Spacer()
            Text(message).font(Typo.small).foregroundStyle(Palette.red).multilineTextAlignment(.center)
            SecondaryButton(title: "Zkusit znovu") { error = nil; Task { await load() } }
            Button { dismiss() } label: {
                Text("Zpět").font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(maxWidth: .infinity).frame(height: 46)
            }
            .buttonStyle(.plain)
            Spacer()
        }
        .frame(maxWidth: .infinity)
    }

    /// Nothing planned: an empty workout the exercises are added to one by one.
    private var empty: some View {
        VStack(alignment: .leading, spacing: 12) {
            Spacer()
            if day?.cancelled == true {
                Text("Dnešní posilovna je zrušená.").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
            } else {
                Text("Zatím žádné cviky").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                PrimaryButton(title: L10n.tr("Přidat cvik"), systemImage: "plus") { picking = true }
            }
            NavigationLink(value: AppRoute.gymBuilder) {
                Label("Sestavit trénink", systemImage: "sparkles").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .frame(maxWidth: .infinity).frame(height: 50).background(Palette.card, in: Capsule())
            }
            .buttonStyle(.plain)
            // The last workout's exercises with the next loads (GymLive.swift).
            if day?.cancelled != true, let last = history.lastWorkoutDate(before: date) {
                let count = history.lastWorkout(before: date).count
                NavigationLink(value: AppRoute.liveGym(date, true)) {
                    VStack(spacing: 2) {
                        Label("Zopakovat minulou", systemImage: "arrow.counterclockwise").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text(verbatim: Fmt.capitalized(Fmt.relativeDay(last, today: date)) + ", " + L10n.plural("%lld cviků", count))
                            .font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity).frame(height: 60).background(Palette.card, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            Spacer()
        }
    }

    private var addExerciseButton: some View {
        Button { picking = true } label: {
            Label("Přidat cvik", systemImage: "plus").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                .frame(maxWidth: .infinity).frame(height: 46)
                .background(Palette.card, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: Parts

    private func current(_ day: GymDay) -> GymExercise? {
        let list = day.exercises
        guard !list.isEmpty else { return nil }
        if list.allSatisfy({ $0.sets.allSatisfy(\.done) }) && restEnd == nil { return nil }
        return list[min(index, list.count - 1)]
    }

    enum SupersetRest { case none, round, exercise }

    /// The next exercise of the superset with sets left, other than this one.
    static func supersetPartner(_ list: [GymExercise], of index: Int) -> Int? {
        guard let letter = ExerciseOrder.letter(list[safe: index]?.superset) else { return nil }
        let group = list.indices.filter { ExerciseOrder.letter(list[$0].superset) == letter }
        guard let pos = group.firstIndex(of: index) else { return nil }
        return (1..<max(group.count, 1)).map { group[(pos + $0) % group.count] }.first { list[$0].sets.contains { !$0.done } }
    }

    /// After a set of an exercise in a superset: its partner with sets left
    /// (no rest between them), back to the first one after a round (a rest),
    /// or past the superset when all of it is done. Nil outside a superset.
    static func supersetTurn(_ list: [GymExercise], from index: Int) -> (index: Int, rest: SupersetRest)? {
        guard let letter = ExerciseOrder.letter(list[safe: index]?.superset) else { return nil }
        let group = list.indices.filter { ExerciseOrder.letter(list[$0].superset) == letter }
        guard group.count > 1, let pos = group.firstIndex(of: index) else { return nil }
        let open = Set(group.filter { list[$0].sets.contains { !$0.done } })
        if open.isEmpty {
            let after = list.indices.first { $0 > group.max()! && list[$0].sets.contains { !$0.done } }
                ?? list.indices.first { list[$0].sets.contains { !$0.done } }
            return (after ?? index, .exercise)
        }
        let target = (1...group.count).map { group[(pos + $0) % group.count] }.first { open.contains($0) }!
        return (target, target > index ? .none : .round)
    }

    private func nextSet(_ exercise: GymExercise) -> GymSet? {
        exercise.sets.first { !$0.done }
    }

    /// The fields of the set at hand: the weight and reps the set before was
    /// done with, else the planned weight and empty reps (the plan's "5–8"
    /// shows in the field until a number is typed).
    private func prefill(_ set: GymSet?, in exercise: GymExercise) {
        guard let set else { return }
        fieldsFor = exercise.name
        let carry = carried(set, in: exercise)
        kg = LiftWeight.shown(set.kg ?? carry?.kg ?? set.plannedKg, machineLb: lb(exercise.name)) ?? ""
        reps = set.reps ?? carry?.reps ?? ""
    }

    /// The fields of another exercise at hand, unless they are already its own.
    private func refillFields(for name: String?) {
        guard Self.fieldsStale(fieldsFor, atHand: name), let exercise = day.flatMap(current), let set = atHand else { return }
        prefill(set, in: exercise)
    }

    /// The set before changed after its tick (its weight, reps or letter):
    /// the set at hand follows it, unless something else was typed there.
    private func refill(from old: GymDay?) {
        guard let old, let exercise = day?.exercises[safe: index], let set = nextSet(exercise),
              let before = old.exercises.first(where: { $0.name == exercise.name && $0.sets.contains { $0.row == set.row } }),
              let was = before.sets.first(where: { $0.row == set.row }) else { return }
        let wasCarry = carried(was, in: before)
        let carry = carried(set, in: exercise)
        let pounds = lb(exercise.name)
        if kg.isEmpty || kg == LiftWeight.shown(was.kg ?? wasCarry?.kg ?? was.plannedKg, machineLb: pounds) ?? "" {
            kg = LiftWeight.shown(set.kg ?? carry?.kg ?? set.plannedKg, machineLb: pounds) ?? ""
        }
        if reps == was.reps ?? wasCarry?.reps ?? "" { reps = set.reps ?? carry?.reps ?? "" }
    }

    /// The rest started, moved or skipped on the watch: the same here.
    private func receiveRest(_ rest: WatchGym.Rest) {
        guard rest.date == date, !model.demo, !finishedSession else { return }
        watchRest = rest
        if let name = rest.exercise, let at = day?.exercises.firstIndex(where: { $0.name == name }) { index = at }
        guard let end = rest.end, end > Date() else {
            restEnd = nil
            return
        }
        restTotal = max(1, rest.total)
        restStart = end.addingTimeInterval(-TimeInterval(restTotal))
        restEnd = end
    }

    /// The exercise of the set at hand in pounds (LiftUnits).
    private var atHandPounds: Bool { day.flatMap(current).map { lb($0.name) } ?? false }

    /// The set the weight and reps fields are for.
    private var atHand: GymSet? {
        guard let day, !finishedSession, let exercise = current(day) else { return nil }
        return nextSet(exercise)
    }

    /// The weight and reps typed here, to the watch's gym at once, unless they came from there.
    private func sendDraft() {
        guard !model.demo, live.running || startTapped, let set = atHand,
              let kgValue = LiftWeight.number(LiftWeight.kgText(kg, machineLb: atHandPounds)) ?? set.plannedKg.flatMap(LiftWeight.number) else { return }
        let draft = WatchGym.Draft(date: date, row: set.row, kg: kgValue,
                                   reps: Int(reps.trimmingCharacters(in: .whitespaces)) ?? GymCoach.firstNumber(set.plannedReps) ?? 0)
        guard !draft.same(watchDraft) else { return }
        WatchBridge.shared.sendDraft(draft)
    }

    /// The weight and reps being set on the watch: the same in the fields here.
    private func receiveDraft(_ draft: WatchGym.Draft) {
        guard draft.date == date, draft.row == atHand?.row else { return }
        watchDraft = draft
        let shown = LiftWeight.shown(GymCoach.kgText(draft.kg), machineLb: atHandPounds) ?? ""
        if LiftWeight.number(LiftWeight.kgText(kg, machineLb: atHandPounds)).map({ abs($0 - draft.kg) >= 0.05 }) ?? true { kg = shown }
        if Int(reps.trimmingCharacters(in: .whitespaces)) != draft.reps { reps = String(draft.reps) }
    }

    /// The rest to the watch's gym, unless it came from there.
    private func sendRest(_ end: Date?) {
        guard !model.demo, live.running || startTapped else { return }
        let rest = WatchGym.Rest(date: date, end: end, total: restTotal, exercise: day?.exercises[safe: index]?.name)
        guard !rest.same(watchRest) else { return }
        watchRest = nil
        WatchBridge.shared.sendRest(rest)
    }

    /// Only this rest: the default stays as set.
    private func shiftRest(_ seconds: Int) {
        guard let end = restEnd else { return }
        let next = end.addingTimeInterval(TimeInterval(seconds))
        restTotal = max(1, restTotal + seconds)
        restEnd = next.timeIntervalSinceNow <= 0 ? nil : next
    }

    // MARK: Live Activity

    /// The lock screen and Dynamic Island follow the exercise on screen (GymLiveActivity).
    private func syncActivity(quiet: Bool = false) {
        keepSpot()
        // Paused: the lock screen's clock would run on; it comes back with Resume.
        GymLiveActivity.sync(day: finishedSession || !started || paused ? nil : day, focus: index, restStart: restStart, restEnd: restEnd,
                             part: activityPart, title: day.map(title), shown: activityShown, quiet: quiet)
    }

    /// The weights and reps the lock screen shows: the set at hand with what
    /// its fields hold now (typed before the set), the others as their rows.
    private func activityShown(_ set: GymSet, _ exercise: GymExercise) -> (kg: String?, reps: String?)? {
        let carry = carried(set, in: exercise)
        guard set.row == atHand?.row else { return carry }
        return Self.typed(kg: kg, reps: reps, machineLb: lb(exercise.name), else: carry)
    }

    /// The fields of the set at hand over what it would show without them.
    static func typed(kg: String, reps: String, machineLb: Bool, else carry: (kg: String?, reps: String?)?) -> (kg: String?, reps: String?) {
        (LiftWeight.kgText(kg, machineLb: machineLb).nilIfBlank ?? carry?.kg,
         reps.trimmingCharacters(in: .whitespaces).nilIfBlank ?? carry?.reps)
    }

    /// The part on screen as the lock screen shows it: "Cardio, Exercise
    /// bike" with its zone and clock, or the warm-up with its move.
    private var activityPart: GymLiveActivity.Part? {
        guard let part = activePart, let day else { return nil }
        let parts = GymDayParts.resolved(day, stored: dayParts, date: date)
        let routine = parts.routine(part, day: day)
        let done = L10n.tr("Hotovo")
        if part.isCardio {
            let name = routine?.items.first?.name
            let zone = parts.choice(part).target.map { L10n.f("Zóna %@", String($0)) }
            let clock = waiting ? nil : cardioClock
            return .init(title: [L10n.tr(part.kind.title), name].compactMap { $0 }.joined(separator: ", "), detail: zone,
                         start: clock?.start, end: clock?.end, done: done)
        }
        let since = live.focused.flatMap { $0.key == part.rawValue ? $0.start : nil }
        return .init(title: L10n.tr(part.kind.title), detail: waiting ? nil : partMove, start: waiting ? nil : since, end: nil, done: done)
    }

    /// +30 s, Přeskočit pauzu and Série hotová from the lock screen.
    private func activityAction(_ action: GymActivityAction) {
        // A tap on the lock screen is working out: the idle end waits (617 C4).
        live.worked()
        switch action {
        case .extend:
            if let end = restEnd {
                if end <= Date() { restEnd = Date().addingTimeInterval(30) } else { shiftRest(30) }
            }
        case .skip:
            restEnd = nil
        case .complete(let row):
            Task { await completeRow(row) }
        case .partDone:
            guard let part = activePart, let day else { break }
            if part.isCardio {
                // A moment later: back from the bar, the cardio's card is only now appearing
                // and takes a command that came with it as its start (GymCardioTimer).
                Task {
                    try? await Task.sleep(for: .milliseconds(500))
                    cardioCommand = UUID()
                }
            } else {
                // Every move of the warm-up or stretching ticked, then what follows.
                if let routine = GymDayParts.resolved(day, stored: dayParts, date: date).routine(part, day: day) {
                    for item in routine.items { tick(part, id: item.id) }
                }
                go(step(after: part, day), auto: false)
            }
        }
        syncActivity()
    }

    /// Série hotová from the lock screen: the set with what its row shows.
    /// A second tap on the same set before the first one's save is in: once only.
    /// `resting`: the rest already running after it, begun while the workout was hidden.
    private func completeRow(_ row: Int, resting: Resting? = nil) async {
        guard let list = day?.exercises, let at = list.firstIndex(where: { $0.sets.contains { $0.row == row } }),
              let set = list[at].sets.first(where: { $0.row == row && !$0.done }), !saving, completing != row else { return }
        // The fields are this set's: saved as typed there, not the plan (Petr 2026-11-24).
        let typedHere = atHand?.row == row
        completing = row
        index = at
        restEnd = nil
        if !typedHere { prefill(set, in: list[at]) }
        await complete(set, resting: resting)
        completing = nil
    }

    // MARK: Server

    private func load() async {
        // Asked once, from GymSessionView or Start workout: never again on a later opening.
        let resumeAsked = Self.resumeOnOpen == date
        Self.resumeOnOpen = nil
        let startAsked = Self.startOnOpen == date
        Self.startOnOpen = nil
        if model.demo {
            day = DemoData.gym; history = DemoGymHistory.history; loading = false; startAtFirstOpen(); restoreMinimized()
            placed = true
            // The sample day has sets done: under way, as a real one opened again (below), without a recording.
            if let day, day.exercises.contains(where: { $0.sets.contains(where: \.done) }) { startTapped = true }
            // The figure of Celkem dnes from the app's own copy (a build without it keeps the flat one).
            Task { await MuscleModelStore.shared.load(api: nil) }
            return
        }
        loading = true
        placed = false
        await model.takeLockTicks()
        defer { loading = false }
        Task { [api = model.api] in await ExerciseNotes.shared.load(api: api, demo: false) }
        do {
            watchTook = false
            let loaded = try await model.gymDay(date: date)
            // A set from the watch meanwhile: its day is newer than the load.
            if !watchTook { day = loaded }
            original = loaded
            startAtFirstOpen()
            // Finished earlier (Dokončit): the summary, to rate it or go on.
            if let day, day.finishedAt != nil, day.exercises.contains(where: { $0.sets.contains(where: \.done) }) {
                reopened = true
                finishedSession = true
                if let minutes = day.loggedMinutes { totals = (minutes, nil, nil, nil, false) }
            }
            if !restoreMinimized() { restoreSpot(); restorePart() }
            placed = true
            // A workout under way (sets done, sets left), left or closed by iOS
            // (an update): it goes on at once, without Začít trénink again, its
            // clock and calories from where they were, one workout in Apple Health.
            if !finishedSession, let day, day.exercises.contains(where: { $0.sets.contains { !$0.done } }), day.exercises.contains(where: { $0.sets.contains(where: \.done) }) {
                startTapped = true
                await live.continueWorkout(since: day.startedAt, weightKg: model.today?.weight?.latest)
                syncActivity()
            }
            // Pokračovat v tréninku from the done workout's detail (GymSessionView): on at once.
            if reopened, resumeAsked {
                await resume()
            }
            if startAsked, !finishedSession, !started, let day, current(day) != nil { countingDown = true }
            // The muscles of Celkem dnes now, not only from the exercise screen:
            // back in a rest (the bar, the edge swipe) that screen isn't shown.
            if let day { await loadMuscles(day) }
            history = await model.gymHistory()
            await applyCable()
            // The figure of Celkem dnes (MuscleProgressCard), kept on the phone after once.
            let api = model.api
            Task { await MuscleModelStore.shared.load(api: api) }
            sideChoices = (try? await model.api.gymSides())?.choices ?? [:]
            await applySides()
            if let profile = try? await model.api.trainingProfile() {
                zoneLows = profile.hrZones.sorted { $0.zone < $1.zone }.map { $0.bpmLow ?? 0 }
                UserDefaults.standard.set(zoneLows, forKey: CardioZone.key)
            }
            // The clock, calories and heart rate (a workout recorded in Apple
            // Health) start with Začít trénink or the first ticked set; only
            // opening a workout not begun records nothing.
            // An empty workout: the exercise list for Přidat cvik.
            if day?.exercises.isEmpty ?? true, catalog.isEmpty { catalog = (try? await model.api.gymExercises()) ?? [] }
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// By sides as last time, else by the exercise's name (GymSides).
    private func sidesFor(_ name: String) -> Bool {
        if let choice = sideChoices[name] { return choice == "sides" }
        return GymSides.oneSided(name)
    }

    /// A one-sided exercise by its name (single arm, lunge) not begun yet
    /// goes by sides without a tap, unless Both sides was picked for it.
    private func applySides() async {
        // Not a finished day (its summary counts the rows) and not while the watch leads.
        guard var next = day, !model.demo, !finishedSession, !watchTook, next.finishedAt == nil else { return }
        for (offset, e) in next.exercises.enumerated()
        where GymSides.splitsItself(e.name) && !e.bySides && !e.sets.contains(where: \.done) {
            next.setSides(at: offset, true)
        }
        guard next != day else { return }
        day = next
        try? await model.saveGym(next, date: date)
    }

    /// The day from the watch (a set done there, a change from its menu): the
    /// exercise on the screen follows the watch once it has no set left.
    private func takeFromWatch(_ fresh: GymDay) {
        // A set from the watch: the exercises waiting for Spustit posilku have begun.
        if activePart == nil, Self.setsDone(fresh) > (day.map(Self.setsDone) ?? 0) { waiting = false }
        day = fresh
        watchTook = true
        if !finishedSession { followOpen() }
    }

    /// The exercise on the screen is done: on to the next one with sets left,
    /// as the watch went on. The watch's rest names the exercise too, but a
    /// rest skipped, none before the next set or one sent while this iPhone
    /// slept leaves the screen behind.
    private func followOpen() {
        guard let list = day?.exercises, list[safe: index]?.sets.contains(where: { !$0.done }) == false,
              let open = list.indices.first(where: { $0 > index && list[$0].sets.contains { !$0.done } })
                ?? list.firstIndex(where: { $0.sets.contains { !$0.done } }) else { return }
        index = open
    }

    /// Back on the screen while the watch leads: sets the watch saved alone
    /// (it went on without this iPhone, which then hears nothing) show here
    /// too. One load, only when the iPhone comes back to the screen.
    private func catchUpWithWatch() async {
        guard !model.demo, !finishedSession, let shown = day,
              let fresh = try? await model.gymDay(date: date), day == shown,
              Self.setsDone(fresh) > Self.setsDone(shown) else { return }
        WatchBridge.shared.gymDays[date] = fresh
        takeFromWatch(fresh)
    }

    static func setsDone(_ day: GymDay) -> Int {
        day.exercises.reduce(0) { $0 + $1.sets.filter(\.done).count }
    }

    /// The exercise and set at hand, to tell when an edit put another one there.
    static func atHand(_ day: GymDay?, _ index: Int) -> String? {
        guard let exercise = day?.exercises[safe: index] else { return nil }
        let row = exercise.sets.first { !$0.done }?.row
        return exercise.name + "#" + (row.map(String.init) ?? "-")
    }

    /// The exercise at index while it has a set left: the one the fields are for.
    static func atHandExercise(_ exercises: [GymExercise]?, _ index: Int) -> String? {
        guard let exercise = exercises?[safe: index], exercise.sets.contains(where: { !$0.done }) else { return nil }
        return exercise.name
    }

    /// The fields still hold another exercise's weight and reps.
    static func fieldsStale(_ fieldsFor: String?, atHand: String?) -> Bool {
        atHand != nil && atHand != fieldsFor
    }

    /// Opens on the first exercise with a set left.
    private func startAtFirstOpen() {
        guard let list = day?.exercises else { return }
        index = list.firstIndex { $0.sets.contains { !$0.done } } ?? 0
    }

    private func loadMuscles(_ day: GymDay) async {
        guard !model.demo else { return }
        let missing = day.exercises.map(\.name).filter { muscles[$0] == nil }
        if !missing.isEmpty, let more = try? await model.api.gymMuscles(names: missing) { muscles.merge(more) { $1 } }
        guard catalog.isEmpty else { return }
        async let list = model.api.gymExercises()
        async let equipment = model.api.gymEquipment()
        catalog = (try? await list) ?? []
        let loaded = try? await equipment
        dumbbells = loaded?.dumbbellWeights ?? []
        gym = loaded
        GymCable.place = loaded?.activePlace
        PlateLoad.here = loaded?.places?.first { $0.id == loaded?.activePlace }
    }

    /// The plan as changed in "Upravit plán": saved, and back on the first
    /// exercise with a set left. A rest under way goes on (looking at the
    /// plan or changing it is no reason to cut it short), unless nothing is
    /// left to do after it.
    private func saveEdited(_ edited: GymDay) async {
        let before = Self.atHand(day, index)
        if let day {
            let rows = GymDay.rowMap(from: day.exercises, to: edited.exercises)
            moveState { rows[$0] }
        }
        day = edited
        if !edited.exercises.contains(where: { $0.sets.contains { !$0.done } }) { restEnd = nil }
        startAtFirstOpen()
        // Another exercise or set came on (the one under way removed): its own
        // weight and reps in the fields, not the removed one's (617 C2).
        if Self.atHand(edited, index) != before, let exercise = edited.exercises[safe: index] {
            prefill(nextSet(exercise), in: exercise)
        }
        // Saved before the muscles load: a set ticked while they load is saved
        // after this sheet, never under it.
        guard !model.demo else { return await loadMuscles(edited) }
        do {
            try await model.saveGym(edited, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
        await loadMuscles(edited)
    }

    /// "Nahradit cvik": its sets still to do become the alternative, with
    /// its estimated load; the done ones stay recorded under the old name.
    /// A rest under way goes on.
    private func swapExercise(_ name: String, for alt: GymAlternative) async {
        guard var next = day else { return }
        let before = next, swapsBefore = swaps, indexBefore = index
        let open = next.exercises.filter { $0.name == name }.flatMap(\.sets).filter { !$0.done }.map(\.row)
        let onScreen = next.exercises[safe: index]?.name == name
        let gone = next.replace(exercise: name, with: alt.name, kg: alt.kg.flatMap { $0 > 0 ? GymCoach.kgText($0) : nil }, note: alt.note ?? "", reps: alt.reps?.string,
            isolation: alt.isolation, warmup: alt.warmup)
        rowsGone(gone)
        var added: [Int] = []
        let rows = Set(open.compactMap { row in gone.contains(row) ? nil : row - gone.filter { $0 < row }.count })
        if GymSides.splitsItself(alt.name), let at = next.exercises.firstIndex(where: { $0.sets.contains { rows.contains($0.row) } }),
           let swapped = next.exercises[safe: at], !swapped.bySides, !swapped.sets.contains(where: \.done) {
            added = next.setSides(at: at, true)
            rowsBack(added)
        }
        // Swapped before a set was done: its time so far goes with it (the watch keeps it by the row).
        if !next.exercises.contains(where: { $0.name == name }) { live.rename(name, to: alt.name) }
        day = next
        GymSwaps.record(date, from: name, to: alt.name)
        swaps = GymSwaps.list(date)
        // The timer goes back only when it moved and the new exercise had no time of its own before.
        lastSwap = SwapUndo(from: name, to: alt.name, day: before, after: next, swaps: swapsBefore, index: indexBefore,
                            renamed: !next.exercises.contains(where: { $0.name == name }) && !before.exercises.contains(where: { $0.name == alt.name }),
                            gone: gone, added: added)
        swapToast = alt.name
        // The exercise on screen stays on screen, now as the alternative.
        if onScreen, let at = next.exercises.firstIndex(where: { $0.sets.contains { rows.contains($0.row) } }) {
            index = at
            if let exercise = next.exercises[safe: at] { prefill(nextSet(exercise), in: exercise) }
        }
        syncActivity()
        guard !model.demo else { return await loadMuscles(next) }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
        await loadMuscles(next)
    }

    /// Back to the exercise before the last swap: the day, the swaps and the
    /// place as they were. Only until a set of the new exercise is done.
    private func undoSwap() async {
        guard let undo = lastSwap, Self.canUndo(undo, in: day) else { lastSwap = nil; return }
        lastSwap = nil
        if undo.renamed { live.rename(undo.to, to: undo.from) }
        rowsGone(undo.added)
        rowsBack(undo.gone)
        day = undo.day
        swaps = undo.swaps
        GymSwaps.save(undo.swaps, date: date)
        index = undo.index
        if let exercise = undo.day.exercises[safe: index] { prefill(nextSet(exercise), in: exercise) }
        syncActivity()
        guard !model.demo else { return await loadMuscles(undo.day) }
        do {
            try await model.saveGym(undo.day, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
        await loadMuscles(undo.day)
    }

    /// The swap can go back while nothing in the day changed since: a set
    /// done or an exercise added anywhere would be lost with the old day.
    static func canUndo(_ undo: SwapUndo, in day: GymDay?) -> Bool { day == undo.after }

    /// An exercise added on the way (or the first one of an empty workout),
    /// with the coach's weights and reps from the history.
    private func add(_ name: String) async {
        var next = day ?? GymDay(date: date, values: [], cancelled: nil)
        next.ensureHeader(date: date)
        if next.startedAt == nil { next.markStarted(Date()) }
        // Built on the way: its reps are suggestions, not a plan to be rated against.
        if next.exercises.isEmpty { GymPlanned.save(0, date: date) }
        let suggestion = GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { $0.name == name })
        let allDone = next.exercises.allSatisfy { $0.sets.allSatisfy(\.done) }
        next.appendExercise(name, suggestion: suggestion, sides: sidesFor(name))
        day = next
        restEnd = nil
        // Straight to the new exercise when nothing else is left.
        if allDone { index = next.exercises.count - 1 }
        guard !model.demo else { return await loadMuscles(next) }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
        await loadMuscles(next)
    }

    /// Before the first set: what is taken out on the way still counts as planned.
    private func keepPlan() {
        guard let day, day.exercises.allSatisfy({ $0.doneCount == 0 }), GymPlanned.sets(date) != 0 || day.planName?.nilIfBlank != nil else { return }
        GymPlanned.save(day.exercises.reduce(0) { $0 + $1.workCount }, toFailure: GymScore.toFailure(day.exercises), date: date)
    }

    /// "Začít trénink": the clock, calories and heart rate (a workout recorded
    /// in Apple Health) and the lock screen's Live Activity start now.
    private func start() async {
        startTapped = true
        countingDown = false
        keepPlan()
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        if !model.demo && !live.running { await live.begin(since: nil, weightKg: model.today?.weight?.latest) }
        syncActivity()
    }

    /// The arrow: the screen closes, the clock, heart rate, rest alarm and
    /// Live Activity go on, and the bar over the tab bar opens it again.
    private func minimize() {
        guard let day else { return }
        keepMinimized(day)
        minimizing = true
        dismiss()
    }

    private func keepMinimized(_ day: GymDay) {
        model.minimizedGym = MinimizedGym(date: date, title: title(day), day: day, index: index, restStart: restStart,
                                          restEnd: restEnd, restTotal: restTotal, next: current(day)?.name, startTapped: startTapped,
                                          part: activePart, guided: waiting ? nil : guided, waiting: waiting, activity: activityPart,
                                          draft: atHand.map { MinimizedGym.Draft(row: $0.row, kg: kg, reps: reps, machineLb: atHandPounds) },
                                          typed: typed, applied: applied, planLetters: planLetters,
                                          steps: Dictionary(day.exercises.map { ($0.name, weightStep($0)) }, uniquingKeysWith: { a, _ in a }))
    }

    /// The exercise and rest on screen, kept on the phone: after iOS closed the
    /// app (or it was swiped away) the workout opens where it was, with the rest
    /// still running (TF 671: it opened on the first exercise, the rest lost).
    static let spotKey = "gym.live.spot"
    struct Spot: Codable {
        let date: String
        let exercise: String
        let restStart: Date?
        let restEnd: Date?
        let restTotal: Int
        /// What the fields of the set at hand held, not ticked yet (nil in a spot kept by an older build).
        var draft: MinimizedGym.Draft? = nil
        /// The sets to come typed in ahead: they keep their own weight and reps.
        var typed: GymSessionMath.Typed? = nil
        /// The done sets whose offered weight was taken.
        var applied: Set<Int>? = nil
        /// Sets ticked from the lock screen while the workout was hidden, until it opens again.
        var ticked: [Ticked]? = nil

        struct Ticked: Codable, Equatable {
            let row: Int
            let exercise: String
            let kg: String
            let reps: String
        }

        static func load() -> Spot? {
            UserDefaults.standard.data(forKey: spotKey).flatMap { try? JSONDecoder().decode(Spot.self, from: $0) }
        }

        func save() { UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: spotKey) }

        /// The lock screen's sets go into the day: each once, and only into the row it was ticked for.
        func tick(into day: inout GymDay) {
            for tap in ticked ?? [] {
                guard let exercise = day.exercises.first(where: { $0.sets.contains { $0.row == tap.row } }), exercise.name == tap.exercise,
                      let set = exercise.sets.first(where: { $0.row == tap.row }), !set.done else { continue }
                day.complete(row: tap.row, kg: tap.kg, reps: tap.reps, rpe: set.rpe ?? "", intensity: nil, keepDrops: typed?.kg ?? [])
            }
        }
    }

    private func keepSpot() {
        guard !model.demo, started, !finishedSession, let name = day?.exercises[safe: index]?.name else { return }
        let spot = Spot(date: date, exercise: name, restStart: restStart, restEnd: restEnd, restTotal: restTotal,
                        // Only the fields filled for this exercise: never the last one's weight.
                        draft: fieldsFor == name ? atHand.map { MinimizedGym.Draft(row: $0.row, kg: kg, reps: reps, machineLb: atHandPounds) } : nil,
                        typed: typed, applied: applied)
        spot.save()
    }

    private func restoreSpot() {
        guard !finishedSession, let spot = Spot.load(), spot.date == date,
              let at = day?.exercises.firstIndex(where: { $0.name == ExerciseName.current(spot.exercise) && $0.sets.contains { !$0.done } }) else { return }
        index = at
        if let before = spot.typed { typed = before }
        if let before = spot.applied { applied = before }
        // A weight typed but not ticked came back as the plan's (1.1.2 check).
        if let draft = spot.draft, draft.row == atHand?.row, draft.machineLb == atHandPounds {
            kg = draft.kg; reps = draft.reps; fieldsFor = day.flatMap(current)?.name
        }
        if let end = spot.restEnd, end > Date() { restStart = spot.restStart; restEnd = end; restTotal = spot.restTotal }
    }

    /// The workout was put into the bar while this screen shows it (its earlier
    /// screen closed only after this one had loaded): taken back, so the warm-up
    /// or the exercise goes on and no bar lies over it.
    private func takeBack() {
        // A screen already closed must not take the workout from the bar.
        guard !minimizing, placed, model.paths.values.contains(where: { $0.contains(.trainingMode(date)) }) else { return }
        model.immersive = true
        GymActivityInbox.handler = { activityAction($0) }
        restoreMinimized()
        syncActivity()
    }

    /// Back without the bar's copy, or with one that has no part: the part that was open goes on where it was.
    private func restorePart() {
        let back = LivePart.back(model.livePart, date: date, running: live.running)
        model.livePart = back
        guard !finishedSession, let back else { return }
        waiting = back.waiting
        partAutoStart = !back.waiting
        guidedBack = back.guided
        activePart = back.part
    }

    /// Back from the bar: the same exercise and rest, then the lock-screen
    /// taps made meanwhile.
    @discardableResult
    private func restoreMinimized() -> Bool {
        guard let gym = model.minimizedGym, gym.date == date else { return false }
        model.minimizedGym = nil
        guard !finishedSession, let count = day?.exercises.count, count > 0 else { return true }
        index = min(gym.index, count - 1)
        // The watch went on while the workout was hidden.
        followOpen()
        startTapped = gym.startTapped
        restTotal = gym.restTotal
        restStart = gym.restStart
        restEnd = gym.restEnd.flatMap { $0 > Date() ? $0 : nil }
        // A part that waited for its Start still waits.
        waiting = gym.waiting
        partAutoStart = !gym.waiting
        guidedBack = gym.guided
        activePart = gym.part
        // Hidden by a screen that had not put the part back yet: the part still open counts.
        if gym.part == nil { restorePart() }
        // What was typed for the set at hand before the workout was hidden.
        if let draft = gym.draft, draft.row == atHand?.row { kg = draft.kg; reps = draft.reps; fieldsFor = day.flatMap(current)?.name }
        if gym.resumed { restoreSpot() } else { typed = gym.typed; applied = gym.applied; planLetters = gym.planLetters }
        // Each lock-screen tap once, in order (two taps on Série hotová are one).
        var seen: [GymActivityAction] = []
        for action in gym.pending where !seen.contains(action) { seen.append(action) }
        let rest = Resting(start: gym.restStart, end: gym.restEnd, total: gym.restTotal)
        // One after another: each set is saved with its own weight and reps.
        Task {
            for action in seen {
                // The rest began with the last tap on the lock screen: it goes on, not from the start.
                if case .complete(let row) = action { await completeRow(row, resting: rest) } else { activityAction(action) }
            }
        }
        return true
    }

    /// +30 s and Přeskočit pauzu from the lock screen (or Přeskočit in the bar)
    /// while the workout is hidden; Série hotová and a part's Hotovo wait until
    /// it opens again.
    static func minimizedAction(_ action: GymActivityAction, model: AppModel) {
        guard var gym = model.minimizedGym else { return }
        // Sets ticked from the lock screen or the island count as working out:
        // without this a locked workout ended itself after 30 min (617 C4).
        LiveWorkout.shared.worked()
        switch action {
        case .extend:
            if let end = gym.restEnd { gym.restEnd = max(end, Date()).addingTimeInterval(30); gym.restTotal += 30 }
        case .skip:
            gym.restEnd = nil
        case .complete(let row):
            // Tapped twice before the workout opens again: the set is saved once.
            guard !gym.pending.contains(action) else { return }
            gym.pending.append(action)
            // The lock screen moves on to the next set at once (the save waits for the screen).
            if let at = gym.day.exercises.firstIndex(where: { $0.sets.contains { $0.row == row && !$0.done } }),
               let set = gym.day.exercises[at].sets.first(where: { $0.row == row }) {
                var spot = Spot.load().flatMap { $0.date == gym.date ? $0 : nil }
                    ?? Spot(date: gym.date, exercise: gym.day.exercises[at].name, restStart: nil, restEnd: nil, restTotal: gym.restTotal)
                // The weight typed before the set, if it was this one (Petr 2026-11-24);
                // after iOS closed the app it is in the spot.
                let typed = (gym.draft ?? spot.draft).flatMap { $0.row == row ? $0 : nil }
                    .map { Self.typed(kg: $0.kg, reps: $0.reps, machineLb: $0.machineLb, else: nil) }
                let shown = gym.shown(set, gym.day.exercises[at])
                let kg = typed?.kg ?? set.kg ?? shown?.kg ?? set.plannedKg
                let reps = Self.savedReps(typed: typed?.reps ?? set.reps ?? shown?.reps ?? "", planned: set.plannedReps, drop: set.drop)
                gym.day.complete(row: row, kg: kg ?? "", reps: reps, rpe: set.rpe ?? "", intensity: nil, keepDrops: [])
                // The rest runs from now, as after a set done on the screen, so the
                // lock screen counts it down and offers no second Set done meanwhile.
                let store = UserDefaults.standard
                let then = Self.after(set, in: gym.day.exercises, from: at,
                                      restSets: store.object(forKey: "restSets") as? Int ?? GymRestSettingsView.byExercise,
                                      restExercises: store.object(forKey: "restExercises") as? Int ?? 120)
                gym.index = then.index
                gym.restStart = then.rest > 0 ? Date() : nil
                gym.restEnd = then.rest > 0 ? Date().addingTimeInterval(TimeInterval(then.rest)) : nil
                gym.restTotal = then.rest
                // On the phone at once: closed by iOS before the workout opens again,
                // the app takes the set from here (takeLockTicks). Opened, the
                // screen saves it itself (restoreMinimized) and its spot has none.
                spot.ticked = (spot.ticked ?? []) + [.init(row: row, exercise: gym.day.exercises[at].name, kg: kg ?? "", reps: reps)]
                // The rest and the exercise it leads to are kept with it.
                spot = Spot(date: spot.date, exercise: gym.day.exercises[then.index].name, restStart: gym.restStart, restEnd: gym.restEnd,
                            restTotal: gym.restTotal, draft: spot.draft, typed: spot.typed, applied: spot.applied, ticked: spot.ticked)
                if !model.demo { spot.save() }
            }
        case .partDone:
            guard !gym.pending.contains(action) else { return }
            gym.pending.append(action)
            // The lock screen moves on to the set after the part.
            gym.activity = nil
        }
        model.minimizedGym = gym
        let end = gym.restEnd
        Task { await Reminders.restEnds(at: end) }
        let shown = gym.shown
        GymLiveActivity.sync(day: gym.day, focus: gym.index, restStart: gym.restStart, restEnd: gym.restEnd, part: gym.activity, title: gym.title,
                             shown: shown)
    }

    /// The cross: a workout changed here can be kept for later or thrown away.
    private func close() {
        // Zavřít after Pokračovat v tréninku: the workout stays finished.
        resumeAfterFinish = false
        if finishedSession, saveFailed {
            confirmUnsaved = true
        } else if !finishedSession, let day, day != original, !day.exercises.isEmpty {
            confirmClose = true
        } else {
            // Nothing done here: the recording (if any) stops with the screen.
            live.reset()
            dismiss()
        }
    }

    /// Zkusit uložit znovu after a failed save; once saved, the summary goes on as after Dokončit.
    private func retrySave() async {
        guard let day, !saving else { return }
        saving = true
        defer { saving = false }
        do {
            try await model.saveGym(day, date: date)
        } catch {
            self.error = L10n.f("Trénink se nepodařilo uložit: %@", error.localizedDescription)
            return
        }
        // A sheet that went back to the queue (no signal, or refused again) is not saved yet.
        guard model.writes.waitingGym(date: date) == nil else {
            error = L10n.tr("Trénink zatím není uložený na serveru. Zůstává v telefonu.")
            return
        }
        error = nil
        saveFailed = false
        await afterSave(day)
    }

    /// After the save: to Intervals.icu and Google Health as chosen in Zdroje dat
    /// (Aurin posílá), at once and beside the reloads; Apple Health has the live workout already.
    private func afterSave(_ day: GymDay) async {
        let minutes = totals.map { max(1, $0.minutes) }
        let model = model, date = date, appleSaved = totals?.saved == true
        let start = minutes.map { (day.finishedAt ?? Date()).addingTimeInterval(-Double($0) * 60) }
        async let shared = model.shareGym(day, date: date, start: start, minutes: minutes, appleSaved: appleSaved)
        await model.refreshTraining()
        await model.loadMuscles()
        // Today's strain with this workout in it, for the summary's strain card.
        await model.reloadToday()
        sendRows = await shared
    }

    /// Zahodit trénink: the workout leaves the day (its plan, the logged sets
    /// and the Intervals.icu event), the clock stops without a workout in
    /// Apple Health (one saved by Dokončit is deleted again), once "Zpět" had its 6 s.
    private func discard() async {
        restEnd = nil
        let model = model, live = live, date = date
        let workout = live.takeSaved()
        live.reset()
        model.deleteLater(L10n.tr("Trénink zahozen")) {
            if !model.demo {
                do { try await model.discardGym(date: date) } catch { model.notice = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription) }
                async let training: Void = model.refreshTraining()
                await model.refresh()
                await training
            }
            if let workout { await live.delete(workout) }
            GymSwaps.save([], date: date)
        }
        leave()
    }

    /// Discarded: past the plan it was opened from too, which still showed the
    /// sets of the workout just thrown away.
    private func leave() {
        if !model.leaveDiscardedGym(date: date) { dismiss() }
    }

    /// One set more for the current exercise, like its last one. A set goes
    /// away swiped left, the one the user means.
    private func addSet(at offset: Int? = nil) async {
        let at = offset ?? index
        guard var next = day, next.exercises.indices.contains(at) else { return }
        let before = next.exercises[at].sets.count
        next.addSet(at: at)
        rowsBack(next.exercises[at].sets.dropFirst(before).map(\.row))
        day = next
        guard !model.demo else { return }
        saving = true
        defer { saving = false }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// Finished on the Apple Watch (its summary): finished here too, with the
    /// summary and the rating, as with Dokončit.
    /// Finished on the watch, or left without a set for 30 min (IdleWorkout):
    /// the end at the last set then.
    private func finishIfEndedOnWatch() {
        guard live.endedOnWatch || live.idleEnd != nil, live.running, !finishedSession, !saving, day != nil else { return }
        let end = live.idleEnd ?? Date()
        Task { await finish(at: end) }
    }

    /// The sets are saved as they are ticked: the week shows the session done,
    /// then the rating.
    private func finish(at end: Date = Date()) async {
        // Twice at once, the second reset the workout while the first still saved it (667 check: two workouts in Apple Health).
        guard !finishing else { return }
        finishing = true
        defer { finishing = false }
        restEnd = nil
        activePart = nil
        // Ended by itself, 30 min after the last set: the summary says so and offers Resume (617 C4).
        endedIdle = live.idleEnd != nil
        let active = live.running ? live.minutes(at: end) : nil
        // The start and end in the sheet: opened again, the workout shows its
        // summary (the rating, Pokračovat v tréninku) and can go on from its start.
        if var next = day {
            // A start left in the sheet by an earlier session that never finished
            // (a lost save, 1.1.1 check) gives way to this session's own start:
            // a gap over the 30 min that end a workout by itself means a new workout.
            if let start = live.start, next.startedAt.map({ start.timeIntervalSince($0) > 30 * 60 }) ?? true { next.markStarted(start) }
            // The time without the pauses, one number for the summary, Training's row and the sending (617 C3).
            next.markFinished(end, activeMinutes: active)
            // How long the warm-up and the stretching took: Free time is then counted as usual for this athlete.
            if live.running { next.setPartsTook(warmup: live.seconds(of: GymDayPart.warmup.rawValue, at: end), stretching: live.seconds(of: GymDayPart.stretching.rawValue, at: end)) }
            day = next
        }
        if live.running {
            let kcal = live.kcal(at: end)
            let saved = await live.finish(at: end)
            totals = (active ?? live.minutes(at: end), kcal, live.avgHeartRate, live.maxHeartRate, saved)
            live.reset()
        }
        // The summary comes first, with the sending, the rating and Zahodit trénink.
        finishedSession = true
        if !model.demo, let day {
            saving = true
            sendRows = nil
            closeReady = false
            sendStarted = Date()
            defer {
                saving = false
                if resumeAfterFinish {
                    resumeAfterFinish = false
                    Task { await resume() }
                }
            }
            do {
                try await model.saveGym(day, date: date)
                error = nil
                // A sheet left waiting in the queue (no signal, or refused before) is not on the server yet.
                saveFailed = model.writes.waitingGym(date: date) != nil
                // Saved or queued: Zavřít is free, the sending below goes on after it too.
                closeReady = true
            } catch {
                // Never lost silently (1.1.1 check): the summary says so, offers
                // Zkusit znovu, and Zavřít asks first.
                self.error = L10n.f("Trénink se nepodařilo uložit: %@", error.localizedDescription)
                saveFailed = true
                closeReady = true
                return
            }
            await afterSave(day)
        }
    }

    /// By sides: a weight changed on one side goes to the other side too
    /// (GymSessionMath.otherSide), as its plan, with its drop sets following.
    /// The other side's set of the same number keeps it as typed (not carried
    /// over nor adjusted from that side's set before); its later sets carry on.
    private func mirrorWeight(_ set: GymSet, kg: String, in next: inout GymDay) {
        guard let exercise = next.exercises.first(where: { $0.sets.contains { $0.row == set.row } }) else { return }
        let rows = GymSessionMath.otherSide(of: set, in: exercise, typed: typed.kg)
        next.replan(rows, kg: kg, keep: typed.kg)
        if let twin = rows.first { typed.kg.insert(twin) }
    }

    /// The weight or reps of a ticked set changed afterwards.
    private func editDone(_ set: GymSet, kg: String, reps: String) async {
        guard var next = day else { return }
        let k = LiftWeight.kgText(kg, machineLb: lb(next.exercises.first { $0.sets.contains { $0.row == set.row } }?.name ?? ""))
        let r = reps.trimmingCharacters(in: .whitespaces)
        guard !k.isEmpty || !r.isEmpty, (set.kg ?? "") != k || (set.reps ?? "") != r else { return }
        next.edit(row: set.row, kg: k.isEmpty ? (set.kg ?? "") : k, reps: r.isEmpty ? (set.reps ?? "") : r, keepDrops: typed.kg)
        if !k.isEmpty, LiftWeight.number(k) != set.kg.flatMap(LiftWeight.number) { mirrorWeight(set, kg: k, in: &next) }
        let old = day
        day = next
        refill(from: old)
        guard !model.demo else { return }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Sérii se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// A set to come typed in ahead: what changed becomes its plan and stays
    /// (typed). A new weight goes to the work sets after it with the same
    /// plan too (not one typed to another weight); a drop set keeps it to itself.
    private func typeAhead(_ set: GymSet, kg: String, reps: String, shown: (kg: String, reps: String)) async {
        guard var next = day, let exercise = next.exercises.first(where: { $0.sets.contains { $0.row == set.row } }) else { return }
        let k = LiftWeight.kgText(kg, machineLb: lb(exercise.name))
        let r = reps.trimmingCharacters(in: .whitespaces)
        if !k.isEmpty, kg != shown.kg {
            let plan = set.plannedKg.flatMap(LiftWeight.number)
            let rows = exercise.sets.filter { s in
                s.row == set.row || (set.work && s.work && !s.done && s.row > set.row && s.side == set.side
                    && s.plannedKg.flatMap(LiftWeight.number) == plan)
            }.map(\.row)
            next.replan(rows, kg: k, keep: typed.kg)
            mirrorWeight(set, kg: k, in: &next)
            typed.kg.formUnion(rows)
        }
        if !r.isEmpty, reps != shown.reps {
            next.set(row: set.row, column: 4, r)
            typed.reps.insert(set.row)
        }
        // The other side may be the set at hand: its field follows.
        let old = day
        await saveDay(next)
        refill(from: old)
    }

    /// Pokračovat v tréninku: the finished workout opens again where it was,
    /// the clock where Dokončit stopped it (the time between is a pause), the
    /// sets as logged. Apple Health gets one workout instead of the saved one,
    /// with the calories and heart rate measured before the pause.
    private func resume() async {
        guard var next = day else { return }
        saving = true
        defer { saving = false }
        let pausedAt = next.finishedAt ?? Date()
        next.clearFinished()
        let start = next.startedAt ?? pausedAt
        let saved = live.takeSaved()
        day = next
        totals = nil
        endedIdle = false
        finishedSession = false
        saveFailed = false
        startTapped = true
        startAtFirstOpen()
        await live.resume(saved: saved, since: start, pausedAt: pausedAt, weightKg: model.today?.weight?.latest)
        syncActivity()
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Trénink se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// Rows taken out of the day (a set swiped away, a swap's drop sets or
    /// warm-ups, Undo of a swap's side rows): what is kept by row follows the rows after them.
    private func rowsGone(_ gone: [Int]) {
        guard !gone.isEmpty else { return }
        moveState { row in gone.contains(row) ? nil : row - gone.filter { $0 < row }.count }
    }

    /// The other way, when rows come in (Undo puts them back, a swap's side rows).
    private func rowsBack(_ gone: [Int]) {
        guard !gone.isEmpty else { return }
        moveState { row in gone.sorted().reduce(row) { at, back in back <= at ? at + 1 : at } }
    }

    /// What is kept by row follows its sets to their new rows (nil: the set is gone).
    private func moveState(_ move: (Int) -> Int?) {
        picked = Set(picked.compactMap(move))
        planLetters = Self.moved(planLetters, move)
        applied = Set(applied.compactMap(move))
        typed.move(move)
        moveRests(move)
    }

    /// A set swiped away (with its drop sets). The fields follow
    /// the set now at hand.
    private func deleteSet(_ set: GymSet) async {
        guard var next = day else { return }
        let at = next.exercises.firstIndex { $0.sets.contains { $0.row == set.row } }, before = next.exercises.count
        rowsGone(next.deleteSet(row: set.row))
        // Its last set gone, the exercise is gone too: the ones after it move up.
        if let at, next.exercises.count < before {
            index = Self.moved(index, gone: at)
            viewing = viewing == at ? nil : viewing.map { Self.moved($0, gone: at) }
        }
        // As after Set done: the next exercise with sets left, else the stretching
        // or cardio after the exercises, never back to the first one (Petr 2026-11-28).
        var part: GymDayPart?
        if !next.exercises.isEmpty {
            if let at = Self.indexAfterDelete(next.exercises, index: index) {
                index = at
            } else {
                index = min(index, next.exercises.count - 1)
                part = nextAfterPart(next)
            }
        }
        await saveDay(next)
        if let part { go(.part(part), auto: false) }
    }

    /// An exercise's place once the one at `gone` has left the list.
    static func moved(_ index: Int, gone: Int) -> Int { gone < index ? index - 1 : index }

    /// The exercise on screen after a set is deleted: the same one while it has
    /// a set left, else the next one with sets left; nil when all are done.
    static func indexAfterDelete(_ list: [GymExercise], index: Int) -> Int? {
        guard !list.isEmpty else { return nil }
        let at = min(index, list.count - 1)
        return list[at].sets.contains { !$0.done } ? at : nextUndone(list, after: at)
    }

    /// A letter chosen for a set; D adds a drop set after it.
    private func pickIntensity(_ row: Int, _ letter: String) async {
        guard var next = day else { return }
        var added: Int?
        if letter == "D" {
            added = next.addDrop(after: row)
        } else if let set = next.exercises.flatMap(\.sets).first(where: { $0.row == row }), !set.drop {
            // The letter of a set still to do rates it; the weight it was
            // given keeps following the plan's letter.
            if !set.done, planLetters[row] == nil { planLetters[row] = GymIntensity.letter(set.intensity) ?? "" }
            next.setIntensity(row: row, letter)
        }
        // The added drop set stands after those the set already has: the rows from it on move one down.
        if let added { moveState { $0 >= added ? $0 + 1 : $0 } }
        picked.insert(row)
        let old = day
        await saveDay(next)
        if letter != "D" { refill(from: old) }
    }

    /// The reserve picked in the RIR column: as a letter picked for the set.
    private func pickRIR(_ row: Int, _ rir: Int) async {
        guard var next = day, let set = next.exercises.flatMap(\.sets).first(where: { $0.row == row }), set.work else { return }
        if !set.done, planLetters[row] == nil { planLetters[row] = GymIntensity.letter(set.intensity) ?? "" }
        next.setRIR(row: row, rir)
        picked.insert(row)
        let old = day
        // Another reserve gives another weight: the one taken goes back to an offer.
        if applied.contains(row), let exercise = day.flatMap(current), let at = atHand {
            let pounds = lb(exercise.name)
            let taken = kg == LiftWeight.shown(carried(at, in: exercise)?.kg, machineLb: pounds)
            applied.remove(row)
            if taken { kg = LiftWeight.shown(carried(at, in: exercise)?.kg ?? at.plannedKg, machineLb: pounds) ?? "" }
        }
        await saveDay(next)
        refill(from: old)
    }

    private func removeDrop(_ row: Int) async {
        guard var next = day else { return }
        next.removeDrop(row: row)
        picked = Set(picked.compactMap { $0 == row ? nil : $0 > row ? $0 - 1 : $0 })
        planLetters = Self.moved(planLetters) { $0 == row ? nil : $0 > row ? $0 - 1 : $0 }
        applied = Set(applied.compactMap { $0 == row ? nil : $0 > row ? $0 - 1 : $0 })
        typed.move { $0 == row ? nil : $0 > row ? $0 - 1 : $0 }
        moveRests { $0 == row ? nil : $0 > row ? $0 - 1 : $0 }
        await saveDay(next)
    }

    private func saveDay(_ next: GymDay) async {
        guard next != day else { return }
        day = next
        guard !model.demo else { return }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Plán se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// A ticked set back to not done (tapped by mistake).
    private func undo(_ set: GymSet) async {
        guard var next = day else { return }
        let before = atHand?.row
        next.undo(row: set.row, keepDrops: typed.kg)
        // A weight taken after it was its advice: done again, it is offered again.
        applied.remove(set.row)
        day = next
        restEnd = nil
        // The set back to do shows its own weight and reps again. Another set
        // still at hand keeps what was typed for it.
        if let exercise = next.exercises[safe: index], let upcoming = nextSet(exercise), upcoming.row != before { prefill(upcoming, in: exercise) }
        guard !model.demo else { return }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Sérii se nepodařilo uložit: %@", error.localizedDescription)
        }
    }

    /// GymSessionMath.carried with this workout's taken advice and typed sets.
    private func carried(_ set: GymSet, in exercise: GymExercise) -> (kg: String?, reps: String?)? {
        // A lighter or heavier weight is only offered: it moves with a tap (advice).
        let keep = Set(exercise.sets.filter(\.done).map(\.row)).subtracting(applied)
        return GymSessionMath.carried(asPlanned(set), in: exercise, keep: keep, typed: typed,
                                      step: weightStep(exercise))
    }

    /// A set still to do with the plan's letter back in place of one chosen
    /// for it here (Petr 2026-11-16: F chosen for set 2 made set 1 "easy").
    private func asPlanned(_ set: GymSet) -> GymSet {
        guard !set.done, let letter = planLetters[set.row] else { return set }
        var planned = set
        planned.intensity = letter.isEmpty ? nil : letter
        return planned
    }

    /// Rows moved by a set added or taken out (nil: the row is gone).
    private static func moved(_ letters: [Int: String], _ to: (Int) -> Int?) -> [Int: String] {
        Dictionary(letters.compactMap { row, letter in to(row).map { ($0, letter) } }, uniquingKeysWith: { a, _ in a })
    }

    /// The weight the set before suggests for this one (GymSessionMath.adjustment),
    /// offered beside its RIR and taken or taken back with a tap.
    private func advice(_ set: GymSet, in exercise: GymExercise) -> LiveAdvice? {
        guard !set.done, let before = GymSessionMath.previous(asPlanned(set), in: exercise), before.work, let was = before.kg else { return nil }
        let pounds = lb(exercise.name), unit = LiftWeight.unit(machineLb: pounds)
        let kept = LiftWeight.shown(was, machineLb: pounds) ?? was
        // Not when the set has its own weight (typed in ahead, the plan's own).
        let own = typed.kg.contains(set.row) || set.plannedKg.flatMap(LiftWeight.number) != before.plannedKg.flatMap(LiftWeight.number)
        guard !own, let change = GymSessionMath.adjustment(asPlanned(set), after: before, step: weightStep(exercise)),
              let to = LiftWeight.shown(change.kg, machineLb: pounds), let delta = LiveRestInfo.delta(from: kept, to: to) else {
            return LiveAdvice(row: before.row, rir: GymRIR.of(before))
        }
        return LiveAdvice(row: before.row, rir: GymRIR.of(before), weight: to + " " + unit, delta: delta + " " + unit, taken: applied.contains(before.row))
    }

    /// The offered weight taken, or taken back: both sides of the set by sides.
    private func takeAdvice(_ row: Int, in exercise: GymExercise) {
        let number = exercise.sets.first { $0.row == row }?.number
        let rows = Set(exercise.sets.filter { $0.done && $0.work && ($0.row == row || $0.number == number) }.map(\.row))
        if applied.contains(row) { applied.subtract(rows) } else { applied.formUnion(rows) }
        prefill(exercise.sets.first { !$0.done }, in: exercise)
        syncActivity()
    }

    /// 2.5 kg, or 5 on a machine that goes in fives; never on a pound machine.
    private func weightStep(_ exercise: GymExercise) -> Double {
        lb(exercise.name) ? GymCoach.step : GymSessionMath.step(exercise, history: history.exercise(exercise.name))
    }

    /// An exercise whose warm-up went well off its plan (GymSessionMath.fromWarmup):
    /// the ✦ line says why the weight moved and "Nechat 35,5" keeps the plan,
    /// so a typo or another bar never moves it silently (strength coach, 608).
    private func warmupMoved(_ set: GymSet, in exercise: GymExercise) -> (text: String, keep: String)? {
        guard !set.done, !typed.kg.contains(set.row),
              GymSessionMath.previous(set, in: exercise) == nil,
              let kg = GymSessionMath.fromWarmup(set, in: exercise, step: weightStep(exercise)), let plan = set.plannedKg else { return nil }
        let pounds = lb(exercise.name)
        return (L10n.f("Rozcvička šla jinak než plán. Další %@ %@.", LiftWeight.shown(kg, machineLb: pounds) ?? kg, LiftWeight.unit(machineLb: pounds)),
                L10n.f("Nechat %@", LiftWeight.shown(plan, machineLb: pounds) ?? plan))
    }

    /// "Nechat" under the warm-up's line: the warm-ups still to do and the
    /// first work set go back to the plan's weight.
    private func keepPlan(in exercise: GymExercise) {
        let first = exercise.sets.first { $0.work && !$0.done }?.row
        typed.kg.formUnion(exercise.sets.filter { !$0.done && ($0.warmup || $0.row == first) }.map(\.row))
        prefill(exercise.sets.first { !$0.done }, in: exercise)
    }

    /// The reps a done set keeps: what was typed, else the plan's lower number
    /// ("5" of "5–8", the range shows as the grey hint); a drop set without
    /// reps typed keeps none (regression kept by the redesign, PM-souhrn 10).
    static func savedReps(typed: String, planned: String?, drop: Bool) -> String {
        let typed = typed.trimmingCharacters(in: .whitespaces)
        if !typed.isEmpty { return typed }
        if drop { return "" }
        return GymCoach.firstNumber(planned).map { String($0) } ?? (planned ?? "")
    }

    /// A rest as it runs, with no end once it was skipped.
    struct Resting {
        let start: Date?
        let end: Date?
        let total: Int
    }

    /// Where a done set leads: the exercise that comes on and the seconds of
    /// rest before it (0: none). `over`: no set is left.
    static func after(_ set: GymSet, in list: [GymExercise], from index: Int, restSets: Int, restExercises: Int) -> (index: Int, rest: Int, over: Bool) {
        var to = index, over = false
        var rest = set.warmup ? 60 : GymRestSettingsView.between(set, setting: restSets)
        // A drop set after it: straight on with the lighter weight.
        let upcoming = list[safe: index]?.sets.first(where: { $0.row > set.row && !$0.done })
        let intoDrop = upcoming?.drop == true && upcoming?.side == set.side
        // The same set's right side next (as the rest preview and the gym live screen check it).
        let otherSide = set.side == "L" && upcoming?.side == "P" && upcoming?.number == set.number && upcoming?.warmup == set.warmup && upcoming?.drop == set.drop
        if intoDrop {
            rest = 0
        } else if otherSide {
            // Left done: the right side after the plan's short switch (none without it).
            rest = set.plannedSideRest ?? 0
        } else if !set.warmup, let turn = supersetTurn(list, from: index) {
            // A superset: A1, B1, A2, B2…, the rest only after each round.
            to = turn.index
            rest = turn.rest == .none ? 0 : turn.rest == .round ? GymRestSettingsView.between(set, setting: restSets) : GymRestSettingsView.before(list[safe: to], setting: restExercises)
        } else if let exercise = list[safe: index], exercise.sets.allSatisfy(\.done) {
            // On to the next exercise with sets left, after the longer rest.
            if let next = nextUndone(list, after: index) {
                to = next
                rest = GymRestSettingsView.before(list[safe: next], setting: restExercises)
            } else {
                over = true
            }
        }
        // A rest only before a set still to do on the screen it leads to.
        if list[safe: to]?.sets.contains(where: { !$0.done }) != true { rest = 0 }
        return (to, rest, over)
    }

    private func complete(_ set: GymSet, resting: Resting? = nil) async {
        guard var next = day else { return }
        // A set begun during the rest ends the rest: its length stays between the rows.
        if restEnd != nil { endRest() }
        let k = LiftWeight.kgText(kg, machineLb: lb(next.exercises.first { $0.sets.contains { $0.row == set.row } }?.name ?? ""))
        let r = reps.trimmingCharacters(in: .whitespaces)
        // The set keeps its own letter (the plan's or the one chosen for it): an F chosen
        // for the set before is that set's, never the next ones' (608, strength coach).
        // Nothing typed in kg: the weight the field showed (carried from the set before, else the plan's).
        let shown: String? = day?.exercises.first(where: { $0.sets.contains { $0.row == set.row } }).flatMap { carried(set, in: $0)?.kg }
        // A weight other than the field showed: by sides the other side takes it.
        let machineLb = lb(next.exercises.first { $0.sets.contains { $0.row == set.row } }?.name ?? "")
        let showed = LiftWeight.kgText(LiftWeight.shown(set.kg ?? shown ?? set.plannedKg, machineLb: machineLb) ?? "", machineLb: machineLb)
        if !k.isEmpty, LiftWeight.number(k) != LiftWeight.number(showed) {
            mirrorWeight(set, kg: k, in: &next)
        }
        // Ticked before Začít trénink: the plan as it was before this set.
        if !started { keepPlan() }
        next.complete(row: set.row, kg: k.isEmpty ? (shown ?? set.plannedKg ?? "") : k, reps: Self.savedReps(typed: r, planned: set.plannedReps, drop: set.drop),
                      rpe: set.work ? set.rpe ?? "" : "", intensity: nil, keepDrops: typed.kg)
        // The start in the sheet: after iOS closes the app the clock goes on from it.
        if next.startedAt == nil { next.markStarted(live.start ?? Date()) }
        day = next
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        // Set done on the phone: the next set to the middle (a tick on the watch moves nothing here).
        focusTick += 1
        // A set ticked in the table before "Začít trénink" starts the workout too.
        if !started { Task { await start() } }
        // The last set of the exercise: on to the next one after a longer rest.
        let then = Self.after(set, in: next.exercises, from: index, restSets: restSets, restExercises: restExercises)
        index = then.index
        // The last exercise is done: no rest; the stretching or cardio after the exercises comes on.
        if then.over, let part = nextAfterPart(next) { go(.part(part), auto: false) }
        if then.rest > 0 {
            restAfter = set.row
            if let resting {
                restTotal = resting.total
                restStart = resting.start
                restEnd = resting.end.flatMap { $0 > Date() ? $0 : nil }
            } else {
                restTotal = then.rest
                restStart = Date()
                restEnd = Date().addingTimeInterval(TimeInterval(then.rest))
            }
        }
        // The set at hand shows what its row shows: the weight and reps of the
        // set before (as typed), the coach's ✦ change, or its own plan after a
        // warm-up, on the other side or on another exercise (608: the first
        // work set showed the last warm-up's 30 × 3, the box kept 12,5 under a ✦ 10).
        if let exercise = next.exercises[safe: index], let upcoming = nextSet(exercise) {
            prefill(upcoming, in: exercise)
        }
        // Before the save: the lock screen may be all that's awake.
        syncActivity()
        guard !model.demo else { return }
        saving = true
        defer { saving = false }
        do {
            try await model.saveGym(next, date: date)
            error = nil
        } catch {
            self.error = L10n.f("Sérii se nepodařilo uložit: %@", error.localizedDescription)
        }
    }
}

/// A set by its row, for the sheet of its letter.
struct SetRef: Identifiable { let id: Int }

struct TrailingIcon: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 6) { configuration.title; configuration.icon }
    }
}

extension Array {
    subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}

/// The workout put into the bar over the tab bar while its screen is open, and
/// the part on the screen kept for the way back (LivePart).
struct GymReturnHook: View {
    @Environment(AppModel.self) private var model
    let date: String
    let part: GymDayPart?
    let guided: GuidedRun?
    let waiting: Bool
    let take: () -> Void

    private var shown: String { "\(part?.rawValue ?? "")|\(guided.map { "\(ObjectIdentifier($0).hashValue)" } ?? "")|\(waiting)" }

    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .onChange(of: model.minimizedGym?.date) { _, hidden in if hidden == date { take() } }
            .onChange(of: shown) { _, _ in model.livePart = part.map { LivePart(date: date, part: $0, guided: guided, waiting: waiting) } }
    }
}

/// The weight and reps of the set at hand, the same on the watch while they
/// are typed (a short wait, so each keystroke doesn't go on its own).
struct WatchDraftHooks: View {
    let kg: String
    let reps: String
    let row: Int?
    let send: () -> Void
    let received: (WatchGym.Draft) -> Void

    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .task(id: "\(row ?? -1)|\(kg)|\(reps)") {
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled, row != nil else { return }
                send()
            }
            .onReceive(NotificationCenter.default.publisher(for: .watchDraft)) { note in
                if let draft = note.object as? WatchGym.Draft { received(draft) }
            }
    }
}

/// Training mode and the Apple Watch's gym: the rest sent and taken both
/// ways, and a Finish on the watch.
struct WatchGymHooks: View {
    let live: LiveWorkout
    let restEnd: Date?
    let sendRest: (Date?) -> Void
    let received: (WatchGym.Rest) -> Void
    let ended: () -> Void
    /// Back on the screen while the watch leads the workout.
    let back: () -> Void
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .onChange(of: restEnd) { _, end in sendRest(end) }
            .onChange(of: live.endedOnWatch) { _, _ in ended() }
            .onChange(of: live.idleEnd) { _, _ in ended() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active, live.onWatch { back() }
            }
            .onReceive(NotificationCenter.default.publisher(for: .watchRest)) { note in
                if let rest = note.object as? WatchGym.Rest { received(rest) }
            }
    }
}

/// One swap in Training mode, kept so it can be undone (decision 7).
struct SwapUndo: Equatable {
    let from: String
    let to: String
    /// The day, the swaps and the place before the swap.
    let day: GymDay
    /// The day right after it: undo only while it is still this.
    let after: GymDay
    let swaps: [GymSwap]
    let index: Int
    /// The old exercise left the day, so the watch's time went with it.
    let renamed: Bool
    /// Rows the swap took out (drop sets, warm-ups): Undo puts the rows after them back.
    var gone: [Int] = []
    /// Rows it put in (the P rows of an exercise done by sides): Undo takes them out first.
    var added: [Int] = []
}

/// The yes for "Odebrat tento cvik", apart from the screen's long chain of modifiers.
struct RemoveExerciseDialog: ViewModifier {
    @Binding var name: String?
    let remove: (String) -> Void

    func body(content: Content) -> some View {
        let title: String = L10n.f("Odebrat %@ z tréninku?", name ?? "")
        let shown = Binding<Bool>(get: { name != nil }, set: { if !$0 { name = nil } })
        return content.confirmationDialog(title, isPresented: shown, titleVisibility: .visible) {
            Button("Odebrat", role: .destructive) { if let name { remove(name) } }
        } message: {
            Text("Hotové série zůstanou uložené.")
        }
    }
}
