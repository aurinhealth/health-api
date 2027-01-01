import XCTest
import UIKit
@testable import Aurin

/// Settings → Ikona aplikace: every icon in the picker has its preview, with one icon
/// per sport and per season.
final class AppIconTests: XCTestCase {
    private var icons: [AppIconChoice] { [AppIconChoice.aurin] + AppIconChoice.sections.flatMap { $0.icons } }

    func testEveryIconHasAPreview() {
        for icon in icons {
            XCTAssertNotNil(UIImage(named: icon.preview, in: Bundle(for: AppModel.self), compatibleWith: nil), icon.id)
        }
    }

    func testIdsAreUnique() {
        XCTAssertEqual(Set(icons.map(\.id)).count, icons.count)
    }

    /// One icon per sport in the app's order and one per season.
    func testSections() {
        XCTAssertEqual(AppIconChoice.sections.map(\.title), ["Sporty", "Roční období", "Speciální pro Aurin Pro"])
        XCTAssertEqual(AppIconChoice.sections[0].icons.map(\.name), ["Kolo", "Běh", "Plavání", "Posilovna"])
        XCTAssertEqual(AppIconChoice.sections[1].icons.map(\.rule), [.season(0), .season(1), .season(2), .season(3)])
    }

    /// A phone set to an icon that 1.2 removed shows the main one as picked; the kept sport badge stays.
    func testRemovedIconsFallBackToTheMainOne() {
        for gone in ["AppIcon-auto", "AppIcon-badge-ride-gold", "AppIcon-track-run", "AppIcon-badge-multisport", "AppIcon-badge-winter", "AppIcon-badge-streak", "AppIcon-pro-sky", "AppIcon-pro-eclipse", "AppIcon-pro-porcelain"] {
            XCTAssertNil(AppIconChoice.current(gone), gone)
        }
        XCTAssertNil(AppIconChoice.current(nil))
        XCTAssertEqual(AppIconChoice.current("AppIcon-badge-ride"), "AppIcon-badge-ride")
        XCTAssertEqual(AppIconChoice.current("AppIcon-glass"), "AppIcon-glass")
    }

    /// An older server without the swim total still decodes, and totals the app no longer uses are ignored.
    func testMilestonesWithoutNewTotals() throws {
        let old = try JSONDecoder().decode(Milestones.self, from: Data(#"{"runKm":12,"rideKm":340,"gymSessions":8,"streakDays":3}"#.utf8))
        XCTAssertEqual(old, Milestones(runKm: 12, rideKm: 340, gymSessions: 8))
        let now = try JSONDecoder().decode(Milestones.self, from: Data(#"{"runKm":12,"rideKm":340,"swimKm":30,"multisportDays":11,"gymSessions":8,"streakDays":3}"#.utf8))
        let unlock = AppIconUnlock(milestones: now, hasPro: false, earned: [])
        let swim = icons.first { $0.id == "badge-swim" }!, gym = icons.first { $0.id == "badge-gym" }!
        XCTAssertTrue(unlock.isOpen(swim))
        XCTAssertFalse(unlock.isOpen(gym))
        XCTAssertEqual(unlock.progress(gym)?.done, 8)
    }

    /// An icon earned before 1.2 stays open.
    func testEarned() {
        let unlock = AppIconUnlock(milestones: Milestones(), hasPro: false, earned: ["badge-run"])
        XCTAssertEqual(AppIconChoice.sections[0].icons.filter(unlock.isOpen).map(\.id), ["badge-run"])
    }

    /// The picker offers the season's own icon; one chosen in an earlier season stays while it is set.
    func testOnlyTheSeasonsIconIsOffered() {
        let seasons = AppIconChoice.sections[1].icons
        XCTAssertEqual(seasons.filter { $0.isOffered(season: 3, current: nil) }.map(\.id), ["season-winter"])
        XCTAssertEqual(seasons.filter { $0.isOffered(season: 3, current: "AppIcon-season-autumn") }.map(\.id), ["season-autumn", "season-winter"])
        XCTAssertTrue(AppIconUnlock(milestones: Milestones(), hasPro: false, earned: []).isOpen(seasons[2]))
        XCTAssertEqual(icons.filter { $0.isOffered(season: 0, current: nil) }.count, icons.count - 3)
    }

    func testProIcons() {
        let pro = icons.filter { $0.rule == .pro }
        XCTAssertEqual(pro.map(\.name), ["Polární záře", "Půlnoc"])
    }
}
