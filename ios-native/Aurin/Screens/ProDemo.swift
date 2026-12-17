import SwiftUI

// The demo in the phone of the Pro offer, as the approved Pro concept (mockup
// v29, Petr 2026-11-14) plays it: ONE conversation with the coach. The plan
// (the answer, the plan in the chat, its detail, Start plan, the running plan,
// Training), then back in the same chat food after the run (the camera, the
// photo recognised, Add, Food) and how to tell the plan works (Aurin Age).
// Every moment is drawn from the clock with the mockup's own times and curves,
// so it plays the same every time and a snapshot test can stop it anywhere.

/// A CSS cubic-bezier curve, as the mockup's animations use them.
struct DemoCurve {
    let x1: Double, y1: Double, x2: Double, y2: Double

    func callAsFunction(_ x: Double) -> Double {
        let x = min(1, max(0, x))
        if x <= 0 || x >= 1 { return x }
        var t = x
        for _ in 0..<8 {
            let dx = Self.bez(t, x1, x2) - x
            let d = Self.slope(t, x1, x2)
            if abs(dx) < 1e-5 || abs(d) < 1e-6 { break }
            t = min(1, max(0, t - dx / d))
        }
        return Self.bez(t, y1, y2)
    }

    private static func bez(_ t: Double, _ a: Double, _ b: Double) -> Double {
        3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t
    }

    private static func slope(_ t: Double, _ a: Double, _ b: Double) -> Double {
        3 * a * (1 - t) * (1 - t) + 6 * (b - a) * (1 - t) * t + 3 * (1 - b) * t * t
    }

    /// Slides (SL): leaves fast, lands softly.
    static let slide = DemoCurve(x1: 0.3, y1: 0.8, x2: 0.3, y2: 1)
    /// A small overshoot (SP).
    static let spring = DemoCurve(x1: 0.22, y1: 1.18, x2: 0.32, y2: 1)
    /// A move across the screen (MV).
    static let move = DemoCurve(x1: 0.5, y1: 0, x2: 0.2, y2: 1)
    /// Continue rising (SH).
    static let rise = DemoCurve(x1: 0.22, y1: 0.9, x2: 0.25, y2: 1)
    static let ease = DemoCurve(x1: 0.25, y1: 0.1, x2: 0.25, y2: 1)
    static let easeIn = DemoCurve(x1: 0.42, y1: 0, x2: 1, y2: 1)
    static let easeOut = DemoCurve(x1: 0, y1: 0, x2: 0.58, y2: 1)
    static let linear = DemoCurve(x1: 0, y1: 0, x2: 1, y2: 1)
    /// The Aurin Age screen scrolling down.
    static let scroll = DemoCurve(x1: 0.45, y1: 0, x2: 0.2, y2: 1)
    /// The headline's wipe.
    static let wipe = DemoCurve(x1: 0.4, y1: 0.2, x2: 0.3, y2: 1)
}

enum ProDemo {
    /// How far an animation that starts at `start` and lasts `length` is at `t`, on `curve`.
    static func at(_ t: Double, _ start: Double, _ length: Double, _ curve: DemoCurve = .linear) -> Double {
        curve((t - start) / length)
    }

    static func mix(_ a: Double, _ b: Double, _ p: Double) -> Double { a + (b - a) * p }

    /// The mockup's tap: a light over the tapped thing that comes, presses it a little and goes (420 ms).
    static func tap(_ t: Double, _ start: Double) -> (light: Double, scale: Double) {
        let p = (t - start) / 0.42
        guard p > 0, p < 1 else { return (0, 1) }
        let q = DemoCurve.easeOut(p)
        if q < 0.4 { return (q / 0.4, 1 - 0.025 * q / 0.4) }
        if q < 0.8 { return (1, 0.975 + 0.025 * (q - 0.4) / 0.4) }
        return (1 - (q - 0.8) / 0.2, 1)
    }

    // MARK: The script

    static var answers: [String] {
        [L10n.tr("Je to na dosah. Dnes bys ho běžel kolem 1:49:30. Třináctitýdenní plán Půlmaraton ten rozdíl zvládne."),
         L10n.tr("Kuře s rýží a zeleninou. Sacharidy doplní energii z běhu a bílkoviny pomohou svalům zregenerovat."),
         L10n.f("Sleduj svůj Aurin Age. Dnes je %@, odhad z kondice, spánku a regenerace. Pravidelný trénink ho postupně snižuje.", ageText)]
    }

    static var questions: [String] {
        [L10n.tr("Zvládnu půlmaraton za 1:45?"), L10n.tr("Co sníst po běhu?"), L10n.tr("Jak poznám, že plán funguje?")]
    }

    static var ageText: String { Fmt.decimal(DemoData.health.aurinAge?.value ?? 29.6, digits: 1) }

