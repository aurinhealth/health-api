import Observation
import SwiftUI
import UIKit

// MARK: - A logged gym workout (the done session's detail)

/// A done gym session: time, volume and sets (or the calories), each
/// exercise's sets as a kg × reps table to fix (a missing weight, a set more),
/// its history, and exercises added afterwards. Also for a lifting session
/// from the watch with no plan that day: its sets can be written in here.
struct GymDoneDetail: View {
    @Environment(AppModel.self) private var model
    let date: String
    @Binding var day: GymDay
    /// The session from the watch or Intervals.icu: its length and calories.
    let session: WeekSession?
    /// Saves `day` as it is now.
    let save: () async -> Void
    @State private var history: GymHistory = .empty
    @State private var catalog: [GymCatalogExercise] = []
    @State private var historyFor: String?
    /// An exercise tapped: its sets in a sheet, to see and fix.
    @State private var opened: String?
    @State private var technique: String?
    @State private var picking = false
    @State private var saveTask: Task<Void, Never>?
    @State private var coach: [String: String] = [:]

    private var title: String {
        if let name = day.planName { return name }
        let names = day.exercises.map(\.name)
        return names.isEmpty ? L10n.tr("Silový trénink") : GymCoach.title(names, catalog: catalog)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Concept wgym (trenink-koncept): the header, Workout details, the
            // exercises as rows (a tap shows and fixes each set), then the
            // muscles (GymSessionView) under it.
            // The pinned bar already says "POSILOVNA": no second kind over the name (617 #49).
            WorkoutHero(sport: "strength", title: title, line: when) {
                // Who recorded it, and after a merge whose heart rate and calories count.
                if let line = SourceLine.gym(session) { line.padding(.top, 6) }
            }
            .padding(.top, 20)
            SectionLabel(text: "Podrobnosti tréninku").padding(.top, 28)
            stats.padding(.top, 10)
            if let session, session.kcal != nil, session.kcalEstimate?.value != nil {
                KcalCheck(session: session, date: date)
            }
            // "Splnění plánu": the sets against the plan, every exercise's percent.
            GymComplianceSection(date: date, reload: day.exercises.flatMap(\.sets).filter(\.done).count)
                .padding(.top, 18)
            SectionLabel(text: "Cviky").padding(.top, 28)
            if day.exercises.isEmpty {
                Text("Série z tohoto tréninku tu zatím nejsou. Přidej cviky, ať se počítají do historie a příštích návrhů.")
                    .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(day.exercises.enumerated()), id: \.element.id) { index, exercise in
                        if index > 0 { Divider().overlay(Palette.hairline) }
                        Button { opened = exercise.name } label: { exerciseRow(exercise) }
                            .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 18)
                .cardSurface(cornerRadius: 20)
                .padding(.top, 10)
                Text("Série, opakování a váhy, jak je máš zapsané. Klepni na cvik a uvidíš každou sérii.")
                    .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8).padding(.horizontal, 4)
            }
            Button { picking = true } label: {
                Text(verbatim: "+ " + L10n.tr("Přidat cvik")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.top, 4)
        }
        .task {
            history = await model.gymHistory()
            if !model.demo { catalog = (try? await model.api.gymExercises()) ?? [] }
        }
        .sheet(isPresented: $picking) {
            GymExerciseSearch(date: date, history: history, catalog: catalog, used: Set(day.exercises.map(\.name))) { name in add(name) }
        }
        .sheet(item: Binding(get: { opened.map { Named(name: $0) } }, set: { opened = $0?.name })) { item in
            setsSheet(item.name)
        }
    }

    /// "Friday, November 20, 12:04 to 13:20": the day, and when it began and ended.
    private var when: String {
        let dayText = Fmt.capitalized(Fmt.weekdayDayMonth(date))
        guard let span = Self.span(day: day, session: session) else { return dayText }
        return dayText + ", " + L10n.f("%@ až %@", span.start, span.end)
    }

    /// When it began and ended: the session's start and its minutes, the same
    /// start the Day and Training show and the same length as Duration (611:
    /// 1:16 here against 1:20 there), else the app's own clock of the workout.
    static func span(day: GymDay, session: WeekSession?) -> (start: String, end: String)? {
        if let time = session?.time, let minutes = session?.minutes, minutes > 0 {
            let parts = time.split(separator: ":").compactMap { Int($0) }
            if parts.count >= 2 {
                let end = (parts[0] * 60 + parts[1] + minutes) % 1440
                return (ClockText.format(time), ClockText.format(minutes: end))
            }
        }
        if let start = day.startedAt, let end = day.finishedAt, end > start {
            return (ClockText.format(start), ClockText.format(end))
        }
        return nil
    }

    /// One exercise as a row: its name, "3 × 8" and the top weight, the arrow.
    private func exerciseRow(_ exercise: GymExercise) -> some View {
        let summary = Self.summary(exercise)
        return HStack(spacing: 10) {
            Text(verbatim: exercise.name).font(Typo.body).foregroundStyle(Palette.ink)
                .lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: summary.sets).font(Typo.small).foregroundStyle(Palette.ink).monospacedDigit()
            if let kg = summary.kg {
                Text(verbatim: kg).font(Typo.small).foregroundStyle(Palette.muted).monospacedDigit()
                    .frame(minWidth: 58, alignment: .trailing)
            }
            Image(systemName: "chevron.right").scaledFont(11, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
        }
        .frame(minHeight: 52)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text("Ukáže každou sérii"))
    }

    /// The done work sets as "3 × 8" (a side's set counts once, the reps of the
    /// heaviest set) and the heaviest weight; "0/3" when none is done.
    static func summary(_ exercise: GymExercise) -> (sets: String, kg: String?) {
        let work = exercise.sets.filter(\.work)
        let done = work.filter { $0.done && $0.side != "P" }
        guard !done.isEmpty else { return ("0/\(work.filter { $0.side != "P" }.count)", nil) }
        let top = done.max { (LiftWeight.number($0.kg ?? "") ?? 0) < (LiftWeight.number($1.kg ?? "") ?? 0) }
        let reps = top?.reps.flatMap(LiftWeight.number).map { Fmt.int($0) }
        let pounds = LiftUnits.pounds(exercise.name)
        let kg = (top?.kg.flatMap(LiftWeight.number) ?? 0) > 0
            ? LiftWeight.shown(top?.kg, machineLb: pounds).map { $0 + " " + LiftWeight.unit(machineLb: pounds) } : nil
        return ("\(done.count) × " + (reps ?? "–"), kg)
    }

    /// An exercise's sets as you logged them, to fix: a weight, a set more.
    private func setsSheet(_ name: String) -> some View {
        SheetFrame(title: name, fitted: false) {
            if let exercise = day.exercises.first(where: { $0.name == name }) {
                GymExerciseTable(exercise: exercise,
                                 coachLine: coach[exercise.name],
                                 missingNote: true,
                                 onToggle: { set, kg, reps in toggle(set, kg: kg, reps: reps) },
                                 onEdit: { set, kg, reps in edit(set, kg: kg, reps: reps) },
                                 onRemove: { set in remove(set) },
                                 onHistory: { historyFor = exercise.name },
                                 onTechnique: { technique = exercise.name })
            }
        }
        .glassSheetBackground()
        .sheet(item: Binding(get: { historyFor.map { Named(name: $0) } }, set: { historyFor = $0?.name })) { item in
            TechniqueSheet(exercise: item.name, showHistory: true, history: history, rates: false)
        }
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { TechniqueSheet(exercise: $0.name, history: history, rates: false) }
    }

    // MARK: Stats

    /// Workout details (concept wgym): Duration, Sets, Volume, Exercises, Energy.
    /// The length is the session's, the number Training's row shows.
    private var stats: some View {
        let minutes: Int? = session?.minutes ?? day.loggedMinutes
        let clock = minutes.map { GymCoach.clock($0) }
        // No length known (logged without a start and end): the cell is left out, not "–".
        var cells: [WorkoutStatsCard.Cell] = clock.map { [.init(label: "Trvání", value: $0.value, unit: $0.unit)] } ?? []
        cells += [
            .init(label: "Série", value: String(day.doneWorkSets)),
            .init(label: "Objem", value: Fmt.int(LiftWeight.shownValue(day.volume)), unit: Units.weightUnit),
            .init(label: "Cviky", value: String(day.exercises.filter { $0.doneCount > 0 }.count))
        ]
        if let session, session.kcal != nil {
            // The estimate chosen for flagged calories, with the way back to the device's.
            let store = KcalChoiceStore.shared
            let choice = store.choice(for: session)
            let estimate = session.kcalEstimate?.value
            let shown = choice == "estimate" ? (estimate ?? session.kcal) : session.kcal
            let undo: (() -> Void)? = choice != nil && estimate != nil
                ? { Task { await store.choose(nil, for: session, date: date, model: model) } } : nil
            cells.append(.init(label: "Aktivní energie", value: Fmt.int(shown), unit: "kcal",
                               note: undo == nil ? nil : choice == "estimate" ? L10n.f("původně %@ kcal", Fmt.int(session.kcal)) : L10n.tr("změnit"),
                               noteAction: undo))
        }
        return WorkoutStatsCard(cells: cells)
    }

    // MARK: Changes

    private func toggle(_ set: GymSet, kg: String, reps: String) {
        if set.done {
            day.undo(row: set.row)
        } else {
            let typedKg = kg.trimmingCharacters(in: .whitespaces)
            let typedReps = reps.trimmingCharacters(in: .whitespaces)
            let k = typedKg.isEmpty ? (set.plannedKg ?? "") : LiftWeight.kgText(typedKg)
            let r = typedReps.isEmpty ? (GymCoach.firstNumber(set.plannedReps).map { String($0) } ?? "") : typedReps
            day.complete(row: set.row, kg: k, reps: r, rpe: set.rpe ?? "")
        }
        saveNow()
    }

    /// A past workout: a set with its reps typed in was done, ticked or not.
    private func edit(_ set: GymSet, kg: String, reps: String) {
        let k = LiftWeight.kgText(kg)
        let r = reps.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        if (set.kg ?? "") == k && (set.reps ?? "") == r { return }
        if !set.done && !r.isEmpty {
            day.complete(row: set.row, kg: k, reps: r, rpe: set.rpe ?? "")
        } else {
            day.edit(row: set.row, kg: k, reps: r)
        }
        saveLater()
    }

    private func addSet(_ exercise: GymExercise) {
        guard let last = exercise.sets.last else { return }
        day.addSet(after: last.row)
        saveNow()
    }

    private func remove(_ set: GymSet) {
        day.deleteSet(row: set.row)
        saveNow()
    }

    private func add(_ name: String) {
        let suggestion = GymCoach.suggest(name, history: history, before: date, catalog: catalog.first { $0.name == name })
        day.ensureHeader(date: date)
        day.appendExercise(name, suggestion: suggestion)
        coach[name] = suggestion.line
        saveNow()
    }

    private func saveNow() {
        saveTask?.cancel()
        saveTask = nil
        Task { await save() }
    }

    /// Typing in a done set's fields: saved when it stops.
    private func saveLater() {
        saveTask?.cancel()
        saveTask = Task {
            try? await Task.sleep(for: .milliseconds(900))
            guard !Task.isCancelled else { return }
            await save()
        }
    }
}

