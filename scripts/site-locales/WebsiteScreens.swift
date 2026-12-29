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

    /// The homepage's one day: Today, last night, the week's plan and tonight's bedtime.
    func testDay() throws {
        try eachLook { lang, look in
            for (name, flag, route) in [("today", "-tab", "today"), ("sleep", "-open", "sleep"),
                                        ("week-plan", "-open", "week-plan"), ("bedtime", "-open", "sleep-settings")] {
                look.launch(flag, route)
                try look.shot(name)
            }
        }
    }

    /// The squat's last set of the evening workout as it really runs, with the whole rest and the next exercise, so the
    /// homepage shows the app and never a number written over it.
    func testWorkout() throws {
        let words = ["en": (start: "Start workout", done: "Set done"),
                     "cs": (start: "Začít trénink", done: "Série hotová")]
        var asked = false
        try eachLook { lang, look in
            let word = try XCTUnwrap(words[lang])
            // From Training: its card is the sample day's. The day's own page compares it with the
            // real date and offers to move a past workout instead of starting it.
            func open() {
                look.launch("-tab", "training")
                look.tap(word.start)
                Thread.sleep(forTimeInterval: 3)
            }
            // The first rest asks to send notifications: answered before the pictures, and the
            // sample day starts again with the next launch.
            let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons.matching(
                NSPredicate(format: "label IN %@", ["Allow", "Povolit"])).firstMatch
            if !asked {
                open()
                look.tap(word.done)
                if allow.waitForExistence(timeout: 5) { allow.tap() }
                asked = true
            }
            open()
            try look.shot("training-set")
            look.tap(word.done)
            let rest = Date()
            // Half a second past the whole one: the clock's digits roll when the second changes.
            func wait(_ seconds: Double) {
                let left = rest.addingTimeInterval(seconds + 0.5).timeIntervalSinceNow
                if left > 0 { Thread.sleep(forTimeInterval: left) }
            }
            for step in 0..<12 {
                wait(1 + Double(step) * 10)
                try look.shot("training-rest-\(step)")
            }
            // The two-minute rest runs out by itself and the next exercise is on.
            wait(122)
            try look.shot("training-set-2")
        }
    }

    /// The app in one language, light or dark.
    private struct Look {
        let app: XCUIApplication
        let folder: URL
        let locale: String
        let mode: String

        func launch(_ arguments: String...) {
            let lang = String(locale.prefix(2))
            app.launchArguments = ["-demo"] + arguments + ["-language", lang,
                "-AppleLanguages", "(\(lang))", "-AppleLocale", locale, "-appearance", mode]
            app.launch()
            Thread.sleep(forTimeInterval: 12)
        }

        func shot(_ name: String) throws {
            let file = name + (mode == "dark" ? "-dark" : "") + ".png"
            try XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(file))
        }

        func tap(_ label: String) {
            let button = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 20), "\(label) is missing (\(locale), \(mode))")
            if !button.isHittable { app.swipeUp() }
            button.tap()
        }
    }

    private func eachLook(_ body: (String, Look) throws -> Void) throws {
        continueAfterFailure = false
        let env = ProcessInfo.processInfo.environment
        let root = URL(fileURLWithPath: try XCTUnwrap(env["SITE_ROOT"]))
        let locales = try XCTUnwrap(env["SITE_LOCALES"]).split(separator: " ")
        let app = XCUIApplication()
        for locale in locales {
            let lang = String(locale.prefix(2))
            let folder = root.appendingPathComponent(lang)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for mode in ["light", "dark"] {
                try body(lang, Look(app: app, folder: folder, locale: String(locale), mode: mode))
            }
        }
        app.terminate()
    }
}
