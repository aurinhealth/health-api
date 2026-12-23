import SwiftUI

/// The photographed bar or machine with its plates on (approved screen
/// training-weight): one photo per kind of equipment, the plates laid over it
/// from the same sheets. Drawn in a space of 384 × 257, y down.
/// Kilo plates only: the photos carry kilo numbers.
struct GearScene {
    enum Kind: Int, CaseIterable {
        case barbell, ez, trap, smith, hackSquat, legPress, pendulum, tBarRow, plateRow, beltSquat, machine, landmine
    }

    /// A plate on the sleeve; offset: how far it still is from its place while it slides on.
    struct Plate: Equatable {
        let kg: Double
        var offset: CGFloat = 0
    }

    static let size = CGSize(width: 384, height: 257)
    static let sizes: [Double] = [25, 20, 15, 10, 5, 2.5, 1.25]

    let kind: Kind
    let plates: [Plate]

    // MARK: Photos

    /// The photo sheets ("gear-<name>.jpg" in the app), each decoded once when first drawn.
    enum Sheet: String {
        case atlas, front, types, list, landmine, stack, db, kb, ball

        private static let atlasImage = load(.atlas), frontImage = load(.front), typesImage = load(.types)
        private static let listImage = load(.list), landmineImage = load(.landmine), stackImage = load(.stack)
        private static let dbImage = load(.db), kbImage = load(.kb), ballImage = load(.ball)

        var image: UIImage? {
            switch self {
            case .atlas: Self.atlasImage
            case .front: Self.frontImage
            case .types: Self.typesImage
            case .list: Self.listImage
            case .landmine: Self.landmineImage
            case .stack: Self.stackImage
            case .db: Self.dbImage
            case .kb: Self.kbImage
            case .ball: Self.ballImage
            }
        }

        private static func load(_ sheet: Sheet) -> UIImage? {
            Bundle.main.url(forResource: "gear-" + sheet.rawValue, withExtension: "jpg")
                .flatMap { UIImage(contentsOfFile: $0.path) }.map { $0.preparingForDisplay() ?? $0 }
        }
    }

    /// The part `source` (in the photo's pixels) of a photo, drawn into `target`.
    static func photo(_ sheet: Sheet, _ source: CGRect, in target: CGRect, _ ctx: CGContext) {
        guard let image = sheet.image, source.width > 0, source.height > 0 else { return }
        let x = target.width / source.width, y = target.height / source.height
        let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        ctx.saveGState()
        ctx.clip(to: target)
        image.draw(in: CGRect(x: target.minX - source.minX * x, y: target.minY - source.minY * y, width: pixels.width * x, height: pixels.height * y))
        ctx.restoreGState()
    }

    // MARK: Plates

    /// A numbered plate in the atlas: its rectangle, the hub's centre and the thickness of its edge.
    private struct Sprite {
        let rect: CGRect
        let hub: CGPoint
        let edge: CGFloat
        init(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ hubX: CGFloat, _ hubY: CGFloat, _ edge: CGFloat) {
            rect = CGRect(x: x, y: y, width: w, height: h)
            hub = CGPoint(x: hubX, y: hubY)
            self.edge = edge
        }
    }

    private static let sprites = [
        Sprite(1222, 705, 65, 101, 1263, 756, 17), Sprite(1290, 705, 59, 101, 1325, 756, 13),
        Sprite(1351, 705, 54, 101, 1383, 756, 11), Sprite(1408, 705, 50, 101, 1437, 756, 9),
        Sprite(1461, 721, 38, 72, 1482, 757, 6), Sprite(1503, 727, 33, 62, 1521, 758, 5),
        Sprite(1540, 730, 29, 56, 1556, 758, 4),
    ]

    private static func sprite(_ kg: Double) -> Sprite { sprites[sizes.firstIndex(of: kg) ?? sizes.count - 1] }

