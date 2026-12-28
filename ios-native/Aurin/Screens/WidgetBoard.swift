import SwiftUI
import UniformTypeIdentifiers

// Editing a panel's widgets like the iPhone home screen: "Upravit", holding a
// finger on an empty spot or the widget's own menu makes the cards wiggle with
// a minus to remove them, they move by dragging, "+" opens the gallery and a
// size is picked by swiping before "Přidat widget".

/// A panel's widgets: the saved layout, and while editing the edit controls.
struct WidgetBoard: View {
    @Environment(AppModel.self) private var model
    let panel: WidgetPanel
    let data: WidgetData
    @Binding var editing: Bool
    /// The button under the widgets that starts editing; nil when the panel
    /// puts its own somewhere else.
    var editTitle: String?
    /// Health draws its edit pill under the swiped day (it was cut in half inside it).
    var editButtonBelow = false
    /// Draws the panel's own cards (Food: WidgetKind.foodPage) among the widgets.
    var page: ((WidgetKind) -> AnyView)?
    @AppStorage private var stored: String
    @State private var dragging: WidgetKind?
    @State private var gallery = false
    /// How far "+" and "Hotovo" come down so they stay on screen while the page scrolls.
    @State private var pinned: CGFloat = 0
    @Environment(\.widgetEditingReport) private var report
    /// A wide window (iPhone Duo open): the rows in two columns, outside editing.
    @Environment(\.wideLayout) private var wide
    /// Set on a day drawn beside during a swipe (DayPager): it loads nothing.
    @Environment(\.dayPage) private var dayPage

    init(panel: WidgetPanel, data: WidgetData, editing: Binding<Bool>, editTitle: String? = "Upravit widgety", editButtonBelow: Bool = false,
         page: ((WidgetKind) -> AnyView)? = nil) {
        self.panel = panel
        self.page = page
        self.editButtonBelow = editButtonBelow
        self.data = data
        self._editing = editing
        self.editTitle = editTitle
        self._stored = AppStorage(wrappedValue: "", WidgetLayoutStore.key(panel))
    }

    private var items: [PlacedWidget] { WidgetLayoutStore.decode(stored, panel: panel) }

    private var itemsBinding: Binding<[PlacedWidget]> {
        Binding(get: { items }, set: { save($0) })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if editing {
                editHeader
                    .padding(.bottom, 22)
                    .zIndex(1)
            }
            let rows = WidgetLayoutStore.rows(shown)
            if wide && !editing {
                // Every other row to the right column, so both columns stay about as long.
                HStack(alignment: .top, spacing: WideLayout.gap) {
                    ForEach(0..<2, id: \.self) { column in
                        VStack(spacing: 12) {
                            ForEach(rows.indices.filter { $0 % 2 == column }.map { rows[$0] }) { row in
                                rowView(row)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .top)
                    }
                }
            } else {
                VStack(spacing: 12) {
                    ForEach(rows) { row in
                        rowView(row)
                    }
                }
            }
            if !editing, !editButtonBelow, let title = editTitle {
                WidgetEditButton(title: title, action: startEditing)
                .padding(.top, shown.isEmpty ? 0 : 28)
            }
        }
        .widgetEditHold($editing)
        .sensoryFeedback(.impact(weight: .medium), trigger: editing) { _, now in now }
        .onChange(of: editing, initial: true) { _, now in report?(now) }
        .onDisappear { if editing { report?(false) } }
        .task { await loadMissing(items.map(\.kind)) }
        .sheet(isPresented: $gallery) {
            WidgetGallery(panel: panel, data: data, placed: Set(items.map(\.kind))) { kind, size in
                add(kind, size)
            }
            .task { await loadMissing(WidgetKind.allCases) }
        }
    }

    /// While editing every widget, outside it only those with data.
    private var shown: [PlacedWidget] {
        editing ? items : items.filter { data.hasData($0.kind) || data.waitsForData($0.kind) }
    }

