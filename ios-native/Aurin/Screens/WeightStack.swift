import SwiftUI

/// The pin-selected weight stack of a cable or selectorized machine (Režim
/// tréninku concept, Petr 2026-11-15: graphite plates on chrome rods, an amber
/// pin, the number on every plate). Which a machine uses, its step and its
/// small add-on weight are kept per exercise and gym.
enum WeightStack {
    /// Stations whose machines usually carry a pin-selected stack
    /// (src/gym-equipment.js). The assisted pull-up's counterweight is left out:
    /// more weight there makes it easier.
    static let stations: Set<String> = [
        "cables", "lat_pulldown_low_row", "standing_row", "shoulder_press", "multi_flight", "pec_deck",
        "chest_press", "chest_supported_row", "pullover_machine", "biceps_curl_machine", "triceps_machine",
        "leg_extension", "prone_leg_curl", "seated_leg_curl", "adduction_abduction", "hip_thrust",
        "glute_kickback_machine", "calf_raise", "seated_calf_raise",
        "back_extension_machine", "ab_crunch_machine", "torso_rotation_machine"
    ]

    /// An exercise on a stack machine by the catalog (no bar or plate-loaded machine).
    static func usual(_ stations: [String]) -> Bool {
        PlateBar.usual(stations) == nil && !Set(stations).isDisjoint(with: Self.stations)
    }

    /// A machine that may have either: a stack or a plate-loaded one.
    static func machine(_ stations: [String]) -> Bool {
        usual(stations) || PlateBar.usual(stations) == .machine
    }

    // MARK: Kept per exercise and gym

    @MainActor private static func key(_ exercise: String) -> String { (PlateLoad.here?.id ?? "") + "|" + exercise }

    /// The stack (true) or plates (false): as last chosen here, else the catalog's.
    @MainActor static func uses(_ exercise: String, stations: [String]) -> Bool {
        (UserDefaults.standard.dictionary(forKey: "machineUses") as? [String: Bool])?[key(exercise)] ?? usual(stations)
    }

    @MainActor static func setUses(_ stack: Bool, for exercise: String) {
        var all = UserDefaults.standard.dictionary(forKey: "machineUses") as? [String: Bool] ?? [:]
        all[key(exercise)] = stack
        UserDefaults.standard.set(all, forKey: "machineUses")
    }

    /// One machine's stack, in its own unit: the top plate, the step below it
    /// and its small add-on weights (Petr's lb machines: 10, 25, 40 … 70, 85,
    /// 100 and two 2.5 lb add-ons, so 72.5 and 75 too).
    struct Setup: Equatable {
        var first: Double
        var step: Double
        var add: Double = 0
        var adds: Int = 0

        /// The weight with the pin in a plate (0 = the top one) and some add-ons on.
        func weight(_ plate: Int, on: Int) -> Double { first + Double(plate) * step + Double(on) * add }

        /// The pin's plate and the add-ons on for a weight, as near as the stack can.
        func pin(for weight: Double) -> (plate: Int, on: Int) {
            var best = (plate: 0, on: 0), off = Double.infinity
            for on in 0...max(0, add > 0 ? adds : 0) {
                let plate = max(0, Int(((weight - Double(on) * add - first) / step).rounded()))
                let miss = abs(self.weight(plate, on: on) - weight)
                if miss < off - 0.001 { best = (plate, on); off = miss }
            }
            return best
        }
    }

    /// Kept as [step, add-on, top plate, add-on count]; older saves have the first two.
    @MainActor static func settings(_ exercise: String, pounds: Bool) -> Setup {
        let saved = (UserDefaults.standard.dictionary(forKey: "weightStacks") as? [String: [Double]])?[key(exercise) + (pounds ? "|lb" : "|kg")] ?? []
        let step: Double = saved.first ?? (pounds ? 10 : 5)
        let add: Double = saved.count > 1 ? saved[1] : 0
        return Setup(first: saved.count > 2 ? saved[2] : step, step: step, add: add,
                     adds: saved.count > 3 ? Int(saved[3]) : (add > 0 ? 1 : 0))
    }

