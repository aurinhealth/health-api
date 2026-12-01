import XCTest
@testable import Aurin

/// "Nahradit cvik": names as sentences and one short line under each.
final class SwapSheetTests: XCTestCase {
    func testTitleCaseNamesReadAsSentences() {
        XCTAssertEqual(ExerciseCatalog.shownName("Cable Single Arm Rear Delt Row"), "Cable single arm rear delt row")
        XCTAssertEqual(ExerciseCatalog.shownName("Cable Bar Face Pull"), "Cable bar face pull")
        XCTAssertEqual(ExerciseCatalog.shownName("Single-Arm Cable Fly"), "Single-arm cable fly")
        XCTAssertEqual(ExerciseCatalog.shownName("Machine Cable V Bar Push Downs"), "Machine cable V bar push downs")
        XCTAssertEqual(ExerciseCatalog.shownName("Single-Leg Press"), "Single-leg press")
    }

    func testSentenceNamesStayAsTheyAre() {
        XCTAssertEqual(ExerciseCatalog.shownName("Face pull"), "Face pull")
        XCTAssertEqual(ExerciseCatalog.shownName("DB Romanian deadlift"), "DB Romanian deadlift")
        XCTAssertEqual(ExerciseCatalog.shownName("Prone leg curl Prime"), "Prone leg curl Prime")
        XCTAssertEqual(ExerciseCatalog.shownName("EZ bar curl"), "EZ bar curl")
    }

    // MARK: Replace exercise (concept 07, 16 Nov)

    private func ex(_ name: String, _ muscle: String, _ stations: [String], fatigue: Double = 1, fits: Bool = true) -> GymCatalogExercise {
        GymCatalogExercise(name: name, muscle: nil, sets: nil, reps: nil, note: nil, station: nil, stations: stations,
                           muscles: [muscle: 1], fits: fits, fatigue: fatigue)
    }

    private var catalog: [GymCatalogExercise] {
        [ex("Back squat", "quads", ["squat_rack", "weight_plates"], fatigue: 1.4),
         ex("Front squat", "quads", ["squat_rack"], fatigue: 1.3),
         ex("Hack squat", "quads", ["hack_squat"]),
         ex("Goblet squat", "quads", ["dumbbells"]),
         ex("Leg extension Prime", "quads", ["leg_extension"], fatigue: 0.5),
         ex("Belt squat", "quads", ["belt_squat"], fits: false),
         ex("Romanian deadlift", "hamstrings", ["barbells"], fatigue: 1.2),
         ex("Good morning", "hamstrings", ["barbells"], fatigue: 1.1),
         ex("Nordic curl", "hamstrings", ["floor_mats"], fatigue: 0.8),
         ex("Bench press", "chest", ["bench_press"])]
    }

    private func list(fromPlan: String? = nil) -> ReplaceList {
        ReplaceList(exercise: "Back squat", catalog: catalog, recommended: ["Front squat", "Bench press", "Belt squat"],
                    doneBefore: ["Leg extension Prime", "Romanian deadlift"], used: ["Romanian deadlift"], fromPlan: fromPlan)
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
        XCTAssertEqual(sections.map(\.names), [["Front squat"], ["Leg extension Prime"], ["Goblet squat", "Hack squat"]])
        XCTAssertEqual(sections.first?.title, L10n.tr("Kouč doporučuje"))
    }

    func testEquipmentFilterKeepsTheOrderWithinIt() {
        let sections = list().sections(query: "", muscle: nil, equipment: .machine)
        XCTAssertEqual(sections.flatMap(\.names), ["Leg extension Prime", "Hack squat"])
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

    func testOpenedAgainThePlansExerciseIsFirst() {
        let sections = ReplaceList(exercise: "Front squat", catalog: catalog, recommended: [], doneBefore: [], used: [], fromPlan: "Back squat")
            .sections(query: "", muscle: nil, equipment: nil)
        XCTAssertEqual(sections.first, ReplaceList.Section(title: L10n.tr("Z tvého plánu"), names: ["Back squat"]))
    }
}
