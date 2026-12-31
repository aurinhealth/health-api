import SwiftUI

// The pieces of the live gym screen (Režim tréninku) in the redesign's look
// (concept 08, rezim-1-serie and rezim-5-zivy, approved 2026-11-16): the
// stats panel, the exercise segments under the header, the rest's cell under the
// set rows, the pinned button and the folded cards of the rest of the workout.

/// Time, heart rate and calories over the sets, with the heart rate zone as a
/// bar, its number and its range ("Zone 3 123 to 139 bpm") and what measures
/// the heart. Without a heart rate source its cell and the bar are not there
/// at all (D-ZIVY-7, as before the redesign).
struct LiveStatsPanel: View {
    let live: LiveWorkout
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
                }
                // The dividers would otherwise take all the height the list
                // under the panel leaves free (608: a tall empty tile).
                .fixedSize(horizontal: false, vertical: true)
                if let bpm = live.heartRate, !zoneLows.isEmpty {
                    let zone = zoneLows.lastIndex { bpm >= $0 } ?? 0
                    HStack(spacing: 4) {
                        ForEach(zoneLows.indices, id: \.self) { i in
                            Capsule().fill(i == zone ? TrainingLook.fill : TrainingLook.track)
                        }
                    }
                    .frame(height: 4).padding(.top, 8)
                    HStack(spacing: 6) {
                        Text(verbatim: L10n.f("Zóna %@", String(zone + 1))).fontWeight(.semibold).foregroundStyle(TrainingLook.green)
                        Text(verbatim: Self.range(zone, lows: zoneLows)).foregroundStyle(TrainingLook.muted)
                        Spacer(minLength: 6)
                        if let source = live.heartSource { Text(verbatim: source).foregroundStyle(TrainingLook.muted) }
                    }
                    .font(.footnote).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                    .padding(.top, 6)
                }
            }
            .padding(.horizontal, 15).padding(.vertical, 11)
            .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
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

    private var divider: some View { Rectangle().fill(TrainingLook.hairline).frame(width: 1) }

    /// `dim`: the last heart beat, not a live one (LiveWorkout.heartQuiet).
    private func cell(_ title: String, _ value: String, _ unit: String?, dim: Bool = false) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.footnote).foregroundStyle(TrainingLook.muted).lineLimit(1).minimumScaleFactor(0.7)
            HStack(alignment: .lastTextBaseline, spacing: 4) {
                Text(value).font(.title3.weight(.bold)).monospacedDigit().foregroundStyle(dim ? TrainingLook.muted : TrainingLook.ink).lineLimit(1).minimumScaleFactor(0.6)
                    .accessibilityLabel(dim ? value + ", " + L10n.pick("poslední údaj", "last reading") : value)
                if let unit { Text(unit).font(.caption2.weight(.medium)).foregroundStyle(TrainingLook.ink).lineLimit(1).minimumScaleFactor(0.7) }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 4)
    }
}

