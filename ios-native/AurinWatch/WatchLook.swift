import SwiftUI

/// The watch's look by 1.2 (Now and New approved by Petr 2026-12-31): folded
/// silk behind the training mode as on the iPhone, amber tiles for the set at
/// hand, a green button that only starts or confirms, glass for the rest.
struct WatchSilk: View {
    let top: Color
    let bottom: Color
    let fold: Color
    @Environment(\.isLuminanceReduced) private var luminanceReduced
    private var dimmed: Bool { luminanceReduced || WatchDemo.dimmed }

    /// A set to do, and the workout's end.
    static let set = WatchSilk(top: Color(hex: 0x1C7A60), bottom: Color(hex: 0x08231D), fold: Color(hex: 0x8FF5D2))
    /// The rest and the rating.
    static let rest = WatchSilk(top: Color(hex: 0x0F3D32), bottom: Color(hex: 0x061A15), fold: Color(hex: 0x4FB795))
    /// The pause and lists: no folds.
    static let plain = WatchSilk(top: Color(hex: 0x163F34), bottom: Color(hex: 0x0A1D18), fold: .clear)
    /// The weight being set, dark behind the plates.
    static let gear = WatchSilk(top: Color(hex: 0x2B3E3A), bottom: Color(hex: 0x0D1113), fold: .clear)
    /// What shaped the readiness: near black green, the cards lighter on it.
    static let why = WatchSilk(top: Color(hex: 0x10251F), bottom: Color(hex: 0x0A1613), fold: .clear)
    /// Training: the warm brown of its evening on the iPhone.
    static let training = WatchSilk(top: Color(hex: 0x4A3018), bottom: Color(hex: 0x0D1211), fold: .clear)
    static let food = WatchSilk(top: Color(hex: 0x1F5A4B), bottom: Color(hex: 0x091614), fold: .clear)
    /// The alarm: the iPhone's sleep violet.
    static let night = WatchSilk(top: Color(hex: 0x2B2A52), bottom: Color(hex: 0x0B0E18), fold: .clear)
    /// The coach's answer.
    static let coach = WatchSilk(top: Color(hex: 0x214A3E), bottom: Color(hex: 0x070F0D), fold: .clear)
    static let water = WatchSilk(top: Color(hex: 0x1D4F63), bottom: Color(hex: 0x08151B), fold: .clear)
    /// The cardio: mint in the zone, amber too fast, blue too slow, as on the iPhone.
    static let within = WatchSilk(top: Color(hex: 0x7FF0CB), bottom: Color(hex: 0x2DB98C), fold: .white)
    static let over = WatchSilk(top: Color(hex: 0xFFCB85), bottom: Color(hex: 0xEE8A2F), fold: .white)
    static let under = WatchSilk(top: Color(hex: 0xA9C9D8), bottom: Color(hex: 0x5F8FA6), fold: .white)

    var body: some View {
        if dimmed {
            Color.black
        } else {
            Canvas { context, size in
                let all = Path(CGRect(origin: .zero, size: size))
                context.fill(all, with: .linearGradient(Gradient(colors: [top, bottom]), startPoint: .zero,
                                                        endPoint: CGPoint(x: size.width * 0.6, y: size.height)))
                context.scaleBy(x: size.width / 208, y: size.height / 248)
                let shade = GraphicsContext.Shading.linearGradient(Gradient(colors: [fold.opacity(0.55), fold.opacity(0)]), startPoint: CGPoint(x: 0, y: 0),
                                                                   endPoint: CGPoint(x: 70, y: 200))
                context.fill(Self.upper, with: shade)
                context.opacity = 0.6
                context.fill(Self.lower, with: shade)
            }
        }
    }

    private static let upper = Path { p in
        p.move(to: CGPoint(x: -10, y: 92))
        p.addCurve(to: CGPoint(x: 150, y: -6), control1: CGPoint(x: 50, y: 92), control2: CGPoint(x: 78, y: 8))
        p.addLine(to: CGPoint(x: 220, y: -6))
        p.addLine(to: CGPoint(x: 220, y: 70))
        p.addCurve(to: CGPoint(x: -10, y: 150), control1: CGPoint(x: 150, y: 40), control2: CGPoint(x: 80, y: 150))
        p.closeSubpath()
    }

    private static let lower = Path { p in
        p.move(to: CGPoint(x: -10, y: 190))
        p.addCurve(to: CGPoint(x: 218, y: 60), control1: CGPoint(x: 60, y: 130), control2: CGPoint(x: 90, y: 170))
        p.addLine(to: CGPoint(x: 218, y: 130))
        p.addCurve(to: CGPoint(x: -10, y: 248), control1: CGPoint(x: 120, y: 210), control2: CGPoint(x: 70, y: 180))
        p.closeSubpath()
    }
}

