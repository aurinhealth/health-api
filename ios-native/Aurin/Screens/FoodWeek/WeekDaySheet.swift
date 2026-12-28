import SwiftUI

/// One day of Food → Week: its mountain, what is left, its foods, macros and
/// water. Everything added here goes to this day, whatever day Food shows.
struct WeekDaySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var date: String
    let week: FoodWeek?
    let today: String
    /// The changed days, so the week behind follows at once.
    @Binding var live: [String: FoodSnapshot]
    @AppStorage(WeekDayAnswers.key) private var answers = ""
    @State private var screen = PatchedScreen<FoodSnapshot>(patch: OutboxPatch.food)
    @State private var failed = false
    @State private var attempt = 0
    @State private var adding = false
    @State private var shelf = false
    @State private var editing: FoodSnapshot.Entry?
    @State private var drunk: (id: Int, preset: DrinkPreset, text: String)?

    private var food: FoodSnapshot? { screen.value.flatMap { $0.date == date ? $0 : nil } }
    private var page: WeekPage? { week.flatMap { WeekPage($0, live: live, answers: answers, today: today) } }

    var body: some View {
        VStack(spacing: 0) {
            head
            ScrollView {
                if let page, let index = page.days.firstIndex(where: { $0.date == date }) {
                    WeekDayContent(page: page, index: index, food: food, failed: failed, drunk: drunk?.text,
                                   retry: { attempt += 1 },
                                   add: { model.addDay = date; adding = true },
                                   edit: { editing = $0 },
                                   delete: { entry in Task { await model.deleteFood(id: entry.id, day: date, known: entry) } },
                                   drink: drink, undoDrink: undoDrink, shelf: { shelf = true }, count: count)
                        .padding(.horizontal, 16).padding(.bottom, 28)
                }
            }
        }
        .background(WeekLook.ground)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(WeekLook.ground)
        // The day is held while its sheet is open: a drink or food added here is this day's.
        .onAppear {
            model.addDay = date
            model.daySheet = screen
        }
        .onChange(of: date) { _, day in
            model.addDay = day
            drunk = nil
            screen.clear()
            failed = false
        }
        .task(id: date + "|" + String(attempt)) { await load() }
        .onChange(of: model.writes.items) { old, now in changed(old, now) }
        .onChange(of: screen.value) { _, value in if let value, value.date == date { live[value.date] = value } }
        .sheet(isPresented: $adding, onDismiss: { model.addDay = date }) {
            AddFoodSheet(meal: MealSlot.now(slots: food?.mealSlots ?? model.food?.mealSlots))
        }
        .sheet(isPresented: $shelf) { DrinkShelfSheet() }
        .sheet(item: $editing) { entry in FoodEntryEditSheet(entry: entry, date: date) }
    }

    private var head: some View {
        HStack(spacing: 0) {
            arrow("chevron.left", "Předchozí den", -1)
            Text(verbatim: Fmt.capitalized(Fmt.weekdayDayMonth(date))).font(Typo.heading(24)).foregroundStyle(WeekLook.ink)
                .lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .accessibilityAddTraits(.isHeader)
            arrow("chevron.right", "Další den", 1)
            Button { dismiss() } label: {
                Image(systemName: "xmark").scaledFont(16, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.ink)
                    .frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Zavřít")
            .accessibilityIdentifier("sheet.close")
        }
        .padding(.horizontal, 12).padding(.top, 16).padding(.bottom, 6)
    }

    private func arrow(_ icon: String, _ label: String, _ step: Int) -> some View {
        let next = AppModel.shift(date, by: step)
        let has = next.map { day in week?.days?.contains { $0.date == day } ?? false } ?? false
        return Button { if let next { date = next } } label: {
            Image(systemName: icon).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.ink)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!has)
        .opacity(has ? 1 : 0.3)
        .accessibilityLabel(L10n.tr(label))
    }

    // MARK: The day's data

    private var waiting: [OutboxOverlay] { model.writes.items.flatMap(\.overlays) }

    private func load() async {
        let day = date, settled = screen.settlingIds
        if model.demo {
            if let sample = week?.days?.first(where: { $0.date == day }) { screen.value = DemoData.food(sample) }
            return
        }
        if screen.value == nil, let saved = SnapshotCache.data(key: SnapshotCache.dayKey("food", day)),
           let value = try? JSONDecoder().decode(FoodSnapshot.self, from: saved.data), value.date == day {
            screen.show(value, data: saved.data)
            screen.apply(waiting)
        }
        do {
            let (value, data) = try await model.api.foodData(date: day)
            guard !Task.isCancelled, day == date, value.date == day else { return }
            screen.show(value, data: data, settled: settled)
            failed = false
        } catch {
            guard !Task.isCancelled, day == date else { return }
            failed = screen.value == nil
        }
        screen.apply(waiting)
    }

    /// A new write shows at once. One that left the phone stays drawn (settled in
    /// `model.daySheet`) until the day is loaded again, so the food does not blink away.
    private func changed(_ old: [OutboxItem], _ now: [OutboxItem]) {
        let mine = { (items: [OutboxItem]) in Set(items.filter { $0.overlays.contains { $0.date == date } }.map(\.id)) }
        screen.apply(waiting)
        if !mine(old).subtracting(mine(now)).isEmpty { attempt += 1 }
    }

    private func drink(_ preset: DrinkPreset) {
        guard let id = model.addDrinkForUndo(ml: preset.ml, kind: preset.kind, day: date) else { return }
        let text = L10n.f("Přidáno: %@ %@", L10n.tr(preset.label).inSentence, Units.volumeText(Double(preset.ml)))
        withMotion(.easeOut(duration: 0.2)) { drunk = (id, preset, text) }
        AccessibilityNotification.Announcement(text + ". " + L10n.tr("Můžeš to vrátit.")).post()
        // VoiceOver needs the time to get to Undo.
        guard !UIAccessibility.isVoiceOverRunning else { return }
        Task {
            try? await Task.sleep(for: .seconds(5))
            if drunk?.id == id { withMotion(.easeOut(duration: 0.2)) { drunk = nil } }
        }
    }

    private func undoDrink() {
        guard let added = drunk else { return }
        let day = date
        withMotion(.easeOut(duration: 0.2)) { drunk = nil }
        Task { _ = await model.deleteDrink(id: added.id, day: day, known: added.preset) }
    }

    private func count(_ counts: Bool?) {
        answers = WeekDayAnswers.setting(date, counts: counts, in: answers)
    }
}