    /// A plate seen at an angle, its hub at the origin.
    private static func disc(_ kg: Double, scale: CGFloat, _ ctx: CGContext) {
        let s = sprite(kg), w = s.rect.width, h = s.rect.height
        let rx = (w - s.edge) / 2
        ctx.saveGState()
        ctx.scaleBy(x: scale, y: scale)
        ctx.translateBy(x: s.rect.minX - s.hub.x, y: s.rect.minY - s.hub.y)
        // Two half ellipses, the face and the back, joined by the edge.
        let outline = CGMutablePath()
        outline.addEllipse(in: CGRect(x: 0, y: 0, width: rx * 2, height: h))
        outline.addEllipse(in: CGRect(x: w - rx * 2, y: 0, width: rx * 2, height: h))
        outline.addRect(CGRect(x: rx, y: 0, width: max(0, w - rx * 2), height: h))
        ctx.addPath(outline)
        ctx.clip(using: .winding)
        photo(.atlas, s.rect, in: CGRect(x: 0, y: 0, width: w, height: h), ctx)
        ctx.restoreGState()
    }

    // MARK: Drawing

    func draw(in ctx: CGContext) {
        UIGraphicsPushContext(ctx)
        defer { UIGraphicsPopContext() }
        ctx.interpolationQuality = .high
        if let view = Self.views[kind] { drawPhoto(view, ctx) } else { drawTile(ctx) }
    }

    /// Machines from the atlas: the empty sleeve, the plates from its root outwards.
    private func drawTile(_ ctx: CGContext) {
        let axis = Self.axes[kind.rawValue], type = kind.rawValue
        let whole = CGRect(origin: .zero, size: Self.size)
        let slope = (axis.end - axis.y) / (axis.tip - axis.x)
        let tile = { () -> Void in
            if kind == .landmine {
                Sheet.landmine.image?.draw(in: whole)
            } else {
                let x: CGFloat = [12, 409, 806, 1203][type % 4], y: CGFloat = [12, 319, 626][type / 4]
                Self.photo(.atlas, CGRect(x: x + 1, y: y + 1, width: 382, height: 255), in: whole, ctx)
            }
        }
        tile()
        let step = { (kg: Double) in Self.sprite(kg).edge * 1.8 + (kg <= 5 ? 10 : 1) }
        let needed = plates.reduce(0) { $0 + step($1.kg) }
        let squeeze = min(1, (axis.tip - axis.x - 32) / max(1, needed))
        var x = axis.x
        for plate in plates {
            let scale = (kind == .landmine ? 1.79 : 2.06) + (x - axis.x) / 1500
            x += step(plate.kg) * squeeze
            let face = x + plate.offset, y = axis.y + (face - axis.x) * slope
            let half = Self.sprite(plate.kg).rect.height * scale * 0.43
            ctx.saveGState()
            ctx.setShadow(offset: CGSize(width: -5, height: 0), blur: 10, color: UIColor.black.withAlphaComponent(0.6).cgColor)
            ctx.setFillColor(UIColor.black.cgColor)
            ctx.fillEllipse(in: CGRect(x: face - 29, y: y - half, width: 42, height: half * 2))
            ctx.restoreGState()
            ctx.saveGState()
            ctx.translateBy(x: face, y: y)
            if kind == .landmine { ctx.rotate(by: atan(slope)) }
            Self.disc(plate.kg, scale: scale, ctx)
            ctx.restoreGState()
            guard face < axis.tip else { continue }
            // The chrome sleeve in front of this plate, from the empty photo again.
            let r = axis.r
            let sleeve = CGMutablePath()
            sleeve.move(to: CGPoint(x: face, y: y - r))
            sleeve.addLine(to: CGPoint(x: axis.tip, y: axis.end - r))
            sleeve.addLine(to: CGPoint(x: axis.tip + 21, y: axis.end - r))
            sleeve.addLine(to: CGPoint(x: axis.tip + 21, y: axis.end + r))
            sleeve.addLine(to: CGPoint(x: axis.tip, y: axis.end + r))
            sleeve.addLine(to: CGPoint(x: face, y: y + r))
            sleeve.addCurve(to: CGPoint(x: face, y: y - r), control1: CGPoint(x: face - r * 0.78, y: y + r), control2: CGPoint(x: face - r * 0.78, y: y - r))
            sleeve.closeSubpath()
            ctx.saveGState()
            ctx.addPath(sleeve)
            ctx.clip()
            tile()
            ctx.restoreGState()
        }
    }

