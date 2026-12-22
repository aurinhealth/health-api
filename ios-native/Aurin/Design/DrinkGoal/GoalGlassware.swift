import Foundation

/// How far the scene has taken the screen: in, and out again at the end.
private func stage(_ t: Double, _ start: Double = 0.18, _ end: Double = 0.72) -> Double {
    ramp(start, end, t) * (1 - ramp(2.18, 2.76, t))
}

/// The screen becomes the aquarium and the fish jumps over the water.
enum GoalAquarium {
    static let length = 2.78
    private static let weed = GoalPath(svg: "M0 0C-34-91 23-116-12-196Q45-133 19-89Q-4-48 0 0")
    private static let vein = GoalPath(svg: "M0 0Q-6-75 9-111")
    private static let tail = GoalPath(svg: "M0 0L12-8V8Z")

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let x = s.home.midX, y = s.home.midY, k = s.home.w / 110
        let g = stage(t, 0.015, 0.69), level = 338 + 3 * sin(t * 9)
        c.veil(g) { tank(c, s, t, level) }
        c.veil(1 - g) {
            c.local(x, y, k) {
                c.translate(-55, -55)
                c.figure(GoalArt.aquarium)
            }
        }
        fish(c, x, y, k, g, t)
        for (start, cx) in [(1.1, 150.0), (1.74, 278)] {
            let v = (t - start) / 0.42
            if v <= 0 || v >= 1 { continue }
            c.veil(1 - v) {
                c.oval(cx, level, 9 + 103 * v, 3 + 12 * v, 0xffff_ff38, line: 0xe3ff_fdff, 3)
                for q in GoalSeed.particles.prefix(21) {
                    let h = level - 330 * v * (q[1] + 0.4) + 585 * v * v
                    if h < level { c.oval(cx + (q[0] - 0.5) * 311 * v, h, 1 + q[2] * 4, 2 + q[2] * 6, 0xdeff_faff, q[0] - 0.5) }
                }
            }
        }
    }

    private static func fish(_ c: GoalPen, _ x: Double, _ y: Double, _ k: Double, _ g: Double, _ t: Double) {
        let leap = clip01((t - 1.11) / 0.66), turn = ramp(0.72, 0.86, t) - ramp(1.38, 1.55, t)
        let px = series(t, [(0, 292), (0.78, 90), (1.11, 150), (1.77, 278), (1.95, 290), (2.37, 104)])
        let py = t < 1.11 ? series(t, [(0, 576), (0.64, 546), (0.87, 582), (1.11, 338)])
            : t < 1.77 ? 338 - 442 * leap * (1 - leap) : series(t, [(1.77, 338), (2.04, 531), (2.45, 457)])
        let angle = g * (0.09 * sin(11 * t) - 0.99 * pulse(t, 0.87, 1.1, 1.45) - 1.04 * pulse(t, 1.47, 1.76, 2.1))
        c.local(mix(x - k, px, g), mix(y - 38 * k, py, g), mix(k, 3.05, g), angle) {
            c.scale((turn > 0.5 ? -1 : 1) * (0.35 + 0.65 * abs(1 - 2 * turn)), 1)
            c.local(10, 0, 1, 0.28 * sin(t * 28) * g) { c.draw(tail, 0xfd9c_42ff, line: GoalArt.ink) }
            c.oval(0, 0, 15, 9, 0xffb3_56ff, line: GoalArt.ink, 2.35)
            c.oval(-7 + 1.6 * pulse(t, 1.24, 1.41, 1.57), -2, 2.5, 2.5, 0x1418_1cff)
            c.veil(g) { c.oval(-8, -3, 0.75, 0.75, 0xffff_ffff) }
        }
    }

    private static func tank(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ level: Double) {
        c.field(s, s.dark ? [0x1020_2fff, 0x663e_26ff, 0xad77_2dff] : [0xfff9_deff, 0xffde_a0ff, 0xedac_5aff])
        c.glow(277, 309, 146, 0xfff2_aa80)
        let water: [Tint] = s.dark ? [0x4198_8dff, 0x1257_5dff, 0x0928_34ff] : [0xa1f0_d7ff, 0x4fba_bbff, 0x1376_7cff]
        c.fill(.make { $0.rect(s.left, level, s.right - s.left, GoalStage.height) }, .linear(water, x0: 0, y0: level, x1: 0, y1: 812))
        c.oval(196, level, 210 + s.bleed, 11, 0xfff6_bb88, line: 0xfffa_e5ff, 2)
        for i in 0..<9 {
            let n = Double(i), x = s.across((52 * n + 11 * sin(t * 4 + n)) / GoalStage.width)
            c.draw(.make { p in
                p.move(x, 345)
                p.line(x + 26, 345)
                p.line(x - 142, 757)
                p.close()
            }, 0xffec_ac18)
        }
        for (i, q) in GoalSeed.particles.prefix(22).enumerated() {
            let right = i % 2 == 1, x = right ? 375 - q[0] * 74 : 4 + q[0] * 92
            c.local(s.side(x), 759, 1.1 * q[1] + 0.55, 0.22 * sin(t * 3 + Double(i)) - (right ? 0.19 : -0.19)) {
                c.draw(weed, i % 3 != 0 ? 0x2376_5dff : 0x7fbb_55ff, line: 0x155b_51ff, 2)
                c.stroke(vein, 0xb3dc_824f, 3)
            }
        }
        c.draw(.make { p in
            p.move(s.left, 702)
            p.line(0, 702)
            p.quad(85, 672, 185, 718)
            p.quad(285, 764, 400, 695)
            p.line(s.right + 7, 695)
            p.line(s.right + 7, 856)
            p.line(s.left, 856)
            p.close()
        }, s.dark ? 0x9561_35ff : 0xe9b4_68ff)
        for q in GoalSeed.particles {
            c.oval(s.across(q[0]), 730 + q[1] * 130 - 32 * cos(6 * q[0]), q[2] * 9 + 1, q[2] * 5 + 1, q[2] > 0.5 ? 0xffdc_9699 : 0x7046_2777, q[0])
        }
        c.bubbles(s, t, 53, 0xe1ff_f6ff, rate: 163, top: 351)
        for right in [false, true] {
            c.local(right ? s.right : s.left, 0, right ? -1 : 1, ky: 1) {
                c.stroke(wall, 0xffff_ff60, 7)
                c.stroke(shine, 0xffff_ff95, 3)
            }
        }
    }

    private static let wall = GoalPath(svg: "M12 235V703Q12 740 38 751")
    private static let shine = GoalPath(svg: "M26 271V390")
}

