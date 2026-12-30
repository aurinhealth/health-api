import SwiftUI

/// The colours of Food → Week and its sheets, from the approved picture
/// (food-week in design/schvalene.md): greens over a light paper, a deep
/// forest at night.
enum WeekLook {
    static let ink = Color(light: 0x112F26, dark: 0xF4F8EF)
    static let muted = Color(light: 0x354E45, dark: 0xC2D8D0)
    static let green = Color(light: 0x176848, dark: 0x92E6BB)
    static let paper = Color(light: 0xFFFEFA, dark: 0x202F2B)
    static let ground = Color(light: 0xF4F6EF, dark: 0x111B19)
    static let sky = Color(light: 0xD5EEE3, dark: 0x144237)
    static let hairline = Color(light: 0xDBE5DC, dark: 0x344842)

    // Training on the mountains
    static let ride = Color(light: 0x5333A4, dark: 0xD2C2FF)
    static let rideFill = Color(light: 0xDDD2F8, dark: 0x5A4D86)
    static let rideEaten = Color(light: 0x6736CF, dark: 0xB08AFF)
    static let eaten = Color(light: 0x338261, dark: 0x72C396)
    static let strip = Color(light: 0xE6F5EE, dark: 0x193C35)

    // Macros and water
    static let carbs = Color(hex: 0xDF8B38)
    static let protein = Color(light: 0x217DA9, dark: 0x4FA6D0)
    static let fat = Color(hex: 0x89A33B)
    static let track = Color(light: 0xD9E3DD, dark: 0x3A4B46)
    static let waterInk = Color(light: 0x153B51, dark: 0xE5F7FF)
    static let water = Color(light: 0x1874A1, dark: 0x4FB3DD)
    /// The tick in a full drop, and a day that stands out on the water card.
    static let onWater = Color(light: 0xFFFFFF, dark: 0x0A2230)
    static let waterDay = Color(light: 0xFFFFFF, dark: 0xFFFFFF, alpha: 0.3, darkAlpha: 0.16)
    static let waterCard = [Color(light: 0xDDF2F2, dark: 0x183346), Color(light: 0xA8DAE9, dark: 0x154C5F)]
    static let waterPanel = Color(light: 0xDCEEF5, dark: 0x18364A)

    // Favorite drinks
    static let aqua = Color(light: 0x0F6985, dark: 0x87D9F6)
    static let aquaTint = Color(light: 0xD8F0F8, dark: 0x183E4C)
    static let aquaInk = Color(light: 0x174458, dark: 0xD7F4FF)
    static let scale = Color(light: 0xE6EEED, dark: 0x334645)
    static let scaleTick = Color(light: 0x123B4F, dark: 0xC2E6EF, alpha: 0.33, darkAlpha: 0.56)
}

/// The head of a Week sheet: the title in the middle, ✕ on the right.
struct WeekSheetHead: View {
    let title: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        HStack(spacing: 0) {
            Color.clear.frame(width: 44, height: 1)
            Text(verbatim: title).font(Typo.heading(24)).foregroundStyle(WeekLook.ink)
                .lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .accessibilityAddTraits(.isHeader)
            Button { dismiss() } label: {
                Image(systemName: "xmark").scaledFont(16, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.ink)
                    .frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Zavřít")
            .accessibilityIdentifier("sheet.close")
        }
    }
}