    /// Bars and machines photographed with a 25 and a 5 on: those are taken
    /// off the photo where the load differs, the others laid on.
    private func drawPhoto(_ view: Shot, _ ctx: CGContext) {
        let k = CGSize(width: view.crop.width / Self.size.width, height: view.crop.height / Self.size.height)
        let bare = { Self.photo(view.sheet, view.crop, in: CGRect(origin: .zero, size: Self.size), ctx) }
        bare()
        let asPhotographed = plates.count > 1 && plates[0] == Plate(kg: 25) && plates[1] == Plate(kg: 5)
        for (side, s) in view.sleeves.enumerated() {
            let far = side == 1
            let dir: CGFloat = s.tip > s.root ? 1 : -1
            let at = { (x: CGFloat) in s.y + (x - s.outer) * s.slope }
            // The metal under the plates, in the light of the bare end of the sleeve.
            let metal = { (start: CGFloat) -> Void in
                guard (s.tip - start) * dir > 0 else { return }
                let r = s.r, length = abs(s.tip - start)
                let sample = s.tip - dir * (far ? 4 : r * 1.25)
                ctx.saveGState()
                ctx.concatenate(CGAffineTransform(a: dir, b: s.slope * dir, c: 0, d: 1, tx: start, ty: at(start)))
                let strip = CGRect(x: -r * 0.34, y: -r, width: length + r * 0.39, height: r * 2)
                ctx.addPath(CGPath(roundedRect: strip, cornerWidth: min(r * 0.34, strip.width / 2), cornerHeight: r * 0.34, transform: nil))
                ctx.clip()
                Self.photo(view.sheet, CGRect(x: view.crop.minX + (sample - 1) * k.width, y: view.crop.minY + (at(sample) - r) * k.height, width: 2 * k.width, height: 2 * r * k.height),
                          in: CGRect(x: -r * 0.34, y: -r, width: length + r * 0.4, height: 2 * r), ctx)
                ctx.restoreGState()
                let stop = dir > 0 ? max(start, far ? sample : s.outer + (kind == .hackSquat ? 2.6 : 1.6) * r) : min(start, s.outer - 1.6 * r)
                guard (s.tip - stop) * dir > 0 else { return }
                let end = s.tip + dir * r * 0.45
                ctx.saveGState()
                ctx.addLines(between: [CGPoint(x: stop, y: at(stop) - r), CGPoint(x: end, y: at(s.tip) - r), CGPoint(x: end, y: at(s.tip) + r), CGPoint(x: stop, y: at(stop) + r)])
                ctx.clip()
                bare()
                ctx.restoreGState()
            }
            if !asPhotographed {
                Self.photo(view.sheet, CGRect(x: view.crop.minX + s.background * k.width, y: view.crop.minY, width: 2, height: view.crop.height),
                          in: CGRect(x: s.left, y: 0, width: s.right - s.left, height: Self.size.height), ctx)
                metal(s.root)
            }
            var hub = s.root
            for (i, plate) in plates.enumerated() {
                let own = (i == 0 && plate.kg == 25) || (i == 1 && plate.kg == 5 && plates[0].kg == 25)
                let step = (Self.sprite(plate.kg).edge + 5) * s.height / 130
                hub = own ? (i == 0 ? s.inner : s.outer) : hub + dir * min(step, abs(s.tip - hub) * 0.5)
                if asPhotographed, i < 2 { continue }
                let face = hub + dir * plate.offset
                ctx.saveGState()
                if own {
                    ctx.translateBy(x: face - hub, y: at(face) - at(hub))
                    if far {
                        ctx.addEllipse(in: i == 0 ? CGRect(x: s.inner + 1 - 29, y: at(s.inner) - s.height * 0.5, width: 58, height: s.height)
                                                  : CGRect(x: s.outer - 15, y: at(s.outer) - s.height * 0.44, width: 30, height: s.height * 0.88))
                    } else {
                        ctx.addPath(GearOutline.path(view.outlines[i]))
                    }
                    ctx.clip()
                    bare()
                    if i == 0, !far { redFace(s, width: view.faceWidth, dir: dir, y: at(s.inner), ctx) }
                } else {
                    ctx.translateBy(x: face, y: at(face))
                    ctx.setShadow(offset: CGSize(width: -dir * 4, height: 0), blur: 9, color: UIColor.black.withAlphaComponent(0.6).cgColor)
                    // The layer casts one shadow, of the whole plate.
                    ctx.beginTransparencyLayer(auxiliaryInfo: nil)
                    ctx.scaleBy(x: dir * (kind == .smith ? 0.62 : 0.87), y: 1)
                    Self.disc(plate.kg, scale: s.height / 101, ctx)
                    ctx.endTransparencyLayer()
                }
                ctx.restoreGState()
                if !far { metal(face) }
            }
            if far, let frame = view.frame {
                // The bar's frame is in front of the far plates.
                ctx.saveGState()
                ctx.addPath(GearOutline.path(frame))
                ctx.clip()
                bare()
                ctx.restoreGState()
            }
        }
    }

