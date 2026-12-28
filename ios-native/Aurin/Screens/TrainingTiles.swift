import SwiftUI

// The pictures of the small widgets approved on 22 December 2026
// (`app-widgets` in aurin-domov design/schvalene.md): a title, a number, one
// sentence and one picture made of the data.

/// Hour by hour from six in the morning: the busiest hour full, the others pale.
struct StepHourBars: View {
    let hourly: [Double]
    var from = 6
    var height: CGFloat = 46
    /// The hours in full colour, as on the Steps page; nil: the busiest one.
    var strong: Set<Int>? = nil

    var body: some View {
        let shown = Array(hourly.dropFirst(from)), most = shown.max() ?? 0
        let strong = strong ?? Set(hourly.firstIndex(of: most).map { [$0] } ?? [])
        HStack(alignment: .bottom, spacing: 0) {
            ForEach(shown.indices, id: \.self) { i in
                let value = shown[i]
                Capsule()
                    .fill(value > 0 ? Palette.Data.good.opacity(strong.contains(from + i) ? 1 : 0.35) : Palette.track)
                    .frame(maxWidth: 9)
                    .frame(height: value > 0 && most > 0 ? 5 + (height - 5) * value / most : 4)
                    .padding(.horizontal, 1)
                    .frame(maxWidth: .infinity)
            }
        }
        .frame(height: height, alignment: .bottom)
        .accessibilityHidden(true)
    }

    /// "2,360 to go", "Goal reached".
    static func note(_ steps: TodaySnapshot.Steps) -> String {
        let left = steps.goal.rounded() - (steps.today ?? 0).rounded()
        return left > 0 ? L10n.f("zbývá %@", Fmt.int(left)) : L10n.pick("Cíl splněný", "Goal reached")
    }
}

/// Fitness minus fatigue on a line with zero: the side above zero is tinted.
struct FormScale: View {
    let form: Double

    /// −15 to +10 as usual, wider in steps of five when the form is further.
    static func range(_ form: Double) -> ClosedRange<Double> {
        min(-15, (form / 5).rounded(.down) * 5)...max(10, (form / 5).rounded(.up) * 5)
    }

    static func words(_ form: Double) -> String {
        let value = form.rounded()
        if value > 0 { return L10n.pick("Kondice nad únavou", "Fitness above fatigue") }
        if value < 0 { return L10n.pick("Únava nad kondicí", "Fatigue above fitness") }
        return L10n.pick("Kondice a únava stejně", "Fitness and fatigue even")
    }

    var body: some View {
        let range = Self.range(form)
        VStack(spacing: 4) {
            GeometryReader { geo in
                let inset: CGFloat = 8
                let x = { (v: Double) in inset + (geo.size.width - 2 * inset) * CGFloat((v - range.lowerBound) / (range.upperBound - range.lowerBound)) }
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.track).frame(height: 13)
                    UnevenRoundedRectangle(bottomTrailingRadius: 6.5, topTrailingRadius: 6.5).fill(Palette.Data.load.opacity(0.32))
                        .frame(width: geo.size.width - x(0), height: 13).offset(x: x(0))
                    Rectangle().fill(Palette.Data.load).frame(width: 1.5, height: 24).offset(x: x(0) - 0.75)
                    Circle().fill(Palette.Data.load.opacity(0.2)).frame(width: 24, height: 24).offset(x: x(form) - 12)
                    Circle().fill(Palette.Data.load).overlay { Circle().stroke(Palette.card, lineWidth: 2) }.frame(width: 13, height: 13).offset(x: x(form) - 6.5)
                }
                .frame(height: 26)
            }
            .frame(height: 26)
            GeometryReader { geo in
                let zero = 8 + (geo.size.width - 16) * CGFloat(-range.lowerBound / (range.upperBound - range.lowerBound))
                ZStack {
                    Text(verbatim: Fmt.signed(range.lowerBound)).frame(maxWidth: .infinity, alignment: .leading)
                    Text(verbatim: "0").position(x: zero, y: 8)
                    Text(verbatim: Fmt.signed(range.upperBound)).frame(maxWidth: .infinity, alignment: .trailing)
                }
            }
            .frame(height: 16)
            .font(Typo.caption).foregroundStyle(Palette.muted)
        }
        .accessibilityHidden(true)
    }
}