/// The exercise's name over the workout: bold, always whole, at most two
/// lines: 32 pt on one line, else 26, only the longest go down to 20.
struct LiveTitle: View {
    let text: String
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(verbatim: text).scaledFont(32, weight: .bold).tracking(-1.4).lineLimit(1).fixedSize()
            Text(verbatim: text).scaledFont(26, weight: .bold).tracking(-1)
                // The largest text: as many lines as the whole name needs.
                .lineLimit(textSize.isAccessibilitySize ? nil : 2).minimumScaleFactor(20 / 26)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(TrainingLook.ink)
        .accessibilityAddTraits(.isHeader)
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
                        Capsule().fill(done ? TrainingLook.fill : TrainingLook.track)
                        if !done, i == current {
                            let share = e.workCount > 0 ? Double(e.doneCount) / Double(e.workCount) : 0
                            Capsule().fill(TrainingLook.currentRing).frame(width: max(8, geo.size.width * share))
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

/// The weight offered after a set and the reserve it came from.
struct LiveAdvice: Equatable {
    /// The done set it follows.
    let row: Int
    var rir: Int? = nil
    /// "67.5 kg" and "+2.5 kg"; nil: the weight stays.
    var weight: String? = nil
    var delta: String? = nil
    var taken = false

    var reason: String {
        guard let weight else { return L10n.pick("Váhu nech", "Keep this weight") }
        return taken ? L10n.tr("Další série") : String(format: L10n.pick("Zkus %@", "Try %@"), weight)
    }
}

enum LiveRestInfo {
    /// "−2,5" or "+5" between two weights as shown; nil when they are the same or no numbers.
    static func delta(from: String?, to: String?) -> String? {
        guard let a = from.flatMap(LiftWeight.number), let b = to.flatMap(LiftWeight.number), a != b else { return nil }
        return (b < a ? "−" : "+") + PlateLoad.text(abs(b - a))
    }
}

/// The offered weight on one line: "Try 67.5 kg" and its button.
struct LiveAdviceLine: View {
    let advice: LiveAdvice
    var onRIR: ((Int) -> Void)? = nil
    let onTake: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 1) {
                if let rir = advice.rir, let onRIR {
                    Menu {
                        GymRIRChoices(selected: rir, onPick: onRIR)
                    } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: "RIR " + GymRIR.text(rir)).font(.subheadline.weight(.semibold))
                            Image(systemName: "chevron.down").scaledFont(9, weight: .bold, cap: .denseCap)
                        }
                        .foregroundStyle(TrainingLook.ink)
                        .contentShape(Rectangle())
                        .tapTarget(width: 60, height: 22)
                    }
                    .accessibilityLabel(L10n.pick("Opakování v rezervě", "Reps in reserve"))
                    .accessibilityValue(GymRIR.meaning(rir))
                }
                Text(verbatim: advice.reason).font(.caption).monospacedDigit().foregroundStyle(TrainingLook.muted)
            }
            Spacer(minLength: 8)
            if let delta = advice.delta, let weight = advice.weight {
                Button(action: onTake) {
                    Text(verbatim: advice.taken ? weight : delta).font(.subheadline.weight(.semibold)).monospacedDigit()
                        .foregroundStyle(advice.taken ? TrainingLook.onChoice : TrainingLook.onPicked)
                        .padding(.horizontal, 20).frame(minHeight: 44)
                        .background(advice.taken ? TrainingLook.choice : TrainingLook.picked, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(advice.taken ? String(format: L10n.pick("Použito %@", "Applied %@"), weight) : String(format: L10n.pick("Zkus %@", "Try %@"), weight))
                .accessibilityHint(advice.taken ? L10n.tr("Vrátit") : "")
            }
        }
    }
}

/// The five answers to "How many more could you do?" in a menu.
struct GymRIRChoices: View {
    let selected: Int?
    let onPick: (Int) -> Void

    var body: some View {
        Section(L10n.pick("Kolik opakování bys ještě dal?", "How many more could you do?")) {
            ForEach(GymRIR.choices, id: \.self) { choice in
                let text = GymRIR.text(choice) + "  " + GymRIR.meaning(choice)
                Button { onPick(choice) } label: {
                    if choice == selected { Label(text, systemImage: "checkmark") } else { Text(verbatim: text) }
                }
            }
        }
    }
}

