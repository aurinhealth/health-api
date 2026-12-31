import SwiftUI

/// Režim tréninku's numbers: volume, last time, records, plates, the day's
/// muscles and the comparison with last time. All from the day's sheet and the
/// stored history (GET /app/api/gym/history), on the phone.
enum GymSessionMath {
    /// kg × reps of the done work sets.
    static func volume(_ exercises: [GymExercise]) -> Double {
        exercises.flatMap(\.sets).filter { $0.done && !$0.warmup }.reduce(0) { total, set in
            guard let kg = set.kg.flatMap(LiftWeight.number), let reps = set.reps.flatMap(LiftWeight.number) else { return total }
            return total + kg * reps
        }
    }

    /// The weight and reps of the work set done just before this one (on the
    /// same side by sides): the next set starts from them, as typed. Warm-ups
    /// keep their own plan. When that set went off the plan (adjustment) the
    /// next one takes the new weight and the plan's reps, unless the athlete
    /// kept the weight (keep: the rows of the sets whose change was declined).
    /// A set with its own plan keeps it: a weight or reps typed in ahead
    /// (typed), or a plan that differs from the set before's.
    /// The sets before the first work set follow a warm-up done well off its
    /// plan, the warm-ups still to come included, also with history (Petr
    /// 2026-12-11: a plan weight that is plainly wrong).
    static func carried(_ set: GymSet, in exercise: GymExercise, keep: Set<Int> = [], typed: Typed = Typed(),
                        step: Double = GymCoach.step) -> (kg: String?, reps: String?)? {
        guard let before = previous(set, in: exercise) else {
            return !typed.kg.contains(set.row) ? fromWarmup(set, in: exercise, step: step).map { ($0, nil) } : nil
        }
        let sameKg = !typed.kg.contains(set.row) && set.plannedKg.flatMap(LiftWeight.number) == before.plannedKg.flatMap(LiftWeight.number)
        let sameReps = !typed.reps.contains(set.row)
            && repRange(set.plannedReps).map { [$0.lo, $0.hi] } == repRange(before.plannedReps).map { [$0.lo, $0.hi] }
        guard sameKg || sameReps else { return nil }
        if sameKg, !keep.contains(before.row), let change = adjustment(set, after: before, step: step) { return (change.kg, nil) }
        return (sameKg ? before.kg?.nilIfBlank : nil, sameReps ? before.reps?.nilIfBlank : nil)
    }

    /// The plan's weight scaled by how far the last warm-up done went off its
    /// own plan (warm-up 35 for 22.5: work 35.5 → 55), when off by 15 % or
    /// more; at most twice or half the plan, to the nearest step (2.5 kg, or 5).
    static func fromWarmup(_ set: GymSet, in exercise: GymExercise, step: Double = GymCoach.step) -> String? {
        guard !set.done, !set.drop, let plan = set.plannedKg.flatMap(LiftWeight.number), plan > 0,
              let warmup = exercise.sets.last(where: { $0.warmup && $0.done && $0.row < set.row && ($0.side == nil || $0.side == set.side) }),
              let done = warmup.kg.flatMap(LiftWeight.number), done > 0,
              let planned = warmup.plannedKg.flatMap(LiftWeight.number), planned > 0 else { return nil }
        let ratio = min(2, max(0.5, done / planned))
        // Off by 15 % and by two steps: one plate less on a light warm-up is no sign.
        guard abs(ratio - 1) >= 0.15, abs(done - planned) >= 2 * step else { return nil }
        let kg = round(plan * ratio, to: step)
        return kg > 0 ? GymCoach.kgText(kg) : nil
    }

    /// The weight step of an exercise: 5 kg on a machine that only goes in
    /// fives (Petr 2026-11-22: never suggest a weight the stack doesn't have),
    /// as the server's coach learns it (#944): today's work weights and the
    /// last three sessions all in whole 5 kg. Else 2.5 kg.
    static func step(_ exercise: GymExercise, history: GymHistory.Exercise?) -> Double {
        let today = exercise.sets.filter(\.work).compactMap { ($0.done ? $0.kg : $0.plannedKg).flatMap(LiftWeight.number) }
        return step(history, today: today)
    }

    /// The same from the history alone; a machine in pounds goes in 5 lb.
    static func step(_ history: GymHistory.Exercise?, today: [Double] = [], machineLb: Bool = false) -> Double {
        if machineLb { return Units.kgFromPounds(5) }
        let five: (Double) -> Bool = { $0 > 0 && $0.truncatingRemainder(dividingBy: 5) == 0 }
        let past = (history?.sessions.prefix(3) ?? []).flatMap { $0.sets.compactMap(\.kg) }
        return !past.isEmpty && (past + today).allSatisfy(five) ? 5 : GymCoach.step
    }

    static func round(_ kg: Double, to step: Double) -> Double {
        max(0, (kg / step).rounded() * step)
    }

    /// The rows of the sets to come whose weight or reps were typed in ahead.
    struct Typed: Codable, Equatable {
        var kg: Set<Int> = []
        var reps: Set<Int> = []

        /// Rows moved by a set added or taken out (nil: the row is gone).
        mutating func move(_ to: (Int) -> Int?) {
            kg = Set(kg.compactMap(to))
            reps = Set(reps.compactMap(to))
        }
    }

    /// By sides, a weight changed by hand on one side: the rows that take it
    /// too. The other side's set of the same number while still to come, and
    /// that side's later work sets with the same plan (so they go on carrying
    /// from it). Rows typed in by hand keep their own weight; reps and letters
    /// stay per side.
    static func otherSide(of set: GymSet, in exercise: GymExercise, typed: Set<Int> = []) -> [Int] {
        guard set.work, let side = set.side,
              let twin = exercise.sets.first(where: { $0.work && !$0.done && $0.number == set.number && $0.side != nil && $0.side != side && !typed.contains($0.row) })
        else { return [] }
        let plan = twin.plannedKg.flatMap(LiftWeight.number)
        return exercise.sets.filter { s in
            s.row == twin.row || (s.work && !s.done && s.side == twin.side && s.row > twin.row && !typed.contains(s.row)
                && s.plannedKg.flatMap(LiftWeight.number) == plan)
        }.map(\.row)
    }

    /// The work set done just before this one, on the same side by sides. A
    /// set done as T (technique, lighter on purpose) does not lead the sets
    /// after it, unless they are T too: they go back to their own plan.
    static func previous(_ set: GymSet, in exercise: GymExercise) -> GymSet? {
        guard set.work else { return nil }
        let technique = GymIntensity.letter(set.intensity) == "T"
        return exercise.sets.last { $0.work && $0.done && $0.row < set.row && $0.side == set.side
            && (technique || GymIntensity.letter($0.intensity) != "T") }
    }

