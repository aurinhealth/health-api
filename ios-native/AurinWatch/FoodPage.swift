import SwiftUI

/// The third page by the crown, by 1.2 (approved 2026-12-31): the kcal left as
/// the big number, what is eaten of the goal under it and a bar whose end is
/// what today's workouts add (the planned ones hatched); carbs, protein and
/// fat; and water on a card with two separate targets: the card opens Water,
/// the pill adds the usual glass, which goes to the iPhone's day. Food is
/// logged on the iPhone; the watch adds drinks.
struct FoodPage: View {
    @EnvironmentObject private var store: WatchStore
    @State private var added = 0

    enum Page: Hashable { case water, drinks }

    var body: some View {
        Group {
            if let s = store.snapshot, s.date == WatchStore.localDate(WatchDemo.now), let food = s.food {
                content(food)
            } else {
                VStack(spacing: 6) {
                    Text(W.tr("Jídlo z iPhonu", "Food from your iPhone"))
                        .font(W.serif(19))
                        .foregroundStyle(W.num)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .sensoryFeedback(.success, trigger: added)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: ReadinessHome.Page.coach) { WatchCoachLights() }
                    .accessibilityLabel(W.tr("Kouč", "Coach"))
            }
        }
        .watchBackground { WatchSilk.food }
    }

