import SwiftUI

// The details behind the first page by 1.2 (approved 2026-12-31): the strain
// as half a dial over the landscape, the night with its stages, and what
// shaped the readiness as three cards. HRV and resting HR keep one big dial
// (watch concept 03). Back at the top left, the coach at the top right; the
// history is one turn of the crown down.

/// One detail: what it is, the big dial, the pill, a sentence in the serif
/// and a short line under it.
struct DialDetail: View {
    let label: String
    let dial: WatchDial
    /// The pill: green within the usual range or on target, grey otherwise.
    var pill: (text: String, good: Bool)?
    let sentence: String
    var note: String?

    var body: some View {
        VStack(spacing: 0) {
            Text(label)
                .watchFont(13, .medium)
                .foregroundStyle(W.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            dial.padding(.top, 4)
            if let pill {
                Text(pill.text)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(pill.good ? W.green : W.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 5)
                    .background(pill.good ? W.green.opacity(0.14) : Color.white.opacity(0.09), in: Capsule())
                    .padding(.top, 4)
            }
            Text(sentence)
                .font(W.serif(W.small ? 16 : 17))
                .foregroundStyle(W.num)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 5)
            if let note {
                Text(note)
                    .watchFont(13)
                    .foregroundStyle(W.muted)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .minimumScaleFactor(0.8)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        // VoiceOver reads the page as one (watch audit G1).
        .accessibilityElement(children: .combine)
    }

    static var dialSize: CGFloat { W.small ? 84 : 100 }
}

/// The coach at the top right of every detail (concept 03).
struct CoachCorner: ViewModifier {
    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: ReadinessHome.Page.coach) { WatchCoachLights() }
                    .accessibilityLabel(W.tr("Kouč", "Coach"))
            }
        }
    }
}

extension View {
    func coachCorner() -> some View { modifier(CoachCorner()) }
}

extension W {
    /// "6 h 54 min" (Petr 2026-11-23: durations as "4 h 23 min").
    static func hours(_ minutes: Double) -> String {
        let m = Int(minutes.rounded())
        if m < 60 { return "\(m) min" }
        if m % 60 == 0 { return "\(m / 60) h" }
        return "\(m / 60) h \(m % 60) min"
    }

    /// "60 to 74" / "60 až 74".
    static func range(_ low: Double, _ high: Double) -> String {
        number(low) + tr(" až ", " to ") + number(high)
    }
}

/// Where a value sits against its usual range, and the dial's scale around it.
private struct Usual {
    let value: Double?
    let low: Double?
    let high: Double?

    var band: ClosedRange<Double>? {
        guard let low, let high, high > low else { return nil }
        return low...high
    }

    /// -1 under the usual range, 1 above it, 0 within; nil without one.
    var side: Int? {
        guard let value, let band else { return nil }
        return value > band.upperBound ? 1 : value < band.lowerBound ? -1 : 0
    }

    /// The range in the middle with room either side (TodayDials.hrv).
    var scale: ClosedRange<Double> {
        guard let band else { return 0...max(100, (value ?? 0) * 1.5) }
        let pad = (band.upperBound - band.lowerBound) * 1.2
        let v = value ?? band.lowerBound
        return max(0, min(band.lowerBound - pad, v - 5))...max(band.upperBound + pad, v + 5)
    }

    @MainActor var pill: (text: String, good: Bool)? {
        switch side {
        case 0: (W.tr("v obvyklém rozmezí", "in your usual range"), true)
        case 1: (W.tr("nad obvyklým rozmezím", "above your usual range"), false)
        case -1: (W.tr("pod obvyklým rozmezím", "below your usual range"), false)
        default: nil
        }
    }

    /// The words the app already has for it (concept 03 point 5): no red, no cause.
    @MainActor var sentence: String {
        switch side {
        case 1: W.tr("Vyšší než obvykle.", "Higher than usual.")
        case -1: W.tr("Nižší než obvykle.", "Lower than usual.")
        case 0: W.tr("Drží se.", "Holding steady.")
        default: W.tr("Obvyklé rozmezí se ještě počítá.", "Still learning your usual range.")
        }
    }
}

