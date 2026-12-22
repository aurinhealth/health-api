import Foundation

/// The week's energy as a range of mountains (Food → Week, food-week in
/// design/schvalene.md): each day is a peak as high as its target, filled as
/// far as the day was eaten, and what training adds is the violet top. Drawn
/// into a 428 × 238 box, one day's own mountain into 396 × 198. No SwiftUI
/// here: only the pen draws (GoalPen).
struct WeekMountains {
    struct Peak {
        var eaten: Double
        /// The day's target with what the week changed.
        var goal: Double
        /// The day's own target.
        var target: Double
        /// The target without the day's training.
        var base: Double
        var training: Bool
        var adjusted: Bool
        /// Gone by with too little logged: drawn in its own green.
        var partial = false
        /// Enough of the training is eaten to be seen in the picture (and named under it).
        var sportEaten: Bool { training && eaten - base >= (target - base) * 0.1 }
    }

    static let size = (w: 428.0, h: 238.0)
    static let daySize = (w: 396.0, h: 198.0)
    /// The sky starts this high; a mountain never reaches over it.
    private static let room = 212.0
    var dark = false

    // MARK: The week

    /// The height of `kcal` in the week's picture.
    static func level(_ kcal: Double, in peaks: [Peak]) -> Double {
        let most = peaks.reduce(3000) { max($0, $1.eaten, $1.goal) }
        return size.h - kcal * room / most
    }

    /// `today`: nil in a week gone by. `fresh`: nothing is logged yet and today is Monday.
    func week(_ pen: GoalPen, _ peaks: [Peak], today: Int?, fresh: Bool) {
        let w = Self.size.w, h = Self.size.h
        let y = { (kcal: Double) in Self.level(kcal, in: peaks) }
        let first = peaks.prefix(2).map { y(max($0.eaten, $0.goal)) }.min() ?? h
        backdrop(pen, sunAt: first < h - Self.room * 0.8 ? 378 : 50)
        for i in order(peaks, today: today) {
            let p = peaks[i]
            let top = max(p.eaten, p.goal)
            guard top > 0 else { continue }
            let x = (Double(i) + 0.5) * w / 7
            pen.save()
            pen.translate(x, 0)
            let past = today.map { i < $0 } ?? true
            summit(pen, peak: p, index: i, top: y(top), foot: h, scale: Self.rideScale(h - y(top)),
                   targetTop: y(p.target), quiet: fresh && i > 0, faded: past && !p.training, wide: false)
            pen.restore()
        }
        forestFloor(pen, w: w, h: h, faint: fresh)
        for (i, p) in peaks.enumerated() where p.goal > 0 {
            mark(pen, x: (Double(i) + 0.5) * w / 7 - 18, y: y(p.goal), width: 36, thick: 2.45, dashed: p.adjusted,
                 faint: fresh && i > 0)
        }
    }

    /// The logged days stand in front of the empty ones, today and a day to be confirmed in front of all.
    private func order(_ peaks: [Peak], today: Int?) -> [Int] {
        func rank(_ i: Int) -> Int { peaks[i].partial ? 4 : (peaks[i].eaten > 0 ? 1 : 0) + (i == today ? 2 : 0) }
        return [6, 2, 4, 1, 3, 0, 5].filter { $0 < peaks.count }.enumerated().sorted { a, b in
            let one = rank(a.element), two = rank(b.element)
            return one == two ? a.offset < b.offset : one < two
        }.map(\.element)
    }

    private func backdrop(_ pen: GoalPen, sunAt x: Double) {
        let w = Self.size.w, h = Self.size.h
        var all = GoalPath()
        all.rect(0, 0, w, h)
        pen.fill(all, .down(0, h, dark ? 0x1a4038ff : 0xd5ebe1ff, dark ? 0x2a5047ff : 0xfcf8dfff))
        sun(pen, x, 36, 23, dark ? 0xfff5ceff : 0xffdf95ff)
        hills(pen, [(0, 130), (24, 118), (42, 122), (67, 106), (88, 122), (106, 120), (135, 137), (154, 131), (194, 96), (205, 100),
                    (219, 89), (254, 122), (274, 116), (291, 125), (324, 105), (376, 136), (410, 116), (428, 121)], h,
              dark ? 0x538778ff : 0x85b9a7ff, 0.27)
        hills(pen, [(0, 157), (45, 135), (78, 149), (108, 138), (144, 148), (176, 135), (204, 146), (258, 117), (287, 135), (310, 133),
                    (350, 155), (403, 132), (428, 141)], h, dark ? 0x69988cff : 0x699d8dff, 0.24)
    }

