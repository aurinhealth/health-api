import SwiftUI

/// Food → Vitamins and minerals (approved screen `nutrients`): fibre, sugar and
/// salt for everyone; minerals, vitamins and the 7-day average with Aurin Pro.
/// Pro picks up to three of them for Jídlo under Upravit.
struct NutrientsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    @State private var week = false
    @State private var page: NutrientsPage?
    @State private var error: String?
    @State private var editing = false

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Živiny", back: { dismiss() })
                    if let page {
                        NutrientsContent(page: page, week: $week, date: date)
                            .padding(.top, 20)
                        if let error {
                            Text(error).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 16)
                        }
                    } else if let error {
                        Text(error).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 24)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(.horizontal, PageGrid.margin)
                .padding(.vertical, 24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Živiny",
                      trailing: page?.pro == true ? ChromeAction(systemImage: "slider.horizontal.3", label: "Upravit živiny na Jídle", text: "Upravit") { editing = true } : nil,
                      pinTitle: true, serifTitle: true, coach: page?.pro == true ? CoachEntry(view: "food") : nil) { dismiss() }
        .navBarVisibility(.hidden)
        .navigationDestination(isPresented: $editing) { NutrientFavoritesView(items: page?.items ?? [], chosen: page?.favorites ?? []) }
        .task(id: week) { await load() }
    }

    private func load() async {
        let days = week ? 7 : 1
        // The copy from last time at once, the server's answer over it (no waiting, 2026-12-10).
        if page == nil || page?.days != days, let kept = SnapshotCache.load(NutrientsPage.self, key: APIClient.nutrientsKey(date: date, days: days))?.value { page = kept }
        do { page = try await model.api.nutrients(date: date, days: days); error = nil }
        catch { if page == nil || page?.days != days { self.error = error.localizedDescription } }
    }
}

/// The page without loading, so tests can render it.
struct NutrientsContent: View {
    let page: NutrientsPage
    @Binding var week: Bool
    let date: String
    /// The tab shown: 0 main, 1 minerals, 2 vitamins.
    @State var section = 0
    @Environment(AppModel.self) private var model

    private var isToday: Bool { date == AppModel.localDate(Date()) }
    private var averages: Bool { page.days > 1 }
    private var locked: Bool { section > 0 && !page.pro }

