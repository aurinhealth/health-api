import Foundation

// MARK: - Equipment (GET/POST /app/api/gym/equipment, src/gym-equipment-ai.js)

/// What the athlete trains with: "custom" (a gym, the stations it has), "home"
/// (a home gym, the few things there), "bodyweight", or from the first setup
/// "gym" (any gym) and "dumbbells" (home with dumbbells).
struct GymEquipment: Decodable, Equatable {
    var stations: [Station]? = nil
    var equipment: String
    var selected: [String]
    var gymName: String
    var gymUrl: String
    /// The dumbbells there are, kg per hand (the plan asks for one of them).
    var dumbbellWeights: [Double]? = nil
    /// The saved gyms and home gyms, each with its own stations; the plan
    /// follows the active one ("bodyweight": none).
    var places: [GymPlace]? = nil
    var activePlace: String? = nil
    /// The picker's kinds of equipment, in order (nil from an older server).
    var sections: [Section]? = nil

    struct Station: Decodable, Equatable, Identifiable, Hashable {
        let id: String
        let group: String
        let label: String
        /// The picker sections it is under (src/gym-equipment.js STATION_PICKER).
        var sections: [String]? = nil
        /// One line on what it is.
        var description: String? = nil
        /// The muscles it is for, shown under its name (STATION_USE; nil from an older server).
        var uses: String? = nil
        /// Words to search it by beyond its name, in both languages.
        var keywords: String? = nil

        /// Its sections; an older server has only the group.
        var sectionIds: [String] { (sections ?? []).isEmpty ? [group] : sections ?? [] }
    }

    struct Section: Decodable, Equatable, Identifiable, Hashable {
        let id: String
        let label: String
    }

    /// The picker's sections; from an older server, the groups.
    var pickerSections: [Section] {
        if let sections, !sections.isEmpty { return sections }
        var out: [Section] = []
        for s in stations ?? [] where !out.contains(where: { $0.id == s.group }) { out.append(Section(id: s.group, label: s.group)) }
        return out
    }
}

/// One saved place to train (src/onboarding.js normalizePlaces).
struct GymPlace: Decodable, Equatable, Identifiable {
    var id: String
    /// "gym" or "home".
    var kind: String
    var name: String
    var stations: [String]
    var url: String
    var dumbbellWeights: [Double]
    /// Starred: listed first.
    var favorite: Bool? = nil
    /// The cables here: 1 full weight (one pulley), 2 half weight (a double
    /// pulley), nil not sure. Set by the first pick here or in the gym's
    /// settings (GymCable).
    var cableRatio: Int? = nil
    /// Exercises the athlete switched himself: name → 1, 2 or 0 (not sure).
    var cableOwn: [String: Int]? = nil
    /// Plates and bars here (concept 08): only these show when the bar is
    /// loaded; nil = all (PlatesBarsEditor).
    var plates: Plates? = nil
    var bars: [String]? = nil

    struct Plates: Decodable, Equatable {
        var kg: [Double]? = nil
        var lb: [Double]? = nil
    }

    var json: JSONValue {
        var o: JSONObject = ["id": .string(id), "kind": .string(kind), "name": .string(name),
                             "stations": .array(stations.map { .string($0) }), "url": .string(url),
                             "dumbbellWeights": .array(dumbbellWeights.map { .number($0) })]
        if favorite == true { o["favorite"] = .bool(true) }
        if let cableRatio { o["cableRatio"] = .number(Double(cableRatio)) }
        if let cableOwn, !cableOwn.isEmpty { o["cableOwn"] = .object(cableOwn.mapValues { .number(Double($0)) }) }
        if let plates {
            var p: JSONObject = [:]
            if let kg = plates.kg { p["kg"] = .array(kg.map { .number($0) }) }
            if let lb = plates.lb { p["lb"] = .array(lb.map { .number($0) }) }
            if !p.isEmpty { o["plates"] = .object(p) }
        }
        if let bars { o["bars"] = .array(bars.map { .string($0) }) }
        return .object(o)
    }

    /// Only the floor: a place for bodyweight exercises.
    var bodyweightOnly: Bool { Set(stations).isSubset(of: ["floor_mats"]) }
}

/// POST /app/api/gym/equipment/detect: the stations AI saw on the photos or the web.
struct GymDetectResult: Decodable, Equatable {
    let status: String?
    let found: Bool?
    let gymName: String?
    let stations: [String]?
    /// What is there but has no station in the app (a rowing ergometer).
    var unsupported: [String]? = nil
    let note: String?
    let message: String?
}

