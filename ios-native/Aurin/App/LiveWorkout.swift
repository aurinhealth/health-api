import AVFoundation
import Foundation
import HealthKit
import Observation
import SwiftUI

/// The clock, calories and heart rate of a gym session in progress (Režim
/// tréninku, Posilovna naživo).
///
/// From iOS 26 the iPhone runs a real HealthKit workout (HKWorkoutSession with
/// a live builder): calories come from HealthKit, the heart rate from whatever
/// sensor iOS has (AirPods, a chest strap, the watch's samples), and at the end
/// the workout is saved to Apple Health with them, so it counts in the
/// activity rings. On older iOS the clock runs, the calories are estimated from
/// the body weight (strength training ≈ 5 MET, 4 of them above rest, which is
/// what Apple Health counts as active) and the heart rate is the latest sample
/// Apple Health has from the last two minutes. A Bluetooth sensor paired in
/// Nastavení (HeartRateSensor) gives the heart rate live on any iOS, and its
/// beats go to Apple Health with the workout.
@MainActor
@Observable
final class LiveWorkout: NSObject {
    static let shared = LiveWorkout()

    private(set) var start: Date?
    private(set) var kcal: Double?
    private(set) var heartRate: Double?
    /// What measures the heart rate shown: the paired sensor's name, or the
    /// device Apple Health has the beat from (AirPods, a watch). Nil: not known.
    private(set) var heartSource: String?
    /// The beat shown came from the paired sensor, not from Apple Health or the watch.
    private(set) var beatFromSensor = false
    private(set) var avgHeartRate: Double?
    private(set) var maxHeartRate: Double?
    /// Every heart rate seen, for the rest's recovery line and the zones.
    private(set) var trail: [(date: Date, bpm: Double)] = []
    /// The session saved its own workout to Apple Health.
    private(set) var savedToHealth = false
    /// The Apple Watch records this gym (AurinWatch's GymWorkout): its heart
    /// rate and calories show here, and the watch saves the one workout.
    private(set) var onWatch = false
    /// When the watch's workout last sent a reading (every few seconds while it runs).
    @ObservationIgnored private var watchHeard: Date?
    /// The last set or change in Training mode (IdleWorkout): 10 min after it
    /// the iPhone asks "Still working out?", 30 min after it the workout ends.
    @ObservationIgnored private var lastWork: Date?
    /// The workout left without a set for 30 min, or ended from the question:
    /// Training mode finishes, with the end at the last set (TrainingModeView).
    private(set) var idleEnd: Date?
    /// The watch's workout runs now: a reading within the last 30 s. The
    /// iPhone's screen may then sleep (ScreenAwake).
    var watchLeads: Bool {
        running && onWatch && watchHeard.map { Date().timeIntervalSince($0) < 30 } == true
    }
    var running: Bool { start != nil }
    /// The gym started on the watch: the day whose Training mode opens here
    /// (RootView opens it and clears this).
    var openFromWatch: String?
    /// The gym finished on the watch: Training mode finishes too (TrainingModeView).
    private(set) var endedOnWatch = false
    /// The watch's workout this one follows; one closed here is not taken up
    /// again by its next reading.
    @ObservationIgnored private var watchStart: Date?
    /// The watch app opened the gym when asked (startWatchApp).
    @ObservationIgnored private var watchOpened = false
    /// The watch said no to both starts (asleep, locked): no use waiting for it.
    @ObservationIgnored private var watchRefused = false
    @ObservationIgnored private var closedWatchStart: Date?
    /// Seconds the workout stood between Dokončit and Pokračovat v tréninku:
    /// not counted on the clock nor in Apple Health (a pause in the workout).
    private(set) var paused: TimeInterval = 0
    /// Where the clock counts from: the start moved by the pause.
    var clockStart: Date? { start.map { $0.addingTimeInterval(paused) } }
    /// Pause workout (concept 08): since when the workout stands. The clock,
    /// the exercise's time and the HealthKit session wait for Resume workout.
    private(set) var pausedAt: Date?
    /// Those pauses, written into a workout saved without a session.
    @ObservationIgnored private var pauses: [DateInterval] = []
    @ObservationIgnored private var keyBeforePause: String?
    /// A workout the watch records is paused on the watch.
    var canPause: Bool { running && !onWatch }
    /// The segment while paused: no exercise gets that time.
    static let pauseKey = "pause"

    /// Seconds on the clock, standing still while paused.
    func elapsed(at now: Date = Date()) -> TimeInterval {
        clockStart.map { max(0, (pausedAt ?? now).timeIntervalSince($0)) } ?? 0
    }

    func pause() {
        guard canPause, pausedAt == nil else { return }
        pausedAt = Date()
        keyBeforePause = focused?.key
        focus(Self.pauseKey)
        if #available(iOS 26.0, *) { (session as? HKWorkoutSession)?.pause() }
        Task { await IdleWorkout.plan(after: nil) }
        keep()
    }

    func resumeFromPause() {
        guard let since = pausedAt else { return }
        let now = Date()
        pausedAt = nil
        paused += now.timeIntervalSince(since)
        pauses.append(DateInterval(start: since, end: now))
        if #available(iOS 26.0, *) { (session as? HKWorkoutSession)?.resume() }
        if let key = keyBeforePause { focus(key) }
        keyBeforePause = nil
        keep()
        worked()
    }