    /// The panel's name, and "+" and "Hotovo", which stay at the top of the
    /// screen wherever the page is scrolled, as on the home screen.
    private var editHeader: some View {
        // Concept (Today widgets): the panel's name on the left, "+" and
        // "Hotovo" together on the right; the "+" on the left stood over the
        // Day card's times once pinned (device comparison of build 602).
        HStack(spacing: 10) {
            SectionLabel(text: panel.title)
            Spacer()
            HStack(spacing: 10) {
                Button { gallery = true } label: {
                    Image(systemName: "plus")
                        .scaledFont(16, weight: .semibold, cap: .denseCap)
                        .foregroundStyle(Palette.ink)
                        .frame(width: 36, height: 36)
                        .background(Palette.card, in: Circle())
                        .overlay { Circle().stroke(Palette.hairline, lineWidth: 1) }
                        .tapTarget(width: 36, height: 36)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Přidat widget")
                Button {
                    withMotion(.easeInOut(duration: 0.25)) { editing = false }
                } label: {
                    Text("Hotovo")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.onButton)
                        .padding(.horizontal, 16)
                        .frame(height: 34)
                        .background(Palette.button, in: Capsule())
                        .tapTarget(width: 60, height: 34)
                }
                .buttonStyle(.plain)
            }
            // Pinned over the cards they get a glass behind, so they never float
            // bare over a card's text (617 #22).
            .padding(4)
            .background {
                Capsule().fill(.clear).chromeGlass(in: Capsule(), interactive: false)
                    .opacity(pinned > 0 ? 1 : 0)
            }
            .padding(-4)
            .offset(y: pinned)
        }
        .frame(height: 36)
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .named("pageScroll")).minY } action: { top in
            pinned = max(0, 8 - top)
        }
    }

    @ViewBuilder private func rowView(_ row: WidgetLayoutRow) -> some View {
        if row.half {
            WidgetRow {
                cell(row.items[0])
            } right: {
                if row.items.count > 1 { cell(row.items[1]) } else { Color.clear }
            }
        } else {
            cell(row.items[0])
        }
    }

    @ViewBuilder private func cell(_ item: PlacedWidget) -> some View {
        if editing {
            EditableWidget(item: item, data: data, page: item.kind.fixed ? page?(item.kind) : nil,
                           remove: { remove(item.kind) },
                           move: { offset in move(item.kind, by: offset) })
                .onDrag {
                    dragging = item.kind
                    return NSItemProvider(object: item.kind.rawValue as NSString)
                }
                .onDrop(of: [UTType.text], delegate: WidgetDropDelegate(target: item.kind, items: itemsBinding, dragging: $dragging))
        } else if item.kind.fixed, let page {
            page(item.kind).modifier(DrinkGoalPlace(card: item.kind.rawValue, panel: panel))
        } else {
            // Held like a home screen widget: its menu.
            PanelWidget(item: item, data: data)
                .modifier(DrinkGoalPlace(card: item.kind.rawValue, panel: panel))
                .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: 22, style: .continuous))
                .contextMenu {
                    Button(action: startEditing) {
                        Label(L10n.tr(editTitle ?? "Upravit widgety"), systemImage: "slider.horizontal.3")
                    }
                    Button(role: .destructive) { remove(item.kind) } label: {
                        Label("Odebrat widget", systemImage: "minus.circle")
                    }
                }
        }
    }

    private func startEditing() {
        withMotion(.easeInOut(duration: 0.25)) { editing = true }
    }

    private func save(_ list: [PlacedWidget]) {
        stored = WidgetLayoutStore.encode(list)
        if panel == .health { UserDefaults.standard.set(true, forKey: WidgetLayoutStore.healthRedesignKey) }
    }

    private func add(_ kind: WidgetKind, _ size: WidgetSize) {
        var list = items.filter { $0.kind != kind }
        list.append(PlacedWidget(kind: kind, size: size))
        gallery = false
        withMotion(.spring(response: 0.35, dampingFraction: 0.8)) { save(list) }
    }

    private func remove(_ kind: WidgetKind) {
        guard !kind.fixed else { return }
        if kind == .patterns { UserDefaults.standard.set(true, forKey: WidgetLayoutStore.patternsRemovedKey) }
        if kind == .weekCalories, panel == .food { UserDefaults.standard.set(true, forKey: WidgetLayoutStore.weekRemovedKey) }
        if kind == .journal { UserDefaults.standard.set(true, forKey: WidgetLayoutStore.journalRemovedKey) }
        withMotion(.spring(response: 0.3, dampingFraction: 0.85)) {
            save(items.filter { $0.kind != kind })
        }
    }

    /// VoiceOver's "Posunout výš / níž" instead of dragging.
    private func move(_ kind: WidgetKind, by offset: Int) {
        var list = items
        guard let from = list.firstIndex(where: { $0.kind == kind }) else { return }
        let to = from + offset
        guard to >= 0, to < list.count else { return }
        list.swapAt(from, to)
        withMotion { save(list) }
    }

    /// The tabs whose data the widgets need and nobody has loaded yet.
    private func loadMissing(_ kinds: [WidgetKind]) async {
        guard dayPage == nil else { return }
        var tabs: [AppTab] = []
        for kind in kinds {
            guard let tab = kind.source, !tabs.contains(tab), !data.has(tab) else { continue }
            tabs.append(tab)
        }
        for tab in tabs {
            await model.refreshIfStale(tab)
        }
        // Patterns come on their own, not with a tab (as on Health).
        if kinds.contains(.patterns), model.patterns == nil || (!model.demo && model.patternsDay != AppModel.localDate(Date())) { await model.loadPatterns() }
    }
}