// MARK: - Exercises (GET /app/api/gym/exercises)

struct GymCatalogExercise: Decodable, Equatable, Identifiable, Hashable {
    let name: String
    let muscle: String?
    let sets: JSONValue?
    let reps: JSONValue?
    let note: String?
    let station: String?
    let stations: [String]?
    /// Muscle group id (BodyMap) → how much the exercise works it (0–1).
    let muscles: [String: Double]?
    /// Whether the active place has what it needs (nil from an older server).
    var fits: Bool? = nil
    /// How tiring it is (about 0.25 a wrist curl, 1.4 a squat): the big lifts
    /// go first in a session (nil from an older server).
    var fatigue: Double? = nil
    /// The athlete's thumb up (true) or down (false) after a workout, nil without one.
    var liked: Bool? = nil
    /// Other words that find it: its name before 1.1.2, usual other names, the machine.
    var search: String? = nil
    var id: String { name }

    /// The same exercise in the same state: a thumb that changes is a change,
    /// so a list in @State redraws (a name-only == hid it, the thumbs never moved).
    static func == (a: Self, b: Self) -> Bool { a.name == b.name && a.liked == b.liked && a.fits == b.fits }
    func hash(into hasher: inout Hasher) { hasher.combine(name) }
}

// MARK: - AI gym builder (POST /app/api/gym/generate preview, /adjust, /confirm)

/// A proposed plan: rows as the gym sheet has them (Typ, Cvik, Série, Plán kg,
/// Plán reps, …), not saved until it is confirmed.
struct GymProposal: Codable, Equatable {
    var draftId: Int?
    var planName: String
    var rationale: String?
    var rows: [[JSONValue]]
    var muscles: [String: [String: Double]]
    /// The length the server settled on, when it chose it (autoLength).
    var minutes: Int? = nil

    /// The exercises in order with their work sets, "3 × 8–10, 40 kg".
    var exercises: [(name: String, sets: Int, reps: String, kg: String)] {
        var out: [(name: String, sets: Int, reps: String, kg: String)] = []
        for row in rows {
            guard row.count > 4, let name = row[1].string else { continue }
            // A work set once: not a warm-up or drop, by sides its L and P rows as one (638: 4 rows, header 10).
            let type = (row[0].string ?? "WORK").uppercased()
            let work = type != "WARMUP" && type != "DROP" && (row.count <= 13 || row[13].string != "P")
            if let i = out.firstIndex(where: { $0.name == name }) {
                if work { out[i].sets += 1 }
            } else {
                out.append((name, work ? 1 : 0, row[4].string ?? "", row[3].string ?? ""))
            }
        }
        return out
    }

    /// The proposal as a day's sheet (the header rows empty): the planned
    /// detail's exercise cards and Edit exercises work on it, `take` brings it back.
    var day: GymDay { GymDay(date: nil, values: Array(repeating: [], count: GymDay.firstSetRow) + rows, cancelled: nil) }

    /// The rows as edited on the sheet (`day`); an exercise added there gets its
    /// muscles from the catalog, one taken out loses them.
    mutating func take(_ edited: GymDay, catalog: [GymCatalogExercise]) {
        rows = Array(edited.values.dropFirst(GymDay.firstSetRow))
        let names = Set(exercises.map(\.name))
        muscles = muscles.filter { names.contains($0.key) }
        for name in names where muscles[name] == nil {
            if let map = catalog.first(where: { $0.name == name })?.muscles { muscles[name] = map }
        }
    }

    /// Every muscle the plan works and how much (the strongest exercise wins).
    var load: [String: Double] {
        var out: [String: Double] = [:]
        for (_, map) in muscles { for (id, w) in map { out[id] = max(out[id] ?? 0, w) } }
        return out
    }

    /// The rows of each exercise in the order of `exercises`, and the rows
    /// that are not an exercise.
    private var blocks: (list: [[[JSONValue]]], rest: [[JSONValue]]) {
        var list: [[[JSONValue]]] = [], names: [String] = [], rest: [[JSONValue]] = []
        for row in rows {
            guard row.count > 4, let name = row[1].string else { rest.append(row); continue }
            if let i = names.firstIndex(of: name) { list[i].append(row) } else { names.append(name); list.append([row]) }
        }
        return (list, rest)
    }

    private static func superset(of block: [[JSONValue]]) -> String? {
        ExerciseOrder.letter(block.first(where: { $0.count > 12 })?[12].string)
    }

