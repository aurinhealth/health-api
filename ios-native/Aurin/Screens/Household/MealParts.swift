import SwiftUI

// Parts of the meal plan's screens (aurin-domov design/schvalene.md, household):
// the plate made of the foods' own pictures, the ring and dots of its numbers.

enum MealLook {
    /// A chosen or ready thing on the plan's screens.
    static let mint = Color(light: 0xDDEEE6, dark: 0x24483D)
    static let onMint = Color(light: 0x1A6A50, dark: 0xB0F3DB)
    /// The days one pot feeds.
    static let batch = Color(light: 0xBFD3C8, dark: 0x2B4A40)
    static let plate = Color(light: 0xFFFFFF, dark: 0xE9ECE9)
    static let plateRim = Color(light: 0xEEF1EE, dark: 0xD5DAD6)
    /// Whose part of the dish: the user first.
    static let people = [Color(light: 0x23946D, dark: 0x5FD3A6), Color(light: 0x3F80D8, dark: 0x7FB0F0), Color(light: 0xD98A06, dark: 0xFFC274), Palette.fat]

    static func person(_ index: Int) -> Color { people[index % people.count] }

    /// "Snack" in the narrow capsules, "Morning snack" elsewhere.
    static func short(_ type: String) -> String {
        type.hasPrefix("snack") ? L10n.tr("Svačina") : L10n.tr(MealSlot.labels[type] ?? "Jídlo")
    }

    static func time(_ meal: FoodSnapshot.Meal) -> String {
        (MealTimes.chosen(meal.type) ?? meal.time).nilIfBlank.map { ClockText.format($0) } ?? ""
    }

    /// The names whose pictures make the meal's plate.
    static func foods(_ meal: FoodSnapshot.Meal) -> [String] {
        if let dish = meal.recipe { return dish.plate ?? [dish.title] }
        if !meal.entries.isEmpty { return meal.entries.map(\.name) }
        return meal.simple?.foods.map(\.name) ?? []
    }

    static func title(_ meal: FoodSnapshot.Meal) -> String {
        if let title = meal.recipe?.title ?? (meal.entries.isEmpty ? meal.simple?.title : nil) { return title }
        return meal.entries.map(\.name).joined(separator: ", ")
    }
}

/// Up to four foods laid out as on a plate, each its own picture.
struct FoodCluster: View {
    let names: [String]
    var size: CGFloat = 60

    private var pictures: [UIImage] {
        var seen = Set<String>()
        return names.compactMap { name -> UIImage? in
            guard let id = FoodPicture.shared?.id(name), id != FoodPicture.plate, seen.insert(id).inserted else { return nil }
            return FoodThumb.image(id)
        }.prefix(4).map { $0 }
    }

    /// Centre and size of each picture in a square of 1; the first food is the biggest.
    private static let places: [[(x: CGFloat, y: CGFloat, s: CGFloat)]] = [
        [(0.5, 0.5, 0.86)],
        [(0.36, 0.60, 0.68), (0.68, 0.36, 0.58)],
        [(0.36, 0.64, 0.62), (0.68, 0.32, 0.56), (0.72, 0.74, 0.44)],
        [(0.36, 0.66, 0.60), (0.68, 0.30, 0.54), (0.30, 0.26, 0.46), (0.76, 0.74, 0.42)]
    ]

