import SwiftUI

/// What the opened Daily target shows, worked out from the day's food.
struct DailyTarget {
    struct Slot: Equatable, Identifiable {
        let type: String
        let kcal: Double?
        let time: String
        /// The first food's name, for its picture.
        let food: String?
        /// The meal the day waits for now.
        let next: Bool
        var id: String { type }
    }

    struct Part: Equatable, Identifiable {
        enum Kind: Equatable { case base, done, planned, week }
        let id: Int
        let kind: Kind
        let name: String
        let note: String?
        let kcal: Double
        /// The raw type of the workout, for its sport's colour.
        let sport: String?
    }

    let date: String
    let isToday: Bool
    let eaten: Double
    let target: Double
    let slots: [Slot]
    /// The last foods of the day, at most as many as lie on the plate.
    let plate: [String]
    /// Empty with a goal set by hand: it has no breakdown.
    let parts: [Part]

    /// nil without a calorie target.
    init?(_ food: FoodSnapshot, now: Date = Date(), today: String = AppModel.localDate(Date())) {
        guard let target = food.target, target > 0 else { return nil }
        let isToday = food.date == today
        date = food.date
        self.isToday = isToday
        self.target = target
        eaten = food.kcal ?? 0
        let usual = MealSlot.now(now, slots: food.mealSlots)
        let upcoming = isToday ? (food.meals.first { $0.type == usual && $0.entries.isEmpty } ?? food.meals.first { $0.entries.isEmpty && ($0.suggestion?.kcal ?? 0) > 0 })?.type : nil
        slots = food.meals.map { meal in
            Slot(type: meal.type, kcal: meal.entries.isEmpty ? nil : meal.kcal ?? 0, time: MealTimes.chosen(meal.type) ?? meal.time, food: meal.entries.first?.name, next: meal.type == upcoming)
        }
        plate = Array(food.meals.flatMap(\.entries).map(\.name).suffix(DailyPlate.places.count))
        parts = Self.parts(food.targetParts, week: food.weekChange?.kcal ?? 0)
    }

    var share: Double { min(max(eaten / target, 0), 1) }
    var over: Double { FoodHero.over(eaten: eaten, target: target) }
    var left: Double { max(target.rounded() - eaten.rounded(), 0) }

    static func parts(_ target: FoodSnapshot.TargetParts?, week: Double) -> [Part] {
        guard let target else { return [] }
        typealias Row = (kind: Part.Kind, name: String, note: String?, kcal: Double, sport: String?)
        var rows: [Row] = [(.base, L10n.tr("Základ"), L10n.pick("Tělo, cíl a běžný pohyb", "Body, goal and usual movement"), target.base, nil)]
        if let items = target.items, !items.isEmpty {
            for item in items {
                let planned = item.kind == "planned"
                let time = item.minutes.flatMap { $0 > 0 ? Fmt.duration(Int($0.rounded())) : nil }
                let burn = Fmt.int(item.kcal) + " kcal"
                // Usual movement already covers a part of some workouts.
                let part = item.counted < item.kcal - 1
                let note = [planned ? L10n.pick("V plánu", "Planned") : nil, time,
                            planned ? nil : part ? String(format: L10n.pick("počítá se %@ z %@", "%@ of %@ counted"), Fmt.int(item.counted), burn)
                                : String(format: L10n.pick("spáleno %@", "%@ burned"), burn)].compactMap { $0 }.joined(separator: ", ")
                rows.append((planned ? .planned : .done, TargetSourceCard.workoutName(item, planned: planned), note, item.counted, item.type))
            }
        } else {
            if target.workouts > 0 { rows.append((.done, L10n.tr("Tréninky"), nil, target.workouts, nil)) }
            if target.planned > 0 { rows.append((.planned, L10n.tr("Naplánováno"), nil, target.planned, nil)) }
        }
        if week != 0 { rows.append((.week, L10n.tr("Týden"), L10n.tr("vyrovnává předchozí dny"), week, nil)) }
        return rows.enumerated().map { i, row in Part(id: i, kind: row.kind, name: row.name, note: row.note, kcal: row.kcal, sport: row.sport) }
    }