    private func content(_ food: WatchSnapshot.Food) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            left(food)
            Spacer(minLength: 3)
            macros(food)
            Spacer(minLength: 5)
            waterRow(food)
        }
        .padding(.horizontal, W.small ? 2 : 5)
        // Into the room the system keeps free under the page, so no line is squeezed.
        .padding(.bottom, W.small ? -8 : -14)
    }

    // MARK: Left to eat

    private func left(_ food: WatchSnapshot.Food) -> some View {
        let kcal = food.kcal ?? 0, target = food.target ?? 0
        let rest = target - kcal
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(W.number(target > 0 ? abs(rest) : kcal)).font(W.serif(W.small ? 35 : 40))
                Text(target <= 0 ? W.tr("kcal snědeno", "kcal eaten") : rest >= 0 ? W.tr("kcal zbývá", "kcal left") : W.tr("kcal navíc", "kcal over"))
                    .font(W.serif(W.small ? 18 : 21))
            }
            .foregroundStyle(W.num)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(height: W.small ? 36 : 41)
            if target > 0 {
                Group {
                    if kcal > 0 {
                        Text(W.number(kcal)).fontWeight(.semibold) + Text(W.tr(" z \(W.number(target)) snědeno", " of \(W.number(target)) eaten"))
                    } else {
                        Text(W.tr("Jídlo zapiš v iPhonu", "Log food on your iPhone"))
                    }
                }
                .watchFont(14).foregroundStyle(W.onLand).lineLimit(1).minimumScaleFactor(0.8)
                GoalBar(kcal: kcal, target: target, work: food.work ?? []).frame(height: W.small ? 10 : 12).padding(.top, 4)
                if let line = workLine(food.work ?? []) {
                    HStack(spacing: 5) {
                        RoundedRectangle(cornerRadius: 2).fill(GoalBar.work).frame(width: 8, height: 8)
                        Text(line).watchFont(12).foregroundStyle(W.onLand).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .padding(.top, 2)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// "Run +200, planned gym +150".
    private func workLine(_ work: [WatchSnapshot.Food.Work]) -> String? {
        let parts = work.map { w in
            let name: String = switch w.sport {
            case "ride": W.tr("kolo", "ride")
            case "run": W.tr("běh", "run")
            case "swim": W.tr("plavání", "swim")
            case "strength": W.tr("posilovna", "gym")
            case "walk": W.tr("chůze", "walk")
            default: W.tr("tréninky", "workouts")
            }
            return (w.planned ? W.tr("v plánu ", "planned ") : "") + name + " +" + W.number(w.kcal)
        }
        guard !parts.isEmpty else { return nil }
        let line = parts.joined(separator: ", ")
        return line.prefix(1).uppercased() + line.dropFirst()
    }

    // MARK: Carbs, protein, fat

    private func macros(_ food: WatchSnapshot.Food) -> some View {
        HStack(alignment: .top, spacing: 6) {
            macro(W.tr("Sacharidy", "Carbs"), food.carbs, W.carbs)
            macro(W.tr("Bílkoviny", "Protein"), food.protein, W.protein)
            macro(W.tr("Tuky", "Fat"), food.fat, W.fat)
        }
    }

    /// Keto and less carbs: the carbs are a limit, "max 66" with a tick at the
    /// bar's end; past it the number and the bar turn rust.
    private func macro(_ title: String, _ m: WatchSnapshot.Macro, _ color: Color) -> some View {
        let limit = m.limit == true
        let over = limit && (m.eaten ?? 0) > (m.target ?? .infinity)
        let goal = m.target.map { (limit ? "/max " : "/") + W.number($0) } ?? " g"
        return VStack(alignment: .leading, spacing: 2) {
            Text(title).watchFont(12, .medium).foregroundStyle(W.onLand)
            (Text(W.number(m.eaten ?? 0)).font(.system(size: 14, weight: .semibold)).foregroundColor(over ? W.rust : .white)
                + Text(goal).font(.system(size: 12, weight: .medium)).foregroundColor(W.onLandMuted))
            Bar(fraction: fraction(m.eaten, m.target), color: over ? W.rust : color)
                .overlay(alignment: .trailing) {
                    if limit { Capsule().fill(W.ink).frame(width: 2, height: 8) }
                }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(W.number(m.eaten ?? 0) + " g" + (m.target.map { (limit ? ", max " : W.tr(" z ", " of ")) + W.number($0) + " g" } ?? ""))
    }

    // MARK: Water

    /// Two separate targets (concept 09 point 3): the card opens Water, the pill adds the glass.
    private func waterRow(_ food: WatchSnapshot.Food) -> some View {
        let glass = store.waterGlass
        return HStack(spacing: 4) {
            NavigationLink(value: Page.water) {
                HStack(spacing: 4) {
                    DrinkPicture(name: "water").frame(width: W.small ? 36 : 42, height: W.small ? 36 : 42)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(W.tr("Voda", "Water")).watchFont(14, .semibold).foregroundStyle(.white)
                        Text(Self.waterLine(food)).watchFont(12, .medium).foregroundStyle(W.onLand)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    Spacer(minLength: 0)
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            Button {
                store.addWater(ml: glass)
                added += 1
            } label: {
                Text("+" + W.glass(glass))
                    .watchFont(13, .semibold)
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.horizontal, 8)
                    .frame(minWidth: W.small ? 58 : 66)
                    .frame(height: W.small ? 36 : 40)
                    .background(.white.opacity(0.15), in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(W.tr("Přidat \(W.glass(glass)) vody", "Add \(W.glass(glass)) of water"))
        }
        .padding(.leading, 6)
        .padding(.trailing, 5)
        .frame(height: W.small ? 46 : 50)
        .glassCard(radius: 26)
    }

    /// "0.8 of 2.5 L" or "27 of 85 fl oz".
    static func waterLine(_ food: WatchSnapshot.Food) -> String {
        guard let target = food.waterTarget else { return W.water(food.water ?? 0) }
        return W.water(food.water ?? 0).replacingOccurrences(of: " " + W.waterUnit, with: "") + W.tr(" z ", " of ") + W.water(target)
    }

    private func fraction(_ value: Double?, _ target: Double?) -> Double {
        guard let value, let target, target > 0 else { return 0 }
        return min(max(value / target, 0), 1)
    }

    struct Bar: View {
        let fraction: Double
        let color: Color
        var height: CGFloat = 4

        var body: some View {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.18))
                    Capsule().fill(color).frame(width: max(geo.size.width * fraction, fraction > 0 ? height : 0))
                }
            }
            .frame(height: height)
            .accessibilityHidden(true)
        }
    }
}

/// The day's goal as a bar: the base, then in blue what the workouts done add
/// and hatched what the planned ones will; mint is what is eaten of all of it.
private struct GoalBar: View {
    let kcal: Double
    let target: Double
    let work: [WatchSnapshot.Food.Work]

    static let work = Color(hex: 0x6FA8E8)

    var body: some View {
        let blue = Self.work, mint = W.Night.rem
        let done = work.filter { !$0.planned }.reduce(0) { $0 + $1.kcal }, planned = work.filter(\.planned).reduce(0) { $0 + $1.kcal }
        Canvas { context, size in
            guard target > 0 else { return }
            context.clip(to: Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: size.height / 2))
            let x = { (value: Double) in CGFloat(min(max(value / target, 0), 1)) * size.width }
            let base = max(0, target - done - planned)
            func part(_ from: Double, _ to: Double) -> CGRect {
                CGRect(x: x(from) + (from > 0 ? 1 : 0), y: 0, width: max(0, x(to) - x(from) - (from > 0 ? 1 : 0) - (to < target ? 1 : 0)), height: size.height)
            }
            context.fill(Path(part(0, base)), with: .color(.white.opacity(0.18)))
            if done > 0 { context.fill(Path(part(base, base + done)), with: .color(blue)) }
            if planned > 0 {
                let box = part(base + done, target)
                context.fill(Path(box), with: .color(blue.opacity(0.35)))
                var hatch = context
                hatch.clip(to: Path(box))
                for step in stride(from: box.minX - size.height, to: box.maxX + size.height, by: 5) {
                    hatch.stroke(Path { p in
                        p.move(to: CGPoint(x: step, y: size.height))
                        p.addLine(to: CGPoint(x: step + size.height * 0.5, y: 0))
                    }, with: .color(blue), lineWidth: 2.2)
                }
            }
            context.fill(Path(CGRect(x: 0, y: 0, width: x(kcal), height: size.height)), with: .color(mint))
        }
        .accessibilityHidden(true)
    }
}

/// A drink's picture from the iPhone's shelf of Favorite drinks.
struct DrinkPicture: View {
    let name: String

    var body: some View {
        if let image = Self.image(name) ?? Self.image("drink") {
            Image(uiImage: image).resizable().scaledToFit().accessibilityHidden(true)
        }
    }

    private static var kept: [String: UIImage] = [:]
    private static func image(_ name: String) -> UIImage? {
        if let image = kept[name] { return image }
        guard let image = W.picture("drink-" + name) else { return nil }
        kept[name] = image
        return image
    }
}

extension View {
    /// A card of glass over a coloured page, as in the training mode.
    func glassCard(radius: CGFloat = 20) -> some View {
        background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: radius))
            .overlay { RoundedRectangle(cornerRadius: radius).strokeBorder(.white.opacity(0.14), lineWidth: 0.7) }
    }
}

