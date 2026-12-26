import SwiftUI

/// Tonight (approved screen `health-cycle-tonight`): the planned night as an
/// arc on a 24-hour clock with midnight on top, on a night sky in both modes.
struct TonightWidget: View {
    let tonight: HealthSnapshot.Tonight
    var size: WidgetSize = .medium

    private static let sky = LinearGradient(colors: [Color(light: 0x262B5C, dark: 0x262B5C), Color(light: 0x171A3A, dark: 0x171A3A)], startPoint: .top, endPoint: .bottom)
    private static let glow = Color(light: 0x4A4FA0, dark: 0x4A4FA0)
    static let soft = Color(light: 0xE2E4FF, dark: 0xE2E4FF)

    private var sleep: String { Fmt.duration(tonight.sleep ?? tonight.need) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 7) {
                Circle().fill(Self.soft).frame(width: 8, height: 8)
                Text("Dnešní noc").font(Typo.bodyStrong).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
            }
            if let bed = tonight.bedtime.flatMap(Reminders.minutes), let wake = tonight.wake.flatMap(Reminders.minutes) {
                if size == .small {
                    NightDial(bed: bed, wake: wake).frame(maxWidth: 134).frame(maxWidth: .infinity)
                } else {
                    HStack(spacing: 22) {
                        NightDial(bed: bed, wake: wake).frame(maxWidth: 150)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: sleep).font(Typo.number(32)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
                            Text(verbatim: L10n.pick("spánku v plánu", "of sleep planned")).font(Typo.small).foregroundStyle(Self.soft)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                    }
                }
            } else {
                Text(verbatim: noBedtime).font(Typo.heading(22)).foregroundStyle(.white)
                Text(verbatim: L10n.f("spánek %@", sleep)).font(Typo.caption).foregroundStyle(Self.soft)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Self.sky)
                .overlay {
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .fill(EllipticalGradient(colors: [Self.glow, Self.glow.opacity(0)], center: UnitPoint(x: 0.15, y: 0), startRadiusFraction: 0, endRadiusFraction: 1))
                }
        }
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityHint("Otevře plán spánku")
    }

    /// Before a night shift there is no bedtime to plan (Petr 2026-12-23).
    private var noBedtime: String { L10n.tr(tonight.nightShift == true ? "Dnes bez večerky" : "Nastav si budík") }

    private var spoken: String {
        guard let bed = tonight.bedtime, let wake = tonight.wake else { return L10n.tr("Dnešní noc") + ", " + noBedtime }
        return L10n.tr("Dnešní noc") + ", " + L10n.f("v posteli do %@, budík %@", ClockText.format(bed), ClockText.format(wake))
    }
}

/// The arc from bed to waking up with a moon and a sun at its ends.
struct NightDial: View {
    /// Minutes after midnight.
    let bed: Int
    let wake: Int

    private static let start = Color(light: 0x7B7FF2, dark: 0x7B7FF2)
    private static let middle = Color(light: 0x8FB4FF, dark: 0x8FB4FF)
    private static let end = Color(light: 0xFFC978, dark: 0xFFC978)

    /// The point of a time on a circle, in units of the dial's width.
    static func point(_ minutes: Int, radius: CGFloat) -> CGPoint {
        let turn = CGFloat(minutes) / 1440 * 2 * .pi
        return CGPoint(x: 0.5 + radius * sin(turn), y: 0.5 - radius * cos(turn))
    }

    /// How much of the day the night takes.
    static func share(bed: Int, wake: Int) -> CGFloat { CGFloat(((wake - bed) % 1440 + 1440) % 1440) / 1440 }

    var body: some View {
        GeometryReader { geo in
            let w = min(geo.size.width, geo.size.height), radius: CGFloat = 53 / 130
            let from = Self.point(bed, radius: radius), to = Self.point(wake, radius: radius)
            ZStack {
                Circle().stroke(.white.opacity(0.12), lineWidth: w * 0.1).padding(w * (0.5 - radius))
                Circle().trim(from: 0, to: Self.share(bed: bed, wake: wake))
                    .stroke(style: StrokeStyle(lineWidth: w * 0.1, lineCap: .round))
                    .rotation(.degrees(Double(bed) / 1440 * 360 - 90))
                    .fill(LinearGradient(stops: [.init(color: Self.start, location: 0), .init(color: Self.middle, location: 0.55), .init(color: Self.end, location: 1)],
                                         startPoint: Self.unit(from, inset: 0.5 - radius), endPoint: Self.unit(to, inset: 0.5 - radius)))
                    .padding(w * (0.5 - radius))
                NightTicks().stroke(.white.opacity(0.4), lineWidth: 1)
                knob(at: from, w) { Image(systemName: "moon.fill").font(.system(size: w * 0.07)).foregroundStyle(Palette.Cycle.violet.resolved(dark: false)) }
                knob(at: to, w) { Circle().fill(Palette.Data.load.resolved(dark: false)).frame(width: w * 0.05, height: w * 0.05) }
                VStack(spacing: 0) {
                    Text(verbatim: ClockText.format(minutes: bed)).font(Typo.number(29)).kerning(-0.4).foregroundStyle(.white)
                    Text(verbatim: String(format: L10n.pick("Budík %@", "Wake %@"), ClockText.format(minutes: wake))).font(Typo.caption).foregroundStyle(TonightWidget.soft)
                }
                .lineLimit(1).minimumScaleFactor(0.5)
                .frame(width: w * 0.6)
            }
            .frame(width: w, height: w)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }

    /// A point of the dial in the unit square of the arc, which stands inset in it.
    private static func unit(_ p: CGPoint, inset: CGFloat) -> UnitPoint {
        UnitPoint(x: (p.x - inset) / (1 - 2 * inset), y: (p.y - inset) / (1 - 2 * inset))
    }

    private func knob(at p: CGPoint, _ w: CGFloat, @ViewBuilder _ mark: () -> some View) -> some View {
        Circle().fill(.white).frame(width: w * 0.123, height: w * 0.123)
            .overlay { mark() }
            .position(x: p.x * w, y: p.y * w)
    }
}

/// Every half hour a short line inside the ring, every second hour a longer one.
private struct NightTicks: Shape {
    func path(in rect: CGRect) -> Path {
        let w = min(rect.width, rect.height)
        return Path { p in
            for i in 0..<48 {
                let outer = NightDial.point(i * 30, radius: 43.5 / 130), inner = NightDial.point(i * 30, radius: (i % 4 == 0 ? 40 : 42) / 130)
                p.move(to: CGPoint(x: outer.x * w, y: outer.y * w))
                p.addLine(to: CGPoint(x: inner.x * w, y: inner.y * w))
            }
        }
    }
}
