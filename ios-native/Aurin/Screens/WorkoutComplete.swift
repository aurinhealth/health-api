import SwiftUI

/// A finished gym workout (approved screen training-summary): how it went
/// against the plan, new records, the load on the muscles and each exercise
/// with its weight for next time. The rating and Done follow in TrainingModeView.
struct WorkoutComplete: View {
    enum Kind { case planned, first, early, free }

    struct Number: Identifiable, Equatable {
        let label: String
        let value: String
        var unit: String? = nil
        var id: String { label }
    }

    struct Record: Identifiable, Equatable {
        let name: String
        /// "102.5 kg × 6"
        let value: String
        /// The record before ("100 kg × 6"), nil without one shown.
        let was: String?
        var id: String { name }
    }

    struct Load: Identifiable, Equatable {
        /// A row of WorkoutMuscles ("chest", "shoulders", "back").
        let muscle: String
        let sets: Double
        /// "Ready", "Tomorrow", "Fri"; nil until the server has it.
        var ready: String? = nil
        var id: String { muscle }
        /// Six hard sets fill the bar, as in Muscles (src/muscle-fatigue.js).
        var part: Double { min(1, sets / 6) }
    }

    struct Exercise: Identifiable, Equatable {
        let id: String
        let name: String
        let grade: GymGrade
        /// "3 sets of 45 kg × 10"
        let sets: String
        /// "45 kg × 12"
        var next: String? = nil
    }

    let kind: Kind
    /// Only for a planned workout done to its end.
    var score: GymScore? = nil
    let doneSets: Int
    let plannedSets: Int
    var numbers: [Number] = []
    var records: [Record] = []
    var loads: [Load] = []
    var exercises: [Exercise] = []
    /// "Warm-up", "Stretching": the parts done beside the exercises.
    var also: [String] = []
    /// Snapshots: the bars stand full at once.
    var still = false
    var onRate: () -> Void = {}
    var onExercise: (String) -> Void = { _ in }

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var grown = false

