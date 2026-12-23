import SwiftUI

/// Meals this week → Shopping list (approved `household`): what to buy from
/// today to Sunday, what is at home, and the same list in Reminders.
struct ShoppingListView: View {
    @Environment(AppModel.self) private var model
    var store: ShoppingStore = .shared
    var plan: MealPlanStore = .shared
    var reminders: RemindersSync = .shared
    @State private var adding = false
    @State private var newItem = ""
    @State private var amount: ShoppingStore.Line?
    @State var showsBought = false
    @State var showsPantry = false
    @State private var asking = false
    @State private var sharing = false

    var body: some View {
        screen
            .refreshable { await load() }
            .task(id: model.dataRevision) { await load() }
            .onAppear { reminders.startObserving { await pull() } }
            .onDisappear { reminders.stopObserving() }
            .onChange(of: store.checked) { _, _ in push() }
            .onChange(of: store.have) { _, _ in push() }
            .alert(L10n.tr("Přidat položku"), isPresented: $adding) {
                TextField(L10n.tr("Co koupit"), text: $newItem)
                Button(L10n.tr("Přidat")) { withMotion { store.add(model, newItem) } }
                Button(L10n.tr("Zrušit"), role: .cancel) {}
            }
            .alert(L10n.tr("Seznam Aurin už v Připomínkách je"), isPresented: duplicateList) {
                Button(L10n.tr("Použít ho")) { choose(existing: true) }
                Button(L10n.tr("Vytvořit nový")) { choose(existing: false) }
            } message: { Text("Aurin upravuje jen svoje položky. Tvoje vlastní nechá být.") }
            .sheet(item: $amount) { HaveSheet(line: $0, store: store) }
            .sheet(isPresented: $asking) { allow }
            .sheet(isPresented: $sharing) { ListShareSheet(text: store.shareText).presentationDetents([.medium, .large]) }
    }

    private var duplicateList: Binding<Bool> {
        Binding(get: { reminders.pendingDuplicateListPrompt }, set: { reminders.pendingDuplicateListPrompt = $0 })
    }

    private var screen: some View {
        DetailScreen(glow: Palette.Glow.food, title: L10n.tr("Nákupní seznam"),
                     info: ChromeAction(systemImage: "square.and.arrow.up", label: L10n.tr("Sdílet seznam"), enabled: store.left > 0) { sharing = true }) {
            VStack(alignment: .leading, spacing: 0) {
                head
                if store.answer != nil {
                    if store.total == 0 {
                        card(L10n.tr("Zatím není co koupit"), L10n.tr("Objeví se tu suroviny z naplánovaných jídel.")).padding(.top, 18)
                    } else if store.left == 0 {
                        card(L10n.tr("Všechno koupeno"), L10n.tr("Celý seznam je odškrtnutý.")).padding(.top, 18)
                    }
                    AddLink(title: "Přidat položku") { newItem = ""; adding = true }.padding(.top, 12)
                    ForEach(store.groups) { group in
                        MealHeading(group.title).padding(.top, 22)
                        lines(group.lines, bought: false).padding(.top, 10)
                    }
                    if !store.bought.isEmpty { bought.padding(.top, 26) }
                    if !store.pantry.isEmpty { pantry.padding(.top, 12) }
                    remindersCard.padding(.top, 26)
                } else if store.failed || plan.failed {
                    RetryRow(message: "Nákupní seznam se nepodařilo načíst") { await load() }.padding(18).cardSurface(cornerRadius: 22).padding(.top, 20)
                } else if plan.week != nil, !plan.isSetUp {
                    card(L10n.tr("Zatím není co koupit"), L10n.tr("Objeví se tu suroviny z naplánovaných jídel.")).padding(.top, 18)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                }
            }
        }
    }

    private func load() async {
        await plan.load(model)
        await store.load(model, plan: plan)
        await pull()
    }

    // MARK: The top