    /// The part of the red plate's face the small silver one hides in the photo.
    private func redFace(_ s: Sleeve, width: CGFloat, dir: CGFloat, y: CGFloat, _ ctx: CGContext) {
        let radius = s.height * 0.49
        let colors = [0x421a16, 0x8c342d, 0xb55147, 0x9a372e, 0xbe544a, 0xdf7767, 0xe58071, 0xa84338, 0xd66859].map { (hex: Int) in
            UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1).cgColor
        }
        ctx.saveGState()
        ctx.translateBy(x: s.inner, y: y)
        ctx.scaleBy(x: dir * width / radius, y: 1)
        ctx.saveGState()
        ctx.addEllipse(in: CGRect(x: -radius, y: -radius, width: radius * 2, height: radius * 2))
        ctx.clip()
        if let shade = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors as CFArray, locations: (0...8).map { CGFloat($0) / 8 }) {
            ctx.drawRadialGradient(shade, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: radius, options: [])
        }
        ctx.restoreGState()
        ctx.setStrokeColor(UIColor(red: 1, green: 204 / 255, blue: 174 / 255, alpha: 0.38).cgColor)
        ctx.setLineWidth(1.6)
        for share in [0.31, 0.81, 0.95] {
            // The upper half, where the light falls.
            ctx.addArc(center: .zero, radius: radius * share, startAngle: .pi, endAngle: .pi * 2, clockwise: false)
            ctx.strokePath()
        }
        ctx.restoreGState()
    }
}

/// The equipment with its plates; a plate put on slides in from the end of the
/// sleeve, one taken off slides out.
struct GearSceneView: View {
    let kind: GearScene.Kind
    /// From the inside out, in kilos.
    let plates: [Double]
    @State private var shown: [Double]
    @State private var before: [Double] = []
    @State private var started: Date?
    @Environment(\.accessibilityReduceMotion) private var still

    init(kind: GearScene.Kind, plates: [Double]) {
        self.kind = kind
        self.plates = plates
        _shown = State(initialValue: plates)
    }