    private var large: Bool { typeSize >= .accessibility1 }
    /// The rings and bars grow once the screen is there.
    private var full: Double { still || reduceMotion || grown ? 1 : 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            scoreCard
            if !records.isEmpty { recordsCard }
            if !loads.isEmpty { loadCard }
            if !exercises.isEmpty { exercisesCard }
            if !also.isEmpty { alsoCard }
        }
        .onAppear { withAnimation(.easeOut(duration: 0.9)) { grown = true } }
    }

    // MARK: The score

    private var scoreCard: some View {
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14)) : AnyLayout(HStackLayout(spacing: 16))
        return VStack(alignment: .leading, spacing: 16) {
            layout {
                dial
                VStack(alignment: .leading, spacing: 5) {
                    Text(verbatim: headline).scaledFont(30, weight: .bold).tracking(-1).foregroundStyle(TrainingLook.title)
                        .minimumScaleFactor(0.7)
                    Text(verbatim: line).font(.subheadline).foregroundStyle(TrainingLook.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            if let score { parts(score) }
            if !numbers.isEmpty {
                Rectangle().fill(TrainingLook.hairline).frame(height: 1)
                numberRow
            }
        }
        .trainingCard(tinted: true)
    }

    private var dial: some View {
        let part = score.map { Double($0.total) / 100 } ?? (kind == .free ? 1 : min(1, Double(doneSets) / Double(max(1, plannedSets))))
        return ZStack {
            Circle().stroke(TrainingLook.track, lineWidth: 10)
            Circle().trim(from: 0, to: part * full)
                .stroke(TrainingLook.fill, style: StrokeStyle(lineWidth: 10, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text(verbatim: score.map { String($0.total) } ?? (kind == .free ? String(doneSets) : "\(doneSets)/\(plannedSets)"))
                .scaledFont(score == nil ? 25 : 40, weight: .bold, cap: .xxLarge).monospacedDigit().tracking(-1)
                .foregroundStyle(TrainingLook.ink)
                .lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal, 14)
        }
        .padding(5)
        .frame(width: 112, height: 112)
        .accessibilityLabel(Text(verbatim: score.map { String(format: L10n.pick("Známka tréninku %@ ze 100", "Workout score %@ of 100"), String($0.total)) }
                                 ?? (kind == .free ? L10n.plural("%lld sérií", doneSets) : L10n.f("%@ z %@ sérií", String(doneSets), String(plannedSets)))))
    }

    private var headline: String {
        if let score { return score.word }
        switch kind {
        case .first: return L10n.pick("Dobrý začátek", "Good start")
        case .free: return L10n.plural("%lld sérií", doneSets)
        case .early: return L10n.pick("Část hotová", "Part done")
        case .planned: return L10n.pick("Hotovo", "All done")
        }
    }

    private var line: String {
        switch kind {
        case .first:
            return L10n.pick("Máš uloženo, odkud začínáš. Příště uvidíš, co se změnilo.", "Your starting point is saved. Next time you will see what changed.")
        case .early:
            return L10n.pick("Co máš hotové, je uložené a počítá se.", "What you did is saved and counts.")
        case .free:
            return L10n.pick("Trénink bez plánu, proto je bez známky.", "You trained without a plan, so there is no score.")
        case .planned:
            guard let score else { return "" }
            let sets = score.done >= score.planned
                ? L10n.pick("Všechny plánované série hotové.", "Every planned set done.")
                : L10n.f("%@ z %@ sérií", String(score.done), String(score.planned)) + "."
            let missed = score.done - score.onTarget
            let target = missed == 0
                ? L10n.pick("Všechny podle plánu.", "All of them on target.")
                : missed == 1
                ? L10n.pick("U jedné chyběla váha nebo opakování.", "1 set came up short of the target.")
                : String(format: L10n.pick("U %@ chyběla váha nebo opakování.", "%@ sets came up short of the target."), String(missed))
            return sets + " " + target
        }
    }

    private func parts(_ score: GymScore) -> some View {
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        return layout {
            part(L10n.tr("Série"), score.done > score.planned ? String(score.done) : outOf(score.done, score.planned), score.setsPart)
            part(L10n.pick("Podle plánu", "On target"), outOf(score.onTarget, score.done), score.targetPart)
            if let effort = score.effortPart, let rir = score.rir {
                part(L10n.tr("Úsilí"), "RIR " + Fmt.decimal(rir, digits: rir == rir.rounded() ? 0 : 1), effort)
            }
        }
    }

    private func outOf(_ a: Int, _ b: Int) -> String { String(format: L10n.pick("%@ z %@", "%@ of %@"), String(a), String(b)) }

    private func part(_ label: String, _ value: String, _ share: Double) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(verbatim: label).font(.footnote).foregroundStyle(TrainingLook.muted)
            Text(verbatim: value).font(.subheadline.weight(.bold)).foregroundStyle(TrainingLook.ink).lineLimit(1).minimumScaleFactor(0.8)
            bar(share, TrainingLook.fill).padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func bar(_ share: Double, _ color: Color) -> some View {
        Capsule().fill(TrainingLook.track).frame(height: 5)
            .overlay(alignment: .leading) {
                GeometryReader { geo in Capsule().fill(color).frame(width: geo.size.width * min(1, max(0, share)) * full) }
            }
            .accessibilityHidden(true)
    }

    private var numberRow: some View {
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
        return layout {
            ForEach(numbers) { number in
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: number.label).font(.footnote).foregroundStyle(TrainingLook.muted)
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Text(verbatim: number.value).font(.headline.weight(.bold)).foregroundStyle(TrainingLook.ink)
                        if let unit = number.unit { Text(verbatim: unit).font(.caption.weight(.semibold)).foregroundStyle(TrainingLook.ink) }
                    }
                }
                .lineLimit(1).minimumScaleFactor(0.7)
                .accessibilityElement(children: .combine)
                if !large, number.id != numbers.last?.id { Spacer(minLength: 0) }
            }
        }
    }

    // MARK: Records

    private var recordsCard: some View {
        // Two in a row, an odd last one takes the whole row.
        let step = large ? 1 : 2
        let rows = stride(from: 0, to: records.count, by: step).map { Array(records[$0..<min($0 + step, records.count)]) }
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                cardTitle(records.count == 1 ? L10n.tr("Nový rekord")
                          : String(format: L10n.pick("Nové rekordy: %@", "%@ new records"), String(records.count)))
                Spacer(minLength: 8)
                Image(systemName: "medal.fill").scaledFont(20, cap: .denseCap).foregroundStyle(Palette.gold).accessibilityHidden(true)
            }
            VStack(spacing: 8) {
                ForEach(rows.indices, id: \.self) { r in
                    HStack(spacing: 8) { ForEach(rows[r]) { recordTile($0) } }.fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .trainingCard()
    }

    private func recordTile(_ record: Record) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(verbatim: record.name).font(.subheadline.weight(.semibold)).lineLimit(2)
            Spacer(minLength: 0)
            Text(verbatim: record.value).scaledFont(22, weight: .bold).tracking(-0.8).lineLimit(1).minimumScaleFactor(0.6)
            if let was = record.was {
                Text(verbatim: String(format: L10n.pick("Předtím %@", "Was %@"), was)).font(.footnote).foregroundStyle(TrainingLook.onGoldMuted)
            }
        }
        .foregroundStyle(TrainingLook.onGold)
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(TrainingLook.gold, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    // MARK: Muscles

    private var loadCard: some View {
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14)) : AnyLayout(HStackLayout(spacing: 14))
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                cardTitle(L10n.pick("Zátěž svalů", "Muscle load"))
                Spacer(minLength: 8)
                if kind != .first, loads.contains(where: { $0.ready != nil }) {
                    Text(verbatim: L10n.pick("Odpočaté kolem", "Ready around")).font(.footnote).foregroundStyle(TrainingLook.muted)
                }
            }
            layout {
                HStack(spacing: 4) {
                    MuscleBody(colors: heat)
                    MuscleBody(back: true, colors: heat)
                }
                .frame(width: 150, height: 160)
                .accessibilityHidden(true)
                VStack(spacing: 13) { ForEach(loads.prefix(6)) { loadRow($0) } }
            }
            Text(verbatim: kind == .first
                 ? L10n.pick("Po pár trénincích tu uvidíš i to, kdy bude každý sval zase odpočatý.", "After a few workouts you will also see when each muscle is ready again.")
                 : L10n.pick("Odhad z odcvičených sérií. Plný proužek je 6 těžkých sérií.", "Estimated from your sets. Full bar: 6 hard sets."))
                .font(.footnote).foregroundStyle(TrainingLook.muted).fixedSize(horizontal: false, vertical: true)
        }
        .trainingCard()
    }

    /// Each muscle of the figure in the colour of its load.
    private var heat: [String: Color] {
        loads.reduce(into: [:]) { out, load in for id in WorkoutMuscles.ids(load.muscle) { out[id] = TrainingLook.heat(load.part) } }
    }

    private func loadRow(_ load: Load) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(verbatim: WorkoutMuscles.label(load.muscle)).font(.subheadline.weight(.bold)).foregroundStyle(TrainingLook.ink)
                Spacer(minLength: 4)
                Text(verbatim: kind == .first ? word(load.part) : load.ready ?? "").font(.footnote).foregroundStyle(TrainingLook.muted)
            }
            .lineLimit(1).minimumScaleFactor(0.8)
            bar(load.part, TrainingLook.heat(load.part))
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(Text(verbatim: word(load.part)))
    }

    private func word(_ part: Double) -> String {
        part >= 0.66 ? L10n.pick("Velká", "High") : part >= 0.33 ? L10n.pick("Střední", "Medium") : L10n.pick("Malá", "Light")
    }

    // MARK: Exercises

    private var exercisesCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                cardTitle(L10n.tr("Cviky"))
                Spacer(minLength: 8)
                Button(action: onRate) {
                    Text(verbatim: L10n.pick("Oblíbit nebo vynechat", "Like or avoid")).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.vertical, -8)
            .padding(.bottom, 8)
            ForEach(exercises) { row($0) }
        }
        .trainingCard()
    }

    private func row(_ exercise: Exercise) -> some View {
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        return Button { onExercise(exercise.name) } label: {
            VStack(alignment: .leading, spacing: 3) {
                layout {
                    Text(verbatim: ExerciseCatalog.shownName(exercise.name)).font(.callout.weight(.bold)).foregroundStyle(TrainingLook.ink)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    grade(exercise.grade)
                }
                Text(verbatim: exercise.sets).font(.subheadline).foregroundStyle(TrainingLook.muted).multilineTextAlignment(.leading)
                if let next = exercise.next {
                    (Text(verbatim: L10n.tr("Příště") + " ").foregroundStyle(TrainingLook.muted)
                        + Text(verbatim: next).fontWeight(.semibold).foregroundStyle(TrainingLook.green))
                        .font(.subheadline)
                }
            }
            .padding(.vertical, 13)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .top) { Rectangle().fill(TrainingLook.hairline).frame(height: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private func grade(_ grade: GymGrade) -> some View {
        let look: (text: Color, back: Color)
        switch grade {
        case .record: look = TrainingLook.record
        case .short, .lighter: look = TrainingLook.less
        case .gain: look = TrainingLook.better
        case .first, .sets, .onPlan: look = TrainingLook.same
        }
        return Text(verbatim: grade.text).font(.footnote.weight(.semibold)).foregroundStyle(look.text)
            .padding(.horizontal, 9).padding(.vertical, 3)
            .background(look.back, in: Capsule())
            .fixedSize()
    }

    private var alsoCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            cardTitle(L10n.pick("K tomu ještě", "Also done"))
            Text(verbatim: also.joined(separator: ", ")).font(.footnote).foregroundStyle(TrainingLook.muted)
        }
        .trainingCard()
    }

    private func cardTitle(_ text: String) -> some View {
        Text(verbatim: text).font(.headline.weight(.bold)).tracking(-0.4).foregroundStyle(TrainingLook.ink).accessibilityAddTraits(.isHeader)
    }
}