/// "Čas 1:02 h": a label over a serif number.
struct GymStat: View {
    let label: String
    let value: String
    var unit: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(Typo.small).foregroundStyle(Palette.muted)
            NumberText(value: value, unit: unit, size: 30)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Calories to check

/// The calories the session counts with: the user's choice for a flagged
/// session is sent at once and shown before the server answers.
@MainActor
@Observable
final class KcalChoiceStore {
    static let shared = KcalChoiceStore()
    /// Session id → the choice made on this phone ("" back to automatic).
    var chosen: [String: String] = [:]
    var busy: Set<String> = []
    var error: String?

    func choice(for session: WeekSession) -> String? {
        if let local = chosen[session.id] { return local.isEmpty ? nil : local }
        return session.kcalChoice
    }

    func choose(_ choice: String?, for session: WeekSession, date: String, model: AppModel) async {
        chosen[session.id] = choice ?? ""
        error = nil
        guard !model.demo else { return }
        busy.insert(session.id)
        defer { busy.remove(session.id) }
        do {
            try await model.api.setEnergyChoice(activityId: session.id, date: date, choice: choice)
            async let training: Void = model.refreshTraining()
            await model.refresh()
            await training
        } catch {
            chosen[session.id] = nil
            self.error = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription)
        }
    }
}

/// The amber card while a session's device calories wait for a check.
struct KcalCheck: View {
    @Environment(AppModel.self) private var model
    let session: WeekSession
    let date: String
    private var store: KcalChoiceStore { KcalChoiceStore.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if store.choice(for: session) == nil, let kcal = session.kcal, let estimate = session.kcalEstimate?.value {
                KcalCheckCard(device: kcal, estimate: estimate, low: session.kcalEstimate?.low, high: session.kcalEstimate?.high,
                              minutes: session.sport == "strength" ? session.minutes : nil, reason: session.kcalEstimate?.reason, busy: store.busy.contains(session.id)) { choice in
                    Task { await store.choose(choice, for: session, date: date, model: model) }
                }
                .padding(.top, 18)
            }
            if let error = store.error {
                Text(error).font(Typo.small).foregroundStyle(Palette.red).padding(.top, 8)
            }
        }
    }
}

struct KcalCheckCard: View {
    let device: Double
    let estimate: Double
    var low: Double? = nil
    var high: Double? = nil
    var minutes: Int? = nil
    var reason: String? = nil
    var busy = false
    let choose: (String) -> Void

