import SwiftUI

/// Jídlo → Týden → Nákupní seznam (food version, zadani-receptu.md): what the
/// coming cooking needs, summed by the server (src/shopping.js) and grouped
/// by shop section, the pantry apart. Ticks stay on this phone; Share sends
/// the list as text (to Messages, Notes or Reminders).
struct ShoppingListView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let items: [ShoppingItem]
    @State private var home: FoodHome?
    @State private var editor: StockEdit?
    @State private var notice = ""
    @State private var saving = false
    @State private var publish = false
    @State private var list: ShoppingList?
    @State private var failed = false
    @AppStorage(ShoppingTicks.key) private var ticks = ""
    @AppStorage(ShoppingTicks.forKey) private var ticksFor = ""

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 0) {
                    NutrientsTopBar(title: "Nákupní seznam", back: { dismiss() })
                    if items.isEmpty {
                        Text("Na příští vaření zatím nic.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 24)
                    } else if let list {
                        if home != nil {
                            Button(homeText("Uložit nákup pro domácnost", "Save household shopping list")) { publish = true }
                                .padding(.top, 16)
                            Text(homeText("Taškou potvrdíš skutečné množství. Zaškrtnutí slouží jen pro přehled.", "Tap the bag to confirm the amount purchased. Checkmarks only track your progress.")).font(Typo.small)
                        }
                        if !notice.isEmpty { Text(notice).font(Typo.small) }
                        if let text = shareText(list) {
                            ShareLink(item: text) {
                                Label("Sdílet seznam", systemImage: "square.and.arrow.up").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                    .frame(maxWidth: .infinity).frame(height: 48)
                                    .background(Palette.track, in: Capsule())
                            }
                            .padding(.top, 18)
                        }
                        ForEach(list.sections, id: \.key) { section in
                            SectionLabel(text: section.title).padding(.top, 24).padding(.horizontal, 4)
                            card(section.items.map { ($0.k, $0.name, amountText($0)) })
                        }
                        if !list.pantry.isEmpty {
                            SectionLabel(text: "Ze spíže").padding(.top, 24).padding(.horizontal, 4)
                            card(list.pantry.map { ($0.k, $0.name, nil) })
                        }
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
        .floatingBack(title: "Nákupní seznam", pinTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task {
            guard !items.isEmpty else { return }
            // A new shopping (other dishes) starts with nothing ticked; last week's ticks stayed before (Petr 2026-11-29).
            let shopping = ShoppingTicks.shopping(items)
            if ticksFor != shopping { ticks = ""; ticksFor = shopping }
            do { list = try await model.api.shoppingList(items) } catch { failed = true }
            await reloadStock()
        }
        .disabled(saving)
        .sheet(item: $editor) { item in StockEditor(item: item) { update("buy", [$0]) } }
        .confirmationDialog(homeText("Aktualizovat tvou část nákupu? Společná jídla už jsou započítaná.", "Update your part of the list? Shared meals are already included."), isPresented: $publish, titleVisibility: .visible) {
            Button(homeText("Uložit", "Save")) {
                let rows = list?.sections.flatMap { $0.items } ?? []
                update("list", rows.map { FoodHome.Change(k: $0.k, grams: $0.required ?? $0.grams) })
            }
        }
    }

    private func reloadStock() async {
        do { home = try await model.api.foodHome() }
        catch { home = nil; notice = homeText("Zásoby nejsou dostupné. Seznam ukazuje celý plán.", "Stock unavailable. Showing full plan.") }
    }

    private func update(_ action: String, _ changes: [FoodHome.Change]) {
        guard let home, !saving else { return }
        saving = true
        Task {
            defer { saving = false }
            do {
                self.home = try await model.api.updateHome(home, action, changes)
                notice = homeText("Uloženo v domácnosti.", "Saved to household.")
                if let key = changes.first?.k, action == "buy", ShoppingTicks.read(ticks).contains(key) {
                    ticks = ShoppingTicks.toggle(ticks, key)
                }
            } catch { await reloadStock(); notice = homeText("Zkontroluj změny v domácnosti.", "Check the latest household changes.") }
        }
    }

    private func missing(_ item: ShoppingList.Item) -> Double {
        max(0, ceil((item.required ?? item.grams) - (home?.available(item.k) ?? 0)))
    }

    private func amountText(_ item: ShoppingList.Item) -> String {
        let need = missing(item)
        if need == 0 { return homeText("Doma", "In stock") }
        if let size = home?.usual(item.k), size > 0, need <= Double(24 * size) {
            let count = Int(ceil(need / Double(size)))
            return Fmt.int(need) + " g · " + String(count) + " × " + String(size) + " g"
        }
        let packs = (home?.available(item.k) ?? 0) == 0 ? item.packs : nil
        return Fmt.int(need) + " g" + (packs.map { ", " + $0 } ?? "")
    }

    @ViewBuilder private func purchase(_ key: String) -> some View {
        if home != nil, let item = list?.sections.flatMap({ $0.items }).first(where: { $0.k == key }), missing(item) > 0 {
            Button { editor = StockEdit(k: key, name: item.name, grams: missing(item), usual: home?.usual(key)) } label: {
                Image(systemName: "bag.badge.plus").frame(width: 44, height: 48)
            }.accessibilityLabel(homeText("Nakoupeno ", "Purchased ") + item.name)
        }
    }

    private func card(_ rows: [(String, String, String?)]) -> some View {
        let ticked = ShoppingTicks.read(ticks)
        return VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.0) { index, row in
                let done = ticked.contains(row.0)
                HStack {
                Button { ticks = ShoppingTicks.toggle(ticks, row.0) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: done ? "checkmark.circle.fill" : "circle").scaledFont(20)
                            .foregroundStyle(done ? Palette.green : Palette.muted)
                        Text(verbatim: row.1).font(Typo.body).foregroundStyle(done ? Palette.muted : Palette.ink)
                            .strikethrough(done).multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        if let amount = row.2 { Text(verbatim: amount).font(Typo.body).foregroundStyle(Palette.muted).monospacedDigit() }
                    }
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                purchase(row.0)
                }
                if index < rows.count - 1 { Rectangle().fill(Palette.hairline).frame(height: 1) }
            }
        }
        .padding(.horizontal, 16)
        .cardSurface(cornerRadius: 22)
        .padding(.top, 8)
    }

    /// The list as text, what is not ticked yet.
    private func shareText(_ list: ShoppingList) -> String? {
        let ticked = ShoppingTicks.read(ticks)
        let lines = list.sections.flatMap { $0.items }.filter { !ticked.contains($0.k) && missing($0) > 0 }.map { "- " + $0.name + " " + amountText($0) }
        return lines.isEmpty ? nil : lines.joined(separator: "\n")
    }
}

