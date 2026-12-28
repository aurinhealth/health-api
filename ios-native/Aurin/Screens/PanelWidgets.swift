import SwiftUI

// The widgets a panel (Dnes, Zdraví, Trénink, Jídlo) shows below its fixed
// top, in the order and sizes the athlete chose in "Upravit". Every widget is
// one of the existing cards, drawn at its size.

/// Malý is half the width, Střední the full width and compact, Velký the full
/// width with a bigger chart.
enum WidgetSize: String, CaseIterable, Identifiable, Codable {
    case small, medium, large

    var id: String { rawValue }

    /// "Střední" is also a heart-rate zone ("Moderate"), so the size names
    /// are not looked up in the translations.
    var title: String {
        switch self {
        case .small: return L10n.pick("Malý", "Small")
        case .medium: return L10n.pick("Střední", "Medium")
        case .large: return L10n.pick("Velký", "Large")
        }
    }
}

/// The tab panels with editable widgets.
enum WidgetPanel: String {
    case today, health, training, food

    /// The tab the panel is the page of.
    var tab: AppTab {
        switch self {
        case .today: return .today
        case .health: return .health
        case .training: return .training
        case .food: return .food
        }
    }

    var title: String {
        switch self {
        case .today: return "Dnes"
        case .health: return "Zdraví"
        // Training's widgets are its OVERVIEW (redesign T): Form, VO2max, Muscle freshness.
        case .training: return "Přehled"
        case .food: return "Jídlo"
        }
    }

    /// The layout before the athlete changes anything: the cards the panel
    /// always had, in the same order.
    var defaults: [PlacedWidget] {
        switch self {
        case .today:
            // Today is for deciding; the measurements (HRV, resting heart rate,
            // weight) are on Health.
            return [.init(kind: .food, size: .medium), .init(kind: .plan, size: .medium), .init(kind: .steps, size: .medium)]
        case .health:
            // Redesign H: the five values as one monitor, the night and the body
            // as one card each, the journal last (concept 1 and 20).
            return [.init(kind: .healthMonitor, size: .medium), .init(kind: .night, size: .medium),
                    .init(kind: .body, size: .medium), .init(kind: .journal, size: .medium)]
        case .training:
            // Redesign T: the Overview of the concept; the week, its workouts and the
            // zones stay in the gallery to add back.
            return [.init(kind: .form, size: .small), .init(kind: .vo2max, size: .small), .init(kind: .musclesFigure, size: .medium)]
        case .food:
            return Self.withWeek(WidgetKind.foodPage.map { .init(kind: $0, size: .medium) }) + [.init(kind: .drinks, size: .medium)]
        }
    }

    /// Food with This week after the vitamins, where the approved page has it.
    static func withWeek(_ items: [PlacedWidget]) -> [PlacedWidget] {
        guard !items.contains(where: { $0.kind == .weekCalories }) else { return items }
        var out = items
        out.insert(PlacedWidget(kind: .weekCalories, size: .medium), at: (items.firstIndex { $0.kind == .foodMacros } ?? items.count - 1) + 1)
        return out
    }

    /// "Doporučené" in the gallery, best first.
    var recommended: [WidgetKind] {
        switch self {
        case .today: return [.cycle, .sleep, .vo2max, .drinks, .form, .activeCalories, .thisWeek, .sleepDebt, .oxygen]
        case .health: return [.cycle, .steps, .vo2max, .hrv, .restingHR, .sleepDebt, .form, .drinks, .food, .activeCalories]
        case .training: return [.musclesFigure, .thisWeek, .zones, .activeCalories, .sessions, .musclesGlance, .sleep, .hrv, .restingHR, .steps]
        case .food: return [.weekCalories, .food, .macros, .weight, .steps, .activeCalories, .sleep]
        }
    }
}

/// The gallery's sections, each a coloured tile.
enum WidgetSection: String, CaseIterable, Identifiable, Hashable {
    // The order of the gallery (concept c-widgety-sekce-04).
    case training, sleep, food, movement, health, body

    var id: String { rawValue }

    var title: String {
        switch self {
        case .health: return "Zdraví"
        case .training: return "Trénink"
        case .food: return "Jídlo"
        case .sleep: return "Spánek"
        case .movement: return "Pohyb"
        case .body: return "Tělo"
        }
    }

