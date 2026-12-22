import XCTest
@testable import Aurin

/// The app's language before Settings → Jazyk is chosen: the phone's (L10n.defaultLanguage).
final class LanguageTests: XCTestCase {
    func testFirstLaunchFollowsThePhone() {
        XCTAssertEqual(L10n.defaultLanguage(for: ["en-US", "cs-CZ"]), "en")
        XCTAssertEqual(L10n.defaultLanguage(for: ["cs-CZ"]), "cs")
        XCTAssertEqual(L10n.defaultLanguage(for: ["sk-SK", "en"]), "cs")
        XCTAssertEqual(L10n.defaultLanguage(for: ["de-DE"]), "de")
        XCTAssertEqual(L10n.defaultLanguage(for: ["fr-CA", "en"]), "fr")
        XCTAssertEqual(L10n.defaultLanguage(for: ["es-419"]), "es")
        XCTAssertEqual(L10n.defaultLanguage(for: ["it-IT", "de"]), "en")
        XCTAssertEqual(L10n.defaultLanguage(for: []), "en")
    }

    private func table(_ language: String, _ name: String) throws -> [String: Any] {
        let path = try XCTUnwrap(Bundle(for: AppModel.self).path(forResource: language, ofType: "lproj"))
        return try XCTUnwrap(NSDictionary(contentsOfFile: path + "/" + name) as? [String: Any], language + " " + name)
    }

    func testEveryLanguageHasEveryText() throws {
        for name in ["Localizable.strings", "Plurals.stringsdict", "InfoPlist.strings", "AppShortcuts.strings", "Controls.strings"] {
            let english = Set(try table("en", name).keys)
            for language in ["de", "fr", "es"] {
                let missing = english.subtracting(try table(language, name).keys)
                XCTAssertTrue(missing.isEmpty, "\(language) \(name): \(missing.sorted().prefix(5))")
            }
        }
    }

    func testPlaceholdersStay() throws {
        let specifier = try NSRegularExpression(pattern: "%(?:[0-9]+\\$)?(@|lld|lf|d|%)")
        func specifiers(_ s: String) -> [String] {
            specifier.matches(in: s, range: NSRange(s.startIndex..., in: s)).map { (s as NSString).substring(with: $0.range(at: 1)) }.sorted()
        }
        for language in ["de", "fr", "es"] {
            for name in ["Localizable.strings", "Inline.strings"] {
                for (key, value) in try table(language, name) {
                    XCTAssertEqual(specifiers(key), specifiers(try XCTUnwrap(value as? String)), language + ": " + key)
                }
            }
        }
    }

    func testTheAppSpeaksEachLanguage() {
        defer { L10n.setLanguage("cs") }
        let expected: [String: [String]] = [
            "de": ["Heute", "am Freitag", "Klein", "Satz 3 von 4", "14.10.", "Salat"],
            "fr": ["Aujourd’hui", "vendredi", "Petit", "série 3 sur 4", "14/10", "salat"],
            "es": ["Hoy", "el viernes", "Pequeño", "serie 3 de 4", "14/10", "salat"]
        ]
        for (language, texts) in expected {
            L10n.setLanguage(language)
            XCTAssertEqual(L10n.tr("Dnes"), texts[0])
            XCTAssertEqual(Fmt.onWeekday("2026-10-16"), texts[1])
            XCTAssertEqual(WidgetSize.small.title, texts[2])
            XCTAssertEqual(String(format: L10n.added("set %1$@ of %2$@"), "3", "4"), texts[3])
            // In the language's own region; the simulator's is the US.
            XCTAssertEqual(Fmt.dayMonthNumbers("2026-10-14", locale: Locale(identifier: language + "_" + language.uppercased())), texts[4])
            XCTAssertEqual("Salat".inSentence, texts[5])
            XCTAssertEqual(L10n.watchLanguage, "en")
            XCTAssertTrue(L10n.isEnglish)
            XCTAssertNotEqual(DemoData.today.summary?.headline, "How to start today")
            XCTAssertNotEqual(DemoData.today.summary?.headline, "Jak dnes začít")
        }
        L10n.setLanguage("en")
        XCTAssertEqual(DemoData.today.summary?.headline, "How to start today")
        XCTAssertEqual(WidgetSize.small.title, "Small")
        XCTAssertEqual(L10n.added("Small"), "Small")
    }
}
