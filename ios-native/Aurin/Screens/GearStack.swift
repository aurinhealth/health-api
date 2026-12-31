import SwiftUI

/// The pin weight stack as rendered from the 3D model (approved screen
/// training-gear-hand). The pin pulls out, goes into the plate picked and the
/// chosen plates lift off the rest.
struct GearStackView: View {
    let pin: Int
    let count: Int
    /// While the finger moves the pin, the stack follows it without the pin's own move.
    let dragging: Bool
    /// How far the finger is from where it started; 0 when not dragging.
    let travel: CGFloat
    /// The number on a plate, 0 the top one.
    let number: (Int) -> String
    let unit: String
    let pick: (Int) -> Void

    @State private var pose: Pose
    @State private var move: Move?
    @State private var height: CGFloat = 0
    @State private var width: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var still

    init(pin: Int, count: Int, dragging: Bool, travel: CGFloat, number: @escaping (Int) -> String, unit: String, pick: @escaping (Int) -> Void) {
        self.pin = pin
        self.count = count
        self.dragging = dragging
        self.travel = travel
        self.number = number
        self.unit = unit
        self.pick = pick
        _pose = State(initialValue: Pose(pin: pin, view: CGFloat(max(2, pin))))
    }

    /// Which plate the pin is in, the plate in the middle of the view, how far
    /// the pin is out (0 to 1) and how far the plates are lifted (0 to 1).
    struct Pose: Equatable {
        var pin: Int
        var view: CGFloat
        var out: CGFloat = 0
        var lift: CGFloat = 1
    }

    struct Move: Equatable {
        let from: Pose
        let pin: Int
        let view: CGFloat
        /// After a drag the pin is by its plate already: it only goes in.
        let settles: Bool
        let started: Date

        private static let pull = 0.19
        var length: Double { settles ? 0.34 : Self.pull + 0.56 }

        func pose(after: Double) -> Pose {
            let ease = { (part: Double) in CGFloat(1 - pow(1 - max(0, min(1, part)), 3)) }
            var pose = from
            if settles {
                let part = after / length
                pose.pin = pin
                pose.view += (view - from.view) * ease(part)
                pose.out *= 1 - ease(part * 2)
                pose.lift = from.lift + (1 - from.lift) * ease(part * 2 - 1)
                return pose
            }
            if after < Self.pull {
                let part = CGFloat(max(0, after / Self.pull))
                pose.out += (1 - from.out) * part * part
                pose.lift *= 1 - part
                return pose
            }
            let part = min(1, (after - Self.pull) / 0.56), slide = min(1, part / 0.5)
            pose.pin = pin
            let eased: Double
            if slide < 0.5 { eased = 4 * pow(slide, 3) } else { eased = 1 - pow(2 - 2 * slide, 3) / 2 }
            pose.view += (view - from.view) * CGFloat(eased)
            pose.out = 1 - ease((part - 0.12) / 0.48)
            pose.lift = ease((part - 0.6) / 0.4)
            return pose
        }
    }

    private struct Hold: Equatable {
        let pin: Int
        let dragging: Bool
        let travel: CGFloat
    }

