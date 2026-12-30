import SwiftUI
import UIKit
import XCTest
@testable import Aurin

/// The redesign's foundation (Z1): the decided colour values, the text
/// contrast on every surface and tint, the glossary and the demo person.
@MainActor
final class DesignTokenTests: XCTestCase {
    private func rgb(_ color: Color, dark: Bool) -> (Double, Double, Double) {
        let ui = UIColor(color).resolvedColor(with: UITraitCollection(userInterfaceStyle: dark ? .dark : .light))
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        ui.getRed(&r, green: &g, blue: &b, alpha: &a)
        return (Double(r), Double(g), Double(b))
    }

    private func hex(_ color: Color, dark: Bool) -> UInt32 {
        let (r, g, b) = rgb(color, dark: dark)
        return UInt32((r * 255).rounded()) << 16 | UInt32((g * 255).rounded()) << 8 | UInt32((b * 255).rounded())
    }

    private func luminance(_ color: Color, dark: Bool) -> Double {
        let (r, g, b) = rgb(color, dark: dark)
        func lin(_ c: Double) -> Double { c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }

    private func contrast(_ a: Color, _ b: Color, dark: Bool) -> Double {
        let x = luminance(a, dark: dark), y = luminance(b, dark: dark)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// Secondary and tertiary text reach 4.5:1 on the paper, the cards and
    /// the strongest point of each section tint, in light and dark mode.
    func testSmallTextContrast() {
        let surfaces: [(String, Color)] = [
            ("background", Palette.background), ("settings", Palette.settingsBackground), ("sheet", Palette.sheet), ("card", Palette.card),
            ("cardLift", Palette.cardLift), ("today", Palette.Glow.today), ("training", Palette.Glow.training),
            ("food", Palette.Glow.food), ("health", Palette.Glow.health)
        ]
        for dark in [false, true] {
            for (textName, text) in [("muted", Palette.muted), ("faint", Palette.faint)] {
                for (name, surface) in surfaces {
                    XCTAssertGreaterThanOrEqual(contrast(text, surface, dark: dark), 4.5, "\(textName) on \(name), dark \(dark)")
                }
            }
        }
    }

    /// The state colours (over a target, slightly off, within) as text on
    /// the screen, the sheet and the cards, in light and dark mode.
    func testStateTextContrast() {
        let surfaces: [(String, Color)] = [
            ("background", Palette.background), ("settings", Palette.settingsBackground), ("sheet", Palette.sheet),
            ("card", Palette.card), ("cardLift", Palette.cardLift)
        ]
        for dark in [false, true] {
            for (textName, text) in [("good", Palette.Status.good), ("warn", Palette.Status.warn), ("bad", Palette.Status.bad)] {
                for (name, surface) in surfaces {
                    XCTAssertGreaterThanOrEqual(contrast(text, surface, dark: dark), 4.5, "\(textName) on \(name), dark \(dark)")
                }
            }
        }
    }

    /// The nine readability changes Petr approved on 30 Dec 2026 (look-readability).
    func testReadability() {
        for (name, surface) in [("background", Palette.background), ("sheet", Palette.sheet), ("card", Palette.card), ("cardLift", Palette.cardLift)] {
            XCTAssertGreaterThanOrEqual(contrast(Palette.carbs, surface, dark: false), 4, "carbs on \(name)")
            XCTAssertGreaterThanOrEqual(contrast(Palette.Data.load, surface, dark: false), 3, "load on \(name)")
        }
        for dark in [false, true] {
            XCTAssertGreaterThanOrEqual(contrast(Palette.onAccent, Palette.carbs, dark: dark), 4.5, "the letter on the carbs dot, dark \(dark)")
            XCTAssertGreaterThanOrEqual(contrast(Palette.red, Palette.redSoft, dark: dark), 4.5, "a failed sign-in, dark \(dark)")
            XCTAssertGreaterThanOrEqual(contrast(WeekLook.onWater, WeekLook.water, dark: dark), 4.5, "the tick in a full drop, dark \(dark)")
            for field in [TrainingLook.restField, TrainingLook.nowField] {
                XCTAssertGreaterThanOrEqual(contrast(TrainingLook.hint, field, dark: dark), 4.5, "a field's hint, dark \(dark)")
            }
        }
    }

    /// A chip's text on its own soft fill (Edited, Kept, Sleep, Period).
    func testChipContrast() {
        let chips: [(String, Color, Color)] = [
            ("amber", Palette.amber, Palette.amberSoft), ("green", Palette.green, Palette.greenSoft),
            ("indigo", Palette.indigo, Palette.lilac), ("pink", Palette.pink, Palette.pinkSoft)
        ]
        for dark in [false, true] {
            for (name, text, fill) in chips {
                XCTAssertGreaterThanOrEqual(contrast(text, fill, dark: dark), 4.5, "\(name) chip, dark \(dark)")
            }
        }
    }

    /// Palette A (Petr 2026-11-26): charcoal dark mode, its sheet a touch lighter.
    func testDarkSurfaces() {
        XCTAssertEqual(hex(Palette.background, dark: true), 0x1B1D20)
        XCTAssertEqual(hex(Palette.sheet, dark: true), 0x202326)
        XCTAssertEqual(hex(Palette.sheet, dark: false), hex(Palette.background, dark: false))
        XCTAssertEqual(hex(Palette.card, dark: true), 0x26292D)
        XCTAssertEqual(hex(Palette.cardLift, dark: true), 0x2C3034)
    }

    func testOpenTabContrast() {
        /// The capsule under the open tab: a tenth of its colour on the card.
        func mix(_ card: Double, _ tab: Double) -> Double { card * 0.9 + tab * 0.1 }
        for dark in [false, true] {
            for tab in [AppTab.today, .training, .food, .health] {
                let text = rgb(TabBar.color(tab), dark: dark), card = rgb(Palette.card, dark: dark)
                let pill = Color(red: mix(card.0, text.0), green: mix(card.1, text.1), blue: mix(card.2, text.2))
                XCTAssertGreaterThanOrEqual(contrast(TabBar.color(tab), pill, dark: dark), 4.5, "\(tab), dark \(dark)")
            }
        }
    }

    func testSectionTints() {
        XCTAssertEqual(hex(Palette.Glow.today, dark: true), 0x24423A)
        XCTAssertEqual(hex(Palette.Glow.training, dark: false), 0xF4DEBE)
        XCTAssertEqual(hex(Palette.Glow.training, dark: true), 0x4A3216)
        XCTAssertEqual(hex(Palette.Glow.food, dark: false), 0xD6E9E1)
        XCTAssertEqual(hex(Palette.Glow.food, dark: true), 0x1B3735)
        XCTAssertEqual(hex(Palette.Glow.health, dark: false), 0xE3E6F3)
        XCTAssertEqual(hex(Palette.Glow.health, dark: true), 0x2A2E4A)
        // The share images take the same tints.
        XCTAssertEqual(hex(Palette.Glow.food.resolved(dark: true), dark: false), 0x1B3735)
    }

    /// One set of state colours: Palette, the Watch, widgets and extensions
    /// all read the same numbers.
    func testStatusColours() {
        for (color, pair) in [(Palette.Status.good, StatusHex.good), (Palette.Status.warn, StatusHex.warn), (Palette.Status.bad, StatusHex.bad)] {
            XCTAssertEqual(hex(color, dark: false), pair.light)
            XCTAssertEqual(hex(color, dark: true), pair.dark)
        }
        XCTAssertEqual(StatusHex.zone("yellow")?.dark, StatusHex.warn.dark)
        XCTAssertNil(StatusHex.zone(nil))
    }

    /// Set B (Petr 2026-11-15), Z1 to Z7.
    func testZonePalette() {
        let light: [UInt32] = [0x8A857C, 0x3E6FD9, 0x1F6B52, 0xC4782A, 0xC2362B, 0xA52FB8, 0xE0357F]
        let dark: [UInt32] = [0x8C928F, 0x86A9FF, 0x8FE6C4, 0xE09A55, 0xFF7380, 0xD98BF0, 0xFF7EB6]
        XCTAssertEqual(Palette.Zone.all.map { hex($0, dark: false) }, light)
        XCTAssertEqual(Palette.Zone.all.map { hex($0, dark: true) }, dark)
        XCTAssertEqual(hex(Palette.Zone.color(12), dark: true), 0xFF7EB6)
        XCTAssertEqual(hex(HeartZoneStrip.color(1), dark: false), 0x3E6FD9)
    }

    /// Sport colours are an identity: the state changes the fill, never the hue.
    func testSportColoursCarryNoState() {
        XCTAssertEqual(hex(Palette.Sport.color("ride"), dark: false), 0x7657D6)
        XCTAssertEqual(hex(Palette.Sport.color("strength"), dark: true), 0x8FE6C4)
        XCTAssertEqual(hex(Palette.Sport.color("swim"), dark: true), 0x5CC8E8)
        XCTAssertEqual(hex(Palette.Sport.color("yoga"), dark: false), 0x967800)
        XCTAssertEqual(hex(Palette.Sport.fill("run", .done), dark: false), 0xC8600A)
        XCTAssertEqual(hex(Palette.Sport.fill("run", .missed), dark: false), hex(Palette.track, dark: false))
        XCTAssertEqual(hex(SportsChoice.color("run"), dark: true), 0xFF9238)
    }

    func testGlossary() throws {
        let path = try XCTUnwrap(Bundle(for: AppModel.self).path(forResource: "en", ofType: "lproj"))
        let table = try XCTUnwrap(NSDictionary(contentsOfFile: path + "/Localizable.strings") as? [String: String])
        XCTAssertEqual(table["Čas"], "Time")
        XCTAssertEqual(table["Jiná možnost"], "Another option")
        XCTAssertEqual(table["Tri"], "Tri")
        XCTAssertEqual(table["Navrhnout trénink"], "Suggest a workout")
        XCTAssertEqual(table["Upravit cviky"], "Edit exercises")
        XCTAssertEqual(table["Auto"], "Auto")
    }

    func testOneDemoPerson() {
        XCTAssertEqual(DemoData.profile["displayName"]?.string, "Alex Novak")
    }
}
