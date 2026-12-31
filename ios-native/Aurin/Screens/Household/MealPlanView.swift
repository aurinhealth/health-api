import SwiftUI

/// Meals this week → Meal plan (approved `household`): who the user cooks for,
/// which meals are recipes, the cook days and this week's exceptions.
struct MealPlanView: View {
    @Environment(AppModel.self) private var model
    var store: MealPlanStore = .shared
    @State var plan = MealPlanSettings()
    @State private var sheet: Sheet?
    @State private var times = false

    enum Sheet: String, Identifiable { case avoid, away, move; var id: String { rawValue } }

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: L10n.tr("Plán jídel")) {
            VStack(alignment: .leading, spacing: 28) {
                MealTitle(text: L10n.tr("Plán jídel"))
                if plan.ready {
                    PeopleSection(store: store)
                    MealsSection(plan: plan, store: store)
                    CookDaysSection(plan: plan, store: store, move: plan.days.count == 7 || plan.days.isEmpty ? nil : { sheet = .move })
                    VStack(alignment: .leading, spacing: 10) {
                        MealHeading(L10n.tr("Jídlo"))
                        VStack(spacing: 0) {
                            row(L10n.tr("Nejím"), value: plan.avoid.isEmpty ? L10n.tr("Nic") : String(plan.avoid.count)) { sheet = .avoid }
                            SettingsDivider()
                            row(L10n.tr("Moje recepty"), value: hidden) { model.push(.myRecipes) }
                            SettingsDivider()
                            NavigationLink { MealSlotsSettingsView(title: "Časy jídel") } label: { SettingsRow(title: L10n.tr("Časy jídel")) }.buttonStyle(.plain)
                        }
                        .cardSurface(cornerRadius: 22)
                    }
                    VStack(alignment: .leading, spacing: 10) {
                        MealHeading(L10n.tr("Tento týden"))
                        VStack(spacing: 0) {
                            row(L10n.tr("Jsem mimo domov"), value: away) { sheet = .away }
                            if plan.losing {
                                SettingsDivider()
                                SettingsToggle(title: L10n.tr("Držet váhu"), subtitle: L10n.tr("Tenhle týden vynechá cíl zhubnout."), isOn: Binding(get: { plan.pausesLoss }, set: { on in
                                    plan.pausesLoss = on
                                    Task { await plan.savePause(model, store) }
                                }))
                            }
                        }
                        .cardSurface(cornerRadius: 22)
                    }
                    if let problem = plan.problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true) }
                    Text("Změny se ukládají hned.").scaledFont(14).foregroundStyle(Palette.muted).frame(maxWidth: .infinity)
                    PrimaryButton(title: L10n.tr("Jídla tento týden")) { model.showMealWeek() }
                } else if plan.problem != nil {
                    RetryRow(message: "Plán jídel se nepodařilo načíst") { await plan.load(model, store: store) }.padding(18).cardSurface(cornerRadius: 22)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                }
            }
        }
        .task {
            await store.load(model)
            await plan.load(model, store: store)
            if store.marks == nil { await store.loadMarks(model) }
        }
        .sheet(item: $sheet) { which in
            switch which {
            case .avoid: AvoidSheet(title: "Nejím", chosen: plan.avoid, store: store) { next in
                await plan.save(avoid: next, model, store)
            } done: { await plan.confirmAvoid(model, store) }
            case .away: AwaySheet(store: store)
            case .move: MoveCookDaySheet(store: store)
            }
        }
    }

    private func row(_ title: String, value: String?, action: @escaping () -> Void) -> some View {
        Button(action: action) { SettingsRow(title: title, value: value) }.buttonStyle(.plain)
    }

    private var hidden: String? { store.marks.flatMap { $0.hidden.isEmpty ? nil : L10n.plural("%lld skrytých", $0.hidden.count) } }

    private var away: String {
        guard let dates = AwaySheet.current(store.people) else { return L10n.tr("Ne") }
        return Fmt.weekdayDayMonthShort(dates.from) + (dates.to == dates.from ? "" : " – " + Fmt.weekdayDayMonthShort(dates.to))
    }
}

