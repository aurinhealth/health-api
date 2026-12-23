import SwiftUI

// The pieces of the live gym screen (Režim tréninku) in the redesign's look
// (concept 08, rezim-1-serie and rezim-5-zivy, approved 2026-11-16): the
// stats panel, the exercise segments under the header, the rest's cell under the
// set rows, the pinned button and the folded cards of the rest of the workout.

/// Time, heart rate, calories and volume over the sets, with the heart rate
/// zone as a bar, its number and its range ("Zone 3 123 to 139 bpm") and what
/// measures the heart. Without a heart rate source its cell and the bar are
/// not there at all (D-ZIVY-7, as before the redesign).
struct LiveStatsPanel: View {
    let live: LiveWorkout
    /// kg × reps of the done sets.
    var volume: Double = 0
    /// Reps of the done work sets: shown instead of the volume while it is 0 (bodyweight, 617 C15).
    var reps = 0
    /// The heart rate zones' lower bounds, zone 1 first (empty: no bar).
    var zoneLows: [Double] = []

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 0) {
                    // "Total", not "Time": the header's time is the exercise's (D-ZIVY-2).
                    cell(L10n.tr("Celkem"), Self.clock(live, at: context.date), nil)
                    if let bpm = live.heartRate {
                        divider
                        cell(L10n.pick("Tep", "Heart rate"), Fmt.int(bpm), "bpm", dim: live.heartQuiet)
                    }
                    divider
                    cell(L10n.tr("Kalorie"), live.kcal.map { Fmt.int($0) } ?? "–", "kcal")
                    divider
                    if volume == 0, reps > 0 {
                        cell(L10n.tr("Opakování"), String(reps), nil)
                    } else {
                        cell(L10n.tr("Objem"), Fmt.int(Units.weight(volume)), Units.imperial ? "lb" : "kg")
                    }
                }
                // The dividers would otherwise take all the height the list
                // under the panel leaves free (608: a tall empty tile).
                .fixedSize(horizontal: false, vertical: true)
                if let bpm = live.heartRate, !zoneLows.isEmpty {
                    let zone = zoneLows.lastIndex { bpm >= $0 } ?? 0
                    HStack(spacing: 3) {
                        ForEach(zoneLows.indices, id: \.self) { i in
                            Capsule().fill(Palette.Zone.color(i).opacity(i == zone ? 1 : 0.25))
                        }
                    }
                    .frame(height: 4)
                    .padding(.horizontal, 12).padding(.top, 2)
                    HStack(spacing: 6) {
                        Circle().fill(Palette.Zone.color(zone)).frame(width: 6, height: 6)
                        Text(verbatim: L10n.f("Zóna %@", String(zone + 1))).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                        Text(verbatim: Self.range(zone, lows: zoneLows)).font(Typo.caption).foregroundStyle(Palette.muted)
                        Spacer(minLength: 6)
                        if let source = live.heartSource {
                            Text(verbatim: source).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                        }
                    }
                    .lineLimit(1)
                    .padding(.horizontal, 12).padding(.top, 7).padding(.bottom, 10)
                }
            }
            .cardSurface(cornerRadius: 18)
        }
        .accessibilityElement(children: .combine)
    }

    /// "123 to 139 bpm", zone 1 "up to 122 bpm" (no lower bound, as in the
    /// zone settings), the last zone "from 170 bpm".
    static func range(_ zone: Int, lows: [Double]) -> String {
        let low = Fmt.int(lows[zone])
        guard let next = lows[safe: zone + 1] else { return L10n.f("od %@ bpm", low) }
        if lows[zone] <= 0 { return L10n.f("do %@ bpm", Fmt.int(next - 1)) }
        return L10n.f("%@ až %@ bpm", low, Fmt.int(next - 1))
    }

    static func clock(_ live: LiveWorkout, at now: Date) -> String {
        guard live.clockStart != nil else { return "0:00" }
        return TrainingModeView.clock(Int(live.elapsed(at: now)))
    }

    private var divider: some View { Rectangle().fill(Palette.hairline).frame(width: 1).padding(.vertical, 10) }

    /// `dim`: the last heart beat, not a live one (LiveWorkout.heartQuiet).
    private func cell(_ title: String, _ value: String, _ unit: String?, dim: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.7)
            HStack(alignment: .lastTextBaseline, spacing: 2) {
                Text(value).font(Typo.number(25)).monospacedDigit().foregroundStyle(dim ? Palette.muted : Palette.ink).lineLimit(1).minimumScaleFactor(0.6)
                if let unit { Text(unit).font(Typo.tiny).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.7) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10).padding(.vertical, 9)
    }
}

