import Foundation
import WatchConnectivity

extension Notification.Name {
    /// The watch changed the day's gym (a set done, a set or an exercise added,
    /// removed or swapped): Training mode takes the new sheet (object: WatchBridge.GymChange).
    static let watchGym = Notification.Name("watchGym")
    /// The watch started, moved or ended the rest (object: WatchGym.Rest).
    static let watchRest = Notification.Name("watchRest")
    /// The weight and reps being set on the watch (object: WatchGym.Draft).
    static let watchDraft = Notification.Name("watchDraft")
    /// The workout was discarded on the watch: Training mode of that day closes (object: its date).
    static let watchGymDiscarded = Notification.Name("watchGymDiscarded")
    /// The server has thrown the day's workout away, from the iPhone or the watch.
    static let gymDiscarded = Notification.Name("gymDiscarded")
}

/// The gym on the Apple Watch (AurinWatch/Gym*.swift), both ways: the day's
/// plan for the watch, sent again whenever the iPhone saves the day, and the
/// sets and changes the watch sends back, written into the sheet and saved
/// like a set ticked in Training mode.
extension WatchBridge {
    struct GymChange {
        let day: GymDay
        let date: String
    }

    /// The rest settings of Training mode (TrainingModeView's @AppStorage).
    static var restSettings: (sets: Int, exercises: Int) {
        let defaults = UserDefaults.standard
        return (defaults.object(forKey: "restSets") as? Int ?? GymRestSettingsView.byExercise,
                defaults.object(forKey: "restExercises") as? Int ?? 120)
    }

    private var api: APIClient { AppModel.live?.api ?? APIClient() }

    func watchGym(_ day: GymDay, date: String) -> WatchGym {
        // The day's parts as last chosen on the phone, for the watch's list.
        var day = day
        GymDayParts.carry(into: &day, date: date)
        let rest = Self.restSettings
        var gym = WatchGym(day, date: date, restSets: rest.sets, restExercises: rest.exercises)
        gym.partsDone = Self.partsDone(day, date: date)
        gym.zoneLows = UserDefaults.standard.array(forKey: CardioZone.key) as? [Double]
        // As Training mode's summary: only a history the server gave can say so.
        if let kept = GymHistoryCache.load() { gym.first = !kept.exercises.contains { $0.sessions.contains { $0.date < date } } }
        Self.addInfo(&gym, day: day, date: date)
        // A machine in pounds while the app is in kilos (LiftUnits).
        for e in gym.exercises.indices where LiftUnits.pounds(gym.exercises[e].name) { gym.exercises[e].pounds = true }
        // The bar as Training mode loads it; a machine in pounds has no plates there either.
        for e in gym.exercises.indices where gym.exercises[e].pounds != true {
            let name = gym.exercises[e].name
            guard let usual = PlateBar.known[name] else { continue }
            let bar = PlateBar.saved(name) ?? usual
            gym.exercises[e].bar = bar.weight
            gym.exercises[e].straightBar = GearScene.Kind(bar, stations: []) == .barbell
        }
        return gym
    }

    /// What Training mode shows at each exercise (mockup "u cviku"): the note,
    /// the best set before today and each work set's numbers last time, from
    /// the history and notes the phone already keeps (no request of its own).
    static func addInfo(_ gym: inout WatchGym, day: GymDay, date: String,
                        history: GymHistory? = GymHistoryCache.load(), notes: [String: String] = ExerciseNotes.shared.notes) {
        for e in gym.exercises.indices {
            let name = gym.exercises[e].name
            gym.exercises[e].note = notes[name]?.nilIfBlank
            if let best = GymSessionMath.record(history?.exercise(name), before: date), let reps = best.reps {
                gym.exercises[e].record = WatchGym.Last(kg: best.kg, reps: Int(reps))
            }
            guard var last = history?.last(name, before: date),
                  let exercise = day.exercises.first(where: { $0.name == name }) else { continue }
            // A cable exercise: last time in today's cable numbers, and asked
            // which cable it was when that is not known (GymCable, as Training mode).
            if let today = day.cableRatio(name) {
                let entry = history?.exercise(name)
                if let ask = GymCable.asks(entry, before: date), let top = ask.sets.compactMap(\.kg).max() {
                    gym.exercises[e].cableAsk = WatchGym.CableAsk(date: ask.date, kg: top, assumed: today)
                }
                last = GymCable.shown(last, today: today, step: GymCable.step(pounds: LiftUnits.pounds(name) || Units.weightUnit == "lb"))
            }
            // The same set of last time as Training mode.
            for l in gym.exercises[e].lifts.indices {
                guard let set = exercise.sets.first(where: { $0.work && $0.row == gym.exercises[e].lifts[l].row }),
                      let position = GymSessionMath.lastPosition(set, in: exercise, last: last), let reps = last.sets[position].reps else { continue }
                gym.exercises[e].lifts[l].last = WatchGym.Last(kg: last.sets[position].kg, reps: Int(reps))
            }
        }
    }

