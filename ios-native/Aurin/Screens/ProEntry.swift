import SwiftUI
import UIKit

// The ways into the offer of Pro (Pro concept, mockup v29, Petr 2026-11-14):
// from Manage Subscription (and Settings' "Upgrade to Aurin Pro") the gold
// card's outline becomes the phone's frame, its words break into grains that
// form the headline and the coach's icon flies up into the phone; from a page
// "Unlock with Pro" travels down into Continue while the chart's card gives its
// outline to the frame; from Aurin Age the orb's ring does it and the orb turns
// into the coach's lights. All times and curves are the mockup's.

/// Words on a page that break into grains and form the headline.
struct ProCaption {
    let text: String
    /// Where they stand, in screen points.
    let frame: CGRect
    var font: Font = Typo.body
    var color: Color = Palette.muted
    var alignment: TextAlignment = .center
}

/// Where the offer was opened from and what of that page takes part in the way in.
struct ProEntry {
    enum Kind { case manage, page, age }
    let kind: Kind
    /// The outline that becomes the phone's frame (screen points).
    var outline: CGRect?
    var radius: CGFloat = 22
    var outlineColor: Color = Palette.hairline
    var outlineWidth: CGFloat = 1
    var caption: ProCaption?
    /// "Unlock with Pro", which becomes Continue.
    var pill: CGRect?
    /// Manage: the coach's icon, which flies into the phone.
    var icon: CGRect?
    /// Aurin Age: the orb, which turns into the coach's lights.
    var orb: CGRect?

    /// When the demo starts (s after the tap): the coach's icon is still flying from Manage.
    var demoStart: Double { kind == .manage ? 0.96 : 0.76 }

    /// How the coach's lights come into the phone.
    var lights: DemoLightsIn {
        switch kind {
        case .manage: return DemoLightsIn(angle: 0, scale: 1, delay: 0.18)
        case .page: return DemoLightsIn(angle: -120, scale: 0.4, delay: 0)
        case .age: return DemoLightsIn(angle: -70, scale: 0.8, delay: 0)
        }
    }
}

/// What on the page under the offer takes part in the way in. Pages mark their
/// chart and caption (proEntryOutline, proEntryCaption); a page sees `leaving`
/// and lets its parts go while the offer comes in.
@MainActor @Observable
final class ProEntrySpots {
    static let shared = ProEntrySpots()

    /// The offer is coming in over the page.
    var leaving = false
    @ObservationIgnored var outline: FrameBox?
    @ObservationIgnored var caption: (box: FrameBox, text: String)?
    /// Manage's way in, written by the page as it asks for the offer.
    @ObservationIgnored private var pending: (entry: ProEntry, at: Date)?

    func ask(_ entry: ProEntry) { pending = (entry, Date()) }

    /// The way in Manage just asked for (within a second).
    func take() -> ProEntry? {
        defer { pending = nil }
        guard let pending, Date().timeIntervalSince(pending.at) < 1 else { return nil }
        return pending.entry
    }

    /// The page's chart card and caption, where they can be seen.
    func page(pill: CGRect) -> ProEntry {
        let screen = UIScreen.main.bounds
        var entry = ProEntry(kind: .page, pill: pill)
        // The chart's card around it (Card's 16 pt), when it is on screen. The floating pill may
        // stand over the card's lower edge (TF 675: then the card gave no outline at all).
        if let rect = outline?.rect.insetBy(dx: -16, dy: -16), rect.width > 0, screen.intersects(rect) {
            entry.outline = rect
        }
        if let caption, caption.box.rect.width > 0, screen.contains(CGPoint(x: caption.box.rect.midX, y: caption.box.rect.midY)) {
            entry.caption = ProCaption(text: caption.text, frame: caption.box.rect)
        }
        return entry
    }
}

extension View {
    /// The card of this chart gives its outline to the phone's frame on the way into the offer.
    func proEntryOutline() -> some View { modifier(ProOutlineSpot()) }

    /// These words break into grains that form the offer's headline.
    func proEntryCaption(_ text: String) -> some View { modifier(ProCaptionSpot(text: text)) }
}

private struct ProOutlineSpot: ViewModifier {
    @State private var box = FrameBox()

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { box.rect = $0 }
            .onAppear { ProEntrySpots.shared.outline = box }
            .onDisappear { if ProEntrySpots.shared.outline === box { ProEntrySpots.shared.outline = nil } }
    }
}

private struct ProCaptionSpot: ViewModifier {
    let text: String
    @State private var box = FrameBox()