    var icon: String {
        switch self {
        case .health: return "heart"
        case .training: return "waveform.path.ecg"
        case .food: return "fork.knife"
        case .sleep: return "bed.double"
        case .movement: return "figure.walk"
        case .body: return "scalemass"
        }
    }

    var color: Color {
        switch self {
        case .health: return Palette.rust
        case .training: return Palette.amberBar
        case .food: return Palette.gold
        case .sleep: return Palette.indigo
        case .movement: return Palette.green
        case .body: return Palette.blue
        }
    }
}

/// Every widget a panel can show.
enum WidgetKind: String, CaseIterable, Identifiable {
    case restingHR, hrv, vo2max, respiration, skinTemp, oxygen
    case form, thisWeek, sessions, plan, zones
    /// Svaly (MuscleViews.swift): with the figure, or in short with the rings.
    case musclesFigure, musclesGlance
    case food, drinks, macros
    /// This week (FoodWeekWidget.swift): on Food until removed; loads its week itself.
    case weekCalories
    case sleep, sleepDebt, bedtime
    case steps, activeCalories
    case weight, bodyFat, muscle
    /// Deník (JournalViews.swift): yesterday's open questions and the biggest effects.
    case journal
    /// Souvislosti (Patterns.swift): what the journal's habits go with, once something is clear.
    case patterns
    /// Cyklus (CycleViews.swift): off until added; offered to those who track a cycle.
    case cycle
    /// Redesign H (HealthHome.swift): Health monitor, last night with tonight, weight with body fat and muscle.
    case healthMonitor, night, body
    /// The Food page's own cards (concept 028, Edit overview): they move with
    /// the widgets but are never removed or offered in the gallery.
    case foodDay, foodMacros, foodCoach, foodMeals

    static let foodPage: [WidgetKind] = [.foodDay, .foodMacros, .foodCoach, .foodMeals]
    var fixed: Bool { Self.foodPage.contains(self) }

    var id: String { rawValue }

    var title: String {
        switch self {
        case .restingHR: return "Klidový tep"
        case .hrv: return "HRV"
        case .vo2max: return "VO2max"
        case .respiration: return "Dech ve spánku"
        case .skinTemp: return "Teplota zápěstí"
        case .oxygen: return "Kyslík v krvi"
        case .form: return "Forma"
        case .thisWeek: return "Tento týden"
        case .sessions: return "Tréninky týdne"
        case .plan: return "Den"
        case .zones: return "Aktivní minuty v zónách"
        case .musclesFigure: return MuscleFatigue.title
        case .musclesGlance: return L10n.pick("Svaly v kostce", "Muscles at a glance")
        case .food: return "Jídlo"
        case .drinks: return "Pití a hydratace"
        case .macros: return "Makroživiny"
        case .weekCalories: return "Týdenní kalorie"
        case .sleep: return "Spánek"
        case .sleepDebt: return "Spánkový dluh"
        case .bedtime: return "Dnešní noc"
        case .steps: return "Kroky"
        case .activeCalories: return "Aktivní výdej"
        case .weight: return "Váha"
        case .bodyFat: return "Tělesný tuk"
        case .muscle: return "Beztuková hmota"
        case .journal: return "Deník"
        case .patterns: return PatternsText.title
        case .cycle: return "Cyklus"
        case .healthMonitor: return L10n.pick("Tělesné hodnoty", "Body values")
        case .night: return "Spánek a dnešní noc"
        case .body: return "Tělo"
        case .foodDay: return "Dnes"
        case .foodMacros: return "Vitamíny a minerály"
        case .foodCoach: return "Kouč"
        case .foodMeals: return "Jídla"
        }
    }

    var section: WidgetSection {
        switch self {
        case .restingHR, .hrv, .vo2max, .respiration, .skinTemp, .oxygen, .journal, .patterns, .cycle, .healthMonitor: return .health
        case .form, .thisWeek, .sessions, .plan, .zones, .musclesFigure, .musclesGlance: return .training
        case .food, .drinks, .macros, .weekCalories, .foodDay, .foodMacros, .foodCoach, .foodMeals: return .food
        case .sleep, .sleepDebt, .bedtime, .night: return .sleep
        case .steps, .activeCalories: return .movement
        case .weight, .bodyFat, .muscle, .body: return .body
        }
    }

