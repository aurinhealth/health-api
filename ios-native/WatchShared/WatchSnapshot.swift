import Foundation

/// What the Apple Watch app (AurinWatch) shows: the iPhone builds it from Today
/// and Health (App/WatchBridge.swift) and sends it over WatchConnectivity; the
/// watch keeps the last one and only draws it (it has no session of its own).
struct WatchSnapshot: Codable, Equatable, Sendable {
    static let contextKey = "snapshot"

    var date: String
    var updated: Date
    /// "cs" or "en", the iPhone app's language (L10n): the watch speaks the same.
    var language: String
    var readiness: Int?
    /// green, yellow or red.
    var zone: String?
    /// A new athlete's days of baseline so far (1–14) while readiness has no
    /// number yet (TodaySnapshot.Readiness.learningDays).
    var learningDays: Int? = nil
    /// The line under the readiness number, a key of src/day-verdict.js
    /// NUMBERS_LINE_KEYS ("hard", "steady", "easy", "signs", "usual", "paused"),
    /// and what is off on a yellow or red day (NUMBERS_OFF_KEYS); nil from an older iPhone.
    var numbersLine: String? = nil
    var numbersOff: [String]? = nil
    /// Yesterday's readiness, shown while last night is awaited.
    var yesterday: Int? = nil
    /// When the last days' sessions are recovered from (TodaySnapshot.recoveryTime
    /// readyAt): the watch counts the hours left itself. Nil from an older iPhone.
    var ready: Date? = nil
    /// The running training plan or the saved race (Training on the iPhone).
    var plan: Plan? = nil
    /// Today's summary from the server (src/app-today.js), in the app's language.
    var headline: String?
    var summary: String?
    var sleep: Sleep?
    var restingHR: Metric?
    var hrv: Metric?
    var strain: Strain
    var steps: Double?
    /// This week's sessions, done and planned (Training on the iPhone), for the
    /// watch's Training page and its row of days.
    var week: [Session]? = nil
    /// Today's food and drink (Food on the iPhone), for the watch's Food page.
    var food: Food? = nil

    /// The plan's picture card on the iPhone (PlanCardData), its words in the app's language.
    struct Plan: Codable, Equatable, Sendable {
        var name: String
        /// "week 9 of 12, Build".
        var line: String
        /// The race's day, yyyy-MM-dd; the watch counts the days left.
        var raceDate: String? = nil
        /// Every week as "done", "now" or "next".
        var weeks: [String] = []
        /// PlanPicture's raw value.
        var picture: String
    }

    struct Food: Codable, Equatable, Sendable {
        var kcal: Double?
        /// The day's energy goal, training included.
        var target: Double?
        var carbs: Macro
        var protein: Macro
        var fat: Macro
        /// Drunk today and the day's goal, ml.
        var water: Double?
        var waterTarget: Double?
        /// What today's workouts add to the goal, already in `target`: the
        /// done ones, then the planned ones (FoodSnapshot.targetParts).
        var work: [Work]? = nil

        struct Work: Codable, Equatable, Sendable {
            /// ride, run, swim, strength or walk; nil for more of them together.
            var sport: String?
            var kcal: Double
            var planned: Bool
        }
    }

    struct Macro: Codable, Equatable, Sendable {
        var eaten: Double?
        var target: Double?
        /// Keto and less carbs on the iPhone: the target is a limit not to pass.
        var limit: Bool? = nil
    }

    /// The alarm from Settings → Sleep on the iPhone, for the watch's alarm.
    var alarm: Alarm? = nil
    /// Settings → Units on the iPhone: pounds and fluid ounces on the watch too.
    var imperial: Bool? = nil
    /// Food → Drinks on the iPhone: the favourite drinks in their usual
    /// glasses, for the watch's list under the drop.
    var drinks: [Drink]? = nil
    /// The drink figure that celebrates the water goal (DrinkFigureKind on the iPhone), and whether it moves.
    var figure: String? = nil
    var figureMoves: Bool? = nil
    /// The iPhone has celebrated today's water goal.
    var celebrated: Bool? = nil

    struct Drink: Codable, Equatable, Sendable, Identifiable {
        var kind: String
        var ml: Int
        /// In the app's language.
        var name: String
        var symbol: String
        /// How much of it counts as water (coffee 0.9).
        var factor: Double
        /// Resources/Drinks/drink-<picture>.webp; nil from an older iPhone.
        var picture: String? = nil
        var id: String { kind + "." + String(ml) }
    }

