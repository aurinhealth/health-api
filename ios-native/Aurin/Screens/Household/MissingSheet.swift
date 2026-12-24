import SwiftUI

/// The words for a change to the pot.
enum ChangeText {
    static func food(_ change: CookChange, _ session: CookSession) -> CookGuide.Ingredient? { session.plannedGuide.ingredients.first { $0.id == change.ingredient } }

    /// "Chicken breast 990 → 660 g", "Cashews → Pumpkin seeds".
    static func title(_ change: CookChange, _ session: CookSession) -> String {
        guard let food = food(change, session) else { return "" }
        switch change.kind {
        case .less: return food.name + " " + fromTo(food, food.exact, change.grams)
        case .none: return L10n.f("Bez suroviny: %@", food.name)
        case .swapped: return food.name + " → " + (change.instead?.name ?? "")
        }
    }

    static func fromTo(_ food: CookGuide.Ingredient, _ from: Double, _ to: Double) -> String {
        if food.unitKey != nil, let per = food.gramPerUnit, per > 0 {
            return Fmt.int((from / per).rounded()) + " → " + FoodAmountText.needed(food, grams: to)
        }
        return Fmt.int(FoodAmountText.rounded(from)) + " → " + Fmt.int(FoodAmountText.rounded(to)) + " g"
    }

    static func note(_ note: CookOutcome.Note) -> String {
        switch note {
        case .dinnerFirst: L10n.tr("Nejdřív se najíte teď, zbytek půjde do krabiček.")
        case .dinnerOnly: L10n.tr("Vystačí jen na teď, bez krabiček.")
        case .smallerPortions: L10n.tr("Vystačí na menší porce pro všechny.")
        case .shareSide: L10n.tr("Porce zůstanou, jen přílohy bude méně.")
        case .keepPortions: L10n.tr("Porce zůstanou stejné.")
        case .keepProtein: L10n.tr("Porce i příloha zůstanou stejné.")
        }
    }
}

/// A change already made, with Undo.
struct ChangeRow: View {
    @Environment(AppModel.self) private var model
    let change: CookChange
    let session: CookSession
    let now: CookingNow
    @State private var busy = false
    @State private var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text(verbatim: ChangeText.title(change, session)).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Button {
                    busy = true
                    Task {
                        failed = !(await now.update(model, session.changes.filter { $0.ingredient != change.ingredient }))
                        busy = false
                    }
                } label: {
                    Text("Vrátit zpět").scaledFont(15, weight: .semibold).foregroundStyle(MealLook.onMint).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).disabled(busy)
            }
            if failed { Text("Recept se nepodařilo upravit. Zkus to znovu.").scaledFont(14).foregroundStyle(Palette.rust) }
        }
        .padding(.horizontal, 16).padding(.vertical, 4).cardSurface(cornerRadius: 22)
    }
}

extension CookingNow {
    /// The recipe for what is there. False when the new amounts could not be loaded; nothing changed then.
    func update(_ model: AppModel, _ changes: [CookChange]) async -> Bool {
        guard let session else { return false }
        if changes.isEmpty {
            apply([], guide: session.plannedGuide)
            return true
        }
        let batch = session.planned.outcome(session.plannedGuide, changes: changes).batch
        let same = abs(batch.servings - session.planned.servings) < 0.005 && abs(batch.carbServings - session.planned.carbServings) < 0.005
        var guide: CookGuide? = same ? session.plannedGuide : nil
        if guide == nil, batch.servings > 0 {
            guide = try? await model.api.cookGuide(id: session.dish.id, servings: batch.servings, carb: batch.carbServings)
        }
        // Another number of steps would lose the cook's place and the timers' steps.
        guard let guide, session.step < guide.steps.count, self.session?.startedAt == session.startedAt else { return false }
        apply(changes, guide: guide.adjusted(changes))
        return true
    }
}

