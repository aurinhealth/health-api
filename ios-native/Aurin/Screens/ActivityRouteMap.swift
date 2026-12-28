import MapKit
import SwiftUI

/// The route of a workout on a map, coloured by the heart-rate zone, the
/// speed or the power at each point (the switch above the map).
struct ActivityRouteMap: View {
    let detail: ActivityDetail
    /// The route read on the iPhone (Apple Health): drawn instead of the detail's.
    var localRoute: [ActivityDetail.StreamPoint] = []
    /// Shared with the strip under the map and the charts below. Only handed on
    /// here: reading it would colour the whole route again on every move.
    var cursor = WorkoutCursor()
    @State private var mode: Mode = .heart

    enum Mode: String, CaseIterable, Identifiable {
        case heart = "Tep", speed = "Rychlost", power = "Výkon"
        var id: String { rawValue }
    }

    /// One stretch of the route drawn in one colour.
    struct Segment: Identifiable {
        let id: Int
        let coordinates: [CLLocationCoordinate2D]
        let color: Color
    }

    private struct Point {
        let t: Double
        let coordinate: CLLocationCoordinate2D
    }

    /// Z1 to Z5 of the one zone palette (Palette.Zone).
    static let zoneColors: [Color] = Array(Palette.Zone.all.prefix(5))
    private static let scale: [Color] = [Palette.blue, Palette.green, Palette.gold, Palette.amberBar, Palette.rust]

    private var points: [Point] {
        let stream = detail.streams?.first { $0.type == "latlng" }?.points ?? []
        let source = localRoute.count >= 2 ? localRoute : stream
        return source.compactMap { p in
            guard let ll = p.ll, ll.count == 2, abs(ll[0]) <= 90, abs(ll[1]) <= 180, ll[0] != 0 || ll[1] != 0 else { return nil }
            return Point(t: p.t, coordinate: CLLocationCoordinate2D(latitude: ll[0], longitude: ll[1]))
        }
    }

    private var modes: [Mode] {
        var list: [Mode] = []
        if !(stream("heartrate").isEmpty) { list.append(.heart) }
        list.append(.speed)
        if stream("watts").count > 10 { list.append(.power) }
        return list
    }

    var body: some View {
        let route = points
        if route.count >= 2 {
            let shown = modes.contains(mode) ? mode : (modes.first ?? .speed)
            let read = reading(route, shown)
            let samples = StreamChart.averaged(read.samples)
            let colors = samples.map { color(read.bin($0.value), shown) }
            VStack(alignment: .leading, spacing: 10) {
                if modes.count > 1 { modePicker(shown) }
                RouteMapCanvas(segments: segments(route, read, shown), coordinates: route.map(\.coordinate), times: route.map(\.t),
                               rect: Self.rect(route.map(\.coordinate)), minutes: samples.map(\.minute), colors: colors, cursor: cursor)
                if samples.count > 10 {
                    RouteStrip(title: shown.rawValue, samples: samples, colors: colors, floorZero: shown != .heart,
                               average: average(shown) ?? samples.map(\.value).reduce(0, +) / Double(samples.count),
                               text: { text($0, shown) }, cursor: cursor)
                }
                legend(read.legend)
            }
            .padding(.top, 18)
        }
    }

