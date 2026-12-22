import Foundation

/// Shoots grow over the cards, the screen turns into a meadow in bloom and the
/// figure opens last, shakes out its pollen and folds back into the card.
enum GoalFlower {
    static let length = 3.6

    private struct Stalk { let row: Int, x, top, lean: Double, type, hue: Int, size, at, phase, leaf: Double }

    private static let hues: [Tint] = [0xf6b2_3cff, 0xe857_3fff, 0x6f63_d9ff, 0xfffa_f0ff, 0x3f8f_e0ff, 0xff8a_5cff, 0xf2a4_adff, 0xb065_d8ff]

    /// The far row first, each row from the top down.
    private static let meadow: [Stalk] = GoalSeed.rows(2026, 104, 8).enumerated().map { i, q -> Stalk in
        let row = i < 44 ? 0 : i < 82 ? 1 : 2, w = GoalStage.width
        let x = ((Double(i) * 0.61803).truncatingRemainder(dividingBy: 1) * 1.12 - 0.06) * w
        let edge = min(1, abs(x - w / 2) / 196)
        let top: Double, size: Double
        switch row {
        case 0:
            top = mix(470, 255, pow(edge, 1.5)) + q[0] * 130
            size = 0.17 + 0.13 * q[4]
        case 1:
            top = mix(690, 430, pow(edge, 1.3)) + q[0] * 90
            size = 0.29 + 0.17 * q[4]
        default:
            top = mix(850, 690, edge) + q[0] * 70
            size = 0.72 + 0.4 * q[4]
        }
        let at = 0.16 + 0.468 * (1 - (top - 250) / 600) + 0.32 * q[5] + (row == 2 ? 0.35 : 0)
        return Stalk(row: row, x: x, top: top, lean: (q[1] - 0.5) * 46, type: Int(q[2] * 4), hue: Int(q[3] * 8), size: size, at: at, phase: q[6] * 6, leaf: q[7])
    }.sorted { ($0.row, $0.top) < ($1.row, $1.top) }

