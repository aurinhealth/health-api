import XCTest
@testable import Aurin

/// The tempo cue of an endurance athlete's leg exercises, read from the set
/// note the plan wrote (Czech or English) and shown in the app's language.
@MainActor
final class GymCueTests: XCTestCase {
    override func tearDown() {
        L10n.setLanguage("cs")
        super.tearDown()
    }

    func testTheExplosiveCueIsReadFromTheNote() {
        L10n.setLanguage("en")
        XCTAssertEqual(GymCue.tempo("Dřep s osou v kleci; kg = celá osa; tempo: dolů 2–3 s, nahoru výbušně"), "Lower in 2–3 s, explode up")
        XCTAssertEqual(GymCue.tempo("Barbell squat in the rack; tempo: lower in 2–3 s, explode up; hold the weight"), "Lower in 2–3 s, explode up")
        L10n.setLanguage("cs")
        XCTAssertEqual(GymCue.tempo("Squat; tempo: lower in 2–3 s, explode up"), "Dolů 2–3 s, nahoru výbušně")
    }

    func testABeginnerGetsTheSteadyCue() {
        L10n.setLanguage("en")
        XCTAssertEqual(GymCue.tempo("Dřep; tempo: dolů 2 s, nahoru 1 s"), "Lower in 2 s, up in 1 s")
        XCTAssertEqual(GymCue.tempo("Squat; tempo: lower in 2 s, up in 1 s"), "Lower in 2 s, up in 1 s")
    }

    func testOtherNotesGiveNoCue() {
        XCTAssertNil(GymCue.tempo(nil))
        XCTAssertNil(GymCue.tempo("Bench; tempo: lowering phase 2–3 s, lifting phase with intent, no swinging"))
        XCTAssertNil(GymCue.tempo("tempo: spouštěcí fáze 2 s, zvedací 1 s, bez odrazu"))
    }
}