extension AppModel {
    /// Meals this week: back to it when it is under the page, else opened.
    func showMealWeek() {
        if let i = paths[tab]?.lastIndex(of: .mealWeek) { paths[tab]?.removeSubrange((i + 1)...) } else { push(.mealWeek) }
    }

    /// The setup is done: the week takes its place, in one change of the path. Closing the setup and
    /// opening the week as two changes left the week blank but for its back button (simulator, iOS 27.2).
    func finishMealSetup() {
        let under = (paths[tab] ?? []).filter { $0 != .mealPlanSetup }
        paths[tab] = under.contains(.mealWeek) ? under : under + [.mealWeek]
    }
}

/// The plates of everyone at the table, and "+ Add person".
struct PeopleSection: View {
    @Environment(AppModel.self) private var model
    let store: MealPlanStore
    @State private var naming = false
    @State private var name = ""
    /// Just added: their portion and food come next.
    @State private var opened: HouseholdPerson?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Vaříš pro"))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                card(store.myName, note: L10n.tr("Podle tvého cíle"), size: 104, opens: false)
                ForEach(store.household?.partners ?? []) { partner in
                    CardLink { PersonView(store: store, partner: partner) } label: { card(partner.name, note: L10n.tr("Podle vlastního cíle"), size: 100) }.buttonStyle(.plain)
                }
                ForEach(store.people.people) { person in
                    CardLink { PersonView(store: store, person: person) } label: {
                        card(person.name, note: [person.sizeLabel, AvoidFood.summary(person.avoid)].compactMap { $0 }.joined(separator: ", "), size: 70 + 34 * min(1, person.factor))
                    }
                    .buttonStyle(.plain)
                }
            }
            // The plan counts eight people at most (src/energy-profile.js).
            if store.table.count < 8 { AddLink(title: "Přidat osobu") { name = ""; naming = true } }
        }
        .alert(L10n.tr("Pro koho ještě vaříš?"), isPresented: $naming) {
            TextField(L10n.tr("Jméno"), text: $name)
            Button(L10n.tr("Přidat")) { add() }
            Button(L10n.tr("Zrušit"), role: .cancel) {}
        } message: { Text("Jméno zůstane jen v tomhle iPhonu.") }
        .navigationDestination(item: $opened) { PersonView(store: store, person: $0) }
    }

    private func add() {
        let clean = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(30))
        guard !clean.isEmpty else { return }
        let person = HouseholdPerson(name: clean)
        withMotion { store.people.put(person) }
        opened = person
    }

    private func card(_ name: String, note: String, size: CGFloat, opens: Bool = true) -> some View {
        let dish = store.week?.days.flatMap(\.meals).compactMap { $0.recipe?.plate }.first
        return VStack(spacing: 6) {
            DishPlate(names: dish ?? [], size: size).frame(height: 108)
            HStack(spacing: 6) {
                Text(verbatim: name).font(Typo.heading(28, relativeTo: .title2)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.6)
                if opens { Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink) }
            }
            Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        }
        .padding(12).frame(maxWidth: .infinity, minHeight: 190, alignment: .top).cardSurface(cornerRadius: 22)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct MealsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    let plan: MealPlanSettings
    let store: MealPlanStore

    private static let pictures: [MealPlanSettings.Row: [String]] = [.breakfast: ["Banana", "Oats", "Milk"], .lunch: ["Spinach", "Rice", "Egg"],
                                                                     .dinner: ["Chicken breast", "Green beans", "Rice"], .snacks: ["Apple", "Peanut butter"]]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Jídla"))
            Text("Jíst počítá jídlo do cíle. Recept k němu přidá postup vaření. Nech aspoň dvě jídla.").font(Typo.body).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(MealPlanSettings.Row.allCases) { row in
                let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 6))
                layout {
                    HStack(spacing: 8) {
                        FoodCluster(names: Self.pictures[row] ?? [], size: 46)
                        Text(verbatim: L10n.tr(row.title)).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.75)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    capsule("Jíst", on: plan.eats(row), enabled: !plan.eats(row) || plan.canDrop(row), of: row) { plan.toggleMeal(row) }
                    if row == .snacks {
                        Text("Jednoduché").scaledFont(14).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.75).padding(.horizontal, 6)
                    } else {
                        capsule("Recept", on: plan.isRecipe(row), enabled: plan.eats(row), of: row) { plan.toggleRecipe(row) }
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 8).frame(minHeight: 66)
                .background(Palette.cardLift, in: RoundedRectangle(cornerRadius: 33, style: .continuous))
            }
        }
    }

    private func capsule(_ title: String, on: Bool, enabled: Bool, of row: MealPlanSettings.Row, action: @escaping () -> Void) -> some View {
        Button {
            withMotion(.snappy, action)
            Task { await plan.saveMeals(model, store) }
        } label: {
            HStack(spacing: 5) {
                if on { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
                Text(verbatim: L10n.tr(title)).scaledFont(15, weight: on ? .semibold : .medium)
            }
            .foregroundStyle(on ? MealLook.onMint : enabled ? Palette.ink : Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
            .padding(.horizontal, 12).frame(minHeight: 44)
            .background(on ? MealLook.mint : .clear, in: Capsule())
            .overlay { if !on { Capsule().strokeBorder(Palette.hairline) } }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain).disabled(!enabled)
        .accessibilityLabel(L10n.tr(row.title) + ", " + L10n.tr(title))
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

struct CookDaysSection: View {
    @Environment(AppModel.self) private var model
    let plan: MealPlanSettings
    let store: MealPlanStore
    var move: (() -> Void)? = nil

    private var daily: Bool { plan.days.count == 7 }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Jak často vaříš"))
            VStack(spacing: 0) {
                pick("Každý den", on: daily) { set(Array(0..<7)) }
                SettingsDivider()
                pick("Ve vybrané dny", on: !daily) { if daily { set(MealPlanSettings.usualDays) } }
                if !daily {
                    HStack(spacing: 4) {
                        ForEach(0..<7, id: \.self) { i in
                            let on = plan.days.contains(i)
                            Button {
                                plan.toggleDay(i)
                                save()
                            } label: {
                                Text(verbatim: String(Fmt.weekdaysFromMonday[i].prefix(2))).scaledFont(14, weight: .semibold, cap: .denseCap).lineLimit(1).minimumScaleFactor(0.7)
                                    .foregroundStyle(on ? Palette.onButton : Palette.ink)
                                    .frame(maxWidth: .infinity, minHeight: 44).background(on ? Color(light: 0x1A6A50, dark: 0x97EFD0) : Palette.ink.opacity(0.05), in: Circle())
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(FreeTime.weekdayNames[i]).accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal, 12).padding(.bottom, 12)
                    .sensoryFeedback(.selection, trigger: plan.days)
                }
            }
            .cardSurface(cornerRadius: 22)
            Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            if let move {
                Text("Jen tento týden").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink).padding(.top, 8)
                Button(action: move) { SettingsRow(title: L10n.tr("Přesunout den vaření")) }.buttonStyle(.plain).cardSurface(cornerRadius: 22)
            }
        }
    }

    private var note: String {
        if plan.days.isEmpty { return L10n.tr("Bez dnů vaření ti Aurin naplánuje jen rychlá a jednoduchá jídla.") }
        if daily { return L10n.tr("Vaříš každý den, bez krabiček na další dny.") }
        let batch = L10n.tr("Jedno vaření vystačí nejvýš na 3 dny včetně dne vaření.")
        let quick = MealPlanSettings.uncovered(plan.days)
        return quick.isEmpty ? batch : batch + " " + L10n.f("Rychlý recept: %@.", quick.map { Fmt.weekdayBrief(ISODay.shift("2026-10-05", $0)) }.joined(separator: ", "))
    }

    private func pick(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Text(verbatim: L10n.tr(title)).scaledFont(17).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                if on { Image(systemName: "checkmark").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(MealLook.onMint) }
            }
            .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func set(_ days: [Int]) {
        withMotion(.snappy) { plan.days = days }
        save()
    }

    private func save() { Task { await plan.saveDays(model, store) } }
}

// MARK: One person

/// Someone at the table: their portion and what they don't eat, or the account that shares the plan.
struct PersonView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let store: MealPlanStore
    @State var person: HouseholdPerson? = nil
    var partner: SharedHousehold.Partner? = nil
    @State private var avoiding = false
    @State private var consenting = false
    @State private var removing = false
    @State private var busy = false
    @State private var problem: String?

    init(store: MealPlanStore, person: HouseholdPerson? = nil, partner: SharedHousehold.Partner? = nil) {
        self.store = store
        self.partner = partner
        _person = State(initialValue: person)
    }

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: person?.name ?? partner?.name) {
            VStack(alignment: .leading, spacing: 24) {
                MealTitle(text: person?.name ?? partner?.name ?? "")
                if let person { portion(person) }
                sharing
                if let problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true) }
                Button { removing = true } label: {
                    Text(verbatim: L10n.tr(partner == nil ? "Odebrat osobu" : "Odpojit")).scaledFont(16, weight: .medium).foregroundStyle(Palette.rust)
                        .frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle())
                }
                .buttonStyle(.plain).disabled(busy)
            }
        }
        .alert(L10n.tr(partner == nil ? "Odebrat osobu?" : "Odpojit účty?"), isPresented: $removing) {
            Button(L10n.tr(partner == nil ? "Odebrat osobu" : "Odpojit"), role: .destructive, action: remove)
            Button(L10n.tr("Zrušit"), role: .cancel) {}
        } message: {
            Text(verbatim: L10n.tr(partner == nil ? "Upraví se další porce i nákupní seznam." : "Společná jídla a porce se zruší. Sdílení seznamu v Připomínkách vypni zvlášť."))
        }
        .sheet(isPresented: $avoiding) {
            if let person {
                AvoidSheet(title: L10n.f("%@ nejí", person.name), chosen: person.avoid, store: store) { next in
                    change { $0.avoid = next }
                    await store.changed(model)
                    return nil
                }
            }
        }
        .householdConsent("Souhlasím a pozvat", isPresented: $consenting, agree: invite)
    }

    /// The invitation sent to this person and not used yet.
    private var link: URL? { person != nil && store.invited == person?.id.uuidString ? store.inviteURL : nil }

    private func change(_ body: (inout HouseholdPerson) -> Void) {
        guard var next = person else { return }
        body(&next)
        person = next
        store.people.put(next)
    }

    @ViewBuilder private func portion(_ person: HouseholdPerson) -> some View {
        VStack(spacing: 0) {
            pick("Dospělý", nil, on: !person.child) { change { $0.child = false } }
            SettingsDivider()
            pick("Dítě", "Porce podle věku", on: person.child) { change { $0.child = true } }
        }
        .cardSurface(cornerRadius: 22)
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Velikost porce"))
            FlowLayout(spacing: 8) {
                if person.child {
                    ForEach(HouseholdPerson.Age.allCases, id: \.self) { age in size(age.label, on: person.age == age) { change { $0.age = age } } }
                } else {
                    ForEach(HouseholdPerson.Size.allCases, id: \.self) { size in self.size(size.label, on: person.size == size) { change { $0.size = size } } }
                }
            }
            Text(verbatim: L10n.tr(person.child ? "Podíl z porce dospělého podle toho, kolik energie děti v tom věku potřebují." : "Běžná je obvyklá porce dospělého. Váhu, výšku ani kalorie nepotřebujeme."))
                .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        }
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Jídlo"))
            Button { avoiding = true } label: {
                SettingsRow(title: L10n.tr("Nejí"), value: person.avoid.isEmpty ? L10n.tr("Nic") : person.avoid.prefix(2).map(AvoidFood.name).joined(separator: ", ") + (person.avoid.count > 2 ? " +\(person.avoid.count - 2)" : ""))
            }
            .buttonStyle(.plain).cardSurface(cornerRadius: 22)
            // The list of someone without an account never leaves this phone, so the other phone plans without it.
            if store.household != nil {
                Text("Ví to jen tenhle iPhone. Přidejte stejnou osobu i v druhém iPhonu, ať plán sedí na obou.").font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var sharing: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Sdílení"))
            if partner == nil {
                Group {
                    if let link { ShareLink(item: link) { SettingsRow(title: L10n.tr("Poslat pozvánku"), subtitle: L10n.tr("Odkaz platí jen pro jednoho člověka.")) } } else {
                        Button { consenting = true } label: {
                            SettingsRow(title: L10n.tr("Má Aurin"), subtitle: L10n.tr("Porce se bude řídit vlastním cílem."), value: L10n.tr("Pozvat"))
                        }
                        .disabled(busy || model.demo || store.household != nil)
                    }
                }
                .buttonStyle(.plain).cardSurface(cornerRadius: 22)
                if link != nil {
                    Button(action: cancelInvite) {
                        Text("Zrušit pozvánku").scaledFont(16, weight: .medium).foregroundStyle(MealLook.onMint).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).disabled(busy)
                }
            } else {
                SettingsToggle(title: L10n.tr("Sdílet, co nejím"), subtitle: L10n.tr("Aby se plánovala jen jídla pro oba."), isOn: Binding(get: { store.household?.me.shareAvoid ?? false }, set: share), disabled: busy)
                    .cardSurface(cornerRadius: 22)
            }
            Text("Sdílí se jen jídlo a obě porce. Tep, spánek a váha zůstanou soukromé.").font(Typo.body).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func pick(_ title: String, _ note: String?, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: L10n.tr(title)).scaledFont(17).foregroundStyle(Palette.ink)
                    if let note { Text(verbatim: L10n.tr(note)).scaledFont(14).foregroundStyle(Palette.muted) }
                }
                Spacer(minLength: 8)
                if on { Image(systemName: "checkmark").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(MealLook.onMint) }
            }
            .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 52).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func size(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).scaledFont(15, weight: .semibold).foregroundStyle(on ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 14).frame(minHeight: 44).background(on ? Color(light: 0x1A6A50, dark: 0x97EFD0) : Palette.cardLift, in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func invite() {
        busy = true
        Task {
            do { _ = try await store.invite(model, person: person); problem = nil } catch { problem = error.localizedDescription }
            busy = false
        }
    }

    private func cancelInvite() {
        busy = true
        Task {
            do { try await store.cancelInvite(model); problem = nil } catch { problem = error.localizedDescription }
            busy = false
        }
    }

    private func share(_ on: Bool) {
        busy = true
        Task {
            do {
                store.joined(try await model.api.saveHousehold(["shareAvoid": .bool(on)]))
                problem = nil
            } catch { problem = error.localizedDescription }
            busy = false
        }
    }

    private func remove() {
        if let person {
            store.people.remove(person)
            Task { await store.changed(model) }
            dismiss()
            return
        }
        busy = true
        Task {
            problem = await store.leave(model)
            busy = false
            if problem == nil { dismiss() }
        }
    }
}

