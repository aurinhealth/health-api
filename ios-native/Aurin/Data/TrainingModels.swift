import Foundation

/// GET /app/api/training (src/app-training.js): everything the Training screen shows.
struct TrainingSnapshot: Decodable, Equatable {
    let date: String
    let week: Int
    let strain: Strain
    let days: [Day]
    let next: Session?
    /// Every workout still left today, the Today card swipes between them
    /// (older saved answers lack it).
    let todaySessions: [Session]?
    let event: Event?
    let form: Form?
    let load: Load
    /// The last 7 days against the usual 28 as a level word (src/workload-ratio.js);
    /// null without any load on record (older saved answers lack it).
    let acwr: ACWR?
    /// Foster's training monotony and the week's strain (older saved answers lack it).
    let monotony: Monotony?
    /// Training → Load (redesign): the last 7 days against the usual 28 in
    /// words, every workout's load; nil without any load on record.
    var loadBalance: LoadView? = nil
    /// The same from the gym's work sets only; nil without a gym session (a
    /// swimmer's empty dial) and from an older server.
    var muscleLoad: LoadView? = nil
    /// Svaly → Hard sets (C1, src/hard-sets.js): each muscle group's hard sets
    /// of the last 7 days against its usual range; nil without gym sets on
    /// record and from an older server.
    var hardSets: HardSets? = nil

    struct HardSets: Decodable, Equatable {
        /// "learning" (under 4 weeks of gym history), "ready" or "empty" (no gym set in the last 7 days).
        let state: String
        /// Weeks of gym history so far.
        let weeks: Int
        /// The server's sentence for the Muscles row ("Shoulders and arms are below your usual.").
        let text: String
        /// What brings the muscles below back ("Two shoulder sets and two arm sets bring both back to your usual.").
        let advice: String?
        let groups: [Group]

        struct Group: Decodable, Equatable, Identifiable {
            /// A FreshnessGroup id (quads, upper_back, arms…).
            let id: String
            let label: String
            /// Hard sets of the last 7 days, whole sets.
            let week: Int
            /// The usual range, whole sets, both edges included; nil while learning.
            let low: Int?
            let high: Int?
            /// "usual", "below", "above" or "none" (no sets in 4 weeks); nil while learning.
            let level: String?
        }
    }
    /// The coach's conclusion above the load cards and, below the usual load,
    /// one easy session to add (src/load-advice.js); nil without enough history.
    var loadAdvice: LoadAdvice? = nil

    struct LoadAdvice: Decodable, Equatable {
        let level: String
        let text: String
        var action: Action? = nil

        struct Action: Decodable, Equatable {
            let kind: String
            let sport: String
            let date: String
            let minutes: Int?
        }
    }
    let zones: Zones?
    let vo2max: VO2max?
    let activeCalories: ActiveCalories?
    /// The week's sessions, done and planned (older saved answers lack it).
    var sessions: [WeekSession]?
    let thisWeek: ThisWeek
    /// No main sport and goal saved yet: Training shows "Nastav si zaměření a
    /// cíle" (older saved answers lack it).
    let profileIncomplete: Bool?

    /// One Load dial (src/workload-ratio.js loadView): words only, never the
    /// ratio. `plot` places the dial's dot and the chart's line against `band`.
    struct LoadView: Decodable, Equatable {
        /// "learning", "quiet" or "ready".
        let state: String
        /// "wellBelow", "below", "usual", "above" or "wellAbove"; nil until ready.
        let level: String?
        /// The server's sentence ("The last 7 days were harder than your usual 4 weeks.").
        let text: String?
        let band: Band
        let historyDays: Int?
        let needsDays: Int?
        let series: [Point]
        /// The last 7 days' load and the usual week (the 4 weeks' average),
        /// plain loads, never the ratio (older servers: nil).
        var load: Double? = nil
        var usual: Double? = nil
        /// The 7-day load of every day since the first load, up to 98 days, for the trend rows.
        var history: [Day]? = nil
        /// Load balance: the last 7 days by how hard the heart worked, each with its usual range.
        var intensity: [Part]? = nil

        struct Band: Decodable, Equatable {
            let low: Double
            let high: Double
        }

        struct Point: Decodable, Equatable, Identifiable {
            let date: String
            let level: String?
            let plot: Double?
            /// The 7 days' load ending that day (older servers: nil).
            var load: Double? = nil
            var id: String { date }
        }

        struct Day: Decodable, Equatable {
            let date: String
            let load: Double
        }

        /// "low", "high" or "anaerobic".
        struct Part: Decodable, Equatable, Identifiable {
            let key: String
            let load: Double
            let low: Double
            let high: Double
            var id: String { key }
        }

        /// Today's place for the dot; nil while learning.
        var plot: Double? { state == "ready" ? series.last?.plot : nil }
    }

    struct Strain: Decodable, Equatable {
        let score: Double?
        /// Where today's plan takes the strain.
        let target: Double?
        let band: String?
    }

    struct Day: Decodable, Equatable, Identifiable {
        let date: String
        let strain: Double?
        let planned: Double?
        let today: Bool
        var id: String { date }
    }

    struct Session: Decodable, Equatable {
        let date: String
        let time: String?
        let minutes: Int?
        let title: String
        let sport: String?
        let tss: Double?
        let strain: Double?
        let exercises: [String]
        /// A gym plan's exercises with sets × reps, weight, and the muscles it works most (older servers: nil).
        let lines: [Line]?
        let muscles: [String]?
        let description: String?
        let advice: String?
        /// "planned:<id>": the calendar event, to open the same detail as Tréninky týdne.
        let eventId: String?

