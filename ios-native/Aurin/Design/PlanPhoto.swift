import SwiftUI

/// The pictures of the plans and the races (aurin-domov design/schvalene.md,
/// choose-plan and goals): Resources/Plans/plan-<name>.webp, already in the one
/// warm grey tint. `terrain` is the height profile drawn along the bottom.
enum PlanPicture: String, CaseIterable {
    case boston, berlin, newyork, london, tokyo, chicago, prague, utmb, trail, chianti = "tuscany"
    case alps, leadville, road, ride, dolomites, valley
    case balaton, budapest, pool, lake
    case roth, tri
    case plates, bar, mat

    /// A plan's picture by its id on the server (src/training-plans.js).
    static func plan(_ id: String) -> PlanPicture {
        switch id {
        case "ride-granfondo": .alps
        case "ride-mtb": .leadville
        case "ride-tt", "ride-vo2", "du-sprint", "du-standard": .valley
        case "ride-climb", "ride-base": .dolomites
        case "ride-ftp": .road
        case "run-5k-start": .prague
        case "run-5k": .boston
        case "run-10k": .london
        case "run-half": .berlin
        case "run-marathon", "run-maintain": .trail
        case "run-ultra": .utmb
        case "swim-400", "aquathlon": .budapest
        case "swim-1500", "swim-open-water", "aquabike", "aquabike-half", "aquabike-full": .balaton
        case "swim-css": .pool
        case "gym-strength", "gym-cycling": .bar
        case "gym-home", "gym-swimming": .mat
        default: id.hasPrefix("gym") ? .plates : id.hasPrefix("tri") || id == "multi-base" ? .roth : id.hasPrefix("run") ? .trail : id.hasPrefix("swim") ? .balaton : .ride
        }
    }

    /// Heights 0–44 along the picture's bottom edge, the same distance apart; none for water and the gym.
    var terrain: [CGFloat] {
        switch self {
        case .boston: [39, 28, 20, 24, 20, 16, 16, 20, 16, 13, 16, 16, 13, 13, 20, 16, 24, 20, 28, 16, 13, 9, 13, 9, 5]
        case .berlin: [13, 13, 13, 13, 16, 13, 13, 13, 13, 13, 9, 13, 13, 13, 13, 13, 16, 13, 13, 13, 13]
        case .newyork: [13, 32, 9, 9, 13, 13, 13, 9, 13, 13, 16, 20, 13, 9, 28, 9, 13, 13, 20, 13, 13, 16, 16, 20]
        case .london: [24, 24, 20, 16, 13, 13, 13, 9, 9, 13, 9, 13, 9, 9, 13, 9, 9, 13, 9, 9]
        case .tokyo: [35, 28, 24, 16, 13, 9, 9, 9, 9, 13, 9, 9, 13, 9, 9, 13, 9, 13, 9, 9]
        case .chicago: [9, 9, 9, 9, 13, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 13, 9, 16, 9]
        case .prague: [13, 13, 20, 13, 13, 13, 16, 9, 16, 13, 13, 13, 9, 9, 13, 13, 9, 16, 13, 13]
        case .utmb: [9, 13, 20, 24, 13, 9, 20, 32, 39, 28, 20, 32, 39, 13, 20, 28, 16, 35, 39, 28, 16, 13, 20, 24, 13, 32, 24, 13, 32, 20, 13, 9]
        case .trail: [9, 13, 16, 28, 24, 20, 16, 20, 28, 39, 32, 28, 20, 24, 16, 13, 13]
        case .chianti: [35, 28, 16, 24, 13, 20, 28, 32, 24, 16, 35, 13, 16, 20, 24, 20, 13, 32, 35, 16, 24, 9, 20, 32, 39]
        case .alps: [9, 13, 20, 32, 39, 32, 20, 13, 13, 16, 20, 24, 28, 16, 13, 24, 32, 32, 24, 13, 9, 20, 28, 35, 39, 32, 24, 13, 20, 28, 35, 39, 35]
        case .leadville: [16, 20, 28, 20, 13, 16, 28, 16, 13, 13, 13, 13, 20, 32, 39, 32, 20, 13, 13, 13, 13, 16, 28, 16, 13, 20, 28, 20, 16]
        case .ride: [9, 9, 13, 13, 13, 13, 16, 20, 16, 13, 9, 9, 13, 9, 13]
        case .dolomites: [13, 20, 32, 24, 16, 32, 28, 24, 20, 35, 28, 20, 16, 20, 32, 20, 13, 9, 16, 24, 35, 39, 24, 20, 28, 35, 32, 24, 16, 13]
        case .valley: [13, 16, 20, 24, 13, 20, 16, 28, 32, 24, 16, 20, 28, 13, 24, 20, 24, 28, 16, 13, 16, 24, 28, 16, 20, 13]
        case .roth: [10, 12, 17, 19, 23, 25, 14, 14, 22, 21, 12, 11, 10, 12, 17, 19, 23, 25, 14, 14, 22, 21, 12, 11, 10]
        case .road, .balaton, .budapest, .pool, .lake, .tri, .plates, .bar, .mat: []
        }
    }