    @MainActor static func save(_ setup: Setup, for exercise: String, pounds: Bool) {
        var all = UserDefaults.standard.dictionary(forKey: "weightStacks") as? [String: [Double]] ?? [:]
        all[key(exercise) + (pounds ? "|lb" : "|kg")] = [setup.step, setup.add, setup.first, Double(setup.adds)]
        UserDefaults.standard.set(all, forKey: "weightStacks")
    }

    static func steps(pounds: Bool) -> [Double] { pounds ? [5, 7.5, 10, 12.5, 15, 20] : [2.5, 4.5, 5, 7, 10] }
    static func firsts(pounds: Bool) -> [Double] { pounds ? [5, 7.5, 10, 12.5, 15, 20, 25] : [2.5, 4.5, 5, 7, 10] }
    /// Add-on weight and how many: none, one or two.
    static func addOns(pounds: Bool) -> [(add: Double, adds: Int)] {
        var all: [(add: Double, adds: Int)] = [(0, 0)]
        for add: Double in pounds ? [2.5, 5] : [1, 1.25, 2.5] { all += [(add, 1), (add, 2)] }
        return all
    }
}

/// "This machine uses": Weight stack | Plates, on both sheets.
struct MachineUsesPicker: View {
    @Binding var stack: Bool

    var body: some View {
        Group {
            Picker("Tento stroj má", selection: $stack) {
                Text("Závaží s pinem").tag(true)
                Text("Kotouče").tag(false)
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(minHeight: 44)
        }
    }
}

/// Tapping the weight of a set on a stack machine: tap a plate or drag the
/// pin. Weights are in the machine's unit; what comes back is kg.
struct WeightStackSheet: View {
    let title: String
    let exercise: String
    let startKg: Double?
    @Binding var stack: Bool
    let pounds: Bool
    let setPounds: (Bool) -> Void
    let done: (Double) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var setup = WeightStack.Setup(first: 5, step: 5)
    @State private var plate = 0
    @State private var addOn = 0
    @State private var dragFrom: Int?
    /// The number keys are open with this text; the pin before them, for Cancel.
    @State private var typing: String?
    @State private var before = (plate: 0, on: 0)

    private static let rowHeight: CGFloat = 46
    private static let gap: CGFloat = 7

    /// As many plates as the screen has room for, an odd count so the pin sits
    /// in the middle: 9 on a large iPhone, 5 on a small one.
    private static func fitting(_ height: CGFloat) -> Int {
        let rows = Int((height - gap - 24) / (rowHeight + 2))
        return max(3, min(9, rows % 2 == 0 ? rows - 1 : rows))
    }

    private var unit: String { LiftWeight.unit(machineLb: pounds) }
    /// The stack is in pounds: this machine, or the whole app.
    private var inLb: Bool { pounds || Units.imperial }
    private var total: Double { setup.weight(plate, on: addOn) }
    private var count: Int { max(20, plate + 6) }

