import SwiftUI

/// The parts every weight sheet shares (approved screen training-weight): dark
/// over the workout, three quarters high, the number large on top, the
/// equipment under it and its choices at the bottom.
enum WeightLook {
    static let ink = Color(light: 0xFCFAF5, dark: 0xFCFAF5)
    static let muted = Color(light: 0xBFC8C6, dark: 0xBFC8C6)
    static let accent = Color(light: 0xA4EFD6, dark: 0xA4EFD6)
    static let onAccent = Color(light: 0x103B32, dark: 0x103B32)
    static let pill = Color(light: 0x26292D, dark: 0x26292D)
    static let picked = Color(light: 0x4B5055, dark: 0x4B5055)
    static let edge = Color.white.opacity(0.13)
    static let ground = LinearGradient(stops: [.init(color: Color(light: 0x263633, dark: 0x263633), location: 0),
                                               .init(color: Color(light: 0x202929, dark: 0x202929), location: 0.32),
                                               .init(color: Color(light: 0x1B1D20, dark: 0x1B1D20), location: 0.71)], startPoint: .top, endPoint: .bottom)
}

extension View {
    func weightSheet(typing: Bool) -> some View { modifier(WeightSheet(typing: typing)) }
}

/// Three quarters high; the whole height while the number keys are open on an
/// iPhone where they would not fit under the picture.
private struct WeightSheet: ViewModifier {
    let typing: Bool
    @State private var detent = Self.usual
    @State private var height: CGFloat = 0

    private static let usual = PresentationDetent.fraction(0.75)
    /// The head, the number and the keys with a small picture.
    private static let needed: CGFloat = 580

    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 17)
            .foregroundStyle(WeightLook.ink)
            .background {
                GeometryReader { space in
                    Color.clear.onAppear { height = space.size.height }
                        .onChange(of: space.size.height) { _, new in height = new }
                }
            }
            .onChange(of: typing) { _, now in
                if !now { detent = Self.usual } else if height < Self.needed { detent = .large }
            }
            .environment(\.colorScheme, .dark)
            .presentationDetents([Self.usual, .large], selection: $detent)
            .presentationDragIndicator(.visible)
            .presentationBackground { WeightLook.ground }
    }
}

/// The exercise and Done; Cancel where the sheet does not close by pulling it down.
struct WeightSheetHead: View {
    let title: String
    var cancel: (() -> Void)? = nil
    let done: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button { cancel?() } label: { Text("Zrušit").frame(minHeight: 44).contentShape(Rectangle()) }
                .font(.callout).foregroundStyle(WeightLook.muted).opacity(cancel == nil ? 0 : 1).disabled(cancel == nil).accessibilityHidden(cancel == nil)
            Text(verbatim: title).font(.subheadline).foregroundStyle(WeightLook.muted).lineLimit(1).frame(maxWidth: .infinity)
            Button(action: done) { Text("Hotovo").frame(minHeight: 44).contentShape(Rectangle()) }
                .font(.callout.weight(.semibold)).foregroundStyle(WeightLook.accent)
        }
        .padding(.top, 14)
    }
}

/// The weight, large; a tap types it in. Under it what it is made of.
struct WeightReadout: View {
    let text: String
    let unit: String
    let line: String
    let typing: Bool
    /// The weight stack's pin says its own value; a digit typed there is said here.
    var announces = true
    let tap: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 2) {
            Button(action: tap) {
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text(verbatim: text.isEmpty ? "–" : text).font(Typo.number(84)).foregroundStyle(WeightLook.ink)
                        .contentTransition(reduceMotion ? .identity : .numericText())
                    Text(verbatim: unit).font(.title3).foregroundStyle(WeightLook.ink.opacity(0.88))
                }
                .lineLimit(1).minimumScaleFactor(0.5)
                .padding(.vertical, Typo.numberTrim(84))
                .overlay(alignment: .bottom) {
                    if typing { Capsule().fill(WeightLook.accent).frame(width: 64, height: 2) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("Váha"))
            .accessibilityValue(text + " " + unit)
            .accessibilityHint(L10n.tr("Zadat váhu číslem"))
            .animation(reduceMotion ? nil : .snappy, value: text)
            // A plate, the pin or a typed digit changes it from elsewhere on the sheet.
            .onChange(of: text) { _, now in
                if announces, !now.isEmpty { AccessibilityNotification.Announcement(now + " " + unit).post() }
            }
            Text(verbatim: line).font(.subheadline).foregroundStyle(WeightLook.muted)
                .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                .frame(minHeight: 27)
        }
    }
}

