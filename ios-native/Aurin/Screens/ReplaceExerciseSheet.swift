import SwiftUI

/// What an exercise is done with, for the Equipment filter of Replace exercise
/// (concept 07-vymena-cviku, 16 Nov): from the catalog's stations
/// (src/gym-equipment.js), the free weight before the bench or the plates.
enum ExerciseEquipment: String, CaseIterable, Identifiable {
    case barbell, dumbbells, kettlebell, cable, machine, bodyweight
    var id: String { rawValue }

    var label: String {
        switch self {
        case .barbell: L10n.tr("Osa s kotouči")
        case .dumbbells: L10n.tr("Jednoručky")
        case .kettlebell: L10n.tr("Kettlebell")
        case .cable: L10n.tr("Kladka")
        case .machine: L10n.tr("Stroj")
        case .bodyweight: L10n.tr("Vlastní váha")
        }
    }

    private static let barbellStations: Set = ["barbells", "squat_rack", "bench_press", "incline_bench_press", "ez_bar", "trap_bar", "landmine", "preacher_bench"]
    /// Helpers that say nothing of what is lifted.
    private static let neutralStations: Set = ["adjustable_bench", "decline_bench", "weight_plates", "floor_mats", "plyo_box", "sled", "battle_ropes"]
    private static let bodyweightStations: Set = ["pullup_bar", "dip_bars", "roman_chair", "abs_bench", "suspension_trainer", "resistance_bands", "mini_band",
                                                  "medicine_ball", "gym_ball", "foam_roller", "sliders", "captains_chair"]

    static func of(_ entry: GymCatalogExercise?) -> ExerciseEquipment {
        let stations = Set(entry?.stations ?? [])
        if !stations.isDisjoint(with: barbellStations) { return .barbell }
        if stations.contains("dumbbells") { return .dumbbells }
        if stations.contains("kettlebells") { return .kettlebell }
        if stations.contains("cables") { return .cable }
        let rest = stations.subtracting(neutralStations).subtracting(bodyweightStations)
        return rest.isEmpty ? .bodyweight : .machine
    }
}

/// The lists of Replace exercise: who is offered under which heading. Apart
/// from the view so the rules can be tested.
struct ReplaceList {
    struct Section: Equatable {
        let title: String
        let names: [String]
    }

    let exercise: String
    let catalog: [GymCatalogExercise]
    /// The server's alternatives for the exercise, best first.
    let recommended: [String]
    /// Exercises done before the day, most recent first.
    let doneBefore: [String]
    /// Already in today's workout: not offered.
    let used: Set<String>
    /// The exercise of the plan this one replaced today (opened again): first.
    var fromPlan: String? = nil

    /// The exercise's own muscle choices (BodyFigure): "Same as …".
    var ownMuscles: [String] {
        guard let entry = catalog.first(where: { $0.name == exercise }) else { return [] }
        if let map = entry.muscles, !map.isEmpty {
            let main = map.filter { $0.value >= 0.5 }.sorted { $0.value > $1.value }.map { BodyFigure.choice($0.key) }
            var seen = Set<String>()
            return main.filter { seen.insert($0).inserted }
        }
        return BodyFigure.choices.filter { ExerciseCatalog.works(entry, $0) }
    }

