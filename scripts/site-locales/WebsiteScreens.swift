import XCTest

// Installed only by the website workflow. All screens use Aurin's fixed demo day.
final class WebsiteScreens: XCTestCase {
    func testOverview() throws {
        continueAfterFailure = false
        let env = ProcessInfo.processInfo.environment
        let root = URL(fileURLWithPath: try XCTUnwrap(env["SITE_ROOT"]))
        let locales = try XCTUnwrap(env["SITE_LOCALES"]).split(separator: " ")
        XCTAssertFalse(locales.isEmpty)
        let app = XCUIApplication()
        let scenes = [("training", "-tab", "training"), ("readiness-parts", "-open", "readiness"),
                      ("gym-day", "-open", "gym/2026-10-08"), ("food-day", "-tab", "food"),
                      ("sleep-need", "-open", "sleep"), ("health", "-tab", "health")]
        for locale in locales {
            let lang = String(locale.prefix(2))
            let folder = root.appendingPathComponent(lang)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for mode in ["light", "dark"] {
                for (name, flag, route) in scenes {
                    app.launchArguments = ["-demo", flag, route, "-language", lang,
                        "-AppleLanguages", "(\(lang))", "-AppleLocale", String(locale), "-appearance", mode]
                    app.launch()
                    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
                    // The simulator can spend several seconds loading the sample data.
                    Thread.sleep(forTimeInterval: 12)
                    if name == "sleep-need" {
                        for _ in 0..<2 {
                            app.swipeUp()
                            Thread.sleep(forTimeInterval: 1.5)
                        }
                    }
                    XCTAssertEqual(app.state, .runningForeground)
                    XCTAssertFalse(app.alerts.firstMatch.exists)
                    let file = name + (mode == "dark" ? "-dark" : "") + ".png"
                    try XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(file))
                    app.terminate()
                }
            }
        }
    }
}