    // MARK: One day

    static func dayLevel(_ kcal: Double, _ p: Peak) -> Double {
        197 - kcal * 154 / max(p.eaten, p.goal, 1)
    }

    func day(_ pen: GoalPen, _ p: Peak) {
        let w = Self.daySize.w, h = Self.daySize.h
        var all = GoalPath()
        all.rect(0, 0, w, h)
        pen.fill(all, .down(0, h, dark ? 0x173e38ff : 0xc6e7dcff, dark ? 0x46665cff : 0xfff3d4ff))
        sun(pen, 61, 51, 24, 0xffefbbff)
        hills(pen, [(0, 108), (54, 81), (107, 120), (152, 108), (230, 137), (337, 84), (396, 112)], h, 0x679b86ff, 0.34)
        hills(pen, [(0, 144), (40, 123), (135, 175), (238, 154), (349, 119), (396, 143)], h, 0x376957ff, 0.3)
        let top = max(p.eaten, p.goal)
        if top > 0 {
            pen.save()
            pen.translate(201, 0)
            summit(pen, peak: p, index: 1, top: Self.dayLevel(top, p), foot: 197, scale: 1,
                   targetTop: Self.dayLevel(p.target, p), quiet: false, faded: false, wide: true)
            pen.restore()
            mark(pen, x: 181, y: Self.dayLevel(p.goal, p), width: 59, thick: 2, dashed: p.adjusted, faint: false)
        }
        woods(pen, x: 0, w: 94, y: 199, h: 46, count: 16, 0x214f43ff)
        woods(pen, x: 307, w: 95, y: 199, h: 38, count: 15, 0x204b40ff)
        forestFloor(pen, w: w, h: h, faint: false)
    }

    // MARK: The parts

    private func sun(_ pen: GoalPen, _ x: Double, _ y: Double, _ r: Double, _ color: Tint) {
        var disc = GoalPath()
        disc.ellipse(x, y, r, r, 0)
        pen.fill(disc, .flat(color))
    }

    private func hills(_ pen: GoalPen, _ line: [(Double, Double)], _ foot: Double, _ color: Tint, _ alpha: Double) {
        var path = GoalPath()
        path.move(line[0].0, line[0].1)
        for p in line.dropFirst() { path.line(p.0, p.1) }
        path.line(line[line.count - 1].0, foot)
        path.line(line[0].0, foot)
        path.close()
        pen.save()
        pen.alpha *= alpha
        pen.fill(path, .flat(color))
        pen.restore()
    }

    /// The target: a line over the peak, dashed when the week changed it.
    private func mark(_ pen: GoalPen, x: Double, y: Double, width: Double, thick: Double, dashed: Bool, faint: Bool) {
        var path = GoalPath()
        if dashed {
            var at = 0.0
            while at < width {
                path.rect(x + at, y - thick / 2, min(6, width - at), thick)
                at += 10
            }
        } else {
            path.rect(x, y - thick / 2, width, thick)
        }
        pen.save()
        if faint { pen.alpha *= 0.36 }
        pen.fill(path, .flat(dark ? 0xf4f8efff : 0x112f26ff))
        pen.restore()
    }

    private static let pine: [(Double, Double)] = [
        (-2, 0), (-2, -14), (-25, -10), (-12, -29), (-21, -26), (-8, -50), (-15, -47), (-5, -69), (-10, -66), (0, -100), (10, -66), (6, -68),
        (16, -44), (10, -48), (22, -25), (14, -29), (26, -9), (2, -14), (2, 0)
    ]

