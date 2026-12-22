import Foundation

/// It starts to drip from the top edge, the drops turn to rain, the water rises
/// and the last big drop falls in and jumps out smiling.
enum GoalDrop {
    static let length = 3.6
    private static let cx = 196.5
    private static let hit = 2.075

    private struct Rain { let at, x, r, pick, lean: Double }

    private static let rain: [Rain] = GoalSeed.rows(77, 88, 5).enumerated().map { i, q in
        Rain(at: 0.34 + 1.5 * (Double(i) / 88).squareRoot(), x: 14 + q[0] * 365, r: 3.8 + q[1] * 5.6, pick: q[2], lean: q[3] - 0.5)
    }
    private static let beads = GoalSeed.rows(19, 74, 5)
    private static let sparkle = GoalPath(svg: "M15 27l9 4m68 0 8-4M25 14l5 8M84 14l-5 8")
    private static let crown = GoalPath(svg: "M-69 6Q-75-29-102-80Q-42-9-56-108Q0-8 47-105Q37-7 101-83Q74-40 69 6Q0 41-69 6")

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let y = s.home.midY, end = ramp(3.08, 3.54, t)
        // The rain slows down once the figure is in the water.
        let slow = t < 1.98 ? t : t < 2.62 ? 1.98 + (t - 1.98) * 0.1 : 2.044 + (t - 2.62) * 1.5
        let level = series(t, [(0, 900), (0.72, 880), (1.2, 730), (1.72, 548), (2.06, 520), (2.2, 532), (2.6, 518), (3.06, 520), (3.54, y + 18)])
        let strength = ramp(0.7, 1.1, t) * (1 - 0.7 * end), after = t - hit
        let surf: GoalSurface = { x, j in
            let d = abs(x - cx)
            var w = (5 + 2 * j) * sin(0.02 * x + t * (4 + j) + 2 * j) + 3 * sin(0.05 * x - t * 7 + j)
            if after > 0 {
                w -= 62 * exp(-2.6 * after) * bell((d - after * 520) / 52)
                w += 44 * exp(-5 * after) * bell(d / 58) - 20 * exp(-3 * after) * bell((d - after * 300) / 44)
            }
            return level - j * 13 + strength * w
        }
        // Mist on the glass turns the app into a calm backdrop before the hero falls.
        let mist = ramp(1.02, 1.86, t) * (1 - ramp(3.17, 3.5, t))
        c.veil(mist) {
            c.field(s, s.dark ? [0x0b1c_30ff, 0x1234_4fff, 0x0f2f_49ff] : [0xdcf0_f8ff, 0xc2e6_f6ff, 0xa3d7_efff])
            c.glow(cx, 345, 235, s.dark ? 0x5aa9_e052 : 0xffff_ffd8)
        }
        glassBeads(c, s, t, surf)
        let water = ramp(0.72, 0.9, t) * (1 - ramp(3.36, 3.56, t))
        c.veil(water) { c.sea(s, t + 10, surf, front: false) }
        rainfall(c, s, t, slow, mist, surf)
        film(c, s, t, slow)
        let origin = { (start: Double) in GoalWhale.surface(start, home: 680)(cx, 0) }
        if t < hit + 0.75 { c.impact(t, start: hit - 0.02, at: cx, origin: origin(hit - 0.02), power: 1.25, surf, front: false, night: s.dark) }
        if after > 0, after < 0.95 {
            for q in GoalSeed.particles[20..<54] {
                let x = cx + (q[0] - 0.5) * 640 * after, py = surf(cx, 0) - (330 + q[1] * 560) * after + 1150 * after * after
                if py < surf(x, 0), !(py < 185 && abs(x - cx) < 150) { c.oval(x, py, 2.2 + 5 * q[2], 2.6 + 6 * q[2], s.dark ? 0xa8e0_ffff : 0x5db3_e4ff) }
            }
        }
        hero(c, s, t, end)
        c.veil(water) { c.sea(s, t + 10, surf, front: true) }
        if t < hit + 0.75 { c.impact(t, start: hit, at: cx, origin: origin(hit), power: 1.45, surf, front: true, night: s.dark) }
        let splash = pulse(t, hit - 0.01, hit + 0.17, hit + 0.46)
        c.veil(min(1, splash * 1.6)) {
            c.clip(.make { $0.rect(s.left, 0, s.right - s.left, surf(cx, 0) + 9) })
            c.local(cx, surf(cx, 0) + 14, 1.75 * splash, ky: 1.5 * splash) {
                c.fill(crown, .down(-103, 23, 0xeafb_ffdd, 0x5eb2_e6cc, 0x9de9_ff88))
                c.stroke(crown, 0xf2fd_ffff, 1.4)
            }
        }
    }

    /// Beads that stay on the glass; every fourth runs down in a streak.
    private static func glassBeads(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ surf: GoalSurface) {
        let leaving = 1 - ramp(3.0, 3.3, t)
        for (i, b) in beads.enumerated() {
            let age = t - 0.5 - 1.35 * Double(i) / 74
            if age <= 0 { continue }
            let run = i % 4 == 0 ? max(0, age - 0.18) * (120 + 230 * b[3]) * (t < 1.98 ? 1 : 0.96) : 0
            let x = s.across(b[0]), y = 40 + b[1] * 600 + run, q = 1.8 + 4.4 * b[2] * b[2]
            if y > surf(x, 0) - 4 || (t > 1.9 && y < 185 && abs(x - cx) < 150) { continue }
            c.veil(min(1, age * 9) * leaving * 0.92) {
                if run > 3 {
                    let l = min(run, 72)
                    c.fill(.make { $0.rect(x - q * 0.55, y - l, q * 1.1, l) }, .down(y - l, y, 0x8fd2_f500, s.dark ? 0x8fd2_f566 : 0x6bb9_e566))
                }
                c.oval(x + 0.7, y + 1.6, q, q * 1.13, s.dark ? 0x0010_2b66 : 0x1c52_7655)
                c.fill(.oval(x, y, q, q * 1.13), .down(y - q, y + q, s.dark ? 0x2f6f_9cff : 0x79bf_e6ff, s.dark ? 0xa3dc_f7ff : 0xe2f6_ffff))
                c.oval(x - q * 0.32, y - q * 0.42, q * 0.3, q * 0.24, 0xffff_ffee, -0.5)
            }
        }
    }

    /// Every drop falls onto the edge of a real card, or into the water once it is higher.
    private static func rainfall(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ slow: Double, _ mist: Double, _ surf: GoalSurface) {
        if t > 2.9 { return }
        for d in rain {
            let age = slow - d.at
            if age <= 0 { continue }
            let x = s.across(d.x / GoalStage.width)
            let edge = mist > 0.55 ? 999 : s.boxes.isEmpty ? 400 : s.boxes[min(s.boxes.count - 1, Int(d.pick * Double(s.boxes.count)))].y
            let target = min(max(150, edge), surf(x, 0) + 3)
            let y = 20 + 1500 * age * age + 260 * age, land = ((67600 + 6000 * (target - 20)).squareRoot() - 260) / 3000
            if age < land {
                if t > 2.0, y < 190, abs(x - cx) < 152 { continue }
                c.veil(1 - ramp(2.7, 2.88, t)) { tear(c, x, y, d.r, 1 + min(1.5, age * 3) * (t < 1.98 ? 1 : 0.35)) }
                continue
            }
            let u = (age - land) / 0.26, k = d.r / 5
            if u >= 1 { continue }
            c.veil(1 - u) {
                c.stroke(.oval(x, target, 4 + 26 * u * k, 1.5 + 5 * u), s.dark ? 0xbfe9_ffff : 0x3d94_cdff, 2 * (1 - u) + 0.4)
                for i in -2...2 {
                    let n = Double(i), up = 46 * u * (1 - u) * (1.6 - abs(n) * 0.3) * k
                    c.oval(x + n * 13 * u + d.lean * 9, target - up - 1, 1.9 * (1 - u * 0.5), 2.3 * (1 - u * 0.5), s.dark ? 0xbfe9_ffff : 0x4fa5_daff)
                }
            }
        }
    }

    private static func tear(_ c: GoalPen, _ x: Double, _ y: Double, _ r: Double, _ stretch: Double) {
        let top = -1.5 * stretch - 0.8, neck = -0.9 * stretch, round = 0.5523
        let p = GoalPath.make { p in
            p.move(0, top)
            p.curve(0.25, neck, 1, -0.35, 1, 0.25)
            p.curve(1, 0.25 + round, round, 1.25, 0, 1.25)
            p.curve(-round, 1.25, -1, 0.25 + round, -1, 0.25)
            p.curve(-1, -0.35, -0.25, neck, 0, top)
            p.close()
        }
        c.local(x, y, r) {
            c.fill(p, .down(-2 * stretch, 1.2, 0xa6de_faff, 0x3f98_d6ff))
            c.stroke(p, 0x2676_b0ff, 0.16)
            c.oval(-0.38, 0.12, 0.2, 0.36, 0xffff_ffd9, 0.25)
        }
    }

    /// Water collects along the top edge and pulls the drops out of it.
    private static func film(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ slow: Double) {
        let shown = ramp(0.2, 0.62, t) * (1 - ramp(1.92, 2.2, t))
        if shown == 0 { return }
        let bulge = 46 * pulse(t, 1.12, 1.68, 1.9)
        let pulling = rain.compactMap { d -> (x: Double, r: Double, k: Double)? in
            let f = (slow - d.at) / 0.16
            guard f > -1, f < 0.55 else { return nil }
            return (s.across(d.x / GoalStage.width), d.r, d.r * 2.7 * (f < 0 ? 1 + f : 1 - f / 0.55))
        }
        let p = GoalPath.make { p in
            p.move(s.left - 4, -4)
            for x in stride(from: s.left - 4, through: s.right + 5, by: 3) {
                var q = 9 + 4 * sin(x * 0.045 + t * 3) + 3 * sin(x * 0.11 - t * 2) + bulge * bell((x - cx) / 40)
                for d in pulling { q += d.k * bell((x - d.x) / (d.r * 1.5)) }
                p.line(x, q * shown)
            }
            p.line(s.right + 5, -4)
            p.close()
        }
        c.fill(p, .down(0, 52, 0x7cc4_ecff, 0x4aa0_daff))
        c.stroke(p, 0x2676_b0ff, 1.6)
        c.save()
        c.clip(p)
        c.fill(.make { $0.rect(s.left, 0, s.right - s.left, 4) }, .flat(0xffff_ff59))
        c.restore()
    }

    /// The figure soaks up to the edge, hangs, looks down, falls and bursts out smiling.
    private static func hero(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ end: Double) {
        guard t < 0.38 || t > 1.14, t < 2.06 || t >= 2.16 else { return }
        let home = s.home, x = home.midX, y = home.midY, k = home.w / 110
        var px = cx, py: Double, z = 2.05, sy: Double, angle = 0.0, blink = 0.0, look = 0.0
        let hang = ramp(1.16, 1.66, t)
        if t < 0.38 {
            let up = ramp(0.02, 0.34, t)
            px = mix(x, x - 70, up)
            py = mix(y, -46, up * up)
            z = k * (1 + 0.5 * up)
            sy = 1 + 0.75 * sin(.pi * up)
        } else if t < 1.76 {
            py = mix(-105, 52, hang) + 5 * sin(t * 13) * hang
            sy = 1 + 0.16 * hang + 0.05 * sin(t * 13)
            angle = 0.045 * sin(t * 9) * hang
            look = series(t, [(1.2, 0), (1.34, -1.8), (1.46, 1.8), (1.6, 0)])
            blink = pulse(t, 1.62, 1.67, 1.73)
        } else if t < 2.06 {
            let fall = clip01((t - 1.76) / 0.3)
            py = 52 + 468 * fall * fall
            sy = 1.16 + 0.22 * fall
        } else {
            py = series(t, [(2.16, 535), (2.46, 322), (2.72, 384), (2.96, 360), (3.08, 368), (3.55, y)])
            z = series(t, [(2.16, 1.1), (2.44, 2.5), (3.06, 2.36), (3.55, k)])
            px = mix(cx, x, end)
            angle = 0.18 * sin(.pi * ramp(2.2, 2.62, t)) * sin(t * 11) - 0.22 * sin(.pi * end)
            sy = 1 + 0.17 * pulse(t, 2.16, 2.27, 2.42) - 0.09 * pulse(t, 2.42, 2.52, 2.66)
            blink = pulse(t, 2.76, 2.81, 2.87)
        }
        c.veil(t < 0.38 ? 1 - ramp(0.3, 0.38, t) : 1) {
            if t > 1.14, t < 1.76 {
                c.draw(.make { p in
                    p.move(cx - 24 * hang, -4)
                    p.quad(cx - 9, py - 120, cx, py - 88)
                    p.quad(cx + 9, py - 120, cx + 24 * hang, -4)
                    p.close()
                }, 0x5aaa_deff)
            }
            c.local(px, py, z / sy.squareRoot(), angle, ky: z * sy) {
                c.translate(-55, -60)
                c.figure(GoalArt.drop, blink: blink, look: look)
                c.veil(pulse(t, 2.36, 2.6, 3.0)) { c.stroke(sparkle, 0xe1a2_29ff, 4) }
                c.veil(ramp(3.3, 3.55, t)) { c.oval(55, 96, 46, 7, 0x74be_ec11, line: 0x74be_ecff, 2.35) }
            }
        }
    }
}
