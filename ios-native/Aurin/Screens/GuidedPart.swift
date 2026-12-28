import SwiftUI

/// The warm-up and stretching in the live workout (approved screen
/// training-guided): the athlete in the mint landscape shows the movement, one
/// panel has its name, the side and the time, the wave behind rises with it.
struct GuidedPart: View {
    let run: GuidedRun
    let kind: GymRoutineKind
    /// What follows the last movement ("Bench Press", "Workout summary").
    let after: String
    /// A movement with all its sides and rounds held to the end.
    let onItemDone: (String) -> Void
    /// After the last movement, or the whole part skipped.
    let onClose: () -> Void
    var live: LiveWorkout = .shared
    /// A workout recorded by the watch is paused there: here only the movement waits.
    @State private var waits = false
    @Environment(\.accessibilityReduceMotion) private var calm

    private var paused: Bool { waits || live.pausedAt != nil }

    var body: some View {
        VStack(spacing: 0) {
            GuidedSteps(count: run.items.count, place: run.place).padding(.top, 8)
            if let hold = run.hold, !run.finished {
                stage(hold).frame(maxWidth: .infinity, minHeight: 150, maxHeight: 382)
                    .contentShape(Rectangle())
                    .onTapGesture { toggle() }
                    .gesture(DragGesture(minimumDistance: 30).onEnded { if $0.translation.width < -60 { answer(run.skip()) } })
                panel(hold)
                following
                buttons(hold)
            }
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background { GuidedLandscape(share: run.share).padding(.horizontal, -20).ignoresSafeArea(edges: .bottom) }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .task { await count() }
        .onAppear {
            ScreenAwake.hold("stretching", watchMaySleep: false)
            LiveWorkout.shared.partOpen("stretching", true)
            say()
        }
        .onDisappear {
            ScreenAwake.release("stretching")
            LiveWorkout.shared.partOpen("stretching", false)
        }
        // One line for each new movement or side, also when it was picked in the list.
        .onChange(of: GuidedText.spoken(run)) { _, _ in say() }
    }

    // MARK: Time

    private func count() async {
        while !run.finished, !Task.isCancelled {
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled else { return }
            guard !paused else { continue }
            answer(run.second())
        }
    }

    private func answer(_ result: (event: GuidedRun.Event, done: String?)) {
        if let done = result.done { onItemDone(done) }
        switch result.event {
        case .none: break
        case .tick: if GymSignals.counts(run.left) { GymSignals.play(.tick) }
        case .turn: GymSignals.play(.end)
        case .begin: GymSignals.play(.start)
        case .finished:
            GymSignals.play(.end)
            onClose()
        }
    }

    private func toggle() {
        if waits {
            waits = false
        } else if live.pausedAt != nil {
            live.resumeFromPause()
        } else if live.canPause {
            live.pause()
        } else {
            waits = true
        }
    }

    private func say() {
        guard !run.finished else { return }
        AccessibilityNotification.Announcement(GuidedText.spoken(run)).post()
    }

    // MARK: What it shows

    @ViewBuilder
    private func stage(_ hold: GymStretching.Hold) -> some View {
        if let film = MovementFilm.of(hold.item.id) {
            MovementFigure(film: film, right: run.right, paused: paused || run.turning,
                           backwards: film.turns && run.share >= 0.5)
                // Each movement and side eases in from its start.
                .id(run.index)
                .padding(.bottom, 12)
                .background(alignment: .bottom) {
                    Ellipse().fill(RadialGradient(colors: [Color(light: 0x003629, dark: 0x000000, alpha: 0.29, darkAlpha: 0.55), .clear], center: .center, startRadius: 0, endRadius: 100))
                        .frame(width: 200, height: 15).blur(radius: 4).padding(.bottom, 5)
                }
        } else {
            VStack(spacing: 10) {
                Spacer(minLength: 0)
                if hold.item.id == "band_single_arm_overhead_press" {
                    BandPressGuide()
                } else if !hold.item.photoURLs.isEmpty {
                    ExercisePhotos(urls: hold.item.photoURLs, labeled: false)
                } else if let step = hold.item.steps.first {
                    Text(verbatim: step).scaledFont(26, weight: .semibold).tracking(-0.8).foregroundStyle(TrainingLook.ink)
                        .multilineTextAlignment(.center).minimumScaleFactor(0.6)
                }
                Spacer(minLength: 0)
            }
            .padding(.vertical, 10)
        }
    }

    private func panel(_ hold: GymStretching.Hold) -> some View {
        let warn = !paused && (run.switching || run.turning)
        return VStack(spacing: 2) {
            Text(verbatim: hold.item.name).scaledFont(32, weight: .bold).tracking(-1.5).lineLimit(2).minimumScaleFactor(0.6)
                .multilineTextAlignment(.center)
            if let side = GuidedText.side(run, paused: paused) {
                Text(verbatim: side).scaledFont(28, weight: .semibold).tracking(-1).lineLimit(1).minimumScaleFactor(0.6)
                    .foregroundStyle(warn ? Color(light: 0x754004, dark: 0xFFD08A) : TrainingLook.green)
            }
            if let cue = GuidedText.cue(hold.item, right: run.right) {
                Text(verbatim: cue).font(.callout.weight(.medium)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
            }
            Text(verbatim: hold.item.seconds == 0 && !run.turning ? "–" : StretchTimerView.clock(run.left))
                .scaledFont(100, weight: .bold).tracking(-5.8).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
                .contentTransition(.numericText(countsDown: true))
        }
        .foregroundStyle(TrainingLook.ink)
        .padding(.horizontal, 14).padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 215)
        .background {
            let shape = RoundedRectangle(cornerRadius: 34, style: .continuous)
            shape.fill(.ultraThinMaterial)
            shape.fill(Color(light: 0xF8FFFC, dark: 0x102E2D, alpha: 0.6, darkAlpha: 0.7))
            if warn {
                shape.fill(LinearGradient(colors: [Color(light: 0xFFF8EB, dark: 0x4D3819), Color(light: 0xFFE2A9, dark: 0x6A4716)],
                                          startPoint: .topLeading, endPoint: .bottomTrailing))
            }
        }
        .animation(calm ? nil : .easeInOut(duration: 0.85), value: warn)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.updatesFrequently)
    }