    private var sentence: String {
        if let minutes, minutes > 0 {
            return L10n.f("Hodinky ukazují %@ kcal. Za %@ posilovny je realita spíš kolem %@ kcal.",
                          Fmt.int(device), Fmt.hoursMinutesLong(Double(minutes)), Fmt.int(estimate))
        }
        return L10n.f("Hodinky ukazují %@ kcal. Realita je spíš kolem %@ kcal.", Fmt.int(device), Fmt.int(estimate))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Kalorie k ověření", systemImage: "exclamationmark.triangle")
                .font(Typo.bodyStrong).foregroundStyle(Palette.amber)
            Text(sentence).font(Typo.coach(19)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            if let reason, !reason.isEmpty {
                Text(reason).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            }
            KcalRangeBar(device: device, estimate: estimate, low: low ?? estimate, high: high ?? estimate)
                .padding(.top, 6)
            HStack {
                Text(L10n.f("odhad %@", Fmt.int(estimate))).foregroundStyle(Palette.green)
                Spacer()
                Text(L10n.f("hodinky %@", Fmt.int(device))).foregroundStyle(Palette.rust)
            }
            .font(Typo.caption)
            HStack(spacing: 10) {
                Button { choose("estimate") } label: {
                    Text(L10n.f("Počítat %@", Fmt.int(estimate))).font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 44)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                Button { choose("device") } label: {
                    Text(L10n.f("Nechat %@", Fmt.int(device))).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 44)
                        .overlay { Capsule().stroke(Palette.ink.opacity(0.22), lineWidth: 1) }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
            .disabled(busy)
            .padding(.top, 4)
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.amberSoft, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

/// The estimate's range in green with its dot, the watch's number in red.
struct KcalRangeBar: View {
    let device: Double
    let estimate: Double
    let low: Double
    let high: Double

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width
            let top = max(max(device, high), 1) * 1.1
            let x: (Double) -> CGFloat = { v in width * CGFloat(min(max(v / top, 0), 1)) }
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.track).frame(height: 6)
                Capsule().fill(Palette.green.opacity(0.5)).frame(width: max(x(high) - x(low), 6), height: 6).offset(x: x(low))
                Circle().fill(Palette.green).frame(width: 12, height: 12)
                    .overlay { Circle().stroke(Palette.amberSoft, lineWidth: 2) }
                    .offset(x: x(estimate) - 6)
                Circle().fill(Palette.rust).frame(width: 12, height: 12)
                    .overlay { Circle().stroke(Palette.amberSoft, lineWidth: 2) }
                    .offset(x: x(device) - 6)
            }
            .frame(height: 12)
        }
        .frame(height: 12)
        .accessibilityHidden(true)
    }
}

// MARK: - The sets as a table

/// An exercise's sets as rows of kg × reps with a tick; the coach's line above.
struct GymExerciseTable: View {
    let exercise: GymExercise
    var coachLine: String? = nil
    /// Short notes under a set (a lighter weight after a set short of its reps).
    var notes: [Int: String] = [:]
    /// The set to do now.
    var highlight: Int? = nil
    /// A past workout: a set not done is missing (fill it in or delete it).
    var missingNote = false
    var onToggle: (GymSet, String, String) -> Void
    var onEdit: ((GymSet, String, String) -> Void)? = nil
    var onAddSet: (() -> Void)? = nil
    var onRemove: ((GymSet) -> Void)? = nil
    var onHistory: (() -> Void)? = nil
    /// The "i": how the exercise is done (TechniqueSheet).
    var onTechnique: (() -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let large = textSize.isAccessibilitySize
        Card {
            // The largest text: the name on its own line, History and the "i" under it.
            let title = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .center, spacing: 10))
            title {
                Text(exercise.name).font(.headline).foregroundStyle(Palette.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if onHistory != nil || onTechnique != nil {
                    HStack(spacing: 10) {
                        if let onHistory {
                            Button(action: onHistory) {
                                Label("Historie", systemImage: "chart.bar.fill").labelStyle(TitleAndOptionalIcon(hasIcon: true))
                                    .lineLimit(1)
                            }
                            .font(Typo.small.weight(.semibold))
                            .foregroundStyle(Palette.muted)
                            .buttonStyle(.borderless)
                        }
                        if large { Spacer(minLength: 0) }
                        if let onTechnique { SmallInfoButton(action: onTechnique) }
                    }
                    .fixedSize(horizontal: !large, vertical: false)
                }
            }
            if let coachLine { GymCoachLine(text: coachLine) }
            HStack(spacing: 10) {
                Text("#").frame(width: GymSetTableRow.numberWidth(side: false, large: large), alignment: .leading)
                Text(verbatim: LiftWeight.unit().uppercased())
                    .frame(width: large ? nil : 84, alignment: .leading).frame(maxWidth: large ? .infinity : nil, alignment: .leading)
                Text("OPAK.")
                    .frame(width: large ? nil : 70, alignment: .leading).frame(maxWidth: large ? .infinity : nil, alignment: .leading)
                if large {
                    // As wide as the row's tick.
                    Image(systemName: "circle").font(.system(size: 28)).hidden().accessibilityHidden(true)
                } else {
                    Spacer()
                }
            }
            .scaledFont(11, weight: .medium)
            .tracking(1.2)
            .foregroundStyle(Palette.muted)
            VStack(alignment: .leading, spacing: 8) {
                ForEach(exercise.sets) { (set: GymSet) in
                    VStack(alignment: .leading, spacing: 3) {
                        GymSetTableRow(set: set,
                                       highlighted: set.row == highlight,
                                       editable: onEdit != nil,
                                       onToggle: { kg, reps in onToggle(set, kg, reps) },
                                       onEdit: { kg, reps in onEdit?(set, kg, reps) })
                            // Swiped left: just this set goes away.
                            .modifier(SwipeToDelete(enabled: onRemove != nil) { onRemove?(set) })
                        if let note = notes[set.row] {
                            Text(note).font(Typo.tiny.weight(.medium)).foregroundStyle(Palette.amber).padding(.leading, 32)
                        } else if set.warmup && set.row == highlight {
                            Text("rozcvička").font(Typo.tiny.weight(.medium)).foregroundStyle(Palette.amber).padding(.leading, 32)
                        }
                    }
                }
            }
            if missingNote, let missing = exercise.sets.first(where: { !$0.done }) {
                HStack(alignment: .firstTextBaseline) {
                    Text(L10n.f("Série %@ není vyplněná: doplň opakování, nebo ji přejetím doleva smaž.", missing.warmup ? "W" : missing.number))
                        .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 8)
                }
            }
            if let onAddSet {
                HStack(spacing: 16) {
                    Button(action: onAddSet) { Label("Přidat sérii", systemImage: "plus") }
                    Spacer()
                }
                .font(Typo.caption.weight(.semibold))
                .foregroundStyle(Palette.muted)
                .buttonStyle(.borderless)
            }
        }
    }
}

