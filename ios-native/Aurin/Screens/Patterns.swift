import SwiftUI

/// What the journal's habits go with, in order from worse mornings to better.
struct Patterns {
    /// Habits with a clear difference, the worst first.
    let ranked: [JournalImpact.Ranked]
    let unclear: [JournalImpact.Ranked]
    let waiting: [JournalImpact.Waiting]

    init(_ impact: JournalImpact) {
        ranked = impact.items.filter { JournalText.isClear($0.effect) }.sorted { $0.effect < $1.effect }
        unclear = impact.items.filter { !JournalText.isClear($0.effect) }
        waiting = impact.waiting
    }

    /// The two strongest each way, for the widget.
    var strongest: [JournalImpact.Ranked] {
        ranked.count <= 4 ? ranked : Array(ranked.filter { $0.effect < 0 }.prefix(2)) + Array(ranked.filter { $0.effect > 0 }.suffix(2))
    }

    /// "6 clear links, 10 habits tracked".
    var summary: String {
        let clear = ranked.count, all = ranked.count + unclear.count + waiting.count
        let links = clear == 0 ? L10n.pick("Zatím nic jasného", "No clear links yet")
            : clear == 1 ? L10n.pick("1 jasná souvislost", "1 clear link")
            : String(format: L10n.pick("Jasné souvislosti: %@", "%@ clear links"), String(clear))
        return links + ", " + (all == 1 ? L10n.pick("1 sledovaný návyk", "1 habit tracked")
            : String(format: L10n.pick("sledované návyky: %@", "%@ habits tracked"), String(all)))
    }
}

enum PatternsText {
    static var title: String { L10n.pick("Souvislosti", "Patterns") }
}

extension AppModel {
    func loadPatterns() async {
        if demo { patterns = DemoJournal.impact(metric: "readiness"); return }
        guard JournalSwitch.isOn else { return }
        let account = scope
        guard let loaded = try? await api.journalImpact(metric: "readiness"), stillSignedIn(account) else { return }
        keepPatterns(loaded)
    }

    func keepPatterns(_ loaded: JournalImpact) {
        patterns = loaded
        patternsDay = Self.localDate(Date())
    }
}

/// Patterns in Health (approved screen `patterns`): the same curve as on the page.
struct PatternsWidget: View {
    let impact: JournalImpact

    var body: some View {
        let patterns = Patterns(impact)
        Card {
            WidgetHeader(title: PatternsText.title, color: Palette.Data.good)
            VStack(alignment: .leading, spacing: 2) {
                Text("Připravenost").font(Typo.number(34)).foregroundStyle(Palette.ink)
                Text(verbatim: patterns.summary).font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            PatternsCurve(items: patterns.strongest, row: 38, counts: false)
        }
    }
}

/// Patterns opened: a curve from what goes with worse mornings to what goes
/// with better ones, then the habits without a clear difference or enough days.
struct PatternsPage: View {
    @Environment(AppModel.self) private var model
    @State private var metric = "readiness"
    @State private var impact: JournalImpact?
    @State private var error: String?

    var body: some View {
        OpenedPage(title: PatternsText.title, line: L10n.pick("Deník, posledních 90 dní", "Journal, last 90 days"), tint: .patterns, coach: CoachEntry(view: "today")) {
            PatternsContent(metric: $metric, impact: impact, error: error)
        }
        .task(id: metric) { await load() }
    }

    private func load() async {
        if model.demo { impact = DemoJournal.impact(metric: metric); return }
        let account = model.scope
        do {
            let loaded = try await model.api.journalImpact(metric: metric)
            guard !Task.isCancelled, model.stillSignedIn(account) else { return }
            impact = loaded
            error = nil
            if metric == "readiness" { model.keepPatterns(loaded) }
        } catch {
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }
}

struct PatternsContent: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @Binding var metric: String
    let impact: JournalImpact?
    let error: String?

    private var index: Int { JournalText.metrics.firstIndex { $0.key == metric } ?? 0 }
    /// Another metric's numbers never stand under this one's name.
    private var shown: JournalImpact? { impact?.metric == metric ? impact : nil }

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 5) {
                Text(verbatim: L10n.tr(JournalText.metrics[index].title)).font(Typo.number(44)).kerning(-0.6)
                    .lineLimit(1).minimumScaleFactor(0.6)
                if let shown {
                    Text(verbatim: Patterns(shown).summary).scaledFont(17).multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .foregroundStyle(Palette.ink)
            .padding(.top, 14)
            .accessibilityElement(children: .combine)
            OpenedSegments(titles: JournalText.metrics.map { L10n.tr($0.title) },
                           selected: Binding(get: { index }, set: { metric = JournalText.metrics[$0].key }))
                .padding(.top, 16)
            if let shown {
                list(Patterns(shown), metric: shown.metric)
            } else if let error {
                Text(verbatim: error).font(Typo.body).foregroundStyle(Palette.secondary).padding(.top, 40)
            } else {
                ProgressView().padding(.top, 60)
            }
        }
    }