    private var following: some View {
        HStack(spacing: 6) {
            Button(action: onClose) {
                Text(verbatim: kind == .stretching ? L10n.pick("Přeskočit protažení", "Skip stretching") : L10n.pick("Přeskočit rozcvičku", "Skip warm-up"))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                    .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Spacer(minLength: 6)
            (Text(verbatim: L10n.pick("Další", "Next") + "  ") + Text(verbatim: GuidedText.next(run) ?? after).fontWeight(.bold))
                .font(.callout).foregroundStyle(TrainingLook.ink).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.trailing)
        }
        .frame(minHeight: 63)
    }

    private func buttons(_ hold: GymStretching.Hold) -> some View {
        HStack(spacing: 8) {
            quiet(L10n.pick("Předchozí", "Previous")) { run.previous() }
                .disabled(run.index == 0 && !run.turning).opacity(run.index == 0 && !run.turning ? 0.55 : 1)
            Button(action: toggle) {
                Text(verbatim: paused ? L10n.tr("Pokračovat") : L10n.pick("Pauza", "Pause")).scaledFont(18, weight: .semibold)
                    .foregroundStyle(paused ? Color(light: 0xFFFFFF, dark: 0x10382D) : TrainingLook.green)
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background { if paused { Capsule().fill(TrainingLook.picked) } }
                    .chromeGlass(in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(.plain)
            // "Přeskočit stranu" does not fit beside Pause: VoiceOver says it whole.
            quiet(run.sideNext ? L10n.pick("Další strana", "Skip side") : L10n.pick("Přeskočit", "Skip")) { answer(run.skip()) }
                .accessibilityLabel(run.sideNext ? L10n.pick("Přeskočit stranu", "Skip side") : L10n.pick("Přeskočit", "Skip"))
        }
        .padding(.bottom, 8)
    }

    private func quiet(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(.callout.weight(.semibold)).foregroundStyle(TrainingLook.green)
                .lineLimit(1).minimumScaleFactor(0.7)
                .padding(.horizontal, 14).frame(minHeight: 54)
                .chromeGlass(in: Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// The guided part with its own run: a new one for each set of movements.
struct GuidedPartHost: View {
    let kind: GymRoutineKind
    let after: String
    let onItemDone: (String) -> Void
    let onClose: () -> Void
    /// The run for the screen's header, and the movement on screen for the lock screen.
    let shown: (GuidedRun, String) -> Void
    @State private var run: GuidedRun

    /// `back`: the run the hidden workout kept.
    init(_ routine: GymStretching, kind: GymRoutineKind, skip: Set<String>, back: GuidedRun? = nil, after: String,
         onItemDone: @escaping (String) -> Void, onClose: @escaping () -> Void, shown: @escaping (GuidedRun, String) -> Void) {
        self.kind = kind
        self.after = after
        self.onItemDone = onItemDone
        self.onClose = onClose
        self.shown = shown
        _run = State(initialValue: back.flatMap { $0.resumes(routine) ? $0 : nil } ?? GuidedRun(routine, skip: skip))
    }

    var body: some View {
        GuidedPart(run: run, kind: kind, after: after, onItemDone: onItemDone, onClose: onClose)
            .onChange(of: run.hold?.item.name ?? "", initial: true) { _, name in if !name.isEmpty { shown(run, name) } }
    }
}

/// The header of the guided part: its name, and "Movement 1 of 5" with the list of them.
struct GuidedHead<Actions: View>: View {
    let run: GuidedRun
    let kind: GymRoutineKind
    @ViewBuilder var actions: Actions

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr(kind.title)).scaledFont(32, weight: .bold).tracking(-1.7).foregroundStyle(TrainingLook.ink)
                .lineLimit(1).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
            Menu {
                Section {
                    ForEach(run.items) { item in
                        Button { run.open(item.id) } label: {
                            if item.id == run.hold?.item.id {
                                Label(item.name + ", " + item.duration, systemImage: "checkmark")
                            } else {
                                Text(verbatim: item.name + ", " + item.duration)
                            }
                        }
                    }
                }
                actions
            } label: {
                HStack(spacing: 6) {
                    Text(verbatim: String(format: L10n.pick("Pohyb %@ z %@", "Movement %@ of %@"), String(run.place + 1), String(run.items.count)))
                        .font(.subheadline.weight(.medium))
                    Image(systemName: "chevron.down").font(.caption2.weight(.semibold))
                }
                .foregroundStyle(TrainingLook.ink).frame(minHeight: 32).contentShape(Rectangle())
            }
            .tint(TrainingLook.ink)
        }
    }
}

/// The words of the guided part.
@MainActor enum GuidedText {
    /// "Left leg", "Switch to right leg in", "Paused"; nil for a movement without sides.
    static func side(_ run: GuidedRun, paused: Bool = false) -> String? {
        guard let hold = run.hold else { return nil }
        guard hold.item.sides else {
            if paused { return L10n.pick("Pozastaveno", "Paused") }
            return hold.item.rounds > 1 ? L10n.f("Série %@", "\(hold.round)/\(hold.item.rounds)") : nil
        }
        let leg = byLeg(hold.item)
        if paused { return name(leg: leg, right: run.right) + ", " + L10n.pick("pozastaveno", "paused") }
        if run.turning { return leg ? L10n.pick("Vyměň nohu za pravou", "Switch to right leg") : L10n.pick("Přejdi na pravou stranu", "Switch to right side") }
        if run.switching { return leg ? L10n.pick("Na pravou nohu za", "Switch to right leg in") : L10n.pick("Na pravou stranu za", "Switch to right side in") }
        return name(leg: leg, right: run.right)
    }

    /// Movements whose side is the leg that works, not the side of the body.
    static func byLeg(_ item: GymStretching.Item) -> Bool { ["leg_swings", "reverse_lunge"].contains(item.id) }

    static func name(leg: Bool, right: Bool) -> String {
        if leg { return right ? L10n.pick("Pravá noha", "Right leg") : L10n.pick("Levá noha", "Left leg") }
        return right ? L10n.pick("Pravá strana", "Right side") : L10n.pick("Levá strana", "Left side")
    }

    /// One thing to watch in the movement: of the filmed ones their own, of the others the first step.
    static func cue(_ item: GymStretching.Item, right: Bool) -> String? {
        switch item.id {
        case "leg_swings": return L10n.pick("Přidrž se zdi nebo stojanu", "Hold a wall or a rack")
        case "squat": return L10n.pick("Paty nech na zemi", "Heels stay down")
        case "easy_walk": return L10n.pick("Volné tempo, paže volně kývají", "Easy pace, arms swing freely")
        case "reverse_lunge":
            return right ? L10n.pick("Pravá noha zůstává vpředu", "Right foot stays in front")
                : L10n.pick("Levá noha zůstává vpředu", "Left foot stays in front")
        case "arm_circles": return L10n.pick("Plynulé kruhy, v půlce změň směr", "Smooth circles, reverse halfway")
        case "chest": return L10n.pick("Zvedni hrudník, lokty dozadu", "Lift your chest, elbows back")
        case "cross_body": return L10n.pick("Tlač nad loktem, ne na loket", "Press above the elbow, not on it")
        case "hip_flexor":
            return right ? L10n.pick("Pravé koleno dole, bok tlač dopředu", "Right knee down, push the hip forward")
                : L10n.pick("Levé koleno dole, bok tlač dopředu", "Left knee down, push the hip forward")
        case "lat":
            return right ? L10n.pick("Pravé předloktí na zdi, boky dozadu", "Right forearm on wall, sink hips back")
                : L10n.pick("Levé předloktí na zdi, boky dozadu", "Left forearm on wall, sink hips back")
        case "quad":
            return right ? L10n.pick("Pravá noha na lavici, stůj zpříma", "Right foot on the bench, stand tall")
                : L10n.pick("Levá noha na lavici, stůj zpříma", "Left foot on the bench, stand tall")
        default: return item.photoURLs.isEmpty ? nil : item.steps.first
        }
    }

    /// What comes after this side; nil after the last one.
    static func next(_ run: GuidedRun) -> String? {
        guard let hold = run.hold, let next = run.next else { return nil }
        if next.item.id == hold.item.id, run.sideNext { return name(leg: byLeg(hold.item), right: true) }
        return next.item.name
    }

    /// What VoiceOver says once when a movement or side comes on.
    static func spoken(_ run: GuidedRun) -> String {
        guard let hold = run.hold else { return "" }
        if run.turning { return side(run) ?? hold.item.name }
        return [hold.item.name, hold.item.sides ? name(leg: byLeg(hold.item), right: run.right) : nil,
                cue(hold.item, right: run.right)].compactMap { $0 }.joined(separator: ", ")
    }
}

/// One dash per movement: over green, now amber.
struct GuidedSteps: View {
    let count: Int
    let place: Int

    var body: some View {
        HStack(spacing: 4) {
            ForEach(0..<max(count, 1), id: \.self) { i in
                Capsule().fill(i < place ? TrainingLook.fill : i == place ? Color(light: 0xD48716, dark: 0xFFC46B) : TrainingLook.track)
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

/// The mint hills and the wave that rises as the time runs.
struct GuidedLandscape: View {
    /// How much of the time is over, 0–1.
    let share: Double
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var calm

    private static let scene = Color(light: 0x49DBB3, dark: 0x008469)

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width / 401, dark = scheme == .dark
            let rise: Double = 1.47 - 0.45 * min(1, max(0, share))
            ZStack(alignment: .top) {
                GuidedHills(color: Self.scene).frame(height: 350 * wide).padding(.top, 125)
                Ellipse()
                    .fill(LinearGradient(colors: [Self.scene.opacity(0.35), Self.scene], startPoint: .top, endPoint: .bottom))
                    .overlay { Ellipse().stroke(.white.opacity(dark ? 0.35 : 1), lineWidth: 3) }
                    .shadow(color: .white.opacity(dark ? 0.1 : 0.56), radius: 10, y: -4)
                    .frame(width: geo.size.width * 2.6, height: geo.size.height * 2)
                    .rotationEffect(.degrees(-8))
                    .position(x: geo.size.width * 0.5, y: geo.size.height * rise)
                    .opacity(dark ? 0.5 : 0.8)
                    .animation(calm ? nil : .linear(duration: 1), value: share)
            }
        }
        .clipped()
        .accessibilityHidden(true)
    }
}

/// The three hills on a 401 × 350 board, in the colour of the scene.
struct GuidedHills: View {
    let color: Color
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ZStack(alignment: .top) {
            hill("M-5 25 C130 184 285 -12 406 79 L406 350 L-5 350 Z", 0.48, line: 0)
            hill("M-5 103 C118 68 241 212 406 21 L406 350 L-5 350 Z", 1, line: 0.44)
            hill("M-5 156 Q90 60 256 141 Q422 222 430 118 L430 350 L-5 350 Z", 0.65, line: 0.67)
        }
        .mask { LinearGradient(stops: [.init(color: .black, location: 0.68), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom) }
        .opacity(scheme == .dark ? 0.55 : 1)
    }

    private func hill(_ d: String, _ opacity: Double, line: Double) -> some View {
        let shape = GuidedHill(d: d)
        return shape.fill(LinearGradient(colors: [color, color.opacity(0)], startPoint: .top, endPoint: UnitPoint(x: 0.28, y: 1)))
            .overlay { if line > 0 { shape.stroke(.white.opacity(line), lineWidth: 1) } }
            .opacity(opacity)
    }
}

/// A path drawn on the 401 × 350 board.
private struct GuidedHill: Shape {
    let d: String

    func path(in rect: CGRect) -> Path {
        SVGPath.parse(d).applying(CGAffineTransform(scaleX: rect.width / 401, y: rect.width / 401))
    }
}