    static func words(_ text: String) -> [String] { text.split(separator: " ").map(String.init) }

    /// When the last word of an answer that starts at `start` is written (55 ms a word, 240 ms each).
    static func written(_ start: Double, _ scene: Int) -> Double {
        start + Double(words(answers[scene]).count) * 0.055 + 0.24
    }

    /// The first scene: the answer's end; the second and third: the moment the coach's offer is tapped.
    static func key(_ scene: Int) -> Double {
        scene == 0 ? written(2.35, 0) : written(1.35, scene) + 0.85
    }

    /// Each scene's length, as the mockup's scenes return it.
    static func length(_ scene: Int) -> Double {
        switch scene {
        case 0: return key(0) + 7.2
        case 1: return key(1) + 7.6
        default: return key(2) + 4.5
        }
    }

    static var loop: Double { (0..<3).reduce(0) { $0 + length($1) } }

    /// The scene `time` seconds in and the time inside it; the scene before while
    /// the next slides in over it (460 ms; not at the very start).
    static func moment(_ time: Double) -> (scene: Int, t: Double, before: (scene: Int, t: Double)?) {
        let total = loop
        let first = time < total
        var left = max(0, time).truncatingRemainder(dividingBy: total)
        var scene = 0
        while scene < 2 && left >= length(scene) { left -= length(scene); scene += 1 }
        let previous = (scene + 2) % 3
        let before: (scene: Int, t: Double)? = left < 0.46 && !(first && scene == 0) ? (previous, length(previous) + left) : nil
        return (scene, left, before)
    }

    /// The screens that fly onto the offer's rows at the end (coach, plan, photo, Aurin Age).
    enum Mini: Int, CaseIterable { case coach, start, photo, age }
}

// MARK: - The phone's screen

/// The phone's 390 × 844 screen at `time` seconds into the demo.
struct ProDemoScreen: View {
    let time: Double
    /// After a way in: how the coach's lights come in; nil plays the demo's own start.
    var lightsFrom: DemoLightsIn? = nil

    var body: some View {
        let now = ProDemo.moment(time)
        ZStack {
            if let before = now.before {
                let p = ProDemo.at(now.t, 0, 0.44, .slide)
                ProDemoScene(scene: before.scene, t: before.t, lightsFrom: nil)
                    .offset(x: 390 * 0.14 * p).opacity(1 - p)
            }
            let p = now.before == nil ? 1 : ProDemo.at(now.t, 0, 0.46, .slide)
            ProDemoScene(scene: now.scene, t: now.t, lightsFrom: time < ProDemo.length(0) ? lightsFrom : nil)
                .offset(x: -390 * (1 - p))
        }
        .frame(width: 390, height: 844)
        .clipped()
    }
}

/// One scene: the chat, then the screens that come over it.
private struct ProDemoScene: View {
    let scene: Int
    let t: Double
    let lightsFrom: DemoLightsIn?

    var body: some View {
        let k = ProDemo.key(scene)
        ZStack(alignment: .top) {
            switch scene {
            case 0:
                let start = k + 1.25, prun = k + 3.4, train = k + 5.1
                if t < prun + 0.46 { ProDemoChat(scene: 0, t: t, lightsFrom: lightsFrom) }
                if t >= start && t < train + 0.38 { push(ProDemoStart(t: t - start), from: start) }
                if t >= prun { push(ProDemoStill(page: .prun).equatable(), from: prun) }
                if t >= train { fade(ProDemoStill(page: .training).equatable(), from: train) }
            case 1:
                let cam = k + 0.35, photo = k + 1.3, food = k + 3.2
                if t < cam + 0.46 { ProDemoChat(scene: 1, t: t, lightsFrom: nil) }
                if t >= cam && t < photo + 0.38 {
                    ProDemoCamera(t: t - cam).offset(y: 844 * (1 - ProDemo.at(t, cam, 0.46, .slide)))
                }
                if t >= photo && t < food + 0.38 { fade(ProDemoPhoto(t: t - photo), from: photo) }
                if t >= food {
                    // The page comes, then its numbers rise into place (k + 4.1).
                    let rise = ProDemo.at(t, k + 4.1, 0.44, .ease)
                    // The lunch just added: the day's kcal and macros go up (Pro concept v29).
                    let added = ProDemo.at(t, k + 4.3, 0.5, .ease)
                    fade(ZStack {
                        ProDemoStill(page: .food).equatable().opacity(1 - added)
                        if added > 0 { ProDemoStill(page: .foodLunch).equatable().opacity(added) }
                    }
                    .offset(y: 10 * (1 - rise)), from: food)
                }
            default:
                let age = k + 0.35
                if t < age + 0.46 { ProDemoChat(scene: 2, t: t, lightsFrom: nil) }
                if t >= age {
                    // Pushed in, then it scrolls down to what shapes it.
                    let down = ProDemo.at(t, k + 1.85, 0.95, .scroll)
                    push(ProDemoAge(scrolled: down), from: age)
                }
            }
        }
        .frame(width: 390, height: 844, alignment: .top)
        .clipped()
    }