    /// A set's weight moved by how the set before went against the plan.
    struct Adjustment: Equatable {
        let kg: String
        let lighter: Bool
    }

    /// Short of the plan's reps, or to failure on a lighter plan (F on M):
    /// the weight the estimated max allows for the plan's reps and letter, to
    /// the nearest 2.5 kg. Well over the reps, or easier than planned (E on M
    /// or H): one 2.5 kg step up (more when far too light), but never when the athlete rated the set harder
    /// than the next one is planned (15 reps at M before an E set): the letter
    /// says more than the reps. Otherwise nil: the next set copies this one.
    static func adjustment(_ set: GymSet, after before: GymSet, step: Double = GymCoach.step) -> Adjustment? {
        guard set.work, before.work, before.done,
              let kg = before.kg.flatMap(LiftWeight.number), kg > 0,
              let done = before.reps.flatMap(LiftWeight.number), done > 0,
              let range = repRange(set.plannedReps ?? before.plannedReps) else { return nil }
        // Reps in reserve: 10 − the letter's RPE (M 7.5 → 2.5, F → 0).
        let planned = 10 - (GymIntensity.letter(set.intensity).flatMap(GymIntensity.rpe).flatMap { Double($0) } ?? 8)
        // The RPE itself first: the letter rounds the reserve that was picked (2 left is H, and H reads 1).
        let rpe = before.rpe.flatMap(LiftWeight.number).flatMap { $0 > 0 ? $0 : nil }
            ?? GymIntensity.letter(before.intensity).flatMap(GymIntensity.rpe).flatMap { Double($0) }
        let reserve = rpe.map { 10 - $0 } ?? planned
        if done < Double(range.lo) || reserve + 2 <= planned {
            let best = kg * (1 + (done + reserve) / 30)
            // At least one step lighter: on a light weight the estimate rounds
            // back to the same 2.5 kg and failure changed nothing (608, coach).
            let fits = min(round(best / (1 + (Double(range.lo) + planned) / 30), to: step), round(kg - step, to: step))
            guard fits < kg, fits > 0 else { return nil }
            return Adjustment(kg: GymCoach.kgText(fits), lighter: true)
        }
        // Rated easy (E) before a set planned at M or harder: the weight
        // was too light, also on a first try of an exercise, where the plan's
        // weight is only a guess or there is none.
        let easy = reserve >= 4 && planned <= 2.5
        // At the top of the range only a set rated E (4 or more left) is light:
        // M before the plan's last H or F set is on plan, that set takes the
        // reserve (Petr 2026-11-28: 35 × 12 at M before F went to 40).
        if reserve >= planned, done >= Double(range.hi + 2) || (done >= Double(range.hi) && ((reserve >= planned + 2 && reserve >= 4) || easy)) {
            // At least one step; far too light, the weight the estimated max
            // allows for the top of the range, by at most a quarter more.
            let best = kg * (1 + (done + reserve) / 30)
            let fits = round(min(best / (1 + (Double(range.hi) + planned) / 30), kg * 1.25), to: step)
            return Adjustment(kg: GymCoach.kgText(max(round(kg + step, to: step), fits)), lighter: false)
        }
        return nil
    }

    /// "8–12" → 8...12, "12" → 12...12.
    static func repRange(_ text: String?) -> (lo: Int, hi: Int)? {
        let numbers = (text ?? "").split { !$0.isNumber }.compactMap { Int($0) }
        guard let lo = numbers.first, lo > 0 else { return nil }
        return (lo, max(lo, numbers.last ?? lo))
    }

    /// "8,4" (tonnes) or "18,5" (thousands of pounds), with its unit.
    /// An exercise without any weight, planned or done (a push-up, a plank):
    /// no kg column and no volume, its reps count instead (617 C15).
    static func noWeight(_ exercise: GymExercise) -> Bool {
        exercise.sets.allSatisfy { s in (LiftWeight.number(s.kg ?? s.plannedKg ?? "") ?? 0) == 0 }
    }

    /// The reps of the done work sets.
    static func doneReps(_ exercises: [GymExercise]) -> Int {
        exercises.flatMap(\.sets).filter { $0.done && !$0.warmup }.reduce(0) { $0 + (GymDay.firstNumber($1.reps) ?? 0) }
    }

    static func volumeText(_ kg: Double) -> (value: String, unit: String) {
        Units.imperial ? (Fmt.decimal(Units.weight(kg) / 1000), "k lb") : (Fmt.decimal(kg / 1000), "t")
    }

    /// The work set of the same number last time: "77,5 × 8".
    static func lastTime(_ set: GymSet, in exercise: GymExercise, last: GymHistory.Session?) -> String? {
        guard set.work, let last, let position = lastPosition(set, in: exercise, last: last) else { return nil }
        return lift(last.sets[position], machineLb: LiftUnits.pounds(exercise.name))
    }

    /// Where last time's set for this one is in `last.sets` (iPhone and watch).
    static func lastPosition(_ set: GymSet, in exercise: GymExercise, last: GymHistory.Session) -> Int? {
        let work = exercise.sets.filter(\.work)
        guard let row = work.firstIndex(where: { $0.row == set.row }) else { return nil }
        // By sides now, one row for both last time: the left and right of a set show the same one.
        let pairs = work.reduce(into: [String]()) { if !$0.contains($1.number) { $0.append($1.number) } }
        let position = set.side != nil && last.sets.count <= pairs.count ? pairs.firstIndex(of: set.number) ?? row : row
        return last.sets.indices.contains(position) ? position : nil
    }

    static func lift(_ lift: GymHistory.Lift, machineLb: Bool = false) -> String? {
        guard let reps = lift.reps else { return nil }
        guard let kg = lift.kg, kg > 0 else { return L10n.f("%@ op.", Fmt.int(reps)) }
        return GymCoach.shown(kg, machineLb: machineLb) + " × " + Fmt.int(reps)
    }

    /// The best set before today by the estimated one-rep max.
    static func record(_ exercise: GymHistory.Exercise?, before date: String) -> GymHistory.Lift? {
        guard let exercise else { return nil }
        let lifts: [GymHistory.Lift] = exercise.sessions.filter { $0.date < date }.flatMap { $0.sets }
        guard let best = lifts.max(by: { e1rm($0) < e1rm($1) }), e1rm(best) > 0 else { return nil }
        return best
    }