extension View {
    /// The gaps between the widgets: a finger held there starts editing them,
    /// as on the home screen. Not behind the header, whose plain buttons
    /// (the avatar) would lose their taps to it.
    func widgetEditHold(_ editing: Binding<Bool>) -> some View {
        background {
            if !editing.wrappedValue {
                Color.clear
                    .contentShape(Rectangle())
                    .onLongPressGesture(minimumDuration: 0.5) {
                        withMotion(.easeInOut(duration: 0.25)) { editing.wrappedValue = true }
                    }
                    .accessibilityHidden(true)
            }
        }
    }
}

/// "Upravit přehled" under the widgets: a plain grey pill with words only,
/// as the Today concept draws it (redesign D, rule "Edit = Today pattern").
struct WidgetEditButton: View {
    var title: String = "Upravit widgety"
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(L10n.tr(title))
                .font(Typo.caption.weight(.medium))
                .foregroundStyle(Palette.ink)
                .padding(.horizontal, 18)
                .frame(minHeight: 40)
                .background(Palette.track, in: Capsule())
                // An outline too: in light mode the 12 % grey alone faded into
                // the light band above the tab bar (636 check).
                .overlay(Capsule().strokeBorder(Palette.faint.opacity(0.35), lineWidth: 1))
                .tapTarget(width: 44, height: 40)
        }
        .buttonStyle(.plain)
        .frame(maxWidth: .infinity)
        // Clear of the fade above the tab bar at the end of the page.
        .padding(.bottom, 16)
    }
}

/// A widget as a picture: its buttons and links do nothing, a gesture on the
/// whole card does.
struct WidgetPreview: View {
    let item: PlacedWidget
    let data: WidgetData

    var body: some View {
        PanelWidget(item: item, data: data, linked: false)
            .allowsHitTesting(false)
            .overlay {
                Color.clear.contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            }
    }
}

/// A widget while editing: it wiggles and has the minus badge.
struct EditableWidget: View {
    let item: PlacedWidget
    let data: WidgetData
    /// A page's own card (Food): drawn by the page, with no minus.
    var page: AnyView? = nil
    let remove: () -> Void
    let move: (Int) -> Void

    var body: some View {
        Group {
            if let page {
                page.allowsHitTesting(false)
            } else {
                WidgetPreview(item: item, data: data)
            }
        }
            // The minus sits on the card's top left corner, not over its title
            // (device test of build 602: "OOD", "AY", "CTIVITY"; 617 #22), 44 pt
            // to tap (617 #35).
            .padding(.top, 12)
            .overlay(alignment: .topLeading) {
                if page == nil {
                    Button(action: remove) {
                        Image(systemName: "minus")
                            .scaledFont(12, weight: .bold, cap: .denseCap)
                            .foregroundStyle(Palette.onButton)
                            .frame(width: 24, height: 24)
                            .background(Palette.muted, in: Circle())
                            .frame(width: 44, height: 44)
                            .contentShape(Circle())
                    }
                    .buttonStyle(.plain)
                    .offset(x: -12, y: -10)
                    .accessibilityLabel(L10n.f("Odebrat %@", L10n.tr(item.kind.title)))
                }
            }
            .modifier(Wiggle(amplitude: item.size == .small ? 1.4 : 0.6, seed: item.kind.rawValue.count))
            .motionTransition(.scale(scale: 0.85).combined(with: .opacity))
            .accessibilityElement(children: .contain)
            .accessibilityAction(named: Text("Posunout výš")) { move(-1) }
            .accessibilityAction(named: Text("Posunout níž")) { move(1) }
    }
}

