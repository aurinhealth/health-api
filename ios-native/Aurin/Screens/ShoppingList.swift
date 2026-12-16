import SwiftUI

/// Jídlo → Týden → Nákupní seznam (food version, zadani-receptu.md): what the
/// coming cooking needs, summed by the server (src/shopping.js) and grouped
/// by shop section, the pantry apart. Ticks stay on this phone; Share sends
/// the list as text (to Messages, Notes or Reminders).
struct ShoppingListView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let items: [ShoppingItem]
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
                            card(section.items.map { ($0.k, $0.name, Fmt.int($0.grams) + "\u{00A0}g" + ($0.packs.map { ", " + $0 } ?? "")) })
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
        }
    }

    private func card(_ rows: [(String, String, String?)]) -> some View {
        let ticked = ShoppingTicks.read(ticks)
        return VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.0) { index, row in
                let done = ticked.contains(row.0)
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
        let lines = list.sections.flatMap { s in s.items.filter { !ticked.contains($0.k) }.map { "- " + $0.name + " " + Fmt.int($0.grams) + " g" + ($0.packs.map { " (" + $0 + ")" } ?? "") } }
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
    struct Item: Decodable { let k: String; let name: String; let grams: Double; var packs: String? = nil }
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