    /// The profile in the colour of the sport the picture stands for: rides and
    /// multisport violet, runs orange, as in the approved screens.
    var terrainColor: Color {
        switch self {
        case .alps, .leadville, .ride, .dolomites, .valley, .roth: Color(light: 0xA8A1F2, dark: 0xA8A1F2)
        default: Color(light: 0xE08A45, dark: 0xE08A45)
        }
    }

    @MainActor private static let cache = NSCache<NSString, UIImage>()

    @MainActor var image: UIImage? {
        if let kept = Self.cache.object(forKey: rawValue as NSString) { return kept }
        guard let url = Bundle.main.url(forResource: "plan-" + rawValue, withExtension: "webp"),
              let image = UIImage(contentsOfFile: url.path) else { return nil }
        Self.cache.setObject(image, forKey: rawValue as NSString)
        return image
    }
}

/// A plan or a race on its picture: the name in white serif, a line under it
/// and, on the big one, a line above. Grows with the text.
struct PlanPhoto: View {
    /// Where it stands: a goal to choose, a card in a list, the narrow card on
    /// top of a list (your own race), the picture on top of a page or the
    /// running plan on Training (approved look-training).
    enum Style { case goal, card, own, hero, running }

    let picture: PlanPicture
    let title: String
    var subtitle: String? = nil
    /// "STARTS MON, OCT 12", or "Current goal".
    var top: String? = nil
    var badge: String? = nil
    /// A plan of Aurin Pro: said on its card.
    var pro: Bool? = nil
    var style: Style = .card
    /// The running plan's weeks, a bar each: "done", "now" or "next".
    var weeks: [String] = []
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Spacer(minLength: 0)
            if let top {
                Text(verbatim: capitals ? top.uppercased(with: Fmt.locale) : top)
                    .font(.footnote.weight(.semibold)).tracking(capitals ? 0.8 : 0)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text(verbatim: title).font(Typo.heading(titleSize, relativeTo: .title)).lineLimit(3).minimumScaleFactor(0.75)
                .fixedSize(horizontal: false, vertical: true)
            if let subtitle {
                Text(verbatim: subtitle).font(style == .goal ? Typo.body : .footnote.weight(.medium))
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            if !weeks.isEmpty {
                HStack(spacing: weeks.count > 16 ? 2 : 4) {
                    ForEach(Array(weeks.enumerated()), id: \.offset) { _, state in
                        Capsule().fill(Self.week(state)).frame(height: 4)
                    }
                }
                .padding(.top, 10).padding(.bottom, 4)
                .accessibilityHidden(true)
            }
        }
        .foregroundStyle(Color(light: 0xFFFAF0, dark: 0xFFFAF0))
        .shadow(color: .black.opacity(0.6), radius: 2.5, y: 1)
        .padding(.leading, style == .goal ? 34 : 16).padding(.trailing, 16)
        .padding(.top, 14).padding(.bottom, style == .goal ? 42 : terrain.isEmpty ? 15 : 24)
        .frame(maxWidth: .infinity, minHeight: height, alignment: .bottomLeading)
        .background { backdrop }
        .overlay(alignment: .topTrailing) {
            HStack(spacing: 6) {
                if let badge {
                    Text(verbatim: badge).font(.footnote.weight(.semibold)).foregroundStyle(Color(light: 0x164A38, dark: 0x164A38))
                        .padding(.horizontal, 11).frame(minHeight: 26)
                        .background(Color(light: 0xFFFEFA, dark: 0xFFFEFA), in: Capsule())
                }
                if let pro { PlanBadge(pro: pro).background(Color(light: 0xFFFEFA, dark: 0x26292D), in: RoundedRectangle(cornerRadius: 8, style: .continuous)) }
            }
            .padding(12)
        }
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay {
            // A dark picture on the dark page needs its edge.
            if scheme == .dark { RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(.white.opacity(0.16), lineWidth: 1) }
        }
        .contentShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private var capitals: Bool { style == .hero || style == .running }

    /// Done amber, the current one white, the rest pale.
    private static func week(_ state: String) -> Color {
        switch state {
        case "done": Color(light: 0xF3BE81, dark: 0xF3BE81)
        case "now": .white
        default: .white.opacity(0.34)
        }
    }

    private var terrain: [CGFloat] { style == .goal ? [] : picture.terrain }
    private var titleSize: CGFloat { style == .hero ? 36 : style == .own ? 26 : 30 }
    private var height: CGFloat {
        switch style {
        case .goal: 128
        case .card, .running: 156
        case .own: 94
        case .hero: 228
        }
    }

    private var backdrop: some View {
        let night = Color(light: 0x081513, dark: 0x081513)
        return ZStack {
            night
            // In a clear box: the picture fills it without making the card wider.
            Color.clear.overlay {
                if let image = picture.image { Image(uiImage: image).resizable().scaledToFill() }
            }
            .clipped()
            .brightness(scheme == .dark ? -0.06 : 0)
            LinearGradient(stops: [.init(color: night, location: 0.01), .init(color: night.opacity(0.81), location: 0.23), .init(color: night.opacity(0), location: 0.84)],
                           startPoint: .bottom, endPoint: .top)
            if style == .goal || style == .own {
                LinearGradient(stops: [.init(color: night.opacity(0.75), location: 0), .init(color: night.opacity(0.36), location: 0.62), .init(color: night.opacity(0), location: 1)],
                               startPoint: .leading, endPoint: .trailing)
            }
        }
        .overlay(alignment: .bottom) {
            if !terrain.isEmpty {
                ZStack {
                    TerrainShape(heights: terrain, closed: true).fill(picture.terrainColor.opacity(0.22))
                    TerrainShape(heights: terrain, closed: false).stroke(picture.terrainColor, style: StrokeStyle(lineWidth: 1.4, lineJoin: .round))
                }
                .frame(height: style == .hero ? 30 : style == .own ? 13 : 24)
            }
        }
        .accessibilityHidden(true)
    }
}

/// A height profile 0–44 across the whole width.
private struct TerrainShape: Shape {
    let heights: [CGFloat]
    let closed: Bool