/// A capsule button of the training mode: 44 pt to hit with gloves on.
struct WatchCapsule: ButtonStyle {
    enum Role { case go, light, glass, bare }
    let role: Role
    var height: CGFloat = 44
    var size: CGFloat = 16

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .watchFont(size, .semibold)
            .foregroundStyle(ink)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(fill, in: Capsule())
            .overlay { if role == .glass { Capsule().strokeBorder(.white.opacity(0.25), lineWidth: 0.6) } }
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.7 : 1)
    }

    private var ink: Color {
        switch role {
        case .go: W.onMint
        case .light: Color(hex: 0x0B1512)
        case .glass, .bare: .white
        }
    }

    private var fill: AnyShapeStyle {
        switch role {
        case .go: AnyShapeStyle(LinearGradient(colors: [Color(hex: 0x9CF0CF), Color(hex: 0x74D9B2)], startPoint: .top, endPoint: .bottom))
        case .light: AnyShapeStyle(Color(hex: 0xF1EFEA))
        case .glass: AnyShapeStyle(Color.white.opacity(0.17))
        case .bare: AnyShapeStyle(Color.clear)
        }
    }
}

/// A plain link that stays readable while it can't be opened: the system's
/// plain style greys "Waiting for last night" itself.
struct StillLink: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.7 : 1)
    }
}

extension ButtonStyle where Self == StillLink {
    static var still: StillLink { StillLink() }
}

extension ButtonStyle where Self == WatchCapsule {
    static func watch(_ role: WatchCapsule.Role, height: CGFloat = 44, size: CGFloat = 16) -> WatchCapsule {
        WatchCapsule(role: role, height: height, size: size)
    }
}

extension W {
    /// A picture of the iPhone's in the watch's own format (AurinWatch/Pictures).
    nonisolated static func picture(_ name: String) -> UIImage? {
        let url = Bundle.main.url(forResource: name, withExtension: "png") ?? Bundle.main.url(forResource: name, withExtension: "jpg")
        return url.flatMap { UIImage(contentsOfFile: $0.path) }
    }

    /// Text on the green button.
    static let onMint = Color(hex: 0x05261C)
    /// Text on amber.
    static let onAmber = Color(hex: 0x2B1A02)
    /// Text on the silk one step under white.
    static let onSilk = Color(hex: 0xD8F7EA)
    static let discard = Color(hex: 0xFFA3AA)
    static let amberFill = LinearGradient(colors: [Color(hex: 0xFFD79A), Color(hex: 0xF2B46B)], startPoint: .top, endPoint: .bottom)
}

extension View {
    /// A scrolled page of the training mode: down to the display's edge, its
    /// last button clear of the round corners (the system keeps 36 pt free there).
    func trainingPage() -> some View {
        contentMargins(.horizontal, W.small ? 3 : 6, for: .scrollContent)
            .contentMargins(.bottom, W.small ? 14 : 18, for: .scrollContent)
            .ignoresSafeArea(.container, edges: .bottom)
    }
}

/// The weight or the reps of a set: amber, read from arm's length. A tap gives
/// it the crown (a white rim).
struct GymNumberTile: View {
    enum Place { case left, right }
    let place: Place
    let value: String
    /// "kg" behind the weight; nil for the reps.
    var unit: String? = nil
    let selected: Bool
    @Environment(\.isLuminanceReduced) private var luminanceReduced
    private var dimmed: Bool { luminanceReduced || WatchDemo.dimmed }

    var body: some View {
        let left: CGFloat = place == .left ? 19 : 7, right: CGFloat = place == .left ? 7 : 19
        let shape = UnevenRoundedRectangle(topLeadingRadius: left, bottomLeadingRadius: left, bottomTrailingRadius: right, topTrailingRadius: right,
                                           style: .continuous)
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(value).font(.system(size: W.small ? 29 : 33, weight: .bold)).monospacedDigit()
            if let unit { Text(unit).font(.system(size: 15, weight: .bold)) }
        }
        .foregroundStyle(dimmed ? W.lightAmber.opacity(0.65) : W.onAmber)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(.horizontal, 6)
        .frame(maxWidth: .infinity)
        .frame(height: W.small ? 46 : 48)
        .background(dimmed ? AnyShapeStyle(Color.clear) : AnyShapeStyle(W.amberFill), in: shape)
        .overlay {
            if selected, !dimmed { shape.strokeBorder(.white, lineWidth: 2.5) }
        }
        .contentShape(shape)
    }
}

/// The two tiles side by side, the weight wider.
struct GymNumberTiles<Weight: View, Reps: View>: View {
    @ViewBuilder var weight: Weight
    @ViewBuilder var reps: Reps

    var body: some View {
        GeometryReader { space in
            HStack(spacing: 3) {
                weight.frame(width: (space.size.width - 3) * 0.6)
                reps
            }
        }
        .frame(height: W.small ? 46 : 48)
    }
}

