import Foundation

/// What Food → Week shows, worked out from the server's week, the day the user
/// just changed (`live`) and their answers about days gone by.
struct WeekPage {
    let days: [FoodWeek.Day]
    let balance: WeekBalance
    /// One everyday target for the whole week.
    let base: Double
    private let input: [WeekBalance.Input]
    private let said: (complete: Set<String>, skipped: Set<String>)

    init?(_ week: FoodWeek, live: [String: FoodSnapshot] = [:], answers: String = "", today now: String? = nil) {
        // A copy kept on the phone may be from yesterday: the day it calls today is then gone by.
        let today = now ?? week.today
        guard week.target != nil, let days = week.days, days.count == 7 else { return nil }
        self.days = days.map { day in
            if let food = live[day.date] { return day.with(food, today: today) }
            guard day.date == week.today, day.date < today, day.eaten == 0 else { return day }
            var empty = day
            empty.eaten = nil
            return empty
        }
        base = (week.base ?? 0) / 7
        let everyday = base
        said = WeekDayAnswers.read(answers)
        input = self.days.map { day in
            WeekBalance.Input(date: day.date, eaten: day.eaten ?? 0, target: day.target ?? everyday, minimum: day.minimum,
                              training: day.training > 0, logged: day.eaten != nil)
        }
        balance = WeekBalance(days: input, today: today, complete: said.complete, skipped: said.skipped)
    }

    /// The balance with today closed as it is now: what the week will say tomorrow.
    var tomorrow: WeekBalance? {
        guard let i = balance.todayIndex else { return nil }
        // After Sunday the week is closed.
        return WeekBalance(days: input, today: i + 1 < days.count ? days[i + 1].date : days[i].date + "+", complete: said.complete, skipped: said.skipped)
    }

    var peaks: [WeekMountains.Peak] { days.indices.map(peak) }

    /// A day as it is shown. The change is an offer for today and the days ahead: a day
    /// gone by stands at its own target until the week closes and shows them all.
    func day(_ i: Int) -> WeekBalance.Day {
        var d = balance.days[i]
        if let today = balance.todayIndex, i < today { d.added = 0 }
        return d
    }

    func peak(_ i: Int) -> WeekMountains.Peak {
        let d = day(i)
        return WeekMountains.Peak(eaten: d.eaten, goal: d.goal, target: d.target, base: d.target - days[i].training, training: d.training,
                                  adjusted: d.added != 0, partial: d.state == .partial)
    }

    /// Monday morning: nothing to say about the week yet.
    var fresh: Bool { balance.todayIndex == 0 && balance.days[0].eaten == 0 }

    /// The training over the picture: today's, else the week's biggest.
    var headline: (day: FoodWeek.Day, workout: FoodWeek.Day.Workout)? {
        let day = balance.todayIndex.map { days[$0] }.flatMap { $0.training > 0 ? $0 : nil } ?? days.max { $0.training < $1.training }
        guard let day, day.training > 0, let workout = day.workouts?.max(by: { ($0.kcal ?? 0) < ($1.kcal ?? 0) }) else { return nil }
        return (day, workout)
    }

    /// One sport's name when the week has only that one.
    var sport: String? {
        let names = Set(days.filter { $0.training > 0 }.flatMap { $0.workouts ?? [] }.map(\.sport))
        return names.isEmpty ? nil : names.count == 1 ? names.first : "Trénink"
    }

    // MARK: Averages

    struct Averages: Equatable {
        let days: Int
        let kcal: Double
        let target: Double
        /// Carbs, protein, fat: eaten and target.
        let macros: [(eaten: Double, target: Double)]

        static func == (a: Self, b: Self) -> Bool {
            a.days == b.days && a.kcal == b.kcal && a.target == b.target && a.macros.elementsEqual(b.macros) { $0 == $1 }
        }
    }

    var averages: Averages? {
        let full = days.indices.filter { balance.days[$0].state == .complete }
        guard !full.isEmpty else { return nil }
        let n = Double(full.count)
        let mean = { (value: (Int) -> Double) in full.reduce(0) { $0 + value($1) } / n }
        let macro = { (part: @escaping (FoodWeek.Day.Macros) -> FoodSnapshot.Amount) -> (eaten: Double, target: Double) in
            (mean { days[$0].macros.map(part)?.eaten ?? 0 }, mean { days[$0].macros.map(part)?.target ?? 0 })
        }
        return Averages(days: full.count, kcal: mean { balance.days[$0].eaten }, target: mean { balance.days[$0].target },
                        macros: [macro(\.carbs), macro(\.protein), macro(\.fat)])
    }

    // MARK: Water

