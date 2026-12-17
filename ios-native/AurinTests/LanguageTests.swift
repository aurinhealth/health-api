import XCTest
@testable import Aurin

/// The app's language before Settings → Jazyk is chosen: the phone's (L10n.defaultLanguage).
final class LanguageTests: XCTestCase {
    func testFirstLaunchFollowsThePhone() {
        XCTAssertEqual(L10n.defaultLanguage(for: ["en-US", "cs-CZ"]), "en")
        XCTAssertEqual(L10n.defaultLanguage(for: ["cs-CZ"]), "cs")
        XCTAssertEqual(L10n.defaultLanguage(for: ["sk-SK", "en"]), "cs")
        XCTAssertEqual(L10n.defaultLanguage(for: ["de-DE"]), "en")
        XCTAssertEqual(L10n.defaultLanguage(for: []), "en")
    }

    func testLanguagePreviewsRequireBundledResources() {
        XCTAssertEqual(L10n.supportedLanguage("unknown"), "en")
        XCTAssertEqual(L10n.tr("Dnes", in: "en"), "Today")
        XCTAssertEqual(L10n.tr("Dnes", in: "cs"), "Dnes")
        for (code, expected) in [("de", "Heute"), ("fr", "Aujourd’hui"), ("es", "Hoy")] {
            let enabled = L10n.choices.contains { $0.value == code }
            XCTAssertEqual(L10n.supportedLanguage(code), enabled ? code : "en")
            XCTAssertEqual(L10n.tr("Dnes", in: code), enabled ? expected : "Today")
        }
    }
}