    @ViewBuilder private func list(_ patterns: Patterns, metric: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if !patterns.ranked.isEmpty {
                OpenedCard { PatternsCurve(items: patterns.ranked, row: 60, counts: true, metric: metric) }.padding(.top, 14)
            } else if patterns.unclear.isEmpty {
                Text("Zatím nic nemá dost dní s ✓ i s ✕. Zapisuj a vliv se tu objeví.")
                    .font(Typo.sentence(19)).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 22)
            }
            Text(verbatim: L10n.pick("Porovnávám rána po dnech s návykem a bez něj. Každá skupina potřebuje aspoň 5 dní.", "We compare mornings after days with and without each habit. Each group needs at least 5 days.") + " " + L10n.tr("Spojené neznamená způsobené."))
                .scaledFont(14).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4).padding(.top, 14)
            if !patterns.unclear.isEmpty {
                section(L10n.pick("Zatím bez jasného rozdílu", "No clear difference yet"))
                cards {
                    ForEach(patterns.unclear) { item in
                        RouteLink(route: .journalItem(item.key, metric)) {
                            card(item.name, note: PatternsCurve.counts(item)) { EmptyView() }
                        }
                    }
                }
            }
            if !patterns.waiting.isEmpty {
                section(L10n.pick("Potřebuje víc dní", "Needs more days"))
                cards {
                    ForEach(patterns.waiting) { item in
                        card(item.name, note: item.text) { progress(min(item.yes, item.no)) }
                    }
                }
            }
        }
    }

    /// Two cards beside each other, one under another with large text.
    private func cards(@ViewBuilder _ content: () -> some View) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: typeSize.isAccessibilitySize ? 1 : 2), spacing: 12, content: content)
    }

    private func section(_ title: String) -> some View {
        Text(verbatim: title).font(Typo.heading(22, relativeTo: .title3)).foregroundStyle(Palette.ink)
            .accessibilityAddTraits(.isHeader)
            .padding(.horizontal, 4).padding(.top, 26).padding(.bottom, 10)
    }

    private func card(_ title: String, note: String, @ViewBuilder _ more: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: title).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
            Text(verbatim: note).scaledFont(14).foregroundStyle(Palette.muted)
            more()
        }
        .fixedSize(horizontal: false, vertical: true)
        .multilineTextAlignment(.leading)
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 72, maxHeight: .infinity, alignment: .topLeading)
        .cardSurface(cornerRadius: 20)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// The five days a habit needs, the ones it has filled.
    private func progress(_ have: Int) -> some View {
        HStack(spacing: 4) {
            ForEach(0..<5, id: \.self) { i in
                Capsule().fill(i < have ? Palette.Data.good : Palette.ink.opacity(0.11)).frame(height: 6)
            }
        }
        .padding(.top, 6)
        .accessibilityHidden(true)
    }
}