    /// The meal's name short enough for its capsule.
    static func shortName(_ type: String) -> String {
        switch type {
        case "snack_am", "snack_pm": return L10n.pick("Svačina", "Snack")
        case "snack_late": return L10n.pick("2. večeře", "Late meal")
        default: return L10n.tr(MealSlot.labels[type] ?? type)
        }
    }
}

/// Daily target as a route, so This week opened from it comes back to it.
struct DailyTargetRoute: View {
    @Environment(AppModel.self) private var model
    let date: String

    var body: some View {
        if let food = [model.food, model.targetDay].compactMap({ $0 }).first(where: { $0.date == date }) {
            DailyTargetPage(food: food)
        } else {
            LoadingScreen { await model.refreshFood() }
        }
    }
}

/// Food → the day's target (approved screen `daily-target`): today's plate with
/// what was eaten of the target around it, the meals, and what the target is made of.
struct DailyTargetPage: View {
    @Environment(AppModel.self) private var model
    let food: FoodSnapshot
    @State private var week: FoodWeek?

    /// The day as it is now: a meal added from here shows at once.
    private var live: FoodSnapshot { model.food.flatMap { $0.date == food.date ? $0 : nil } ?? food }

    var body: some View {
        let target = DailyTarget(live)
        let day = Fmt.weekdayDayMonthShort(food.date)
        OpenedPage(title: L10n.pick("Denní cíl", "Daily target"), line: model.demo || target?.isToday == true ? L10n.tr("Dnes") + ", " + day : day,
                   tint: .target, coach: CoachEntry(view: "food")) {
            if let target { DailyTargetContent(food: live, target: target, week: week) }
        }
        .task(id: Fmt.int(live.kcal) + "|" + String(model.writes.items.count)) {
            if model.demo { week = DemoData.foodWeek } else if let answer = try? await model.api.foodWeek(date: food.date) { week = answer }
        }
    }
}

