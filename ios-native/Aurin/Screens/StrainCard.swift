import SwiftUI

/// What the top card of Strain says about a day.
struct StrainDay: Equatable {
    struct Part: Equatable {
        let title: String
        let value: Double
    }

    let score: Double
    var target: ClosedRange<Double>? = nil
    /// Where the workouts still planned take the day, and their sports; nil without a plan.
    var estimate: Double? = nil
    var plannedSports: [String] = []
    /// The done workouts by sport and the rest of the day's movement; empty without a workout.
    var parts: [Part] = []
    /// A day that is over: nothing more is coming.
    var past = false

    /// - Parameters:
    ///   - planned: what the sessions still planned add to the score.
    init(score: Double, target: ClosedRange<Double>? = nil, planned: Double = 0, plannedSports: [String] = [], parts: [Part] = [], past: Bool = false) {
        // Judged by the numbers the card shows, so 13.3 is never "above" 13.3.
        self.score = Self.tenth(score)
        self.target = target
        if planned > 0.05 {
            estimate = Self.tenth(min(score + planned, StrainArc.scale))
            self.plannedSports = plannedSports
        }
        self.parts = parts
        self.past = past
    }

    /// - Parameters:
    ///   - split: the score's training, movement and planned part (StrainDetailContent).
    init(today: TodaySnapshot, split: (training: Double, movement: Double, planned: Double), past: Bool = false) {
        let sessions = today.plan.compactMap { $0.kind == "workout" ? $0.session : nil }
        let score = today.strain.score ?? 0
        let target = today.strain.target.map { $0.low...max($0.low, $0.high) }
        self.init(score: score, target: target, planned: split.planned,
                  plannedSports: sessions.filter { $0.status == "planned" && ($0.tss ?? 0) > 0 }.map(\.sport),
                  parts: Self.parts(score: score, training: split.training, done: sessions.filter { $0.status == "done" }), past: past)
    }

    private static func tenth(_ value: Double) -> Double { (value * 10).rounded() / 10 }

    // MARK: The split

    /// The sports in the app's order (Ride, Run, Swim, Gym), then the rest of the day.
    private static let sports = ["ride", "run", "swim", "strength", "walk"]

    /// The training part shared among the done sports by their load. Rounded so
    /// that the shown numbers add up to the shown score.
    static func parts(score: Double, training: Double, done: [WeekSession]) -> [Part] {
        var load: [String: Double] = [:]
        for s in done { load[sports.contains(s.sport) ? s.sport : "other", default: 0] += s.tss ?? 0 }
        let all = load.values.reduce(0, +)
        guard all > 0, training > 0 else { return [] }
        let order = (sports + ["other"]).filter { (load[$0] ?? 0) > 0 }
        let exact = order.map { training * (load[$0] ?? 0) / all * 10 } + [max(0, score - training) * 10]
        var shown = exact.map { $0.rounded(.down) }
        let missing = Int((score * 10).rounded() - shown.reduce(0, +))
        let byRest = exact.indices.sorted { exact[$0] - shown[$0] > exact[$1] - shown[$1] }
        for i in byRest.prefix(max(0, missing)) { shown[i] += 1 }
        let titles = order.map(sportTitle) + [L10n.pick("Pohyb během dne", "Daily movement")]
        return zip(titles, shown).map { Part(title: $0, value: $1 / 10) }.filter { $0.value > 0 }
    }

    private static func sportTitle(_ sport: String) -> String {
        switch sport {
        case "ride": return L10n.tr("Jízda")
        case "run": return L10n.tr("Běh")
        case "swim": return L10n.tr("Plavání")
        case "strength": return L10n.tr("Posilovna")
        case "walk": return L10n.tr("Chůze")
        default: return L10n.tr("Ostatní")
        }
    }

    // MARK: Words

    /// "Target 10.3–13.3"
    var targetText: String? {
        target.map { String(format: L10n.pick("Cíl %1$@–%2$@", "Target %1$@–%2$@"), Fmt.decimal($0.lowerBound), Fmt.decimal($0.upperBound)) }
    }

