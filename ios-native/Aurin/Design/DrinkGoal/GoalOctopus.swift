import Foundation

/// Tentacles take the screen from every side and squeeze it, the octopus
/// climbs out over the top edge, waves and returns to its card.
enum GoalOctopus {
    static let length = 3.6

    /// The octopus's own clock: the grip takes longer than the climb.
    static func clock(_ t: Double) -> Double { series(t, [(0, 0), (1.02, 0.655), (1.26, 0.72), (3.6, 3.2)]) }

    /// How the screen under it is squeezed (around Undo) while the arms hold it.
    static func squeeze(_ time: Double) -> (degrees: Double, x: Double, y: Double) {
        let t = clock(time), load = pulse(t, 0.96, 1.37, 1.79), press = pulse(time, 1.0, 1.17, 1.38)
        var jerk = 0.0, tilt = 0.0
        for (beat, way) in [(0.39, -1.0), (0.53, 1), (0.66, -1), (0.80, 1)] {
            let snap = pulse(t, beat - 0.05, beat, beat + 0.105)
            jerk += snap
            tilt += snap * way
        }
        return (tilt * 1.25 + load * 2, 1 - 0.043 * load - 0.085 * press, 1 - 0.15 * load - 0.022 * jerk - 0.06 * press)
    }

    /// The screen is held and can still be seen under the arms.
    static func grips(_ time: Double) -> Bool { (0.33...1.79).contains(clock(time)) }

    static func draw(_ c: GoalPen, _ s: GoalStage, _ time: Double) {
        let t = clock(time), x = s.home.midX, y = s.home.midY, k = s.home.w / 110
        if t < 0.29 {
            // It slips out of the card.
            let v = ramp(0, 0.27, t)
            c.local(x + 126 * v, y - 37 * sin(.pi * v), k, 0.4 * v) {
                c.translate(-55, -55)
                for i in -2...2 {
                    let n = Double(i)
                    c.stroke(leg(55 + n * 13, n * 6, n * 11, abs(i) == 2 ? -5 : 24), 0x9070_e7ff, 11)
                }
                c.figure(GoalArt.octopus)
            }
        }
        let back = ramp(2.62, 3.18, t), climb = ramp(1.12, 1.72, t), cover = ramp(1.19, 1.73, t)
        c.veil((1 - ramp(2.78, 3.18, t)) * cover) {
            c.clip(.circle(196, 0, 904 * cover + s.bleed))
            c.field(s, s.dark ? [0x1318_36ff, 0x352b_69ff, 0x1711_2fff] : [0xf5f2_ffff, 0xddd9_ffff, 0xa89c_eaff])
            c.glow(194, 423, 324, s.dark ? 0x9670_ff77 : 0xffff_ffcc)
            for i in 0..<6 {
                let r = 138 + Double(i) * 55 + 14 * sin(t * 4 - Double(i))
                c.oval(196, 462, r, r, 0xffff_ff08, line: 0xffff_ff38, 2)
            }
            c.bubbles(s, t, 32, 0xffff_ffff, rate: 80)
        }
        let bx = mix(196 + 11 * sin(t * 12) * pulse(t, 0.67, 0.91, 1.27), x, back)
        let by = series(t, [(0, -175), (0.58, -175), (0.83, 20), (1.09, 15), (1.18, 7), (1.72, 468), (1.9, 415), (2.27, 449), (2.62, 433), (3.18, y)])
        let size = mix(2.58 + 0.58 * climb, k, back), wave = pulse(t, 1.81, 2.18, 2.71)
        for behind in [true, false] {
            for (i, arm) in arms.enumerated() where arm.behind == behind { tentacle(c, s, arm, Double(i), time) }
        }
        for i in [-2.0, 2, -1, 1] { limb(c, i, t, bx, by, size, back, wave) }
        let look = series(t, [(0.68, 0), (0.82, -1.7), (0.93, -1.7), (1.01, 1.7), (1.13, 1.7), (1.28, 0)])
        c.local(bx, by, size, .pi * (1 - ramp(1.15, 1.65, t)) + 0.075 * wave * sin(t * 14)) {
            c.translate(-55, -55)
            c.stroke(leg(55, 0, 0, 24 + 5 * sin(9 * t) * (1 - back)), 0x9070_e7ff, 11)
            c.figure(GoalArt.octopus, blink: pulse(t, 1.92, 1.98, 2.05), look: look)
            hearts(c, t - 0.52)
        }
    }

    private static func leg(_ x: Double, _ cx: Double, _ dx: Double, _ dy: Double) -> GoalPath {
        .make { p in
            p.move(x, 65)
            p.quad(x + cx, 92, x + dx, 65 + dy)
        }
    }

    private static let heart = GoalPath(svg: "M0 0C-19-14-4-20 0-12C4-20 19-14 0 0")