/// One dish to shop for: its servings, and the carb side's (weighed per day).
struct ShoppingItem: Equatable {
    let id: String
    var servings: Double
    var carb: Double
    var protein: Double = 0
}

struct ShoppingList: Decodable {
    struct Section: Decodable { let key: String; let title: String; let items: [Item] }
    /// packs: how many tins cover it ("2 plechovky po 400 g", src/shopping.js tins).
    struct Item: Decodable { let k: String; let name: String; let grams: Double; var packs: String? = nil; var required: Double? = nil }
    struct Staple: Decodable { let k: String; let name: String }
    let sections: [Section]
    let pantry: [Staple]
}

/// The ticked ingredients, as a JSON list of keys.
enum ShoppingTicks {
    static let key = "shoppingTicks", forKey = "shoppingTicksFor"
    /// Which shopping the ticks belong to: the dishes on the list.
    static func shopping(_ items: [ShoppingItem]) -> String { items.map { [$0.id, String($0.servings), String($0.carb), String($0.protein)].joined(separator: ":") }.sorted().joined(separator: ",") }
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
        let text = items.map { item in
            let values = [item.servings, item.carb, item.protein > 0 ? item.protein : item.servings]
            let amounts = values.map { String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), $0) }
            return item.id + ":" + amounts.joined(separator: ":")
        }.joined(separator: ",")
        var parts = URLComponents()
        parts.queryItems = [URLQueryItem(name: "items", value: text)]
        return try await get("/app/api/recipes/shopping" + (parts.url?.absoluteString ?? ""))
    }
}

