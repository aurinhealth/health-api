import SwiftUI
import WatchKit

/// The part of the workout on the screen and how far it got: kept by the gym
/// session (GymSessionView) so the pause, which takes the screen, keeps it too.
@MainActor
final class GymPartRun: ObservableObject {
    /// The part on the screen; nil = the exercises.
    @Published var part: GymDayPart?
    /// Warm-up or stretching: the hold on the screen and when it ends.
    @Published var hold = 0
    @Published var holdEnd: Date?
    /// The moves whose every hold was done (their ids).
    @Published var doneMoves: [String] = []
    /// Cardio: the minutes chosen (0 = no limit), when it started and its end with a set time.
    @Published var minutes = 0
    @Published var started: Date?
    /// Warm-up or stretching: its Start tapped, or the workout began with it.
    /// Until then it waits ("Up next"); the cardio waits for its own Start.
    @Published var begun = false
    /// The minutes it started with: +5 min makes no intervals out of a short one (CardioIntervals).
    @Published var planned = 0
    /// End cardio tapped in the pause: it ends once the workout goes on.
    var endAsked = false
    /// When the pause began, to move the clocks on by its length.
    private(set) var pausedAt: Date?

    func open(_ part: GymDayPart, minutes: Int, begun: Bool = false) {
        self.part = part
        self.begun = begun
        hold = 0
        holdEnd = nil
        doneMoves = []
        self.minutes = minutes
        planned = minutes
        endAsked = false
        started = nil
        pausedAt = nil
    }

    func close() {
        part = nil
        begun = false
        holdEnd = nil
        started = nil
        endAsked = false
    }

    func startCardio() {
        planned = minutes
        started = Date()
    }

    /// The cardio's seconds left with a set time, else the time so far.
    func cardioSeconds(at now: Date) -> Int {
        if let end = cardioEnd { return max(0, Int(end.timeIntervalSince(now).rounded(.up))) }
        return max(0, Int(now.timeIntervalSince(started ?? now)))
    }

    var cardioEnd: Date? { minutes > 0 ? started?.addingTimeInterval(TimeInterval(minutes * 60)) : nil }

    /// The workout paused or went on: the clocks stand still meanwhile.
    func paused(_ on: Bool) {
        if on {
            pausedAt = Date()
        } else if let at = pausedAt {
            let length = Date().timeIntervalSince(at)
            holdEnd = holdEnd?.addingTimeInterval(length)
            started = started?.addingTimeInterval(length)
            pausedAt = nil
        }
    }
}

/// One hold of a warm-up or stretching move: the move, its round and its side.
struct GymHold: Equatable {
    let item: GymStretching.Item
    let round: Int
    let side: String?
    /// The move's last hold: after it the move counts as done.
    let last: Bool

    static func all(_ routine: GymStretching) -> [GymHold] {
        routine.items.flatMap { item -> [GymHold] in
            let sides: [String?] = item.sides ? ["L", "R"] : [nil]
            let rounds = max(1, item.rounds)
            return (1...rounds).flatMap { round in
                sides.enumerated().map { index, side in
                    GymHold(item: item, round: round, side: side, last: round == rounds && index == sides.count - 1)
                }
            }
        }
    }
}

/// The cardio with the heart rate over the whole screen in the colour of the
/// pace, as on the iPhone (GuidedCardio), its +5 min and End in the pause; the
/// warm-up and the stretching move by move with a countdown each. A part after
/// the first waits for its Start ("Up next").
struct GymPartView: View {
    @ObservedObject var run: GymPartRun
    @ObservedObject private var store = GymStore.shared
    @ObservedObject private var workout = GymWorkout.shared
    let part: GymDayPart
    let parts: GymDayParts
    let day: GymDay
    /// The part finished (done or skipped): the session goes on.
    let finished: () -> Void

