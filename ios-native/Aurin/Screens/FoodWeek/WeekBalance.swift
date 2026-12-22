import Foundation

/// The week's balance (Food → Week). Only days logged to the end count. What
/// they left under or over their targets is spread evenly over today and the
/// days ahead, at most `mostADay` on one day; the rest lapses. A training day
/// is never cut and no day goes under the safe minimum. Nothing carries over
/// to the next week.
struct WeekBalance: Equatable {
    struct Day: Equatable {
        enum State: Equatable {
            /// Logged and gone by: it counts.
            case complete
            /// Gone by with so little logged that the user is asked first.
            case partial
            /// "Don't count this day".
            case skipped
            /// Gone by with nothing logged.
            case empty
            case today
            case ahead
        }

        let date: String
        let eaten: Double
        /// What the day itself asks for: the everyday intake and its training.
        let target: Double
        /// What the week added to it (or took).
        var added: Double = 0
        let training: Bool
        let state: State

        var goal: Double { target + added }
        /// Past the target or short of it. What the week added (or took) is an
        /// offer, so anywhere between the day's own target and the changed one is right.
        var off: Double {
            let low = min(target, goal), high = max(target, goal)
            return eaten < low ? eaten - low : max(0, eaten - high)
        }
        /// At its target, within `WeekBalance.near`.
        var hit: Bool { state == .complete && abs(off) <= WeekBalance.near }
    }

    /// Up to this much on one day.
    static let mostADay = 210.0
    /// A cut is at most this part of the day's target, so a small one is not cut by much.
    static let mostCut = 0.1
    /// A new difference up to this much changes nothing.
    static let tolerance = 200.0
    /// A day this near its target is on target.
    static let near = 150.0
    /// Less of the day's target logged than this: the day is asked about.
    static let partialShare = 0.5
    private static let step = 10.0

    let days: [Day]
    /// nil in a week gone by.
    let todayIndex: Int?
    /// Eaten less the targets of the complete days: under 0 is under the target.
    let difference: Double
    /// The part no day may take; it lapses.
    let lapsed: Double

    struct Input: Equatable {
        let date: String
        let eaten: Double
        let target: Double
        /// No cut without it.
        let minimum: Double?
        let training: Bool
        let logged: Bool
    }

    init(days input: [Input], today: String, complete: Set<String> = [], skipped: Set<String> = []) {
        var days = input.map { d -> Day in
            let state: Day.State
            // A meal planned ahead is not eaten yet.
            if d.date > today { state = .ahead }
            else if d.date == today { state = .today }
            else if skipped.contains(d.date) { state = .skipped }
            else if !d.logged { state = .empty }
            else if d.eaten < d.target * Self.partialShare && !complete.contains(d.date) { state = .partial }
            else { state = .complete }
            return Day(date: d.date, eaten: state == .ahead ? 0 : d.eaten, target: d.target, training: d.training, state: state)
        }
        let now = days.firstIndex { $0.state == .today }
        // The plan is made again each morning from the days closed by then, so a
        // day gone by keeps the target it had and is judged against that one.
        var active = 0.0, lapsed = 0.0, difference = 0.0
        for morning in days.indices where days[morning].state != .ahead {
            difference = Self.sum(days[..<morning])
            for i in morning..<days.count { days[i].added = 0 }
            lapsed = 0
            // A small new difference changes nothing; a change already shown stays until it is made up.
            // The other way round is a new difference.
            let same = active * difference > 0
            guard abs(difference) > (same ? Self.step * 2 : Self.tolerance) else { active = 0; continue }
            active = difference
            var left = (abs(difference) / Self.step).rounded() * Self.step
            let under = difference < 0
            var room = days.indices.map { i -> Double in
                guard i >= morning else { return 0 }
                if under { return Self.mostADay }
                guard !input[i].training, let minimum = input[i].minimum else { return 0 }
                // What was eaten today cannot be taken back.
                let floor = max(minimum, i == now ? input[i].eaten : 0)
                return min(Self.mostADay, (input[i].target * Self.mostCut / Self.step).rounded(.down) * Self.step, max(0, ((input[i].target - floor) / Self.step).rounded(.down) * Self.step))
            }
            while left >= Self.step, room.contains(where: { $0 >= Self.step }) {
                for i in morning..<days.count where left >= Self.step && room[i] >= Self.step {
                    days[i].added += under ? Self.step : -Self.step
                    room[i] -= Self.step
                    left -= Self.step
                }
            }
            lapsed = left
        }
        if now == nil { difference = Self.sum(days[...]) }
        self.days = days
        todayIndex = now
        self.difference = difference
        self.lapsed = lapsed
    }

    private static func sum(_ days: ArraySlice<Day>) -> Double {
        days.reduce(0) { $0 + ($1.state == .complete ? $1.eaten - $1.target : 0) }
    }

    var closed: Bool { todayIndex == nil }
    var today: Day? { todayIndex.map { days[$0] } }
    var completeDays: [Day] { days.filter { $0.state == .complete } }
    var hits: Int { days.filter(\.hit).count }
    var partial: Day? { days.last { $0.state == .partial } }
    /// Gone by and left out: nothing logged, not finished or not counted.
    var leftOut: [Day] { days.filter { [.empty, .partial, .skipped].contains($0.state) } }
    var onTrack: Bool { abs(difference) <= Self.tolerance }

    /// Today's rest; under 0 it is past the target.
    var leftToday: Double { today.map { $0.goal - $0.eaten } ?? 0 }
    var leftThisWeek: Double {
        guard let todayIndex else { return 0 }
        return max(0, leftToday) + days[(todayIndex + 1)...].reduce(0) { $0 + $1.goal }
    }
    /// The days the week changed, today first.
    var changed: [Day] { todayIndex.map { days[$0...].filter { $0.added != 0 } } ?? [] }
}

/// The user's answers about days gone by: "That's all" and "Don't count this
/// day". They go with the account's settings (SettingsBackup).
enum WeekDayAnswers {
    static let key = "foodWeek.answers"
    private static let kept = 60

    static func read(_ text: String) -> (complete: Set<String>, skipped: Set<String>) {
        var complete: Set<String> = [], skipped: Set<String> = []
        for part in text.split(separator: ",") {
            let bits = part.split(separator: ":")
            guard bits.count == 2 else { continue }
            if bits[1] == "1" { complete.insert(String(bits[0])) } else if bits[1] == "0" { skipped.insert(String(bits[0])) }
        }
        return (complete, skipped)
    }

    /// `counts`: true "That's all", false "Don't count", nil takes the answer back.
    static func setting(_ date: String, counts: Bool?, in text: String) -> String {
        var list = text.split(separator: ",").map(String.init).filter { !$0.hasPrefix(date + ":") }
        if let counts { list.append(date + (counts ? ":1" : ":0")) }
        return list.sorted().suffix(kept).joined(separator: ",")
    }
}