/// One set: "R" or its number, kg, reps and the tick. A set not done shows
/// the suggestion in grey; ticking it takes what was typed, else the suggestion.
struct GymSetTableRow: View {
    let set: GymSet
    var highlighted = false
    /// A done set's numbers can still be corrected.
    var editable = false
    var onToggle: (String, String) -> Void
    var onEdit: (String, String) -> Void = { _, _ in }
    @State private var kg = ""
    @State private var reps = ""
    @Environment(\.dynamicTypeSize) private var textSize

    /// The column of the set's number.
    static func numberWidth(side: Bool, large: Bool) -> CGFloat { large ? (side ? 76 : 40) : side ? 36 : 22 }

    var body: some View {
        HStack(spacing: 10) {
            // By sides the number stands once, on the left side's row, as in the live
            // workout (it read 1, 1, 2, 2, Tapwright build 602).
            HStack(spacing: 4) {
                Text(set.warmup ? "R" : set.drop ? "↳" : set.side == "P" ? "" : set.number)
                    .font(Typo.number(18))
                    .foregroundStyle(set.warmup ? Palette.faint : Palette.muted)
                if let side = set.side {
                    Text(verbatim: GymSides.letter(side)).font(.caption.weight(.bold)).foregroundStyle(Palette.muted)
                }
            }
            .frame(width: Self.numberWidth(side: set.side != nil, large: textSize.isAccessibilitySize), alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(set.warmup ? L10n.tr("Rozcvičovací série") : L10n.f("Série %@", set.number))
            field($kg, placeholder: LiftWeight.shown(set.plannedKg) ?? "—", width: 84, keyboard: .decimalPad)
            field($reps, placeholder: GymCoach.firstNumber(set.plannedReps).map { String($0) } ?? "—", width: 70, keyboard: .numberPad)
            Spacer(minLength: 4)
            Button { onToggle(kg, reps) } label: {
                Image(systemName: set.done ? "checkmark.circle.fill" : "circle")
                    .scaledFont(28)
                    .foregroundStyle(set.done ? Palette.green : highlighted ? Palette.amberBar : Palette.faint)
            }
            .buttonStyle(.borderless)
            .sensoryFeedback(.impact(weight: .light), trigger: set.done) { was, now in !was && now }
            .accessibilityLabel(L10n.tr(set.done ? "Hotovo, klepnutím vrátit" : "Označit sérii jako hotovou"))
        }
        .onAppear { fill(set) }
        .onChange(of: set) { _, next in fill(next) }
        // Typed numbers are kept also before the tick (Uložit no longer loses them).
        .onChange(of: kg) { _, _ in if editable { onEdit(kg, reps) } }
        .onChange(of: reps) { _, _ in if editable { onEdit(kg, reps) } }
    }

    /// The saved numbers, unless the field already says the same ("82," while typing 82,5).
    private func fill(_ set: GymSet) {
        let savedKg = LiftWeight.shown(set.kg) ?? ""
        if LiftWeight.number(kg) != LiftWeight.number(savedKg) || (kg.isEmpty != savedKg.isEmpty) { kg = savedKg }
        let savedReps = set.reps ?? ""
        if LiftWeight.number(reps) != LiftWeight.number(savedReps) || (reps.isEmpty != savedReps.isEmpty) { reps = savedReps }
    }

    private func field(_ text: Binding<String>, placeholder: String, width: CGFloat, keyboard: UIKeyboardType) -> some View {
        TextField(placeholder, text: keyboard == .decimalPad ? text.weightTyped : text)
            .keyboardType(keyboard)
            .font(Typo.number(20))
            .foregroundStyle(Palette.ink)
            .padding(.horizontal, 12)
            // The largest text takes the whole row, or the numbers are cut.
            .frame(width: textSize.isAccessibilitySize ? nil : width, height: textSize.isAccessibilitySize ? nil : 40)
            .frame(maxWidth: textSize.isAccessibilitySize ? .infinity : nil, minHeight: 40)
            .background(highlighted && !set.done ? Palette.amberSoft : Palette.track, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .disabled(set.done && !editable)
    }
}

/// The coach's short line: an amber note with a sparkle.
struct GymCoachLine: View {
    let text: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: "sparkles").scaledFont(13).foregroundStyle(Palette.amber)
            Text(text).font(Typo.coach(17)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.amberSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

// MARK: - Adding an exercise

/// Search the exercises: the recent ones first with how they went last time
/// ("minule 82,5 kg × 6"), the catalog while searching or with a muscle
/// picked. Cards like Nahradit cvik's; "Vybrat jiný cvik" says over the title
/// which exercise the pick replaces.
struct GymExerciseSearch: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var model
    let date: String
    let history: GymHistory
    let catalog: [GymCatalogExercise]
    let used: Set<String>
    /// "Vybrat jiný cvik" in Režim tréninku: the pick takes the place of an exercise.
    var title = "Přidat cvik"
    /// Over the title: "Místo cviku Cable rear delt fly".
    var eyebrow: String? = nil
    /// "Vybrat jiný cvik": the exercises already in the workout are left out,
    /// a swap to one of them would join its sets to the other one's.
    var hideUsed = false
    let pick: (String) -> Void
    @State private var query = ""
    @State private var muscle: String?
    /// Only exercises whose main muscle is rested (Svaly), as in Cviky.
    @State private var rested = false
    @State private var technique: String?

    struct Item: Identifiable {
        let name: String
        let caption: String
        var id: String { name }
    }

    private var items: [Item] {
        let words = ExerciseCatalog.fold(query).split(separator: " ").map(String.init)
        let matches: (String) -> Bool = { name in
            let entry = catalog.first { $0.name == name }
            if let muscle, !(entry.map { ExerciseCatalog.works($0, muscle) } ?? false) { return false }
            if rested, let entry, !ExerciseCatalog.ready(entry, model.muscles) { return false }
            let folded = ExerciseCatalog.fold([name, entry?.muscle ?? "", entry?.station ?? "", entry?.search ?? ""].joined(separator: " "))
            return words.allSatisfy { folded.contains($0) }
        }
        var out: [Item] = []
        var seen: Set<String> = hideUsed ? used : []
        for exercise in history.recent(before: date) {
            guard !seen.contains(exercise.name), matches(exercise.name),
                  let last = exercise.sessions.first(where: { $0.date < date }) else { continue }
            out.append(Item(name: exercise.name, caption: GymCoach.lastText(last)))
            seen.insert(exercise.name)
        }
        if !words.isEmpty || muscle != nil || rested || out.isEmpty {
            for entry in catalog where !seen.contains(entry.name) && entry.fits != false {
                guard matches(entry.name) else { continue }
                out.append(Item(name: entry.name, caption: [entry.muscle, entry.station].compactMap { $0?.nilIfBlank }.joined(separator: ", ")))
                seen.insert(entry.name)
            }
        }
        // A name typed finds the exercises the place has no equipment for too,
        // after those it has, so "cable" never says Nothing found (TF 671).
        if !words.isEmpty {
            for entry in catalog where !seen.contains(entry.name) && entry.fits == false && matches(entry.name) {
                out.append(Item(name: entry.name, caption: L10n.tr("Mimo vybavení tohoto místa")))
                seen.insert(entry.name)
            }
        }
        return Array(out.prefix(60))
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 8) {
                header
                searchField.padding(.top, 8)
                chips.padding(.top, 4)
                if query.isEmpty && muscle == nil && !rested && !history.recent(before: date).isEmpty {
                    SectionLabel(text: "Naposledy").padding(.horizontal, 4).padding(.top, 8)
                }
                ForEach(items) { (item: Item) in
                    card(item)
                }
                if items.isEmpty {
                    Text("Nic se nenašlo.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 20)
                        .frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 24)
            .padding(.bottom, 20)
        }
        .background(alignment: .top) {
            RadialGradient(colors: [Palette.amberSoft, Palette.background.opacity(0)], center: .top, startRadius: 0, endRadius: 320)
                .frame(height: 260).ignoresSafeArea().allowsHitTesting(false)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Palette.sheet)
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { item in
            TechniqueSheet(exercise: item.name)
        }
        // Odpočaté needs today's muscles (read again only when stale).
        .task { if model.musclesStale { await model.loadMuscles() } }
    }

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                if let eyebrow { SectionLabel(text: eyebrow) }
                Text(L10n.tr(title)).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            CircleButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
        }
        .padding(.horizontal, 4)
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
            TextField("Hledat cvik nebo stroj", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .background(Palette.track, in: Capsule())
    }

    private var chips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                chip(L10n.tr("Vše"), muscle == nil && !rested) { muscle = nil; rested = false }
                if model.muscles.map({ !$0.tired.isEmpty }) == true {
                    chip(L10n.tr("Odpočaté"), rested, dot: Palette.green) { rested.toggle() }
                }
                ForEach(BodyFigure.choices, id: \.self) { id in
                    chip(BodyFigure.label(id), muscle == id) { muscle = muscle == id ? nil : id }
                }
            }
            .padding(.horizontal, 20)
        }
        .scrollIndicators(.hidden)
        .padding(.horizontal, -20)
    }

    private func chip(_ text: String, _ on: Bool, dot: Color? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let dot { Circle().fill(dot).frame(width: 7, height: 7) }
                Text(verbatim: text)
            }
                .font(.footnote.weight(.medium))
                .foregroundStyle(on ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 12).frame(height: 30)
                .background(on ? Palette.button : Palette.track, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private func card(_ item: Item) -> some View {
        HStack(spacing: 12) {
            Button {
                pick(item.name)
                dismiss()
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "dumbbell.fill").scaledFont(15, cap: .denseCap).foregroundStyle(Palette.amber)
                        .frame(width: 40, height: 40).background(Palette.amberSoft, in: Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: ExerciseCatalog.shownName(item.name))
                            .font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading)
                        let caption = [item.caption.nilIfBlank, used.contains(item.name) ? L10n.tr("v tréninku") : nil]
                            .compactMap { $0 }.joined(separator: ", ")
                        if !caption.isEmpty {
                            Text(verbatim: caption).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            SmallInfoButton(label: L10n.f("Jak na %@", item.name)) { technique = item.name }
        }
        .padding(.leading, 12).padding(.trailing, 12).padding(.vertical, 10)
        .cardSurface(cornerRadius: 20)
    }
}

