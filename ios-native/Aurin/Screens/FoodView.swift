import SwiftUI

struct FoodView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.tabActions) private var actions
    @State private var adding: AddFoodTarget?
    @State private var scanning = false
    /// The meal a scan goes to, from the Today card; nil: by the clock.
    @State private var scanMeal: String?

    var body: some View {
        NavigationStack(path: model.path(.food)) {
            screen
                .navBarVisibility(.hidden)
                .appRoutes()
                .tabRoot(.food)
        }
        .cardZoom(.food)
        .task { await model.refreshIfStale(.food) }
        .sheet(item: $adding) { target in AddFoodSheet(meal: target.meal, start: target.start) }
        .fullScreenCover(isPresented: $scanning) {
            BarcodeScanSheet(meal: scanMeal ?? MealSlot.now(slots: model.food?.mealSlots))
                .onDisappear { model.addDay = nil; scanMeal = nil }
        }
    }

    private var screen: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            if let food = model.food {
                PageScroll {
                    FoodContent(food: food, add: { adding = AddFoodTarget(meal: $0) }, start: { adding = AddFoodTarget(meal: $0, start: $1) }, scan: { scanMeal = $0; scanning = true })
                        .padding(.bottom, PageGrid.tabBottom)
                }
                .refreshable { await model.refreshFood() }
                .tabTopBar {
                    DayBar(date: model.headerDay(food.date), ahead: true)
                    Spacer(minLength: 0)
                    HeaderCapsule(coach: actions.coach, settings: actions.settings) {
                        HeaderIcon(systemImage: "barcode.viewfinder", label: "Skenovat čárový kód") { scanning = true }
                    }
                }
            } else {
                TabWaiting(message: model.foodError, coach: actions.coach, settings: actions.settings) { await model.refreshFood() }
            }
        }
    }
}

struct AddFoodTarget: Identifiable {
    let meal: String
    /// Straight to the camera or the search.
    var start: FoodStart? = nil
    var id: String { meal + (start?.rawValue ?? "") }
}

enum MealSlot {
    /// Every meal a day can have, in its order (src/app-food.js MEALS).
    struct Slot: Identifiable {
        let id: String
        let label: String
    }

    static let all: [Slot] = [
        Slot(id: "breakfast", label: "Snídaně"), Slot(id: "snack_am", label: "Dopolední svačina"), Slot(id: "lunch", label: "Oběd"),
        Slot(id: "snack_pm", label: "Odpolední svačina"), Slot(id: "dinner", label: "Večeře"), Slot(id: "snack_late", label: "Druhá večeře")
    ]
    static let usual = ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"]
    static let labels = Dictionary(uniqueKeysWithValues: all.map { ($0.id, $0.label) })

    /// The meal for the time of day, as the server sorts entries (app-food.js
    /// mealOf): late in the evening the second dinner, when the day has one.
    static func now(_ date: Date = Date(), slots: [String]? = nil) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        let t = (c.hour ?? 0) * 60 + (c.minute ?? 0)
        let chosen = slots ?? usual
        if t >= 1230, chosen.contains("snack_late") { return "snack_late" }
        let type = t < 600 ? "breakfast" : t < 690 ? "snack_am" : t < 870 ? "lunch" : t < 1050 ? "snack_pm" : "dinner"
        if chosen.contains(type) { return type }
        // A meal the day has not got: the nearest one it has.
        let order = all.map(\.id)
        let at = order.firstIndex(of: type) ?? 0
        return chosen.min { abs((order.firstIndex(of: $0) ?? 0) - at) < abs((order.firstIndex(of: $1) ?? 0) - at) } ?? type
    }

    /// "ke svačině", "k obědu": the end of "Přidat …".
    static func toMeal(_ type: String) -> String {
        switch type {
        case "breakfast": return "ke snídani"
        case "lunch": return "k obědu"
        case "dinner": return "k večeři"
        case "snack_late": return "k druhé večeři"
        default: return "ke svačině"
        }
    }

    /// "Přidat ke snídani" in the app's language.
    static func addText(_ type: String) -> String {
        L10n.tr("Přidat " + toMeal(type))
    }
}