    func sections(query: String, muscle: String?, equipment: ExerciseEquipment?) -> [Section] {
        let words = ExerciseCatalog.fold(query).split(separator: " ").map(String.init)
        let muscles = muscle.map { [$0] } ?? ownMuscles
        let entry = { (name: String) in catalog.first { $0.name == name } }
        let fits = { (name: String) -> Bool in
            guard name != exercise, !used.contains(name), name != fromPlan else { return false }
            let e = entry(name)
            if e?.fits == false { return false }
            if let equipment, ExerciseEquipment.of(e) != equipment { return false }
            let text = ExerciseCatalog.fold(name + " " + (e?.search ?? ""))
            return words.allSatisfy { text.contains($0) }
        }
        let worksMuscles = { (name: String) -> Bool in
            guard let e = entry(name) else { return false }
            return muscles.contains { ExerciseCatalog.works(e, $0) }
        }
        let area = muscles.map(BodyFigure.label).joined(separator: L10n.tr(" a ")).lowercased(with: Fmt.locale)
        var seen = Set<String>(), out: [Section] = []
        func add(_ title: String, _ names: [String]) {
            let list = names.filter { seen.insert($0).inserted }
            if !list.isEmpty { out.append(Section(title: title, names: list)) }
        }
        if let fromPlan, words.isEmpty, muscle == nil { add(L10n.tr("Z tvého plánu"), [fromPlan]) }
        let alphabetical = catalog.map(\.name).sorted { ExerciseCatalog.shownName($0).localizedCompare(ExerciseCatalog.shownName($1)) == .orderedAscending }
        if !words.isEmpty {
            // Searching: the same muscles first, so a squat isn't swapped for a crunch by mistake.
            let found = alphabetical.filter(fits)
            add(Fmt.capitalized(area), found.filter(worksMuscles))
            add(L10n.tr("Jiné svaly"), found.filter { !worksMuscles($0) })
            return out
        }
        if muscle == nil {
            // Without the exercise in the catalog (a custom one) the coach's list as it comes.
            add(L10n.tr("Kouč doporučuje"), Array(recommended.filter { fits($0) && (muscles.isEmpty || worksMuscles($0)) }.prefix(3)))
        } else {
            // Another muscle is no swap the coach would give for this one: its best exercises.
            let best = catalog.filter { fits($0.name) && worksMuscles($0.name) }
                .sorted { ($0.fatigue ?? 0) > ($1.fatigue ?? 0) }.prefix(2).map(\.name)
            add(L10n.f("Nejlepší na %@", area), best)
        }
        add(L10n.tr("Už jsi dělal"), doneBefore.filter { fits($0) && worksMuscles($0) })
        add(L10n.f("Další na %@", area), alphabetical.filter { fits($0) && worksMuscles($0) })
        return out
    }

    /// Exercises for the muscles with any equipment: "Other equipment has 12 exercises for Calves."
    func count(muscle: String?) -> Int {
        sections(query: "", muscle: muscle, equipment: nil).filter { $0.title != L10n.tr("Z tvého plánu") }
            .reduce(Set<String>()) { $0.union($1.names) }.count
    }

    /// The equipment the gym has for any exercise: only that is offered.
    var equipment: [ExerciseEquipment] {
        let have = Set(catalog.filter { $0.fits != false }.map { ExerciseEquipment.of($0) })
        return ExerciseEquipment.allCases.filter(have.contains)
    }
}