/// One dash per exercise under the header: done green, the one under way
/// amber as far as its sets go, the rest grey (concept: "segments green done,
/// amber current").
struct ExerciseSegments: View {
    let exercises: [GymExercise]
    let current: Int?

    var body: some View {
        HStack(spacing: 3) {
            ForEach(exercises.indices, id: \.self) { i in
                let e = exercises[i]
                let done = e.workCount > 0 && e.doneCount >= e.workCount
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(done ? Palette.green : Palette.track)
                        if !done, i == current {
                            let share = e.workCount > 0 ? Double(e.doneCount) / Double(e.workCount) : 0
                            Capsule().fill(Palette.amber).frame(width: max(8, geo.size.width * share))
                        }
                    }
                }
            }
        }
        .frame(height: 4)
        .accessibilityElement()
        .accessibilityLabel(current.map { L10n.f("Cvik %@ z %@", String($0 + 1), String(exercises.count)) } ?? L10n.plural("%lld cviků", exercises.count))
    }
}

/// The tempo cue the plan writes into the set note of an endurance athlete's
/// loaded leg exercises (strength-generator.js tempoCue), in the app's
/// language: nobody opens the note, so the live workout shows it before the
/// warm-up and at the end of each rest (Petr 2026-12-10).
enum GymCue {
    static func tempo(_ note: String?) -> String? {
        guard let note = note?.lowercased() else { return nil }
        if note.contains("nahoru výbušně") || note.contains("explode up") { return L10n.tr("Dolů 2–3 s, nahoru výbušně") }
        if note.contains("dolů 2 s, nahoru 1 s") || note.contains("lower in 2 s, up in 1 s") { return L10n.tr("Dolů 2 s, nahoru 1 s") }
        return nil
    }
}

/// What the rest's cell says (set screen v13): the next set's target the
/// biggest, or the next exercise with what to load, and a line to compare.
struct LiveRestInfo: Equatable {
    /// "Next set" or "Next exercise".
    var label: String
    /// "25 kg × 8" or "Hip thrust 60 kg".
    var title: String
    /// "−2,5": how the weight moved against the set before.
    var delta: String? = nil
    /// "Keep 27,5 kg": goes on with the weight of the set before.
    var keep: String? = nil
    var lines: [String] = []
    /// "Lower in 2–3 s, explode up" (GymCue), shown for the rest's last
    /// seconds; cueSeconds nil: for the whole rest (before an exercise).
    var cue: String? = nil
    var cueSeconds: Int? = 10

    /// "−2,5" or "+5" between two weights as shown; nil when they are the same or no numbers.
    static func delta(from: String?, to: String?) -> String? {
        guard let a = from.flatMap(LiftWeight.number), let b = to.flatMap(LiftWeight.number), a != b else { return nil }
        return (b < a ? "−" : "+") + PlateLoad.text(abs(b - a))
    }
}

/// The rest running now, as a cell under the set just done (or over the next
/// exercise): the time left in green, what comes next, and a line that fills
/// along the top as the rest goes. The only clock of the rest on the screen.
struct LiveRestCell: View {
    let info: LiveRestInfo
    let end: Date
    let total: Int
    var onKeep: () -> Void = {}

