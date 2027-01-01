import SwiftUI

/// The bar or machine with its plates on (approved screen training-gear-3d):
/// one picture per kind of equipment, every plate its own picture laid over it,
/// all rendered from the same 3D models. Drawn in a space of 1152 × 771, y down;
/// lengths along the sleeve are in metres, as in the models.
struct GearScene {
    enum Kind: String, CaseIterable {
        case barbell, ez, trap, smith, hackSquat = "hack", legPress = "leg", pendulum = "pend", tBarRow = "tbar"
        case plateRow = "row", beltSquat = "belt", machine = "mach", landmine = "land"

        /// Seen whole, with plates on both ends.
        var bothEnds: Bool { self == .ez || self == .trap }

        /// How far a plate slides, metres.
        var travel: Double { bothEnds ? 0.62 : 0.72 }

        fileprivate var camera: Camera {
            switch self {
            case .ez: Camera(name: "ez", width: 1.2, rise: 5, root: 0.40, sleeve: 0.20)
            case .trap: Camera(name: "trap", width: 1.3, rise: 13, root: 0.40, sleeve: 0.25)
            case .landmine: Camera(name: "land", width: 0.95, x: 0.06, y: 0.02, rise: 5, root: 0, sleeve: 0.415, tilt: -17)
            default: Camera(name: "main", width: 0.86, x: 0.13, rise: 5, root: 0, sleeve: 0.415)
            }
        }
    }

    /// A plate in the chosen unit; offset: how far (m) it still is from its place while it slides.
    struct Plate: Equatable {
        let weight: Double
        var offset: Double = 0
    }

    static let size = CGSize(width: 1152, height: 771)

    let kind: Kind
    /// From the inside out.
    let plates: [Plate]
    let pounds: Bool

    // MARK: Plates

    /// The kilo plate of the same place and colour (45 lb as 25 kg).
    private func look(_ weight: Double) -> Double {
        guard pounds else { return weight }
        return [45: 25, 35: 20, 25: 15, 10: 10, 5: 5, 2.5: 2.5][weight] ?? 1.25
    }

    /// Its thickness in metres and its colour, which the chrome in front of it mirrors.
    private func body(_ weight: Double) -> (thick: Double, color: Color) {
        switch look(weight) {
        case 25: (0.064, Color(red: 0.769, green: 0.2, blue: 0.173))
        case 20: (0.055, Color(red: 0.122, green: 0.373, blue: 0.682))
        case 15: (0.047, Color(red: 0.886, green: 0.71, blue: 0.11))
        case 10: (0.037, Color(red: 0.184, green: 0.58, blue: 0.278))
        case 5: (0.030, Color(red: 0.91, green: 0.91, blue: 0.886))
        case 2.5: (0.024, Color(red: 0.333, green: 0.345, blue: 0.353))
        default: (0.018, Color(red: 0.682, green: 0.69, blue: 0.698))
        }
    }

    /// Where each plate starts on the sleeve. More than it holds: closer together, so the last
    /// one stays on; they close up as it slides in, not at once.
    func places() -> [Double] {
        let sleeve = kind.camera.sleeve
        let thick = plates.map { body($0.weight).thick }
        var squeeze = 1.0, before = 0.0
        for (at, plate) in plates.enumerated() {
            let fit: Double = min(1, (sleeve - 0.02 - thick[at]) / max(0.001, before))
            let near: Double = max(0, 1 - plate.offset / kind.travel)
            squeeze += (fit - squeeze) * near
            before += thick[at] + 0.0015
        }
        var x = 0.0
        return thick.map { one in
            defer { x += (one + 0.0015) * squeeze }
            return x
        }
    }

    // MARK: Drawing

    @MainActor func draw(in graphics: GraphicsContext) {
        // Its own layer: the plates' shadows fall only on what is drawn here.
        graphics.drawLayer { layer in
            let camera = kind.camera
            GearPicture.draw(kind.rawValue + "-bg", in: layer)
            let all = zip(plates, places()).map { (weight: $0.weight, x: $1 + $0.offset) }
            if kind.bothEnds {
                for plate in all.reversed() {
                    let inner = -(camera.root + plate.x)
                    draw(plate.weight, at: inner - body(plate.weight).thick - camera.root,
                         sleeve: max(inner, -(camera.root + camera.sleeve)), to: -camera.root, shadow: false, camera, layer)
                }
                // The bar's frame is in front of the far plates.
                GearPicture.draw(kind.rawValue + "-fr", in: layer)
            }
            for plate in all {
                draw(plate.weight, at: plate.x, sleeve: camera.root + plate.x + body(plate.weight).thick, to: camera.root + camera.sleeve,
                     shadow: plate.x < camera.sleeve + 0.02, camera, layer)
            }
        }
    }

