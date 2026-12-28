import SwiftUI

/// The approved look of the coach's chat and settings (aurin-domov
/// design/schvalene.md, coach-chat and coach-settings): mint light at the top
/// that fades into warm paper, glass chrome, the athlete's green bubble.
enum CoachLook {
    static let back = Color(light: 0xF3EFE8, dark: 0x1B1D20)
    static let top = Color(light: 0xCFE7DA, dark: 0x28503F)
    static let middle = Color(light: 0xE6EEE6, dark: 0x20302B)
    static let ink = Color(light: 0x1B1A17, dark: 0xECEAE6)
    static let muted = Color(light: 0x5F5B54, dark: 0xB4B9B6)
    static let line = Color(light: 0x1B1A17, dark: 0xECEAE6, alpha: 0.1, darkAlpha: 0.13)
    static let glass = Color(light: 0xFFFFFF, dark: 0x343A3C, alpha: 0.74, darkAlpha: 0.74)
    static let glassEdge = Color(light: 0xFFFFFF, dark: 0xFFFFFF, alpha: 1, darkAlpha: 0.14)
    static let card = Color(light: 0xFFFEFB, dark: 0x282C30)
    static let button = Color(light: 0x15140F, dark: 0xF4F2EE)
    static let onButton = Color(light: 0xF3EFE8, dark: 0x0A0B0C)
    static let green = Color(light: 0x1F6F53, dark: 0x8FE6C4)
    static let bubble = Color(light: 0x26735A, dark: 0x276B55)
    static let soft = Color(light: 0x1B1A17, dark: 0xFFFFFF, alpha: 0.06, darkAlpha: 0.08)
    static let shade = Color(light: 0x283C32, dark: 0x000000, alpha: 0.1, darkAlpha: 0.3)
    static let switchOn = Color(light: 0x1F6F53, dark: 0x3A9A7A)
    static let red = Color(light: 0xA8321F, dark: 0xFF9A86)

    // Training's workout card.
    static let sport = Color(light: 0x1F6B52, dark: 0x8FE6C4)
    static let wash = Color(light: 0xC6D8CF, dark: 0x3F5651)
    static let paper = Color(light: 0xFBFAF7, dark: 0x26292D)
    static let cardMuted = Color(light: 0x53514D, dark: 0xB4B9B6)
    static let cardEdge = Color(light: 0x1F6B52, dark: 0x8FE6C4, alpha: 0.12, darkAlpha: 0.12)
    static let info = Color(light: 0x89470F, dark: 0xFFC581)
    static let main = LinearGradient(colors: [Color(light: 0x064837, dark: 0x064837), Color(light: 0x008367, dark: 0x008367)],
                                     startPoint: .leading, endPoint: .trailing)
}

/// The chat's background: the mint light from above over the paper.
struct CoachBackground: View {
    var body: some View {
        GeometryReader { geo in
            let reach = geo.size.width * 1.2
            ZStack {
                LinearGradient(stops: [.init(color: CoachLook.middle, location: 0), .init(color: CoachLook.back, location: 0.52)],
                               startPoint: .top, endPoint: .bottom)
                RadialGradient(colors: [CoachLook.top, CoachLook.top.opacity(0)], center: .center, startRadius: 0, endRadius: reach)
                    .frame(width: reach * 2, height: reach * 2)
                    .scaleEffect(x: 1, y: geo.size.height * 0.46 / max(reach, 1))
                    .position(x: geo.size.width / 2, y: 0)
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

extension View {
    /// The chat's glass: its buttons, the topics, the field and the chat's name.
    func coachGlass<S: InsettableShape>(in shape: S) -> some View {
        background {
            shape.fill(CoachLook.glass)
                .background(.ultraThinMaterial, in: shape)
                .shadow(color: CoachLook.shade, radius: 11, y: 6)
        }
        .overlay(shape.strokeBorder(CoachLook.glassEdge, lineWidth: 1).allowsHitTesting(false))
    }
}

/// A round glass button of the chat's header.
struct CoachRoundButton<Label: View>: View {
    var on = false
    let name: String
    let action: () -> Void
    @ViewBuilder var label: Label

    var body: some View {
        Button(action: action) {
            label
                .foregroundStyle(on ? CoachLook.onButton : CoachLook.ink)
                .frame(width: 46, height: 46)
                .background { if on { Circle().fill(CoachLook.button) } }
                .coachGlass(in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Two lines, the second shorter: the chats.
struct CoachMenuGlyph: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Capsule().frame(width: 17, height: 2)
            Capsule().frame(width: 11, height: 2)
        }
        .accessibilityHidden(true)
    }
}

/// The green main button on a workout card: Confirm, Start workout.
struct CoachMainButton: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typo.body.weight(.semibold)).foregroundStyle(.white)
            .frame(maxWidth: .infinity).frame(minHeight: 44)
            .background(CoachLook.main, in: Capsule())
            .opacity(enabled ? (configuration.isPressed ? 0.85 : 1) : 0.4)
            .contentShape(Capsule())
    }
}
