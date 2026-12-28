import SwiftUI

// The workout before its start (approved screen training-overview): the name
// with the length and the muscles, the workout's parts as one switch, and the
// chosen part's exercises or movements in a list. The sets are one tap away.

/// The whole overview: the workout as it waits for its Start.
struct GymOverviewPage<Below: View>: View {
    let day: GymDay
    let date: String
    let minutes: Int?
    let when: String?
    let load: [String: Double]
    let history: GymHistory
    /// Nil: only to look at (a coach proposal).
    var onEdit: (() -> Void)? = nil
    var onReplace: ((String) -> Void)? = nil
    /// A planned set changed: its row, the weight in kg and the reps (nil: as it was).
    var onPlan: ((Int, String?, String?) -> Void)? = nil
    let onTechnique: (String) -> Void
    /// Why this workout, save, share and move.
    @ViewBuilder var below: Below

    @Environment(AppModel.self) private var model
    @AppStorage(GymDayParts.storageKey) private var stored = ""
    @State private var picked: GymDayPart = .exercises
    @State private var sheet: Sheet?
    @State private var options: [GymPreferences.CardioOption] = []

    private enum Sheet: Identifiable {
        case sets(GymExercise), move(GymStretching.Item), routine(GymDayPart), cardio(GymDayPart), sections, muscles

        var id: String {
            switch self {
            case .sets(let exercise): "sets-" + exercise.name
            case .move(let item): "move-" + item.id
            case .routine(let part): "routine-" + part.rawValue
            case .cardio(let part): "cardio-" + part.rawValue
            case .sections: "sections"
            case .muscles: "muscles"
            }
        }
    }

    private var parts: GymDayParts { GymDayParts.resolved(day, stored: stored, date: date) }

    var body: some View {
        let parts = parts
        let shown = parts.visible(day).filter { $0 == .exercises || parts.isOn($0) }
        // A part turned off while it was picked: back to the exercises.
        let part = shown.contains(picked) ? picked : .exercises
        VStack(alignment: .leading, spacing: 0) {
            GymOverviewHero(title: day.planName ?? L10n.tr("Silový trénink"), minutes: minutes, when: when, load: load) { sheet = .muscles }
                .padding(.top, 4)
            if shown.count > 1 {
                GymOverviewTabs(tabs: shown.map { tab($0, parts) }, picked: Binding(get: { part }, set: { picked = $0 }))
                    .padding(.top, 8)
            }
            GymOverviewHead(title: count(part, parts), onEdit: onEdit == nil ? nil : { edit(part) })
                .padding(.top, 4)
            if part == .exercises {
                GymOverviewExercises(day: day) { sheet = .sets($0) }
                if shown.count == 1, onEdit != nil {
                    // Every other part is off today: here they come back.
                    GymOverviewLink(title: L10n.pick("Části tréninku", "Workout sections")) { sheet = .sections }
                        .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                        .padding(.top, 12)
                }
            } else if let routine = parts.routine(part, day: day) {
                GymOverviewMoves(routine: routine, onTap: { item in
                    if part.isCardio { if onEdit != nil { sheet = .cardio(part) } } else { sheet = .move(item) }
                }, onSections: onEdit == nil ? nil : { sheet = .sections })
            }
            below.padding(.top, 22)
        }
        .sheet(item: $sheet) { content($0) }
        .task {
            guard !model.demo, options.isEmpty, shown.contains(where: \.isCardio) else { return }
            if let loaded = try? await model.api.gymPreferences().cardioOptions { options = loaded }
        }
    }

    private func edit(_ part: GymDayPart) {
        if part == .exercises { onEdit?() } else { sheet = part.isCardio ? .cardio(part) : .routine(part) }
    }

    @ViewBuilder
    private func content(_ sheet: Sheet) -> some View {
        switch sheet {
        case .sets(let exercise):
            GymOverviewSets(exercise: day.exercises.first { $0.name == exercise.name } ?? exercise,
                            last: history.last(exercise.name, before: date),
                            onTechnique: { later { onTechnique(exercise.name) } },
                            onReplace: onReplace.map { replace in { later { replace(exercise.name) } } }, onPlan: onPlan)
        case .move(let item): StretchInfoSheet(item: item)
        case .routine(let part): GymRoutineSheet(part: part, day: day, date: date)
        case .cardio(let part):
            GymCardioSheet(choice: parts.choice(part), options: options) { choice in
                var next = parts
                next.cardio[part.rawValue] = choice
                stored = GymDayParts.saving(next, date: date, into: stored)
            }
        case .sections:
            SheetFrame(title: L10n.pick("Části tréninku", "Workout sections"), bold: true) { GymPartsCard(day: day, date: date, total: minutes, editing: true) }
                .trainingSheetBackground()
        case .muscles:
            SheetFrame(title: L10n.tr("Co procvičíš"), bold: true) { GymWorkedCard(load: load, titled: false) }
                .trainingSheetBackground()
        }
    }

