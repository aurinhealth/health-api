import XCTest
@testable import Aurin

/// Today's changes (src/gym-morning.js): the answer as the server sends it and
/// each kind of change as a line of the card.
final class GymMorningTests: XCTestCase {
    private func morning(_ json: String) throws -> GymMorning {
        try JSONDecoder().decode(GymMorning.self, from: Data(json.utf8))
    }

    func testDecodesTheSuggestion() throws {
        let offered = try morning("""
        {"date":"2026-12-22","state":"offered","reason":"The weights follow your latest sets.","changes":[
          {"kind":"weight","exercise":"Seated Cable Row","from":50,"to":52.5},
          {"kind":"weight","exercise":"Pull-Up","from":null,"to":5},
          {"kind":"reps","exercise":"Seated Cable Row","fromReps":"8","toReps":"6-8"},
          {"kind":"swap","exercise":"Hack Squat","instead":"Leg Press","sets":3,"reps":"10","kg":60},
          {"kind":"added","exercise":"Plank","sets":2,"reps":"","kg":null},
          {"kind":"order"},{"kind":"details"}]}
        """)
        XCTAssertEqual(offered.changes?.count, 7)
        XCTAssertEqual(offered.changes?[3].instead, "Leg Press")
        XCTAssertEqual(try morning(#"{"date":"2026-12-22","state":"applied","count":3}"#).count, 3)
        XCTAssertEqual(try morning(#"{"date":"2026-12-22","state":"none"}"#).state, "none")
    }

    func testAWeightSaysWhatItWasAndIsGreenOnlyWhenRaised() {
        let unit = LiftWeight.unit()
        let up = GymMorningLine(.init(kind: "weight", exercise: "Seated Cable Row", from: 50, to: 52.5))
        XCTAssertEqual(up.title, ExerciseCatalog.shownName("Seated Cable Row"))
        XCTAssertEqual(up.value, GymCoach.shown(50) + " → " + GymCoach.shown(52.5) + "\u{00A0}" + unit)
        XCTAssertEqual(up.tone, .raised)
        XCTAssertEqual(GymMorningLine(.init(kind: "weight", exercise: "Seated Cable Row", from: 30, to: 27.5)).tone, .quiet)
        // From the body weight: never "0 kg".
        let added = GymMorningLine(.init(kind: "weight", exercise: "Pull-Up", from: nil, to: 5))
        XCTAssertEqual(added.value, L10n.tr("vlastní váha") + " → " + GymCoach.shown(5) + "\u{00A0}" + unit)
        XCTAssertEqual(added.tone, .raised)
    }

    func testASwapNamesTheExerciseItReplaces() {
        let swap = GymMorningLine(.init(kind: "swap", exercise: "Hack Squat", instead: "Leg Press", sets: 3, reps: "10", kg: 60))
        XCTAssertEqual(swap.title, ExerciseCatalog.shownName("Hack Squat"))
        XCTAssertEqual(swap.note, L10n.f("místo %@", ExerciseCatalog.shownName("Leg Press")))
        XCTAssertEqual(swap.value, "3×10, " + GymCoach.shown(60) + "\u{00A0}" + LiftWeight.unit())
        XCTAssertEqual(GymMorningLine(.init(kind: "added", exercise: "Plank", sets: 2, reps: "")).value, "2")
    }

    func testFewerSetsAndARemovedExercise() {
        XCTAssertEqual(GymMorningLine(.init(kind: "sets", exercise: "Cable Curl", from: 3, to: 2)).value, "3 → " + L10n.plural("%lld sérií", 2))
        XCTAssertEqual(GymMorningLine(.init(kind: "removed", exercise: "Cable Curl")).note, L10n.tr("odebráno"))
        XCTAssertNil(GymMorningLine(.init(kind: "order")).value)
    }
}