    /// Epley, only from sets up to 12 reps (as the server's records and
    /// Strong: more reps inflate it).
    static func e1rm(_ lift: GymHistory.Lift) -> Double {
        guard let kg = lift.kg, kg > 0, let reps = lift.reps, reps > 0, reps <= 12 else { return 0 }
        return reps == 1 ? kg : kg * (1 + reps / 30)
    }

    /// A lift's weight as the screen shows it: a machine in pounds to its
    /// pounds, kilos to 0.1 kg, so a record never rests on a rounding.
    static func shown(_ lift: GymHistory.Lift, machineLb: Bool) -> GymHistory.Lift {
        guard let kg = lift.kg else { return lift }
        let same = machineLb ? Units.kgFromPounds(LiftWeight.machinePounds(kg)) : (kg * 10).rounded() / 10
        return GymHistory.Lift(kg: same, reps: lift.reps, target: lift.target, rpe: lift.rpe)
    }

    static func lifts(_ exercise: GymExercise) -> [GymHistory.Lift] {
        exercise.sets.filter { $0.done && $0.work }.map { set in
            GymHistory.Lift(kg: set.kg.flatMap(LiftWeight.number), reps: set.reps.flatMap(LiftWeight.number), target: nil, rpe: nil)
        }
    }

    /// Today against last time: "+2,5 kg", "+1 op." or "=".
    static func change(_ exercise: GymExercise, last: GymHistory.Session?) -> (text: String, better: Bool?)? {
        let now = lifts(exercise)
        guard let last, let top = now.compactMap(\.kg).max(), let before = GymCoach.topKg(last) else { return nil }
        if abs(top - before) > 0.01 {
            let sign: String = top > before ? "+" : "−"
            let lb = LiftUnits.pounds(exercise.name)
            let text: String = sign + GymCoach.shown(abs(top - before), machineLb: lb) + " " + LiftWeight.unit(machineLb: lb)
            return (text, top > before)
        }
        let repsNow = now.filter { $0.kg == top }.compactMap(\.reps).max() ?? 0
        let repsBefore = last.sets.filter { $0.kg == before }.compactMap(\.reps).max() ?? 0
        if repsNow != repsBefore {
            return (L10n.f("%@ op.", Fmt.signed(repsNow - repsBefore)), repsNow > repsBefore)
        }
        return ("=", nil)
    }
}

/// One row of the exercise's set table.
/// The ✦ line over the set at hand when the set before moved its weight
/// (GymSessionMath.adjustment), with "Nechat 12,5" to go on as before.
struct AdjustmentNote: View {
    let text: String
    let keep: String
    let onKeep: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            TwoLights(size: 14).accessibilityHidden(true)
            Text(text).font(Typo.caption).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: onKeep) {
                Text(keep).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink).lineLimit(1)
                    .padding(.horizontal, 12).frame(height: 30)
                    .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
                    .tapTarget(width: 44, height: 30)
            }
            .buttonStyle(.plain)
            .tapTarget(width: 60, height: 30)
        }
        .padding(.vertical, 4)
    }
}

/// Over the GymSetRow rows, in Režim tréninku and on the gym day.
struct GymSetTableHeader: View {
    // The same columns as GymSetRow, growing with the text size.
    @ScaledMetric(relativeTo: .subheadline) private var labelWidth: CGFloat = 26
    @ScaledMetric(relativeTo: .largeTitle) private var kgWidth: CGFloat = 64
    @ScaledMetric(relativeTo: .largeTitle) private var repsWidth: CGFloat = 52
    /// The exercise's name and whether it is in pounds (LiftUnits): the unit
    /// then opens a menu to switch it. Nil: the app's unit, no menu.
    var exercise: String? = nil
    var pounds = false
    /// The live workout's table: "Effort" over the letters, the 44 pt columns of GymSetRow(large:).
    var effort = false
    /// The planned detail before the start: the plan to look at, no effort and tick columns.
    var planOnly = false
    /// No weight in any set (GymSessionMath.noWeight): no kg column.
    var noWeight = false
    var onPounds: (Bool) -> Void = { _ in }

    var body: some View {
        HStack(spacing: effort ? 6 : 8) {
            // One line: "SETS" and "SÉRIE" are a little wider than the set numbers below.
            // In the live table "SÉRIE" may be wider than the set numbers: it takes what it needs.
            Text("Série").lineLimit(1).fixedSize().frame(minWidth: labelWidth, alignment: .leading)
            // English "Last time" was cut to "LAST TI…" in the live table: "Last" fits.
            Text(verbatim: L10n.pick("Minule", "Last")).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading)
            if !noWeight { unit.frame(width: kgWidth) }
            Text("Opak.").lineLimit(1).fixedSize().frame(width: repsWidth)
            if effort, !planOnly {
                Text(verbatim: "RIR").lineLimit(1).fixedSize().frame(width: 52)
                    .accessibilityLabel(L10n.pick("Opakování v rezervě", "Reps in reserve"))
                // The tick's column has its own header (set screen v13).
                Image(systemName: "checkmark").frame(width: 44).accessibilityHidden(true)
            } else if !planOnly {
                Color.clear.frame(width: 40, height: 1)
                Color.clear.frame(width: 34, height: 1)
            }
        }
        // Live (effort): brighter, as the 608 test asked for more contrast.
        .font(effort ? .caption.weight(.semibold) : .caption2.weight(.medium)).textCase(.uppercase)
        .foregroundStyle(effort ? TrainingLook.muted : Palette.faint)
        .padding(.horizontal, effort ? 8 : 10).padding(.bottom, 4)
    }

    @ViewBuilder
    private var unit: some View {
        let text = LiftWeight.unit(machineLb: pounds)
        if let exercise, !Units.imperial {
            Menu {
                Section(L10n.f("Jen pro %@, na telefonu i na hodinkách. Ukládá se v kg.", exercise)) {
                    Button { onPounds(false) } label: {
                        if pounds { Text("Kilogramy (kg)") } else { Label("Kilogramy (kg)", systemImage: "checkmark") }
                    }
                    Button { onPounds(true) } label: {
                        if pounds { Label("Libry (lb)", systemImage: "checkmark") } else { Text("Libry (lb)") }
                    }
                }
            } label: {
                HStack(spacing: 3) {
                    Text(verbatim: text)
                    Image(systemName: "chevron.down").scaledFont(8, weight: .bold, cap: .denseCap)
                }
                .foregroundStyle(effort ? TrainingLook.green : pounds ? Palette.amber : Palette.faint)
                .frame(minWidth: 44, minHeight: 28)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(L10n.f("Jednotka váhy: %@", text))
        } else {
            Text(verbatim: text)
        }
    }
}