func homeText(_ cs: String, _ en: String) -> String { L10n.isEnglish ? en : cs }

struct FoodHome: Decodable {
    struct Lot: Decodable, Identifiable {
        let id, k, name, bought: String
        let date: String?
        let grams: Double
        let opened, expired: Bool
        let review: Bool?
    }
    struct Need: Decodable { let k, name: String; let grams: Double }
    struct Change: Encodable {
        let k: String
        let grams: Double
        var id: String? = nil
        var pack: Int? = nil
        var market: String? = nil
    }
    static var market: String {
        if FoodRegion.market == "intl" { return "intl" }
        return Locale.current.region?.identifier == "SK" ? "sk" : "cz"
    }
    let preferred: [String: Int]?
    func usual(_ key: String) -> Int? { preferred?[Self.market + ":" + key] }
    struct Manual: Codable, Identifiable {
        var id = UUID().uuidString
        var name = ""
        var size = 1.0
    }
    struct Planning: Decodable {
        let manual: [Manual]
        let slots, removed: [String]
        let owner: Bool
    }
    let planning: Planning?
    struct SharedMeal: Decodable, Hashable {
        let cook: String?
        struct Part: Decodable, Hashable {
            let name, localID: String?
            let number: Int
            let mine: Bool
            let whole, carb, protein: Double
        }
        let date, meal, recipe, title, token: String
        let joined, cooked: Bool
        let parts: [Part]
    }
    let meals: [SharedMeal]?
    let hasList: Bool?
    let stock: [Lot]
    let needs: [Need]
    let guest: Bool
    let people: Int
    let revision: String
    let code: String?

    func available(_ key: String) -> Double {
        stock.filter { !$0.expired && $0.review != true && $0.k == key }.reduce(0) { $0 + $1.grams }
    }
}

extension APIClient {
    func packageSizes(_ key: String, market: String) async throws -> [Int] {
        struct Sizes: Decodable { let sizes: [Int] }
        var parts = URLComponents()
        parts.queryItems = [URLQueryItem(name: "key", value: key), URLQueryItem(name: "market", value: market)]
        let result: Sizes = try await get("/app/api/recipes/packs" + (parts.url?.absoluteString ?? ""))
        return result.sizes
    }
    func sharedMeal(_ home: FoodHome, action: String, date: String, meal: String, recipe: String,
                    token: String?, target: FoodSnapshot.Suggestion?, destination: String? = nil, selected: [String]? = nil) async throws -> FoodHome {
        struct Budget: Encodable {
            let kcal: Double
            let protein, carbs, fat: Double?
        }
        struct Request: Encodable {
            let revision, action, date, meal, recipe: String
            let token: String?
            let want: Budget?
            let destination: String?
            let selected: [String]?
        }
        let want = target.map { Budget(kcal: $0.kcal, protein: $0.protein, carbs: $0.carbs, fat: $0.fat) }
        let body = Request(revision: home.revision, action: action, date: date, meal: meal, recipe: recipe, token: token, want: want, destination: destination, selected: selected)
        return try await send("/app/api/recipes/home", method: "PUT", body: body)
    }

    func foodHome() async throws -> FoodHome { try await get("/app/api/recipes/home") }
    func updateHome(_ home: FoodHome, _ action: String, _ changes: [FoodHome.Change] = [], code: String? = nil) async throws -> FoodHome {
        struct Edit: Encodable {
            let action, revision: String
            let changes: [FoodHome.Change]
            let code: String?
        }
        let edit = Edit(action: action, revision: home.revision, changes: changes, code: code)
        return try await send("/app/api/recipes/home", method: "PUT", body: edit)
    }
}

private struct StockEdit: Identifiable {
    let k, name: String
    let grams: Double
    var lot: FoodHome.Lot? = nil
    var usual: Int? = nil
    var id: String { lot?.id ?? k }
}

