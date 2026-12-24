import SwiftUI

/// The plan's weeks as bars with an axis (approved goals and plan-phases): hours,
/// or sets for a gym plan. A tap or a drag picks a week, ‹ › under it too.
/// Tests and the race have a dot above, so colour is never the only sign.
struct PlanLoadChart: View {
    struct Week: Identifiable, Equatable {
        var id: Int { number }
        let number: Int
        /// "Volume 1".
        let label: String
        let tone: PlanTone
        let minutes: Int
        let sessions: Int
        var sets: Int? = nil
    }

    let weeks: [Week]
    /// The first week's Monday.
    let start: String
    /// The first week starts later than its Monday.
    var firstDay: String? = nil
    var gymIncluded = false
    @Binding var selected: Int
    @ScaledMetric(relativeTo: .caption) private var tickWidth: CGFloat = 24

    private var usesSets: Bool { !weeks.isEmpty && weeks.allSatisfy { $0.sets != nil } }
    private func value(_ week: Week) -> Double { usesSets ? Double(week.sets ?? 0) : Double(week.minutes) / 60 }

    /// The axis' step: a third of the tallest bar, whole hours or sets.
    static func step(_ top: Double) -> Int { max(1, Int((top / 3).rounded(.up))) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.f(usesSets ? "Plánované série, %@" : "Plánovaný čas, %@", L10n.plural("%lld týdnů", weeks.count)).uppercased(with: Fmt.locale))
                .font(.footnote.weight(.semibold)).tracking(0.8).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            HStack {
                Text(verbatim: L10n.tr(usesSets ? "Série" : "Hodiny")).font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: L10n.tr("Týden plánu")).font(.footnote).foregroundStyle(Palette.muted)
            }
            .padding(.top, 14)
            plot.padding(.top, 12)
            PlanToneLegend(items: PlanTone.legend(weeks.map { ($0.label, $0.tone) })).padding(.top, 14)
            stepper.padding(.top, 16)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 24)
    }

    private var plot: some View {
        let step = Self.step(weeks.map(value).max() ?? 1), top = Double(step) * 3.35, height: CGFloat = 132
        return VStack(spacing: 6) {
            HStack(spacing: 6) {
                ZStack(alignment: .topTrailing) {
                    ForEach(0..<4, id: \.self) { i in
                        Text(verbatim: String(i * step)).font(.caption.monospacedDigit()).foregroundStyle(Palette.muted)
                            .offset(y: height * (1 - CGFloat(Double(i * step) / top)) - 8)
                    }
                }
                .frame(width: tickWidth, height: height, alignment: .topTrailing)
                GeometryReader { box in
                    ZStack(alignment: .bottomLeading) {
                        ForEach(0..<4, id: \.self) { i in
                            HorizontalLine().stroke(Palette.ink.opacity(i == 0 ? 0.22 : 0.16), style: StrokeStyle(lineWidth: 1, dash: i == 0 ? [] : [2, 3]))
                                .frame(height: 1).offset(y: -height * CGFloat(Double(i * step) / top))
                        }
                        HStack(alignment: .bottom, spacing: 0) {
                            ForEach(weeks) { week in bar(week, height * CGFloat(value(week) / top)).frame(maxWidth: .infinity) }
                        }
                    }
                    .frame(height: height, alignment: .bottom)
                    .contentShape(Rectangle())
                    .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { pick(at: $0.location.x, width: box.size.width) })
                }
                .frame(height: height)
            }
            HStack(spacing: 0) {
                Color.clear.frame(width: tickWidth + 6, height: 1)
                ForEach(weeks) { week in
                    Color.clear.frame(maxWidth: .infinity).frame(height: 16)
                        .overlay { if labelled.contains(week.number) { Text(verbatim: String(week.number)).font(.caption.monospacedDigit()).foregroundStyle(Palette.muted).fixedSize() } }
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr("Týden plánu"))
        .accessibilityValue(shown.map { title($0) + ", " + summary($0) } ?? "")
        .accessibilityAdjustableAction { move($0 == .increment ? 1 : -1) }
        .sensoryFeedback(.selection, trigger: selected)
    }

    /// 1, a third, two thirds and the last.
    private var labelled: Set<Int> {
        let n = weeks.count
        return [1, Int((Double(n) / 3).rounded()), Int((Double(n) * 2 / 3).rounded()), n]
    }

    private func bar(_ week: Week, _ height: CGFloat) -> some View {
        let shape = RoundedRectangle(cornerRadius: 3, style: .continuous), h = max(3, height)
        return VStack(spacing: 5) {
            if week.tone == .mark { Circle().fill(Palette.ink).frame(width: 7, height: 7) }
            shape.fill(week.tone.color.opacity(week.tone == .taper ? 0.18 : 1))
                .overlay { if week.tone == .taper { shape.strokeBorder(week.tone.color, lineWidth: 1.75) } }
                .overlay { if week.number == selected { shape.strokeBorder(Palette.ink, lineWidth: 2) } }
                .frame(height: h)
        }
        .padding(.horizontal, weeks.count > 14 ? 1.5 : 4)
        .frame(maxWidth: 34)
    }

    private func pick(at x: CGFloat, width: CGFloat) {
        guard width > 0, !weeks.isEmpty else { return }
        let n = min(weeks.count, max(1, Int(x / width * CGFloat(weeks.count)) + 1))
        if n != selected { selected = n }
    }

    private func move(_ by: Int) { selected = min(weeks.count, max(1, selected + by)) }

    private var shown: Week? { weeks.first { $0.number == selected } }
    private func title(_ week: Week) -> String { L10n.f("Týden %@, %@", String(week.number), week.label) }
    private func summary(_ week: Week) -> String {
        var parts = [usesSets ? L10n.plural("%lld sérií", week.sets ?? 0) : Fmt.duration(week.minutes), L10n.plural("%lld tréninků", week.sessions)]
        if gymIncluded { parts.append(L10n.tr("i s posilovnou")) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder private var stepper: some View {
        if let week = shown {
            let monday = ISODay.shift(start, 7 * (week.number - 1))
            HStack(spacing: 8) {
                arrow("chevron.left", "Předchozí týden", week.number > 1) { move(-1) }
                VStack(spacing: 3) {
                    Text(verbatim: Fmt.dayMonthShort(week.number == 1 ? firstDay ?? monday : monday) + " – " + Fmt.dayMonthShort(ISODay.shift(monday, 6)))
                        .font(.footnote).foregroundStyle(Palette.muted)
                    HStack(spacing: 7) {
                        PlanToneMark(tone: week.tone, size: 10)
                        Text(verbatim: title(week)).font(Typo.heading(24, relativeTo: .title3)).foregroundStyle(Palette.ink)
                            .lineLimit(2).minimumScaleFactor(0.75).multilineTextAlignment(.center)
                    }
                    Text(verbatim: summary(week)).font(.footnote).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
                arrow("chevron.right", "Další týden", week.number < weeks.count) { move(1) }
            }
        }
    }

    private func arrow(_ symbol: String, _ label: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button { withMotion(.snappy, action) } label: {
            Image(systemName: symbol).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.amber)
                .frame(width: 44, height: 44).background(Palette.amberSoft, in: Circle())
        }
        .buttonStyle(.plain).disabled(!on).opacity(on ? 1 : 0.4)
        .accessibilityLabel(L10n.tr(label))
    }
}

private struct HorizontalLine: Shape {
    func path(in rect: CGRect) -> Path {
        Path { $0.move(to: CGPoint(x: rect.minX, y: rect.midY)); $0.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)) }
    }
}