    /// The last gym workout before today and its number of exercises, from
    /// the history the phone keeps (Repeat last workout on the watch).
    static var lastGym: (date: String?, exercises: Int?) {
        let today = AppModel.localDate(Date())
        guard let history = GymHistoryCache.load(), let date = history.lastWorkoutDate(before: today) else { return (nil, nil) }
        return (date, history.lastWorkout(before: today).count)
    }

    /// The parts of the day done here: the warm-up or stretching with every move
    /// ticked off, the cardio stopped (Training mode, StretchingCard).
    static func partsDone(_ day: GymDay, date: String) -> [String] {
        let defaults = UserDefaults.standard
        let ticks = StretchingCard.done(defaults.string(forKey: StretchingCard.doneKey) ?? "", date: date)
        let logs = defaults.string(forKey: GymCardioLog.storageKey) ?? ""
        let parts = GymDayParts.resolved(day, stored: defaults.string(forKey: GymDayParts.storageKey) ?? "", date: date)
        return GymDayPart.allCases.filter { part in
            if part.isCardio {
                return ticks.contains(part.tickPrefix + part.cardioId) || GymCardioLog.entry(logs, date: date, id: part.cardioId) != nil
            }
            guard let moves = parts.moves(part, day: day), !moves.items.isEmpty else { return false }
            return moves.items.allSatisfy { ticks.contains(part.tickPrefix + $0.id) }
        }.map(\.rawValue)
    }

    /// A part done on the watch: its moves ticked off and the cardio's length kept,
    /// as if done in Training mode here.
    func applyGym(_ done: WatchGym.PartDone) {
        let defaults = UserDefaults.standard
        var stored = defaults.string(forKey: StretchingCard.doneKey) ?? ""
        let already = StretchingCard.done(stored, date: done.date)
        for tick in done.ticks where !already.contains(tick) {
            stored = StretchingCard.toggled(stored, date: done.date, id: tick)
        }
        defaults.set(stored, forKey: StretchingCard.doneKey)
        if let id = done.cardio, let seconds = done.seconds, let end = done.end {
            let logs = defaults.string(forKey: GymCardioLog.storageKey) ?? ""
            defaults.set(GymCardioLog.saving(GymCardioLog.Entry(seconds: seconds, end: end), date: done.date, id: id, into: logs),
                         forKey: GymCardioLog.storageKey)
        }
    }

    /// The day's plan: the server's, or today's copy on the phone at once while
    /// it can be newer (the server's copy follows to the watch when it differs);
    /// offline the copy kept here, else nothing.
    func loadGym(date: String) async -> WatchGym? {
        // Not waited for: the plan answers at once and goes again with them.
        Task { await loadExerciseInfo(date: date) }
        // Today the copy here answers at once only while it can be newer than the
        // server's: sets still waiting to be sent, or a workout under way here.
        // Otherwise the server's comes first, as for other days: a plan changed
        // there (Sestavit trénink, the coach) never reached the copy here, and the
        // watch showed the old one under today's name (Petr 2026-11-08).
        let today = date == AppModel.localDate(Date())
        let waiting = AppModel.live?.writes.waitingGym(date: date)
        if today, let saved = waiting ?? (LiveWorkout.shared.running ? gymDays[date] ?? GymDayCache.load(date: date) : nil) {
            gymDays[date] = saved
            Task { @MainActor in await refreshGym(date: date, shown: saved) }
            return watchGym(saved, date: date)
        }
        guard let day = await fetchGym(date: date) ?? gymDays[date] ?? GymDayCache.load(date: date) else { return nil }
        gymDays[date] = day
        return watchGym(day, date: date)
    }

