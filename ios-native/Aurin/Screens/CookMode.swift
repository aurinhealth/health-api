import SwiftUI
import UIKit

/// Recipe → Režim vaření (food version, Petr 2026-11-29): the ingredients to
/// cook, then one step at a time in large type; the screen stays on.
struct CookModeView: View {
    @Environment(\.dismiss) private var dismiss
    let recipe: LibraryRecipeDetail
    let ingredients: [String]
    var amounts: RecipeAmounts? = nil
    var shared: FoodHome.SharedMeal? = nil
    @Environment(AppModel.self) private var model
    @State private var page = 0
    @State private var home: FoodHome?
    @State private var saving = false
    @State private var failed = false
    @State private var confirm = false

    private var used: [FoodHome.Change] {
        (amounts?.stockUse ?? []).filter { (home?.available($0.k) ?? 0) > 0 || home?.needs.isEmpty == false }
    }

    private func finish() {
        guard let home, !saving else { return }
        saving = true
        Task {
            defer { saving = false }
            do {
                if let shared {
                    _ = try await model.api.sharedMeal(home, action: "cookTogether", date: shared.date, meal: shared.meal, recipe: shared.recipe, token: shared.token, target: nil)
                } else {
                    _ = try await model.api.updateHome(home, "cook", used)
                }
                dismiss()
            } catch {
                self.home = nil
                failed = true
            }
        }
    }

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
                            if let shared { SharedPortions(shared: shared) }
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
                    Button { if page < steps.count { page += 1 } else if shared?.cooked == true || (shared == nil && used.isEmpty) || home == nil { dismiss() } else { confirm = true } } label: {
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
        .disabled(saving)
        .task {
            if amounts?.cooking == true {
                do { home = try await model.api.foodHome() }
                catch { failed = true }
            }
        }
        .confirmationDialog(homeText("Odečíst použité suroviny za všechny porce?", "Deduct ingredients for all servings?"), isPresented: $confirm, titleVisibility: .visible) {
            Button(homeText("Odečíst", "Deduct")) { finish() }
            Button(homeText("Dokončit bez odečtu", "Finish without deducting")) { dismiss() }
        }
        .alert(homeText("Zkontroluj zásoby v domácnosti. Odečet nelze ověřit.", "Check household stock. Couldn’t verify the deduction."), isPresented: $failed) {
            Button("OK") {}
        }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}