    /// The sizes the widget comes in, smallest first.
    var sizes: [WidgetSize] {
        switch self {
        case .restingHR, .hrv, .vo2max, .form, .thisWeek, .sleep, .steps, .activeCalories, .weight, .bodyFat, .musclesFigure:
            return [.small, .medium, .large]
        case .respiration, .skinTemp, .oxygen, .zones, .food, .drinks, .sleepDebt, .muscle, .musclesGlance, .cycle, .bedtime:
            return [.small, .medium]
        case .sessions, .plan, .macros, .journal, .patterns, .weekCalories, .healthMonitor, .night, .body, .foodDay, .foodMacros, .foodCoach, .foodMeals:
            return [.medium]
        }
    }

    var defaultSize: WidgetSize {
        switch self {
        case .restingHR, .hrv, .vo2max, .respiration, .skinTemp, .oxygen, .form, .sleepDebt, .muscle: return .small
        default: return .medium
        }
    }

    /// The tab whose data the widget shows (loaded when another panel shows it).
    var source: AppTab? {
        switch self {
        case .restingHR, .hrv, .weight, .plan, .food, .steps, .cycle: return .today
        case .respiration, .skinTemp, .oxygen, .sleep, .sleepDebt, .bedtime, .bodyFat, .healthMonitor, .night, .body: return .health
        case .vo2max, .form, .thisWeek, .sessions, .zones, .activeCalories: return .training
        case .drinks, .macros, .foodDay, .foodMacros, .foodCoach, .foodMeals: return .food
        case .muscle, .musclesFigure, .musclesGlance, .journal, .patterns, .weekCalories: return nil
        }
    }
}

/// One widget on a panel. A widget is on a panel at most once.
struct PlacedWidget: Hashable, Identifiable {
    let kind: WidgetKind
    var size: WidgetSize

    var id: String { kind.rawValue }
}

/// Small widgets two to a row, the others across the whole width.
struct WidgetLayoutRow: Identifiable {
    let items: [PlacedWidget]
    let half: Bool

    var id: String { items.map(\.id).joined(separator: "+") }
}

/// The panel layouts in UserDefaults: a JSON list of {kind, size} per panel.
enum WidgetLayoutStore {
    private struct Stored: Codable {
        let kind: String
        let size: String
    }

    /// Training's key changed with the redesign (T): its Overview starts from the
    /// new defaults once, the old layout held the tools and the week's widgets.
    static func key(_ panel: WidgetPanel) -> String { panel == .training ? "widgets.training.overview" : "widgets." + panel.rawValue }

    /// The saved layout; before the first change the panel's defaults (on
    /// Today without the cards hidden in the old "Upravit přehled").
    static func decode(_ json: String, panel: WidgetPanel) -> [PlacedWidget] {
        guard !json.isEmpty, let stored = try? JSONDecoder().decode([Stored].self, from: Data(json.utf8)) else {
            return withPatterns(initial(panel), panel: panel)
        }
        var seen = Set<WidgetKind>()
        var out: [PlacedWidget] = []
        for item in stored {
            guard let kind = WidgetKind(rawValue: item.kind), !seen.contains(kind), !kind.fixed || panel == .food else { continue }
            var size = kind.defaultSize
            if let saved = WidgetSize(rawValue: item.size), kind.sizes.contains(saved) { size = saved }
            seen.insert(kind)
            out.append(PlacedWidget(kind: kind, size: size))
        }
        // Deník came to Zdraví after the layouts were saved: last, as in the
        // concept, until removed.
        if panel == .health, !seen.contains(.journal), !UserDefaults.standard.bool(forKey: journalRemovedKey) {
            out.append(PlacedWidget(kind: .journal, size: .medium))
        }
        if panel == .health, !UserDefaults.standard.bool(forKey: healthRedesignKey) { out = redesigned(out) }
        out = withPatterns(out, panel: panel)
        // A Food layout from before the page's own cards moved: they come first, as before.
        if panel == .food { out = WidgetKind.foodPage.filter { !seen.contains($0) }.map { PlacedWidget(kind: $0, size: .medium) } + out }
        // This week came to the page with the redesign, until removed.
        if panel == .food, !UserDefaults.standard.bool(forKey: weekRemovedKey) { out = WidgetPanel.withWeek(out) }
        return out
    }