/// The glass grows over the whole screen; ice, lemon and a straw fall in.
enum GoalLemonade {
    static let length = 2.78
    private static let wedge = GoalPath(svg: "M1 0L9 0Q9 3.5 6.4 6Z")
    private static let cube = GoalPath.make { $0.roundRect(-53, -53, 106, 106, 20) }
    private static let cubeLight = GoalPath(svg: "M-40 34V-24Q-40-41-22-41H29L13-24H-23Z")
    private static let cubeShade = GoalPath(svg: "M-41 37H30Q40 37 40 22V-20L24 15Z")
    private static let smallCube = GoalPath(svg: "M33 42l13-5 5 13-13 5Z")

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let x = s.home.midX, y = s.home.midY, k = s.home.w / 110, g = stage(t, 0.02, 0.71), dark = s.dark
        // One continuous silhouette, from the 64-unit rim of the figure to the edges of the phone.
        let rim = mix(y - 32 * k, 274, g), bottom = mix(y + 43 * k, 867, g)
        let center = mix(x, GoalStage.width / 2, g), half = mix(32 * k, 212 + s.bleed, g), foot = mix(22 * k, 201 + s.bleed, g)
        let tint: Tint = dark ? 0x1020_2fff : 0xfffb_d9ff
        c.veil(g) { c.field(s, dark ? [0x1020_2fff, 0x2544_44ff, 0x5944_1cff] : [0xfffb_d9ff, 0xfaff_ebff, 0xcfe9_9eff]) }
        let glass = GoalPath.make { p in
            p.move(center - half, rim)
            p.quad(center, rim + 34 * g, center + half, rim)
            p.line(center + foot, bottom)
            p.line(center - foot, bottom)
            p.close()
        }
        c.draw(glass, dark ? 0x1b47_54ff : 0xeafb_f8ff)
        c.save()
        c.clip(glass)
        c.translate(center, rim)
        c.scale(half / 212, (bottom - rim) / 593)
        c.translate(-196, -274)
        drink(c, s, t, g)
        c.restore()
        c.veil(1 - ramp(0.78, 1, g)) { c.stroke(glass, GoalArt.ink, mix(2.35 * k, 4, g)) }
        c.veil(g) {
            c.draw(.make { p in
                p.move(center - half, rim)
                p.quad(center, rim - 33 * g, center + half, rim)
                p.quad(center, rim + 34 * g, center - half, rim)
                p.close()
            }, 0xffff_ff29, line: 0xffff_ffbc, 3)
            c.stroke(.make { p in
                p.move(center + half * 0.27, rim + 14 * g)
                p.line(center + half * 0.59, rim + 10 * g)
            }, 0xffff_ffff, 4)
        }
        // Straw, slice and ice move with the glass right through the final frame.
        let strawUp = 385 * pulse(t, 0.47, 0.89, 1.51), bendY = mix(y - 47 * k, 213 - strawUp, g)
        let straw = GoalPath.make { p in
            p.move(mix(x + 7 * k, 247, g), mix(y - 5 * k, 505 - strawUp, g))
            p.line(mix(x + 21 * k, 318, g), bendY)
            p.line(mix(x + 39 * k, 382, g), bendY)
        }
        c.stroke(straw, 0xd468_56ff, mix(4 * k, 22, g))
        c.veil(g) { c.stroke(straw, 0xf993_62ff, 10 * g) }
        let away = pulse(t, 0.45, 1.19, 1.72)
        let lemonX = mix(x - 28 * k, s.side(79 - 165 * away), g)
        let lemonY = rim + mix(k, 10 - 29 * away - 10 * pulse(t, 1.72, 1.79, 1.92), g)
        citrus(c, lemonX, lemonY, mix(k, 5.08, g), 4 * (1 - away) * g)
        c.veil(1 - g) {
            c.oval(lemonX, lemonY, 13 * k, 13 * k, 0xffdb_72ff, line: GoalArt.ink, 2.35 * k)
            c.local(x, y, k) {
                c.translate(-55, -55)
                c.draw(smallCube, 0xffff_ff99, line: 0xffff_ffff)
            }
        }
        // A calm ground for the number.
        c.veil(ramp(0.72, 1, g)) {
            c.fill(.make { $0.rect(s.left, 0, s.right - s.left, 211) }, .down(165, 211, tint, tint & 0xffff_ff00))
        }
        c.local(center, mix(y + 21 * k, 625, g), mix(k, 5.65, g)) {
            c.translate(-55, -76)
            c.face(76, blink: pulse(t, 1.72, 1.78, 1.84))
        }
    }

    /// The lemonade with its ice, in the mockup's screen points.
    private static func drink(_ c: GoalPen, _ s: GoalStage, _ t: Double, _ g: Double) {
        let top = mix(261, 740 - 411 * ramp(0.19, 0.87, t) + 7 * sin(t * 9), g)
        let surface = GoalPath.make { p in
            for i in stride(from: -20.0, to: 416, by: 3) {
                let y = top + 7 * sin(i * 0.029 + t * 6) + 3 * cos(0.041 * i - 8 * t)
                if i == -20 { p.move(i, y) } else { p.line(i, y) }
            }
            p.line(416, 870)
            p.line(-20, 870)
            p.close()
        }
        let lemon: [Tint] = s.dark ? [0xffd7_4cff, 0xd48c_1cff, 0x8d45_1aff] : [0xfff5_89ff, 0xffdb_39ff, 0xf998_18ff]
        c.fill(surface, .linear(lemon, x0: 0, y0: top, x1: 0, y1: 878))
        c.veil(1 - ramp(0, 0.29, g)) {
            c.fill(.make { $0.rect(-18, 274, 431, 600) }, .down(274, 867, 0x74be_ecff, 0x2f86_c4ff))
            c.oval(70, 424, 66, 32, 0xffff_ff85, -0.489)
        }
        var inside = s
        inside.bleed = 0
        c.veil(g) {
            c.save()
            c.clip(surface)
            c.bubbles(inside, t, 96, 0xffff_ffff, rate: 202, top: top)
            c.glow(140, 478, 200, 0xfffc_c876)
            c.restore()
            for i in 0..<3 { ice(c, i, t) }
            for q in GoalSeed.particles {
                let x = q[0] * GoalStage.width, h = top + 7 * sin(x * 0.029 + t * 6) - q[2] * 16 * ramp(0.7, 1.38, t) + q[1] * 11
                c.oval(x, h, 3 + 9 * q[1], 3 + 8 * q[1], 0xfffe_f1b8)
            }
            for side in [-1.0, 1] {
                let a = 196 + side * 183
                c.stroke(.make { p in
                    p.move(a, 286)
                    p.line(a - side * 12, 820)
                }, 0xffff_ff62, 11)
                c.stroke(.make { p in
                    p.move(a - side * 15, 301)
                    p.line(a - side * 19, 461)
                }, 0xffff_ffaa, 3)
            }
        }
    }

    private static func ice(_ c: GoalPen, _ i: Int, _ t: Double) {
        let n = Double(i), v = clip01((t - 0.18 - n * 0.173) / 0.58), after = max(0, t - 0.76 - n * 0.173)
        if v == 0 { return }
        let bump = pulse(t, 1.03, 1.125, 1.29)
        let x = [94.0, 270, 180][i] + [36.0, -31, 2][i] * bump + 13 * sin(5 * t + n)
        let y = mix(-75, [507.0, 488, 375][i], v * v) + 53 * sin(13 * after) * exp(-3 * after) + 11 * sin(t * 5 + n)
        c.local(x, y, 1, (n - 1) * 0.49 + sin(t * 4 + n) * 0.15 + (1 - v) * 3 + bump * (n - 1) * 0.44) {
            c.fill(cube, .linear([0xffff_ffec, 0xcdf6_ff75, 0xe7ff_ffcc], x0: -42, y0: -51, x1: 44, y1: 55))
            c.stroke(cube, 0xffff_ffff, 4)
            c.draw(cubeLight, 0xffff_ffab)
            c.draw(cubeShade, 0x82c7_d277)
            c.oval(12, -9, 6, 6, 0xffff_ffc0)
            c.oval(2, 6, 3, 3, 0xffff_ffff)
        }
    }

    private static func citrus(_ c: GoalPen, _ x: Double, _ y: Double, _ k: Double, _ angle: Double) {
        c.local(x, y, k, angle) {
            c.oval(0, 0, 13, 13, 0xffdb_72ff, line: GoalArt.ink, 2.35)
            c.oval(0, 0, 10, 10, 0xfffa_d3ff)
            for _ in 0..<8 {
                c.rotate(.pi / 4)
                c.draw(wedge, 0xffc6_41ff)
            }
        }
    }
}