    /// "Gym 12.4": the one planned sport, or the whole plan, and where it takes the day.
    var planText: String? {
        guard let estimate else { return nil }
        let planned = Set(plannedSports)
        let title = planned.count == 1 ? planned.first.flatMap { Self.sports.contains($0) ? Self.sportTitle($0) : nil } : nil
        return (title ?? L10n.pick("Plán", "Plan")) + " " + Fmt.decimal(estimate)
    }

    /// The score itself against the target.
    var status: String? {
        if score == 0 { return past ? L10n.pick("Bez námahy", "No strain recorded") : L10n.pick("Zatím bez námahy", "No strain recorded yet") }
        guard let target else { return nil }
        if score > target.upperBound {
            return String(format: L10n.pick("%@ nad cílem", "%@ above target"), Fmt.decimal(score - target.upperBound))
        }
        return score < target.lowerBound ? L10n.pick("Pod cílem", "Below target") : L10n.pick("V cíli", "Within target")
    }

    /// Only a day that is done and in its target gets the tick.
    var within: Bool { estimate == nil && score > 0 && target?.contains(score) == true }

    /// "Within target after the gym"; a day already above its target says that instead.
    private var afterPlan: String? {
        guard let estimate, let target, score <= target.upperBound else { return nil }
        let place = estimate > target.upperBound ? L10n.pick("Nad cílem", "Above target")
            : estimate < target.lowerBound ? L10n.pick("Pod cílem", "Below target") : L10n.pick("V cíli", "Within target")
        let after: String
        switch plannedSports.count == 1 ? plannedSports[0] : "" {
        case "ride": after = L10n.pick("po jízdě", "after the ride")
        case "run": after = L10n.pick("po běhu", "after the run")
        case "swim": after = L10n.pick("po plavání", "after the swim")
        case "strength": after = L10n.pick("po posilovně", "after the gym")
        default: after = L10n.pick("po dnešním plánu", "after today’s plan")
        }
        return place + " " + after
    }

    /// The one line under the picture: with a plan where it takes the day, otherwise the score's own state.
    var note: String? { afterPlan ?? status }

    var spoken: String {
        var texts = [L10n.tr("Námaha") + " " + Fmt.decimal(score) + " " + L10n.f("z %@", "21")]
        if let target { texts.append(L10n.f("cíl %@ až %@", Fmt.decimal(target.lowerBound), Fmt.decimal(target.upperBound))) }
        if let status { texts.append(status) }
        if let planText { texts.append([afterPlan, planText].compactMap { $0 }.joined(separator: ", ")) }
        return texts.joined(separator: ". ")
    }
}

extension EnvironmentValues {
    /// Off in the snapshot tests: the card stands as after its opening.
    @Entry var strainCardMoves = true
}

