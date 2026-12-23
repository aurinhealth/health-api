import SwiftUI

/// The plate loader's own parts (the rest in WatchShared/PlateLoad.swift).
extension PlateLoad {
    /// The gym trained at now (Training mode sets it): its plates and bars.
    @MainActor static var here: GymPlace?

    /// The plates there are in the chosen unit: the gym's own when it has a list.
    @MainActor static var sizes: [Double] {
        let all = Units.imperial ? lbSizes : kgSizes
        let own = Units.imperial ? here?.plates?.lb : here?.plates?.kg
        let kept = all.filter { own?.contains($0) ?? true }
        return kept.isEmpty ? all : kept
    }

    /// "25 + 5" per side when the plates make the weight exactly (the chip under the sets).
    static func perSide(_ total: Double, bar: Double, sizes: [Double] = kgSizes) -> String? {
        exact(total, bar: bar, sizes: sizes)?.map(text).joined(separator: " + ")
    }

    /// A weight already in the chosen unit, in the app's decimal mark: "2,5", "45".
    static func text(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0...2)).grouping(.never).locale(Fmt.locale))
    }

    /// A pound plate drawn as the kilo plate of its place (45 lb as 25 kg).
    static func look(_ plate: Double) -> Double {
        guard Units.imperial else { return plate }
        return [45: 25, 35: 20, 25: 15, 10: 10, 5: 5, 2.5: 2.5][plate] ?? 1.25
    }
}

/// What the plates go on: a bar of its own weight, or a plate-loaded machine
/// where only the plates count.
enum PlateBar: Hashable {
    case barbell, womens, ez, trap, smith, none, machine
    /// "Jiná váha…": a bar of the athlete's own, kept in kg.
    case custom(Double)

    static let menu: [PlateBar] = [.barbell, .womens, .ez, .trap, .smith, .none]

    /// The menu at this gym: its bars when it has a list (Bez tyče always).
    @MainActor static var shown: [PlateBar] {
        guard let bars = PlateLoad.here?.bars else { return menu }
        return menu.filter { $0 == PlateBar.none || bars.contains($0.id) }
    }
    /// Stations of plate-loaded machines: the plates on both sides are the weight.
    static let machines: Set<String> = ["pivot_leg_press", "pendulum_squat", "hack_squat", "t_bar_row", "plate_loaded_row", "belt_squat"]
    /// Of those, the ones with a single sleeve: a plate counts once, not as a pair.
    static let oneSided: Set<String> = ["t_bar_row"]

    /// The bar's weight in the chosen unit (a 20 kg bar is 45 lb).
    var weight: Double {
        let lb = Units.imperial
        switch self {
        case .barbell: return lb ? 45 : 20
        case .womens: return lb ? 35 : 15
        case .ez: return lb ? 25 : 10
        case .trap: return lb ? 55 : 25
        case .smith: return lb ? 35 : 15
        case .none, .machine: return 0
        case .custom(let kg): return LiftWeight.shownValue(kg)
        }
    }

    var name: String {
        switch self {
        case .barbell: return L10n.tr("Olympijská osa")
        case .womens: return L10n.tr("Dámská osa")
        case .ez: return L10n.tr("EZ osa")
        case .trap: return L10n.tr("Trap bar")
        case .smith: return L10n.tr("Smith stroj")
        case .none: return L10n.tr("Bez tyče")
        case .machine: return L10n.tr("Stroj na kotouče")
        case .custom: return L10n.tr("Vlastní osa")
        }
    }

    /// "Osa 20 kg" on the pill under the plates.
    var label: String {
        switch self {
        case .none, .machine: return name
        default: return name + " " + PlateLoad.text(weight) + " " + Units.weightUnit
        }
    }

    /// The usual bars of the catalog's lifts, as Training mode last loaded it:
    /// the watch's rest shows the plates with them (WatchGymBridge).
    @MainActor static var known: [String: PlateBar] = [:]

    /// The bar an exercise is done with, from its stations; nil when no plates go on it.
    static func usual(_ stations: [String]) -> PlateBar? {
        let have = Set(stations)
        if have.contains("trap_bar") { return .trap }
        if have.contains("ez_bar") { return .ez }
        if have.contains("smith_machine") { return .smith }
        if !have.isDisjoint(with: machines) { return .machine }
        if have.contains("barbells") {
            // The one bar the first loader kept for every exercise.
            switch UserDefaults.standard.object(forKey: "plateBarKg") as? Double {
            case 15: return .womens
            case 10: return .ez
            case 0: return PlateBar.none
            default: return .barbell
            }
        }
        return nil
    }

