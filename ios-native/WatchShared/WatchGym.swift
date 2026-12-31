import Foundation

/// The day's gym plan as the watch gets it (App/WatchGymBridge.swift): each
/// exercise with its sets, the weight and reps to start from and the rest after
/// each set. The watch asks for it when the training page opens and sends each
/// set back when it is done; the iPhone writes it into the day's sheet. Out of
/// the iPhone's reach the watch loads and saves the sheet on the server itself
/// (AurinWatch/GymStore.swift, WatchShared/GymSheet.swift).
struct WatchGym: Codable, Equatable, Sendable {
    var date: String
    var title: String?
    var minutes: Int?
    /// The rest before the next exercise (Nastavení → Posilovna → Pauzy);
    /// GymRestSettingsView.byExercise (−1) for each exercise's own, `restBefore`.
    var restExercises: Int
    var exercises: [Exercise]
    /// The day's sheet itself (GymDay.values), so the watch can go on without
    /// the iPhone; nil from an older iPhone.
    var sheet: [[JSONValue]]? = nil
    /// The parts already done on the iPhone today (GymDayPart raw values: the
    /// warm-up ticked off, the cardio stopped); nil from an older iPhone.
    var partsDone: [String]? = nil
    /// The heart rate zones' lower bounds (zone 1 first), for the cardio; nil from an older iPhone or before they load.
    var zoneLows: [Double]? = nil
    /// The first workout ever (the iPhone's history is empty): the summary has no score.
    var first: Bool? = nil

    struct Exercise: Codable, Equatable, Sendable {
        /// As in the sheet; changes name it.
        var name: String
        /// As the app shows it (the English name in English).
        var shown: String?
        var lifts: [Lift]
        /// The letter of its superset ("A"), nil when it is in none: a
        /// superset goes round by round, one exercise after the other.
        var superset: String? = nil
        /// Moje poznámka: the athlete's own note on the exercise ("seat 4, narrow grip").
        var note: String? = nil
        /// The best set before today by the estimated one-rep max: a set past it is a record.
        var record: Last? = nil
        /// The plan's rest for its work sets ("[Pauza 150 s]"), the rest before
        /// it when Mezi cviky is Podle cviku; nil from an older iPhone.
        var rest: Int? = nil
        /// In pounds while the app is in kilos: a machine in lb (LiftUnits on the iPhone).
        var pounds: Bool? = nil
        /// The bar its plates go on, in the chosen unit (20 kg, 45 lb; 0 a
        /// plate-loaded machine), for the rest's "20 + 2,5 / side"; nil when none go on.
        var bar: Double? = nil
        /// That bar is a straight one, drawn with its plates while the weight is set.
        var straightBar: Bool? = nil
        /// Which cable the last session was on, asked once (GymCable).
        var cableAsk: CableAsk? = nil
        var title: String { shown ?? name }
    }

    /// The rest before exercise `index`: the length chosen, else the plan's
    /// for that exercise, 120 s without one (GymRestSettingsView.before on the iPhone).
    func restBefore(_ index: Int) -> Int {
        guard restExercises < 0 else { return restExercises }
        return exercises.indices.contains(index) ? exercises[index].rest ?? 120 : 120
    }

    /// One row of the sheet: a set, or one side of a set done by sides.
    struct Lift: Codable, Equatable, Sendable {
        var row: Int
        var number: String
        var warmup: Bool
        var drop: Bool
        /// "L" or "P" of a one-sided exercise.
        var side: String?
        var kg: Double?
        var reps: Int?
        var plannedReps: String?
        var done: Bool
        /// The rest after it, from the plan or the setting.
        var rest: Int
        /// The letter it is planned or rated at (GymIntensity on the iPhone).
        var intensity: String? = nil
        /// The same set last time (Training mode's "Minule 97,5 × 6").
        var last: Last? = nil
        /// The sheet's plan for it: a set whose plan differs from the one
        /// before (typed in ahead on the iPhone) keeps its own weight.
        var plannedKg: Double? = nil
        /// Ticked here on the watch, and still without the iPhone's answer (keepDone).
        var doneHere: Date? = nil
        var waiting: Bool? = nil
        /// Not a warm-up nor a drop set.
        var work: Bool { !warmup && !drop }
        /// Which set the crown's weight and reps are for: the row alone is not
        /// enough, a set removed or a drop set added moves the rows after it
        /// (GymSet.fieldKey on the iPhone).
        func fieldKey(in exercise: String) -> String { "\(exercise)|\(row)|\(number)|\(side ?? "")|\(drop)" }
    }

    /// A set from the history: its weight (nil with body weight) and reps.
    struct Last: Codable, Equatable, Sendable {
        var kg: Double?
        var reps: Int