/// The top card of Strain (approved screen `strain`): the sun climbs an arc
/// over the morning landscape. Orange is the strain so far, the green part of
/// the arc today's target, the empty circle where the planned workout takes the day.
struct StrainCard: View {
    let day: StrainDay
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.strainCardMoves) private var moves
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var width: CGFloat = 0
    /// The opening is one linear clock (StrainArcDrawing.opening); a new score
    /// runs it once more, from the old score.
    @State private var clock: Double = 0
    @State private var round: Double = 1
    @State private var from: Double = 0
    /// The line under the picture comes in with the target.
    @State private var settled = false

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 0) {
                picture
                note
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: day.spoken))
            if !day.parts.isEmpty { StrainCardParts(parts: day.parts).frame(maxWidth: Self.maxWidth) }
        }
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
        .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
        .onAppear { open() }
        .onChange(of: day.score) { old, _ in
            from = old
            round += 1
            open()
        }
    }

    /// A wide window (iPhone Duo open) keeps the arc and the parts their phone size in the middle.
    private static let maxWidth: CGFloat = 440

    /// In dark mode the horizon is bright right behind 0, 21 and "of 21" (2.7:1); this takes them over 4.9:1.
    private static let dusk: [Gradient.Stop] = [
        shade(0, at: 0.25), shade(0.16, at: 0.45), shade(0.32, at: 0.62), shade(0.32, at: 0.76), shade(0.12, at: 0.88), shade(0, at: 1)
    ]

    private static func shade(_ alpha: Double, at place: CGFloat) -> Gradient.Stop {
        .init(color: Color(light: 0x000000, dark: 0x000000, alpha: 0, darkAlpha: alpha), location: place)
    }

    private var still: Bool { !moves || reduceMotion || LowPower.shared.on }

    private func open() {
        guard !still else { (clock, settled) = (round, true); return }
        withAnimation(.linear(duration: StrainArcDrawing.opening)) { clock = round }
        withAnimation(.linear(duration: 0.19).delay(0.59)) { settled = true }
    }

    private var picture: some View {
        StrainArcDrawing(day: day, from: from, first: round == 1, left: still ? 0 : round - clock)
            .aspectRatio(StrainArc.box.width / StrainArc.box.height, contentMode: .fit)
            .frame(maxWidth: Self.maxWidth)
            .frame(maxWidth: .infinity)
            // As tall as its width asks: with less height the arc would shrink towards the number.
            .fixedSize(horizontal: false, vertical: true)
            .background {
                Image("StrainLandscape").resizable()
                    .overlay { LinearGradient(stops: Self.dusk, startPoint: .top, endPoint: .bottom) }
                    .mask(LinearGradient(stops: [.init(color: .black, location: 0.79), .init(color: .clear, location: 1)],
                                         startPoint: .top, endPoint: .bottom))
            }
            .background {
                GeometryReader { geo in
                    Color.clear
                        .onAppear { width = geo.size.width }
                        .onChange(of: geo.size.width) { _, new in width = new }
                }
            }
    }

    /// The plan's label when it did not fit on the arc.
    private var planBelow: String? {
        guard width > 0, StrainArcLabels(day: day, width: min(width, Self.maxWidth), typeSize: typeSize).plan == nil else { return nil }
        return day.planText
    }

    @ViewBuilder
    private var note: some View {
        let plan = planBelow
        if day.note != nil || plan != nil {
            VStack(spacing: 2) {
                if let plan { Text(verbatim: plan).fontWeight(.semibold) }
                if let note = day.note {
                    HStack(spacing: 6) {
                        if day.within { Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(Palette.green) }
                        Text(verbatim: note)
                    }
                }
            }
            .scaledFont(16)
            .foregroundStyle(Palette.ink)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 6).padding(.horizontal, 16)
            .opacity(still || settled ? 1 : 0)
        }
    }
}

/// "Run 7.1, Gym 4.0, Daily movement 1.3" side by side, in rows when they don't fit.
private struct StrainCardParts: View {
    let parts: [StrainDay.Part]

    var body: some View {
        VStack(spacing: 0) {
            Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 12)
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(parts.enumerated()), id: \.offset) { i, part in
                        if i > 0 { Spacer(minLength: 12) }
                        VStack(alignment: .leading, spacing: 1) { title(part); value(part) }
                            .accessibilityElement(children: .combine)
                    }
                }
                VStack(spacing: 6) {
                    ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
                        HStack(alignment: .firstTextBaseline) { title(part); Spacer(minLength: 12); value(part) }
                            .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .padding(.horizontal, 16)
    }

    private func title(_ part: StrainDay.Part) -> some View {
        Text(verbatim: part.title).scaledFont(14).foregroundStyle(Palette.muted).lineLimit(1)
    }

    private func value(_ part: StrainDay.Part) -> some View {
        Text(verbatim: Fmt.decimal(part.value)).scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink).lineLimit(1)
    }
}

/// The texts on the arc, measured in the fonts they are drawn in.
struct StrainArcLabels {
    let targetFont: UIFont
    let planFont: UIFont
    let unitFont: UIFont
    let tickFont: UIFont
    let target: CGRect?
    let plan: StrainArc.PlanLabel?