    enum Drop: Equatable {
        case met, today(Double), short(Double), none, ahead
    }

    func drop(_ i: Int) -> Drop {
        if balance.days[i].state == .ahead { return .ahead }
        guard let water = days[i].water, water.target > 0 else { return balance.days[i].state == .today ? .today(0) : .none }
        if water.ml >= water.target { return .met }
        if balance.days[i].state == .today { return .today(water.ml / water.target) }
        return water.ml > 0 ? .short(water.target - water.ml) : .none
    }

    /// Days gone by at their water goal, of how many.
    var waterDays: (met: Int, of: Int) {
        let past = days.indices.filter { ![.today, .ahead].contains(balance.days[$0].state) }
        return (past.filter { drop($0) == .met }.count, past.count)
    }
}

extension FoodWeek.Day {
    /// What training adds to the day's target.
    var training: Double { min((workouts ?? []).reduce(0) { $0 + ($1.kcal ?? 0) }, target ?? 0) }

    /// The day as its own screen has it now, before the server's week follows.
    func with(_ food: FoodSnapshot, today: String) -> Self {
        var day = self
        let logged = food.meals.contains { !$0.entries.isEmpty }
        if date <= today { day.eaten = logged || date == today ? food.kcal ?? 0 : nil }
        day.target = day.target ?? food.target.map { $0 - (food.weekChange?.kcal ?? 0) }
        day.macros = Macros(carbs: food.macros.carbs, protein: food.macros.protein, fat: food.macros.fat)
        if let target = food.water.target, date <= today { day.water = Water(ml: food.water.ml ?? 0, target: target) }
        return day
    }
}

extension FoodWeek {
    /// The week with writes the server's answer does not have yet.
    func with(_ writes: [OutboxOverlay]) -> Self {
        var week = self
        for write in writes {
            guard let i = week.days?.firstIndex(where: { $0.date == write.date }) else { continue }
            week.days?[i].add(write)
        }
        return week
    }
}

extension FoodWeek.Day {
    fileprivate mutating func add(_ write: OutboxOverlay) {
        switch write.kind {
        case .food, .removeFood:
            let sign = write.kind == .food ? 1.0 : -1.0
            eaten = max(0, (eaten ?? 0) + sign * (write.kcal ?? 0))
            if let old = macros {
                let part = { (amount: FoodSnapshot.Amount, grams: Double?) in
                    FoodSnapshot.Amount(eaten: max(0, (amount.eaten ?? 0) + sign * (grams ?? 0)), target: amount.target)
                }
                macros = Macros(carbs: part(old.carbs, write.carbs), protein: part(old.protein, write.protein), fat: part(old.fat, write.fat))
            }
        case .drink, .removeDrink:
            guard let old = water, let ml = write.ml else { return }
            let sign = write.kind == .drink ? 1.0 : -1.0
            water = Water(ml: max(0, old.ml + sign * OutboxPatch.hydrationMl(ml, write.drink)), target: old.target)
        case .editDrink, .weight:
            break
        }
    }
}

extension FoodWeek.Day.Workout {
    /// The sport's name, a key of the app's texts.
    var sport: String {
        switch (type ?? "").lowercased() {
        case let t where t.contains("ride") || t.contains("cycl"): "Jízda"
        case let t where t.contains("run"): "Běh"
        case let t where t.contains("swim"): "Plavání"
        case "weighttraining", "strength", "gym": "Posilovna"
        case let t where t.contains("walk"): "Chůze"
        default: "Trénink"
        }
    }
}

/// The sentences of the balance card.
struct WeekWords {
    let page: WeekPage
    private var balance: WeekBalance { page.balance }

    /// "210 kcal over", "360 kcal under".
    var head: String {
        if balance.closed { return L10n.tr("Týden je uzavřený") }
        if balance.todayIndex == 0 { return L10n.tr("Týden začíná dnes") }
        if balance.completeDays.isEmpty { return L10n.tr("Zatím žádný celý den") }
        let d = balance.difference.rounded()
        if d == 0 { return L10n.tr("Týden je v cíli") }
        return L10n.f(d > 0 ? "Týden: %@ kcal nad cílem" : "Týden: %@ kcal pod cílem", Fmt.int(abs(d)))
    }