/// "Missing ingredient?": which food, how much of it is there or what to use
/// instead, and what it does to the plates and boxes before anything changes.
struct MissingSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let now: CookingNow
    var shopping: ShoppingStore = .shared

    enum Page: Equatable {
        case list
        case food(Int)
        case review(CookChange)
        case done(CookChange)
    }

    @State var page: Page = .list
    @State private var none = false
    @State private var grams = 0.0
    @State private var busy = false
    @State private var failed = false
    @State private var added: Set<String> = []

    var body: some View {
        SheetFrame(title: title) {
            if let session = now.session {
                VStack(alignment: .leading, spacing: 12) {
                    if !session.timers.isEmpty {
                        TimelineView(.periodic(from: .now, by: 1)) { context in
                            FlowLayout(spacing: 8) { ForEach(session.timers) { TimerChip(timer: $0, now: context.date) } }
                        }
                    }
                    switch page {
                    case .list: list(session)
                    case .food(let id): if let food = session.plannedGuide.ingredients.first(where: { $0.id == id }) { detail(food, session) }
                    case .review(let change): review(change, session)
                    case .done(let change): done(change, session)
                    }
                    if failed { Text("Recept se nepodařilo upravit. Zkus to znovu.").scaledFont(14).foregroundStyle(Palette.rust) }
                }
                .padding(.bottom, 20)
            }
        }
    }

    private var title: String {
        switch page {
        case .list: "Co ti chybí?"
        case .food(let id): now.session?.plannedGuide.ingredients.first { $0.id == id }?.name ?? ""
        case .review: "Kontrola změny"
        case .done: "Recept upraven"
        }
    }

    // MARK: Which food

    /// Already in the pan: used in a step gone by and in none ahead.
    private func isUsed(_ food: CookGuide.Ingredient, _ session: CookSession) -> Bool {
        guard session.step > 0 else { return false }
        let steps = session.guide.steps
        return steps.prefix(session.step).contains { $0.ingredients.contains(food.id) } && !steps.dropFirst(session.step).contains { $0.ingredients.contains(food.id) }
    }

    private func list(_ session: CookSession) -> some View {
        // Salt and spices last.
        let foods = session.plannedGuide.ingredients.filter { $0.toTaste != true } + session.plannedGuide.ingredients.filter { $0.toTaste == true }
        return VStack(spacing: 8) {
            ForEach(foods) { food in
                let used = isUsed(food, session)
                if used || food.toTaste == true {
                    let skipped = session.changes.contains { $0.ingredient == food.id }
                    row(food.name, note: skipped ? L10n.tr("Vynecháno") : FoodAmountText.needed(food) + (used ? ", " + L10n.tr("už použito") : ""), picture: food.name) {
                        // Salt is skipped before the cooking, later it may be in already.
                        if food.toTaste == true, session.step < 0 {
                            capsule(skipped ? "Vrátit zpět" : "Vynechat", enabled: !busy) { skip(food, session, on: !skipped) }
                        }
                        addCapsule(food, grams: food.exact)
                    }
                    .opacity(used ? 0.8 : 1)
                } else {
                    Button {
                        open(food, session)
                    } label: {
                        row(food.name, note: session.changes.first { $0.ingredient == food.id }.map { ChangeText.title($0, session) } ?? FoodAmountText.needed(food), picture: food.name) {
                            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func row(_ name: String, note: String, picture: String, @ViewBuilder trailing: () -> some View) -> some View {
        HStack(spacing: 12) {
            FoodThumb(name: picture)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: name).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted)
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            trailing()
        }
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 16).padding(.vertical, 12).frame(minHeight: 72).cardSurface(cornerRadius: 26)
        .accessibilityElement(children: .combine)
    }

    private func open(_ food: CookGuide.Ingredient, _ session: CookSession) {
        let change = session.changes.first { $0.ingredient == food.id }
        none = change.map { $0.kind != .less } ?? false
        grams = change?.kind == .less ? change?.grams ?? 0 : food.exact
        failed = false
        withMotion(.snappy) { page = .food(food.id) }
    }

    // MARK: How much

    private func unit(_ food: CookGuide.Ingredient) -> Double { food.unitKey != nil ? food.gramPerUnit ?? 1 : food.exact >= 100 ? 10 : food.exact >= 20 ? 5 : 1 }

    @ViewBuilder private func detail(_ food: CookGuide.Ingredient, _ session: CookSession) -> some View {
        HStack(spacing: 18) {
            FoodCluster(names: [food.name], size: 96)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: L10n.f("Potřebuješ %@", FoodAmountText.needed(food))).font(Typo.body).foregroundStyle(Palette.muted)
                Text(verbatim: L10n.plural("%lld porcí", session.planned.plates)).font(Typo.heading(34, relativeTo: .title)).foregroundStyle(Palette.ink)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        HStack(spacing: 0) {
            ForEach([false, true], id: \.self) { all in
                Button { withMotion(.snappy) { none = all } } label: {
                    Text(verbatim: L10n.tr(all ? "Nemám nic" : "Mám méně")).scaledFont(16, weight: .semibold)
                        .foregroundStyle(none == all ? Palette.onButton : Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity, minHeight: 44).background(none == all ? Palette.button : .clear, in: Capsule()).contentShape(Capsule())
                }
                .buttonStyle(.plain).accessibilityAddTraits(none == all ? .isSelected : [])
            }
        }
        .padding(4).background(Palette.cardLift, in: Capsule())
        if none { nothing(food, session) } else { less(food, session) }
        AddLink2(title: L10n.f("Přidat na seznam: %@", food.name), added: added.contains(food.name)) { add(food, grams: none ? food.exact : max(0, food.exact - grams)) }
        Button { withMotion(.snappy) { page = .list } } label: {
            Text("Jiné suroviny").scaledFont(16, weight: .medium).foregroundStyle(MealLook.onMint).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder private func less(_ food: CookGuide.Ingredient, _ session: CookSession) -> some View {
        let step = unit(food)
        // Whole pieces or grams typed on the keyboard.
        let typed = Binding<String>(get: { String(Int((food.unitKey != nil ? grams / step : grams).rounded())) },
                                    set: { grams = min(food.exact, (Double($0.filter(\.isNumber).prefix(5)) ?? 0) * (food.unitKey != nil ? step : 1)) })
        HStack(spacing: 12) {
            round("minus") { grams = max(0, ((grams - step) / step).rounded() * step) }
            VStack(spacing: 0) {
                TextField("", text: typed).keyboardType(.numberPad).multilineTextAlignment(.center)
                    .font(Typo.number(38)).foregroundStyle(Palette.ink).frame(minHeight: 44)
                Text(verbatim: food.unitKey == nil ? L10n.tr("g k dispozici") : L10n.tr("kusů k dispozici")).scaledFont(14).foregroundStyle(Palette.muted)
            }
            .frame(maxWidth: .infinity)
            round("plus") { grams = min(food.exact, ((grams + step) / step).rounded() * step) }
        }
        .padding(10).cardSurface(cornerRadius: 22)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(L10n.f("Mám: %@", food.name))
        .accessibilityValue(FoodAmountText.needed(food, grams: grams))
        .accessibilityAdjustableAction { grams = $0 == .increment ? min(food.exact, grams + step) : max(0, grams - step) }
        let change = CookChange(ingredient: food.id, kind: .less, grams: grams)
        if grams >= food.exact {
            hint("Máš dost, nic se nemění.")
        } else if grams <= 0 {
            SoftButton(title: "Najít náhradu", onCard: false) { withMotion(.snappy) { none = true } }
        } else if tooLittle(food) {
            hint("Na rozdělení je to moc málo. Zkus náhradu.")
        } else { effect(change, session) }
        PrimaryButton(title: L10n.tr("Přepočítat recept"), busy: busy) { apply(change, session) }.disabled(busy || grams >= food.exact || grams <= 0 || tooLittle(food))
    }

    /// Under a tenth of the main food, or a twentieth of the side, makes no portions.
    private func tooLittle(_ food: CookGuide.Ingredient) -> Bool {
        guard food.exact > 0 else { return false }
        return grams / food.exact < (["protein", "main"].contains(food.kind) ? 0.1 : food.kind == "carb" ? 0.05 : 0)
    }

    private func hint(_ key: String) -> some View {
        Text(verbatim: L10n.tr(key)).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private func skip(_ food: CookGuide.Ingredient, _ session: CookSession, on: Bool) {
        busy = true
        Task {
            let others = session.changes.filter { $0.ingredient != food.id }
            failed = !(await now.update(model, on ? others + [CookChange(ingredient: food.id, kind: .none)] : others))
            busy = false
        }
    }

    @ViewBuilder private func nothing(_ food: CookGuide.Ingredient, _ session: CookSession) -> some View {
        if !food.instead.isEmpty {
            Text("Použij místo toho").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
            ForEach(food.instead) { other in
                Button {
                    failed = false
                    withMotion(.snappy) { page = .review(CookChange(ingredient: food.id, kind: .swapped, instead: other)) }
                } label: {
                    row(other.name, note: FoodAmountText.grams(FoodAmountText.rounded(food.exact)), picture: other.name) {
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        if ["protein", "main"].contains(food.kind) {
            Text("Bez hlavní suroviny jídlo nedává smysl. Před výměnou zkontroluj složení na obalu.").scaledFont(14).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            let change = CookChange(ingredient: food.id, kind: .none)
            effect(change, session)
            PrimaryButton(title: L10n.tr("Vařit bez toho"), busy: busy) { apply(change, session) }.disabled(busy)
        }
    }

    private func round(_ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(17, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 58, height: 58).background(Palette.background, in: Circle()).contentShape(Circle())
        }
        .buttonStyle(.plain).buttonRepeatBehavior(.enabled)
    }

    // MARK: What it does

    private func changes(_ change: CookChange, _ session: CookSession) -> [CookChange] { session.changes.filter { $0.ingredient != change.ingredient } + [change] }

    @ViewBuilder private func effect(_ change: CookChange, _ session: CookSession) -> some View {
        let outcome = session.planned.outcome(session.plannedGuide, changes: changes(change, session))
        if let note = outcome.note { Text(verbatim: ChangeText.note(note)).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true) }
        OutcomeCard(session: session, outcome: outcome, plate: session.plate(changes(change, session)), changed: true)
    }

    @ViewBuilder private func review(_ change: CookChange, _ session: CookSession) -> some View {
        if let food = ChangeText.food(change, session) {
            row(ChangeText.title(change, session), note: FoodAmountText.grams(FoodAmountText.rounded(food.exact)), picture: change.instead?.name ?? food.name) { EmptyView() }
            effect(change, session)
            Text("Vždy zkontroluj složení na obalu.").scaledFont(14).foregroundStyle(Palette.muted)
            AddLink2(title: L10n.f("Přidat na seznam: %@", food.name), added: added.contains(food.name)) { add(food, grams: food.exact) }
            PrimaryButton(title: L10n.tr("Přepočítat recept"), busy: busy) { apply(change, session) }.disabled(busy)
        }
    }

    @ViewBuilder private func done(_ change: CookChange, _ session: CookSession) -> some View {
        ForEach(Array(session.changes.enumerated()), id: \.offset) { ChangeRow(change: $0.element, session: session, now: now) }
        OutcomeCard(session: session, outcome: session.outcome, plate: session.plate(), changed: !session.changes.isEmpty)
        VStack(spacing: 0) {
            let foods = session.plannedGuide.ingredients.filter { $0.toTaste != true }
            ForEach(Array(foods.enumerated()), id: \.element.id) { i, food in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                HStack(spacing: 12) {
                    Text(verbatim: session.changes.first { $0.ingredient == food.id }?.instead?.name ?? food.name).font(Typo.body).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    let new = session.outcome.grams[food.id] ?? food.exact
                    Text(verbatim: abs(new - food.exact) < 0.5 || session.changes.contains { $0.ingredient == food.id && $0.kind == .swapped } ? FoodAmountText.needed(food) : ChangeText.fromTo(food, food.exact, new))
                        .font(Typo.body).foregroundStyle(Palette.muted)
                }
                .frame(minHeight: 46)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
        if let food = ChangeText.food(change, session) {
            AddLink2(title: L10n.f("Přidat na seznam: %@", food.name), added: added.contains(food.name)) { add(food, grams: change.kind == .less ? food.exact - change.grams : food.exact) }
        }
        PrimaryButton(title: L10n.tr(session.step < 0 ? "Zpět k surovinám" : "Zpět k vaření")) { dismiss() }
    }

    private func apply(_ change: CookChange, _ session: CookSession) {
        busy = true
        failed = false
        Task {
            let ok = await now.update(model, changes(change, session))
            busy = false
            failed = !ok
            if ok { withMotion(.snappy) { page = .done(change) } }
        }
    }

    // MARK: The list

    private func add(_ food: CookGuide.Ingredient, grams: Double) {
        added.insert(food.name)
        shopping.add(model, food.name + (food.toTaste == true || grams <= 0 ? "" : ", " + FoodAmountText.needed(food, grams: grams)))
    }

    private func addCapsule(_ food: CookGuide.Ingredient, grams: Double) -> some View {
        let done = added.contains(food.name)
        return capsule(done ? "Na seznamu" : "Na seznam", enabled: !done) { add(food, grams: grams) }
    }

    private func capsule(_ title: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(14, weight: .semibold).foregroundStyle(MealLook.onMint).lineLimit(1)
                .padding(.horizontal, 12).frame(minHeight: 44).background(Palette.ink.opacity(0.055), in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain).disabled(!enabled)
    }
}

/// "+ Add chicken breast (330 g) to list".
struct AddLink2: View {
    let title: String
    let added: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label { Text(verbatim: added ? L10n.tr("Na nákupním seznamu") : title) } icon: { Image(systemName: added ? "checkmark" : "plus") }
                .scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                .padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 46).background(Palette.cardLift, in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain).disabled(added)
    }
}

/// "4 servings": who still eats when, and what the user's plate gives.
struct OutcomeCard: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let session: CookSession
    let outcome: CookOutcome
    /// nil: the plan's numbers, or not known when something changed.
    let plate: CookGuide.Per100?
    let changed: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            (Text(verbatim: String(outcome.batch.plates)).font(Typo.number(37)) + Text(verbatim: " " + unit).font(Typo.number(22))).foregroundStyle(Palette.ink)
            let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(alignment: .top, spacing: 6))
            layout {
                ForEach(Array(session.planned.meals.enumerated()), id: \.element.id) { i, meal in
                    column(meal, now: outcome.batch.meals.first { $0.id == meal.id }, first: i == 0)
                }
            }
            if let values {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: L10n.f("Tvoje porce, %@ kcal", Fmt.int(values.kcal))).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                    MacroLine(carbs: values.carbs, protein: values.protein, fat: values.fat)
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
    }

    private var unit: String {
        let all = L10n.plural("%lld porcí", outcome.batch.plates)
        return all.replacingOccurrences(of: String(outcome.batch.plates), with: "").trimmingCharacters(in: .whitespaces)
    }

    private var values: CookGuide.Per100? {
        if let plate { return plate }
        guard !changed, let kcal = session.dish.eatKcal, let protein = session.dish.eatProtein, let carbs = session.dish.eatCarbs, let fat = session.dish.eatFat else { return nil }
        return CookGuide.Per100(kcal: kcal, protein: protein, carbs: carbs, fat: fat)
    }

    private func column(_ meal: CookMeal, now: CookMeal?, first: Bool) -> some View {
        let name = L10n.tr(MealSlot.labels[meal.meal] ?? "Jídlo")
        return VStack(spacing: 3) {
            Text(verbatim: first ? name : Fmt.weekdayShort(meal.date) + " " + name.lowercased(with: Fmt.locale)).scaledFont(14, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr(now == nil ? "Nevystačí" : first ? "Na stůl" : "Do krabičky")).scaledFont(13).foregroundStyle(Palette.muted)
            if let now {
                FlowLayout(spacing: 3, centered: true) {
                    ForEach(now.eaters) { eater in
                        Text(verbatim: eater.name).scaledFont(13, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(1)
                            .padding(.horizontal, 7).frame(minHeight: 36)
                            .background(first ? Palette.background : MealLook.mint, in: RoundedRectangle(cornerRadius: first ? 18 : 9, style: .continuous))
                    }
                }
                .padding(.top, 4)
            }
        }
        .multilineTextAlignment(.center)
        .padding(.vertical, 8).padding(.horizontal, 4)
        .frame(maxWidth: .infinity)
        .overlay { if now == nil { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.muted, style: StrokeStyle(lineWidth: 1, dash: [3, 3])) } }
        .accessibilityElement(children: .combine)
    }
}
