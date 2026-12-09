import SwiftUI

/// Sets of a pool swim from Apple Health (b36): the swimming time, rests and
/// swim pace on top, the swim as bars (width = time, height = speed), then each
/// set with its time, strokes per length and pace, compared with the last swim
/// of the same sets. A set of repeats opens into each rep.
struct SwimSetsSection: View {
    let sets: SwimSets
    /// Reads the sets again after iOS's stroke count sheet.
    let reload: () async -> Void
    @State private var open: Int?
    @State private var askingStrokes = false
    @AppStorage("swimSets.strokesCardClosed") private var cardClosed = false

    init(sets: SwimSets, reload: @escaping () async -> Void) {
        self.sets = sets
        self.reload = reload
        // The first set that changed since last time starts open.
        _open = State(initialValue: sets.groups.firstIndex { $0.marked && $0.count > 1 })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                SectionLabel(text: "Série")
                Spacer()
                if let date = sets.previousDate {
                    Text(verbatim: L10n.f("Minule %@", Self.day(date, long: true))).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
            .padding(.top, 28)
            Card {
                VStack(alignment: .leading, spacing: 14) {
                    overview
                    SwimSetsChart(sets: sets, open: open)
                    if sets.previousDate != nil, sets.groups.contains(where: { $0.previous != nil }) {
                        Text(sets.hasStrokes ? "Stejné tempo a záběry jako minule, kromě označených" : "Stejné tempo jako minule, kromě označených")
                            .font(Typo.small).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    VStack(spacing: 0) {
                        ForEach(Array(sets.groups.enumerated()), id: \.offset) { index, group in
                            row(index, group)
                                .overlay(alignment: .top) { if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) } }
                        }
                    }
                    if sets.previousDate == nil {
                        Text("Až tyhle série zaplaveš příště, Aurin porovná tempo a záběry s dneškem.")
                            .font(Typo.small).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Palette.track.opacity(0.6), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    if !sets.hasStrokes { strokeAsk }
                }
            }
        }
    }

    // MARK: Parts

