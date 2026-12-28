import SwiftUI

/// A planned pool swim drawn as the pair of the swim summary (b24 kolo 3, b36):
/// the swimming time, rests and the main set's pace on top, the swim as bars
/// (drills hatched, they have no pace target), then the sets as numbered rows.
/// A drill set opens into how to swim it.
struct SwimPlanSets: View {
    let blocks: [PlannedWorkout.Block]
    /// The overview at the top of the page, or the rows under Structure.
    var part: Part = .rows
    @State private var openDrill = false

    enum Part { case overview, rows }

    /// One row: a block's repeats of one swim step and its rest.
    struct Row {
        let repeats: Int
        let swim: PlannedWorkout.Step
        let rest: Double?
        var metres: Double { swim.meters ?? 0 }
        var seconds: Double { swim.durationSeconds ?? 0 }
        var isDrill: Bool { swim.drill == true }
        /// Seconds per 100 m, the middle of the target; nil for a drill or without CSS.
        var pace: Double? {
            guard !isDrill, let slow = swim.paceSlow, let fast = swim.paceFast else { return nil }
            return (slow + fast) / 2
        }
    }

    static func rows(_ blocks: [PlannedWorkout.Block]) -> [Row] {
        blocks.compactMap { block in
            let steps = block.steps ?? []
            guard let swim = steps.first(where: { $0.rest != true && $0.meters != nil }) else { return nil }
            let rest = steps.first { $0.rest == true }?.durationSeconds
            return Row(repeats: max(1, block.repeats ?? 1), swim: swim, rest: rest)
        }
    }

    /// Every block is one swim in metres with its rest, as the pool library's: only
    /// then do the rows say all of it. An own swim with two parts in a repeat or a
    /// part by time keeps the full list of steps.
    static func fits(_ blocks: [PlannedWorkout.Block]) -> Bool {
        !blocks.isEmpty && blocks.allSatisfy { block in
            let swims = (block.steps ?? []).filter { $0.rest != true }
            return swims.count == 1 && swims[0].meters != nil
        }
    }

    /// The drill of the swim, for the focus card above.
    static func drill(_ blocks: [PlannedWorkout.Block]) -> PlannedWorkout.Step.DrillHow? {
        blocks.flatMap { $0.steps ?? [] }.first { $0.how != nil }?.how
    }