    static let weekRemovedKey = "widgets.foodWeekRemoved"

    /// Set once the athlete saves Zdraví after the redesign, so the layout is
    /// converted only until then.
    static let healthRedesignKey = "widgets.healthRedesign"

    /// A Zdraví layout saved before redesign H, in the new cards: the five
    /// values become Health monitor, the sleep cards the night, the weight
    /// cards Tělo, each where the first of them was; the rest stays (plan:
    /// layouts are converted, not lost).
    static func redesigned(_ items: [PlacedWidget]) -> [PlacedWidget] {
        let into: [WidgetKind: WidgetKind] = [.hrv: .healthMonitor, .restingHR: .healthMonitor, .respiration: .healthMonitor, .skinTemp: .healthMonitor, .oxygen: .healthMonitor,
                                              .sleep: .night, .sleepDebt: .night, .bedtime: .night,
                                              .weight: .body, .bodyFat: .body, .muscle: .body]
        var seen = Set<WidgetKind>()
        var out: [PlacedWidget] = []
        for item in items {
            let kind = into[item.kind] ?? item.kind
            guard !seen.contains(kind) else { continue }
            seen.insert(kind)
            out.append(kind == item.kind ? item : PlacedWidget(kind: kind, size: .medium))
        }
        // The journal goes last until the athlete arranges Zdraví (concept 1 and 20).
        if let i = out.firstIndex(where: { $0.kind == .journal }) { out.append(out.remove(at: i)) }
        return out
    }

    /// Set once cycle tracking was put on Zdraví, so a removed one doesn't come back.
    static let cycleAddedKey = "widgets.health.cycleAdded"

    /// Cycle tracking on: Cyklus with the pill on Zdraví once, under Body
    /// (D-ZDRAVI-20), where it was drawn outside the board before (TestFlight 620.1).
    static func addCycleToHealth() {
        let defaults = UserDefaults.standard
        guard !defaults.bool(forKey: cycleAddedKey) else { return }
        defaults.set(true, forKey: cycleAddedKey)
        let items = decode(defaults.string(forKey: key(.health)) ?? "", panel: .health)
        guard !items.contains(where: { $0.kind == .cycle }) else { return }
        defaults.set(encode(withCycle(items)), forKey: key(.health))
        // The layout is stored converted now, as when the athlete saves it.
        defaults.set(true, forKey: healthRedesignKey)
    }

    /// The layout with Cyklus right under Body, else last.
    static func withCycle(_ items: [PlacedWidget]) -> [PlacedWidget] {
        guard !items.contains(where: { $0.kind == .cycle }) else { return items }
        var out = items
        let at = out.firstIndex(where: { $0.kind == .body }).map { $0 + 1 } ?? out.count
        out.insert(PlacedWidget(kind: .cycle, size: .medium), at: at)
        return out
    }

    /// Set when the athlete takes Souvislosti off Zdraví, so they don't come back.
    static let patternsRemovedKey = "widgets.patternsRemoved"

    /// Souvislosti came to Zdraví after the layouts were saved: last, until removed.
    private static func withPatterns(_ items: [PlacedWidget], panel: WidgetPanel) -> [PlacedWidget] {
        guard panel == .health, !items.contains(where: { $0.kind == .patterns }), !UserDefaults.standard.bool(forKey: patternsRemovedKey) else { return items }
        return items + [PlacedWidget(kind: .patterns, size: .medium)]
    }

    /// Set when the athlete takes Deník off Zdraví, so it doesn't come back.
    static let journalRemovedKey = "widgets.journalRemoved"

