import SwiftUI

/// The words of the AI consent, the same in onboarding and on every card
/// that asks for it (redesign PRIV-1: the card shows the full onboarding
/// text, never a shorter one). AI_TEXT_VERSIONS in src/consent.js.
enum AIConsentText {
    /// Goes with every AI consent, so the server keeps which text was shown.
    /// A change of `body` is a new version here and in src/consent.js.
    static let version = "2026-12-23"
    static let title = "Tvůj AI kouč"
    static let body = "Kouč, jeho denní shrnutí na Dnes, Tréninku a Jídle, kolo nebo běh, které ti sám připraví na Dnes a v knihovně, jeho paměť po dni s chatem, rozpoznání jídla z fotky a hodnocení tréninku a týdne (po tréninku i samo) posílají potřebné údaje, včetně údajů o zdraví a fotek, které pošleš, společnosti OpenAI (USA). Ta je nepoužívá k trénování svých modelů. Cyklus a citlivé položky deníku jen po jejich zapnutí."
    static let note = "Jde to kdykoli vypnout v Nastavení."
}

/// The one AI consent card (redesign Z2): shown wherever the server answers
/// "ai_consent_required" (APIError.aiConsentRequired), in the coach chat and
/// on every coach entry while the AI is off, never as an error. "Allow AI"
/// gives the consent; `allowed` then carries on with what asked for it.
struct AIConsentCard: View {
    /// Gives the consent (APIClient.allowAI).
    let allow: () async throws -> Void
    /// "Not now" under Allow AI, as big as it, where the consent is asked in passing; nil shows none.
    var later: (() -> Void)? = nil
    /// After the consent: send the question again, open the coach.
    var allowed: () async -> Void = {}
    @State private var working = false
    @State private var failed: String?

    var body: some View {
        Card {
            Text(verbatim: L10n.tr(AIConsentText.title)).font(.headline).foregroundStyle(Palette.ink)
            Text(verbatim: L10n.tr(AIConsentText.body))
                .font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            Text(verbatim: L10n.tr(AIConsentText.note)).font(Typo.small).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Link(L10n.tr("Zásady ochrany soukromí"), destination: L10n.legalURL("privacy")).font(Typo.small)
                .frame(minHeight: 44)
            if let failed {
                Text(verbatim: failed).font(Typo.small).foregroundStyle(Palette.Status.bad)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Button {
                Task {
                    working = true
                    defer { working = false }
                    do {
                        try await allow()
                        failed = nil
                        await allowed()
                    } catch {
                        // A sentence of ours, not the system's raw text.
                        failed = L10n.tr("Souhlas se nepodařilo uložit. Zkus to prosím znovu.")
                    }
                }
            } label: {
                ZStack {
                    Text(verbatim: L10n.tr("Povolit AI")).opacity(working ? 0 : 1)
                    if working { ProgressView().tint(Palette.onButton) }
                }
                .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                .frame(maxWidth: .infinity, minHeight: 46).background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(working)
            if let later {
                Button(action: later) {
                    Text("Teď ne").font(Typo.body).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.18)) }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .disabled(working)
            }
        }
        // Swiped away while the consent is being saved, the screen would say AI stayed off.
        .interactiveDismissDisabled(working)
    }
}