    var body: some View {
        TimelineView(.animation(paused: started == nil)) { context in
            let loaded = Self.loading(from: before, to: shown, after: started.map { context.date.timeIntervalSince($0) })
            Canvas { graphics, size in
                // From edge to edge; in a lower space (the number keys) smaller, from the left
                // edge. The plates fill 86 % of the photo's height, the rest may be cut.
                let scale = min(size.width / GearScene.size.width, size.height / (GearScene.size.height * 0.86))
                let width = GearScene.size.width * scale
                var scene = graphics
                scene.translateBy(x: 0, y: (size.height - GearScene.size.height * scale) / 2)
                scene.scaleBy(x: scale, y: scale)
                scene.withCGContext { GearScene(kind: kind, plates: loaded).draw(in: $0) }
                guard width < size.width - 1 else { return }
                // No hard edge where the photo ends.
                graphics.blendMode = .destinationOut
                graphics.fill(Path(CGRect(x: width * 0.85, y: 0, width: width * 0.15 + 1, height: size.height)),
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
            try? await Task.sleep(for: .seconds(0.5))
            if !Task.isCancelled { started = nil }
        }
        .accessibilityHidden(true)
    }

    /// The plates `after` seconds into a change: the ones both loads share stay,
    /// the old rest slides out first, then the new one in.
    static func loading(from old: [Double], to new: [Double], after: TimeInterval?) -> [GearScene.Plate] {
        let same = zip(old, new).prefix { $0 == $1 }.count
        let out = old.count > same, coming = new.count > same
        guard let after, out || coming else { return new.map { GearScene.Plate(kg: $0) } }
        let part = max(0, after) / (out && coming ? 0.43 : 0.33)
        guard part < 1 else { return new.map { GearScene.Plate(kg: $0) } }
        let leaving = out && (!coming || part < 0.5)
        let share = out && coming ? (leaving ? part * 2 : part * 2 - 1) : part
        let way = leaving ? share * share : pow(1 - share, 3)
        return (leaving ? old : new).enumerated().map { at, kg in
            GearScene.Plate(kg: kg, offset: at < same ? 0 : CGFloat(way) * CGFloat(315 + (at - same) * 26))
        }
    }
}

// MARK: - Where things are in the photos

extension GearScene {
    /// Atlas tiles: the sleeve's root, tip and visible radius.
    fileprivate struct Axis {
        let x, y, tip, end, r: CGFloat
        init(_ x: CGFloat, _ y: CGFloat, _ tip: CGFloat, _ end: CGFloat, _ r: CGFloat) { (self.x, self.y, self.tip, self.end, self.r) = (x, y, tip, end, r) }
    }

    fileprivate static let axes = [
        Axis(128, 114, 311, 155, 25), Axis(160, 114, 306, 147, 26), Axis(135, 130, 314, 159, 22), Axis(139, 122, 309, 153, 19),
        Axis(169, 119, 297, 162, 14), Axis(143, 107, 305, 150, 16), Axis(161, 118, 307, 154, 16), Axis(162, 122, 312, 162, 16),
        Axis(144, 122, 320, 150, 22), Axis(161, 113, 296, 163, 15), Axis(120, 116, 303, 160, 24), Axis(205, 130, 331, 96, 17),
    ]

    /// Photographs: the sleeve's root, the hubs of the red and the outer plate,
    /// the tip, the hub's height and slope, the sleeve's radius, the plate's
    /// height, a column of clean background and what it covers.
    fileprivate struct Sleeve {
        let root, inner, outer, tip, y, slope, r, height, background, left, right: CGFloat
        init(_ v: [CGFloat]) {
            (root, inner, outer, tip, y, slope) = (v[0], v[1], v[2], v[3], v[4], v[5])
            (r, height, background, left, right) = (v[6], v[7], v[8], v[9], v[10])
        }
    }

    fileprivate struct Shot {
        let sheet: Sheet
        let crop: CGRect
        let sleeves: [Sleeve]
        /// The red and the outer plate of the near end.
        let outlines: [String]
        /// Half the width of the red plate's face.
        let faceWidth: CGFloat
        var frame: String? = nil
    }

    fileprivate static let views: [Kind: Shot] = [
        .barbell: Shot(sheet: .front, crop: CGRect(x: 602, y: 282, width: 532, height: 296),
                       sleeves: [Sleeve([126, 195, 231, 313, 126, 0, 11, 190, 340, 127, 318])],
                       outlines: ["M128 126Q128 28 185 30C253 21 255 223 188 222Q128 224 128 126", "M200 126C200 46 256 49 256 126C256 203 200 208 200 126"], faceWidth: 58),
        .ez: Shot(sheet: .types, crop: CGRect(x: 29, y: 238, width: 363, height: 202),
                  sleeves: [Sleeve([111, 82, 64, 27, 136, 0, 9, 117, 6, 21, 111]), Sleeve([278, 305, 330, 358, 132, -0.02, 5, 100, 370, 278, 360])],
                  outlines: ["M64 78Q110 69 111 135Q112 201 66 194Q31 137 64 78", "M48 136C48 70 90 72 90 136C90 200 48 201 48 136"], faceWidth: 35,
                  frame: "M276 125L307 132L307 138L276 135Z"),
        .trap: Shot(sheet: .types, crop: CGRect(x: 422, y: 238, width: 363, height: 202),
                    sleeves: [Sleeve([120, 87, 68, 33, 153, -0.2, 8, 129, 9, 27, 121]), Sleeve([265, 294, 322, 350, 100, -0.2, 5, 114, 366, 264, 355])],
                    outlines: ["M61 91Q106 53 118 140Q130 227 78 210Q45 194 61 91", "M54 155C47 83 92 85 98 148C104 211 60 218 54 155"], faceWidth: 37,
                    frame: "M262 88L276 97L276 106L294 102L294 110L277 116L271 135L262 135Z"),
        .smith: Shot(sheet: .types, crop: CGRect(x: 815, y: 238, width: 363, height: 202),
                     sleeves: [Sleeve([217, 252, 282, 348, 134, 0, 14, 183, 371, 219, 355])],
                     outlines: ["M220 134Q220 42 247 42L261 42C294 42 294 225 261 225L247 225Q220 225 220 134", "M264 134C264 53 300 53 300 134C300 215 264 216 264 134"], faceWidth: 36),
        .hackSquat: Shot(sheet: .list, crop: CGRect(x: 970, y: 222, width: 291, height: 140),
                         sleeves: [Sleeve([110, 183, 218, 305, 140, 0.135, 20, 248, 323, 110, 319])],
                         outlines: ["M110 137C109 62 144 6 198 9C300 8 285 257 193 257Q111 257 110 137", "M178 138C179 39 259 36 259 138C259 240 178 242 178 138"], faceWidth: 72),
        .machine: Shot(sheet: .list, crop: CGRect(x: 1286, y: 222, width: 290, height: 137),
                       sleeves: [Sleeve([116, 155, 183, 294, 142, 0.185, 30, 188, 340, 116, 309])],
                       outlines: ["M117 142C117 69 140 30 180 40C240 40 222 232 166 229Q112 225 117 142", "M150 140C153 50 222 49 215 147C208 245 145 222 150 140"], faceWidth: 66),
    ]
}

/// The few path letters the outlines above use (M, L, Q, C, Z, absolute).
enum GearOutline {
    static func path(_ text: String) -> CGPath {
        let path = CGMutablePath()
        var letter: Character = " ", number = "", values: [CGFloat] = []
        func take() {
            if let value = Double(number) { values.append(CGFloat(value)) }
            number = ""
        }
        func close() {
            take()
            let p = stride(from: 0, to: values.count - 1, by: 2).map { CGPoint(x: values[$0], y: values[$0 + 1]) }
            switch (letter, p.count) {
            case ("M", 1): path.move(to: p[0])
            case ("L", 1): path.addLine(to: p[0])
            case ("Q", 2): path.addQuadCurve(to: p[1], control: p[0])
            case ("C", 3): path.addCurve(to: p[2], control1: p[0], control2: p[1])
            case ("Z", 0): path.closeSubpath()
            default: break
            }
            values = []
        }
        for character in text {
            if character.isLetter { close(); letter = character } else if character == " " { take() } else { number.append(character) }
        }
        close()
        return path
    }
}