/// The rest running now, as a cell under the set just done (or over the next
/// exercise): the time left, the next set's weight and reps to change right
/// here, the offered weight, and a line that fills along the top. The only
/// clock of the rest on the screen.
struct LiveRestCell: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let end: Date
    let total: Int
    /// "Next set 3".
    let label: String
    /// Nil: an exercise without weight.
    var kg: Binding<String>?
    var reps: Binding<String>
    let unit: String
    var repsHint = ""
    /// "Lower in 2–3 s, explode up" (GymCue), for the rest's last seconds.
    var cue: String? = nil
    var advice: LiveAdvice? = nil
    /// The weight sheet of a bar or a machine; nil: the number is typed.
    var onWeight: (() -> Void)? = nil
    var onRIR: (Int) -> Void = { _ in }
    var onTake: () -> Void = {}

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let row = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(alignment: .bottom, spacing: 12))
        VStack(alignment: .leading, spacing: 10) {
            row {
                clock
                if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: label).font(.caption.weight(.semibold)).foregroundStyle(TrainingLook.muted)
                    HStack(spacing: 6) {
                        if let kg {
                            weight(kg)
                            Text(verbatim: "×").font(.footnote).foregroundStyle(TrainingLook.muted).accessibilityHidden(true)
                        }
                        field(reps, unit: L10n.tr("opak."), hint: repsHint, keyboard: .numberPad, label: L10n.tr("Opakování"))
                    }
                }
            }
            if let advice, advice.rir != nil {
                Rectangle().fill(TrainingLook.hairline).frame(height: 1)
                LiveAdviceLine(advice: advice, onRIR: onRIR, onTake: onTake)
            }
        }
        .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(TrainingLook.rest, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(TrainingLook.restEdge, lineWidth: 1).allowsHitTesting(false) }
        .overlay(alignment: .top) { line }
    }

    /// Ticks on the rest's own seconds; the fields stay out of it, so a tick never touches the keyboard.
    private var clock: some View {
        TimelineView(.periodic(from: end.addingTimeInterval(-TimeInterval(total)), by: 1)) { context in
            let left = max(0, Int(end.timeIntervalSince(context.date).rounded(.up)))
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: L10n.tr("Odpočinek")).font(.caption.weight(.semibold)).foregroundStyle(TrainingLook.muted)
                Text(verbatim: TrainingModeView.clock(left)).font(.system(.largeTitle, weight: .bold)).monospacedDigit().foregroundStyle(TrainingLook.title)
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .contentTransition(reduceMotion ? .identity : .numericText(countsDown: true))
                    .animation(reduceMotion ? nil : .snappy(duration: 0.25), value: left)
                if let cue, left <= 10 {
                    Text(verbatim: cue).font(.caption.weight(.semibold)).foregroundStyle(TrainingLook.ink).fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(L10n.f("Pauza, zbývá %@", TrainingModeView.clock(left)) + (left <= 10 ? cue.map { ". " + $0 } ?? "" : ""))
        }
    }

    private var line: some View {
        TimelineView(.periodic(from: end.addingTimeInterval(-TimeInterval(total)), by: 1)) { context in
            let share = total > 0 ? min(1, max(0, 1 - end.timeIntervalSince(context.date) / Double(total))) : 1
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(TrainingLook.track)
                    Capsule().fill(TrainingLook.fill).frame(width: geo.size.width * share).animation(.linear(duration: 1), value: share)
                }
            }
        }
        .frame(height: 3).padding(.horizontal, 14)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func weight(_ kg: Binding<String>) -> some View {
        if let onWeight {
            Button(action: onWeight) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(verbatim: kg.wrappedValue.nilIfBlank ?? "–").font(.title3.weight(.semibold)).monospacedDigit().foregroundStyle(TrainingLook.ink)
                    Text(verbatim: unit).font(.caption.weight(.medium)).foregroundStyle(TrainingLook.ink)
                }
                .lineLimit(1).minimumScaleFactor(0.6)
                .modifier(LiveRestField())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("Váha"))
            .accessibilityValue(kg.wrappedValue + " " + unit)
            .accessibilityHint(L10n.pick("Vybrat váhu", "Choose the weight"))
        } else {
            field(kg.weightTyped, unit: unit, hint: "–", keyboard: .decimalPad, label: L10n.tr("Váha"))
        }
    }

    private func field(_ text: Binding<String>, unit: String, hint: String, keyboard: UIKeyboardType, label: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            TextField("–", text: text, prompt: Text(verbatim: hint).foregroundStyle(TrainingLook.hint))
                .keyboardType(keyboard).multilineTextAlignment(.trailing)
                .font(.title3.weight(.semibold)).monospacedDigit().foregroundStyle(TrainingLook.ink)
                .minimumScaleFactor(0.6)
                .accessibilityLabel(label)
            Text(verbatim: unit).font(.caption.weight(.medium)).foregroundStyle(TrainingLook.ink).fixedSize().accessibilityHidden(true)
        }
        .modifier(LiveRestField())
    }
}

/// A white field in the rest's cell.
private struct LiveRestField: ViewModifier {
    @Environment(\.dynamicTypeSize) private var textSize