    static func encode(_ items: [PlacedWidget]) -> String {
        let stored = items.map { Stored(kind: $0.kind.rawValue, size: $0.size.rawValue) }
        guard let data = try? JSONEncoder().encode(stored) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    /// The old Today setting "todayHidden": comma-separated food, plan, steps,
    /// heart (resting heart rate and HRV) and weight.
    private static func initial(_ panel: WidgetPanel) -> [PlacedWidget] {
        guard panel == .today, let hidden = UserDefaults.standard.string(forKey: "todayHidden"), !hidden.isEmpty else {
            return panel.defaults
        }
        var removed = Set<WidgetKind>()
        for name in hidden.split(separator: ",").map(String.init) {
            switch name {
            case "food": removed.insert(.food)
            case "plan": removed.insert(.plan)
            case "steps": removed.insert(.steps)
            case "heart": removed.insert(.restingHR); removed.insert(.hrv)
            case "weight": removed.insert(.weight)
            default: break
            }
        }
        return panel.defaults.filter { !removed.contains($0.kind) }
    }

    static func rows(_ items: [PlacedWidget]) -> [WidgetLayoutRow] {
        var rows: [WidgetLayoutRow] = []
        var pending: PlacedWidget?
        for item in items {
            if item.size == .small {
                if let first = pending {
                    rows.append(WidgetLayoutRow(items: [first, item], half: true))
                    pending = nil
                } else {
                    pending = item
                }
            } else {
                if let first = pending {
                    rows.append(WidgetLayoutRow(items: [first], half: true))
                    pending = nil
                }
                rows.append(WidgetLayoutRow(items: [item], half: false))
            }
        }
        if let first = pending { rows.append(WidgetLayoutRow(items: [first], half: true)) }
        return rows
    }
}

/// What the widgets draw from: the panel's own snapshot and whatever the
/// other tabs have loaded.
struct WidgetData {
    let panel: WidgetPanel
    var today: TodaySnapshot?
    var health: HealthSnapshot?
    var training: TrainingSnapshot?
    var food: FoodSnapshot?
    var patterns: JournalImpact?
    /// Where the week list reports a moved or cancelled workout.
    var planToast: Binding<PlanToast?> = .constant(nil)

    func has(_ tab: AppTab) -> Bool {
        switch tab {
        case .today: return today != nil
        case .health: return health != nil
        case .training: return training != nil
        case .food: return food != nil
        }
    }

    /// Health's numbers on Zdraví, Today's elsewhere.
    var restingHR: TodaySnapshot.RestingHR? {
        let fromHealth = health?.restingHR.map { TodaySnapshot.RestingHR(value: $0.value, baseline: $0.baseline, low: $0.low, high: $0.high, series: $0.series.lastDays(30)) }
        return panel == .health ? (fromHealth ?? today?.restingHR) : (today?.restingHR ?? fromHealth)
    }

    var hrv: TodaySnapshot.HRV? {
        let fromHealth = health?.hrv.map { TodaySnapshot.HRV($0) }
        return panel == .health ? (fromHealth ?? today?.hrv) : (today?.hrv ?? fromHealth)
    }

    var weight: TodaySnapshot.Weight? {
        var fromHealth: TodaySnapshot.Weight?
        if let h = health, let w = h.weight {
            let from = AppModel.shift(h.date, by: -30) ?? ""
            fromHealth = TodaySnapshot.Weight(latest: w.latest, goal: w.goal, series: w.series.filter { $0.date > from })
        }
        return panel == .health ? (fromHealth ?? today?.weight) : (today?.weight ?? fromHealth)
    }

