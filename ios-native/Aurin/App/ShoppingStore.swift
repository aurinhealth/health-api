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
    /// Pantry foods the user has at home; only on this phone.
    private(set) var atHome: Set<String> = []
    /// Ticks the server has not taken yet (no signal), sent again with the next load.
    private var waiting: [String: ShoppingTick] = [:]
    @ObservationIgnored private var asked: ShoppingRequest?
    @ObservationIgnored private var week = ""
    /// Own items of last week still to buy, until the new week's list has them.
    @ObservationIgnored private var carried: Set<String> = []
    /// Grows with each tap and each answer to one: a list asked for before that is older.
    @ObservationIgnored private var edits = 0
    @ObservationIgnored private var sending = false
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    private struct Kept: Codable {
        var week: String
        var checked: [String]
        var have: [String: Double]
        var carried: [String]? = nil
        var atHome: [String]? = nil
    }

    // MARK: Loading

    func load(_ model: AppModel, plan: MealPlanStore) async {
        guard !model.demo, !AppModel.accountUnconfirmed, let request = plan.shoppingRequest, let start = plan.week?.start else { return }
        if week != start {
            week = start
            restore()
        }
        let account = model.scope, before = edits
        async let ticks = try? model.api.shoppingTicks(start)
        if request != asked || answer == nil || failed {
            do {
                let fresh = request.isEmpty ? ShoppingAnswer(sections: [], pantry: []) : try await model.api.shopping(request)
                guard model.stillSignedIn(account), week == start else { return }
                answer = fresh
                asked = request
                failed = false
                if let data = try? JSONEncoder().encode(fresh) { SnapshotCache.save(data, key: Self.cacheKey) }
                keep()
            } catch {
                guard model.stillSignedIn(account) else { return }
                if !AppModel.isCancellation(error) { failed = true }
            }
        }
        let state = await ticks
        guard let state, model.stillSignedIn(account), week == start else { return }
        // Something was tapped while it was on the way: its own answer is newer.
        if before == edits { take(state) }
        await sendWaiting(model)
    }

    private func restore() {
        asked = nil
        edits += 1
        let kept = defaults.data(forKey: Self.stateKey).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) }
        atHome = Set(kept?.atHome ?? [])
        if let kept, kept.week == week {
            answer = SnapshotCache.load(ShoppingAnswer.self, key: Self.cacheKey)?.value
            checked = Set(kept.checked)
            have = kept.have
            carried = Set(kept.carried ?? [])
            waiting = defaults.data(forKey: Self.waitingKey).flatMap { try? JSONDecoder().decode([String: ShoppingTick].self, from: $0) } ?? [:]
        } else {
            // A new week: last week's food is gone, own items nobody bought stay.
            answer = nil
            checked = []
            waiting = [:]
            carried = Set((kept?.have ?? [:]).keys.filter { $0.hasPrefix(Self.ownPrefix) }).subtracting(kept?.checked ?? [])
            have = Dictionary(uniqueKeysWithValues: carried.map { ($0, 1) })
            keep()
        }
    }

    private func take(_ state: ShoppingTicks) {
        checked = Set(state.checked)
        have = state.haveGrams
        for key in carried where have[key] == nil && !checked.contains(key) && waiting[key] == nil {
            waiting[key] = ShoppingTick(key: key, checked: false, haveGrams: 1)
        }
        carried = []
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
        defaults.set(try? JSONEncoder().encode(Kept(week: week, checked: Array(checked), have: have, carried: Array(carried), atHome: Array(atHome))), forKey: Self.stateKey)
        defaults.set(try? JSONEncoder().encode(waiting), forKey: Self.waitingKey)
    }

    func set(_ model: AppModel, _ ticks: [ShoppingTick]) {
        edits += 1
        for tick in ticks {
            apply(tick)
            if tick.haveGrams == 0 { carried.remove(tick.key) }
            var kept = waiting[tick.key] ?? ShoppingTick(key: tick.key)
            kept.checked = tick.checked ?? kept.checked
            kept.haveGrams = tick.haveGrams ?? kept.haveGrams
            waiting[tick.key] = kept
        }
        keep()
        guard !model.demo else { return }
        Task { await sendWaiting(model) }
    }

    /// One answer at a time, so an older one never lands over a newer tick.
    private func sendWaiting(_ model: AppModel) async {
        guard !sending, !AppModel.accountUnconfirmed else { return }
        sending = true
        defer { sending = false }
        while await sendOnce(model) {}
    }

    /// True when there is more to send.
    private func sendOnce(_ model: AppModel) async -> Bool {
        let sent = Array(waiting.values.prefix(100))
        guard !sent.isEmpty, !week.isEmpty, case let (start, account) = (week, model.scope),
              let state = try? await model.api.saveShoppingTicks(start, sent), model.stillSignedIn(account), week == start else { return false }
        edits += 1
        for tick in sent where waiting[tick.key] == tick { waiting[tick.key] = nil }
        take(state)
        return !waiting.isEmpty
    }

    /// Leaves the screens; the ticks wait on the phone for the same account.
    func hide() {
        answer = nil
        checked = []
        have = [:]
        waiting = [:]
        carried = []
        atHome = []
        asked = nil
        week = ""
        remindersOwner = nil
        remindersMap = nil
    }

    /// Nothing stays for the next account.
    func reset() {
        hide()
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

    func setPantry(_ model: AppModel, _ food: ShoppingAnswer.Pantry, buy: Bool) {
        if buy { atHome.remove(food.k); add(model, food.name) } else {
            atHome.insert(food.k)
            if isBuying(food) { set(model, [ShoppingTick(key: Self.ownPrefix + food.name, checked: false, haveGrams: 0)]) } else { keep() }
        }
    }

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

    // MARK: Reminders

    /// nil when the list left the screens (an expired session): Reminders then stay as they are.
    private var desired: [RemindersReconciler.DesiredReminderItem]? {
        guard answer != nil else { return nil }
        return groups.flatMap(\.lines).map { .init(key: $0.id, title: text($0), checked: false) } + bought.map { .init(key: $0.id, title: text($0), checked: true) }
    }

    /// The list in Reminders as it is here, and the ticks made there back.
    /// `claim`: this phone takes it over from the other one.
    func syncReminders(_ model: AppModel, _ reminders: RemindersSync = .shared, claim: Bool = false) async {
        guard !model.demo, !AppModel.accountUnconfirmed, answer != nil else { return }
        await reminders.sync(desired: { self.desired }, serverOwner: remindersOwner, serverMap: remindersMap, api: model.api, claimOwnership: claim) { self.took($0, model) }
        if claim, case .active = reminders.status { ownReminders(reminders) }
    }

    func chooseReminders(_ model: AppModel, _ reminders: RemindersSync = .shared, existing: Bool) async {
        await reminders.confirmDuplicateListChoice(useExisting: existing, api: model.api, desired: { self.desired }, serverMap: remindersMap) { self.took($0, model) }
        if case .active = reminders.status { ownReminders(reminders) }
    }

    /// The phone knows it is the one before the server's list says so.
    private func ownReminders(_ reminders: RemindersSync) { remindersOwner = RemindersOwner(deviceName: reminders.deviceName, deviceId: reminders.deviceId) }

    func leaveReminders(_ model: AppModel, _ reminders: RemindersSync = .shared) async {
        await reminders.disable(removeManagedReminders: true, api: model.api)
        remindersOwner = nil
        remindersMap = nil
    }

    private func took(_ ticks: [String: Bool], _ model: AppModel) {
        let changed = ticks.filter { checked.contains($0.key) != $0.value }
        if !changed.isEmpty { set(model, changed.map { ShoppingTick(key: $0.key, checked: $0.value) }) }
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