    struct Alarm: Codable, Equatable, Sendable {
        /// "07:00" on work days and at the weekend; nil without an alarm.
        var work: String?
        var weekend: String?
        /// The days each rings (AlarmDays bits); nil = Monday to Friday and the weekend.
        var workDays: Int?
        var weekendDays: Int?
        /// Tonight: its evening, the wake time for the next morning (maybe
        /// set for that morning only), the bedtime and the minutes in bed.
        var evening: String?
        var wake: String?
        var wakeOnce: Bool?
        var bedtime: String?
        var inBed: Int?
        /// The sleep tonight plans, minutes.
        var sleep: Int?
        /// Alarms for other days (Wake up → Add alarm), before the weekend and work day ones.
        var others: [Other]? = nil

        struct Other: Codable, Equatable, Sendable {
            var time: String
            var days: Int
        }
    }

    /// The watch moves a wake time: for the next morning only ("once"), or
    /// every work day ("work") or weekend day ("weekend").
    struct AlarmChange: Codable, Equatable, Sendable {
        static let key = "alarmChange"
        var wake: String
        var scope: String
        var evening: String?

        func encoded() -> Data? { try? JSONEncoder().encode(self) }
        static func decode(_ data: Data) -> AlarmChange? { try? JSONDecoder().decode(AlarmChange.self, from: data) }
    }

    /// The watch rings instead of the iPhone (true) or not.
    static let alarmOnWatchKey = "alarmOnWatch"
    /// The watch's alarm was stopped (true) or snoozed until a time (Date):
    /// the iPhone moves its backup alarm (WatchAlarmBridge).
    static let alarmStoppedKey = "alarmStopped"
    static let alarmSnoozedKey = "alarmSnoozed"

    /// The watch asks the iPhone to add a drink of water: its ml.
    static let waterKey = "addWater"
    /// The drink sent with waterKey; water when missing.
    static let drinkKindKey = "addWaterKind"
    /// When it was drunk (seconds since 1970): a glass that reaches the iPhone
    /// later still counts for its own day; now when missing.
    static let drinkAtKey = "addWaterAt"
    /// The drink's own id, its requestId on the server; nil from an older watch app.
    static let drinkIdKey = "addWaterId"

    struct Session: Codable, Hashable, Sendable {
        var date: String
        var time: String?
        var title: String
        /// ride, run, strength, swim, walk or other.
        var sport: String
        var minutes: Int?
        var done: Bool
        /// The calendar event, for the steps of a ride or run (WatchPlan).
        var eventId: String? = nil
        /// A brick (Week plan → Back to back): the eventId of the leg it
        /// follows right after, and of the leg that follows it.
        var after: String? = nil
        var next: String? = nil
        /// A training plan's race leg (duathlon, aquabike, an open-water race…):
        /// its legs, joined like a brick, show as one race card.
        var race: Bool? = nil

        /// The title without the length the server's plan already ends it with
        /// ("Endurance with cadence drills, 60 min"), which the screens show apart.
        var name: String {
            guard let minutes else { return title }
            for suffix in [" · \(minutes) min", ", \(minutes) min", " – \(minutes) min", " (\(minutes) min)"] where title.hasSuffix(suffix) {
                return String(title.dropLast(suffix.count))
            }
            return title
        }
    }

    struct Day: Codable, Equatable, Sendable {
        /// yyyy-MM-dd.
        let date: String
        let value: Double
    }

    struct Sleep: Codable, Equatable, Sendable {
        var minutes: Double?
        /// The night's need in minutes.
        var need: Double?
        /// Clock times "23:05", "6:30".
        var start: String?
        var end: String?
        var deep: Double?
        var rem: Double?
        var light: Double?
        /// The last nights' sleep in minutes, oldest first.
        var nights: [Day]
        /// The night's stages in order (GET /app/api/night); nil until the iPhone has them.
        var timeline: [Stage]? = nil

        struct Stage: Codable, Equatable, Sendable {
            /// "DEEP", "LIGHT", "REM" or "AWAKE".
            var type: String
            /// Minutes after falling asleep.
            var from: Double
            var to: Double
        }
    }

    /// Resting HR or HRV: today's value, the athlete's normal and the history.
    struct Metric: Codable, Equatable, Sendable {
        var value: Double?
        var low: Double?
        var high: Double?
        /// Up to 90 days, oldest first.
        var series: [Day]