    /// The panel leaves out a widget without data (but shows it while editing).
    @MainActor func hasData(_ kind: WidgetKind) -> Bool {
        switch kind {
        case .restingHR: return restingHR != nil
        case .hrv: return hrv != nil
        case .vo2max: return training?.vo2max != nil
        case .respiration: return health?.respiration != nil
        // Apple Watch's wrist temperature, else Google's skin temperature.
        case .skinTemp: return health?.wristTemp != nil || health?.skinTemp != nil
        case .oxygen: return health?.oxygen != nil
        // Shown only with data (a scale that measures muscle mass); until then
        // it waits in the widget gallery.
        case .muscle: return health?.weight?.muscle != nil
        // The widget loads the muscles itself.
        case .musclesFigure, .musclesGlance, .weekCalories: return true
        // On unless turned off in Nastavení → Deník or its ··· menu.
        case .journal: return JournalSwitch.isOn
        // Only once a habit has a clear link (loaded by Health).
        case .patterns: return JournalSwitch.isOn && patterns.map { !Patterns($0).ranked.isEmpty } ?? false
        // Only with cycle tracking on (Nastavení → Cyklus).
        case .cycle: return today?.cycle != nil
        case .form: return training?.form != nil
        case .thisWeek: return training != nil
        case .sessions: return !(training?.sessions ?? []).isEmpty
        case .plan:
            return today != nil
        case .zones: return training?.zones != nil
        case .food: return today != nil
        case .drinks, .macros, .foodDay, .foodMeals: return food != nil
        // Without a target or food the macros card has nothing to show; a day gone by has no coach.
        case .foodMacros: return food.map { $0.target != nil || ($0.kcal ?? 0) > 0 } ?? false
        case .foodCoach: return food.map { $0.date >= AppModel.localDate(Date()) } ?? false
        case .sleep, .bedtime: return health != nil
        case .sleepDebt: return health?.sleep.debt != nil
        case .steps: return today != nil
        case .activeCalories: return training?.activeCalories != nil
        // Zdraví always had the weight card, with an offer to weigh in.
        case .weight: return weight != nil || panel == .health
        case .bodyFat: return health?.weight?.bodyFat != nil
        // No watch or ring: one card says what is missing instead (D-ZDRAVI-1).
        case .healthMonitor: return today?.readiness.withoutWearable != true && (health.map { !HealthMonitorCard.dials($0).isEmpty } ?? false)
        case .night: return health != nil && today?.readiness.withoutWearable != true
        // Always, with Add entry (Zdraví always had the weight card).
        case .body: return health != nil
        }
    }
}

extension WidgetData {
    /// Shown empty ("Zatím bez dat") until its first numbers: Health monitor
    /// with a watch or ring that has not measured yet. A new account saw no
    /// monitor and no card saying what is missing (device test of build 602).
    @MainActor func waitsForData(_ kind: WidgetKind) -> Bool {
        panel == .health && kind == .healthMonitor && health != nil && today?.readiness.withoutWearable != true
    }
}

/// The number, its note and a chart laid out for a widget size: small stacks
/// them, medium puts the chart beside the number, large gives the chart room.
struct SizedWidgetBody<Value: View, Chart: View>: View {
    let size: WidgetSize
    var smallChart: CGFloat = 40
    var mediumChart: CGFloat = 56
    var largeChart: CGFloat = 120
    /// False when the small tile shows a range bar instead of its chart.
    var showsSmallChart: Bool = true
    let value: Value
    let chart: (CGFloat) -> Chart

    init(size: WidgetSize, smallChart: CGFloat = 40, mediumChart: CGFloat = 56, largeChart: CGFloat = 120, smallShowsChart: Bool = true,
         @ViewBuilder value: () -> Value, @ViewBuilder chart: @escaping (CGFloat) -> Chart) {
        self.size = size
        self.showsSmallChart = smallShowsChart
        self.smallChart = smallChart
        self.mediumChart = mediumChart
        self.largeChart = largeChart
        self.value = value()
        self.chart = chart
    }

    var body: some View {
        switch size {
        case .small:
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) { value }
                if showsSmallChart { chart(smallChart) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .medium:
            // Side by side; in a window narrower than any iPhone (iPhone Duo, Aurin on
            // a third of the open display) the chart goes under the number instead of
            // pushing the card past the screen's edge.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .bottom, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) { value }
                        .frame(width: 120, alignment: .leading)
                    chart(mediumChart)
                }
                VStack(alignment: .leading, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) { value }
                    chart(mediumChart)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        case .large:
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) { value }
                chart(largeChart)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// One widget drawn from the data, opening its detail when `linked`.
struct PanelWidget: View {
    @Environment(AppModel.self) private var model
    let item: PlacedWidget
    let data: WidgetData
    /// On the panel a card opens its detail; while editing and in the gallery
    /// it is only a picture.
    var linked = true

    var body: some View {
        if linked, let route = route {
            RouteLink(route: route) { card }
        } else if linked, item.kind == .food, data.panel != .food {
            TabLinkCard(tab: .food) { card }
        } else {
            card
        }
    }

