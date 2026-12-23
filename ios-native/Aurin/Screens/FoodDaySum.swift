import Foundation

/// The Today card of Food in numbers (approved screen `food-today`): the
/// verdict, the bar's parts and how far each one is eaten.
struct FoodDaySum: Equatable {
    enum Verdict: Equatable {
        case onTarget, left(Double), over(Double)
        /// A day gone by: nothing more will be eaten.
        case under(Double)
        /// A day gone by without a single food.
        case notLogged
    }

    struct Part: Equatable, Identifiable {
        enum Kind: Equatable { case base, done, planned, over }
        let kind: Kind
        /// kcal, the part's share of the bar.
        let size: Double
        /// 0 to 1: how much of it is eaten.
        let filled: Double
        var id: Kind { kind }
    }

    /// Within 3 % of the target the day is on target.
    static let near = 0.03

    let verdict: Verdict
    let parts: [Part]

    /// nil without a calorie target.
    init?(eaten: Double, target: Double?, workouts: Double, planned: Double, past: Bool) {
        guard let target, target > 0 else { return nil }
        let eaten = max(eaten, 0), gap = target.rounded() - eaten.rounded(), isNear = abs(gap) <= target * Self.near
        if past, eaten <= 0 { verdict = .notLogged }
        else if isNear { verdict = .onTarget }
        else if gap < 0 { verdict = .over(-gap) }
        else { verdict = past ? .under(gap) : .left(gap) }

        let done = min(max(workouts, 0), target), ahead = min(max(planned, 0), target - done)
        var parts: [Part] = [], from = 0.0
        for (kind, size) in [(Part.Kind.base, target - done - ahead), (.done, done), (.planned, ahead)] where size > 0 {
            parts.append(Part(kind: kind, size: size, filled: min(max((eaten - from) / size, 0), 1)))
            from += size
        }
        if case .over(let kcal) = verdict { parts.append(Part(kind: .over, size: kcal, filled: 1)) }
        self.parts = parts
    }
}

/// The This week card of Food (approved screen `week-card`), from the same
/// week as Food → Week. Once today is past its target the card counts it at
/// once, as the Today card above does; the page counts it in the morning.
struct FoodWeekSum: Equatable {
    enum Verdict: Equatable {
        case startsToday, onTrack, over(Double), under(Double), notLogged
        /// Days are gone by, none of them logged to the end.
        case noFullDay
        /// A week ahead: its targets added up.
        case planned(Double)
    }

    enum Advice: Equatable {
        case perDay(Double), today(Double), complete, planned
    }

    struct Bar: Equatable {
        enum Fill: Equatable {
            case eaten, ahead, empty
            /// Today on its way: the part of its target that is eaten.
            case part(Double)
        }
        let date: String
        let fill: Fill
        /// 0 to 1 of the week's tallest day.
        let height: Double
        let kcal: Double
        let today: Bool
    }

    let verdict: Verdict
    let advice: Advice
    let bars: [Bar]
    /// How many days from Monday are behind (with today once something is eaten).
    let behind: Int
    /// Something is logged this week.
    let logged: Bool

    init(_ page: WeekPage) {
        let now = page.balance.todayIndex
        var days = page.balance.days.indices.map(page.day), balance = page.balance
        if let now, days[now].eaten > days[now].goal * (1 + FoodDaySum.near), let tomorrow = page.tomorrow {
            balance = tomorrow
            for i in days.indices where i > now { days[i].added = tomorrow.days[i].added }
        }
        let ahead = days.allSatisfy { $0.state == .ahead }
        let eaten = days.reduce(0) { $0 + $1.eaten }
        logged = eaten > 0
        // From 97 % of its target today counts as eaten.
        let reached = now.map { days[$0].eaten >= days[$0].goal * (1 - FoodDaySum.near) } ?? false
        behind = ahead ? 0 : now.map { days[$0].eaten > 0 ? $0 + 1 : $0 } ?? days.count

        if ahead { verdict = .planned(days.reduce(0) { $0 + $1.goal }) }
        else if !logged { verdict = now == nil ? .notLogged : .startsToday }
        else if balance.completeDays.isEmpty, now != 0 { verdict = .noFullDay }
        else if balance.onTrack { verdict = .onTrack }
        else { verdict = balance.difference > 0 ? .over(balance.difference.rounded()) : .under(-balance.difference.rounded()) }

        if ahead {
            advice = .planned
        } else if let now {
            let open = days[(reached ? now + 1 : now)...]
            let each = open.isEmpty ? 0 : (open.reduce(0) { $0 + $1.goal } / Double(open.count) / 10).rounded() * 10
            advice = open.isEmpty ? .complete : open.count == 1 && !reached ? .today(each) : .perDay(each)
        } else {
            advice = .complete
        }

        let most = max(days.map { max($0.goal, $0.eaten) }.max() ?? 0, 1)
        bars = days.map { day in
            let today = day.state == .today
            let fill: Bar.Fill = day.state == .ahead || today && day.eaten <= 0 ? .ahead
                : day.eaten <= 0 ? .empty
                : today && !reached ? .part(min(day.eaten / max(day.goal, 1), 1)) : .eaten
            let kcal = fill == .eaten ? day.eaten : fill == .empty ? 0 : day.goal
            return Bar(date: day.date, fill: fill, height: kcal / most, kcal: today && day.eaten > 0 ? day.eaten : kcal, today: today)
        }
    }
}