    /// The next screen comes in from the right over the one before (460 ms).
    private func push(_ view: some View, from start: Double) -> some View {
        view.offset(x: 390 * (1 - ProDemo.at(t, start, 0.46, .slide)))
    }

    private func fade(_ view: some View, from start: Double) -> some View {
        view.opacity(ProDemo.at(t, start, 0.38, .slide))
    }
}

/// The screen's top: back, the title in spaced capitals, and the "i".
private struct DemoTopBar: View {
    let title: String
    var info = true

    var body: some View {
        HStack {
            circle("chevron.left")
            Spacer()
            Text(verbatim: L10n.tr(title).uppercased(with: Fmt.locale))
                .font(.caption.weight(.semibold)).tracking(2.4).foregroundStyle(Palette.ink)
            Spacer()
            if info { circle("info") } else { Color.clear.frame(width: 40, height: 40) }
        }
        .padding(.horizontal, 18).padding(.top, 58)
    }

    private func circle(_ symbol: String) -> some View {
        Image(systemName: symbol).font(.system(size: 15, weight: .semibold)).foregroundStyle(Palette.ink)
            .frame(width: 40, height: 40).background(Palette.card, in: Circle())
    }
}

// MARK: - The chat

/// The coach's chat in one scene: the first opens on the coach's lights and
/// three questions; the next ones go on in the same chat, the exchange before
/// moving up and dimming.
private struct ProDemoChat: View {
    let scene: Int
    let t: Double
    let lightsFrom: DemoLightsIn?

    var body: some View {
        ZStack(alignment: .top) {
            ScreenBackground(glow: Palette.Glow.today)
            DemoTopBar(title: "Kouč")
            if scene == 0 { opening } else { thread }
            field.frame(maxHeight: .infinity, alignment: .bottom)
        }
        .frame(width: 390, height: 844)
        .environment(\.fullTypeSize, nil)
    }

    // The first scene.