    private var route: AppRoute? {
        switch item.kind {
        case .hrv: return .metric(.hrv)
        case .restingHR: return .metric(.restingHR)
        case .respiration: return .metric(.respiration)
        case .skinTemp: return .metric(.temperature)
        case .oxygen: return .metric(.oxygen)
        case .vo2max: return .vo2max
        case .sleep: return .sleep
        case .sleepDebt: return .sleepDebt
        case .bedtime: return .sleepSettings
        case .form: return .form
        case .thisWeek: return .thisWeek
        case .patterns: return .journalImpact
        case .zones: return .zones
        case .activeCalories: return .activeEnergy
        case .steps: return .steps
        case .weight: return .weight
        case .bodyFat: return .metric(.bodyFat)
        case .muscle: return .metric(.muscle)
        // The large one has its own button; the card itself opens Svaly (content).
        case .musclesFigure: return item.size == .large ? nil : .muscles
        case .musclesGlance: return .muscles
        default: return nil
        }
    }

    private var card: some View {
        Group {
            if data.hasData(item.kind) {
                content
            } else {
                WidgetPlaceholder(kind: item.kind)
            }
        }
        // A small card is half the screen wide: its number and chart stop growing sooner.
        .dynamicTypeSize(...(item.size == .small ? DynamicTypeSize.denseCap : DynamicTypeSize.screenCap))
    }

