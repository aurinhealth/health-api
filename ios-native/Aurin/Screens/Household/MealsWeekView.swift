import SwiftUI

/// Food → Meals this week (approved `household`): the week with its cook days,
/// the day's meals as capsules and the chosen one with what it gives.
struct MealsWeekView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var date = AppModel.localDate(Date())
    /// The day the page was drawn for.
    @State private var today = AppModel.localDate(Date())
    @State private var cooking: DishPick?
    @State private var away = false
    @State private var plan = MealPlanSettings()
    @State private var avoiding = false

    private var store: MealPlanStore { .shared }

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: L10n.tr("Jídla tento týden"),
                     info: ChromeAction(systemImage: "slider.horizontal.3", label: L10n.tr("Plán jídel")) { model.push(.mealPlan) }) {
            MealsWeekContent(store: store, date: $date, today: today, cook: { cooking = DishPick(date: date, meal: $0) }, resume: { cooking = DishPick(date: $0.date, meal: $0.meal, resume: true) }, editAway: { away = true }, editAvoid: editAvoid, problem: plan.problem,
                             retry: { await store.load(model, force: true) })
        }
        .task(id: model.dataRevision) {
            await store.load(model)
            await ShoppingStore.shared.load(model, plan: store)
            await ShoppingStore.shared.syncReminders(model)
        }
        // Left open over midnight: today is another day, on Monday another week.
        .onChange(of: scenePhase) { _, phase in
            let now = AppModel.localDate(Date())
            guard phase == .active, now != today else { return }
            if date == today || AppModel.monday(of: now) != AppModel.monday(of: today) { date = now }
            today = now
            Task {
                await store.load(model)
                await ShoppingStore.shared.load(model, plan: store)
            }
        }
        .fullScreenCover(item: $cooking) { pick in CookingScreen(date: pick.date, meal: pick.meal, resume: pick.resume) }
        .sheet(isPresented: $away) { AwaySheet(store: store) }
        .sheet(isPresented: $avoiding) {
            AvoidSheet(title: L10n.tr("Nejím"), chosen: plan.avoid, store: store) { next in
                await plan.save(avoid: next, model, store)
            } done: { await plan.confirmAvoid(model, store) }
        }
    }

    /// The saved list first: an empty one must never replace it.
    private func editAvoid() {
        Task {
            plan = MealPlanSettings()
            await plan.load(model, store: store)
            avoiding = plan.ready
        }
    }
}

/// A planned meal by its day and type.
struct DishPick: Identifiable, Hashable {
    let date: String
    let meal: String
    /// Back to what is on the stove.
    var resume = false
    var id: String { date + meal }
}

struct MealsWeekContent: View {
    @Environment(AppModel.self) private var model
    let store: MealPlanStore
    @Binding var date: String
    var today = AppModel.localDate(Date())
    var shopping: ShoppingStore = .shared
    var session: CookingNow = .shared
    /// The meal picked by a tap; until then the day's own first one.
    @State var picked: String? = nil
    var cook: (String) -> Void = { _ in }
    var resume: (CookSession) -> Void = { _ in }
    var editAway: () -> Void = {}
    var editAvoid: () -> Void = {}
    /// Why the list could not be opened or saved.
    var problem: String? = nil
    var retry: () async -> Void = {}

    private var day: FoodSnapshot? { store.day(date) }
    private var logged: (FoodSnapshot.Meal) -> Bool { MealPlanStore.isLogged }
    private var iAmAway: Bool { store.people.isAway(Eater.me, on: date) }
    private var cooksToday: Bool { store.cookDates.contains(date) }
    private var next: FoodSnapshot.Meal? { date == today ? day?.meals.first { !logged($0) && ($0.suggestion?.kcal ?? 0) > 0 } : nil }