    private var opening: some View {
        let k = ProDemo.key(0)
        // The chat (coach2) fades in over the opening at 1.5 s.
        let chat = ProDemo.at(t, 1.5, 0.38, .slide)
        // The question leaves its place among the suggestions and becomes the bubble (520 ms from 1.56 s).
        let fly = ProDemo.at(t, 1.56, 0.52, .slide)
        let tapped = ProDemo.tap(t, 1.15)
        return ZStack(alignment: .top) {
            lights.position(x: 195, y: 199)
            VStack(spacing: 8) {
                Text("Dobré ráno.").font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink)
                Text("Na co se chceš zeptat?").font(Typo.body).foregroundStyle(Palette.muted)
            }
            .modifier(Rise(t: t, start: 0.175, distance: 10))
            .padding(.top, 296)
            .opacity(1 - chat)
            VStack(spacing: 8) {
                chip(L10n.tr("Co nejvíc posune moje Aurin Age?")).modifier(Rise(t: t, start: 0.4, distance: 10))
                chip(L10n.tr("Jaký je můj další trénink?")).modifier(Rise(t: t, start: 0.45, distance: 10))
                // Where the question stood: it leaves as the bubble.
                chip(ProDemo.questions[0]).modifier(Rise(t: t, start: 0.5, distance: 10))
                    .scaleEffect(tapped.scale)
                    .overlay { RoundedRectangle(cornerRadius: 25, style: .continuous).fill(Palette.ink.opacity(0.12 * tapped.light)) }
                    .opacity(t < 1.56 ? 1 : 0)
            }
            .padding(.horizontal, 20)
            .padding(.top, 500)
            .opacity(t < 1.56 ? 1 : 1 - chat)
            if t >= 1.5 {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 0) {
                        // The chip's full width at first, so the margin grows with the flight (no overflow).
                        Spacer(minLength: 40 * fly)
                        question(ProDemo.questions[0], wide: 350 * (1 - fly))
                    }
                    .offset(y: 366 * (1 - fly))
                    ProDemoAnswer(text: ProDemo.answers[0], start: 2.35, t: t).padding(.top, 24)
                    ProDemoOffer(row: .plan, t: t, appears: k, tapped: k + 0.9).padding(.top, 16)
                }
                .padding(.horizontal, 20)
                .padding(.top, 280)
                .opacity(chat)
            }
        }
    }

    /// The coach's two lights: they grow in (or turn in, from a page's way in) and then breathe.
    private var lights: some View {
        let grow: Double, angle: Double, shown: Double
        if let lightsFrom {
            let p = ProDemo.at(t, lightsFrom.delay, 0.52, .slide)
            grow = ProDemo.mix(lightsFrom.scale, 1, p)
            angle = ProDemo.mix(lightsFrom.angle, 0, p)
            shown = lightsFrom.scale == 1 ? (t >= lightsFrom.delay ? 1 : 0) : ProDemo.at(t, lightsFrom.delay, 0.22)
        } else {
            let p = ProDemo.at(t, 0.05, 0.7, .spring)
            grow = ProDemo.mix(0.78, 1, p)
            angle = 0
            shown = ProDemo.at(t, 0.05, 0.7, .spring)
        }
        // Then it breathes: 1 to 1.04 and back, 1.2 s each way.
        let after = max(0, t - 0.75) / 1.2
        let phase = after.truncatingRemainder(dividingBy: 2)
        let breathe = 1 + 0.04 * DemoCurve.ease(phase < 1 ? phase : 2 - phase)
        return TwoLights(size: 96)
            .scaleEffect(grow * breathe)
            .rotationEffect(.degrees(angle))
            .opacity(min(1, max(0, shown)))
    }

    private func chip(_ text: String) -> some View {
        Text(verbatim: text).font(.system(size: 16)).foregroundStyle(Palette.ink)
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 18).padding(.vertical, 14)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 25, style: .continuous))
    }

    private func question(_ text: String, wide: CGFloat = 0) -> some View {
        Text(verbatim: text).font(.system(size: 16)).foregroundStyle(Palette.ink).lineLimit(1)
            .padding(.horizontal, 19).frame(height: 51)
            .frame(minWidth: wide, alignment: .leading)
            .background(Palette.card, in: Capsule())
    }

    // The second and third scenes: back in the same chat.

    private var thread: some View {
        let k = ProDemo.key(scene)
        let up = ProDemo.at(t, 0.3, 0.56, .slide)
        let ask = ProDemo.at(t, 0.68, 0.46, .slide)
        let before = ProDemo.answers[scene - 1]
        return VStack(alignment: .leading, spacing: 0) {
            // The exchange before: its last sentence and the step it led to, done.
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: Self.lastSentence(before)).font(Typo.coach(24)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                ProDemoOffer(row: scene == 1 ? .planDone : .mealDone, t: t, appears: -1, tapped: -1).padding(.top, 16)
            }
            .offset(y: 187 * (1 - up))
            .opacity(ProDemo.mix(1, 0.42, up))
            HStack {
                Spacer(minLength: 40)
                question(ProDemo.questions[scene])
            }
            .padding(.top, 24)
            .offset(y: 66 * (1 - ask))
            .opacity(ask)
            ProDemoAnswer(text: ProDemo.answers[scene], start: 1.35, t: t).padding(.top, 16)
            ProDemoOffer(row: scene == 1 ? .meal : .age, t: t, appears: k - 0.85, tapped: k).padding(.top, 16)
        }
        .padding(.horizontal, 20)
        .padding(.top, 116)
    }

    static func lastSentence(_ text: String) -> String {
        let parts = text.components(separatedBy: ". ")
        return parts.last ?? text
    }

    private var field: some View {
        HStack {
            Text("Zeptej se kouče").font(Typo.body).foregroundStyle(Palette.faint)
            Spacer()
            Image(systemName: "arrow.up").font(.system(size: 13, weight: .bold)).foregroundStyle(Palette.onButton)
                .frame(width: 30, height: 30).background(Palette.faint, in: Circle())
        }
        .padding(.leading, 18).padding(.trailing, 8).frame(height: 50)
        .background(Palette.card, in: Capsule())
        .padding(.horizontal, 16).padding(.bottom, 40)
    }
}

/// Fades and rises into place at `start` (440 ms), as the mockup's parts.
private struct Rise: ViewModifier {
    let t: Double
    let start: Double
    var distance: Double = 10

    func body(content: Content) -> some View {
        let p = ProDemo.at(t, start, 0.44, .ease)
        return content.opacity(p).offset(y: distance * (1 - p))
    }
}

/// The coach's answer written word by word (each 240 ms, 55 ms apart).
private struct ProDemoAnswer: View {
    let text: String
    let start: Double
    let t: Double

    var body: some View {
        let words = ProDemo.words(text)
        WordFlow {
            ForEach(words.indices, id: \.self) { i in
                let p = ProDemo.at(t, start + Double(i) * 0.055, 0.24, .ease)
                Text(verbatim: words[i]).font(Typo.coach(24)).foregroundStyle(Palette.ink)
                    .opacity(p).offset(y: 5 * (1 - p))
            }
        }
        .accessibilityElement(children: .ignore)
    }
}