        /// The estimated one-rep max, as on the iPhone (GymSessionMath.e1rm).
        var e1rm: Double {
            guard let kg, kg > 0, reps > 0, reps <= 12 else { return 0 }
            return reps == 1 ? kg : kg * (1 + Double(reps) / 30)
        }
    }

    /// A set done on the watch.
    struct Done: Codable, Equatable, Sendable {
        var date: String
        var row: Int
        var kg: Double
        var reps: Int
    }

    /// How a set done on the watch went, tapped during the rest: its reps in
    /// reserve (GymRIR) and the letter they are kept under.
    struct Rated: Codable, Equatable, Sendable {
        var date: String
        var row: Int
        var letter: String
        /// 0 to 4 (4 or more); nil from an older watch app.
        var rir: Int? = nil
    }

    /// The rest between sets, the same on both devices: started by Set done
    /// on either, moved by −15 s / +15 s, ended by Skip (end nil). Sent only
    /// while in reach: an old rest is no use later.
    struct Rest: Codable, Equatable, Sendable {
        var date: String
        var end: Date?
        var total: Int
        /// The exercise the rest leads to, by its sheet name.
        var exercise: String?

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> Rest? { try? JSONDecoder().decode(Rest.self, from: data) }

        /// The same rest within a second (an echo of one just received).
        func same(_ other: Rest?) -> Bool {
            guard let other, other.date == date else { return false }
            switch (end, other.end) {
            case (nil, nil): return true
            case let (a?, b?): return abs(a.timeIntervalSince(b)) < 1
            default: return false
            }
        }
    }

    /// The weight and reps of the set at hand while they are being set, before
    /// Set done: the other device shows the same at once. Sent only while in
    /// reach (an old draft is no use later).
    struct Draft: Codable, Equatable, Sendable {
        var date: String
        var row: Int
        /// In kg.
        var kg: Double
        var reps: Int

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> Draft? { try? JSONDecoder().decode(Draft.self, from: data) }

        /// The same set at the same numbers (an echo of one just received).
        func same(_ other: Draft?) -> Bool {
            guard let other else { return false }
            return other.date == date && other.row == row && abs(other.kg - kg) < 0.05 && other.reps == reps
        }
    }

    /// The sheet the watch worked on alone and saved to the server itself,
    /// handed to the iPhone once it is in reach again: the iPhone takes it as
    /// the day's and the watch goes on through the iPhone.
    struct Sheet: Codable, Equatable, Sendable {
        var date: String
        var values: [[JSONValue]]
        /// The sets undone on the watch while it was alone (GymDay.rowKeys): the
        /// iPhone, which still has them done, opens them too.
        var undone: [String]? = nil

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> Sheet? { try? JSONDecoder().decode(Sheet.self, from: data) }
    }

    /// A part done on the watch (the warm-up, stretching or cardio), so Training
    /// mode on the iPhone shows it done: the moves ticked off (their ids as the
    /// iPhone keeps them, StretchingCard) and the cardio's length and end.
    struct PartDone: Codable, Equatable, Sendable {
        var date: String
        var part: String
        var ticks: [String]
        var seconds: Int? = nil
        var end: Date? = nil
        /// The cardio's item id ("cardio-start", "cardio-end").
        var cardio: String? = nil

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> PartDone? { try? JSONDecoder().decode(PartDone.self, from: data) }
    }

    /// A change of the plan from the watch (the menu under ≡); the iPhone
    /// writes it into the sheet and answers with the new plan.
    struct Change: Codable, Equatable, Sendable {
        enum Kind: String, Codable, Sendable { case addSet, removeSet, removeExercise, swap, addExercise, move, parts, cable, undoSet }
        var date: String
        var kind: Kind
        /// The exercise's place in `exercises`.
        var exercise: Int
        /// The new exercise of swap and addExercise.
        var option: Option?
        /// move: the place it goes to, as List.onMove reports it.
        var to: Int?
        /// parts: the day's parts as changed on the watch (on or off, the order).
        var parts: GymDayParts? = nil
        /// cable: the answer to "Which cable was that on?" for the exercise's last session.
        var cable: CableAnswer? = nil
        /// undoSet: the row of the set ticked by mistake.
        var row: Int? = nil
    }

    /// Asked at a cable exercise whose last session has no ratio while today's
    /// is known (CableLastTimeCard on the iPhone).
    struct CableAsk: Codable, Equatable, Sendable {
        /// The day of that session and its heaviest set.
        var date: String
        var kg: Double
        /// The ratio today's plan took that session for.
        var assumed: Double
    }

    struct CableAnswer: Codable, Equatable, Sendable {
        var date: String
        /// 1 full weight, 2 half.
        var ratio: Double
        var assumed: Double
        var step: Double
    }