    /// Moves an exercise one place up (-1) or down (+1); a superset moves as one.
    mutating func moveExercise(_ index: Int, by step: Int) {
        let (list, rest) = blocks
        var units = ExerciseOrder.runs(list.map { Self.superset(of: $0) })
        guard let u = units.firstIndex(where: { $0.contains(index) }), units.indices.contains(u + step) else { return }
        units.swapAt(u, u + step)
        rows = units.flatMap { (unit: Range<Int>) -> [[JSONValue]] in unit.flatMap { list[$0] } } + rest
    }

    /// Moves an exercise (with its superset) to the place of another one, as a
    /// drag drops it there. Within one superset nothing moves.
    mutating func moveExercise(_ index: Int, to target: Int) {
        let (list, rest) = blocks
        var units = ExerciseOrder.runs(list.map { Self.superset(of: $0) })
        guard let u = units.firstIndex(where: { $0.contains(index) }),
              let t = units.firstIndex(where: { $0.contains(target) }), u != t else { return }
        units.move(fromOffsets: IndexSet(integer: u), toOffset: t > u ? t + 1 : t)
        rows = units.flatMap { (unit: Range<Int>) -> [[JSONValue]] in unit.flatMap { list[$0] } } + rest
    }

    /// The exercises of a superset one after another.
    mutating func groupSupersets() {
        let (list, rest) = blocks
        rows = ExerciseOrder.grouped(list.map { Self.superset(of: $0) }).flatMap { list[$0] } + rest
    }

    /// Adds an exercise's rows where it belongs among the others (ExerciseOrder).
    mutating func insert(_ new: [[JSONValue]], name: String, catalog: [GymCatalogExercise]) {
        let current = blocks
        var list = current.list
        let ranks: [Double] = list.map { (block: [[JSONValue]]) -> Double in
            let other = block[0][1].string ?? ""
            return ExerciseOrder.rank(other, catalog: catalog, muscles: muscles[other])
        }
        let at = ExerciseOrder.insertionIndex(rank: ExerciseOrder.rank(name, catalog: catalog, muscles: muscles[name]),
                                              ranks: ranks, supersets: list.map { Self.superset(of: $0) })
        list.insert(new, at: at)
        rows = list.flatMap { $0 } + current.rest
    }
}

struct GymPreviewResponse: Decodable {
    let draftId: Int?
    let plan: Plan?
    let muscles: [String: [String: Double]]?
    let message: String?
    /// The length the server settled on (the usual one capped by the day's free time).
    let minutes: Int?

    struct Plan: Decodable, Equatable {
        let planName: String?
        let rationale: String?
        let rows: [[JSONValue]]
    }
}

struct GymAdjustResponse: Decodable {
    let rows: [[JSONValue]]?
    /// What the AI changed, one or two sentences.
    let answer: String?
    let muscles: [String: [String: Double]]?
}

// MARK: - Exercise order

/// Where an exercise belongs in a session: the big multi-joint lifts first,
/// then isolation, the core last; a superset stays together and nothing goes
/// before the exercises already done.
enum ExerciseOrder {
    /// How early the exercise belongs (higher first): the catalog's fatigue,
    /// else how many muscles it works; the core 0.
    static func rank(_ name: String, catalog: [GymCatalogExercise], muscles: [String: Double]? = nil) -> Double {
        let exercise = catalog.first { $0.name == name }
        let map: [String: Double] = muscles ?? exercise?.muscles ?? [:]
        let top = map.max { $0.value < $1.value }?.key
        if top == "abs" || top == "obliques" { return 0 }
        if let fatigue = exercise?.fatigue { return fatigue }
        let worked = map.values.filter { $0 >= 0.5 }.count
        return worked == 0 ? 0.6 : min(1.2, 0.3 + 0.15 * Double(worked))
    }

    /// The position for an exercise of `rank` among the plan's (`ranks` in
    /// order): before the first lighter one, not before `earliest`, and after
    /// a superset rather than inside it.
    static func insertionIndex(rank: Double, ranks: [Double], supersets: [String?], earliest: Int = 0) -> Int {
        let start = min(max(0, earliest), ranks.count)
        var index = ranks.count
        for i in start..<ranks.count where ranks[i] < rank {
            index = i
            break
        }
        func group(_ i: Int) -> String? { i >= 0 && i < supersets.count ? letter(supersets[i]) : nil }
        while index > 0, index < ranks.count, let g = group(index - 1), group(index) == g { index += 1 }
        return index
    }