struct DailyTargetContent: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    let food: FoodSnapshot
    let target: DailyTarget
    var week: FoodWeek?
    @State private var adding: AddFoodTarget?
    @AppStorage(WeekDayAnswers.key) private var answers = ""

    private var large: Bool { typeSize.isAccessibilitySize }

    var body: some View {
        VStack(spacing: 0) {
            headline.padding(.top, 14)
            DailyPlate(target: target).padding(.top, 12)
            (Text(verbatim: Fmt.int(target.eaten) + " kcal").fontWeight(.semibold).foregroundColor(Palette.ink)
                + Text(verbatim: " " + L10n.pick("snědeno", "eaten")).foregroundColor(Palette.muted))
                .scaledFont(15).padding(.top, 12)
                // The plate says it already.
                .accessibilityHidden(true)
            meals.padding(.top, 16)
            VStack(spacing: 12) {
                if !target.parts.isEmpty { parts }
                nutrition
                if let week { weekCard(week) }
                drinks
                history
            }
            .padding(.top, 26)
        }
        .sheet(item: $adding) { item in AddFoodSheet(meal: item.meal) }
    }

    private var headline: some View {
        let over = target.over >= 1
        return VStack(spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(verbatim: Fmt.int(over ? target.over : target.left)).font(Typo.number(64)).foregroundStyle(over ? Palette.red : Palette.ink)
                Text(verbatim: "kcal").font(Typo.number(26)).foregroundStyle(Palette.muted)
            }
            .lineLimit(1).minimumScaleFactor(0.6)
            Text(verbatim: String(format: over ? L10n.pick("navíc k cíli %@", "over your %@") : L10n.pick("zbývá z %@", "left of %@"), Fmt.int(target.target)))
                .scaledFont(16).foregroundStyle(Palette.muted)
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: Meals

    private var meals: some View {
        let columns = large ? 2 : max(target.slots.count, 1)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 7), count: columns), spacing: 7) {
            ForEach(target.slots) { slot in
                if slot.kcal != nil {
                    CardLink { MealDetailView(type: slot.type) } label: { capsule(slot) }
                        .buttonStyle(.plain)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(L10n.tr(MealSlot.labels[slot.type] ?? slot.type) + ", " + Fmt.int(slot.kcal) + " kcal")
                        .accessibilityAddTraits(.isButton)
                } else {
                    Button { adding = AddFoodTarget(meal: slot.type) } label: { capsule(slot) }
                        .buttonStyle(.plain)
                        .accessibilityLabel(MealSlot.addText(slot.type))
                        .accessibilityValue(ClockText.format(slot.time))
                }
            }
        }
    }

    private func capsule(_ slot: DailyTarget.Slot) -> some View {
        VStack(spacing: 0) {
            Text(verbatim: DailyTarget.shortName(slot.type))
                .scaledFont(12, weight: slot.next ? .bold : .medium, cap: .denseCap).foregroundStyle(slot.next ? Palette.ink : Palette.muted)
            Text(verbatim: slot.kcal.map { Fmt.int($0) } ?? ClockText.format(slot.time))
                .scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
            Group {
                if let name = slot.food {
                    FoodThumb(name: name)
                } else {
                    Image(systemName: "plus").scaledFont(15, weight: .medium, cap: .denseCap)
                        .foregroundStyle(slot.next ? Palette.onDataGood : Palette.muted)
                        .frame(width: 44, height: 44)
                        .background {
                            if slot.next {
                                Circle().fill(Palette.Data.good).shadow(color: Palette.Data.good.opacity(0.38), radius: 5, y: 4)
                            } else {
                                Circle().strokeBorder(Palette.Cycle.ring, style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                            }
                        }
                }
            }
            .padding(.top, 8)
        }
        .lineLimit(1).minimumScaleFactor(0.65)
        .padding(.horizontal, 4)
        .padding(.vertical, 13)
        .frame(maxWidth: .infinity, minHeight: 116)
        .background(Palette.openedCapsule, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .shadow(color: .black.opacity(0.08), radius: 7, y: 5)
        .contentShape(RoundedRectangle(cornerRadius: 32, style: .continuous))
    }

    // MARK: Cards

    private var parts: some View {
        OpenedCard {
            OpenedCardTitle(text: L10n.pick("Z čeho se cíl skládá", "How the target adds up"))
            big(Fmt.int(target.target), "kcal").padding(.top, 4)
            GeometryReader { geo in
                let shown = target.parts.filter { $0.kcal > 0 }
                let room = geo.size.width - 3 * CGFloat(max(shown.count - 1, 0)), sum = shown.reduce(0) { $0 + $1.kcal }
                HStack(spacing: 3) {
                    ForEach(shown) { part in
                        mark(part, step: 7).frame(width: max(room * part.kcal / max(sum, 1), 4)).clipShape(Capsule())
                    }
                }
            }
            .frame(height: 14)
            .padding(.top, 12).padding(.bottom, 10)
            .accessibilityHidden(true)
            ForEach(target.parts) { part in
                if part.id > 0 { OpenedLine() }
                switch part.kind {
                case .base:
                    CardLink(part: true) { TargetSourcePage(food: food) } label: { row(part, link: true) }
                        .buttonStyle(.plain)
                case .week:
                    RouteButton(route: .foodWeek) { row(part, link: true) }.buttonStyle(.plain)
                case .done, .planned:
                    row(part, link: false)
                }
            }
        }
    }

    private func color(_ part: DailyTarget.Part) -> Color {
        switch part.kind {
        case .base: return Palette.baseEnergy
        case .week: return Palette.gold
        case .done, .planned: return part.sport.map { Palette.Sport.color($0) } ?? Palette.Data.good
        }
    }

    /// Full is done, hatched is only planned, the same as in This week.
    @ViewBuilder private func mark(_ part: DailyTarget.Part, step: CGFloat) -> some View {
        let tone = color(part)
        if part.kind == .planned {
            Rectangle().fill(tone.opacity(0.30)).overlay { CapsuleHatch(step: step).stroke(tone, lineWidth: 2) }
        } else {
            Rectangle().fill(tone)
        }
    }

    private func row(_ part: DailyTarget.Part, link: Bool) -> some View {
        HStack(spacing: 12) {
            mark(part, step: 5).frame(width: 12, height: 12).clipShape(Circle()).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: part.name).scaledFont(16).foregroundStyle(Palette.ink)
                if let note = part.note { Text(verbatim: note).font(Typo.caption).foregroundStyle(Palette.muted) }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: part.kind == .base ? Fmt.int(part.kcal) : Fmt.signed(part.kcal)).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
            if link { RowChevron() }
        }
        .padding(.vertical, 10)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var nutrition: some View {
        let macros = food.macros
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 18)) : AnyLayout(HStackLayout(alignment: .top, spacing: 18))
        return CardLink { NutrientsView(date: food.date) } label: {
            OpenedCard {
                linkTitle(L10n.pick("Výživa", "Nutrition"))
                layout {
                    macro(L10n.tr(macros.carbs.net == true ? "Čisté sacharidy" : "Sacharidy"), macros.carbs, Palette.carbs)
                    macro(L10n.tr("Bílkoviny"), macros.protein, Palette.protein)
                    macro(L10n.tr("Tuky"), macros.fat, Palette.fat)
                }
                .padding(.top, 12)
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private func macro(_ name: String, _ amount: FoodSnapshot.Amount, _ color: Color) -> some View {
        let eaten = amount.eaten ?? 0
        return VStack(alignment: .leading, spacing: 1) {
            if let goal = amount.target, goal > 0 {
                MacroDots(share: eaten / goal, color: color).frame(maxWidth: 110).padding(.bottom, 9).accessibilityHidden(true)
            }
            Text(verbatim: Fmt.int(eaten) + " g").scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: name).scaledFont(14, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: MacroCells.caption(eaten: eaten, target: amount.target, limit: amount.limit == true)).font(Typo.caption).foregroundStyle(Palette.muted)
        }
        .lineLimit(large ? nil : 1).minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func weekCard(_ week: FoodWeek) -> some View {
        // The same numbers as on the week's own page.
        if let goal = week.target, let page = WeekPage(week, live: [food.date: food], answers: answers, today: model.demo ? nil : AppModel.localDate(Date())) {
            let eaten = page.balance.days.reduce(0) { $0 + $1.eaten }, left = page.balance.leftThisWeek
            let over = left > 0 ? 0 : max(0, eaten - goal)
            RouteButton(route: .foodWeek, part: false) {
                OpenedCard {
                    linkTitle(L10n.tr("Tento týden"))
                    big(Fmt.int(over > 0 ? over : left), "kcal " + (over > 0 ? L10n.pick("navíc", "over") : L10n.pick("zbývá", "left"))).padding(.top, 4)
                    // The goal only when the three numbers add up: a day not counted leaves the rest smaller.
                    Text(verbatim: over > 0 || abs(eaten + left - goal) < 1
                        ? String(format: L10n.pick("Snědeno %@ z %@", "%@ eaten of %@"), Fmt.int(eaten), Fmt.int(goal))
                        : String(format: L10n.pick("Zatím snědeno %@", "%@ eaten so far"), Fmt.int(eaten))).font(Typo.small).foregroundStyle(Palette.muted)
                    HStack(alignment: .bottom, spacing: 0) {
                        ForEach(page.days, id: \.date) { day in tube(day) }
                    }
                    .padding(.top, 14)
                    .accessibilityHidden(true)
                }
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
        }
    }

    private func tube(_ day: FoodWeek.Day) -> some View {
        let now = day.date == food.date, ahead = day.date > (model.demo ? food.date : AppModel.localDate(Date()))
        let share = day.target.map { $0 > 0 ? min((day.eaten ?? 0) / $0, 1) : 0 } ?? 0
        return VStack(spacing: 7) {
            ZStack(alignment: .bottom) {
                if ahead {
                    Capsule().strokeBorder(Palette.Cycle.ring, style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                } else {
                    Capsule().fill(Palette.ink.opacity(0.07))
                    Rectangle().fill(now ? Palette.Data.good : Palette.Data.good.opacity(0.48)).frame(height: 76 * share)
                }
            }
            .frame(width: 28, height: 76)
            .clipShape(Capsule())
            Text(verbatim: Fmt.weekdayBrief(day.date)).scaledFont(12, weight: now ? .bold : .regular, cap: .denseCap).foregroundStyle(now ? Palette.ink : Palette.muted)
        }
        .frame(maxWidth: .infinity)
    }

    private var drinks: some View {
        let ml = food.water.ml ?? 0, goal = max(food.water.target ?? 2500, 1)
        return CardLink { DrinkHistoryView() } label: {
            OpenedCard {
                linkTitle(L10n.tr("Pití"))
                big(Fmt.litres(ml).number, L10n.f("z %@", DrinksCard.litres(goal))).padding(.top, 4)
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Rectangle().fill(Palette.ink.opacity(0.07))
                        Capsule().fill(LinearGradient(colors: [Color(light: 0x3F9FE0, dark: 0x3F9FE0), Color(light: 0x5CC8E8, dark: 0x5CC8E8)], startPoint: .leading, endPoint: .trailing))
                            .frame(width: geo.size.width * min(ml / goal, 1))
                    }
                }
                .frame(height: 14)
                .clipShape(Capsule())
                .padding(.top, 12)
                .accessibilityHidden(true)
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    /// The days back to a year with the macros and the trend stay one tap away.
    private var history: some View {
        CardLink { CaloriesDetailView(food: food) } label: {
            OpenedCard { linkTitle(L10n.pick("Kalorie po dnech", "Calories by day")) }
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("target.history")
    }

    private func linkTitle(_ text: String) -> some View {
        HStack {
            OpenedCardTitle(text: text)
            Spacer(minLength: 8)
            RowChevron()
        }
    }

    private func big(_ number: String, _ unit: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(verbatim: number).font(Typo.number(34)).foregroundStyle(Palette.ink)
            Text(verbatim: unit).font(Typo.number(20)).foregroundStyle(Palette.muted)
        }
        .lineLimit(1).minimumScaleFactor(0.6)
    }
}

/// The base of the target line by line, as Calories shows it.
struct TargetSourcePage: View {
    let food: FoodSnapshot

    var body: some View {
        DetailTemplate(title: L10n.pick("Denní cíl", "Daily target"), glow: Palette.Glow.food) {
            CoachEntry(view: "food")
        } content: {
            if let parts = food.targetParts {
                TargetSourceCard(parts: parts, target: food.target ?? parts.base + parts.workouts + parts.planned, week: food.weekChange?.kcal ?? 0,
                                 isToday: food.date == AppModel.localDate(Date()), heavyTraining: food.heavyTraining)
                    .padding(.top, 16)
            }
        }
    }
}

/// The day's last foods on a plate; the ticks around it fill with the share of the target.
struct DailyPlate: View {
    @Environment(\.openedPageMoves) private var moves
    let target: DailyTarget
    @State private var opened = false

    /// Where the foods lie, from the first one: the middle as a part of the plate, and the turn.
    static let places: [(x: CGFloat, y: CGFloat, turn: Double)] = [(0.50, 0.37, 0), (0.31, 0.62, -8), (0.66, 0.64, 6), (0.70, 0.40, 10), (0.48, 0.72, 0)]

    var body: some View {
        ZStack {
            PlateTicks(share: 1).stroke(Palette.ink.opacity(0.15), style: StrokeStyle(lineWidth: 3, lineCap: .round))
            PlateTicks(share: moves && !opened ? 0 : target.share).stroke(Palette.Data.good, style: StrokeStyle(lineWidth: 3, lineCap: .round))
            plate.padding(30)
        }
        .frame(width: 240, height: 240)
        .onAppear { withMotion(.easeOut(duration: 0.9)) { opened = true } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(String(format: L10n.pick("Snědeno %@ z %@", "%@ eaten of %@"), Fmt.int(target.eaten), Fmt.int(target.target) + " kcal"))
    }

    private var plate: some View {
        ZStack {
            Circle().fill(Palette.plate)
                .shadow(color: Color(light: 0x1E463C, dark: 0x000000).opacity(0.18), radius: 17, y: 16)
                .shadow(color: Color(light: 0x1E463C, dark: 0x000000).opacity(0.10), radius: 2.5, y: 2)
            Circle().strokeBorder(Palette.ink.opacity(0.06), lineWidth: 2).padding(26)
            if target.plate.isEmpty {
                Text(verbatim: L10n.pick("Zatím nic zapsaného", "Nothing logged yet")).scaledFont(14, cap: .denseCap).foregroundStyle(Palette.onPlate)
                    .multilineTextAlignment(.center).padding(30)
            }
            GeometryReader { geo in
                ForEach(Array(target.plate.enumerated()), id: \.offset) { i, name in
                    let place = Self.places[i % Self.places.count]
                    if let image = FoodThumb.image(FoodPicture.shared?.id(name) ?? FoodPicture.plate) {
                        Image(uiImage: image).resizable().scaledToFit()
                            .frame(width: 78, height: 78)
                            .rotationEffect(.degrees(place.turn))
                            .shadow(color: .black.opacity(0.18), radius: 2.5, y: 4)
                            .position(x: geo.size.width * place.x, y: geo.size.height * place.y)
                    }
                }
            }
        }
    }
}

/// 72 short lines around the plate from the top, filled up to the share.
struct PlateTicks: Shape {
    var share: Double
    static let count = 72

    var animatableData: Double {
        get { share }
        set { share = newValue }
    }

    func path(in rect: CGRect) -> Path {
        var path = Path()
        let middle = CGPoint(x: rect.midX, y: rect.midY), outer = min(rect.width, rect.height) / 2 - 9
        for i in 0..<Int((min(max(share, 0), 1) * Double(Self.count)).rounded()) {
            let angle = Double(i) / Double(Self.count) * 2 * .pi - .pi / 2
            let x = CGFloat(cos(angle)), y = CGFloat(sin(angle))
            path.move(to: CGPoint(x: middle.x + x * outer, y: middle.y + y * outer))
            path.addLine(to: CGPoint(x: middle.x + x * (outer - 11), y: middle.y + y * (outer - 11)))
        }
        return path
    }
}

/// Fifty dots filled from the bottom row up: two percent of the target each.
struct MacroDots: View {
    let share: Double
    let color: Color

    static func filled(_ share: Double) -> Int { min(max(Int((share * 50).rounded()), 0), 50) }

    var body: some View {
        Canvas { context, size in
            let step = size.width / 9.7, dot = step * 0.7, on = Self.filled(share)
            for i in 0..<50 {
                let rect = CGRect(x: CGFloat(i % 10) * step, y: size.height - dot - CGFloat(i / 10) * step, width: dot, height: dot)
                context.fill(Path(ellipseIn: rect), with: .color(i < on ? color : Palette.ink.opacity(0.10)))
            }
        }
        .aspectRatio(9.7 / 4.7, contentMode: .fit)
    }
}

extension Palette {
    /// The everyday part of the target; the workouts keep their sport's colour.
    static let baseEnergy = Color(light: 0x8A857C, dark: 0x8C928F)
    /// The plate of Daily target.
    static let plate = Color(light: 0xFFFFFF, dark: 0x46524D)
    /// Quiet text on it.
    static let onPlate = Color(light: 0x5F5B54, dark: 0xDEDBD5).increased(ink)
    /// A sign on `Data.good`.
    static let onDataGood = Color(light: 0xFFFFFF, dark: 0x10201A)
}

extension OpenedTint {
    static let target = OpenedTint(right: Color(light: 0x58B7D8, dark: 0x58B7D8), left: Color(light: 0x3FB68B, dark: 0x3FB68B))
}
