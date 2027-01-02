import SwiftUI
import XCTest
@testable import Aurin

/// Today's card on a missed workout: its buttons in French, where "Sauter la séance" is the longest.
@MainActor
final class MissedWorkoutBlockTests: XCTestCase {
    override func tearDown() async throws { L10n.setLanguage("en") }

    func testPictures() throws {
        let json = """
        {"key":"gym:2026-11-20","gymDate":"2026-11-20","title":"Jambes","sport":"strength","date":"2026-11-20","suggest":"2026-11-21","replaces":[],"days":["2026-11-21","2026-11-22"],"text":"","advice":"","detail":"Vendredi","move":"Déplacer à aujourd’hui"}
        """
        let missed = try JSONDecoder().decode(TodaySnapshot.MissedWorkout.self, from: Data(json.utf8))
        L10n.setLanguage("fr")
        for (name, size) in [("missed-workout-fr", DynamicTypeSize.large), ("missed-workout-fr-xxxl", .xxxLarge), ("missed-workout-fr-largest", .screenCap)] {
            try OpenedPictures.render(name, typeSize: size) {
                MissedWorkoutBlock(missed: missed).padding(18).cardSurface(cornerRadius: 22).padding(20).environment(AppModel(demo: true))
            }
        }
    }
}