    // MARK: Pegs of a plate-loaded machine

    private static let pegsKey = "platePegs"

    /// A machine with one peg: a plate counts once. As chosen for the exercise
    /// in the weight sheet, else by the machine's kind (a T-bar row).
    static func onePeg(_ exercise: String, stations: [String]) -> Bool {
        if let pegs = (UserDefaults.standard.dictionary(forKey: pegsKey) as? [String: Int])?[exercise] { return pegs == 1 }
        return !oneSided.isDisjoint(with: stations)
    }

    static func savePegs(_ pegs: Int, for exercise: String) {
        var all = UserDefaults.standard.dictionary(forKey: pegsKey) as? [String: Int] ?? [:]
        all[exercise] = pegs
        UserDefaults.standard.set(all, forKey: pegsKey)
    }

    // MARK: Kept for each exercise

    private static let key = "plateBars"

    static func saved(_ exercise: String) -> PlateBar? {
        (UserDefaults.standard.dictionary(forKey: key) as? [String: String])?[exercise].flatMap(PlateBar.init(id:))
    }

    static func save(_ bar: PlateBar, for exercise: String) {
        var all = UserDefaults.standard.dictionary(forKey: key) as? [String: String] ?? [:]
        all[exercise] = bar.id
        UserDefaults.standard.set(all, forKey: key)
    }

    var id: String {
        switch self {
        case .barbell: return "barbell"
        case .womens: return "womens"
        case .ez: return "ez"
        case .trap: return "trap"
        case .smith: return "smith"
        case .none: return "none"
        case .machine: return "machine"
        case .custom(let kg): return "custom:" + GymCoach.kgText(kg)
        }
    }

    init?(id: String) {
        switch id {
        case "barbell": self = .barbell
        case "womens": self = .womens
        case "ez": self = .ez
        case "trap": self = .trap
        case "smith": self = .smith
        case "none": self = .none
        case "machine": self = .machine
        default:
            guard id.hasPrefix("custom:"), let kg = Double(id.dropFirst(7)), kg >= 0 else { return nil }
            self = .custom(kg)
        }
    }
}

/// The set whose weight is loaded on the bar.
struct PlateTarget: Identifiable {
    let id: Int
    let exercise: String
    let title: String
    let kg: Double?
    /// The bar the exercise is done with, unless the athlete chose another.
    let usual: PlateBar
    /// A machine: true while it uses a weight stack, false plates; nil a bar.
    var stack: Bool? = nil
    /// A machine with one sleeve (a T-bar row): a plate counts once.
    var oneSide = false
    /// The catalog's stations of the exercise: which machine to draw.
    var stations: [String] = []
    /// Dumbbells, a kettlebell or a ball instead of plates, and what the rack has.
    var hand: HandWeight? = nil
    var rack: [Double] = []
}

extension GearScene.Kind {
    /// The photo for a bar, or for the plate-loaded machine of these stations.
    init(_ bar: PlateBar, stations: [String]) {
        let machines: [(String, GearScene.Kind)] = [("hack_squat", .hackSquat), ("pivot_leg_press", .legPress), ("pendulum_squat", .pendulum),
                                                    ("t_bar_row", .tBarRow), ("plate_loaded_row", .plateRow), ("belt_squat", .beltSquat)]
        switch bar {
        case .barbell, .womens, .custom: self = .barbell
        case .ez: self = .ez
        case .trap: self = .trap
        case .smith: self = .smith
        case .none where stations.contains("landmine"): self = .landmine
        case .none, .machine: self = machines.first { stations.contains($0.0) }?.1 ?? .machine
        }
    }
}