    var body: some View {
        let list = NutrientsList(page.items, group: NutrientsList.groups[section])
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                period(isToday ? L10n.tr("Dnes") : Fmt.weekdayDayMonthShort(date), on: !week, enabled: true) { week = false }
                period(L10n.tr("7 dní"), on: week, enabled: page.pro) { week = true }
            }
            .padding(4)
            .background(Palette.cardLift, in: Capsule())
            HStack(spacing: 6) {
                ForEach(Array(["Hlavní", "Minerály", "Vitamíny"].enumerated()), id: \.offset) { i, title in chip(title, i) }
            }
            .padding(.top, 10)
            if locked {
                pro.padding(.top, 20)
            } else {
                HStack(spacing: 12) {
                    TwoLights(size: 32, live: false).accessibilityHidden(true)
                    Text(verbatim: sentence(list)).scaledFont(15).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, 18)
                if let coverage {
                    Text(verbatim: coverage).scaledFont(14, weight: .semibold).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 12)
                }
                card(averages && isToday ? "Tento týden málo" : isToday ? "Dnes ještě chybí" : "Pod cílem", list.low)
                card(averages && isToday ? "Tento týden dost" : isToday ? "Dnes už dost" : "Na cíli", list.full)
                card("Drž pod limitem", list.limits)
                card("Zatím bez hodnoty", list.missing)
                if page.pro {
                    Text(verbatim: L10n.tr("Klepni na živinu a nastav si vlastní cíl.")).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 14)
                }
            }
        }
    }

    // MARK: Words

    private func sentence(_ list: NutrientsList) -> String {
        let met = list.met
        if met.of == 0 {
            // Fibre can miss its value while sugar and salt have theirs.
            if !list.limits.isEmpty, let missing = list.missing.first { return missing.name + ": " + L10n.tr("Bez hodnoty") }
            return L10n.tr("Zatím tu nejsou žádné hodnoty.")
        }
        if met.of == 1 {
            let name = (list.low.first ?? list.full[0])
            return name.share >= NutrientsList.enough ? L10n.f("%@: cíl je splněný.", name.name) : L10n.f("%@: jídla pokrývají %@ %% cíle.", name.name, Fmt.int(name.share * 100))
        }
        guard let lowest = list.low.first else { return L10n.f("Jídla pokrývají všech %@ cílů.", String(met.of)) }
        return L10n.f("Jídla pokrývají %@ z %@ cílů. Nejméně máš: %@.", String(met.count), String(met.of), lowest.name)
    }

    /// Of what the numbers are: the days of an average, or the meals without a value.
    private var coverage: String? {
        if averages { return L10n.f("Průměr z %@ ze %@ dnů.", String(page.loggedDays ?? page.days), String(page.days)) }
        guard page.meals > 0 else { return nil }
        // Fibre, sugar and salt are on labels, the rest needs a food table.
        let main = section == 0 ? page.items.filter { $0.group == "main" && $0.count != nil } : []
        if Set(main.compactMap(\.count)).count > 1 {
            // They differ, so each one says its own.
            return main.filter { ($0.count ?? 0) < page.meals && $0.known != false }
                .map { $0.name + ": " + L10n.f("Hodnotu má %@ z %@ jídel.", String($0.count ?? 0), String(page.meals)) }.joined(separator: "\n").nilIfBlank
        }
        let known = main.first?.count ?? page.withMicros
        let without = page.meals - known
        if without <= 0 { return L10n.tr("Hodnoty mají všechna jídla.") }
        return without == 1 ? L10n.f("Jedno z %@ jídel nemá hodnoty živin.", String(page.meals)) : L10n.f("Bez hodnot živin: %@ z %@ jídel.", String(without), String(page.meals))
    }

    // MARK: Rows

    @ViewBuilder private func card(_ title: String, _ items: [NutrientItem]) -> some View {
        if !items.isEmpty {
            Text(verbatim: L10n.tr(title)).scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader).padding(.top, 24).padding(.bottom, 10)
            VStack(spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    CardLink(bare: true) { NutrientDetailView(key: item.key, date: date) } label: { NutrientLine(item: item) }
                        .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
            .cardSurface(cornerRadius: 22)
        }
    }

    private var pro: some View {
        let title = section == 1 ? "Minerály" : "Vitamíny", count = page.items.filter { $0.group == NutrientsList.groups[section] }.count
        return VStack(alignment: .leading, spacing: 14) {
            Label("Vitamíny a minerály jsou v Aurin Pro", systemImage: "lock").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr(title) + ": " + String(count)).font(Typo.small).foregroundStyle(Palette.muted)
            NavigationLink { SubscriptionView() } label: {
                Text("Vyzkoušet Pro").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
    }

    // MARK: Choices

    private func period(_ title: String, on: Bool, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button { if enabled { withMotion(.easeOut(duration: 0.2), action) } else { Paywall.present(model) } } label: {
            HStack(spacing: 5) {
                Text(verbatim: title)
                if !enabled { Image(systemName: "lock").font(.caption2) }
            }
            .scaledFont(15, weight: .semibold, cap: .denseCap)
            .foregroundStyle(on ? Palette.onButton : Palette.ink)
            .lineLimit(1).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(on ? Palette.button : .clear, in: Capsule())
            .contentShape(Capsule())
            .opacity(enabled ? 1 : 0.5)
        }
        .buttonStyle(.plain)
        .accessibilityHint(enabled ? "" : "Aurin Pro")
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func chip(_ title: String, _ i: Int) -> some View {
        Button { withMotion(.easeOut(duration: 0.2)) { section = i } } label: {
            Text(verbatim: L10n.tr(title)).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 6)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(Palette.cardLift, in: Capsule())
                .overlay { if section == i { Capsule().strokeBorder(Palette.ink, lineWidth: 1.5) } }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(section == i ? .isSelected : [])
    }
}

/// A nutrient's row: a food rich in it, the bar and its percent while it is
/// low, a tick once there is enough.
struct NutrientLine: View {
    let item: NutrientItem

    private var known: Bool { item.known != false }
    private var low: Bool { known && !item.limit && item.share < NutrientsList.enough && (item.target ?? 0) > 0 }

    private var note: String {
        guard known else { return L10n.tr("Bez hodnoty") }
        let eaten = NutrientItem.amount(item.eaten ?? 0), unit = " " + item.unit
        guard let target = item.target.map(NutrientItem.amount) else { return eaten + unit }
        if low { return L10n.f("%@ z %@", eaten, target + unit) }
        return L10n.f(item.limit ? "%@, limit %@" : "%@, cíl %@", eaten + unit, target + unit)
    }

    private var percent: String { Fmt.int(item.share * 100) + Fmt.percentSign }

    var body: some View {
        HStack(spacing: 10) {
            if let image = FoodThumb.image(item.picture) {
                Image(uiImage: image).resizable().scaledToFit().frame(width: 44, height: 44).accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 5) {
                Text(verbatim: item.name).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                if low { ProgressLine(fraction: max(item.share, 0.03), color: Palette.amberBar, height: 8) }
                Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            Group {
                if low {
                    Text(verbatim: percent).font(Typo.number(26)).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
                } else if item.over {
                    Text(verbatim: L10n.tr("Nad limitem")).scaledFont(14, weight: .semibold).foregroundStyle(Palette.rust).lineLimit(1).fixedSize()
                } else if known {
                    Image(systemName: "checkmark").scaledFont(15, weight: .medium).foregroundStyle(Palette.green)
                }
            }
            .frame(minWidth: 48, alignment: .trailing)
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
        }
        .padding(.vertical, 13)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([item.name, note, low ? percent : item.over ? L10n.tr("Nad limitem") : nil].compactMap { $0 }.joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }
}

/// "Železo ——— 9 / 18 mg": green when met, amber on the way, rust only when
/// something is wrong: over a limit, or the 7-day average under half. A day
/// still going (nothing eaten yet in the morning) stays white.
/// Fibre stays green and sugar and salt amber, like Jídlo.
struct NutrientRow: View {
    let item: NutrientItem
    /// The 7-day average, not one day.
    var week = false

    private var warn: Bool { item.over || (week && item.low) }

    private var color: Color {
        if warn { return Palette.rust }
        switch item.key {
        case "fiber": return Palette.green
        case "sugar", "salt": return Palette.amberBar
        default: return (item.percent ?? 0) < 85 ? Palette.amberBar : Palette.green
        }
    }

    var body: some View {
        HStack(spacing: 12) {
            Text(item.name).font(Typo.caption).foregroundStyle(Palette.muted).frame(width: 96, alignment: .leading)
            ProgressLine(fraction: (item.eaten ?? 0) / max(item.target ?? 1, 0.001), color: color, height: 3)
            // The bar gives way, the value keeps its unit ("2 950 / 3 500 mg").
            Text(item.text).font(Typo.number(16)).foregroundStyle(warn ? Palette.rust : Palette.ink).lineLimit(1)
                .fixedSize().layoutPriority(1)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.name + " " + item.text)
    }
}

/// One nutrient: today against the target, the 7-day average, today's meals
/// that brought it and foods rich in it.
struct NutrientDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let key: String
    let date: String
    @State private var detail: NutrientDetail?
    @State private var error: String?
    /// The nutrient while its Target sheet is open.
    @State private var editing: NutrientDetail?

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: detail?.name ?? "", back: { dismiss() })
                    if let detail {
                        NutrientDetailContent(detail: detail, date: date, editTarget: { editing = detail })
                        if let error {
                            Text(error).font(Typo.small).foregroundStyle(Palette.red).padding(.top, 16)
                        }
                    } else if let error {
                        Text(error).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 24)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: detail?.name, pinTitle: true, serifTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task {
            do { detail = try await model.api.nutrientDetail(key: key, date: date) }
            catch { self.error = error.localizedDescription }
        }
        .nutrientTargetEditing($editing, saved: {
            do { detail = try await model.api.nutrientDetail(key: key, date: date); error = nil }
            catch { self.error = error.localizedDescription }
        }, failed: { error = $0 })
    }
}

