import SwiftUI

/// Jídlo → Týden (food version, Petr 2026-11-29): the next seven days of the
/// meal plan, a day under another. A day you cook on says what to cook and
/// for how many days (src/meal-plan.js cookPeriod); each meal shows its dish.
/// Read as the Food screen of each day, so it always matches it.
struct WeekMealsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var days: [FoodSnapshot] = []
    @State private var failed = false

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Týden", back: { dismiss() })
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

    /// The dishes cooked on this day, each once: what the batch covers.
    private func cooking(on date: String) -> [LibraryRecipe] {
        var seen = Set<String>()
        return days.flatMap { $0.meals.compactMap(\.recipe) }
            .filter { $0.batch?.cook == date && seen.insert($0.id).inserted }
    }

    private func dayCard(_ day: FoodSnapshot) -> some View {
        let cook = cooking(on: day.date), meals = day.meals.filter { $0.recipe != nil }
        return VStack(alignment: .leading, spacing: 0) {
            if !cook.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Vaříš").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    ForEach(cook) { recipe in
                        Text(verbatim: recipe.title + ", " + Self.forDays(recipe.batch?.days ?? 1))
                            .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.vertical, 14)
                if !meals.isEmpty { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
            ForEach(Array(meals.enumerated()), id: \.element.id) { index, meal in
                if let recipe = meal.recipe {
                    NavigationLink { RecipeDetailView(row: recipe, meal: meal.type) } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: meal.label + ", " + ClockText.format(meal.time)).font(Typo.caption).foregroundStyle(Palette.muted)
                                Text(verbatim: recipe.title).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            }
                            Spacer(minLength: 8)
                            if let kcal = recipe.kcal {
                                HStack(alignment: .firstTextBaseline, spacing: 3) {
                                    Text(Fmt.int(kcal)).font(Typo.number(20)).foregroundStyle(Palette.ink)
                                    Text("kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                                }
                            }
                        }
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if index < meals.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                }
            }
            if meals.isEmpty && cook.isEmpty {
                Text("Na tenhle den žádný recept.").font(Typo.small).foregroundStyle(Palette.muted).padding(.vertical, 14)
            }
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    /// "na 3 dny", "na 7 dní" ("for 3 days").
    static func forDays(_ days: Int) -> String {
        days < 5 ? L10n.f("na %lld dny", days) : L10n.f("na %lld dní", days)
    }

    private func load() async {
        let today = AppModel.localDate(Date()), api = model.api
        let loaded = await withTaskGroup(of: FoodSnapshot?.self) { group in
            for offset in 0..<7 { group.addTask { try? await api.food(date: ISODay.shift(today, offset)) } }
            var all: [FoodSnapshot] = []
            for await day in group { if let day { all.append(day) } }
            return all.sorted { $0.date < $1.date }
        }
        days = loaded
        failed = loaded.isEmpty
    }
}
