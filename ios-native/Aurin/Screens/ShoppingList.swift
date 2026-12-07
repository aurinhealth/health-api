import SwiftUI
import UIKit

/// Pure helpers for "Co máš doma" partial-quantity tracking, eggs/cloves/tins
/// formatting, and plain-text sharing.
enum ShoppingAtHome: Sendable {
    struct ItemState: Equatable, Sendable {
        let neededGrams: Double
        let haveGrams: Double
        let checked: Bool

        var remainingGrams: Double { max(0, neededGrams - haveGrams) }
        var isFullyCoveredAtHome: Bool { neededGrams > 0 && haveGrams >= neededGrams - 0.5 }
        var isPartiallyAtHome: Bool { haveGrams > 0.5 && !isFullyCoveredAtHome }
    }

    static func state(neededGrams: Double, haveGrams: Double, checked: Bool) -> ItemState {
        ItemState(neededGrams: max(0, neededGrams), haveGrams: max(0, haveGrams), checked: checked)
    }

    static func packsLabel(remainingGrams: Double, tin: ShoppingList.TinInfo) -> String? {
        guard tin.size > 0, remainingGrams > 0.5 else { return nil }
        let factor = tin.drained == true ? 0.6 : 1.0
        let cover = Double(tin.size) * factor
        guard cover > 0 else { return nil }
        let n = max(1, Int(ceil(remainingGrams / cover - 1e-9)))
        let size = "\(tin.size)\u{00A0}\(tin.unit)"
        if L10n.isEnglish {
            return "\(n) \(n == 1 ? "tin" : "tins") of \(size)"
        }
        let word = n == 1 ? "plechovka" : (n <= 4 ? "plechovky" : "plechovek")
        return "\(n) \(word) po \(size)"
    }

    static func pieceLabel(count: Int, unitKey: String) -> String {
        let c = max(1, count)
        if L10n.isEnglish {
            switch unitKey {
            case "egg": return c == 1 ? "1 egg" : "\(c) eggs"
            case "clove": return c == 1 ? "1 clove" : "\(c) cloves"
            default: return "\(c) pcs"
            }
        }
        switch unitKey {
        case "egg":
            if c == 1 { return "1 vejce" }
            return c <= 4 ? "\(c) vejce" : "\(c) vajec"
        case "clove":
            if c == 1 { return "1 stroužek" }
            return c <= 4 ? "\(c) stroužky" : "\(c) stroužků"
        default:
            return "\(c) ks"
        }
    }

    static func formatQuantity(item: ShoppingList.Item, remainingGrams: Double) -> String {
        guard remainingGrams > 0.5 else { return L10n.tr("Mám vše") }
        if let unitKey = item.unitKey, let perUnit = item.gramPerUnit, perUnit > 0 {
            let pieces = max(1, Int((remainingGrams / Double(perUnit)).rounded()))
            return pieceLabel(count: pieces, unitKey: unitKey)
        }
        let weightText = Fmt.int(remainingGrams) + "\u{00A0}g"
        if let tin = item.tin, let packs = packsLabel(remainingGrams: remainingGrams, tin: tin) {
            return "\(weightText), \(packs)"
        }
        if let packs = item.packs, remainingGrams >= item.grams - 0.5 {
            return "\(weightText), \(packs)"
        }
        return weightText
    }

    static func shareText(
        sections: [ShoppingList.Section],
        pantry: [ShoppingList.Staple],
        haveGrams: [String: Double],
        checked: Set<String>,
        pantryToBuy: Set<String>
    ) -> String? {
        var lines: [String] = []
        for section in sections {
            for item in section.items where !checked.contains(item.k) {
                let st = state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: false)
                guard !st.isFullyCoveredAtHome else { continue }
                lines.append("- \(item.name) \(formatQuantity(item: item, remainingGrams: st.remainingGrams))")
            }
        }
        for staple in pantry where pantryToBuy.contains(staple.k) && !checked.contains(staple.k) {
            lines.append("- \(staple.name)")
        }
        return lines.isEmpty ? nil : lines.joined(separator: "\n")
    }
}

