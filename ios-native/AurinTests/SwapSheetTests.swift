import XCTest
@testable import Aurin

/// "Nahradit cvik": names as the catalogue has them and one short line under each.
final class SwapSheetTests: XCTestCase {
    func testNamesAreShownAsTheCatalogueWritesThem() {
        for name in ["Single-Arm Cable Rear Delt Row", "Dumbbell Romanian Deadlift", "V-Bar Triceps Pushdown", "Leg Press", "My own lift"] {
            XCTAssertEqual(ExerciseCatalog.shownName(name), name)
        }
    }

    // MARK: Replace exercise (concept 07, 16 Nov)

    private func ex(_ name: String, _ muscle: String, _ stations: [String], fatigue: Double = 1, fits: Bool = true) -> GymCatalogExercise {
        GymCatalogExercise(name: name, muscle: nil, sets: nil, reps: nil, note: nil, station: nil, stations: stations,
                           muscles: [muscle: 1], fits: fits, fatigue: fatigue)
    }

    private var catalog: [GymCatalogExercise] {
        [ex("Back squat", "quads", ["squat_rack", "weight_plates"], fatigue: 1.4),
         ex("Front squat", "quads", ["squat_rack"], fatigue: 1.3),
         ex("Hack Squat", "quads", ["hack_squat"]),
         ex("Goblet Squat", "quads", ["dumbbells"]),
         ex("Leg Extension", "quads", ["leg_extension"], fatigue: 0.5),
         ex("Belt squat", "quads", ["belt_squat"], fits: false),
         ex("Romanian deadlift", "hamstrings", ["barbells"], fatigue: 1.2),
         ex("Good morning", "hamstrings", ["barbells"], fatigue: 1.1),
         ex("Nordic curl", "hamstrings", ["floor_mats"], fatigue: 0.8),
         ex("Bench press", "chest", ["bench_press"])]
    }

    private func list(fromPlan: String? = nil) -> ReplaceList {
        ReplaceList(exercise: "Back squat", catalog: catalog, recommended: ["Front squat", "Bench press", "Belt squat"],
                    doneBefore: ["Leg Extension", "Romanian deadlift"], used: ["Romanian deadlift"], fromPlan: fromPlan)
    }

    func testEquipmentComesFromTheStations() {
        XCTAssertEqual(ExerciseEquipment.of(catalog[0]), .barbell)
        XCTAssertEqual(ExerciseEquipment.of(catalog[3]), .dumbbells)
        XCTAssertEqual(ExerciseEquipment.of(catalog[2]), .machine)
        XCTAssertEqual(ExerciseEquipment.of(catalog[8]), .bodyweight)
        XCTAssertEqual(ExerciseEquipment.of(nil), .bodyweight)
    }

    func testSameMusclesCoachFirstThenDoneBeforeThenTheRest() {
        let sections = list().sections(query: "", muscle: nil, equipment: nil)
        XCTAssertEqual(sections.map(\.names), [["Front squat"], ["Leg Extension"], ["Goblet Squat", "Hack Squat"]])
        XCTAssertEqual(sections.first?.title, L10n.tr("Kouč doporučuje"))
    }

    func testEquipmentFilterKeepsTheOrderWithinIt() {
        let sections = list().sections(query: "", muscle: nil, equipment: .machine)
        XCTAssertEqual(sections.flatMap(\.names), ["Leg Extension", "Hack Squat"])
    }

    func testAnotherMuscleShowsItsBestExercises() {
        let sections = list().sections(query: "", muscle: "hamstrings", equipment: nil)
        XCTAssertEqual(sections.first?.title, L10n.f("Nejlepší na %@", BodyFigure.label("hamstrings").lowercased(with: Fmt.locale)))
        XCTAssertEqual(sections.first?.names, ["Good morning", "Nordic curl"])
    }

    func testSearchPutsTheSameMusclesFirst() {
        let sections = list().sections(query: "s", muscle: nil, equipment: nil)
        XCTAssertEqual(sections.last?.title, L10n.tr("Jiné svaly"))
        XCTAssertTrue(sections.first?.names.contains("Front squat") == true)
        XCTAssertTrue(sections.last?.names.contains("Bench press") == true)
    }

    func testTheOldNameFindsTheRenamedExercise() throws {
        let press = try JSONDecoder().decode(GymCatalogExercise.self, from: Data(#"{"name":"Leg Press","stations":["leg_press"],"muscles":{"quads":1},"search":"legpress pivot leg press"}"#.utf8))
        let sections = ReplaceList(exercise: "Back squat", catalog: catalog + [press], recommended: [], doneBefore: [], used: [], fromPlan: nil)
            .sections(query: "pivot leg", muscle: nil, equipment: nil)
        XCTAssertEqual(sections.flatMap(\.names), ["Leg Press"])
    }

    func testOpenedAgainThePlansExerciseIsFirst() {
        let sections = ReplaceList(exercise: "Front squat", catalog: catalog, recommended: [], doneBefore: [], used: [], fromPlan: "Back squat")
            .sections(query: "", muscle: nil, equipment: nil)
        XCTAssertEqual(sections.first, ReplaceList.Section(title: L10n.tr("Z tvého plánu"), names: ["Back squat"]))
    }
}
