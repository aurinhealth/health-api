import SwiftUI

/// Favorite drinks: the one-tap drinks on a shelf, and under it the chosen one
/// with its amount on a scale filled with the drink itself. Every change is
/// kept at once, there is no Save.
struct DrinkShelfSheet: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var shelf: [DrinkPreset]
    @State private var place: Int
    /// The amount each drink had on a place, for the way back to it.
    @State private var remembered: [Int: [String: Int]] = [:]
    @State private var firstKind: String?
    private let keeps: Bool

    init() {
        _shelf = State(initialValue: DrinkPrefs.shelf())
        _place = State(initialValue: 0)
        keeps = true
    }

    /// For a picture of the screen: nothing is saved.
    init(demo: [DrinkPreset], place: Int = 0) {
        _shelf = State(initialValue: demo)
        _place = State(initialValue: place)
        keeps = false
    }

    private var chosen: DrinkPreset { shelf[min(place, shelf.count - 1)] }
    private var choice: DrinkChoice { DrinkChoice.find(chosen.drink) ?? DrinkChoice.all[0] }
    private var large: Bool { typeSize.isAccessibilitySize }

    var body: some View {
        VStack(spacing: 0) {
            WeekSheetHead(title: L10n.tr("Oblíbené nápoje")).padding(.top, 16).padding(.bottom, 8).padding(.horizontal, 16)
            ScrollView {
                VStack(spacing: 0) {
                    places
                    meter.padding(.top, 14).padding(.bottom, 10)
                    kinds
                }
                .padding(.horizontal, 16).padding(.bottom, 20)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(WeekLook.ground)
        .presentationDetents(large ? [.large] : [.height(620), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(WeekLook.ground)
    }

    // MARK: The shelf

    /// Three across; more of them (kept from before the shelf) scroll sideways.
    @ViewBuilder private var places: some View {
        if large {
            VStack(spacing: 7) { tiles }
        } else if shelf.count > 3 {
            ScrollViewReader { reader in
                ScrollView(.horizontal) {
                    HStack(spacing: 7) { tiles.containerRelativeFrame(.horizontal, count: 10, span: 3, spacing: 7) }
                }
                .scrollIndicators(.hidden)
                .onAppear { reader.scrollTo(place) }
            }
        } else {
            HStack(spacing: 7) { tiles }
        }
    }

    @ViewBuilder private var tiles: some View {
        ForEach(Array(shelf.enumerated()), id: \.offset) { index, drink in
            tile(drink, at: index).id(index)
        }
        if shelf.count < 3 {
            Button {
                shelf.append(DrinkPrefs.firstShelf.first { !shelf.contains($0) } ?? DrinkPrefs.firstShelf[0])
                place = shelf.count - 1
                keep()
            } label: {
                Image(systemName: "plus").scaledFont(22, weight: .medium, cap: .denseCap).foregroundStyle(WeekLook.aqua)
                    .frame(maxWidth: .infinity, minHeight: large ? 60 : 148)
                    .background(WeekLook.paper, in: Self.card)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Přidat na poličku")
        }
    }

    private static let card = RoundedRectangle(cornerRadius: 20, style: .continuous)

    private func tile(_ drink: DrinkPreset, at index: Int) -> some View {
        let on = index == place
        let layout = large ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 3))
        let size: CGFloat = large ? 56 : 78
        return Button { place = index } label: {
            layout {
                DrinkPicture(drink: drink.drink)
                    .frame(width: size, height: size)
                    // The vessel grows with the amount.
                    .scaleEffect(Self.vessel(drink.ml), anchor: UnitPoint(x: 0.5, y: 0.92))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: drink.ml)
                Text(verbatim: L10n.tr(drink.label)).font(.subheadline.weight(.bold)).foregroundStyle(on ? WeekLook.aquaInk : WeekLook.ink)
                    .lineLimit(large ? 2 : 1).minimumScaleFactor(0.7)
                if large { Spacer(minLength: 0) }
                Text(verbatim: Units.volumeText(Double(drink.ml))).font(.subheadline.weight(.medium).monospacedDigit())
                    .foregroundStyle(on ? WeekLook.aquaInk : WeekLook.muted).lineLimit(1).minimumScaleFactor(0.8)
            }
            .padding(.horizontal, large ? 14 : 4).padding(.top, large ? 8 : 12).padding(.bottom, large ? 8 : 14)
            .frame(maxWidth: .infinity)
            .background {
                if on {
                    Self.card.fill(LinearGradient(colors: [WeekLook.paper, WeekLook.aquaTint], startPoint: .topLeading, endPoint: .bottomTrailing))
                } else {
                    Self.card.fill(WeekLook.paper)
                }
            }
            .overlay { Self.card.strokeBorder(on ? WeekLook.aqua : WeekLook.hairline, lineWidth: on ? 2 : 1) }
            .overlay(alignment: .topTrailing) {
                if on && !large {
                    Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 18, height: 18).background(Color(hex: 0x116681), in: Circle()).padding(7)
                }
            }
            .contentShape(Self.card)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr(drink.label) + ", " + Units.volumeText(Double(drink.ml)))
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    }

    static func vessel(_ ml: Int) -> CGFloat { 0.25 + 0.75 * CGFloat(cbrt(Double(ml) / 800)) }

    // MARK: The amount

    private var meter: some View {
        VStack(spacing: 0) {
            HStack(spacing: 3) {
                step(-1, "minus", "Méně")
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(verbatim: Fmt.int(Units.volume(Double(chosen.ml)))).font(Typo.number(50)).foregroundStyle(WeekLook.ink)
                        .contentTransition(reduceMotion ? .identity : .numericText(value: Double(chosen.ml)))
                    Text(verbatim: Units.volumeUnit).font(Typo.heading(24)).foregroundStyle(WeekLook.ink)
                }
                .lineLimit(1).minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity)
                .accessibilityHidden(true)
                step(1, "plus", "Více")
            }
            DrinkScale(choice: choice, ml: chosen.ml) { set($0) }.padding(.top, 3)
            HStack {
                Text(verbatim: Units.volumeText(Double(choice.scale(for: chosen.ml).lowerBound)))
                Spacer()
                Text(verbatim: Units.volumeText(Double(choice.scale(for: chosen.ml).upperBound)))
            }
            .font(Typo.caption.monospacedDigit()).foregroundStyle(WeekLook.muted)
            .padding(.horizontal, 4).padding(.bottom, 10)
            .accessibilityHidden(true)
            amounts
        }
        .padding(12)
        .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 23, style: .continuous))
    }

    private func step(_ direction: Int, _ symbol: String, _ label: String) -> some View {
        let next = choice.stepped(chosen.ml, by: direction)
        return Button { set(next) } label: {
            Image(systemName: symbol).scaledFont(18, weight: .medium, cap: .denseCap).foregroundStyle(WeekLook.aquaInk)
                .frame(width: 46, height: 46).background(WeekLook.aquaTint, in: Circle())
        }
        .buttonStyle(.plain)
        .buttonRepeatBehavior(.enabled)
        .disabled(next == chosen.ml)
        .opacity(next == chosen.ml ? 0.34 : 1)
        .accessibilityLabel(L10n.tr(label))
    }

    private var amounts: some View {
        let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: large ? 2 : choice.usual.count)
        return LazyVGrid(columns: columns, spacing: 6) {
            ForEach(choice.usual, id: \.self) { ml in
                let on = ml == chosen.ml
                Button { set(ml) } label: {
                    Text(verbatim: Fmt.int(Units.volume(Double(ml)))).font(.subheadline.weight(.semibold).monospacedDigit())
                        .foregroundStyle(on ? WeekLook.aquaInk : WeekLook.ink)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(on ? WeekLook.aquaTint : WeekLook.ground, in: Capsule())
                        .overlay { if on { Capsule().strokeBorder(WeekLook.aqua, lineWidth: 1.4) } }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Units.volumeText(Double(ml)))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    // MARK: The drinks

    private var kinds: some View {
        let across = large ? 2 : 5
        return VStack(spacing: 1) {
            HStack(spacing: 0) {
                Text("Nápoj").font(.headline).foregroundStyle(WeekLook.ink).accessibilityAddTraits(.isHeader)
                Spacer()
                turn(-across, "chevron.left", "Předchozí nápoje", across)
                turn(across, "chevron.right", "Další nápoje", across)
            }
            .padding(.leading, 3)
            ScrollView(.horizontal) {
                LazyHStack(alignment: .top, spacing: 4) {
                    ForEach(DrinkChoice.all) { drink in
                        kind(drink).containerRelativeFrame(.horizontal, count: across, spacing: 4)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $firstKind)
            .scrollIndicators(.hidden)
            .fixedSize(horizontal: false, vertical: true)
        }
        .onAppear { bringIn(across) }
        .onChange(of: place) { _, _ in bringIn(across) }
    }

    private var firstIndex: Int { DrinkChoice.all.firstIndex { $0.id == firstKind } ?? 0 }

    private func turn(_ by: Int, _ symbol: String, _ label: String, _ across: Int) -> some View {
        let last = max(0, DrinkChoice.all.count - across)
        let to = min(max(firstIndex + by, 0), last)
        return Button { withMotion(.easeOut(duration: 0.3)) { firstKind = DrinkChoice.all[to].id } } label: {
            Image(systemName: symbol).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.aqua)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(to == firstIndex)
        .opacity(to == firstIndex ? 0.34 : 1)
        .accessibilityLabel(L10n.tr(label))
    }

    /// The chosen place's drink is in sight.
    private func bringIn(_ across: Int) {
        guard let index = DrinkChoice.all.firstIndex(where: { $0.id == chosen.drink }) else { return }
        if index < firstIndex || index >= firstIndex + across {
            firstKind = DrinkChoice.all[min(max(index - across / 2, 0), max(0, DrinkChoice.all.count - across))].id
        }
    }

    private func kind(_ drink: DrinkChoice) -> some View {
        let on = drink.id == chosen.drink
        let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
        return Button { swap(to: drink) } label: {
            VStack(spacing: 5) {
                DrinkPicture(drink: drink.id).frame(width: 55, height: 55)
                Text(verbatim: L10n.tr(drink.label)).font(.caption.weight(.semibold)).foregroundStyle(on ? WeekLook.aquaInk : WeekLook.ink)
                    .lineLimit(1).minimumScaleFactor(0.75)
            }
            .padding(.top, 6).padding(.bottom, 9).padding(.horizontal, 2)
            .frame(maxWidth: .infinity)
            .background { if on { shape.fill(WeekLook.aquaTint) } }
            .overlay { if on { shape.strokeBorder(WeekLook.aqua, lineWidth: 1.4) } }
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(drink.label))
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: Changes

    private func set(_ ml: Int) {
        guard ml != chosen.ml else { return }
        withMotion(.easeOut(duration: 0.2)) { shelf[place].ml = ml }
        keep()
    }

    private func swap(to drink: DrinkChoice) {
        guard drink.id != chosen.drink else { return }
        remembered[place, default: [:]][chosen.drink] = chosen.ml
        withMotion(.easeOut(duration: 0.2)) {
            shelf[place] = DrinkPreset(drink: drink, ml: remembered[place]?[drink.id] ?? drink.start)
        }
        keep()
    }

    private func keep() {
        if keeps { DrinkPrefs.save(shelf) }
    }
}

/// The scale: filled with the drink up to the knob, dragged or moved by
/// VoiceOver; while dragging it stops at the usual amounts.
struct DrinkScale: View {
    let choice: DrinkChoice
    let ml: Int
    let set: (Int) -> Void
    private let knob: CGFloat = 34
    private var range: ClosedRange<Int> { choice.scale(for: ml) }

    private var part: CGFloat {
        let low = Double(range.lowerBound), high = Double(range.upperBound)
        return CGFloat(min(max((Double(ml) - low) / (high - low), 0), 1))
    }

    var body: some View {
        GeometryReader { geo in
            let run = max(geo.size.width - knob, 1), at = knob / 2 + run * part
            ZStack(alignment: .leading) {
                ZStack(alignment: .leading) {
                    WeekLook.scale
                    ticks(run)
                    LinearGradient(stops: Self.liquid(choice.id), startPoint: .top, endPoint: .bottom)
                        .overlay { DrinkRipple() }
                        .frame(width: at)
                }
                .frame(height: 32)
                .clipShape(Capsule())
                Circle().fill(Color(hex: 0xFFFEFA))
                    .overlay { Circle().strokeBorder(Color(hex: 0x126583), lineWidth: 2) }
                    .overlay {
                        HStack(spacing: 4) { ForEach(0..<2, id: \.self) { _ in Capsule().fill(Color(hex: 0x226582)).frame(width: 1.6, height: 12) } }
                    }
                    .frame(width: knob, height: knob)
                    .shadow(color: .black.opacity(0.16), radius: 2.5, y: 2)
                    .offset(x: at - knob / 2)
            }
            .frame(height: geo.size.height)
            .contentShape(Rectangle())
            // A few points sideways first, so the sheet still scrolls from here.
            .gesture(DragGesture(minimumDistance: 6).onChanged { set(value(at: $0.location.x, run)) })
            .simultaneousGesture(SpatialTapGesture().onEnded { set(value(at: $0.location.x, run)) })
        }
        .frame(height: 52)
        .sensoryFeedback(trigger: ml) { _, now in choice.usual.contains(now) ? .impact(weight: .light) : nil }
        .accessibilityElement()
        .accessibilityLabel("Množství")
        .accessibilityValue(Units.volumeText(Double(ml)))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: set(choice.stepped(ml, by: 1))
            case .decrement: set(choice.stepped(ml, by: -1))
            @unknown default: break
            }
        }
    }

    private func value(at x: CGFloat, _ run: CGFloat) -> Int {
        let low = Double(range.lowerBound), high = Double(range.upperBound)
        return choice.snap(low + Double(min(max((x - knob / 2) / run, 0), 1)) * (high - low), in: range)
    }

    private func ticks(_ run: CGFloat) -> some View {
        Path { path in
            for tenth in 1..<10 {
                let x = knob / 2 + run * CGFloat(tenth) / 10
                path.move(to: CGPoint(x: x, y: 24))
                path.addLine(to: CGPoint(x: x, y: 32))
            }
        }
        .stroke(WeekLook.scaleTick, lineWidth: 1)
    }

    private static func liquid(_ drink: String) -> [Gradient.Stop] {
        let c: (UInt32, UInt32, UInt32) = switch drink {
        case "coffee", "espresso": (0xA87A55, 0x6B4226, 0x4A2C18)
        case "tea": (0xEBA66B, 0xB9582A, 0x8C3B18)
        case "greentea": (0xDCE98A, 0xA9C13F, 0x7F9727)
        case "juice": (0xFFD277, 0xF7A11F, 0xD97F0C)
        case "milk": (0xFFFFFF, 0xEBE8DF, 0xCFCABD)
        case "cola": (0x8A5540, 0x4B2519, 0x2F140C)
        case "beer": (0xFFE08C, 0xEDA928, 0xC98312)
        case "wine": (0xB4506A, 0x7B1F3A, 0x521126)
        default: (0x95DFF3, 0x399CC5, 0x20749B)
        }
        return [.init(color: Color(hex: c.0), location: 0), .init(color: Color(hex: c.1), location: 0.72), .init(color: Color(hex: c.2), location: 1)]
    }
}

/// The light on the drink's surface and a few bubbles.
private struct DrinkRipple: View {
    var body: some View {
        Canvas { context, size in
            let sx = size.width / 210, sy = size.height / 32
            func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * sx, y: y * sy) }
            var light = Path()
            light.move(to: p(0, 0)); light.addLine(to: p(210, 0)); light.addLine(to: p(210, 6))
            light.addCurve(to: p(0, 13), control1: p(138, 27), control2: p(89, -5))
            light.closeSubpath()
            context.fill(light, with: .color(.white.opacity(0.29)))
            for (x, y, r) in [(23, 18, 2), (31, 13, 1.2), (80, 20, 2.3), (142, 14, 1.3), (159, 17, 2.6)] as [(CGFloat, CGFloat, CGFloat)] where size.width > 40 {
                let at = p(x, y)
                context.fill(Path(ellipseIn: CGRect(x: at.x - r / 2, y: at.y - r / 2, width: r, height: r)), with: .color(.white.opacity(0.69)))
            }
        }
        .allowsHitTesting(false)
    }
}

/// A drink's picture (Resources/Drinks), the approved food pictures' style.
struct DrinkPicture: View {
    let drink: String

    var body: some View {
        Group {
            if let image = Self.image(DrinkChoice.find(drink)?.picture ?? "drink") {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                Color.clear
            }
        }
        .accessibilityHidden(true)
    }

    @MainActor private static let cache = NSCache<NSString, UIImage>()

    @MainActor static func image(_ name: String) -> UIImage? {
        if let kept = cache.object(forKey: name as NSString) { return kept }
        guard let url = Bundle.main.url(forResource: "drink-" + name, withExtension: "webp"),
              let image = UIImage(contentsOfFile: url.path) else { return nil }
        cache.setObject(image, forKey: name as NSString)
        return image
    }
}