    private func modePicker(_ shown: Mode) -> some View {
        HStack(spacing: 6) {
            ForEach(modes) { m in
                let on = m == shown
                Button { mode = m } label: {
                    Text(m.rawValue).font(.footnote.weight(.medium))
                        .foregroundStyle(on ? Palette.onButton : Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 34)
                        .tapTarget(width: 44, height: 34)
                        .background(on ? Palette.button : Palette.card, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private func legend(_ items: [(String, Color)]) -> some View {
        HStack(spacing: 12) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                HStack(spacing: 5) {
                    Capsule().fill(item.1).frame(width: 14, height: 5)
                    Text(verbatim: item.0).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
        }
    }

    // MARK: Colours

    private func stream(_ type: String) -> [(t: Double, v: Double)] {
        (detail.streams?.first { $0.type == type }?.points ?? []).compactMap { p in p.v.map { (p.t, $0) } }
    }

    /// The stream's value nearest to the time t (the streams are sorted by time).
    private static func value(at t: Double, in samples: [(t: Double, v: Double)]) -> Double? {
        guard !samples.isEmpty else { return nil }
        var lo = 0, hi = samples.count - 1
        while lo < hi {
            let mid = (lo + hi) / 2
            if samples[mid].t < t { lo = mid + 1 } else { hi = mid }
        }
        let before = max(0, lo - 1)
        let best = abs(samples[before].t - t) < abs(samples[lo].t - t) ? before : lo
        return abs(samples[best].t - t) <= 120 ? samples[best].v : nil
    }

    /// Speed in m/s over about 20 s around each point.
    private static func speeds(_ route: [Point]) -> [Double?] {
        route.indices.map { i in
            var j = i
            while j > 0 && route[i].t - route[j].t < 20 { j -= 1 }
            let dt = route[i].t - route[j].t
            guard dt > 0 else { return nil }
            let a = CLLocation(latitude: route[j].coordinate.latitude, longitude: route[j].coordinate.longitude)
            let b = CLLocation(latitude: route[i].coordinate.latitude, longitude: route[i].coordinate.longitude)
            return b.distance(from: a) / dt
        }
    }

    /// The upper bpm of each zone: the detail's zones, else none.
    private var zoneHighs: [Double] {
        (detail.hrZones ?? []).compactMap(\.max)
    }

    /// What the route is coloured by: the value at each of its points, the colour
    /// step of a value, and every measured value for the strip under the map.
    private struct Reading {
        let values: [Double?]
        let bin: (Double) -> Int?
        let samples: [(t: Double, v: Double)]
        let legend: [(String, Color)]
    }

    private func reading(_ route: [Point], _ mode: Mode) -> Reading {
        switch mode {
        case .heart:
            let hr = stream("heartrate"), highs = zoneHighs
            return Reading(values: route.map { Self.value(at: $0.t, in: hr) }, bin: { Self.zone($0, highs: highs) }, samples: hr,
                           legend: (0..<min(5, max(highs.count + 1, 0))).map { ("Z\($0 + 1)", Self.zoneColors[$0]) })
        case .speed:
            let values = Self.speeds(route).map { $0.map { $0 * 3.6 } }
            let (bin, legend) = Self.scaled(values, unit: Self.speedUnit, shown: { Units.distance($0) })
            return Reading(values: values, bin: bin, samples: zip(route, values).compactMap { p, v in v.map { (t: p.t, v: $0) } }, legend: legend)
        case .power:
            let watts = stream("watts"), values = route.map { Self.value(at: $0.t, in: watts) }
            let (bin, legend) = Self.scaled(values, unit: "W", shown: { $0 })
            return Reading(values: values, bin: bin, samples: watts, legend: legend)
        }
    }

    private static var speedUnit: String { Units.imperial ? "mph" : "km/h" }

    /// The heart-rate zone from 0 (Z1), by the bpm shown; nil without zones.
    static func zone(_ bpm: Double, highs: [Double]) -> Int? {
        if highs.isEmpty { return nil }
        return highs.firstIndex { bpm.rounded() <= $0 } ?? highs.count
    }

    /// The workout's own average, the one in its numbers below.
    private func average(_ mode: Mode) -> Double? {
        switch mode {
        case .heart: return detail.activity.average_heartrate
        case .speed: return detail.activity.average_speed.map { $0 * 3.6 }
        case .power: return detail.activity.average_watts
        }
    }

    /// "148" and "bpm, zone 2", "27.8" and "km/h", "196" and "W".
    private func text(_ value: Double, _ mode: Mode) -> (value: String, unit: String) {
        switch mode {
        case .heart:
            guard let zone = Self.zone(value, highs: zoneHighs) else { return (Fmt.int(value), "bpm") }
            let last = max((detail.hrZones ?? []).count, 1)
            return (Fmt.int(value), String(format: L10n.pick("%1$@, zóna %2$@", "%1$@, zone %2$@"), "bpm", String(min(zone + 1, last))))
        case .speed: return (Fmt.decimal(Units.distance(value), digits: 1), Self.speedUnit)
        case .power: return (Fmt.int(value), "W")
        }
    }

    private func segments(_ route: [Point], _ reading: Reading, _ mode: Mode) -> [Segment] {
        let bins = reading.values.map { $0.flatMap(reading.bin) }
        var out: [Segment] = []
        var current: [CLLocationCoordinate2D] = [route[0].coordinate]
        var bin = bins[0]
        for i in 1..<route.count {
            current.append(route[i].coordinate)
            let next = bins[i] ?? bin
            if next != bin || i == route.count - 1 {
                out.append(Segment(id: out.count, coordinates: current, color: color(bin, mode)))
                current = [route[i].coordinate]
                bin = next
            }
        }
        return out
    }

    private func color(_ bin: Int?, _ mode: Mode) -> Color {
        guard let bin else { return Palette.muted }
        let list = mode == .heart ? Self.zoneColors : Self.scale
        return list[max(0, min(list.count - 1, bin))]
    }

    /// Five steps between the 5th and 95th percentile; the legend shows the ends and the middle.
    private static func scaled(_ values: [Double?], unit: String, shown: @escaping (Double) -> Double) -> ((Double) -> Int?, [(String, Color)]) {
        let sorted = values.compactMap { $0 }.filter { $0 > 0 }.sorted()
        guard sorted.count >= 2 else { return ({ _ in nil }, []) }
        let lo = sorted[sorted.count / 20], hi = sorted[sorted.count * 19 / 20]
        let span = max(hi - lo, 0.001)
        let bin: (Double) -> Int? = { v in
            guard v > 0 else { return nil }
            return Int(((v - lo) / span * 5).rounded(.down)).clamped(0, 4)
        }
        func label(_ v: Double) -> String { Fmt.int(shown(v)) + " " + unit }
        return (bin, [(label(lo), scale[0]), (label((lo + hi) / 2), scale[2]), (label(hi), scale[4])])
    }

    private static func rect(_ coordinates: [CLLocationCoordinate2D]) -> MKMapRect {
        let points = coordinates.map(MKMapPoint.init)
        let xs = points.map(\.x), ys = points.map(\.y)
        let minX = xs.min() ?? 0, maxX = xs.max() ?? 0, minY = ys.min() ?? 0, maxY = ys.max() ?? 0
        let pad = max(maxX - minX, maxY - minY) * 0.12 + 200
        return MKMapRect(x: minX - pad, y: minY - pad, width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad)
    }
}

private extension Int {
    func clamped(_ lo: Int, _ hi: Int) -> Int { Swift.max(lo, Swift.min(hi, self)) }
}

/// The map itself: the coloured route, its ends and the dot of the picked minute.
private struct RouteMapCanvas: View {
    let segments: [ActivityRouteMap.Segment]
    let coordinates: [CLLocationCoordinate2D]
    let times: [Double]
    let rect: MKMapRect
    /// The strip's minutes and colours, for the dot's colour.
    let minutes: [Double]
    let colors: [Color]
    let cursor: WorkoutCursor

    private var dot: (coordinate: CLLocationCoordinate2D, color: Color)? {
        guard let minute = cursor.minute, let i = WorkoutCursor.nearest(minute * 60, in: times) else { return nil }
        return (coordinates[i], WorkoutCursor.nearest(minute, in: minutes).map { colors[$0] } ?? Palette.muted)
    }

    var body: some View {
        let dot = self.dot
        Map(initialPosition: .rect(rect), interactionModes: [.zoom]) {
            ForEach(segments) { segment in
                MapPolyline(coordinates: segment.coordinates).stroke(segment.color, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            }
            Annotation("", coordinate: coordinates[0]) {
                Circle().fill(Palette.background).frame(width: 12, height: 12).overlay { Circle().stroke(Palette.ink, lineWidth: 3) }
            }
            Annotation("", coordinate: coordinates[coordinates.count - 1]) {
                Circle().fill(Palette.ink).frame(width: 12, height: 12)
            }
            if let dot {
                Annotation("", coordinate: dot.coordinate) {
                    Circle().fill(dot.color).frame(width: 15, height: 15)
                        .padding(3).background(Color.white, in: Circle())
                        .padding(6).background(dot.color.opacity(0.28), in: Circle())
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
        .frame(height: 240)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}