    private static func hearts(_ c: GoalPen, _ u: Double) {
        for i in 0..<3 {
            let n = Double(i), v = (u - 1.42 - 0.122 * n) / 0.54
            guard v > 0, v < 1 else { continue }
            let k = pow(sin(v * .pi), 0.6) * (i == 0 ? 1 : 0.64)
            c.local(52 - n * 10 + sin(v * 5) * 5, 26 - v * 31, k, -0.19) { c.draw(heart, 0xe553_6bff) }
        }
    }

    // MARK: The arms around the screen

    private struct Arm {
        let x, y, heading, length, r, curl, delay: Double
        let behind: Bool
        init(_ x: Double, _ y: Double, _ heading: Double, _ length: Double, _ r: Double, _ curl: Double, _ delay: Double, _ behind: Bool) {
            (self.x, self.y, self.heading, self.length, self.r, self.curl, self.delay, self.behind) = (x, y, heading, length, r, curl, delay, behind)
        }
    }

    /// Each arm enters over the edge at x, y and grows along its own heading.
    private static let arms: [Arm] = [
        Arm(-1, 770, -0.35, 215, 25, 1.5, 0.10, false), Arm(-1, 640, 0.12, 120, 14, -2.2, 0.16, true),
        Arm(-1, 505, -0.16, 205, 30, 1.7, 0.20, false), Arm(-1, 395, 0.3, 112, 13, 2.3, 0.27, true),
        Arm(-1, 180, 0.28, 150, 21, -1.9, 0.33, false), Arm(28, -1, 1.02, 185, 25, 1.7, 0.40, false),
        Arm(128, -1, 1.7, 100, 13, -2.3, 0.46, true), Arm(262, -1, 1.35, 112, 14, 2.2, 0.50, true),
        Arm(372, -1, 2.2, 172, 24, -1.8, 0.55, false), Arm(394, 118, 3.3, 118, 15, 2.1, 0.60, true),
        Arm(394, 268, 2.9, 176, 24, -1.9, 0.64, false), Arm(394, 548, 3.4, 214, 31, -1.6, 0.70, false),
        Arm(394, 655, 2.9, 122, 15, 2.2, 0.74, true), Arm(388, 853, -2.05, 158, 22, -1.7, 0.79, false),
        Arm(262, 853, -1.75, 122, 15, 2.1, 0.83, true), Arm(158, 853, -1.35, 172, 25, -1.8, 0.86, false),
        Arm(64, 853, -1.2, 190, 22, 1.7, 0.90, false)
    ]

    private static func tentacle(_ c: GoalPen, _ s: GoalStage, _ a: Arm, _ i: Double, _ t: Double) {
        let out = ramp(1.72 + 0.022 * i, 2.12 + 0.022 * i, t), reach = ramp(a.delay, a.delay + 0.36, t) * (1 - out)
        if reach < 0.02 { return }
        let grip = pulse(t, a.delay + 0.25, a.delay + 0.34, a.delay + 0.5) + 1.25 * pulse(t, 1.02, 1.17, 1.36)
        let n = 36, count = Double(n), step = (a.length + 44) * reach / count
        var points: [(x: Double, y: Double, r: Double)] = [], headings: [Double] = []
        var h = a.heading
        var px = s.side(a.x) - 34 * cos(h), py = a.y - 34 * sin(h)
        let grown = 0.45 + 0.55 * min(1, reach * 1.6)
        for j in 0...n {
            let u = Double(j) / count
            let r = a.r * (1.06 - 0.74 * pow(u, 1.25)) * (1 + 0.13 * grip * (1 - u)) * grown
            points.append((px, py, r))
            headings.append(h)
            let curl = a.curl * (0.12 + 3.1 * u * u) * (1 + 1.4 * (1 - reach) + 0.24 * grip)
            let sway = 1.5 * sin(t * 5.4 + i * 1.9 - u * 4.6) * (0.25 + u) * (1 - 0.6 * min(1, grip))
            h += (curl + sway) / count
            px += step * cos(h)
            py += step * sin(h)
        }
        if !a.behind { c.fill(.ribbon(points, pad: 2, dx: 5, dy: 10), .flat(s.dark ? 0x0000_0059 : 0x1f12_4038)) }
        c.fill(.ribbon(points, pad: a.behind ? 2.2 : 3), .flat(a.behind ? 0x4f37_a6ff : GoalArt.plum))
        c.fill(.ribbon(points), .flat(a.behind ? 0x7657_cdff : 0x9070_e7ff))
        // A soft light along the back, suckers along the gripping side.
        let side: Double = a.curl < 0 ? -1 : 1
        c.stroke(.make { p in
            for j in 0...n where Double(j) <= count * 0.86 {
                let q = points[j], off = -side * q.r * 0.5
                let x = q.x - off * sin(headings[j]), y = q.y + off * cos(headings[j])
                if j == 0 { p.move(x, y) } else { p.line(x, y) }
            }
        }, a.behind ? 0xa48d_f03d : 0xd3c4_ff75, a.r * 0.2)
        var gone = 99.0
        for j in stride(from: n - 1, to: 3, by: -1) {
            let q = points[j], g = headings[j], size = q.r * (0.37 + 0.09 * grip)
            gone += step
            if gone < 2.55 * size || size < 1.6 { continue }
            gone = 0
            let off = side * q.r * 0.32
            c.local(q.x - off * sin(g), q.y + off * cos(g), 1, g) {
                c.oval(0, 0, size * 1.05, size * (0.86 + 0.12 * grip), a.behind ? 0xb8a6_efff : 0xe1d7_ffff)
                c.oval(0, 0.6, size * 0.52, size * 0.4, a.behind ? 0x5f45_b4ff : 0x7856_ceff)
            }
        }
    }