    @ViewBuilder private var content: some View {
        switch item.kind {
        case .restingHR:
            if let value = data.restingHR { RestingHRWidget(restingHR: value, size: item.size) }
        case .hrv:
            if let value = data.hrv {
                HRVWidget(hrv: value, restingHR: data.restingHR?.value, size: item.size)
            }
        case .vo2max:
            // Aurin's own estimate when Health has it, the number the detail shows.
            if let training = data.training, let value = (model.health?.vo2max).map(TrainingSnapshot.VO2max.init(aurin:)) ?? training.vo2max {
                VO2maxWidget(vo2: value, today: training.date, size: item.size)
            }
        case .respiration:
            if let value = data.health?.respiration { RespirationWidget(respiration: value, size: item.size) }
        case .skinTemp:
            if let value = data.health?.wristTemp {
                WristTempWidget(wrist: value, size: item.size)
            } else if let value = data.health?.skinTemp {
                SkinTempWidget(skin: value, size: item.size)
            }
        case .oxygen:
            if let value = data.health?.oxygen { OxygenWidget(oxygen: value, size: item.size) }
        case .muscle:
            if let value = data.health?.weight?.muscle { MuscleWidget(muscle: value, size: item.size) }
        case .musclesFigure:
            if item.size == .large && linked {
                RouteCard(route: .muscles) { open in
                    MusclesWidget(figure: true, size: item.size, linked: true)
                        .contentShape(Rectangle())
                        .onTapGesture(perform: open)
                        .accessibilityAddTraits(.isButton)
                }
            } else {
                MusclesWidget(figure: true, size: item.size, linked: linked)
            }
        case .musclesGlance:
            MusclesWidget(figure: false, size: item.size, linked: linked)
        case .form:
            if let t = data.training, let value = t.form {
                FormWidget(form: value, loadNote: FormWidget.loadNote(acwr: t.acwr, monotony: t.monotony), size: item.size)
            }
        case .thisWeek:
            if let t = data.training { ThisWeekWidget(training: t, size: item.size) }
        case .sessions:
            if let t = data.training, let sessions = t.sessions {
                Card {
                    WeekSessionsHeader()
                    WeekSessionsList(sessions: sessions, today: t.date, toast: data.planToast)
                }
            }
        case .plan:
            if let t = data.today { plan(t) }
        case .zones:
            if let value = data.training?.zones { ZonesWidget(zones: value, size: item.size) }
        case .food:
            if let t = data.today {
                // The day's one set of goals (617 #3), the same numbers as Food and Settings.
                let nutrition = t.nutrition.with(model.goals(on: t.date))
                // Redesign D: the concept's FOOD card on Today; the gallery sizes elsewhere.
                if data.panel == .today && item.size == .medium {
                    TodayFoodCard(nutrition: nutrition, waterFailed: t.unavailable?.contains("fluids") == true, foodFailed: t.unavailable?.contains("food") == true,
                                  past: !model.demo && t.date < AppModel.localDate(Date()))
                } else {
                    FoodWidget(nutrition: nutrition, size: item.size, waterFailed: t.unavailable?.contains("fluids") == true, foodFailed: t.unavailable?.contains("food") == true)
                }
            }
        case .drinks:
            if let f = data.food { DrinksCard(water: f.water, size: item.size, panel: data.panel, live: linked) }
        case .macros:
            if let f = data.food {
                Card {
                    WidgetHeader(title: "Makroživiny", color: Palette.carbs)
                    MacroCells(macros: f.macros)
                }
            }
        case .sleep:
            if let h = data.health { SleepWidget(sleep: h.sleep, size: item.size) }
        case .sleepDebt:
            if let h = data.health, let debt = h.sleep.debt { SleepDebtWidget(sleep: h.sleep, debt: debt, date: h.date, size: item.size) }
        case .bedtime:
            if let h = data.health { TonightWidget(tonight: h.sleep.tonight, size: item.size) }
        case .steps:
            if let t = data.today {
                if data.panel == .today && item.size == .medium {
                    TodayStepsCard(steps: t.steps, strong: StepsSummary(t)?.strongHours)
                } else {
                    StepsWidget(steps: t.steps, size: item.size, strong: StepsSummary(t)?.strongHours)
                }
            }
        case .activeCalories:
            if let value = data.training?.activeCalories { ActiveCaloriesWidget(active: value, size: item.size) }
        case .weight:
            if let value = data.weight {
                WeightWidget(weight: value, size: item.size)
            } else {
                Card {
                    WidgetHeader(title: "Váha", color: Palette.brown)
                    Text("Zatím žádné vážení. Klepni a zapiš první.").font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
        case .bodyFat:
            if let value = data.health?.weight?.bodyFat { BodyFatWidget(fat: value, size: item.size) }
        case .journal:
            JournalHealthCard().allowsHitTesting(linked)
        case .patterns:
            if let patterns = data.patterns { PatternsWidget(impact: patterns) }
        case .weekCalories:
            FoodWeekWidget()
        case .healthMonitor:
            if let h = data.health { HealthMonitorCard(health: h).allowsHitTesting(linked) }
        case .night:
            if let h = data.health { SleepNightCard(sleep: h.sleep).allowsHitTesting(linked) }
        case .body:
            if let h = data.health { BodyCard(health: h).allowsHitTesting(linked) }
        case .cycle:
            if let t = data.today, let cycle = t.cycle {
                // On Zdraví at full width with the pill card under it.
                if data.panel == .health, item.size == .medium, t.steps.hour != nil, let state = model.cycle?.state {
                    CycleHealthSection(state: state, today: cycle).allowsHitTesting(linked)
                } else {
                    CycleWidget(cycle: cycle, date: t.date, past: t.steps.hour == nil, size: item.size).allowsHitTesting(linked)
                }
            }
        // Drawn by the Food page itself (WidgetBoard's page).
        case .foodDay, .foodMacros, .foodCoach, .foodMeals:
            EmptyView()
        }
    }

    /// The day on one line (Den, in place of Plán dne), and on a day without
    /// an evening plan the offer to set the alarm and sleep goal.
    private func plan(_ t: TodaySnapshot) -> some View {
        VStack(spacing: 12) {
            DayTimeline(today: t)
            if t.tonight == nil, t.steps.hour != nil {
                if linked {
                    RouteLink(route: .sleepSettings) { BedtimeSetupCard() }
                } else {
                    BedtimeSetupCard()
                }
            }
        }
    }
}

/// A widget whose data has not come yet (or does not exist for this athlete).
struct WidgetPlaceholder: View {
    let kind: WidgetKind

    var body: some View {
        Card {
            WidgetHeader(title: kind.title, color: kind.section.color)
            Text("–").font(Typo.number(34)).foregroundStyle(Palette.faint)
            Text("Zatím bez dat").font(Typo.caption).foregroundStyle(Palette.faint)
        }
        .accessibilityElement(children: .combine)
    }
}