    var body: some View {
        // Ticks on the rest's own seconds.
        TimelineView(.periodic(from: end.addingTimeInterval(-TimeInterval(total)), by: 1)) { context in
            let left = max(0, Int(end.timeIntervalSince(context.date).rounded(.up)))
            let share = total > 0 ? 1 - Double(left) / Double(total) : 1
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 14) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: L10n.tr("Odpočinek")).font(Typo.tiny).foregroundStyle(Palette.muted)
                        Text(verbatim: TrainingModeView.clock(left)).font(Typo.tabular(.title)).foregroundStyle(Palette.green)
                            .contentTransition(.numericText(countsDown: true))
                            .animation(.snappy(duration: 0.25), value: left)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(L10n.f("Pauza, zbývá %@", TrainingModeView.clock(left)))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: info.label).font(Typo.tiny).foregroundStyle(Palette.muted)
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(verbatim: info.title).font(.title3.weight(.semibold)).monospacedDigit().foregroundStyle(Palette.ink)
                                .lineLimit(2).minimumScaleFactor(0.7)
                            if let delta = info.delta {
                                Text(verbatim: delta).font(Typo.small.weight(.semibold)).monospacedDigit().foregroundStyle(Palette.amber)
                            }
                        }
                    }
                    .accessibilityElement(children: .combine)
                    Spacer(minLength: 0)
                    if let keep = info.keep {
                        Button(action: onKeep) {
                            Text(verbatim: keep).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(1)
                                .padding(.horizontal, 10).frame(height: 30)
                                .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                                .tapTarget(width: 44, height: 30)
                        }
                        .buttonStyle(.plain)
                        .tapTarget(width: 60, height: 30)
                    }
                }
                let cue: String? = (info.cueSeconds.map { left <= $0 } ?? true) ? info.cue : nil
                if cue != nil || !info.lines.isEmpty {
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    VStack(alignment: .leading, spacing: 2) {
                        if let cue {
                            Text(verbatim: cue).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        ForEach(info.lines, id: \.self) { line in
                            Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Palette.cardEdge, lineWidth: 1.5) }
            .overlay(alignment: .top) {
                GeometryReader { geo in
                    Capsule().fill(Palette.green).frame(width: geo.size.width * share, height: 2.5)
                        .animation(.linear(duration: 1), value: share)
                }
                .frame(height: 2.5).padding(.horizontal, 14)
                .accessibilityHidden(true)
            }
        }
    }
}