    init(day: StrainDay, width: CGFloat, typeSize: DynamicTypeSize) {
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(min(typeSize, .denseCap)))
        func font(_ size: CGFloat, _ weight: UIFont.Weight) -> UIFont {
            .systemFont(ofSize: UIFontMetrics(forTextStyle: .subheadline).scaledValue(for: size, compatibleWith: traits), weight: weight)
        }
        func size(_ text: String, _ font: UIFont) -> CGSize {
            let s = (text as NSString).size(withAttributes: [.font: font])
            return CGSize(width: s.width.rounded(.up), height: s.height.rounded(.up))
        }
        targetFont = font(15, .semibold)
        planFont = font(15, .bold)
        unitFont = font(15, .medium)
        tickFont = font(14, .medium)
        let arc = StrainArc(width: width)
        var over: (size: CGSize, range: ClosedRange<Double>)?
        if let range = day.target, let text = day.targetText { over = (size(text, targetFont), range) }
        var ahead: (size: CGSize, estimate: Double)?
        if let estimate = day.estimate, let text = day.planText { ahead = (size(text, planFont), estimate) }
        (target, plan) = arc.labels(target: over, plan: ahead, score: day.score)
    }
}

/// The arc, the sun and the number, drawn for one moment of the opening.
struct StrainArcDrawing: View, @preconcurrency Animatable {
    let day: StrainDay
    let from: Double
    /// The card is opening: the target and the plan come in after the sun.
    let first: Bool
    /// What is left of the opening, 1 to 0.
    var left: Double

    @Environment(\.dynamicTypeSize) private var typeSize

    var animatableData: Double {
        get { left }
        set { left = newValue }
    }

    /// The sun climbs for 0.59 s, then the target (0.19 s) and the plan (0.28 s) fade in.
    static let opening = 1.06

    private var elapsed: Double { (1 - min(max(left, 0), 1)) * Self.opening }

    private func fade(after start: Double, for length: Double) -> Double {
        first ? min(max((elapsed - start) / length, 0), 1) : 1
    }

    /// The score shown at this moment.
    var value: Double { day.score + (from - day.score) * pow(1 - min(elapsed / 0.59, 1), 3) }

    private enum Tint {
        static let effort = Color(light: 0xBD5925, dark: 0xF79C55)
        static let above = Color(light: 0x9D370D, dark: 0xFF6619)
        /// The target still ahead and the strain still planned: the full colours over the card.
        static let targetAhead = Color(light: 0x8DB3A5, dark: 0x557E71)
        static let planned = Color(light: 0xD79D7D, dark: 0x9F6C44)
        static let track = Color(light: 0x694D33, dark: 0xFFEFCF, alpha: 0.26, darkAlpha: 0.33)
        static let glow = Color(light: 0xFFAE46, dark: 0xFFAE46)
        static let halo = Color(light: 0xFFB550, dark: 0xFFB550, alpha: 0.23)
        static let sun = [Color(light: 0xF8A248, dark: 0xF8A248), Color(light: 0xFFF5C3, dark: 0xFFF5C3)]
    }

    var body: some View {
        Canvas { context, size in
            let arc = StrainArc(width: size.width)
            let labels = StrainArcLabels(day: day, width: size.width, typeSize: typeSize)
            scale(context, arc)
            texts(context, arc, labels)
            if let estimate = day.estimate { forecast(context, arc, labels, estimate) }
            sun(context, arc)
        }
        .dynamicTypeSize(...DynamicTypeSize.denseCap)
    }

    // MARK: The scale

    private func scale(_ context: GraphicsContext, _ arc: StrainArc) {
        let goal = fade(after: 0.59, for: 0.19), plan = fade(after: 0.78, for: 0.28)
        let low = day.target?.lowerBound ?? StrainArc.scale, high = day.target?.upperBound ?? StrainArc.scale
        context.drawLayer { layer in
            func stroke(_ a: Double, _ b: Double, _ color: Color, opacity: Double = 1, cap: CGLineCap = .butt) {
                guard b > a, opacity > 0 else { return }
                var path = Path()
                path.addArc(center: arc.center, radius: arc.radius, startAngle: .radians(StrainArc.angle(a) - .pi / 2),
                            endAngle: .radians(StrainArc.angle(b) - .pi / 2), clockwise: false)
                layer.stroke(path, with: .color(color.opacity(opacity)), style: StrokeStyle(lineWidth: arc.thickness, lineCap: cap))
            }
            stroke(0, StrainArc.scale, Tint.track, cap: .round)
            if day.target != nil { stroke(low, high, Tint.targetAhead, opacity: goal) }
            if let estimate = day.estimate { stroke(day.score, min(estimate, low), Tint.planned, opacity: plan) }
            stroke(0, min(value, low), Tint.effort, cap: .round)
            stroke(low, min(value, high), Palette.green)
            stroke(high, value, Tint.above)
            // Two gaps cut every layer at the target's ends, so the target reads as its own part of the scale.
            guard day.target != nil else { return }
            layer.blendMode = .destinationOut
            for edge in [low, high] {
                var cut = Path()
                cut.move(to: arc.point(edge, offset: -arc.thickness))
                cut.addLine(to: arc.point(edge, offset: arc.thickness))
                layer.stroke(cut, with: .color(.black), lineWidth: 3.5 * arc.unit)
            }
        }
    }