    private static func addPine(_ path: inout GoalPath, _ x: Double, _ y: Double, _ h: Double) {
        let s = h / 100
        path.move(x + pine[0].0 * s, y + pine[0].1 * s)
        for p in pine.dropFirst() { path.line(x + p.0 * s, y + p.1 * s) }
        path.close()
    }

    /// The low trees along the foot, one path for all of them.
    private func forestFloor(_ pen: GoalPen, w: Double, h: Double, faint: Bool) {
        var path = GoalPath()
        for j in stride(from: 0, to: w, by: 3.4) {
            let wave = cos(j * 0.104) + sin(j * 0.043 + 1)
            Self.addPine(&path, j, h + 2, max(3, 10 + wave * 3 + sin(j * 9) * 5))
        }
        pen.save()
        pen.alpha *= faint ? 0.29 : 0.83
        pen.fill(path, .flat(dark ? 0x102f2dff : 0x164f42ff))
        pen.restore()
    }

    private func woods(_ pen: GoalPen, x: Double, w: Double, y: Double, h: Double, count: Int, _ color: Tint) {
        var path = GoalPath()
        for i in 0..<count {
            let k = Double(i), c = cos(k * 13.53)
            Self.addPine(&path, x + w * k / Double(count), y + sin(k * 17) * 3, h * (0.45 + 0.53 * c * c))
        }
        pen.fill(path, .flat(color))
    }

    // MARK: A mountain

    /// Half-width and height of each day's own silhouette, from its summit down.
    private static let shapes: [[(Double, Double)]] = [
        [(-51, 1), (-29, 0.42), (-21, 0.37), (-8, 0.07), (0, 0), (11, 0.19), (15, 0.21), (26, 0.54), (47, 1)],
        [(-43, 1), (-25, 0.46), (-12, 0.28), (-7, 0.08), (0, 0), (18, 0.27), (23, 0.45), (32, 0.56), (48, 1)],
        [(-45, 1), (-23, 0.5), (-11, 0.18), (0, 0), (9, 0.16), (21, 0.28), (44, 1)],
        [(-50, 1), (-34, 0.53), (-19, 0.32), (-16, 0.21), (0, 0), (8, 0.11), (13, 0.26), (24, 0.37), (45, 1)],
        [(-44, 1), (-29, 0.5), (-13, 0.22), (0, 0), (6, 0.04), (13, 0.21), (20, 0.24), (43, 1)],
        [(-49, 1), (-42, 0.76), (-34, 0.57), (-30, 0.42), (-24, 0.36), (-16, 0.19), (-10, 0.15), (-4, 0.035), (0, 0), (7, 0.09), (12, 0.12),
         (20, 0.27), (26, 0.34), (34, 0.56), (39, 0.62), (49, 1)],
        [(-34, 1), (-16, 0.34), (-9, 0.25), (0, 0), (9, 0.14), (15, 0.32), (24, 0.44), (42, 1)]
    ]

    /// The broad mountain of a training day.
    private static let broad: [(Double, Double)] = [
        (-232, 155), (-192, 133), (-155, 125), (-128, 105), (-108, 99), (-73, 59), (-57, 55), (-39, 35), (-25, 29), (-9, 8), (0, 0), (10, 13),
        (18, 16), (33, 47), (44, 54), (76, 93), (96, 101), (120, 118), (141, 138), (211, 155)
    ]
    /// A day without training in the day's own picture.
    private static let alp: [(Double, Double)] = [
        (-232, 198), (-192, 176), (-155, 168), (-128, 148), (-108, 142), (-73, 102), (-57, 98), (-39, 78), (-25, 72), (-9, -8), (0, 0),
        (10, -13), (18, -16), (33, 90), (44, 97), (64, 122), (73, 125), (100, 156), (120, 161), (141, 181), (211, 198)
    ]

    private static func rideScale(_ height: Double) -> Double { max(0.45, height / 400) }