// MARK: - An exercise's history

/// What to lift next time, the records, the past sessions set by set and the
/// progress on their days (Petr 2026-11-07, doc "Historie cviku: návrh").
struct ExerciseHistorySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let name: String
    let exercise: GymHistory.Exercise?
    /// Rekordy: the star that pins the exercise to the top.
    var pinned: Binding<Bool>? = nil
    /// Opened in a running workout: its plan is on screen, so no "Next time".
    var inWorkout = false
    /// Inside the exercise sheet's History tab (TechniqueSheet): no name, Close or own scroll.
    var embedded = false
    /// The plan's sets and reps ("4", "5-8") for Next time, when the sheet has a plan.
    var planSets: Int? = nil
    var planReps: String? = nil
    /// The caller's history already covers `recordDays` (Rekordy): no second load.
    var fullHistory = false
    @State private var metric = Metric.heaviest
    /// The last 24 months of the exercise, so its records are the same everywhere.
    @State private var longer: GymHistory.Exercise?
    /// The day opened from the list: its sets as they were done.
    @State private var openedDay: String?
    /// The ⓘ open under the records: oneRepMax or volume.
    @State private var info: Metric?

    /// Records cover the same 24 months in a workout, the exercise sheet and Rekordy.
    static let recordDays = 730
    /// Under "Nejvyšší objem" and a day's sets: the same words, so they can't differ.
    static let notCounted = "Rozcvička a dropsety se nepočítají."

    private var shown: GymHistory.Exercise? { longer ?? exercise }

    /// A machine in pounds: its weights, steps and records in pounds (611.1:
    /// Pec deck 100 lb was 45.36 kg, "PR +0.36 kg").
    private var lb: Bool { LiftUnits.pounds(exercise?.name ?? name) }
    private var unit: String { LiftWeight.unit(machineLb: lb) }
    private func weight(_ kg: Double) -> String { GymCoach.shown(kg, machineLb: lb) }
    /// A volume (kg × reps) in the screen's unit, unrounded to a machine step.
    private func volumeValue(_ kg: Double) -> Double { lb ? Units.pounds(kg) : LiftWeight.shownValue(kg) }

    enum Metric: String, CaseIterable {
        case heaviest, oneRepMax, volume

        var title: String {
            switch self {
            case .heaviest: return L10n.tr("Nejtěžší série")
            case .oneRepMax: return L10n.tr("Odhad 1RM")
            case .volume: return L10n.tr("Objem")
            }
        }
    }

    /// The sessions the list shows; the chart takes all of the history.
    static let listed = 12

    var body: some View {
        Group {
            if embedded {
                VStack(alignment: .leading, spacing: 0) {
                    if let openedDay { dayView(openedDay) } else { history }
                }
            } else if let openedDay {
                PageScroll { dayView(openedDay).padding(24) }
                    .presentationDetents([.medium, .large])
                    .glassSheetBackground()
            } else {
                sheet
            }
        }
        .task { await loadLonger() }
    }

    /// A day from the list: "‹ Historie" back; the whole workout only outside a workout.
    private func dayView(_ date: String) -> some View {
        ExerciseDayView(name: shown?.name ?? name, date: date, wholeWorkout: !inWorkout, machineLb: lb,
                        meta: meta, back: { openedDay = nil }, close: embedded ? nil : { dismiss() })
    }

    /// The same 24 months of records everywhere (Rekordy loads them itself).
    private func loadLonger() async {
        guard !model.demo, !fullHistory, longer == nil,
              let all = try? await model.api.gymHistory(days: Self.recordDays) else { return }
        longer = all.exercise(exercise?.name ?? name)
    }

    @ViewBuilder
    private var history: some View {
        if let exercise = shown, !exercise.sessions.isEmpty {
            content(exercise)
        } else {
            Text("Tenhle cvik zatím nemá žádnou historii. Po prvním tréninku tu uvidíš váhy a vývoj.")
                .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 18)
        }
    }

    private var sheet: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(name).font(.title2.weight(.semibold)).foregroundStyle(Palette.ink)
                    Spacer()
                    if let pinned {
                        Button { pinned.wrappedValue.toggle() } label: {
                            Image(systemName: pinned.wrappedValue ? "star.fill" : "star")
                                .scaledFont(17, cap: .denseCap).foregroundStyle(pinned.wrappedValue ? Palette.amber : Palette.faint)
                                .frame(width: 32, height: 32).tapTarget(width: 32, height: 32)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.tr(pinned.wrappedValue ? "Odepnout" : "Připnout nahoru"))
                    }
                    Button("Zavřít") { dismiss() }.font(.subheadline).foregroundStyle(Palette.muted)
                }
                history
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .glassSheetBackground()
    }

    @ViewBuilder
    private func content(_ raw: GymHistory.Exercise) -> some View {
        let exercise = GymCoach.shown(raw, machineLb: lb)
        if !inWorkout { nextTime(exercise, suggested: Self.suggestedKg(raw)) }
        records(exercise)
        sessions(exercise)
        if exercise.sessions.count >= 3 { progress(exercise) }
    }

    // MARK: Next time

    /// The last session one step on: the machine's step and the plan's sets
    /// and reps (611.1: "47.86 kg × 8" against 3 × 10–15, 2 sets against 4).
    @ViewBuilder
    private func nextTime(_ exercise: GymHistory.Exercise, suggested: Double?) -> some View {
        if let last = exercise.sessions.first {
            let range = GymSessionMath.repRange(planReps)
            let next = GymCoach.nextTime(last, step: GymSessionMath.step(exercise, machineLb: lb), sets: planSets, reps: range,
                                         server: suggested.map { GymSessionMath.shown(GymHistory.Lift(kg: $0, reps: nil, target: nil, rpe: nil), machineLb: lb).kg ?? $0 })
            let reps = range != nil ? Fmt.range(planReps ?? "") : String(next.reps)
            VStack(alignment: .leading, spacing: 4) {
                SectionLabel(text: "Příště")
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if let kg = next.kg {
                        NumberText(value: weight(kg), unit: unit, size: 28)
                        Text(verbatim: "× \(reps), " + L10n.plural("%lld sérií", next.sets))
                    } else {
                        Text(verbatim: (range != nil ? reps + " " + L10n.tr("opakování") : L10n.plural("%lld opakování", next.reps)) + ", " + L10n.plural("%lld sérií", next.sets))
                    }
                }
                .font(.body).foregroundStyle(Palette.secondary)
                Text(verbatim: nextLine(last, kg: next.kg, hit: next.hit)).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .cardSurface(cornerRadius: 18)
            .padding(.top, 18)
            .accessibilityElement(children: .combine)
        }
    }

    /// The weight Training mode would give tomorrow (GymCoach.suggest: the
    /// server's next weight, a break of 14 days holds it, over 21 days 10 % less),
    /// so the library's "Příště" and the workout say the same.
    static func suggestedKg(_ exercise: GymHistory.Exercise) -> Double? {
        GymCoach.suggest(exercise.name, history: GymHistory(exercises: [exercise]),
                         before: ISODay.shift(APIClient.localToday(), 1), catalog: nil).work.first?.kg
    }

    /// "Minule 38 × 9, 9, 7. Příště zůstaň na 38 kg a dotáhni všechna opakování.":
    /// Training mode's line (GymCoach.suggest), for next time instead of today.
    private func nextLine(_ last: GymHistory.Session, kg: Double?, hit: Bool) -> String {
        let reps = GymCoach.repsList(last)
        if let top = GymCoach.topKg(last), let kg {
            if kg < top - 0.01 { return L10n.f(GymCoach.allHit(last) ? "Minule %@ na hraně. Příště uber na %@ %@." : "Minule %@. Příště uber na %@ %@.", GymCoach.lastSets(last, machineLb: lb), weight(kg), unit) }
            return hit
                ? L10n.f("Minule %@ a šlo to. Příště zkus %@ %@.", GymCoach.lastSets(last, machineLb: lb), weight(kg), unit)
                : L10n.f("Minule %@. Příště zůstaň na %@ %@ a dotáhni všechna opakování.", GymCoach.lastSets(last, machineLb: lb), weight(kg), unit)
        }
        return hit ? L10n.f("Minule %@ opakování a šlo to. Příště zkus o jedno víc.", reps)
                   : L10n.f("Minule %@ opakování. Příště je zkus dotáhnout.", reps)
    }

    // MARK: Records

    /// Side by side, or under each other when the numbers don't fit (large text).
    private func records(_ exercise: GymHistory.Exercise) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 12) { recordCells(exercise) }
                VStack(alignment: .leading, spacing: 12) { recordCells(exercise) }
            }
            if let info {
                Text(verbatim: Self.explain(info)).font(Typo.small).foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            }
            Text("Rekordy za posledních 24 měsíců").font(Typo.tiny).foregroundStyle(Palette.muted)
        }
        .padding(.top, 22)
    }

    static func explain(_ metric: Metric) -> String {
        metric == .volume
            ? L10n.tr("Součet váha × opakování ze všech sérií jednoho tréninku.") + " " + L10n.tr(notCounted)
            : L10n.tr("Kolik bys zvedl na jedno opakování, spočítané z nejlepší série do 12 opakování. Je to odhad, ne změřená hodnota.")
    }

    @ViewBuilder
    private func recordCells(_ exercise: GymHistory.Exercise) -> some View {
        Group {
            if let heaviest = GymCoach.heaviestSet(exercise), let kg = heaviest.lift.kg {
                record("Nejtěžší série", weight(kg), unit + " × " + Fmt.int(heaviest.lift.reps ?? 0), Fmt.dayMonthShort(heaviest.date))
                if let max = GymCoach.oneRepMax(exercise) {
                    record("Odhad 1RM", weight(max.kg), unit, L10n.tr("odhad") + ", " + Fmt.dayMonthShort(max.date), info: .oneRepMax)
                }
                if let volume = GymCoach.bestVolume(exercise) {
                    record("Nejvyšší objem", Fmt.int(volumeValue(volume.kg)), unit, L10n.tr("jeden trénink") + ", " + Fmt.dayMonthShort(volume.date), info: .volume)
                }
            } else {
                // Body weight: reps instead of kilos.
                if let most = GymCoach.mostReps(exercise) {
                    record("Nejvíc opakování", String(most.reps), nil, L10n.tr("jedna série") + ", " + Fmt.dayMonthShort(most.date))
                }
                if let most = GymCoach.mostSessionReps(exercise) {
                    record("Nejvíc za trénink", String(most.reps), nil, Fmt.dayMonthShort(most.date))
                }
            }
        }
    }

    /// A record; with `info` the whole cell opens its explanation (ⓘ), not just the small icon.
    @ViewBuilder
    private func record(_ label: String, _ value: String, _ unit: String?, _ foot: String, info metric: Metric? = nil) -> some View {
        let cell = VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                Text(label).font(Typo.small).foregroundStyle(Palette.muted)
                if metric != nil { Image(systemName: "info.circle").font(Typo.tiny).foregroundStyle(Palette.muted) }
            }
            NumberText(value: value, unit: unit, size: 30).lineLimit(1).minimumScaleFactor(0.7)
            Text(verbatim: foot).font(Typo.tiny).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        if let metric {
            Button { info = info == metric ? nil : metric } label: { cell }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityHint(L10n.tr("Ukáže, jak se to počítá"))
        } else {
            cell.accessibilityElement(children: .combine)
        }
    }

    // MARK: Sessions

    private func sessions(_ exercise: GymHistory.Exercise) -> some View {
        let all = exercise.sessions
        let prs = GymCoach.recordSets(exercise)
        let realToday = APIClient.localToday()
        return VStack(spacing: 0) {
            ForEach(Array(all.prefix(Self.listed).enumerated()), id: \.element.id) { i, session in
                let previous = i + 1 < all.count ? all[i + 1] : nil
                Button { openedDay = session.date } label: {
                    HStack(alignment: .center, spacing: 10) {
                        VStack(alignment: .leading, spacing: 7) {
                            HStack(alignment: .firstTextBaseline) {
                                Text(verbatim: session.date == realToday ? L10n.tr("Dnes") : Fmt.weekdayShort(session.date) + " " + Fmt.dayMonthShort(session.date))
                                    .font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                                Spacer()
                                if let change = GymCoach.change(session, from: previous, machineLb: lb) {
                                    Text(verbatim: change).font(Typo.small.weight(.medium)).foregroundStyle(Palette.secondary)
                                }
                            }
                            SetChips(sets: session.sets, record: prs[session.date], machineLb: lb)
                            Text(verbatim: meta(session)).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Image(systemName: "chevron.right").font(Typo.small.weight(.semibold)).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .overlay(alignment: .bottom) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                .accessibilityElement(children: .combine)
                .accessibilityHint(L10n.tr("Ukáže série toho dne"))
            }
        }
        .padding(.top, 14)
    }

    /// "3 série, 950 kg": the list row and a day's footer.
    private func meta(_ session: GymHistory.Session) -> String {
        let volume = GymCoach.volume(session)
        let sets = L10n.plural("%lld sérií", session.sets.count)
        return volume > 0 ? sets + ", " + Fmt.int(volumeValue(volume)) + " " + unit : sets
    }

    // MARK: Progress

    @ViewBuilder
    private func progress(_ exercise: GymHistory.Exercise) -> some View {
        let points: [(date: String, value: Double)] = exercise.sessions.reversed().compactMap { session in
            guard let v = value(session) else { return nil }
            return (session.date, v)
        }
        if points.count >= 3, let first = points.first, let last = points.last,
           let lo = points.map(\.value).min(), let hi = points.map(\.value).max() {
            let shown = { (v: Double) in volumeValue(v) }
            let text = { (v: Double) in metric == .volume ? Fmt.int(shown(v)) + " " + unit : weight(v) + " " + unit }
            let change = last.value - first.value
            HStack(alignment: .firstTextBaseline) {
                Text("Vývoj").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                Spacer()
                if abs(change) >= 0.05 {
                    Text(verbatim: L10n.f("%@ od %@", (change > 0 ? "+" : "−") + text(abs(change)), Fmt.dayMonthShort(first.date)))
                        .font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
            .padding(.top, 24)
            Picker("Vývoj", selection: $metric) {
                ForEach(Metric.allCases, id: \.self) { Text($0.title).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding(.top, 10)
            let pad = max((shown(hi) - shown(lo)) * 0.1, metric == .volume ? 25 : 2.5)
            DatedLineChart(points: points.map { (ISODay.date($0.date) ?? .distantPast, shown($0.value)) },
                           lo: shown(lo) - pad, hi: shown(hi) + pad, height: 150,
                           ticks: Set([lo, hi]).map { ScaleTick(value: shown($0), text: text($0)) })
                .padding(.top, 14)
            HStack {
                Text(verbatim: Fmt.dayMonthShort(first.date))
                Spacer()
                Text(verbatim: last.date == APIClient.localToday() ? L10n.tr("dnes") : Fmt.dayMonthShort(last.date))
            }
            .font(Typo.caption).foregroundStyle(Palette.muted)
            .padding(.trailing, scaleWidth)
            .padding(.top, 6)
            .accessibilityElement(children: .combine)
        }
    }

    private func value(_ session: GymHistory.Session) -> Double? {
        switch metric {
        case .heaviest: return GymCoach.topKg(session)
        case .oneRepMax: return session.sets.map(GymSessionMath.e1rm).max().flatMap { $0 > 0 ? $0 : nil }
        case .volume: let v = GymCoach.volume(session); return v > 0 ? v : nil
        }
    }
}

/// A day opened from an exercise's history: its sets as they were done,
/// read-only. Warm-ups and drop sets are grey without effort; the footer counts
/// the work sets like the list row. An exercise done twice that day shows two
/// tables. Outside a workout "Otevřít celý trénink" shows the day's other exercises too.
struct ExerciseDayView: View {
    @Environment(AppModel.self) private var model
    let name: String
    let date: String
    /// Outside a workout the whole workout can be opened (in one it's on screen already).
    let wholeWorkout: Bool
    let machineLb: Bool
    /// The list row's "2 série, 540 kg" (ExerciseHistorySheet.meta).
    let meta: (GymHistory.Session) -> String
    let back: () -> Void
    /// The history sheet's Close; nil inside the exercise sheet, which has its own.
    let close: (() -> Void)?
    @State private var day: GymDay?
    @State private var error: String?
    @State private var whole = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Button(action: back) {
                    HStack(spacing: 4) {
                        Image(systemName: "chevron.left").font(.subheadline.weight(.semibold))
                        Text("Historie")
                    }
                    .frame(minHeight: 44).contentShape(Rectangle())
                }
                .font(.subheadline).foregroundStyle(Palette.ink).buttonStyle(.plain)
                Spacer()
                if let close {
                    Button("Zavřít", action: close).font(.subheadline).foregroundStyle(Palette.muted).frame(minHeight: 44)
                }
            }
            Text(verbatim: Fmt.weekdayShort(date) + " " + Fmt.dayMonthShort(date))
                .font(.title2.weight(.semibold)).foregroundStyle(Palette.ink).padding(.top, 6)
            Text(verbatim: name).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 2)
            if let day {
                let mine = Self.tables(day.exercises, for: name)
                let shown = whole ? day.exercises.filter { $0.sets.contains(where: \.done) } : mine
                if shown.isEmpty {
                    Text("Série z tohoto dne tu nejsou.").font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 18)
                }
                ForEach(shown) { exercise in
                    if whole || mine.count > 1 {
                        Text(verbatim: exercise.name).font(.headline).foregroundStyle(Palette.ink).padding(.top, 22)
                    }
                    let sets = exercise.sets.filter(\.done)
                    DoneSetsTable(sets: sets, machineLb: machineLb && Self.same(exercise.name, name),
                                  footer: Self.footer(sets, meta: meta))
                        .padding(.top, whole || mine.count > 1 ? 8 : 18)
                }
                if wholeWorkout, !whole, day.exercises.contains(where: { !Self.same($0.name, name) && $0.sets.contains(where: \.done) }) {
                    Button { whole = true } label: {
                        HStack(spacing: 4) {
                            Text("Otevřít celý trénink")
                            Image(systemName: "chevron.right").font(Typo.small.weight(.semibold))
                        }
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).padding(.top, 18)
                }
            } else if let error {
                Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.red).padding(.top, 18)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
            }
        }
        .task {
            guard day == nil else { return }
            guard !model.demo else { error = L10n.tr("V ukázce se série dne nenačítají."); return }
            do { day = try await model.gymDay(date: date) } catch { self.error = error.localizedDescription }
        }
    }

    static func same(_ a: String, _ b: String) -> Bool {
        a.compare(b, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame
    }

    /// The exercise's blocks that day with a set done (twice that day: two).
    static func tables(_ exercises: [GymExercise], for name: String) -> [GymExercise] {
        exercises.filter { same($0.name, name) && $0.sets.contains(where: \.done) }
    }

    /// "2 série, 540 kg." as in the list row; the sentence only when the
    /// day had a warm-up or a drop set.
    static func footer(_ sets: [GymSet], meta: (GymHistory.Session) -> String) -> String {
        let work = sets.filter { $0.done && $0.work }
        let lifts = work.map { GymHistory.Lift(kg: $0.kg.flatMap(LiftWeight.number), reps: $0.reps.flatMap(LiftWeight.number), target: nil, rpe: nil) }
        let line = meta(GymHistory.Session(date: "", sets: lifts)) + "."
        return sets.contains { $0.done && !$0.work } ? line + " " + L10n.tr(ExerciseHistorySheet.notCounted) : line
    }
}

/// A done day's sets: SÉRIE, KG, OPAK., NÁROČNOST. W and ↳ rows are grey with "–".
struct DoneSetsTable: View {
    let sets: [GymSet]
    let machineLb: Bool
    let footer: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                Text("SÉRIE").frame(width: 52, alignment: .leading)
                Text(verbatim: LiftWeight.unit(machineLb: machineLb).uppercased()).frame(maxWidth: .infinity, alignment: .leading)
                Text("OPAK.").frame(maxWidth: .infinity, alignment: .leading)
                Text("NÁROČNOST").frame(width: 92, alignment: .trailing)
            }
            .scaledFont(11, weight: .medium).tracking(1.2).foregroundStyle(Palette.muted)
            .lineLimit(1).minimumScaleFactor(0.7)
            .padding(.bottom, 6)
            ForEach(sets) { set in
                HStack(spacing: 10) {
                    Text(verbatim: Self.label(set)).frame(width: 52, alignment: .leading)
                    Text(verbatim: set.kg.flatMap(LiftWeight.number).map { GymCoach.shown($0, machineLb: machineLb) } ?? "–")
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(verbatim: set.reps.flatMap { $0.isEmpty ? nil : $0 } ?? "–").frame(maxWidth: .infinity, alignment: .leading)
                    Group {
                        if set.work, let letter = set.intensity, !letter.isEmpty {
                            IntensityPill(letter: letter)
                        } else {
                            Text(verbatim: "–")
                        }
                    }
                    .frame(width: 92, alignment: .trailing)
                }
                .font(.body.weight(set.work ? .medium : .regular).monospacedDigit())
                .foregroundStyle(set.work ? Palette.ink : Palette.muted)
                .lineLimit(1).minimumScaleFactor(0.8)
                .frame(minHeight: 44)
                .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
                .accessibilityElement(children: .combine)
            }
            Text(verbatim: footer).font(Typo.caption).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 8)
        }
    }

    /// "W", "↳" (a drop set), the set's number; "1 L" by sides.
    static func label(_ set: GymSet) -> String {
        let base = set.warmup ? "W" : set.drop ? "↳" : set.number
        return set.side.map { base + " " + $0 } ?? base
    }
}