/// The Target sheet of one nutrient, from the detail's
/// Target row. When it closes, an own target (nil: back to Auto) is saved into
/// the profile's nutrientTargets, then `saved` loads the page again.
private struct NutrientTargetEditing: ViewModifier {
    @Environment(AppModel.self) private var model
    @Binding var editing: NutrientDetail?
    let saved: () async -> Void
    let failed: (String) -> Void
    /// The own target in the sheet; nil is Auto.
    @State private var own: Double?
    @State private var ownBefore: Double?
    @State private var key: String?

    func body(content: Content) -> some View {
        content
            .sheet(item: $editing, onDismiss: { Task { await save() } }) { detail in
                NutrientTargetSheet(detail: detail, own: $own)
            }
            .onChange(of: editing?.key) { _, open in
                guard open != nil, let detail = editing else { return }
                key = detail.key
                own = detail.custom == true ? detail.target : nil
                ownBefore = own
            }
    }

    private func save() async {
        guard let key, own != ownBefore, !model.demo else { return }
        do {
            var profile = try await model.api.profile()
            var targets: JSONObject = [:]
            if case .object(let stored)? = profile["nutrientTargets"] { targets = stored }
            targets[key] = own.map { .number($0) }
            profile["nutrientTargets"] = .object(targets.filter { $0.value != .null })
            try await model.api.saveProfile(profile)
            ownBefore = own
            await saved()
            await model.refreshFood()
        } catch { failed(error.localizedDescription) }
    }
}

