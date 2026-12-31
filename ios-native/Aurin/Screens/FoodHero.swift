import SwiftUI

/// Opens the day's target. Its own view, so a picture of the card without links needs no model.
private struct DailyTargetLink<Label: View>: View {
    @Environment(AppModel.self) private var model
    let food: FoodSnapshot
    @ViewBuilder let label: Label

    var body: some View {
        RouteButton(route: .dailyTarget(food.date), before: { model.targetDay = food }, bare: true) { label }.buttonStyle(.plain)
    }
}

/// The Today card of Food (approved screen `food-today`, 23 Dec 2026): how much
/// is left to eat in words, the target as one bar (base green, training blue and
/// striped while planned, over amber) with its names under it, the next meal
/// and the macros. It opens Daily target.
struct FoodHero: View {
    let food: FoodSnapshot
    /// Off in a picture of the screen: no links.
    var linked = true
    /// The meal the day waits for, with "Add".
    var next: FoodSnapshot.Meal? = nil
    var add: (FoodSnapshot.Meal) -> Void = { _ in }
    /// No target yet: where the body details are set.
    var setTarget: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var typeSize

    private var eaten: Double { food.kcal ?? 0 }
    private var today: String { AppModel.localDate(Date()) }

    var body: some View {
        if let sum = FoodDaySum(eaten: eaten, target: food.target, workouts: food.targetParts?.workouts ?? 0, planned: food.targetParts?.planned ?? 0, past: food.date < today) {
            VStack(alignment: .leading, spacing: 0) {
                link { top(sum) }
                    .accessibilityHint(linked ? L10n.tr("Otevře, z čeho se cíl skládá") : "")
                if let next {
                    NextMealRow(meal: next, add: add).padding(.vertical, 14)
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                }
                link { macros.padding(.top, 14) }
            }
            // Its own height, so no text shrinks when the page is short of room.
            .fixedSize(horizontal: false, vertical: true)
            .padding(17)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foodCard()
        } else {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: Self.eatenLabel(date: food.date, today: today)).font(Typo.body).foregroundStyle(Palette.muted)
                HStack(alignment: .lastTextBaseline, spacing: 8) {
                    Text(verbatim: Fmt.int(eaten)).font(Typo.number(49)).foregroundStyle(Palette.ink)
                    Text(verbatim: "kcal").font(Typo.number(24)).foregroundStyle(Palette.ink)
                }
                .padding(.bottom, Typo.numberTrim(49))
                .accessibilityElement(children: .combine)
                if eaten > 0 { macros.padding(.top, 14) }
                NoTargetCard(action: setTarget).padding(.top, 16)
            }
        }
    }

    /// "Eaten today", "Eaten on Mon, Oct 5".
    static func eatenLabel(date: String, today: String) -> String {
        if date == today { return L10n.tr("Snězeno dnes") }
        guard let day = DateFormatters.iso().date(from: date) else { return L10n.tr("Snězeno") }
        let text = DateFormatters.make(L10n.isEnglish ? "EEE, MMM d" : "EEEE d. M.", locale: Fmt.locale, template: L10n.isEnglish).string(from: day)
        // "Snězeno: čtvrtek 8. 10." (a weekday after "Snězeno" alone is not Czech).
        return L10n.f("Snězeno: %@", text)
    }

    /// Kcal past the target, from the first one (no tolerance): 0 when not over.
    static func over(eaten: Double, target: Double) -> Double {
        max(0, eaten.rounded() - target.rounded())
    }

    @ViewBuilder private func link(@ViewBuilder _ content: () -> some View) -> some View {
        let label = content().frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
        if linked {
            DailyTargetLink(food: food) { label }
        } else {
            label
        }
    }

    private func top(_ sum: FoodDaySum) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            FoodCardName(text: food.date == today ? L10n.tr("Dnes") : Fmt.weekdayTitle(food.date))
            verdict(sum.verdict).padding(.top, 6)
            (Text(verbatim: Fmt.int(eaten)).fontWeight(.semibold).foregroundColor(Palette.ink)
                + Text(verbatim: " " + L10n.f("z %@ kcal snědeno", Fmt.int(food.target))))
                .scaledFont(14).foregroundStyle(Palette.muted).padding(.top, 3)
            FoodDayBar(parts: sum.parts).padding(.top, 12)
            FoodDayLabels(food: food, sum: sum).padding(.top, 9)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func verdict(_ verdict: FoodDaySum.Verdict) -> some View {
        switch verdict {
        case .onTarget: words("Na cíli")
        case .notLogged: words("Nezapsáno")
        case .left(let kcal): number(kcal, "kcal zbývá sníst")
        case .over(let kcal): number(kcal, "kcal navíc")
        case .under(let kcal): number(kcal, "kcal pod cílem")
        }
    }

    private func words(_ key: String) -> some View {
        Text(verbatim: L10n.tr(key)).font(Typo.number(49)).foregroundStyle(Palette.ink)
            .lineLimit(1).minimumScaleFactor(0.5).fixedSize(horizontal: false, vertical: true).padding(.bottom, Typo.numberTrim(49) / 2)
    }

    private func number(_ kcal: Double, _ unit: String) -> some View {
        (Text(verbatim: Fmt.int(kcal)).font(Typo.number(49)) + Text(verbatim: " " + L10n.tr(unit)).font(Typo.number(24)))
            .foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.5).fixedSize(horizontal: false, vertical: true).padding(.bottom, Typo.numberTrim(49) / 2)
    }

    // MARK: Macros

    private var macros: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14)) : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
        return layout {
            // Keto: net carbs against a limit (src/diet.js).
            macro(food.macros.carbs.net == true ? "Čisté sacharidy" : "Sacharidy", food.macros.carbs, Palette.carbs)
            macro("Bílkoviny", food.macros.protein, Palette.protein)
            macro("Tuky", food.macros.fat, Palette.fat)
        }
    }

    private func macro(_ title: String, _ amount: FoodSnapshot.Amount, _ color: Color) -> some View {
        let eaten = amount.eaten ?? 0
        return VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: L10n.tr(title)).scaledFont(14, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: FiberRow.text(eaten: eaten, target: amount.target, limit: amount.limit == true)).scaledFont(14).foregroundStyle(Palette.ink)
            ProgressLine(fraction: eaten / max(amount.target ?? 1, 1), color: color, height: 6).padding(.top, 4)
        }
        .lineLimit(1).minimumScaleFactor(0.75)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// The colours of the Food cards that have no other home (approved `food-today`).