    // MARK: The words

    private func texts(_ context: GraphicsContext, _ arc: StrainArc, _ labels: StrainArcLabels) {
        func draw(_ text: Text, x: CGFloat, baseline: CGFloat) {
            let resolved = context.resolve(text)
            let size = resolved.measure(in: CGSize(width: arc.width, height: arc.height))
            context.draw(resolved, at: CGPoint(x: x, y: baseline - resolved.firstBaseline(in: size)), anchor: .top)
        }
        let ticks = Font(labels.tickFont as CTFont)
        let grown = labels.tickFont.pointSize / 14
        draw(Text(verbatim: Fmt.decimal(value)).font(Typo.number(72)).kerning(-2.9).foregroundColor(Palette.ink),
             x: arc.center.x, baseline: 149 * arc.unit)
        draw(Text(verbatim: L10n.f("z %@", "21")).font(Font(labels.unitFont as CTFont)).foregroundColor(Palette.ink),
             x: arc.center.x, baseline: (143 + 36 * grown) * arc.unit)
        for (value, x) in [("0", 29.0), ("21", 325.0)] {
            draw(Text(verbatim: value).font(ticks).foregroundColor(Palette.ink), x: x * arc.unit, baseline: (184 + 14 * grown) * arc.unit)
        }
        if let frame = labels.target, let text = day.targetText {
            var layer = context
            layer.opacity = fade(after: 0.59, for: 0.19)
            layer.draw(Text(verbatim: text).font(Font(labels.targetFont as CTFont)).foregroundColor(Palette.green),
                       at: CGPoint(x: frame.midX, y: frame.midY), anchor: .center)
        }
    }

    // MARK: The plan and the sun

    private func disc(_ center: CGPoint, _ radius: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius))
    }

    private func forecast(_ context: GraphicsContext, _ arc: StrainArc, _ labels: StrainArcLabels, _ estimate: Double) {
        var layer = context
        layer.opacity = fade(after: 0.78, for: 0.28)
        let circle = disc(arc.point(estimate), arc.marker)
        layer.fill(circle, with: .color(Palette.card))
        layer.stroke(circle, with: .color(Tint.effort), lineWidth: 2.5 * arc.unit)
        guard let label = labels.plan, let text = day.planText else { return }
        if label.leader.count > 1 {
            var line = Path()
            line.addLines(label.leader)
            layer.stroke(line, with: .color(Palette.muted), style: StrokeStyle(lineWidth: 1, lineCap: .round))
        }
        layer.draw(Text(verbatim: text).font(Font(labels.planFont as CTFont)).foregroundColor(Palette.ink),
                   at: CGPoint(x: label.frame.midX, y: label.frame.midY), anchor: .center)
    }

    private func sun(_ context: GraphicsContext, _ arc: StrainArc) {
        let at = arc.point(value), r = arc.marker
        var glowing = context
        glowing.addFilter(.shadow(color: Tint.glow.opacity(0.67), radius: 6 * arc.unit))
        glowing.fill(disc(at, r + 4 * arc.unit), with: .color(Tint.halo))
        glowing.fill(disc(at, r), with: .linearGradient(Gradient(colors: Tint.sun),
                                                        startPoint: CGPoint(x: at.x, y: at.y - r), endPoint: CGPoint(x: at.x, y: at.y + r)))
        context.stroke(disc(at, r), with: .color(value > (day.target?.upperBound ?? StrainArc.scale) ? Tint.above : Tint.effort), lineWidth: 2 * arc.unit)
    }
}
