import SwiftUI

/// The pace advice of the live cardio: only after 15 s in a row on one side of
/// the zone. A pause, another zone or interval, or a lost heart rate starts it again.
struct PaceAdvice: Equatable {
    enum Side: Equatable { case under, within, over }
    static let patience: TimeInterval = 15

    private(set) var shown: Side = .within
    private var side: Side = .within
    private var since: Date?

    /// Returns whether the advice changed.
    @discardableResult
    mutating func beat(_ bpm: Double?, from low: Double, to next: Double, at now: Date) -> Bool {
        guard let bpm else { return reset() }
        let place: Side = bpm < low ? .under : bpm >= next ? .over : .within
        if place != side || since == nil { side = place; since = now }
        // Back in the zone is good news at once.
        guard place == .within || now.timeIntervalSince(since ?? now) >= Self.patience, shown != place else { return false }
        shown = place
        return true
    }

    @discardableResult
    mutating func reset() -> Bool {
        let changed = shown != .within
        self = PaceAdvice()
        return changed
    }
}

/// The intervals of a cardio with a set time: easy, steady, cool down. A short
/// one and one without a limit are steady the whole time.
struct CardioIntervals: Equatable {
    enum Kind: Equatable { case easy, steady, cool }
    static let edge = 120
    let total: Int
    /// The time before minutes were added: a short cardio does not get intervals halfway.
    var planned: Int? = nil

    var list: [(kind: Kind, seconds: Int)] {
        (planned ?? total) >= 4 * Self.edge ? [(.easy, Self.edge), (.steady, total - 2 * Self.edge), (.cool, Self.edge)] : [(.steady, total)]
    }

    static func == (a: Self, b: Self) -> Bool { a.total == b.total && a.planned == b.planned }

    /// Which interval runs with `left` seconds to the end, and how much of it is left.
    func at(left: Int) -> (index: Int, left: Int) {
        var after = total
        for (i, part) in list.enumerated() {
            after -= part.seconds
            if left > after || i == list.count - 1 { return (i, max(0, left - after)) }
        }
        return (0, left)
    }
}

/// Cardio in the live workout (approved screen training-guided): the heart rate
/// as big as it goes, the whole screen in the colour of the advice.
struct GuidedCardio: View {
    let machine: String
    let intervals: CardioIntervals
    /// Seconds left of a set time, else the time so far.
    let seconds: Int
    let countsDown: Bool
    /// Zone lower bounds, zone 1 first, and the zone to hold in the steady interval.
    let zoneLows: [Double]
    let target: Int?
    let now: Date
    /// What follows the cardio.
    let after: String
    var machines: [String] = GymCardio.all
    let onMachine: (String) -> Void
    let onTarget: (Int?) -> Void
    let onAddMinute: () -> Void
    /// The rest of the interval left out; nil in the last one.
    let onSkipInterval: (Int) -> Void
    let onEnd: () -> Void
    var live: LiveWorkout = .shared
    /// Screen renders in the tests: a heart rate without a recording, its advice at once.
    var shownRate: Double?
    var shownAdvice: PaceAdvice.Side?
    var hidesRate = false
    @State private var advice = PaceAdvice()
    @Environment(\.accessibilityReduceMotion) private var calm

