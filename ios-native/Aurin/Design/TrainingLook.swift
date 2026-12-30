import SwiftUI

/// The approved look of the training mode in 1.2 (aurin-domov
/// design/schvalene.md, training-set and training-summary): mint paper with a
/// silk wave, white cards, green buttons, SF Pro throughout.
enum TrainingLook {
    static let ink = Color(light: 0x0C2824, dark: 0xF3FFF9)
    static let muted = Color(light: 0x47635A, dark: 0xA9C5BC)
    /// The hint in an empty field: 4.7:1 on the dark rest and set fields.
    static let hint = Color(light: 0x47635A, dark: 0xB4CFC6)
    static let green = Color(light: 0x00694F, dark: 0x97EFD0)
    /// The big word beside the score.
    static let title = Color(light: 0x095C48, dark: 0x97EFD0)
    /// A ring or a bar and the empty part under it.
    static let fill = Color(light: 0x078A6B, dark: 0x5FE0B6)
    static let track = Color(light: 0x08563B, dark: 0xD1FFEF, alpha: 0.12, darkAlpha: 0.14)
    /// The paper at the bottom of the screen, behind the pinned buttons.
    static let paper = Color(light: 0xD8F5EC, dark: 0x071515)
    static let hairline = Color(light: 0x124834, dark: 0xD1FFEF, alpha: 0.1, darkAlpha: 0.13)
    static let card = Color(light: 0xFFFFFF, dark: 0x19302E, alpha: 0.86, darkAlpha: 0.98)
    static let cardEdge = Color(light: 0xFFFFFF, dark: 0xC6FFEB, alpha: 0.9, darkAlpha: 0.11)

    /// A quiet choice and the picked one.
    static let choice = Color(light: 0xE3F3EC, dark: 0x24483D)
    static let onChoice = Color(light: 0x114B3A, dark: 0xB0F3DB)
    static let picked = Color(light: 0x0B6B52, dark: 0xA4EFD5)
    static let onPicked = Color(light: 0xFFFFFF, dark: 0x10382D)

    // The labels of an exercise: better, a record, under the plan, as planned.
    static let better = (text: Color(light: 0x0A5743, dark: 0xB0F3DB), back: Color(light: 0xD5F1E5, dark: 0x1D5443))
    static let record = (text: Color(light: 0x5B3600, dark: 0xFFE2AB), back: Color(light: 0xFFE3A6, dark: 0x6A4716))
    static let less = (text: Color(light: 0x83341A, dark: 0xFFD3C1), back: Color(light: 0xF7DED2, dark: 0x63311F))
    static let same = (text: Color(light: 0x38544B, dark: 0xCFE3DB), back: Color(light: 0xE3EBE7, dark: 0x2D423B))

    // A record's own card.
    static let gold = LinearGradient(colors: [Color(light: 0xFFF3D3, dark: 0x5B4214), Color(light: 0xFFE3A6, dark: 0x46300B)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing)
    static let onGold = Color(light: 0x4B2C00, dark: 0xFFE9BD)
    static let onGoldMuted = Color(light: 0x73501A, dark: 0xE6C88D)

    // The set at hand: its amber row, its fields and its numbers.
    static let now = Color(light: 0xFFE9BF, dark: 0x4D3819)
    static let nowEdge = Color(light: 0xF0CF94, dark: 0x8A6A33)
    static let nowField = Color(light: 0xFFF9EE, dark: 0x6A4E22)
    static let onNow = Color(light: 0x8A4B00, dark: 0xFFD08A)
    /// The exercise under way in the exercise row, and a superset's pair.
    static let current = Color(light: 0xFFE5AE, dark: 0x6A4716)
    static let onCurrent = Color(light: 0x6B3B00, dark: 0xFFE2AB)
    static let currentRing = Color(light: 0xB96A00, dark: 0xFFC46B)
    static let superset = Color(light: 0x8C6AD4, dark: 0xB79BF0, alpha: 0.12, darkAlpha: 0.2)
    /// A superset's name and the line that ties its rings.
    static let pair = Color(light: 0x6544AD, dark: 0xC9B2FF)
    // The rest between two sets.
    static let rest = Color(light: 0xC9F2E0, dark: 0x1D4539)
    static let restEdge = Color(light: 0x8FDCBD, dark: 0x3C7A66)
    static let restField = Color(light: 0xFFFFFF, dark: 0x2B5B4C)
    static let tick = Color(light: 0x1F6B52, dark: 0x97EFD0)
    static let onTick = Color(light: 0xFFFFFF, dark: 0x10382D)
    static let tickEdge = Color(light: 0x647E76, dark: 0x9CC4BB)

    /// How loaded a muscle is, 0–1.
    static func heat(_ part: Double) -> Color {
        part >= 0.66 ? Color(light: 0xB4532F, dark: 0xD9714A) : part >= 0.33 ? Color(light: 0xD08A3C, dark: 0xD99A50) : Color(light: 0xE3BD84, dark: 0xE3BD84)
    }
}

/// The mint paper with the silk wave at the top right.
struct TrainingBackground: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let dark = scheme == .dark
        ZStack(alignment: .top) {
            LinearGradient(stops: dark
                ? [.init(color: Color(light: 0x101E21, dark: 0x101E21), location: 0), .init(color: Color(light: 0x071515, dark: 0x071515), location: 1)]
                : [.init(color: Color(light: 0xF7FCFC, dark: 0xF7FCFC), location: 0), .init(color: Color(light: 0xD2EEE9, dark: 0xD2EEE9), location: 0.47),
                   .init(color: Color(light: 0xEFF6FA, dark: 0xEFF6FA), location: 0.7), .init(color: Color(light: 0xCAF3E7, dark: 0xCAF3E7), location: 1)],
                           startPoint: .top, endPoint: .bottom)
            silk.opacity(dark ? 0.12 : 1)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }

    private var silk: some View {
        let veil = LinearGradient(stops: [.init(color: .white.opacity(0.85), location: 0), .init(color: .white.opacity(0), location: 0.7)],
                                  startPoint: .top, endPoint: .bottom)
        return ZStack {
            SilkShape(d: "M-50 270 C210 265 183 70 320 37 Q385 19 450 77 L437 230 Q208 117 -50 310")
                .fill(LinearGradient(stops: [.init(color: Color(light: 0xF8FFFF, dark: 0xF8FFFF), location: 0), .init(color: Color(light: 0xACF2DD, dark: 0xACF2DD), location: 0.34),
                                             .init(color: Color(light: 0x49D6AA, dark: 0x49D6AA), location: 0.6), .init(color: Color(light: 0x0BAF8A, dark: 0x0BAF8A), location: 0.74),
                                             .init(color: Color(light: 0xA1EDF8, dark: 0xA1EDF8), location: 1)],
                                     startPoint: UnitPoint(x: 0.2, y: 0.1), endPoint: UnitPoint(x: 0.8, y: 0.8)))
            SilkShape(d: "M-20 232 C239 72 237 259 440 48 L440 440 L-20 440 Z").fill(veil)
            SilkShape(d: "M-20 283 Q68 168 208 173 Q348 178 432 114 L432 382 L-20 382 Z").fill(veil)
        }
        .aspectRatio(396 / 425, contentMode: .fit)
        .clipped()
    }
}

extension View {
    /// The mint ground of a sheet over the training mode, without the wave.
    func trainingSheetBackground() -> some View {
        presentationBackground {
            LinearGradient(colors: [Color(light: 0xF7FCFC, dark: 0x15272A), Color(light: 0xDDF3EC, dark: 0x0B1A1A)], startPoint: .top, endPoint: .bottom)
        }
    }
}

/// A path drawn on the wave's 396 × 425 board.
private struct SilkShape: Shape {
    let d: String

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 396
        return SVGPath.parse(d).applying(CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: rect.minX, ty: rect.minY))
    }
}

extension View {
    /// A white card of the training mode; `tinted` is the mint one on top.
    func trainingCard(tinted: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
        return padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                // On the card alone: on the whole view every text and chip in it got a shadow too.
                shape.fill(TrainingLook.card)
                    .shadow(color: Color(light: 0x104838, dark: 0x000000, alpha: 0.05, darkAlpha: 0), radius: 8, y: 6)
                if tinted {
                    shape.fill(LinearGradient(colors: [Color(light: 0x95E8C8, dark: 0x19302E, alpha: 0, darkAlpha: 0), Color(light: 0x95E8C8, dark: 0x19302E, alpha: 0.85, darkAlpha: 0)],
                                              startPoint: .topLeading, endPoint: .bottomTrailing))
                }
            }
            .overlay(shape.strokeBorder(TrainingLook.cardEdge, lineWidth: 1).allowsHitTesting(false))
    }
}

/// The training mode's green main button.
struct TrainingMainButton: ButtonStyle {
    /// In a header: as wide as its word.
    var small = false
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(small ? .subheadline.weight(.semibold) : .headline)
            .foregroundStyle(Color(light: 0xFFFFFF, dark: 0x082E27))
            .frame(maxWidth: small ? nil : .infinity).frame(minHeight: small ? 44 : 54)
            .background(LinearGradient(colors: [Color(light: 0x075344, dark: 0xABF6DB), Color(light: 0x008467, dark: 0x74E2C6)],
                                       startPoint: .leading, endPoint: .trailing), in: Capsule())
            .opacity(enabled ? (configuration.isPressed ? 0.85 : 1) : 0.4)
            .contentShape(Capsule())
    }
}
