import SwiftUI

/// Jídlo → Týden (food version, Petr 2026-11-29): the next seven days of the
/// meal plan, a day under another. A day you cook on says what to cook and
/// for how many days (src/meal-plan.js cookPeriod); each meal shows its dish.
/// Read as the Food screen of each day, so it always matches it.
struct WeekMealsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var days: [FoodSnapshot] = []
    @State private var householdInfo: HouseholdInfo?
    @State private var failed = false
    @AppStorage(WorkoutTimes.key) private var workoutTimes = ""
    private var localHousehold: LocalHouseholdStore { .shared }

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Týden", back: { dismiss() })
                    if !days.isEmpty {
                        topHouseholdCard.padding(.top, 14)
                        shoppingRow.padding(.top, 10)
                    }
                    // The settings the plan follows (Petr 2026-11-29: hard to find in Settings).
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            pill("Domácnost a jídla") { MealSlotsSettingsView() }
                            pill("Nejím") { AvoidSettingsView() }
                        }
                    }
                    .padding(.top, 12)
                    FoodPlanNote(plan: days.first?.plan) { days = []; await load() }.padding(.top, 12)
                    if days.isEmpty {
                        Group {
                            if failed { Text("Plán teď nejde načíst.").font(Typo.small).foregroundStyle(Palette.muted) } else { ProgressView() }
                        }
                        .frame(maxWidth: .infinity).padding(.top, 40)
                    }
                    ForEach(days, id: \.date) { day in
                        SectionLabel(text: Fmt.weekdayDayMonth(day.date)).padding(.top, 24).padding(.horizontal, 4)
                        dayCard(day)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Týden", pinTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task { await load() }
    }

    private var summaryNamesLine: String {
        var names: [String] = [HouseholdState.shared.household?.me.name ?? L10n.tr("Ty")]
        if let partners = householdInfo?.partners, !partners.isEmpty {
            names.append(contentsOf: partners.map(\.name))
        } else if let hh = HouseholdState.shared.household, !hh.partners.isEmpty {
            names.append(contentsOf: hh.partners.map(\.name))
        }
        names.append(contentsOf: localHousehold.activeMembers.map(\.name))
        if names.count == 1, let count = days.first?.household, count > 1 {
            return L10n.f("Vaříš pro %lld lidi", count)
        }
        return L10n.f("Vaříš pro: %@", names.joined(separator: " + "))
    }

    private var peopleNamesOnly: String {
        var names: [String] = [HouseholdState.shared.household?.me.name ?? L10n.tr("Ty")]
        if let partners = householdInfo?.partners, !partners.isEmpty {
            names.append(contentsOf: partners.map(\.name))
        } else if let hh = HouseholdState.shared.household, !hh.partners.isEmpty {
            names.append(contentsOf: hh.partners.map(\.name))
        }
        names.append(contentsOf: localHousehold.activeMembers.map(\.name))
        if names.count == 1, let count = days.first?.household, count > 1 {
            return L10n.f("%lld lidé", count)
        }
        return names.joined(separator: " + ")
    }

    private var topHouseholdCard: some View {
        NavigationLink { MealSlotsSettingsView() } label: {
            HStack(spacing: 12) {
                SettingsIcon(systemImage: householdInfo?.linked == true ? "person.2.fill" : "fork.knife", color: Palette.green, disc: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: summaryNamesLine).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    if let often = householdInfo?.cookOften ?? HouseholdState.shared.household?.cookOften {
                        HStack(spacing: 4) {
                            Text(MealSlotsSettingsView.cookLabel(often))
                            if householdInfo?.linked == true {
                                Text(verbatim: "·")
                                Text("Propojený jídelníček")
                            }
                        }
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                    } else {
                        Text("Upravit domácnost a porce").font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .cardSurface(cornerRadius: 22)
        }
        .buttonStyle(.plain)
    }

    private var shoppingRow: some View {
        let context = shoppingContext
        return NavigationLink {
            ShoppingListView(
                items: context.items,
                mealsCount: context.mealsCount,
                dateRangeText: context.dateRangeText,
                peopleSummary: context.peopleSummary,
                shoppingKeyOverride: context.shoppingKey
            )
        } label: {
            HStack(spacing: 12) {
                SettingsIcon(systemImage: "basket.fill", color: Palette.amber, disc: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Nákupní seznam").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Text(verbatim: context.subtitle).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .cardSurface(cornerRadius: 22)
        }
        .buttonStyle(.plain)
    }

    private func pill<Destination: View>(_ title: LocalizedStringKey, @ViewBuilder _ destination: @escaping () -> Destination) -> some View {
        NavigationLink { destination() } label: {
            HStack(spacing: 6) {
                Text(title)
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold)
            }
            .linkPill()
        }
        .buttonStyle(.plain)
    }

    private struct ShoppingContext {
        let items: [ShoppingItem]
        let mealsCount: Int
        let dateRangeText: String
        let peopleSummary: String
        let subtitle: String
        let shoppingKey: String
    }

    /// What the coming cooking needs: each dish not cooked yet, scaled by
    /// everyone eating at home (linked partner + local non-Aurin members + user)
    /// across every day it covers.
    private var shoppingContext: ShoppingContext {
        let today = AppModel.localDate(Date())
        let activeLocal = localHousehold.activeMembers
        struct DishAcc {
            let id: String
            let daysCount: Int
            var dayBaseServings: [Double]
            var dayCarbServings: [Double]
            let defaultDayServings: Double
        }
        var dishes: [String: DishAcc] = [:]
        var order: [String] = []
        var cookDates: [String] = []
        var mealsCount = 0

        for day in days {
            let fallbackCount = max(1, day.household ?? 1)
            for meal in day.meals {
                guard let recipe = meal.recipe else { continue }
                let cook = recipe.batch?.cook ?? day.date
                guard cook >= today else { continue }
                mealsCount += 1
                cookDates.append(cook)
                let key = recipe.id + ":" + (recipe.batch?.from ?? day.date)
                let eaters = RecipePortion.eaters(
                    meName: HouseholdState.shared.household?.me.name ?? L10n.tr("Ty"),
                    myPortion: recipe.portion,
                    partners: recipe.partnerPortions ?? [],
                    localMembers: activeLocal,
                    fallbackHouseholdCount: fallbackCount
                )
                let baseForDay = eaters.map(\.baseFactor).reduce(0, +)
                let carbForDay = eaters.map(\.carbFactor).reduce(0, +)
                let partnerDefaultCount = recipe.partnerPortions?.count ?? max(0, fallbackCount - 1)
                let defaultDay = 1.0 + Double(partnerDefaultCount) + activeLocal.map(\.effectiveFactor).reduce(0, +)

                if dishes[key] == nil {
                    dishes[key] = DishAcc(id: recipe.id, daysCount: recipe.batch?.days ?? 1, dayBaseServings: [], dayCarbServings: [], defaultDayServings: defaultDay)
                    order.append(key)
                }
                dishes[key]?.dayBaseServings.append(baseForDay)
                dishes[key]?.dayCarbServings.append(carbForDay)
            }
        }

        var items: [ShoppingItem] = []
        for key in order {
            guard let dish = dishes[key] else { continue }
            let rest = Double(max(0, dish.daysCount - dish.dayBaseServings.count))
            let servings = dish.dayBaseServings.reduce(0, +) + rest * dish.defaultDayServings
            let carb = dish.dayCarbServings.reduce(0, +) + rest * dish.defaultDayServings
            if let i = items.firstIndex(where: { $0.id == dish.id }) {
                items[i].servings += servings
                items[i].carb += carb
            } else {
                items.append(ShoppingItem(id: dish.id, servings: servings, carb: carb))
            }
        }

        let sortedDates = cookDates.sorted()
        let rangeText: String
        if let first = sortedDates.first, let last = sortedDates.last {
            rangeText = first == last ? Fmt.dayMonthShort(first) : "\(Fmt.dayMonthShort(first))–\(Fmt.dayMonthShort(last))"
        } else if let firstDay = days.first?.date, let lastDay = days.last?.date {
            rangeText = "\(Fmt.dayMonthShort(firstDay))–\(Fmt.dayMonthShort(lastDay))"
        } else {
            rangeText = ""
        }

        let peopleText = peopleNamesOnly
        let posix = Locale(identifier: "en_US_POSIX")
        let keyParts = [
            days.first?.date ?? today,
            items.map { $0.id + ":" + String(format: "%.1f", locale: posix, $0.servings) }.joined(separator: ",")
        ]
        let shoppingKey = String(keyParts.joined(separator: "/").prefix(240))
        let subtitle = items.isEmpty
            ? L10n.tr("Na příští vaření zatím nic")
            : (rangeText.isEmpty ? peopleText : "\(rangeText) · \(peopleText)")
        return ShoppingContext(items: items, mealsCount: mealsCount, dateRangeText: rangeText, peopleSummary: peopleText, subtitle: subtitle, shoppingKey: shoppingKey)
    }

    private var shopping: [ShoppingItem] { shoppingContext.items }

    /// The dishes cooked on this day, each once: what the batch covers.
    private func cooking(on date: String) -> [LibraryRecipe] {
        var seen = Set<String>()
        return days.flatMap { $0.meals.compactMap(\.recipe) }
            .filter { $0.batch?.cook == date && seen.insert($0.id).inserted }
    }

    private func workoutsFor(_ day: FoodSnapshot, between meals: [FoodSnapshot.Meal], before index: Int) -> [FoodWorkout] {
        let list = day.workouts ?? []
        let wTime = { (w: FoodWorkout) in WorkoutTimes.time(workoutTimes, date: day.date, workout: w) }
        let mTime = { (m: FoodSnapshot.Meal) in m.entries.isEmpty ? (MealTimes.chosen(m.type) ?? m.time) : m.time }
        let from = index > 0 ? mTime(meals[index - 1]) : nil
        let to = index < meals.count ? mTime(meals[index]) : nil
        return list.filter { w in
            let t = wTime(w)
            return (from.map { t >= $0 } ?? true) && (to.map { t < $0 } ?? true)
        }
        .sorted { wTime($0) < wTime($1) }
    }

    private func dayCard(_ day: FoodSnapshot) -> some View {
        let cook = cooking(on: day.date)
        let meals = day.meals.filter { $0.recipe != nil }
        let activeLocal = localHousehold.activeMembers
        let allMealPairs = day.meals.map { m in
            (name: m.label, time: m.entries.isEmpty ? (MealTimes.chosen(m.type) ?? m.time) : m.time)
        }
        return VStack(alignment: .leading, spacing: 0) {
            if !cook.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Vaříš").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    ForEach(cook) { recipe in
                        let eaters = RecipePortion.eaters(
                            meName: HouseholdState.shared.household?.me.name ?? L10n.tr("Ty"),
                            myPortion: recipe.portion,
                            partners: recipe.partnerPortions ?? [],
                            localMembers: activeLocal,
                            fallbackHouseholdCount: max(1, day.household ?? 1)
                        )
                        let totalServings = eaters.map(\.baseFactor).reduce(0, +) * Double(recipe.batch?.days ?? 1)
                        HStack(spacing: 12) {
                            Text(verbatim: recipe.title + ", " + RecipePortion.servingsFormatted(totalServings))
                                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 8)
                            NavigationLink { RecipeDetailView(row: recipe, cook: true) } label: {
                                CookPill()
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.vertical, 14)
                if !meals.isEmpty || !(day.workouts ?? []).isEmpty { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            ForEach(Array(meals.enumerated()), id: \.element.id) { index, meal in
                let beforeWorkouts = workoutsFor(day, between: meals, before: index)
                if !beforeWorkouts.isEmpty {
                    ForEach(beforeWorkouts) { workout in
                        let wTime = WorkoutTimes.time(workoutTimes, date: day.date, workout: workout)
                        let rel = FoodWorkoutTimeline.relation(workoutTime: wTime, durationMinutes: workout.minutes, meals: allMealPairs)
                        FoodWorkoutRow(workout: workout, date: day.date, mealBefore: rel.beforeMeal, mealAfter: rel.afterMeal, indented: true)
                            .padding(.vertical, 8)
                    }
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                }
                if let recipe = meal.recipe {
                    NavigationLink { RecipeDetailView(row: recipe, meal: meal.type) } label: {
                        // The same type as the recipe in a Food cell (MealRecipe): name, then kcal.
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: meal.label + ", " + ClockText.format(meal.time)).font(Typo.caption).foregroundStyle(Palette.muted)
                            Text(verbatim: recipe.title).font(Typo.body).foregroundStyle(Palette.ink)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            if let kcal = recipe.portion?.kcal ?? recipe.kcal {
                                Text(verbatim: Fmt.int(kcal) + " kcal").font(Typo.small).foregroundStyle(Palette.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if index < meals.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                }
            }
            if !meals.isEmpty {
                let trailingWorkouts = workoutsFor(day, between: meals, before: meals.count)
                if !trailingWorkouts.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    ForEach(trailingWorkouts) { workout in
                        let wTime = WorkoutTimes.time(workoutTimes, date: day.date, workout: workout)
                        let rel = FoodWorkoutTimeline.relation(workoutTime: wTime, durationMinutes: workout.minutes, meals: allMealPairs)
                        FoodWorkoutRow(workout: workout, date: day.date, mealBefore: rel.beforeMeal, mealAfter: rel.afterMeal, indented: true)
                            .padding(.vertical, 8)
                    }
                }
            } else if let allWorkouts = day.workouts, !allWorkouts.isEmpty {
                ForEach(allWorkouts) { workout in
                    let wTime = WorkoutTimes.time(workoutTimes, date: day.date, workout: workout)
                    let rel = FoodWorkoutTimeline.relation(workoutTime: wTime, durationMinutes: workout.minutes, meals: allMealPairs)
                    FoodWorkoutRow(workout: workout, date: day.date, mealBefore: rel.beforeMeal, mealAfter: rel.afterMeal, indented: true)
                        .padding(.vertical, 8)
                }
            }
            if meals.isEmpty && cook.isEmpty && (day.workouts ?? []).isEmpty {
                Text("Na tenhle den žádný recept.").font(Typo.small).foregroundStyle(Palette.muted).padding(.vertical, 14)
            }
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func load() async {
        let today = AppModel.localDate(Date())
        do {
            let res = try await model.api.foodWeekPlan(date: today)
            if Task.isCancelled { return }
            days = res.days
            householdInfo = res.householdInfo
            failed = res.days.isEmpty
            await HouseholdState.shared.refresh(api: model.api, demo: model.demo)
        } catch {
            if Task.isCancelled { return }
            failed = days.isEmpty
        }
    }
}

/// Food version: why the plan holds back (W1 to W3) and "Skip this week" for a
/// losing goal (src/deficit-guard.js). Nothing without either.
struct FoodPlanNote: View {
    @Environment(AppModel.self) private var model
    let plan: FoodSnapshot.Plan?
    let changed: () async -> Void
    @State private var busy = false

    var body: some View {
        let skipped = plan?.skipWeek == true
        if let plan, plan.note != nil || plan.skipWeek != nil {
            VStack(alignment: .leading, spacing: 10) {
                if let note = plan.note {
                    Text(verbatim: note).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if skipped {
                    Text("Tento týden plán drží udržování.").font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if plan.skipWeek != nil {
                    Button {
                        busy = true
                        Task {
                            try? await model.api.skipFoodWeek(!skipped)
                            await changed()
                            busy = false
                        }
                    } label: {
                        Group {
                            if skipped { Text("Zpět k cíli") } else { Text("Tento týden vynechat") }
                        }
                        .linkPill()
                    }
                    .buttonStyle(.plain)
                    .disabled(busy)
                    .frame(minHeight: 44)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
    }
}