    private static let leafRight = GoalPath(svg: "M0 0Q4-9 17-13Q14-2 0 0")
    private static let leafLeft = GoalPath(svg: "M0 0Q-4-9-17-13Q-14-2 0 0")
    private static let vineLeaf = GoalPath(svg: "M0 0Q7-8 19-2Q10 7 0 0")
    private static let stemRight = GoalPath(svg: "M0 0Q19-5 21-17Q4-18 0 0")
    private static let stemLeft = GoalPath(svg: "M0 0Q-22-3-21-17Q-4-15 0 0")
    private static let ray = GoalPath(svg: "M0 0L-26-520H26Z")
    private static let bloom = GoalPath(svg: "M0-12C14-27 21-6 13 0C27 12 11 22 0 13C-12 23-25 9-13 0C-22-12-10-24 0-12")
    private static let bud = GoalPath(svg: "M0 8C-13 5-12-11 0-19C12-11 13 5 0 8Z")
    private static let budFolds = GoalPath(svg: "M0-19C-7-9-6 2 1 7M0-19C6-11 8-3 5 4")
    private static let petal = GoalPath(svg: "M0 0L0-12C14-27 21-6 13 0Z")
    private static let petalFold = GoalPath(svg: "M4-5Q10-11 13-13")
    private static let loosePetal = GoalPath(svg: "M0 0C-14-6-10-22 2-20C13-16 9-4 0 0")
    private static let upperWing = GoalPath(svg: "M1 0C7-19 27-21 24-6C23 1 11 3 1 1Z")
    private static let lowerWing = GoalPath(svg: "M1 1C11 2 20 8 15 15C9 20 3 10 1 3Z")

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let x = s.home.midX, y = s.home.midY, dark = s.dark
        let end = ramp(3.06, 3.56, t)
        let wind = 9 * sin(t * 2.6) + 15.6 * pulse(t, 2.18, 2.4, 2.8) * sin((t - 2.18) * 15)
        func closing(_ draw: () -> Void) {
            c.save()
            if end > 0 { c.clip(.circle(x, y, max(0.01, (930 + s.bleed) * (1 - end)))) }
            draw()
            c.restore()
        }
        closing {
            roots(c, x, y, t)
            // Shoots take over the real cards first.
            for (n, b) in s.boxes.enumerated() {
                let i = Double(n), late = 0.07 * Double(s.boxes.count - n)
                let g = ramp(0.14 + late, 0.98 + late, t), l = b.x + 2, r = b.x + b.w - 2, top = b.y + 2, bottom = min(850, b.y + b.h - 2)
                vine(c, [(l + 30, bottom), (l, bottom - 12), (l, top + 12), (l + 14, top), (mix(l, r, 0.62), top)], g, t, i * 2.1, dark)
                vine(c, [(r - 50, bottom), (r, bottom - 12), (r, top + 12), (r - 14, top), (mix(l, r, 0.7), top)], g * 0.96, t, i * 2.1 + 1, dark)
            }
            c.veil(ramp(0.82, 1.52, t)) { dawn(c, s, t) }
            // A flowering border climbs both sides of the display and meets above the number.
            let border = ramp(0.3, 1.72, t)
            vine(c, [(s.side(8), 850), (s.side(7), 30), (s.side(30), 10), (184, 9)], border, t, 3, dark)
            vine(c, [(s.side(385), 850), (s.side(386), 30), (s.side(363), 10), (209, 9)], border, t, 5.2, dark)
            for f in meadow where f.row == 0 { stalk(c, s, f, t, wind) }
            for f in meadow where f.row == 1 && f.top < 590 { stalk(c, s, f, t, wind) }
        }
        figure(c, s, t, end, wind)
        closing {
            for f in meadow where f.row == 1 && f.top >= 590 && !(abs(f.x + f.lean - 196) < 74 && f.top < 725) { stalk(c, s, f, t, wind) }
            for f in meadow where f.row == 2 && abs(f.x - 196) > 40 { stalk(c, s, f, t, wind) }
            pollen(c, s, t)
            let fly = ramp(1.95, 3.2, t)
            if fly > 0 {
                if dark {
                    fireflies(c, s, t)
                } else {
                    butterfly(c, mix(52, 326, fly) + 18 * sin(t * 6), mix(560, 232, fly) + 20 * sin(t * 8), 1.25, t, 0xff9d_3cff, 0.5 + 0.2 * sin(t * 6))
                    butterfly(c, mix(356, 62, fly) + 14 * sin(t * 5 + 1), mix(610, 262, fly) + 18 * sin(t * 7), 1, t + 0.05, 0x5d8d_f0ff, 0.2 * sin(t * 5) - 0.5)
                }
            }
        }
    }

    /// Water runs from the card to the roots.
    private static func roots(_ c: GoalPen, _ x: Double, _ y: Double, _ t: Double) {
        c.veil(pulse(t, 0.02, 0.3, 0.75)) {
            for n in 0..<3 {
                let i = Double(n), u = ramp(0.02 + 0.04 * i, 0.36 + 0.04 * i, t)
                let tx = x - u * (62 * i - 34), ty = mix(y + 26, 866, u)
                c.stroke(.make { p in
                    p.move(x, y + 26)
                    p.curve(x + 20 - 34 * i, mix(y + 26, ty, 0.4), tx + 26 - 20 * i, mix(y + 26, ty, 0.6), tx, ty)
                }, 0x74be_ecff, 6 - i)
                c.oval(tx, ty, 5.5, 7, 0x74be_ecff)
            }
        }
    }

    private static func dawn(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        if s.dark {
            c.field(s, [0x0b16_30ff, 0x1b2f_55ff, 0x2d5a_63ff, 0x123a_30ff])
            for q in GoalSeed.particles { c.oval(s.across(q[0]), q[1] * 430, 0.5 + q[2] * 1.1, 0.5 + q[2] * 1.1, q[2] > 0.5 ? 0xfff6_d8dd : 0xfff6_d877) }
            c.glow(316, 232, 120, 0xcfe4_ff77)
            c.oval(316, 232, 19, 19, 0xeef5_ffff)
            c.oval(323, 226, 17, 17, 0x2237_5fff)
        } else {
            c.field(s, [0xcfea_f7ff, 0xfdf3_d6ff, 0xffe2_aeff, 0xb9dd_9bff])
            c.glow(196, 330, 270, 0xfffb_e0ff)
            for i in 0..<9 { c.local(196, 330, 1, Double(i) * 0.7 + t * 0.12) { c.draw(ray, 0xffff_ff20) } }
        }
        let hills: [Tint] = s.dark ? [0x2352_4fff, 0x1b4a_3eff] : [0xa9d3_a0ff, 0x8cc5_8aff]
        for (n, color) in hills.enumerated() {
            let j = Double(n)
            c.draw(.make { p in
                p.move(s.left - 4, 860)
                for x in stride(from: s.left - 4, through: s.right + 7, by: 6) { p.line(x, 498 + j * 66 + 24 * sin(x * 0.013 + j * 2.4) + 7 * sin(x * 0.04 + j)) }
                p.line(s.right + 7, 860)
                p.close()
            }, color)
        }
    }

    private static func stalk(_ c: GoalPen, _ s: GoalStage, _ f: Stalk, _ t: Double, _ wind: Double) {
        let g = ramp(f.at, f.at + 0.62, t)
        if g == 0 { return }
        let row = Double(f.row), foot = s.across(f.x / GoalStage.width)
        let base = 876.0, tip = mix(base, f.top, g)
        let sway = (wind * (1 + row * 0.5) + 5 * sin(t * 4 + f.phase)) * (base - f.top) / 420
        let x = foot + f.lean * g + sway, w = [2.4, 3.6, 8][f.row]
        let greens: [Tint] = s.dark ? [0x2f73_58ff, 0x2c8a_63ff, 0x1757_3fff] : [0x6fb2_7dff, 0x3f97_68ff, 0x2f80_58ff]
        let green = greens[f.row]
        c.veil(f.row == 2 ? 0.86 : 1) {
            c.stroke(.make { p in
                p.move(foot, base)
                p.quad(foot - f.lean * 0.4, (base + tip) / 2, x, tip)
            }, green, w)
            for j in 1...(f.row == 2 ? 1 : 3) {
                let n = Double(j), u = n * 0.23 + 0.08 * f.leaf, q = ramp(f.at + 0.2 + u * 0.4, f.at + 0.55 + u * 0.4, t)
                if q == 0 { continue }
                let right = (j + (f.phase > 3 ? 1 : 0)) % 2 == 1, dir: Double = right ? 1 : -1
                c.local(mix(foot, x, u * u) - f.lean * 0.8 * u * (1 - u), mix(base, tip, u), q * w * 0.9, dir * (0.7 + 0.1 * sin(t * 5 + n))) {
                    c.draw(right ? leafRight : leafLeft, green)
                }
            }
            let pop = t - f.at - 0.42
            if pop <= 0.02 {
                c.oval(x, tip, w * 1.35, w * 2, green)
            } else {
                let over = pop < 0.34 ? 0.28 * sin(min(1, pop / 0.34) * .pi) : 0
                c.local(x, tip, clip01(pop / 0.16) * (1 + over) * f.size, (f.type == 2 ? 0.12 : 0.45) * sin(f.phase) + sway * 0.012) {
                    c.bloom(type: f.type, hue: f.hue, soft: f.row == 2, night: s.dark && f.row < 2)
                }
            }
        }
    }

    /// Follows a polyline up to the grown length, with leaves and small blooms.
    private static func vine(_ c: GoalPen, _ points: [(Double, Double)], _ g: Double, _ t: Double, _ seed: Double, _ dark: Bool) {
        var lengths: [Double] = []
        for i in 1..<points.count { lengths.append(hypot(points[i].0 - points[i - 1].0, points[i].1 - points[i - 1].1)) }
        let grown = lengths.reduce(0, +) * g
        if grown < 4 { return }
        // The point at a length along it, off the line by its own wave.
        func at(_ length: Double) -> (x: Double, y: Double, h: Double) {
            var i = 0, d = length
            while i < lengths.count - 1, d > lengths[i] {
                d -= lengths[i]
                i += 1
            }
            let u = min(1, d / lengths[i]), a = points[i], b = points[i + 1], h = atan2(b.1 - a.1, b.0 - a.0)
            let w = 4.5 * sin(length * 0.075 + seed)
            return (mix(a.0, b.0, u) - w * sin(h), mix(a.1, b.1, u) + w * cos(h), h)
        }
        c.stroke(.make { p in
            for d in stride(from: 0.0, through: grown, by: 5) {
                let q = at(d)
                if d == 0 { p.move(q.x, q.y) } else { p.line(q.x, q.y) }
            }
        }, dark ? 0x2c8a_63ff : 0x3a8a_5dff, 3.2)
        for (i, d) in stride(from: 14.0, to: grown, by: 17).enumerated() {
            let q = at(d), n = Double(i)
            if i % 5 == 3 {
                let k = clip01((grown - d) / 85)
                c.local(q.x, q.y, 0.17 * k * (1 + 0.25 * sin(k * .pi)), n) {
                    c.bloom(type: [0, 3, 1][i % 3], hue: (i * 3 + Int(seed)) % 8, soft: false, night: dark)
                }
            } else {
                let side: Double = i % 2 == 1 ? 1 : -1, wide = sin(n * 2)
                c.local(q.x, q.y, clip01((grown - d) / 60) * (0.8 + 0.35 * wide * wide), q.h + side * (1.05 + 0.08 * sin(t * 5 + n))) {
                    c.draw(vineLeaf, i % 3 != 0 ? 0x63b7_88ff : 0x4a9f_72ff, line: dark ? 0x1c5b_42ff : 0x2f7a_55ff, 1)
                }
            }
        }
    }

    /// The pot stands in the grass; the last and largest bud lifts its head and opens.
    private static func figure(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ end: Double, _ wind: Double) {
        let x = s.home.midX, y = s.home.midY, k = s.home.w / 110
        let rise = ramp(0.66, 1.5, t) * (1 - end), grow = ramp(1.0, 1.66, t) * (1 - end), open = ramp(1.58, 2.12, t)
        let shake = pulse(t, 2.18, 2.3, 2.62) * sin(t * 46) * 0.12
        let size = mix(k, 2.05, rise), bx = mix(x, 196, rise)
        let by = mix(y + 5 * k, 622, rise) + (t < 0.7 ? 20 * ramp(0.12, 0.42, t) : 0)
        let settled = ramp(3.3, 3.56, t)
        let fx = bx + (wind * 0.7 + 30 * sin(.pi * grow) * (1 - open)) * rise, fy = by - mix(39 * k, 300, grow)
        let stem: Tint = 0x2878_54ff, pink: Tint = 0xf2a4_adff, rose: Tint = 0xc457_68ff
        c.veil(t < 0.5 ? 1 - ramp(0.12, 0.42, t) : ramp(0.62, 0.72, t)) {
            c.stroke(.make { p in
                p.move(bx, by + 5)
                p.quad(bx - 34 * rise, (by + fy) / 2, fx, fy)
            }, stem, size * 2.35)
            for dir in [-1.0, 1] {
                let a = ramp(1.12 + 0.08 * dir, 1.56 + 0.08 * dir, t) * (1 - end)
                let ly = mix(by - (dir < 0 ? 10 : 7) * k, by - (dir < 0 ? 132 : 88), grow)
                c.local(mix(bx - 12 * rise, fx, 0.12), ly, mix(k, 4.5, a), 0.05 * sin(t * 5) * dir) {
                    c.draw(dir < 0 ? stemLeft : stemRight, 0x63b7_88ff, line: stem, 1.7)
                }
            }
            c.local(bx, by, size, shake * 0.35) {
                c.translate(-55, -60)
                c.figure(GoalArt.pot, blink: pulse(t, 1.96, 2.02, 2.09) + pulse(t, 2.2, 2.3, 2.5))
            }
            c.local(fx, fy, mix(k, 5.55, grow), (1 - open) * grow + shake) {
                if t < 0.7 {
                    c.draw(bloom, pink, line: rose, 1.8)
                } else if t < 1.98 {
                    // A plump bud: folded petals held by green sepals that let go.
                    c.local(0, 3 * (1 - ramp(1.66, 1.96, t)), (1 - ramp(1.66, 1.96, t)) * (1 + 0.16 * pulse(t, 1.48, 1.6, 1.7))) {
                        c.draw(bud, pink, line: rose, 1.2)
                        c.stroke(budFolds, rose, 0.9)
                        for d in [-1.0, 1] {
                            c.draw(.make { p in
                                p.move(0, 10)
                                p.curve(-12 * d, 9, -13 * d, -2, -9 * d, -8)
                                p.curve(-5 * d, -3, -d, 2, 0, 10)
                                p.close()
                            }, 0x63b7_88ff, line: stem, 1.1)
                        }
                    }
                }
                if t >= 0.7 {
                    for i in 0..<4 {
                        let n = Double(i), a = ramp(1.56 + n * 0.1, 1.86 + n * 0.1, t), q = a * (1 + 0.16 * sin(a * .pi))
                        if q <= 0.01 { continue }
                        c.local(0, 0, q * mix(1.12, 1, end), n * .pi / 2 - 0.5 * (1 - a)) {
                            c.draw(petal, pink, line: rose, 1.1)
                            c.stroke(petalFold, 0xc457_6866, 0.6)
                        }
                    }
                }
                let core = t < 0.7 ? 1 : ramp(1.62, 1.9, t) * (1 + 0.18 * pulse(t, 1.8, 1.9, 2.02))
                if core == 0 { return }
                c.local(0, 0, core) {
                    c.oval(0, 0, 9, 9, 0xffcf_62ff, line: t < 0.7 || settled > 0.9 ? GoalArt.ink : 0xd18a_1dff, 1.05)
                    if grow > 0.5 {
                        for i in 0..<14 {
                            let n = Double(i), d = 5.6 * (n / 14).squareRoot()
                            c.oval(d * cos(n * 2.4), d * sin(n * 2.4), 0.62, 0.62, 0xd18a_1d99)
                        }
                    }
                    c.oval(-3, -4, 2.8, 1.2, 0xfff2_bcff, -0.4)
                }
            }
        }
    }

    /// The shake releases pollen and loose petals.
    private static func pollen(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let u = t - 2.24
        if u <= 0 { return }
        for (i, q) in GoalSeed.particles.prefix(66).enumerated() {
            let life = clip01(u / (0.75 + 0.5 * q[3])), a = q[0] * tau, d = (60 + 210 * q[1]) * (1 - exp(-3.2 * u))
            let x = 196 + d * cos(a) + 12 * sin(t * 5 + Double(i)), y = 312 + d * sin(a) * 0.9 - 34 * u
            if y < 182, abs(x - 196) < 150 { continue }
            c.veil((1 - life) * min(1, u * 12)) {
                if s.dark { c.glow(x, y, 9 + 9 * q[2], 0xffe2_7a88) }
                c.oval(x, y, 1.4 + 2.6 * q[2], 1.4 + 2.6 * q[2], s.dark ? 0xfff3_b0ff : 0xf5b5_2eff)
            }
        }
        for i in 0..<12 {
            let q = GoalSeed.particles[i + 70], n = Double(i)
            let x = 196 + (q[0] - 0.5) * 560 * min(1, u * 1.25) + 18 * sin(t * 4 + n)
            let y = 330 - 190 * u * q[1] + 250 * u * u + 40 * (q[2] - 0.5)
            if y < 185, abs(x - 196) < 150 { continue }
            c.veil(min(1, u * 9)) {
                c.local(x, y, 0.5 + 0.4 * q[2], t * 5 + n) { c.draw(loosePetal, hues[i % 8], line: 0x2030_4a30, 1) }
            }
        }
    }

    private static func fireflies(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        for i in 0..<13 {
            let q = GoalSeed.particles[i + 50], n = Double(i), blink = sin(t * 6 + n * 2)
            let x = s.across(q[0]) + 26 * sin(t * 2.2 + q[3] * 9), y = 230 + q[1] * 430 + 22 * cos(t * 2.7 + n)
            c.veil(ramp(1.8, 2.2, t) * (0.45 + 0.55 * blink * blink)) {
                c.glow(x, y, 24, 0xffe9_8a99)
                c.oval(x, y, 2.6, 2.6, 0xfffb_d6ff)
            }
        }
    }

    private static func butterfly(_ c: GoalPen, _ x: Double, _ y: Double, _ k: Double, _ t: Double, _ color: Tint, _ angle: Double) {
        let flap = 0.28 + 0.72 * abs(sin(t * 17)), ink: Tint = 0x3b2a_4aff
        c.local(x, y, k, angle) {
            for side in [-1.0, 1] {
                c.local(0, 0, side * flap, ky: 1) {
                    c.draw(upperWing, color, line: ink, 1.4)
                    c.draw(lowerWing, color, line: ink, 1.4)
                    c.oval(17, -9, 3.4, 3, 0xffff_ffb0)
                }
            }
            c.oval(0, 1, 1.7, 8, ink)
        }
    }
}