private struct StockEditor: View {
    @Environment(\.dismiss) private var dismiss
    let item: StockEdit
    let save: (FoodHome.Change) -> Void
    @State private var grams = ""
    @Environment(AppModel.self) private var model
    @State private var catalogue: [Int] = []
    @State private var pack: Int?
    @State private var edited = false
    private var sizes: [Int] {
        let options = [item.usual].compactMap { $0 } + catalogue.filter { $0 != item.usual }
        return options.filter { $0 > 0 && item.grams <= Double(24 * $0) }
    }
    private func choose(_ size: Int) {
        pack = size
        grams = String(Int(ceil(item.grams / Double(size))) * size)
    }
    private var amount: Int { Int(grams) ?? -1 }

    var body: some View {
        NavigationStack {
            Form {
                Section(item.name) {
                    if item.lot == nil {
                        Text(homeText("Chybí ", "Needed ") + Fmt.int(item.grams) + " g")
                        ForEach(sizes, id: \.self) { size in
                            let count = Int(ceil(item.grams / Double(size)))
                            Button { choose(size) } label: {
                                HStack {
                                    Text("\(count) × \(size) g")
                                    if size == item.usual { Text(homeText("Obvykle", "Usual")).font(.caption) }
                                    Spacer()
                                    if size == pack { Image(systemName: "checkmark") }
                                }
                            }
                        }
                    }
                    TextField(homeText("Celkem v gramech", "Total grams"), text: Binding(get: { grams }, set: { grams = $0; pack = nil; edited = true })).keyboardType(.numberPad)
                    if item.lot == nil && pack == nil && (1...25000).contains(amount) {
                        Button(homeText("Zapamatovat jako jedno balení", "Remember as one pack")) { pack = amount }
                    }
                    if let pack, !sizes.contains(pack) {
                        Text(homeText("Jedno balení · ", "One pack · ") + String(pack) + " g")
                    }
                    if item.lot == nil && Double(amount) > item.grams {
                        Text(homeText("Po vaření zbude asi ", "Estimated leftover ") + Fmt.int(Double(amount) - item.grams) + " g")
                    }
                }
                Button(homeText("Uložit", "Save")) {
                    save(.init(k: item.k, grams: Double(amount), id: item.lot?.id, pack: pack, market: pack == nil ? nil : FoodHome.market))
                    dismiss()
                }.disabled(amount < (item.lot == nil ? 1 : 0) || amount > 1000000)
                if let lot = item.lot {
                    Button(homeText("Už nemám", "Remove from stock"), role: .destructive) {
                        save(.init(k: lot.k, grams: 0, id: lot.id))
                        dismiss()
                    }
                }
            }
            .navigationTitle(item.lot == nil ? homeText("Nakoupeno", "Purchased") : homeText("Doma", "At home"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(homeText("Zrušit", "Cancel")) { dismiss() } }
        }
        .task {
            grams = String(Int(ceil(item.grams)))
            guard item.lot == nil else { return }
            if let preferred = sizes.first { choose(preferred) }
            catalogue = (try? await model.api.packageSizes(item.k, market: FoodHome.market)) ?? []
            if !edited, pack == nil, let suggested = sizes.first { choose(suggested) }
        }
    }
}

struct FoodHomeView: View {
    @Environment(AppModel.self) private var model
    @State private var home: FoodHome?
    @State private var code = ""
    @State private var busy = false
    @State private var failed = false
    @State private var editor: StockEdit?
    @State private var confirm = false
    var body: some View {
        List {
            if failed { Text(homeText("Změnu se nepodařilo ověřit. Obnov seznam a zkontroluj množství.", "Couldn’t verify the change. Refresh and check quantities.")) }
            if let home {
                Section(homeText("Společný nákup", "Household shopping")) {
                    if home.needs.isEmpty { Text(homeText("Nic k nákupu", "Nothing to buy")) }
                    ForEach(home.needs, id: \.k) { need in
                        Button(need.name + " · " + Fmt.int(need.grams) + " g") {
                            editor = StockEdit(k: need.k, name: need.name, grams: need.grams, usual: home.usual(need.k))
                        }
                    }
                }
                Section(homeText("Zásoby", "Stock")) {
                    if home.stock.isEmpty { Text(homeText("Potvrď nákup u položky v seznamu.", "Confirm a purchase from the shopping list.")) }
                    ForEach(home.stock) { lot in
                        VStack(alignment: .leading) {
                        Button { editor = StockEdit(k: lot.k, name: lot.name, grams: lot.grams, lot: lot) } label: {
                            VStack(alignment: .leading) {
                                Text(lot.name + " · " + Fmt.int(lot.grams) + " g")
                                if lot.review == true {
                                    Text(homeText("Ještě máš doma? Do nákupu se teď nezapočítává.", "Still have this? Excluded from stock for shopping.")).font(.caption)
                                }
                                Text((lot.opened ? homeText("Zbytek · ", "Leftover · ") : "") + (lot.date.map { homeText("Spotřebovat do ", "Use by ") + $0 } ?? (homeText("Nákup ", "Bought ") + lot.bought)))
                                    .font(.caption).foregroundStyle(lot.expired ? Color.red : Color.secondary)
                            }
                        }
                        if lot.opened || lot.review == true {
                            HStack {
                                if !lot.expired {
                                    Button(homeText("Mám doma", "Still have it")) {
                                        update("edit", [.init(k: lot.k, grams: lot.grams, id: lot.id)])
                                    }
                                }
                                Button(homeText("Už nemám", "Used up")) { update("edit", [.init(k: lot.k, grams: 0, id: lot.id)]) }
                                Button(homeText("Upravit", "Edit")) { editor = StockEdit(k: lot.k, name: lot.name, grams: lot.grams, lot: lot) }
                            }.font(.caption)
                        }
                        }.buttonStyle(.borderless)
                    }
                }
                Section(homeText("Domácnost", "Household")) {
                    if let planning = home.planning {
                        NavigationLink { HouseholdSettings(revision: home.revision, plan: planning, accounts: home.people) } label: {
                            Text(homeText("Společné plánování", "Plan together"))
                        }
                    }
                    Text(homeText("V Týdnu si vyber, co chcete jíst společně. Ostatní uvidí recept, poměr porcí, zásoby a nákup. Tvůj deník a cíle zůstanou soukromé.", "Choose shared meals in Week. Others see recipes, portion splits, stock and shopping. Your diary and targets stay private."))
                    Text(homeText("Počet účtů ", "Accounts ") + String(home.people))
                    if !home.guest {
                        if let token = home.code {
                            ShareLink(item: token) { Text(homeText("Sdílet jednorázový kód (15 minut)", "Share single-use code (15 minutes)")) }
                        }
                        if home.people < 8 { Button(homeText("Vytvořit pozvánku", "Create invitation")) { update("invite") } }
                        if home.people == 1 {
                            TextField(homeText("Kód pozvánky", "Invitation code"), text: $code).textInputAutocapitalization(.never).autocorrectionDisabled()
                            Button(homeText("Připojit se", "Join household")) { update("join") }.disabled(code.count != 32)
                        }
                    }
                    Button(home.guest ? homeText("Opustit domácnost", "Leave household") : homeText("Odpojit všechny a zrušit pozvánku", "Disconnect everyone and cancel invite"), role: .destructive) { confirm = true }
                }
            } else if !failed { ProgressView() }
        }
        .disabled(busy)
        .navigationTitle(homeText("Domácnost", "Household"))
        .task { await load() }
        .refreshable { await load() }
        .confirmationDialog(homeText("Ukončit sdílení?", "Stop sharing?"), isPresented: $confirm) {
            Button(homeText("Potvrdit", "Confirm"), role: .destructive) { update(home?.guest == true ? "leave" : "disconnect") }
        }
        .sheet(item: $editor) { item in StockEditor(item: item) { update(item.lot == nil ? "buy" : "edit", [$0]) } }
    }
    private func load() async {
        do { home = try await model.api.foodHome(); failed = false }
        catch { failed = true }
    }
    private func update(_ action: String, _ changes: [FoodHome.Change] = []) {
        guard let home, !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                self.home = try await model.api.updateHome(home, action, changes, code: action == "join" ? code : nil)
                code = ""
                failed = false
            } catch { await load(); failed = true }
        }
    }
}