extension View {
    /// Opens the Target sheet while `editing` holds a nutrient and saves it on close.
    func nutrientTargetEditing(_ editing: Binding<NutrientDetail?>, saved: @escaping () async -> Void,
                               failed: @escaping (String) -> Void) -> some View {
        modifier(NutrientTargetEditing(editing: editing, saved: saved, failed: failed))
    }
}

struct NutrientDetailContent: View {
    let detail: NutrientDetail
    /// The day it is of; nil is today.
    var date: String? = nil
    /// Opens the Target sheet; nil shows no Target row.
    var editTarget: (() -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    private var isToday: Bool { date == nil || date == AppModel.localDate(Date()) }
    private var over: Bool { detail.limit && (detail.eaten ?? 0) > (detail.target ?? .infinity) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            hero.padding(.top, 18)
            if let editTarget, detail.target != nil {
                Button(action: editTarget) {
                    // A limit (sugars, salt) is never called a target: the opposite of the aim (D-JIDLO-4).
                    SettingsRow(title: detail.limit ? "Denní limit" : "Denní cíl", value: NutrientTargetSheet.value(detail))
                        .cardSurface(cornerRadius: 22)
                }
                .buttonStyle(.plain)
                .padding(.top, 20)
            }
            if !detail.sources.isEmpty {
                SectionLabel(text: isToday ? "Dnes z" : "Zdroje").padding(.top, 26).padding(.bottom, 2)
                list(detail.sources.map { ($0.name, NutrientItem.amount($0.amount) + " " + detail.unit) }, number: true)
            }
            NutrientHistorySection(detail: detail).padding(.top, 26)
            if !detail.rich.isEmpty, let title = detail.richTitle {
                SectionLabel(text: title).padding(.top, 26).padding(.bottom, 2)
                list(detail.rich.map { ($0.name, NutrientItem.amount($0.per100) + " " + detail.unit + " / 100 g") }, number: false)
            }
        }
    }

    /// Today in the dial, the 7-day average beside it.
    private var hero: some View {
        let share = (detail.eaten ?? 0) / max(detail.target ?? 1, 0.001)
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16)) : AnyLayout(HStackLayout(spacing: 20))
        return layout {
            ZStack {
                PlateTicks(share: 1).stroke(Palette.ink.opacity(0.15), style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                PlateTicks(share: share).stroke(over ? Palette.amberBar : detail.limit ? Palette.secondary : Palette.Data.good, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                Circle().fill(Palette.plate).padding(26)
                VStack(spacing: 0) {
                    Text(verbatim: isToday ? L10n.tr("Dnes") : Fmt.weekdayDayMonthShort(date ?? "")).scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                    Text(verbatim: NutrientItem.amount(detail.eaten ?? 0) + " " + detail.unit).font(Typo.number(30)).foregroundStyle(Palette.ink)
                }
                .lineLimit(1).minimumScaleFactor(0.5)
                .padding(34)
            }
            .frame(width: 178, height: 178)
            .accessibilityElement(children: .combine)
            if let week = detail.weekPercent, let target = detail.target {
                VStack(alignment: .leading, spacing: 4) {
                    // Over the days something was logged on.
                    Text(verbatim: (detail.weekDays ?? 7) < 7 ? L10n.f("Průměr za %@", L10n.plural("%lld zapsaných dní", detail.weekDays ?? 0)) : L10n.tr("Průměr za 7 dní"))
                        .scaledFont(14).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    Text(verbatim: NutrientItem.amount(target * week / 100) + " " + detail.unit).font(Typo.number(36)).foregroundStyle(Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.6)
                    ProgressLine(fraction: week / 100, color: detail.limit ? week > 100 ? Palette.amberBar : Palette.secondary : Palette.Data.good, height: 8)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func list(_ rows: [(String, String)], number: Bool) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                HStack {
                    Text(verbatim: row.0).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                    Spacer(minLength: 12)
                    Text(verbatim: row.1).font(number ? Typo.number(16) : Typo.caption).foregroundStyle(number ? Palette.ink : Palette.muted)
                }
                .padding(.vertical, 13)
            }
        }
        .padding(.horizontal, 16)
        .cardSurface(cornerRadius: 22)
    }
}

/// The top of the Živiny pages, like Pití dnes and a meal's detail: back, the
/// title as a section label in the middle, and an optional action on the right.
/// Under a pinned bar (floatingBack) the bar holds the title, so it shows once.
struct NutrientsTopBar<Trailing: View>: View {
    let title: String
    var back: () -> Void
    @ViewBuilder var trailing: () -> Trailing
    @Environment(\.floatingBack) private var floating

    var body: some View {
        if floating {
            // The pinned bar holds back, the title and the action; this keeps only its place.
            BackSlot(action: back)
        } else {
            HStack {
                BackSlot(action: back)
                Spacer()
                SectionLabel(text: title).lineLimit(1)
                Spacer()
                trailing().frame(minWidth: 36, minHeight: 36, alignment: .trailing)
            }
        }
    }
}

extension NutrientsTopBar where Trailing == EmptyView {
    init(title: String, back: @escaping () -> Void) {
        self.init(title: title, back: back) { EmptyView() }
    }
}

/// Živiny → Upravit: up to three nutrients shown on Jídlo under the macros.
struct NutrientFavoritesView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let items: [NutrientItem]
    @State var chosen: [String]

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Na obrazovce Jídlo", back: { dismiss() })
                    NutrientFavoritesList(items: items, chosen: $chosen).padding(.top, 24)
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Na obrazovce Jídlo", pinTitle: true) { dismiss() }
        .navBarVisibility(.hidden)
        .onChange(of: chosen) { _, keys in
            Task {
                try? await model.api.saveNutrientFavorites(keys)
                await model.refreshFood()
            }
        }
    }
}