/// The number keys in the sheet: the first key replaces the weight, Cancel gives it back.
struct WeightKeypad: View {
    @Binding var text: String
    let cancel: () -> Void
    let use: () -> Void
    /// Nothing typed yet: the next key starts a new number.
    @State private var fresh = true

    private static var mark: String { Fmt.locale.decimalSeparator ?? "." }

    var body: some View {
        VStack(spacing: 12) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 7), count: 3), spacing: 7) {
                ForEach(["1", "2", "3", "4", "5", "6", "7", "8", "9", Self.mark, "0"], id: \.self) { sign in
                    key { Text(verbatim: sign).font(.title2) } tap: { press(sign) }
                }
                key { Text(verbatim: L10n.pick("Smazat", "Delete")).font(.subheadline).foregroundStyle(WeightLook.accent) } tap: {
                    fresh = false
                    text = String(text.dropLast())
                }
            }
            HStack(spacing: 10) {
                Button(action: cancel) {
                    Text("Zrušit").font(.callout).frame(minHeight: 50).padding(.horizontal, 28).background(WeightLook.pill, in: Capsule())
                }
                Button(action: use) {
                    Text(verbatim: L10n.pick("Použít váhu", "Use weight")).font(.callout.weight(.semibold)).foregroundStyle(WeightLook.onAccent)
                        .frame(maxWidth: .infinity, minHeight: 50).background(WeightLook.accent, in: Capsule())
                }
                .disabled(LiftWeight.number(text) == nil)
                .opacity(LiftWeight.number(text) == nil ? 0.42 : 1)
            }
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.selection, trigger: text)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .padding(.bottom, 8)
    }

    private func key<Label: View>(@ViewBuilder label: () -> Label, tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            label().frame(maxWidth: .infinity, minHeight: 50)
                .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
    }

    private func press(_ sign: String) { (text, fresh) = (Self.typed(sign, after: fresh ? "" : text, mark: Self.mark), false) }

    /// The text with one more sign: one decimal mark, two places after it, three before.
    static func typed(_ sign: String, after text: String, mark: String) -> String {
        let parts = text.components(separatedBy: mark)
        if sign == mark { return parts.count > 1 ? text : (text.isEmpty ? "0" : text) + mark }
        if parts.count > 1 { return parts[1].count >= 2 ? text : text + sign }
        if text == "0" { return sign }
        return text.count >= 3 ? text : text + sign
    }
}

/// A choice at the bottom of the sheet: a bar, pegs, a dumbbell of the rack.
struct WeightPill: View {
    let text: String
    let picked: Bool
    var wide = false
    let tap: () -> Void

    var body: some View {
        Button(action: tap) {
            Text(verbatim: text).font(wide ? .callout : .subheadline).fontWeight(picked ? .semibold : .regular)
                .foregroundStyle(picked ? Color.white : WeightLook.muted)
                .lineLimit(1).minimumScaleFactor(0.7)
                .padding(.horizontal, wide ? 4 : 15).frame(maxWidth: wide ? .infinity : nil, minHeight: 44)
                .background(picked ? WeightLook.picked : WeightLook.pill, in: Capsule())
                .overlay { Capsule().strokeBorder(WeightLook.edge, lineWidth: 1).allowsHitTesting(false) }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(picked ? .isSelected : [])
    }
}

/// A numbered plate from the front, as on the rack (kilo plates only).
struct GearPlateFace: View {
    let kg: Double

    /// Where the plates lie on the photo: the centre and the width of each.
    private static let places: [Double: (x: CGFloat, width: CGFloat)] = [
        25: (656, 64), 20: (727, 64), 15: (799, 64), 10: (870, 64), 5: (941, 63), 2.5: (1012, 61), 1.25: (1083, 57),
    ]

    var body: some View {
        Canvas { graphics, size in
            guard let place = Self.places[kg] else { return }
            let source = CGRect(x: place.x - place.width / 2, y: 663 - place.width / 2, width: place.width, height: place.width)
            let whole = CGRect(origin: .zero, size: size)
            graphics.clip(to: Path(ellipseIn: whole))
            graphics.withCGContext { ctx in
                UIGraphicsPushContext(ctx)
                defer { UIGraphicsPopContext() }
                GearScene.photo(.front, source, in: whole, ctx)
                guard kg == 25 || kg == 5 else { return }
                // A label crosses the right corner of these two: the left one mirrored.
                ctx.clip(to: CGRect(x: size.width * 0.59, y: 0, width: size.width * 0.41, height: size.height * 0.205))
                ctx.translateBy(x: size.width, y: 0)
                ctx.scaleBy(x: -1, y: 1)
                GearScene.photo(.front, source, in: whole, ctx)
            }
        }
        .shadow(color: .black.opacity(0.6), radius: 2, y: 2)
        .accessibilityHidden(true)
    }
}

/// A weight held in the hand, picked from the rack.
enum HandWeight: String {
    case dumbbell, kettlebell, ball

