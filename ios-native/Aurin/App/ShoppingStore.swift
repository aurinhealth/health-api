import Foundation
import Observation

/// The shopping list from today to the end of the week. What to buy comes from
/// the plan; the ticks, what is at home and own items are kept for the household
/// on the server and in Reminders when the user wants that.
@MainActor
@Observable
final class ShoppingStore {
    static let shared = ShoppingStore()
    /// An item written by the user or a pantry food to buy; its row exists while it has an amount.
    static let ownPrefix = "own:"
    private static let cacheKey = "shopping-list", waitingKey = "shopping.waiting.v1", stateKey = "shopping.state.v1"

    private(set) var answer: ShoppingAnswer?
    private(set) var checked: Set<String> = []
    private(set) var have: [String: Double] = [:]
    private(set) var remindersOwner: RemindersOwner?
    private(set) var remindersMap: [String: String]?
    private(set) var failed = false
    /// Ticks the server has not taken yet (no signal), sent again with the next load.
    private var waiting: [String: ShoppingTick] = [:]
    @ObservationIgnored private var asked: ShoppingRequest?
    @ObservationIgnored private var week = ""
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    private struct Kept: Codable {
        var week: String
        var checked: [String]
        var have: [String: Double]
    }

    // MARK: Loading

    func load(_ model: AppModel, plan: MealPlanStore) async {
        guard !model.demo, let request = plan.shoppingRequest, let start = plan.week?.start else { return }
        if week != start {
            week = start
            restore()
        }
        async let ticks = try? model.api.shoppingTicks(start)
        if request != asked || answer == nil || failed {
            do {
                let fresh = request.isEmpty ? ShoppingAnswer(sections: [], pantry: []) : try await model.api.shopping(request)
                answer = fresh
                asked = request
                failed = false
                if let data = try? JSONEncoder().encode(fresh) { SnapshotCache.save(data, key: Self.cacheKey) }
            } catch {
                if !AppModel.isCancellation(error) { failed = true }
            }
        }
        if let state = await ticks {
            take(state)
            await sendWaiting(model)
        }
    }

    private func restore() {
        answer = SnapshotCache.load(ShoppingAnswer.self, key: Self.cacheKey)?.value
        asked = nil
        let kept = defaults.data(forKey: Self.stateKey).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) }
        checked = kept?.week == week ? Set(kept?.checked ?? []) : []
        have = kept?.week == week ? kept?.have ?? [:] : [:]
        waiting = kept?.week == week ? defaults.data(forKey: Self.waitingKey).flatMap { try? JSONDecoder().decode([String: ShoppingTick].self, from: $0) } ?? [:] : [:]
    }

    private func take(_ state: ShoppingTicks) {
        checked = Set(state.checked)
        have = state.haveGrams
        remindersOwner = state.remindersOwner
        remindersMap = state.remindersMap
        // What was tapped here since wins over the server's older state.
        for tick in waiting.values { apply(tick) }
        keep()
    }

    private func apply(_ tick: ShoppingTick) {
        if let on = tick.checked { if on { checked.insert(tick.key) } else { checked.remove(tick.key) } }
        if let grams = tick.haveGrams { have[tick.key] = grams > 0 ? grams : nil }
    }

    private func keep() {
        defaults.set(try? JSONEncoder().encode(Kept(week: week, checked: Array(checked), have: have)), forKey: Self.stateKey)
        defaults.set(try? JSONEncoder().encode(waiting), forKey: Self.waitingKey)
    }

    func set(_ model: AppModel, _ ticks: [ShoppingTick]) {
        for tick in ticks {
            apply(tick)
            var kept = waiting[tick.key] ?? ShoppingTick(key: tick.key)
            kept.checked = tick.checked ?? kept.checked
            kept.haveGrams = tick.haveGrams ?? kept.haveGrams
            waiting[tick.key] = kept
        }
        keep()
        guard !model.demo else { return }
        Task { await sendWaiting(model) }
    }

    private func sendWaiting(_ model: AppModel) async {
        let sent = Array(waiting.values.prefix(100))
        guard !sent.isEmpty, !week.isEmpty, let state = try? await model.api.saveShoppingTicks(week, sent) else { return }
        for tick in sent where waiting[tick.key] == tick { waiting[tick.key] = nil }
        take(state)
    }

    func reset() {
        answer = nil
        checked = []
        have = [:]
        waiting = [:]
        asked = nil
        week = ""
        remindersOwner = nil
        remindersMap = nil
        defaults.removeObject(forKey: Self.stateKey)
        defaults.removeObject(forKey: Self.waitingKey)
    }

    /// For the tests' pictures.
    func show(_ answer: ShoppingAnswer?, checked: Set<String> = [], have: [String: Double] = [:]) {
        self.answer = answer
        self.checked = checked
        self.have = have
    }

    // MARK: The list

    /// One line of the list; `item` is nil for an own one.
    struct Line: Identifiable, Equatable {
        let id: String
        let name: String
        var item: ShoppingAnswer.Item? = nil
        /// Grams still to buy after what is at home.
        var missing: Double = 0
        /// Grams needed for today's meals.
        var today: Double = 0
    }

    struct Group: Identifiable, Equatable {
        let id: String
        let title: String
        var lines: [Line]
    }

    private var lines: [(section: ShoppingAnswer.Section, line: Line)] {
        (answer?.sections ?? []).flatMap { section in
            section.items.map { item in
                (section, Line(id: item.k, name: item.name, item: item, missing: max(0, item.grams - (have[item.k] ?? 0)), today: item.today ?? 0))
            }
        }
    }

    var own: [Line] {
        have.keys.filter { $0.hasPrefix(Self.ownPrefix) }.sorted().map { Line(id: $0, name: String($0.dropFirst(Self.ownPrefix.count))) }
    }

    private func isBought(_ line: Line) -> Bool { checked.contains(line.id) || line.item != nil && line.missing <= 0 }

    /// Today's food first, then by the shop's sections, own items last.
    var groups: [Group] {
        let open = lines.filter { !isBought($0.line) }
        // Only what today needs and home does not have.
        let now = open.filter { $0.line.today > (have[$0.line.id] ?? 0) }.map(\.line), ids = Set(now.map(\.id))
        var out = now.isEmpty ? [] : [Group(id: "today", title: L10n.tr("Potřeba dnes"), lines: now)]
        for section in answer?.sections ?? [] {
            let rest = open.filter { $0.section.key == section.key && !ids.contains($0.line.id) }.map(\.line)
            if !rest.isEmpty { out.append(Group(id: section.key, title: section.title, lines: rest)) }
        }
        let mine = own.filter { !isBought($0) }
        if !mine.isEmpty { out.append(Group(id: "own", title: L10n.tr("Vlastní položky"), lines: mine)) }
        return out
    }

    var bought: [Line] { lines.map(\.line).filter(isBought) + own.filter(isBought) }
    var total: Int { lines.count + own.count }
    var left: Int { total - bought.count }

    /// Pantry foods the recipes use and nobody answered yet or has at home.
    var pantry: [ShoppingAnswer.Pantry] { answer?.pantry ?? [] }
    func isBuying(_ food: ShoppingAnswer.Pantry) -> Bool { have[Self.ownPrefix + food.name] != nil }

    func add(_ model: AppModel, _ name: String) {
        let clean = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
        guard !clean.isEmpty else { return }
        set(model, [ShoppingTick(key: Self.ownPrefix + clean, checked: false, haveGrams: 1)])
    }

    func remove(_ model: AppModel, _ line: Line) {
        set(model, [ShoppingTick(key: line.id, checked: false, haveGrams: 0)])
    }

    /// "Eggs, 8 pcs" as a line of text, for Reminders and the share sheet.
    func text(_ line: Line) -> String {
        line.item.map { line.name + ", " + FoodAmountText.toBuy($0, grams: line.missing) } ?? line.name
    }

    var shareText: String {
        groups.map { ([$0.title] + $0.lines.map { "- " + text($0) }).joined(separator: "\n") }.joined(separator: "\n\n")
    }
}

