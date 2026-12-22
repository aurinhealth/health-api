import Foundation

/// The whale leaves its card, jumps out of the sea and lands back in the card.
enum GoalWhale {
    static let length = 2.59

    /// The whale of the mockup is drawn at 0.9 of its 110 box.
    private static func anchor(_ s: GoalStage) -> (x: Double, y: Double, z: Double) {
        (s.home.x + s.home.w * 50 / 110, s.home.y + s.home.h * 66.7 / 110, s.home.w / 110 * 0.9)
    }

    private struct Pose { var x, y, angle, size, sx, sy: Double }

    /// Continuous speed at the waterline. The airborne part follows a parabola.
    private static func pose(_ t: Double, _ s: GoalStage) -> Pose {
        let o = anchor(s)
        var x: Double, y: Double
        if t < 0.89 {
            let u = clip01((t - 0.165) / 0.725)
            x = o.x + (262 - o.x) * u * u - 9 * sin(.pi * u) * u
            y = mix(o.y, 434, u * u) + 40 * sin(.pi * u) * u
        } else if t < 1.705 {
            x = 262 - 181 * (t - 0.89)
            y = 280 + 1095 * (t - 1.265) * (t - 1.265)
        } else {
            let u = clip01((t - 1.705) / 0.65), k = 1 - u
            let a = k * k * k, b = 3 * k * k * u, c = 3 * k * u * u, d = u * u * u
            x = a * 114.5 + b * 67 + c * (o.x - 28) + d * o.x
            y = a * 492 + b * 710 + c * (o.y + 38) + d * o.y
        }
        let angle = series(t, [(0, 0), (0.22, -0.12), (0.73, 0.78), (0.95, 0.68), (1.30, -0.04), (1.72, -0.83), (1.94, -0.32),
                               (2.18, 0.19), (2.35, 0), (2.42, -0.05), (2.51, 0)])
        let z = series(t, [(0, o.z), (0.22, o.z), (0.74, 1.56), (1.25, 2.14), (1.68, 1.91), (1.93, 1.45), (2.355, o.z)])
        var stretch = 1 - 0.19 * bell((t - 0.68) / 0.075) + 0.14 * bell((t - 0.88) / 0.10)
        stretch += 0.085 * bell((t - 1.25) / 0.15) + 0.12 * bell((t - 1.59) / 0.09)
        stretch += 0.07 * bell((t - 1.88) / 0.065) - 0.22 * bell((t - 1.765) / 0.066)
        let squash = 0.10 * bell((t - 2.36) / 0.044)
        y += 2.6 * bell((t - 2.36) / 0.035)
        return Pose(x: x, y: y, angle: angle, size: z, sx: stretch + squash, sy: 1 / stretch.squareRoot() - squash)
    }

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let b = pose(t, s), o = anchor(s), surf = surface(t, home: o.y)
        let fill = ramp(0.13, 0.41, t) * (1 - ramp(2.18, 2.4, t))
        let sky = ramp(0.32, 0.589, t) * (1 - ramp(2.10, 2.25, t))
        c.group(sky) { backdrop(c, s) }
        let water = { (front: Bool) in
            c.veil(fill) {
                pool(c, s, t)
                c.sea(s, t, surf, front: front)
                c.impact(t, start: 0.916, at: 257, origin: surface(0.916, home: 680)(257, 0), power: 0.86, surf, front: front, night: s.dark)
                c.impact(t, start: 1.658, at: 115, origin: surface(1.658, home: 680)(115, 0), power: 1.16, surf, front: front, night: s.dark)
            }
        }
        water(false)
        wake(c, t, b)
        animal(c, s, t, b)
        water(true)
        spout(c, o.x - 1.6 * o.z / 0.54, o.y - 18 * o.z / 0.54, (t - 2.313) / 0.277, 0.68 * o.z / 0.54)
    }

    private static func animal(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ b: Pose) {
        let ink = GoalArt.ink, show = ramp(0.15, 0.55, t) * (1 - ramp(2.07, 2.37, t))
        c.save()
        c.translate(b.x, b.y)
        c.rotate(b.angle)
        c.scale(b.size * b.sx, b.size * b.sy)
        c.translate(-50, -63)
        func limb(_ shape: GoalPath, _ x: Double, _ y: Double, _ a: Double, _ scale: Double = 1) {
            c.save()
            c.translate(x, y)
            c.rotate(a)
            c.scale(scale, 1)
            c.translate(-x, -y)
            c.draw(shape, 0x8cc3_e8ff, line: ink)
            c.restore()
        }
        let tail = 0.29 * sin(16 * t) - 0.54 * bell((t - 1.28) / 0.12) + 0.48 * bell((t - 1.48) / 0.12)
        limb(GoalArt.flukes, 86, 60, show * tail, 1 - show * 0.49 * bell((t - 1.37) / 0.09) - 0.7 * bell((t - 2.06) / 0.118))
        c.draw(GoalArt.torso, 0xcae9_fbff)
        c.save()
        c.clip(GoalArt.torso)
        let level = 31 + 64 * (1 - s.from) * (1 - ramp(0, 0.21, t)) - show * 4
        let water = GoalPath.make { p in
            p.move(0, level)
            for x in stride(from: 0.0, through: 90, by: 2) { p.line(x, level - 2.4 * sin((x + 110) / 28 * .pi + t * 9)) }
            p.line(95, 99)
            p.line(0, 99)
            p.close()
        }
        c.fill(water, .down(level, 120, 0x74be_ecff, 0x2f86_c4ff))
        c.veil(show) {
            c.glow(38, 33, 57, 0xcae9_fb88)
            c.stroke(GoalArt.torso, 0x1738_4925, 8)
        }
        c.oval(36, 42, 10, 4, 0xffff_ff85, -0.489)
        c.restore()
        c.stroke(GoalArt.torso, ink, 2.35)
        limb(GoalArt.fin, 46, 77, show * (0.31 * sin(13 * t) + 0.43 * bell((t - 1.19) / 0.19)))
        let blink = 1 - 0.96 * max(bell((t - 0.67) / 0.045), bell((t - 1.73) / 0.052), bell((t - 2.36) / 0.034))
        c.translate(39 + 11 * bell((t - 2.06) / 0.148), 62)
        let look = show * sin(4 * t)
        for side in [-1.0, 1] {
            c.oval(side * 18, 7, 4.3, 2.4, 0xff8f_a6ff)
            c.local(side * 11, 0, 1, ky: blink) {
                c.oval(0, 0, 5.6, 5.6, 0xffff_ffff)
                c.oval(look, look * 0.6, 3.5, 3.5, 0x1418_1cff)
                c.oval(look - 1, look * 0.6 - 1, 1.15, 1.15, 0xffff_ffff)
            }
        }
        c.stroke(GoalArt.smile, 0x1418_1cff, 2.35)
        c.restore()
    }

    private static func backdrop(_ c: GoalPen, _ s: GoalStage) {
        let colors: [Tint] = s.dark ? [0x081c_30ff, 0x1238_56ff, 0x2f65_89ff, 0x8cc3_e8ff] : [0x97d4_f4ff, 0xcae9_fbff, 0xf4f6_efff, 0xdcf4_ffff]
        c.fill(.make { $0.rect(s.left, 0, s.right - s.left, GoalStage.height) },
               .linear(colors, x0: 0, y0: 0, x1: 0, y1: s.dark ? 545 : 510))
        if s.dark {
            for q in GoalSeed.particles { c.oval(s.across(q[0]), q[1] * 350, 0.4 + q[2] * 0.75, 0.4 + q[2] * 0.75, 0xdcf4_ff88) }
        }
        c.glow(312, 216, 128, s.dark ? 0x96dc_ff66 : 0xffff_faee)
        c.oval(312, 216, s.dark ? 24 : 33, s.dark ? 24 : 33, s.dark ? 0xdcf4_ffff : 0xffff_faff)
        if s.dark {
            c.oval(319, 204, 5, 4, 0xcae9_fbff)
            c.oval(326, 217, 3, 3, 0xcae9_fbff)
        }
        // Distant ridges.
        let ridges: [Tint] = s.dark ? [0x3360_81ff, 0x2548_62ff, 0x1738_49ff] : [0xb4dc_edff, 0x8cc3_dfff, 0x65ad_cfff]
        for (n, color) in ridges.enumerated() {
            let j = Double(n)
            c.draw(.make { p in
                p.move(s.left - 5, 620)
                for x in stride(from: s.left - 5, through: s.right + 9, by: 3) {
                    let high = sin(x * 0.016 + j * 4) * 39, small = sin(x * 0.038 + j * 3) * 12
                    p.line(x, 352 + j * 43 + high + small + sin(x * 0.15 + j) * 2)
                }
                p.line(s.right + 9, 620)
                p.close()
            }, color)
        }
    }

    static func surface(_ t: Double, home: Double) -> GoalSurface {
        let y = home
        let base = series(t, [(0, y + 5), (0.29, y - 12), (0.735, 182), (1.08, 494), (1.52, 506), (1.73, 489), (1.92, 463), (2.30, y + 6), (2.39, y + 10)])
        let strength = ramp(0.12, 0.45, t) * (1 - ramp(2.12, 2.38, t))
        func kick(_ x: Double, _ start: Double, _ at: Double, _ amp: Double) -> Double {
            let u = t - start, d = abs(x - at)
            let bump = 0.54 * bell(d / 65) * bell(u / 0.072)
            let ring = ramp(-0.04, 0.04, u) * exp(-4 * u) * cos((d - u * 470) * 0.037) * bell((d - u * 470) / 65)
            return amp * (bump + ring)
        }
        let early = 69 * bell((t - 0.52) / 0.15), late = 32 * bell((t - 2.16) / 0.14)
        return { x, j in
            let waves = (11 + 4 * j) * sin(0.017 * x + t * (4.4 + j) + j * 2) + 6 * sin(0.047 * x - t * 6 + j)
            let kicks = kick(x, 0.923, 257, 31) + kick(x, 1.695, 117, 52)
            return base + strength * (waves - j * 19 - kicks - early * cos(x * 0.009 + 2.9) + late * sin(0.012 * x))
        }
    }

    private static func spout(_ c: GoalPen, _ x: Double, _ y: Double, _ v: Double, _ k: Double) {
        if v <= 0 || v >= 1 { return }
        c.veil(ramp(0, 0.12, v) * (1 - ramp(0.61, 1, v))) {
            c.local(x, y, k) {
                let end = clip01(v * 2.15), start = clip01((v - 0.36) * 1.58)
                for sign in [-1.0, 0, 1] {
                    let up = sign == 0 ? 34.0 : 57, down = sign == 0 ? 5.0 : 39
                    let p = GoalPath.make { p in
                        for i in 0..<15 {
                            let j = mix(start, end, Double(i) / 14), px = sign * 22 * j * j, py = down * j * j - up * j
                            if i == 0 { p.move(px, py) } else { p.line(px, py) }
                        }
                    }
                    c.stroke(p, 0x52b5_ecff, 4.1)
                    c.stroke(p, 0xdcf4_ffff, 1)
                    c.oval(sign * 22 * end * end, down * end * end - up * end, 2.8, 2.8, 0x52b5_ecff)
                }
                for q in GoalSeed.particles.prefix(12) {
                    let px = (q[0] - 0.5) * 79 * v, py = 119 * v * v - v * (69 + q[1] * 53)
                    if py < 1 { c.oval(px, py, 0.7 + q[2] * 1.7, 1.1 + q[2] * 2, 0x419f_c8ff) }
                }
            }
        }
    }

    private static func wake(_ c: GoalPen, _ t: Double, _ b: Pose) {
        let way = t < 1 ? 1.0 : -1
        c.veil(pulse(t, 0.36, 0.78, 1.16) + pulse(t, 1.69, 1.916, 2.295)) {
            for q in GoalSeed.particles.prefix(48) {
                let u = (q[1] + t * (0.74 + 0.45 * q[2])).truncatingRemainder(dividingBy: 1)
                let x = b.x + way * (26 + 102 * u) + (q[0] - 0.5) * (68 + 100 * u)
                let y = b.y + way * (30 + 116 * u) + 18 * sin(q[3] * 9 + t * 14)
                let size = (1 - u) * (0.6 + 5 * q[4])
                c.oval(x, y, size, size, 0xcae9_fb48, line: 0xdcf4_ff94, 0.9)
            }
        }
    }

    /// The water grows out of the card and fills the screen.
    private static func pool(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let grow = ramp(0.12, 0.455, t) * (1 - ramp(2.015, 2.40, t))
        if grow > 0.82 { return }
        // Flatten the first sheet into a low tongue that hugs the rounded card.
        let o = anchor(s), x = o.x, y = o.y, w = 12 + grow * (660 + 2 * s.bleed), h = 8 + grow * 720
        c.clip(.make { p in
            p.move(x - w, y)
            p.curve(x - w * 1.04, y - h * 0.52, x - 0.27 * w, y - h, x, y - h)
            p.curve(x + 0.89 * w, y - h, x + w, y - h * 0.23, x + w, y)
            p.curve(x + w, y + h, x + 0.26 * w, y + 0.85 * h, x, y + h)
            p.curve(x - 0.46 * w, y + h * 1.26, x - w, y + h * 0.55, x - w, y)
            p.close()
        })
    }
}