    /// An exercise offered for a swap or to add, with what it would start from.
    struct Option: Codable, Equatable, Sendable, Identifiable {
        var name: String
        var shown: String
        var kg: Double?
        var sets: Int?
        var reps: String?
        /// As GymAlternative on the iPhone: the new exercise's own note, whether it is
        /// an isolation exercise and warmed up; nil from an older iPhone or server.
        var note: String? = nil
        var isolation: Bool? = nil
        var warmup: Bool? = nil
        /// Offered as a swap (gym/alternatives), so the reps and the note are its own.
        var swap: Bool? = nil
        var id: String { name }
    }

    /// What the watch asks to choose from: similar to `exercise`, or matching `query`.
    struct OptionsRequest: Codable, Equatable, Sendable {
        var date: String
        var exercise: String?
        var query: String?
    }

    /// No gym planned today (mockup "jen hodinky" 6): the watch asks the
    /// iPhone to put one in the day; the answer is the new plan.
    struct Start: Codable, Equatable, Sendable {
        enum Kind: String, Codable, Sendable {
            /// The last workout's exercises with the next loads (Zopakovat minulou).
            case repeatLast
            /// Put together for the rested muscles (Sestavit z odpočatých).
            case rested
            /// Nothing yet: the exercises are added one by one (Prázdný trénink).
            case empty
        }
        var date: String
        var kind: Kind

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> Start? { try? JSONDecoder().decode(Start.self, from: data) }
    }

    /// Watch → iPhone: Start, answered with the plan (replyKey).
    static let startKey = "gymStart"
    /// Watch → iPhone: the day (its date) whose workout was discarded on the watch.
    static let discardKey = "gymDiscard"
    static let requestKey = "gymRequest"
    static let replyKey = "gym"
    static let doneKey = "gymDone"
    static let ratedKey = "gymRated"
    static let changeKey = "gymChange"
    /// Watch → iPhone at the start and every few seconds of the gym: the heart
    /// rate and calories (Live) for Training mode, which then leaves Apple
    /// Health to the watch. Started on the watch, it opens Training mode there.
    static let liveKey = "gymLive"
    /// iPhone → watch: Training mode finished, the watch ends and saves the workout.
    static let endKey = "gymEnd"
    /// Training mode started on the iPhone: a watch app that is running opens the gym
    /// (besides HKHealthStore.startWatchApp, which fails quietly with the watch locked or asleep).
    static let openKey = "gymOpen"
    /// WatchGym.Draft, both ways.
    static let draftKey = "gymDraft"
    /// Watch → iPhone: the gym finished on the watch, Training mode ends too.
    static let watchEndKey = "gymWatchEnd"
    /// Both ways: the rest between sets (Rest).
    static let restKey = "gymRest"
    /// Watch → iPhone: the sheet the watch saved alone (Sheet), with a reply once taken.
    static let sheetKey = "gymSheet"
    /// Watch → iPhone: a part done on the watch (PartDone), queued when out of reach.
    static let partDoneKey = "gymPartDone"

    struct Live: Codable, Equatable, Sendable {
        var start: Date
        var heartRate: Double?
        var calories: Double
        /// When the watch measured that heart rate. The watch keeps the last
        /// one when it stops measuring (taken off), so the iPhone needs its
        /// time to tell a live beat from an old one. Nil from an older watch app.
        var heartAt: Date? = nil

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> Live? { try? JSONDecoder().decode(Live.self, from: data) }
    }
    static let optionsKey = "gymOptions"

    func encoded() -> Data? { try? JSONEncoder().encode(self) }
    static func decode(_ data: Data) -> WatchGym? { try? JSONDecoder().decode(WatchGym.self, from: data) }
}

extension WatchGym.Done {
    func encoded() -> Data? { try? JSONEncoder().encode(self) }
    static func decode(_ data: Data) -> WatchGym.Done? { try? JSONDecoder().decode(WatchGym.Done.self, from: data) }
}

extension WatchGym.Rated {
    func encoded() -> Data? { try? JSONEncoder().encode(self) }
    static func decode(_ data: Data) -> WatchGym.Rated? { try? JSONDecoder().decode(WatchGym.Rated.self, from: data) }
}

extension WatchGym.Change {
    func encoded() -> Data? { try? JSONEncoder().encode(self) }
    static func decode(_ data: Data) -> WatchGym.Change? { try? JSONDecoder().decode(WatchGym.Change.self, from: data) }
}

extension WatchGym.OptionsRequest {
    func encoded() -> Data? { try? JSONEncoder().encode(self) }
    static func decode(_ data: Data) -> WatchGym.OptionsRequest? { try? JSONDecoder().decode(WatchGym.OptionsRequest.self, from: data) }
}