    /// One plate and, in front of it, the piece of the sleeve from `start` to `end`.
    @MainActor private func draw(_ weight: Double, at x: Double, sleeve start: Double, to end: Double, shadow: Bool, _ camera: Camera, _ layer: GraphicsContext) {
        let zero = camera.point(0), here = camera.point(x)
        let move = CGSize(width: here.x - zero.x, height: here.y - zero.y)
        let name = GearPicture.plate(camera.name, weight, pounds: pounds)
        if shadow { GearPicture.drawShadow(name, moved: move, in: layer) }
        GearPicture.draw(name, moved: move, in: layer)
        guard end - start > 0.002 else { return }
        var metal = layer
        metal.clip(to: camera.sleevePath(from: start, to: end))
        GearPicture.draw(kind.rawValue + "-bg", in: metal)
        let whole = Path(CGRect(origin: .zero, size: Self.size))
        let from = camera.point(start), color = body(weight).color
        var tint = metal
        tint.blendMode = .multiply
        tint.fill(whole, with: .linearGradient(Gradient(stops: [.init(color: color.opacity(0.55), location: 0), .init(color: color.opacity(0.31), location: 0.75),
                                                                .init(color: color.opacity(0), location: 1)]),
                                               startPoint: from, endPoint: camera.point(min(end, start + 0.11))))
        metal.fill(whole, with: .linearGradient(Gradient(colors: [.black.opacity(0.45), .black.opacity(0)]), startPoint: from, endPoint: camera.point(start + 0.016)))
    }

    /// How the models were photographed: straight lines stay parallel, so a
    /// plate moves along the sleeve without changing its picture.
    fileprivate struct Camera {
        let name: String
        /// The width of the picture and its middle, in metres.
        let width: Double
        var x = 0.0
        var y = 0.0
        /// Degrees above the bar.
        let rise: Double
        /// Where the sleeve starts and how long it is.
        let root: Double
        let sleeve: Double
        /// Degrees the bar leans (landmine).
        var tilt = 0.0

        func point(_ along: Double, _ side: Double = 0, _ up: Double = 0) -> CGPoint {
            let turn = 33 * Double.pi / 180, rise = self.rise * .pi / 180, tilt = self.tilt * .pi / 180
            let scale = Double(GearScene.size.width) / width
            let a = along * cos(tilt) + up * sin(tilt), c = up * cos(tilt) - along * sin(tilt)
            let across = a * cos(turn) + side * sin(turn)
            let high = -a * sin(turn) * sin(rise) + side * cos(turn) * sin(rise) + c * cos(rise)
            let right: Double = (across - x) * scale, above: Double = (high - y) * scale
            return CGPoint(x: GearScene.size.width / 2 + CGFloat(right), y: GearScene.size.height / 2 - CGFloat(above))
        }

        /// The outline of the round sleeve between two places on it.
        func sleevePath(from start: Double, to end: Double) -> Path {
            let radius = 0.0247
            let points = [start, end].flatMap { at in
                (0..<48).map { step in
                    let turn = Double(step) / 48 * 2 * .pi
                    return point(at, radius * cos(turn), radius * sin(turn))
                }
            }
            .sorted { ($0.x, $0.y) < ($1.x, $1.y) }
            // The two rings and what lies between them: their convex hull.
            func half(_ points: [CGPoint]) -> [CGPoint] {
                var hull: [CGPoint] = []
                for p in points {
                    while hull.count > 1 {
                        let a = hull[hull.count - 2], b = hull[hull.count - 1]
                        guard (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 0 else { break }
                        hull.removeLast()
                    }
                    hull.append(p)
                }
                return hull.dropLast()
            }
            var path = Path()
            path.addLines(half(points) + half(points.reversed()))
            path.closeSubpath()
            return path
        }
    }
}

/// The pictures of the equipment, Resources/Gear/gear-<name>.webp, each decoded
/// once when first drawn.
@MainActor enum GearPicture {
    /// Room for one bar with all its plates, not for the whole rack.
    private static let kept = {
        let cache = NSCache<NSString, UIImage>()
        cache.countLimit = 24
        return cache
    }()
    private static let shadows = NSCache<NSString, UIImage>()