/// Words in lines, a space apart, as a paragraph.
private struct WordFlow: Layout {
    var space: CGFloat = 6
    var line: CGFloat = 2

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 350
        return CGSize(width: width, height: place(subviews, width: width, origin: .zero, apply: false))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        _ = place(subviews, width: bounds.width, origin: bounds.origin, apply: true)
    }

    private func place(_ subviews: Subviews, width: CGFloat, origin: CGPoint, apply: Bool) -> CGFloat {
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { x = 0; y += row + line; row = 0 }
            if apply { view.place(at: CGPoint(x: origin.x + x, y: origin.y + y), proposal: ProposedViewSize(size)) }
            x += size.width + space
            row = max(row, size.height)
        }
        return y + row
    }
}

/// The step the coach offers under its answer, and its tap.
private struct ProDemoOffer: View {
    enum Row { case plan, planDone, meal, mealDone, age }
    let row: Row
    let t: Double
    /// When it rises in (420 ms); below 0 it is there already.
    let appears: Double
    let tapped: Double

    private var meta: (symbol: String, title: String, detail: String, action: String, done: Bool) {
        switch row {
        case .plan, .planDone:
            return ("flag.fill", L10n.tr("Půlmaraton, 13 týdnů"), L10n.f("68 tréninků, konec %@", Fmt.dayMonthShort(ProDemoPlan.end)),
                    L10n.tr(row == .plan ? "Prohlédnout" : "Spuštěno"), row == .planDone)
        case .meal:
            return ("camera.fill", L10n.tr("Zapsat toto jídlo"), L10n.tr("Vyfoť talíř"), L10n.tr("Fotka"), false)
        case .mealDone:
            return ("fork.knife", L10n.tr("Kuře s rýží"), L10n.f("%@ kcal, ve tvém zápisu jídla", "540"), L10n.tr("Přidáno"), true)
        case .age:
            return ("figure.run", "Aurin Age", L10n.f("%@, odhad", ProDemo.ageText), L10n.tr("Prohlédnout"), false)
        }
    }

    var body: some View {
        let m = meta
        let shown = appears < 0 ? 1 : ProDemo.at(t, appears, 0.42, .ease)
        let tap = ProDemo.tap(t, tapped)
        HStack(spacing: 12) {
            Image(systemName: m.symbol).font(.system(size: 17, weight: .semibold)).foregroundStyle(Palette.ink)
                .frame(width: 40, height: 40).background(Palette.ink.opacity(0.08), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                // Whole, never "Half marathon, 13 we…" (TF 677): a little smaller when it must.
                Text(verbatim: m.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.8)
                Text(verbatim: m.detail).font(.system(size: 14)).foregroundStyle(Palette.ink.opacity(0.6)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .layoutPriority(1)
            Spacer(minLength: 4)
            Text(verbatim: m.action)
                .font(.system(size: 14, weight: .semibold))
                .lineLimit(1).fixedSize()
                .foregroundStyle(m.done ? Palette.ink.opacity(0.6) : Palette.background)
                .padding(.horizontal, m.done ? 4 : 14).frame(height: 35)
                .background(m.done ? Color.clear : Palette.ink, in: Capsule())
        }
        .padding(.horizontal, 13).frame(height: 66)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.ink.opacity(0.12 * tap.light)) }
        .scaleEffect(tap.scale)
        .opacity(shown).offset(y: 10 * (1 - shown))
    }
}

// MARK: - The screens the chat leads to

/// The half marathon of the demo: 13 weeks to Sunday 20 December, 68 workouts, goal 1:45:00;
/// on the demo Thursday (8 October) it is in week 3, as Training shows it.
enum ProDemoPlan {
    static let start = "2026-09-21"
    static let end = "2026-12-20"

    private static let phases: [(String, String, Double, Int)] = [
        ("base", "Základ", 0.7, 4), ("base", "Základ", 0.76, 5), ("base", "Základ", 0.82, 5), ("recovery", "Odpočinek", 0.6, 4),
        ("build", "Budování", 0.86, 5), ("build", "Budování", 0.92, 6), ("build", "Budování", 0.98, 6), ("recovery", "Odpočinek", 0.66, 5),
        ("peak", "Vrchol", 1.0, 6), ("peak", "Vrchol", 1.05, 6), ("build", "Budování", 0.9, 6), ("taper", "Ladění", 0.62, 5), ("race", "Závod", 0.35, 5)
    ]
    private static let minutes = [300, 330, 345, 250, 360, 380, 400, 280, 420, 440, 390, 270, 150]

    static var weeks: [TrainingPlans.Week] {
        phases.enumerated().map { i, p in
            TrainingPlans.Week(week: i + 1, phase: p.0, phaseLabel: L10n.tr(p.1), load: p.2, keys: [], longMinutes: nil, race: i == phases.count - 1)
        }
    }