    private func silhouette(training: Bool, index: Int, top: Double, height: Double, scale: Double, wide: Bool) -> GoalPath {
        var path = GoalPath()
        if training {
            for (n, p) in Self.broad.enumerated() {
                let x = p.0 * scale, y = top + p.1 * (height + (wide ? 1 : 0)) / 155
                if n == 0 { path.move(x, y) } else { path.line(x, y) }
            }
        } else if wide {
            for (n, p) in Self.alp.enumerated() {
                // Near the summit the line hangs on it; lower down it is the mountain's own.
                let y = p.1 <= 0 ? top - p.1 : p.1
                if n == 0 { path.move(p.0, y) } else { path.line(p.0, y) }
            }
        } else {
            let points = Self.shapes[index].map { ($0.0, top + $0.1 * height) }
            path.move(points[0].0, points[0].1)
            for n in 1..<points.count {
                let a = points[n - 1], b = points[n]
                let dx = b.0 - a.0, dy = b.1 - a.1
                path.curve(a.0 + dx * 0.31, a.1 + dy * 0.52, b.0 - dx * 0.31, b.1 - dy * 0.35, b.0, b.1)
            }
        }
        return path
    }

    /// One mountain with its summit over x 0. `top`: the higher of eaten and goal.
    private func summit(_ pen: GoalPen, peak p: Peak, index: Int, top: Double, foot: Double, scale: Double,
                        targetTop: Double, quiet: Bool, faded: Bool, wide: Bool) {
        let height = foot - top
        let ratio = p.eaten / max(p.eaten, p.goal, 1)
        let split = p.training ? max(0, 1 - p.base / max(p.eaten, p.goal, 1)) : 0
        let half = wide ? 240 : p.training ? (240 * scale).rounded(.up) : 58
        let stretch = wide || p.training ? 3.5 * scale : 1
        let level = top + height * (1 - min(1, ratio))
        let line = silhouette(training: p.training, index: index, top: top, height: height, scale: scale, wide: wide)
        var body = line
        body.close()
        let ink = { (tint: Tint) in faded ? Self.muted(tint) : tint }

        pen.save()
        pen.clip(body)
        pen.fill(body, .down(0, 238, ink(dark ? 0x23483fff : 0xe0efe6ff), ink(dark ? 0x31554aff : 0xfaf6deff)))
        pen.save()
        pen.alpha *= quiet ? 0.045 : 0.12
        pen.fill(body, .flat(ink(dark ? 0x7fbba1ff : 0x78ad99ff)))
        pen.restore()
        let rim = ink(dark ? 0x9ad6b7ff : 0x407c64ff)
        if ratio < 1 { outline(pen, line, rim, quiet ? 0.36 : 1) }

        // What training adds, over the everyday part of the mountain.
        let border = top + height * split
        let land = split > 0 ? terrain(scale: scale, height: height) : []
        if split > 0 {
            pen.save()
            pen.clip(region(land, at: border, to: targetTop, half: half))
            pen.fill(body, .flat(dark ? 0x5a4d86ff : 0xddd2f8ff))
            outline(pen, line, dark ? 0xd2c2ffff : 0x5333a4ff, 1)
            pen.restore()
            if level > border {
                pen.save()
                pen.clip(region(land, at: border, to: foot, half: half))
                pen.save()
                pen.alpha *= 0.26
                pen.fill(body, .flat(dark ? 0x89b9aaff : 0xf4faf6ff))
                pen.restore()
                outline(pen, line, rim, 1)
                pen.restore()
            }
        }
        if ratio > 0 {
            pen.save()
            if ratio < 1 {
                let edge = split > 0 ? land : ground(half: half, step: wide ? 1.55 : stretch, high: wide ? 2.45 : 1, index: index)
                pen.clip(region(edge, at: level, to: foot + 15, half: half))
            }
            rock(pen, from: level, to: foot, half: half, stretch: stretch, index: split > 0 ? 1 : index, partial: p.partial && !wide, ink: ink)
            if split > 0 {
                pen.clip(region(land, at: border, to: targetTop, half: half))
                pen.fill(body, .flat(dark ? 0xb08affff : 0x6736cfff))
            }
            pen.restore()
        }
        pen.restore()
    }

    /// Drawn inside the mountain's clip, so only its inner half shows.
    private func outline(_ pen: GoalPen, _ line: GoalPath, _ color: Tint, _ alpha: Double) {
        pen.save()
        pen.alpha *= alpha
        pen.stroke(line, color, 3)
        pen.restore()
    }