    /// Another sheet opens once this one is down.
    private func later(_ action: @escaping () -> Void) {
        sheet = nil
        Task {
            try? await Task.sleep(for: .milliseconds(450))
            action()
        }
    }

    private func tab(_ part: GymDayPart, _ parts: GymDayParts) -> GymOverviewTabs.Tab {
        let minutes = part == .exercises ? parts.exerciseMinutes(day, total: minutes) : parts.minutes(part, day: day)
        let detail = minutes.flatMap { $0 > 0 ? "\($0) min" : nil } ?? (part == .exercises ? L10n.plural("%lld cviků", day.exercises.count) : L10n.tr("Volný čas"))
        return GymOverviewTabs.Tab(part: part, title: Self.title(part), detail: detail)
    }

    private static func title(_ part: GymDayPart) -> String {
        switch part {
        case .warmup: L10n.tr("Rozcvička")
        case .stretching: L10n.tr("Protažení")
        case .exercises: L10n.tr("Cviky")
        case .cardioStart, .cardioEnd: L10n.tr("Kardio")
        }
    }

    /// "25 working sets", "5 movements", "Exercise bike".
    private func count(_ part: GymDayPart, _ parts: GymDayParts) -> String {
        if part == .exercises { return GymPlanLine.workSets(day.exercises.reduce(0) { $0 + $1.workCount }) }
        guard let routine = parts.routine(part, day: day) else { return Self.title(part) }
        if part.isCardio { return Self.title(part) }
        if LivePartDraft.isFree(routine) { return L10n.tr("Volný čas") }
        return L10n.plural(part == .warmup ? "%lld pohybů" : "%lld protažení", routine.items.count)
    }
}

/// One exercise's planned sets, to look at before the start.
struct GymOverviewSets: View {
    let exercise: GymExercise
    let last: GymHistory.Session?
    let onTechnique: () -> Void
    var onReplace: (() -> Void)? = nil
    var onPlan: ((Int, String?, String?) -> Void)? = nil
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let pounds = LiftUnits.pounds(exercise.name)
        let line = GymPlanLine(exercise, pounds: pounds)
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                LiveTitle(text: ExerciseCatalog.shownName(exercise.name))
                (Text(verbatim: line.text).foregroundStyle(TrainingLook.muted) + Text(verbatim: line.weight).fontWeight(.semibold).foregroundStyle(TrainingLook.green))
                    .font(.footnote)
                HStack(spacing: 0) {
                    Spacer(minLength: 0)
                    HStack(spacing: 0) {
                        word(L10n.tr("Technika"), onTechnique)
                        if let onReplace {
                            Rectangle().fill(TrainingLook.hairline).frame(width: 1, height: 18).accessibilityHidden(true)
                            word(L10n.tr("Nahradit cvik"), onReplace)
                        }
                    }
                    .chromeGlass(in: Capsule())
                }
                VStack(spacing: 0) {
                    GymSetTableHeader(pounds: pounds, effort: true, planOnly: true, noWeight: line.bodyWeight)
                    ForEach(exercise.sets) { set in
                        if set.row != exercise.sets.first?.row {
                            Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.horizontal, 8).accessibilityHidden(true)
                        }
                        let kg = LiftWeight.shown(set.plannedKg ?? set.kg, machineLb: pounds) ?? ""
                        let reps = Fmt.range(set.plannedReps ?? set.reps ?? "")
                        GymSetRow(label: set.warmup ? (set.side == "P" ? "" : "W") : set.drop ? "↳" : set.side == "P" ? "" : set.number, side: set.side,
                                  lastTime: GymSessionMath.lastTime(set, in: exercise, last: last),
                                  kg: kg, reps: reps,
                                  state: .next, drop: set.drop,
                                  onEdit: change(set, kg: kg, reps: reps, pounds: pounds),
                                  large: true, planOnly: true, noWeight: line.bodyWeight)
                    }
                }
                // Fixed columns: past xLarge the "Last" column is left too narrow on a 402 pt iPhone.
                .dynamicTypeSize(...DynamicTypeSize.xLarge)
                .padding(.vertical, 12).padding(.horizontal, 6)
                .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            }
            .padding(.horizontal, 20).padding(.top, 28)
        }
        .safeAreaInset(edge: .bottom) {
            Button { dismiss() } label: { Text("Hotovo") }.buttonStyle(TrainingMainButton())
                .padding(.horizontal, 16).padding(.bottom, 8)
        }
        .scrollDismissesKeyboard(.interactively)
        .background { TrainingBackground() }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    /// Only what was typed: a weight shown in pounds is not rounded for nothing.
    private func change(_ set: GymSet, kg: String, reps: String, pounds: Bool) -> ((String, String) -> Void)? {
        guard !set.done, let onPlan else { return nil }
        return { newKg, newReps in
            onPlan(set.row, newKg == kg ? nil : LiftWeight.kgText(newKg, machineLb: pounds), newReps == reps ? nil : newReps)
        }
    }

    private func word(_ text: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: text).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                .lineLimit(1).padding(.horizontal, 14).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// An exercise's line: "4 sets × 8 reps, " and "65 kg".