    static var bars: [PlanWeeksChart.Bar] {
        weeks.map { PlanWeeksChart.Bar(week: $0.week, phase: $0.phase, value: Double(minutes[$0.week - 1]), minutes: minutes[$0.week - 1], done: nil) }
    }

    static var template: TrainingPlans.Template {
        TrainingPlans.Template(id: "run-half", sport: "run", name: L10n.tr("Půlmaraton, 13 týdnů"), goal: L10n.tr("Doběhni s rezervou, nebo zaběhni čas"),
                               description: "", level: "intermediate", weeksCount: 13, days: [4, 5],
                               race: TrainingPlans.Race(km: 21.1, options: nil), weeks: weeks)
    }

    /// The plan running, on track (checked on Monday).
    static var active: TrainingPlans.Active? {
        // Its 13 weeks, so the plan's chart and phases are drawn (the Gemini review: they were empty).
        let weekList = weeks.map { w in
            #"{"week":\#(w.week),"phase":"\#(w.phase)","phaseLabel":"\#(w.phaseLabel)","load":\#(w.load),"keys":[],"longMinutes":null,"race":\#(w.race)}"#
        }.joined(separator: ",")
        let half = #"{"id":"run-half","sport":"run","name":"Půlmaraton","goal":"","description":"","level":"intermediate","weeksCount":13,"days":[4,5],"race":{"km":21.1,"options":null},"weeks":[\#(weekList)]}"#
        let json = #"{"id":9,"templateId":"run-half","name":"\#(L10n.tr("Půlmaraton"))","startDate":"\#(start)","raceDate":"\#(end)","raceKm":21.1,"week":3,"weeksCount":13,"phaseLabel":"\#(L10n.tr("Základ"))","started":true,"paused":false,"shiftedWeeks":0,"returning":false,"target":6300,"race":{"km":21.1,"estimate":6400,"estimateStart":6570,"target":6300,"goalPace":299,"verdict":"real","history":[{"week":1,"seconds":6570},{"week":3,"seconds":6400}],"projected":6290,"status":"on_track","badge":"\#(L10n.tr("Podle plánu"))","weeksLeft":10,"checked":"2026-10-05","paces":{"race":299,"threshold":287,"thresholdBefore":292,"easy":[340,370]}},"template":\#(half)}"#
        return try? JSONDecoder().decode(TrainingPlans.Active.self, from: Data(json.utf8))
    }
}

/// The plan before it starts (the mockup's "start"): the plan, its numbers and
/// weeks, its dates and goal, and Start plan tapped.
private struct ProDemoStart: View {
    /// Seconds since it came in.
    let t: Double

    var body: some View {
        let tap = ProDemo.tap(t, 1.8)
        let started = t > 2.0
        ZStack(alignment: .bottom) {
            ScreenBackground(glow: Palette.Glow.training)
            VStack(alignment: .leading, spacing: 0) {
                DemoTopBar(title: "Začít plán", info: false)
                ProDemoStartContent().equatable().padding(.horizontal, 20).padding(.top, 22)
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                Image(systemName: started ? "checkmark" : "flag")
                Text(verbatim: L10n.tr(started ? "Spuštěno" : "Začít plán"))
            }
            .font(Typo.bodyStrong).foregroundStyle(started ? Palette.ink : Palette.onButton)
            .frame(maxWidth: .infinity).frame(height: 50)
            .background(started ? Palette.track : Palette.button, in: Capsule())
            .overlay { Capsule().fill(Palette.ink.opacity(0.14 * tap.light)) }
            .scaleEffect(tap.scale)
            .padding(.horizontal, 20).padding(.bottom, 40)
        }
        .frame(width: 390, height: 844)
    }
}

private struct ProDemoStartContent: View, Equatable {
    var body: some View {
        let template = ProDemoPlan.template
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: template.name).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                .frame(maxWidth: .infinity)
            Text(verbatim: template.goal).font(Typo.small).foregroundStyle(Palette.muted).frame(maxWidth: .infinity).padding(.top, 2)
            HStack(alignment: .top) {
                stat(L10n.tr("Tréninky"), "68")
                Spacer()
                stat(L10n.tr("Týdně"), Fmt.duration(390))
                Spacer()
                stat(L10n.tr("Konec"), Fmt.dayMonthShort(ProDemoPlan.end))
            }
            .padding(16).cardSurface(cornerRadius: 22).padding(.top, 16)
            SectionLabel(text: "Týdny").padding(.top, 22).padding(.leading, 4)
            Card {
                PlanWeeksChart(bars: ProDemoPlan.bars)
                PlanLegend(weeks: template.weeks)
            }
            .padding(.top, 8)
            SettingsGroup(title: L10n.tr("Termíny a cíl")) {
                row(L10n.tr("Začátek"), Fmt.weekdayDayMonth(ProDemoPlan.start))
                SettingsDivider()
                row(L10n.tr("Den závodu"), Fmt.weekdayDayMonth(ProDemoPlan.end))
                SettingsDivider()
                row(L10n.tr("Cílový čas"), "1:45:00")
            }
            .padding(.top, 22)
        }
        .environment(\.fullTypeSize, nil)
    }

    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: label).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(verbatim: value).font(Typo.number(24)).foregroundStyle(Palette.ink).lineLimit(1)
        }
    }

    private func row(_ name: String, _ value: String) -> some View {
        HStack {
            Text(verbatim: name).font(.body).foregroundStyle(Palette.ink)
            Spacer()
            Text(verbatim: value).font(.body).foregroundStyle(Palette.muted).lineLimit(1)
        }
        .padding(.horizontal, 16).frame(minHeight: 48)
    }
}

