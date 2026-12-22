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

    /// The homepage's one day: Today, last night, the week's plan, tonight's bedtime, and the squat of the evening workout as it
    /// really runs, set by set with the whole rest, so the page shows the app and never a number written over it.
    func testDay() throws {
        continueAfterFailure = false
        let env = ProcessInfo.processInfo.environment
        let root = URL(fileURLWithPath: try XCTUnwrap(env["SITE_ROOT"]))
        let locales = try XCTUnwrap(env["SITE_LOCALES"]).split(separator: " ")
        let words = ["en": (start: "Start workout", done: "Set done", skip: "Skip"),
                     "cs": (start: "Začít trénink", done: "Série hotová", skip: "Přeskočit")]
        let app = XCUIApplication()
        for locale in locales {
            let lang = String(locale.prefix(2))
            let word = try XCTUnwrap(words[lang])
            let folder = root.appendingPathComponent(lang)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for mode in ["light", "dark"] {
                func launch(_ arguments: String...) {
                    app.launchArguments = ["-demo"] + arguments + ["-language", lang,
                        "-AppleLanguages", "(\(lang))", "-AppleLocale", String(locale), "-appearance", mode]
                    app.launch()
                    Thread.sleep(forTimeInterval: 12)
                }
                func shot(_ name: String) throws {
                    let file = name + (mode == "dark" ? "-dark" : "") + ".png"
                    try XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(file))
                }
                func tap(_ label: String) {
                    let button = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
                    XCTAssertTrue(button.waitForExistence(timeout: 20), "\(label) is missing")
                    if !button.isHittable { app.swipeUp() }
                    button.tap()
                }
                for (name, flag, route) in [("today", "-tab", "today"), ("sleep", "-open", "sleep"), ("week-plan", "-open", "week-plan"), ("bedtime", "-open", "sleep-settings")] {
                    launch(flag, route)
                    try shot(name)
                }
                launch("-open", "gym/2026-10-08")
                tap(word.start)
                Thread.sleep(forTimeInterval: 3)
                let again = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", word.start)).firstMatch
                if again.exists, again.isHittable { again.tap() }
                Thread.sleep(forTimeInterval: 2)
                tap(word.done)
                // The first rest asks to send notifications.
                let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons.matching(
                    NSPredicate(format: "label IN %@", ["Allow", "Povolit"])).firstMatch
                if allow.waitForExistence(timeout: 5) { allow.tap() }
                tap(word.skip)
                Thread.sleep(forTimeInterval: 2)
                try shot("training-set")
                tap(word.done)
                let rest = Date()
                Thread.sleep(forTimeInterval: 1)
                for step in 0..<9 {
                    let wait = rest.addingTimeInterval(1 + Double(step) * 10).timeIntervalSinceNow
                    if wait > 0 { Thread.sleep(forTimeInterval: wait) }
                    try shot("training-rest-\(step)")
                }
                tap(word.skip)
                Thread.sleep(forTimeInterval: 2)
                try shot("training-set-2")
                app.terminate()
            }
        }
    }
}