    var body: some View {
        let list = pictures
        ZStack {
            if list.isEmpty {
                if let plate = FoodThumb.image(FoodPicture.plate) { Image(uiImage: plate).resizable().scaledToFit() }
            } else {
                // From the back forward, so the main food lies on top.
                ForEach(list.indices.reversed(), id: \.self) { i in
                    let place = Self.places[list.count - 1][i]
                    Image(uiImage: list[i]).resizable().scaledToFit()
                        .frame(width: size * place.s, height: size * place.s)
                        .position(x: size * place.x, y: size * place.y)
                }
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The dish on a white plate, or in a box for the fridge.
struct DishPlate: View {
    let names: [String]
    var size: CGFloat = 108
    var box = false

    var body: some View {
        ZStack {
            if box {
                let shape = RoundedRectangle(cornerRadius: size * 0.2, style: .continuous)
                shape.fill(MealLook.mint)
                shape.inset(by: 3).strokeBorder(Color.white.opacity(0.7), lineWidth: 1.5)
            } else {
                Circle().fill(MealLook.plate).shadow(color: .black.opacity(0.13), radius: size * 0.07, y: size * 0.04)
                Circle().inset(by: size * 0.07).stroke(MealLook.plateRim, lineWidth: 2)
            }
            FoodCluster(names: names, size: size * 0.74)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Short strokes in a circle, filled clockwise from the top.
struct TickRing: View {
    let fraction: Double
    var size: CGFloat = 224
    var ticks = 72
    var length: CGFloat = 14
    var width: CGFloat = 3.2
    var color: Color = MealLook.person(0)

    var body: some View {
        Canvas { context, box in
            let filled = Int((min(max(fraction, 0), 1) * Double(ticks)).rounded())
            let middle = CGPoint(x: box.width / 2, y: box.height / 2), outer = min(box.width, box.height) / 2 - width / 2
            for i in 0..<ticks {
                let angle = Double(i) / Double(ticks) * 2 * .pi - .pi / 2
                var path = Path()
                path.move(to: CGPoint(x: middle.x + cos(angle) * (outer - length), y: middle.y + sin(angle) * (outer - length)))
                path.addLine(to: CGPoint(x: middle.x + cos(angle) * outer, y: middle.y + sin(angle) * outer))
                context.stroke(path, with: .color(i < filled ? color : Palette.track), style: StrokeStyle(lineWidth: width, lineCap: .round))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// "● Carbs 79 g ● Protein 54 g ● Fat 25 g".
struct MacroLine: View {
    let carbs: Double?
    let protein: Double?
    let fat: Double?

    var body: some View {
        FlowLayout(spacing: 10) {
            part("Sacharidy", carbs, Palette.carbs)
            part("Bílkoviny", protein, Palette.protein)
            part("Tuky", fat, Palette.fat)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func part(_ title: String, _ grams: Double?, _ color: Color) -> some View {
        if let grams {
            HStack(spacing: 5) {
                Circle().fill(color).frame(width: 7, height: 7).accessibilityHidden(true)
                Text(verbatim: L10n.tr(title) + " " + Fmt.int(grams) + " g").scaledFont(13).foregroundStyle(Palette.secondary).lineLimit(1)
            }
        }
    }
}

/// Fifty dots for the part of this meal's carbs, protein or fat, the grams under them.
struct MealMacroDots: View {
    let title: String
    let grams: Double
    let target: Double?
    let color: Color

    private static let rows = 5, columns = 10

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Canvas { context, box in
                let step = box.width / CGFloat(Self.columns), dot = min(step * 0.72, box.height / CGFloat(Self.rows) * 0.76)
                let count = Self.rows * Self.columns
                let filled = target.map { $0 > 0 ? Int((min(grams / $0, 1) * Double(count)).rounded()) : count } ?? count
                for i in 0..<count {
                    let row = i / Self.columns, column = i % Self.columns
                    let rect = CGRect(x: CGFloat(column) * step, y: CGFloat(row) * box.height / CGFloat(Self.rows), width: dot, height: dot)
                    // The empty ones are the end of the first row, as the last to be eaten.
                    let on = (Self.rows - 1 - row) * Self.columns + column < filled
                    context.fill(Path(ellipseIn: rect), with: .color(on ? color : Palette.track))
                }
            }
            .frame(height: 48)
            .padding(.bottom, 6)
            Text(verbatim: Fmt.int(grams) + " g").scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr(title)).scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink)
            if let target { Text(verbatim: L10n.f("z %@ g", Fmt.int(target))).scaledFont(13).foregroundStyle(Palette.muted) }
        }
        .lineLimit(1).minimumScaleFactor(0.75)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// A part's name on the plan's screens, with a word or a button on the right.
struct MealHeading<Trailing: View>: View {
    let text: String
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: text).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            trailing
        }
    }
}

extension MealHeading where Trailing == EmptyView {
    init(_ text: String) { self.init(text: text) { EmptyView() } }
}

extension MealHeading where Trailing == Text {
    init(_ text: String, _ note: String) {
        self.init(text: text) { Text(verbatim: note).font(Typo.body).foregroundColor(Palette.muted) }
    }
}

/// The page's name in the serif.
struct MealTitle: View {
    let text: String

    var body: some View {
        Text(verbatim: text).font(Typo.heading(42, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
            .lineLimit(2).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A quiet capsule beside the black one ("Log", "Swap", "Clear dates").
struct SoftButton: View {
    let title: String
    var strong = false
    /// On a card, where the paper's shade would not show.
    var onCard = true
    let action: () -> Void
    @Environment(\.isEnabled) private var enabled

    var body: some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(16, weight: .semibold)
                .foregroundStyle(strong ? (enabled ? Palette.onButton : Palette.muted) : MealLook.onMint)
                .lineLimit(1).minimumScaleFactor(0.75)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(strong && enabled ? Palette.button : onCard ? Palette.ink.opacity(0.055) : Palette.ink.opacity(0.08), in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// "+ Add person", "+ Add item".
struct AddLink: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label { Text(verbatim: L10n.tr(title)) } icon: { Image(systemName: "plus") }
                .scaledFont(16, weight: .medium).foregroundStyle(MealLook.onMint)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// Who gets what: a plate or a box for each person, the grams and their parts as one bar.
struct PortionsCard: View {
    let meal: CookMeal
    let guide: CookGuide
    var names: [String] = []
    /// For the fridge: the side is given dry and cooked on the day.
    var box = false
    /// The side as weighed after cooking, for everyone.
    var cookedSide: Double? = nil
    var freshSide = true

    private var sideName: String? { guide.ingredients.first { $0.kind == "carb" }?.name.split(separator: ",").first.map { String($0).lowercased(with: Fmt.locale) } }

    /// Dry grams of the side in one serving.
    private var dryPerServing: Double {
        guard guide.carbServings > 0 else { return 0 }
        return guide.ingredients.filter { $0.kind == "carb" }.map(\.exact).reduce(0, +) / guide.carbServings
    }

    static func rounded(_ grams: Double) -> Double { grams >= 50 ? (grams / 5).rounded() * 5 : grams.rounded() }

    private func dish(_ eater: Eater) -> Double {
        freshSide ? eater.base * guide.cookedPerServing.dish : eater.base * (guide.cookedPerServing.dish + guide.cookedPerServing.carb)
    }

    private func side(_ eater: Eater) -> String? {
        guard freshSide, guide.cookedPerServing.carb > 0, let sideName else { return nil }
        if box { return L10n.f("+ %1$@ g suché: %2$@, uvař čerstvé", Fmt.int(Self.rounded(eater.carb * dryPerServing)), sideName) }
        let all = meal.eaters.map(\.carb).reduce(0, +)
        let grams = cookedSide.map { all > 0 ? $0 * eater.carb / all : 0 } ?? eater.carb * guide.cookedPerServing.carb
        return L10n.f("+ %1$@ g uvařené: %2$@", Fmt.int(Self.rounded(grams)), sideName)
    }

    var body: some View {
        let sum = max(meal.eaters.map(\.base).reduce(0, +), 0.01), biggest = meal.eaters.map(\.base).max() ?? 1
        VStack(spacing: 14) {
            // Three or more side by side would not be readable.
            let layout = meal.eaters.count > 2 ? AnyLayout(PairsLayout(spacing: 14)) : AnyLayout(HStackLayout(alignment: .bottom, spacing: 8))
            layout {
                ForEach(Array(meal.eaters.enumerated()), id: \.element.id) { i, eater in
                    VStack(spacing: 6) {
                        DishPlate(names: names, size: 84 + 30 * min(1, eater.base / biggest), box: box)
                        Text(verbatim: eater.name).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                        Text(verbatim: Fmt.int(Self.rounded(dish(eater))) + " g").font(Typo.number(27)).foregroundStyle(Palette.ink)
                        if let side = side(eater) {
                            Text(verbatim: side).scaledFont(13).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
            if meal.eaters.count > 1 {
                GeometryReader { geo in
                    let room = geo.size.width - 3 * CGFloat(meal.eaters.count - 1)
                    HStack(spacing: 3) {
                        ForEach(Array(meal.eaters.enumerated()), id: \.element.id) { i, eater in
                            Capsule().fill(MealLook.person(i)).frame(width: max(0, room * eater.base / sum))
                        }
                    }
                }
                .frame(height: 10)
                .accessibilityHidden(true)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity)
        .cardSurface(cornerRadius: 22)
    }
}

/// Two in a row, each half the width; the last odd one starts a new row.
struct PairsLayout: Layout {
    var spacing: CGFloat = 14

    private func rows(_ width: CGFloat, _ views: Subviews) -> [(height: CGFloat, sizes: [CGSize])] {
        let half = max(0, (width - 8) / 2)
        return stride(from: 0, to: views.count, by: 2).map { i in
            let sizes = views[i..<min(i + 2, views.count)].map { $0.sizeThatFits(ProposedViewSize(width: half, height: nil)) }
            return (sizes.map(\.height).max() ?? 0, sizes)
        }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 320, rows = rows(width, subviews)
        return CGSize(width: width, height: rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let half = max(0, (bounds.width - 8) / 2)
        var y = bounds.minY
        for (r, row) in rows(bounds.width, subviews).enumerated() {
            for c in row.sizes.indices {
                // A single last one stands in the middle.
                let x = row.sizes.count == 1 ? bounds.midX - half / 2 : bounds.minX + CGFloat(c) * (half + 8)
                subviews[r * 2 + c].place(at: CGPoint(x: x, y: y + row.height), anchor: .bottomLeading, proposal: ProposedViewSize(width: half, height: row.sizes[c].height))
            }
            y += row.height + spacing
        }
    }
}

/// Under the ingredients: the allergens, the ones some brands add, and that the numbers are an estimate.
struct LabelNote: View {
    var contains: [String] = []
    var mayContain: [String] = []
    var estimate = false

    private var text: String {
        func line(_ key: String, _ allergens: [String]) -> String? {
            allergens.isEmpty ? nil : L10n.f(key, allergens.map { AvoidFood.name($0).lowercased(with: Fmt.locale) }.joined(separator: ", "))
        }
        return [line("Obsahuje: %@.", contains), line("Může obsahovat: %@.", mayContain), estimate ? L10n.tr("Výživové hodnoty jsou odhad.") : nil, L10n.tr("Vždy zkontroluj složení na obalu.")].compactMap { $0 }.joined(separator: " ")
    }

    var body: some View {
        Text(verbatim: text).scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
    }
}