/// Screens that only come and stay as they are: built once, not on each frame
/// of the clock (Petr's recording 2026-12-10: rebuilding them made it stutter).
private struct ProDemoStill: View, Equatable {
    enum Page { case prun, training, food, foodLunch }
    let page: Page

    var body: some View {
        ZStack(alignment: .top) {
            switch page {
            case .prun:
                ScreenBackground(glow: Palette.Glow.training)
                VStack(alignment: .leading, spacing: 0) {
                    DemoTopBar(title: "Plán")
                    if let active = ProDemoPlan.active {
                        NavigationStack {
                            ActivePlanContent(active: active, preview: nil, week: nil, editGoal: {})
                                .padding(.horizontal, 20)
                                .frame(maxHeight: .infinity, alignment: .top)
                                .toolbar(.hidden, for: .navigationBar)
                        }
                        .padding(.top, 8)
                    }
                }
            case .training:
                ScreenBackground(glow: Palette.Glow.training)
                TrainingContent(training: DemoData.trainingWithHalf).padding(.top, 54)
            case .food, .foodLunch:
                ScreenBackground(glow: Palette.Glow.food)
                FoodContent(food: page == .food ? DemoData.food : DemoData.foodAfterLunch).padding(.top, 54)
            }
        }
        .frame(width: 390, height: 844, alignment: .top)
        .clipped()
    }
}

/// The camera rising over the chat, the plate in it and the shutter's flash.
private struct ProDemoCamera: View {
    let t: Double

    var body: some View {
        // The flash at 750 ms: up to half white and gone in 300 ms.
        let f = (t - 0.75) / 0.3
        let flash = f <= 0 || f >= 1 ? 0 : (f < 0.3 ? 0.5 * f / 0.3 : 0.5 * (1 - (f - 0.3) / 0.7))
        ZStack {
            Color.black
            VStack(spacing: 0) {
                HStack {
                    Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.16), in: Circle())
                    Spacer()
                    Text(verbatim: L10n.tr("Vyfotit jídlo").uppercased(with: Fmt.locale)).font(.caption.weight(.semibold)).tracking(2.4)
                    Spacer()
                    Image(systemName: "bolt.fill").frame(width: 40, height: 40).background(.white.opacity(0.16), in: Circle())
                }
                .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                .padding(.horizontal, 18).padding(.top, 58)
                ZStack(alignment: .bottom) {
                    Image("ProDemoMeal").resizable().scaledToFill()
                        .frame(width: 390, height: 500).clipped()
                    Text("Dej celý talíř do záběru").font(.system(size: 15, weight: .medium)).foregroundStyle(.white)
                        .shadow(color: .black.opacity(0.5), radius: 4).padding(.bottom, 18)
                }
                .padding(.top, 16)
                Spacer()
                HStack {
                    Label(L10n.tr("Galerie"), systemImage: "photo").font(.system(size: 14, weight: .medium)).foregroundStyle(.white)
                        .padding(.horizontal, 14).frame(height: 40).background(.white.opacity(0.16), in: Capsule())
                    Spacer()
                }
                .overlay {
                    ZStack {
                        Circle().strokeBorder(.white, lineWidth: 4).frame(width: 76, height: 76)
                        Circle().fill(.white).frame(width: 62, height: 62).scaleEffect(t > 0.6 && t < 0.9 ? 0.9 : 1)
                    }
                }
                .padding(.horizontal, 24).padding(.bottom, 60)
            }
            Color.white.opacity(flash)
        }
        .frame(width: 390, height: 844)
    }
}

/// What the photo found (the mockup's "photo"), and Add tapped.
private struct ProDemoPhoto: View {
    let t: Double

    private static var items: [(String, String, Int)] {
        [(L10n.tr("Kuřecí prsa, grilovaná"), "150 g", 250), (L10n.tr("Rýže, vařená"), "180 g", 230), (L10n.tr("Dušená zelenina"), "120 g", 60)]
    }