    private var meal: FoodSnapshot.Meal? {
        guard let meals = day?.meals else { return nil }
        if let picked, let found = meals.first(where: { $0.type == picked }) { return found }
        if cooksToday { return meals.first { $0.type == "dinner" } }
        return next ?? meals.first { $0.recipe != nil } ?? meals.first
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            MealTitle(text: L10n.tr("Jídla tento týden"))
            strip
            if let week = store.week {
                if store.failed {
                    VStack(alignment: .leading, spacing: 0) {
                        tint(L10n.tr("Plán jídel"), L10n.tr("Jídla se nepodařilo načíst"), L10n.tr("Níže je poslední uložený týden."))
                        SoftButton(title: "Zkusit znovu") { Task { await retry() } }.padding(.horizontal, 18).padding(.bottom, 18)
                    }
                    .background(MealLook.mint, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                }
                if store.ended { disconnected }
                if week.cooking?.days == nil { setUp } else if week.avoidCheck == true { check } else { plan }
            } else if store.failed {
                RetryRow(message: "Jídla se nepodařilo načíst", retry: retry).padding(18).cardSurface(cornerRadius: 22)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            }
        }
        .padding(.top, 4)
        .onChange(of: date) { _, _ in picked = nil }
    }

    // MARK: The week

    private var days: [String] { store.week?.days.map(\.date) ?? (0..<7).compactMap { AppModel.shift(AppModel.monday(of: today), by: $0) } }