/// The straight bar with its plates while the weight is set: the iPhone's
/// picture (GearScene). The plates change at once: on the watch the crown
/// turns the weight, nobody puts them on one by one (Petr 2026-12-31).
struct GymBarPicture: View {
    /// Per side, heaviest first, in the chosen unit.
    let plates: [Double]

    var body: some View {
        Canvas { graphics, size in
            let scale = size.height / (GearScene.size.height * 0.86)
            // The bar comes in from the left edge.
            let shaft = CGRect(x: 0, y: size.height * 0.4, width: size.width * 0.25, height: size.height * 0.06)
            graphics.fill(Path(shaft), with: .linearGradient(Gradient(colors: [Color(hex: 0xE9ECEC), Color(hex: 0x858C8E), Color(hex: 0x4A5052)]),
                                                             startPoint: CGPoint(x: 0, y: shaft.minY), endPoint: CGPoint(x: 0, y: shaft.maxY)))
            var scene = graphics
            scene.translateBy(x: size.width * 0.21, y: (size.height - GearScene.size.height * scale) / 2)
            scene.scaleBy(x: scale, y: scale)
            GearScene(kind: .barbell, plates: plates.map { GearScene.Plate(weight: $0) }, pounds: W.imperial).draw(in: scene)
        }
        .accessibilityHidden(true)
    }
}

/// Reps in reserve after a set, 0 to 4+ with what the number means, as on the iPhone (GymRIR).
struct GymRIRPicker: View {
    let selected: Int?
    let pick: (Int) -> Void

    var body: some View {
        VStack(spacing: 6) {
            Text(W.tr("Kolik bys ještě zvládl?", "How many more could you do?"))
                .watchFont(13, .medium)
                .foregroundStyle(W.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 3) {
                ForEach(GymRIR.choices, id: \.self) { rir in
                    let on = rir == selected
                    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
                    Button { pick(rir) } label: {
                        Text(GymRIR.text(rir))
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: W.small ? 46 : 52)
                            .background(on ? W.lightMint.opacity(0.23) : Color.white.opacity(0.13), in: shape)
                            .overlay { if on { shape.strokeBorder(W.lightMint, lineWidth: 2) } }
                            .contentShape(shape)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("RIR " + GymRIR.text(rir))
                    .accessibilityValue(Self.meaning(rir))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            if let selected {
                (Text(verbatim: "RIR " + GymRIR.text(selected) + ": ").bold() + Text(Self.meaning(selected)))
                    .watchFont(14)
                    .foregroundStyle(W.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
        }
    }

    /// The iPhone's words (GymRIR.meaning).
    static func meaning(_ rir: Int) -> String {
        switch rir {
        case ...0: W.tr("Už žádné opakování", "No more reps")
        case 1: W.tr("Ještě 1 opakování", "1 more rep")
        case 2: W.tr("Ještě 2 opakování", "2 more reps")
        case 3: W.tr("Ještě 3 opakování", "3 more reps")
        default: W.tr("Ještě 4 a více opakování", "4 or more reps")
        }
    }
}

/// The numbers of a set already done, put right from the rest.
struct GymDoneSetEdit: View {
    let title: String
    let unit: String
    let step: Double
    let top: Double
    @State var kg: Double
    @State var reps: Double
    let save: (Double, Int) -> Void
    @State private var onReps = false
    @FocusState private var crown: Bool
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 8) {
            Text(title).watchFont(15, .semibold).foregroundStyle(W.ink).lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, alignment: .leading)
            GymNumberTiles {
                GymNumberTile(place: .left, value: GymText.kg(kg), unit: unit, selected: !onReps)
                    .onTapGesture { onReps = false; crown = true }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(W.tr("Váha", "Weight"))
                    .accessibilityValue(GymText.kg(kg) + " " + unit)
                    .accessibilityAdjustableAction { kg = min(top, max(0, kg + ($0 == .increment ? step : -step))) }
            } reps: {
                GymNumberTile(place: .right, value: "× \(Int(reps))", selected: onReps)
                    .onTapGesture { onReps = true; crown = true }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(W.tr("Opakování", "Reps"))
                    .accessibilityValue("\(Int(reps))")
                    .accessibilityAdjustableAction { reps = min(100, max(0, reps + ($0 == .increment ? 1 : -1))) }
            }
            .focusable(true)
            .focused($crown)
            .focusEffectDisabled()
            .digitalCrownRotation(detent: Binding(get: { onReps ? reps : kg }, set: { if onReps { reps = $0 } else { kg = $0 } }),
                                  from: 0, through: onReps ? 100 : top, by: onReps ? 1 : step, sensitivity: onReps ? .low : .medium,
                                  isContinuous: false, isHapticFeedbackEnabled: true)
            Spacer(minLength: 0)
            Button(W.tr("Hotovo", "Done")) {
                save(kg, Int(reps))
                dismiss()
            }
            .buttonStyle(.watch(.light))
        }
        .defaultFocus($crown, true)
        .background { WatchSilk.gear.ignoresSafeArea() }
    }
}