    var body: some View {
        let tap = ProDemo.tap(t, 1.55)
        let added = t > 1.75
        ZStack(alignment: .top) {
            Palette.background
            VStack(alignment: .leading, spacing: 0) {
                Image(systemName: "chevron.left").font(.system(size: 15, weight: .semibold)).foregroundStyle(Palette.ink)
                    .frame(width: 40, height: 40).background(Palette.card, in: Circle())
                    .padding(.top, 58)
                Text("Z fotky").font(Typo.caption.weight(.medium)).foregroundStyle(Palette.muted).textCase(.uppercase)
                    .padding(.top, 22).modifier(Rise(t: t, start: 0.1))
                VStack(spacing: 0) {
                    ForEach(Self.items.indices, id: \.self) { i in
                        let item = Self.items[i]
                        if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                        HStack(alignment: .firstTextBaseline) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: item.0).font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                                Text(verbatim: item.1).font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                            Spacer()
                            Text(verbatim: String(item.2)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                            Text("kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        .padding(.vertical, 12)
                        .modifier(Rise(t: t, start: 0.2 + Double(i) * 0.08))
                    }
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    Label("Přidat položku", systemImage: "plus").font(Typo.bodyStrong).foregroundStyle(Palette.green)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 12)
                }
                .padding(.top, 10)
                HStack(alignment: .firstTextBaseline) {
                    Text("Celkem").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    Spacer()
                    Text(verbatim: "540").font(Typo.number(28)).foregroundStyle(Palette.ink)
                    Text("kcal").font(Typo.caption).foregroundStyle(Palette.muted)
                }
                .padding(.top, 14).modifier(Rise(t: t, start: 0.5))
                Text("Množství jsou odhad z fotky. Omáčky a olej jsou nejméně přesné.")
                    .font(Typo.caption).foregroundStyle(Palette.amber).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                Label(L10n.tr("Oběd"), systemImage: "chevron.down").labelStyle(TrailingIconLabel())
                    .font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 12).frame(height: 30).background(Palette.card, in: Capsule()).padding(.top, 16)
                HStack(spacing: 6) {
                    if added { Image(systemName: "checkmark") }
                    Text(verbatim: L10n.tr(added ? "Přidáno" : "Přidat k obědu"))
                }
                .font(Typo.bodyStrong).foregroundStyle(added ? Palette.ink : Palette.onButton)
                .frame(maxWidth: .infinity).frame(height: 50)
                .background(added ? Palette.greenSoft : Palette.button, in: Capsule())
                .overlay { Capsule().fill(Palette.ink.opacity(0.14 * tap.light)) }
                .scaleEffect(tap.scale)
                .padding(.top, 16)
            }
            .padding(.horizontal, 24)
        }
        .frame(width: 390, height: 844)
        .environment(\.fullTypeSize, nil)
    }
}

/// "Oběd ⌄": the text, then the chevron.
private struct TrailingIconLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) { configuration.title; configuration.icon.imageScale(.small) }
    }
}

/// Aurin Age on the sample day, scrolled `scrolled` (0 to 1) of the way down.
private struct ProDemoAge: View {
    let scrolled: Double
    @State private var height: CGFloat = 844

    var body: some View {
        ZStack(alignment: .top) {
            ScreenBackground(glow: Palette.Glow.health)
            ProDemoAgeContent().equatable()
                .fixedSize(horizontal: false, vertical: true)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
                .offset(y: -max(0, height - 844) * scrolled)
        }
        .frame(width: 390, height: 844, alignment: .top)
        .clipped()
    }
}

private struct ProDemoAgeContent: View, Equatable {
    var body: some View {
        VStack(spacing: 0) {
            Text(verbatim: L10n.tr("Zdraví").uppercased(with: Fmt.locale))
                .font(.caption.weight(.semibold)).tracking(2.4).foregroundStyle(Palette.ink)
                .padding(.top, 70)
            ProAgeSample().padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 40)
        }
    }
}

// MARK: - The small screens of the end

/// The screen a mini is made of at the end, before it turns into its row's icon.
struct ProDemoMiniScreen: View {
    let mini: ProDemo.Mini

    var body: some View {
        switch mini {
        case .coach: ProDemoScreen(time: ProDemo.key(0) + 1.0)
        case .start: ProDemoScreen(time: ProDemo.key(0) + 1.25 + 0.6)
        case .photo: ProDemoScreen(time: ProDemo.length(0) + ProDemo.key(1) + 1.3 + 0.9)
        case .age: ProDemoScreen(time: ProDemo.length(0) + ProDemo.length(1) + ProDemo.key(2) + 1.2)
        }
    }
}
