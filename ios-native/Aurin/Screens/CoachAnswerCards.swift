import Charts
import SwiftUI

/// The cards the server puts under an answer from the athlete's own data
/// (src/coach-answer-cards.js): the done workout the question is about and the
/// last 30 nights against the same dates a year ago. A live answer only.
struct CoachAnswerCards: Decodable, Equatable {
    var workoutDone: WeekSession? = nil
    var sleepYear: SleepYear? = nil

    enum CodingKeys: String, CodingKey { case workoutDone, sleepYear }

    init(workoutDone: WeekSession? = nil, sleepYear: SleepYear? = nil) {
        self.workoutDone = workoutDone
        self.sleepYear = sleepYear
    }

    /// A card this version cannot read is left out; the answer itself always shows.
    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        workoutDone = try? c.decodeIfPresent(WeekSession.self, forKey: .workoutDone)
        sleepYear = try? c.decodeIfPresent(SleepYear.self, forKey: .sleepYear)
    }

    struct SleepYear: Decodable, Equatable {
        let now: Side
        let yearAgo: Side

        /// 30 nights in a row, nil where nothing was measured.
        struct Side: Decodable, Equatable {
            let from: String
            let to: String
            let averageMinutes: Int
            let nights: Int
            let minutes: [Int?]
        }
    }
}

/// "How was my run this morning?": the workout as one row, opening the same detail as Training.
struct CoachDoneWorkout: View {
    let session: WeekSession
    let today: String

    static func subtitle(_ s: WeekSession, today: String) -> String {
        let state = PlanState(s)
        return [s.date == today ? nil : Fmt.capitalized(Fmt.relativeDay(s.date, today: today)),
                s.distanceKm.flatMap { $0 > 0 ? Units.distanceText($0) : nil },
                L10n.tr(state.title), L10n.tr("Hotovo")].compactMap { $0 }.joined(separator: ", ")
    }

    var body: some View {
        Group {
            if let route = WeekSessionsList.destination(session) {
                NavigationLink(value: route) { row(opens: true) }.buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Otevře celý trénink"))
            } else {
                row(opens: false)
            }
        }
        .padding(.horizontal, 14)
        .cardSurface(cornerRadius: 22)
        .accessibilityIdentifier("coach.doneWorkout")
    }