/// The Food screen without the scroll view, so tests can render it whole.
struct FoodContent: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dayPage) private var page
    let food: FoodSnapshot
    var add: (String) -> Void = { _ in }
    var start: (String, FoodStart) -> Void = { _, _ in }
    /// The Today card's row: the next meal still empty with what is left for it.
    /// The server gives a meal's suggestion only while it is still ahead.
    private var nextMeal: FoodSnapshot.Meal? {
        // A box moved from lunch to dinner shows where it will be eaten.
        (food.cooking == nil ? food : MealPlanStore.shared.arranged(food)).meals.first { $0.entries.isEmpty && ($0.suggestion?.kcal ?? 0) > 0 }
    }
    var scan: (String?) -> Void = { _ in }
    @Environment(\.tabActions) private var actions
    @State private var editing = false
    /// The month with a ring a day (redesign J, a-jidlo/001).
    @State private var showMonth = false
    /// "Přidat" on a food that AI found after "Co přidáme?" closed.
    @State private var adding: PendingFood?
    /// Yesterday's food, for "Jako včera".
    @State private var yesterday: FoodSnapshot?
    /// The meals added with it, by type: their Undo stays until Food is left.
    @State private var copied: [String: [CopiedFood]] = [:]

    /// The meal for this time when it is still empty today, else the nearest one ahead.
    private var openMeal: FoodSnapshot.Meal? {
        guard page == nil, food.date == AppModel.localDate(Date()) else { return nil }
        let now = MealSlot.now(slots: food.mealSlots)
        return food.meals.first { $0.type == now && $0.entries.isEmpty } ?? nextMeal
    }

    private func quick(_ meal: FoodSnapshot.Meal) -> MealRow.Quick? {
        if page == nil, !meal.entries.isEmpty, let foods = copied[meal.type], foods.first?.day == food.date {
            return .undo {
                copied[meal.type] = nil
                Task { await model.undoCopied(foods) }
            }
        }
        guard openMeal?.type == meal.type, let foods = SameAsYesterday.entries(yesterday, meal: meal.type, today: food.date) else { return nil }
        return .same(SameAsYesterday.line(foods)) {
            // The foods show at once, so a second tap finds them here and adds no second copy.
            guard let now = model.food, now.date == food.date, now.meals.first(where: { $0.type == meal.type })?.entries.isEmpty == true else { return }
            copied[meal.type] = model.copyMeal(foods, to: food.date, meal: meal.type)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The same top as Dnes (TabHeader), with the barcode; the week reaches
            // two weeks ahead. Both stay put while the day below is swiped; a
            // day drawn beside has none.
            if page == nil && !editing {
                VStack(alignment: .leading, spacing: 0) {
                    TabHeader(date: model.headerDay(food.date), month: { showMonth = true }, coach: actions.coach, settings: actions.settings) {
                        HeaderIcon(systemImage: "barcode.viewfinder", label: "Skenovat čárový kód") { scan(nil) }
                    }
                    WeekStrip(date: model.headerDay(food.date), ahead: true).padding(.top, 14)
                }
                .padding(.horizontal, PageGrid.margin)
                .padding(.top, 16)
            }
            VStack(alignment: .leading, spacing: 0) {
                board
            }
            .padding(.horizontal, PageGrid.margin)
            .padding(.top, editing ? 16 : 0)
            .daySwipe(date: food.date, ahead: true, enabled: !editing) { page in page.food.map { AnyView(FoodContent(food: $0)) } }
        }
        .sheet(isPresented: $showMonth) { FoodMonthSheet(date: food.date) }
        .sheet(item: $adding) { item in AddFoodSheet(meal: item.meal, pending: item) }
        // Again with every reload: the phone's copy, or the server after a failure or a change to yesterday.
        .task(id: openMeal.map { food.date + $0.type + String(model.dataRevision) }) {
            guard openMeal != nil, let day = AppModel.shift(food.date, by: -1) else { return }
            let loaded = await model.foodOfPastDay(day)
            if !Task.isCancelled, let loaded { yesterday = loaded }
        }
        .onChange(of: model.tab) { _, tab in if tab != .food { copied = [:] } }
    }

    private var board: some View {
        WidgetBoard(panel: .food,
                    data: WidgetData(panel: .food, today: page.map(\.today) ?? model.today, health: page.map(\.health) ?? model.health, training: model.training, food: food, patterns: model.patterns),
                    editing: $editing,
                    editTitle: "Upravit přehled",
                    page: { AnyView(section($0)) })
    }

    /// The page's own cards, in the order of Edit overview (concept 028): they
    /// move among the widgets like Drinks and This week.
    @ViewBuilder private func section(_ kind: WidgetKind) -> some View {
        let today = AppModel.localDate(Date())
        switch kind {
        case .foodDay:
            VStack(spacing: 12) {
                FoodHero(food: food, next: nextMeal, add: addNext, setTarget: actions.settings)
                // Only where the meal plan is on (src/cook-plan.js).
                if food.cooking != nil { MealsWeekRow(food: food) }
                FoodActions(start: { start(quickMeal, $0) }, scan: { scan(quickMeal) })
            }
            .padding(.top, 10)
        case .foodMacros:
            // The Pro nutrients pinned on Food, and the way to all of them.
            if food.target != nil || (food.kcal ?? 0) > 0 {
                VStack(alignment: .leading, spacing: 4) {
                    if let pinned = food.nutrients, !pinned.isEmpty {
                        VStack(spacing: 14) { ForEach(pinned) { NutrientRow(item: $0) } }
                            .padding(16)
                            .cardSurface(cornerRadius: 22)
                    }
                    CardLink(bare: true) { NutrientsView(date: food.date) } label: {
                        HStack(spacing: 10) {
                            Text(verbatim: L10n.tr("Vitamíny a minerály")).scaledFont(14, weight: .semibold)
                            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap)
                        }
                        .foregroundStyle(Palette.green)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        case .foodCoach:
            VStack(alignment: .leading, spacing: 12) {
                // b09: meal reminders are off for a new install; after the first logged meal the page offers them once.
                if page == nil, food.date == today, MealRemindersOffer.due(loggedToday: (food.kcal ?? 0) > 0 || food.meals.contains { !$0.entries.isEmpty }) {
                    MealRemindersOffer(today: model.today)
                }
                // The coach: today and the days ahead; a day gone by shows only its data.
                let day = page.map(\.selectedDate) ?? model.selectedDate
                if day.map({ $0 > today }) ?? true {
                    CoachTextCard(screen: "food", fallbackText: food.target == nil ? (food.missingText ?? L10n.tr("Zapiš první jídlo a pomůžu ti s energií na trénink.")) : food.sentence,
                                  live: day == nil)
                        .accessibilityElement(children: .contain).accessibilityIdentifier("food.coach")
                }
            }
        case .foodMeals:
            meals
        default:
            EmptyView()
        }
    }

    /// A planned meal is logged as it was planned, with Undo; without a plan the user picks the food.
    private func addNext(_ meal: FoodSnapshot.Meal) {
        guard !model.demo, meal.recipe != nil || meal.simple != nil else { return add(meal.type) }
        MealPlanStore.shared.log(model, meal, date: food.date)
    }

    /// The meal a food goes to when none was picked: this time's, on another day the last one.
    private var quickMeal: String {
        food.date == AppModel.localDate(Date()) ? MealSlot.now(slots: food.mealSlots) : (food.mealSlots?.last ?? "dinner")
    }

    private var meals: some View {
        VStack(alignment: .leading, spacing: 0) {
            if food.cooking != nil {
                HStack(spacing: 8) {
                    SoftButton(title: "Přidat jídlo", onCard: false) { add(quickMeal) }
                    SoftButton(title: "Moje recepty", onCard: false) { model.push(.myRecipes) }
                }
                .padding(.top, 8)
            }
            HStack(alignment: .firstTextBaseline) {
                SectionTitle(text: "Jídla")
                Spacer()
                NavigationLink { MealSlotsSettingsView(title: "Časy jídel") } label: {
                    SectionLink(text: "Časy jídel", color: Palette.green)
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 12)
            .padding(.bottom, 10)
            .padding(.horizontal, 4)
            VStack(spacing: 0) {
                ForEach(Array(food.meals.enumerated()), id: \.element.id) { index, meal in
                    MealRow(meal: meal, showTargets: food.target != nil, quick: quick(meal), add: { add(meal.type) })
                    pendingRows(pending.filter { $0.meal == meal.type })
                    if index < food.meals.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                }
                // A meal the day has no row for.
                pendingRows(pending.filter { item in !food.meals.contains { $0.type == item.meal } })
                if food.meals.isEmpty {
                    Text("Zatím nic. Přidej první jídlo dne.").font(Typo.small).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 14)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            .cardSurface(cornerRadius: 22)

            // Every meal has its own +, so "Add food" under them only on a day
            // without meal rows (617 p8). Also on a day gone by: it is added to the day shown (D-JIDLO-5).
            if food.meals.isEmpty {
                Button { add(quickMeal) } label: {
                    Label("Přidat jídlo", systemImage: "plus")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 50)
                        .background(Palette.track, in: Capsule())
                        .overlay { Capsule().stroke(Palette.hairline, lineWidth: 1) }
                }
                .buttonStyle(.plain)
                .padding(.top, 14)
            }
        }
    }
}

/// Carbs, protein and fat in three columns (redesign J): the signature
/// colours, "177 g", a bar and "of 330 g". Past a target the bar runs on in a
/// lighter shade and the line reads "14 over 287 g", calmly: only the total
/// kcal turns red (Petr 2026-11-12).
struct MacroCells: View {
    let macros: FoodSnapshot.Macros

    var body: some View {
        HStack(spacing: 0) {
            // Keto: net carbs against a limit (src/diet.js).
            cell(macros.carbs.net == true ? "Čisté sacharidy" : "Sacharidy", macros.carbs, Palette.carbs, first: true)
            Rectangle().fill(Palette.hairline).frame(width: 1)
            cell("Bílkoviny", macros.protein, Palette.protein)
            Rectangle().fill(Palette.hairline).frame(width: 1)
            cell("Tuky", macros.fat, Palette.fat)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    /// "of 330 g", "of max 66 g", "14 over 287 g".
    static func caption(eaten: Double, target: Double?, limit: Bool) -> String {
        guard let target else { return "" }
        let over = eaten.rounded() - target.rounded()
        if over >= 1 { return L10n.f("%@ navíc z %@ g", Fmt.int(over), Fmt.int(target)) }
        return L10n.f(limit ? "z max %@ g" : "z %@ g", Fmt.int(target))
    }

    private func cell(_ title: String, _ amount: FoodSnapshot.Amount, _ color: Color, first: Bool = false) -> some View {
        let limit = amount.limit == true
        let eaten = amount.eaten ?? 0
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) {
                Circle().fill(color).frame(width: 7, height: 7)
                Text(L10n.tr(title)).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
            }
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(verbatim: Fmt.int(eaten)).font(Typo.number(30)).foregroundStyle(Palette.ink)
                Text(verbatim: "g").font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .lineLimit(1).minimumScaleFactor(0.7)
            OverBar(eaten: eaten, target: amount.target, color: color, height: 4)
                // A limit ends in a tick.
                .overlay(alignment: .trailing) {
                    if limit, eaten <= (amount.target ?? 0) { Rectangle().fill(Palette.ink).frame(width: 2, height: 9) }
                }
            Text(verbatim: Self.caption(eaten: eaten, target: amount.target, limit: limit))
                .font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
        }
        .padding(.vertical, 16)
        .padding(.leading, first ? 0 : 14)
        .padding(.trailing, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr(title) + " " + Fmt.int(eaten) + " g, " + Self.caption(eaten: eaten, target: amount.target, limit: limit))
    }
}

/// A bar against a target; past it the target is the bar's first part and the
/// rest runs on in a lighter shade of the same colour, never red.
struct OverBar: View {
    let eaten: Double
    let target: Double?
    let color: Color
    var height: CGFloat = 4

    var body: some View {
        GeometryReader { geo in
            let w = Double(geo.size.width)
            let t = max(target ?? 0, 0)
            if t > 0, eaten > t {
                HStack(spacing: 2) {
                    Capsule().fill(color).frame(width: max(w * t / eaten - 2, 0))
                    Capsule().fill(color.opacity(0.4))
                }
            } else {
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.track)
                    Capsule().fill(color).frame(width: w * (t > 0 ? min(eaten / t, 1) : 0))
                }
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// "Vláknina 12 / 30 g" under the macros; sugar against its limit ("nejvýš 66 g").
struct FiberRow: View {
    var title = "Vláknina"
    let amount: FoodSnapshot.Amount
    var color: Color = Palette.green
    var limit = false

    init(title: String = "Vláknina", amount: FoodSnapshot.Amount, color: Color = Palette.green, limit: Bool = false) {
        self.title = title
        self.amount = amount
        self.color = color
        self.limit = limit
    }

    init(fiber: FoodSnapshot.Amount) {
        self.init(amount: fiber)
    }

    /// "12 / 30 g", or "41 / max 66 g" for a limit.
    static func text(eaten: Double, target: Double?, limit: Bool) -> String {
        guard let target else { return Fmt.int(eaten) + " g" }
        let separator = limit ? " / max " : " / "
        return Fmt.int(eaten) + separator + Fmt.int(target) + " g"
    }

    var body: some View {
        let eaten = amount.eaten ?? 0, target = amount.target ?? 30
        let over = limit && eaten > target
        HStack(spacing: 12) {
            Text(title).font(Typo.caption).foregroundStyle(Palette.muted).frame(width: 70, alignment: .leading)
            ProgressLine(fraction: eaten / max(target, 1), color: over ? Palette.rust : color, height: 3)
            Text(Self.text(eaten: eaten, target: amount.target, limit: limit))
                .font(Typo.number(16)).foregroundStyle(over ? Palette.rust : Palette.ink).lineLimit(1)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Pití: how much the drinks hydrate (coffee, beer… count less than water),
/// water at one tap and any other drink. A tap on the glass adds the first
/// favourite drink (with a way back), a tap on the number opens Pití dnes.
struct DrinksCard: View {
    @Environment(AppModel.self) private var model
    let water: FoodSnapshot.Water
    var size: WidgetSize = .medium
    /// The panel the card is on: on Jídlo the figure moves now and then, elsewhere once.
    var panel: WidgetPanel = .food
    /// On a panel (not while editing or in the gallery): the figure may move on its own.
    var live = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var other = false
    @State private var choosing = false
    @State private var pop = false
    /// The drink the glass just added, for "Vrátit".
    @State private var added: (id: Int?, text: String)?
    @State private var adds = 0
    @AppStorage(DrinkPrefs.shelfKey) private var shelf = ""
    @AppStorage(DrinkFigureKind.storageKey) private var figureRaw = DrinkFigureKind.fallback.rawValue
    @AppStorage(DrinkFigureKind.animateKey) private var animate = true

    private var figure: DrinkFigureKind { DrinkFigureKind.from(figureRaw) }

    private var idle: DrinkFigureIdle {
        if !live || !animate { return .off }
        return panel == .food ? .fidget : .once
    }

    /// The card's tab is open with nothing pushed over it (hidden tabs stay built).
    private var shown: Bool {
        let tab = panel.tab
        if model.tab != tab { return false }
        return model.paths[tab]?.isEmpty ?? true
    }
    private var target: Double { max(water.target ?? 2500, 1) }
    private var fraction: Double { (water.ml ?? 0) / target }
    private var reached: Bool { fraction >= 1 }

    /// "ještě 1,3 l do cíle", "cíl splněn".
    static func remaining(ml: Double, target: Double) -> String {
        ml >= target ? L10n.tr("cíl splněn") : L10n.f("ještě %@ do cíle", litres(target - ml))
    }

    /// "1,3 l", "1.3 L", or "44 fl oz" in imperial units (Fmt.litres).
    static func litres(_ ml: Double) -> String {
        Units.imperial ? Fmt.int(Units.volume(ml)) + " " + Units.volumeUnit : Fmt.litresText(ml)
    }

    /// The big number: litres, or fluid ounces in imperial units.
    private static func bigNumber(_ ml: Double) -> String {
        Units.imperial ? Fmt.int(Units.volume(ml)) : Fmt.decimal(ml / 1000)
    }

    private func amount(_ size: CGFloat) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(Self.bigNumber(water.ml ?? 0)).font(Typo.number(size)).foregroundStyle(Palette.ink)
            Text("/ " + Self.litres(target)).font(Typo.number(size / 2)).foregroundStyle(Palette.faint)
        }
    }

    @ViewBuilder private var drunkNote: some View {
        if let drunk = water.drunkMl, abs(drunk - (water.ml ?? 0)) >= 20 {
            Text(L10n.f("vypito %@", Self.litres(drunk))).font(Typo.caption).foregroundStyle(Palette.muted)
        }
    }

    var body: some View {
        if size == .small { compact } else { full }
    }

    /// The small widget: how much of the day's goal, without the buttons.
    private var compact: some View {
        Card {
            WidgetHeader(title: "Pití", color: Palette.blue)
            VStack(alignment: .leading, spacing: 4) {
                amount(30)
                Text(Fmt.int(fraction * 100) + Fmt.percentSign).font(.footnote.weight(.semibold)).foregroundStyle(Palette.blue)
            }
            ProgressLine(fraction: fraction, color: Palette.blue, height: 5)
        }
    }

    /// "1.5 of 2.6 L" over "1.1 L to go" (redesign J).
    private var amountText: some View { amountLines.modifier(DrinkGoalCardWords()) }

    private var amountLines: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(verbatim: Self.bigNumber(water.ml ?? 0)).font(Typo.number(44)).foregroundStyle(Palette.ink)
                Text(verbatim: L10n.f("z %@", Self.litres(target))).font(Typo.small).foregroundStyle(Palette.muted)
            }
            Text(verbatim: Self.remaining(ml: water.ml ?? 0, target: target)).font(Typo.small).foregroundStyle(Palette.muted)
            drunkNote
        }
        .lineLimit(1)
        // A narrow screen shrinks "1.5 of 2.5 L" rather than cutting it to "1… of 2…" (Astra check of 677).
        .minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    private var addButton: some View {
        Button { other = true } label: {
            Image(systemName: "plus").scaledFont(15, weight: .semibold, cap: .denseCap)
                .foregroundStyle(Palette.ink)
                .frame(width: 44, height: 44)
                .background(Palette.track, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Přidat pití")
    }

    /// On Food the card sits under its own section label, as in the concept;
    /// on another tab it carries its widget header.
    private var full: some View {
        VStack(alignment: .leading, spacing: 10) {
            if panel == .food { SectionTitle(text: "Pití").padding(.horizontal, 4) }
            fullCard
        }
    }

    private var fullCard: some View {
        Card {
            if panel != .food { WidgetHeader(title: "Pití a hydratace", color: Palette.blue) }
            HStack(alignment: .top, spacing: 14) {
                if figure == .line {
                    CardLink(bare: true) { DrinkHistoryView() } label: {
                        VStack(alignment: .leading, spacing: 10) {
                            amountText
                            ProgressLine(fraction: fraction, color: Palette.blue, height: 5)
                                .modifier(DrinkGoalHome(panel: panel, live: live))
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Otevře dnešní pití")
                } else {
                    DrinkFigure(kind: figure, fraction: fraction, size: 96, animate: animate, idle: idle, shown: shown)
                        .modifier(DrinkGoalHome(panel: panel, live: live))
                        .scaleEffect(pop ? 1.12 : 1)
                        .contentShape(Rectangle())
                        .onTapGesture { Task { await quickAdd() } }
                        .onLongPressGesture { choosing = true }
                        .accessibilityAddTraits(.isButton)
                        .accessibilityLabel(quickLabel)
                        .accessibilityAction { Task { await quickAdd() } }
                        .accessibilityAction(named: "Vybrat postavičku") { choosing = true }
                    CardLink(bare: true) { DrinkHistoryView() } label: { amountText.padding(.top, 14) }
                        .buttonStyle(.plain)
                        .accessibilityHint("Otevře dnešní pití")
                }
                addButton
            }
            if let added {
                HStack(spacing: 10) {
                    Image(systemName: "checkmark").scaledFont(14, weight: .bold).foregroundStyle(Palette.blue)
                    Text(added.text).font(Typo.small).foregroundStyle(Palette.ink)
                    Spacer(minLength: 6)
                    if let id = added.id {
                        Button("Vrátit") {
                            withMotion(.easeOut(duration: 0.2)) { self.added = nil }
                            Task { _ = await model.deleteDrink(id: id) }
                        }
                        .font(Typo.bodyStrong).foregroundStyle(Palette.blue)
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 11)
                .background(Palette.blue.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .motionTransition(.opacity.combined(with: .move(edge: .top)))
            }
            // Horko: today's ride or run outdoors on a hot day (src/heat-advice.js); the goal stays as it is.
            if let heat = water.heat { HeatLine(text: heat, compact: true) }
            DrinkPresetRow(add: { ml, kind in await addWithUndo(ml: ml, kind: kind) })
        }
        .sensoryFeedback(.impact(weight: .light), trigger: adds)
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.6), value: water.ml)
        .onChange(of: reached) { _, now in
            // The lively figures jump themselves at the goal.
            guard now, animate, !reduceMotion, !figure.lively else { return }
            withMotion(.spring(response: 0.3, dampingFraction: 0.45)) { pop = true }
            withMotion(.spring(response: 0.4, dampingFraction: 0.6).delay(0.35)) { pop = false }
        }
        .sensoryFeedback(.success, trigger: reached) { _, now in now }
        // Taken back in the celebration.
        .onChange(of: DrinkGoalShow.shared.takenBack) { _, id in
            if let id, added?.id == id { withMotion(.easeOut(duration: 0.2)) { added = nil } }
        }
        .sheet(isPresented: $choosing) {
            SheetFrame(title: "Postavička pití") { DrinkFigurePicker() }
                .glassSheetBackground()
        }
        .sheet(isPresented: $other) { DrinkSheet { ml, kind in _ = await model.addDrink(ml: ml, kind: kind) } }
    }

    /// What the glass adds: the first favourite drink in its usual glass.
    private var quick: DrinkPreset? { DrinkPrefs.shelf(shelf).first }

    private var quickLabel: String {
        guard let q = quick else { return L10n.tr("Přidat pití") }
        return L10n.f("Přidat %@ %@", L10n.tr(q.label).inSentence, Units.volumeText(Double(q.ml)))
    }

    private func quickAdd() async {
        guard let q = quick else { other = true; return }
        await addWithUndo(ml: q.ml, kind: q.kind)
    }

    /// The glass and the favourite drinks both show "Přidáno" with "Vrátit" (audit F21).
    @discardableResult
    private func addWithUndo(ml: Int, kind: String) async -> Bool {
        let id = model.addDrinkForUndo(ml: ml, kind: kind)
        adds += 1
        let text = L10n.f("Přidáno: %@ %@", L10n.tr(DrinkKind.find(kind)?.label ?? kind).inSentence, Units.volumeText(Double(ml)))
        withMotion(.easeOut(duration: 0.2)) { added = (id, text) }
        let shown = adds
        // The favourite's button is free again at once; the line goes after 4 s, with VoiceOver after 20 s.
        Task {
            try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? 20 : 4))
            if adds == shown { withMotion(.easeOut(duration: 0.2)) { added = nil } }
        }
        return true
    }
}

/// "Káva 08:05, 200 ml → 180".
struct DrinkLine: View {
    let drink: FoodSnapshot.Drink

    var body: some View {
        let kind = DrinkKind.find(drink.kind)
        HStack(spacing: 10) {
            DrinkIcon(kind: kind, size: 13, cap: .denseCap).foregroundStyle(Palette.blue).frame(width: 20)
            Text(verbatim: L10n.tr(kind?.label ?? drink.kind)).font(Typo.small).foregroundStyle(Palette.secondary)
            if let t = drink.time { Text(ClockText.format(t)).font(Typo.tiny).foregroundStyle(Palette.faint) }
            if let app = drink.app { AppTag(name: app) }
            Spacer()
            Text(Units.volumeText(drink.ml)).font(Typo.number(16)).foregroundStyle(Palette.ink)
            if let h = drink.hydrationMl, let ml = drink.ml, abs(h - ml) >= 1 {
                Text("→ " + Fmt.int(Units.volume(h))).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .padding(.vertical, 8)
        .contentShape(Rectangle())
    }
}

/// One meal of the day: "Snídaně 120 / 430 kcal" and under it the carbs,
/// protein and fat against the meal's targets, each in its colour. A tap opens
/// the meal with every food's values.
extension FoodContent {
    /// The AI lookups and meal photos of this day still waiting to be added.
    private var pending: [PendingFood] { model.pendingFoods.filter { $0.day == food.date } }

    private func pendingRows(_ items: [PendingFood]) -> some View {
        ForEach(items) { item in
            PendingFoodRow(item: item, add: { adding = item }, discard: { model.removePendingFood(item.id) })
                .padding(.bottom, 12)
        }
    }
}

/// A food AI is looking up, or found, after "Co přidáme?" closed: under its
/// meal until "Přidat" (the amount screen, nothing is added on its own) or ✕.
struct PendingFoodRow: View {
    let item: PendingFood
    var add: () -> Void = {}
    var discard: () -> Void = {}

    var body: some View {
        HStack(spacing: 10) {
            switch item.state {
            case .looking:
                CoachDots(size: 6, spacing: 4)
                Text(item.query.map { L10n.f("Dohledávám „%@“…", $0) } ?? L10n.tr("AI čte fotku…"))
                    .font(Typo.small).foregroundStyle(Palette.secondary)
                Spacer(minLength: 0)
            case .found:
                Image(systemName: "sparkles").scaledFont(14, weight: .semibold).foregroundStyle(Palette.indigo)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                    Text(detail).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Spacer(minLength: 6)
                Button(action: add) {
                    Text("Přidat").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.onButton)
                        .padding(.horizontal, 14).frame(height: 32)
                        .tapTarget(width: 44, height: 32)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                closeButton
            case .missing:
                Image(systemName: "exclamationmark.circle").scaledFont(14, weight: .semibold).foregroundStyle(Palette.rust)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                    Text(item.message ?? "").font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(2)
                }
                Spacer(minLength: 6)
                closeButton
            }
        }
        .padding(.horizontal, 12).frame(minHeight: 52)
        .background(Palette.indigo.opacity(0.05), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(Palette.indigo.opacity(0.4), style: StrokeStyle(lineWidth: 1.2, dash: [5, 4]))
        }
    }

    private var closeButton: some View {
        Button(action: discard) {
            Image(systemName: "xmark").scaledFont(13, weight: .semibold).foregroundStyle(Palette.muted)
                .frame(width: 32, height: 32).tapTarget(width: 32, height: 32)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Zahodit")
    }

    /// "265 kcal, 100 g, dohledáno AI", or a photo's foods and their kcal.
    private var detail: String {
        if !item.items.isEmpty {
            let kcal = item.items.compactMap { $0.product.kcal(for: $0.amount) }.reduce(0, +)
            return L10n.plural("%lld položek na fotce", item.items.count) + ", " + Fmt.int(kcal) + " kcal"
        }
        guard let product = item.product else { return "" }
        let kcal = product.kcal(for: product.defaultAmount).map { Fmt.int($0) + " kcal" }
        let amount = product.perPortion ? L10n.tr("1 porce") : Fmt.int(product.defaultAmount) + " " + product.unit
        let source = item.query == nil ? L10n.tr("z fotky") : L10n.tr("dohledáno AI")
        return [kcal, amount, source].compactMap { $0 }.joined(separator: ", ")
    }
}

/// One meal of the day (redesign J): "Breakfast 07:40", its foods, "520 of
/// 600 kcal" and +, and under it the carbs, protein and fat against the meal's
/// targets in three columns. An empty meal shows its target ("0 / 630 kcal", Petr
/// 2026-11-16, 617 p8) and "Nothing yet". A tap opens the meal with every food.
struct MealRow: View {
    let meal: FoodSnapshot.Meal
    /// false without a day's target: only the name, the time and +.
    var showTargets = true
    /// In place of "Nothing yet": yesterday's same meal in one tap, then its Undo.
    enum Quick {
        case same(String, () -> Void)
        case undo(() -> Void)
    }
    var quick: Quick? = nil
    var add: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var typeSize

    private var empty: Bool { meal.entries.isEmpty }
    /// An empty meal still ahead shows the server's share of what is left
    /// (suggestion), so the open meals add up to "to go" (review 2026-11-25:
    /// 270 + 660 against 1 270 left); a meal with food keeps its target.
    private var goal: FoodSnapshot.Suggestion? { empty ? meal.suggestion ?? meal.target : meal.target ?? meal.suggestion }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                if let quick {
                    quickSummary(quick)
                } else {
                    CardLink(bare: true) { MealDetailView(type: meal.type) } label: { summary }
                        .buttonStyle(.plain)
                        .accessibilityValue(showTargets ? macrosSpoken : "")
                }
                addButton
            }
            if showTargets {
                CardLink(bare: true) { MealDetailView(type: meal.type) } label: {
                    HStack(alignment: .top, spacing: 14) {
                        column("Sacharidy", sum(\.carbs), goal?.carbs, Palette.carbs)
                        column("Bílkoviny", sum(\.protein), goal?.protein, Palette.protein)
                        column("Tuky", sum(\.fat), goal?.fat, Palette.fat)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // One link per meal for VoiceOver: the macros are read with the summary.
                .accessibilityHidden(true)
            }
        }
        .padding(.vertical, 14)
    }

    private var mealName: some View {
        Text(verbatim: L10n.tr(meal.label)).font(.body.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(1)
    }

    private var mealTime: some View {
        // A meal not logged yet sits at the time set in Jídla dne (concept: the meal moves on Food too).
        Text(ClockText.format(meal.entries.isEmpty ? MealTimes.chosen(meal.type) ?? meal.time : meal.time)).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).fixedSize()
    }

    /// The time drops under the name rather than cutting it.
    private var title: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 6) { mealName; mealTime }
            VStack(alignment: .leading, spacing: 1) { mealName; mealTime }
        }
    }

    /// The row with a link of its own: the name and the numbers still open the
    /// meal, only the link logs or takes back. In large text the numbers go under it.
    private func quickSummary(_ quick: Quick) -> some View {
        let large = typeSize >= .xxLarge
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: .center, spacing: 10))
        return layout {
            VStack(alignment: .leading, spacing: 2) {
                CardLink(bare: true) { MealDetailView(type: meal.type) } label: { title.contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityValue(quickSpoken)
                quickLink(quick)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            CardLink(bare: true) { MealDetailView(type: meal.type) } label: { numbers(large ? .leading : .trailing).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder private func quickLink(_ quick: Quick) -> some View {
        switch quick {
        case .same(let foods, let action):
            Button(action: action) {
                VStack(alignment: .leading, spacing: 2) {
                    quickLabel("Jako včera", "repeat")
                    Text(verbatim: foods).font(Typo.small).foregroundStyle(Palette.muted).lineLimit(2).multilineTextAlignment(.leading)
                }
                .frame(minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        case .undo(let action):
            VStack(alignment: .leading, spacing: 2) {
                // 44 pt to tap, reaching mostly down over the plain line of foods.
                Button(action: action) {
                    quickLabel("Vrátit", "arrow.uturn.backward")
                        .padding(.init(top: 4, leading: 0, bottom: 20, trailing: 16))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.init(top: -4, leading: 0, bottom: -20, trailing: -16))
                .zIndex(1)
                foodNames
            }
            .frame(minHeight: 44, alignment: .leading)
        }
    }

    private func quickLabel(_ title: String, _ symbol: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: symbol).font(.caption.weight(.semibold)).accessibilityHidden(true)
            Text(verbatim: L10n.tr(title)).font(Typo.small.weight(.medium)).lineLimit(1)
        }
        .foregroundStyle(Palette.green)
    }

    /// "0 / 480 kcal, Carbs 0 / 66 g…" on the name, as the numbers beside are the same link.
    private var quickSpoken: String {
        let kcal = Fmt.int(meal.kcal ?? 0) + (showTargets ? goal.map { " / " + Fmt.int($0.kcal) } ?? "" : "") + " kcal"
        return showTargets ? kcal + ", " + macrosSpoken : kcal
    }

    private var foodNames: some View {
        Text(empty ? L10n.tr("Zatím nic") : meal.entries.map(\.name).joined(separator: ", "))
            .font(Typo.small).foregroundStyle(Palette.muted).lineLimit(2)
    }

    private var summary: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                title
                foodNames
            }
            Spacer(minLength: 6)
            numbers()
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder private func numbers(_ side: HorizontalAlignment = .trailing) -> some View {
        if empty {
            // "0 / 670 kcal": the meal's goal, read as nothing of it eaten yet (617 p8).
            if showTargets, let goal { Text(verbatim: "0 / " + Fmt.int(goal.kcal) + " kcal").font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).fixedSize() }
        } else {
            VStack(alignment: side, spacing: 0) {
                Text(verbatim: Fmt.int(meal.kcal ?? 0)).font(Typo.number(26)).foregroundStyle(Palette.ink)
                if showTargets, let goal { Text(verbatim: L10n.f("z %@ kcal", Fmt.int(goal.kcal))).font(Typo.caption).foregroundStyle(Palette.muted) }
                else { Text(verbatim: "kcal").font(Typo.caption).foregroundStyle(Palette.muted) }
            }
            .lineLimit(1)
        }
    }

    private func column(_ title: String, _ eaten: Double, _ target: Double?, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                Circle().fill(color).frame(width: 6, height: 6)
                Text(L10n.tr(title)).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
            }
            OverBar(eaten: eaten, target: target, color: color, height: 3)
            (Text(verbatim: Fmt.int(eaten)).fontWeight(.semibold).foregroundColor(Palette.ink)
             + Text(verbatim: target.map { " / " + Fmt.int($0) + " g" } ?? " g").foregroundColor(Palette.muted))
                .font(Typo.caption.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// "Carbs 72 / 75 g, Protein 24 / 34 g, Fat 14 / 18 g".
    private var macrosSpoken: String {
        [("Sacharidy", sum(\.carbs), goal?.carbs), ("Bílkoviny", sum(\.protein), goal?.protein), ("Tuky", sum(\.fat), goal?.fat)]
            .map { L10n.tr($0.0) + " " + FiberRow.text(eaten: $0.1, target: $0.2, limit: false) }
            .joined(separator: ", ")
    }

    private func sum(_ key: KeyPath<FoodSnapshot.Entry, Double?>) -> Double {
        meal.entries.compactMap { $0[keyPath: key] }.reduce(0, +)
    }

    private var addButton: some View {
        Button(action: add) {
            Image(systemName: "plus").scaledFont(15, weight: .semibold, cap: .denseCap)
                .foregroundStyle(Palette.ink)
                .frame(width: 44, height: 44)
                .background(Palette.track, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(MealSlot.addText(meal.type))
    }
}

/// "Sacharidy 40 / 60 g" with a bar, for the carbs, protein and fat.
struct MacroBars: View {
    let carbs: Double
    let protein: Double
    let fat: Double
    let goal: FoodSnapshot.Suggestion?

    var body: some View {
        VStack(spacing: 5) {
            MacroBar(title: "Sacharidy", eaten: carbs, target: goal?.carbs, color: Palette.carbs)
            MacroBar(title: "Bílkoviny", eaten: protein, target: goal?.protein, color: Palette.protein)
            MacroBar(title: "Tuky", eaten: fat, target: goal?.fat, color: Palette.fat)
        }
    }
}

struct MacroBar: View {
    let title: String
    let eaten: Double
    let target: Double?
    let color: Color

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 5) {
                Circle().fill(color).frame(width: 6, height: 6)
                Text(title).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .frame(width: 84, alignment: .leading)
            ProgressLine(fraction: eaten / max(target ?? 1, 1), color: color, height: 4)
            Text(FiberRow.text(eaten: eaten, target: target, limit: false))
                .scaledFont(12, weight: .medium, cap: .denseCap).monospacedDigit().foregroundStyle(Palette.secondary)
                .frame(width: 72, alignment: .trailing)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr(title) + " " + FiberRow.text(eaten: eaten, target: target, limit: false))
    }
}

/// "Afternoon snack / 16:00, about 360 kcal" and "Add": the next meal on Food's Today card.
struct NextMealRow: View {
    let meal: FoodSnapshot.Meal
    let add: (FoodSnapshot.Meal) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    /// The meal plan says what it is (Screens/Household).
    private var planned: Bool { meal.recipe != nil || meal.simple != nil }

    private var detail: String {
        let dish: Double? = meal.recipe?.eatKcal ?? meal.simple?.kcal
        let exact: Double = dish ?? meal.suggestion?.kcal ?? 0
        let kcal = (exact / 10).rounded() * 10
        return [(MealTimes.chosen(meal.type) ?? meal.time).nilIfBlank.map(ClockText.format), L10n.f("kolem %@ kcal", Fmt.int(kcal))].compactMap { $0 }.joined(separator: ", ")
    }

    var body: some View {
        // Side by side, a long time ("4:00 odp.") takes a second line; at the largest text sizes the button goes under the text.
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 10) { label; button }
        } else {
            HStack(spacing: 10) { label.frame(maxWidth: .infinity, alignment: .leading); button }
        }
    }

    private var label: some View {
        HStack(spacing: 10) {
            if planned { FoodCluster(names: MealLook.foods(meal), size: 48) } else { FoodThumb(name: "") }
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: planned ? MealLook.title(meal) : meal.label).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                Text(verbatim: detail).scaledFont(13).foregroundStyle(Palette.muted)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var button: some View {
        Button { add(meal) } label: {
            Text("Přidat").scaledFont(15, weight: .bold).foregroundStyle(Palette.onButton)
                .lineLimit(1).fixedSize()
                .padding(.horizontal, 20).frame(minHeight: 44)
                .background(Palette.button, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: MealSlot.addText(meal.type)))
    }
}

/// "Meal reminders" on the Food page (b09, approved 2026-11-25): a new install
/// has the meal nudges off, so after the first logged meal the page offers
/// them once. Turn on and Not now both answer it for good (the switch in
/// Settings → Notifications is then set either way).
struct MealRemindersOffer: View {
    let today: TodaySnapshot?
    @State private var answered = false

    /// Not answered yet (the meals switch never set) and a meal logged today.
    /// Not with the sample data ("-demo"): its Food page is the screenshots' page.
    static func due(loggedToday: Bool, _ defaults: UserDefaults = .standard) -> Bool {
        loggedToday && defaults.object(forKey: Reminders.mealsKey) == nil && !ProcessInfo.processInfo.arguments.contains("-demo")
    }

    var body: some View {
        if !answered {
            VStack(alignment: .leading, spacing: 0) {
                Text("Připomínky jídla").font(.headline).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader)
                Text("Nejvýš 2 připomenutí, když jídlo chybí").font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
                Button { answer(true) } label: {
                    Text("Zapnout").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity, minHeight: 46).background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 16)
                Button { answer(false) } label: {
                    Text("Teď ne").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 46).background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 8)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
    }

    private func answer(_ on: Bool) {
        UserDefaults.standard.set(on, forKey: Reminders.mealsKey)
        withMotion { answered = true }
        guard on else { return }
        Task {
            // Notifications refused in iOS's question: the switch goes back off, as it really is.
            guard await Reminders.requestPermission() else {
                UserDefaults.standard.set(false, forKey: Reminders.mealsKey)
                return
            }
            if let today { await Reminders.reschedule(from: today) }
        }
    }
}