    func path(in rect: CGRect) -> Path {
        var p = Path()
        guard heights.count > 1 else { return p }
        let points = heights.enumerated().map { i, h in
            CGPoint(x: rect.minX + rect.width * CGFloat(i) / CGFloat(heights.count - 1), y: rect.maxY - rect.height * h / 44)
        }
        p.addLines(points)
        if closed {
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            p.closeSubpath()
        }
        return p
    }
}

extension View {
    /// A page whose own first row holds its buttons (Close, Skip): the system's
    /// soft top edge would blur them.
    @ViewBuilder func crispTop() -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26, *) { scrollEdgeEffectHidden(true, for: .top) } else { self }
        #else
        self
        #endif
    }

    /// A page's one main button, always in reach at the bottom: the rows fade out under it.
    func pinnedButton<B: View>(@ViewBuilder _ button: () -> B) -> some View {
        let button = button()
        return safeAreaInset(edge: .bottom, spacing: 0) {
            button
                .padding(.horizontal, PageGrid.margin).padding(.top, 14).padding(.bottom, 10)
                .background {
                    LinearGradient(stops: [.init(color: Palette.background.opacity(0), location: 0), .init(color: Palette.background, location: 0.3)],
                                   startPoint: .top, endPoint: .bottom)
                        .ignoresSafeArea()
                }
        }
    }
}