    func body(content: Content) -> some View {
        let spots = ProEntrySpots.shared
        content
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { box.rect = $0 }
            .onAppear { spots.caption = (box, text) }
            // A detail that switches its metric in place keeps this view: the words follow.
            .onChange(of: text) { if spots.caption?.box === box { spots.caption = (box, text) } }
            .onDisappear { if spots.caption?.box === box { spots.caption = nil } }
            // Gone as its grains leave (mockup: from 140 ms, 120 ms).
            .opacity(spots.leaving && spots.caption?.box === box ? 0 : 1)
            .animation(spots.leaving ? .linear(duration: 0.12).delay(0.14) : nil, value: spots.leaving)
    }
}

/// How the coach's lights come into the phone after a way in.
struct DemoLightsIn {
    var angle: Double
    var scale: Double
    /// Hidden this long first (Manage: the flying icon is them until then).
    var delay: Double
}

// MARK: - The way in, drawn over the offer

/// Everything of the way in that travels across the screen, `e` seconds after the tap.
struct ProEntryOverlay: View {
    let entry: ProEntry
    let e: Double
    /// Where the offer's parts stand (screen points).
    let phone: CGRect
    let phoneRadius: CGFloat
    let phoneScale: CGFloat
    let continueFrame: CGRect
    let headline: CGRect
    let grains: ProGrains?

