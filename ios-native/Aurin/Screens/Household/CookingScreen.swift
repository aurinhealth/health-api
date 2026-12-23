import SwiftUI

/// Cooking one dish step by step, full screen (approved `household`): what to
/// prepare, one step at a time with its timers, and the plates and boxes at the end.
struct CookingScreen: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    let meal: String
    var store: MealPlanStore = .shared
    var now: CookingNow = .shared
    @State private var failed = false
    /// Another dish still on the stove: asked before it is thrown away.
    @State private var replaces = false

    private var dish: PlannedDish? { store.day(date)?.meals.first { $0.type == meal }?.recipe }
    /// The session of this meal, also after the plan changed under it.
    private var session: CookSession? { now.session.flatMap { $0.date == date && $0.meal == meal ? $0 : nil } }

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            if let session {
                if session.finished { CookedPage(session: session, store: store, close: close) } else { CookingPages(session: session, now: now, leave: { dismiss() }, drop: close) }
            } else {
                VStack(spacing: 24) {
                    HStack {
                        CookChrome(title: "Zavřít") { dismiss() }
                        Spacer()
                    }
                    if failed {
                        RetryRow(message: "Recept se nepodařilo načíst") { await start() }.padding(18).cardSurface(cornerRadius: 22)
                    } else {
                        ProgressView().padding(.top, 120)
                    }
                    Spacer()
                }
                .padding(.horizontal, PageGrid.margin)
            }
        }
        .task {
            if let other = now.session, session == nil, !other.finished { replaces = true } else { await start() }
        }
        .alert(L10n.tr("Začít vařit jiné jídlo?"), isPresented: $replaces) {
            Button(L10n.tr("Začít znovu"), role: .destructive) { Task { await start() } }
            Button(L10n.tr("Zrušit"), role: .cancel) { dismiss() }
        } message: { Text(verbatim: L10n.f("Právě vaříš %@. Jeho kroky a časovače se smažou.", now.session?.dish.title ?? "")) }
        .onAppear { ScreenAwake.hold("cooking", watchMaySleep: false) }
        .onDisappear { ScreenAwake.release("cooking") }
    }

    private func close() {
        now.stop()
        dismiss()
    }

    private func start() async {
        guard session == nil || session?.finished == true else { return }
        guard let dish, !model.demo else { failed = true; return }
        let batch = store.batch(dish, date: date, meal: meal)
        guard batch.servings > 0 else { failed = true; return }
        failed = false
        do {
            let guide = try await model.api.cookGuide(id: dish.id, servings: batch.servings, carb: batch.carbServings)
            now.start(CookSession(dish: dish, date: date, meal: meal, planned: batch, plannedGuide: guide, guide: guide))
        } catch {
            if !AppModel.isCancellation(error) { failed = true }
        }
    }
}

/// The quiet words in the corners ("Close", "Ingredients").
struct CookChrome: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(16, weight: .medium).foregroundStyle(Palette.ink)
                .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// "Missing ingredient?".
