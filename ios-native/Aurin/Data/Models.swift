import Foundation

/// GET /app/api/today (src/app-today.js): everything the Today screen shows.
struct TodaySnapshot: Decodable, Equatable {
    let date: String
    /// Connected services that need the user (src/connection-health.js connectionProblems).
    var connectionProblems: [ConnectionProblem]?
    /// The services days and nights come from besides Apple Health, with when
    /// Aurin last reached each (src/connection-health.js dataSources); nil from
    /// an older server.
    var dataSources: [DataSource]? = nil
    let readiness: Readiness
    let sleep: Sleep?
    let strain: Strain
    let hrv: HRV?
    let restingHR: RestingHR?
    let summary: Summary?
    let nutrition: Nutrition
    var plan: [PlanItem]
    let tonight: Tonight?
    var steps: Steps
    let weight: Weight?
    /// Today's weather at the week plan's place; nil without a place (or from
    /// an older server).
    let weather: Weather?
    /// "Regenerace na dnes" after a training day (Data/RecoveryModels.swift).
    let recovery: RecoveryToday?
    /// The morning check-in: "fresh", "normal", "tired", "sick" or nil
    /// (not answered, or an older server).
    let checkin: String?
    /// "Why?" on the coach card: the main reason behind today's advice in one
    /// sentence (src/today-why.js); nil on another day or from an older server.
    var why: String? = nil
    /// The active training plan in one line (GET /app/api/plans has the rest).
    let trainingPlan: PlanLine?
    /// Cycle tracking, nil when off (Data/CycleModels.swift).
    var cycle: TodayCycle? = nil
    /// A key workout of the calendar missed this week, with the day the coach
    /// proposes for it (src/missed-workout.js); nil when none, on another day or from an older server.
    var missedWorkout: MissedWorkout? = nil
    /// "Tired" this morning: the coach asks again before the session (src/coach-push.js
    /// tiredCheck); nil when not tired, nothing left today or from an older server.
    var tiredCheck: TiredCheck? = nil
    /// Back from Sick: "Easing back in" and, after today's session, how it felt
    /// (src/illness-return.js); nil outside the easy days or from an older server.
    var illnessReturn: IllnessReturn? = nil
    /// "Did you play?": yesterday's practice or match of the week plan that
    /// nothing recorded (src/week-planner.js playedCheck); nil when none or from an older server.
    var played: Played? = nil
    /// Regenerace: when hard training is fine again (Data/RecoveryModels.swift);
    /// nil when nothing is left to recover from, on another day or from an older server.
    var recoveryTime: RecoveryTime? = nil
    /// The one decision of the day (src/day-decision.js): the key every tab
    /// says, whether the training is done, and tomorrow's sessions against the
    /// muscles. Only for today; nil from an older server.
    var day: DayDecision? = nil
    /// The week strip above Dnes: Monday to Sunday of the day's week, each
    /// day up to it with its readiness zone (src/app-today.js readinessWeek).
    var week: [WeekDay]? = nil
    /// The day's naps for Dnes → Den, each from its start to its end
    /// (src/app-today.js napsOn); nil from an older server.
    var naps: [Nap]? = nil
    /// Parts the server could not load this time ("sleep", "fluids", "health",
    /// "training", "food", "weight", "coach", "recovery"; src/app-today.js
    /// todayUnavailable): their place says so instead of looking empty; nil
    /// from an older server.
    var unavailable: [String]? = nil
    /// The short warm-up and stretching around today's ride, run or swim, by
    /// sport (Data/SportRoutines.swift); nil without one or from an older server.
    var sportRoutines: [String: SportRoutines]? = nil

    struct Nap: Decodable, Equatable {
        let start: String?
        let end: String?
        let minutes: Int
    }

    struct WeekDay: Decodable, Equatable {
        let date: String
        /// "green", "yellow", "red"; nil without a readiness or after the day.
        let zone: String?
    }

    struct Played: Decodable, Equatable {
        let date: String
        /// The Log workout type ("Soccer") and its name ("Fotbal").
        let type: String
        let name: String
        /// "training" or "match".
        let kind: String
        let minutes: Int
    }