        /// A value against the athlete's usual range, one rule for the watch
        /// app and its complications: beyond it the better way counts as
        /// usual, only the worse way is off. Nil without a range.
        static func worse(_ value: Double, low: Double?, high: Double?, higherIsBetter: Bool) -> Bool? {
            guard let low, let high, high > low else { return nil }
            return higherIsBetter ? value < low : value > high
        }
    }

    struct Strain: Codable, Equatable, Sendable {
        var score: Double?
        var low: Double?
        var high: Double?
        var training: Double?
        var movement: Double?
        /// What the next planned workout adds.
        var planned: Double?
        var nextTitle: String?
        var nextTime: String?
        /// A hard session on a yellow morning: how to do it (src/app-today.js steadyOf).
        var nextNote: String? = nil

        /// Today's strain against its target, one rule for the watch app and
        /// its complications: under it before 18:00 is neutral (the morning is
        /// always under it), within it is on target, over it or still under it
        /// from 18:00 is off. Nil without a target.
        enum Standing: Equatable { case neutral, onTarget, off }

        static func standing(_ score: Double, low: Double?, high: Double?, at now: Date, calendar: Calendar = .current) -> Standing? {
            guard let low, let high else { return nil }
            if score > high { return .off }
            if score >= low { return .onTarget }
            return calendar.component(.hour, from: now) >= 18 ? .off : .neutral
        }
    }

    /// Today without last night yet (no sleep, no readiness, not a new
    /// athlete's first days) for an athlete whose nights bring HRV or resting
    /// HR: the ones it has are not this morning's, so they show "–" (Today
    /// audit 20). Without any such history there is no night to wait for.
    var awaitingNight: Bool {
        guard readiness == nil, learningDays == nil, (sleep?.minutes ?? 0) <= 0 else { return false }
        return !(hrv?.series.isEmpty ?? true) || !(restingHR?.series.isEmpty ?? true)
    }

    /// The hours until hard training, as the iPhone's card says them
    /// (RecoveryTime.short): rounded up, 0 on a yellow or red morning with no
    /// hours left (a greener one has to come first), nil when nothing is left
    /// to say or readiness has no number.
    func recoveryHours(now: Date) -> Int? {
        guard readiness != nil, let ready else { return nil }
        let left = Int((ready.timeIntervalSince(now) / 3600).rounded(.up))
        return left > 0 ? left : waitsForGreener ? 0 : nil
    }

    var waitsForGreener: Bool { zone == "yellow" || zone == "red" }

    func encoded() -> Data? {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .secondsSince1970
        return try? encoder.encode(self)
    }

    static func decode(_ data: Data) -> WatchSnapshot? {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .secondsSince1970
        return try? decoder.decode(WatchSnapshot.self, from: data)
    }
}

extension WatchSnapshot {
    /// The iPhone's line under the readiness number (ReadinessText.numbersLine,
    /// D-DNES-2): what the numbers say, never what to do (2026-11-20), in
    /// English or Czech. One copy for the watch; WatchSnapshotTests checks it
    /// against the iPhone's.
    static func numbersText(_ key: String?, off: [String], english: Bool) -> String? {
        let tr = { (czech: String, en: String) in english ? en : czech }
        // Green with a part off names it too, as on the iPhone (review 2026-11-25).
        if key == "hard" || key == "steady" || key == "easy" {
            let parts = off.compactMap { key -> String? in
                switch key {
                case "sleep": tr("krátký spánek", "short sleep")
                case "hrv": tr("nízká HRV", "a low HRV")
                case "restingHR": tr("vysoký klidový tep", "a high resting heart rate")
                default: nil
                }
            }
            if let last = parts.last {
                let joined = parts.count == 1 ? last : parts.dropLast().joined(separator: ", ") + " " + tr("a", "and") + " " + last
                return joined.prefix(1).uppercased() + joined.dropFirst()
            }
        }
        return switch key {
        case "hard": tr("Tvoje čísla jsou v obvyklém rozmezí nebo lepší", "Your numbers are in your usual range or better")
        case "steady": tr("Některá tvoje čísla jsou pod obvyklým rozmezím", "Some of your numbers are below your usual range")
        case "easy": tr("Tvoje čísla jsou pod obvyklým rozmezím", "Your numbers are below your usual range")
        case "signs": tr("Teplota nebo dech jsou nad tvým obvyklým rozmezím", "Your temperature or breathing is above your usual range")
        case "usual": tr("Tvoje čísla jsou v obvyklém rozmezí", "Your numbers are within your usual range")
        case "paused": tr("Trénink je dnes pozastavený", "Training is paused today")
        default: nil
        }
    }
}