    /// The notes and the history of sets, once a run of the app, for "last
    /// time" and the record at each exercise on the watch; the plan already
    /// sent goes again with them. The history as Training mode loads it each
    /// time it opens (one request), so a workout done since is in it.
    private func loadExerciseInfo(date: String) async {
        guard !Self.exerciseInfoLoaded, let model = AppModel.live, !model.demo else { return }
        Self.exerciseInfoLoaded = true
        await ExerciseNotes.shared.load(api: model.api, demo: false)
        _ = await model.gymHistory()
        if let profile = try? await model.api.trainingProfile() {
            UserDefaults.standard.set(profile.hrZones.sorted { $0.zone < $1.zone }.map { $0.bpmLow ?? 0 }, forKey: CardioZone.key)
        }
        if let day = gymDays[date] { gymSaved(day, date: date) }
    }

    private static var exerciseInfoLoaded = false
    /// The next account's notes and history load again.
    static func forgetExerciseInfo() { exerciseInfoLoaded = false }

    /// The day from the server (through the app's model when it runs, which
    /// keeps the writes still waiting and the saved copy).
    private func fetchGym(date: String) async -> GymDay? {
        if let model = AppModel.live { return try? await model.gymDay(date: date) }
        guard api.hasSession else { return nil }
        return try? await api.gym(date: date)
    }

    /// The server's copy after the watch got the phone's: sent on when it
    /// differs and nothing changed the day here meanwhile (a set from the watch is newer).
    private func refreshGym(date: String, shown: GymDay) async {
        guard let fresh = await fetchGym(date: date), fresh.values != shown.values,
              gymDays[date] == shown else { return }
        gymSaved(fresh, date: date)
    }

    /// The copy the watch works on: sets arrive one by one and are applied to
    /// it, so a quick second set never saves an older sheet.
    private func gymDay(_ date: String) async -> GymDay? {
        if let day = gymDays[date] ?? GymDayCache.load(date: date) { return day }
        if let model = AppModel.live { return try? await model.gymDay(date: date) }
        return try? await api.gym(date: date)
    }

    /// `kept`: the day is in the copy here and in Training mode; the watch
    /// hears back then, not after the server's save (seconds, longer than the
    /// watch waits for an answer before it goes on alone).
    private func save(_ day: GymDay, date: String, kept: () -> Void = {}) async {
        gymDays[date] = day
        NotificationCenter.default.post(name: .watchGym, object: GymChange(day: day, date: date))
        kept()
        if let model = AppModel.live {
            try? await model.saveGym(day, date: date)
        } else {
            GymDayCache.save(day, date: date)
            try? await api.saveGym(day, date: date)
        }
    }

    /// A set from the watch into the day's sheet.
    func applyGym(_ done: WatchGym.Done, kept: () -> Void = {}) async {
        guard var day = await gymDay(done.date) else { kept(); return }
        // The start in the sheet, as a set ticked in Training mode marks it: an
        // iPhone app closed by iOS meanwhile goes on from it, not from a new Start.
        day.apply(done, start: LiveWorkout.shared.start ?? Date())
        await save(day, date: done.date, kept: kept)
    }

    /// How a set went, tapped on the watch during the rest.
    func applyGym(_ rated: WatchGym.Rated, kept: () -> Void = {}) async {
        guard var day = await gymDay(rated.date) else { kept(); return }
        day.apply(rated)
        await save(day, date: rated.date, kept: kept)
    }

    /// A change from the watch's menu; the new plan goes back to the watch (`answer`).
    func applyGym(_ change: WatchGym.Change, answer: (WatchGym?) -> Void) async {
        guard var day = await gymDay(change.date) else { answer(nil); return }
        guard change.kind == .parts || day.exercises.indices.contains(change.exercise) || (change.kind == .addExercise && day.exercises.isEmpty)
        else { answer(watchGym(day, date: change.date)); return }
        // For "Vyměněno dnes" in the workout's summary on the phone.
        if change.kind == .swap, let option = change.option { GymSwaps.record(change.date, from: day.exercises[change.exercise].name, to: option.name) }
        day.apply(change)
        // "Which cable was that on?" answered on the watch: that session's sets on the server too.
        if change.kind == .cable, let cable = change.cable, let model = AppModel.live, !model.demo {
            try? await model.api.setCableRatio(date: cable.date, exercise: day.exercises[change.exercise].name, ratio: cable.ratio)
        }
        await save(day, date: change.date) { answer(watchGym(day, date: change.date)) }
    }