    static func plate(_ camera: String, _ weight: Double, pounds: Bool) -> String { camera + (pounds ? "-lb" : "-kg") + number(weight) }
    static func chip(_ weight: Double, pounds: Bool) -> String { "chip-" + (pounds ? "lb" : "kg") + number(weight) }
    /// The dumbbell nearest in size: models from 2 to 40 kg by two.
    static func dumbbell(kilos: Double) -> String { "db\(Int(max(2, min(40, (kilos / 2).rounded() * 2))))" }

    /// "2_5" in the name of a file.
    private static func number(_ weight: Double) -> String {
        weight == weight.rounded() ? String(Int(weight)) : String(weight).replacingOccurrences(of: ".", with: "_")
    }

    static func load(_ name: String) -> UIImage? {
        #if os(watchOS)
        return W.picture("gear-" + name)
        #else
        let image = Bundle.main.url(forResource: "gear-" + name, withExtension: "webp").flatMap { UIImage(contentsOfFile: $0.path) }
        return image.map { $0.preparingForDisplay() ?? $0 }
        #endif
    }

    static func image(_ name: String) -> UIImage? {
        if let image = kept.object(forKey: name as NSString) { return image }
        guard let image = load(name) else { return nil }
        kept.setObject(image, forKey: name as NSString)
        return image
    }

    /// Drawn where it lies in its scene.
    static func draw(_ name: String, moved: CGSize = .zero, in graphics: GraphicsContext) {
        guard let place = GearSprites.places[name], let image = image(name) else { return }
        graphics.draw(Image(uiImage: image), in: place.offsetBy(dx: moved.width, dy: moved.height))
    }

    /// The soft shadow of a plate on the equipment behind it. Blurred once,
    /// small, then only moved: a blur in every frame of the slide costs too much.
    static func drawShadow(_ name: String, moved: CGSize, in graphics: GraphicsContext) {
        guard let place = GearSprites.places[name] else { return }
        let share: CGFloat = 0.25, room: CGFloat = 40
        if shadows.object(forKey: name as NSString) == nil, let picture = image(name) {
            let size = CGSize(width: (place.width + room * 2) * share, height: (place.height + room * 2) * share)
            // Only the shadow is wanted: the plate itself is drawn outside the picture.
            func cast(_ context: CGContext) {
                context.setShadow(offset: CGSize(width: size.width * 2, height: 0), blur: 26 * share, color: UIColor.black.withAlphaComponent(0.55).cgColor)
                picture.draw(in: CGRect(x: room * share - size.width * 2, y: room * share, width: place.width * share, height: place.height * share))
            }
            #if os(watchOS)
            // No image renderer on the watch.
            UIGraphicsBeginImageContextWithOptions(size, false, 1)
            defer { UIGraphicsEndImageContext() }
            guard let context = UIGraphicsGetCurrentContext() else { return }
            cast(context)
            guard let shadow = UIGraphicsGetImageFromCurrentImageContext() else { return }
            #else
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let shadow = UIGraphicsImageRenderer(size: size, format: format).image { cast($0.cgContext) }
            #endif
            shadows.setObject(shadow, forKey: name as NSString)
        }
        guard let shadow = shadows.object(forKey: name as NSString) else { return }
        var behind = graphics
        behind.blendMode = .sourceAtop
        behind.draw(Image(uiImage: shadow), in: place.insetBy(dx: -room, dy: -room).offsetBy(dx: moved.width + 5, dy: moved.height + 9))
    }

    /// All a kind of equipment can show, before the first plate slides.
    static func prepare(_ kind: GearScene.Kind, plates: [Double], pounds: Bool) async {
        for weight in plates {
            guard !Task.isCancelled else { return }
            _ = image(plate(kind.cameraName, weight, pounds: pounds))
            await Task.yield()
        }
    }
}

extension GearScene.Kind {
    var cameraName: String { camera.name }
}

/// The equipment with its plates; a plate put on slides in from the end of the
/// sleeve, one taken off slides out.
struct GearSceneView: View {
    let kind: GearScene.Kind
    /// From the inside out, in the chosen unit.
    let plates: [Double]
    let pounds: Bool
    @State private var shown: [Double]
    @State private var before: [Double] = []
    @State private var started: Date?
    @Environment(\.accessibilityReduceMotion) private var still

