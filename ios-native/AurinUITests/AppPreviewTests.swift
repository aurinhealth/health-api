import XCTest

/// The App Store preview video (app preview): the sample day walked through at a
/// viewer's pace (Today, Training, food, then a gym set and its rest), in English and in Czech. ios-native.yml records the simulator's
/// screen while this runs; the test writes when each clip starts and ends to
/// PREVIEW_DIR/marks.txt, and scripts/app-preview.mjs cuts the clips out of the
/// recording (no launches, no test runner) into one 15–30 s video per language.
/// It never fails the run: a changed label costs a scene, not a release.
final class AppPreviewTests: XCTestCase {
    private var app: XCUIApplication!
    private var language = "en"
    /// The video a clip goes into: app-preview-<video>.mp4 (scripts/app-preview.mjs).
    private var video = "en"

    private struct Labels {
        let today, training, food, start, setDone, skip, question, glutes: String
    }

    private let labels = [
        "en": Labels(today: "Today", training: "Training", food: "Food",
                     start: "Start workout", setDone: "Set done", skip: "Skip",
                     question: "How should I train today?", glutes: "Glutes"),
        "cs": Labels(today: "Dnes", training: "Trénink", food: "Jídlo",
                     start: "Začít trénink", setDone: "Série hotová", skip: "Přeskočit",
                     question: "Jak mám dnes trénovat?", glutes: "Hýždě")]

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
    }

    func testAppPreview() {
        warmUp()
        for language in ["en", "cs"] {
            self.language = language
            video = language
            let l = labels[language]!

            // Every tap waits for the app to settle (about 3 s with the dial and the
            // charts moving), so the taps themselves give each screen its time.
            // Today as it opens (the dial turns), then Training. No scrolling first:
            // on iOS 26 the tab bar hides while Today scrolls.
            launch("-tab", "today")
            guard tab(l.today).waitForExistence(timeout: 20) else { continue }
            mark("in")
            pause(3)
            tapIfThere(tab(l.training))
            pause(1)
            mark("out")

            // Food: eaten against the target and the day's meals.
            launch("-tab", "food")
            guard tab(l.food).waitForExistence(timeout: 20) else { continue }
            mark("in")
            pause(3)
            mark("out")

            // The gym day into training mode: a set done, the rest counting down, the next set.
            launch("-open", "gym/2026-10-08")
            let start = button(containing: l.start)
            guard start.waitForExistence(timeout: 20) else { continue }
            mark("in")
            tapIfThere(start)
            tapIfThere(button(containing: l.start))
            tapIfThere(button(containing: l.setDone))
            pause(2)
            tapIfThere(app.buttons[l.skip])
            pause(0.5)
            mark("out")
        }
    }

    /// The second video, app-preview-<language>-coach.mp4: the muscles and one of them,
    /// then the coach answering "How should I train today?" (the demo's ready answer; the
    /// coach suggests from the real date, so the sample day's own suggestions don't show).
    func testCoachPreview() {
        for language in ["en", "cs"] {
            self.language = language
            video = language + "-coach"
            let l = labels[language]!

            // Muscles: the figure in the sample day's colours, then the glutes' detail.
            launch("-open", "muscles")
            let glutes = button(containing: l.glutes)
            guard glutes.waitForExistence(timeout: 20) else { continue }
            mark("in")
            pause(2)
            // The tired muscles sit under the figure: scrolled up to, then the glutes opened.
            app.swipeUp()
            pause(1)
            if glutes.isHittable { glutes.tap() }
            pause(3)
            mark("out")

            // The coach: a suggested question, "thinking", then the answer written out.
            launch("-tab", "today")
            // The coach's entry by its identifier, the same in every language.
            let coach = tab("coach.entry")
            guard coach.waitForExistence(timeout: 20) else { continue }
            mark("in")
            tapIfThere(coach)
            let question = button(containing: l.question)
            guard question.waitForExistence(timeout: 8) else { mark("out"); continue }
            pause(1)
            question.tap()
            pause(9)
            mark("out")
        }
    }

    /// The social video "Not recovered" (promo thread 2026-12-07), app-preview-promo.mp4:
    /// the easier-day card and its "Go easier" tap, then the week in Training. English
    /// only; the AI clips and captions are cut around it outside CI. The clip ends on the
    /// tap: the demo has no server, so what follows the tap is not real.
    func testPromoNotRecovered() {
        language = "en"
        video = "promo"

        launch("-tab", "today", "-scene", "easier-day")
        let easier = app.buttons["Go easier"]
        guard easier.waitForExistence(timeout: 20) else { return }
        pause(4)
        // Short drags, as SmokeTests' lehci-den: a swipe hides the tab bar.
        for _ in 0..<10 where !(easier.isHittable && easier.frame.maxY < app.frame.maxY * 0.75) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55)))
            pause(1)
        }
        pause(1)
        mark("in")
        pause(3)
        if easier.isHittable { easier.tap() }
        // The demo swaps the plan without a server: the card goes and the Tempo row turns into the easy ride.
        pause(1.5)
        let eased = app.staticTexts["Easy ride Z2"]
        for _ in 0..<4 where eased.exists && !(eased.isHittable && eased.frame.maxY < app.frame.maxY * 0.8) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)),
                       withVelocity: .slow, thenHoldForDuration: 0.2)
            pause(0.6)
        }
        pause(2.5)
        mark("out")

        // The week: Training as it opens, then a slow scroll down through the days.
        launch("-tab", "training")
        guard tab("Training").waitForExistence(timeout: 20) else { return }
        pause(3)
        mark("in")
        pause(1)
        for _ in 0..<3 {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)),
                       withVelocity: .slow, thenHoldForDuration: 0.2)
            pause(0.6)
        }
        pause(0.5)
        mark("out")
    }

    // MARK: - Helpers

    /// The first rest asks to send notifications: answered here, before the
    /// camera rolls, so the system's question never shows in the video.
    private func warmUp() {
        launch("-open", "gym/2026-10-08")
        let start = button(containing: labels["en"]!.start)
        guard start.waitForExistence(timeout: 20) else { return }
        tapIfThere(start)
        tapIfThere(button(containing: labels["en"]!.start))
        tapIfThere(button(containing: labels["en"]!.setDone))
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        pause(1)
    }

    /// Promo "Bench taken" (app-preview-promo-bench.mp4): the bench press swapped for
    /// dumbbells in the sample gym day (DemoGymSwap), then the workout started and a set done.
    func testPromoBenchTaken() {
        language = "en"
        video = "promo-bench"

        launch("-open", "gym/2026-10-08")
        let swaps = app.buttons.matching(NSPredicate(format: "label == %@", "Swap exercise"))
        guard swaps.element(boundBy: 1).waitForExistence(timeout: 20) else { return }
        pause(2)
        mark("in")
        pause(1.5)
        swaps.element(boundBy: 1).tap()
        let dumbbells = button(containing: "Dumbbell bench press")
        guard dumbbells.waitForExistence(timeout: 10) else { return }
        pause(1.5)
        dumbbells.tap()
        pause(1.2)
        tapIfThere(button(containing: "Replace for today"))
        // The sheet closes on the swapped card and the undo strip.
        pause(3)
        mark("out")

        let start = button(containing: "Start workout")
        guard start.waitForExistence(timeout: 10) else { return }
        mark("in")
        pause(1)
        tapIfThere(start)
        tapIfThere(button(containing: "Start workout"))
        pause(1)
        tapIfThere(button(containing: "Set done"))
        pause(2.5)
        mark("out")
    }

    private func launch(_ arguments: String...) {
        let locale = language == "en" ? "en_US" : "cs_CZ"
        app.launchArguments = ["-demo"] + arguments + ["-language", language, "-AppleLanguages", "(\(language))", "-AppleLocale", locale]
        app.launch()
    }

    private func tab(_ name: String) -> XCUIElement {
        app.buttons.matching(identifier: name).firstMatch
    }

    private func button(containing text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    @discardableResult
    private func tapIfThere(_ element: XCUIElement) -> Bool {
        guard element.waitForExistence(timeout: 6) else { return false }
        if !element.isHittable { app.swipeUp() }
        guard element.isHittable else { return false }
        element.tap()
        return true
    }

    private func pause(_ seconds: TimeInterval) {
        _ = XCTWaiter.wait(for: [expectation(description: "settle")], timeout: seconds)
    }

    /// One line per cut, "<video> in|out <seconds since 1970>": the simulator
    /// runs on the Mac's clock, the same one the recording's start is taken on.
    private func mark(_ edge: String) {
        guard let dir = ProcessInfo.processInfo.environment["PREVIEW_DIR"] else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let line = String(format: "%@ %@ %.3f\n", video, edge, Date().timeIntervalSince1970)
        let url = URL(fileURLWithPath: dir).appending(path: "marks.txt")
        if let handle = try? FileHandle(forWritingTo: url) {
            handle.seekToEndOfFile()
            handle.write(Data(line.utf8))
            try? handle.close()
        } else {
            try? Data(line.utf8).write(to: url)
        }
    }
}