    /// Consecutive exercises of one superset as one range, every other exercise alone.
    static func runs(_ supersets: [String?]) -> [Range<Int>] {
        var out: [Range<Int>] = []
        var start = 0
        for i in supersets.indices {
            let next = i + 1
            let g = letter(supersets[i])
            let same = next < supersets.count && g != nil && letter(supersets[next]) == g
            if !same {
                out.append(start..<next)
                start = next
            }
        }
        return out
    }

    /// The order (indices) with the later exercises of a superset moved right
    /// after its first one.
    static func grouped(_ supersets: [String?]) -> [Int] {
        var out: [Int] = []
        var placed = Set<Int>()
        for i in supersets.indices where !placed.contains(i) {
            out.append(i)
            placed.insert(i)
            guard let g = letter(supersets[i]) else { continue }
            for j in supersets.indices where j > i && !placed.contains(j) && letter(supersets[j]) == g {
                out.append(j)
                placed.insert(j)
            }
        }
        return out
    }

    /// "A", or nil for no superset.
    static func letter(_ value: String?) -> String? {
        let text = (value ?? "").trimmingCharacters(in: .whitespaces).uppercased()
        return text.isEmpty ? nil : text
    }
}

extension GymDay {
    /// Whether the set on this row goes to failure (the "Do selhání" column).
    func isToFailure(row: Int) -> Bool {
        guard row < values.count, values[row].count > 11 else { return false }
        return values[row][11].isTrue
    }

    /// Adds an exercise where it belongs (ExerciseOrder), after the exercises
    /// already started.
    mutating func insertExercise(_ name: String, sets: Int, reps: String, kg: String = "", catalog: [GymCatalogExercise], sides: Bool = false) {
        let list = exercises
        let ranks: [Double] = list.map { ExerciseOrder.rank($0.name, catalog: catalog) }
        let earliest = (list.lastIndex { $0.sets.contains { $0.done } } ?? -1) + 1
        let at = ExerciseOrder.insertionIndex(rank: ExerciseOrder.rank(name, catalog: catalog), ranks: ranks,
                                              supersets: list.map { $0.superset }, earliest: earliest)
        addExercise(name, sets: sets, reps: reps, kg: kg, sides: sides)
        // An exercise already last in the plan just gets the sets.
        guard exercises.count == list.count + 1 else { return }
        moveExercise(from: list.count, to: at)
    }

    /// Edit exercises worked on a copy of the day: the sets ticked (or changed)
    /// meanwhile, on the watch or by the lock screen, go into the edited day
    /// instead of being saved over (review 2026-11-24 point 2). A set is found
    /// by its exercise, side, number and whether it is a drop set, as the
    /// order of the rows may have changed.
    func carryingProgress(from current: GymDay, since original: GymDay) -> GymDay {
        // The type too (a W letter makes a warm-up) and the set's note.
        let result = [0, 5, 6, 7, 8, 9, 11, 14]
        let before = Self.setRows(original), now = Self.setRows(current)
        var out = self
        let mine = Self.setRows(out)
        for (key, row) in now {
            guard let mineRow = mine[key] else { continue }
            let was = before[key].map { original.values[$0] } ?? []
            let cells = current.values[row]
            guard result.contains(where: { Self.cell(cells, $0) != Self.cell(was, $0) }) else { continue }
            for column in result { out.set(row: mineRow, column: column, Self.cell(cells, column)) }
        }
        return out
    }

    /// The set rows by "exercise|side|number|drop|n", n counting rows alike.
    private static func setRows(_ day: GymDay) -> [String: Int] {
        var out: [String: Int] = [:], seen: [String: Int] = [:]
        for index in day.values.indices where index >= firstSetRow {
            let row = day.values[index]
            guard !cell(row, 1).isEmpty else { continue }
            let base = [cell(row, 1), cell(row, 13), cell(row, 2), cell(row, 0).uppercased() == "DROP" ? "D" : ""].joined(separator: "|")
            let n = seen[base, default: 0]
            seen[base] = n + 1
            out[base + "|" + String(n)] = index
        }
        return out
    }

    private static func cell(_ row: [JSONValue], _ column: Int) -> String { column < row.count ? row[column].string ?? "" : "" }
}

extension JSONValue {
    /// A sheet checkbox: TRUE, 1 or ANO.
    var isTrue: Bool {
        if case .bool(let b) = self { return b }
        return ["TRUE", "1", "ANO"].contains((string ?? "").uppercased())
    }
}