struct MissingButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text("Něco chybí?").scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(1)
                .padding(.horizontal, 14).frame(minHeight: 44).background(Palette.cardLift, in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct CookingPages: View {
    let session: CookSession
    let now: CookingNow
    /// Closes the screen, the pot stays on.
    let leave: () -> Void
    /// Closes and forgets it: nothing was started yet.
    let drop: () -> Void
    @State private var missing = false
    @State private var list = false
    @State private var leaving = false

    var body: some View {
        Group {
            if session.step < 0 { ingredients } else if let step = session.current { page(step) }
        }
        .sheet(isPresented: $missing) { MissingSheet(now: now) }
        .sheet(isPresented: $list) {
            SheetFrame(title: "Suroviny") {
                IngredientChecks(session: session, now: now).padding(.bottom, 20)
            }
        }
        .alert(L10n.tr("Odejít od vaření?"), isPresented: $leaving) {
            Button(L10n.tr("Vařit dál"), role: .cancel) {}
            Button(L10n.tr("Odejít"), role: .destructive, action: leave)
        } message: { Text("Časovače poběží dál. Vrátíš se přes Jídla tento týden.") }
    }

    // MARK: Ingredients

    private var ingredients: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    CookChrome(title: "Zavřít") { if session.ready.isEmpty, session.changes.isEmpty { drop() } else { leave() } }
                    Spacer()
                    MissingButton { missing = true }
                }
                MealTitle(text: L10n.tr("Suroviny"))
                Text(verbatim: session.dish.title + ", " + L10n.plural("%lld porcí", session.outcome.batch.plates) + (session.guide.minutes.map { ", " + L10n.f("asi %@", Fmt.duration($0)) } ?? ""))
                    .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                ForEach(Array(session.changes.enumerated()), id: \.offset) { ChangeRow(change: $0.element, session: session, now: now) }
                IngredientChecks(session: session, now: now)
                if session.guide.bigger == true {
                    Text("Vaříš víc porcí najednou. Vezmi větší hrnec nebo víc pánví.").scaledFont(14).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                LabelNote(contains: session.guide.allergens, mayContain: session.guide.mayContain ?? [])
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 8).padding(.bottom, 20)
        }
        .pinnedButton { PrimaryButton(title: L10n.tr("Začít vařit")) { withMotion(.snappy) { now.go(0) } } }
    }

    // MARK: A step

    /// The countdowns started in this step.
    private var own: [CookTimer] { session.timers.filter { $0.step == session.step } }
    private var others: [CookTimer] { session.timers.filter { $0.step != session.step } }
    private var isLast: Bool { session.step == session.guide.steps.count - 1 }
    private var needsHeat: Bool { session.current?.heat != nil && !session.checked.contains(session.step) }

    private func page(_ step: CookGuide.Step) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    CookChrome(title: "Zavřít") { leaving = true }
                    Spacer()
                    CookChrome(title: "Suroviny") { list = true }
                }
                progress
                if !others.isEmpty {
                    TimelineView(.periodic(from: .now, by: 1)) { context in
                        FlowLayout(spacing: 8) {
                            ForEach(others) { timer in
                                Button { now.go(timer.step) } label: { TimerChip(timer: timer, now: context.date) }.buttonStyle(.plain)
                            }
                        }
                    }
                }
                Text(verbatim: step.title + (step.minutes.map { ", " + Fmt.duration($0) } ?? "")).scaledFont(22, weight: .semibold).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                lines(step)
                tiles(step)
                if weighs { CookedSide(session: session, now: now) }
                if isLast { shares } else { timers(step) }
                if let heat = step.heat { heatCheck(heat) }
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 8).padding(.bottom, 20)
        }
        .id(session.step)
        .pinnedButton { bottom }
    }

    private var progress: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: L10n.f("Krok %1$@ z %2$@", String(session.step + 1), String(session.guide.steps.count))).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
            HStack(spacing: 4) {
                ForEach(session.guide.steps.indices, id: \.self) { i in
                    Capsule().fill(i <= session.step ? MealLook.person(0) : Palette.track).frame(height: 8)
                }
            }
            .accessibilityHidden(true)
        }
    }

    private func lines(_ step: CookGuide.Step) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(step.lines.enumerated()), id: \.offset) { i, line in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    if step.lines.count > 1 {
                        Text(verbatim: "\(i + 1)").font(Typo.number(24)).foregroundStyle(MealLook.onMint).frame(minWidth: 18, alignment: .leading)
                    }
                    Text(StepText.strong(line)).scaledFont(20).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                }
                .padding(.vertical, 10)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func tiles(_ step: CookGuide.Step) -> some View {
        let foods = step.ingredients.compactMap { id in session.guide.ingredients.first { $0.id == id } }
        return FlowLayout(spacing: 6) {
            ForEach(foods) { food in
                HStack(spacing: 10) {
                    FoodThumb(name: food.name)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: food.name).scaledFont(14).foregroundStyle(Palette.muted)
                        Text(verbatim: FoodAmountText.needed(food)).scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink)
                    }
                }
                .padding(.leading, 12).padding(.trailing, 18).padding(.vertical, 10)
                .cardSurface(cornerRadius: 20)
                .accessibilityElement(children: .combine)
            }
        }
    }

    /// The step after which the side is weighed: the last one before the plates.
    private var weighs: Bool {
        session.planned.freshSide && session.guide.cookedPerServing.carb > 0 && session.outcome.batch.carbServings > 0
            && session.step == max(0, session.guide.steps.count - 2)
    }

    // MARK: Timers and checks

    @ViewBuilder private func timers(_ step: CookGuide.Step) -> some View {
        ForEach(own) { timer in RunningTimer(timer: timer, now: now) }
        let started = Set(own.map(\.label))
        ForEach(Array(step.timers.enumerated()), id: \.offset) { i, timer in
            let label = timer.label ?? step.title
            let name = step.timers.filter { ($0.label ?? step.title) == label }.count > 1 ? label + " \(i + 1)" : label
            if !started.contains(name) {
                VStack(spacing: 12) {
                    TimerRing(label: name, text: TimerChip.clock(Double(timer.seconds)), fraction: 1)
                    if timer.eachSide == true { Text("Z každé strany").scaledFont(14).foregroundStyle(Palette.muted) }
                    if let until = timer.until { Text(verbatim: L10n.f("Podle receptu až %@", Fmt.duration(until / 60))).scaledFont(14).foregroundStyle(Palette.muted) }
                    SoftButton(title: "Spustit", strong: true, onCard: false) { now.startTimer(name, seconds: Double(timer.seconds), step: session.step) }
                        .frame(maxWidth: 200)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 10)
            }
        }
    }

    private func heatCheck(_ heat: CookGuide.Heat) -> some View {
        let on = session.checked.contains(session.step)
        return Button { now.confirm(session.step, !on) } label: {
            HStack(spacing: 12) {
                CheckRing(on: on)
                Text(verbatim: heat.place.map { L10n.f("%1$@ °C, %2$@", String(heat.celsius), $0) } ?? L10n.f("%@ °C uvnitř", String(heat.celsius)))
                    .scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink)
                Spacer(minLength: 0)
            }
            .padding(16).frame(minHeight: 56).cardSurface(cornerRadius: 20)
            .padding(10).background(MealLook.mint, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var shares: some View { SharesList(session: session, trailing: { _ in EmptyView() }) }

    // MARK: Bottom

    private var bottom: some View {
        VStack(spacing: 8) {
            HStack {
                if !isLast, session.guide.steps.indices.contains(session.step + 1) {
                    Text(verbatim: L10n.f("Pak: %@", session.guide.steps[session.step + 1].title)).scaledFont(14).foregroundStyle(Palette.muted).lineLimit(2)
                }
                Spacer(minLength: 8)
                MissingButton { missing = true }
            }
            HStack(spacing: 8) {
                Button { withMotion(.snappy) { now.go(session.step - 1) } } label: {
                    Text("Zpět").scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink).frame(maxWidth: 130, minHeight: 50).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                PrimaryButton(title: L10n.tr(isLast ? "Dokončit" : "Další krok")) {
                    withMotion(.snappy) { if isLast { now.finish() } else { now.go(session.step + 1) } }
                }
                .disabled(needsHeat)
            }
            if needsHeat { Text("Nejdřív potvrď teplotu").scaledFont(14).foregroundStyle(Palette.muted) }
        }
    }
}

/// The empty or ticked circle of a check.
struct CheckRing: View {
    let on: Bool
    var size: CGFloat = 24

    var body: some View {
        ZStack {
            if on {
                Circle().fill(MealLook.person(0))
                Image(systemName: "checkmark").font(.system(size: size * 0.46, weight: .bold)).foregroundStyle(.white)
            } else {
                Circle().strokeBorder(MealLook.onMint, lineWidth: 1.6)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

enum StepText {
    /// Amounts, times and temperatures in bold.
    static func strong(_ line: String) -> AttributedString {
        var text = AttributedString(line)
        guard let regex = try? NSRegularExpression(pattern: "\\d+(?:[.,]\\d+)?(?:\\s?[-–]\\s?\\d+)?\\s?(?:g|kg|ml|l|min|s|h|°C)(?![\\p{L}\\d])") else { return text }
        for match in regex.matches(in: line, range: NSRange(line.startIndex..., in: line)) {
            guard let range = Range(match.range, in: line), let own = Range(range, in: text) else { continue }
            text[own].inlinePresentationIntent = .stronglyEmphasized
        }
        return text
    }
}

struct TimerRing: View {
    let label: String
    let text: String
    let fraction: Double

    var body: some View {
        ZStack {
            Circle().fill(Palette.cardLift).padding(14)
            TickRing(fraction: fraction, size: 150, ticks: 60, length: 9, width: 2)
            VStack(spacing: 0) {
                Text(verbatim: label).scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                Text(verbatim: text).font(Typo.number(38)).monospacedDigit().dynamicTypeSize(...DynamicTypeSize.denseCap).foregroundStyle(Palette.ink)
            }
            .lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal, 22)
        }
        .frame(width: 150, height: 150)
        .accessibilityElement(children: .combine)
    }
}

struct RunningTimer: View {
    let timer: CookTimer
    let now: CookingNow

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let left = timer.remaining(context.date), done = timer.isDone(context.date)
            VStack(spacing: 12) {
                TimerRing(label: timer.label, text: done ? L10n.tr("Čas vypršel") : TimerChip.clock(left), fraction: timer.total > 0 ? left / timer.total : 0)
                HStack(spacing: 8) {
                    if done {
                        button("Vypnout časovač", strong: false) { now.dismiss(timer.id) }
                    } else if timer.paused {
                        button("Pokračovat", strong: true) { now.resume(timer.id) }
                    } else {
                        button("Pozastavit", strong: true) { now.pause(timer.id) }
                    }
                    button("+1 min", strong: false) { now.addMinute(timer.id) }
                    if !done { button("Zrušit", strong: false) { now.dismiss(timer.id) } }
                }
            }
            .frame(maxWidth: .infinity).padding(.top, 10)
        }
    }

    private func button(_ title: String, strong: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(16, weight: .semibold).foregroundStyle(strong ? Palette.onButton : Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, minHeight: 46).background(strong ? Palette.button : Palette.cardLift, in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// "Cooked rice − 405 g +": the weight as it came out, for everyone's share.
struct CookedSide: View {
    let session: CookSession
    let now: CookingNow

    private var expected: Double { PortionsCard.rounded(session.outcome.batch.carbServings * session.guide.cookedPerServing.carb) }
    private var grams: Double { session.cookedSide ?? expected }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: L10n.f("Uvařeno: %@", session.guide.ingredients.first { $0.kind == "carb" }?.name ?? "")).scaledFont(20, weight: .semibold).foregroundStyle(Palette.ink)
            GramStepper(grams: grams, label: L10n.tr("Uvařená váha")) { now.weigh($0) }
        }
        .padding(.top, 6)
    }
}

/// − 405 g +, by 5 g.
struct GramStepper: View {
    let grams: Double
    let label: String
    var step: Double = 5
    var limit: Double = 5000
    let set: (Double) -> Void

    var body: some View {
        HStack(spacing: 10) {
            button("minus") { set(max(0, grams - step)) }
            Text(verbatim: Fmt.int(grams) + " g").font(Typo.number(28)).foregroundStyle(Palette.ink).frame(maxWidth: .infinity).lineLimit(1).minimumScaleFactor(0.6)
            button("plus") { set(min(limit, grams + step)) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(Fmt.int(grams) + " g")
        .accessibilityAdjustableAction { set($0 == .increment ? min(limit, grams + step) : max(0, grams - step)) }
    }

    private func button(_ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(16, weight: .semibold, cap: .denseCap).foregroundStyle(MealLook.onMint)
                .frame(maxWidth: .infinity, minHeight: 46).background(Palette.ink.opacity(0.07), in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .buttonRepeatBehavior(.enabled)
    }
}

struct IngredientChecks: View {
    let session: CookSession
    let now: CookingNow

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(session.guide.ingredients.enumerated()), id: \.element.id) { i, item in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                let on = session.ready.contains(item.id)
                Button { now.toggleReady(item.id) } label: {
                    HStack(spacing: 12) {
                        CheckRing(on: on)
                        IngredientRow(item: item, note: session.planned.freshSide && item.kind == "carb" && !session.planned.boxes.isEmpty ? L10n.tr("na teď") : nil)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
    }
}

/// Tonight's plates and the boxes, each meal with its heading.
struct SharesList<Trailing: View>: View {
    let session: CookSession
    @ViewBuilder let trailing: (CookMeal) -> Trailing

    var body: some View {
        let batch = session.outcome.batch
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(batch.meals.enumerated()), id: \.element.id) { i, meal in
                MealHeading(text: i == 0 ? L10n.tr("Teď na stůl") : L10n.f("Do lednice na %@", Fmt.weekdayDayMonthShort(meal.date))) { trailing(meal) }
                    .padding(.top, i == 0 ? 6 : 16)
                PortionsCard(meal: meal, guide: session.guide, names: session.dish.plate ?? [session.dish.title], box: i > 0,
                             cookedSide: i == 0 ? session.cookedSide : nil, freshSide: batch.freshSide)
            }
        }
    }
}

/// After the last step: who gets what, and one tap to log the user's plate.
struct CookedPage: View {
    @Environment(AppModel.self) private var model
    let session: CookSession
    let store: MealPlanStore
    let close: () -> Void
    @State private var moving: CookMeal?

    private var planned: FoodSnapshot.Meal? { store.day(session.date)?.meals.first { $0.type == session.meal } }
    private var logged: Bool { planned.map(MealPlanStore.isLogged) ?? false }
    private var iEat: Bool { session.outcome.batch.meals.first?.eaters.contains { $0.id == Eater.me } ?? false }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CookChrome(title: "Zavřít", action: close)
                MealTitle(text: L10n.f("Uvařeno, %@", L10n.plural("%lld porcí", session.outcome.batch.plates)))
                HStack(spacing: 12) {
                    FoodCluster(names: session.dish.plate ?? [session.dish.title], size: 48)
                    Text(verbatim: session.dish.title).scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                }
                SharesList(session: session) { meal in
                    let name = Text(verbatim: L10n.tr(MealSlot.labels[meal.meal] ?? "Jídlo")).font(Typo.bodyStrong).foregroundColor(MealLook.onMint)
                    if meal.id != session.outcome.batch.meals.first?.id, meal.meal == "lunch", store.canMove(meal.date), meal.eaters.contains(where: { $0.id == Eater.me }) {
                        Button { moving = meal } label: {
                            HStack(spacing: 6) {
                                store.swapped.contains(meal.date) ? Text(verbatim: L10n.tr("Večeře")).font(Typo.bodyStrong).foregroundColor(MealLook.onMint) : name
                                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(MealLook.onMint)
                            }
                            .frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    } else { name }
                }
                if session.planned.freshSide {
                    Text("Váhy krabiček jsou bez přílohy. Uvařenou přílohu zvaž a rozděl ve stejném poměru.").scaledFont(14).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let storage = session.guide.storage {
                    Text(verbatim: storage).scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 8).padding(.bottom, 20)
        }
        .pinnedButton {
            VStack(spacing: 4) {
                if iEat, !logged { PrimaryButton(title: L10n.tr("Zapsat moji porci"), action: log).disabled(model.demo) }
                Button(action: close) {
                    Text("Hotovo").scaledFont(17, weight: .semibold).foregroundStyle(MealLook.onMint).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .sheet(item: $moving) { EatAtSheet(meal: $0, session: session, store: store) }
    }

    private func log() {
        let id = store.log(model, session.dish, values: session.plate(), meal: session.meal, date: session.date)
        close()
        model.confirmFood([session.dish.title], meal: session.meal, day: session.date, ids: [id])
    }
}

/// "Eat this at": lunch or dinner of the box's day, and how much of it is mine.
struct EatAtSheet: View {
    @Environment(\.dismiss) private var dismiss
    let meal: CookMeal
    let session: CookSession
    let store: MealPlanStore
    @State private var atDinner = false
    @State private var grams = 0.0

    private var perServing: Double { session.guide.cookedPerServing.dish + (session.planned.freshSide ? 0 : session.guide.cookedPerServing.carb) }
    /// My box as planned, before any change here.
    private var full: Double {
        max(1, (meal.eaters.first { $0.id == Eater.me }?.base ?? 1) * perServing)
    }

    var body: some View {
        SheetFrame(title: "Kdy to sníš") {
            VStack(alignment: .leading, spacing: 16) {
                Text(verbatim: Fmt.weekdayDayMonthShort(meal.date)).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                HStack(spacing: 8) {
                    ForEach([false, true], id: \.self) { dinner in
                        SoftButton(title: dinner ? "Večeře" : "Oběd", strong: atDinner == dinner, onCard: false) { atDinner = dinner }
                            .accessibilityAddTraits(atDinner == dinner ? .isSelected : [])
                    }
                }
                Text("Moje porce").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                GramStepper(grams: grams, label: L10n.tr("Moje porce"), limit: (full * 2).rounded()) { grams = max(5, $0) }
                PrimaryButton(title: L10n.tr("Hotovo")) {
                    store.eat(meal.date, atDinner: atDinner, share: grams / full)
                    dismiss()
                }
            }
            .padding(.bottom, 20)
        }
        .onAppear {
            atDinner = store.swapped.contains(meal.date)
            grams = PortionsCard.rounded(full * (store.shares[meal.date + ":lunch"] ?? 1))
        }
    }
}
