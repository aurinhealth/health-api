import XCTest

/// Promo story slides for X (build in public, not for merge): Tuesday's easier-day
/// offer scrolled to its numbers and buttons, in English, light (promo-*).
final class PromoStoryTests: XCTestCase {
    private let app = XCUIApplication()

    func testPromoEasierDay() {
        continueAfterFailure = true
        app.launchArguments = ["-demo", "-tab", "today", "-scene", "easier-day", "-language", "en", "-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-appearance", "light"]
        app.launch()
        pause(6)
        // Short slow drags until the "Resting heart rate" row sits right under the date pill,
        // so the card's first lines are scrolled away and the rows, the swap and the buttons show.
        let row = app.staticTexts["Resting heart rate"].firstMatch
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
        for _ in 0..<12 {
            guard row.exists else { from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -120)), withVelocity: .slow, thenHoldForDuration: 0.5); continue }
            let left = 128 - row.frame.minY
            if abs(left) < 8 { break }
            let dy: CGFloat = max(-150, min(150, left + (left < 0 ? -10 : 10)))
            from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.5)
        }
        pause(2)
        shot("promo-easier-day")
        // The coach's line on Today: its card's text right under the date pill.
        app.terminate()
        app.launchArguments = ["-demo", "-tab", "today", "-scene", "easier-day", "-language", "en", "-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-appearance", "light"]
        app.launch()
        pause(6)
        let coach = app.staticTexts["Coach"].firstMatch
        for _ in 0..<12 {
            guard coach.exists, coach.isHittable else { from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -120)), withVelocity: .slow, thenHoldForDuration: 0.5); continue }
            let left = 128 - coach.frame.minY
            if abs(left) < 8 { break }
            let dy: CGFloat = max(-150, min(150, left + (left < 0 ? -10 : 10)))
            from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.5)
        }
        pause(2)
        shot("promo-coach-tuesday")
    }

    private func pause(_ seconds: TimeInterval) {
        _ = XCTWaiter.wait(for: [expectation(description: "settle")], timeout: seconds)
    }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = ProcessInfo.processInfo.environment["SMOKE_DIR"] else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: dir).appending(path: "\(name).png"))
    }
}