/// Tapping the weight of a set done with plates (a bar or a plate-loaded
/// machine): the bar loaded with its weight, a tap on a plate below puts a
/// pair on, "Sundat vnější" takes the outer one off (in pounds also a tap on
/// the drawn plate). Weights here are in the
/// chosen unit; what comes back is kg.
struct PlateLoaderSheet: View {
    let title: String
    let exercise: String
    let startKg: Double?
    let usual: PlateBar
    /// "This machine uses" on a machine (WeightStack); nil for a bar.
    var stack: Binding<Bool>? = nil
    /// A machine with one peg: a plate counts once, not as a pair (PlateBar.onePeg).
    var oneSide = false
    var stations: [String] = []
    let done: (Double) -> Void
    @Environment(\.dismiss) private var dismiss
    /// One peg or two on this machine: its own property, changed here.
    @State private var onePeg: Bool
    /// A weight typed in that the plates don't make exactly: it is what counts.
    @State private var typed: Double?
    /// The number keys are open with this text; the load before them, for Cancel.
    @State private var typing: String?
    @State private var before: (plates: [Double], typed: Double?) = ([], nil)
    @State private var bar: PlateBar
    @State private var plates: [Double] = []
    @State private var askingBar = false
    @State private var barTyped = ""

    init(title: String, exercise: String, startKg: Double?, usual: PlateBar, stack: Binding<Bool>? = nil, oneSide: Bool = false, stations: [String] = [], done: @escaping (Double) -> Void) {
        self.oneSide = oneSide
        self.stations = stations
        self.title = title
        self.exercise = exercise
        self.startKg = startKg
        self.usual = usual
        self.stack = stack
        self.done = done
        _onePeg = State(initialValue: oneSide)
        // Loaded from the start, so the number does not count up as the sheet opens.
        let bar = PlateBar.saved(exercise) ?? usual
        let single = oneSide && bar == .machine
        let start = startKg.map(LiftWeight.shownValue) ?? bar.weight
        let plates = PlateLoad.plates(for: single ? start * 2 : start, bar: bar.weight, sizes: PlateLoad.sizes)
        let made = single ? plates.reduce(0, +) : PlateLoad.total(plates, bar: bar.weight)
        _bar = State(initialValue: bar)
        _plates = State(initialValue: plates)
        // A weight the plates can't make (typed in before) stays as it is.
        if startKg != nil, abs(made - start) >= 0.01 { _typed = State(initialValue: start) }
    }

    private var total: Double { typed ?? sum(plates, on: bar) }

    /// One peg only on the machine itself, not on a bar picked instead.
    private func single(_ bar: PlateBar) -> Bool { onePeg && bar == .machine }
    private func sum(_ plates: [Double], on bar: PlateBar) -> Double {
        single(bar) ? plates.reduce(0, +) : PlateLoad.total(plates, bar: bar.weight)
    }
    private func loading(_ weight: Double, on bar: PlateBar) -> [Double] {
        PlateLoad.plates(for: single(bar) ? weight * 2 : weight, bar: bar.weight, sizes: sizes)
    }
    private var sizes: [Double] { PlateLoad.sizes }

    var body: some View {
        VStack(spacing: 0) {
            WeightSheetHead(title: title) { finish() }
            if let stack, typing == nil { MachineUsesPicker(stack: stack) }
            WeightReadout(text: typing ?? PlateLoad.text(total), unit: Units.weightUnit, line: summary, typing: typing != nil) {
                guard typing == nil else { return }
                before = (plates, typed)
                typing = PlateLoad.text(total)
            }
            gear.frame(minHeight: 90, maxHeight: typing == nil ? 235 : 144).padding(.horizontal, -17)
            if let text = typing {
                WeightKeypad(text: Binding(get: { text }, set: { typing = $0; load($0) }), cancel: {
                    (plates, typed) = before
                    typing = nil
                }, use: { typing = nil })
                    .padding(.top, 8)
            } else {
                adding
                barPills.padding(.top, 14)
            }
            Spacer(minLength: 0)
        }
        .weightSheet(typing: typing != nil)
        .onChange(of: bar) { old, new in
            // A lighter or heavier bar keeps the weight where the plates can.
            plates = loading(sum(plates, on: old), on: new)
            typed = nil
            PlateBar.save(new, for: exercise)
        }
        .alert("Váha tyče", isPresented: $askingBar) {
            TextField(Units.weightUnit, text: $barTyped).keyboardType(.decimalPad)
            Button("Zrušit", role: .cancel) {}
            Button("Uložit") {
                if let kg = LiftWeight.number(LiftWeight.kgText(barTyped)), kg >= 0 { bar = .custom(kg) }
            }
        }
    }

