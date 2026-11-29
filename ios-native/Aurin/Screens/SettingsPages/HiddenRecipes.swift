import SwiftUI

/// Nastavení → Strava → Skryté recepty (NAVRH.md: "Don't suggest again" can
/// be undone here): the recipes marked so, each with "Znovu nabízet".
struct HiddenRecipesView: View {
    @Environment(AppModel.self) private var model
    @State private var rows: [(id: String, title: String)] = []
    @State private var loaded = false

    var body: some View {
        SettingsPage(title: "Skryté recepty") {
            if loaded && rows.isEmpty {
                Text("Žádný skrytý recept. V receptu ho skryješ tlačítkem Nenabízet tento recept.")
                    .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4)
            } else if !loaded {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 20)
            } else {
                SettingsGroup {
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                        if index > 0 { SettingsDivider() }
                        HStack(spacing: 12) {
                            Text(verbatim: row.title).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 8)
                            Button { Task { await restore(row.id) } } label: {
                                Text("Znovu nabízet").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                                    .padding(.horizontal, 14).frame(height: 36).background(Palette.track, in: Capsule())
                                    .tapTarget(width: 44, height: 44)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 16).frame(minHeight: 56)
                    }
                }
            }
        }
        .task {
            guard !loaded else { return }
            let ids = (try? await model.api.recipeMarks())?.hidden ?? []
            var found: [(id: String, title: String)] = []
            for id in ids.prefix(40) {
                if let d = try? await model.api.libraryRecipe(id: id) { found.append((d.id, d.title)) }
            }
            rows = found
            loaded = true
        }
    }

    private func restore(_ id: String) async {
        guard (try? await model.api.markRecipe(id: id, mark: nil)) != nil else { return }
        rows.removeAll { $0.id == id }
        await model.refreshFood()
    }
}