// MARK: - Workout library (GET /app/api/workouts/search, POST /schedule)

struct GeneratedWorkout: Decodable {
    let status: String?
    let message: String?
    let workout: LibraryWorkout?
    let variantCount: Int?
    /// The asked kind the coach still eased, and why (POST /app/api/workouts/generate).
    var eased: Eased? = nil
    /// The coach still writes its own workout (background: true); ask again for it.
    var aiPending: Bool? = nil

    struct Eased: Decodable {
        let kind: String
        let focus: String?
        let why: String?
    }
}

/// Knihovna → Tri: a brick, two legs one right after the other (src/brick-workouts.js).
struct LibraryBrick: Decodable, Identifiable {
    let id: String
    let name: String
    let note: String
    let minutes: Int
    let legs: [Leg]

    struct Leg: Decodable {
        let sport: String
        let workoutId: String
        let minutes: Int
        var meters: Double? = nil
        let steps: [PlannedWorkout.Block]
    }
}

struct BricksResponse: Decodable {
    let bricks: [LibraryBrick]
}

struct WorkoutSearchResponse: Decodable {
    let workouts: [LibraryWorkout]
    let total: Int?
    /// The sport's whole catalogue (src/workout-library.js), for "214 workouts".
    var catalogSize: Int? = nil
    /// The coach's type and length for the day the list is ranked by.
    let coachPick: CoachLength?
    /// Few workouts of the chosen type: the AI writes its own (/compose).
    var compose: Bool? = nil

    struct CoachLength: Decodable {
        let system: String?
        let durationMinutes: Double?
    }
}

/// The coach's version of a library workout (POST /app/api/workouts/edit):
/// its message, and the new workout unless the athlete only asked something.
struct EditedWorkout: Decodable {
    let status: String
    var message: String? = nil
    var workout: LibraryWorkout? = nil
}

/// The AI's own workout for the library's filters (POST /app/api/workouts/compose).
struct ComposedWorkout: Decodable {
    let status: String
    let workout: LibraryWorkout?
    /// Whether "Jiný návrh" may ask for another.
    var more: Bool? = nil
}

struct LibraryWorkout: Decodable, Equatable, Identifiable, Hashable {
    let id: String
    let name: String
    let primary_system: String?
    let duration_minutes: Double?
    let target_load: Double?
    let intensity_factor: Double?
    let difficulty: Double?
    let description: String?
    let source_name: String?
    let environment: String?
    let steps: [PlannedWorkout.Block]?
    /// A swim's length in metres (src/workout-model.js).
    var distance_meters: Double? = nil
    /// Why it suits today (src/workout-library.js rankWorkoutCandidates).
    var reasons: [String]? = nil
    var suitability: Double? = nil
    /// How to ride or run it, fuelling and terrain (src/workout-explanation.js).
    var guide: Guide? = nil
    /// The AI's pick for today with its reason (src/ai-workout-pick.js).
    var ai: AIPick? = nil

    struct AIPick: Decodable, Equatable, Hashable {
        let reason: String
        /// A hard type chosen on a morning the coach would keep easier.
        var warning: String? = nil
    }

    struct Guide: Decodable, Equatable {
        let title: String?
        let how: [String]?
        let fueling: [String]?
        let environment: [String]?
    }

    /// "Lehký", "Střední" or "Těžký" from the difficulty (1–10).
    var difficultyLabel: String? {
        guard let d = difficulty else { return nil }
        return L10n.tr(d < 4 ? "lehký" : d < 6.5 ? "střední" : "těžký")
    }

    static func == (a: Self, b: Self) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }

    static let systems: [(String, String)] = [
        ("recovery", "Regenerace"), ("endurance", "Vytrvalost"), ("tempo", "Tempo"), ("sweet_spot", "Sweet spot"),
        ("threshold", "Práh"), ("vo2max", "VO2max"), ("anaerobic", "Anaerobní"), ("sprint", "Sprint")
    ]

    static func systemLabel(_ id: String?) -> String {
        systems.first { $0.0 == id }.map { L10n.tr($0.1) } ?? (id ?? "")
    }
}

// MARK: - Onboarding (GET/POST /app/api/onboarding, src/onboarding.js)

struct OnboardingStatus: Decodable {
    let completed: Bool?
    let savedProfile: JSONObject?
    let weightKg: Double?
    let training: Training?

    struct Training: Decodable {
        let experience: String?
        let equipment: String?
    }
}