    /// A number typed: the nearest the plates make, and the number itself when they can't make it.
    private func load(_ text: String) {
        // All deleted: the weight from before the keys, not what was left of the number.
        guard let weight = LiftWeight.number(text), weight >= 0 else {
            (plates, typed) = before
            return
        }
        plates = loading(weight, on: bar)
        typed = abs(sum(plates, on: bar) - weight) < 0.01 ? nil : weight
    }

    /// The photographed bar or machine. Its plates carry kilo numbers, so in
    /// pounds the drawn bar with the pound plates stays.
    @ViewBuilder private var gear: some View {
        if Units.imperial {
            barView.scaleEffect(typing == nil ? 1 : 0.7).frame(height: typing == nil ? 200 : 140)
        } else {
            GearSceneView(kind: GearScene.Kind(bar, stations: stations), plates: plates)
                .mask {
                    LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.09),
                                           .init(color: .black, location: 0.9), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom)
                }
        }
    }

    private var adding: some View {
        VStack(spacing: 2) {
            HStack(spacing: 16) {
                Text("Přidat kotouče").font(.subheadline)
                Spacer(minLength: 8)
                Button { withMotion(.snappy) { typed = nil; plates = [] } } label: {
                    Text(verbatim: L10n.pick("Vyčistit", "Clear")).frame(minHeight: 44).contentShape(Rectangle())
                }
                // The outer plate comes off first, as on the bar.
                Button { withMotion(.snappy) { typed = nil; _ = plates.popLast() } } label: {
                    Text("Sundat vnější").frame(minHeight: 44).contentShape(Rectangle())
                }
            }
            .font(.footnote).foregroundStyle(WeightLook.muted).lineLimit(1).minimumScaleFactor(0.8)
            .frame(minHeight: 44)
            .disabled(plates.isEmpty)
            HStack(alignment: .top, spacing: 0) {
                ForEach(sizes, id: \.self) { disc($0).frame(maxWidth: .infinity) }
            }
            .padding(.horizontal, -4)
        }
    }

    /// "25 + 5 na stranu + tyč 20 kg", "25 + 25 na stranu, jen kotouče".
    private var summary: String {
        let side = plates.map(PlateLoad.text).joined(separator: " + ")
        let barText = PlateLoad.text(bar.weight)
        if plates.isEmpty { return bar.weight > 0 ? L10n.f("Prázdná tyč %@ %@", barText, Units.weightUnit) : L10n.tr("Bez kotoučů") }
        if typed != nil { return L10n.tr("Zadáno číslem, kotouče ho přesně nesloží") }
        if single(bar) { return L10n.f("%@, jedna strana, jen kotouče", side) }
        if bar == .machine { return L10n.f("%@ na stranu, jen kotouče", side) }
        return bar.weight > 0 ? L10n.f("%@ na stranu + tyč %@ %@", side, barText, Units.weightUnit) : L10n.f("%@ na stranu", side)
    }

    // MARK: The bar

    private var barView: some View {
        ZStack(alignment: .leading) {
            RoundedRectangle(cornerRadius: 6, style: .continuous).fill(Self.metal)
                .frame(height: 24).padding(.leading, 106).padding(.trailing, 20)
            HStack(spacing: 2) {
                if bar == .machine {
                    Text("Stroj")
                        .font(.footnote.weight(.semibold)).foregroundStyle(.white)
                        .frame(width: 96, height: 120)
                        .background { UnevenRoundedRectangle(cornerRadii: .init(bottomTrailing: 10, topTrailing: 10), style: .continuous).fill(Self.fill(1.25)) }
                        .overlay { UnevenRoundedRectangle(cornerRadii: .init(bottomTrailing: 10, topTrailing: 10), style: .continuous).stroke(Self.line(1.25), lineWidth: 1.5) }
                } else if bar.weight > 0 {
                    Text(verbatim: barMark)
                        .font(.footnote.weight(.semibold)).foregroundStyle(.white)
                        .frame(width: 96, height: 24)
                        .background { UnevenRoundedRectangle(cornerRadii: .init(bottomTrailing: 6, topTrailing: 6), style: .continuous).fill(Self.fill(1.25)) }
                        .overlay { UnevenRoundedRectangle(cornerRadii: .init(bottomTrailing: 6, topTrailing: 6), style: .continuous).stroke(Self.line(1.25), lineWidth: 1.5) }
                } else {
                    Rectangle().fill(Self.metal).frame(width: 96, height: 14)
                }
                RoundedRectangle(cornerRadius: 4, style: .continuous).fill(Self.metal).frame(width: 14, height: 44)
                ForEach(Array(plates.enumerated()), id: \.offset) { offset, plate in
                    Button {
                        withMotion(.snappy) { typed = nil; _ = plates.remove(at: offset) }
                    } label: {
                        plateShape(plate)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.f("Sundat kotouč %@ %@", PlateLoad.text(plate), Units.weightUnit))
                    .motionTransition(.move(edge: .trailing).combined(with: .opacity))
                }
            }
        }
        .frame(height: 200)
        .clipped()
    }

    /// "20" on a bar, "EZ 10" on an EZ bar.
    private var barMark: String {
        let value = PlateLoad.text(bar.weight)
        switch bar {
        case .ez: return "EZ " + value
        case .trap: return "Trap " + value
        default: return value
        }
    }

    private func plateShape(_ plate: Double) -> some View {
        let shape = RoundedRectangle(cornerRadius: 8, style: .continuous)
        let look = PlateLoad.look(plate)
        return Text(verbatim: PlateLoad.text(plate))
            .font(.system(size: plate >= 10 ? 13 : 12, weight: .semibold)).foregroundStyle(.white)
            .lineLimit(1).minimumScaleFactor(0.6)
            .frame(width: Self.width(look), height: Self.height(look))
            .background(shape.fill(Self.fill(look)))
            .overlay(shape.inset(by: 2).stroke(Color.white.opacity(0.22), lineWidth: 1.5))
            .overlay(shape.stroke(Self.line(look), lineWidth: 1.5))
            .contentShape(shape)
    }

    // MARK: Adding plates

    private func disc(_ plate: Double) -> some View {
        let count = plates.filter { $0 == plate }.count
        return Button {
            withMotion(.snappy) { typed = nil; plates = PlateLoad.adding(plate, to: plates) }
        } label: {
            VStack(spacing: 5) {
                Group {
                    if Units.imperial {
                        Circle().fill(Self.fill(PlateLoad.look(plate))).overlay { Circle().stroke(Self.line(PlateLoad.look(plate)), lineWidth: 1.5) }
                    } else {
                        GearPlateFace(kg: plate)
                    }
                }
                .frame(width: 46, height: 46)
                .overlay(alignment: .topTrailing) {
                    if count > 0 {
                        Text(verbatim: "×\(count)").scaledFont(12, weight: .bold, cap: .denseCap).foregroundStyle(Color.black)
                            .padding(.horizontal, 3).frame(minWidth: 21, minHeight: 21)
                            .background(WeightLook.ink, in: Capsule())
                            .offset(x: 4, y: -6)
                    }
                }
                Text(verbatim: PlateLoad.text(plate)).scaledFont(18, weight: .medium, cap: .denseCap).foregroundStyle(WeightLook.ink)
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.top, 6).frame(maxWidth: .infinity, minHeight: 80).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.impact(weight: .light), trigger: count)
        .accessibilityLabel(L10n.f("Přidat kotouč %@ %@", PlateLoad.text(plate), Units.weightUnit))
        .accessibilityValue(count > 0 ? (single(bar) ? "×\(count)" : L10n.f("%@ na stranu", String(count))) : "")
    }

    /// The bars there are, the machine for a plate-loaded one, and a bar of one's own.
    private var choices: [PlateBar] {
        var list = PlateBar.shown
        // A bar this gym's list leaves out stays while it is the one on.
        if !list.contains(bar), PlateBar.menu.contains(bar) { list.insert(bar, at: 0) }
        if usual == .machine || bar == .machine { list.append(.machine) }
        if case .custom = bar { list.append(bar) }
        return list
    }

    /// The bars that go with the exercise in one tap (a machine: its pegs), the others in a menu.
    private var barPills: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: bar == .machine ? L10n.tr("Kolíky") : L10n.tr("Tyč")).font(.subheadline)
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    if bar == .machine {
                        WeightPill(text: L10n.tr("Jeden kolík"), picked: onePeg) { setPegs(one: true) }
                        WeightPill(text: L10n.tr("Dva kolíky"), picked: !onePeg) { setPegs(one: false) }
                    } else {
                        ForEach(near, id: \.self) { choice in WeightPill(text: choice.label, picked: choice == bar) { bar = choice } }
                    }
                    otherBars
                }
            }
            .scrollIndicators(.hidden)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// A curl's EZ bar beside the straight ones; a trap bar and a Smith machine alone. The bar on is always there.
    private var near: [PlateBar] {
        let list: [PlateBar] = usual == .trap || usual == .smith ? [usual] : usual == .ez ? [.ez, .barbell, .womens] : [.barbell, .womens]
        let there = list.filter { choices.contains($0) }
        return there.contains(bar) ? there : there + [bar]
    }

    private var otherBars: some View {
        Menu {
            Picker("Tyč", selection: $bar) {
                ForEach(choices, id: \.self) { choice in
                    switch choice {
                    case .none, .machine: Text(choice.name).tag(choice)
                    default: Text(choice.name + ", " + PlateLoad.text(choice.weight) + " " + Units.weightUnit).tag(choice)
                    }
                }
            }
            Button("Jiná váha…") {
                barTyped = bar.weight > 0 ? PlateLoad.text(bar.weight) : ""
                askingBar = true
            }
        } label: {
            Image(systemName: "ellipsis").font(.callout).foregroundStyle(WeightLook.muted)
                .frame(width: 48, height: 44).background(WeightLook.pill, in: Capsule())
                .overlay { Capsule().strokeBorder(WeightLook.edge, lineWidth: 1).allowsHitTesting(false) }
                .contentShape(Capsule())
        }
        .accessibilityLabel(L10n.pick("Další tyče", "More bars"))
    }

    /// How many sleeves the machine has, kept for the exercise. The plates on
    /// the peg stay as they are; the total follows the pegs.
    private func setPegs(one: Bool) {
        onePeg = one
        typed = nil
        PlateBar.savePegs(one ? 1 : 2, for: exercise)
    }

    private func finish() {
        let shown = PlateLoad.text(total)
        // Back in kg: 225 lb is 102.06 kg, shown again as 225 lb.
        if let kg = LiftWeight.number(LiftWeight.kgText(shown.replacingOccurrences(of: ",", with: "."))) { done(kg) }
        dismiss()
    }

    // MARK: Colours and sizes

    static let metal = Color(light: 0xBDB7AC, dark: 0x5E615F)

    static func fill(_ plate: Double) -> Color {
        switch plate {
        case 25: Color(light: 0xC98A7C, dark: 0xC98A7C)
        case 20: Color(light: 0x7E8DB5, dark: 0x7E8DB5)
        case 15: Color(light: 0xB39A5E, dark: 0xB39A5E)
        case 10: Color(light: 0x8AA58C, dark: 0x8AA58C)
        case 5: Color(light: 0xAEB2B9, dark: 0xAEB2B9)
        case 2.5: Color(light: 0x85817B, dark: 0x85817B)
        default: Color(light: 0xA8A39B, dark: 0xA8A39B)
        }
    }

    /// The outline: darker than the plate in light mode, lit in dark mode.
    static func line(_ plate: Double) -> Color {
        switch plate {
        case 25: Color(light: 0xA86A5C, dark: 0xE2AFA3)
        case 20: Color(light: 0x5F6F98, dark: 0xAAB7DA)
        case 15: Color(light: 0x937A40, dark: 0xD8C08A)
        case 10: Color(light: 0x6A866D, dark: 0xB5CDB6)
        case 5: Color(light: 0x8E939B, dark: 0xD2D5DA)
        case 2.5: Color(light: 0x66625C, dark: 0xAFAAA2)
        default: Color(light: 0x88837B, dark: 0xCBC6BE)
        }
    }

    static func height(_ plate: Double) -> CGFloat {
        let heights: [Double: CGFloat] = [25: 184, 20: 172, 15: 156, 10: 140, 5: 124, 2.5: 106]
        return heights[plate] ?? 92
    }

    static func width(_ plate: Double) -> CGFloat {
        let widths: [Double: CGFloat] = [25: 36, 20: 36, 15: 34, 10: 34, 5: 32, 2.5: 30]
        return widths[plate] ?? 28
    }
}