    struct TiredCheck: Decodable, Equatable {
        /// "wait", "ask" or "done".
        let state: String
        /// "better", "lighter" or "keep" once answered.
        var answer: String? = nil
        let text: String
        var advice: String? = nil
        /// Go lighter: the session it replaced, "Threshold ride, 60 min" (Undo).
        var from: String? = nil
    }
    struct IllnessReturn: Decodable, Equatable {
        let day: Int
        let easyDays: Int
        let text: String
        let rows: [String]
        var caution: String? = nil
        var doctor: String? = nil
        /// "How did it feel?" after today's session, with fine / hard / symptoms.
        var ask: String? = nil
        var answer: String? = nil
        var answerText: String? = nil
    }
    struct MissedWorkout: Decodable, Equatable {
        /// One per session: "gym:<date>" for a day's gym plan, else the event's id.
        let key: String
        /// The calendar event, or nil for a gym plan saved only in the app (gymDate).
        let eventId: String?
        let gymDate: String?
        let title: String
        let sport: String
        let date: String
        /// The day proposed, nil when none fits this week (let it go).
        let suggest: String?
        /// The easy sessions on that day it takes the place of.
        let replaces: [Replaced]
        /// Today to Sunday, for "Other day…".
        let days: [String]
        /// The card's sentence, the green key one, the row's line and the button.
        let text: String
        let advice: String
        let detail: String?
        let move: String?

        struct Replaced: Decodable, Equatable {
            let eventId: String
            let title: String
        }
    }

    struct PlanLine: Decodable, Equatable {
        let name: String
        let week: Int
        let weeksCount: Int
        let phaseLabel: String?
        /// Sick, injured or on a break: the plan waits.
        let paused: Bool?
        /// What the plan asks now (a missed session, last week, back from a break).
        let proposal: PlanProposal?
        /// The plan's sessions still ahead this week, every sport the same
        /// (src/training-plans.js planSessionsLeft); nil when not known.
        var sessionsLeft: Int? = nil
    }

    /// src/training-plans.js proposalView.
    struct PlanProposal: Decodable, Equatable {
        struct Option: Decodable, Equatable, Identifiable {
            let id: String
            let label: String
            let date: String?
            let recommended: Bool?
        }
        let type: String
        let title: String
        let text: String
        let options: [Option]
        /// For a missed session: the days left in the week.
        let days: [String]?
        let button: String
        /// A change the plan made already (a lighter week sooner, a level up):
        /// the headline, the button that puts the plan back and, for the
        /// lighter week, the last 14 mornings of HRV with the normal band.
        var headline: String? = nil
        var keep: String? = nil
        var chart: Chart? = nil

        struct Chart: Decodable, Equatable {
            let values: [Double?]
            let low: Double
            let high: Double
        }
    }

    struct Readiness: Decodable, Equatable {
        let score: Int?
        let zone: String?
        /// The baseline is carried over from an earlier data source until the
        /// new one has 14 days of its own; `provisionalDays` is how many are left.
        var provisional: Bool? = nil
        var provisionalDays: Int? = nil
        /// A new athlete without 14 days of HRV or resting heart rate yet: the
        /// days measured so far, today included (1–14). Nil once readiness has
        /// its baseline (src/recovery-model.js recoveryReadiness).
        var learningDays: Int? = nil
        /// Nights measured in the 30 days before today (the watch's history); nil from an older server.
        var pastNights: Int? = nil
        /// No HRV or resting heart rate in the 30 days up to today (src/app-today.js); nil from an older server.
        var noWearable: Bool? = nil
        /// What to do today, a key of src/day-verdict.js ("hard", "steady", "easy",
        /// "legs", "no_intensity", "rest"); nil on an earlier day or from an older server.
        var verdict: String? = nil
        /// The redesign's line under the number (D-DNES-2): what the numbers say,
        /// a key of src/day-verdict.js NUMBERS_LINE_KEYS, never advice; nil on an earlier day.
        var numbersLine: String? = nil
        /// What makes a yellow or red line, keys of src/day-verdict.js
        /// NUMBERS_OFF_KEYS ("sleep", "hrv", "restingHR"); nil from an older server.
        var numbersOff: [String]? = nil
        /// What shaped the number (src/readiness.js): "short_night" (under 3 h,
        /// capped at yellow), "no_night" (no number without the night), etc.
        var flags: [String]? = nil

        /// An iPhone without a watch or ring (audit 14.2): the server saw no
        /// HRV or resting heart rate and no Apple Watch is paired, so a new
        /// Apple Watch owner's first morning never reads as "no watch".
        @MainActor var withoutWearable: Bool { noWearable == true && !WatchBridge.shared.watchState.paired }
    }

    struct Sleep: Decodable, Equatable {
        let minutes: Double?
        let inBedMinutes: Double?
        let index: Int?
        let need: Int?
        let start: String?
        let end: String?
    }

    struct Strain: Decodable, Equatable {
        let score: Double?
        /// The score split into the done training and the rest of the day's
        /// movement (src/recovery-model.js dayStrainParts).
        var training: Double? = nil
        var movement: Double? = nil
        let planned: Double?
        /// The range to aim for today and what set it (src/app-today.js strainTarget).
        var target: Target? = nil