enum FoodLook {
    /// Training in the day's bar, whichever sport it is.
    static let training = Color(light: 0x2F6F9F, dark: 0x7DB9E3)
    static let over = Color(light: 0xC98328, dark: 0xC98328)
    static let tint = Color(light: 0xECF5EE, dark: 0x24342E)
}

extension View {
    /// The Food cards' surface: a breath of green from the top left corner.
    func foodCard() -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return background(LinearGradient(colors: [FoodLook.tint, Palette.card], startPoint: .topLeading, endPoint: .bottomTrailing), in: shape)
            .overlay(shape.strokeBorder(Palette.hairline, lineWidth: 1).allowsHitTesting(false))
    }
}

/// "Today ›": a Food card's name, the card opens its page.
struct FoodCardName: View {
    let text: String

    var body: some View {
        HStack {
            Text(verbatim: text).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                .accessibilityHidden(true)
        }
    }
}

/// The day's target as one bar, filled from the left as it is eaten.
struct FoodDayBar: View {
    let parts: [FoodDaySum.Part]

    var body: some View {
        GeometryReader { geo in
            let sum = max(parts.reduce(0) { $0 + $1.size }, 1), room = max(geo.size.width - 3 * CGFloat(max(parts.count - 1, 0)), 0)
            HStack(spacing: 3) {
                ForEach(parts) { part in
                    let width = room * part.size / sum
                    ZStack(alignment: .leading) {
                        ground(part.kind)
                        Rectangle().fill(color(part.kind)).frame(width: width * part.filled)
                    }
                    .frame(width: width)
                    .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                }
            }
        }
        .frame(height: 14)
        .clipShape(Capsule())
        .accessibilityHidden(true)
    }

    private func color(_ kind: FoodDaySum.Part.Kind) -> Color {
        switch kind {
        case .base: Palette.Data.good
        case .done, .planned: FoodLook.training
        case .over: FoodLook.over
        }
    }

    @ViewBuilder private func ground(_ kind: FoodDaySum.Part.Kind) -> some View {
        switch kind {
        case .base, .over: Rectangle().fill(Palette.track)
        case .done: Rectangle().fill(FoodLook.training.opacity(0.26))
        case .planned:
            Rectangle().fill(FoodLook.training.opacity(0.14))
                .overlay { CapsuleHatch(step: 9).stroke(FoodLook.training.opacity(0.55), lineWidth: 3) }
        }
    }
}

/// The names of the bar's parts: "Base 2,100", "Ride +550", "Over 416".
struct FoodDayLabels: View {
    let food: FoodSnapshot
    let sum: FoodDaySum

    private struct Name: Identifiable {
        enum Mark { case dot(Color), sport(String), none }
        let id: Int
        let mark: Mark
        let text: String
        var value: String? = nil
    }