struct GymPlanLine: Equatable {
    /// The ring: the weight, the number of sets for body weight, "+" without a weight yet.
    let ring: String
    let sets: Int
    let text: String
    let weight: String
    let bodyWeight: Bool

    init(_ exercise: GymExercise, pounds: Bool) {
        // By sides an L and a P row are one set.
        let work = exercise.sets.filter { $0.work && $0.side != "P" }
        let rows = work.isEmpty ? exercise.sets.filter { $0.side != "P" } : work
        sets = max(1, rows.count)
        let reps = rows.compactMap { ($0.plannedReps ?? $0.reps)?.nilIfBlank }
        let count = L10n.plural("%lld sérií", sets)
        let kilos = rows.map { ($0.plannedKg ?? $0.kg).flatMap { LiftWeight.number($0) } }
        let first = kilos.first ?? nil
        // 0 kg is body weight ("Decline Sit-Up 3 × 10–15, 0 kg", 611.1).
        bodyWeight = first == 0
        if let shown = Self.reps(reps, oneSided: GymSides.oneSided(exercise.name) || rows.contains { $0.side != nil }) {
            text = count + " × " + shown + ", "
        } else {
            text = count + ", "
        }
        if bodyWeight {
            ring = String(sets)
            weight = L10n.tr("vlastní váha")
        } else if let first, let kg = LiftWeight.shown(GymDay.kgText(first), machineLb: pounds) {
            ring = kg
            let unit = kg + " " + LiftWeight.unit(machineLb: pounds)
            if Set(kilos.compactMap { $0 }).count > 1 {
                weight = String(format: L10n.pick("první %@", "%@ first"), unit)
            } else {
                weight = Self.inEachHand(exercise.name) ? String(format: L10n.pick("%@ na ruku", "%@ each"), unit) : unit
            }
        } else {
            ring = "+"
            weight = L10n.pick("vyber váhu", "choose weight")
        }
    }

    /// "25 working sets".
    static func workSets(_ count: Int) -> String {
        if count == 1 { return L10n.pick("1 pracovní série", "1 working set") }
        let format = 2...4 ~= count ? L10n.pick("%@ pracovní série", "%@ working sets") : L10n.pick("%@ pracovních sérií", "%@ working sets")
        return String(format: format, String(count))
    }

    /// "8 reps", "8–12 reps per side"; a hold ("45 s") or "max" as it is.
    private static func reps(_ all: [String], oneSided: Bool) -> String? {
        guard let first = all.first else { return nil }
        let numbers = Set(all).compactMap { Int($0) }.sorted()
        let text = numbers.count == Set(all).count && numbers.count > 1 ? "\(numbers[0])–\(numbers[numbers.count - 1])" : Fmt.range(first)
        guard text.allSatisfy({ $0.isNumber || "–- ".contains($0) }) else { return text }
        return String(format: oneSided ? L10n.pick("%@ opak. na stranu", "%@ reps per side") : L10n.pick("%@ opak.", "%@ reps"), text)
    }

    /// The plan's weight of a dumbbell is per hand; said where both hands hold one.
    static func inEachHand(_ name: String) -> Bool {
        let low = name.lowercased()
        return low.contains("dumbbell") && !GymSides.oneSided(name) && !["goblet", "pullover", "twist", "swing", "sit-up", "sumo"].contains { low.contains($0) }
    }
}

