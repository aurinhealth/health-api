import SwiftUI

/// The consent each person gives before two accounts share a meal plan: the
/// meals are picked by what both don't eat, so either may work it out
/// (HOUSEHOLD_CONSENT_VERSION in src/household.js has the date of this text).
private struct HouseholdConsent: ViewModifier {
    let confirm: String
    @Binding var isPresented: Bool
    let agree: () -> Void

    func body(content: Content) -> some View {
        content.alert(L10n.tr("Jídla pro vás oba"), isPresented: $isPresented) {
            Button(L10n.tr(confirm), action: agree)
            Button(L10n.tr("Zrušit"), role: .cancel) {}
        } message: {
            Text(verbatim: L10n.tr("Společná jídla se vyberou podle toho, co nejíte, včetně alergií. Druhý si z nich může domyslet, co nejíš, i když svůj seznam nesdílíš. Souhlas odvoláš odpojením."))
        }
    }
}

extension View {
    func householdConsent(_ confirm: String, isPresented: Binding<Bool>, agree: @escaping () -> Void) -> some View {
        modifier(HouseholdConsent(confirm: confirm, isPresented: isPresented, agree: agree))
    }
}