    @State private var now = Date()
    @State private var crownMinutes: Double = 0
    /// The last minute this part told the workout it's still going (GymWorkout.worked).
    @State private var workedAt = Date.distantPast
    /// Too fast, too slow or in the zone, after 15 s on one side.
    @State private var advice = PaceAdvice()
    @FocusState private var crown: Bool
    @Environment(\.isLuminanceReduced) private var luminanceReduced
    private var dimmed: Bool { luminanceReduced || WatchDemo.dimmed }
    private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        Group {
            if part.isCardio {
                cardio
            } else if let routine = parts.moves(part, day: day), !routine.items.isEmpty {
                if run.begun { moves(routine) } else { ready(routine) }
            } else {
                // Nothing to do (an empty own routine): on to the next part.
                Color.clear.onAppear { finish(done: false) }
            }
        }
        .onAppear {
            // -over, -under: the advice at once for the picture, not after 15 s.
            guard WatchDemo.on, part.isCardio else { return }
            follow(Date().addingTimeInterval(-20))
            follow(Date())
        }
        .onReceive(tick) { date in
            guard workout.pausedAt == nil, run.part == part else { return }
            now = date
            // Cardio running or a hold counting down: no "Still working out?" meanwhile.
            if run.started != nil || run.holdEnd != nil, date.timeIntervalSince(workedAt) >= 60 {
                workedAt = date
                workout.worked()
            }
            if part.isCardio {
                if run.endAsked { stopCardio(at: date) } else if let end = run.cardioEnd, date >= end { stopCardio(at: end) } else { follow(date) }
            } else if let routine = parts.moves(part, day: day) {
                if let end = run.holdEnd {
                    if date >= end { next(in: routine) }
                } else if run.begun {
                    // The countdown of the part's first hold starts with the part's Start.
                    let holds = GymHold.all(routine)
                    // A move without a time (Free time) waits for its Next.
                    if holds.indices.contains(run.hold), holds[run.hold].item.seconds > 0 {
                        run.holdEnd = date.addingTimeInterval(TimeInterval(max(1, holds[run.hold].item.seconds)))
                    }
                }
            }
        }
    }

    // MARK: Cardio

    private var choice: GymDayParts.Choice { parts.choice(part) }

    @ViewBuilder private var cardio: some View {
        if run.started != nil { runningCardio } else { cardioStart }
    }

    /// Before the start: no limit by default, the crown or a chip sets a time.
    private var cardioStart: some View {
        ScrollView {
            VStack(spacing: 6) {
                title(W.tr("Na řadě", "Up next"), Self.machine(choice.type))
                VStack(spacing: 0) {
                    Text(run.minutes > 0 ? "\(run.minutes) min" : W.tr("Bez limitu", "No limit"))
                        .font(.system(size: 30, weight: .bold)).foregroundStyle(.white).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                    Text(W.tr("otoč korunkou pro čas", "turn the crown to set a time"))
                        .watchFont(12).foregroundStyle(W.onSilk).lineLimit(1).minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
                .focusable(true)
                .focused($crown)
                .focusEffectDisabled()
                .digitalCrownRotation(detent: $crownMinutes, from: 0, through: 90, by: 1, sensitivity: .low,
                                      isContinuous: false, isHapticFeedbackEnabled: true)
                .onChange(of: crownMinutes) { _, value in if run.minutes != Int(value) { run.minutes = Int(value) } }
                .onChange(of: run.minutes) { _, value in if Int(crownMinutes) != value { crownMinutes = Double(value) } }
                chips
                Button(W.tr("Začít", "Start")) {
                    run.startCardio()
                    advice.reset()
                    now = Date()
                    workout.worked()
                    WKInterfaceDevice.current().play(.start)
                }
                .buttonStyle(.watch(.go))
                .doubleTap()
                Button(W.tr("Přeskočit", "Skip")) { finish(done: false) }
                    .buttonStyle(.watch(.bare, height: 38))
            }
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
        .onAppear {
            crownMinutes = Double(run.minutes)
            crown = true
        }
    }

    // MARK: Cardio running

    private var intervals: CardioIntervals { CardioIntervals(total: run.minutes * 60, planned: run.planned * 60) }
    private var kind: CardioIntervals.Kind {
        guard run.minutes > 0 else { return .steady }
        let all = intervals
        return all.list[all.at(left: run.cardioSeconds(at: now)).index].kind
    }
    /// The zone to hold now: the easy intervals are in zone 1.
    private var zone: Int? { kind == .steady ? choice.target : 1 }
    private var range: (low: Double, next: Double)? { CardioZone.range(zone, lows: store.gym?.zoneLows ?? []) }
    /// Nothing measured for 30 s: the last beat stays, dimmed, and gives no advice; after 5 min it goes (LiveWorkout.heartQuiet).
    private var heartAge: TimeInterval { workout.heartAt.map { now.timeIntervalSince($0) } ?? 0 }
    private var bpm: Double? { heartAge > 300 ? nil : workout.heartRate }

    private func follow(_ date: Date) {
        guard run.started != nil, let range else { advice.reset(); return }
        // No heart rate is no news: no tap and no "In zone".
        guard let bpm, heartAge <= 30 else { advice.reset(); return }
        guard advice.beat(bpm, from: zone == 1 ? 0 : range.low, to: range.next, at: date) else { return }
        WKInterfaceDevice.current().play(advice.shown == .over ? .directionDown : advice.shown == .under ? .directionUp : .success)
        AccessibilityNotification.Announcement(paceWords).post()
    }

    private var side: PaceAdvice.Side { bpm == nil || range == nil ? .within : advice.shown }

    private var paceWords: String {
        if kind == .easy { return W.tr("Začni zlehka", "Ease in") }
        if kind == .cool { return W.tr("Zvolni", "Ease off") }
        guard range != nil else { return W.tr("Drž tempo", "Steady pace") }
        switch side {
        case .over: return W.tr("Zpomal", "Slow down")
        case .under: return W.tr("Přidej", "Speed up")
        case .within: return W.tr("V zóně", "In zone")
        }
    }

    /// The words in the colour of the screen; white on black with the wrist down.
    private var paceInk: Color {
        if dimmed { return .white }
        switch side {
        case .over: return Color(hex: 0x2B1502)
        case .under: return Color(hex: 0x06202B)
        case .within: return Color(hex: 0x04261C)
        }
    }

    private var runningCardio: some View {
        VStack(spacing: 0) {
            Text(paceWords).font(.system(size: W.small ? 20 : 23, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
            if let bpm {
                VStack(spacing: 0) {
                    // Its own height, not the font's line: nothing hangs under figures.
                    Text(W.number(bpm)).font(.system(size: W.small ? 64 : 76, weight: .bold)).monospacedDigit()
                        .lineLimit(1).fixedSize().frame(height: W.small ? 50 : 60).opacity(heartAge > 30 ? 0.4 : 1)
                    Text(verbatim: "bpm").watchFont(13, .semibold)
                }
                .accessibilityElement(children: .combine)
                if let range { CardioRail(low: range.low, next: range.next, bpm: bpm, first: zone == 1, ink: paceInk).padding(.top, 6) }
            } else {
                noHeartRate
            }
            Spacer(minLength: 2)
            timeLine
        }
        .foregroundStyle(paceInk)
        .padding(.horizontal, W.small ? 3 : 6)
        .padding(.bottom, W.small ? 12 : 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .ignoresSafeArea(.container, edges: .bottom)
        .background {
            ZStack(alignment: .top) {
                switch side {
                case .over: WatchSilk.over
                case .under: WatchSilk.under
                case .within: WatchSilk.within
                }
                // The time and the two buttons stay readable on the light colours.
                if !dimmed {
                    LinearGradient(stops: [.init(color: Color(hex: 0x061A15), location: 0.48), .init(color: Color(hex: 0x061A15).opacity(0), location: 1)],
                                   startPoint: .top, endPoint: .bottom)
                        .frame(height: 62)
                }
            }
            .ignoresSafeArea()
        }
    }

    /// No heart rate: how it should feel, as on the iPhone.
    private var noHeartRate: some View {
        let level = zone ?? 2
        return VStack(spacing: 4) {
            Text(workout.noHealth ? W.tr("Bez tepu, povol ho ve Zdraví", "No heart rate, allow it in Health") : W.tr("Bez tepu", "No heart rate"))
                .watchFont(13, .semibold)
            Text(level <= 1 ? W.tr("Dýchej volně. Povídat si jde bez námahy.", "Breathe easily. You can chat without effort.")
                 : level == 2 ? W.tr("Drž tempo, při kterém řekneš celou větu.", "Keep a pace where you can speak in full sentences.")
                 : W.tr("Řekneš jen pár slov najednou.", "You can say a few words at a time."))
                .watchFont(16, .medium).multilineTextAlignment(.center).minimumScaleFactor(0.7)
        }
        .padding(.top, 8)
    }

    /// "Bike, 4:26 left", or the time so far without a limit.
    private var timeLine: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(verbatim: Self.machine(choice.type) + ",").watchFont(13, .medium)
            Text(GymText.elapsed(Double(run.cardioSeconds(at: now)))).font(.system(size: 17, weight: .bold)).monospacedDigit()
            if run.minutes > 0 { Text(W.tr("zbývá", "left")).watchFont(13, .medium) }
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    /// No limit, then the day's time and the favourite ones (Nastavení → Posilovna).
    private var chips: some View {
        var times = [10, 15, 20]
        if choice.minutes > 0, !times.contains(choice.minutes) { times.append(choice.minutes) }
        let list = [0] + times.sorted()
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 4) {
                ForEach(list, id: \.self) { minutes in
                    let on = run.minutes == minutes
                    Button {
                        run.minutes = minutes
                    } label: {
                        Text(minutes == 0 ? W.tr("Bez limitu", "No limit") : (minutes == list.last ? "\(minutes) min" : "\(minutes)"))
                            .watchFont(12, .semibold)
                            .foregroundStyle(on ? W.onAmber : .white)
                            .padding(.horizontal, 11)
                            .frame(height: 32)
                            .background(on ? W.lightAmber : Color.white.opacity(0.17), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
    }

    /// Stop: how long it ran and when it ended, to Training mode on the iPhone.
    private func stopCardio(at time: Date) {
        guard let started = run.started else { return }
        WKInterfaceDevice.current().play(.stop)
        workout.worked()
        let seconds = max(0, Int(time.timeIntervalSince(started).rounded()))
        store.finishPart(part, ticks: [part.tickPrefix + part.cardioId], cardio: (seconds: seconds, end: time))
        run.close()
        finished()
    }

    // MARK: Warm-up and stretching

    private func moves(_ routine: GymStretching) -> some View {
        let holds = GymHold.all(routine)
        let index = min(run.hold, max(0, holds.count - 1))
        let hold = holds[index]
        let place = (routine.items.firstIndex { $0.id == hold.item.id } ?? 0) + 1
        let left = run.holdEnd.map { $0.timeIntervalSince(now) } ?? Double(hold.item.seconds)
        let round = hold.item.rounds > 1 ? W.tr("kolo \(hold.round) z \(hold.item.rounds)", "round \(hold.round) of \(hold.item.rounds)") : nil
        let detail = [hold.side.map { $0 == "L" ? W.tr("Levá strana", "Left side") : W.tr("Pravá strana", "Right side") }, round]
            .compactMap { $0 }.joined(separator: ", ")
        return ScrollView {
            VStack(spacing: 5) {
                VStack(spacing: 0) {
                    title(W.tr("\(GymPartView.name(part)) \(place) z \(routine.items.count)", "\(GymPartView.name(part)) \(place) of \(routine.items.count)"), hold.item.name)
                    if !detail.isEmpty {
                        Text(detail).font(.system(size: 17, weight: .bold)).foregroundStyle(W.lightMint).lineLimit(1).minimumScaleFactor(0.6)
                    }
                    if hold.item.seconds > 0 {
                        Text(GymText.elapsed(max(0, left.rounded(.up)))).font(.system(size: W.small ? 52 : 64, weight: .bold))
                            .monospacedDigit().foregroundStyle(.white).lineLimit(1).fixedSize().frame(height: W.small ? 45 : 55)
                            .accessibilityLabel(W.spoken(seconds: max(0, left)))
                    }
                }
                if !dimmed {
                    Button(nextLabel(holds, index)) { next(in: routine) }
                        .buttonStyle(.watch(.glass))
                        .doubleTap()
                    Button(W.tr("Přeskočit sekci", "Skip section")) { finish(done: false) }
                        .buttonStyle(.watch(.bare, height: 38, size: 14))
                }
            }
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
    }

    /// "Next, right side" while the same move goes on, else "Next".
    private func nextLabel(_ holds: [GymHold], _ index: Int) -> String {
        guard holds.indices.contains(index + 1) else { return W.tr("Hotovo", "Done") }
        let after = holds[index + 1]
        guard after.item.id == holds[index].item.id, let side = after.side else { return W.tr("Další", "Next") }
        return side == "L" ? W.tr("Další, levá strana", "Next, left side") : W.tr("Další, pravá strana", "Next, right side")
    }

    /// "Up next": the warm-up or stretching came on after the part before and
    /// waits for its Start; Skip goes on without it.
    private func ready(_ routine: GymStretching) -> some View {
        let count = routine.items.count
        let line = W.tr("\(count) \(count == 1 ? "cvik" : (2...4).contains(count) ? "cviky" : "cviků")", "\(count) \(count == 1 ? "move" : "moves")")
        return ScrollView {
            VStack(spacing: 6) {
                title(W.tr("Na řadě", "Up next"), Self.name(part))
                Text(line + ", \(routine.minutes) min").watchFont(13, .medium).foregroundStyle(W.onSilk)
                    .padding(.bottom, 4)
                Button(W.tr("Začít", "Start")) {
                    run.begun = true
                    now = Date()
                    workout.worked()
                    WKInterfaceDevice.current().play(.start)
                }
                .buttonStyle(.watch(.go))
                .doubleTap()
                Button(W.tr("Přeskočit", "Skip")) { finish(done: false) }
                    .buttonStyle(.watch(.bare, height: 38))
            }
        }
        .trainingPage()
        .background { WatchSilk.set.ignoresSafeArea() }
    }

    /// The hold done (its time ran out or Next): the next one, or the part done after the last.
    private func next(in routine: GymStretching) {
        let holds = GymHold.all(routine)
        guard holds.indices.contains(run.hold) else { return }
        workout.worked()
        let hold = holds[run.hold]
        if hold.last, !run.doneMoves.contains(hold.item.id) { run.doneMoves.append(hold.item.id) }
        run.hold += 1
        guard holds.indices.contains(run.hold) else {
            WKInterfaceDevice.current().play(.success)
            finish(done: true)
            return
        }
        WKInterfaceDevice.current().play(.directionUp)
        now = Date()
        run.holdEnd = holds[run.hold].item.seconds > 0 ? now.addingTimeInterval(TimeInterval(holds[run.hold].item.seconds)) : nil
    }

    /// The part over: the moves done go to Training mode on the iPhone (also when skipped part-way).
    private func finish(done: Bool) {
        let ticks = part.isCardio ? [] : run.doneMoves.map { part.tickPrefix + $0 }
        store.finishPart(part, ticks: ticks)
        run.close()
        finished()
    }

    // MARK: Pieces

    /// What it is over its name, in the middle.
    private func title(_ label: String, _ name: String) -> some View {
        VStack(spacing: 0) {
            Text(label).watchFont(13, .semibold).foregroundStyle(W.onSilk).lineLimit(1).minimumScaleFactor(0.7)
            Text(verbatim: name).font(.system(size: W.small ? 21 : 25, weight: .bold)).foregroundStyle(.white)
                .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    /// The cardio machine's name (ids of src/stretching.js CARDIO_MACHINES).
    static func machine(_ id: String) -> String {
        switch id {
        case "treadmill": return W.tr("Běžecký pás", "Treadmill")
        case "rowing_ergometer": return W.tr("Veslo", "Rowing machine")
        case "elliptical": return W.tr("Eliptický trenažér", "Elliptical")
        case "stairmaster": return W.tr("Schody", "Stair climber")
        case "air_bike": return "Air bike"
        case "ski_erg": return "SkiErg"
        case "jump_rope": return W.tr("Švihadlo", "Jump rope")
        default: return W.tr("Rotoped", "Exercise bike")
        }
    }

    /// The part's name in the list: "Warm-up", "Cardio", "Stretching".
    static func name(_ part: GymDayPart) -> String {
        switch part {
        case .warmup: return W.tr("Rozcvička", "Warm-up")
        case .stretching: return W.tr("Protažení", "Stretching")
        case .exercises: return W.tr("Cviky", "Exercises")
        case .cardioStart, .cardioEnd: return W.tr("Kardio", "Cardio")
        }
    }
}

/// The zone in the middle third with its limits, the heart rate as a pin over it.
private struct CardioRail: View {
    let low: Double
    let next: Double
    let bpm: Double
    /// Zone 1 has no lower bound to show.
    let first: Bool
    let ink: Color

    var body: some View {
        GeometryReader { space in
            let w = space.size.width
            let at = min(0.95, max(0.05, 0.33 + (bpm - low) / max(1, next - low) * 0.34))
            ZStack(alignment: .topLeading) {
                Capsule().fill(ink.opacity(0.25)).frame(height: 4).offset(y: 7)
                Capsule().fill(ink).frame(width: w * 0.34, height: 8).offset(x: w * 0.33, y: 5)
                Circle().fill(.white).overlay { Circle().strokeBorder(ink, lineWidth: 4) }
                    .frame(width: 18, height: 18).offset(x: w * at - 9)
                if !first { Text(W.number(low)).position(x: w * 0.33, y: 27) }
                Text(W.number(next - 1)).position(x: w * 0.67, y: 27)
            }
            .font(.system(size: 12, weight: .semibold))
        }
        .frame(height: 35)
        .padding(.horizontal, 14)
        .accessibilityHidden(true)
    }
}