    private var strip: some View {
        let cooks = store.cookDates
        // Which pot each day eats from, so its days join into one capsule.
        var pot: [String: String] = [:]
        for cook in cooks { for day in store.batchDays(cook) { pot[day] = cook } }
        return HStack(spacing: 0) {
            ForEach(Array(days.enumerated()), id: \.element) { i, day in
                let on = day == date, group = pot[day]
                let first = i == 0 || pot[days[i - 1]] != group, last = i == days.count - 1 || pot[days[i + 1]] != group
                Button { withMotion(.snappy) { date = day } } label: {
                    dayCell(day, on: on, cooks: cooks.contains(day), pot: group != nil, first: first, last: last)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Fmt.weekdayDayMonth(day) + (cooks.contains(day) ? ", " + L10n.tr("Den vaření") : ""))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    /// One day of the strip; `pot`: it eats from a batch, `first` and `last` round the batch's capsule.
    private func dayCell(_ day: String, on: Bool, cooks: Bool, pot: Bool, first: Bool, last: Bool) -> some View {
        let quiet = pot ? MealLook.onMint : Palette.muted, plain = cooks ? MealLook.onMint : Palette.ink
        return VStack(spacing: 3) {
            Text(verbatim: Fmt.weekdayShort(day)).scaledFont(13, cap: .denseCap)
                .foregroundStyle(on ? Palette.onButton : quiet)
            Text(verbatim: Fmt.dayNumber(day)).font(Typo.number(23)).dynamicTypeSize(...DynamicTypeSize.denseCap)
                .foregroundStyle(on ? Palette.onButton : plain)
                .overlay(alignment: .bottom) {
                    if cooks, !on { Rectangle().fill(MealLook.onMint).frame(height: 1.5).offset(y: 2) }
                }
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity, minHeight: 56)
        .background { if on { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.button).padding(.horizontal, 2) } }
        .background {
            if pot {
                let left: CGFloat = first ? 18 : 0, right: CGFloat = last ? 18 : 0
                UnevenRoundedRectangle(topLeadingRadius: left, bottomLeadingRadius: left, bottomTrailingRadius: right, topTrailingRadius: right, style: .continuous)
                    .fill(MealLook.batch).padding(.leading, first ? 1.5 : 0).padding(.trailing, last ? 1.5 : 0)
            }
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder private var dayLine: some View {
        if iAmAway {
            MealHeading(L10n.tr("Mimo domov"))
        } else if cooksToday, let through = store.batchDays(date).last {
            let done = store.isDinnerCooked(date) || day?.meals.first { $0.type == "dinner" }.map(logged) == true
            let name = done ? L10n.tr("Večeře uvařená") : date == today ? L10n.tr("Dnes vaříš") : L10n.f("Vaření %@", Fmt.weekdayShort(date))
            if through == date { MealHeading(name) } else { MealHeading(name, L10n.f("Vystačí do oběda %@", Fmt.weekdayShort(through))) }
        } else if let target = day?.target {
            MealHeading(Fmt.weekdayDayMonthShort(date), Fmt.int(target) + " kcal")
        } else {
            MealHeading(Fmt.weekdayDayMonthShort(date))
        }
    }

    // MARK: The day

    /// The first open meal that wanted a recipe and has none.
    private var unmet: FoodSnapshot.Meal? { iAmAway || date < today ? nil : day?.meals.first { $0.noRecipe == true && !logged($0) } }

    @ViewBuilder private var plan: some View {
        if let unmet { noRecipe(unmet.type) } else { dayLine }
        if date == today, let now = session.session, !now.finished { CookingNowCard(session: now) { resume(now) } }
        if iAmAway {
            Button(action: editAway) {
                Text("Upravit dny mimo domov").scaledFont(16, weight: .medium).foregroundStyle(MealLook.onMint)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.plain)
            ForEach((day?.meals ?? []).filter { $0.type == "lunch" || $0.type == "dinner" }) { awayCard($0) }
        } else {
            capsules
            if let meal { MealCard(meal: meal, date: date, today: today, store: store, cook: { cook(meal.type) }) }
            ForEach((day?.workouts ?? []).filter { $0.fuel != nil && $0.status != "missed" }) { RideFuelCard(workout: $0, date: date, slots: day?.mealSlots) }
        }
        summary
    }

    private var capsules: some View {
        HStack(spacing: 8) {
            ForEach(day?.meals ?? []) { item in
                let on = item.type == meal?.type, done = logged(item), up = item.type == next?.type
                Button { withMotion(.snappy) { picked = item.type } } label: {
                    VStack(spacing: 2) {
                        Text(verbatim: MealLook.short(item.type)).scaledFont(12, weight: up ? .semibold : .regular, cap: .denseCap).foregroundStyle(up ? Palette.ink : Palette.secondary)
                        Text(verbatim: done ? Fmt.int(item.kcal) : MealLook.time(item)).scaledFont(15, weight: .semibold, cap: .denseCap)
                            .foregroundStyle(up ? MealLook.onMint : Palette.ink)
                        Spacer(minLength: 2)
                        FoodCluster(names: MealLook.foods(item), size: 48)
                            .overlay(alignment: .bottomTrailing) {
                                if done {
                                    Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(.white)
                                        .frame(width: 18, height: 18).background(Color(light: 0x1A6A50, dark: 0x2E9E78), in: Circle())
                                        .offset(x: 5, y: 3)
                                }
                            }
                    }
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .padding(.horizontal, 3).padding(.top, 13).padding(.bottom, 13)
                    .frame(maxWidth: .infinity).frame(height: 118)
                    .background(up ? MealLook.mint : Palette.card, in: Capsule())
                    .overlay { if on { Capsule().strokeBorder(Color(light: 0x1A5A45, dark: 0x97EFD0), lineWidth: 2) } }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel([L10n.tr(MealSlot.labels[item.type] ?? "Jídlo"), MealLook.title(item), done ? L10n.tr("Zapsáno") : MealLook.time(item)].filter { !$0.isEmpty }.joined(separator: ", "))
                .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
            }
        }
    }

    private func awayCard(_ item: FoodSnapshot.Meal) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: L10n.tr(MealSlot.labels[item.type] ?? "Jídlo")).font(Typo.body).foregroundStyle(Palette.muted)
            Text("Ty: mimo domov").scaledFont(16, weight: .semibold).foregroundStyle(Palette.secondary)
            let others = store.table.dropFirst().filter { !store.people.isAway($0.id, on: date) }
            if !others.isEmpty {
                HStack(spacing: 12) {
                    FoodCluster(names: MealLook.foods(item), size: 46)
                    Text(verbatim: others.map(\.name).joined(separator: ", ") + ": " + MealLook.title(item))
                        .scaledFont(16, weight: .medium).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .accessibilityElement(children: .combine)
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Tento týden"))
            VStack(alignment: .leading, spacing: 0) {
                let counts = store.counts
                Text(verbatim: counts.batches + counts.quick == 0 ? L10n.tr("Celý týden jednoduchá jídla") : L10n.plural("%lld vaření do zásoby", counts.batches) + ", " + L10n.plural("%lld rychlých receptů", counts.quick))
                    .scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                if !store.alone {
                    Text(verbatim: L10n.f("%@ obědů a večeří", store.mealCounts.map { $0.name + " " + String($0.meals) }.joined(separator: ", ")))
                        .scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
                }
                Rectangle().fill(Palette.hairline).frame(height: 1).padding(.top, 14)
                RouteButton(route: .shoppingList) {
                    HStack(spacing: 8) {
                        Text("Nákupní seznam").scaledFont(16).foregroundStyle(Palette.ink)
                        Spacer(minLength: 8)
                        if shopping.answer != nil { Text(verbatim: L10n.f("ještě %@", String(shopping.left))).font(Typo.body).foregroundStyle(Palette.muted) }
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                    }
                    .frame(minHeight: 50).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 18).padding(.top, 16).padding(.bottom, 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
        .padding(.top, 6)
    }

    // MARK: Before the plan

    private func tint(_ label: String, _ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(verbatim: label).scaledFont(13, weight: .semibold).foregroundStyle(MealLook.onMint)
            Text(verbatim: title).scaledFont(18, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: text).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading)
    }

    private func notice(_ title: String, _ text: String, button: String, action: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            tint(L10n.tr("Plán jídel"), title, text)
            if let problem { Text(verbatim: problem).scaledFont(14).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 18).padding(.bottom, 12) }
            PrimaryButton(title: button, action: action).padding(.horizontal, 18).padding(.bottom, 18)
        }
        .background(MealLook.mint, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private var disconnected: some View {
        notice(L10n.tr("Účty už nejsou propojené"), L10n.tr("Společný plán skončil pro oba. Porce teď počítáme jen pro lidi v tvém plánu jídel."), button: L10n.tr("Rozumím")) { store.setEnded(false) }
    }

    private func noRecipe(_ type: String) -> some View {
        let text = switch type {
        case "breakfast": "Žádný recept na snídani neodpovídá tomu, co nejíš. Dej si jednoduché jídlo, nebo uprav seznam."
        case "lunch": "Žádný recept na oběd neodpovídá tomu, co nejíš. Dej si jednoduché jídlo, nebo uprav seznam."
        default: "Žádný recept na večeři neodpovídá tomu, co nejíš. Dej si jednoduché jídlo, nebo uprav seznam."
        }
        return notice(L10n.tr("Žádný recept nevyhovuje"), L10n.tr(text), button: L10n.tr("Co nejím"), action: editAvoid)
    }

    @ViewBuilder private var check: some View {
        notice(L10n.tr("Zkontroluj, co nejíš"), L10n.tr("Pozastavení zdravotních dat tenhle seznam smazalo. Recepty naplánujeme, až ho zkontroluješ."),
               button: L10n.tr("Zkontrolovat seznam"), action: editAvoid)
        capsules.disabled(true).opacity(0.45).accessibilityHidden(true)
    }

    @ViewBuilder private var setUp: some View {
        notice(L10n.tr("Zatím nemáš naplánovaná jídla"), L10n.tr("Vyber si jídla a pro koho vaříš."), button: L10n.tr("Nastavit plán jídel")) { model.push(.mealPlanSetup) }
        capsules.disabled(true).opacity(0.45).accessibilityHidden(true)
    }
}

/// The chosen meal: its plate, name, numbers and what to do with it.
struct MealCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    let meal: FoodSnapshot.Meal
    let date: String
    let today: String
    let store: MealPlanStore
    var cook: () -> Void = {}

    private var done: Bool { MealPlanStore.isLogged(meal) }
    private var dish: PlannedDish? { meal.recipe }
    private var kcal: Double? { done ? meal.kcal : dish?.eatKcal ?? meal.simple?.kcal }
    private var goal: Double? { meal.target?.kcal ?? meal.suggestion?.kcal }

    private var heading: String {
        let name = L10n.tr(MealSlot.labels[meal.type] ?? "Jídlo")
        if done { return L10n.f("%@, zapsáno", name) }
        let next = store.day(date)?.meals.first { !MealPlanStore.isLogged($0) && ($0.suggestion?.kcal ?? 0) > 0 }
        return date == today && next?.type == meal.type ? L10n.f("%@, teď na řadě", name) : name
    }

    private var detail: String {
        if done { return meal.entries.map { [$0.name, $0.amount].compactMap { $0 }.joined(separator: " ") }.joined(separator: ", ") }
        if let dish {
            if let batch = dish.batch, batch.leftover == true {
                let from = L10n.f("Uvařené %@", Fmt.weekdayShort(batch.cook))
                return dish.freshSide == true ? from + ", " + L10n.tr("čerstvá příloha") : from
            }
            let servings = L10n.plural("%lld porcí", store.batch(dish, date: date, meal: meal.type).plates)
            return dish.minutes.map { servings + ", " + Fmt.duration($0) } ?? servings
        }
        return meal.simple?.foods.map { $0.name + " " + Fmt.int($0.grams) + " " + ($0.unit ?? "g") }.joined(separator: ", ") ?? ""
    }

    private var opens: Bool { dish != nil || meal.simple != nil && !done }

    var body: some View {
        // The whole card opens the meal, also from its own button.
        RouteCard(route: .plannedMeal(date, meal.type)) { open in card(open) }
    }

    private func card(_ open: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 8) {
                        Text(verbatim: heading).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                        Spacer(minLength: 8)
                        Text(verbatim: MealLook.time(meal)).font(Typo.body).foregroundStyle(Palette.muted)
                        if opens { Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted) }
                    }
                    .frame(minHeight: 28)
                    let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .center, spacing: 14))
                    layout {
                        DishPlate(names: MealLook.foods(meal))
                        VStack(alignment: .leading, spacing: 6) {
                            Text(verbatim: MealLook.title(meal).nilIfBlank ?? L10n.tr("Zatím bez jídla")).font(Typo.heading(25, relativeTo: .title2)).foregroundStyle(Palette.ink)
                            if !detail.isEmpty { Text(verbatim: detail).scaledFont(14).foregroundStyle(Palette.muted) }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if let kcal {
                        HStack(alignment: .lastTextBaseline, spacing: 6) {
                            Text(verbatim: Fmt.int(kcal)).font(Typo.number(37)).foregroundStyle(Palette.ink)
                            Text(verbatim: goal.map { L10n.f("z %@ kcal", Fmt.int($0)) } ?? "kcal").scaledFont(15).foregroundStyle(Palette.secondary)
                        }
                        .padding(.bottom, Typo.numberTrim(37))
                    }
                    MacroLine(carbs: done ? sum(\.carbs) : dish?.eatCarbs ?? meal.simple?.carbs, protein: done ? sum(\.protein) : dish?.eatProtein ?? meal.simple?.protein,
                              fat: done ? sum(\.fat) : dish?.eatFat ?? meal.simple?.fat)
                }
                .multilineTextAlignment(.leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!opens)
            if let reason = dish?.portion?.reason, !done { Text(verbatim: reason).scaledFont(13).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true) }
            buttons(open).padding(.top, 4)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    private func sum(_ key: KeyPath<FoodSnapshot.Entry, Double?>) -> Double { meal.entries.compactMap { $0[keyPath: key] }.reduce(0, +) }

    @ViewBuilder private func buttons(_ open: @escaping () -> Void) -> some View {
        if done {
            if dish != nil { SoftButton(title: "Zobrazit recept", action: open) }
        } else if let dish {
            HStack(spacing: 8) {
                if dish.batch?.leftover == true || store.isCooked(date, dish) {
                    SoftButton(title: "Zobrazit recept", action: open)
                    SoftButton(title: "Zapsat", strong: true) { store.log(model, meal, date: date) }
                } else {
                    SoftButton(title: "Vařit", strong: true, action: cook)
                    SoftButton(title: "Zapsat") { store.log(model, meal, date: date) }
                }
            }
        } else if meal.simple != nil {
            HStack(spacing: 8) {
                SoftButton(title: "Podrobnosti", action: open)
                SoftButton(title: "Zapsat", strong: true) { store.log(model, meal, date: date) }
            }
        }
    }
}

/// The dish on the stove, on the plan while its screen is closed.
struct CookingNowCard: View {
    let session: CookSession
    let open: () -> Void

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Právě vaříš").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Text(verbatim: session.step < 0 ? L10n.tr("Suroviny") : L10n.f("Krok %1$@ z %2$@", String(session.step + 1), String(session.guide.steps.count)))
                        .font(Typo.body).foregroundStyle(Palette.secondary)
                }
                if !session.timers.isEmpty {
                    FlowLayout(spacing: 8) { ForEach(session.timers) { TimerChip(timer: $0, now: context.date) } }
                }
                PrimaryButton(title: L10n.tr("Pokračovat"), action: open)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(MealLook.mint, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }
}

struct TimerChip: View {
    let timer: CookTimer
    let now: Date