/// The day without its sheet and loading, so tests can draw it whole.
struct WeekDayContent: View {
    let page: WeekPage
    let index: Int
    let food: FoodSnapshot?
    var failed = false
    /// "Added: water 330 ml", with its Undo.
    var drunk: String?
    var retry: () -> Void = {}
    var add: () -> Void = {}
    var edit: (FoodSnapshot.Entry) -> Void = { _ in }
    var delete: (FoodSnapshot.Entry) -> Void = { _ in }
    var drink: (DrinkPreset) -> Void = { _ in }
    var undoDrink: () -> Void = {}
    var shelf: () -> Void = {}
    var count: (Bool?) -> Void = { _ in }

    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage(DrinkPrefs.shelfKey) private var drinks = ""
    @AppStorage(DrinkFigureKind.storageKey) private var figureRaw = DrinkFigureKind.fallback.rawValue
    @AppStorage(DrinkFigureKind.animateKey) private var animate = true
    @State private var expanded: Int?
    @State private var deleting: FoodSnapshot.Entry?

    private var day: WeekBalance.Day { page.day(index) }
    private var data: FoodWeek.Day { page.days[index] }
    private var large: Bool { typeSize.isAccessibilitySize }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            hero
            if failed {
                HStack(spacing: 12) {
                    Text("Den se teď nepodařilo načíst.").font(.subheadline).foregroundStyle(WeekLook.ink).frame(maxWidth: .infinity, alignment: .leading)
                    WeekButton(title: "Zkusit znovu", wide: false, action: retry)
                }
            } else if let food {
                foods(food)
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 80)
            }
            WeekButton(title: "Přidat jídlo", action: add)
            if let macros = data.macros {
                WeekMacros(macros: WeekMacro.list([macros.carbs, macros.protein, macros.fat].map { ($0.eaten ?? 0, $0.target ?? 0) }))
                    .padding(14)
                    .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
            if day.state != .ahead { water }
            counting
        }
        .confirmationDialog(L10n.f("Smazat „%@“?", deleting?.name ?? ""), isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { entry in
            Button(entry.app == nil ? "Smazat" : "Smazat jen v Aurinu", role: .destructive) { delete(entry) }
        }
    }

    // MARK: The mountain

    private var hero: some View {
        let peak = page.peak(index), dark = scheme == .dark
        return VStack(alignment: .leading, spacing: 0) {
            if !large {
                Canvas { context, size in
                    context.scaleBy(x: size.width / WeekMountains.daySize.w, y: size.height / WeekMountains.daySize.h)
                    WeekMountains(dark: dark).day(GoalPen(context), peak)
                }
                .aspectRatio(WeekMountains.daySize.w / WeekMountains.daySize.h, contentMode: .fit)
                .overlay { labels(peak) }
                .accessibilityHidden(true)
                WeekLegend(sport: day.training ? (data.workouts?.count == 1 ? data.workouts?.first?.sport : "Trénink") : nil, eaten: day.eaten > 0,
                           sportEaten: peak.sportEaten, plain: day.added == 0, adjusted: day.added != 0)
                    .padding(.top, 8)
            }
            VStack(alignment: .leading, spacing: 6) {
                numbers
                if let sum { Text(verbatim: sum).font(.footnote).foregroundStyle(WeekLook.ink).fixedSize(horizontal: false, vertical: true) }
            }
            .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 14)
        }
        .background(WeekLook.paper)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private func labels(_ peak: WeekMountains.Peak) -> some View {
        GeometryReader { geo in
            let k = geo.size.height / WeekMountains.daySize.h
            let goal = WeekMountains.dayLevel(peak.goal, peak) * k
            let eaten = WeekMountains.dayLevel(peak.eaten, peak) * k
            tag(L10n.f("Cíl %@ kcal", Fmt.int(peak.goal))).frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 14)
                .position(x: geo.size.width / 2, y: max(goal, 16))
            // Beside the target's label when the two would lie over each other.
            let beside: CGFloat = abs(eaten - goal) < 28 ? goal + 30 : 16
            let low: CGFloat = geo.size.height - 16
            if peak.eaten > 0 {
                tag(L10n.f("%@ snědeno", Fmt.int(peak.eaten)))
                    .position(x: geo.size.width * 0.35, y: min(max(eaten, beside), low))
            }
        }
    }

    private func tag(_ text: String) -> some View {
        Text(verbatim: text).font(.caption.weight(.semibold)).foregroundStyle(WeekLook.ink).lineLimit(1).fixedSize()
            .padding(.horizontal, 8).padding(.vertical, 5)
            .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var numbers: some View {
        let left = day.goal - day.eaten, past = ![WeekBalance.Day.State.today, .ahead].contains(day.state)
        let title = left >= 0 ? (past ? "Pod cílem" : "Do cíle zbývá") : "Nad cílem"
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 24))
        return layout {
            if day.state != .empty { number(title, abs(left), .largeTitle) }
            number("Snědeno", day.eaten, .title2)
        }
    }

    private func number(_ title: String, _ value: Double, _ style: Font.TextStyle) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr(title)).font(.subheadline.weight(.medium)).foregroundStyle(WeekLook.ink)
            (Text(verbatim: Fmt.int(value)).font(.system(style, weight: .bold)) + Text(verbatim: " kcal").font(.footnote)).foregroundStyle(WeekLook.ink)
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    /// "Base 2,100 + Ride 1,960 + Week 180 = 4,240 kcal"; nothing on a plain day.
    private var sum: String? {
        guard day.training || day.added != 0 else { return nil }
        var text = L10n.f("Základ %@", Fmt.int(day.target - data.training))
        for work in data.workouts ?? [] where (work.kcal ?? 0) >= 1 { text += " + " + L10n.tr(work.sport) + " " + Fmt.int(work.kcal) }
        if day.added != 0 { text += (day.added > 0 ? " + " : " − ") + L10n.tr("Týden") + " " + Fmt.int(abs(day.added)) }
        return text + " = " + Fmt.int(day.goal) + " kcal"
    }

    // MARK: The foods

    @ViewBuilder private func foods(_ food: FoodSnapshot) -> some View {
        let rows = food.meals.flatMap { meal in meal.entries.map { (meal.label, $0) } }
        if rows.isEmpty {
            Text("Zatím tu není žádné jídlo.").font(.subheadline).foregroundStyle(WeekLook.muted)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        } else {
            VStack(spacing: 0) {
                ForEach(rows, id: \.1.id) { label, entry in
                    row(label, entry)
                    Rectangle().fill(WeekLook.hairline).frame(height: 1)
                }
            }
        }
    }

    private func row(_ meal: String, _ entry: FoodSnapshot.Entry) -> some View {
        let open = expanded == entry.id
        return VStack(spacing: 0) {
            Button { withMotion(.easeOut(duration: 0.2)) { expanded = open ? nil : entry.id } } label: {
                HStack(spacing: 10) {
                    FoodThumb(name: entry.name)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: L10n.tr(meal)).font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.ink)
                        Text(verbatim: entry.name).font(.subheadline).foregroundStyle(WeekLook.muted).lineLimit(2)
                    }
                    Spacer(minLength: 6)
                    (Text(verbatim: Fmt.int(entry.kcal)).font(.headline.weight(.bold)) + Text(verbatim: " kcal").font(.footnote))
                        .foregroundStyle(WeekLook.ink).lineLimit(1)
                    Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.muted)
                        .rotationEffect(.degrees(open ? 90 : 0))
                }
                .padding(.vertical, 8)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
            .accessibilityValue(L10n.tr(open ? "Rozbaleno" : "Sbaleno"))
            if open {
                HStack(spacing: 8) {
                    action("Upravit", WeekLook.ink) { edit(entry) }
                    action("Smazat", Palette.red) { deleting = entry }
                }
                .padding(.bottom, 10)
            }
        }
    }

    private func action(_ title: String, _ color: Color, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Text(verbatim: L10n.tr(title)).font(.subheadline.weight(.semibold)).foregroundStyle(color)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    // MARK: Water

    private var water: some View {
        let ml = data.water?.ml ?? 0, target = data.water?.target ?? 0, share = target > 0 ? ml / target : 0
        let figure = DrinkFigureKind.from(figureRaw)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .firstTextBaseline) { waterTitle; Spacer(minLength: 8); waterAmount(ml, target) }
                        VStack(alignment: .leading, spacing: 2) { waterTitle; waterAmount(ml, target) }
                    }
                    WeekBar(share: share, color: WeekLook.water)
                }
                if figure != .line {
                    DrinkFigure(kind: figure, fraction: share, size: 66, animate: animate, idle: animate ? .once : .off).accessibilityHidden(true)
                }
            }
            if let extra = food?.water.extra, extra > 0, target > extra {
                Text(verbatim: L10n.f("Cíl %1$@: %2$@ základ a %3$@ za trénink", Units.volumeText(target), Units.volumeText(target - extra), Units.volumeText(extra)))
                    .font(.footnote).fixedSize(horizontal: false, vertical: true)
            }
            if let drunk {
                HStack {
                    Text(verbatim: drunk).font(.subheadline.weight(.medium))
                    Spacer(minLength: 6)
                    Button(action: undoDrink) { Text("Vrátit").font(.subheadline.weight(.semibold)).frame(minWidth: 44, minHeight: 44) }.buttonStyle(.plain)
                }
            }
            cups
        }
        .foregroundStyle(WeekLook.waterInk)
        .padding(14)
        .background(WeekLook.waterPanel, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private var waterTitle: some View { Text("Voda").font(.subheadline.weight(.bold)) }
    private func waterAmount(_ ml: Double, _ target: Double) -> some View {
        Text(verbatim: target > 0 ? L10n.f("%@ z %@", Units.volumeText(ml), Units.volumeText(target)) : Units.volumeText(ml))
            .font(.subheadline.weight(.bold).monospacedDigit())
    }

    /// The favourite drinks and the way to change them; more than three scroll sideways.
    @ViewBuilder private var cups: some View {
        let list = DrinkPrefs.shelf(drinks)
        if large {
            VStack(spacing: 8) { cupButtons(list); shelfButton }
        } else if list.count > 3 {
            ScrollView(.horizontal) {
                HStack(spacing: 7) { cupButtons(list).frame(width: 78); shelfButton.frame(width: 84) }
            }
            .scrollIndicators(.hidden)
        } else {
            HStack(spacing: 7) { cupButtons(list); shelfButton }
        }
    }

    private func cupButtons(_ list: [DrinkPreset]) -> some View {
        ForEach(Array(list.enumerated()), id: \.offset) { _, preset in
            Button { drink(preset) } label: {
                Text(verbatim: "+ " + L10n.tr(preset.label) + "\n" + Units.volumeText(Double(preset.ml)))
                    .cupLabel().foregroundStyle(WeekLook.ink)
                    .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.f("Přidat %@ %@", L10n.tr(preset.label).inSentence, Units.volumeText(Double(preset.ml))))
        }
    }

    private var shelfButton: some View {
        Button(action: shelf) {
            Text("Oblíbené nápoje").cupLabel()
                .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(WeekLook.waterInk.opacity(0.6), lineWidth: 1) }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: Does the day count

    @ViewBuilder private var counting: some View {
        switch day.state {
        case .complete, .partial: quiet("Den nepočítat") { count(false) }
        case .skipped: quiet("Den zase počítat") { count(nil) }
        default: EmptyView()
        }
    }

    private func quiet(_ title: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Text(verbatim: L10n.tr(title)).font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.green)
                .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private extension View {
    func cupLabel() -> some View {
        font(.caption.weight(.semibold)).multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.75)
            .padding(.horizontal, 4).frame(maxWidth: .infinity, minHeight: 48)
    }
}