    @ObservationIgnored private let store = HKHealthStore()
    @ObservationIgnored private var weightKg: Double = 80
    @ObservationIgnored private var hrSum = 0.0
    @ObservationIgnored private var hrCount = 0
    @ObservationIgnored private var poll: Task<Void, Never>?
    /// HKWorkoutSession / HKLiveWorkoutBuilder on iOS 26 (kept untyped for iOS 17).
    @ObservationIgnored private var session: AnyObject?
    @ObservationIgnored private var builder: AnyObject?
    @ObservationIgnored private var liveKcal = false
    /// The calories as they stood every 15 s, so a workout ended at its last
    /// set (left idle) counts them to there, not to when it was noticed (617 C3).
    @ObservationIgnored private var kcalTrail: [(at: Date, kcal: Double)] = []
    /// The workout last saved to Apple Health, for Zahodit trénink after Dokončit.
    @ObservationIgnored private var savedWorkout: HKWorkout?
    /// `finish` is saving the workout.
    @ObservationIgnored private var finishing = false
    /// Beats from the Bluetooth sensor, one per 5 s, saved with the workout.
    @ObservationIgnored private var sensorBeats: [(Date, Double)] = []
    /// Pokračovat v tréninku: the pauses (those before Dokončit, then the time
    /// from Dokončit on) and the samples of the workout saved before it,
    /// carried into the one recorded now.
    @ObservationIgnored private var carried: (pauses: [DateInterval], samples: [HKQuantitySample])?
    /// The pauses of the workout last finished, for Pokračovat v tréninku (reset() keeps them).
    @ObservationIgnored private var finishedPauses: [DateInterval] = []
    private var sensor: HeartRateSensor { HeartRateSensor.shared }

    /// Starts once per session; `since` is when the gym sheet started.
    /// Pokračovat v tréninku after Dokončit: the workout saved then goes, and
    /// one workout from the first start is recorded on, with the time between
    /// as a pause and the calories and heart rate already measured in it.
    func resume(saved: HKWorkout?, since: Date, pausedAt: Date, weightKg: Double?) async {
        var workout = saved
        if workout == nil { workout = await savedWorkout(since: since) }
        var samples: [HKQuantitySample] = []
        // The pauses before Dokončit stay pauses (review 2026-11-24 point 8):
        // those kept since, else the ones saved with the workout.
        let now = Date(), end = min(pausedAt, now)
        var earlier = finishedPauses.filter { $0.start >= since && $0.start < end }.map { DateInterval(start: $0.start, end: min($0.end, end)) }
        if let workout {
            if earlier.isEmpty { earlier = Self.pauses(of: workout) }
            samples = await copies(of: workout)
            await delete(workout)
        }
        reset()
        finishedPauses = []
        carried = (earlier + [DateInterval(start: end, end: now)], samples)
        await begin(since: since, weightKg: weightKg)
    }