    private var overview: some View {
        HStack(alignment: .top, spacing: 22) {
            figure(Self.clock(sets.swimSeconds), unit: nil, label: "Čas plavání", dot: Palette.Sport.swim)
            figure(Self.clock(sets.restSeconds), unit: nil, label: "Odpočinek", dot: nil)
            figure(Self.clock(Units.swimPace(sets.secondsPer100)), unit: Units.swimPaceUnit, label: "Tempo plavání", dot: nil)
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

    private func row(_ index: Int, _ group: SwimSets.Group) -> some View {
        let canOpen = group.count > 1
        let isOpen = open == index
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                guard canOpen else { return }
                withMotion { open = isOpen ? nil : index }
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(verbatim: String(index + 1)).font(Typo.caption).foregroundStyle(isOpen ? Palette.Sport.swim : Palette.muted)
                        .frame(width: 14, alignment: .leading)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(verbatim: Self.title(group)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            if let rest = group.rest {
                                Text(verbatim: L10n.f("%@ s odpočinek", Fmt.int(rest))).font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                        }
                        Text(verbatim: Self.line(group)).font(Typo.caption).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 8)
                    NumberText(value: Self.clock(Units.swimPace(group.secondsPer100)), unit: Units.swimPaceUnit, size: 26)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(canOpen ? Text(isOpen ? "Zavře opakování" : "Ukáže každé opakování") : Text(verbatim: ""))
            if let text = change(group) {
                Text(verbatim: text).font(.footnote.weight(.semibold)).foregroundStyle(Palette.Sport.swim)
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(Palette.Sport.swim.opacity(0.14), in: Capsule())
                    .padding(.leading, 26)
            }
            if isOpen { reps(group).padding(.leading, 26) }
        }
        .padding(.vertical, 12)
    }

    /// "Each 100 m": the pace of every rep, its strokes per length under it.
    private func reps(_ group: SwimSets.Group) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: L10n.f("Každých %@", Units.swimDistanceText(group.metresEach))).font(Typo.caption).foregroundStyle(Palette.muted)
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(group.reps.enumerated()), id: \.offset) { _, rep in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: Self.clock(Units.swimPace(rep.secondsPer100))).font(Typo.number(17)).foregroundStyle(Palette.ink)
                        if let strokes = rep.strokes {
                            Text(verbatim: Fmt.int(strokes / Double(rep.lengths))).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            if group.strokesPerLength != nil {
                Text(verbatim: L10n.f("Záběry na %@ dlouhou délku, jeden záběr = obě paže", Units.swimDistanceText(sets.lapLength)))
                    .font(Typo.caption).foregroundStyle(Palette.faint)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// Asks for the stroke count once: a card, then iOS's own sheet; closed, one row brings it back.
    @ViewBuilder
    private var strokeAsk: some View {
        if !SwimSets.strokesAsked {
            if cardClosed && !askingStrokes {
                Button { askingStrokes = true } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Počet záběrů").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text("Ukázat záběry na délku u každé série").font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint).accessibilityHidden(true)
                    }
                    .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Počet záběrů").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Spacer()
                        Button { withMotion { cardClosed = true; askingStrokes = false } } label: {
                            Image(systemName: "xmark").scaledFont(13, weight: .semibold).foregroundStyle(Palette.muted)
                                .frame(width: 44, height: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(Text("Zavřít"))
                    }
                    Text("Aurin si od Apple Health vyžádá počet záběrů, aby u každé série ukázal záběry na délku. Bez něj dál uvidíš čas a tempo každé série.")
                        .font(Typo.small).foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    Button {
                        Task { await SwimSets.askStrokes(); await reload() }
                    } label: {
                        Text("Pokračovat").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(minHeight: 44)
                            .background(Palette.button, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
                .padding(14)
                .background(Palette.track.opacity(0.6), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }
    }

    // MARK: Words

    /// "4 × 100 m" or "300 m".
    static func title(_ group: SwimSets.Group) -> String {
        group.count > 1 ? "\(group.count) × " + Units.swimDistanceText(group.metresEach) : Units.swimDistanceText(group.metresEach)
    }

    /// "8:28, 12 strokes per length".
    static func line(_ group: SwimSets.Group) -> String {
        clock(group.seconds) + (group.strokesPerLength.map { ", " + L10n.f("%@ záběrů na délku", Fmt.int($0)) } ?? "")
    }

    /// "4 s faster per 100 m than Nov 18", or the strokes when the pace held.
    private func change(_ group: SwimSets.Group) -> String? {
        guard let date = sets.previousDate else { return nil }
        let day = Self.day(date, long: false)
        if let pace = group.paceChange {
            let seconds = Fmt.int(abs(Units.swimPace(pace)))
            return pace < 0 ? L10n.f("O %@ s na 100 m rychleji než %@", seconds, day) : L10n.f("O %@ s na 100 m pomaleji než %@", seconds, day)
        }
        if let strokes = group.strokeChange {
            let count = Fmt.int(abs(strokes))
            return strokes < 0 ? L10n.f("O %@ záběry na délku méně než %@", count, day) : L10n.f("O %@ záběry na délku více než %@", count, day)
        }
        return nil
    }

    static func day(_ date: Date, long: Bool) -> String {
        DateFormatters.make(L10n.isEnglish ? (long ? "MMMM d" : "MMM d") : (long ? "d. MMMM" : "d. M."), locale: Fmt.locale, template: L10n.isEnglish).string(from: date)
    }

    /// "21:52" or "1:02:10".
    static func clock(_ seconds: Double) -> String {
        let s = Int(seconds.rounded())
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// The swim as bars: each rep as wide as its time and as tall as its speed,
/// rests as gaps, the swim pace as a dashed line. The rows say the same for VoiceOver.
struct SwimSetsChart: View {
    let sets: SwimSets
    let open: Int?

    var body: some View {
        let reps = sets.reps
        let start = reps.first?.start ?? Date()
        let end = reps.last.map { $0.start.addingTimeInterval($0.seconds) } ?? start
        let total = max(1, end.timeIntervalSince(start))
        let speeds = reps.map { 100 / $0.secondsPer100 }
        let low = speeds.min() ?? 0, high = speeds.max() ?? 1
        let height: (Double) -> CGFloat = { speed in high > low ? 0.35 + 0.65 * CGFloat((speed - low) / (high - low)) : 0.8 }
        let average = 100 / sets.secondsPer100
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Vyšší = rychlejší").font(Typo.caption).foregroundStyle(Palette.faint)
                Spacer()
                Text(verbatim: SwimSetsSection.clock(Units.swimPace(sets.secondsPer100))).font(Typo.caption).foregroundStyle(Palette.faint)
            }
            GeometryReader { geo in
                let w = geo.size.width, h = geo.size.height
                ZStack(alignment: .bottomLeading) {
                    ForEach(Array(sets.groups.enumerated()), id: \.offset) { index, group in
                        ForEach(Array(group.reps.enumerated()), id: \.offset) { _, rep in
                            let x = CGFloat(rep.start.timeIntervalSince(start) / total) * w
                            let width = max(2, CGFloat(rep.seconds / total) * w - 1.5)
                            RoundedRectangle(cornerRadius: 2)
                                .fill(Palette.Sport.swim.opacity(open == index || group.marked ? 1 : 0.5))
                                .frame(width: width, height: h * height(100 / rep.secondsPer100))
                                .offset(x: x)
                        }
                    }
                    Path { path in
                        let y = h * (1 - height(average))
                        path.move(to: CGPoint(x: 0, y: y))
                        path.addLine(to: CGPoint(x: w, y: y))
                    }
                    .stroke(Palette.faint, style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                }
            }
            .frame(height: 70)
            GeometryReader { geo in
                ZStack(alignment: .topLeading) {
                    ForEach(Array(sets.groups.enumerated()), id: \.offset) { index, group in
                        let first = group.reps[0].start.timeIntervalSince(start), span = group.reps.last.map { $0.start.addingTimeInterval($0.seconds).timeIntervalSince(group.reps[0].start) } ?? 0
                        Text(verbatim: String(index + 1)).font(Typo.caption).foregroundStyle(open == index ? Palette.Sport.swim : Palette.muted)
                            .position(x: CGFloat((first + span / 2) / total) * geo.size.width, y: 8)
                    }
                }
            }
            .frame(height: 16)
        }
        .accessibilityHidden(true)
    }
}