// MARK: This week

/// "I'm away": the days someone does not eat at home.
struct AwaySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let store: MealPlanStore
    @State private var from = Date()
    @State private var to = Date()
    @State private var who: Set<String> = [Eater.me]
    @State private var kept: AwayDates?

    /// The dates still running or ahead.
    static func current(_ people: HouseholdPeople) -> AwayDates? {
        let today = AppModel.localDate(Date())
        return people.away.filter { $0.to >= today }.min { $0.from < $1.from }
    }

    var body: some View {
        SheetFrame(title: "Jsem mimo domov") {
            VStack(alignment: .leading, spacing: 18) {
                VStack(spacing: 0) {
                    DatePicker(L10n.tr("Od"), selection: $from, in: Calendar.current.startOfDay(for: Date())..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52)
                    SettingsDivider()
                    DatePicker(L10n.tr("Do"), selection: $to, in: from..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52)
                }
                .tint(MealLook.onMint).environment(\.locale, Fmt.locale)
                .cardSurface(cornerRadius: 22)
                if !store.alone {
                    VStack(alignment: .leading, spacing: 10) {
                        MealHeading(L10n.tr("Kdo je pryč"))
                        VStack(spacing: 0) {
                            ForEach(Array(store.table.enumerated()), id: \.element.id) { i, eater in
                                if i > 0 { SettingsDivider() }
                                SettingsToggle(title: eater.name, isOn: Binding(get: { who.contains(eater.id) }, set: { if $0 { who.insert(eater.id) } else { who.remove(eater.id) } }))
                            }
                        }
                        .cardSurface(cornerRadius: 22)
                    }
                }
                VStack(alignment: .leading, spacing: 8) {
                    MealHeading(L10n.tr("Co se změní"))
                    if store.table.allSatisfy({ who.contains($0.id) }) {
                        Text("Na dny, kdy budeš pryč, nebudou jídla ani nákup.")
                    } else { Text("Jídla ostatních v plánu zůstanou. Na nákupním seznamu budou jen porce, které potřebujete.") }
                    Text("Zapsané kalorie a makra se počítají dál. Po návratu plán pokračuje jako obvykle.")
                    if store.household != nil { Text("Tyhle dny zná jen tenhle iPhone. Nastavte je i v druhém, ať sedí i jeho plán.") }
                }
                .font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    if kept != nil { SoftButton(title: "Zrušit dny", onCard: false) { save(nil) } }
                    SoftButton(title: "Uložit", strong: true) {
                        save(AwayDates(from: AppModel.localDate(from), to: max(AppModel.localDate(from), AppModel.localDate(to)), who: store.table.map(\.id).filter { who.contains($0) }))
                    }
                    .disabled(who.isEmpty)
                }
            }
            .padding(.bottom, 20)
        }
        .onAppear {
            guard kept == nil, let now = Self.current(store.people) else { return }
            kept = now
            let format = DateFormatters.iso()
            from = max(format.date(from: now.from) ?? Date(), Calendar.current.startOfDay(for: Date()))
            to = format.date(from: now.to) ?? from
            who = Set(now.who)
        }
        .onChange(of: from) { _, new in if to < new { to = new } }
    }

    private func save(_ dates: AwayDates?) {
        let today = AppModel.localDate(Date())
        store.people.away = store.people.away.filter { $0.id != kept?.id && $0.to >= today } + (dates.map { [$0] } ?? [])
        dismiss()
    }
}