    private var head: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Nákupní seznam").scaledFont(17, weight: .semibold).foregroundStyle(Palette.muted).accessibilityAddTraits(.isHeader)
                    HStack(alignment: .lastTextBaseline, spacing: 10) {
                        Text(verbatim: String(store.left)).font(Typo.number(62)).foregroundStyle(Palette.ink)
                        Text("zbývá koupit").font(Typo.number(25)).foregroundStyle(Palette.ink)
                    }
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .padding(.bottom, Typo.numberTrim(62))
                }
                .accessibilityElement(children: .combine)
                Spacer(minLength: 0)
                HStack(spacing: -14) {
                    ForEach(Array(store.groups.flatMap(\.lines).compactMap(\.item).prefix(3))) { FoodCluster(names: [$0.name], size: 64) }
                }
            }
            if store.total > 0 {
                HStack(spacing: 20) {
                    Text(verbatim: L10n.f("%1$@ z %2$@", String(store.total - store.left), String(store.total))).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                    ProgressLine(fraction: Double(store.total - store.left) / Double(store.total), color: MealLook.onMint, height: 8)
                }
                .padding(.top, 10)
            }
            if let period { Text(verbatim: period).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true) }
        }
    }

    private var period: String? {
        guard store.total > 0, let last = plan.week?.days.last?.date else { return nil }
        let today = AppModel.localDate(Date())
        let range = today == last ? Fmt.weekdayDayMonthShort(today) : Fmt.weekdayDayMonthShort(today) + " – " + Fmt.weekdayDayMonthShort(last)
        let people = L10n.plural("%lld osob", plan.table.count)
        let mine = plan.alone ? "" : " " + L10n.f("Snídaně a svačiny jsou jen pro: %@.", plan.myName)
        return range + ", " + people + "." + mine + " " + L10n.tr("Počítá se všechno, co v těch dnech uvaříš.")
    }

    private func card(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(verbatim: title).scaledFont(18, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: text).font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading)
        .background(MealLook.mint, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    // MARK: The lines

    private func lines(_ list: [ShoppingStore.Line], bought: Bool) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, line in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                HStack(spacing: 10) {
                    Button { tick(line, bought: bought) } label: {
                        HStack(spacing: 12) {
                            CheckRing(on: bought)
                            FoodThumb(name: line.name.split(separator: ",").first.map(String.init) ?? line.name)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(verbatim: line.name).scaledFont(16).foregroundStyle(bought ? Palette.muted : Palette.ink)
                                if let note = note(line), !bought { Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted) }
                            }
                            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel([line.name, line.item.map { FoodAmountText.toBuy($0, grams: line.missing) }, note(line)].compactMap { $0 }.joined(separator: ", "))
                    .accessibilityAddTraits(bought ? .isSelected : [])
                    if let item = line.item {
                        Button { amount = line } label: {
                            HStack(spacing: 5) {
                                Text(verbatim: FoodAmountText.toBuy(item, grams: bought ? item.grams : line.missing)).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                                    .multilineTextAlignment(.trailing)
                                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                            }
                            .frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.f("Kolik máš doma: %@", line.name))
                    } else {
                        Button { withMotion { store.remove(model, line) } } label: {
                            Image(systemName: "xmark").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted).frame(width: 44, height: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.f("Smazat: %@", line.name))
                    }
                }
                .padding(.vertical, 10).frame(minHeight: 66)
            }
        }
        .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
        .sensoryFeedback(.selection, trigger: store.checked)
    }

    private func note(_ line: ShoppingStore.Line) -> String? {
        guard let item = line.item else { return nil }
        if let have = store.have[line.id], have > 0 { return L10n.f("Potřebuješ %1$@, máš %2$@", FoodAmountText.grams(item.grams), FoodAmountText.grams(have)) }
        return line.today > 0 && line.today < item.grams - 0.5 ? L10n.f("Dnes %@", FoodAmountText.grams(line.today)) : nil
    }

    private func tick(_ line: ShoppingStore.Line, bought: Bool) {
        // One bought by "I have it at home" goes back with nothing at home.
        withMotion(.snappy) { store.set(model, [ShoppingTick(key: line.id, checked: !bought, haveGrams: bought && line.item != nil && line.missing <= 0 ? 0 : nil)]) }
    }

    private var bought: some View {
        VStack(alignment: .leading, spacing: 10) {
            fold(L10n.tr("Koupeno"), String(store.bought.count), open: $showsBought)
            if showsBought {
                Text("Klepnutím vrátíš položku na seznam.").scaledFont(14).foregroundStyle(Palette.muted)
                lines(store.bought, bought: true)
            }
        }
    }

    private var pantry: some View {
        VStack(alignment: .leading, spacing: 10) {
            fold(L10n.tr("Spíž, zkontroluj doma"), String(store.pantry.count), open: $showsPantry)
            if showsPantry {
                VStack(spacing: 0) {
                    ForEach(Array(store.pantry.enumerated()), id: \.element.id) { i, food in
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        let buying = store.isBuying(food)
                        HStack(spacing: 8) {
                            Text(verbatim: food.name).scaledFont(16).foregroundStyle(Palette.ink).frame(maxWidth: .infinity, alignment: .leading)
                            choice("Mám", on: !buying) { store.set(model, [ShoppingTick(key: ShoppingStore.ownPrefix + food.name, checked: false, haveGrams: 0)]) }
                            choice("Koupit", on: buying) { store.add(model, food.name) }
                        }
                        .frame(minHeight: 60)
                    }
                }
                .padding(.horizontal, 16).cardSurface(cornerRadius: 22)
            }
        }
    }

    private func choice(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button { withMotion(.snappy, action) } label: {
            Text(verbatim: L10n.tr(title)).scaledFont(14, weight: .semibold).foregroundStyle(on ? MealLook.onMint : Palette.ink).lineLimit(1)
                .padding(.horizontal, 14).frame(minHeight: 44).background(on ? MealLook.mint : .clear, in: Capsule())
                .overlay { if !on { Capsule().strokeBorder(Palette.hairline) } }.contentShape(Capsule())
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func fold(_ title: String, _ value: String, open: Binding<Bool>) -> some View {
        Button { withMotion(.snappy) { open.wrappedValue.toggle() } } label: {
            HStack(spacing: 8) {
                Text(verbatim: title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Text(verbatim: value).font(Typo.body).foregroundStyle(Palette.muted)
                Image(systemName: "chevron.down").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted).rotationEffect(.degrees(open.wrappedValue ? 180 : 0))
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: Reminders

    @ViewBuilder private var remindersCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            MealHeading(L10n.tr("Připomínky"))
            VStack(alignment: .leading, spacing: 0) {
                switch reminders.status {
                case .off:
                    SettingsToggle(title: L10n.tr("Seznam v Připomínkách"), isOn: Binding(get: { false }, set: { _ in asking = true }), disabled: model.demo)
                case .syncing, .active:
                    SettingsToggle(title: reminders.defaultListTitle, subtitle: reminders.status == .syncing ? L10n.tr("Synchronizuje se") : L10n.tr("Synchronizováno"),
                                   isOn: Binding(get: { true }, set: { _ in Task { await reminders.disable(removeManagedReminders: true, api: model.api) } }))
                case .denied:
                    remark(L10n.tr("Přístup zamítnut"), L10n.tr("Seznam v Aurinu funguje dál. Přístup povolíš v Nastavení iPhonu."))
                    if let url = URL(string: UIApplication.openSettingsURLString) { Link(destination: url) { SettingsRow(title: L10n.tr("Otevřít Nastavení")) } }
                case .ownedByOther(let phone):
                    remark(phone, L10n.tr("Seznam do Připomínek posílá tenhle telefon. Sdílej ho v Připomínkách, nebo ho posílej odsud."))
                    Button { take() } label: { SettingsRow(title: L10n.tr("Posílat z tohoto telefonu")) }.buttonStyle(.plain)
                case .failed(let message):
                    remark(L10n.tr("Nepovedlo se"), message)
                    Button { push(now: true) } label: { SettingsRow(title: L10n.tr("Zkusit znovu"), chevron: false) }.buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 22)
        }
    }

    private func remark(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: title).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: text).scaledFont(14).foregroundStyle(Palette.muted)
        }
        .fixedSize(horizontal: false, vertical: true).padding(.horizontal, 18).padding(.vertical, 14)
    }

    private var allow: some View {
        SheetFrame(title: "Použít Připomínky?") {
            VStack(alignment: .leading, spacing: 14) {
                Text("Povol úplný přístup a Aurin v Připomínkách vytvoří nákupní seznam a bude hlídat odškrtnuté položky. Upravuje jen svoje. Nakupovat můžeš i bez toho.")
                    .font(Typo.body).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                PrimaryButton(title: L10n.tr("Pokračovat")) {
                    asking = false
                    turnOn()
                }
                Button { asking = false } label: {
                    Text("Teď ne").scaledFont(16, weight: .medium).foregroundStyle(MealLook.onMint).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.bottom, 20)
        }
    }

    private var desired: [RemindersReconciler.DesiredReminderItem] {
        store.groups.flatMap(\.lines).map { .init(key: $0.id, title: store.text($0), checked: false) } + store.bought.map { .init(key: $0.id, title: store.text($0), checked: true) }
    }

    /// Ticks made in Reminders come back here.
    private func take(_ ticks: [String: Bool]) {
        let changed = ticks.filter { store.checked.contains($0.key) != $0.value }
        if !changed.isEmpty { store.set(model, changed.map { ShoppingTick(key: $0.key, checked: $0.value) }) }
    }

    private func pull() async {
        guard !model.demo, store.answer != nil else { return }
        take(await reminders.sync(desired: desired, serverOwner: store.remindersOwner, serverMap: store.remindersMap, api: model.api))
    }

    private func push(now: Bool = false) {
        guard reminders.isEnabled || now else { return }
        Task { await pull() }
    }

    private func turnOn() {
        Task {
            reminders.isEnabled = true
            take(await reminders.sync(desired: desired, serverOwner: store.remindersOwner, serverMap: store.remindersMap, api: model.api, claimOwnership: store.remindersOwner?.deviceId == nil))
        }
    }

    private func take() { Task { take(await reminders.takeoverOwnership(desired: desired, serverMap: store.remindersMap, api: model.api)) } }

    private func choose(existing: Bool) {
        Task { take(await reminders.confirmDuplicateListChoice(useExisting: existing, api: model.api, desired: desired, serverMap: store.remindersMap)) }
    }
}

/// The list as plain text for Messages, Notes and others.
private struct ListShareSheet: UIViewControllerRepresentable {
    let text: String
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [text], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

/// How much of a food is at home: the rest stays on the list.
struct HaveSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let line: ShoppingStore.Line
    let store: ShoppingStore
    @State private var have = 0.0

    var body: some View {
        SheetFrame(title: line.name) {
            if let item = line.item {
                VStack(alignment: .leading, spacing: 18) {
                    row(L10n.tr("Potřebuješ"), FoodAmountText.grams(item.grams))
                    Text("Máš doma").scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                    GramStepper(grams: have, label: L10n.tr("Máš doma"), step: item.unitKey != nil ? item.gramPerUnit ?? 10 : item.grams >= 200 ? 10 : 5, limit: item.grams) { have = $0 }
                    row(L10n.tr("Koupit"), have >= item.grams ? L10n.tr("Nic") : FoodAmountText.toBuy(item, grams: item.grams - have))
                    PrimaryButton(title: L10n.tr("Hotovo")) {
                        withMotion { store.set(model, [ShoppingTick(key: line.id, checked: false, haveGrams: have)]) }
                        dismiss()
                    }
                }
                .padding(.bottom, 20)
            }
        }
        .onAppear { have = min(store.have[line.id] ?? 0, line.item?.grams ?? 0) }
    }

    private func row(_ title: String, _ value: String) -> some View {
        HStack {
            Text(verbatim: title).font(Typo.body).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            Text(verbatim: value).font(Typo.body).foregroundStyle(Palette.muted)
        }
        .accessibilityElement(children: .combine)
    }
}
