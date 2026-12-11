import XCTest
@testable import Aurin

/// Svaly → Hard sets (C1): the server's answer decodes, rows follow the
/// Muscles list and open the muscle or its group.
final class HardSetsTests: XCTestCase {
    private let json = """
    {"state": "ready", "weeks": 9, "text": "Shoulders and arms are below your usual.",
     "advice": "Two shoulder sets and two arm sets bring both back to your usual.",
     "groups": [
       {"id": "quads", "label": "Quads", "week": 9, "low": 8, "high": 11, "level": "usual"},
       {"id": "shoulders", "label": "Shoulders", "week": 5, "low": 7, "high": 9, "level": "below"},
       {"id": "core", "label": "Core", "week": 0, "low": 0, "high": 0, "level": "none"}
     ]}
    """

    private func hard() throws -> TrainingSnapshot.HardSets {
        try JSONDecoder().decode(TrainingSnapshot.HardSets.self, from: Data(json.utf8))
    }

    func testDecodes() throws {
        let h = try hard()
        XCTAssertEqual(h.state, "ready")
        XCTAssertEqual(h.groups.count, 3)
        XCTAssertEqual(h.groups[1].low, 7)
        XCTAssertEqual(h.groups[1].level, "below")
    }

    func testRowsFollowTheMusclesListOrder() throws {
        let content = HardSetsContent(hard: try hard(), order: ["core", "shoulders", "quads"])
        XCTAssertEqual(content.groups.map(\.id), ["core", "shoulders", "quads"])
        XCTAssertEqual(HardSetsContent(hard: try hard()).groups.map(\.id), ["quads", "shoulders", "core"])
    }

    func testARowOpensTheMuscleOrItsGroup() {
        XCTAssertEqual(HardSetsContent.route("quads"), .muscle("quads"))
        XCTAssertEqual(HardSetsContent.route("shoulders"), .muscleGroup("shoulders"))
    }
}
