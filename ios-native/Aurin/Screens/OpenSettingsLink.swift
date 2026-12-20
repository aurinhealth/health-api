import SwiftUI
import UIKit

/// "Open Settings" under a message that Aurin may not use the location, the
/// alarm or the calendar: one tap to Aurin's page in iOS Settings (app review O15).
struct OpenSettingsLink: View {
    var body: some View {
        Button("Otevřít Nastavení") {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        }
        .font(Typo.small.weight(.semibold))
        .frame(minHeight: 44)
    }
}