    private func row(opens: Bool) -> some View {
        let color = SportDisc.color(session.sport)
        return HStack(spacing: 10) {
            Image(systemName: SportIcon.symbol(session.sport, type: session.type))
                .scaledFont(15, weight: .medium, cap: .denseCap).foregroundStyle(color)
                .frame(width: 30, height: 30)
                .background(color.opacity(0.15), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: session.title).font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                Text(verbatim: Self.subtitle(session, today: today)).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let minutes = session.minutes, minutes > 0 {
                Text(verbatim: Fmt.duration(minutes)).font(Typo.number(23)).foregroundStyle(Palette.ink)
                    .lineLimit(1).fixedSize()
            }
            if opens {
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.vertical, 10).frame(minHeight: 58)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// "Am I sleeping more than a year ago?": both averages and both lines.
struct CoachSleepYearCard: View {
    let card: CoachAnswerCards.SleepYear
    let open: (AppRoute) -> Void

    struct Night: Identifiable {
        let id: Int
        let hours: Double
        /// A night without a measurement starts a new line, so a gap never looks measured (ChartBuckets.segments).
        let segment: Int
        /// Alone between two gaps: a dot, a line needs two nights.
        var single = false
    }

    static func nights(_ side: CoachAnswerCards.SleepYear.Side) -> [Night] {
        var out: [Night] = []
        var segment = 0
        for (i, minutes) in side.minutes.enumerated() {
            guard let minutes else { segment += 1; continue }
            let alone = (i == 0 || side.minutes[i - 1] == nil) && (i == side.minutes.count - 1 || side.minutes[i + 1] == nil)
            out.append(Night(id: i, hours: Double(minutes) / 60, segment: segment, single: alone))
        }
        return out
    }

    /// Whole hours around every night of both years, at least two apart.
    static func hours(_ card: CoachAnswerCards.SleepYear) -> ClosedRange<Int> {
        let all = (card.now.minutes + card.yearAgo.minutes).compactMap { $0 }
        let low = (all.min() ?? 360) / 60, high = Int((Double(all.max() ?? 480) / 60).rounded(.up))
        return low...max(high, low + 2)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .bottom, spacing: 10) {
                    recent
                    Spacer(minLength: 0)
                    before(.trailing)
                }
                VStack(alignment: .leading, spacing: 10) {
                    recent
                    before(.leading)
                }
            }
            chart.padding(.top, 22)
            HStack {
                Text(verbatim: Fmt.dayMonthShort(card.now.from))
                Spacer(minLength: 8)
                Text(verbatim: Fmt.dayMonthShort(card.now.to))
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            .padding(.leading, 30).padding(.top, 6)
            .accessibilityHidden(true)
            Rectangle().fill(Palette.hairline).frame(height: 1).padding(.top, 10)
            Button { open(.sleep) } label: {
                HStack {
                    Text("Otevřít Spánek").font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                    Spacer()
                    Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.muted)
                        .accessibilityHidden(true)
                }
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("coach.sleepYear")
    }

    private var recent: some View {
        side("Posledních 30 nocí", card.now, size: 40, ink: Palette.ink, dash: false, alignment: .leading)
    }

    private func before(_ alignment: HorizontalAlignment) -> some View {
        side("O rok dřív", card.yearAgo, size: 25, ink: Palette.muted, dash: true, alignment: alignment)
    }

    private func side(_ title: String, _ side: CoachAnswerCards.SleepYear.Side, size: CGFloat, ink: Color, dash: Bool, alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 2) {
            HStack(spacing: 6) {
                Line().stroke(dash ? Palette.muted : Palette.indigo, style: StrokeStyle(lineWidth: 2, dash: dash ? [6, 4] : []))
                    .frame(width: 16, height: 2).accessibilityHidden(true)
                Text(verbatim: L10n.tr(title)).font(Typo.body).foregroundStyle(Palette.muted)
            }
            Text(verbatim: Fmt.duration(side.averageMinutes)).font(Typo.number(size)).foregroundStyle(ink)
        }
        .lineLimit(1).fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr(title))
        .accessibilityValue(Fmt.duration(side.averageMinutes) + ", " + L10n.f("Změřeno %@ ze %@ nocí", String(side.nights), String(side.minutes.count)))
    }

    private var chart: some View {
        let range = Self.hours(card), now = Self.nights(card.now), before = Self.nights(card.yearAgo)
        let step = max(1, Int((Double(range.count - 1) / 3).rounded(.up)))
        return Chart {
            ForEach(before) { night in
                LineMark(x: .value("", night.id), y: .value("", night.hours), series: .value("", "before-\(night.segment)"))
                    .foregroundStyle(Palette.muted.opacity(0.75))
                    .lineStyle(StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round, dash: [4, 4]))
            }
            ForEach(now) { night in
                LineMark(x: .value("", night.id), y: .value("", night.hours), series: .value("", "now-\(night.segment)"))
                    .foregroundStyle(Palette.indigo)
                    .lineStyle(StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
            }
            ForEach(before.filter(\.single)) { night in
                PointMark(x: .value("", night.id), y: .value("", night.hours)).foregroundStyle(Palette.muted.opacity(0.75)).symbolSize(10)
            }
            ForEach(now.filter(\.single)) { night in
                PointMark(x: .value("", night.id), y: .value("", night.hours)).foregroundStyle(Palette.indigo).symbolSize(14)
            }
            if let last = now.last {
                PointMark(x: .value("", last.id), y: .value("", last.hours)).foregroundStyle(Palette.indigo).symbolSize(44)
            }
        }
        .chartXScale(domain: 0...max(1, card.now.minutes.count - 1), range: .plotDimension(startPadding: 4, endPadding: 6))
        .chartYScale(domain: Double(range.lowerBound)...Double(range.upperBound))
        .chartXAxis(.hidden)
        .chartLegend(.hidden)
        .chartYAxis {
            AxisMarks(position: .leading, values: Array(stride(from: Double(range.lowerBound), through: Double(range.upperBound), by: Double(step)))) { value in
                AxisGridLine().foregroundStyle(Palette.hairline)
                AxisValueLabel {
                    if let h = value.as(Double.self) {
                        Text(verbatim: "\(Int(h))\u{00A0}h").font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
            }
        }
        .frame(height: 84)
        // Both averages with their nights are read above it.
        .accessibilityHidden(true)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { p in
                p.move(to: CGPoint(x: rect.minX, y: rect.midY))
                p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            }
        }
    }
}