        struct Target: Decodable, Equatable {
            let low: Double
            let high: Double
            let readiness: Int?
            let debt: Double?
            let feeling: String?
            let plan: String?
        }
    }

    struct Point: Decodable, Equatable {
        let date: String
        let value: Double
        /// Health's sleep week only: that night's own sleep need in minutes.
        var need: Int? = nil
        /// Health's weight only: the smoothed trend after that weigh-in (src/weight-trend.js).
        var trend: Double? = nil
    }

    struct HRV: Decodable, Equatable {
        let value: Double?
        let baseline: Double?
        let low: Double?
        let high: Double?
        let trend: String?
        let series: [Point]
    }

    struct RestingHR: Decodable, Equatable {
        let value: Double?
        let baseline: Double?
        /// The athlete's usual range (the Apple Watch app's "Your normal"); nil from an older server.
        var low: Double? = nil
        var high: Double? = nil
        let series: [Point]

        var usual: ClosedRange<Double>? { Self.usual(low: low, high: high, baseline: baseline) }

        /// The usual range readiness uses (audit 16.2), or ±2 beats around the
        /// baseline from an older server.
        static func usual(low: Double?, high: Double?, baseline: Double?) -> ClosedRange<Double>? {
            if let low, let high, low < high { return low...high }
            return baseline.map { ($0 - 2)...($0 + 2) }
        }
    }

    struct Summary: Decodable, Equatable {
        let headline: String?
        let text: String?
        let recommendation: String?
    }

    struct Macro: Decodable, Equatable {
        let eaten: Double?
        let target: Double?
        /// Keto and less carbs: the carbs are a limit, not a target to eat up (src/diet.js).
        var limit: Bool? = nil
    }

    struct Water: Decodable, Equatable {
        let ml: Double?
        let target: Double?
        /// The target from body weight and training, also while an own goal is set.
        var autoTarget: Double? = nil
        /// "auto", "custom" or "build" (Cíle → Pití, src/water-goal.js).
        var mode: String? = nil
        var build: WaterBuild? = nil
    }

    /// Build-up: today's goal without training, whether it reached Auto, the last two finished days (newest first) and two weeks.
    struct WaterBuild: Decodable, Equatable {
        let baseMl: Double
        let done: Bool
        let days: [Day]
        /// The last 7 finished days and the 7 before (only weeks with a logged day).
        var weeks: [Week]? = nil

        struct Week: Decodable, Equatable {
            let drunkMl: Double
            let goalMl: Double
            let met: Int
            let days: Int
        }

        struct Day: Decodable, Equatable {
            let date: String
            let goalMl: Double
            let extraMl: Double
            let drunkMl: Double
            let logged: Bool
        }
    }

    struct Nutrition: Decodable, Equatable {
        let kcal: Double?
        let target: Double?
        /// The computed target, also while an own goal (kcalGoal) replaces it.
        var autoTarget: Double? = nil
        let trainingBonus: Double?
        let protein: Macro
        let carbs: Macro
        let fat: Macro
        let water: Water
        /// What Food → Week adds to the day's own target, already in `target`.
        var weekChange: FoodSnapshot.WeekChange? = nil
    }

    struct PlanItem: Decodable, Equatable, Identifiable {
        let kind: String
        let time: String?
        let title: String
        let detail: String?
        let done: Bool
        /// Workouts: ride, run, strength or other.
        var sport: String? = nil
        /// Workouts: "done", "planned" or "missed".
        var status: String? = nil
        /// Workouts: the session as Training lists it, to open its detail.
        var session: WeekSession? = nil
        /// A hard session shown as an easy one on a hard cycle day; `title`
        /// is the original, back with "vrátit".
        var eased: Eased? = nil
        /// Stretching or sauna: which one, and its saved row to delete it from the day.
        var recovery: String? = nil
        var recoveryId: Int? = nil
        /// A done workout: what it added to the day's strain (Den: "+5,1 tréninkem").
        var strain: Double? = nil
        /// Bedtime: the planned wake time, the end of the dashed night ahead.
        var end: String? = nil
        /// A ride or run still ahead outdoors on a hot day: "Horko 30 °C, …" (src/heat-advice.js).
        var heat: String? = nil
        /// A hard ride, run or swim still ahead on a yellow morning: how to do
        /// it ("Steady day: ride it easy …", src/app-today.js steadyOf).
        var steady: String? = nil
        /// A session on muscles not rested yet: "Hamstrings still recovering,
        /// lighter version?" (src/day-decision.js lighterText).
        var lighter: String? = nil

        struct Eased: Decodable, Equatable {
            let title: String
        }

