import SwiftUI

/// A row under the day's drinks (approved screen `drink-rows`): the name, and on
/// the right what is behind it, drawn, instead of a bare word.
struct DrinkRow<Content: View>: View {
    let title: String
    /// What the drawing shows, for VoiceOver.
    let value: String
    @ViewBuilder var content: Content

    var body: some View {
        HStack(spacing: 14) {
            Text(verbatim: L10n.tr(title)).font(.body).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            content.accessibilityHidden(true)
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 10)
        .frame(minHeight: 68)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: L10n.tr(title)))
        .accessibilityValue(Text(verbatim: value))
        .accessibilityAddTraits(.isButton)
    }
}

/// The week's drinking as seven bars under the line of the goal.
struct DrinkWeek: Equatable {
    struct Day: Equatable {
        /// Of the day's goal, 0 to 1; nil for a day still ahead.
        let share: Double?
        let today: Bool
    }

    let days: [Day]

    /// `live` is the day on screen, which knows a drink just added.
    init?(_ week: FoodWeek?, live: FoodSnapshot?, today: String) {
        guard let all = week?.days, all.count == 7 else { return nil }
        days = all.map { day in
            guard day.date <= today else { return Day(share: nil, today: false) }
            let now = live.flatMap { $0.date == day.date ? $0.water : nil }
            let ml = now?.ml ?? day.water?.ml ?? 0, goal = now?.target ?? day.water?.target ?? 0
            return Day(share: goal > 0 ? min(max(ml / goal, 0), 1) : 0, today: day.date == today)
        }
    }

    /// "2 z 3 minulých dnů v cíli"
    var spoken: String {
        let past = days.filter { $0.share != nil && !$0.today }
        guard !past.isEmpty else { return L10n.tr("Zatím žádný den") }
        return L10n.plural("%lld z %lld minulých dnů v cíli", past.filter { $0.share == 1 }.count, past.count)
    }
}

struct DrinkWeekBars: View {
    let week: DrinkWeek
    private static let tallest: CGFloat = 32

    var body: some View {
        HStack(alignment: .bottom, spacing: 3) {
            ForEach(Array(week.days.enumerated()), id: \.offset) { _, day in
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(day.share == nil ? Palette.track : Palette.Data.good.opacity(day.today ? 1 : 0.48))
                    .frame(width: 7, height: max(3, Self.tallest * (day.share ?? 0)))
            }
        }
        .frame(height: Self.tallest, alignment: .bottom)
        .padding(.horizontal, 2)
        .padding(.top, 3)
        .overlay(alignment: .top) { Rectangle().fill(Palette.ink).frame(height: 1.5) }
        .fixedSize()
    }
}

/// The first three different drinks on the shelf.
struct DrinkShelfIcons: View {
    let shelf: [DrinkPreset]

    static func kinds(_ shelf: [DrinkPreset]) -> [String] {
        var seen: [String] = []
        for drink in shelf where !seen.contains(drink.kind) { seen.append(drink.kind) }
        return Array(seen.prefix(3))
    }

    var body: some View {
        HStack(spacing: 12) {
            ForEach(Self.kinds(shelf), id: \.self) { kind in
                DrinkIcon(kind: DrinkKind.find(kind), size: 20, cap: .denseCap).foregroundStyle(Palette.blue)
            }
        }
    }
}