/// Habits in rows with one curve through them: left of the middle worse
/// mornings, right better ones. With large text the rows stand without it.
struct PatternsCurve: View {
    let items: [JournalImpact.Ranked]
    let row: CGFloat
    /// Each row says how many days it stands on and opens its habit.
    let counts: Bool
    var metric = "readiness"
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openedPageMoves) private var moves
    @State private var open = false

    private var still: Bool { !moves || reduceMotion || LowPower.shared.on }

    static func counts(_ item: JournalImpact.Ranked) -> String {
        String(format: L10n.pick("%@ s, %@ bez", "%@ with, %@ without"), String(item.yes), String(item.no))
    }

    var body: some View {
        if typeSize.isAccessibilitySize {
            VStack(spacing: 0) {
                ForEach(items) { item in
                    link(item) {
                        VStack(alignment: .leading, spacing: 2) {
                            name(item)
                            value(item)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 8)
                    }
                }
            }
        } else {
            VStack(spacing: 4) {
                GeometryReader { geo in
                    let area = Self.area(geo.size.width)
                    Text(verbatim: L10n.pick("Horší", "Worse")).position(x: area.minX + area.width * 0.25, y: 9)
                    Text(verbatim: L10n.pick("Lepší", "Better")).position(x: area.minX + area.width * 0.75, y: 9)
                }
                .scaledFont(13, cap: .denseCap).foregroundStyle(Palette.muted)
                .frame(height: 18)
                VStack(spacing: 0) {
                    ForEach(items) { item in
                        link(item) {
                            GeometryReader { geo in
                                HStack(spacing: 0) {
                                    name(item).frame(width: Self.area(geo.size.width).minX - 6, alignment: .leading)
                                    Spacer(minLength: 0)
                                    value(item)
                                }
                                .frame(height: row)
                            }
                            .frame(height: row)
                        }
                    }
                }
                .background { curve.scaleEffect(x: still || open ? 1 : 0.01, anchor: UnitPoint(x: Self.middle, y: 0.5)) }
            }
            .dynamicTypeSize(...DynamicTypeSize.denseCap)
            .onAppear {
                guard !still else { return }
                withAnimation(.timingCurve(0.2, 0.8, 0.25, 1, duration: 0.48)) { open = true }
            }
        }
    }

    @ViewBuilder private func link(_ item: JournalImpact.Ranked, @ViewBuilder _ label: () -> some View) -> some View {
        let spoken = item.name + ", " + JournalText.percent(item.effect) + ", " + Self.counts(item)
        if counts {
            RouteLink(route: .journalItem(item.key, metric)) { label().contentShape(Rectangle()) }
                .accessibilityLabel(Text(verbatim: spoken))
        } else {
            label().accessibilityElement(children: .ignore).accessibilityLabel(Text(verbatim: spoken))
        }
    }

    private func name(_ item: JournalImpact.Ranked) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: item.name).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                .lineLimit(typeSize.isAccessibilitySize ? nil : row > 50 ? 2 : 1).minimumScaleFactor(0.8)
            if counts {
                Text(verbatim: Self.counts(item)).scaledFont(13).foregroundStyle(Palette.muted)
                    .lineLimit(typeSize.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.8)
            }
        }
    }

    private func value(_ item: JournalImpact.Ranked) -> some View {
        Text(verbatim: JournalText.percent(item.effect)).font(Typo.number(22)).foregroundStyle(Palette.ink).lineLimit(1).fixedSize()
    }

    // MARK: The curve

    /// The middle of the curve in the card's width.
    private static let middle: CGFloat = 0.61

    /// Where the curve may run in a row of the given width, between the names and the values.
    static func area(_ width: CGFloat) -> CGRect {
        CGRect(x: width * (middle - 0.185), y: 0, width: width * 0.37, height: 0)
    }

    /// -1…1: how far from the middle a habit stands.
    static func reach(_ item: JournalImpact.Ranked, in items: [JournalImpact.Ranked]) -> CGFloat {
        let most = items.map { abs($0.effect) }.max() ?? 1
        return CGFloat(item.effect) / CGFloat(max(most, 1))
    }

    private var curve: some View {
        GeometryReader { geo in
            let area = Self.area(geo.size.width)
            let spots = items.enumerated().map { i, item in
                CGPoint(x: area.midX + area.width * 0.46 * Self.reach(item, in: items), y: (CGFloat(i) + 0.5) * row)
            }
            let split = items.filter { $0.effect < 0 }.count
            half(Array(spots.prefix(split)), from: 0, middle: area.midX, color: Palette.Data.load)
            half(Array(spots.suffix(items.count - split)), from: CGFloat(split) * row, middle: area.midX, color: Palette.Data.good)
            ForEach(Array(spots.enumerated()), id: \.offset) { i, spot in
                Circle().fill(i < split ? Palette.Data.load : Palette.Data.good)
                    .frame(width: 11, height: 11)
                    .padding(2.5)
                    .background(Palette.card, in: Circle())
                    .position(spot)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private func half(_ spots: [CGPoint], from start: CGFloat, middle: CGFloat, color: Color) -> some View {
        if !spots.isEmpty {
            let line = Path { p in
                p.move(to: CGPoint(x: middle, y: start))
                var last = middle
                for spot in spots {
                    p.addCurve(to: spot, control1: CGPoint(x: last, y: spot.y - 0.48 * row), control2: CGPoint(x: spot.x, y: spot.y - 0.43 * row))
                    last = spot.x
                }
                let end = start + CGFloat(spots.count) * row
                p.addCurve(to: CGPoint(x: middle, y: end), control1: CGPoint(x: last, y: end - 5), control2: CGPoint(x: middle, y: end - 4))
            }
            line.fill(color.opacity(0.14))
            line.stroke(color, lineWidth: 2.5)
            Path { p in
                p.move(to: CGPoint(x: middle, y: start))
                p.addLine(to: CGPoint(x: middle, y: start + CGFloat(spots.count) * row))
            }
            .stroke(color.opacity(0.35), lineWidth: 1)
        }
    }
}