    static func clock(_ seconds: Double) -> String {
        let s = Int(seconds.rounded(.up))
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }

    var body: some View {
        Text(verbatim: timer.label + " " + (timer.isDone(now) ? L10n.tr("Hotovo") : Self.clock(timer.remaining(now))))
            .font(.subheadline.weight(.semibold).monospacedDigit()).foregroundStyle(MealLook.onMint)
            .padding(.horizontal, 14).frame(minHeight: 40)
            .background(Palette.card, in: Capsule())
    }
}

/// What to eat and drink on the day's ride or run, and one tap to log it.
struct RideFuelCard: View {
    @Environment(AppModel.self) private var model
    let workout: FoodWorkout
    let date: String
    var slots: [String]? = nil
    @AppStorage private var kept: String

    init(workout: FoodWorkout, date: String, slots: [String]? = nil) {
        self.workout = workout
        self.date = date
        self.slots = slots
        _kept = AppStorage(wrappedValue: "", "rideFuel." + date + "." + workout.id)
    }

    private var hours: Double { (workout.minutes ?? 0) / 60 }
    private var logged: Bool { !kept.isEmpty }

    var body: some View {
        if let fuel = workout.fuel {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(verbatim: workout.title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(2)
                    Spacer(minLength: 8)
                    Text(verbatim: [ClockText.format(workout.time), workout.minutes.map { Fmt.duration(Int($0)) }].compactMap { $0 }.joined(separator: ", "))
                        .font(Typo.body).foregroundStyle(Palette.muted).layoutPriority(1)
                }
                if let kcal = fuel.eatKcalPerHour { row("Jez", kcal, "kcal/h", Palette.green) }
                if let carbs = fuel.carbsPerHour { row("Sacharidy", carbs, "g/h", Palette.carbs) }
                if let drink = fuel.drinkMlPerHour { row("Pij", drink, "ml/h", MealLook.person(1)) }
                if logged {
                    Button(action: undo) {
                        Label("Zapsáno", systemImage: "checkmark").scaledFont(16, weight: .semibold).foregroundStyle(MealLook.onMint)
                            .frame(maxWidth: .infinity, minHeight: 46).background(MealLook.mint, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Klepnutím vrátíš zpět"))
                } else {
                    SoftButton(title: "Zapsat jídlo na trénink", action: log).disabled(model.demo)
                }
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
    }

    private func row(_ title: String, _ target: Double, _ unit: String, _ color: Color) -> some View {
        VStack(spacing: 5) {
            HStack {
                Text(verbatim: L10n.tr(title)).scaledFont(15).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Text(verbatim: L10n.f("%1$@ z %2$@ %3$@", logged ? Fmt.int(target) : "0", Fmt.int(target), unit)).scaledFont(15).foregroundStyle(Palette.secondary)
            }
            ProgressLine(fraction: logged ? 1 : 0, color: color, height: 6)
        }
        .accessibilityElement(children: .combine)
    }

    private func log() {
        guard let fuel = workout.fuel else { return }
        var food: Int?, drink: Int?
        if let perHour = fuel.carbsPerHour, hours > 0 {
            let carbs = (perHour * hours).rounded()
            var product = FoodProduct(name: L10n.tr("Jídlo na trénink"), calories_100g: carbs * 4, protein_100g: 0, carbs_100g: carbs, fat_100g: 0, nutrition_basis: "portion")
            product.source = "composed"
            food = model.loggedFood(product: product, amount: 1, meal: slot, day: date)
        }
        if let perHour = fuel.drinkMlPerHour, hours > 0 { drink = model.addDrinkForUndo(ml: Int((perHour * hours / 50).rounded() * 50), kind: "water", day: date) }
        kept = [food, drink].map { $0.map { String($0) } ?? "" }.joined(separator: ",")
    }

    private func undo() {
        let ids = kept.split(separator: ",", omittingEmptySubsequences: false).map { Int($0) }
        kept = ""
        Task {
            if let id = ids.first ?? nil { _ = await model.deleteFood(id: id, day: date) }
            if ids.count > 1, let id = ids[1] { _ = await model.deleteDrink(id: id, day: date) }
        }
    }

    /// The meal at the workout's time.
    private var slot: String {
        let parts = workout.time.split(separator: ":").compactMap { Int($0) }
        let at = Calendar.current.date(bySettingHour: parts.first ?? 17, minute: parts.count > 1 ? parts[1] : 0, second: 0, of: Date()) ?? Date()
        return MealSlot.now(at, slots: slots)
    }
}