        var id: String { session.map { "session|" + $0.id } ?? kind + "|" + (time ?? "") + "|" + title }
    }

    struct Tonight: Decodable, Equatable {
        let bedtime: String?
        let wake: String?
        let need: Int?
        /// The wake time comes from the user's alarm setting (not the usual nights).
        var wakeSet: Bool? = nil
        /// The device of the latest night ("apple-health", "whoop" …); nil
        /// without a night yet or from an older server.
        var source: String? = nil
    }

    struct Steps: Decodable, Equatable {
        let today: Double?
        let goal: Double
        let week: [Point]
        /// Steps in each local hour of the day (24 values), when Google Health has them.
        let hourly: [Double]?
        /// The usual running total at the end of each hour (earlier days).
        let usual: [Double]?
        /// The current hour for today, nil for a past day.
        let hour: Int?
        var month: [Point]? = nil
        var activeKcal: Double? = nil
        var activeMinutes: ActiveMinutes? = nil

        /// Minutes at moderate heart rate or above, vigorous counted twice.
        struct ActiveMinutes: Decodable, Equatable {
            let today: Double
            let week: Double
            var target: Double? = nil
        }
    }

    struct Weight: Decodable, Equatable {
        let latest: Double
        let goal: Double?
        let series: [Point]
    }

    /// The forecast for today from Apple Weather (src/app-today.js todayWeather, src/weatherkit.js).
    struct Weather: Decodable, Equatable {
        let place: String?
        /// WMO weather code.
        let code: Double?
        /// Highest and lowest temperature, °C.
        let max: Double?
        let min: Double?
        /// Strongest wind, km/h.
        let wind: Double?
        /// Rain, mm, and its probability, %.
        let rain: Double?
        let rainProb: Double?
        /// Where a ride (outdoor) and a run (outdoorRun) belong today.
        let outdoor: Advice?
        let outdoorRun: Advice?
        /// A few hours of the day (8, 11, 14, 17, 20 h).
        var hours: [Hour]? = nil
        /// "apple": Apple Weather's forecast, credited with its mark and legal link.
        var source: String? = nil
        /// The detail, from Apple Weather only: the temperature now, the next
        /// 24 hours (past midnight too) and the next seven days.
        var now: Now? = nil
        var next: [Hour]? = nil
        var week: [Day]? = nil

        struct Hour: Decodable, Equatable {
            let hour: Int
            let temp: Double
            let code: Double?
            /// Chance of rain, %.
            var rainProb: Double? = nil
            /// "2026-11-08": only the next 24 hours carry it, so a new day is marked.
            var date: String? = nil
        }

        struct Now: Decodable, Equatable {
            let temp: Double
            let code: Double?
            /// Wind now, km/h, and the compass degrees it blows from.
            var wind: Double? = nil
            var windDirection: Double? = nil
            /// False at night (the detail's sky turns to night).
            var daylight: Bool? = nil
            /// The temperature it feels like, °C, and when Apple measured it (ISO 8601).
            var feelsLike: Double? = nil
            var asOf: String? = nil
        }

        /// The best hours outside, from the hour `start` to `end` (local, src/weatherkit.js outdoorWindow).
        struct Span: Decodable, Equatable {
            let start: Int
            let end: Int
        }

        struct Outdoors: Decodable, Equatable {
            var ride: Span? = nil
            var run: Span? = nil
        }

        /// One day of the week: its range, its hours (the whole day) and where a ride and a run belong.
        struct Day: Decodable, Equatable {
            let date: String
            let code: Double?
            let max: Double?
            let min: Double?
            let rainProb: Double?
            let hours: [Hour]?
            let ride: Advice?
            let run: Advice?
            /// The longest dry daylight stretch of 2+ hours per sport; nil = no time outside.
            var outdoors: Outdoors? = nil
        }
    }

    struct Advice: Decodable, Equatable {
        /// "indoor" or "outdoor".
        let environment: String?
        let reason: String?
    }
}

/// A service Today's days and nights come from and when Aurin last reached it.
struct DataSource: Decodable, Equatable {
    let provider: String
    let name: String?
    let lastSuccessAt: String?
}

/// A connected service whose access was refused or whose permissions are missing.
struct ConnectionProblem: Decodable, Equatable {
    let provider: String
    let name: String?
    let needsReconnect: Bool?
    let missingPermissions: [JSONValue]?

    /// In the shape of GET /app/api/connections, for the card's rows.
    var asProvider: ConnectionsResponse.Provider {
        ConnectionsResponse.Provider(id: provider, name: name, connected: true, configured: true, missingPermissions: missingPermissions,
                                     metrics: nil, note: nil, needsReconnect: needsReconnect)
    }
}
