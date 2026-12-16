import SwiftUI
import UIKit

/// Recipe → Režim vaření (food version, Petr 2026-11-29): the ingredients to
/// cook, then one step at a time in large type; the screen stays on.
struct CookModeView: View {
    @Environment(\.dismiss) private var dismiss
    let recipe: LibraryRecipeDetail
    let ingredients: [String]
    var amounts: RecipeAmounts? = nil
    @State private var page = 0

    /// (phase title, step) for every step of every phase.
    private var steps: [(String?, String)] {
        (recipe.phases ?? []).flatMap { phase in (phase.steps ?? []).map { (phase.title, amounts?.step($0) ?? $0) } }
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        if page == 0 {
                            if amounts?.needsNote == true { Text("Množství v původním postupu se může lišit. Řiď se přepočítaným seznamem surovin.").font(Typo.small).foregroundStyle(Palette.rust) }
                            if let note = recipe.storage_note, !note.isEmpty {
                                Label(note, systemImage: "snowflake").font(Typo.body).foregroundStyle(Palette.ink)
                            }
                            Text("Suroviny").font(Typo.caption).foregroundStyle(Palette.muted)
                            ForEach(Array(ingredients.enumerated()), id: \.offset) { _, line in
                                Text(RecipeDetailView.keepUnits(line)).scaledFont(22).foregroundStyle(Palette.ink)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        } else if steps.indices.contains(page - 1) {
                            let (phase, step) = steps[page - 1]
                            Text(L10n.f("Krok %lld z %lld", page, steps.count) + (phase.map { ", " + $0 } ?? ""))
                                .font(Typo.caption).foregroundStyle(Palette.muted)
                            Text(RecipeDetailView.keepUnits(step)).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, PageGrid.margin).padding(.top, 12)
                }
                HStack(spacing: 10) {
                    Button { page -= 1 } label: {
                        Text("Zpět").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            .frame(maxWidth: .infinity).frame(height: 56).background(Palette.track, in: Capsule())
                    }
                    .buttonStyle(.plain).disabled(page == 0).opacity(page == 0 ? 0.4 : 1)
                    Button { if page < steps.count { page += 1 } else { dismiss() } } label: {
                        Text(page < steps.count ? "Další" : "Hotovo").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(height: 56).background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, PageGrid.margin).padding(.vertical, 16)
            }
            .background(Palette.background.ignoresSafeArea())
            .navigationTitle(recipe.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("Zavřít")) { dismiss() } } }
        }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}