struct NutrientFavoritesList: View {
    let items: [NutrientItem]
    @Binding var chosen: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SectionLabel(text: L10n.f("Oblíbené (%@ ze 3)", String(chosen.count))).padding(.bottom, 2)
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                let on = chosen.contains(item.key)
                Button {
                    if on { chosen.removeAll { $0 == item.key } } else if chosen.count < 3 { chosen.append(item.key) }
                } label: {
                    HStack {
                        Text(item.name).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Spacer()
                        if on {
                            Image(systemName: "checkmark").font(.caption.weight(.bold)).foregroundStyle(Palette.onButton)
                                .frame(width: 24, height: 24).background(Palette.button, in: Circle())
                        } else {
                            Circle().stroke(Palette.ink.opacity(0.25), lineWidth: 1.5).frame(width: 24, height: 24)
                        }
                    }
                    .padding(.vertical, 13)
                    .contentShape(Rectangle())
                    .opacity(!on && chosen.count >= 3 ? 0.4 : 1)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

/// Cíl of one nutrient: Auto (Aurin's own, higher for plant iron and zinc)
/// or one's own (Aurin Pro), never above the safe upper limit (EFSA).
struct NutrientTargetSheet: View {
    let detail: NutrientDetail
    @Binding var own: Double?
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    /// "Auto, vegetariánsky, 20 mg" or "Vlastní, 25 mg".
    static func value(_ detail: NutrientDetail) -> String {
        let amount = NutrientItem.amount(detail.target ?? 0) + " " + detail.unit
        if detail.custom == true { return L10n.tr("Vlastní") + ", " + amount }
        if let basis = detail.autoBasis { return "Auto, " + L10n.tr(basis == "vegan" ? "vegansky" : "vegetariánsky") + ", " + amount }
        return "Auto, " + amount
    }

    private var auto: Double { detail.autoTarget ?? detail.target ?? 1 }
    private var step: Double { auto >= 100 ? 10 : auto >= 10 ? 1 : 0.1 }
    private var top: Double { detail.upperLimit ?? max(auto * 10, step * 10) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(L10n.f(detail.limit ? "Denní limit: %@" : "Cíl: %@", detail.name)).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    Spacer()
                    ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
                }
                .padding(.bottom, 6)
                Button { own = nil } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: "Auto").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text(verbatim: autoHint).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "checkmark").scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                            .frame(width: 18).opacity(own == nil ? 1 : 0)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 13)
                    .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(own == nil ? Palette.ink.opacity(0.7) : .clear, lineWidth: 1.5)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(own == nil ? .isSelected : [])
                Text(L10n.tr("Nebo nastav vlastní")).font(.caption.weight(.medium)).tracking(1.6).textCase(.uppercase).foregroundStyle(Palette.muted)
                    .padding(.horizontal, 4).padding(.top, 8)
                if detail.pro == true {
                    NumberStepper(title: "Za den", value: Binding(get: { own ?? auto }, set: { own = $0 }),
                                  range: step...top, step: step, unit: detail.unit, digits: step < 1 ? 1 : 0)
                } else {
                    Button { Paywall.present(model) } label: {
                        SettingsRow(title: "Vlastní cíl", chevron: false)
                            .overlay(alignment: .trailing) {
                                HStack(spacing: 3) { Image(systemName: "lock.fill").scaledFont(10); Text(verbatim: "Pro") }
                                    .font(.footnote.weight(.semibold)).foregroundStyle(Palette.muted).padding(.trailing, 18)
                            }
                            .cardSurface(cornerRadius: 22)
                    }
                    .buttonStyle(.plain)
                }
                if let upper = detail.upperLimit {
                    Text(L10n.f("Bezpečná horní hranice je %@ (EFSA). Aurin nad ni nejde.", NutrientItem.amount(upper) + " " + detail.unit))
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                        .padding(.horizontal, 4).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(20)
        }
        .background(Palette.background)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    /// "20 mg, vegetariánsky, rostlinné železo se vstřebá hůř".
    private var autoHint: String {
        let amount = NutrientItem.amount(auto) + " " + detail.unit
        guard detail.autoBasis != nil else { return amount }
        return amount + ", " + L10n.tr(detail.key == "zn" ? "z rostlin se zinek vstřebá hůř" : "z rostlin se železo vstřebá hůř")
    }
}