    private var bpm: Double? { hidesRate ? nil : shownRate ?? live.heartRate }
    private var paused: Bool { live.pausedAt != nil }
    private var place: (index: Int, left: Int) { countsDown ? intervals.at(left: seconds) : (0, seconds) }
    private var kind: CardioIntervals.Kind { countsDown ? intervals.list[place.index].kind : .steady }
    private var last: Bool { !countsDown || place.index == intervals.list.count - 1 }
    /// The zone to hold now: the easy intervals are in zone 1.
    private var zone: Int? { kind == .steady ? target : 1 }
    private var range: (low: Double, next: Double)? {
        guard let zone, zoneLows.indices.contains(zone - 1), zoneLows.count > 1 else { return nil }
        let next = zoneLows[safe: zone] ?? 251
        // Zone 1 begins at nothing: its rail starts a little under its end.
        return (zone == 1 ? max(zoneLows[0], next - 25) : zoneLows[zone - 1], next)
    }
    private var side: PaceAdvice.Side { shownAdvice ?? advice.shown }
    /// The words in the colour of the screen.
    private var ink: Color {
        guard bpm != nil, range != nil else { return TrainingLook.ink }
        switch side {
        case .over: return Color(light: 0x351E0C, dark: 0xFFF1DC)
        case .under: return Color(light: 0x0C2B43, dark: 0xE6F5FF)
        case .within: return TrainingLook.ink
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            GuidedSteps(count: countsDown ? intervals.list.count : 1, place: place.index).padding(.top, 8)
            Menu {
                ForEach(machines, id: \.self) { id in
                    Button { onMachine(id) } label: {
                        if id == machine { Label(GymCardio.name(id), systemImage: "checkmark") } else { Text(verbatim: GymCardio.name(id)) }
                    }
                }
            } label: { menuLabel(GymCardio.name(machine)) }
            .padding(.top, 6)
            Spacer(minLength: 4)
            if let bpm { reading(bpm) } else { effort }
            Spacer(minLength: 4)
            panel
            following
            buttons
        }
        .frame(maxHeight: .infinity)
        .background {
            // Up behind the header too (it lies over this view): one colour from edge to edge.
            GeometryReader { geo in
                let top = max(0, geo.frame(in: .global).minY)
                CardioLandscape(side: bpm == nil || range == nil ? .within : side)
                    .frame(width: geo.size.width + 40, height: geo.size.height + top)
                    .offset(x: -20, y: -top)
                    .animation(calm ? nil : .easeInOut(duration: 1.8), value: side)
            }
            .ignoresSafeArea(edges: .bottom)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .onChange(of: now) { _, now in follow(now) }
        .onChange(of: "\(place.index)|\(target ?? 0)|\(paused)") { _, _ in advice.reset() }
    }

    private func follow(_ now: Date) {
        guard !paused, let range else { return }
        let low = zone == 1 ? 0 : range.low
        // A held value (the watch went quiet) gives no advice.
        guard advice.beat(live.heartQuiet ? nil : bpm, from: low, to: range.next, at: now) else { return }
        GymSignals.play(.start)
        AccessibilityNotification.Announcement(words).post()
    }

    /// "Slow down", "Pick up the pace", "In zone".
    private var words: String {
        if kind == .easy { return L10n.pick("Začni zlehka", "Ease in") }
        if kind == .cool { return L10n.pick("Zvolni", "Ease off") }
        guard range != nil else { return L10n.pick("Drž tempo", "Steady pace") }
        switch side {
        case .over: return L10n.pick("Zpomal", "Slow down")
        case .under: return L10n.pick("Přidej", "Pick up the pace")
        case .within: return L10n.pick("V zóně", "In zone")
        }
    }

    private func reading(_ bpm: Double) -> some View {
        VStack(spacing: 4) {
            Text(verbatim: words).scaledFont(40, weight: .bold).tracking(-2).lineLimit(1).minimumScaleFactor(0.6)
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(verbatim: Fmt.int(bpm)).scaledFont(151, weight: .bold).tracking(-8).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.5).contentTransition(.numericText())
                    .opacity(live.heartQuiet && shownRate == nil ? 0.4 : 1)
                Text(verbatim: "bpm").scaledFont(19, weight: .semibold)
            }
            .accessibilityElement(children: .combine)
            if let range {
                CardioRail(low: range.low, next: range.next, bpm: bpm, first: zone == 1, side: side).frame(maxWidth: 321).frame(height: 68)
            }
            if kind == .steady, zoneLows.count > 1 { zoneMenu } else if range != nil {
                Text(verbatim: L10n.pick("Cíl zóna 1", "Zone 1 target")).font(.title3.weight(.semibold)).frame(minHeight: 44)
            }
        }
        .foregroundStyle(ink)
    }

    private var zoneMenu: some View {
        Menu {
            ForEach(1...min(5, max(1, zoneLows.count)), id: \.self) { id in
                let next = zoneLows[safe: id].map { "–" + Fmt.int($0 - 1) } ?? "+"
                Button { onTarget(id) } label: {
                    let title = L10n.f("Zóna %@", String(id)) + ", " + Fmt.int(zoneLows[id - 1]) + next + " bpm"
                    if id == target { Label(title, systemImage: "checkmark") } else { Text(verbatim: title) }
                }
            }
            Button { onTarget(nil) } label: {
                if target == nil { Label("Bez cíle", systemImage: "checkmark") } else { Text("Bez cíle") }
            }
        } label: {
            menuLabel(target.map { String(format: L10n.pick("Cíl zóna %@", "Zone %@ target"), String($0)) } ?? L10n.tr("Bez cíle"))
        }
    }

    /// No heart rate: how it should feel.
    private var effort: some View {
        let level = zone ?? 2
        let title = level <= 1 ? L10n.pick("Lehké úsilí", "Easy effort") : level == 2 ? L10n.pick("Střední úsilí", "Moderate effort") : L10n.pick("Svižné úsilí", "Brisk effort")
        let line = level <= 1 ? L10n.pick("Dýchej volně. Povídat si jde bez námahy.", "Breathe easily. You can chat without effort.")
            : level == 2 ? L10n.pick("Drž tempo, při kterém řekneš celou větu.", "Keep a pace where you can speak in full sentences.")
            : L10n.pick("Řekneš jen pár slov najednou.", "You can say a few words at a time.")
        return VStack(spacing: 14) {
            Text(verbatim: L10n.pick("Bez tepu", "No heart rate")).font(.headline.weight(.medium))
            Text(verbatim: title).scaledFont(40, weight: .bold).tracking(-2).lineLimit(1).minimumScaleFactor(0.6)
            Text(verbatim: line).scaledFont(24).tracking(-0.6).multilineTextAlignment(.center).frame(maxWidth: 310)
            if kind == .steady {
                Menu {
                    Button(L10n.pick("Lehké", "Easy")) { onTarget(1) }
                    Button(L10n.pick("Střední", "Moderate")) { onTarget(2) }
                    Button(L10n.pick("Svižné", "Brisk")) { onTarget(3) }
                } label: { menuLabel(L10n.pick("Změnit úsilí", "Change effort")) }
            }
        }
        .foregroundStyle(ink)
    }

    private var panel: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: name(kind) + ", " + (paused ? L10n.pick("pozastaveno", "paused") : countsDown ? L10n.pick("zbývá", "time left") : L10n.pick("čas", "time so far")))
                .font(.headline)
            HStack {
                Text(verbatim: StretchTimerView.clock(place.left)).scaledFont(83, weight: .bold).tracking(-4.8).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.5)
                Spacer(minLength: 8)
                if countsDown, kind == .steady { quiet("+1 min", minHeight: 44, action: onAddMinute) }
            }
        }
        .foregroundStyle(ink)
        .padding(.horizontal, 22).padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: 150, alignment: .leading)
        .background {
            let shape = RoundedRectangle(cornerRadius: 34, style: .continuous)
            shape.fill(.ultraThinMaterial)
            shape.fill(Color(light: 0xF8FFFC, dark: 0x102E2D, alpha: 0.6, darkAlpha: 0.7))
        }
    }

    /// "Steady, 6:00", or what comes after the cardio.
    private var nextText: String {
        guard !last else { return after }
        let next = intervals.list[place.index + 1]
        return name(next.kind) + ", " + StretchTimerView.clock(next.seconds)
    }

    private var following: some View {
        HStack(spacing: 6) {
            Button(action: onEnd) {
                Text(verbatim: L10n.pick("Ukončit kardio", "End cardio")).font(.subheadline.weight(.semibold)).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Spacer(minLength: 6)
            (Text(verbatim: L10n.pick("Další", "Next") + "  ") + Text(verbatim: nextText).fontWeight(.bold))
                .font(.callout).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.trailing)
        }
        .foregroundStyle(ink)
        .frame(minHeight: 63)
    }

    private var buttons: some View {
        HStack(spacing: 8) {
            if live.canPause || paused {
                quiet(paused ? L10n.tr("Pokračovat") : L10n.pick("Pauza", "Pause"), wide: true) { if paused { live.resumeFromPause() } else { live.pause() } }
            }
            quiet(last ? L10n.tr("Hotovo") : L10n.pick("Přeskočit interval", "Skip interval"), wide: !live.canPause && !paused) {
                if last { onEnd() } else { onSkipInterval(place.left) }
            }
        }
        .padding(.bottom, 8)
    }

    private func name(_ kind: CardioIntervals.Kind) -> String {
        switch kind {
        case .easy: return L10n.pick("Volné tempo", "Easy pace")
        case .steady: return L10n.pick("Stálé tempo", "Steady pace")
        case .cool: return L10n.pick("Zklidnění", "Cool down")
        }
    }

    private func menuLabel(_ title: String) -> some View {
        HStack(spacing: 7) {
            Text(verbatim: title).font(.title3.weight(.semibold))
            Image(systemName: "chevron.down").font(.caption.weight(.semibold))
        }
        .foregroundStyle(ink).frame(minHeight: 44).contentShape(Rectangle())
    }

    private func quiet(_ title: String, wide: Bool = false, minHeight: CGFloat = 54, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(.headline).foregroundStyle(ink).lineLimit(1).minimumScaleFactor(0.7)
                .padding(.horizontal, 16).frame(maxWidth: wide ? .infinity : nil, minHeight: minHeight)
                .chromeGlass(in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// The zone in the middle third, the heart rate as a pin over it.
private struct CardioRail: View {
    let low: Double
    let next: Double
    let bpm: Double
    /// Zone 1 has no lower bound to show.
    let first: Bool
    let side: PaceAdvice.Side

    /// The zone in the colour of the screen: green, amber too fast, blue too slow.
    private var zone: Color {
        switch side {
        case .over: return Color(light: 0x643506, dark: 0xFFC876)
        case .under: return Color(light: 0x124B73, dark: 0x9AD6FF)
        case .within: return TrainingLook.green
        }
    }

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, span = max(1, next - low)
            let at = min(0.99, max(0.01, 0.33 + (bpm - low) / span * 0.34))
            ZStack(alignment: .topLeading) {
                Capsule().fill(TrainingLook.ink.opacity(0.17)).frame(height: 5).offset(y: 21)
                Capsule().fill(zone).frame(width: w * 0.34, height: 12).offset(x: w * 0.33, y: 17.5)
                Circle().fill(TrainingLook.ink).overlay { Circle().strokeBorder(.white, lineWidth: 4) }
                    .frame(width: 25, height: 25).shadow(color: .black.opacity(0.3), radius: 3, y: 1)
                    .offset(x: w * at - 12.5, y: 11).animation(.easeInOut(duration: 1), value: bpm)
                if !first { Text(verbatim: Fmt.int(low)).font(.callout.weight(.semibold)).position(x: w * 0.33, y: 56) }
                Text(verbatim: Fmt.int(next - 1)).font(.callout.weight(.semibold)).position(x: w * 0.67, y: 56)
            }
        }
        .foregroundStyle(TrainingLook.ink)
        .accessibilityHidden(true)
    }
}