    /// What an exercise is held with by the catalog's stations; nil for a bar, a machine or none.
    static func usual(_ stations: [String]) -> HandWeight? {
        if stations.contains("dumbbells") { return .dumbbell }
        if stations.contains("kettlebells") { return .kettlebell }
        return stations.contains("medicine_ball") ? .ball : nil
    }

    var name: String {
        switch self {
        case .dumbbell: L10n.pick("Jednoručka", "Dumbbell")
        case .kettlebell: L10n.pick("Kettlebell", "Kettlebell")
        case .ball: L10n.pick("Medicinbal", "Medicine ball")
        }
    }

    var sheet: GearScene.Sheet {
        switch self {
        case .dumbbell: .db
        case .kettlebell: .kb
        case .ball: .ball
        }
    }

    /// The weights usually on the rack, in the chosen unit; own: this gym's dumbbells in kilos.
    func rack(pounds: Bool, own: [Double] = []) -> [Double] {
        switch self {
        case .dumbbell:
            if !own.isEmpty { return Array(Set(own.map { pounds ? Units.pounds($0).rounded() : $0 })).sorted() }
            return Array(pounds ? stride(from: 5.0, through: 100, by: 5) : stride(from: 2.0, through: 40, by: 2))
        case .kettlebell: return pounds ? [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80] : [4, 6, 8, 10, 12, 16, 20, 24, 28, 32]
        case .ball: return pounds ? [4, 6, 8, 10, 12, 14, 16, 20] : [2, 3, 4, 5, 6, 8, 10]
        }
    }
}

/// Tapping the weight of a set done with dumbbells, a kettlebell or a ball:
/// the weights of the rack, or any typed in. What comes back is kg.
struct HandWeightSheet: View {
    let title: String
    let hand: HandWeight
    let startKg: Double?
    let rack: [Double]
    let done: (Double) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var weight: Double?
    @State private var typing: String?

    init(title: String, hand: HandWeight, startKg: Double?, rack: [Double], done: @escaping (Double) -> Void) {
        self.title = title
        self.hand = hand
        self.startKg = startKg
        self.rack = rack
        self.done = done
        _weight = State(initialValue: startKg.map(LiftWeight.shownValue))
    }

    var body: some View {
        VStack(spacing: 0) {
            WeightSheetHead(title: title) { finish() }
            WeightReadout(text: typing ?? weight.map(PlateLoad.text) ?? "", unit: Units.weightUnit, line: hand == .dumbbell ? L10n.pick("Na ruku", "Per hand") : hand.name, typing: typing != nil, announces: typing != nil) {
                if typing == nil { typing = weight.map(PlateLoad.text) ?? "" }
            }
            if let text = typing {
                photo.frame(minHeight: 60, maxHeight: 144)
                WeightKeypad(text: Binding(get: { text }, set: { typing = $0 }), cancel: { typing = nil }, use: {
                    if let value = LiftWeight.number(text) { weight = value }
                    typing = nil
                })
                .padding(.top, 8)
                Spacer(minLength: 0)
            } else {
                ScrollViewReader { reader in
                    ScrollView {
                        photo.frame(height: hand == .dumbbell ? 206 : 250)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 4), spacing: 6) {
                            ForEach(rack, id: \.self) { value in
                                WeightPill(text: PlateLoad.text(value), picked: weight == value, wide: true) { weight = value }.id(value)
                            }
                        }
                        .padding(.vertical, 12)
                    }
                    .scrollIndicators(.hidden)
                    .onAppear { if let weight { reader.scrollTo(weight) } }
                }
                .sensoryFeedback(.selection, trigger: weight)
            }
        }
        .weightSheet(typing: typing != nil)
    }

    private var photo: some View {
        Group {
            if let image = hand.sheet.image {
                Image(uiImage: image).resizable().scaledToFit()
                    .mask { EllipticalGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.68), .init(color: .clear, location: 1)], center: .center) }
            }
        }
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }

    private func finish() {
        // A number still in the keys counts too.
        let value = typing.flatMap(LiftWeight.number) ?? weight
        if let value, let kg = LiftWeight.number(LiftWeight.kgText(GymCoach.kgText(value))) { done(kg) }
        dismiss()
    }
}