/// The home screen's jiggle: a small rotation back and forth. Drawn from the
/// clock, so the card coming in with an animation cannot stop it.
struct Wiggle: ViewModifier {
    let amplitude: Double
    let seed: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion)) { context in
            content.rotationEffect(.degrees(reduceMotion ? 0 : angle(at: context.date)))
        }
    }

    private func angle(at date: Date) -> Double {
        let period = 0.26 + Double(seed % 4) * 0.03
        let phase = Double(seed % 3) * 0.7
        return amplitude * sin(date.timeIntervalSinceReferenceDate * 2 * .pi / period + phase)
    }
}

/// Moves the dragged widget to where it is over, so the others make room.
struct WidgetDropDelegate: DropDelegate {
    let target: WidgetKind
    @Binding var items: [PlacedWidget]
    @Binding var dragging: WidgetKind?

    func dropEntered(info: DropInfo) {
        guard let moving = dragging, moving != target,
              let from = items.firstIndex(where: { $0.kind == moving }),
              let to = items.firstIndex(where: { $0.kind == target }) else { return }
        var list = items
        list.move(fromOffsets: IndexSet(integer: from), toOffset: to > from ? to + 1 : to)
        withMotion(.spring(response: 0.3, dampingFraction: 0.8)) { items = list }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        DropProposal(operation: .move)
    }

    func performDrop(info: DropInfo) -> Bool {
        dragging = nil
        return true
    }
}

// MARK: - Gallery

/// "+": search, Doporučené and the sections, only widgets not on the panel yet.
struct WidgetGallery: View {
    let panel: WidgetPanel
    let data: WidgetData
    let placed: Set<WidgetKind>
    let add: (WidgetKind, WidgetSize) -> Void
    @State private var query = ""
    @State private var choosing: WidgetKind?
    @Environment(\.dismiss) private var dismiss

    private var available: [WidgetKind] { WidgetKind.allCases.filter { !placed.contains($0) && !$0.fixed } }

    private var recommended: [WidgetKind] {
        // Small dials two to a row: only widgets that come small, two rows at most.
        Array(panel.recommended.filter { !placed.contains($0) && data.hasData($0) && $0.sizes.contains(.small) }.prefix(4))
    }

    private var matches: [WidgetKind] {
        let q = query.trimmingCharacters(in: .whitespaces)
        return available.filter {
            L10n.tr($0.title).localizedCaseInsensitiveContains(q) || L10n.tr($0.section.title).localizedCaseInsensitiveContains(q)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    // Concept c-widgety-sekce-04: the serif title with the close button, then search.
                    HStack {
                        Text("Přidej widget").font(Typo.heading(28, relativeTo: .title)).foregroundStyle(Palette.ink)
                            .accessibilityAddTraits(.isHeader)
                        Spacer()
                        ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
                    }
                    .padding(.bottom, 14)
                    searchField
                    if query.trimmingCharacters(in: .whitespaces).isEmpty {
                        if !recommended.isEmpty { recommendedRow }
                        sections
                    } else {
                        WidgetPreviewList(kinds: matches, data: data) { choosing = $0 }
                            .padding(.top, 20)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 20)
                .padding(.bottom, 40)
            }
            .background { Palette.background.ignoresSafeArea() }
            .navigationTitle("Widgety")
            .navBarVisibility(.hidden)
            .navigationDestination(for: WidgetSection.self) { section in
                WidgetSectionPage(section: section, kinds: available.filter { $0.section == section }, data: data) { choosing = $0 }
            }
        }
        .tint(Palette.ink)
        .presentationDragIndicator(.visible)
        .sheet(item: $choosing) { kind in
            WidgetAddSheet(kind: kind, data: data) { size in add(kind, size) }
        }
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Palette.faint)
            TextField("Hledat widgety", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.faint)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Smazat")
            }
        }
        .font(Typo.body)
        .foregroundStyle(Palette.ink)
        .padding(.horizontal, 12)
        .frame(height: 40)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var recommendedRow: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionLabel(text: "Doporučené")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(recommended) { kind in
                    WidgetPreview(item: PlacedWidget(kind: kind, size: .small), data: data)
                        .onTapGesture { choosing = kind }
                        .accessibilityAddTraits(.isButton)
                }
            }
        }
        .padding(.top, 22)
    }

    private var sections: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionLabel(text: "Sekce")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(WidgetSection.allCases) { section in
                    NavigationLink(value: section) {
                        WidgetSectionTile(section: section, count: available.filter { $0.section == section }.count)
                    }
                    .buttonStyle(PressableCardStyle())
                }
            }
        }
        .padding(.top, 24)
    }
}