struct GymSetRow: View {
    enum Phase { case done, current, next }

    let label: String
    /// "L" or "P" of a one-sided exercise done by sides.
    var side: String? = nil
    let lastTime: String?
    let kg: String
    let reps: String
    let state: Phase
    var kgText: Binding<String>? = nil
    var repsText: Binding<String>? = nil
    /// The weight it would take ("17,5") and the planned reps ("5–8"), shown
    /// in the empty fields of the set at hand.
    var kgHint: String? = nil
    var repsHint: String? = nil
    /// A drop set: "↳" under the set it follows.
    var drop = false
    /// W T E M H F PR D (GymIntensity.swift); planned: still the plan's.
    var intensity: String? = nil
    var planned = false
    /// The letter tapped: its sheet. Nil shows no letter column.
    var onIntensity: (() -> Void)? = nil
    /// The live table's RIR column (GymRIR): the reserve shown, and a choice
    /// from its menu (nil: a warm-up, a drop set or a set to come). The kind of
    /// set (onIntensity) is then behind the set's number.
    var rir: Int? = nil
    var onRIR: ((Int) -> Void)? = nil
    /// A ticked set's weight and reps changed afterwards, or a set to come's
    /// typed in ahead (shown kg, reps).
    var onEdit: ((String, String) -> Void)? = nil
    /// A barbell's weight: tapping it loads plates (PlateLoaderSheet) instead of typing.
    var onKgTap: (() -> Void)? = nil
    /// The live workout: the letter and the tick each 44 × 44 pt (D-ZIVY-4), rows stay 44 pt.
    var large = false
    /// The planned detail before the start: no tick to tap (GymSetTableHeader(planOnly:)).
    var planOnly = false
    /// No weight in the exercise: no kg cell (its header has none either).
    var noWeight = false
    var toggle: () -> Void = {}

    private enum Field { case kg, reps }
    @FocusState private var focus: Field?
    // The columns grow with the text size, as the numbers in them do (Typo.number).
    @ScaledMetric(relativeTo: .subheadline) private var labelWidth: CGFloat = 26
    @ScaledMetric(relativeTo: .largeTitle) private var kgWidth: CGFloat = 64
    @ScaledMetric(relativeTo: .largeTitle) private var repsWidth: CGFloat = 52
    @ScaledMetric(relativeTo: .largeTitle) private var fieldHeight: CGFloat = 34
    @State private var editKg = ""
    @State private var editReps = ""
    /// Live (large): SF Pro with tabular digits, read from afar; the gym day keeps the serif.
    // The numbers' full size, growing with the text size as body (live) and the serif's largeTitle do.
    // Live 17 pt, as calm as Bevel's set rows (Petr 2026-11-27, was 22).
    @ScaledMetric(relativeTo: .body) private var liveNumberSize: CGFloat = 17
    @ScaledMetric(relativeTo: .largeTitle) private var serifNumberSize: CGFloat = 22
    /// One rule for the kg and reps fields: a number keeps its full size while
    /// it fits the field and gets smaller only as far as its length needs, so
    /// "10–12", "222,5" or "1000" lb show whole at any text size (a text field
    /// does not shrink by itself: "10–…", tester 2026-11-27).
    private func numberFont(_ text: String) -> Font {
        // A digit is about 0.62 of the size in SF Pro semibold, 0.5 in the serif.
        let fit = (kgWidth - 4) / (CGFloat(max(text.count, 1)) * (large ? 0.62 : 0.5))
        if large { return .system(size: min(liveNumberSize, fit), weight: .semibold).monospacedDigit() }
        return .custom("InstrumentSerif-Regular", fixedSize: min(serifNumberSize, fit))
    }

    /// What VoiceOver calls the set: "Set 2", "Warm-up set", "Drop set".
    private var spokenSet: String {
        if drop { return L10n.tr("Drop série") }
        if label == "W" { return L10n.tr("Rozcvičovací série") }
        if label.isEmpty { return L10n.tr(side == "L" ? "Levá strana série" : "Pravá strana série") }
        let set = L10n.f("Série %@", label)
        guard let side else { return set }
        return set + ", " + L10n.tr(side == "P" ? "pravá strana" : "levá strana")
    }

    private func spokenField(_ field: Field) -> String {
        L10n.f(field == .kg ? "Váha, %@" : "Opakování, %@", spokenSet)
    }