    var body: some View {
        GeometryReader { geo in
            let origin = geo.frame(in: .global).origin
            ZStack(alignment: .topLeading) {
                if let grains, headline.width > 0 { grains.draw(e: e).offset(x: -origin.x, y: -origin.y) }
                if let outline = entry.outline, phone.width > 0 { bezel(outline).offset(x: -origin.x, y: -origin.y) }
                if let orb = entry.orb, phone.width > 0 { orbGhost(orb).offset(x: -origin.x, y: -origin.y) }
                if let icon = entry.icon, phone.width > 0 { iconFlight(icon).offset(x: -origin.x, y: -origin.y) }
                if let pill = entry.pill, continueFrame.width > 0 { travellingPill(pill).offset(x: -origin.x, y: -origin.y) }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The coach's lights in the phone's first screen, in screen points.
    private var lightsCenter: CGPoint {
        let screen = phone.insetBy(dx: 7, dy: 7)
        return CGPoint(x: screen.minX + 195 * phoneScale, y: screen.minY + 199 * phoneScale)
    }

    private static func lerp(_ a: CGRect, _ b: CGRect, _ p: Double) -> CGRect {
        CGRect(x: ProDemo.mix(Double(a.minX), Double(b.minX), p), y: ProDemo.mix(Double(a.minY), Double(b.minY), p),
               width: ProDemo.mix(Double(a.width), Double(b.width), p), height: ProDemo.mix(Double(a.height), Double(b.height), p))
    }

    /// The outline becomes the phone's frame (800 ms from 100 ms), thickening into its bezel.
    private func bezel(_ outline: CGRect) -> some View {
        let raw = (e - 0.1) / 0.8
        let p = DemoCurve.move(raw)
        let rect = Self.lerp(outline, phone, p)
        let radius = CGFloat(ProDemo.mix(Double(entry.radius), Double(phoneRadius), p))
        let width = CGFloat(ProDemo.mix(Double(entry.outlineWidth), 7, p))
        // The frame darkens from the start: a hairline alone all but vanished
        // before the phone came, from the resting HR card (TF 676).
        let dark = entry.kind == .manage ? max(0, min(1, (raw - 0.4) / 0.6)) : max(0, min(1, (raw - 0.1) / 0.5))
        let appear: Double = entry.kind == .manage || entry.kind == .page ? (e >= 0.1 ? 1.0 : 0.0) : ProDemo.at(e, 0.1, 0.16)
        let shown = appear * (1 - ProDemo.at(e, 0.82, 0.2))
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return ZStack {
            shape.strokeBorder(entry.outlineColor, lineWidth: width).opacity(1 - dark)
            shape.strokeBorder(Color(red: 0.09, green: 0.09, blue: 0.10), lineWidth: width).opacity(dark)
            // The phone's own rim and glow (PhoneMockup) from the start: a black frame alone
            // all but vanished on the dark background (TF 677, resting HR and Aurin age).
            shape.stroke(Palette.ink.opacity(0.22), lineWidth: 1.5).opacity(dark)
        }
        .shadow(color: Palette.indigo.opacity(0.35 * dark), radius: 30)
        .frame(width: rect.width, height: rect.height)
        .position(x: rect.midX, y: rect.midY)
        .opacity(e < 0.1 || e > 1.02 ? 0 : shown)
    }

    /// "Unlock with Pro" travels into Continue (620 ms from 80 ms) and hands over to it.
    private func travellingPill(_ pill: CGRect) -> some View {
        let p = ProDemo.at(e, 0.08, 0.62, .move)
        let rect = Self.lerp(pill, continueFrame, p)
        return ZStack {
            Capsule().fill(Palette.card).opacity(1 - p)
            Capsule().fill(Palette.ink).opacity(p)
            Label { Text("Odemknout s Pro") } icon: { Image(systemName: "lock.fill").font(.system(size: 12, weight: .semibold)) }
                .font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
                .opacity(1 - ProDemo.at(e, 0.15, 0.13))
            Text("Pokračovat").font(Typo.bodyStrong).foregroundStyle(Palette.background).lineLimit(1).fixedSize()
                .opacity(ProDemo.at(e, 0.31, 0.2))
        }
        .frame(width: rect.width, height: rect.height)
        .position(x: rect.midX, y: rect.midY)
        .opacity(e > 0.92 ? 0 : 1 - ProDemo.at(e, 0.78, 0.14))
    }

    /// Manage: the coach's icon leaves its row, turns once and becomes the coach's lights in the phone.
    private func iconFlight(_ icon: CGRect) -> some View {
        let target = lightsCenter
        let size = Double(96 * phoneScale)
        let ix = Double(icon.midX), iy = Double(icon.midY), tx = Double(target.x), ty = Double(target.y)
        let e1 = Self.smooth(min(1, e / 0.64))
        let wave = sin(Double.pi * e1)
        let x = ix + (tx - ix) * e1 + 8 * wave
        let y = iy + (ty - iy) * e1 - 14 * wave
        let s0 = Double(icon.width) / max(1, size)
        let scale = s0 + (1 - s0) * e1
        let turn = 360 * Self.smooth(min(1, e / 0.76))
        // The glow around it: comes, grows and goes (1.2 s).
        let glow = 0.7 * Self.smooth(e / 0.42) * (1 - Self.smooth((e - 0.7) / 0.5))
        let glowScale = 0.14 + 0.86 * Self.smooth(e / 0.9)
        return ZStack {
            RadialGradient(colors: [Palette.amber.opacity(0.45), Palette.green.opacity(0.22), Color.clear], center: .center, startRadius: 0, endRadius: 210)
                .frame(width: 420, height: 420)
                .scaleEffect(glowScale)
                .opacity(glow)
                .position(x: ix + (tx - ix) * e1, y: iy + (ty - iy) * e1 - 14 * wave)
            TwoLights(size: CGFloat(size), live: false)
                .scaleEffect(scale)
                .rotationEffect(.degrees(turn))
                .position(x: x, y: y)
                .opacity(e > 1.14 ? 0 : ProDemo.at(e, 0, 0.11))
        }
    }

    /// Aurin Age: the orb loses its dots and core while its glowing rim shrinks into a
    /// ring that travels to the coach's place in the phone, turning 150°, and goes
    /// (Pro concept v27; TF 675 showed the orb vanishing at once into a grey circle).
    private func orbGhost(_ orb: CGRect) -> some View {
        let target = lightsCenter
        let raw = max(0, min(1, (e - 0.1) / 0.9))
        let p = raw < 0.5 ? 4 * raw * raw * raw : 1 - pow(-2 * raw + 2, 3) / 2
        let rim = orb.width * 0.86
        let end = 0.8 * 96 * Double(phoneScale) / max(1, Double(rim))
        let ox = Double(orb.midX), oy = Double(orb.midY)
        let pale = Color(red: 1, green: 0.89, blue: 0.68), mint = Color(red: 0.56, green: 0.9, blue: 0.77)
        let ring = AngularGradient(colors: [pale, Palette.amber, mint, Palette.amber, pale], center: .center)
        return ZStack {
            AurinOrb(mood: .locked, size: orb.width, alwaysMoves: true)
                .opacity(1 - ProDemo.at(e, 0.1, 0.4))
            Circle().strokeBorder(ring, lineWidth: 7)
                .frame(width: rim, height: rim)
                .shadow(color: Palette.amber.opacity(0.55), radius: 12)
                .opacity(ProDemo.at(e, 0.05, 0.2))
        }
        .frame(width: orb.width, height: orb.height)
        .scaleEffect(1 + (end - 1) * p)
        .rotationEffect(.degrees(150 * p))
        .position(x: ox + (Double(target.x) - ox) * p, y: oy + (Double(target.y) - oy) * p)
        .opacity(e > 1.16 ? 0 : 1 - ProDemo.at(e, 0.92, 0.24))
    }

    static func smooth(_ u: Double) -> Double { u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u) }
}

// MARK: - Grains

/// Words breaking into grains that fly to the headline and form it (the
/// onboarding animation's technique, mockup's dust()): every second point of
/// the target's letters gets a grain from the source's letters; each leaves a
/// little later the further right it lands, arcs on its way and changes colour
/// from the source's through amber and mint to the headline's.
struct ProGrains {
    struct Grain {
        let sx: Double, sy: Double, tx: Double, ty: Double
        let delay: Double, ax: Double, ay: Double, jx: Double, jy: Double
        let colour: Int
    }

    let grains: [Grain]
    let colours: [Color]

    /// The grains from `caption` to the headline `text` standing at `headline` (screen points).
    @MainActor
    static func make(caption: ProCaption, text: String, font: Font, headline: CGRect, ink: Color, dark: Bool) -> ProGrains? {
        let source = points(Text(verbatim: caption.text).font(caption.font).multilineTextAlignment(caption.alignment),
                            size: caption.frame.size, alignment: caption.alignment)
        let target = points(Text(verbatim: text).font(font).multilineTextAlignment(.center),
                            size: headline.size, alignment: .center)
        guard !source.isEmpty, !target.isEmpty else { return nil }
        let width = Double(UIScreen.main.bounds.width)
        let grains = target.enumerated().map { i, t in
            let s = source[i * source.count / target.count]
            let n = Double(i)
            let tx = Double(headline.minX + t.x), ty = Double(headline.minY + t.y)
            return Grain(sx: Double(caption.frame.minX + s.x), sy: Double(caption.frame.minY + s.y), tx: tx, ty: ty,
                         delay: (tx / width) * 0.23 + rnd(n) * 0.09,
                         ax: (rnd(n + 0.5) - 0.5) * 32, ay: (rnd(n + 0.9) - 0.5) * 24,
                         jx: (rnd(n + 0.2) - 0.5) * 6, jy: (rnd(n + 0.4) - 0.5) * 6,
                         colour: rnd(n + 0.3) < 0.45 ? 3 : rnd(n + 0.7) < 0.5 ? 1 : 2)
        }
        let amber = dark ? Color(red: 0.949, green: 0.706, blue: 0.420) : Color(red: 0.851, green: 0.541, blue: 0.306)
        let mint = dark ? Color(red: 0.561, green: 0.902, blue: 0.769) : Color(red: 0.243, green: 0.620, blue: 0.494)
        return ProGrains(grains: grains, colours: [caption.color, amber, mint, ink])
    }

    private static func rnd(_ n: Double) -> Double {
        let x = sin(n * 127.1 + 311.7) * 43758.5453
        return x - floor(x)
    }

    /// The points of the letters, every 2 pt in a staggered grid, sorted left to right.
    @MainActor
    private static func points(_ text: some View, size: CGSize, alignment: TextAlignment) -> [CGPoint] {
        let frame: Alignment = alignment == .leading ? .topLeading : alignment == .trailing ? .topTrailing : .top
        let renderer = ImageRenderer(content: text.foregroundStyle(Color.black).frame(width: size.width, height: size.height, alignment: frame))
        renderer.scale = 1
        guard let image = renderer.cgImage else { return [] }
        let w = image.width, h = image.height
        var data = [UInt8](repeating: 0, count: w * h * 4)
        let drawn: Bool = data.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(data: bytes.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                          space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
            return true
        }
        guard drawn else { return [] }
        var found: [CGPoint] = []
        for y in stride(from: 0, to: h, by: 2) {
            for x in stride(from: (y / 2) % 2, to: w, by: 2) where data[(y * w + x) * 4 + 3] > 120 {
                found.append(CGPoint(x: x, y: y))
            }
        }
        return found.sorted { $0.x == $1.x ? $0.y < $1.y : $0.x < $1.x }
    }

    /// The grains `e` seconds after the tap (they start at 140 ms and are gone by 1.56 s).
    func draw(e: Double) -> some View {
        let t = e - 0.14
        return Canvas { context, _ in
            guard t > 0, t < 1.42 else { return }
            var paths = [Path](repeating: Path(), count: 4)
            for g in grains {
                let q = max(0, min(1, (t - g.delay) / 0.74))
                let c = q < 0.06 ? 0 : q > 0.9 ? 3 : g.colour
                let p = q < 0.4 ? 3.125 * q * q : 1 - pow(1 - q, 3) * 2.315
                let wave = sin(p * Double.pi)
                let jitter = max(0, min(1, t / 0.26)) * (1 - p)
                let x = g.sx + (g.tx - g.sx) * p + g.ax * wave + g.jx * jitter
                let y = g.sy + (g.ty - g.sy) * p + g.ay * wave + g.jy * jitter
                let r = (0.8 + wave * 0.8) * max(0, min(1, 1 - (t - g.delay - 0.74) / 0.26))
                guard r > 0.02 else { continue }
                paths[c].addEllipse(in: CGRect(x: x + 1 - r, y: y + 1 - r, width: r * 2, height: r * 2))
            }
            let alpha = min(1, t / 0.15)
            for c in 0..<4 { context.fill(paths[c], with: .color(colours[c].opacity(alpha))) }
        }
    }
}
