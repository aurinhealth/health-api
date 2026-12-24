import SwiftUI

/// Live workout → "…" → Edit exercises (concept 08): the exercises done, and
/// those still to do to drag into another order (the handle) or take out (the
/// minus); Add exercise, and Make superset, which picks the exercises that go
/// together (not started or the one under way, not paired yet) and puts them next to each other.
/// A superset's Unpair takes it apart. Done hands the changed day back with
/// the day as it came (the caller keeps sets ticked meanwhile); unchanged it
/// only closes.
struct EditExercisesSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State var day: GymDay
    let catalog: [GymCatalogExercise]
    /// The exercise under way ("Now"), by name: its place changes as the list is edited.
    let currentName: String?
    let save: (_ edited: GymDay, _ original: GymDay) -> Void
    /// The coach's weight for an exercise added here (GymCoach.suggest from
    /// the history), so its sets don't come empty (Petr 2026-11-28).
    var kgFor: (String) -> Double? = { _ in nil }
    /// What the workout works, for the figure beside the title.
    var load: [String: Double] = [:]
    /// Shorten workout and Sections, only before the start.
    var before: BeforeStart? = nil
    /// The day as it came: Cancel shows once something changed.
    private let original: GymDay
    @State private var adding = false
    /// Make superset: the exercises picked so far (by id); nil while editing.
    @State private var picking: Set<String>?
    @State private var shortening = false
    @State private var sections = false
    /// The day before it was shortened, for Undo shortening.
    @State private var whole: GymDay?
    @State private var shortened: GymDay?

    /// What only a workout not started has: its date, its whole length, the
    /// other parts' minutes of it and the day before an earlier shortening.
    struct BeforeStart {
        let date: String
        let minutes: Int?
        let other: Int
        var whole: Binding<GymDay?> = .constant(nil)
    }

    init(day: GymDay, catalog: [GymCatalogExercise], current: Int? = nil, load: [String: Double] = [:], before: BeforeStart? = nil, kgFor: @escaping (String) -> Double? = { _ in nil },
         save: @escaping (_ edited: GymDay, _ original: GymDay) -> Void) {
        self.kgFor = kgFor
        self.load = load
        self.before = before
        _whole = State(initialValue: before?.whole.wrappedValue)
        _day = State(initialValue: day)
        original = day
        self.catalog = catalog
        currentName = current.flatMap { day.exercises[safe: $0]?.name }
        self.save = save
    }

    private var doneIndices: [Int] { day.exercises.indices.filter { !Self.left(day.exercises[$0]) } }
    private var leftIndices: [Int] { day.exercises.indices.filter { Self.left(day.exercises[$0]) } }
    /// Rows by the exercise, so a removed or moved one animates as itself.
    private struct Row: Identifiable { let index: Int; let id: String }
    private func rows(_ indices: [Int]) -> [Row] { indices.map { Row(index: $0, id: day.exercises[$0].name) } }

    static func left(_ exercise: GymExercise) -> Bool { exercise.sets.contains { !$0.done } }
    private func started(_ exercise: GymExercise) -> Bool { exercise.sets.contains { $0.done && !$0.warmup } }

    var body: some View {
        VStack(spacing: 0) {
            top
            List {
                Section {
                    // Done first, as in the exercise row of the workout; they stay where they are.
                    ForEach(rows(doneIndices)) { row in doneRow(row.index) }
                        .opacity(picking == nil ? 1 : 0.45)
                    ForEach(rows(leftIndices)) { row in leftRow(row.index) }
                        .onMove(perform: moveAction)
                }
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                if picking == nil, let before { more(before) }
            }
            .listStyle(.plain)
            .contentMargins(.horizontal, 20, for: .scrollContent)
            .contentMargins(.bottom, 20, for: .scrollContent)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .environment(\.editMode, .constant(picking == nil ? .active : .inactive))
        }
        .background { TrainingBackground() }
        .safeAreaInset(edge: .bottom, spacing: 0) { foot }
        // Closing by a pull would lose what was changed without a word.
        .interactiveDismissDisabled(day.values != original.values)
        .sheet(isPresented: $adding) {
            ExercisePicker(catalog: catalog, used: Set(day.exercises.map(\.name))) { ex in
                day.insertExercise(ex.name, sets: Self.count(ex.sets) ?? 3, reps: ex.reps?.string ?? "10", kg: kgFor(ex.name).map(GymCoach.kgText) ?? "",
                                  catalog: catalog, sides: GymSides.oneSided(ex.name))
            }
        }
        .sheet(isPresented: $shortening) {
            if let before, let minutes = before.minutes {
                ShortenWorkoutSheet(day: day, minutes: minutes, other: before.other, muscles: muscles) { short in
                    whole = day
                    shortened = short
                    withMotion(.snappy) { day = short }
                }
            }
        }
        .sheet(isPresented: $sections) {
            if let before {
                SheetFrame(title: L10n.pick("Části tréninku", "Workout sections"), bold: true) {
                    GymPartsCard(day: day, date: before.date, total: before.minutes, editing: true)
                }
                .trainingSheetBackground()
            }
        }
        // Changed by hand after the shortening: its undo would take that back too.
        .onChange(of: day.values) { _, values in if whole != nil, values != shortened?.values { whole = nil } }
        .presentationDetents([.large])
    }

    private var muscles: [String: [String: Double]] {
        Dictionary(catalog.compactMap { e in e.muscles.map { (e.name, $0) } }, uniquingKeysWith: { first, _ in first })
    }

    // MARK: Around the list

    /// Under the exercises: Shorten workout (or its undo) and Sections.
    private func more(_ before: BeforeStart) -> some View {
        HStack(spacing: 8) {
            if let whole {
                moreButton(L10n.pick("Vrátit zkrácení", "Undo shortening")) {
                    withMotion(.snappy) { day = whole }
                    self.whole = nil
                }
            } else if let minutes = before.minutes, minutes > 30, !catalog.isEmpty {
                moreButton(L10n.pick("Zkrátit trénink", "Shorten workout")) { shortening = true }
            }
            moreButton(L10n.pick("Části tréninku", "Sections")) { sections = true }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
        .moveDisabled(true)
        .deleteDisabled(true)
        .listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
        .listRowBackground(Color.clear)
    }

    private func moreButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                .lineLimit(1).minimumScaleFactor(0.8)
                .padding(.horizontal, 16).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
    }

    private var top: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Button { if picking != nil { withMotion(.snappy) { picking = nil } } else { dismiss() } } label: {
                    Text("Zrušit").font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                        .padding(.horizontal, 16).frame(minHeight: 44).chromeGlass(in: Capsule()).contentShape(Capsule())
                }
                .buttonStyle(.plain)
                Spacer(minLength: 8)
                if picking == nil {
                    Button {
                        before?.whole.wrappedValue = whole
                        if day.values != original.values { save(day, original) }
                        dismiss()
                    } label: { Text("Hotovo").padding(.horizontal, 20) }
                    .buttonStyle(TrainingMainButton(small: true))
                    .fixedSize()
                }
            }
            .padding(.top, 16)
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(picking == nil ? "Upravit cviky" : "Udělat supersérii").scaledFont(32, weight: .bold).tracking(-1.2)
                        .foregroundStyle(TrainingLook.ink).lineLimit(2).minimumScaleFactor(0.7)
                        .accessibilityAddTraits(.isHeader)
                    Text(verbatim: picking == nil ? GymPlanLine.workSets(day.exercises.reduce(0) { $0 + $1.workCount })
                         : L10n.pick("Vyber dva nebo víc cviků, které budeš střídat.", "Choose two or more exercises to alternate."))
                        .font(.footnote.weight(.medium)).foregroundStyle(TrainingLook.muted).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if picking == nil, !load.isEmpty {
                    BodyMap(load: load, height: 74, compact: true)
                        .frame(width: 112, height: 84)
                        .background(TrainingLook.card.opacity(0.4), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
                        .overlay { RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(TrainingLook.cardEdge, lineWidth: 1) }
                }
            }
            .padding(.leading, 6).padding(.top, 10)
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                Text(verbatim: L10n.tr("Hotové") + "  " + String(doneIndices.count)).font(.subheadline.weight(.medium)).foregroundStyle(TrainingLook.muted)
                Text(verbatim: L10n.pick("Zbývá", "To do") + "  " + String(leftIndices.count)).font(.headline).foregroundStyle(TrainingLook.ink)
                Spacer(minLength: 6)
                Text(verbatim: picking.map { String(format: L10n.pick("vybráno %@", "%@ selected"), String($0.count)) }
                     ?? L10n.pick("Pořadí změníš tažením", "Drag to reorder"))
                    .font(.caption.weight(.medium)).foregroundStyle(TrainingLook.muted).lineLimit(1).minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 6).padding(.top, 14).padding(.bottom, 10)
        }
        .padding(.horizontal, 20)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    @ViewBuilder
    private var foot: some View {
        if let picking {
            Button {
                day.makeSuperset(Array(picking), anchor: currentName.flatMap { name in day.exercises.first { $0.name == name }?.id })
                withMotion(.snappy) { self.picking = nil }
            } label: {
                Text(verbatim: picking.count < 2 ? L10n.tr("Vyber dva nebo víc") : String(format: L10n.pick("Spojit %@ do supersérie", "Pair %@ exercises"), String(picking.count)))
                    .font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity, minHeight: 54)
                    .background(Color(light: 0x6544AD, dark: 0x7A56C8), in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(picking.count < 2)
            .opacity(picking.count < 2 ? 0.5 : 1)
            .padding(.horizontal, 20).padding(.vertical, 8)
        } else {
            HStack(spacing: 8) {
                footerButton("Přidat cvik") { adding = true }.disabled(catalog.isEmpty)
                footerButton("Udělat supersérii") { withMotion(.snappy) { picking = [] } }
                    .disabled(leftIndices.filter(pickable).count < 2)
            }
            .padding(5)
            .chromeGlass(in: Capsule())
            .padding(.horizontal, 16).padding(.vertical, 6)
        }
    }

    // MARK: Rows

    /// A row's place in its superset: the first, the last or between.
    private struct Pair { let head: Bool; let tail: Bool }

    /// The card behind a row: round where the list begins and ends, violet in a superset.
    private func back(first: Bool, last: Bool, pair: Pair? = nil, picked: Bool = false) -> some View {
        UnevenRoundedRectangle(topLeadingRadius: first ? 29 : 0, bottomLeadingRadius: last ? 29 : 0,
                               bottomTrailingRadius: last ? 29 : 0, topTrailingRadius: first ? 29 : 0, style: .continuous)
            .fill(TrainingLook.card)
            .overlay {
                if let pair {
                    UnevenRoundedRectangle(topLeadingRadius: pair.head ? 24 : 0, bottomLeadingRadius: pair.tail ? 24 : 0,
                                           bottomTrailingRadius: pair.tail ? 24 : 0, topTrailingRadius: pair.head ? 24 : 0, style: .continuous)
                        .fill(TrainingLook.superset).padding(.horizontal, 5)
                }
                if picked { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(TrainingLook.pair, lineWidth: 1.5).padding(2) }
            }
    }

    private func info(_ exercise: GymExercise) -> some View {
        let line = GymPlanLine(exercise, pounds: LiftUnits.pounds(exercise.name))
        return HStack(spacing: 11) {
            SetRing(sets: line.sets, text: line.ring, color: line.bodyWeight ? TrainingLook.muted : TrainingLook.fill, size: 60)
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: ExerciseCatalog.shownName(exercise.name)).font(.body.weight(.semibold)).tracking(-0.3).foregroundStyle(TrainingLook.ink).lineLimit(2)
                if exercise.doneCount > 0 {
                    // Begun: how far it is.
                    Text(verbatim: L10n.f("%@ z %@ sérií hotovo", String(exercise.doneCount), String(exercise.workCount)))
                        .font(.caption.weight(.medium)).foregroundStyle(TrainingLook.muted)
                } else {
                    (Text(verbatim: line.text).foregroundStyle(TrainingLook.muted)
                        + Text(verbatim: line.weight).fontWeight(.semibold).foregroundStyle(TrainingLook.green))
                        .font(.caption.weight(.medium)).lineLimit(2)
                }
            }
        }
    }

    private func doneRow(_ i: Int) -> some View {
        let first = i == doneIndices.first, last = leftIndices.isEmpty && i == doneIndices.last
        return HStack(spacing: 5) {
            Image(systemName: "checkmark").scaledFont(14, weight: .bold).foregroundStyle(TrainingLook.green)
                .frame(width: 40, height: 44).accessibilityHidden(true)
            info(day.exercises[i])
            Spacer(minLength: 6)
        }
        .padding(.leading, 5).padding(.trailing, 12)
        .frame(minHeight: 84)
        .overlay(alignment: .bottom) { if !last { line } }
        .accessibilityElement(children: .combine)
        .accessibilityValue(Text("Hotovo"))
        .moveDisabled(true)
        .deleteDisabled(true)
        .listRowBackground(back(first: first, last: last))
    }

    private var line: some View {
        Rectangle().fill(TrainingLook.hairline).frame(height: 1).accessibilityHidden(true)
    }

    private func leftRow(_ i: Int) -> some View {
        let exercise = day.exercises[i]
        let letter = ExerciseOrder.letter(exercise.superset)
        let head = letter != nil && (letter != previousLetter(i) || !Self.left(day.exercises[i - 1]))
        let tail = letter != nil && (day.exercises[safe: i + 1].map { ExerciseOrder.letter($0.superset) != letter } ?? true)
        let pair = letter == nil ? nil : Pair(head: head, tail: tail)
        let canPick = pickable(i)
        let picked = picking?.contains(exercise.id) == true
        let first = doneIndices.isEmpty && i == leftIndices.first, last = i == leftIndices.last
        return VStack(alignment: .leading, spacing: 0) {
            if head, let letter {
                HStack {
                    Text(verbatim: L10n.f("Supersérie %@", letter)).font(.caption.weight(.semibold)).foregroundStyle(TrainingLook.pair)
                    Spacer(minLength: 8)
                    Button { withMotion(.snappy) { day.toggleSuperset(at: i) } } label: {
                        Text(verbatim: L10n.pick("Rozpojit", "Unpair")).font(.footnote.weight(.semibold)).foregroundStyle(TrainingLook.pair)
                            .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel(L10n.f("Zrušit supersérii %@", letter))
                }
                .padding(.leading, 52).padding(.trailing, 16)
            }
            HStack(spacing: 5) {
                if picking != nil {
                    Image(systemName: picked ? "checkmark.circle.fill" : "circle").scaledFont(22)
                        .foregroundStyle(picked ? TrainingLook.pair : TrainingLook.tickEdge)
                        .frame(width: 40, height: 44).accessibilityHidden(true)
                } else if started(exercise) {
                    // Begun (concept 08): no minus, Skip the rest keeps the sets done and moves it to Done.
                    Color.clear.frame(width: 8, height: 44)
                } else {
                    Button { withMotion(.snappy) { remove(i) } } label: {
                        Image(systemName: "minus").scaledFont(13, weight: .bold).foregroundStyle(TrainingLook.green)
                            .frame(width: 27, height: 27).background(TrainingLook.choice, in: Circle())
                            .frame(width: 40, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel(L10n.f("Odebrat %@", ExerciseCatalog.shownName(exercise.name)))
                }
                info(exercise)
                Spacer(minLength: 6)
                if exercise.name == currentName {
                    Text("Teď").font(.footnote.weight(.semibold)).foregroundStyle(TrainingLook.onNow)
                }
                if picking == nil, started(exercise) {
                    Button { withMotion(.snappy) { day.removeExercise(at: i) } } label: {
                        Text("Přeskočit zbytek").font(.footnote.weight(.semibold)).foregroundStyle(TrainingLook.onChoice)
                            .padding(.horizontal, 12).frame(minHeight: 30)
                            .background(TrainingLook.choice, in: Capsule())
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                }
            }
            .padding(.leading, 5).padding(.trailing, picking == nil ? 0 : 12)
            .frame(minHeight: 84)
            .background(alignment: .leading) {
                if let pair, !(pair.head && pair.tail), !started(exercise) {
                    PairWire(up: !pair.head, down: !pair.tail).stroke(TrainingLook.pair, lineWidth: 1.5)
                        .frame(width: 7).padding(.leading, 43).accessibilityHidden(true)
                }
            }
        }
        .overlay(alignment: .bottom) { if !last { line } }
        .contentShape(Rectangle())
        .onTapGesture {
            guard picking != nil, canPick else { return }
            if picked { picking?.remove(exercise.id) } else { picking?.insert(exercise.id) }
        }
        .opacity(picking != nil && !canPick ? 0.45 : 1)
        .deleteDisabled(true)
        .listRowBackground(back(first: first, last: last, pair: pair, picked: picked))
        .accessibilityAddTraits(picking != nil && canPick ? (picked ? [.isButton, .isSelected] : .isButton) : [])
    }

    private func previousLetter(_ i: Int) -> String? {
        i > 0 ? ExerciseOrder.letter(day.exercises[i - 1].superset) : nil
    }

    /// Not started, or the one under way (its sets left go round with the others:
    /// Petr 2026-11-24, after set 1 of 3), in no superset yet.
    private func pickable(_ i: Int) -> Bool {
        let exercise = day.exercises[i]
        // Warm-up sets count as begun too.
        return (!exercise.sets.contains(where: \.done) || exercise.name == currentName) && ExerciseOrder.letter(exercise.superset) == nil
    }

    private func footerButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                .lineLimit(1).minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(TrainingLook.card.opacity(0.7), in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: Changes

    /// The handle only while editing, not while picking a superset.
    private var moveAction: ((IndexSet, Int) -> Void)? { picking == nil ? { move($0, $1) } : nil }

    /// An exercise begun keeps its done sets in the record; only what is
    /// left goes (608: the minus took the done sets with it).
    private func remove(_ i: Int) {
        guard let exercise = day.exercises[safe: i] else { return }
        if exercise.sets.contains(where: \.done) { day.removeExercise(at: i) } else { day.deleteExercise(at: i) }
    }

    /// The still-to-do list's move as a move in the whole day (List.onMove semantics).
    private func move(_ from: IndexSet, _ to: Int) {
        let list = leftIndices
        guard let source = from.first, list.indices.contains(source) else { return }
        let target = to < list.count ? list[to] : (list.last.map { $0 + 1 } ?? day.exercises.count)
        day.moveExercise(from: list[source], to: target)
    }

    /// "3" or "3-4" sets in the catalog: the first number.
    static func count(_ value: JSONValue?) -> Int? {
        guard let text = value?.string else { return nil }
        return Int(String(text.prefix { $0.isNumber }))
    }
}

/// A row's part of the line that ties a superset's rings together: from the
/// middle of the first to the middle of the last.
private struct PairWire: Shape {
    let up: Bool
    let down: Bool

    func path(in rect: CGRect) -> Path {
        let mid = rect.midY, bend = rect.width
        return Path { path in
            if up {
                path.move(to: CGPoint(x: rect.minX, y: rect.minY))
                path.addLine(to: CGPoint(x: rect.minX, y: down ? mid : mid - bend))
                if !down { path.addQuadCurve(to: CGPoint(x: rect.maxX, y: mid), control: CGPoint(x: rect.minX, y: mid)) }
            }
            if down {
                path.move(to: CGPoint(x: rect.minX, y: rect.maxY))
                path.addLine(to: CGPoint(x: rect.minX, y: up ? mid : mid + bend))
                if !up { path.addQuadCurve(to: CGPoint(x: rect.maxX, y: mid), control: CGPoint(x: rect.minX, y: mid)) }
            }
        }
    }
}

/// Shorten workout: the length, what stays with how many sets and what is left out today.
struct ShortenWorkoutSheet: View {
    @Environment(\.dismiss) private var dismiss
    let day: GymDay
    /// The whole workout and how much of it are the other sections.
    let minutes: Int
    let other: Int
    let muscles: [String: [String: Double]]
    let shorten: (GymDay) -> Void
    @State private var picked: Int?

    private var choices: [Int] { [30, 45, 60].filter { $0 < minutes } }
    private var target: Int { picked ?? (minutes > 45 ? 45 : 30) }

    var body: some View {
        let short = day.shortened(to: target, total: minutes, other: other, muscles: muscles)
        SheetFrame(title: L10n.pick("Zkrátit trénink", "Shorten workout"), bold: true) {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 8) {
                    ForEach(choices, id: \.self) { choice in
                        let on = choice == target
                        Button { picked = choice } label: {
                            Text(verbatim: "\(choice) min").font(.headline).monospacedDigit()
                                .foregroundStyle(on ? TrainingLook.onChoice : TrainingLook.ink)
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .background(on ? TrainingLook.choice : TrainingLook.card, in: Capsule())
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                Text(verbatim: L10n.pick("Ostatní části zůstanou. Supersérie zůstanou pohromadě.", "Other sections stay in place. Supersets stay together."))
                    .font(.subheadline).foregroundStyle(TrainingLook.muted)
                if let short {
                    let kept = short.exercises, names = Set(kept.map(\.name))
                    let out = day.exercises.filter { !names.contains($0.name) }
                    block(L10n.pick("Zůstane", "Keep") + ": " + GymPlanLine.workSets(kept.reduce(0) { $0 + $1.workCount }), kept.map { exercise in
                        let was = day.exercises.first { $0.name == exercise.name }?.workCount ?? exercise.workCount
                        let sets = was == exercise.workCount ? String(was) : "\(was) → \(exercise.workCount)"
                        return ExerciseCatalog.shownName(exercise.name) + " (" + sets + ")"
                    })
                    block(L10n.pick("Dnes vynechat", "Leave out today"),
                          out.isEmpty ? [L10n.pick("Žádný cvik", "No exercises")] : out.map { ExerciseCatalog.shownName($0.name) })
                } else {
                    Text(verbatim: L10n.pick("Do téhle délky se cviky vedle ostatních částí nevejdou.", "The exercises do not fit this length next to the other sections."))
                        .font(.subheadline).foregroundStyle(TrainingLook.ink)
                }
                Button {
                    if let short { shorten(short) }
                    dismiss()
                } label: { Text(verbatim: String(format: L10n.pick("Zkrátit na %@ min", "Shorten to %@ min"), String(target))) }
                .buttonStyle(TrainingMainButton())
                .disabled(short == nil)
            }
        }
        .trainingSheetBackground()
    }

    private func block(_ title: String, _ lines: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: title).font(.headline).foregroundStyle(TrainingLook.ink)
            Text(verbatim: lines.joined(separator: ", ")).font(.subheadline).foregroundStyle(TrainingLook.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

/// The catalog to pick an exercise to add, with search and the muscle chips;
/// "i" shows how to do it. Exercises given a thumb down come last.
struct ExercisePicker: View {
    @Environment(\.dismiss) private var dismiss
    let catalog: [GymCatalogExercise]
    let used: Set<String>
    var title = "Přidat cvik"
    let pick: (GymCatalogExercise) -> Void
    @State private var query = ""
    @State private var muscle: String?
    @State private var technique: String?

    private var filtered: [GymCatalogExercise] {
        let words = ExerciseCatalog.fold(query).split(separator: " ")
        let found: [GymCatalogExercise] = catalog.filter { ex in
            let text = ExerciseCatalog.fold([ex.name, ex.muscle ?? "", ex.station ?? "", ex.search ?? ""].joined(separator: " "))
            guard words.allSatisfy({ text.contains($0) }) else { return false }
            if let muscle, !ExerciseCatalog.works(ex, muscle) { return false }
            return true
        }
        return found.filter { $0.liked != false } + found.filter { $0.liked == false }
    }

    var body: some View {
        SheetFrame(title: title, fitted: false) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
                    TextField(L10n.tr("Hledat cvik nebo stroj"), text: $query)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                }
                .font(.body)
                .padding(.horizontal, 12).frame(height: 42)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        chip("Vše", muscle == nil) { muscle = nil }
                        ForEach(BodyFigure.choices, id: \.self) { id in
                            chip(BodyFigure.name(id), muscle == id) { muscle = muscle == id ? nil : id }
                        }
                    }
                }
                .scrollIndicators(.hidden)
                // The whole catalog: rows are built as they scroll in.
                LazyVStack(spacing: 0) {
                    ForEach(Array(filtered.enumerated()), id: \.element.id) { index, ex in
                        if index > 0 { SettingsDivider() }
                        HStack(spacing: 8) {
                            Button { pick(ex); dismiss() } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(ex.name).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                                        Text([ex.muscle, ex.station].compactMap { $0?.nilIfBlank }.joined(separator: ", "))
                                            .font(Typo.caption).foregroundStyle(Palette.muted)
                                    }
                                    Spacer()
                                    if used.contains(ex.name) { Text("v plánu").font(Typo.caption).foregroundStyle(Palette.faint) }
                                    if let liked = ex.liked {
                                        Image(systemName: liked ? "hand.thumbsup" : "hand.thumbsdown").scaledFont(13)
                                            .foregroundStyle(liked ? Palette.green : Palette.faint)
                                            .accessibilityLabel(L10n.tr(liked ? "Baví mě" : "Nebaví mě"))
                                    }
                                }
                                .frame(minHeight: 52)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            ExerciseInfoButton(name: ex.name) { technique = ex.name }
                        }
                        .padding(.horizontal, 16)
                    }
                }
                .cardSurface(cornerRadius: 22)
            }
        }
        .glassSheetBackground()
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { item in
            TechniqueSheet(exercise: item.name)
        }
    }

    private func chip(_ title: String, _ on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.footnote.weight(.medium))
                .foregroundStyle(on ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 12).frame(height: 30)
                .tapTarget(width: 44, height: 30)
                .background(on ? Palette.button : Palette.track, in: Capsule())
        }
        .buttonStyle(.borderless)
    }
}