/// The last estimates joined by a line, the newest one bigger.
struct DotLine: View {
    let values: [Double]
    var color: Color = Palette.Data.good
    var height: CGFloat = 46

    var body: some View {
        Canvas { context, size in
            guard let low = values.min(), let high = values.max(), values.count > 1 else { return }
            let edge: CGFloat = 7, room = size.height - 2 * edge
            let points = values.enumerated().map { i, v in
                CGPoint(x: edge + (size.width - 2 * edge) * CGFloat(i) / CGFloat(values.count - 1),
                        // The same value every time is a line through the middle.
                        y: high > low ? edge + room * CGFloat((high - v) / (high - low)) : size.height / 2)
            }
            var line = Path()
            line.addLines(points)
            context.stroke(line, with: .color(color), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
            for (i, p) in points.enumerated() {
                let r: CGFloat = i == points.count - 1 ? 6 : 3
                context.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)), with: .color(color))
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// Today's active energy on a bar, the usual day as a mark with its number.
struct EnergyBar: View {
    let today: Double
    let usual: Double?

    static func words(today: Double?, usual: Double?) -> String? {
        guard let today, let usual, usual > 0 else { return nil }
        // Under the usual day it is still going on, so what is left, never "below".
        if today < usual * 0.9 { return String(format: L10n.pick("%@ do obvyklého dne", "%@ to a usual day"), Fmt.int(usual - today)) }
        return today > usual * 1.1 ? L10n.pick("Víc než obvykle", "More than usual") : L10n.pick("Jako obvyklý den", "About a usual day")
    }

    var body: some View {
        let top = max(today, usual ?? 0, 1) * 1.08
        VStack(spacing: 3) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.track).frame(height: 15)
                    Capsule().fill(Palette.Data.load).frame(width: max(geo.size.width * today / top, today > 0 ? 15 : 0), height: 15)
                    if let usual { Rectangle().fill(Palette.ink).frame(width: 2, height: 26).offset(x: geo.size.width * usual / top - 1) }
                }
                .frame(height: 26)
            }
            .frame(height: 26)
            if let usual {
                GeometryReader { geo in
                    Text(verbatim: L10n.f("obvykle %@", Fmt.int(usual))).font(Typo.caption).foregroundStyle(Palette.ink).lineLimit(1)
                        .frame(width: geo.size.width, alignment: usual / top > 0.5 ? .trailing : .leading)
                }
                .frame(height: 16)
            }
        }
        .accessibilityHidden(true)
    }
}

/// The week's minutes in the zones WHO counts, a column each in the zone's colour.
struct ZoneColumns: View {
    let week: TrainingSnapshot.ZoneWeek
    var height: CGFloat = 34

    private var parts: [(name: String, minutes: Double, color: Color)] {
        [("Střední", week.moderate, TrainingSnapshot.ZoneWeek.moderateColor), ("Intenzivní", week.vigorous, TrainingSnapshot.ZoneWeek.vigorousColor),
         ("Maximální", week.peak, TrainingSnapshot.ZoneWeek.peakColor)]
    }

    var body: some View {
        let most = max(parts.map(\.minutes).max() ?? 0, 1)
        // Each column as wide as its word, so the three words keep one size.
        HStack(alignment: .bottom, spacing: 4) {
            ForEach(parts, id: \.name) { part in
                VStack(spacing: 3) {
                    Text(verbatim: Fmt.int(part.minutes)).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                    RoundedRectangle(cornerRadius: 4, style: .continuous).fill(part.color)
                        .frame(width: 20, height: max(height * part.minutes / most, 2))
                    Text(verbatim: L10n.tr(part.name)).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.85)
                        // The three words fill the tile: larger ones were cut to "Mod…". The opened page has them in full size.
                        .dynamicTypeSize(...DynamicTypeSize.large)
                }
                if part.name != parts.last?.name { Spacer(minLength: 0) }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(parts.map { L10n.tr($0.name) + " " + Fmt.int($0.minutes) + " min" }.joined(separator: ", "))
    }
}
