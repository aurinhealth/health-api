import SwiftUI
import XCTest
@testable import Aurin

/// The celebration of the water goal (Design/DrinkGoal): when it plays, how it ends and what Undo does.
@MainActor
final class DrinkGoalTests: XCTestCase {
    private let api = APIClient(baseURL: URL(string: "https://stub.test")!, protocols: [ScriptedServer.self])
    private let defaults = UserDefaults.standard
    private let keys = [DrinkGoalRule.storageKey, DrinkFigureKind.storageKey, DrinkFigureKind.animateKey]
    private var kept: [String: Any] = [:]
    private var show: DrinkGoalShow { .shared }

    override func setUp() async throws {
        kept = keys.reduce(into: [:]) { $0[$1] = defaults.object(forKey: $1) }
        keys.forEach { defaults.removeObject(forKey: $0) }
    }

    override func tearDown() async throws {
        show.skip()
        for key in keys { defaults.set(kept[key], forKey: key) }
    }

    /// Today with 2,300 of 2,500 ml drunk.
    private func almostThere() throws -> AppModel {
        let model = AppModel(api: api, demo: false)
        let data = Data("""
        {"status":"ok","date":"\(AppModel.localDate(Date()))","kcal":1800,"target":null,"trainingBonus":null,"sentence":null,
         "macros":{"carbs":{"eaten":0,"target":null},"protein":{"eaten":0,"target":null},"fat":{"eaten":0,"target":null}},"meals":[],
         "water":{"ml":2300,"target":2500,"entries":5}}
        """.utf8)
        model.foodScreen.show(try JSONDecoder().decode(FoodSnapshot.self, from: data), data: data)
        return model
    }

    private func wait(_ what: String, until done: () -> Bool) async throws {
        for _ in 0..<60 where !done() { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertTrue(done(), what)
    }

    func testOnlyTheDrinkThatReachesTheGoalCounts() {
        XCTAssertTrue(DrinkGoalRule.reaches(before: 2300, after: 2500, target: 2500))
        XCTAssertFalse(DrinkGoalRule.reaches(before: 2000, after: 2499, target: 2500))
        XCTAssertFalse(DrinkGoalRule.reaches(before: 2500, after: 2750, target: 2500), "already there")
        XCTAssertFalse(DrinkGoalRule.reaches(before: 0, after: 250, target: 0), "no goal")
    }

    func testOnceForEachDay() {
        XCTAssertTrue(DrinkGoalRule.first("2026-12-22"))
        XCTAssertFalse(DrinkGoalRule.first("2026-12-22"))
        XCTAssertTrue(DrinkGoalRule.first("2026-12-23"))
        XCTAssertFalse(DrinkGoalRule.first("2026-12-22"), "still remembered the next day")
    }

    func testEveryFigureHasItsScene() {
        XCTAssertEqual(Set(DrinkFigureKind.allCases.map(\.rawValue)), Set(GoalScene.allCases.map(\.rawValue)))
    }

    func testPlaysOnceAndUndoTakesTheDrinkBack() async throws {
        let model = try almostThere()
        let id = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        try await wait("the celebration starts") { show.party != nil }
        XCTAssertEqual(show.party?.ml, 2550)
        XCTAssertEqual(show.party?.drink, id)
        XCTAssertEqual(show.party?.scene, .whale)
        show.takeBack()
        XCTAssertNil(show.party, "Undo ends it at once")
        XCTAssertEqual(show.takenBack, id)
        try await wait("the drink is gone") { model.food?.water.ml == 2300 }
        // Logged again the same day: no second celebration.
        let again = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        try await Task.sleep(for: .milliseconds(700))
        XCTAssertNil(show.party)
        _ = await model.deleteDrink(id: again)
    }

    func testATapSkipsAndKeepsTheDrink() async throws {
        let model = try almostThere()
        let id = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        try await wait("the celebration starts") { show.party != nil }
        show.skip()
        XCTAssertNil(show.party)
        XCTAssertNil(show.takenBack)
        XCTAssertEqual(model.food?.water.ml, 2550)
        _ = await model.deleteDrink(id: id)
    }

    func testEndsByItself() async throws {
        defaults.set("bottle", forKey: DrinkFigureKind.storageKey)
        let model = try almostThere()
        let id = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        try await wait("the celebration starts") { show.party != nil }
        try await Task.sleep(for: .seconds(GoalScene.bottle.length + 0.5))
        XCTAssertNil(show.party)
        _ = await model.deleteDrink(id: id)
    }

    /// The figure's motion switched off, like Reduce Motion: only the words, briefly.
    func testWithoutMotionOnlyTheWords() async throws {
        defaults.set(false, forKey: DrinkFigureKind.animateKey)
        let model = try almostThere()
        let id = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        try await wait("the words show") { show.party != nil }
        XCTAssertEqual(show.party?.quiet, true)
        XCTAssertFalse(show.figureAway, "the figure stays on its card")
        XCTAssertEqual(try XCTUnwrap(show.party).length, 1.22, accuracy: 0.001)
        _ = await model.deleteDrink(id: id)
    }

    /// The scene is as tall as the screen; Undo stays on it and big enough to tap.
    func testFitsEveryScreen() {
        for size in [CGSize(width: 393, height: 852), CGSize(width: 375, height: 667), CGSize(width: 440, height: 956), CGSize(width: 820, height: 1180)] {
            let fit = GoalFit(size: size)
            XCTAssertGreaterThanOrEqual(fit.undo.height, 44)
            XCTAssertTrue(CGRect(origin: .zero, size: size).contains(fit.undo), "\(size)")
            XCTAssertLessThanOrEqual(fit.shift - fit.bleed * fit.scale, 0.01, "no empty strip at the side of \(size)")
        }
    }

    /// A card that goes away does not take the place of the one that came instead of it.
    func testPlacesOnThePage() {
        let places = DrinkGoalPlaces(), old = UUID(), new = UUID(), screen = CGRect(x: 0, y: 0, width: 393, height: 852)
        let frame = CGRect(x: 30, y: 600, width: 96, height: 96)
        places.put(CGRect(x: 30, y: 400, width: 96, height: 96), card: nil, on: .food, owner: old)
        places.put(frame, card: nil, on: .food, owner: new)
        places.remove(card: nil, on: .food, owner: old)
        XCTAssertEqual(places.visible(tab: .food, screen: screen).figure, frame)
        XCTAssertNil(places.visible(tab: .today, screen: screen).figure, "each page has its own")
        places.put(frame.offsetBy(dx: 0, dy: 400), card: nil, on: .food, owner: new)
        XCTAssertNil(places.visible(tab: .food, screen: screen).figure, "scrolled off the screen")
    }

    /// Taken back on its card in the moment before the scene starts.
    func testUndoBeforeTheStart() async throws {
        let model = try almostThere()
        let id = try XCTUnwrap(model.addDrinkForUndo(ml: 250, kind: "water"))
        _ = await model.deleteDrink(id: id)
        try await Task.sleep(for: .milliseconds(400))
        XCTAssertNil(show.party)
        XCTAssertFalse(DrinkGoalRule.celebrated(AppModel.localDate(Date())), "the goal is still ahead")
    }

    func testFlowerHeadsAreInTheApp() {
        XCTAssertEqual(GoalBlooms.load()?.images.count, 72)
    }
}