struct HouseholdSettings: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let revision: String
    let plan: FoodHome.Planning
    let accounts: Int
    @State private var members: [FoodHome.Manual] = []
    @State private var slots = Set<String>()
    @State private var started = false
    @State private var saving = false
    @State private var failed = false
    private let kinds = ["breakfast", "snack_am", "lunch", "snack_pm", "dinner", "snack_late"]
    private var names: [String] {
        [homeText("Snídaně", "Breakfast"), homeText("Dopolední svačina", "Morning snack"), homeText("Oběd", "Lunch"),
         homeText("Odpolední svačina", "Afternoon snack"), homeText("Večeře", "Dinner"), homeText("Druhá večeře", "Late snack")]
    }
    private var weekdays: [String] {
        [homeText("Po","Mon"),homeText("Út","Tue"),homeText("St","Wed"),homeText("Čt","Thu"),
         homeText("Pá","Fri"),homeText("So","Sat"),homeText("Ne","Sun")]
    }
    var body: some View {
        Form {
            Section {
                NavigationLink { MealSlotsSettingsView() } label: { Text(homeText("Jídla dne a vaření", "Meals and cooking")) }
                Text(homeText("Vyber, kdy jíš s ostatními. Při otevření plánu se tvoje porce přidá automaticky. Ostatní uvidí recept a velikost porce.",
                              "Choose when you eat together. Opening the plan adds your portion automatically. Others see the recipe and portion size."))
            }
            if plan.owner {
                Section(homeText("Členové bez účtu", "People without an account")) {
                    ForEach($members) { $person in
                        TextField(homeText("Jméno", "Name"), text: $person.name)
                        Stepper(homeText("Velikost porce ", "Serving size ") + person.size.formatted() + "×", value: $person.size, in: 0.25...3, step: 0.25)
                    }.onDelete { members.remove(atOffsets: $0) }
                    if members.count + accounts < 8 {
                        Button(homeText("Přidat člena", "Add person")) { members.append(.init()) }
                    }
                    Text(homeText("1× je jedna porce podle receptu. Členové bez účtu se přidají k tvým společným jídlům.", "1× is a standard recipe serving. These people join your shared meals."))
                }
            }
            Section(homeText("Moje společná jídla", "My shared meals")) {
                ForEach(kinds.indices, id: \.self) { i in
                    DisclosureGroup(names[i] + " · " + String(slots.filter { $0.hasSuffix("/" + kinds[i]) }.count) + "/7") {
                        ForEach(weekdays.indices, id: \.self) { day in
                            let key = String(day) + "/" + kinds[i]
                            Toggle(weekdays[day], isOn: Binding(get: { slots.contains(key) }, set: { on in
                                if on { slots.insert(key) } else { slots.remove(key) }
                            }))
                        }
                    }
                }
            }
            if failed { Text(homeText("Změny se neuložily. Otevři nastavení znovu a zkontroluj jména.", "Couldn’t save. Reopen settings and check the names.")) }
            Button(homeText("Uložit plán", "Save plan")) { Task { await save() } }
                .disabled(saving || members.contains { $0.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || $0.name.count > 40 })
        }
        .navigationTitle(homeText("Společné plánování", "Plan together"))
        .onAppear {
            if !started { members = plan.manual; slots = Set(plan.slots); started = true }
        }
    }

    private func save() async {
        struct Request: Encodable {
            let action = "configure"
            let revision: String
            let manual: [FoodHome.Manual]
            let slots: [String]
        }
        saving = true
        defer { saving = false }
        do {
            let body = Request(revision: revision, manual: members, slots: slots.sorted())
            let _: FoodHome = try await model.api.send("/app/api/recipes/home", method: "PUT", body: body)
            dismiss()
        } catch { failed = true }
    }
}
