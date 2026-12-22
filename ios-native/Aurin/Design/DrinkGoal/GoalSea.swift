import Foundation

/// The height of the water at `x`; `layer` 1 and 2 are the waves behind.
typealias GoalSurface = (_ x: Double, _ layer: Double) -> Double

// Water shared by the whale and the drop.
extension GoalPen {
    func sea(_ s: GoalStage, _ t: Double, _ surf: GoalSurface, front: Bool) {
        let level = surf(196, 0)
        for layer in front ? [0] : [2, 1] {
            let j = Double(layer)
            var points: [GoalPoint] = []
            for x in stride(from: s.left - 2, through: s.right + 3, by: 3) { points.append(GoalPoint(x: x, y: surf(x, j))) }
            let edge = GoalPath.make { p in
                p.move(points[0].x, points[0].y)
                for q in points.dropFirst() { p.line(q.x, q.y) }
            }
            var body = edge
            body.line(s.right + 3, 860)
            body.line(s.left - 2, 860)
            body.close()
            if layer == 2 {
                fill(body, .flat(s.dark ? 0x74be_ecff : 0xb4e7_faff))
            } else if layer == 1 {
                let colors: [Tint] = s.dark ? [0x287a_aaff, 0x123b_59ff, 0x0617_26ff] : [0x78ce_ecff, 0x2f86_c4ff, 0x183c_59ff]
                fill(body, .linear(colors, x0: 0, y0: level - 20, x1: 0, y1: max(875, level + 320)))
            } else {
                save()
                clip(body)
                depth(s, t, surf, level)
                restore()
            }
            stroke(edge, layer > 0 ? 0xdcf4_ff96 : 0xdffa_ffff, layer > 0 ? 1.7 : 3)
            if layer == 0 { foam(s, t, surf) }
        }
    }

    /// Inside the front water: its colour, light bands, bubbles and rings.
    private func depth(_ s: GoalStage, _ t: Double, _ surf: GoalSurface, _ level: Double) {
        let deep = max(level + 280, 860)
        let colors: [Tint] = s.dark ? [0x419f_c8ff, 0x1959_84ff, 0x123b_59ff, 0x0923_3bff, 0x0617_26ff]
            : [0x85db_f4ff, 0x419f_c8ff, 0x2f86_c4ff, 0x246c_9dff, 0x183c_59ff]
        veil(0.43) {
            fill(.make { $0.rect(s.left, 0, s.right - s.left, GoalStage.height) }, .linear(colors, x0: 0, y0: level - 16, x1: 0, y1: deep))
        }
        glow(308, level, 187, s.dark ? 0x96dc_ff66 : 0xdcf4_ff77)
        // Refraction bands diffuse into the depth, at different speeds.
        let first = -Int((s.bleed / 38).rounded(.up)), last = 13 - first
        let bands = GoalPath.make { p in
            for n in first..<last {
                let i = Double(n)
                let x = i * 38 + sin(i * 1.6 + t * 2) * 16
                let sway = sin(i * 2), w = 6 + 19 * sway * sway
                let d = 95 + 28 * sin(i * 125 + t)
                p.move(x, level - 50)
                p.line(x + w, level - 50)
                p.line(x - d + 2 * w, level + 380)
                p.line(x - d - w, level + 380)
                p.close()
            }
        }
        fill(bands, .down(level - 27, level + 300, 0xdcf4_ff21, 0xdcf4_ff00))
        for q in GoalSeed.particles.prefix(55) {
            let rise = (q[1] * 730 - t * (40 + 85 * q[3]) + 800).truncatingRemainder(dividingBy: 730)
            let y = level + rise
            let x = s.across(q[0]) + sin(y * 0.032 + t * 2) * 8
            let size = 0.9 + 4.4 * q[2] * q[2]
            if y > 855 || y < surf(x, 0) + 8 { continue }
            oval(x, y, size, size, 0xcae9_fb17, line: 0xdcf4_ff66, 0.85)
            oval(x - size * 0.28, y - size * 0.38, size * 0.32, size * 0.23, 0xffff_ffaa, -0.52)
        }
        for q in GoalSeed.particles.prefix(32) {
            let x = 308 + sin(t * 3 + 13 * q[0]) * (20 + 120 * q[1])
            let y = surf(x, 0) + 4 + q[1] * 111
            oval(x, y, 1 + q[2] * (2 + 10 * q[3]), 0.5 + q[2] * 0.9, 0xdcf4_ff66, -0.055)
        }
        for (at, start) in [(257.0, 0.935), (119.0, 1.67)] {
            let u = t - start
            if u < 0 || u > 0.56 { continue }
            for i in 0..<3 {
                let radius = (u - Double(i) * 0.06) * 380
                if radius <= 0 { continue }
                veil(0.8 * (1 - u / 0.56)) {
                    stroke(.oval(at, surf(at, 0) + 9 + u * 42, radius, 4 + radius * 0.12), 0xdcf8_ffff, 3.6 - Double(i))
                }
            }
        }
    }