/// What a week is for, by colour: blue base, amber build, red peak, green easier
/// weeks (the taper only outlined), grey with a dot for tests and the race.
enum PlanTone: Equatable {
    case base, build, peak, recovery, taper, mark

    var color: Color {
        switch self {
        case .base: Color(light: 0x2C6FB8, dark: 0x4B8FDB)
        case .build: Color(light: 0xE2981C, dark: 0xCA8D18)
        case .peak: Color(light: 0xC03A22, dark: 0xD64A34)
        case .recovery, .taper: Color(light: 0x45B087, dark: 0x3FAE82)
        case .mark: Color(light: 0x8D8A84, dark: 0x8F8F8C)
        }
    }

    init(_ phase: String) {
        switch phase {
        case "test", "race": self = .mark
        case "peak": self = .peak
        case "build": self = .build
        case "recovery": self = .recovery
        case "taper": self = .taper
        default: self = .base
        }
    }

    /// "Volume 1" and "Volume 2" are one phase in the legend.
    static func family(_ label: String) -> String {
        guard let last = label.last, last.isNumber, let space = label.lastIndex(of: " "), label[label.index(after: space)...].allSatisfy(\.isNumber) else { return label }
        return String(label[..<space])
    }

    /// Each week's colour. A strength block has the colour of its own peak
    /// ("Strength" before "Strength 2"), so one name never has two colours.
    static func tones(_ weeks: [(phase: String, label: String)]) -> [PlanTone] {
        let peaks = Set(weeks.filter { $0.phase == "peak" }.map { family($0.label) })
        return weeks.map { $0.phase == "build" && peaks.contains(family($0.label)) ? .peak : PlanTone($0.phase) }
    }

    /// The names in the order they come, each once.
    static func legend(_ weeks: [(label: String, tone: PlanTone)]) -> [(label: String, tone: PlanTone)] {
        weeks.reduce(into: []) { list, week in
            let name = family(week.label)
            if !list.contains(where: { $0.label == name }) { list.append((name, week.tone)) }
        }
    }
}

struct PlanToneMark: View {
    let tone: PlanTone
    var size: CGFloat = 9

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: tone == .mark ? size : 3, style: .continuous)
        shape.fill(tone == .mark ? Palette.ink : tone.color.opacity(tone == .taper ? 0.18 : 1))
            .overlay { if tone == .taper { shape.strokeBorder(tone.color, lineWidth: 1.5) } }
            .frame(width: tone == .mark ? size - 1 : size, height: tone == .mark ? size - 1 : size)
            .accessibilityHidden(true)
    }
}

struct PlanToneLegend: View {
    let items: [(label: String, tone: PlanTone)]

    var body: some View {
        FlowLayout(spacing: 12) {
            ForEach(items, id: \.label) { item in
                HStack(spacing: 6) {
                    PlanToneMark(tone: item.tone)
                    Text(verbatim: item.label).font(.footnote).foregroundStyle(Palette.muted)
                }
            }
        }
    }
}
