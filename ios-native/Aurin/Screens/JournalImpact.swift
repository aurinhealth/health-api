import SwiftUI

// One item of the journal: the mornings after ✓ days next to the rest. The
// list of all items is Patterns.swift.

// MARK: - One item

struct JournalItemView: View {
    @Environment(AppModel.self) private var model
    let key: String
    let metric: String
    @State private var detail: JournalDetail?
    @State private var error: String?

    var body: some View {
        DetailScreen(glow: Palette.Glow.today, title: detail?.name) {
            if let detail {
                HStack(spacing: 12) {
                    JournalIcon(symbol: detail.icon, color: tone(detail), size: 44)
                    Text(verbatim: detail.name).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                }
                .padding(.top, 8)
                nextMorning(detail).padding(.top, 18)
                if !detail.chart.isEmpty { chart(detail).padding(.top, 14) }
                if let threshold = detail.threshold {
                    Card {
                        Text(verbatim: threshold).font(Typo.sentence(18)).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.top, 14)
                }
            } else if let error {
                Text(error).font(Typo.sentence(19)).foregroundStyle(Palette.secondary).padding(.top, 30)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            }
        }
        .task { await load() }
    }

    private func load() async {
        if model.demo {
            detail = DemoJournal.detail(key: key, metric: metric)
            return
        }
        do {
            detail = try await model.api.journalItem(key: key, metric: metric)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func tone(_ d: JournalDetail) -> Color {
        guard let effect = d.effect else { return JournalStyle.color(nil) }
        return JournalStyle.effectColor(effect)
    }

    private func nextMorning(_ d: JournalDetail) -> some View {
        Card {
            SectionLabel(text: "Další ráno")
            if let effect = d.effect {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(verbatim: JournalText.percent(effect)).font(Typo.number(52)).foregroundStyle(tone(d))
                    Text(verbatim: d.metricTitle.inSentence).font(Typo.sentence(18)).foregroundStyle(Palette.secondary)
                }
            } else {
                Text(verbatim: L10n.f("Na srovnání potřebuju aspoň 5 dní s ✓ i s ✕. Teď je %@ s ✓ a %@ s ✕.", String(d.yes), String(d.no)))
                    .font(Typo.sentence(18)).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack {
                Spacer()
                Text("s ✓").frame(width: 76, alignment: .trailing)
                Text("bez").frame(width: 64, alignment: .trailing)
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            ForEach(d.compare) { c in
                HStack {
                    Text(verbatim: c.title).font(.subheadline).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Text(verbatim: JournalText.value(c.metric, c.yes)).font(.subheadline.weight(.semibold))
                        .foregroundStyle(compareColor(c))
                        .frame(width: 76, alignment: .trailing)
                    Text(verbatim: JournalText.value(c.metric, c.no)).font(.subheadline).foregroundStyle(Palette.muted)
                        .frame(width: 64, alignment: .trailing)
                }
                .padding(.vertical, 3)
            }
        }
    }

    private func compareColor(_ c: JournalDetail.Compare) -> Color {
        guard let yes = c.yes, let no = c.no, yes != no else { return Palette.ink }
        return JournalText.better(c.metric, yes: yes, no: no) ? Palette.green : Palette.rust
    }

    /// The last 30 mornings: ✓ days in colour, the others faint, the dashed
    /// line the average after ✕ days.
    private func chart(_ d: JournalDetail) -> some View {
        let values = d.chart.map(\.value)
        let low = values.min() ?? 0
        let high = values.max() ?? 1
        let span = Swift.max(high - low, 1)
        var noSum = 0.0
        var noCount = 0.0
        for p in d.chart where p.yes != true { noSum += p.value; noCount += 1 }
        let baseline: Double? = noCount > 0 ? noSum / noCount : nil
        let color = tone(d)
        return Card {
            HStack(spacing: 7) {
                Circle().fill(Palette.secondary).frame(width: 8, height: 8)
                Text(verbatim: d.metricTitle + ", " + L10n.tr("30 rán")).font(Typo.bodyStrong).foregroundStyle(Palette.secondary)
                Spacer(minLength: 4)
                Circle().fill(color).frame(width: 7, height: 7)
                Text("dny s ✓").font(Typo.caption).foregroundStyle(Palette.muted)
            }
            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height
                let stepX = d.chart.count > 1 ? w / CGFloat(d.chart.count - 1) : 0
                ZStack(alignment: .topLeading) {
                    if let baseline {
                        Path { p in
                            let y = h - CGFloat((baseline - low) / span) * (h - 10) - 5
                            p.move(to: CGPoint(x: 0, y: y))
                            p.addLine(to: CGPoint(x: w, y: y))
                        }
                        .stroke(Palette.faint, style: StrokeStyle(lineWidth: 1, dash: [3, 4]))
                    }
                    ForEach(Array(d.chart.enumerated()), id: \.element.id) { index, point in
                        let marked = point.yes == true
                        Circle()
                            .fill(marked ? color : Palette.faint.opacity(0.6))
                            .frame(width: marked ? 9 : 5, height: marked ? 9 : 5)
                            .position(x: CGFloat(index) * stepX, y: h - CGFloat((point.value - low) / span) * (h - 10) - 5)
                    }
                }
            }
            .frame(height: 120)
            .accessibilityHidden(true)
        }
    }
}