/// A session's sets as tiles: "38 × 9", the record set amber with "PR".
private struct SetChips: View {
    let sets: [GymHistory.Lift]
    let record: Int?
    var machineLb = false

    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(Array(sets.enumerated()), id: \.offset) { i, lift in
                let pr = i == record
                HStack(spacing: 4) {
                    Text(verbatim: Self.text(lift, machineLb: machineLb)).font(Typo.small.weight(.medium))
                    if pr { Text("PR").font(Typo.tiny.weight(.bold)) }
                }
                .foregroundStyle(pr ? Palette.amber : Palette.ink)
                .padding(.horizontal, 9).padding(.vertical, 4)
                .background(pr ? Palette.amberSoft : Palette.track, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityLabel(Self.text(lift, machineLb: machineLb) + (pr ? ", " + L10n.tr("Nový rekord") : ""))
            }
        }
    }

    /// "38 × 9", "12" with body weight.
    static func text(_ lift: GymHistory.Lift, machineLb: Bool = false) -> String {
        let reps = Fmt.int(lift.reps ?? 0)
        guard let kg = lift.kg, kg > 0 else { return reps }
        return GymCoach.shown(kg, machineLb: machineLb) + " × " + reps
    }
}

/// A line through one dot per session, each on its own day, the lowest and
/// highest value on the right (ChartScale).
private struct DatedLineChart: View {
    let points: [(date: Date, value: Double)]
    let lo: Double
    let hi: Double
    let height: CGFloat
    let ticks: [ScaleTick]

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width - scaleWidth
            let start = points.first?.date ?? .distantPast
            let span = max((points.last?.date ?? start).timeIntervalSince(start), 1)
            let y = { (v: Double) -> CGFloat in 5 + (height - 10) * (1 - scaled(v, lo, hi)) }
            let at: [CGPoint] = points.map { p in
                let share = CGFloat(p.date.timeIntervalSince(start) / span)
                return CGPoint(x: 5 + (width - 10) * share, y: y(p.value))
            }
            ZStack(alignment: .topLeading) {
                ChartScale(ticks: ticks, width: width, y: y)
                Path { p in p.addLines(at) }
                    .stroke(Palette.amberBar, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                ForEach(at.indices, id: \.self) { i in
                    Circle().fill(Palette.amber).frame(width: 7, height: 7).position(at[i])
                }
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