    var body: some View {
        let names = names
        // One line, else two, else one under another (large text, long languages).
        ViewThatFits(in: .horizontal) {
            row(names)
            if names.count > 2 {
                VStack(alignment: .leading, spacing: 4) { row(Array(names.prefix(2))); row(Array(names.dropFirst(2))) }
            }
            VStack(alignment: .leading, spacing: 4) { ForEach(names) { label($0) } }
        }
        .foregroundStyle(Palette.muted)
    }

    private func row(_ names: [Name]) -> some View {
        HStack(spacing: 0) {
            ForEach(names) { name in
                if name.id != names.first?.id { Spacer(minLength: 10) }
                label(name)
            }
        }
    }

    private func label(_ name: Name) -> some View {
        HStack(spacing: 6) {
            switch name.mark {
            case .dot(let color): Circle().fill(color).frame(width: 9, height: 9)
            case .sport(let symbol): Image(systemName: symbol).scaledFont(14, weight: .medium).foregroundStyle(FoodLook.training).accessibilityHidden(true)
            case .none: EmptyView()
            }
            Text(verbatim: name.text)
            if let value = name.value { Text(verbatim: value).fontWeight(.semibold).foregroundStyle(Palette.ink) }
        }
        .scaledFont(14)
        .lineLimit(1)
        .fixedSize()
    }

    private var names: [Name] {
        let week = food.weekChange?.kcal ?? 0, green = Name.Mark.dot(Palette.Data.good)
        var list: [(Name.Mark, String, String?)] = []
        if let parts = food.targetParts {
            list.append((green, L10n.tr("Základ"), Fmt.int(parts.base)))
        } else {
            list.append((green, L10n.tr("Vlastní cíl"), Fmt.int((food.target ?? 0) - week)))
        }
        if week != 0 { list.append((.none, L10n.tr("Týden"), Fmt.signed(week))) }
        if let parts = food.targetParts {
            if parts.workouts > 0 { list.append(training(parts, "done", parts.workouts)) }
            if parts.planned > 0 { list.append(training(parts, "planned", parts.planned)) }
            if parts.workouts <= 0 && parts.planned <= 0 { list.append((.none, L10n.tr("Den volna"), nil)) }
        }
        if case .over(let kcal) = sum.verdict { list.append((.dot(FoodLook.over), L10n.tr("Navíc"), Fmt.int(kcal))) }
        return list.enumerated().map { Name(id: $0, mark: $1.0, text: $1.1, value: $1.2) }
    }

    /// One sport by its name, more of them together.
    private func training(_ parts: FoodSnapshot.TargetParts, _ kind: String, _ kcal: Double) -> (Name.Mark, String, String?) {
        let items = (parts.items ?? []).filter { $0.kind == kind }
        let sports = Set(items.map { FoodWeek.Day.Workout(kind: kind, type: $0.type).sport })
        let one = sports.count == 1 ? sports.first : nil
        let symbol = one.flatMap(Self.symbol) ?? "figure.mixed.cardio"
        let text = kind == "planned" ? one.flatMap { Self.planned[$0] } ?? "Naplánováno" : one.flatMap { $0 == "Trénink" ? nil : $0 } ?? "Tréninky"
        return (.sport(symbol), L10n.tr(text), "+" + Fmt.int(kcal))
    }

    private static let planned = ["Jízda": "Jízda v plánu", "Běh": "Běh v plánu", "Plavání": "Plavání v plánu", "Posilovna": "Posilovna v plánu"]

    private static func symbol(_ sport: String) -> String? {
        ["Jízda": "bicycle", "Běh": "figure.run", "Plavání": "figure.pool.swim", "Posilovna": "dumbbell", "Chůze": "figure.walk"][sport]
    }
}

/// "Photo", "Search" and "Barcode" under the Today card.
struct FoodActions: View {
    let start: (FoodStart) -> Void
    let scan: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            pill("Vyfotit", strong: true) { start(.photo) }
            pill("Hledat") { start(.search) }
            pill("Čárový kód", action: scan)
        }
    }

    private func pill(_ title: String, strong: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(15, weight: strong ? .semibold : .regular)
                .foregroundStyle(strong ? Palette.onButton : Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(strong ? Palette.button : Palette.cardLift, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// Without a target (the body details were skipped): what sets it and the way
/// there, never "0 of 0" or a made-up number (D-JIDLO-1, critic's version).
struct NoTargetCard: View {
    let action: () -> Void

    var body: some View {
        Card {
            Text(verbatim: L10n.tr("Nastav si denní cíl")).font(Typo.heading(22)).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr("Cíl se řídí tvou váhou, výškou, tréninkem a cílem."))
                .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            Button(action: action) {
                Text(verbatim: L10n.tr("Nastavit cíl")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .padding(.horizontal, 20).frame(minHeight: 44)
                    .background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }
}