    func body(content: Content) -> some View {
        // Wide enough for "102.5 kg" and "8–12 reps"; the largest texts share the whole row.
        let large = textSize.isAccessibilitySize
        content.padding(.horizontal, 8).frame(width: large ? nil : 92).frame(maxWidth: large ? .infinity : nil, minHeight: 44)
            .background(TrainingLook.restField, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .contentShape(Rectangle())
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
                Text(verbatim: L10n.tr("Přeskočit pauzu")).lineLimit(1).minimumScaleFactor(0.8)
            }
            .buttonStyle(TrainingMainButton())
            .accessibilityValue(TrainingModeView.clock(max(0, Int(end.timeIntervalSinceNow))))
            .accessibilityHint(L10n.tr("Ukončí pauzu"))
            side("+15 s", label: "Prodloužit pauzu o 15 sekund") { shift(15) }
        }
    }

    private func side(_ text: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: text).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(TrainingLook.green)
                .lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 6)
                .frame(width: 76, height: 54)
                .chromeGlass(in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// An exercise's sets (approved screen training-set): Settings on the left,
/// Technique, Check form and History on the right, then the table on its card
/// with Each side and + Set at its foot.
struct LiveSetCard<Table: View>: View {
    /// The name on top, for another exercise opened from the row under the sets.
    var title: String? = nil
    var onSettings: () -> Void = {}
    let onHistory: () -> Void
    let onTechnique: () -> Void
    /// Check form (My form's camera); nil where My form is off or can't judge the exercise.
    var onFilm: (() -> Void)? = nil
    /// Each side on or off; nil: no such switch (a set by sides can't change).
    var sidesOn: Bool? = nil
    var onSides: () -> Void = {}
    /// What the RIR column says, until the first choice in it.
    var help: String? = nil
    let onAddSet: () -> Void
    var disabled = false
    /// "Cable 1:1 ⌄" on a cable exercise (GymCable).
    var cable: LiveCableChip? = nil
    @ViewBuilder var table: Table

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let title {
                Text(verbatim: title).font(.headline).foregroundStyle(TrainingLook.ink).lineLimit(2)
                    .padding(.horizontal, 8).accessibilityAddTraits(.isHeader)
            }
            HStack(spacing: 8) {
                word(L10n.pick("Nastavení", "Settings"), onSettings).chromeGlass(in: Capsule())
                Spacer(minLength: 0)
                HStack(spacing: 0) {
                    word(L10n.tr("Technika"), onTechnique)
                    divider
                    if let onFilm {
                        word(L10n.tr("Kontrola"), onFilm)
                        divider
                    }
                    word(L10n.tr("Historie"), onHistory)
                }
                .chromeGlass(in: Capsule())
            }
            // Four words in one row: larger ones were cut to "Techni…", held they show in full size.
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
            VStack(spacing: 0) {
                table
                if let help {
                    Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.horizontal, 4).accessibilityHidden(true)
                    Text(verbatim: help).font(.footnote).foregroundStyle(TrainingLook.muted).multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity).padding(.horizontal, 12).padding(.top, 8)
                }
                HStack(spacing: 8) {
                    if let sidesOn {
                        Toggle(isOn: Binding(get: { sidesOn }, set: { _ in onSides() })) {
                            Text(verbatim: L10n.tr("Každá strana")).font(.footnote.weight(.medium)).foregroundStyle(TrainingLook.ink).lineLimit(1)
                        }
                        .tint(TrainingLook.fill)
                        .fixedSize()
                    }
                    if let cable { cable }
                    Spacer(minLength: 0)
                    word(L10n.tr("+ Série"), onAddSet).accessibilityLabel(L10n.tr("Přidat sérii"))
                }
                .padding(.leading, 12)
                .disabled(disabled)
            }
            .padding(.vertical, 8).padding(.horizontal, 2)
            .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        }
    }

    private var divider: some View { Rectangle().fill(TrainingLook.hairline).frame(width: 1, height: 18).accessibilityHidden(true) }

    private func word(_ text: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: text).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                .lineLimit(1).minimumScaleFactor(0.8)
                .padding(.horizontal, 14).frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityShowsLargeContentViewer { Text(verbatim: text) }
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
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial).ignoresSafeArea()
            VStack(spacing: 10) {
                Text(verbatim: L10n.f("%@ začne za", title)).font(Typo.bodyStrong).foregroundStyle(Palette.secondary)
                Text(verbatim: "\(left)").font(Typo.heading(120, relativeTo: .largeTitle)).monospacedDigit()
                    .foregroundStyle(Palette.ink).contentTransition(reduceMotion ? .identity : .numericText(countsDown: true))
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
            AccessibilityNotification.Announcement(L10n.f("%@ začne za", title) + " 3").post()
            while left > 0 {
                try? await Task.sleep(for: .seconds(1))
                guard !Task.isCancelled else { return }
                if left == 1 { onStart(); return }
                withMotion(.snappy) { left -= 1 }
            }
        }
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
            TrainingLook.paper.opacity(0.75)
        }
        .padding(.top, -18)
        .mask(LinearGradient(stops: [.init(color: .black.opacity(0), location: 0), .init(color: .black, location: 0.3), .init(color: .black, location: 1)],
                             startPoint: .top, endPoint: .bottom))
        .ignoresSafeArea(edges: .bottom)
        .accessibilityHidden(true)
    }
}
