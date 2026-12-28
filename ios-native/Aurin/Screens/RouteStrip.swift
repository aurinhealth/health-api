import SwiftUI

/// The minute the finger is on, one for the route map, its strip and the charts
/// of a workout. A class, so only the views that read it redraw while dragging.
@Observable final class WorkoutCursor {
    var minute: Double?

    init(minute: Double? = nil) { self.minute = minute }

    /// Index of the time nearest to `t`; the times are sorted.
    static func nearest(_ t: Double, in times: [Double]) -> Int? {
        guard !times.isEmpty else { return nil }
        var lo = 0, hi = times.count - 1
        while lo < hi {
            let mid = (lo + hi) / 2
            if times[mid] < t { lo = mid + 1 } else { hi = mid }
        }
        return lo > 0 && abs(times[lo - 1] - t) < abs(times[lo] - t) ? lo - 1 : lo
    }
}

/// Under the route map (approved 28 Dec 2026): the heart rate, speed or power of
/// the workout in the route's colours. A finger along it moves the dot on the
/// route and reads the time and the value.
struct RouteStrip: View {
    let title: String
    let samples: [StreamChart.Sample]
    /// The route's colour of each sample.
    let colors: [Color]
    /// Speed and power stand on zero, the heart rate on its lowest value.
    let floorZero: Bool
    let average: Double
    /// A value as "148" and "bpm, zone 2".
    let text: (Double) -> (value: String, unit: String)
    let cursor: WorkoutCursor

    private var index: Int? { cursor.minute.flatMap { WorkoutCursor.nearest($0, in: samples.map(\.minute)) } }

    var body: some View {
        let picked = index
        let shown = text(picked.map { samples[$0].value } ?? average)
        VStack(alignment: .leading, spacing: 6) {
            // Both texts take their place all the time, so the first touch does not move the page.
            ZStack(alignment: .leading) {
                header(nil, text(average)).opacity(picked == nil ? 1 : 0)
                header(picked ?? 0, shown).opacity(picked == nil ? 0 : 1)
            }
            GeometryReader { box in
                RouteStripShape(samples: samples, colors: colors, floorZero: floorZero)
                    .overlay {
                        if let picked { mark(picked, box.size) }
                    }
                    .horizontalScrub { x in pick(Double(x / max(box.size.width, 1))) }
            }
            .frame(height: 48)
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 18)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: L10n.tr(title)))
        .accessibilityValue(Text(verbatim: (picked.map { StreamChart.clock(samples[$0].minute) + ", " } ?? "") + shown.value + " " + shown.unit))
        .accessibilityAdjustableAction { direction in
            let step = max(1, samples.count / 20), from = picked ?? 0
            cursor.minute = samples[max(0, min(samples.count - 1, direction == .increment ? from + step : from - step))].minute
        }
    }

    private func header(_ picked: Int?, _ shown: (value: String, unit: String)) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline) {
                time(picked).fixedSize()
                Spacer(minLength: 12)
                reading(picked, shown).fixedSize()
            }
            VStack(alignment: .leading, spacing: 4) { time(picked); reading(picked, shown) }
        }
    }

    private func time(_ picked: Int?) -> some View {
        Text(verbatim: picked.map { StreamChart.clock(samples[$0].minute) } ?? L10n.pick("Přejeď po proužku", "Slide to follow the route"))
            .font(Typo.small).monospacedDigit().foregroundStyle(Palette.muted)
    }

    @ViewBuilder private func reading(_ picked: Int?, _ shown: (value: String, unit: String)) -> some View {
        if picked == nil {
            Text(verbatim: L10n.f("prům. %@ %@", shown.value, shown.unit)).font(Typo.small).foregroundStyle(Palette.muted)
        } else {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(verbatim: shown.value).font(Typo.number(22)).foregroundStyle(Palette.ink)
                Text(verbatim: shown.unit).font(Typo.small).foregroundStyle(Palette.muted)
            }
        }
    }

    private func pick(_ fraction: Double) {
        guard let first = samples.first?.minute, let last = samples.last?.minute,
              let i = WorkoutCursor.nearest(first + (last - first) * max(0, min(1, fraction)), in: samples.map(\.minute)),
              cursor.minute != samples[i].minute else { return }
        cursor.minute = samples[i].minute
    }

    private func mark(_ i: Int, _ size: CGSize) -> some View {
        let point = RouteStripShape.points(samples, floorZero: floorZero, size: size)[i]
        return ZStack {
            Rectangle().fill(Palette.ink).frame(width: 2, height: size.height).position(x: point.x, y: size.height / 2)
            Circle().fill(colors[i]).frame(width: 10, height: 10)
                .overlay { Circle().stroke(Palette.card, lineWidth: 2) }
                .position(point)
        }
        .allowsHitTesting(false)
    }
}

/// The strip's line and the soft area under it, drawn once per kind of value.
struct RouteStripShape: View {
    let samples: [StreamChart.Sample]
    let colors: [Color]
    let floorZero: Bool

    var body: some View {
        Canvas { context, size in
            let points = Self.points(samples, floorZero: floorZero, size: size)
            guard points.count > 1 else { return }
            for run in Self.runs(colors) {
                let part = points[run.lowerBound...min(run.upperBound, points.count - 1)]
                guard let first = part.first, let last = part.last else { continue }
                var line = Path()
                line.addLines(Array(part))
                var area = line
                area.addLine(to: CGPoint(x: last.x, y: size.height))
                area.addLine(to: CGPoint(x: first.x, y: size.height))
                area.closeSubpath()
                context.fill(area, with: .color(colors[run.lowerBound].opacity(0.25)))
                context.stroke(line, with: .color(colors[run.lowerBound]), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
        }
    }

    /// Stretches of one colour, each up to the first point of the next one.
    static func runs(_ colors: [Color]) -> [Range<Int>] {
        var out: [Range<Int>] = [], from = 0
        for i in colors.indices.dropFirst() where colors[i] != colors[from] {
            out.append(from..<i)
            from = i
        }
        if from < colors.count { out.append(from..<colors.count) }
        return out
    }

    static func points(_ samples: [StreamChart.Sample], floorZero: Bool, size: CGSize) -> [CGPoint] {
        guard let first = samples.first?.minute, let last = samples.last?.minute else { return [] }
        let values = samples.map(\.value), top = values.max() ?? 1, bottom = floorZero ? 0 : values.min() ?? 0
        let span = max(last - first, 0.001), rise = max(top - bottom, 0.001)
        // The lowest heart rate still has some area under it, the highest keeps clear of the numbers.
        let low = floorZero ? 0 : 0.18, high = 0.9
        return samples.map { s in
            CGPoint(x: size.width * CGFloat((s.minute - first) / span),
                    y: size.height * CGFloat(1 - (low + (high - low) * (s.value - bottom) / rise)))
        }
    }
}