    var body: some View {
        VStack(spacing: 0) {
            // Dragging the pin is the same move as pulling the sheet down: it
            // closes only here, without keeping the weight.
            WeightSheetHead(title: title, cancel: { dismiss() }) { finish() }
            // Plates are in kilos: a machine in pounds stays on its stack, or the
            // sheet would not open again after the switch.
            if !pounds, typing == nil { MachineUsesPicker(stack: $stack) }
            WeightReadout(text: typing ?? PlateLoad.text(total), unit: unit, line: L10n.pick("Pin na", "Pin at") + " " + PlateLoad.text(setup.weight(plate, on: 0)) + " " + unit
                            + (addOn > 0 ? " + " + PlateLoad.text(Double(addOn) * setup.add) : ""), typing: typing != nil, announces: typing != nil) {
                guard typing == nil else { return }
                before = (plate, addOn)
                typing = PlateLoad.text(total)
            }
            if typing == nil {
                HStack {
                    Text("Závaží s pinem").font(.subheadline)
                    Spacer(minLength: 8)
                    machineMenu
                }
                .frame(minHeight: 44)
                if setup.add > 0, setup.adds > 0 {
                    // No add-on, +2.5, +5: as many as the machine has.
                    Picker("Přídavné závaží", selection: $addOn.animation(.snappy)) {
                        Text("Bez přídavného").tag(0)
                        ForEach(1...setup.adds, id: \.self) { Text(verbatim: "+" + PlateLoad.text(Double($0) * setup.add) + " " + unit).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                    .frame(minHeight: 44)
                }
            }
            GeometryReader { space in
                stackView(shown: Self.fitting(space.size.height)).frame(maxHeight: .infinity)
            }
            .frame(maxHeight: typing == nil ? .infinity : 168)
            .clipped()
            if let text = typing {
                WeightKeypad(text: Binding(get: { text }, set: { typing = $0; pin($0) }), cancel: {
                    (plate, addOn) = (before.plate, before.on)
                    typing = nil
                }, use: { typing = nil })
                    .padding(.top, 8)
            } else {
                Text("Klepni na plotnu nebo posuň pin").font(.footnote).foregroundStyle(WeightLook.muted).padding(.vertical, 12)
            }
        }
        .weightSheet(typing: typing != nil)
        .interactiveDismissDisabled()
        .onAppear { load(start: startKg.flatMap { LiftWeight.number(LiftWeight.shown(GymCoach.kgText($0), machineLb: pounds) ?? "") }) }
        .onChange(of: pounds) { was, now in
            // The same weight in the machine's other unit, as near as its plates can.
            let kg = was ? Units.kgFromPounds(total) : total
            load(start: now ? Units.pounds(kg) : kg)
        }
        .sensoryFeedback(.selection, trigger: plate)
    }

    private func load(start: Double?) {
        setup = WeightStack.settings(exercise, pounds: inLb)
        let pin = setup.pin(for: start ?? setup.first)
        plate = pin.plate
        addOn = pin.on
    }

    /// A number typed: the pin goes to the nearest weight this stack has.
    private func pin(_ text: String) {
        // All deleted: the pin from before the keys.
        guard let weight = LiftWeight.number(text) else {
            (plate, addOn) = (before.plate, before.on)
            return
        }
        let pin = setup.pin(for: weight)
        withMotion(.snappy) { (plate, addOn) = (min(pin.plate, 99), pin.on) }
    }

    // MARK: The stack

    /// The plates around the pin; the ones above it and its own are lifted,
    /// so a gap shows under the pin as on the machine.
    private func stackView(shown: Int) -> some View {
        let first = max(0, min(plate - shown / 2, count - shown))
        return ZStack {
            RoundedRectangle(cornerRadius: 24, style: .continuous).fill(Color(light: 0x141A19, dark: 0x141A19))
            HStack {
                rod
                Spacer()
                rod
            }
            .padding(.horizontal, 70)
            VStack(spacing: 2) {
                ForEach(first..<(first + shown), id: \.self) { index in
                    plateRow(index).padding(.bottom, index == plate ? Self.gap : 0)
                }
            }
            .padding(.horizontal, 24)
        }
        .frame(height: CGFloat(shown) * (Self.rowHeight + 2) + Self.gap + 24)
        .mask {
            LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.08),
                                   .init(color: .black, location: 0.92), .init(color: .clear, location: 1)],
                           startPoint: .top, endPoint: .bottom)
        }
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 8).onChanged { value in
            let from = dragFrom ?? plate
            dragFrom = from
            let moved = Int((value.translation.height / (Self.rowHeight + 2)).rounded())
            let next = min(max(0, from + moved), count - 1)
            if next != plate { withMotion(.snappy) { plate = next } }
        }.onEnded { _ in dragFrom = nil })
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Závaží s pinem")
        .accessibilityValue(PlateLoad.text(total) + " " + unit)
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: plate = min(plate + 1, count - 1)
            case .decrement: plate = max(plate - 1, 0)
            @unknown default: break
            }
        }
    }

    private var rod: some View {
        LinearGradient(colors: [Color(white: 0.35), Color(white: 0.95), Color(white: 0.6), Color(white: 0.3)], startPoint: .leading, endPoint: .trailing)
            .frame(width: 5)
    }

    private func plateRow(_ index: Int) -> some View {
        let pinned = index == plate
        return Button {
            withMotion(.snappy) { plate = index }
        } label: {
            GeometryReader { space in
                StackPlate(pinned: pinned)
                Text(verbatim: PlateLoad.text(setup.weight(index, on: 0)) + " " + unit)
                    .font(.system(size: 20, weight: .bold)).monospacedDigit().foregroundStyle(Color.white)
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .frame(width: space.size.width * 0.2, height: space.size.height)
                    .offset(x: space.size.width * 0.255)
            }
            .frame(height: Self.rowHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: Settings of this machine

    /// "5 kg steps": the machine's plates, add-ons and unit.
    private var machineMenu: some View {
        Menu {
            Picker("Horní plotna", selection: Binding(get: { setup.first }, set: { new in change { $0.first = new } })) {
                ForEach(WeightStack.firsts(pounds: inLb), id: \.self) { Text(PlateLoad.text($0) + " " + unit).tag($0) }
            }
            .pickerStyle(.menu)
            Picker("Krok mezi plotnami", selection: Binding(get: { setup.step }, set: { new in change { if $0.first == $0.step { $0.first = new }; $0.step = new } })) {
                ForEach(WeightStack.steps(pounds: inLb), id: \.self) { Text(PlateLoad.text($0) + " " + unit).tag($0) }
            }
            .pickerStyle(.menu)
            Picker("Malé přídavné závaží", selection: Binding(get: { "\(setup.add)|\(setup.adds)" }, set: { tag in
                let parts = tag.split(separator: "|")
                change { $0.add = Double(parts[0]) ?? 0; $0.adds = Int(parts[1]) ?? 0 }
            })) {
                ForEach(WeightStack.addOns(pounds: inLb).map { "\($0.add)|\($0.adds)" }, id: \.self) { tag in
                    let parts = tag.split(separator: "|")
                    Text(addOnText(Double(parts[0]) ?? 0, Int(parts[1]) ?? 0)).tag(tag)
                }
            }
            .pickerStyle(.menu)
            // The machine's own unit only while the app is in kilos (LiftUnits).
            if !Units.imperial {
                Picker("Stroj je v", selection: Binding(get: { pounds }, set: { setPounds($0) })) {
                    Text(verbatim: "kg").tag(false)
                    Text(verbatim: "lb").tag(true)
                }
                .pickerStyle(.menu)
            }
        } label: {
            HStack(spacing: 5) {
                Text(verbatim: L10n.pick("Po", "Steps of") + " " + PlateLoad.text(setup.step) + " " + unit)
                Image(systemName: "chevron.up.chevron.down").font(.caption2.weight(.semibold))
            }
            .font(.subheadline).foregroundStyle(WeightLook.muted)
            .frame(minHeight: 44).contentShape(Rectangle())
        }
    }

    /// "None", "2.5 lb", "2 × 2.5 lb".
    private func addOnText(_ add: Double, _ adds: Int) -> String {
        guard add > 0, adds > 0 else { return L10n.tr("Žádná") }
        return (adds > 1 ? "\(adds) × " : "") + PlateLoad.text(add) + " " + unit
    }

    /// A changed stack keeps the weight as near as its plates can.
    private func change(_ edit: (inout WeightStack.Setup) -> Void) {
        let was = total
        edit(&setup)
        let pin = setup.pin(for: was)
        plate = pin.plate
        addOn = pin.on
        WeightStack.save(setup, for: exercise, pounds: inLb)
    }

    private func finish() {
        // A number the stack does not have: first show the weight the pin took.
        if let weight = typing.flatMap(LiftWeight.number), abs(weight - total) >= 0.01 {
            typing = nil
            return
        }
        // Back in kg: 70 lb on a machine in pounds is 31.75 kg.
        if let kg = LiftWeight.number(LiftWeight.kgText(String(total), machineLb: pounds)) { done(kg) }
        dismiss()
    }
}

/// One photographed plate of the stack, with the pin when it is in.
private struct StackPlate: View {
    let pinned: Bool

    var body: some View {
        Canvas { graphics, size in
            let photo = CGSize(width: 848, height: 1264)
            // The row's crop: the photo 1.4 rows wide, 10.53 rows high.
            let row = CGRect(x: photo.width * 0.2 / 1.4, y: photo.height * 9.53 / 10.53 * 0.415, width: photo.width / 1.4, height: photo.height / 10.53)
            graphics.clip(to: Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 9))
            graphics.withCGContext { ctx in
                UIGraphicsPushContext(ctx)
                defer { UIGraphicsPopContext() }
                GearScene.photo(.stack, row, in: CGRect(origin: .zero, size: size), ctx)
                // The photo's own "40": its window filled from the plain metal beside it, the plate's number goes there.
                let plain = CGRect(x: row.minX + row.width * 0.594, y: row.minY + row.height * 0.183, width: row.width * 0.175, height: row.height * 0.609)
                GearScene.photo(.stack, plain, in: CGRect(x: size.width * 0.262, y: size.height * 0.183, width: size.width * 0.175, height: size.height * 0.609), ctx)
                guard pinned else { return }
                let box = CGRect(x: size.width * 0.437, y: size.height * 0.16, width: size.width * 0.375, height: size.height * 0.68)
                let shape = CGMutablePath()
                shape.addLines(between: Self.pin.map { CGPoint(x: box.minX + $0.0 * box.width / 100, y: box.minY + $0.1 * box.height / 100) })
                shape.closeSubpath()
                ctx.addPath(shape)
                ctx.clip()
                GearScene.photo(.stack, CGRect(x: photo.width * 2.72 / 3.72 * 0.623, y: photo.height * 14.6 / 15.6 * 0.518, width: photo.width / 3.72, height: photo.height / 15.6), in: box, ctx)
            }
        }
    }

    /// The pin's outline, in hundredths of its box.
    private static let pin: [(CGFloat, CGFloat)] = [(0, 30), (5, 7), (14, 0), (24, 4), (33, 29), (97, 26), (100, 41), (100, 65), (97, 77), (32, 75), (27, 92), (16, 100), (6, 91), (0, 68)]
}

/// The weight of a set on a machine: the stack or the plates, as this machine
/// uses (switched on either sheet).
struct MachineLoadSheet: View {
    let target: PlateTarget
    let pounds: Bool
    let setPounds: (Bool) -> Void
    let done: (Double) -> Void
    @State private var stack: Bool

    init(target: PlateTarget, pounds: Bool, setPounds: @escaping (Bool) -> Void, done: @escaping (Double) -> Void) {
        self.target = target
        self.pounds = pounds
        self.setPounds = setPounds
        self.done = done
        _stack = State(initialValue: target.stack ?? false)
    }

    var body: some View {
        Group {
            if let hand = target.hand {
                HandWeightSheet(title: target.title, hand: hand, startKg: target.kg, rack: target.rack, done: done)
            } else if stack {
                WeightStackSheet(title: target.title, exercise: target.exercise, startKg: target.kg, stack: $stack, pounds: pounds, setPounds: setPounds, done: done)
            } else {
                PlateLoaderSheet(title: target.title, exercise: target.exercise, startKg: target.kg, usual: target.usual,
                                 stack: target.stack == nil ? nil : $stack, oneSide: target.oneSide, stations: target.stations, done: done)
            }
        }
        .onChange(of: stack) { _, new in WeightStack.setUses(new, for: target.exercise) }
    }
}