/// Mint in the zone, amber too fast, blue too slow.
private struct CardioLandscape: View {
    let side: PaceAdvice.Side

    var body: some View {
        ZStack {
            TrainingBackground()
            LinearGradient(colors: [Color(light: 0xFFF9ED, dark: 0x2A1B08), Color(light: 0xFFC876, dark: 0x7A4A10), Color(light: 0xFFF5DF, dark: 0x2A1B08)],
                           startPoint: .topLeading, endPoint: .bottomTrailing).opacity(side == .over ? 1 : 0)
            LinearGradient(colors: [Color(light: 0xFBFFFF, dark: 0x0A1A28), Color(light: 0xBDE7FF, dark: 0x154B70), Color(light: 0xEDF9FF, dark: 0x0A1A28)],
                           startPoint: .topLeading, endPoint: .bottomTrailing).opacity(side == .under ? 1 : 0)
            GeometryReader { geo in
                ZStack(alignment: .top) {
                    GuidedHills(color: Color(light: 0x49DBB3, dark: 0x008469)).opacity(side == .within ? 1 : 0)
                    GuidedHills(color: Color(light: 0xF39D37, dark: 0xB06A1C)).opacity(side == .over ? 1 : 0)
                    GuidedHills(color: Color(light: 0x7BC9FC, dark: 0x2A7FB5)).opacity(side == .under ? 1 : 0)
                }
                .frame(height: 350 * geo.size.width / 401)
                .padding(.top, geo.size.height * 0.28)
            }
        }
        .clipped()
        .accessibilityHidden(true)
    }
}

/// The header over the running cardio; its menu opens Edit cardio.
struct CardioHead: View {
    let at: Int
    let of: Int
    let onEdit: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr("Kardio")).scaledFont(32, weight: .bold).tracking(-1.7).foregroundStyle(TrainingLook.ink)
                .lineLimit(1).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
            Menu {
                Button(action: onEdit) { Label("Upravit kardio", systemImage: "pencil") }
            } label: {
                HStack(spacing: 6) {
                    Text(verbatim: of > 1 ? String(format: L10n.pick("Interval %@ z %@", "Interval %@ of %@"), String(at + 1), String(of)) : L10n.tr("Upravit kardio"))
                        .font(.subheadline.weight(.medium))
                    Image(systemName: "chevron.down").font(.caption2.weight(.semibold))
                }
                .foregroundStyle(TrainingLook.ink).frame(minHeight: 32).contentShape(Rectangle())
            }
        }
    }
}