/// The bottle shakes, its cap shoots off, the water sprays and the cap lands back.
enum GoalBottle {
    static let length = 2.78
    private static let ray = GoalPath(svg: "M-2 91L-40 315L35 315Z")
    private static let cap = GoalPath.make { $0.roundRect(-14, -5.5, 28, 11, 4) }
    private static let check = GoalPath(svg: "M44 46l7 7 15-16")

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let x = s.home.midX, y = s.home.midY, k = s.home.w / 110, g = stage(t, 0.01, 0.58)
        let shake = pulse(t, 0.18, 0.66, 0.82), recoil = pulse(t, 0.73, 0.85, 1.08), flight = clip01((t - 0.735) / 1.072)
        let bx = mix(x, 196, g) + shake * sin(t * 49) * 13, by = mix(y, 551, g) + recoil * 29
        c.veil(g) {
            c.field(s, s.dark ? [0x0b18_2cff, 0x1546_74ff, 0x0615_2eff] : [0xe1fa_ffff, 0xa3e6_eeff, 0x45a7_bfff])
            c.glow(196, 490, 332, s.dark ? 0x4ccf_ff85 : 0xffff_ffd0)
            for i in 0..<19 { c.local(196, 482, 1, Double(i) * 0.331 + 0.13 * t) { c.draw(ray, 0xffff_ff11) } }
            c.oval(196, 715, 105 + recoil * 13, 15, 0x0633_5b40)
        }
        if t > 0.73 { spray(c, t, by) }
        c.local(bx, by, mix(k, 3.52, g), shake * 0.136 * sin(42 * t)) {
            c.translate(-55, -55)
            c.figure(GoalArt.bottle, blink: recoil)
            c.veil(shake) {
                for q in GoalSeed.particles.prefix(23) {
                    let up = (q[1] * 61 + 120 - 74 * t).truncatingRemainder(dividingBy: 25)
                    c.oval(36 + q[0] * 37, 35 + up, 1.1 + q[0], 1.1 + q[0], 0xc7f5_ffaf)
                }
            }
            let capY = 14.5 - 203 * flight * (1 - flight) - 4 * pulse(t, 1.807, 1.86, 1.94) * g
            c.local(55 + 27 * sin(flight * tau), capY, 1, flight * tau) {
                c.draw(cap, 0x85bd_eaff, line: GoalArt.ink)
                c.veil(g) {
                    for i in stride(from: -9.0, to: 11, by: 4) {
                        c.stroke(.make { p in
                            p.move(i, -2)
                            p.line(i, 2)
                        }, 0x4c8d_bbff, 1.6)
                    }
                }
            }
            let done = ramp(1.81, 2.067, t)
            if done > 0 { c.stroke(check, 0xffff_ffff, 4, drawn: done, of: 31.8) }
        }
        c.veil(g) { drips(c, s, t) }
    }

    private static func spray(_ c: GoalPen, _ t: Double, _ by: Double) {
        let force = pulse(t, 0.735, 0.96, 1.61)
        c.veil(force) {
            for i in -5...5 {
                let n = Double(i), height = (126 + 82 * GoalSeed.particles[i + 5][1]) * force
                let sx = 196 + 4 * n, sy = by - 139, dx = n * 38 + 14 * sin(n * 10 + t * 14)
                let p = GoalPath.make { p in
                    p.move(sx - 11, sy + 22)
                    p.quad(sx + dx * 0.44, sy - height * 1.65, sx + dx, sy - height * 0.52)
                    p.quad(sx + dx * 0.42, sy - height * 1.44, sx + 10, sy + 22)
                }
                c.fill(p, .down(sy - height, sy, 0xfcff_ffff, 0x83d9_ffff, 0x309f_d8ff))
                c.stroke(p, 0xe5ff_ffac, 1.8)
            }
        }
        for q in GoalSeed.particles {
            let dt = t - 0.743 - 0.49 * q[0]
            if dt <= 0 || dt > 0.94 { continue }
            let speed = 596 + 391 * q[2], dx = (q[1] - 0.5) * 968, fall = 2160 * dt - speed, r = 1 + 6 * q[3]
            let p = GoalPath.oval(196 + dx * dt, 424 - speed * dt + 1080 * dt * dt, r, r * (1 + abs(fall) * 0.0015), atan2(-dx, fall))
            c.veil(1 - ramp(0.56, 0.88, dt)) { c.draw(p, 0x84da_faff, line: 0xedff_ffff, 1.5) }
        }
    }

    /// Drops run down the glass of the screen.
    private static func drips(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        for q in GoalSeed.particles.prefix(37) {
            let v = t - 1.024 - 0.69 * q[0]
            if v < 0 { continue }
            let x = s.side(q[1] > 0.5 ? 319 + 71 * q[2] : 6 + 72 * q[2]), y = 206 + 275 * q[3] + 239 * v * v, w = 2 + 7 * q[0]
            c.veil(ramp(0, 0.084, v)) {
                c.stroke(.make { p in
                    p.move(x, y)
                    p.quad(x + 6 * sin(v * 6), y - 24, x, y - min(239 * v * v, 126))
                }, 0xe1ff_ff6a, w * 0.96)
                c.oval(x, y, w, w * 1.29, 0x57b0_e6a3, line: 0xdeff_ffb0, 1)
                c.oval(x - w * 0.32, y - w * 0.54, w * 0.26, w * 0.4, 0xffff_ffff, 0.4)
            }
        }
    }
}

/// "Just a line": the bar fills and a light runs along it.
enum GoalBarLine {
    static let length = 1.85

    static func draw(_ c: GoalPen, _ s: GoalStage, _ t: Double) {
        let b = s.home, bar = GoalPath.make { $0.roundRect(b.x, b.y, b.w, b.h, min(4, b.h / 2)) }
        c.save()
        c.clip(bar)
        c.draw(bar, s.dark ? 0x3558_6aff : 0xb7d6_e5ff)
        c.fill(.make { $0.rect(b.x, b.y, b.w * mix(s.from, 1, ramp(0, 0.41, t)), b.h) }, .flat(0x419f_c8ff))
        let mid = b.x - 46 + (b.w + 92) * ramp(0.28, 1.14, t)
        c.fill(bar, .linear([0xddff_ff00, 0xe6ff_ffff, 0xddff_ff00], x0: mid - 46, y0: 0, x1: mid + 46, y1: 0))
        c.restore()
    }
}