/// GET /app/api/food/nutrients/history (micronutrients.js buildNutrientHistory):
/// one nutrient's amount each day of the period, nil when nothing was logged.
struct NutrientHistory: Decodable, Equatable {
    struct Day: Decodable, Equatable { let date: String; var value: Double? = nil }
    let today: String
    let days: Int
    var daysLogged = 0
    var average: Double? = nil
    let list: [Day]
}

extension APIClient {
    func nutrientHistory(key: String, days: Int) async throws -> NutrientHistory {
        try await get("/app/api/food/nutrients/history?key=\(key)&days=\(days)")
    }
}

/// The detail's History (concept: Fiber): the finished logged days as on the
/// Calories page, 30 days to a year. Today stays out until it is over.
struct NutrientHistorySection: View {
    @Environment(AppModel.self) private var model
    let detail: NutrientDetail
    @State private var period: ChartPeriod = .days30
    @State private var loaded: [Int: NutrientHistory] = [:]
    @State private var failed = false

    private var shown: NutrientHistory? { loaded[FoodHistory.days(for: period)] }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionLabel(text: "Historie")
            if let history = shown {
                Card {
                    DetailChart(points: points(history), today: history.today, period: $period, unit: detail.unit,
                                digits: (detail.target ?? 0) >= 20 ? 0 : 1,
                                color: detail.limit ? Palette.amberBar : Palette.green,
                                note: "Každá tečka je jeden zapsaný den. Mezera je den bez zápisu. Dnešek přibude, až skončí.")
                }
            } else if failed {
                Card { LearningState(kind: .missing, text: L10n.tr("Historii teď nejde načíst. Zkus to za chvíli.")) }
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .task(id: FoodHistory.days(for: period)) { await load() }
    }

    private func points(_ history: NutrientHistory) -> [ChartPoint] {
        history.list.compactMap { day in
            guard let value = day.value, day.date < history.today else { return nil }
            return ChartPoint(date: day.date, value: value)
        }
    }

    private func load() async {
        let days = FoodHistory.days(for: period)
        guard loaded[days] == nil else { return }
        failed = false
        if model.demo {
            let today = AppModel.localDate(Date()), base = detail.target ?? detail.eaten ?? 10
            let pattern: [Double] = [0.82, 1.05, 0.71, 0.96, 0.88, 1.12, 0.64, 0.93, 1.01, 0.77]
            loaded[days] = NutrientHistory(today: today, days: days, list: (0..<days).map { i in
                NutrientHistory.Day(date: ISODay.shift(today, i - days + 1), value: i % 11 == 4 ? nil : (base * pattern[i % pattern.count] * 10).rounded() / 10)
            })
            return
        }
        do {
            loaded[days] = try await model.api.nutrientHistory(key: detail.key, days: days)
        } catch {
            failed = true
        }
    }
}