/// Resting HR or HRV: last night against the usual range, and its history on the next page.
struct MetricDetail: View {
    let s: WatchSnapshot
    let metric: WatchMetric

    private var m: WatchSnapshot.Metric? { metric == .restingHR ? s.restingHR : s.hrv }

    var body: some View {
        let usual = Usual(value: m?.value, low: m?.low, high: m?.high)
        TabView {
            DialDetail(label: metric == .hrv ? W.tr("HRV z poslední noci", "HRV last night") : W.tr("Klidový tep", "Resting heart rate"),
                       dial: WatchDial(value: m?.value, scale: usual.scale, band: usual.band, dot: usual.side == 0 ? W.green : W.ink,
                                       number: m?.value.map { W.number($0) } ?? "–", unit: metric.unit, size: DialDetail.dialSize),
                       pill: usual.pill, sentence: usual.sentence,
                       note: usual.band.map { W.tr("Obvyklé rozmezí ", "Usual range ") + W.range($0.lowerBound, $0.upperBound) + " " + metric.unit })
                .containerBackground(W.Night.fade, for: .tabView)
            if let m, m.series.count > 1 {
                HistoryPage(metric: metric, series: m.series, today: s.date, normal: usual.band, need: nil)
                    .containerBackground(W.Night.fade, for: .tabView)
            }
        }
        .tabViewStyle(.verticalPage)
        .coachCorner()
    }
}

/// Last night by 1.2: the length in the serif against the need, the night's
/// stages through time and how long each took; the last nights on the next page.
struct SleepDetail: View {
    let s: WatchSnapshot