/// Replace exercise (concept 07-vymena-cviku, approved 16 Nov): the exercise
/// being replaced on top, search and two filters (Muscles, same as the
/// exercise by default; Equipment, any the gym has), then Coach recommends,
/// You've done before and the rest A to Z. A tap only selects; the button
/// below replaces, for today or (same muscles) in every workout. Another
/// muscle is for today only.
struct ReplaceExerciseSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    let exercise: String
    let catalog: [GymCatalogExercise]
    let history: GymHistory
    /// The workout's other exercises: not offered.
    var inPlan: [String] = []
    /// Work sets of the exercise, done and in all (0 in all: not shown).
    var done = 0
    var total = 0
    /// The plan's exercise this one replaced today: first when opened again.
    var fromPlan: String? = nil
    /// Whether "Replace in every workout" can be offered here.
    var everyWorkout = false
    /// The pick: its weight (nil without a logged set), every workout, another muscle.
    let replace: (_ alt: GymAlternative, _ everyWorkout: Bool) -> Void

    @State private var recommended: [GymAlternative] = []
    @State private var query = ""
    @State private var muscle: String?
    @State private var equipment: ExerciseEquipment?
    @State private var selected: String?
    @State private var technique: String?
    @FocusState private var searching: Bool

    private var list: ReplaceList {
        ReplaceList(exercise: exercise, catalog: catalog, recommended: recommended.map(\.name),
                    doneBefore: history.recent(before: date).map(\.name), used: Set(inPlan), fromPlan: fromPlan)
    }
    private var otherMuscle: Bool { muscle.map { !list.ownMuscles.contains($0) } ?? false }
    /// A plan of another day is not changed "for today".
    private var today: Bool { date == AppModel.localDate(Date()) }
    private var left: Int { max(0, total - done) }

    var body: some View {
        let sections = list.sections(query: query, muscle: muscle, equipment: equipment)
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                header
                searchField.padding(.top, 4)
                filters
                if catalog.isEmpty {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
                } else if sections.isEmpty { empty } else {
                    ForEach(sections, id: \.title) { section in
                        SectionLabel(text: section.title).padding(.horizontal, 4).padding(.top, 10)
                        ForEach(section.names, id: \.self) { row($0) }
                    }
                }
            }
            .padding(.horizontal, 20).padding(.top, 24).padding(.bottom, 20)
            // The selection leaves with a filter that no longer shows it.
            .onChange(of: sections) { _, now in
                if let selected, !now.contains(where: { $0.names.contains(selected) }) { self.selected = nil }
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .safeAreaInset(edge: .bottom, spacing: 0) { if !searching { bottom } }
        .background(alignment: .top) {
            RadialGradient(colors: [Palette.amberSoft, Palette.background.opacity(0)], center: .top, startRadius: 0, endRadius: 320)
                .frame(height: 260).ignoresSafeArea().allowsHitTesting(false)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .sheet(item: Binding(get: { technique.map { Named(name: $0) } }, set: { technique = $0?.name })) { item in
            TechniqueSheet(exercise: item.name)
        }
        .task {
            guard !model.demo else { return }
            recommended = (try? await model.api.gymAlternatives(date: date, exercise: exercise, inPlan: inPlan)) ?? []
        }
    }

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                SectionLabel(text: "Nahradit cvik")
                // Typing: the block folds into one line so the results fit above the keyboard.
                Text(verbatim: searching ? L10n.f("Nahradit %@", ExerciseCatalog.shownName(exercise)) : ExerciseCatalog.shownName(exercise))
                    .font(Typo.heading(searching ? 22 : 30, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .lineLimit(searching ? 1 : 2).truncationMode(.tail)
                if !searching {
                    Text(verbatim: subtitle).font(Typo.body).foregroundStyle(Palette.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            CircleButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
        }
        .padding(.horizontal, 4)
    }

    private var subtitle: String {
        var parts = [ExerciseEquipment.of(catalog.first { $0.name == exercise }).label]
        if let fromPlan { parts.append(L10n.f("dnes místo cviku %@", ExerciseCatalog.shownName(fromPlan))) }
        else if done > 0 { parts.append(L10n.f("hotovo %lld z %lld sérií", Int64(done), Int64(total))) }
        return parts.joined(separator: ", ")
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
            TextField("Hledat cvik", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($searching)
                .submitLabel(.search)
            if !query.isEmpty {
                Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.faint) }
                    .accessibilityLabel(L10n.tr("Vymazat hledání"))
            }
        }
        .padding(.horizontal, 14).frame(height: 44)
        .background(Palette.track, in: Capsule())
    }

    private var filters: some View {
        HStack(spacing: 8) {
            Menu {
                Button(L10n.f("Stejné jako %@", ExerciseCatalog.shownName(exercise))) { muscle = nil }
                Divider()
                ForEach(BodyFigure.choices, id: \.self) { id in
                    Button { muscle = id } label: { if muscle == id { Label(BodyFigure.label(id), systemImage: "checkmark") } else { Text(BodyFigure.label(id)) } }
                }
            } label: {
                filterLabel(L10n.tr("Partie"), muscle.map(BodyFigure.label) ?? list.ownMuscles.map(BodyFigure.label).joined(separator: ", "), changed: muscle != nil)
            }
            Menu {
                Button { equipment = nil } label: { if equipment == nil { Label(L10n.tr("Jakékoliv"), systemImage: "checkmark") } else { Text("Jakékoliv") } }
                ForEach(list.equipment) { item in
                    Button { equipment = item } label: { if equipment == item { Label(item.label, systemImage: "checkmark") } else { Text(item.label) } }
                }
            } label: {
                filterLabel(L10n.tr("Vybavení"), equipment?.label ?? L10n.tr("Jakékoliv"), changed: equipment != nil)
            }
        }
    }

    /// A filter: its name and value, dark once changed from the default.
    private func filterLabel(_ name: String, _ value: String, changed: Bool) -> some View {
        HStack(spacing: 4) {
            Text(verbatim: name + " ").foregroundStyle(changed ? Palette.onButton.opacity(0.7) : Palette.muted)
            Text(verbatim: value).foregroundStyle(changed ? Palette.onButton : Palette.ink).lineLimit(1)
            Image(systemName: "chevron.down").scaledFont(10, weight: .semibold).foregroundStyle(changed ? Palette.onButton : Palette.muted)
        }
        .font(.footnote.weight(.medium))
        .padding(.horizontal, 12).frame(height: 34)
        .background(changed ? Palette.button : Palette.track, in: Capsule())
    }

    private func row(_ name: String) -> some View {
        let on = selected == name
        return HStack(spacing: 12) {
            Button { selected = on ? nil : name; searching = false } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: ExerciseCatalog.shownName(name))
                            .font(Typo.bodyStrong.weight(.semibold)).foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        Text(verbatim: rowCaption(name)).font(Typo.small).foregroundStyle(Palette.muted)
                    }
                    Spacer(minLength: 4)
                    if on { Image(systemName: "checkmark.circle.fill").scaledFont(20).foregroundStyle(Palette.ink) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(on ? .isSelected : [])
            SmallInfoButton(label: L10n.f("Jak na %@", name)) { technique = name }
        }
        .padding(.leading, 16).padding(.trailing, 12).padding(.vertical, 12)
        .cardSurface(cornerRadius: 20)
        .overlay { if on { RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.ink, lineWidth: 1.5) } }
    }

    private func rowCaption(_ name: String) -> String {
        let kind = ExerciseEquipment.of(catalog.first { $0.name == name }).label
        if name == fromPlan, left > 0 { return kind + ", " + L10n.plural("Zbývá %lld sérií", left).lowercased(with: Fmt.locale) }
        return kind
    }

    @ViewBuilder private var empty: some View {
        let words = !query.trimmingCharacters(in: .whitespaces).isEmpty
        let withAny = list.sections(query: query, muscle: muscle, equipment: nil).reduce(0) { $0 + $1.names.count }
        VStack(spacing: 8) {
            if words && (equipment == nil || withAny == 0) {
                Text(L10n.f("Žádný cvik neodpovídá „%@“", query)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Text("Zkontroluj překlep nebo zkus kratší slovo.").font(Typo.small).foregroundStyle(Palette.muted)
                SecondaryButton(title: "Vymazat hledání") { query = "" }.padding(.top, 6)
            } else if equipment == nil {
                Text("Tady zatím nic není").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Text("Vyber jinou partii nebo cvik vyhledej.").font(Typo.small).foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
            } else {
                let area = (muscle.map { [$0] } ?? list.ownMuscles).map(BodyFigure.label).joined(separator: ", ")
                Text(L10n.f("Pro %@ s vybavením %@ tu nic není", area, equipment?.label ?? "")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.center)
                if !words { Text(L10n.f("Cviků s jiným vybavením: %lld", Int64(list.count(muscle: muscle)))).font(Typo.small).foregroundStyle(Palette.muted) }
                SecondaryButton(title: "Ukázat jakékoliv vybavení") { equipment = nil }.padding(.top, 6)
            }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 24)
    }

    /// What happens on Replace, above the buttons; the buttons dim until a pick.
    private var bottom: some View {
        VStack(spacing: 10) {
            Text(verbatim: helper).font(Typo.small).foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            PrimaryButton(title: L10n.tr(today ? "Nahradit pro dnešek" : "Nahradit v tomto tréninku")) { commit(every: false) }
                .disabled(selected == nil)
            if selected != nil, everyWorkout, !otherMuscle, selected != fromPlan {
                SecondaryButton(title: "Nahradit ve všech trénincích") { commit(every: true) }
            }
        }
        .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 8)
        .background { LivePinnedBackground().ignoresSafeArea(edges: .bottom) }
    }

    private var kg: Double? {
        guard let selected else { return nil }
        // Only a weight it was done with: never the old exercise's, never a guess (concept part 6).
        let own = GymCoach.suggest(selected, history: history, before: date, catalog: catalog.first { $0.name == selected }).work.first?.kg
            .flatMap { history.recent(before: date).contains { $0.name == selected } ? $0 : nil }
        // Else the server's, which also comes only from the athlete's history.
        return own ?? recommended.first { $0.name == selected }?.kg
    }

    private var helper: String {
        let name = ExerciseCatalog.shownName(exercise)
        guard let selected else {
            return done > 0 ? L10n.f("Hotové série zůstanou u cviku %@.", name) : L10n.tr("Vyber cvik, kterým ho nahradíš.")
        }
        let start = kg.map { L10n.f("Začni na %@ %@.", GymCoach.shown($0), Units.weightUnit) } ?? L10n.tr("Ještě nemáš zapsanou sérii, tak začni zlehka a přidávej.")
        if otherMuscle { return L10n.f(today ? "Jen dnes, tvůj plán si nechá %@." : "Jen v tomto tréninku, tvůj plán si nechá %@.", name) + " " + start }
        let into = left > 0 && done > 0 ? L10n.f("Zbylé série budou %@.", ExerciseCatalog.shownName(selected)) : ""
        return [into, start].filter { !$0.isEmpty }.joined(separator: " ")
    }

    private func commit(every: Bool) {
        guard let selected else { return }
        let server = recommended.first { $0.name == selected }
        replace(GymAlternative(name: selected, muscle: server?.muscle, sets: server?.sets, reps: server?.reps, note: server?.note,
                               station: server?.station, kg: kg), every)
        dismiss()
    }
}