    private func foam(_ s: GoalStage, _ t: Double, _ surf: GoalSurface) {
        for i in 0..<35 {
            let x = s.across((Double(i) * 89 + t * 33).truncatingRemainder(dividingBy: 410) / GoalStage.width)
            let r = GoalSeed.particles[i][3], y = surf(x, 0)
            oval(x, y + r * 7, 1 + r * 4, 0.6 + r, 0xdcf4_ffb0, atan((surf(x + 3, 0) - y) / 3))
        }
    }

    /// At contact a continuous lip pulls into fingers. The detached spray then
    /// follows ballistic trajectories independently of the receding wave.
    /// `origin` is where the water stood at the hit.
    func impact(_ t: Double, start: Double, at: Double, origin: Double, power: Double, _ surf: GoalSurface, front: Bool, night: Bool) {
        let u = t - start
        if u < 0 || u > 0.72 { return }
        let shown = ramp(0, 0.044, u) * (1 - ramp(0.2, 0.48, u)), outer = alpha
        save()
        if front {
            // A low mass of aerated water rolls outwards behind the fast jets.
            let v = clip01(u / 0.52), roll = 4 * v * (1 - v)
            alpha = outer * roll
            for (i, q) in GoalSeed.particles.prefix(42).enumerated() where roll > 0 {
                let x = at + (q[0] - 0.5) * (75 + 450 * u) * power
                let y = surf(x, 0) + 7 + 13 * q[1] - 16 * roll
                let size = (2 + 10 * q[2]) * roll
                oval(x, y, size * 1.65, size, i % 3 != 0 ? 0xdcf4_ff98 : 0xf4fc_ffac)
            }
        }
        if shown > 0 {
            alpha = outer * shown
            for sign in [-1.0, 1] {
                save()
                translate(at, surf(at, 0) + (front ? 16 : -5))
                scale(sign, 1)
                for i in 0..<5 { finger(i, u, sign > 0, power, front: front, night: night) }
                restore()
            }
        }
        for i in stride(from: front ? 0 : 1, to: GoalSeed.particles.count, by: 2) {
            let q = GoalSeed.particles[i]
            let dt = u - 0.113 * q[2]
            if dt <= 0 { continue }
            let side = q[1] < 0.5 ? -1.0 : 1, vx = side * (50 + 385 * q[0]) * power, vy = (180 + 575 * q[3]) * power
            let x = at + side * (14 + 43 * q[5]) + vx * dt
            let y = origin + q[5] * 24 - vy * dt + 1190 * dt * dt
            let size = (0.65 + 4.4 * q[4] * q[4] * q[4]) * power
            if x < -10 || x > 403 || (dt > 0.115 && y > surf(x, 0) + 18) { continue }
            alpha = outer * ramp(0, 0.036, dt) * (1 - ramp(0.38, 0.60, dt))
            let fall = 2380 * dt - vy, angle = atan2(fall, vx)
            oval(x, y, size * (1 + abs(fall) * 0.0015), size, night ? 0x96dc_ffff : 0x419f_c8ff, angle)
            oval(x - size * 0.17, y - size * 0.23, size * 0.81, size * 0.68, 0xdcf4_ffff, angle)
            if q[4] > 0.76 { oval(x - 1, y - 1, size * 0.39, size * 0.35, 0xffff_ffff) }
        }
        restore()
    }

    private func finger(_ i: Int, _ u: Double, _ right: Bool, _ power: Double, front: Bool, night: Bool) {
        let q = GoalSeed.particles[i + (right ? 38 : 29) + (front ? 7 : 0)], n = Double(i)
        let v = clip01((u - n * 0.008) / (0.29 + 0.13 * q[1])), lift = 4 * v * (1 - v)
        if lift <= 0 { return }
        let h = (front ? 56.0 : 101) * power * (0.45 + 0.84 * q[2]) * lift
        let x = (front ? 12.0 : 19) + n * 12, width = (65 + n * 15) * power * v
        let tip = x + width, lip = 3 + 6 * q[3]
        let p = GoalPath.make { p in
            p.move(x - 28, 10)
            p.curve(x + 10, -h * 0.23, tip - 28, -h * 0.95, tip, -h)
            p.curve(tip + lip * 1.8, -h - 4, tip + lip, -h + lip * 1.5, tip - lip * 0.4, -h + lip * 1.6)
            p.curve(tip - 27, -h * 0.55, x + 22, 0, x + 32, 9)
        }
        fill(p, .down(-h, 11, 0xf4fc_ffff, 0x96dc_ffff, night ? 0x287a_aa00 : 0x52b5_ec00))
        stroke(p, 0xe1fa_ff55, 1)
        oval(tip + 2, -h, lip * 0.79, lip * 0.56, 0xecfb_ffff, -0.5)
    }
}