    /// The uneven line between the everyday part and training; the food's own edge follows it, so they never cross.
    private func terrain(scale: Double, height: Double) -> [(Double, Double)] {
        (0...240).map { i in
            let x = Double(2 * i - 240)
            let wave = 3.3 * sin(x / 16 + 0.6) + 1.9 * sin(x / 7) + 0.9 * cos(x / 3)
            return (x * scale, height / 155 * wave)
        }
    }

    private func ground(half: Double, step: Double, high: Double, index: Int) -> [(Double, Double)] {
        stride(from: -half, through: half, by: step).map { x in
            let slow = sin(x / (5 * step) + Double(index)) * 1.6 + sin(x / (10 * step)) * 0.9
            return (x, high * (slow + 0.55 * sin(x / (1.6 * step))))
        }
    }

    private func region(_ edge: [(Double, Double)], at y: Double, to end: Double, half: Double) -> GoalPath {
        var path = GoalPath()
        path.move(edge[0].0, y + edge[0].1)
        for p in edge.dropFirst() { path.line(p.0, y + p.1) }
        path.line(edge[edge.count - 1].0, end)
        path.line(-half, end)
        path.close()
        return path
    }

    /// The eaten part: green rock with its lit and shaded faces.
    private func rock(_ pen: GoalPen, from y: Double, to foot: Double, half: Double, stretch: Double, index: Int, partial: Bool,
                      ink: (Tint) -> Tint) {
        let light: Tint = partial ? 0x55c580ff : dark ? 0xacdfb6ff : 0xa2d996ff
        let deep: Tint = partial ? 0x086341ff : dark ? 0x267c69ff : 0x176450ff
        var face = GoalPath()
        face.rect(-half, y - 7, 2 * half, foot - y + 9)
        pen.fill(face, .down(y - 7, foot + 2, ink(light), ink(deep)))
        let k = Double(index), side = index % 2 == 1 ? 1.0 : -1.0
        pen.save()
        pen.translate(0, y)
        pen.scale(stretch, (foot - y) / 100)
        facet(pen, [(0, 0), (side * (3 + k), 13), (-2 - k, 19 + k * 2), (7 - k, 38), (-1, 44), (12, 61), (11, 67), (31, 100), (96, 100), (96, 0)],
              ink(0x0a403bff), 0.29)
        facet(pen, [(0, 0), (-4, 23), (-16, 32), (-21, 48), (-46, 78), (-62, 79), (-64, 0)], ink(0xffffddff), 0.29)
        facet(pen, [(-4, 23), (-6, 44), (-23, 71), (-16, 52)], ink(0xfffde9ff), 0.17)
        facet(pen, [(4, 38), (17, 48), (28, 75), (13, 61)], ink(0x14333dff), 0.16)
        facet(pen, [(-8, 71), (-2, 47), (5, 61), (1, 61), (-17, 100), (-29, 100)], ink(0x093b32ff), 0.09)
        facet(pen, [(0, 0), (9, 18), (15, 21), (21, 36), (14, 29), (10, 29), (1, 12)], ink(0xf3fbeeff), 0.26)
        pen.restore()
    }

    private func facet(_ pen: GoalPen, _ points: [(Double, Double)], _ color: Tint, _ alpha: Double) {
        var path = GoalPath()
        path.move(points[0].0, points[0].1)
        for p in points.dropFirst() { path.line(p.0, p.1) }
        path.close()
        pen.save()
        pen.alpha *= alpha
        pen.fill(path, .flat(color))
        pen.restore()
    }

    /// A little of the colour taken out: a day gone by.
    static func muted(_ tint: Tint) -> Tint {
        let r = Double(tint >> 24 & 255), g = Double(tint >> 16 & 255), b = Double(tint >> 8 & 255)
        let s = 0.8
        let grey = 0.213 * r + 0.715 * g + 0.072 * b
        func mix(_ v: Double) -> Tint { Tint(min(max((grey + (v - grey) * s).rounded(), 0), 255)) }
        return mix(r) << 24 | mix(g) << 16 | mix(b) << 8 | (tint & 255)
    }
}