/// "Move a cook day": one of this week's pots to another day, this week only.
struct MoveCookDaySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let store: MealPlanStore
    @State private var from: String?
    @State private var to: String?
    @State private var busy = false
    @State private var problem: String?

    private var today: String { AppModel.localDate(Date()) }
    private var days: [String] { store.week?.days.map(\.date) ?? [] }
    private func canFrom(_ day: String) -> Bool { day >= today && store.cookDates.contains(day) && !store.isDinnerCooked(day) && store.current?.meal(day, "dinner").map(MealPlanStore.isLogged) != true }
    private func canTo(_ day: String) -> Bool { from != nil && day >= today && !store.cookDates.contains(day) && store.current?.meal(day, "dinner").map(MealPlanStore.isLogged) != true }

    var body: some View {
        SheetFrame(title: "Přesunout den vaření") {
            VStack(alignment: .leading, spacing: 14) {
                if !days.contains(where: canFrom) { Text("Žádné vaření do zásoby už tenhle týden není.").font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true) }
                Text("Ze dne").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                strip(from, can: canFrom) { from = $0; to = nil }
                Text("Na den").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                strip(to, can: canTo) { to = $0 }
                if let from, let dish = store.week?.meal(from, "dinner")?.recipe {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: dish.title).scaledFont(16).foregroundStyle(Palette.ink)
                            Text("Jen tento týden.").scaledFont(14).foregroundStyle(Palette.muted)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        Text(verbatim: name(from) + (to.map { " → " + name($0) } ?? "")).scaledFont(15).foregroundStyle(Palette.secondary)
                    }
                    .padding(16).cardSurface(cornerRadius: 22)
                    .accessibilityElement(children: .combine)
                }
                if let problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true) }
                PrimaryButton(title: L10n.tr("Přesunout"), busy: busy) {
                    guard let from, let to else { return }
                    busy = true
                    Task {
                        problem = await store.moveCookDay(model, from: from, to: to)
                        busy = false
                        if problem == nil { dismiss() }
                    }
                }
                .disabled(from == nil || to == nil || busy || model.demo)
            }
            .padding(.bottom, 20)
        }
        .onAppear { if from == nil { from = days.last(where: canFrom) } }
    }

    private func name(_ day: String) -> String { Fmt.weekdayBrief(day) + " " + Fmt.dayNumber(day) }

    private func strip(_ chosen: String?, can: @escaping (String) -> Bool, pick: @escaping (String) -> Void) -> some View {
        HStack(spacing: 4) {
            ForEach(days, id: \.self) { day in
                let on = day == chosen, enabled = can(day)
                Button { pick(day) } label: {
                    Text(verbatim: Fmt.weekdayShort(day)).scaledFont(14, weight: .semibold, cap: .denseCap).lineLimit(1).minimumScaleFactor(0.7)
                        .foregroundStyle(on ? Palette.onButton : enabled ? Palette.ink : Palette.muted)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(on ? Color(light: 0x1A6A50, dark: 0x97EFD0) : enabled ? Palette.cardLift : Palette.cardLift.opacity(0.4), in: Circle())
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain).disabled(!enabled)
                .accessibilityLabel(Fmt.weekdayDayMonth(day)).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: chosen)
    }
}