/// "Full body", "68 min | Done by 18:38" and the muscles; a tap on them says which.
struct GymOverviewHero: View {
    let title: String
    let minutes: Int?
    /// Another day than today: "Tomorrow at 17:30" instead of when it would end.
    let when: String?
    let load: [String: Double]
    var onMuscles: () -> Void = {}
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: title).scaledFont(40, weight: .bold).tracking(-1.6)
                    .foregroundStyle(TrainingLook.ink).lineLimit(textSize.isAccessibilitySize ? 3 : 2).minimumScaleFactor(0.55)
                    .accessibilityAddTraits(.isHeader)
                TimelineView(.everyMinute) { context in
                    let words = [minutes.map(Fmt.duration), when ?? minutes.map { ends(context.date, $0) }].compactMap { $0 }
                    // The largest text: the time and the end one under the other, neither cut.
                    let large = textSize.isAccessibilitySize
                    let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(spacing: 9))
                    layout {
                        ForEach(Array(words.enumerated()), id: \.offset) { at, word in
                            if at > 0, !large { Rectangle().fill(TrainingLook.muted.opacity(0.35)).frame(width: 1, height: 16).accessibilityHidden(true) }
                            Text(verbatim: word).font(.subheadline).foregroundStyle(TrainingLook.ink).lineLimit(1).minimumScaleFactor(0.8)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !load.isEmpty, !textSize.isAccessibilitySize {
                Button(action: onMuscles) {
                    BodyMap(load: load, height: 82, compact: true)
                        .frame(width: 118, height: 92)
                        .background(TrainingLook.card.opacity(0.4), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
                        .overlay { RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(TrainingLook.cardEdge, lineWidth: 1) }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr("Co procvičíš"))
            }
        }
        .padding(.leading, 4)
    }

    private func ends(_ now: Date, _ minutes: Int) -> String {
        String(format: L10n.pick("Hotovo v %@", "Done by %@"), ClockText.format(now.addingTimeInterval(Double(minutes) * 60)))
    }
}

/// Warm-up 8 min, Exercises 55 min, Stretching 5 min: one switch.
struct GymOverviewTabs: View {
    struct Tab: Identifiable {
        let part: GymDayPart
        let title: String
        let detail: String
        var id: GymDayPart { part }
    }

    let tabs: [Tab]
    @Binding var picked: GymDayPart
    @Namespace private var pill