/// "How did it feel?" under the finished workout: one tap saves it for the
/// coach, More adds a note.
struct WorkoutFeelCard: View {
    enum Feel: String, CaseIterable {
        case easy, right, hard

        var label: String {
            switch self {
            case .easy: return L10n.pick("Moc lehké", "Too easy")
            case .right: return L10n.pick("Tak akorát", "About right")
            case .hard: return L10n.pick("Moc těžké", "Too hard")
            }
        }

        /// The server keeps good, ok or bad (src/exercise-feedback.js) and the
        /// words beside it, which is how the coach knows easy from hard.
        var rating: String { self == .right ? "good" : "bad" }
    }

    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    let date: String
    @State private var feel: Feel?
    @State private var open = false
    @State private var note = ""
    @State private var savedNote = ""
    @State private var error: String?

    var body: some View {
        let layout = typeSize >= .accessibility1 ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(spacing: 6))
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(verbatim: L10n.pick("Jaké to bylo?", "How did it feel?")).font(.headline.weight(.bold)).tracking(-0.4)
                    .foregroundStyle(TrainingLook.ink).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                Button { withMotion(.snappy) { open.toggle() } } label: {
                    Text(verbatim: L10n.pick("Víc", "More")).font(.subheadline.weight(.semibold)).foregroundStyle(TrainingLook.green)
                        .frame(minWidth: 44, minHeight: 44, alignment: .trailing).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.vertical, -10)
            layout { ForEach(Feel.allCases, id: \.self) { choice($0) } }
            if open {
                TextField(L10n.pick("Poznámka pro kouče (nepovinné)", "Note for your coach (optional)"), text: $note)
                    .submitLabel(.done)
                    .onSubmit { Task { await save() } }
                    .foregroundStyle(TrainingLook.ink)
                    .padding(12)
                    .background(TrainingLook.choice, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            if feel == nil, !trimmed.isEmpty {
                Text(verbatim: L10n.pick("Vyber ještě, jaké to bylo, ať se poznámka uloží.", "Pick how it felt so the note is saved."))
                    .font(.footnote).foregroundStyle(TrainingLook.muted)
            }
            if feel != nil, error == nil {
                Text(verbatim: L10n.pick("Kouč s tím počítá v dalším tréninku.", "Your coach uses this for the next workout."))
                    .font(.footnote).foregroundStyle(TrainingLook.muted)
            }
            if let error { Text(verbatim: error).font(.footnote).foregroundStyle(Palette.rust) }
        }
        .trainingCard()
        .onChange(of: feel) { _, _ in Task { await save() } }
        // Done tapped with the keyboard still up.
        .onDisappear { if trimmed != savedNote { Task { await save() } } }
    }

    private var trimmed: String { note.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func choice(_ item: Feel) -> some View {
        let on = feel == item
        return Button { feel = item } label: {
            Text(verbatim: item.label).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                .foregroundStyle(on ? TrainingLook.onPicked : TrainingLook.onChoice)
                .padding(.horizontal, 6)
                .frame(maxWidth: .infinity).frame(minHeight: 46)
                .background(on ? TrainingLook.picked : TrainingLook.choice, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func save() async {
        guard let feel, !model.demo else { return }
        let extra = trimmed
        // "About right" needs no words beside it.
        let text = [feel == .right ? "" : feel.label, extra].filter { !$0.isEmpty }.joined(separator: ". ")
        do {
            try await model.api.rateWorkout(date: date, sessionId: "gym:" + date, sport: "strength", rating: feel.rating, text: text)
            savedNote = extra
            error = nil
        } catch {
            self.error = L10n.f("Nepodařilo se uložit: %@", error.localizedDescription)
        }
    }
}