    // MARK: Its own arms

    private static func cubic(_ a: Double, _ b: Double, _ c: Double, _ d: Double, _ u: Double) -> Double {
        let k = 1 - u
        return a * k * k * k + 3 * b * u * k * k + 3 * c * u * u * k + d * u * u * u
    }

    /// A continuous arm from the shoulder to its contact pad. The release travels toward the tip.
    private static func limb(_ c: GoalPen, _ i: Double, _ t: Double, _ bx: Double, _ by: Double, _ size: Double, _ returning: Double, _ wave: Double) {
        let left = i < 0, outer = abs(i) == 2
        let delay = outer ? (left ? 0.08 : 0.22) : (left ? 0.35 : 0.49)
        let reach = ramp(delay, delay + 0.31, t)
        if reach == 0 { return }
        let contact = pulse(t, delay + 0.24, delay + 0.31, delay + 0.43)
        let rootX = bx + 13 * i * size, rootY = by + 10 * size
        let open = ramp(0.89, 1.26, t), release = outer ? 1.32 : 1.16
        let edgeX = outer ? mix(-40, 31, open) : mix(58, 78, open)
        let edgeY = outer ? (left ? 343.0 : 442) : mix(-60, 9, open)
        func mirror(_ x: Double) -> Double { left ? x : GoalStage.width - x }
        let flex = sin((t - 0.52) * 8 + i) * (1 - returning)
        let waves = i == 2 ? wave : 0
        let dx = i * 11 + flex * 5 + waves * 9 * sin((t - 0.52) * 24)
        let dy = outer ? -5 - waves * (18 + 9 * sin((t - 0.52) * 20)) : 24 + flex * 6
        var points: [(x: Double, y: Double, r: Double)] = []
        for j in 0...60 {
            let u = Double(j) / 60, q = clip01((u - 0.44) / 0.56) * reach
            var px: Double, py: Double
            if u < 0.44 {
                let f = u / 0.44
                px = cubic(rootX, mirror(outer ? -15 : 94), mirror(outer ? edgeX - 29 : edgeX - 18), mirror(edgeX), f)
                py = cubic(rootY, by + (outer ? 4 : -46), outer ? edgeY + 108 : edgeY - 55, edgeY, f)
                if outer { px = mix(mirror(-63), px, open) }
            } else if outer {
                px = mirror(cubic(edgeX, edgeX + 42, 211, 177 + contact * 6, q))
                py = edgeY + cubic(0, -106, -125, -51 + contact * 10, q) + 32 * sin(.pi * reach) * q
            } else {
                px = mirror(edgeX + cubic(0, 8, -53, 48 + 6 * contact, q) + sin(.pi * reach) * 34 * q)
                py = cubic(edgeY, edgeY + 146, 192, 159 + 10 * contact, q)
            }
            let pull = ramp(release - 0.16 + 0.22 * u, release + 0.29 + 0.22 * u, t)
            let tx = rootX + size * (2 * u * (1 - u) * (i * 6 + flex * 7) + u * u * dx)
            let ty = rootY + size * (2 * u * (1 - u) * (27 - 11 * wave) + u * u * dy)
            let r = mix(34 - 18 * u + 5 * contact * q, 5.5 * size, pull)
            points.append((mix(px, tx, pull), mix(py, ty, pull) + 33 * sin(.pi * pull) * u, r))
        }
        // Tapered silhouette with rounded tips and an inset row of soft suckers.
        let outline = 3 * (1 - returning)
        if outline > 0 { c.fill(.ribbon(points, pad: outline), .flat(GoalArt.plum)) }
        c.fill(.ribbon(points), .flat(0x9070_e7ff))
        // Space pads by distance along the curve so they never bunch at a bend.
        c.veil((1 - returning) * ramp(0.15, 0.83, reach)) {
            var gone = 0.0
            for j in stride(from: 60, through: 27, by: -1) {
                let p = points[j], pad = p.r * (0.45 + 0.08 * contact)
                if j < 60 {
                    let q = points[j + 1]
                    gone += hypot(p.x - q.x, p.y - q.y)
                    if gone < 2.8 * pad { continue }
                }
                gone = 0
                c.oval(p.x, p.y, pad, pad * 0.86, 0xe1d7_ffff)
                c.oval(p.x, p.y + 0.8, pad * 0.53, pad * 0.42, 0x7856_ceff)
            }
        }
    }
}