/// A section in the gallery: its icon, name and how many widgets can be added.
struct WidgetSectionTile: View {
    let section: WidgetSection
    let count: Int

    /// A neutral row: the black-and-white icon, the name and the count (concept c-widgety-sekce-04).
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: section.icon)
                .scaledFont(14, weight: .medium, cap: .denseCap)
                .foregroundStyle(Palette.ink)
                .frame(width: 20)
            Text(section.title)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 4)
            Text(String(count)).font(Typo.caption).foregroundStyle(Palette.faint)
        }
        .padding(.horizontal, 14)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Small widgets two to a row, like on the panel.
struct WidgetPreviewList: View {
    let kinds: [WidgetKind]
    let data: WidgetData
    let choose: (WidgetKind) -> Void

    var body: some View {
        VStack(spacing: 12) {
            ForEach(WidgetLayoutStore.rows(kinds.map { PlacedWidget(kind: $0, size: $0.defaultSize) })) { row in
                if row.half {
                    WidgetRow {
                        tile(row.items[0])
                    } right: {
                        if row.items.count > 1 { tile(row.items[1]) } else { Color.clear }
                    }
                } else {
                    tile(row.items[0])
                }
            }
        }
    }

    private func tile(_ item: PlacedWidget) -> some View {
        WidgetPreview(item: item, data: data)
            .onTapGesture { choose(item.kind) }
            .accessibilityAddTraits(.isButton)
    }
}

/// One section's widgets that are not on the panel yet.
struct WidgetSectionPage: View {
    let section: WidgetSection
    let kinds: [WidgetKind]
    let data: WidgetData
    let choose: (WidgetKind) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(spacing: 10) {
                    Image(systemName: section.icon)
                        .scaledFont(22, weight: .semibold)
                        .foregroundStyle(section.color)
                    Text(section.title)
                        .font(Typo.heading(30, relativeTo: .title))
                        .foregroundStyle(Palette.ink)
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                WidgetPreviewList(kinds: kinds, data: data, choose: choose)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 40)
        }
        .background { Palette.background.ignoresSafeArea() }
        .navigationBarTitleDisplayMode(.inline)
        .navBarVisibility(.visible)
    }
}

// MARK: - Add widget

/// Like the iPhone's "Přidat widget": the widget in each size, swiped through.
struct WidgetAddSheet: View {
    let kind: WidgetKind
    let data: WidgetData
    let add: (WidgetSize) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var current: WidgetSize?

    init(kind: WidgetKind, data: WidgetData, add: @escaping (WidgetSize) -> Void) {
        self.kind = kind
        self.data = data
        self.add = add
        self._current = State(initialValue: kind.defaultSize)
    }

    private var shown: WidgetSize { current ?? kind.sizes.first ?? .medium }

    /// Concept c-widgety-sekce-04: the section above the serif name, the
    /// widget in the chosen size, the sizes as a switch and one ink button.
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    SectionLabel(text: kind.section.title)
                    Text(kind.title).font(Typo.heading(28, relativeTo: .title)).foregroundStyle(Palette.ink)
                        .accessibilityAddTraits(.isHeader)
                }
                Spacer()
                ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
            }

            WidgetPreview(item: PlacedWidget(kind: kind, size: shown), data: data)
                .frame(width: shown == .small ? 170 : nil)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .animation(.snappy(duration: 0.25), value: shown)

            if kind.sizes.count > 1 {
                HStack(spacing: 2) {
                    ForEach(kind.sizes) { size in
                        let on = size == shown
                        Button { current = size } label: {
                            Text(size.title)
                                .scaledFont(14, weight: on ? .semibold : .regular, cap: .denseCap)
                                .foregroundStyle(on ? Palette.ink : Palette.muted)
                                .frame(maxWidth: .infinity, minHeight: 38)
                                .background(on ? Palette.card : .clear, in: Capsule())
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                .padding(3)
                .background(Palette.track, in: Capsule())
                .padding(.top, 16)
            }

            Button { add(shown) } label: {
                Text("Přidat widget")
                    .font(Typo.bodyStrong)
                    .foregroundStyle(Palette.background)
                    .frame(maxWidth: .infinity)
                    .frame(height: 50)
                    .background(Palette.ink, in: Capsule())
            }
            .buttonStyle(.plain)
            .padding(.top, 12)
        }
        .padding(.horizontal, 20)
        .padding(.top, 24)
        .padding(.bottom, 16)
        .background { Palette.background.ignoresSafeArea() }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }
}