    /// What the week did with the difference.
    var advice: String {
        if balance.closed {
            let full = balance.completeDays
            return L10n.f("%@ z %@ kcal", Fmt.int(full.reduce(0) { $0 + $1.eaten }), Fmt.int(full.reduce(0) { $0 + $1.target })) + ", "
                + L10n.plural("%lld zapsaných dnů", full.count)
        }
        let changed = balance.changed
        guard !changed.isEmpty else {
            return L10n.tr(balance.onTrack ? "Jde to podle plánu. Není co měnit." : "Zbylé cíle zůstávají stejné.")
        }
        let adds = changed[0].added > 0
        let amounts = changed.map { abs($0.added) }, most = amounts.max() ?? 0
        var text: String
        if changed.count == 1 {
            text = L10n.f(adds ? "Na %2$@ jsme přidali %1$@ kcal." : "Z cíle na %2$@ jsme ubrali %1$@ kcal.", Fmt.int(most), name(changed[0]))
        } else {
            // Shares are rounded to 10 kcal, so they can differ by one step.
            let even = most - (amounts.min() ?? 0) <= 10
            let who = names(changed)
            text = even
                ? L10n.f(adds ? "Na %2$@ jsme přidali po %1$@ kcal, ať to doženeš." : "Z cílů na %2$@ jsme ubrali po %1$@ kcal.", Fmt.int(most), who)
                : L10n.f("Zbylé cíle jsme upravili nejvýš o %@ kcal.", Fmt.int(most))
        }
        if !adds, balance.days.contains(where: { $0.training && ($0.state == .today || $0.state == .ahead) }) {
            text += " " + L10n.tr("Dny s tréninkem zůstávají stejné.")
        }
        return text
    }

    var note: String? {
        if balance.lapsed >= 10 {
            return L10n.f(balance.difference < 0 ? "Přidáváme nejvýš %1$@ kcal denně. Zbylých %2$@ dohánět nemusíš."
                                                 : "Ubíráme nejvýš %1$@ kcal denně. Zbylých %2$@ vynahrazovat nemusíš.",
                          Fmt.int(WeekBalance.mostADay), Fmt.int(balance.lapsed))
        }
        guard !balance.completeDays.isEmpty else { return nil }
        let based = L10n.plural("Počítáme %lld celých zapsaných dnů.", balance.completeDays.count)
        let out = balance.leftOut
        if out.isEmpty { return based }
        return based + " " + (out.count == 1 ? L10n.f("%@ se nepočítá.", Fmt.weekdayTitle(out[0].date)) : L10n.plural("%lld dnů se nepočítá.", out.count))
    }

    /// "today", "Sunday": after "to", "for", "off".
    func name(_ day: WeekBalance.Day) -> String {
        if day.state == .today { return L10n.tr("dnešek") }
        return (L10n.language == "es" ? "el " : "") + Fmt.weekdayName(day.date)
    }

    private func names(_ days: [WeekBalance.Day]) -> String {
        if days.count == 2 { return L10n.f("%@ a %@", name(days[0]), name(days[1])) }
        return L10n.f("%@ a %@", name(days[0]), L10n.plural("další %lld dny", days.count - 1))
    }

    /// Today and the next day the week changed (else tomorrow).
    var tiles: [WeekBalance.Day] {
        guard let i = balance.todayIndex else { return [] }
        let ahead = balance.days[(i + 1)...]
        return [balance.days[i]] + [ahead.first { $0.added != 0 } ?? ahead.first].compactMap { $0 }
    }

    /// Under a day's column: "✓", "−500", "Today", "Target".
    static func status(_ day: WeekBalance.Day, closed: Bool) -> String {
        switch day.state {
        case .ahead: L10n.tr("Cíl na den")
        case .today: L10n.tr("Dnes")
        case .partial: L10n.tr("Část dne")
        case .skipped: L10n.tr("Bez počítání")
        case .empty: closed ? L10n.tr("Nezapsáno") : "+ " + L10n.tr("Zapsat")
        case .complete: day.hit ? "✓" : Fmt.signed(day.off)
        }
    }

    /// The same said in full: VoiceOver and the rows of the largest text sizes.
    static func spoken(_ day: WeekBalance.Day, closed: Bool) -> String {
        switch day.state {
        case .ahead: return L10n.f("cíl %@ kcal", Fmt.int(day.goal))
        case .today:
            let left = day.goal - day.eaten
            return L10n.f("%@ z %@ kcal", Fmt.int(day.eaten), Fmt.int(day.goal)) + ", "
                + L10n.f(left >= 0 ? "zbývá %@ kcal" : "%@ kcal navíc", Fmt.int(abs(left)))
        case .empty: return L10n.tr("Nezapsáno")
        case .partial, .skipped: return Fmt.int(day.eaten) + " kcal, " + status(day, closed: closed)
        case .complete:
            let verdict = day.hit ? L10n.tr("na cíli") : L10n.f(day.off > 0 ? "%@ kcal nad cílem" : "%@ kcal pod cílem", Fmt.int(abs(day.off)))
            return Fmt.int(day.eaten) + " kcal, " + verdict
        }
    }
}