    var body: some View {
        HStack(spacing: large ? 6 : 8) {
            HStack(spacing: 6) {
                if large, let onIntensity {
                    Button(action: onIntensity) { number.frame(minHeight: 44).contentShape(Rectangle()) }
                        .buttonStyle(.plain)
                        .tapTarget(width: labelWidth, height: 44)
                        .accessibilityLabel(spokenSet)
                        .accessibilityHint(L10n.pick("Druh série", "Set type"))
                } else {
                    number
                }
                if let side {
                    // Stored as "L"/"P"; shown as the language's letter, neutral (no colour without a meaning).
                    Text(verbatim: GymSides.letter(side)).font(.caption.weight(.bold)).foregroundStyle(Palette.muted).frame(width: 12)
                }
            }
            // One line (Petr 2026-11-27): a long one ("222,5 × 12") smaller before it would be cut.
            Text(lastTime ?? "—").font(large ? Font.footnote.monospacedDigit() : .footnote).foregroundStyle(large ? TrainingLook.muted : Palette.faint).lineLimit(1).minimumScaleFactor(0.5)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(L10n.f("%@: %@", L10n.tr("Minule"), lastTime ?? ""))
                .accessibilityHidden(lastTime == nil)
            if !noWeight {
                field(kg, kgText, keyboard: .decimalPad, edit: $editKg, field: .kg, hint: kgHint)
                    .overlay { if large, !planOnly || onEdit != nil, focus != .kg { underline } }
            }
            field(reps, repsText, keyboard: .numberPad, edit: $editReps, field: .reps, hint: repsHint).frame(width: repsWidth)
            if large {
                if !planOnly { reserve }
            } else if let onIntensity {
                Button(action: onIntensity) {
                    IntensityPill(letter: intensity, planned: planned)
                        .opacity(state == .next ? 0.75 : 1)
                        .frame(width: 40, height: 40)
                        .tapTarget(width: 40, height: 40)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(intensity.map { GymIntensity.name($0) } ?? L10n.tr("Bez hodnocení"))
                .accessibilityHint(L10n.tr("Jak těžká série byla"))
            }
            if !planOnly {
            Button(action: toggle) {
                Group {
                    if state == .done {
                        Image(systemName: "checkmark").scaledFont(13, weight: .bold, cap: .denseCap).foregroundStyle(large ? TrainingLook.onTick : Palette.onAccent)
                            .frame(width: large ? 44 : 30, height: 30).background(large ? TrainingLook.tick : Palette.green, in: RoundedRectangle(cornerRadius: large ? 15 : 8, style: .continuous))
                    } else {
                        // Live: a capsule as wide as the effort's oval (set screen v13).
                        RoundedRectangle(cornerRadius: large ? 15 : 8, style: .continuous)
                            .stroke(state == .current ? (large ? TrainingLook.onNow : Palette.amber) : large ? TrainingLook.tickEdge : Palette.hairline, lineWidth: large ? 2 : 1.5)
                            .frame(width: large ? 42 : 30, height: 30)
                    }
                }
                .frame(width: large ? 44 : 34, height: large ? 44 : 40)
                .tapTarget(width: 34, height: 40)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr(state == .done ? "Vrátit sérii" : "Série hotová"))
            .accessibilityValue(spokenSet + (state == .current ? ", " + L10n.pick("právě teď", "now") : ""))
            }
        }
        .padding(.horizontal, large ? 8 : 10)
        .padding(.vertical, large ? 0 : 5)
        .frame(minHeight: large ? 49 : 44)
        .background(state == .current ? (large ? TrainingLook.now : Palette.track) : .clear, in: RoundedRectangle(cornerRadius: large ? 18 : 12, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: large ? 18 : 12, style: .continuous)
                .stroke(state == .current ? (large ? TrainingLook.nowEdge : Palette.amber.opacity(0.55)) : .clear, lineWidth: large ? 1 : 1.5)
        }
        .onAppear { editKg = kg; editReps = reps }
        .onChange(of: kg) { _, value in if focus == nil { editKg = value } }
        .onChange(of: reps) { _, value in if focus == nil { editReps = value } }
        // A done set fixed: saved a moment after typing, not only on leaving the
        // field (the number pad has no Done): the sets after it take the new weight
        // at once, also when the next set is ticked with the keyboard still up (Petr 2026-11-24).
        .task(id: state == .done && focus != nil ? editKg + "|" + editReps : nil) {
            guard state == .done, focus != nil, let onEdit, editKg != kg || editReps != reps else { return }
            try? await Task.sleep(for: .milliseconds(800))
            guard !Task.isCancelled else { return }
            onEdit(editKg, editReps)
        }
        // Leaving the field keeps what was typed.
        .onChange(of: focus) { old, now in
            guard old != nil, now == nil, let onEdit, editKg != kg || editReps != reps else { return }
            // A plan always has its numbers: a field left empty shows the old one.
            if planOnly {
                if editKg.isEmpty { editKg = kg }
                if editReps.isEmpty { editReps = reps }
            }
            onEdit(editKg, editReps)
        }
        // A sheet closed with the keyboard up keeps them too.
        .onDisappear {
            guard planOnly, let onEdit, editKg != kg || editReps != reps, !editKg.isEmpty || noWeight, !editReps.isEmpty else { return }
            onEdit(editKg, editReps)
        }
    }

    /// The live table's weight has a thin line under it: a tap changes it (approved screen training-set).
    @ViewBuilder
    private var underline: some View {
        let text = state == .current ? kgText?.wrappedValue.nilIfBlank ?? kg : kg
        if !text.isEmpty {
            let size = min(liveNumberSize, (kgWidth - 4) / (CGFloat(text.count) * 0.62))
            Rectangle().fill(TrainingLook.green.opacity(0.35))
                .frame(width: CGFloat(text.count) * size * 0.6, height: 1)
                .offset(y: size * 0.62)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }

    private var number: some View {
        Text(label).font(.subheadline.weight(.semibold))
            .foregroundStyle(drop ? GymIntensity.color("D") : large ? (state == .current ? TrainingLook.onNow : state == .done ? TrainingLook.green : TrainingLook.muted)
                             : state == .current ? Palette.amber : state == .next ? Palette.faint : Palette.secondary)
            .frame(width: side == nil ? labelWidth : labelWidth - 10, alignment: .leading)
    }

    /// The live RIR column: the set at hand shows the plan's reserve or the one
    /// picked, a done set its own, a set to come a dash. A tap asks how many
    /// more reps were left.
    @ViewBuilder
    private var reserve: some View {
        let shown = state == .next ? nil : rir
        let text = Text(verbatim: shown.map(GymRIR.text) ?? "—").font(.subheadline.weight(state == .current ? .bold : .medium)).monospacedDigit()
            .foregroundStyle(state == .current ? TrainingLook.onNow : TrainingLook.muted)
            .frame(width: 52, height: 44)
        if let onRIR {
            Menu {
                GymRIRChoices(selected: rir, onPick: onRIR)
            } label: {
                text.contentShape(Rectangle())
            }
            .accessibilityLabel(L10n.pick("Opakování v rezervě", "Reps in reserve") + ", " + spokenSet)
            .accessibilityValue(shown.map(GymRIR.meaning) ?? L10n.tr("Bez hodnocení"))
        } else {
            text.accessibilityHidden(true)
        }
    }

    /// The number fields' colours: the live table has its own.
    private var fieldInk: Color { large ? TrainingLook.ink : Palette.ink }
    private var fieldQuiet: Color { large ? TrainingLook.muted : Palette.faint }
    private var fieldBack: Color { large ? TrainingLook.nowField : Palette.card }

    @ViewBuilder
    private func field(_ value: String, _ binding: Binding<String>?, keyboard: UIKeyboardType, edit: Binding<String>, field: Field, hint: String? = nil) -> some View {
        if state != .current, onEdit != nil {
            // A ticked set stays editable: tap the number to fix it. A set to
            // come too, in a faint frame: its weight or reps typed in ahead.
            TextField("–", text: keyboard == .decimalPad ? edit.weightTyped : edit)
                .keyboardType(keyboard)
                .multilineTextAlignment(.center)
                .font(numberFont(edit.wrappedValue))
                .foregroundStyle(state == .next && focus != field ? fieldQuiet : fieldInk)
                .focused($focus, equals: field)
                .frame(width: kgWidth, height: fieldHeight)
                .background(focus == field ? fieldBack : .clear, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay {
                    if state == .next, focus != field, !large {
                        RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Palette.hairline, style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                    }
                }
                .accessibilityLabel(spokenField(field))
        } else if field == .kg, state == .current, let onKgTap {
            Button(action: onKgTap) {
                Text(binding?.wrappedValue.nilIfBlank ?? (value.isEmpty ? "–" : value))
                    .font(numberFont(binding?.wrappedValue.nilIfBlank ?? value))
                    .foregroundStyle(fieldInk)
                    .frame(width: kgWidth, height: fieldHeight)
                    .background(fieldBack, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(spokenField(field))
            .accessibilityValue(binding?.wrappedValue.nilIfBlank ?? value)
            .accessibilityHint(L10n.pick("Vybrat váhu", "Choose the weight"))
        } else if let binding, state == .current {
            TextField("–", text: keyboard == .decimalPad ? binding.weightTyped : binding, prompt: Text(verbatim: hint?.nilIfBlank ?? "–").foregroundStyle(large ? TrainingLook.hint : Palette.faint))
                .keyboardType(keyboard)
                .multilineTextAlignment(.center)
                .font(numberFont(binding.wrappedValue.nilIfBlank ?? hint ?? ""))
                .foregroundStyle(fieldInk)
                .frame(width: kgWidth, height: fieldHeight)
                .background(fieldBack, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityLabel(spokenField(field))
        } else {
            Text(value.isEmpty ? "–" : value).font(numberFont(value))
                .lineLimit(1).minimumScaleFactor(0.7)
                .foregroundStyle(state == .next ? fieldQuiet : fieldInk)
                .frame(width: kgWidth)
                .accessibilityLabel(spokenField(field))
                .accessibilityValue(value.isEmpty ? L10n.tr("Nevyplněno") : value)
        }
    }
}

/// The rest's countdown as a ring.
struct RestRing: View {
    let end: Date
    let total: Int
    /// The last seconds that tick show in amber.
    @AppStorage(GymSignals.countdownKey) private var countdown = 3

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let left = max(0, Int(end.timeIntervalSince(context.date).rounded()))
            let share = total > 0 ? Double(left) / Double(total) : 0
            ZStack {
                Circle().stroke(Palette.track, lineWidth: 12)
                Circle().trim(from: 0, to: share)
                    .stroke(Palette.green, style: StrokeStyle(lineWidth: 12, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.linear(duration: 1), value: share)
                VStack(spacing: 2) {
                    Text("Pauza").font(Typo.small).foregroundStyle(Palette.muted)
                    Text(String(format: "%d:%02d", left / 60, left % 60))
                        .font(Typo.number(64)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
                        .foregroundStyle(left == 0 ? Palette.green : countdown > 0 && left <= countdown ? Palette.amber : Palette.ink)
                    Text(L10n.f("z %@", String(format: "%d:%02d", total / 60, total % 60))).font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
            .frame(width: 220, height: 220)
            .frame(maxWidth: .infinity)
        }
    }
}

/// Nothing to see: calls `onChange` on each new heart rate, so the screen
/// around it doesn't read (and redraw with) every beat.
struct HeartRateWatch: View {
    let live: LiveWorkout
    let onChange: () -> Void

    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .onChange(of: live.heartRate) { _, _ in onChange() }
    }
}

/// The small "i" beside an exercise in the rest: how it is done. A 30 pt
/// circle in its own 44 × 44 pt to tap (laid out 44 wide, 30 high, so its row
/// stays as tall as before), so two side by side don't share a finger.
struct SmallInfoButton: View {
    var label = "Technika"
    var systemImage = "info"
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage).scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 30, height: 30).background(Palette.track, in: Circle())
                .frame(width: 44).tapTarget(width: 44, height: 30)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// Režim tréninku hidden with the arrow: where it was, so it opens the same
/// (the exercise, the rest), and the lock-screen taps made meanwhile.
struct MinimizedGym {
    let date: String
    let title: String
    var day: GymDay
    var index: Int
    var restStart: Date?
    var restEnd: Date?
    var restTotal: Int
    let next: String?
    let startTapped: Bool
    var pending: [GymActivityAction] = []
    /// The warm-up, cardio or stretching that was on the screen.
    var part: GymDayPart? = nil
    /// The warm-up or stretching as it ran: its movement, side and time.
    var guided: GuidedRun? = nil
    /// It waited for its Start ("Na řadě").
    var waiting = false
    /// The part as the lock screen showed it, so it stays there while hidden.
    var activity: GymLiveActivity.Part? = nil
    /// The weight and reps typed for the set at hand, as its fields held them.
    var draft: Draft? = nil
    /// The sets typed in ahead, the offered weights taken and each exercise's weight step, as on the screen.
    var typed = GymSessionMath.Typed()
    var applied: Set<Int> = []
    /// The plan's letters of the sets rated ahead: their weight still follows the plan.
    var planLetters: [Int: String] = [:]
    var steps: [String: Double] = [:]
    /// Made after a launch: the exercise, rest and typed weight are in the spot kept on the phone.
    var resumed = false

    struct Draft: Codable, Equatable {
        let row: Int
        let kg: String
        let reps: String
        let machineLb: Bool
    }
}

/// The part open in the running workout, kept beside the bar's copy: Resume
/// workout opens it again even when that copy is gone (Grok 2026-12-31: back
/// from the gym's page the first exercise ran instead of the warm-up).
struct LivePart {
    let date: String
    let part: GymDayPart
    let guided: GuidedRun?
    let waiting: Bool

    /// Only for the same day and while that workout still runs.
    static func back(_ kept: LivePart?, date: String, running: Bool) -> LivePart? {
        guard running, let kept, kept.date == date else { return nil }
        return kept
    }
}

extension MinimizedGym {
    /// The weight and reps the bar and the lock screen show for a set, as the
    /// screen would: a weight only offered does not move it.
    @MainActor
    func shown(_ set: GymSet, _ exercise: GymExercise) -> (kg: String?, reps: String?)? {
        let keep = Set(exercise.sets.filter(\.done).map(\.row)).subtracting(applied)
        var planned = set
        if !set.done, let letter = planLetters[set.row] { planned.intensity = letter.isEmpty ? nil : letter }
        let carry = GymSessionMath.carried(planned, in: exercise, keep: keep, typed: typed, step: steps[exercise.name] ?? GymCoach.step)
        guard let draft, draft.row == set.row, !set.done else { return carry }
        return TrainingModeView.typed(kg: draft.kg, reps: draft.reps, machineLb: draft.machineLb, else: carry)
    }

    /// A day the app was closed in while its workout ran: started, not
    /// finished, sets still to do. The sheet gets its start with the first
    /// ticked set; `clockRan`: Start workout was tapped, so the warm-up counts too.
    static func runs(_ day: GymDay, clockRan: Bool = false) -> Bool {
        (clockRan || day.startedAt != nil) && day.finishedAt == nil && day.exercises.contains { $0.sets.contains { !$0.done } }
    }

    /// The bar for such a day after a launch: at the first exercise with a set left.
    init(resumed day: GymDay, date: String) {
        let index = day.exercises.firstIndex { $0.sets.contains { !$0.done } } ?? 0
        self.init(date: date, title: day.planName?.nilIfBlank ?? L10n.tr("Posilovna"), day: day, index: index, restStart: nil,
                  restEnd: nil, restTotal: 0, next: day.exercises.indices.contains(index) ? day.exercises[index].name : nil, startTapped: true, resumed: true)
    }
}

extension AppModel {
    /// After a launch: a gym workout the app was closed in (its checkpoint is
    /// under 4 hours old) goes on with its clock and gets its bar over the tab
    /// bar back, so it is not found only behind "+" (667 check). A tap opens it.
    func resumeGymBar() async {
        await takeLockTicks()
        guard !demo, !immersive, minimizedGym == nil, LiveWorkout.resumable else { return }
        // The day it began: a workout over midnight stays on that one.
        let date = AppModel.localDate(LiveWorkout.Checkpoint.load()?.start ?? Date())
        guard let day = try? await gymDay(date: date), MinimizedGym.runs(day, clockRan: true) else { return }
        // Opened meanwhile (the watch, a tap): Training mode restores it itself.
        guard !immersive, minimizedGym == nil, !paths.values.contains(where: { $0.last == .trainingMode(date) }) else { return }
        await LiveWorkout.shared.continueWorkout(since: day.startedAt, weightKg: today?.weight?.latest)
        minimizedGym = MinimizedGym(resumed: day, date: date)
    }

    /// Sets ticked on the lock screen before iOS closed the app: into the day's
    /// sheet, once. The bar and Training mode both ask; the second waits for the first.
    func takeLockTicks() async {
        if let taking = lockTicks { return await taking.value }
        guard !demo, minimizedGym == nil, let found = TrainingModeView.Spot.load(), found.ticked?.isEmpty == false else { return }
        let task = Task<Void, Never> {
            var spot = found
            // Not loaded: they wait for the next time.
            guard var day = try? await gymDay(date: spot.date) else { return }
            let before = day
            if day.finishedAt == nil { spot.tick(into: &day) }
            // Not on its way and not in the queue: they wait too.
            if day != before { do { try await saveGym(day, date: spot.date) } catch { return } }
            spot.ticked = nil
            spot.save()
        }
        lockTicks = task
        await task.value
        lockTicks = nil
    }
}

/// The bar over the tab bar while the workout is hidden, as a music app's
/// mini player (concept 2026-11-22): the gym's disc, what is on, and on the
/// right the rest in serif amber with Skip, a part's clock, or the workout's
/// total time; during the rest a thin line runs out under it. A tap opens
/// the workout; Série hotová stays in the workout (no accidental set from
/// another tab).
struct MinimizedGymBar: View {
    let gym: MinimizedGym
    let live: LiveWorkout
    var open: () -> Void
    var skip: () -> Void = {}

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let now = context.date
            let resting = (gym.restEnd ?? .distantPast) > now
            HStack(spacing: 12) {
                Button(action: open) {
                    HStack(spacing: 12) {
                        SportDisc(sport: "gym", size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: lines(resting: resting).title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                            if let sub = lines(resting: resting).sub {
                                Text(verbatim: sub).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1)
                            }
                        }
                        Spacer(minLength: 8)
                        clock(resting: resting, at: now)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr("Zpět do tréninku"))
                .accessibilityValue(spoken(resting: resting))
                if resting {
                    Button(action: skip) {
                        Text("Přeskočit").font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 14).frame(height: 36)
                            .background(Palette.ink.opacity(0.10), in: Capsule())
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.tr("Přeskočit pauzu"))
                }
            }
            .padding(.leading, 10).padding(.trailing, resting ? 8 : 16).padding(.vertical, 8)
            .overlay(alignment: .bottom) {
                if resting, let end = gym.restEnd, gym.restTotal > 0 {
                    let left = end.timeIntervalSince(now) / Double(gym.restTotal)
                    GeometryReader { geo in
                        Capsule().fill(Palette.amber).frame(width: geo.size.width * min(1, max(0, left)))
                    }
                    .frame(height: 3).padding(.horizontal, PageGrid.margin)
                    .accessibilityHidden(true)
                }
            }
            .chromeGlass(in: Capsule())
        }
    }

    /// During the rest the set that comes ("Squat", "Next, 80 kg × 8"), during
    /// a part the part, else the set at hand ("Squat, set 3 of 4", "80 kg × 8").
    private func lines(resting: Bool) -> (title: String, sub: String?) {
        if let part = gym.activity {
            return (part.title, part.detail)
        }
        guard let state = GymLiveActivity.state(gym.day, focus: gym.index, restStart: nil, restEnd: nil, shown: gym.shown), !state.exercise.isEmpty else {
            return (gym.title, nil)
        }
        if resting { return (state.exercise, L10n.f("Další: %@", state.load)) }
        return (state.exercise + ", " + state.setLabel, state.load)
    }

    /// The exercise and its set. Not the seconds: the bar ticks and VoiceOver would read them over and over.
    private func spoken(resting: Bool) -> String {
        let words = lines(resting: resting)
        var parts = [words.title]
        if let sub = words.sub { parts.append(sub) }
        if resting { parts.append(L10n.tr("Pauza")) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder
    private func clock(resting: Bool, at now: Date) -> some View {
        if resting, let end = gym.restEnd {
            Text(verbatim: Self.clock(Int(end.timeIntervalSince(now).rounded(.up))))
                .font(Typo.tabular(.title)).foregroundStyle(Palette.amber)
        } else if let part = gym.activity, let start = part.start {
            let seconds = part.end.map { Int($0.timeIntervalSince(now).rounded(.up)) } ?? Int(now.timeIntervalSince(start))
            Text(verbatim: Self.clock(max(0, seconds))).font(Typo.number(24)).foregroundStyle(Palette.ink).monospacedDigit()
        } else if live.clockStart != nil {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(verbatim: Self.clock(Int(live.elapsed(at: now)))).font(Typo.number(24)).foregroundStyle(Palette.ink).monospacedDigit()
                Text(verbatim: L10n.pick("celkem", "total")).font(Typo.caption).foregroundStyle(Palette.muted)
            }
        }
    }

    static func clock(_ s: Int) -> String {
        s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// Tells the buttons of a row under SwipeToDelete that the touch was a swipe:
/// the row moves with the finger, so the finger lifts over the same button and
/// a plain Button would fire (an exercise opened instead of Odebrat, Petr 2026-11-28).
@MainActor final class SwipeTapGate {
    /// A swipe is under way, or ended a moment ago (its lift).
    var swiping = false
    /// Counts swipes, so the clearing after one leaves a newer one alone.
    var count = 0

    /// A tap that should act: not the end of a swipe.
    var lets: Bool { !swiping }
}

extension EnvironmentValues {
    @Entry var swipeTapGate: SwipeTapGate? = nil
}

/// A set row swiped left: Smazat shows behind it, a long swipe deletes at once.
/// An exercise (`exercise`): Odebrat with a minus, only on a tap, never by a long swipe.
/// An exercise row while open: a tap on it closes it instead of opening the exercise.
@MainActor
struct SwipeToDelete: ViewModifier {
    let enabled: Bool
    var exercise = false
    let onDelete: () -> Void
    @State private var offset: CGFloat = 0
    /// Where the row was when the drag began: closed or open on Smazat.
    @State private var base: CGFloat?
    @State private var gate = SwipeTapGate()
    /// The drag is on: false again when it ends or the scroll takes it over.
    @GestureState private var dragging = false
    private let width: CGFloat = 84

    func body(content: Content) -> some View {
        content
            .environment(\.swipeTapGate, gate)
            .overlay {
                if exercise, offset < 0 {
                    Color.clear.contentShape(Rectangle())
                        .onTapGesture { withMotion(.snappy) { offset = 0 } }
                        .accessibilityHidden(true)
                }
            }
            .offset(x: offset)
            .background(alignment: .trailing) {
                if offset < 0 {
                    Button { delete() } label: {
                        VStack(spacing: 2) {
                            Image(systemName: exercise ? "minus.circle" : "trash").scaledFont(15, weight: .semibold)
                            Text(exercise ? "Odebrat" : "Smazat").font(Typo.caption.weight(.semibold))
                        }
                        .foregroundStyle(Palette.onAccent)
                        .frame(width: -offset).frame(maxHeight: .infinity)
                        .background(exercise ? Palette.rust : Palette.red, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                }
            }
            // Clipped only while open: the amber frame of the set at hand stays whole.
            .clipShape(Rectangle().inset(by: offset < 0 ? 0 : -4))
            .simultaneousGesture(enabled ? DragGesture(minimumDistance: 16).onChanged { drag in
                let dx = drag.translation.width
                if base == nil {
                    guard abs(dx) > abs(drag.translation.height) else { return }
                    base = offset
                    gate.swiping = true
                    gate.count += 1
                }
                offset = max(exercise ? -width * 1.4 : -.infinity, min(0, (base ?? 0) + dx))
            }.updating($dragging) { _, state, _ in state = true }.onEnded { drag in
                let dx = drag.translation.width
                guard base != nil else { return }
                base = nil
                withMotion(.snappy) {
                    if !exercise, offset < -width * 2.4 { offset = 0; onDelete() }
                    else { offset = offset < -width / 2 && dx < 0 ? -width : 0 }
                }
            } : nil)
            .onChange(of: enabled) { _, on in if !on { offset = 0; gate.swiping = false } }
            // The lift that ends a swipe is not a tap on the row: taps act again a
            // moment after the drag is over (also when the scroll took it over, without onEnded).
            .onChange(of: dragging) { _, on in
                guard !on, gate.swiping else { return }
                if base != nil { base = nil; withMotion(.snappy) { offset = offset < -width / 2 ? -width : 0 } }
                let gate = gate, count = gate.count
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(300))
                    if gate.count == count { gate.swiping = false }
                }
            }
            // Without a swipe (VoiceOver, Switch Control): the same delete as an action.
            // An exercise names its own action where it is used.
            .accessibilityActions {
                if enabled, !exercise {
                    Button(L10n.tr("Smazat sérii")) { delete() }
                }
            }
    }

    private func delete() {
        withMotion(.snappy) { offset = 0 }
        onDelete()
    }
}

/// Moje poznámka under an exercise's name: the note, or "+ Poznámka" to write
/// one. A tap opens ExerciseNoteSheet.
struct ExerciseNoteLine: View {
    let note: String?
    var compact = false
    var action: (() -> Void)? = nil

    var body: some View {
        if let note {
            let line = Label {
                Text(note).lineLimit(compact ? 1 : 3).multilineTextAlignment(.leading)
            } icon: {
                Image(systemName: "note.text")
            }
            .font(compact ? Typo.small.weight(.medium) : .subheadline.weight(.medium))
            .foregroundStyle(Palette.brown)
            if let action {
                Button(action: action) { line.contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityHint(L10n.tr("Upravit poznámku"))
            } else {
                line
            }
        } else if let action {
            Button(action: action) {
                Label("Poznámka", systemImage: "plus").font(.subheadline.weight(.medium)).foregroundStyle(Palette.muted)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("Přidat poznámku ke cviku"))
        }
    }
}

/// Writing Moje poznámka of an exercise, e.g. how the machine is set.
struct ExerciseNoteSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let exercise: String
    @State private var text = ""
    @State private var saving = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 10) {
                TextField(L10n.tr("Třeba sedadlo 4, úzký úchop"), text: $text, axis: .vertical)
                    .lineLimit(3...6)
                    .focused($focused)
                    .padding(14)
                    .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.red) }
                Spacer()
            }
            .padding(20)
            .background(Palette.background)
            .navigationTitle(L10n.f("Poznámka: %@", exercise))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zrušit") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Uložit") { Task { await save() } }.fontWeight(.semibold).disabled(saving)
                }
            }
        }
        .presentationDetents([.medium])
        .onAppear {
            text = ExerciseNotes.shared.note(exercise) ?? ""
            focused = true
        }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            try await ExerciseNotes.shared.save(text, for: exercise, api: model.api, demo: model.demo)
            dismiss()
        } catch {
            self.error = L10n.f("Poznámku se nepodařilo uložit: %@", error.localizedDescription)
        }
    }
}