// MARK: First run

/// Two steps before the first plan. Skip leaves them for later: the week then offers to finish them.
struct MealPlanSetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var store: MealPlanStore = .shared
    @State var plan = MealPlanSettings()
    @State var step = 1
    @State var others = false
    @State private var busy = false

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    header
                    if !plan.ready, plan.problem != nil {
                        RetryRow(message: "Plán jídel se nepodařilo načíst") { await plan.load(model, store: store) }.padding(18).cardSurface(cornerRadius: 22)
                    } else if step == 1 { first } else { second }
                    if plan.ready, let problem = plan.problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true) }
                }
                .padding(.horizontal, PageGrid.margin).padding(.top, 8).padding(.bottom, 24)
            }
            .id(step)
            .crispTop()
        }
        .pinnedButton {
            PrimaryButton(title: L10n.tr(step == 1 ? "Pokračovat" : "Ukázat můj týden"), busy: busy) {
                if step == 1 { withMotion(.snappy) { step = 2 } } else { finish() }
            }
            .disabled(!plan.ready || busy)
        }
        .navBarVisibility(.hidden)
        .toolbar(.hidden, for: .tabBar)
        .task {
            plan.draft = true
            others = others || !store.alone
            await store.load(model)
            await plan.load(model, store: store)
        }
    }

    private var header: some View {
        VStack(spacing: 14) {
            ZStack {
                Text(verbatim: L10n.f("%1$@ ze %2$@", String(step), "2")).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                HStack {
                    CookChrome(title: step == 1 ? "Zavřít" : "Zpět") { if step == 1 { dismiss() } else { withMotion(.snappy) { step = 1 } } }
                    Spacer()
                    CookChrome(title: "Přeskočit") { dismiss() }.disabled(busy)
                }
            }
            ProgressLine(fraction: Double(step) / 2, color: MealLook.onMint, height: 8)
        }
    }

    @ViewBuilder private var first: some View {
        MealTitle(text: L10n.tr("Pro koho vaříš?"))
        VStack(spacing: 0) {
            pick("Jen pro sebe", on: !others) { others = false }
            SettingsDivider()
            pick("Pro sebe a další", on: others) { others = true }
        }
        .cardSurface(cornerRadius: 22)
        if others { PeopleSection(store: store) }
        MealsSection(plan: plan, store: store)
    }

    @ViewBuilder private var second: some View {
        MealTitle(text: L10n.tr("Je něco, co nejíte?"))
        Text("Je to přání, ne záruka. Vždy zkontroluj složení na obalu.").font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        AvoidChoice(chosen: plan.avoid) { plan.toggleAvoid($0) }
        CookDaysSection(plan: plan, store: store)
    }

    private func pick(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button { withMotion(.snappy, action) } label: {
            HStack {
                Text(verbatim: L10n.tr(title)).scaledFont(17).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                if on { Image(systemName: "checkmark").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(MealLook.onMint) }
            }
            .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func finish() {
        guard plan.ready, !busy else { return }
        // "Just me" with people already added: they stay out of the plan.
        if !others { for person in store.people.people { store.people.remove(person) } }
        busy = true
        Task {
            let ok = await plan.finish(model, store)
            busy = false
            guard ok else { return }
            model.finishMealSetup()
        }
    }
}

/// aurin.health/h/<token>: someone shares their meal plan.
struct HouseholdInviteView: View {
    @Environment(AppModel.self) private var model
    let token: String
    var store: MealPlanStore = .shared
    @State var preview: InvitePreview?
    @State private var shareAvoid = false
    @State private var consenting = false
    @State private var busy = false
    @State private var problem: String?

    var body: some View {
        DetailScreen(glow: Palette.Glow.food, title: L10n.tr("Pozvánka k jídlům")) {
            VStack(alignment: .leading, spacing: 18) {
                if let preview {
                    MealTitle(text: preview.valid && !preview.isSelf ? L10n.f("%@ s tebou chce vařit", preview.inviterName) : L10n.tr("Pozvánka k jídlům"))
                    if preview.isSelf {
                        line("Tohle je tvoje vlastní pozvánka. Pošli ji tomu, s kým vaříš.")
                    } else if preview.alreadyInHousehold {
                        line("Plán jídel už s někým sdílíš. Nejdřív se odpoj v Plánu jídel.")
                    } else if !preview.valid {
                        line("Pozvánka už neplatí. Požádej o novou.")
                    } else {
                        line("Budete mít společná jídla a nákupní seznam. Tvoje porce se řídí tvým cílem.")
                        SettingsToggle(title: L10n.tr("Sdílet, co nejím"), subtitle: L10n.tr("Aby se plánovala jen jídla pro oba."), isOn: $shareAvoid).cardSurface(cornerRadius: 22)
                        line("Sdílí se jen jídlo a obě porce. Tep, spánek a váha zůstanou soukromé.")
                        PrimaryButton(title: L10n.tr("Připojit se"), busy: busy) { consenting = true }.disabled(busy || model.demo)
                    }
                } else if problem == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                }
                if let problem { Text(verbatim: problem).font(Typo.body).foregroundStyle(Palette.red).fixedSize(horizontal: false, vertical: true) }
            }
        }
        .task {
            guard preview == nil else { return }
            do { preview = try await model.api.householdInvite(token) } catch { problem = error.localizedDescription }
        }
        .householdConsent("Souhlasím a připojit se", isPresented: $consenting, agree: join)
    }

    private func line(_ key: String) -> some View {
        Text(verbatim: L10n.tr(key)).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private func join() {
        busy = true
        Task {
            do {
                store.joined(try await model.api.acceptHousehold(token, name: store.ownName, shareAvoid: shareAvoid))
                await store.changed(model)
                model.open(.mealWeek)
            } catch { problem = error.localizedDescription }
            busy = false
        }
    }
}
