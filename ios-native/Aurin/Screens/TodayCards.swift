import SwiftUI

// Today's Food and Activity cards in the redesign (part D, concept 01-dnes
// a-hlavni points 6 and 8): a section label above the card, the main number
// with its target, and the same order and colours as the Food tab.

/// FOOD on Today: kcal of the target on an ink bar, the training's share in
/// words, then Carbs, Protein, Fat and Drinks with their targets (D-DNES-4).
/// Drinks are the Food tab's hydration (the server's `water.ml`, drinks
/// counted with HYDRATION_FACTORS, D-DNES-3).
struct TodayFoodCard: View {
    let nutrition: TodaySnapshot.Nutrition
    var waterFailed = false
    var foodFailed = false
    /// A day gone by: its training, not "today's".
    var past = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionLabel(text: "Jídlo").padding(.leading, 4)
            Card {
                if foodFailed {
                    PartUnavailableNote(text: "Jídlo se teď nepodařilo načíst").padding(.horizontal, -16).padding(.vertical, -6)
                } else {
                    content
                }
            }
        }
        .accessibilityIdentifier("today.food")
    }

    @ViewBuilder private var content: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(verbatim: Fmt.int(nutrition.kcal)).font(Typo.number(34)).foregroundStyle(Palette.ink).layoutPriority(1)
            if let target = nutrition.target {
                Text(verbatim: L10n.f("z %@ kcal", Fmt.int(target))).font(Typo.caption).foregroundStyle(Palette.muted)
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                .accessibilityHidden(true)
        }
        ProgressLine(fraction: Self.fraction(nutrition.kcal, nutrition.target), color: Palette.ink, height: 6)
        if let bonus = nutrition.trainingBonus, bonus > 0 {
            Text(verbatim: L10n.f(past ? "Včetně %@ kcal za trénink toho dne" : "Včetně %@ kcal za dnešní trénink", Fmt.int(bonus)))
                .font(Typo.caption).foregroundStyle(Palette.muted)
        }
        HStack(alignment: .top, spacing: 12) {
            column("Sacharidy", nutrition.carbs.eaten, nutrition.carbs.target, "g", Palette.carbs)
            column("Bílkoviny", nutrition.protein.eaten, nutrition.protein.target, "g", Palette.protein)
            column("Tuky", nutrition.fat.eaten, nutrition.fat.target, "g", Palette.fat)
            column("Pití", waterFailed ? nil : nutrition.water.ml.map(Self.volume), nutrition.water.target.map(Self.volume),
                   Units.imperial ? Units.volumeUnit : "l", Palette.blue, digits: Units.imperial ? 0 : 1,
                   fraction: waterFailed ? 0 : Self.fraction(nutrition.water.ml, nutrition.water.target))
        }
        .padding(.top, 4)
        if waterFailed {
            Divider().overlay(Palette.hairline)
            PartUnavailableNote(text: "Pití se teď nepodařilo načíst").padding(.horizontal, -16).padding(.vertical, -6)
        }
    }

    /// Millilitres in the user's unit: litres or fluid ounces.
    static func volume(_ ml: Double) -> Double { Units.imperial ? Units.volume(ml) : ml / 1000 }

    static func fraction(_ value: Double?, _ target: Double?) -> Double {
        guard let value, let target, target > 0 else { return 0 }
        return value / target
    }

    private func column(_ title: String, _ value: Double?, _ target: Double?, _ unit: String, _ color: Color,
                        digits: Int = 0, fraction: Double? = nil) -> some View {
        let number = { (v: Double?) in digits == 0 ? Fmt.int(v) : Fmt.decimal(v, digits: digits) }
        return VStack(alignment: .leading, spacing: 4) {
            Text(L10n.tr(title)).font(Typo.tiny).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(verbatim: number(value)).font(Typo.number(19)).foregroundStyle(Palette.ink)
                if value != nil { Text(verbatim: unit).font(Typo.tiny).foregroundStyle(Palette.faint) }
            }
            .lineLimit(1).minimumScaleFactor(0.8)
            ProgressLine(fraction: fraction ?? Self.fraction(value, target), color: color, height: 3)
            if let target {
                Text(verbatim: L10n.f("z %@ %@", number(target), unit)).font(Typo.tiny).foregroundStyle(Palette.faint)
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// ACTIVITY on Today: the steps of the goal, and the running total through
/// the day as one line with the goal dashed, in the Health charts' style
/// (concept point 8). Without hours, the week's bars as before.
struct TodayStepsCard: View {
    let steps: TodaySnapshot.Steps
    var strong: Set<Int>? = nil

    var body: some View {
        Card {
            WidgetHeader(title: "Kroky", color: Palette.Data.good)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: Fmt.int(steps.today)).font(Typo.number(44)).foregroundStyle(Palette.ink).layoutPriority(1)
                Text(verbatim: StepHourBars.note(steps)).font(Typo.small).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
            }
            if let hourly = steps.hourly, hourly.count == 24 {
                VStack(spacing: 5) {
                    StepHourBars(hourly: hourly, from: 0, height: 64, strong: strong)
                    HStack(spacing: 0) {
                        ForEach([0, 6, 12, 18], id: \.self) { hour in
                            Text(verbatim: ClockText.format(minutes: hour * 60)).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .font(Typo.caption).foregroundStyle(Palette.muted)
                    .dynamicTypeSize(...DynamicTypeSize.denseCap)
                    .accessibilityHidden(true)
                }
            } else {
                ProgressLine(fraction: steps.goal > 0 ? (steps.today ?? 0) / steps.goal : 0, color: Palette.Data.good, height: 8)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("today.steps")
    }
}