    @ViewBuilder
    var body: some View {
        let rows = Self.rows(blocks)
        let swimming = rows.reduce(0) { $0 + $1.seconds * Double($1.repeats) }
        let rest = rows.reduce(0) { $0 + ($1.rest ?? 0) * Double($1.repeats) }
        // The main set: the most metres of swimming with a pace target.
        let main = rows.filter { $0.pace != nil }.max { $0.metres * Double($0.repeats) < $1.metres * Double($1.repeats) }
        if part == .overview {
            Card {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .top, spacing: 22) {
                        figure("≈ " + SwimSetsSection.clock(swimming), unit: nil, label: "Čas plavání", dot: Palette.Sport.swim)
                        figure(SwimSetsSection.clock(rest), unit: nil, label: "Odpočinek", dot: nil)
                        if let pace = main?.pace { figure(SwimSetsSection.clock(pace), unit: "/100 m", label: "Hlavní série", dot: nil) }
                    }
                    chart(rows)
                }
            }
        } else {
            Card {
                VStack(spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                        rowView(index, row)
                            .overlay(alignment: .top) { if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                    }
                }
            }
        }
    }

    private func figure(_ value: String, unit: String?, label: String, dot: Color?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            NumberText(value: value, unit: unit, size: 28)
            HStack(spacing: 5) {
                if let dot { RoundedRectangle(cornerRadius: 2).fill(dot).frame(width: 8, height: 8) }
                Text(label).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func rowView(_ index: Int, _ row: Row) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(verbatim: String(index + 1)).font(Typo.caption).foregroundStyle(row.isDrill ? Palette.Sport.swim : Palette.muted)
                    .frame(width: 14, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(verbatim: row.repeats > 1 ? "\(row.repeats) × \(Fmt.int(row.metres)) m" : "\(Fmt.int(row.metres)) m")
                            .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        if row.repeats > 1, let rest = row.rest {
                            Text(verbatim: L10n.f("%@ s odpočinek", Fmt.int(rest))).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                    }
                    Text(verbatim: line(row)).font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                if row.isDrill {
                    Text("Dril").font(Typo.heading(22, relativeTo: .title3)).foregroundStyle(Palette.muted)
                } else if let pace = row.pace {
                    NumberText(value: SwimSetsSection.clock(pace), unit: "/100 m", size: 26)
                }
            }
            if row.isDrill, let how = row.swim.how { drillHow(how).padding(.leading, 26) }
        }
        .padding(.vertical, 12)
    }

    /// "≈ 10:00, 50 m of drill each, easy" or "4:40, warm-up, easy".
    private func line(_ row: Row) -> String {
        let time = (row.isDrill ? "≈ " : "") + SwimSetsSection.clock(row.seconds * Double(row.repeats))
        let what = row.isDrill ? L10n.f("%@ m drilu v každém, volně", Fmt.int(row.metres)) : row.swim.note
        return [time, what].compactMap { $0 }.joined(separator: ", ")
    }

    /// "6-1-6  How to swim it": three steps, what to feel and a tip, opened in place.
    private func drillHow(_ how: PlannedWorkout.Step.DrillHow) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { withMotion { openDrill.toggle() } } label: {
                HStack(spacing: 8) {
                    Text(verbatim: how.name).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Text("Jak na to").font(Typo.caption).foregroundStyle(Palette.muted)
                    Spacer()
                    Image(systemName: "chevron.down").scaledFont(13, weight: .semibold).foregroundStyle(Palette.muted)
                        .rotationEffect(.degrees(openDrill ? 180 : 0)).accessibilityHidden(true)
                }
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(Text(openDrill ? "Zavře návod" : "Ukáže návod"))
            if openDrill {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(how.steps.enumerated()), id: \.offset) { i, step in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text(verbatim: String(i + 1)).font(.caption2.weight(.semibold)).foregroundStyle(Palette.Sport.swim)
                                .frame(width: 20, height: 20).background(Palette.Sport.swim.opacity(0.16), in: Circle())
                            Text(verbatim: step).font(Typo.small).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    if let feel = how.feel {
                        (Text("Pocit:").foregroundStyle(Palette.Sport.swim) + Text(verbatim: " " + feel).foregroundStyle(Palette.ink))
                            .font(Typo.small).fixedSize(horizontal: false, vertical: true)
                    }
                    if let tip = how.tip {
                        Text(verbatim: tip).font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.bottom, 6)
            }
        }
        .padding(.horizontal, 12)
        .background(Palette.track.opacity(0.6), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    /// Each rep as wide as its time and as tall as its target speed; drills hatched at half height.
    private func chart(_ rows: [Row]) -> some View {
        let paces = rows.compactMap(\.pace)
        let slowest = paces.max() ?? 1, fastest = paces.min() ?? 1
        let height: (Row) -> CGFloat = { row in
            guard let pace = row.pace else { return 0.5 }
            return slowest > fastest ? 0.4 + 0.6 * CGFloat((slowest - pace) / (slowest - fastest)) : 0.8
        }
        let reps: [(row: Int, start: Double, seconds: Double)] = {
            var out: [(row: Int, start: Double, seconds: Double)] = [], t = 0.0
            for (i, row) in rows.enumerated() {
                for _ in 0..<row.repeats {
                    out.append((row: i, start: t, seconds: row.seconds))
                    t += row.seconds + (row.rest ?? 8)
                }
            }
            return out
        }()
        let total = max(1, (reps.last.map { $0.start + $0.seconds }) ?? 1)
        return VStack(alignment: .leading, spacing: 6) {
            Text("Vyšší = rychlejší").font(Typo.caption).foregroundStyle(Palette.faint)
            GeometryReader { geo in
                let w = geo.size.width, h = geo.size.height
                ZStack(alignment: .bottomLeading) {
                    ForEach(Array(reps.enumerated()), id: \.offset) { _, rep in
                        let row = rows[rep.row]
                        let width = max(2, CGFloat(rep.seconds / total) * w - 1.5)
                        let barHeight = h * height(row)
                        Group {
                            if row.isDrill {
                                RoundedRectangle(cornerRadius: 2).strokeBorder(Palette.Sport.swim.opacity(0.6), lineWidth: 1)
                                    .background(Hatch().stroke(Palette.Sport.swim.opacity(0.45), lineWidth: 1).clipShape(RoundedRectangle(cornerRadius: 2)))
                            } else {
                                RoundedRectangle(cornerRadius: 2).fill(Palette.Sport.swim.opacity(0.75))
                            }
                        }
                        .frame(width: width, height: barHeight)
                        .offset(x: CGFloat(rep.start / total) * w)
                    }
                }
            }
            .frame(height: 64)
            HStack(spacing: 14) {
                legend(AnyView(RoundedRectangle(cornerRadius: 2).fill(Palette.Sport.swim.opacity(0.75))), "Cílové tempo série")
                legend(AnyView(RoundedRectangle(cornerRadius: 2).strokeBorder(Palette.Sport.swim.opacity(0.6), lineWidth: 1)
                    .background(Hatch().stroke(Palette.Sport.swim.opacity(0.45), lineWidth: 1).clipShape(RoundedRectangle(cornerRadius: 2)))), "Dril, bez cílového tempa")
            }
        }
        .accessibilityHidden(true)
    }

    private func legend(_ swatch: AnyView, _ label: String) -> some View {
        HStack(spacing: 5) {
            swatch.frame(width: 10, height: 10)
            Text(label).font(Typo.caption).foregroundStyle(Palette.muted)
        }
    }
}

/// Diagonal lines for a drill's bar.
private struct Hatch: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        var x = rect.minX - rect.height
        while x < rect.maxX {
            path.move(to: CGPoint(x: x, y: rect.maxY))
            path.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
            x += 4
        }
        return path
    }
}

/// "FOCUS OF THIS SWIM / Body rotation / One drill for rotation, then the main set to use it."
struct SwimFocusCard: View {
    let drill: PlannedWorkout.Step.DrillHow

    var body: some View {
        HStack(spacing: 14) {
            RoundedRectangle(cornerRadius: 2).fill(Palette.Sport.swim).frame(width: 3)
            VStack(alignment: .leading, spacing: 4) {
                SectionLabel(text: "Zaměření tohoto plavání")
                Text(verbatim: drill.focus).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                if let line = drill.line {
                    Text(verbatim: line).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .accessibilityElement(children: .combine)
    }
}