extension WatchStore {
    /// The glass one tap adds: the smallest water on the iPhone's shelf, as its Water widget.
    var waterGlass: Int { snapshot?.drinks?.filter { $0.kind == "water" }.map(\.ml).min() ?? W.glassMl }

    /// The first three favourite drinks; a glass of water until the iPhone sends them.
    var shelf: [WatchSnapshot.Drink] {
        let drinks = snapshot?.drinks ?? []
        guard drinks.isEmpty else { return drinks }
        return [WatchSnapshot.Drink(kind: "water", ml: W.glassMl, name: W.tr("Voda", "Water"), symbol: "drop.fill", factor: 1, picture: "water")]
    }

    func pour(_ drink: WatchSnapshot.Drink) {
        addWater(ml: drink.ml, kind: drink.kind, name: drink.name, factor: drink.factor)
    }
}

/// Water by 1.2: what is drunk of the goal, the favourite drinks from the
/// iPhone as pictures that add one with a tap, "Added 330 ml" with Undo for a
/// few seconds; under them any amount by − and +, and the other favourites.
struct WaterPage: View {
    @EnvironmentObject private var store: WatchStore
    @State private var glass = W.glassMl
    @State private var added = 0

    private var step: Int { W.imperial ? 59 : 50 }

    var body: some View {
        let food = store.snapshot?.food
        let water = food?.water ?? 0
        let target = food?.waterTarget ?? 0
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(Self.amount(water)).font(W.serif(W.small ? 38 : 44))
                    // The unit in the system font: the serif's "l" read as a 1 ("2,61").
                    Text(target > 0 ? W.tr("z ", "of ") + Self.amount(target) + " " : "").font(W.serif(W.small ? 18 : 21))
                        + Text(W.waterUnit).font(.system(size: W.small ? 14 : 16, weight: .medium))
                }
                .foregroundStyle(W.num)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(height: W.small ? 38 : 44)
                if target > 0 {
                    FoodPage.Bar(fraction: min(max(water / target, 0), 1), color: Color(hex: 0x7CC9F5), height: 8).padding(.top, 5)
                }
                state.frame(minHeight: W.small ? 24 : 28)
                drinks
                other.padding(.top, 14)
                if store.shelf.count > 3 {
                    NavigationLink(value: FoodPage.Page.drinks) {
                        HStack {
                            Text(W.tr("Další nápoje", "Other drinks")).watchFont(15, .semibold).foregroundStyle(.white)
                            Spacer()
                            Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(W.onLandMuted)
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: 44)
                        .glassCard()
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 8)
                }
            }
            .padding(.horizontal, W.small ? 2 : 5)
            .frame(maxWidth: .infinity)
            // The three drinks whole on the display, with Undo above them too.
            .padding(.top, -10)
        }
        .onAppear { glass = store.waterGlass }
        .sensoryFeedback(.success, trigger: added)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: ReadinessHome.Page.coach) { WatchCoachLights() }
                    .accessibilityLabel(W.tr("Kouč", "Coach"))
            }
        }
        .containerBackground(for: .navigation) { WatchSilk.water }
    }

    /// "1.5", "1.83"; whole fluid ounces.
    static func amount(_ ml: Double) -> String {
        guard !W.imperial else { return W.water(ml).replacingOccurrences(of: " " + W.waterUnit, with: "") }
        let hundredths = Int((ml / 10).rounded())
        return W.number(Double(hundredths) / 100, digits: hundredths % 10 == 0 ? 1 : 2)
    }

    @ViewBuilder private var state: some View {
        if let drink = store.drink {
            HStack(spacing: 6) {
                Text(W.tr("Přidáno ", "Added ") + W.glass(drink.ml))
                    .watchFont(14, .semibold).foregroundStyle(.white)
                    .lineLimit(1).minimumScaleFactor(0.7)
                Spacer(minLength: 2)
                Button(W.tr("Zpět", "Undo")) { store.undoDrink() }
                    .buttonStyle(.watch(.glass, height: 32, size: 15))
                    .frame(width: W.small ? 70 : 80)
            }
            .padding(.vertical, 2)
        } else {
            Text(W.tr("Klepnutím přidáš", "Tap to add")).watchFont(13, .medium).foregroundStyle(W.onLand)
        }
    }

    private var drinks: some View {
        HStack(alignment: .bottom, spacing: 4) {
            ForEach(Array(store.shelf.prefix(3).enumerated()), id: \.offset) { _, drink in
                Button {
                    store.pour(drink)
                    added += 1
                } label: {
                    VStack(spacing: 2) {
                        DrinkPicture(name: drink.picture ?? drink.kind)
                            .frame(width: Self.side(drink), height: Self.side(drink))
                            .frame(height: W.small ? 38 : 46, alignment: .bottom)
                        Text(drink.name).watchFont(12, .medium).foregroundStyle(W.onLand)
                        Text(W.glass(drink.ml)).watchFont(13, .semibold).foregroundStyle(.white)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .padding(.horizontal, 3)
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity)
                    .glassCard()
                    // The one just added.
                    .overlay {
                        if let last = store.drink, last.kind == drink.kind, last.ml == drink.ml {
                            RoundedRectangle(cornerRadius: 20).strokeBorder(Color(hex: 0x7CC9F5), lineWidth: 2)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(W.tr("Přidat ", "Add ") + drink.name + ", " + W.glass(drink.ml))
            }
        }
    }

    /// A bigger glass is drawn bigger.
    private static func side(_ drink: WatchSnapshot.Drink) -> CGFloat {
        let full: CGFloat = W.small ? 38 : 46
        return full * min(1, 0.7 + 0.3 * CGFloat(min(drink.ml, 750)) / 750 + (["coffee", "tea"].contains(drink.kind) ? 0.08 : 0))
    }

    private var other: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(W.tr("Jiné množství vody", "Another amount of water")).watchFont(13, .medium).foregroundStyle(W.onLand)
                .lineLimit(1).minimumScaleFactor(0.8)
            HStack(spacing: 6) {
                round("minus", W.tr("Méně", "Less")) { glass = max(step, glass - step) }
                Button(W.tr("Přidat ", "Add ") + W.glass(glass)) {
                    store.addWater(ml: glass)
                    added += 1
                }
                .buttonStyle(.watch(.go, height: 40, size: 15))
                round("plus", W.tr("Víc", "More")) { glass = min(step * 20, glass + step) }
            }
        }
    }

    private func round(_ symbol: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(.white.opacity(0.17), in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Other drinks: every favourite from Food → Drinks on the iPhone in its usual
/// glass, and how much of it counts as water; one tap adds one.
struct DrinksList: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Další nápoje", "Other drinks")).font(W.serif(W.small ? 20 : 23)).foregroundStyle(W.num)
                    .padding(.horizontal, 6)
                // By place: two places may hold the same drink and amount.
                ForEach(Array(store.shelf.enumerated()), id: \.offset) { _, drink in
                    Button {
                        store.pour(drink)
                        dismiss()
                    } label: {
                        HStack(spacing: 8) {
                            DrinkPicture(name: drink.picture ?? drink.kind).frame(width: 34, height: 34)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(drink.name + " " + W.glass(drink.ml)).watchFont(14, .semibold).foregroundStyle(.white)
                                Text(W.tr("počítá se ", "counts ") + W.glass(Int((Double(drink.ml) * drink.factor).rounded())))
                                    .watchFont(12).foregroundStyle(W.onLandMuted)
                            }
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 6)
                        .glassCard()
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .containerBackground(for: .navigation) { WatchSilk.water }
    }
}