        struct Line: Decodable, Equatable {
            let name: String
            let sets: Int
            /// Work sets already ticked off (older servers: nil).
            let done: Int?
            let reps: String?
            let kg: Double?
        }
    }

    struct Phase: Decodable, Equatable, Identifiable {
        let key: String
        let label: String
        let from: String?
        let to: String?
        /// "done", "now" or "next".
        let state: String
        let week: Int?
        let weeks: Int?
        var id: String { key }
    }

    struct Event: Decodable, Equatable {
        let name: String?
        let date: String?
        let daysLeft: Int?
        let phase: String?
        let phases: [Phase]
    }

    struct FormPoint: Decodable, Equatable {
        let date: String
        let fitness: Double
        let fatigue: Double
    }

    struct Form: Decodable, Equatable {
        let fitness: Double
        let fatigue: Double
        let form: Double
        let zone: String
        let label: String
        let text: String
        let series: [FormPoint]
    }

    struct WeekLoad: Decodable, Equatable, Identifiable {
        let start: String
        let week: Int
        let load: Double
        let planned: Double?
        var id: String { start }
    }

    struct IntensityWeek: Decodable, Equatable {
        let low: Double
        let high: Double
        let anaerobic: Double
    }

    struct Intensity: Decodable, Equatable {
        let low: Double
        let high: Double
        let anaerobic: Double
        let weeks: [IntensityWeek]
    }

    struct Load: Decodable, Equatable {
        let weeks: [WeekLoad]
        let intensity: Intensity?
    }

    /// The last 7 days' load against the usual 28, in words only (Today
    /// audit D4: no ratio, no bands, no risk); nil with under 21 days of history.
    struct ACWR: Decodable, Equatable {
        /// "wellBelow", "below", "usual", "above" or "wellAbove" (src/workload-ratio.js).
        let level: String?

        static let levels = ["wellBelow", "below", "usual", "above", "wellAbove"]

        /// "Nad obvyklou" / "Above".
        static func word(_ level: String) -> String? {
            switch level {
            case "wellBelow": L10n.tr("Výrazně pod obvyklou")
            case "below": L10n.tr("Pod obvyklou")
            case "usual": L10n.tr("Obvyklá")
            case "above": L10n.tr("Nad obvyklou")
            case "wellAbove": L10n.tr("Výrazně nad obvyklou")
            default: nil
            }
        }
    }

    /// Mean over standard deviation of the last 7 daily loads; strain is the
    /// week's load × monotony; high above 2.0.
    struct Monotony: Decodable, Equatable {
        let value: Double?
        let strain: Double?
        let high: Bool?
    }

    /// Minutes in Google's heart-rate zones over 4 weeks.
    struct Zones: Decodable, Equatable {
        let light: Double
        let moderate: Double
        let vigorous: Double
        let peak: Double
        let minutes: Double
        /// The same per week, Monday to Sunday, the current week last (older
        /// saved answers lack it).
        let weeks: [ZoneWeek]?
    }

    /// One week's minutes in the heart-rate zones.
    struct ZoneWeek: Decodable, Equatable, Identifiable {
        let start: String
        let week: Int?
        let light: Double
        let moderate: Double
        let vigorous: Double
        let peak: Double
        var id: String { start }

        /// WHO recommends 150 minutes of moderate activity a week, or 75 of
        /// vigorous: a vigorous (and peak) minute counts as two.
        static let whoTarget: Double = 150

        /// The minutes the WHO recommendation counts: vigorous and peak twice.
        var counted: Double { moderate + 2 * (vigorous + peak) }
    }

    struct VO2max: Decodable, Equatable {
        let value: Double
        /// "watch" or "intervals"; nil from an older server.
        var source: String? = nil
        let change: Double?
        let series: [TodaySnapshot.Point]

        /// The value is an estimate and says whose (MDR, audit 16.5).
        var caption: String { L10n.tr(source == "aurin" ? "odhad Aurinu" : source == "intervals" ? "odhad z Intervals.icu" : "odhad zařízení") }
    }

    struct ActiveCalories: Decodable, Equatable {
        let today: Double?
        let usual: Double?
        let week: [TodaySnapshot.Point]
        /// The last 28 days for the detail (older saved answers lack it).
        let days: [TodaySnapshot.Point]?
        /// The watch's calories left out today: a gym session counted at the estimate.
        var excluded: Double? = nil
    }

    struct ThisWeek: Decodable, Equatable {
        let done: Int
        let planned: Int
        let doneLoad: Double
        let plannedLoad: Double
    }
}

extension TrainingSnapshot.VO2max {
    /// Aurin's own estimate from Health, the one the VO2max detail shows, so
    /// the tile and the page say one number (redesign 602 point 105).
    init(aurin h: HealthVO2max) {
        let series = h.series.sorted { $0.date < $1.date }
        // "In 4 weeks" only from an estimate 4 to 5 weeks old, never one from months ago.
        let before = series.last(where: { $0.date <= ISODay.shift(h.date, -28) && $0.date >= ISODay.shift(h.date, -35) })
        self.init(value: h.value, source: "aurin", change: before.map { ((h.value - $0.value) * 10).rounded() / 10 },
                  series: series.filter { $0.date > ISODay.shift(h.date, -182) })
    }
}
