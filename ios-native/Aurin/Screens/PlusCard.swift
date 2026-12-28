import SwiftUI
import UniformTypeIdentifiers

/// The "+" in the tab bar (redesign part N, concept 14-plus, variant B like
/// Bevel): a floating glass card above the tab bar, nine spots three to a row,
/// the coach's two lights fixed in the middle. Holding an icon opens the edit:
/// Cancel and Save on top, minus badges, drag to reorder, and under a line the
/// other actions with a plus. A drink shows its amounts above its row; a tap
/// logs it, and the same place then says what was added, with Undo.
struct PlusCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    var close: () -> Void
    var openCoach: () -> Void
    /// A sheet of an action: the card closes first and the sheet opens over
    /// the tab, never over the open card (617 C8, Log weight over the black card).
    var present: (PlusSheet) -> Void
    /// The user's actions in order, without the coach (PlusItem.storageKey);
    /// empty until the first save, then the defaults apply.
    @AppStorage(PlusItem.storageKey) private var stored = ""
    @State private var editing = false
    @State private var draft: [String] = []
    @State private var held = false
    @State private var dragging: String?
    @State private var pouring: String?
    @State private var poured: Poured?
    /// An AI tile tapped without the AI consent: the consent card, then that tile.
    @State private var consentFor: String?

    /// A drink just logged from the card, with its Undo.
    struct Poured: Equatable {
        let name: String
        let amount: String
        let localId: Int?
        var undone = false
        var text: String { L10n.f(undone ? "Odebráno: %@ %@" : "Přidáno: %@ %@", name.inSentence, amount) }
    }

    private var cycleOn: Bool { model.cycle?.enabled == true }
    private var saved: [String] {
        PlusItem.card(stored: stored)
    }
    /// What the card shows: the saved actions (Log period only while cycle
    /// tracking is on), the coach in the middle spot.
    private var spots: [String] {
        PlusItem.withCoach((editing ? draft : saved).filter { $0 != "period" || cycleOn })
    }
    private var more: [PlusItem] {
        PlusItem.all.filter { $0.id != PlusItem.coach && !draft.contains($0.id) && ($0.id != "period" || cycleOn) }
    }
    private var left: Int { max(0, PlusItem.actions - draft.count) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if editing { editBar }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                if !editing, slotRow == row { slot }
                HStack(alignment: .top, spacing: 8) {
                    ForEach(row, id: \.self) { tile($0) }
                    ForEach(0..<(3 - row.count), id: \.self) { _ in Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                }
                .padding(.top, 14)
            }
            if editing { addActions }
        }
        .padding(.horizontal, 14).padding(.top, 8).padding(.bottom, 18)
        .chromeGlass(in: RoundedRectangle(cornerRadius: 34, style: .continuous), interactive: false)
        .chromeShadow(0.14, radius: 24, y: 10)
        .sensoryFeedback(.impact(weight: .medium), trigger: editing)
        .accessibilityAction(.escape) { editing ? finishEditing() : close() }
        // Taken back in the celebration of the water goal.
        .onChange(of: DrinkGoalShow.shared.takenBack) { _, id in
            if let id, let p = poured, p.localId == id { markUndone(p) }
        }
        // What "+" adds goes to today (RootView sets writesToday while the card or its sheet is open).
        .onDisappear {
            // Closed by a tap beside it or the ×: the edit is kept, as on the home screen.
            if editing { save() }
        }
        .sheet(item: Binding(get: { consentFor.map(ConsentTile.init) }, set: { consentFor = $0?.id })) { tile in
            AIConsentAsk { run(tile.id) }
        }
    }

    private struct ConsentTile: Identifiable { let id: String }

    /// `editing`: opens straight in the edit (the snapshot tests).
    init(close: @escaping () -> Void, openCoach: @escaping () -> Void, present: @escaping (PlusSheet) -> Void = { _ in }, editing: Bool = false) {
        self.close = close
        self.openCoach = openCoach
        self.present = present
        _editing = State(initialValue: editing)
        let defaults = UserDefaults.standard
        _draft = State(initialValue: editing ? PlusItem.card(stored: defaults.string(forKey: PlusItem.storageKey) ?? "") : [])
    }

    private var rows: [[String]] { stride(from: 0, to: spots.count, by: 3).map { Array(spots[$0..<min($0 + 3, spots.count)]) } }
    /// The row whose drink was tapped: its amounts, or what was added, sit just
    /// above it, so the card grows upward and nothing at or below it moves.
    private var slotRow: [String]? {
        guard let id = pouring ?? poured.map({ _ in lastDrink }) else { return nil }
        return rows.first { $0.contains(id) }
    }
    @State private var lastDrink = ""

    // MARK: Edit

    private var editBar: some View {
        HStack {
            Button { finishEditing() } label: { Text("Zrušit").font(.body) }
                .frame(minHeight: 44)
                .accessibilityIdentifier("plus.cancel")
            Spacer()
            Button {
                save()
                finishEditing()
            } label: {
                Text("Uložit").font(.body.weight(.semibold))
                    .padding(.horizontal, 16).padding(.vertical, 8)
                    .background(Palette.track, in: Capsule())
            }
                .frame(minHeight: 44)
                .accessibilityIdentifier("plus.save")
        }
        .foregroundStyle(Palette.ink)
        .padding(.horizontal, 8)
    }

    private var addActions: some View {
        VStack(alignment: .leading, spacing: 0) {
            Rectangle().fill(Palette.hairline).frame(height: 1).padding(.top, 18)
            HStack(alignment: .firstTextBaseline) {
                Text("Přidat akce").font(.headline).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: left == 0 ? L10n.tr("Karta je plná") : L10n.plural("%lld volných míst", left))
                    .font(Typo.small).foregroundStyle(Palette.muted)
            }
            .padding(.top, 14).padding(.horizontal, 8)
            if left == 0 {
                Text("Odeber akci, aby šla přidat jiná.").font(Typo.small).foregroundStyle(Palette.muted)
                    .padding(.top, 4).padding(.horizontal, 8)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if more.isEmpty {
                Text("Všechno je na kartě.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 12).padding(.horizontal, 8)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 4) {
                        ForEach(more) { item in
                            Button { if left > 0 { withMotion(.snappy) { draft.append(item.id) } } } label: {
                                label(item, badge: "plus")
                            }
                            .buttonStyle(.plain)
                            .frame(width: 84)
                            .disabled(left == 0)
                            .opacity(left > 0 ? 1 : 0.4)
                            .accessibilityLabel(L10n.f("Přidat %@", L10n.tr(item.title)))
                            .accessibilityIdentifier("plus.add." + item.id)
                        }
                    }
                    .padding(.horizontal, 4)
                }
                .padding(.top, 12)
            }
        }
    }

    /// An empty card is saved as "-", so it stays empty and the defaults
    /// don't come back (PlusItem.card).
    private func save() { stored = draft.isEmpty ? "-" : draft.joined(separator: ",") }

    private func finishEditing() {
        held = false
        withMotion(.snappy) { editing = false }
    }

    private func startEditing() {
        draft = saved.filter { $0 != "period" || cycleOn }
        pouring = nil
        poured = nil
        withMotion(.snappy) { editing = true }
    }

    // MARK: Tiles

    @ViewBuilder private func tile(_ id: String) -> some View {
        if let item = PlusItem.find(id) {
            if editing {
                let fixed = id == PlusItem.coach
                label(item, badge: fixed ? nil : "minus")
                    .modifier(Wiggle(amplitude: fixed ? 0 : 1.6, seed: id.count))
                    .contentShape(Rectangle())
                    .onTapGesture { if !fixed { withMotion(.snappy) { draft.removeAll { $0 == id } } } }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(L10n.tr(item.title))
                    .accessibilityIdentifier("plus." + id)
                    .modifier(PlusMovable(id: id, fixed: fixed, draft: $draft, dragging: $dragging))
            } else {
                Button {
                    if held { held = false; return }
                    run(id)
                } label: { label(item, badge: nil) }
                .buttonStyle(PressableCardStyle())
                .simultaneousGesture(LongPressGesture(minimumDuration: 0.5).onEnded { _ in
                    held = true
                    startEditing()
                })
                .accessibilityIdentifier("plus." + id)
                .accessibilityAction(named: Text("Upravit +")) { startEditing() }
            }
        }
    }

    /// The icon in a round glass disc, its name under it; the coach's two
    /// lights stand without a disc.
    private func label(_ item: PlusItem, badge: String?) -> some View {
        let on = item.pours && pouring == item.id
        return VStack(spacing: 7) {
            ZStack(alignment: .topLeading) {
                Group {
                    if item.id == PlusItem.coach {
                        TwoLights(size: 56)
                    } else {
                        icon(item)
                            .foregroundStyle(on ? Palette.onAccent : Palette.ink)
                            .frame(width: 56, height: 56)
                            .background { if on { Circle().fill(Palette.blue) } }
                            .chromeGlass(in: Circle(), interactive: false)
                    }
                }
                .frame(width: 56, height: 56)
                if let badge {
                    Image(systemName: badge + ".circle.fill")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(Palette.onButton, badge == "minus" ? Palette.secondary : Palette.button)
                        .offset(x: -4, y: -4)
                        .accessibilityHidden(true)
                }
            }
            Text(L10n.tr(item.title)).font(.footnote.weight(.medium)).foregroundStyle(Palette.ink)
                .multilineTextAlignment(.center).lineLimit(textSize.isAccessibilitySize ? 2 : 1).minimumScaleFactor(0.7)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder private func icon(_ item: PlusItem) -> some View {
        if let asset = item.asset {
            Image(asset).renderingMode(.template).resizable().scaledToFit().frame(width: 30, height: 30)
        } else {
            Image(systemName: item.symbol).font(.system(size: 22, weight: .semibold))
        }
    }

    // MARK: Drinks

    /// The amounts over the tapped drink, or what was added with Undo.
    @ViewBuilder private var slot: some View {
        if let pouring {
            HStack(spacing: 8) {
                ForEach(DrinkPrefs.pours(pouring), id: \.self) { ml in
                    Button { pour(ml, pouring) } label: {
                        Text(Units.volumeText(Double(ml))).font(.subheadline.weight(.semibold)).foregroundStyle(Palette.onAccent)
                            .padding(.horizontal, 16).frame(minHeight: 44).background(Palette.blue, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.f("Přidat %@ %@", L10n.tr(PlusItem.find(pouring)?.title ?? "").inSentence, Units.volumeText(Double(ml))))
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 14)
            .transition(.opacity)
        } else if let poured {
            HStack(spacing: 8) {
                if !poured.undone { Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Palette.green) }
                Text(verbatim: poured.text).font(Typo.small).foregroundStyle(poured.undone ? Palette.muted : Palette.ink)
                Spacer(minLength: 8)
                if !poured.undone {
                    Button { undo() } label: {
                        Label("Vrátit", systemImage: "arrow.uturn.backward").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                            .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("plus.undo")
                }
            }
            .padding(.horizontal, 10)
            .padding(.top, 10)
            .accessibilityElement(children: .contain)
            .transition(.opacity)
        }
    }

    private func pour(_ ml: Int, _ kind: String) {
        let id = model.addDrinkForUndo(ml: ml, kind: kind)
        let name = L10n.tr(PlusItem.find(kind)?.title ?? kind)
        lastDrink = kind
        withMotion(.easeOut(duration: 0.2)) {
            pouring = nil
            poured = Poured(name: name, amount: Units.volumeText(Double(ml)), localId: id)
        }
        if let poured { AccessibilityNotification.Announcement(poured.text).post() }
    }

    private func undo() {
        guard let p = poured else { return }
        if let id = p.localId { Task { _ = await model.deleteDrink(id: id) } }
        markUndone(p)
    }

    private func markUndone(_ p: Poured) {
        withMotion(.easeOut(duration: 0.2)) {
            poured = Poured(name: p.name, amount: p.amount, localId: nil, undone: true)
        }
        if let poured { AccessibilityNotification.Announcement(poured.text).post() }
    }

    // MARK: Actions

    private func run(_ id: String) {
        if let item = PlusItem.find(id), item.pours {
            lastDrink = id
            withMotion(.easeOut(duration: 0.2)) {
                poured = nil
                pouring = pouring == id ? nil : id
            }
            if pouring != nil { AccessibilityNotification.Announcement(L10n.tr("Kolik?")).post() }
            return
        }
        // The AI features ask for the consent first (D-PLUS-1): the same card as in the coach.
        if ["photo", "gallery"].contains(id), model.aiOff, !model.demo { consentFor = id; return }
        let today = AppModel.localDate(Date())
        switch id {
        case "start": open(.trainingMode(today))
        case "log": present(.workout)
        case "aotd": open(.coachPick(true))
        case "library": open(.library)
        case "build": open(.gymBuilder)
        case "photo": present(.food(.photo))
        case "search": present(.food(.search))
        case "barcode": present(.food(.scan))
        case "gallery": present(.food(.gallery))
        case "label": present(.food(.label))
        case "manual": present(.food(.manual))
        case "other": present(.drink)
        case "journal": open(.journal(today))
        case "status": present(.status)
        case "period": present(.period)
        case "weight": present(.weight)
        case PlusItem.coach: openCoach()
        default: break
        }
    }

    private func open(_ route: AppRoute) {
        close()
        model.open(route)
    }
}

/// In the edit an action moves by dragging, or with VoiceOver's Move up /
/// down; the coach keeps its spot and does neither.
private struct PlusMovable: ViewModifier {
    let id: String
    let fixed: Bool
    @Binding var draft: [String]
    @Binding var dragging: String?

    func body(content: Content) -> some View {
        if fixed {
            content.accessibilityHint(Text("Kouč má na kartě pevné místo."))
        } else {
            content
                .onDrag {
                    dragging = id
                    return NSItemProvider(object: id as NSString)
                }
                .onDrop(of: [UTType.text], delegate: PlusDrop(target: id, items: $draft, dragging: $dragging))
                .accessibilityHint(Text("Odebere akci z karty."))
                .accessibilityAddTraits(.isButton)
                .accessibilityAction(named: Text("Posunout výš")) { move(-1) }
                .accessibilityAction(named: Text("Posunout níž")) { move(1) }
        }
    }

    private func move(_ by: Int) {
        guard let i = draft.firstIndex(of: id), draft.indices.contains(i + by) else { return }
        draft.swapAt(i, i + by)
    }
}

/// Dragging a tile over another puts it there (as WidgetDropDelegate).
private struct PlusDrop: DropDelegate {
    let target: String
    @Binding var items: [String]
    @Binding var dragging: String?

    func dropEntered(info: DropInfo) {
        guard let moving = dragging, moving != target,
              let from = items.firstIndex(of: moving), let to = items.firstIndex(of: target) else { return }
        var list = items
        list.move(fromOffsets: IndexSet(integer: from), toOffset: to > from ? to + 1 : to)
        withMotion(.snappy) { items = list }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .move) }

    func performDrop(info: DropInfo) -> Bool {
        dragging = nil
        return true
    }
}

/// One thing "+" can do (the concept's catalogue of 26 actions).
struct PlusItem: Identifiable, Equatable {
    let id: String
    /// The Czech key of its name (en.lproj has the English one).
    let title: String
    let symbol: String
    /// Our own glyph (Assets: Plus…) where SF Symbols has none.
    var asset: String? = nil

    /// A drink with its amounts over the row; "other" opens the drink sheet instead.
    var pours: Bool { DrinkKind.find(id) != nil && id != "other" }

    static let coach = "coach"
    /// Nine spots: the coach in the middle and eight actions of the user's.
    static let actions = 8
    static let storageKey = "plusMenu.card"

    static let all: [PlusItem] = [
        PlusItem(id: "start", title: "Začít trénink", symbol: "play.fill"),
        PlusItem(id: "log", title: "Zapsat trénink", symbol: "list.clipboard.fill"),
        PlusItem(id: "aotd", title: "Aktivita dne", symbol: "figure.mixed.cardio"),
        PlusItem(id: "library", title: "Knihovna", symbol: "figure.run.square.stack.fill"),
        PlusItem(id: "build", title: "Sestavit posilovnu", symbol: "dumbbell.fill", asset: "PlusBuild"),
        PlusItem(id: "photo", title: "Vyfotit jídlo", symbol: "camera.fill"),
        PlusItem(id: "search", title: "Hledat jídlo", symbol: "magnifyingglass"),
        PlusItem(id: "barcode", title: "Čárový kód", symbol: "barcode.viewfinder"),
        PlusItem(id: "gallery", title: "Jídlo z galerie", symbol: "photo.on.rectangle.angled.fill"),
        PlusItem(id: "label", title: "Etiketa", symbol: "text.viewfinder"),
        PlusItem(id: "manual", title: "Jídlo ručně", symbol: "square.and.pencil"),
        PlusItem(id: "water", title: "Voda", symbol: "drop.fill"),
        PlusItem(id: "coffee", title: "Káva", symbol: "cup.and.heat.waves.fill"),
        PlusItem(id: "tea", title: "Čaj", symbol: "cup.and.saucer.fill"),
        PlusItem(id: "juice", title: "Džus", symbol: "takeoutbag.and.cup.and.straw.fill", asset: "PlusJuice"),
        PlusItem(id: "milk", title: "Mléko", symbol: "waterbottle.fill", asset: "PlusMilk"),
        PlusItem(id: "sport", title: "Ionťák", symbol: "bolt.fill", asset: "PlusSportsDrink"),
        PlusItem(id: "soda", title: "Limonáda", symbol: "bubbles.and.sparkles.fill", asset: "PlusSoda"),
        PlusItem(id: "beer", title: "Pivo", symbol: "mug.fill", asset: "PlusBeer"),
        PlusItem(id: "wine", title: "Víno", symbol: "wineglass.fill"),
        PlusItem(id: "other", title: "Jiný nápoj", symbol: "plus", asset: "PlusOtherDrink"),
        PlusItem(id: "journal", title: "Deník", symbol: "text.book.closed.fill"),
        PlusItem(id: "status", title: "Stav sportovce", symbol: "person.crop.circle.badge.fill"),
        PlusItem(id: "period", title: "Zapsat menstruaci", symbol: "drop.circle.fill", asset: "PlusPeriod"),
        PlusItem(id: "weight", title: "Zapsat váhu", symbol: "scalemass.fill", asset: "PlusWeight"),
        PlusItem(id: coach, title: "Zeptat se kouče", symbol: "bubble.left.fill")
    ]

    /// Petr's default card (2026-11-14): Photo of meal, Search food, Barcode /
    /// Start workout, the coach, Log workout / Water, Journal, Log weight.
    static let defaults = ["photo", "search", "barcode", "start", "log", "water", "journal", "weight"]

    static func find(_ id: String) -> PlusItem? { all.first { $0.id == id } }

    /// The coach in the fifth spot, the middle of the card when it is full.
    static func withCoach(_ ids: [String]) -> [String] {
        var list = ids.filter { $0 != coach }
        list.insert(coach, at: min(4, list.count))
        return list
    }

    /// The saved card, or before the first save the concept's default card
    /// (the "+" before the redesign does not carry over: 602 point 39).
    static func card(stored: String) -> [String] {
        stored.isEmpty ? defaults : clean(stored.split(separator: ",").map(String.init))
    }

    /// Known actions once each, at most eight, never the coach (it has its own spot).
    private static func clean(_ ids: [String]) -> [String] {
        var seen: Set<String> = []
        return Array(ids.filter { $0 != coach && find($0) != nil && seen.insert($0).inserted }.prefix(actions))
    }
}

/// "+" → Log period (only while cycle tracking is on): the day and the flow;
/// the day's symptoms stay as they were (src/cycle-store.js).
struct PeriodLogSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var day = Date()
    @State private var flow = 2
    @State private var saving = false
    @State private var error: String?

    /// The concept's Light / Medium / Heavy (the cycle screen keeps its own words).
    static let flows = ["Slabé", "Středně silné", "Silné"]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center) {
                Text("Zapsat menstruaci").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
            }
            SettingsGroup {
                DatePicker("Datum", selection: $day, in: ...Date(), displayedComponents: .date)
                    .environment(\.locale, Fmt.locale)
                    .padding(.horizontal, 16).frame(minHeight: 50)
            }
            Text(verbatim: L10n.tr("Síla krvácení").uppercased(with: Fmt.locale))
                .font(.caption.weight(.semibold)).tracking(1.2).foregroundStyle(Palette.muted)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                ForEach(1...3, id: \.self) { level in
                    let on = flow == level
                    Button { flow = level } label: {
                        Text(L10n.tr(Self.flows[level - 1])).font(Typo.bodyStrong)
                            .foregroundStyle(on ? Palette.onButton : Palette.ink)
                            .lineLimit(1).minimumScaleFactor(0.7)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .background(on ? Palette.button : Palette.track, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
            PrimaryButton(title: saving ? "Ukládám…" : "Uložit", busy: saving) { Task { await save() } }
                .disabled(saving)
            Spacer(minLength: 0)
        }
        .padding(24)
        .presentationDetents([.height(380), .medium])
        .glassSheetBackground()
    }

    private func save() async {
        saving = true
        error = nil
        defer { saving = false }
        do {
            try await model.logCycleDay(AppModel.localDate(day), ["flow": .number(Double(flow))])
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// A "+" action that opens a sheet (RootView presents it once the card closed).
enum PlusSheet: Identifiable, Hashable {
    case food(FoodStart), weight, workout, drink, period, status
    var id: String {
        switch self {
        case .food(let start): "food." + start.rawValue
        case .weight: "weight"
        case .workout: "workout"
        case .drink: "drink"
        case .period: "period"
        case .status: "status"
        }
    }
}

/// How the food sheet opens from the "+" menu.
enum FoodStart: String, Identifiable {
    case search, photo, gallery, scan, label, manual
    var id: String { rawValue }
}

// MARK: - Drinks

/// A drink and how much of it counts as hydration (src/fluids.js HYDRATION_FACTORS).
struct DrinkKind: Identifiable {
    let id: String
    let label: String
    let symbol: String
    /// Our own drawing where the system has no fitting symbol; the symbol stays as a fallback for the watch.
    var asset: String? = nil
    let factor: Double

    static let all: [DrinkKind] = [
        DrinkKind(id: "water", label: "Voda", symbol: "drop.fill", factor: 1),
        DrinkKind(id: "tea", label: "Čaj", symbol: "cup.and.saucer.fill", factor: 1),
        DrinkKind(id: "coffee", label: "Káva", symbol: "mug.fill", factor: 0.9),
        DrinkKind(id: "juice", label: "Džus", symbol: "takeoutbag.and.cup.and.straw.fill", factor: 1),
        DrinkKind(id: "milk", label: "Mléko", symbol: "waterbottle.fill", asset: "PlusMilk", factor: 1.1),
        DrinkKind(id: "sport", label: "Ionťák", symbol: "bolt.fill", factor: 1.1),
        DrinkKind(id: "soda", label: "Limonáda", symbol: "bubbles.and.sparkles.fill", factor: 0.9),
        // The preview only; the numbers come from the server (HYDRATION_FACTORS in src/fluids.js, beer 0 since NUT-2).
        DrinkKind(id: "beer", label: "Pivo", symbol: "wineglass", factor: 0),
        DrinkKind(id: "wine", label: "Víno", symbol: "wineglass.fill", factor: 0),
        DrinkKind(id: "other", label: "Jiné", symbol: "waterbottle.fill", factor: 1)
    ]

    static func find(_ id: String) -> DrinkKind? { all.first { $0.id == id } }
}

/// A drink's icon: its own drawing in the size of a system symbol, or the symbol.
struct DrinkIcon: View {
    let kind: DrinkKind?
    let size: CGFloat
    var cap: DynamicTypeSize = .screenCap

    var body: some View {
        if let asset = kind?.asset {
            // The square symbol gives the size and grows with the text; the drawing has an empty margin around it.
            Image(systemName: "square.fill").scaledFont(size, cap: cap).hidden()
                .overlay { Image(decorative: asset).renderingMode(.template).resizable().scaledToFit().scaleEffect(1.5) }
        } else {
            Image(systemName: kind?.symbol ?? "drop.fill").scaledFont(size, cap: cap)
        }
    }
}

/// The number of the drink sheet as it is typed: whole ml, or whole fl oz in imperial units.
enum DrinkAmount {
    /// What the server takes for one drink; in fl oz the last whole ounce under it.
    static let most = PendingDrinks.range.upperBound, least = PendingDrinks.range.lowerBound

    static func shown(_ ml: Int, imperial: Bool = Units.imperial) -> String {
        imperial ? String(Int((Double(ml) / Units.mlPerFluidOunce).rounded())) : String(ml)
    }

    /// Only digits, and never over the most that can be logged.
    static func limited(_ text: String, imperial: Bool = Units.imperial) -> String {
        let digits = text.compactMap(\.wholeNumberValue).filter { (0...9).contains($0) }.map(String.init).joined()
        guard !digits.isEmpty else { return "" }
        let top = imperial ? Int(Double(most) / Units.mlPerFluidOunce) : most
        return String(min(top, Int(digits) ?? top))
    }

    /// The amount to save; nil while the number is empty or too small.
    static func ml(_ text: String, imperial: Bool = Units.imperial) -> Int? {
        guard let value = Int(text) else { return nil }
        let ml = imperial ? Units.roundedMl(fluidOunces: Double(value)) : value
        return (least...most).contains(ml) ? ml : nil
    }

    /// −/+ by 50 ml down to 50, or by 1 fl oz; a smaller or larger typed amount never jumps the other way.
    static func stepped(_ ml: Int, _ direction: Int, imperial: Bool = Units.imperial) -> Int {
        if imperial {
            let ounces = max(1, (Double(ml) / Units.mlPerFluidOunce).rounded() + Double(direction))
            let next = Units.roundedMl(fluidOunces: ounces)
            return next > most ? ml : next
        }
        return min(most, max(min(50, ml), ml + 50 * direction))
    }
}

struct DrinkSheet: View {
    @Environment(\.dismiss) private var dismiss
    let save: (Int, String) async -> Void
    /// Changing a drink already logged (swiped left → pencil).
    var editing = false
    @State private var kind = "water"
    @State private var ml = 250
    @State private var saving = false
    /// The big number as it is typed; a tap empties it and the amount so far stays in grey.
    @State private var text = ""
    @State private var beforeTyping = 250
    @FocusState private var typing: Bool

    init(kind: String = "water", ml: Int = 250, editing: Bool = false, save: @escaping (Int, String) async -> Void) {
        self.save = save
        self.editing = editing
        _kind = State(initialValue: kind)
        _ml = State(initialValue: ml)
        _text = State(initialValue: DrinkAmount.shown(ml))
    }
    @AppStorage(DrinkPrefs.shelfKey) private var shelf = ""
    @State private var presetSaved = false

    private let amounts = [100, 150, 200, 250, 330, 500, 750]
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 5)

    var body: some View {
        SheetFrame(title: editing ? "Upravit pití" : "Co piješ?", fitted: false) {
            VStack(alignment: .leading, spacing: 16) {
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(DrinkKind.all) { d in
                        Button { kind = d.id } label: {
                            VStack(spacing: 5) {
                                DrinkIcon(kind: d, size: 18)
                                Text(verbatim: L10n.tr(d.label)).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.7)
                            }
                            .foregroundStyle(kind == d.id ? Palette.onButton : Palette.ink)
                            .frame(maxWidth: .infinity).frame(height: 62)
                            .background(kind == d.id ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(kind == d.id ? .isSelected : [])
                    }
                }

                HStack(alignment: .lastTextBaseline) {
                    Button { step(-1) } label: { Image(systemName: "minus.circle").scaledFont(28).tapTarget(width: 28, height: 28) }
                        .accessibilityLabel("Méně").accessibilityValue(Units.volumeText(Double(ml)))
                    Spacer()
                    TextField(DrinkAmount.shown(ml), text: $text)
                        .keyboardType(.numberPad)
                        .font(Typo.number(64)).foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.center)
                        .fixedSize()
                        .focused($typing)
                        .tint(Palette.amber)
                        .accessibilityLabel(Text("Množství"))
                        .accessibilityIdentifier("drink.amount")
                    Text(verbatim: Units.volumeUnit).font(Typo.small).foregroundStyle(Palette.muted)
                    Spacer()
                    Button { step(1) } label: { Image(systemName: "plus.circle").scaledFont(28).tapTarget(width: 28, height: 28) }
                        .accessibilityLabel("Více").accessibilityValue(Units.volumeText(Double(ml)))
                        .accessibilityIdentifier("drink.more")
                }
                .foregroundStyle(Palette.ink)
                .onChange(of: typing) { _, on in
                    if on { beforeTyping = ml }
                    text = on ? "" : DrinkAmount.shown(ml)
                }
                .onChange(of: text) { _, new in
                    guard typing else { return }
                    let kept = DrinkAmount.limited(new)
                    if kept != new { text = kept }
                    ml = DrinkAmount.ml(kept) ?? beforeTyping
                }
                .onChange(of: ml) { _, new in if !typing { text = DrinkAmount.shown(new) } }
                ChipFlow(items: Array(Set(amounts + DrinkPrefs.amounts(kind))).sorted(), label: { Units.volumeText(Double($0)) }, isOn: { $0 == ml }, toggle: { typing = false; ml = $0 })
                HStack(spacing: 16) {
                    Button {
                        DrinkPrefs.save(DrinkPrefs.toggle(kind, ml: ml, on: DrinkPrefs.shelf(shelf)))
                    } label: {
                        Label(L10n.tr(favorite ? "V oblíbených" : "Do oblíbených"),
                              systemImage: favorite ? "star.fill" : "star")
                    }
                    .disabled(!favorite && DrinkPrefs.shelf(shelf).count >= DrinkPrefs.mostOnShelf)
                    Button {
                        DrinkPrefs.setAmounts(kind, Array((DrinkPrefs.amounts(kind) + [ml]).suffix(5)))
                        presetSaved = true
                    } label: {
                        Label(DrinkPrefs.amounts(kind).contains(ml) || presetSaved
                              ? L10n.tr("Množství uložené")
                              : L10n.f("Uložit %@ jako předvolbu", Units.volumeText(Double(ml))), systemImage: "bookmark")
                    }
                    .disabled(DrinkPrefs.amounts(kind).contains(ml))
                }
                .font(.footnote.weight(.medium))
                .foregroundStyle(Palette.ink)
                .onChange(of: kind) { _, _ in presetSaved = false }
                .onChange(of: ml) { _, _ in presetSaved = false }

                if let d = DrinkKind.find(kind) {
                    Card {
                        HStack {
                            Text("Do hydratace se počítá").font(Typo.body).foregroundStyle(Palette.secondary)
                            Spacer()
                            Text(Units.volumeText((Double(ml) * d.factor).rounded())).font(Typo.number(24)).foregroundStyle(Palette.blue)
                        }
                    }
                }

                PrimaryButton(title: saving ? "Ukládám…" : editing ? "Uložit" : "Přidat", systemImage: editing ? "checkmark" : "plus", busy: saving) {
                    Task {
                        saving = true
                        await save(ml, kind)
                        saving = false
                        dismiss()
                    }
                }
                .disabled(saving || (typing && !text.isEmpty && DrinkAmount.ml(text) == nil))
            }
        }
        .glassSheetBackground()
    }

    private var favorite: Bool { DrinkPrefs.shelf(shelf).contains { $0.kind == kind } }

    /// VoiceOver presses − and + without a touch, so the typing is ended here too: the number shows the new amount.
    private func step(_ direction: Int) {
        typing = false
        ml = DrinkAmount.stepped(ml, direction)
    }
}