    /// No gym planned today and a start on the watch (mockup "jen hodinky" 6):
    /// the day gets the last workout's exercises with the next loads, a
    /// workout for the rested muscles (as Sestavit z odpočatých, saved at
    /// once) or stays empty for exercises added one by one. nil when it
    /// could not be put together (no signal, nothing to repeat).
    func startGym(_ start: WatchGym.Start) async -> WatchGym? {
        guard let model = AppModel.live else { return nil }
        let date = start.date
        // A day that didn't load is not an empty day: never written over.
        var day: GymDay
        if model.demo {
            day = GymDay(date: date, values: [], cancelled: nil)
        } else {
            guard let loaded = try? await model.gymDay(date: date) else { return nil }
            day = loaded
        }
        // Planned meanwhile (on the iPhone or by the coach): that plan.
        guard day.exercises.isEmpty else {
            gymDays[date] = day
            return watchGym(day, date: date)
        }
        switch start.kind {
        case .empty:
            day.ensureHeader(date: date)
        case .repeatLast:
            let history = await model.gymHistory()
            let names = history.lastWorkout(before: date)
            guard !names.isEmpty else { return nil }
            let catalog = model.demo ? [] : ((try? await model.api.gymExercises()) ?? [])
            day.ensureHeader(date: date)
            // Today's loads from the server, which knows the day (load ramp-back review C2):
            // an exercise a remembered pain leaves out stays out, unless that is all of them.
            let server = model.demo ? nil : await model.api.gymNext(date: date, exercises: names)
            let kept = names.filter { server?.pain($0) != true }
            for name in kept.isEmpty ? names : kept {
                let local = GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { $0.name == name })
                day.appendExercise(name, suggestion: server?.adjust(name, local) ?? local)
            }
        case .rested:
            guard !model.demo else { return nil }
            if model.musclesStale { await model.loadMuscles() }
            let rested = model.muscles?.restedFocus ?? []
            do {
                // As the Odpočaté focus of the gym builder: the rested muscles, else the generator's own pick.
                let proposal = try await model.api.previewGym(date: date, minutes: GymLength.usual ?? 45, focus: nil,
                                                              muscles: rested, autoLength: true, usualMinutes: GymLength.usual)
                guard let id = proposal.draftId else { return nil }
                try await model.api.confirmGym(draftId: id, rows: proposal.rows)
            } catch {
                return nil
            }
            guard let fresh = try? await model.gymDay(date: date) else { return nil }
            gymDays[date] = fresh
            Task { @MainActor in await model.refreshTraining() }
            return watchGym(fresh, date: date)
        }
        await save(day, date: date)
        return watchGym(day, date: date)
    }

    /// The workout discarded on the watch: the day loses it as with Zahodit
    /// trénink in Training mode (the plan, the logged sets, the Intervals.icu event).
    func discardGym(date: String) async {
        gymDays[date] = nil
        // Training mode following the watch's workout stops with it, without a workout in Apple Health.
        LiveWorkout.shared.watchDiscarded()
        NotificationCenter.default.post(name: .watchGymDiscarded, object: date)
        guard let model = AppModel.live, !model.demo else { return }
        try? await model.discardGym(date: date, tellWatch: false)
        async let training: Void = model.refreshTraining()
        await model.refresh()
        await training
    }

    /// The sheet the watch worked on alone while the iPhone was out of reach
    /// (it saved it to the server itself): the iPhone takes it as the day's,
    /// keeping sets ticked here meanwhile, Training mode shows it and the
    /// newest copy waiting to be sent is this one. The plan goes back to the
    /// watch, so it has the sets ticked here too.
    func applyGym(sheet: WatchGym.Sheet, answer: (WatchGym) -> Void) async {
        let mine = await gymDay(sheet.date)
        var day = mine ?? GymDay(date: sheet.date, values: [], cancelled: nil)
        day.values = GymDay.merged(sheet.values, keepingDoneFrom: mine?.values ?? [], undone: sheet.undone ?? [])
        await save(day, date: sheet.date) { answer(watchGym(day, date: sheet.date)) }
    }

    /// Exercises to swap in (similar to the one given) or to add (matching the
    /// words said or written on the watch, else similar to the last one).
    func gymOptions(_ request: WatchGym.OptionsRequest) async -> [WatchGym.Option] {
        let inPlan = gymDays[request.date]?.exercises.map(\.name) ?? []
        if let query = request.query?.trimmingCharacters(in: .whitespaces), !query.isEmpty {
            let key = Self.folded(query)
            let catalog = (try? await api.gymExercises()) ?? []
            return catalog.filter { Self.folded($0.name + " " + ($0.search ?? "")).contains(key) && !inPlan.contains($0.name) }
                .sorted { ($0.fits != false ? 0 : 1, $0.name) < ($1.fits != false ? 0 : 1, $1.name) }
                .prefix(20)
                .map { WatchGym.Option(name: $0.name, shown: ExerciseCatalog.shownName($0.name), kg: nil,
                                       sets: $0.sets?.number.map { Int($0) }, reps: $0.reps.flatMap(Self.text)) }
        }
        guard let exercise = request.exercise ?? inPlan.last else { return [] }
        let alternatives = (try? await api.gymAlternatives(date: request.date, exercise: exercise, inPlan: inPlan)) ?? []
        return alternatives.prefix(20).map {
            WatchGym.Option(name: $0.name, shown: ExerciseCatalog.shownName($0.name), kg: $0.kg,
                            sets: $0.sets?.number.map { Int($0) }, reps: $0.reps.flatMap(Self.text),
                            note: $0.note, isolation: $0.isolation, warmup: $0.warmup, swap: true)
        }
    }

    private static func text(_ value: JSONValue) -> String? {
        value.string ?? value.number.map { String(Int($0)) }
    }

    private static func folded(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
    }

    /// The iPhone saved the day (Training mode, the gym sheet, a change from
    /// the watch): today's goes to the watch, at once when it is in reach and
    /// in the application context for when it opens.
    func gymSaved(_ day: GymDay, date: String) {
        // Also after midnight, when the workout's date is yesterday: a set from
        // the watch is applied to this copy, an old one would take sets away.
        // Not a day to come: the coach may still change it, its copy would go stale.
        let today = AppModel.localDate(Date())
        if date <= today || gymDays[date] != nil { gymDays[date] = day }
        guard date == today else { return }
        guard let session = WCSession.isSupported() ? WCSession.default : nil, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled, let data = watchGym(day, date: date).encoded() else { return }
        if session.isReachable {
            session.sendMessage([WatchGym.replyKey: data], replyHandler: nil, errorHandler: nil)
        }
        sendContext()
    }

    /// The day's gym was built again on the server (Build workout, the coach, the week
    /// plan): the copy here is the old one, and a set from the watch would be saved over
    /// the new. Today's is loaded and goes to the watch.
    func gymRebuilt(date: String) async {
        guard let model = AppModel.live, !model.demo else { return }
        let account = model.scope
        GymDayCache.remove(date: date)
        gymDays[date] = nil
        guard date == AppModel.localDate(Date()), let day = try? await model.gymDay(date: date), model.stillSignedIn(account) else { return }
        gymSaved(day, date: date)
    }

    /// The workout was discarded on the iPhone: the copy here goes, and the watch drops
    /// its own. Only while in reach: later it could take a workout started since.
    func gymDiscarded(date: String, tellWatch: Bool) {
        gymDays[date] = nil
        guard tellWatch, let session = WCSession.isSupported() ? WCSession.default : nil, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled, session.isReachable else { return }
        session.sendMessage([WatchGym.discardKey: date], replyHandler: nil, errorHandler: nil)
    }

    /// The weight and reps typed for the set at hand, to the watch's gym (only while in reach).
    func sendDraft(_ draft: WatchGym.Draft) {
        guard let session = WCSession.isSupported() ? WCSession.default : nil, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled, session.isReachable, let data = draft.encoded() else { return }
        session.sendMessage([WatchGym.draftKey: data], replyHandler: nil, errorHandler: nil)
    }

    /// The rest in Training mode, to the watch's gym (only while in reach).
    func sendRest(_ rest: WatchGym.Rest) {
        guard let session = WCSession.isSupported() ? WCSession.default : nil, session.activationState == .activated,
              session.isPaired, session.isWatchAppInstalled, session.isReachable, let data = rest.encoded() else { return }
        session.sendMessage([WatchGym.restKey: data], replyHandler: nil, errorHandler: nil)
    }

    /// Today's gym for the application context, next to the snapshot.
    var gymContext: Data? {
        let date = AppModel.localDate(Date())
        return gymDays[date].flatMap { watchGym($0, date: date).encoded() }
    }
}