    var body: some View {
        TimelineView(.animation(paused: move == nil)) { context in
            let pose = now(context.date)
            Canvas { graphics, size in draw(pose, graphics, size) }
        }
        .background {
            GeometryReader { space in
                Color.clear.onAppear { fit(space.size) }.onChange(of: space.size) { _, size in fit(size) }
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { place in
            let pose = now(Date()), scale = Self.scale(width)
            // The plate whose middle is nearest to the tap.
            let far = { (plate: Int) -> CGFloat in abs(Self.y(plate, pose) * scale + height / 2 - place.y) }
            let nearest = (0..<count).min { far($0) < far($1) }
            if let nearest { pick(nearest) }
        }
        .onChange(of: Hold(pin: pin, dragging: dragging, travel: travel)) { was, new in
            let from = now(Date()), view = middle(new.pin)
            if new.dragging {
                move = nil
                pose = Pose(pin: new.pin, view: from.view + (view - from.view) * 0.35, out: 0.35, lift: 0)
            } else if still {
                move = nil
                pose = Pose(pin: new.pin, view: view)
            } else {
                pose = Pose(pin: new.pin, view: view)
                move = Move(from: from, pin: new.pin, view: view, settles: was.dragging, started: Date())
            }
        }
        .task(id: move) {
            guard let move else { return }
            try? await Task.sleep(for: .seconds(move.length + 0.05))
            if !Task.isCancelled { self.move = nil }
        }
    }

    private func now(_ date: Date) -> Pose {
        guard let move else { return pose }
        let after = date.timeIntervalSince(move.started)
        return after < move.length ? move.pose(after: after) : pose
    }

    /// The first size, or another one (the number keys open or close): the pin's plate in view.
    private func fit(_ size: CGSize) {
        (width, height) = (size.width, size.height)
        guard !dragging else { return }
        pose.view = middle(pose.pin)
        if let old = move { move = Move(from: old.from, pin: old.pin, view: pose.view, settles: old.settles, started: old.started) }
    }

    // MARK: Where things are, in the scene's pixels

    private static let turn = -20 * Double.pi / 180, rise = 8 * Double.pi / 180, metre = 1152 / 0.42
    static let pitch = CGFloat(0.0525 * cos(rise) * metre)
    private static let gap = CGFloat(0.034 * metre)

    static func scale(_ width: CGFloat) -> CGFloat { min(width, 440) / 1152 }

    private static func x(_ x: Double, _ y: Double) -> CGFloat { CGFloat((x * cos(turn) + y * sin(turn)) * metre) }
    private static func y(_ x: Double, _ y: Double) -> CGFloat { CGFloat(-(y * cos(turn) - x * sin(turn)) * sin(rise) * metre) }

    /// A plate's middle, from the middle of the view.
    private static func y(_ plate: Int, _ pose: Pose) -> CGFloat {
        (CGFloat(plate) - pose.view) * pitch + (plate > pose.pin ? 0.5 : -0.5) * gap * pose.lift
    }

    /// The plate in the middle: the pin's, without empty room above the first and under the last one.
    private func middle(_ pin: Int) -> CGFloat {
        let scale = Self.scale(width)
        // The lifted plate itself is 222 pixels high.
        let room = height / 2 - (Self.gap / 2 + 111) * scale
        let fits = height > 0 && scale > 0 ? Int(max(0, room / (Self.pitch * scale))) : 2
        let side = min(fits, (count - 1) / 2)
        return CGFloat(max(side, min(count - 1 - side, pin)))
    }

    // MARK: Drawing

    private func draw(_ pose: Pose, _ graphics: GraphicsContext, _ size: CGSize) {
        let scale = Self.scale(size.width)
        var scene = graphics
        scene.translateBy(x: size.width / 2, y: size.height / 2)
        scene.scaleBy(x: scale, y: scale)
        let side = size.height / scale / 2 / Self.pitch + 1.5
        let first = max(0, Int((pose.view - side).rounded(.down))), last = min(count - 1, Int((pose.view + side).rounded(.up)))
        guard first <= last else { return }
        // From the bottom: a plate covers the one under it.
        for plate in (first...last).reversed() {
            let at = Self.y(plate, pose)
            picture("slab", CGPoint(x: 0, y: at), scene)
            label(plate, lit: plate == pose.pin ? pose.lift : 0, at: at, scene)
            picture("rods", CGPoint(x: 0, y: at), scene)
        }
        guard (first...last).contains(pose.pin) else { return }
        // The pin, cut off where it goes into its hole.
        let at = Self.y(pose.pin, pose), hole = CGPoint(x: Self.x(0, -0.0655), y: at + Self.y(0, -0.0655))
        let along = CGPoint(x: Self.x(0, -1), y: Self.y(0, -1)), long = hypot(along.x, along.y)
        let ux = along.x / long, uy = along.y / long, reach: CGFloat = 60
        let corners = [CGPoint(x: 0, y: -reach), CGPoint(x: 900, y: -reach), CGPoint(x: 900, y: reach), CGPoint(x: 0, y: reach)]
        var shown = Path()
        shown.addLines(corners.map { corner in
            CGPoint(x: hole.x + corner.x * ux - corner.y * uy, y: hole.y + corner.x * uy + corner.y * ux)
        })
        shown.closeSubpath()
        shown.addEllipse(in: CGRect(x: hole.x - 18, y: hole.y - 18, width: 36, height: 36))
        var front = scene
        front.clip(to: shown)
        front.opacity = min(1, Double(1 - pose.out) * 2.5)
        let away = -Double(pose.out) * 0.10
        picture("pin", CGPoint(x: Self.x(0, away), y: at + Self.y(0, away)), front)
    }

    /// The pictures' scene is 1152 × 460 with the plate's middle in its own.
    private func picture(_ name: String, _ at: CGPoint, _ graphics: GraphicsContext) {
        GearPicture.draw(name, moved: CGSize(width: at.x - 576, height: at.y - 230), in: graphics)
    }

    /// The number, leaning with the plate's front; mint where the pin is.
    private func label(_ plate: Int, lit: CGFloat, at: CGFloat, _ scene: GraphicsContext) {
        var front = scene
        let a = CGFloat(cos(Self.turn)), b = Self.y(1, 0) / CGFloat(Self.metre), d = CGFloat(cos(Self.rise))
        let middle = CGPoint(x: Self.x(-0.078, -0.067), y: at + Self.y(-0.078, -0.067))
        front.concatenate(CGAffineTransform(a: a, b: b, c: 0, d: d, tx: middle.x, ty: middle.y))
        if lit > 0 {
            front.fill(Path(roundedRect: CGRect(x: -128, y: -43, width: 256, height: 86), cornerRadius: 10), with: .color(WeightLook.accent.opacity(lit)))
        }
        let ink = lit > 0.5 ? WeightLook.onAccent : WeightLook.ink
        let text = Text(verbatim: number(plate)).font(.system(size: 58, weight: .semibold)).foregroundStyle(ink)
            + Text(verbatim: " " + unit).font(.system(size: 32, weight: .medium)).foregroundStyle(ink)
        let line = front.resolve(text), size = line.measure(in: CGSize(width: 2000, height: 200))
        let fit = min(1, 232 / max(1, size.width))
        front.scaleBy(x: fit, y: fit)
        front.draw(line, at: .zero, anchor: .center)
    }
}

/// A dumbbell, a kettlebell or a ball with its number on it, larger as it gets
/// heavier; a new one slides in, the old one out.
struct GearHandView: View {
    let hand: HandWeight
    /// In the chosen unit; nil while none is picked.
    let weight: Double?
    let pounds: Bool
    @State private var before: Double?
    @State private var started: Date?
    @Environment(\.accessibilityReduceMotion) private var still

    static let length = 0.42

    var body: some View {
        TimelineView(.animation(paused: started == nil)) { context in
            let part = started.map { min(1, max(0, context.date.timeIntervalSince($0) / Self.length)) } ?? 1
            Canvas { graphics, size in
                let scale = min(size.width / GearScene.size.width, size.height / GearScene.size.height)
                var scene = graphics
                scene.translateBy(x: size.width / 2, y: size.height / 2)
                scene.scaleBy(x: scale, y: scale)
                guard part < 1 else { return draw(weight, moved: 0, opacity: 1, scene) }
                // The heavier one comes from the right.
                let way: CGFloat = (weight ?? 0) > (before ?? 0) ? 1 : -1
                let gone = min(1, part / 0.45), come = 1 - pow(1 - max(0, (part - 0.25) / 0.75), 3)
                if gone < 1 { draw(before, moved: -way * gone * gone * 620, opacity: 1 - gone * gone, scene) }
                draw(weight, moved: way * (1 - come) * 620, opacity: min(1, come * 1.4), scene)
            }
        }
        .onChange(of: weight) { old, _ in
            before = old
            started = still ? nil : Date()
        }
        .task(id: started) {
            guard started != nil else { return }
            try? await Task.sleep(for: .seconds(Self.length + 0.05))
            if !Task.isCancelled { started = nil }
        }
        .accessibilityHidden(true)
    }

    private func draw(_ weight: Double?, moved: CGFloat, opacity: Double, _ scene: GraphicsContext) {
        let kilos = weight.map { pounds ? Units.kgFromPounds($0) : $0 } ?? 12
        var one = scene
        one.opacity = opacity
        one.translateBy(x: moved, y: 0)
        switch hand {
        case .dumbbell:
            let name = GearPicture.dumbbell(kilos: kilos)
            GearPicture.draw(name, moved: CGSize(width: -576, height: -385.5), in: one)
            // The number lies on the near end, as the camera sees it.
            let drawn = max(2, min(40, (kilos / 2).rounded() * 2)).squareRoot()
            let turn = 38 * Double.pi / 180, rise = 12 * Double.pi / 180, metre = 1152 / 0.44
            let radius = 0.034 + 0.0125 * drawn, end = 0.066 + 0.026 + 0.0095 * drawn * 1.15 - 0.0014
            let a: Double = sin(turn), b: Double = -cos(turn) * sin(rise), d: Double = cos(rise)
            let tx: Double = end * cos(turn) * metre, ty: Double = end * sin(turn) * sin(rise) * metre
            one.concatenate(CGAffineTransform(a: CGFloat(a), b: CGFloat(b), c: 0, d: CGFloat(d), tx: CGFloat(tx), ty: CGFloat(ty)))
            label(weight, size: radius * metre * 0.62, one)
        case .kettlebell, .ball:
            let ball = hand == .ball
            let low = ball ? 2.0 : 4.0, span = ball ? 8.0 : 28.0
            let share: Double = max(0, min(1, (kilos - low) / span))
            let size: Double = ball ? 0.72 + 0.28 * share : 0.62 + 0.38 * cbrt(share)
            one.translateBy(x: 0, y: (1 - size) * 150)
            one.scaleBy(x: size * (ball ? 1 : 0.86), y: size * (ball ? 1 : 0.86))
            GearPicture.draw(ball ? "ball" : "kb", moved: CGSize(width: -450, height: -450), in: one)
            one.translateBy(x: 0, y: ball ? 0 : 85.4)
            label(weight, size: ball ? 140 : 122, one)
        }
    }

    /// The number and under it the unit, both inside the round face.
    private func label(_ weight: Double?, size: CGFloat, _ graphics: GraphicsContext) {
        guard let weight else { return }
        let number = graphics.resolve(Text(verbatim: PlateLoad.text(weight)).font(.system(size: size, weight: .semibold)).foregroundStyle(WeightLook.ink))
        let wide = number.measure(in: CGSize(width: 3000, height: 1000)).width
        var top = graphics
        top.translateBy(x: 0, y: -size * 0.1)
        let fit = min(1, size * 2.2 / max(1, wide))
        top.scaleBy(x: fit, y: fit)
        top.draw(number, at: .zero, anchor: .center)
        graphics.draw(Text(verbatim: pounds ? "lb" : "kg").font(.system(size: size * 0.36, weight: .medium)).foregroundStyle(WeightLook.muted),
                      at: CGPoint(x: 0, y: size * 0.57), anchor: .center)
    }
}