/// Amounts as people buy and weigh them.
enum FoodAmountText {
    static func grams(_ value: Double) -> String { Fmt.int(value) + " g" }

    static func pieces(_ item: ShoppingAnswer.Item, grams: Double) -> Int? {
        guard let per = item.gramPerUnit, per > 0 else { return nil }
        return max(1, Int((grams / per).rounded(.up)))
    }

    static func cloves(_ count: Int) -> String {
        L10n.plural("%lld stroužků", count)
    }

    static func toBuy(_ item: ShoppingAnswer.Item, grams value: Double) -> String {
        if ["egg", "piece"].contains(item.unitKey), let count = pieces(item, grams: value) { return L10n.plural("%lld kusů", count) }
        if item.unitKey == "clove", let count = pieces(item, grams: value) { return cloves(count) }
        if let tin = item.tin, tin.size > 0 {
            // A drained tin gives about 60 % of its weight (src/shopping.js DRAINED).
            let count = max(1, Int((value / (tin.size * (tin.drained == true ? 0.6 : 1)) - 0.001).rounded(.up)))
            return L10n.plural("%lld plechovek", count) + " (" + Fmt.int(tin.size) + " " + tin.unit + ")"
        }
        return grams(value)
    }

    static func needed(_ ingredient: CookGuide.Ingredient, grams value: Double? = nil) -> String {
        let amount = value ?? ingredient.grams
        if ingredient.toTaste == true { return L10n.tr("Podle chuti") }
        if ingredient.unitKey != nil, let per = ingredient.gramPerUnit, per > 0 {
            let count = max(1, Int((amount / per).rounded()))
            return ingredient.unitKey == "clove" ? cloves(count) : L10n.plural("%lld kusů", count)
        }
        return ingredient.dry == true ? L10n.f("%@ g suché", Fmt.int(rounded(amount))) : grams(rounded(amount))
    }

    /// A scale shows grams, a recipe does not need them under 5 %.
    static func rounded(_ value: Double) -> Double {
        value >= 100 ? (value / 5).rounded() * 5 : value.rounded()
    }
}