/// The pinned row while a rest runs: Skip rest, with −15 s and +15 s on the
/// sides to shorten or lengthen only this rest. The time is in the rest's cell.
struct LiveRestButton: View {
    let end: Date
    let shift: (Int) -> Void
    let skip: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            side("−15 s", label: "Zkrátit pauzu o 15 sekund") { shift(-15) }
            Button(action: skip) {
                Text(verbatim: L10n.tr("Přeskočit pauzu")).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .lineLimit(1).minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity).frame(height: 56)
                    .background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityValue(TrainingModeView.clock(max(0, Int(end.timeIntervalSinceNow))))
            .accessibilityHint(L10n.tr("Ukončí pauzu"))
            side("+15 s", label: "Prodloužit pauzu o 15 sekund") { shift(15) }
        }
    }

    private func side(_ text: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: text).font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                .frame(width: 56, height: 56)
                .chromeGlass(in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// An exercise's sets (set screen v13): Technique, Check form and History as
/// glass capsules on top, the table on its card, and under it Each side as a
/// switch, the planned rest as a button and Add set.
struct LiveSetCard<Table: View>: View {
    /// The name with a fold arrow on top, for an exercise opened in place.
    var title: String? = nil
    var onFold: (() -> Void)? = nil
    let onHistory: () -> Void
    let onTechnique: () -> Void
    /// Check form (My form's camera); nil where My form is off or can't judge the exercise.
    var onFilm: (() -> Void)? = nil
    /// Each side on or off; nil: no such switch (a set by sides can't change).
    var sidesOn: Bool? = nil
    var onSides: () -> Void = {}
    /// "Rest 1:30": the rest planned after the set at hand; nil while a rest runs.
    var restTitle: String? = nil
    var onRest: () -> Void = {}
    let onAddSet: () -> Void
    var disabled = false
    /// "Cable 1:1 ⌄" on a cable exercise (GymCable).
    var cable: LiveCableChip? = nil
    @ViewBuilder var table: Table

    var body: some View {
        VStack(spacing: 8) {
            if let title {
                Button { onFold?() } label: {
                    HStack {
                        Text(title).font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(2)
                        Spacer(minLength: 8)
                        if onFold != nil {
                            Image(systemName: "chevron.up").font(.footnote.weight(.semibold)).foregroundStyle(Palette.faint)
                        }
                    }
                    .padding(.horizontal, 12).frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(onFold == nil)
                .accessibilityHint(onFold == nil ? "" : L10n.tr("Sbalí cvik"))
            }
            if let cable {
                HStack { cable; Spacer(minLength: 0) }.padding(.horizontal, 8)
            }
            // Technique | Check form | History (Petr 2026-12-07).
            HStack(spacing: 8) {
                capsule(L10n.tr("Technika"), onTechnique)
                if let onFilm { capsule(L10n.tr("Kontrola"), onFilm) }
                capsule(L10n.tr("Historie"), onHistory)
            }
            table
                .padding(.vertical, 6).padding(.horizontal, 2)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            HStack(spacing: 8) {
                if let sidesOn {
                    Toggle(isOn: Binding(get: { sidesOn }, set: { _ in onSides() })) {
                        Text(verbatim: L10n.tr("Každá strana")).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(1)
                    }
                    .tint(Palette.green)
                    .fixedSize()
                    .padding(.horizontal, 12).frame(height: 44)
                    .chromeGlass(in: Capsule(), interactive: false)
                }
                if let restTitle {
                    capsule(restTitle, onRest).accessibilityHint(L10n.tr("Délka pauzy"))
                } else {
                    Spacer(minLength: 0)
                }
                capsule(L10n.tr("+ Série"), onAddSet).accessibilityLabel(L10n.tr("Přidat sérii"))
                    .frame(maxWidth: restTitle == nil ? 130 : .infinity)
            }
            .disabled(disabled)
        }
    }

    private func capsule(_ text: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: text).font(Typo.caption.weight(.medium)).monospacedDigit().foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.8)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: 44)
                .chromeGlass(in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// The slim row over or under the open exercise: "3 done 25:02" in green,
/// "6 upcoming Next Walking lunge" neutral. A tap unfolds what it holds.
struct LiveListRow: View {
    let title: String
    let detail: String
    var done = false
    let open: Bool
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 8) {
                Text(verbatim: title).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Text(verbatim: detail).font(Typo.caption).monospacedDigit().foregroundStyle(Palette.muted).lineLimit(1)
                Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 12).frame(minHeight: 44)
            .background(done ? Palette.greenSoft : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(L10n.tr(open ? "Sbalí seznam" : "Rozbalí seznam"))
    }
}

/// An exercise or a part that is done, folded to one green row: "Back squat,
/// 4 sets in 10:12" with the volume, or "Warm-up, 5 moves in 5:10". A tap
/// opens it in place.
struct LiveDoneRow: View {
    let title: String
    let detail: String
    /// The big number on the right: the volume or the part's time.
    let value: String
    var unit: String? = nil
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(2)
                    Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Spacer(minLength: 8)
                HStack(alignment: .lastTextBaseline, spacing: 2) {
                    Text(verbatim: value).font(Typo.number(22)).monospacedDigit().foregroundStyle(Palette.ink)
                    if let unit { Text(verbatim: unit).font(Typo.tiny).foregroundStyle(Palette.muted) }
                }
                Image(systemName: "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(Palette.greenSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.green.opacity(0.35), lineWidth: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityHint(L10n.tr("Otevře cvik"))
    }
}

/// An exercise still to come (or the one under way while another is open),
/// folded: its name and "3 × 10, 180 kg", Swap and Technique, the arrow. No
/// photo (Petr). A tap opens it in place.
struct LiveFoldedCard: View {
    let title: String
    let detail: String
    /// "Now" in amber on the exercise under way while another one is open.
    var now = false
    var onSwap: (() -> Void)? = nil
    var onTechnique: (() -> Void)? = nil
    let open: () -> Void
    /// Under SwipeToDelete: the lift that ends a swipe opens nothing.
    @Environment(\.swipeTapGate) private var gate

    var body: some View {
        HStack(spacing: 4) {
            Button { tapped(open) } label: {
                HStack(spacing: 8) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(title).font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(2)
                        Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    if now {
                        Text("Teď").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.amber)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(L10n.tr("Otevře cvik"))
            if let onSwap { round("arrow.up.arrow.down", label: "Nahradit cvik", action: onSwap) }
            if let onTechnique { round("info", label: "Technika", action: onTechnique) }
            Button { tapped(open) } label: {
                Image(systemName: "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(Palette.faint)
                    .frame(width: 28, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHidden(true)
        }
        .padding(.leading, 14).padding(.trailing, 6).padding(.vertical, 4)
        .cardSurface(cornerRadius: 16)
    }

    private func tapped(_ action: () -> Void) {
        if gate?.lets ?? true { action() }
    }

    private func round(_ systemImage: String, label: String, action: @escaping () -> Void) -> some View {
        Button { tapped(action) } label: {
            Image(systemName: systemImage).font(.footnote.weight(.semibold)).foregroundStyle(Palette.secondary)
                .frame(width: 32, height: 32).background(Palette.track, in: Circle())
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// Two exercises of a superset clasped together: a thin violet edge around
/// each and the violet "Superset A" tag on the seam (concept option C).
struct LiveSupersetClasp<First: View, Second: View>: View {
    let letter: String
    @ViewBuilder var first: First
    @ViewBuilder var second: Second

    var body: some View {
        VStack(spacing: 12) {
            first.overlay { edge }
            second.overlay { edge }
                .overlay(alignment: .top) {
                    Text(verbatim: L10n.f("Supersérie %@", letter)).font(Typo.tiny.weight(.semibold)).foregroundStyle(Palette.indigo)
                        .padding(.horizontal, 8).frame(height: 18)
                        .background(Palette.background, in: Capsule())
                        .overlay { Capsule().stroke(Palette.indigo.opacity(0.55), lineWidth: 1) }
                        .offset(y: -15)
                        .accessibilityHidden(true)
                }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(L10n.f("Supersérie %@", letter))
    }

    private var edge: some View {
        RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Palette.indigo.opacity(0.5), lineWidth: 1.2)
            .allowsHitTesting(false)
    }
}

/// The exercise's (or part's) own time under the header's title.
struct HeadClock: View {
    let live: LiveWorkout
    let key: String
    /// An exercise's own time says so: the workout's total is in the panel
    /// under it, and two bare clocks read as the same one twice (617 C14).
    var exercise = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let time = TrainingModeView.clock(live.seconds(of: key, at: context.date))
            // Paused (concept 08): the time stands, in amber.
            Text(verbatim: live.pausedAt != nil ? L10n.f("Pozastaveno na %@", time) : exercise ? L10n.f("Tento cvik: %@", time) : time)
                .font(Typo.small.weight(.medium)).monospacedDigit()
                .foregroundStyle(live.pausedAt == nil ? Palette.secondary : Palette.amber)
        }
        .accessibilityLabel(Text("Čas"))
        .accessibilityValue(live.pausedAt == nil ? TrainingModeView.clock(live.seconds(of: key))
                            : L10n.f("Pozastaveno na %@", TrainingModeView.clock(live.seconds(of: key))))
    }
}

/// Start workout (concept 08): 3, 2, 1 over the first part or exercise, then
/// it starts; a tap anywhere starts it now, Cancel goes back.
struct StartCountdown: View {
    /// "Warm-up", or the workout when it starts with an exercise.
    let title: String
    /// The first move or exercise.
    let first: String?
    let live: LiveWorkout
    let onStart: () -> Void
    let onCancel: () -> Void
    /// "Connect a sensor" without a heart rate (concept 08): the sensor sheet.
    var onConnect: (() -> Void)? = nil
    /// The sensor sheet is open: the count waits and starts again from 3.
    var paused = false
    @State private var left = 3

    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial).ignoresSafeArea()
            VStack(spacing: 10) {
                Text(verbatim: L10n.f("%@ začne za", title)).font(Typo.bodyStrong).foregroundStyle(Palette.secondary)
                Text(verbatim: "\(left)").font(Typo.heading(120, relativeTo: .largeTitle)).monospacedDigit()
                    .foregroundStyle(Palette.ink).contentTransition(.numericText(countsDown: true))
                if let first {
                    Text(verbatim: first).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.center)
                }
                if let bpm = live.heartRate {
                    HStack(spacing: 6) {
                        Circle().fill(Palette.green).frame(width: 7, height: 7).accessibilityHidden(true)
                        Text(verbatim: live.heartSource.map { L10n.f("%@ bpm z %@", Fmt.int(bpm), $0) } ?? L10n.f("%@ bpm", Fmt.int(bpm)))
                            .font(Typo.small).foregroundStyle(Palette.secondary)
                    }
                    .padding(.top, 6)
                } else if !live.onWatch, let onConnect {
                    // No beat from a sensor, AirPods or the watch: say so, the 3 s stay (Petr 1 Dec, no 5 s).
                    VStack(spacing: 8) {
                        Text("Žádný snímač tepu").font(Typo.small).foregroundStyle(Palette.secondary)
                        SecondaryButton(title: "Připojit snímač", systemImage: "heart", action: onConnect)
                            .frame(maxWidth: 260)
                    }
                    .padding(.top, 6)
                }
                Text("Klepnutím kamkoli začneš hned").font(Typo.caption).foregroundStyle(Palette.muted).padding(.top, 24)
            }
            .padding(.horizontal, PageGrid.margin)
        }
        .overlay(alignment: .topLeading) {
            Button(action: onCancel) {
                Text("Zrušit").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 16).frame(minHeight: 44)
            }
            .buttonStyle(.plain)
            .padding(.leading, 4)
        }
        .contentShape(Rectangle())
        .onTapGesture(perform: onStart)
        .accessibilityAction(named: Text("Začít hned"), onStart)
        .accessibilityAddTraits(.isModal)
        .task(id: paused) {
            guard !paused else { return }
            left = 3
            while left > 0 {
                try? await Task.sleep(for: .seconds(1))
                guard !Task.isCancelled else { return }
                if left == 1 { onStart(); return }
                withMotion(.snappy) { left -= 1 }
            }
        }
    }
}

/// Behind the workout: the gym's paper, and the training mode's own once it is finished.
struct LiveBackground: View {
    let finished: Bool

    var body: some View {
        if finished { TrainingBackground() } else { ScreenBackground(glow: Palette.Glow.gym) }
    }
}

/// Under the live workout's pinned buttons (Set done, the rest with ±15 s,
/// Resume): the list ends above them and fades out behind them, so a card
/// under the buttons never reads as part of them (617 C6). The last card
/// scrolls up clear of them (safeAreaInset keeps its height).
struct LivePinnedBackground: View {
    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            Palette.background.opacity(0.75)
        }
        .padding(.top, -18)
        .mask(LinearGradient(stops: [.init(color: .black.opacity(0), location: 0), .init(color: .black, location: 0.3), .init(color: .black, location: 1)],
                             startPoint: .top, endPoint: .bottom))
        .ignoresSafeArea(edges: .bottom)
        .accessibilityHidden(true)
    }
}