    /// After iOS closed the app mid-workout (an update, low memory): the same
    /// workout goes on, one workout in Apple Health. On iOS 26 HealthKit hands
    /// back the session that was running with all it measured; without it the
    /// clock and the estimated calories count from the workout's start.
    func continueWorkout(since: Date?, weightKg: Double?) async {
        guard start == nil else { return }
        // What the app kept every 15 s: the start, calories, heart rate.
        let saved = Checkpoint.load().flatMap { Date().timeIntervalSince($0.start) < 4 * 3600 ? $0 : nil }
        if #available(iOS 26.0, *), await recoverSession(weightKg: weightKg) {
            if let saved { restore(saved, kcal: false); restorePauses(saved) }
            return
        }
        // A start from hours ago is a workout left unfinished: it starts now.
        let recent = saved?.start ?? since.flatMap { Date().timeIntervalSince($0) < 4 * 3600 ? $0 : nil }
        if let saved, #available(iOS 26.0, *) {
            // The new session takes in the calories measured before: the ones
            // the closed session left in Apple Health (moved in, so they count
            // once), else the number kept.
            var samples = await ownEnergy(from: saved.start, to: Date())
            if samples.isEmpty, saved.kcal > 0 {
                samples = [HKQuantitySample(type: HKQuantityType(.activeEnergyBurned), quantity: HKQuantity(unit: .kilocalorie(), doubleValue: saved.kcal),
                                            start: saved.start, end: max(saved.start.addingTimeInterval(1), saved.at))]
            }
            carried = ([], samples)
        }
        await begin(since: recent, weightKg: weightKg)
        if let saved { restore(saved, kcal: false); paused = saved.paused; restorePauses(saved) }
    }

    /// The pauses before iOS closed the app. One still open ends now: the
    /// recovered session runs again (recoverSession), so the workout goes on.
    private func restorePauses(_ saved: Checkpoint) {
        paused = saved.paused
        pauses = (saved.pauses ?? []).compactMap { $0.count == 2 && $0[1] >= $0[0] ? DateInterval(start: Date(timeIntervalSince1970: $0[0]), end: Date(timeIntervalSince1970: $0[1])) : nil }
        guard let since = saved.pausedAt else { return }
        let now = max(Date(), since)
        paused += now.timeIntervalSince(since)
        pauses.append(DateInterval(start: since, end: now))
    }

    /// The workout as it stood, kept on the phone while it runs, so a workout
    /// closed by iOS goes on with its time, calories and heart rate.
    struct Checkpoint: Codable {
        var start: Date
        var at: Date
        var paused: TimeInterval
        var kcal: Double
        var hrSum: Double
        var hrCount: Int
        var maxHr: Double?
        var trail: [[Double]]
        var beats: [[Double]]
        /// Pause workout: the one open and those done (start, end as 1970 seconds).
        var pausedAt: Date? = nil
        var pauses: [[Double]]? = nil

        static let key = "liveWorkout.checkpoint"
        static func load() -> Checkpoint? {
            AccountFiles.kept(key).flatMap { try? JSONDecoder().decode(Checkpoint.self, from: $0) }
        }
        static func clear() { AccountFiles.forget(key) }
    }

    /// A workout iOS closed the app in: its checkpoint is under 4 hours old, so it goes on.
    nonisolated static var resumable: Bool {
        Checkpoint.load().map { Date().timeIntervalSince($0.start) < 4 * 3600 } ?? false
    }

    private func keep() {
        guard let start else { return }
        let point = Checkpoint(start: start, at: Date(), paused: paused, kcal: kcal ?? 0, hrSum: hrSum, hrCount: hrCount, maxHr: maxHeartRate,
                               trail: trail.suffix(600).map { [$0.date.timeIntervalSince1970, $0.bpm] },
                               beats: sensorBeats.map { [$0.0.timeIntervalSince1970, $0.1] },
                               pausedAt: pausedAt, pauses: pauses.map { [$0.start.timeIntervalSince1970, $0.end.timeIntervalSince1970] })
        if let data = try? JSONEncoder().encode(point) { AccountFiles.keep(data, key: Checkpoint.key) }
    }

    /// The heart rate seen before the app closed (and on older iOS the
    /// calories, which the estimate counts from the start anyway).
    private func restore(_ point: Checkpoint, kcal: Bool) {
        let before = point.trail.compactMap { $0.count == 2 ? (date: Date(timeIntervalSince1970: $0[0]), bpm: $0[1]) : nil }
        trail = before + trail
        hrSum += point.hrSum; hrCount += point.hrCount
        if hrCount > 0 { avgHeartRate = hrSum / Double(hrCount) }
        if let max = point.maxHr { maxHeartRate = Swift.max(maxHeartRate ?? 0, max) }
        sensorBeats = point.beats.compactMap { $0.count == 2 ? (Date(timeIntervalSince1970: $0[0]), $0[1]) : nil } + sensorBeats
        if kcal, point.kcal > 0 { self.kcal = Swift.max(self.kcal ?? 0, point.kcal) }
    }

    /// Active calories this app saved in Apple Health between two times (a
    /// session closed by iOS leaves them there), as copies; the originals go.
    private func ownEnergy(from: Date, to: Date) async -> [HKQuantitySample] {
        guard HKHealthStore.isHealthDataAvailable() else { return [] }
        let type = HKQuantityType(.activeEnergyBurned)
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForSamples(withStart: from, end: to),
            HKQuery.predicateForObjects(from: .default())
        ])
        let found: [HKQuantitySample] = await withCheckedContinuation { continuation in
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                continuation.resume(returning: (samples as? [HKQuantitySample]) ?? [])
            }
            store.execute(query)
        }
        guard !found.isEmpty else { return [] }
        let copies = found.map { HKQuantitySample(type: type, quantity: $0.quantity, start: $0.startDate, end: $0.endDate) }
        _ = try? await store.deleteObjects(of: type, predicate: predicate)
        return copies
    }

    func begin(since: Date?, weightKg: Double?) async {
        // A session left running from another day (never finished) starts over.
        if let start, Date().timeIntervalSince(start) > 4 * 3600 { reset() }
        guard start == nil else { return }
        let begun = since ?? Date()
        start = begun
        idleEnd = nil
        worked()
        if let weightKg, weightKg > 30 { self.weightKg = weightKg }
        savedToHealth = false
        savedWorkout = nil
        kcal = nil; heartRate = nil; heartSource = nil; avgHeartRate = nil; maxHeartRate = nil; hrSum = 0; hrCount = 0
        sensorBeats = []
        trail = []
        segments = []
        kcalTrail = []
        paused = carried?.pauses.reduce(0) { $0 + $1.duration } ?? 0
        pausedAt = nil; pauses = []
        let unit = HKUnit.count().unitDivided(by: .minute())
        let beats = (carried?.samples ?? []).filter { $0.quantityType == HKQuantityType(.heartRate) }.sorted { $0.startDate < $1.startDate }
        for sample in beats { note(sample.quantity.doubleValue(for: unit), at: sample.startDate) }
        // The beat shown is a live one, not the last one before the pause.
        heartRate = nil
        sensor.onBeat = { [weak self] bpm in self?.sensorBeat(bpm) }
        sensor.connectSaved()
        guard HKHealthStore.isHealthDataAvailable() else { tick(); return }
        let share: Set<HKSampleType> = [HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned), HKQuantityType(.heartRate)]
        let read: Set<HKObjectType> = [HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        try? await store.requestAuthorization(toShare: share, read: read)
        // The watch records this gym: no second workout here, and the watch is open already.
        guard !onWatch else { tick(); return }
        // Staging: no Health workout here or on the watch. Its calories went to
        // Apple Health as they came and the Live day's strain rose (638 check);
        // a Bluetooth sensor still gives the beat.
        guard ServerChoice.current == .live else { tick(); return }
        if watchFirst {
            // The watch opens first and records; a second workout here at the
            // same time can make the system end the watch's, and with it its
            // heart rate. Only when the watch doesn't answer does this one start.
            tick()
            openOnWatch()
            Task { await sessionUnlessWatch(at: begun) }
            return
        }
        if #available(iOS 26.0, *) { await startSession(at: begun) }
        tick()
        openOnWatch()
    }

    /// Settings → Apple Watch → Open on the watch, with the watch paired and the app on it.
    private var watchFirst: Bool {
        let state = WatchBridge.shared.watchState
        return WatchBridge.settings.openOnWatch && state.paired && state.installed
    }

    /// The watch's first reading (WatchGym.Live) within 10 s, else this
    /// iPhone records the workout itself, with the AirPods' heart rate. 30 s
    /// left the start without a beat (Petr 2026-11-09); a watch that answers
    /// later still takes over (watch(_:), GymWorkout.lost on the watch).
    private func sessionUnlessWatch(at begun: Date) async {
        // The watch said it opened the gym (startWatchApp): up to 30 s for its
        // first word, as a cold launch takes that long; an iPhone workout of its
        // own sooner made the system end the watch's (Petr 2026-12-07).
        for second in 0..<30 {
            try? await Task.sleep(for: .seconds(1))
            guard start == begun, !onWatch else { return }
            // Only a watch that refused both starts is given up after 10 s; one
            // whose answer is still on its way (a cold launch) gets the 30 s, as
            // an iPhone workout now would end the watch's (launch check 1.1.1).
            if second >= 9, !watchOpened, watchRefused { break }
        }
        guard start == begun, !onWatch, session == nil else { return }
        if #available(iOS 26.0, *) { await startSession(at: begun) }
    }

    /// Settings → Apple Watch → Open on the watch: the watch app starts the gym
    /// as its own workout (WKApplicationDelegate.handle there).
    private func openOnWatch() {
        guard ServerChoice.current == .live, WatchBridge.settings.openOnWatch, WatchBridge.shared.watchState.installed else { return }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        watchOpened = false
        watchRefused = false
        store.startWatchApp(with: configuration) { ok, _ in
            if ok { Task { @MainActor in LiveWorkout.shared.watchOpened = true } }
            guard !ok else { return }
            // Not launched (the watch asleep or locked): once more a little later.
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(3))
                guard LiveWorkout.shared.running, !LiveWorkout.shared.onWatch else { return }
                let again = HKWorkoutConfiguration()
                again.activityType = .traditionalStrengthTraining
                again.locationType = .indoor
                HKHealthStore().startWatchApp(with: again) { ok, _ in
                    Task { @MainActor in
                        if ok { LiveWorkout.shared.watchOpened = true } else { LiveWorkout.shared.watchRefused = true }
                    }
                }
            }
        }
        // A watch app already running opens the gym at once.
        WatchBridge.shared.openWatchGym()
    }

    /// A reading from the watch's workout (WatchBridge): the watch measures,
    /// and Apple Health gets the watch's workout instead of this one.
    func watch(_ live: WatchGym.Live) {
        // A workout left running on the watch for hours (its screen closed) is
        // not this one: it never takes over today's Training mode here.
        guard Date().timeIntervalSince(live.start) < 4 * 3600 else { return }
        if start == nil {
            // Started on the watch: Training mode starts here too, from the
            // watch's start, unless this workout was closed here already.
            guard live.start != closedWatchStart else { return }
            onWatch = true
            watchStart = live.start
            openFromWatch = AppModel.localDate(live.start)
            let weight = AppModel.live?.today?.weight?.latest
            Task { await begin(since: live.start, weightKg: weight) }
        }
        watchStart = live.start
        if !onWatch, #available(iOS 26.0, *) {
            if let session = session as? HKWorkoutSession {
                // This iPhone started its own workout before it heard of the watch's:
                // it goes, so the system doesn't end the watch's and its heart rate.
                (builder as? HKLiveWorkoutBuilder)?.discardWorkout()
                session.end()
                self.session = nil; builder = nil
            }
        }
        onWatch = true
        let first = !watchLeads
        watchHeard = Date()
        if first {
            ScreenAwake.apply()
            // The watch asks "Still working out?" itself.
            Task { await IdleWorkout.plan(after: nil) }
        }
        // A beat the watch measured before (taken off, it sends its last one
        // on): only a new one counts, at the time it was measured.
        if sensor.liveBpm == nil, let bpm = live.heartRate, bpm > 0, !Self.isStale(live.heartAt), Self.isNew(live.heartAt, after: trail.last?.date) {
            note(bpm, at: live.heartAt ?? Date())
            heartSource = "Apple Watch"
        }
        if live.calories > 0 { kcal = live.calories; liveKcal = true }
    }

    /// The gym finished on the watch (its summary's Finish).
    func watchEnded() {
        guard running, onWatch else { return }
        endedOnWatch = true
    }

    /// The watch's workout discarded there: stopped here too, nothing saved.
    func watchDiscarded() {
        guard running, onWatch else { return }
        reset()
    }

    /// Ends the clock. On iOS 26 the workout goes to Apple Health; returns
    /// whether it did.
    @discardableResult
    func finish(at end: Date = Date()) async -> Bool {
        // One finish at a time: a second call while the first still saves (the
        // button and the end that comes by itself, together) found the session
        // gone and wrote the workout to Apple Health once more (667 check: two
        // Aurin workouts of the same minute).
        guard !finishing, let begun = start else { return false }
        finishing = true
        defer { finishing = false }
        resumeFromPause()
        finishedPauses = (carried?.pauses ?? []) + pauses
        Task { await IdleWorkout.plan(after: nil) }
        poll?.cancel(); poll = nil
        stopSensor()
        // The summary is read on the iPhone: its screen stays on again.
        watchHeard = nil
        ScreenAwake.apply()
        if onWatch {
            // The watch saves the workout; this one goes, and the watch ends too.
            if #available(iOS 26.0, *), let session = session as? HKWorkoutSession {
                (builder as? HKLiveWorkoutBuilder)?.discardWorkout()
                session.end()
            }
            session = nil; builder = nil
            WatchBridge.shared.endWatchGym()
            savedToHealth = true
            return true
        }
        // A staging workout never goes to Apple Health: the Live account read it
        // back from there as its own (636 check), as AppleHealthExport.writes.
        if ServerChoice.current != .live {
            if #available(iOS 26.0, *), let session = session as? HKWorkoutSession {
                (builder as? HKLiveWorkoutBuilder)?.discardWorkout()
                session.end()
            }
            session = nil; builder = nil
            savedToHealth = false
            return false
        }
        var saved = false
        if #available(iOS 26.0, *) { saved = await endSession(from: begun, to: end) }
        if !saved { saved = await saveWorkout(from: begun, to: end) }
        savedToHealth = saved
        return saved
    }

    /// The saved workout, handed over once (deleted later, after "Zpět" passed).
    func takeSaved() -> HKWorkout? {
        defer { savedWorkout = nil; savedToHealth = false }
        return savedWorkout
    }

    /// Zahodit trénink after Dokončit: the workout saved to Apple Health goes
    /// too, with the calories and heart rate saved with it.
    func delete(_ workout: HKWorkout) async {
        let linked = HKQuery.predicateForObjects(from: workout)
        for type in [HKQuantityType(.activeEnergyBurned), HKQuantityType(.heartRate)] {
            _ = try? await store.deleteObjects(of: type, predicate: linked)
        }
        try? await store.delete(workout)
    }

    /// The strength workout this app saved from `start` on (Dokončit before
    /// the app was closed), to be replaced when the workout goes on.
    private func savedWorkout(since start: Date) async -> HKWorkout? {
        guard HKHealthStore.isHealthDataAvailable() else { return nil }
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForSamples(withStart: start.addingTimeInterval(-120), end: nil),
            HKQuery.predicateForObjects(from: .default()),
            HKQuery.predicateForWorkouts(with: .traditionalStrengthTraining)
        ])
        return await withCheckedContinuation { (continuation: CheckedContinuation<HKWorkout?, Never>) in
            let query = HKSampleQuery(sampleType: .workoutType(), predicate: predicate, limit: 1,
                                      sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, _ in
                continuation.resume(returning: samples?.first as? HKWorkout)
            }
            store.execute(query)
        }
    }

    /// A workout session iOS kept running after the app was closed (killed, or
    /// updated from TestFlight) has nobody to end it: it would record for
    /// hours and land in Apple Health as one long strength workout. At launch
    /// it is ended without saving; Režim tréninku starts a new one with the
    /// next ticked set. A workout kept in the last 4 hours (Checkpoint) is no
    /// orphan: Režim tréninku picks the session up (continueWorkout).
    func endOrphanedSession() {
        guard #available(iOS 26.0, *), HKHealthStore.isHealthDataAvailable(), start == nil else { return }
        if let saved = Checkpoint.load(), Date().timeIntervalSince(saved.start) < 4 * 3600 { return }
        store.recoverActiveWorkoutSession { session, _ in
            guard let session else { return }
            session.associatedWorkoutBuilder().discardWorkout()
            session.end()
        }
    }

    /// Clears everything after the summary was shown (or the screen left early).
    func reset() {
        poll?.cancel(); poll = nil
        stopSensor()
        sensorBeats = []
        // Stopped without Dokončit: nothing goes to Apple Health.
        if #available(iOS 26.0, *), let session = session as? HKWorkoutSession, session.state == .running || session.state == .paused {
            (builder as? HKLiveWorkoutBuilder)?.discardWorkout()
            session.end()
        }
        session = nil; builder = nil; liveKcal = false
        if onWatch { closedWatchStart = watchStart }
        onWatch = false
        watchStart = nil
        endedOnWatch = false
        openFromWatch = nil
        start = nil
        segments = []
        kcalTrail = []
        paused = 0
        pausedAt = nil; pauses = []; keyBeforePause = nil
        carried = nil
        Checkpoint.clear()
        watchHeard = nil
        lastWork = nil
        idleEnd = nil
        Task { await IdleWorkout.plan(after: nil) }
        ScreenAwake.apply()
    }

    var minutes: Int { minutes(at: Date()) }

    /// The calories by `end`: an idle workout ends at its last set while the
    /// counter went on to when that was noticed.
    func kcal(at end: Date) -> Double? {
        guard let kcal else { return nil }
        if !liveKcal, clockStart != nil { return 4.0 * weightKg * elapsed(at: end) / 3600 }
        return kcalTrail.last(where: { $0.at <= end })?.kcal ?? kcal
    }

    /// The minutes until `end` (an idle workout ends at its last set). A pause
    /// still open counts no more (Dokončit while paused, review 2026-11-24 point 3).
    func minutes(at end: Date) -> Int {
        clockStart.map { max(1, Int((min(pausedAt ?? end, end).timeIntervalSince($0) / 60).rounded())) } ?? 0
    }

    // MARK: The parts (Training mode as one workout)

    /// What Training mode had in front since the start: a part of the day
    /// (GymDayPart's raw value: "warmup", "cardioStart"…) or an exercise (its
    /// name), each from when it came, with the calories then. Each lasts until the next.
    struct Segment: Equatable {
        let key: String
        let start: Date
        let kcal: Double
    }
    private(set) var segments: [Segment] = []

    /// Training mode turned to `key` (a part or an exercise).
    func focus(_ key: String) {
        // Paused: the time stays with the pause; the screen's key comes back with Resume.
        if pausedAt != nil, key != Self.pauseKey { keyBeforePause = key; return }
        guard running, segments.last?.key != key else { return }
        segments.append(Segment(key: key, start: Date(), kcal: kcal ?? 0))
    }

    /// The part or exercise in front now and since when.
    var focused: Segment? { segments.last }

    /// Since when a part has been running, also over its pauses, and how long
    /// it was paused since then. Nil when something else came after it.
    func partClock(_ key: String) -> (start: Date, paused: TimeInterval)? {
        Self.partClock(key, segments: segments, pauses: pauses)
    }

    static func partClock(_ key: String, segments: [Segment], pauses: [DateInterval]) -> (start: Date, paused: TimeInterval)? {
        let run = segments.reversed().prefix { $0.key == key || $0.key == pauseKey }
        guard let start = run.last(where: { $0.key == key })?.start else { return nil }
        return (start, pauses.filter { $0.start >= start }.reduce(0) { $0 + $1.duration })
    }

    /// A swapped exercise takes the time spent on it so far.
    func rename(_ key: String, to newKey: String) {
        segments = segments.map { $0.key == key ? Segment(key: newKey, start: $0.start, kcal: $0.kcal) : $0 }
    }

    /// Seconds of heart rate from `lo` to `hi` bpm since `since` (each reading
    /// counts until the next, at most a minute).
    func seconds(from lo: Double, to hi: Double, since: Date, at now: Date = Date()) -> Int {
        var sum = 0.0
        for (i, point) in trail.enumerated() where point.date >= since && point.bpm >= lo && point.bpm <= hi {
            let next = i + 1 < trail.count ? trail[i + 1].date : now
            sum += min(60, max(0, next.timeIntervalSince(point.date)))
        }
        return Int(sum)
    }

    /// Calories burned while `key` was in front, every time added up (as seconds(of:)).
    func kcal(of key: String) -> Double {
        var sum = 0.0
        for (i, segment) in segments.enumerated() where segment.key == key {
            let end = segments.indices.contains(i + 1) ? segments[i + 1].kcal : (kcal ?? segment.kcal)
            sum += max(0, end - segment.kcal)
        }
        return sum
    }

    /// Seconds spent on `key` so far, every time it was in front added up.
    func seconds(of key: String, at now: Date = Date()) -> Int {
        var sum = 0.0
        for (i, segment) in segments.enumerated() where segment.key == key {
            let end = segments.indices.contains(i + 1) ? segments[i + 1].start : now
            sum += max(0, end.timeIntervalSince(segment.start))
        }
        return Int(sum)
    }

    // MARK: Left running (IdleWorkout)

    /// A set ticked or a change made in Training mode, or "Keep going": the
    /// question waits another 10 min. The watch asks itself when it records.
    func worked() {
        guard running, idleEnd == nil, pausedAt == nil else { return }
        lastWork = Date()
        let plan = onWatch || !openParts.isEmpty ? nil : lastWork
        Task { await IdleWorkout.plan(after: plan) }
    }

    /// The cardio or stretching screens open on the iPhone: a 30 min cardio has
    /// no set in it, so no question while one runs, and 10 min from its end.
    @ObservationIgnored private var openParts: Set<String> = []

    func partOpen(_ name: String, _ open: Bool) {
        if open { openParts.insert(name) } else { openParts.remove(name) }
        worked()
    }

    /// "End workout" on the question: Training mode opens (when it isn't on
    /// the screen) and finishes, with the end at the last set.
    func endIdle() {
        guard running, idleEnd == nil, !onWatch else { return }
        idleEnd = lastWork ?? start
        if let start { openFromWatch = AppModel.localDate(start) }
    }

    /// Every 15 s while the workout runs: 30 min without a set and no answer ends it.
    private func checkIdle() {
        guard running, !onWatch, idleEnd == nil, pausedAt == nil, openParts.isEmpty, IdleWorkout.canAsk,
              let last = lastWork ?? start else { return }
        if Date().timeIntervalSince(last) >= IdleWorkout.endAfter {
            idleEnd = last
            // The day it began: past midnight the last set is on another one.
            openFromWatch = AppModel.localDate(start ?? last)
        }
    }

    // MARK: Without a live builder

    private func tick() {
        poll?.cancel()
        poll = Task { [weak self] in
            while !Task.isCancelled {
                await self?.update()
                try? await Task.sleep(for: .seconds(15))
            }
        }
    }

    private func update() async {
        guard let start = clockStart else { return }
        defer {
            keep()
            // The watch stopped sending (its workout ended, out of reach): the screen stays on again.
            ScreenAwake.apply()
            checkIdle()
        }
        await takeBackFromWatch()
        if !liveKcal {
            // Strength training about 5 MET, 4 above rest: active kcal = 4 × kg × hours.
            kcal = 4.0 * weightKg * elapsed() / 3600
        }
        if let kcal { kcalTrail.append((Date(), kcal)) }
        if sensor.liveBpm == nil {
            let latest = await latestHeartRate(since: Date().addingTimeInterval(-120))
            // Also with the live session when it brings no beat (AirPods without
            // a heart sensor): the newest beat Apple Health has, e.g. synced from the watch,
            // at the time it was measured, and only once.
            let quiet = trail.last.map { Date().timeIntervalSince($0.date) > 30 } ?? true
            if let latest, builder == nil || quiet, !Self.isStale(latest.date), Self.isNew(latest.date, after: trail.last?.date) { note(latest.bpm, at: latest.date) }
            // The live session's beats come from a device iOS reads (AirPods, the watch).
            // AirPods leave no name on the beats: the headphones playing now say it.
            // A gap in the beats keeps the source it had (Petr 2026-11-30: AirPods' name came and went).
            if heartRate != nil, !beatFromSensor { heartSource = latest?.source ?? heartSource ?? (builder != nil ? Self.heartHeadphones() : nil) }
        }
        // AirPods skip beats for a minute or more mid-set (fit, sweat: Apple's
        // "poor reading"); the last beat stays, dimmed (heartQuiet). Nothing for
        // 5 minutes (AirPods or the watch taken off, the strap out of range): no
        // number rather than the last one forever.
        if heartRate != nil, Self.isGone(trail.last?.date) { heartRate = nil; heartSource = nil }
    }

    /// The watch took this workout over (and this iPhone's ended, with the
    /// AirPods' heart rate) but has sent nothing for a minute: its app closed
    /// or replaced (Petr 2026-11-30). This iPhone records again from the
    /// workout's start, with the calories so far, and the AirPods measure again.
    /// A watch that answers later takes over as before (watch(_:)).
    private func takeBackFromWatch() async {
        guard #available(iOS 26.0, *), onWatch, session == nil, pausedAt == nil, let begun = start,
              let heard = watchHeard, Date().timeIntervalSince(heard) > 60 else { return }
        onWatch = false
        watchHeard = nil
        let sofar = kcal ?? 0
        liveKcal = false
        await startSession(at: begun)
        guard let builder = builder as? HKLiveWorkoutBuilder, sofar > 0,
              store.authorizationStatus(for: HKQuantityType(.activeEnergyBurned)) == .sharingAuthorized else { return }
        let energy = HKQuantitySample(type: HKQuantityType(.activeEnergyBurned), quantity: HKQuantity(unit: .kilocalorie(), doubleValue: sofar),
                                      start: begun, end: max(begun.addingTimeInterval(1), Date()))
        await add([energy], to: builder)
    }

    /// A beat newer than the last one noted (no time: an older watch app, taken as new).
    nonisolated static func isNew(_ at: Date?, after last: Date?) -> Bool {
        guard let at, let last else { return true }
        return at > last
    }

    /// No beat for 30 s: the heart rate shown is the last one, dimmed (AirPods
    /// send one about every 5 s while they read well).
    var heartQuiet: Bool {
        guard heartRate != nil, let last = trail.last?.date else { return false }
        return Date().timeIntervalSince(last) > 30
    }

    /// Nothing measured for 5 minutes: no heart rate, and no source, rather than the last one.
    nonisolated static func isGone(_ last: Date?, now: Date = Date()) -> Bool {
        guard let last else { return false }
        return now.timeIntervalSince(last) > 300
    }

    /// A beat measured more than a minute ago is not taken as a live one.
    nonisolated static func isStale(_ last: Date?, now: Date = Date()) -> Bool {
        guard let last else { return false }
        return now.timeIntervalSince(last) > 60
    }

    private func sensorBeat(_ bpm: Double) {
        guard start != nil else { return }
        note(bpm, fromSensor: true)
        heartSource = sensor.savedName
        if let last = sensorBeats.last?.0, Date().timeIntervalSince(last) < 5 { return }
        sensorBeats.append((Date(), bpm))
    }

    /// Snímač tepu: the user picks the paired sensor (true) or Apple Health's
    /// source (false, AirPods or the watch). Off, the sensor's last beat and name
    /// go; the next AirPods or watch beat shows with its own source.
    func useSensor(_ on: Bool) {
        sensor.setEnabled(on)
        if !on { dropSensorBeat() }
    }

    func pairSensor(_ device: HeartRateSensor.Found) {
        sensor.pair(device)
        dropSensorBeat()
    }

    func forgetSensor() {
        sensor.forget()
        dropSensorBeat()
    }

    private func dropSensorBeat() {
        guard beatFromSensor else { return }
        heartSource = nil; heartRate = nil; beatFromSensor = false
    }

    #if DEBUG
    /// Unit tests: a running workout without Apple Health, whose permission sheet would stop them.
    func beginForTests() {
        start = Date()
        sensor.onBeat = { [weak self] bpm in self?.sensorBeat(bpm) }
    }
    #endif

    private func stopSensor() {
        sensor.onBeat = nil
        sensor.disconnect()
    }

    /// The sensor's beats as Apple Health samples (write access granted).
    private func beatSamples() -> [HKQuantitySample] {
        guard store.authorizationStatus(for: HKQuantityType(.heartRate)) == .sharingAuthorized else { return [] }
        let unit = HKUnit.count().unitDivided(by: .minute())
        return sensorBeats.map { date, bpm in
            HKQuantitySample(type: HKQuantityType(.heartRate), quantity: HKQuantity(unit: unit, doubleValue: bpm), start: date, end: date)
        }
    }

    private func add(_ samples: [HKSample], to builder: HKWorkoutBuilder) async {
        guard !samples.isEmpty else { return }
        _ = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
            builder.add(samples) { ok, _ in continuation.resume(returning: ok) }
        }
    }

    private func note(_ bpm: Double, at date: Date = Date(), fromSensor: Bool = false) {
        // Another source took over: the old one's name goes with its beat.
        if fromSensor != beatFromSensor { heartSource = nil; beatFromSensor = fromSensor }
        heartRate = bpm
        trail.append((date, bpm))
        hrSum += bpm; hrCount += 1
        avgHeartRate = hrSum / Double(hrCount)
        maxHeartRate = max(maxHeartRate ?? 0, bpm)
    }

    /// The connected headphones that measure heart rate (AirPods Pro, Powerbeats
    /// Pro), by model rather than the owner's name for them.
    static func heartHeadphones() -> String? {
        let bluetooth: Set<AVAudioSession.Port> = [.bluetoothA2DP, .bluetoothHFP, .bluetoothLE]
        let names = AVAudioSession.sharedInstance().currentRoute.outputs.filter { bluetooth.contains($0.portType) }.map(\.portName)
        return ["AirPods Pro", "Powerbeats Pro"].first { model in names.contains { $0.localizedCaseInsensitiveContains(model) } }
    }

    /// The newest beat in Apple Health and what measured it (the device's name,
    /// else the app that wrote it).
    private func latestHeartRate(since: Date) async -> (bpm: Double, source: String?, date: Date)? {
        await withCheckedContinuation { (continuation: CheckedContinuation<(bpm: Double, source: String?, date: Date)?, Never>) in
            let predicate = HKQuery.predicateForSamples(withStart: since, end: nil)
            let query = HKSampleQuery(sampleType: HKQuantityType(.heartRate), predicate: predicate, limit: 1,
                                      sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, _ in
                guard let sample = samples?.first as? HKQuantitySample else { continuation.resume(returning: nil); return }
                let bpm = sample.quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
                // The live session writes the beats as this app: then only the device says what measured.
                let app = sample.sourceRevision.source.bundleIdentifier == Bundle.main.bundleIdentifier ? nil : sample.sourceRevision.source.name
                let name = [sample.device?.name, app].compactMap { $0 }.first { !$0.isEmpty }
                continuation.resume(returning: (bpm, name, sample.endDate))
            }
            store.execute(query)
        }
    }

    /// Before iOS 26 (or when the live session could not start): the workout
    /// afterwards, with the estimated calories.
    private func saveWorkout(from begun: Date, to end: Date) async -> Bool {
        guard HKHealthStore.isHealthDataAvailable(), store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else { return false }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
        let began: Bool = await withCheckedContinuation { continuation in
            builder.beginCollection(withStart: begun) { ok, _ in continuation.resume(returning: ok) }
        }
        guard began else { return false }
        if let kcal = kcal(at: end), kcal > 0, store.authorizationStatus(for: HKQuantityType(.activeEnergyBurned)) == .sharingAuthorized {
            let sample = HKQuantitySample(type: HKQuantityType(.activeEnergyBurned), quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: begun, end: end)
            await add([sample], to: builder)
        }
        await add(beatSamples(), to: builder)
        // The estimate already covers the time before a pause.
        await addCarried(to: builder, kcal: false)
        if !pauses.isEmpty {
            let events = pauses.flatMap { [HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: $0.start, duration: 0), metadata: nil),
                                           HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: $0.end, duration: 0), metadata: nil)] }
            _ = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
                builder.addWorkoutEvents(events) { ok, _ in continuation.resume(returning: ok) }
            }
        }
        builder.addMetadata([HKMetadataKeyWorkoutBrandName: "Aurin"]) { _, _ in }
        let ended: Bool = await withCheckedContinuation { continuation in
            builder.endCollection(withEnd: end) { ok, _ in continuation.resume(returning: ok) }
        }
        guard ended else { return false }
        let workout: HKWorkout? = await withCheckedContinuation { continuation in
            builder.finishWorkout { workout, _ in continuation.resume(returning: workout) }
        }
        savedWorkout = workout
        return workout != nil
    }

    // MARK: iOS 26: a HealthKit workout on the iPhone

    @available(iOS 26.0, *)
    private func startSession(at date: Date) async {
        guard ServerChoice.current == .live else { return }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        guard let session = try? HKWorkoutSession(healthStore: store, configuration: configuration) else { return }
        let builder = session.associatedWorkoutBuilder()
        builder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: configuration)
        builder.delegate = self
        session.startActivity(with: date)
        let started: Bool = await withCheckedContinuation { continuation in
            builder.beginCollection(withStart: date) { ok, _ in continuation.resume(returning: ok) }
        }
        guard started else { session.end(); return }
        self.session = session
        self.builder = builder
        await addCarried(to: builder, kcal: true)
    }

    /// The session left running when the app was closed, with its builder,
    /// its start and the calories so far.
    @available(iOS 26.0, *)
    private func recoverSession(weightKg: Double?) async -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else { return false }
        let recovered: HKWorkoutSession? = await withCheckedContinuation { continuation in
            store.recoverActiveWorkoutSession { session, _ in continuation.resume(returning: session) }
        }
        guard let recovered, recovered.state == .running || recovered.state == .paused else { return false }
        let builder = recovered.associatedWorkoutBuilder()
        builder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: recovered.workoutConfiguration)
        builder.delegate = self
        if recovered.state == .paused { recovered.resume() }
        if let weightKg, weightKg > 30 { self.weightKg = weightKg }
        start = builder.startDate ?? recovered.startDate ?? Date()
        savedToHealth = false
        savedWorkout = nil
        heartRate = nil; heartSource = nil; avgHeartRate = nil; maxHeartRate = nil; hrSum = 0; hrCount = 0
        sensorBeats = []
        trail = []
        paused = 0
        let energy = builder.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
        if let energy, energy > 0 { kcal = energy; liveKcal = true } else { kcal = nil }
        session = recovered
        self.builder = builder
        sensor.onBeat = { [weak self] bpm in self?.sensorBeat(bpm) }
        sensor.connectSaved()
        tick()
        return true
    }

    /// The samples and the pause of the workout before Pokračovat v tréninku.
    private func addCarried(to builder: HKWorkoutBuilder, kcal: Bool) async {
        guard let carried else { return }
        let energy = HKQuantityType(.activeEnergyBurned)
        await add(carried.samples.filter { kcal || $0.quantityType != energy }, to: builder)
        let events = carried.pauses.filter { $0.duration > 0 }.flatMap {
            [HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: $0.start, duration: 0), metadata: nil),
             HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: $0.end, duration: 0), metadata: nil)]
        }
        guard !events.isEmpty else { return }
        _ = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
            builder.addWorkoutEvents(events) { ok, _ in continuation.resume(returning: ok) }
        }
    }

    /// A saved workout's pauses, from its pause and resume events.
    static func pauses(of workout: HKWorkout) -> [DateInterval] {
        var out: [DateInterval] = [], since: Date?
        for event in (workout.workoutEvents ?? []).sorted(by: { $0.dateInterval.start < $1.dateInterval.start }) {
            if event.type == .pause, since == nil { since = event.dateInterval.start }
            if event.type == .resume, let start = since {
                if event.dateInterval.start > start { out.append(DateInterval(start: start, end: event.dateInterval.start)) }
                since = nil
            }
        }
        return out
    }

    /// New samples like the calories and heart rate saved with a workout.
    private func copies(of workout: HKWorkout) async -> [HKQuantitySample] {
        var out: [HKQuantitySample] = []
        for type in [HKQuantityType(.activeEnergyBurned), HKQuantityType(.heartRate)] {
            let found: [HKQuantitySample] = await withCheckedContinuation { continuation in
                let query = HKSampleQuery(sampleType: type, predicate: HKQuery.predicateForObjects(from: workout), limit: HKObjectQueryNoLimit,
                                          sortDescriptors: nil) { _, samples, _ in
                    continuation.resume(returning: (samples as? [HKQuantitySample]) ?? [])
                }
                store.execute(query)
            }
            out += found.map { HKQuantitySample(type: $0.quantityType, quantity: $0.quantity, start: $0.startDate, end: $0.endDate) }
        }
        return out
    }

    @available(iOS 26.0, *)
    private func endSession(from begun: Date, to end: Date) async -> Bool {
        guard let session = session as? HKWorkoutSession, let builder = builder as? HKLiveWorkoutBuilder else { return false }
        await add(beatSamples(), to: builder)
        session.end()
        let ended: Bool = await withCheckedContinuation { continuation in
            builder.endCollection(withEnd: end) { ok, _ in continuation.resume(returning: ok) }
        }
        guard ended else { builder.discardWorkout(); return false }
        builder.addMetadata([HKMetadataKeyWorkoutBrandName: "Aurin"]) { _, _ in }
        let workout: HKWorkout? = await withCheckedContinuation { continuation in
            builder.finishWorkout { workout, _ in continuation.resume(returning: workout) }
        }
        self.session = nil
        self.builder = nil
        savedWorkout = workout
        return workout != nil
    }

    func collected(energy: Double?, bpm: Double?) {
        if let energy, energy > 0 { kcal = energy; liveKcal = true }
        // A sensor that connected but sends nothing doesn't hide the others.
        if let bpm, bpm > 0, sensor.liveBpm == nil { note(bpm) }
    }
}

@available(iOS 26.0, *)
extension LiveWorkout: HKLiveWorkoutBuilderDelegate {
    nonisolated func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        let energy = workoutBuilder.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
        let bpm = collectedTypes.contains(HKQuantityType(.heartRate))
            ? workoutBuilder.statistics(for: HKQuantityType(.heartRate))?.mostRecentQuantity()?.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
            : nil
        Task { @MainActor in self.collected(energy: energy, bpm: bpm) }
    }

    nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}