    var body: some View {
        TabView {
            VStack(alignment: .leading, spacing: 0) {
                Text(W.tr("Spánek", "Sleep")).watchFont(14, .semibold).foregroundStyle(W.onLand)
                length
                if let gap {
                    Text(gap)
                        .watchFont(13, .medium)
                        .foregroundStyle(W.Night.ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                Spacer(minLength: 4)
                if let timeline = s.sleep?.timeline, timeline.count > 1 {
                    NightStages(stages: timeline).frame(maxHeight: 56)
                }
                HStack {
                    Text(s.sleep?.start ?? "")
                    Spacer()
                    Text(s.sleep?.end ?? "")
                }
                .font(.system(size: 12, weight: .medium).monospacedDigit())
                .foregroundStyle(W.onLandMuted)
                .padding(.top, 3)
                Spacer(minLength: 4)
                if let stages { totals(stages) }
            }
            .padding(.horizontal, W.small ? 4 : 6)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .accessibilityElement(children: .combine)
            .containerBackground(W.Night.fade, for: .tabView)
            if let sleep = s.sleep, sleep.nights.count > 1 {
                HistoryPage(metric: .sleep, series: sleep.nights, today: s.date,
                            normal: sleep.need.map { $0...($0 + 60) }, need: sleep.need)
                    .containerBackground(W.Night.fade, for: .tabView)
            }
        }
        .tabViewStyle(.verticalPage)
        .coachCorner()
    }

    /// "7 h 12 min", the units smaller.
    private var length: some View {
        let big: CGFloat = W.small ? 38 : 44
        let words = s.sleep?.minutes.map { W.hours($0).split(separator: " ").map(String.init) } ?? ["–"]
        return HStack(alignment: .firstTextBaseline, spacing: 4) {
            ForEach(Array(words.enumerated()), id: \.offset) { _, word in
                Text(word).font(W.serif(word.first?.isLetter == true ? big * 0.55 : big))
            }
        }
        .foregroundStyle(W.num)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(height: big)
    }

    /// "6 min short of 7 h", or how far over the need.
    private var gap: String? {
        guard let minutes = s.sleep?.minutes, let need = s.sleep?.need, need > 0 else { return nil }
        let diff = Int((need - minutes).rounded())
        let needText = W.hours(need)
        if diff > 0 { return W.tr("o \(W.hours(Double(diff))) méně než \(needText)", "\(W.hours(Double(diff))) short of \(needText)") }
        if diff < 0 { return W.tr("o \(W.hours(Double(-diff))) víc než \(needText)", "\(W.hours(Double(-diff))) over \(needText)") }
        return W.tr("přesně \(needText)", "exactly \(needText)")
    }

    private var stages: [(String, Double, Color)]? {
        guard let deep = s.sleep?.deep, let rem = s.sleep?.rem, let light = s.sleep?.light else { return nil }
        return [(W.tr("Hluboký", "Deep"), deep, W.Night.deep), ("REM", rem, W.Night.rem), (W.tr("Lehký", "Light"), light, W.Night.light)]
    }

    private func totals(_ stages: [(String, Double, Color)]) -> some View {
        HStack(spacing: 4) {
            ForEach(Array(stages.enumerated()), id: \.offset) { _, stage in
                VStack(spacing: 1) {
                    Text(stage.0)
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(stage.2)
                    // "1 h 23 min" as everywhere (Petr 2026-11-23: "1 h 22" read as a bug).
                    Text(W.hours(stage.1))
                        .font(W.serif(W.small ? 14.5 : 16))
                        .foregroundStyle(W.num)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity)
            }
        }
    }
}

/// The night through time, a step per stage: awake on top, then REM, light and deep.
private struct NightStages: View {
    let stages: [WatchSnapshot.Sleep.Stage]

    var body: some View {
        Canvas { context, size in
            guard let start = stages.first?.from, let end = stages.last?.to, end > start else { return }
            let bar: CGFloat = 10
            let x = { (minute: Double) in CGFloat((minute - start) / (end - start)) * size.width }
            let y = { (type: String) in (size.height - bar) * CGFloat(Self.level(type)) / 3 }
            for (before, after) in zip(stages, stages.dropFirst()) {
                context.stroke(Path { p in
                    p.move(to: CGPoint(x: x(after.from), y: y(before.type) + bar / 2))
                    p.addLine(to: CGPoint(x: x(after.from), y: y(after.type) + bar / 2))
                }, with: .color(.white.opacity(0.25)), lineWidth: 1)
            }
            for stage in stages {
                let left = x(stage.from), width = max(1.5, x(stage.to) - left)
                let shape = Path(roundedRect: CGRect(x: left, y: y(stage.type), width: width, height: bar), cornerRadius: min(3, width / 2))
                context.fill(shape, with: .color(W.Night.color(stage.type)))
            }
        }
        .accessibilityHidden(true)
    }

    nonisolated private static func level(_ type: String) -> Int {
        switch type {
        case "AWAKE": 0
        case "REM": 1
        case "DEEP": 3
        default: 2
        }
    }
}

extension W {
    /// The night's indigo and its stages, as on the iPhone's Sleep.
    enum Night {
        static let ink = Color(hex: 0xD3CEFF)
        static let deep = Color(hex: 0xB0A2FF)
        static let rem = Color(hex: 0x6FE0B5)
        static let light = Color(hex: 0x8FB6FF)
        static let fade = LinearGradient(stops: [.init(color: Color(hex: 0x3A3470), location: 0), .init(color: Color(hex: 0x1B1938), location: 0.55),
                                                 .init(color: Color(hex: 0x0C0B18), location: 1)], startPoint: .top, endPoint: .bottom)

        static func color(_ type: String) -> Color {
            switch type {
            case "AWAKE": Color(hex: 0xFFB066)
            case "REM": rem
            case "DEEP": Color(hex: 0x9A86FF)
            default: Color(hex: 0x7DA8FF)
            }
        }
    }
}

/// Today's strain on 0 to 21 against the target, and what the next workout adds.
struct StrainDetail: View {
    let s: WatchSnapshot
    private var strain: WatchSnapshot.Strain { s.strain }

    var body: some View {
        let band = strain.low.flatMap { low in strain.high.map { low...max(low, $0) } }
        ScrollView {
            VStack(spacing: 0) {
                StrainArc(score: strain.score, band: band, end: end)
                    .overlay(alignment: .bottom) {
                        VStack(spacing: 0) {
                            Text(strain.score.map { W.number($0, digits: 1) } ?? "–")
                                .font(W.serif(W.small ? 46 : 52)).foregroundStyle(W.num)
                                .frame(height: W.small ? 44 : 50)
                            Text(W.tr("z 21", "of 21")).watchFont(13, .medium).foregroundStyle(W.onLand)
                        }
                    }
                VStack(spacing: 3) {
                    Text(W.tr("Námaha dnes", "Strain today")).watchFont(14, .semibold).foregroundStyle(W.onLand)
                    if let band {
                        Text(W.tr("Cíl ", "Target ") + W.range(band.lowerBound, band.upperBound))
                            .watchFont(15, .semibold).foregroundStyle(W.green)
                    }
                    if let end {
                        HStack(spacing: 5) {
                            Circle().strokeBorder(.white, lineWidth: 2.2).frame(width: 11, height: 11)
                            Text(W.tr("asi \(W.number(end, digits: 1)) \(afterNext.0)", "about \(W.number(end, digits: 1)) after \(afterNext.1)"))
                        }
                        .watchFont(14, .medium).foregroundStyle(W.onLand)
                    } else if let sentence {
                        Text(sentence).watchFont(14, .medium).foregroundStyle(W.onLand)
                    }
                    // A yellow morning: how to do it, as under the workout on the iPhone (wave 4, 28.2).
                    if let steady = strain.nextNote {
                        Text(steady).watchFont(13).foregroundStyle(W.onLandMuted).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 4)
                    }
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.top, W.small ? 14 : 20)
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
        }
        .containerBackground(for: .navigation) { WatchLand(horizon: 150) }
        .coachCorner()
    }

    /// Where the day ends with the workout still planned (an estimate), as the iPhone's dial marks it.
    private var end: Double? {
        guard let score = strain.score, strain.nextTitle != nil, let planned = strain.planned, planned > 0.05 else { return nil }
        return min(21, score + planned)
    }

    /// "after the gym", by the sport of the workout still planned.
    private var afterNext: (String, String) {
        let next = s.week?.first { $0.date == s.date && !$0.done && $0.title == strain.nextTitle }
        switch next?.sport {
        case "strength", "gym": return ("po posilovně", "the gym")
        case "ride": return ("po kole", "the ride")
        case "run": return ("po běhu", "the run")
        case "swim": return ("po plavání", "the swim")
        default: return ("po tréninku", "the workout")
        }
    }

    /// Without a workout ahead: where the day stands against its target.
    private var sentence: String? {
        guard let score = strain.score, let low = strain.low, let high = strain.high else { return nil }
        return score > high ? W.tr("Nad cílem", "Above target") : score >= low ? W.tr("V cíli", "On target") : W.tr("Prostor na víc", "Room for more")
    }
}

/// The day's strain as half a dial (the iPhone's Strain card): orange so far
/// with a small sun at its end, the target in green, a ring where the day
/// ends with the workout still planned.
private struct StrainArc: View {
    let score: Double?
    let band: ClosedRange<Double>?
    let end: Double?

    var body: some View {
        let width: CGFloat = W.small ? 158 : 176, line: CGFloat = 9
        let radius = width / 2 - line * 1.25
        let middle = CGPoint(x: width / 2, y: width / 2)
        let arc = { (from: Double, to: Double) in
            Path { $0.addArc(center: middle, radius: radius, startAngle: .degrees(180 + 180 * from / 21), endAngle: .degrees(180 + 180 * min(to, 21) / 21), clockwise: false) }
        }
        let at = { (value: Double) in
            let angle = (180 + 180 * min(max(value, 0), 21) / 21) * Double.pi / 180
            return CGPoint(x: middle.x + radius * CGFloat(cos(angle)), y: middle.y + radius * CGFloat(sin(angle)))
        }
        let style = StrokeStyle(lineWidth: line, lineCap: .round)
        return ZStack {
            arc(0, 21).stroke(.white.opacity(0.28), style: style)
            if let band { arc(band.lowerBound, band.upperBound).stroke(W.Night.rem, style: style) }
            if let score {
                arc(0, max(score, 0.05)).stroke(W.strainFill, style: style)
                Circle().fill(Color(hex: 0xFFD893).opacity(0.3)).frame(width: 34, height: 34).position(at(score))
                Circle().fill(Color(hex: 0xFFE0A0)).frame(width: 20, height: 20).position(at(score))
            }
            if let end {
                Circle().fill(Color(hex: 0x1B3A33)).overlay(Circle().stroke(.white, lineWidth: 2.5))
                    .frame(width: 14, height: 14).position(at(end))
            }
        }
        .frame(width: width, height: width / 2 + line)
        .accessibilityHidden(true)
    }
}

/// Why readiness is what it is: the night, HRV and resting heart rate, each
/// with its usual range as a bar.
struct WhyDetail: View {
    let s: WatchSnapshot

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text(W.tr("Co ji ovlivnilo", "What shaped it"))
                    .font(W.serif(W.small ? 20 : 23)).foregroundStyle(W.num)
                    .padding(.horizontal, 6)
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in card(row) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .containerBackground(for: .navigation) { WatchSilk.why }
        .coachCorner()
    }

    private struct Row {
        let title: String
        let value: String
        let note: String?
        let bar: Usual
    }

    private var rows: [Row] {
        var rows: [Row] = []
        if let minutes = s.sleep?.minutes {
            let need = s.sleep?.need
            let short: Int = need.map { Int(($0 - minutes).rounded()) } ?? 0
            let gap = W.hours(Double(short))
            let note = need == nil ? nil : short > 0 ? W.tr("o \(gap) méně, než potřebuješ", "\(gap) short of your need") : W.tr("tolik, kolik potřebuješ", "as much as you need")
            rows.append(Row(title: W.tr("Spánek", "Sleep"), value: W.hours(minutes), note: note, bar: Usual(value: minutes, low: need, high: need.map { $0 + 60 })))
        }
        for (metric, m) in [(WatchMetric.hrv, s.hrv), (WatchMetric.restingHR, s.restingHR)] {
            guard let value = m?.value else { continue }
            let usual = Usual(value: value, low: m?.low, high: m?.high)
            var note: String?
            if let band = usual.band {
                let range = W.range(band.lowerBound, band.upperBound)
                note = switch usual.side {
                case 1: W.tr("nad obvyklými \(range)", "above your usual \(range)")
                case -1: W.tr("pod obvyklými \(range)", "below your usual \(range)")
                default: W.tr("v obvyklém rozmezí \(range)", "in your usual \(range)")
                }
            }
            rows.append(Row(title: metric == .hrv ? "HRV" : W.tr("Klidový tep", "Resting heart rate"), value: W.number(value) + " " + metric.unit, note: note, bar: usual))
        }
        return rows
    }

    private func card(_ row: Row) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(row.title).watchFont(13, .medium).foregroundStyle(W.onLand)
            HStack(spacing: 8) {
                Text(row.value).watchFont(16, .semibold).foregroundStyle(.white).fixedSize()
                Spacer(minLength: 0)
                if row.bar.band != nil { RangeBar(usual: row.bar).frame(width: W.small ? 58 : 70, height: 12) }
            }
            if let note = row.note {
                Text(note).watchFont(13).foregroundStyle(W.onLandMuted).minimumScaleFactor(0.8)
            }
        }
        .lineLimit(1)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
        .overlay { RoundedRectangle(cornerRadius: 18).strokeBorder(.white.opacity(0.14), lineWidth: 0.7) }
        .accessibilityElement(children: .combine)
    }
}

/// A line with the usual range in mint and today's value as a white dot.
private struct RangeBar: View {
    let usual: Usual

    var body: some View {
        GeometryReader { proxy in
            let scale = usual.scale, width = proxy.size.width
            let x = { (value: Double) in CGFloat((min(max(value, scale.lowerBound), scale.upperBound) - scale.lowerBound) / (scale.upperBound - scale.lowerBound)) * width }
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.18)).frame(height: 4)
                if let band = usual.band {
                    Capsule().fill(W.bandLight).frame(width: max(4, x(band.upperBound) - x(band.lowerBound)), height: 8).offset(x: x(band.lowerBound))
                }
                if let value = usual.value {
                    Circle().fill(.white).frame(width: 11, height: 11).offset(x: min(max(0, x(value) - 5.5), width - 11))
                }
            }
            .frame(maxHeight: .infinity)
        }
        .accessibilityHidden(true)
    }
}