    init(kind: GearScene.Kind, plates: [Double], pounds: Bool = false) {
        self.kind = kind
        self.plates = plates
        self.pounds = pounds
        _shown = State(initialValue: plates)
    }

    var body: some View {
        TimelineView(.animation(paused: started == nil)) { context in
            let loaded = Self.loading(from: before, to: shown, after: started.map { context.date.timeIntervalSince($0) }, travel: kind.travel)
            Canvas { graphics, size in
                // From edge to edge; in a lower space (the number keys) smaller, from the left
                // edge. The plates fill 86 % of the picture's height, the rest may be cut.
                let scale = min(size.width / GearScene.size.width, size.height / (GearScene.size.height * 0.86))
                let width = GearScene.size.width * scale
                var scene = graphics
                scene.translateBy(x: 0, y: (size.height - GearScene.size.height * scale) / 2)
                scene.scaleBy(x: scale, y: scale)
                GearScene(kind: kind, plates: loaded, pounds: pounds).draw(in: scene)
                guard width < size.width - 1 else { return }
                // No hard edge where the picture ends.
                var edge = graphics
                edge.blendMode = .destinationOut
                edge.fill(Path(CGRect(x: width * 0.85, y: 0, width: width * 0.15 + 1, height: size.height)),
                          with: .linearGradient(Gradient(colors: [.clear, .black]), startPoint: CGPoint(x: width * 0.85, y: 0), endPoint: CGPoint(x: width, y: 0)))
            }
        }
        .onChange(of: plates) { old, new in
            before = old
            shown = new
            started = still ? nil : Date()
        }
        .task(id: started) {
            guard started != nil else { return }
            try? await Task.sleep(for: .seconds(Self.length(from: before, to: shown) + 0.05))
            if !Task.isCancelled { started = nil }
        }
        .task(id: kind) { await GearPicture.prepare(kind, plates: pounds ? PlateLoad.lbSizes : PlateLoad.kgSizes, pounds: pounds) }
        .accessibilityHidden(true)
    }

    // MARK: Loading

    /// Seconds: a plate slides on in `on` and off in `off`, the next one starts `onGap` and `offGap` later.
    private static let on = 0.43, off = 0.30, onGap = 0.17, offGap = 0.09

    private static func same(_ old: [Double], _ new: [Double]) -> Int { zip(old, new).prefix { $0 == $1 }.count }
    private static func leaving(_ count: Int) -> Double { count > 0 ? off + offGap * Double(count - 1) : 0 }

    static func length(from old: [Double], to new: [Double]) -> Double {
        let kept = same(old, new), coming = new.count - kept
        return leaving(old.count - kept) + (coming > 0 ? on + onGap * Double(coming - 1) : 0)
    }

    /// The plates `after` seconds into a change: the ones both loads share stay,
    /// the old rest slides out from the outer one, then the new ones in from the inner one.
    static func loading(from old: [Double], to new: [Double], after: TimeInterval?, travel: Double = 0.72) -> [GearScene.Plate] {
        guard let after, after < length(from: old, to: new) else { return new.map { GearScene.Plate(weight: $0) } }
        let kept = same(old, new), out = old.count - kept, first = leaving(out)
        if after < first {
            return old.enumerated().map { at, weight in
                guard at >= kept else { return GearScene.Plate(weight: weight) }
                let part = max(0, min(1, (after - offGap * Double(old.count - 1 - at)) / off))
                return GearScene.Plate(weight: weight, offset: part * part * travel)
            }
        }
        return new.enumerated().compactMap { at, weight in
            guard at >= kept else { return GearScene.Plate(weight: weight) }
            let part = min(1, (after - first - onGap * Double(at - kept)) / on)
            guard part > 0 else { return nil }
            return GearScene.Plate(weight: weight, offset: pow(1 - part, 3) * (travel + Double(at - kept) * 0.05))
        }
    }
}