    var body: some View {
        HStack(spacing: 0) {
            ForEach(tabs) { tab in
                let on = tab.part == picked
                Button { withMotion(.snappy) { picked = tab.part } } label: {
                    VStack(spacing: 2) {
                        Text(verbatim: tab.title).font(.footnote.weight(.semibold))
                        Text(verbatim: tab.detail).font(.caption2.weight(.medium)).monospacedDigit()
                    }
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .foregroundStyle(on ? TrainingLook.green : TrainingLook.ink)
                    .padding(.horizontal, 4)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background { if on { Capsule().fill(TrainingLook.card).matchedGeometryEffect(id: "pill", in: pill) } }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityShowsLargeContentViewer { Text(verbatim: tab.title + " " + tab.detail) }
            }
        }
        .padding(4)
        .chromeGlass(in: Capsule())
        // Up to five parts in one row: larger they were cut to "War…", held they show in full size.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

/// "25 working sets" and Edit over the list.
struct GymOverviewHead: View {
    let title: String
    var onEdit: (() -> Void)? = nil

    var body: some View {
        HStack {
            Text(verbatim: title).font(.system(.title3, weight: .bold)).foregroundStyle(TrainingLook.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let onEdit {
                Button(action: onEdit) {
                    Text("Upravit").font(.subheadline.weight(.bold)).foregroundStyle(TrainingLook.green)
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 6)
        .frame(minHeight: 46)
    }
}

/// The exercises in their order, a superset on its violet field.
struct GymOverviewExercises: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let day: GymDay
    let onTap: (GymExercise) -> Void

    private struct Run: Identifiable {
        let id: Int
        let letter: String?
        let exercises: [GymExercise]
    }

    private var runs: [Run] {
        let order = ExerciseOrder.grouped(day.exercises.map { $0.superset }).map { day.exercises[$0] }
        let marks = order.map(\.superset)
        return ExerciseOrder.runs(marks).map { range in
            Run(id: range.lowerBound, letter: ExerciseOrder.letter(marks[range.lowerBound]), exercises: Array(order[range]))
        }
    }

    var body: some View {
        let runs = runs
        VStack(spacing: 0) {
            ForEach(runs) { run in
                VStack(alignment: .leading, spacing: 0) {
                    if let letter = run.letter {
                        Text(verbatim: L10n.f("Supersérie %@", letter)).font(.caption.weight(.bold)).foregroundStyle(TrainingLook.pair)
                            .padding(.leading, 77).padding(.top, 6)
                    }
                    ForEach(Array(run.exercises.enumerated()), id: \.element.id) { at, exercise in
                        Button { onTap(exercise) } label: { row(exercise) }
                            .buttonStyle(.plain)
                            .accessibilityHint(L10n.tr("Otevře cvik"))
                        // Between two of a pair, and between two exercises on their own.
                        if at < run.exercises.count - 1 || (run.letter == nil && runs.last?.id != run.id && next(run, in: runs)?.letter == nil) {
                            Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.leading, 77).padding(.trailing, 16).accessibilityHidden(true)
                        }
                    }
                }
                .background(run.letter == nil ? .clear : TrainingLook.superset, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
                .overlay(alignment: .bottomLeading) { if run.letter != nil { wire(run.exercises.count) } }
            }
        }
        .background(TrainingLook.card)
        .clipShape(RoundedRectangle(cornerRadius: 29, style: .continuous))
    }

    private func next(_ run: Run, in runs: [Run]) -> Run? {
        runs.firstIndex { $0.id == run.id }.flatMap { runs[safe: $0 + 1] }
    }

    /// The line that ties the pair's rings together.
    private func wire(_ count: Int) -> some View {
        UnevenRoundedRectangle(topLeadingRadius: 8, bottomLeadingRadius: 8, style: .continuous)
            .stroke(TrainingLook.pair, lineWidth: 1.5)
            .frame(width: 8, height: CGFloat(count - 1) * 57)
            .mask(alignment: .leading) { Rectangle().frame(width: 7).padding(.vertical, -2) }
            .padding(.leading, 8).padding(.bottom, 28)
            // Rows of the largest text differ in height: the violet field alone ties the pair.
            .opacity(textSize.isAccessibilitySize ? 0 : 1)
            .accessibilityHidden(true)
    }

    private func row(_ exercise: GymExercise) -> some View {
        let line = GymPlanLine(exercise, pounds: LiftUnits.pounds(exercise.name))
        return HStack(spacing: 12) {
            SetRing(sets: line.sets, text: line.ring, color: line.bodyWeight ? TrainingLook.muted : TrainingLook.fill, size: 46)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: ExerciseCatalog.shownName(exercise.name)).font(.body.weight(.semibold)).tracking(-0.3).foregroundStyle(TrainingLook.ink)
                    .lineLimit(2).multilineTextAlignment(.leading)
                (Text(verbatim: line.text).foregroundStyle(TrainingLook.muted)
                    + Text(verbatim: line.weight).fontWeight(.semibold).foregroundStyle(TrainingLook.green))
                    .font(.footnote).lineLimit(textSize.isAccessibilitySize ? 4 : 2).multilineTextAlignment(.leading)
            }
            Spacer(minLength: 0)
        }
        .padding(.leading, 19).padding(.trailing, 14).padding(.vertical, 5)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }
}

/// The warm-up's, stretching's or cardio's movements: a photo or how long it takes in a ring.
struct GymOverviewMoves: View {
    let routine: GymStretching
    let onTap: (GymStretching.Item) -> Void
    /// The parts' order and what is on today.
    var onSections: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(routine.items.enumerated()), id: \.offset) { at, item in
                if at > 0 { Rectangle().fill(TrainingLook.hairline).frame(height: 1).padding(.leading, 77).padding(.trailing, 16).accessibilityHidden(true) }
                Button { onTap(item) } label: {
                    HStack(spacing: 12) {
                        picture(item)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: item.name).font(.body.weight(.semibold)).tracking(-0.3).foregroundStyle(TrainingLook.ink)
                                .lineLimit(2).multilineTextAlignment(.leading)
                            Text(verbatim: item.duration).font(.footnote).monospacedDigit().foregroundStyle(TrainingLook.muted)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.leading, 19).padding(.trailing, 14).padding(.vertical, 5)
                    .frame(minHeight: 56)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.tr("Jak se cvik dělá"))
            }
            if let onSections {
                Button(action: onSections) {
                    Text(verbatim: L10n.pick("Části tréninku", "Workout sections")).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                        .frame(maxWidth: .infinity, minHeight: 52).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 29, style: .continuous))
    }

    @ViewBuilder
    private func picture(_ item: GymStretching.Item) -> some View {
        if let url = item.photoURLs.first {
            AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { TrainingLook.track }
                .frame(width: 46, height: 46)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .accessibilityHidden(true)
        } else {
            SetRing(sets: 1, text: item.seconds > 0 ? String(format: "%d:%02d", item.seconds / 60, item.seconds % 60) : "∞", size: 46)
                .accessibilityHidden(true)
        }
    }
}

/// A quiet row under the list: why this workout, share, move.
struct GymOverviewLink: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Text(verbatim: title).font(.body).foregroundStyle(TrainingLook.ink)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(TrainingLook.muted).accessibilityHidden(true)
            }
            .padding(.horizontal, 18).frame(minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