/// Jídlo → Týden → Nákupní seznam: grouped shopping list with "Co máš doma",
/// server-synced state for households/multi-device, and optional two-way
/// Apple Reminders sync ("Aurin nákup").
struct ShoppingListView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    let items: [ShoppingItem]
    var mealsCount: Int? = nil
    var dateRangeText: String? = nil
    var peopleSummary: String? = nil
    var shoppingKeyOverride: String? = nil

    @State private var list: ShoppingList?
    @State private var failed = false
    @State private var checked: Set<String> = []
    @State private var haveGrams: [String: Double] = [:]
    @State private var pantryToBuy: Set<String> = []
    @State private var serverOwner: RemindersOwnerInfo?
    @State private var serverRemindersMap: [String: String] = [:]

    @State private var editingHomeItem: ShoppingList.Item?
    @State private var showAtHomeSection = false
    @State private var showBoughtSection = false
    @State private var showPantrySection = false
    @State private var showRemindersExplain = false
    @State private var showDisableRemindersConfirm = false
    @State private var syncBusy = false

    @AppStorage(ShoppingTicks.key) private var legacyTicks = ""
    @AppStorage(ShoppingTicks.forKey) private var legacyTicksFor = ""
    @State private var reminders = RemindersSync.shared

    private var effectiveShoppingKey: String {
        shoppingKeyOverride ?? ShoppingTicks.shopping(items)
    }

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Nákupní seznam", back: { dismiss() })
                    if items.isEmpty {
                        Text("Na příští vaření zatím nic.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 24)
                    } else if let list {
                        headerSummary(list).padding(.top, 14)

                        let activeSections = sectionsToBuy(list)
                        if activeSections.isEmpty && pantryItemsToBuy(list).isEmpty {
                            Text("Všechno máš buď doma, nebo nakoupeno.")
                                .font(Typo.small).foregroundStyle(Palette.muted)
                                .padding(16)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .cardSurface(cornerRadius: 22)
                                .padding(.top, 18)
                        } else {
                            ForEach(activeSections, id: \.key) { section in
                                SectionLabel(text: section.title).padding(.top, 22).padding(.horizontal, 4)
                                toBuyCard(section.items)
                            }
                            let boughtPantry = pantryItemsToBuy(list)
                            if !boughtPantry.isEmpty {
                                SectionLabel(text: "Ze spíže k dokoupení").padding(.top, 22).padding(.horizontal, 4)
                                pantryBuyCard(boughtPantry)
                            }
                        }

                        let homeItems = atHomeItems(list)
                        if !homeItems.isEmpty {
                            collapsibleHeader(
                                title: L10n.f("Máš doma (%lld)", homeItems.count),
                                expanded: $showAtHomeSection
                            )
                            .padding(.top, 22)
                            if showAtHomeSection {
                                atHomeCard(homeItems)
                            }
                        }

                        let bought = boughtItems(list)
                        if !bought.isEmpty {
                            collapsibleHeader(
                                title: L10n.f("Koupeno (%lld)", bought.count),
                                expanded: $showBoughtSection
                            )
                            .padding(.top, 22)
                            if showBoughtSection {
                                boughtCard(bought)
                            }
                        }

                        if !list.pantry.isEmpty {
                            collapsibleHeader(
                                title: L10n.tr("Ze spíže, zkontroluj doma"),
                                expanded: $showPantrySection
                            )
                            .padding(.top, 22)
                            if showPantrySection {
                                pantryReviewCard(list.pantry)
                            }
                        }

                        remindersStatusCard(list).padding(.top, 26)
                    } else {
                        Group {
                            if failed { Text("Seznam teď nejde načíst.").font(Typo.small).foregroundStyle(Palette.muted) } else { ProgressView() }
                        }
                        .frame(maxWidth: .infinity).padding(.top, 40)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(
            title: "Nákupní seznam",
            trailing: ChromeAction(
                systemImage: "square.and.arrow.up",
                label: "Sdílet seznam",
                enabled: shareText != nil
            ) {
                if let text = shareText { presentShareSheet(text) }
            },
            pinTitle: true,
            coach: CoachEntry(view: "food")
        ) { dismiss() }
        .navBarVisibility(.hidden)
        .sheet(item: $editingHomeItem) { item in
            HaveAtHomeSheet(
                item: item,
                currentHaveGrams: haveGrams[item.k] ?? 0
            ) { newHave in
                setHaveGrams(key: item.k, grams: newHave)
            }
            .presentationDetents([.medium])
        }
        .sheet(isPresented: $showRemindersExplain) {
            RemindersExplainSheet {
                showRemindersExplain = false
                Task { await enableAndSyncReminders() }
            }
            .presentationDetents([.medium])
        }
        .confirmationDialog(
            L10n.tr("Vypnout Připomínky"),
            isPresented: $showDisableRemindersConfirm,
            titleVisibility: .visible
        ) {
            Button(L10n.tr("Vypnout a smazat položky Aurinu"), role: .destructive) {
                Task { await disableReminders(removeItems: true) }
            }
            Button(L10n.tr("Jen vypnout synchronizaci")) {
                Task { await disableReminders(removeItems: false) }
            }
            Button(L10n.tr("Zrušit"), role: .cancel) {}
        }
        .alert(L10n.tr("Našel jsem existující seznam"), isPresented: $reminders.pendingDuplicateListPrompt) {
            Button(L10n.tr("Použít existující seznam")) {
                Task { await resolveDuplicateList(useExisting: true) }
            }
            Button(L10n.tr("Vytvořit nový seznam Aurin nákup")) {
                Task { await resolveDuplicateList(useExisting: false) }
            }
            Button(L10n.tr("Zrušit"), role: .cancel) {
                reminders.isEnabled = false
            }
        } message: {
            Text("V Připomínkách už máš vlastní seznam se stejným názvem. Chceš ho použít, nebo vytvořit nový?")
        }
        .task { await loadInitial() }
        .onDisappear { reminders.stopObserving() }
    }

    // MARK: - Derived Groups & Counts

    private var shareText: String? {
        guard let list else { return nil }
        return ShoppingAtHome.shareText(
            sections: list.sections,
            pantry: list.pantry,
            haveGrams: haveGrams,
            checked: checked,
            pantryToBuy: pantryToBuy
        )
    }

    private func sectionsToBuy(_ list: ShoppingList) -> [ShoppingList.Section] {
        list.sections.compactMap { section in
            let remaining = section.items.filter { item in
                guard !checked.contains(item.k) else { return false }
                let st = ShoppingAtHome.state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: false)
                return !st.isFullyCoveredAtHome
            }
            return remaining.isEmpty ? nil : ShoppingList.Section(key: section.key, title: section.title, items: remaining)
        }
    }

    private func pantryItemsToBuy(_ list: ShoppingList) -> [ShoppingList.Staple] {
        list.pantry.filter { pantryToBuy.contains($0.k) && !checked.contains($0.k) }
    }

    private func atHomeItems(_ list: ShoppingList) -> [ShoppingList.Item] {
        list.sections.flatMap(\.items).filter { item in
            let st = ShoppingAtHome.state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: checked.contains(item.k))
            return !checked.contains(item.k) && st.isFullyCoveredAtHome
        }
    }

    private func boughtItems(_ list: ShoppingList) -> [(k: String, name: String, amountText: String?)] {
        var out: [(k: String, name: String, amountText: String?)] = []
        for item in list.sections.flatMap(\.items) where checked.contains(item.k) {
            let st = ShoppingAtHome.state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: true)
            let txt = ShoppingAtHome.formatQuantity(item: item, remainingGrams: max(0, st.remainingGrams > 0.5 ? st.remainingGrams : item.grams))
            out.append((item.k, item.name, txt))
        }
        for staple in list.pantry where pantryToBuy.contains(staple.k) && checked.contains(staple.k) {
            out.append((staple.k, staple.name, nil))
        }
        return out
    }

    private func toBuyCountText(_ n: Int) -> String {
        if L10n.isEnglish {
            return n == 0 ? "All bought" : (n == 1 ? "1 item to buy" : "\(n) items to buy")
        }
        if n == 0 { return "Vše nakoupeno" }
        if n == 1 { return "1 položka ke koupi" }
        return n <= 4 ? "\(n) položky ke koupi" : "\(n) položek ke koupi"
    }

    // MARK: - Subviews

    private func headerSummary(_ list: ShoppingList) -> some View {
        let remainingItems = sectionsToBuy(list).flatMap(\.items).count + pantryItemsToBuy(list).count
        let totalCount = list.sections.flatMap(\.items).count + pantryToBuy.count
        let doneCount = max(0, totalCount - remainingItems)
        let ratio = totalCount > 0 ? min(1, max(0, Double(doneCount) / Double(totalCount))) : 1
        let contextParts = [
            mealsCount.map { L10n.f("%lld jídel", $0) },
            peopleSummary,
            dateRangeText
        ].compactMap { $0 }.filter { !$0.isEmpty }

        return VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: toBuyCountText(remainingItems))
                .font(Typo.heading(24, relativeTo: .title2))
                .foregroundStyle(Palette.ink)
            if !contextParts.isEmpty {
                Text(verbatim: contextParts.joined(separator: " · "))
                    .font(Typo.small)
                    .foregroundStyle(Palette.muted)
            }
            if totalCount > 0 {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Palette.track).frame(height: 5)
                        Capsule().fill(Palette.green).frame(width: max(ratio > 0 ? 8 : 0, geo.size.width * ratio), height: 5)
                    }
                }
                .frame(height: 5)
                .padding(.top, 2)
                Text(L10n.f("%lld z %lld vyřízeno (koupeno nebo máš doma)", doneCount, totalCount))
                    .font(Typo.caption)
                    .foregroundStyle(Palette.muted)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    private func toBuyCard(_ rows: [ShoppingList.Item]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.k) { index, item in
                let st = ShoppingAtHome.state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: false)
                let qtyText = ShoppingAtHome.formatQuantity(item: item, remainingGrams: st.remainingGrams)
                HStack(spacing: 8) {
                    Button { toggleChecked(item.k) } label: {
                        Image(systemName: "circle")
                            .scaledFont(20)
                            .foregroundStyle(Palette.muted)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.f("Označit %@ jako koupené", item.name))

                    Button { toggleChecked(item.k) } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: item.name)
                                .font(Typo.body)
                                .foregroundStyle(Palette.ink)
                                .multilineTextAlignment(.leading)
                            if st.isPartiallyAtHome {
                                Text(L10n.f("Doma máš %@ g", Fmt.int(st.haveGrams)))
                                    .font(Typo.caption)
                                    .foregroundStyle(Palette.amber)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .frame(minHeight: 48)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)

                    Button { editingHomeItem = item } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: qtyText)
                                .font(Typo.body)
                                .foregroundStyle(st.isPartiallyAtHome ? Palette.amber : Palette.muted)
                                .monospacedDigit()
                            Image(systemName: "chevron.right")
                                .scaledFont(11, weight: .semibold)
                                .foregroundStyle(Palette.faint)
                        }
                        .padding(.leading, 8)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.f("Co máš doma: %@", item.name))
                }
                .padding(.trailing, 14)
                .padding(.leading, 4)
                if index < rows.count - 1 { SettingsDivider() }
            }
        }
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func pantryBuyCard(_ rows: [ShoppingList.Staple]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.k) { index, staple in
                HStack(spacing: 8) {
                    Button { toggleChecked(staple.k) } label: {
                        Image(systemName: "circle")
                            .scaledFont(20)
                            .foregroundStyle(Palette.muted)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    Text(verbatim: staple.name)
                        .font(Typo.body)
                        .foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button { togglePantryToBuy(staple.k) } label: {
                        Text("Mám doma")
                            .font(Typo.caption.weight(.semibold))
                            .foregroundStyle(Palette.muted)
                            .padding(.horizontal, 10)
                            .frame(minHeight: 32)
                            .background(Palette.track, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.trailing, 14)
                .padding(.leading, 4)
                .frame(minHeight: 48)
                if index < rows.count - 1 { SettingsDivider() }
            }
        }
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func collapsibleHeader(title: String, expanded: Binding<Bool>) -> some View {
        Button { withMotion(.snappy) { expanded.wrappedValue.toggle() } } label: {
            HStack {
                SectionLabel(text: title)
                Spacer()
                Image(systemName: expanded.wrappedValue ? "chevron.up" : "chevron.down")
                    .scaledFont(12, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .frame(width: 32, height: 32)
            }
            .padding(.horizontal, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func atHomeCard(_ rows: [ShoppingList.Item]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.k) { index, item in
                HStack(spacing: 12) {
                    Image(systemName: "house.fill")
                        .scaledFont(15)
                        .foregroundStyle(Palette.green)
                        .frame(width: 24)
                    Text(verbatim: item.name)
                        .font(Typo.body)
                        .foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button { editingHomeItem = item } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: Fmt.int(haveGrams[item.k] ?? item.grams) + "\u{00A0}g")
                                .font(Typo.small)
                                .foregroundStyle(Palette.muted)
                                .monospacedDigit()
                            Image(systemName: "chevron.right")
                                .scaledFont(11, weight: .semibold)
                                .foregroundStyle(Palette.faint)
                        }
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16)
                .frame(minHeight: 48)
                if index < rows.count - 1 { SettingsDivider() }
            }
        }
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func boughtCard(_ rows: [(k: String, name: String, amountText: String?)]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.k) { index, row in
                Button { toggleChecked(row.k) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "checkmark.circle.fill")
                            .scaledFont(20)
                            .foregroundStyle(Palette.green)
                        Text(verbatim: row.name)
                            .font(Typo.body)
                            .foregroundStyle(Palette.muted)
                            .strikethrough()
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        if let amount = row.amountText {
                            Text(verbatim: amount).font(Typo.small).foregroundStyle(Palette.muted).monospacedDigit()
                        }
                    }
                    .padding(.horizontal, 16)
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if index < rows.count - 1 { SettingsDivider() }
            }
        }
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func pantryReviewCard(_ staples: [ShoppingList.Staple]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(staples.enumerated()), id: \.element.k) { index, staple in
                let buying = pantryToBuy.contains(staple.k)
                HStack(spacing: 12) {
                    Text(verbatim: staple.name)
                        .font(Typo.body)
                        .foregroundStyle(buying ? Palette.ink : Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button { togglePantryToBuy(staple.k) } label: {
                        Text(buying ? "Koupit" : "Mám doma")
                            .font(Typo.caption.weight(.semibold))
                            .foregroundStyle(buying ? Palette.onButton : Palette.ink)
                            .padding(.horizontal, 12)
                            .frame(minWidth: 44, minHeight: 32)
                            .background(buying ? Palette.button : Palette.track, in: Capsule())
                            .tapTarget(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16)
                .frame(minHeight: 48)
                if index < staples.count - 1 { SettingsDivider() }
            }
        }
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    private func remindersStatusCard(_ list: ShoppingList) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            switch reminders.status {
            case .active(let listTitle):
                HStack(spacing: 10) {
                    Image(systemName: "checklist").foregroundStyle(Palette.green)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(L10n.f("Synchronizováno s Připomínkami · %@", listTitle))
                            .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text("Odškrtnutí tady i v Připomínkách se propisuje oběma směry.")
                            .font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    Spacer()
                }
                Button { showDisableRemindersConfirm = true } label: {
                    Text("Vypnout synchronizaci")
                        .font(Typo.small).foregroundStyle(Palette.muted)
                        .frame(minHeight: 36)
                }
                .buttonStyle(.plain)

            case .ownedByOther(let ownerDevice):
                HStack(spacing: 10) {
                    Image(systemName: "iphone").foregroundStyle(Palette.muted)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(L10n.f("Synchronizuje %@", ownerDevice))
                            .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text("V propojené domácnosti synchronizuje Připomínky vždy jen jedno zařízení.")
                            .font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
                Button {
                    Task { await takeoverReminders(list) }
                } label: {
                    Text("Převzít na tento iPhone")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 44)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(syncBusy)

            case .denied:
                Text("Přístup k Připomínkám je zamítnutý. Zapneš ho v iOS Nastavení → Soukromí → Připomínky.")
                    .font(Typo.small).foregroundStyle(Palette.muted)

            case .failed(let msg):
                Text(verbatim: msg).font(Typo.small).foregroundStyle(Palette.rust)
                Button { showRemindersExplain = true } label: {
                    Text("Zkusit znovu").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 44)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)

            case .syncing:
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Synchronizuji s Připomínkami…").font(Typo.small).foregroundStyle(Palette.muted)
                }

            case .off:
                Button { showRemindersExplain = true } label: {
                    HStack(spacing: 12) {
                        SettingsIcon(systemImage: "checklist", color: Palette.blue, disc: true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Synchronizovat s Připomínkami").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text("Vytvoří seznam Aurin nákup s oboustranným odškrtáváním.")
                                .font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(model.demo)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    // MARK: - State, Server & Reminders Sync

    private func loadInitial() async {
        guard !items.isEmpty else { return }
        let sKey = effectiveShoppingKey
        loadLocalMirror(shoppingKey: sKey)
        do {
            let loaded = try await model.api.shoppingList(items)
            list = loaded
            if !model.demo, let remote = try? await model.api.shoppingState(key: sKey) {
                checked = Set(remote.checked)
                haveGrams = remote.haveGrams
                serverOwner = remote.remindersOwner
                serverRemindersMap = remote.remindersMap ?? [:]
                saveLocalMirror(shoppingKey: sKey)
            }
            if !model.demo {
                await syncRemindersIfNeeded(loaded)
                reminders.startObserving { [sKey] in
                    guard let currentList = list else { return }
                    await syncRemindersIfNeeded(currentList)
                    saveLocalMirror(shoppingKey: sKey)
                }
            }
        } catch {
            failed = true
        }
    }

    private func toggleChecked(_ key: String) {
        let nowChecked: Bool
        if checked.contains(key) {
            checked.remove(key)
            nowChecked = false
        } else {
            checked.insert(key)
            nowChecked = true
        }
        let sKey = effectiveShoppingKey
        saveLocalMirror(shoppingKey: sKey)
        pushUpdates([ShoppingStateUpdate(key: key, checked: nowChecked, haveGrams: nil)], shoppingKey: sKey)
    }

    private func setHaveGrams(key: String, grams: Double) {
        let clean = max(0, (grams * 100).rounded() / 100)
        if clean > 0 { haveGrams[key] = clean } else { haveGrams.removeValue(forKey: key) }
        let sKey = effectiveShoppingKey
        saveLocalMirror(shoppingKey: sKey)
        pushUpdates([ShoppingStateUpdate(key: key, checked: nil, haveGrams: clean)], shoppingKey: sKey)
    }

    private func togglePantryToBuy(_ key: String) {
        if pantryToBuy.contains(key) {
            pantryToBuy.remove(key)
            checked.remove(key)
        } else {
            pantryToBuy.insert(key)
        }
        saveLocalMirror(shoppingKey: effectiveShoppingKey)
        if let list { Task { await syncRemindersIfNeeded(list) } }
    }

    private func pushUpdates(_ updates: [ShoppingStateUpdate], shoppingKey: String) {
        guard !model.demo else { return }
        Task {
            _ = try? await model.api.saveShoppingState(key: shoppingKey, updates: updates)
            if let list { await syncRemindersIfNeeded(list) }
        }
    }

    private func desiredReminders(from list: ShoppingList) -> [RemindersReconciler.DesiredReminderItem] {
        var desired: [RemindersReconciler.DesiredReminderItem] = []
        for section in list.sections {
            for item in section.items {
                let isDone = checked.contains(item.k)
                let st = ShoppingAtHome.state(neededGrams: item.grams, haveGrams: haveGrams[item.k] ?? 0, checked: isDone)
                // Covered completely at home and not checked: excluded from Apple Reminders.
                if st.isFullyCoveredAtHome && !isDone { continue }
                let qty = ShoppingAtHome.formatQuantity(item: item, remainingGrams: st.remainingGrams > 0.5 ? st.remainingGrams : item.grams)
                desired.append(RemindersReconciler.DesiredReminderItem(
                    key: item.k,
                    title: "\(item.name) \(qty)",
                    notes: section.title,
                    checked: isDone
                ))
            }
        }
        for staple in list.pantry where pantryToBuy.contains(staple.k) {
            desired.append(RemindersReconciler.DesiredReminderItem(
                key: staple.k,
                title: staple.name,
                notes: L10n.tr("Ze spíže"),
                checked: checked.contains(staple.k)
            ))
        }
        return desired
    }

    private func syncRemindersIfNeeded(_ list: ShoppingList) async {
        let pulled = await reminders.sync(
            desired: desiredReminders(from: list),
            serverOwner: serverOwner,
            serverMap: serverRemindersMap,
            api: model.api
        )
        applyPulledReminderChanges(pulled)
    }

    private func enableAndSyncReminders() async {
        guard let list else { return }
        syncBusy = true
        defer { syncBusy = false }
        reminders.isEnabled = true
        let pulled = await reminders.sync(
            desired: desiredReminders(from: list),
            serverOwner: serverOwner,
            serverMap: serverRemindersMap,
            api: model.api,
            claimOwnership: true
        )
        if case .active = reminders.status {
            serverOwner = RemindersOwnerInfo(userId: nil, deviceName: reminders.deviceName, deviceId: reminders.deviceId)
        }
        applyPulledReminderChanges(pulled)
    }

    private func takeoverReminders(_ list: ShoppingList) async {
        syncBusy = true
        defer { syncBusy = false }
        let pulled = await reminders.takeoverOwnership(
            desired: desiredReminders(from: list),
            serverMap: serverRemindersMap,
            api: model.api
        )
        if case .active = reminders.status {
            serverOwner = RemindersOwnerInfo(userId: nil, deviceName: reminders.deviceName, deviceId: reminders.deviceId)
        }
        applyPulledReminderChanges(pulled)
    }

    private func resolveDuplicateList(useExisting: Bool) async {
        guard let list else { return }
        let pulled = await reminders.confirmDuplicateListChoice(
            useExisting: useExisting,
            api: model.api,
            desired: desiredReminders(from: list),
            serverMap: serverRemindersMap
        )
        if case .active = reminders.status {
            serverOwner = RemindersOwnerInfo(userId: nil, deviceName: reminders.deviceName, deviceId: reminders.deviceId)
        }
        applyPulledReminderChanges(pulled)
    }

    private func disableReminders(removeItems: Bool) async {
        await reminders.disable(removeManagedReminders: removeItems, api: model.api)
        serverOwner = nil
        serverRemindersMap = [:]
    }

    private func applyPulledReminderChanges(_ changes: [String: Bool]) {
        guard !changes.isEmpty else { return }
        var updates: [ShoppingStateUpdate] = []
        for (key, isChecked) in changes {
            if isChecked { checked.insert(key) } else { checked.remove(key) }
            updates.append(ShoppingStateUpdate(key: key, checked: isChecked, haveGrams: nil))
        }
        let sKey = effectiveShoppingKey
        saveLocalMirror(shoppingKey: sKey)
        if !model.demo && !updates.isEmpty {
            Task { _ = try? await model.api.saveShoppingState(key: sKey, updates: updates) }
        }
    }

    private func presentShareSheet(_ text: String) {
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        guard var top = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        sheet.popoverPresentationController?.sourceView = top.view
        top.present(sheet, animated: true)
    }

    // MARK: - Local Persistence Mirror

    private struct LocalMirror: Codable {
        let shoppingKey: String
        let checked: [String]
        let haveGrams: [String: Double]
        let pantryToBuy: [String]
    }
    private static let mirrorKey = "aurin.shoppingMirror.v1"

    private func loadLocalMirror(shoppingKey: String) {
        if let data = UserDefaults.standard.data(forKey: Self.mirrorKey),
           let mirror = try? JSONDecoder().decode(LocalMirror.self, from: data),
           mirror.shoppingKey == shoppingKey {
            checked = Set(mirror.checked)
            haveGrams = mirror.haveGrams
            pantryToBuy = Set(mirror.pantryToBuy)
            return
        }
        if legacyTicksFor == ShoppingTicks.shopping(items), !legacyTicks.isEmpty {
            checked = ShoppingTicks.read(legacyTicks)
        } else {
            checked = []
            legacyTicks = ""
            legacyTicksFor = ShoppingTicks.shopping(items)
        }
        haveGrams = [:]
        pantryToBuy = []
    }

    private func saveLocalMirror(shoppingKey: String) {
        let mirror = LocalMirror(
            shoppingKey: shoppingKey,
            checked: checked.sorted(),
            haveGrams: haveGrams,
            pantryToBuy: pantryToBuy.sorted()
        )
        if let data = try? JSONEncoder().encode(mirror) {
            UserDefaults.standard.set(data, forKey: Self.mirrorKey)
        }
        let ticksData = (try? JSONEncoder().encode(checked.sorted())) ?? Data("[]".utf8)
        legacyTicks = String(decoding: ticksData, as: UTF8.self)
        legacyTicksFor = ShoppingTicks.shopping(items)
    }
}

/// "Co máš doma" partial amount editor for any shopping list item.
private struct HaveAtHomeSheet: View {
    @Environment(\.dismiss) private var dismiss
    let item: ShoppingList.Item
    @State private var amountGrams: Double
    @State private var textInput: String
    let save: (Double) -> Void

    init(item: ShoppingList.Item, currentHaveGrams: Double, save: @escaping (Double) -> Void) {
        self.item = item
        self.save = save
        _amountGrams = State(initialValue: currentHaveGrams)
        if item.unitKey != nil, let perUnit = item.gramPerUnit, perUnit > 0, currentHaveGrams > 0 {
            _textInput = State(initialValue: String(max(0, Int((currentHaveGrams / Double(perUnit)).rounded()))))
        } else {
            _textInput = State(initialValue: currentHaveGrams > 0 ? String(Int(currentHaveGrams.rounded())) : "")
        }
    }

    private var isPieceBased: Bool {
        item.unitKey != nil && (item.gramPerUnit ?? 0) > 0
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 18) {
                Text(verbatim: item.name)
                    .font(Typo.heading(22, relativeTo: .title2))
                    .foregroundStyle(Palette.ink)
                Text(L10n.f("Potřeba celkem: %@", ShoppingAtHome.formatQuantity(item: item, remainingGrams: item.grams)))
                    .font(Typo.small)
                    .foregroundStyle(Palette.muted)

                HStack(spacing: 8) {
                    quickButton("Nemám", value: 0)
                    quickButton("Polovina", value: (item.grams / 2).rounded())
                    quickButton("Mám vše", value: item.grams)
                }

                SettingsGroup {
                    SettingsField(
                        title: isPieceBased ? L10n.tr("Počet kusů doma") : L10n.tr("Množství doma"),
                        text: $textInput,
                        unit: isPieceBased ? L10n.tr("ks") : "g",
                        keyboard: .numberPad,
                        placeholder: "0"
                    )
                }

                Spacer()
            }
            .padding(24)
            .background(Palette.settingsBackground.ignoresSafeArea())
            .navigationTitle(L10n.tr("Co máš doma"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zavřít") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Uložit") {
                        let parsed = Double(textInput.replacingOccurrences(of: ",", with: ".")) ?? 0
                        let finalGrams: Double
                        if isPieceBased, let perUnit = item.gramPerUnit, perUnit > 0 {
                            finalGrams = max(0, parsed * Double(perUnit))
                        } else {
                            finalGrams = max(0, parsed)
                        }
                        save(finalGrams)
                        dismiss()
                    }
                }
            }
        }
    }

    private func quickButton(_ title: LocalizedStringKey, value: Double) -> some View {
        Button {
            amountGrams = value
            if isPieceBased, let perUnit = item.gramPerUnit, perUnit > 0 {
                textInput = value > 0 ? String(max(0, Int((value / Double(perUnit)).rounded()))) : "0"
            } else {
                textInput = value > 0 ? String(Int(value.rounded())) : "0"
            }
        } label: {
            Text(title)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(abs(amountGrams - value) < 1 ? Palette.onButton : Palette.ink)
                .frame(maxWidth: .infinity).frame(height: 40)
                .background(abs(amountGrams - value) < 1 ? Palette.button : Palette.track, in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// Pre-permission explanation shown BEFORE Apple Reminders permission prompt.
private struct RemindersExplainSheet: View {
    @Environment(\.dismiss) private var dismiss
    let allow: () -> Void

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                SettingsDisc(systemImage: "checklist", color: Palette.blue, size: 54)
                Text("Synchronizace s Připomínkami")
                    .font(Typo.heading(24, relativeTo: .title2))
                    .foregroundStyle(Palette.ink)
                Text("Aurin vytvoří seznam Aurin nákup. Co odškrtneš v Připomínkách, se odškrtne i tady — a položky, které už máš doma, z nákupu zmizí.")
                    .font(Typo.body)
                    .foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Aurin nikdy nesahá na tvé ostatní seznamy ani vlastní položky, které si do seznamu připíšeš ručně.")
                    .font(Typo.small)
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
                Button(action: allow) {
                    Text("Pokračovat")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .padding(24)
            .background(Palette.settingsBackground.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zavřít") { dismiss() } }
            }
        }
    }
}

/// One dish to shop for: its servings, and the carb side's (weighed per day).
struct ShoppingItem: Equatable, Sendable {
    let id: String
    var servings: Double
    var carb: Double
}

struct ShoppingList: Decodable, Equatable, Sendable {
    struct Section: Decodable, Equatable, Sendable {
        let key: String
        let title: String
        let items: [Item]
    }
    struct TinInfo: Decodable, Equatable, Sendable {
        let size: Int
        let unit: String
        var drained: Bool? = nil
    }
    /// packs: how many tins cover it ("2 plechovky po 400 g", src/shopping.js tins).
    struct Item: Decodable, Equatable, Sendable, Identifiable {
        let k: String
        let name: String
        let grams: Double
        var packs: String? = nil
        var tin: TinInfo? = nil
        var count: Int? = nil
        var unitKey: String? = nil
        var gramPerUnit: Int? = nil
        var id: String { k }
    }
    struct Staple: Decodable, Equatable, Sendable {
        let k: String
        let name: String
    }
    let sections: [Section]
    let pantry: [Staple]
}

/// The ticked ingredients, as a JSON list of keys.
enum ShoppingTicks {
    static let key = "shoppingTicks", forKey = "shoppingTicksFor"
    /// Which shopping the ticks belong to: the dishes on the list.
    static func shopping(_ items: [ShoppingItem]) -> String { Set(items.map(\.id)).sorted().joined(separator: ",") }
    static func read(_ text: String) -> Set<String> {
        Set((try? JSONDecoder().decode([String].self, from: Data(text.utf8))) ?? [])
    }
    static func toggle(_ text: String, _ k: String) -> String {
        var all = read(text)
        if all.contains(k) { all.remove(k) } else { all.insert(k) }
        let data = (try? JSONEncoder().encode(all.sorted())) ?? Data("[]".utf8)
        return String(decoding: data, as: UTF8.self)
    }
}

extension APIClient {
    func shoppingList(_ items: [ShoppingItem]) async throws -> ShoppingList {
        let posix = Locale(identifier: "en_US_POSIX")
        let text = items.prefix(20).map { item in
            let s = String(format: "%.2f", locale: posix, min(64, item.servings))
            let c = String(format: "%.2f", locale: posix, min(64, item.carb))
            return "\(item.id):\(s):\(c)"
        }.joined(separator: ",")
        var parts = URLComponents()
        parts.queryItems = [URLQueryItem(name: "items", value: text)]
        return try await get("/app/api/recipes/shopping" + (parts.url?.absoluteString ?? ""))
    }
}
