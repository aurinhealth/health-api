import XCTest

/// Before every release (Vydat): the real app on the simulator, tapped through
/// its main screens like a person would, with the sample data. It fails when the
/// app crashes or a main screen does not appear, and saves a screenshot of each
/// step to SMOKE_DIR (CI: the Aurin-screens artifact, smoke/).
/// The texts are the Czech ones: the app is started in Czech.
final class SmokeTests: XCTestCase {
    private var app: XCUIApplication!
    private var step = 0
    /// The test's number: 1-… the first launch, 2-… the main screens, 3-… the status, 4-… the website.
    private var prefix: String { name.contains("test1") ? "1" : name.contains("test2") ? "2" : name.contains("test3") ? "3" : name.contains("test5") ? "5" : name.contains("test6") ? "6" : name.contains("test7") ? "7" : "4" }

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
    }

    /// A new phone: the welcome pages one by one, back, Přeskočit, the sign-in
    /// and the e-mail code sheet. The sign-in offers no sample data. Runs first
    /// (tests go by name).
    func test1FirstLaunch() {
        launch()
        let skip = app.buttons["Přeskočit"]
        XCTAssertTrue(skip.waitForExistence(timeout: 20), "the welcome pages did not appear")
        pause(2)
        shot("uvod")
        app.buttons["Pojďme na to"].tap()
        for name in ["pripravenost", "trenink", "kouc"] {
            let next = app.buttons["Pokračovat"]
            XCTAssertTrue(next.waitForExistence(timeout: 5), "the welcome page \(name) did not appear")
            pause(4)
            shot("uvod-" + name)
            next.tap()
        }
        let email = app.buttons["Pokračovat e-mailem"]
        XCTAssertTrue(email.waitForExistence(timeout: 5), "the sign-in did not appear after the pages")
        // Back to the pages, and Přeskočit goes straight to the sign-in again.
        app.buttons["Zpět"].tap()
        XCTAssertTrue(skip.waitForExistence(timeout: 5), "back did not return to the pages")
        skip.tap()
        XCTAssertTrue(email.waitForExistence(timeout: 5), "the sign-in did not appear")
        pause(1)
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Pokračovat přes Google")).firstMatch.exists)
        shot("prihlaseni")
        email.tap()
        let cancel = app.buttons["Zrušit"]
        XCTAssertTrue(cancel.waitForExistence(timeout: 5), "the e-mail sign-in did not open")
        shot("prihlaseni-e-mailem")
        cancel.tap()
        XCTAssertTrue(email.waitForExistence(timeout: 5), "the sign-in did not come back")
        XCTAssertFalse(app.buttons["Prohlédnout ukázku"].exists, "the sign-in still offers the sample data")
    }

    /// The four tabs, a detail on each of Dnes and Zdraví, "+", the coach and
    /// the settings.
    func test2MainScreens() {
        launch("-demo")
        XCTAssertTrue(tab("Dnes").waitForExistence(timeout: 20), "Dnes did not appear")
        shot("dnes")

        for (name, file) in [("Trénink", "trenink"), ("Jídlo", "jidlo"), ("Zdraví", "zdravi")] {
            tab(name).tap()
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
            pause()
            XCTAssertTrue(tab(name).isSelected, "\(name) did not open")
            shot(file)
        }

        // Food scrolled: the collapsed bar's two buttons over the meals (TF 681).
        tab("Jídlo").tap()
        pause()
        app.swipeUp()
        pause()
        shot("jidlo-sbaleny-pruh")
        if !tab("Zdraví").exists, app.buttons["Rozbalit menu"].exists { app.buttons["Rozbalit menu"].tap(); pause(0.5) }
        tab("Zdraví").tap()
        pause()

        // Zdraví → Připravenost.
        open("readiness", "pripravenost")

        // Zdraví → a Health monitor dial opens its detail, as Today's dials do (TF 671).
        launch("-demo")
        _ = tab("Zdraví").waitForExistence(timeout: 20)
        tab("Zdraví").tap()
        pause()
        let dials = app.buttons.matching(identifier: "monitor.restingHR")
        XCTAssertTrue(dials.firstMatch.waitForExistence(timeout: 8), "the Health monitor is missing")
        var dial = hittable(dials)
        for _ in 0..<3 where !dial.isHittable { app.swipeUp(); dial = hittable(dials) }
        dial.tap()
        pause(2)
        XCTAssertFalse(dial.isHittable, "the Health monitor dial did not open")

        // Dnes → Spánek and Námaha.
        launch("-demo")
        _ = tab("Dnes").waitForExistence(timeout: 20)
        open("sleep", "spanek")
        launch("-demo")
        _ = tab("Dnes").waitForExistence(timeout: 20)
        open("strain", "namaha")

        // "+": what can be added.
        launch("-demo")
        let add = app.buttons["tab.plus"]
        XCTAssertTrue(add.waitForExistence(timeout: 20))
        add.tap()
        XCTAssertTrue(app.buttons["plus.photo"].waitForExistence(timeout: 5), "+ did not open")
        shot("pridat")

        // The coach.
        launch("-demo")
        XCTAssertTrue(tab("Dnes").waitForExistence(timeout: 20))
        hittable(app.buttons.matching(identifier: "coach.entry")).tap()
        let coach = app.descendants(matching: .any)["coach.opening"]
        let consent = app.staticTexts["Kouč používá AI"]
        XCTAssertTrue(coach.waitForExistence(timeout: 8) || consent.exists, "the coach did not open")
        shot("kouc")

        // Profile and settings.
        launch("-demo")
        XCTAssertTrue(tab("Dnes").waitForExistence(timeout: 20))
        hittable(app.buttons.matching(identifier: "Profil a nastavení")).tap()
        XCTAssertTrue(app.staticTexts["Prohlížíš ukázková data. Změny se neukládají."].waitForExistence(timeout: 8), "the settings did not open")
        shot("nastaveni")
        // Settings → Oznámení (Notifications concept v3), when the row is reached.
        let notifications = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Oznámení")).firstMatch
        if !notifications.isHittable { app.swipeUp() }
        if notifications.waitForExistence(timeout: 4), notifications.isHittable {
            notifications.tap()
            if app.staticTexts["Ranní připravenost"].waitForExistence(timeout: 8) {
                pause()
                shot("oznameni")
            }
        }

        // Dnes → the athlete's status (Aktivní, Nemoc, Zranění, Pauza).
        launch("-demo")
        XCTAssertTrue(tab("Dnes").waitForExistence(timeout: 20))
        hittable(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Stav sportovce"))).tap()
        XCTAssertTrue(app.staticTexts["Trénuješ a jsi v pořádku"].waitForExistence(timeout: 8), "the status did not open")
        pause()
        shot("stav")
    }

    /// The athlete's status in Czech and English: the sheet with each state
    /// picked and Dnes after saving it (the sample data keeps it in memory).
    func test3AthleteStatus() {
        for language in ["cs", "en"] {
            let english = language == "en"
            let titles = english ? ["Sick", "Injured", "Rest", "Active"] : ["Nemoc", "Zranění", "Pauza", "Aktivní"]
            let files = ["nemoc", "zraneni", "pauza", "aktivni"]
            let save = english ? "Save" : "Uložit"
            app.launchArguments = ["-demo", "-language", language, "-AppleLanguages", "(\(language))", "-AppleLocale", english ? "en_US" : "cs_CZ", "-units", "metric"]
            app.launch()
            let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", english ? "Athlete status" : "Stav sportovce"))
            XCTAssertTrue(row.firstMatch.waitForExistence(timeout: 20), "the status row is missing (\(language))")
            shot("\(language)-aktivni-dnes")
            for (title, file) in zip(titles, files) {
                hittable(row).tap()
                let option = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", title)).firstMatch
                XCTAssertTrue(option.waitForExistence(timeout: 8), "\(title) is missing in the sheet")
                if file == "nemoc" { shot("\(language)-panel") }
                option.tap()
                pause(1)
                shot("\(language)-\(file)-panel")
                app.buttons[save].tap()
                pause(2)
                XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
                shot("\(language)-\(file)-dnes")
            }
        }
    }

    /// The screens the website draws its scenes from, in English: sleep and the
    /// bedtime planner, readiness and what affects it, building a workout, the
    /// gym day and training mode up to the summary, muscles and one muscle, the ride library,
    /// food and the coach. It only takes pictures and never fails, so a changed
    /// label costs a picture, not a release.
    func test4WebsiteScenes() {
        picturesOnly()
        for (route, file, swipes) in [("sleep", "spanek", 3), ("sleep-settings", "planovac", 1), ("readiness", "pripravenost", 2),
                                      ("gym-builder", "sestavit", 1), ("muscles", "svaly", 2), ("muscle/glutes", "sval", 2),
                                      ("library/ride", "jizda", 1), ("strain", "namaha", 1)] {
            english("-open", route)
            pause(4)
            shot(file)
            for i in 0..<swipes {
                app.swipeUp()
                pause(1)
                shot("\(file)-\(i + 2)")
            }
        }

        // Today a little lower for the App Store: under the readiness the whole
        // coach card down to its workout's Start, scrolled in short drags.
        english("-tab", "today")
        pause(6)
        // The month and the week strip go; the Readiness row (Active, weather)
        // sits right under the date pill, so the whole 78, the tiles and the coach
        // card down to Start show (the approved App Store slide 1). A drag's length
        // varies, so short slow drags until that row is at 122 to 138 pt,
        // so the week rings sit wholly under the date pill (promo slide 1).
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
        let row = app.descendants(matching: .any)["today-weather.capsule"].firstMatch
        from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -130)), withVelocity: .slow, thenHoldForDuration: 0.5)
        // Each drag by the distance still to go plus about 10 pt the scroll view
        // keeps as touch slop (a 10 pt drag alone did not move it, light run of #1419).
        for _ in 0..<10 where row.exists && !(122...138).contains(row.frame.minY) {
            let left = 130 - row.frame.minY
            let dy: CGFloat = max(-150, min(150, left + (left < 0 ? -10 : 10)))
            from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.5)
        }
        // Until the scroll indicator fades.
        pause(2)
        shot("dnes-78-kouc")
        let start = app.buttons["Start"].firstMatch
        for _ in 0..<6 where !(start.exists && start.isHittable && start.frame.maxY < app.frame.maxY * 0.8) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55)))
            pause(1)
        }
        shot("dnes-kouc")

        // The App Store's easier day: Today with the coach's offer (-scene easier-day),
        // scrolled until the card's buttons show.
        english("-tab", "today", "-scene", "easier-day")
        pause(6)
        shot("lehci-den")
        // Short drags keep the tab bar out (a swipe hid it, and the two floating
        // buttons then sat over the Food card's numbers).
        let keep = app.buttons["Keep plan"]
        for _ in 0..<10 where !(keep.exists && keep.isHittable && keep.frame.maxY < app.frame.maxY * 0.8) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55)))
            pause(1)
        }
        shot("lehci-den-2")
        // App Store slide 2 (promo thread 2026-11-30): the whole easier-day card from
        // its top edge just under the date pill, Food below it. Its first row's
        // "Tempo" is set to 150 pt by the drags of dnes-78-kouc.
        settle(top: 150) {
            app.staticTexts.matching(NSPredicate(format: "label == %@", "Tempo")).allElementsBoundByIndex
                .filter(\.exists).map(\.frame.minY).min()
        }
        pause(2)
        shot("lehci-den-3")
        // The same 80 pt lower: Food's macro row clear of the floating buttons.
        settle(top: 70) {
            app.staticTexts.matching(NSPredicate(format: "label == %@", "Tempo")).allElementsBoundByIndex
                .filter(\.exists).map(\.frame.minY).min()
        }
        pause(2)
        shot("lehci-den-4")

        // What affects you: from the journal.
        english("-open", "journal")
        pause(4)
        shot("denik")
        if tapIfThere(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "What affects you")).firstMatch) {
            pause(3)
            shot("co-pusobi")
        }

        // The gym day, then training mode: the exercise, a set done, the rest, the
        // set's letter and the summary.
        english("-open", "gym/2026-10-08")
        pause(4)
        shot("posilovna")
        app.swipeUp()
        pause(1)
        shot("posilovna-2")
        app.swipeDown()
        if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Start workout")).firstMatch) {
            pause(3)
            shot("rezim")
            if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Start workout")).firstMatch) {
                pause(2)
                shot("rezim-zacatek")
            }
            if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Set done")).firstMatch) {
                pause(2)
                shot("odpocinek")
                app.swipeUp()
                pause(1)
                shot("odpocinek-2")
                if tapIfThere(app.buttons["Skip"]) {
                    pause(2)
                    shot("dalsi-serie")
                }
            }
            if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "How hard")).firstMatch) {
                pause(2)
                shot("pismena")
                tapIfThere(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "High")).firstMatch)
                pause(1)
            }
            if tapIfThere(app.buttons["Finish"].firstMatch) {
                pause(2)
                shot("dokoncit")
                if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Finish workout")).firstMatch) {
                    pause(3)
                    shot("souhrn")
                    app.swipeUp()
                    pause(1)
                    shot("souhrn-2")
                }
            }
        }

        // Food, its add sheet, and the coach.
        english("-tab", "food")
        pause(4)
        shot("jidlo")
        app.swipeUp()
        pause(1)
        shot("jidlo-2")
        // The website's Food (promo thread 2026-11-30): the whole Coach card ends
        // 30 pt above the floating tab bar's plus.
        let plus = app.buttons["tab.plus"].firstMatch
        let coach = app.descendants(matching: .any)["food.coach"].firstMatch
        if plus.exists, coach.exists {
            let target = plus.frame.minY - 30
            settle(top: nil) { coach.exists ? coach.frame.maxY - target + 130 : nil }
            pause(2)
            shot("jidlo-kouc")
        }
        english()
        pause(4)
        if tapIfThere(app.buttons["tab.plus"]) {
            pause(2)
            shot("pridat")
        }
        english()
        pause(4)
        if tapIfThere(app.buttons.matching(identifier: "coach.entry").allElementsBoundByIndex.first { $0.isHittable } ?? app.buttons["coach.entry"]) {
            pause(3)
            shot("kouc")
            // The coach's ready answer from the sample day (App Store screenshots).
            if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "How should I train today")).firstMatch)
                || ask("How should I train today?", send: "Send") {
                pause(8)
                shot("kouc-odpoved")
                // A follow-up conversation the sample day answers from its own numbers,
                // so the chat fills the screen.
                for (i, question) in ["Why 78 after only 7 hours of sleep?", "How do I catch up tonight?", "What should I have for dinner?"].enumerated() where ask(question, send: "Send") {
                    pause(8)
                    shot("kouc-odpoved-\(i + 2)")
                }
            }
        }

        // For the App Store screenshots: Today down to the day's timeline, and
        // Training down to the coach's card under today's workout.
        // A quarter of the screen at a time, so one shot holds a whole card;
        // Training also a few points at a time, for the shot that holds the week
        // and today's whole card with Start above the tab bar.
        for (tab, file, steps, share) in [("today", "dnes", 7, 0.25), ("training", "trenink", 4, 0.25), ("training", "trenink-jemne", 8, 0.03)] {
            english("-tab", tab)
            pause(4)
            for i in 0..<steps {
                scroll(CGFloat(share))
                pause(1)
                shot("\(file)-\(i + 2)")
            }
        }
    }

    /// The App Store screenshots in Czech (the Czech App Store page): the same
    /// sample-day screens as test4's English ones, on a Czech phone. Pictures only.
    func test5AppStoreCzech() {
        picturesOnly()
        for (route, file) in [("readiness", "pripravenost"), ("muscles", "svaly"), ("sleep", "spanek")] {
            launch("-demo", "-open", route)
            pause(4)
            shot(file)
        }
        launch("-demo")
        pause(4)
        shot("dnes")
        launch("-demo", "-tab", "food")
        pause(4)
        shot("jidlo")
        for (tab, file, steps, share) in [("today", "dnes", 7, 0.25), ("training", "trenink", 8, 0.03)] {
            launch("-demo", "-tab", tab)
            pause(4)
            shot("\(file)-1")
            for i in 0..<steps {
                scroll(CGFloat(share))
                pause(1)
                shot("\(file)-\(i + 2)")
            }
        }
        launch("-demo", "-open", "gym/2026-10-08")
        pause(4)
        if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Začít trénink")).firstMatch) {
            pause(3)
            shot("rezim")
        }
        launch("-demo")
        pause(4)
        if tapIfThere(app.buttons.matching(identifier: "coach.entry").allElementsBoundByIndex.first { $0.isHittable } ?? app.buttons["coach.entry"]) {
            pause(3)
            if tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Jak mám dnes trénovat")).firstMatch)
                || ask("Jak mám dnes trénovat?", send: "Odeslat") {
                pause(8)
                shot("kouc-odpoved")
                for (i, question) in ["Proč mám 78 po pouhých 7 hodinách spánku?", "Jak to dnes v noci dohnat?", "A co si dát k večeři?"].enumerated() where ask(question, send: "Odeslat") {
                    pause(8)
                    shot("kouc-odpoved-\(i + 2)")
                }
            }
        }
    }

    /// The coach top right on three subpages (PRAVIDLO-KOUC-VPRAVO-NAHORE),
    /// found by its identifier, read by VoiceOver as "Kouč", and it opens.
    func test6CoachOnSubpages() {
        for (route, file) in [("strain", "namaha"), ("sleep", "spanek"), ("readiness", "pripravenost")] {
            // The detail opens at launch; details have no tab bar.
            launch("-demo", "-open", route)
            XCTAssertTrue(app.buttons["coach.entry"].waitForExistence(timeout: 20), "no coach on \(route)")
            pause(4)
            shot(file)
            let entry = hittable(app.buttons.matching(identifier: "coach.entry"))
            XCTAssertTrue(entry.exists && entry.isHittable, "no coach top right on \(route)")
            XCTAssertEqual(entry.label, "Kouč", "VoiceOver does not read Kouč on \(route)")
            // Top right: in the upper part of the screen, right of the middle.
            let frame = entry.frame, screen = app.frame
            XCTAssertLessThan(frame.midY, screen.height * 0.2, "the coach is not at the top on \(route)")
            XCTAssertGreaterThan(frame.midX, screen.width / 2, "the coach is not on the right on \(route)")
            entry.tap()
            // The redesigned opening: "Co potřebuješ?" with what the chat is about.
            let coach = app.descendants(matching: .any)["coach.opening"]
            XCTAssertTrue(coach.waitForExistence(timeout: 8) || app.staticTexts["Kouč používá AI"].exists, "the coach did not open on \(route)")
            shot(file + "-kouc")
        }
    }

    /// "+", Začít trénink, once more after a finished workout: training mode opens
    /// again (Grok on 1.1.4 and 1.1.5: the menu closed and nothing opened).
    func test7StartAfterFinishedGym() {
        for (from, file) in [("Trénink", "trenink"), ("Dnes", "dnes")] {
            launch("-demo")
            startFromPlus(file + "-poprve")
            tapIfThere(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Začít trénink")).firstMatch)
            // 3, 2, 1.
            pause(5)
            XCTAssertTrue(tapIfThere(app.buttons["Dokončit"].firstMatch), "no Dokončit in the workout")
            tapIfThere(app.buttons["Dokončit trénink"].firstMatch)
            let close = app.buttons["Zavřít"].firstMatch
            XCTAssertTrue(close.waitForExistence(timeout: 15), "no summary after Dokončit")
            shot(file + "-souhrn")
            close.tap()
            XCTAssertTrue(app.buttons["tab.plus"].waitForExistence(timeout: 10), "Zavřít did not leave training mode")
            // Training mode opens over Trénink, so Zavřít ends there.
            if from == "Dnes" { tab(from).tap() }
            startFromPlus(file + "-znovu")
        }
    }

    /// Začít trénink on the "+" card; training mode is up once the tab bar is gone.
    private func startFromPlus(_ file: String) {
        let plus = app.buttons["tab.plus"]
        XCTAssertTrue(plus.waitForExistence(timeout: 20), "no + (\(file))")
        plus.tap()
        let start = app.buttons["plus.start"]
        XCTAssertTrue(start.waitForExistence(timeout: 5), "+ did not open (\(file))")
        pause(1)
        start.tap()
        let gone = plus.waitForNonExistence(timeout: 10)
        shot(file)
        XCTAssertTrue(gone, "training mode did not open (\(file)): \(app.debugDescription.prefix(6000))")
    }

    // MARK: - Helpers

    /// A test that only takes pictures: it goes on after a failure, and a slow
    /// simulator that does not quit or start the app in time before the next
    /// scene (XCTest's own two issues below) does not fail it. A crash still does.
    private func picturesOnly() {
        continueAfterFailure = true
        let options = XCTExpectedFailure.Options()
        options.isStrict = false
        options.issueMatcher = { issue in
            ["Failed to terminate", "does not have a process ID", "Timed out while evaluating UI query"].contains { issue.compactDescription.contains($0) }
        }
        XCTExpectFailure("a slow simulator", options: options)
    }

    /// Types a question to the coach and sends it.
    private func ask(_ text: String, send: String) -> Bool {
        let field = app.textViews.firstMatch.exists ? app.textViews.firstMatch : app.textFields.firstMatch
        guard field.waitForExistence(timeout: 4) else { return false }
        field.tap()
        // A slow runner can still be busy with the last answer: one more tap,
        // and without the focus the website's pictures go on without it.
        if !focused(field) {
            field.tap()
            guard focused(field) else { return false }
        }
        field.typeText(text)
        return tapIfThere(app.buttons[send])
    }

    /// The field has the keyboard focus within 10 s (a hardware keyboard shows none).
    private func focused(_ field: XCUIElement) -> Bool {
        let has = NSPredicate { object, _ in ((object as? XCUIElement)?.value(forKey: "hasKeyboardFocus") as? Bool) ?? false }
        return XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: has, object: field)], timeout: 10) == .completed
    }

    /// The app in English and US English formats, as the website shows it: light,
    /// or dark when CI takes the website's dark shots (SITE_APPEARANCE=dark).
    private func english(_ arguments: String...) {
        let appearance = ProcessInfo.processInfo.environment["SITE_APPEARANCE"] ?? "light"
        app.launchArguments = ["-demo"] + arguments + ["-language", "en", "-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-units", "metric", "-appearance", appearance]
        app.launch()
    }

    /// Taps the element when it shows up; the website's pictures go on without it.
    @discardableResult
    private func tapIfThere(_ element: XCUIElement) -> Bool {
        guard element.waitForExistence(timeout: 6) else { return false }
        if !element.isHittable { app.swipeUp() }
        guard element.isHittable else { return false }
        element.tap()
        return true
    }

    private func launch(_ arguments: String...) {
        let extra = ProcessInfo.processInfo.environment["SITE_APPEARANCE"].map { ["-appearance", $0] } ?? []
        app.launchArguments = arguments + ["-AppleLanguages", "(cs)", "-AppleLocale", "cs_CZ"] + extra
        app.launch()
    }

    private func tab(_ name: String) -> XCUIElement {
        app.buttons.matching(identifier: name).firstMatch
    }

    /// The first of several same-named buttons that can be tapped (the top bar
    /// shows one of two, depending on the scroll).
    private func hittable(_ query: XCUIElementQuery) -> XCUIElement {
        _ = query.firstMatch.waitForExistence(timeout: 5)
        return query.allElementsBoundByIndex.first { $0.isHittable } ?? query.firstMatch
    }

    /// A card that opens a detail (RouteLink, identifier "open.<route>").
    private func open(_ route: String, _ file: String) {
        // On iOS 26 the other tabs stay in the tree, so the same card on Dnes
        // also matches behind Zdraví: take the one on screen. Buttons only: a
        // query over every element of Dnes took 7 to 31 s on a slow simulator
        // and timed out ("Timed out while evaluating UI query"), buttons 0.3 s.
        let cards = app.buttons.matching(identifier: "open.\(route)")
        XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 8), "the \(route) card is missing")
        var card = hittable(cards)
        // Zdraví's readiness is a row of Health monitor, under Aurin age.
        for _ in 0..<3 where !card.isHittable { app.swipeUp(); card = hittable(cards) }
        card.tap()
        pause(2)
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5), "the app quit on \(route)")
        XCTAssertFalse(card.isHittable, "\(route) did not open")
        shot(file)
    }

    /// Scrolls up by a share of the screen, held at the end so it does not fly on.
    private func scroll(_ share: CGFloat) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7 - share))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.4)
    }

    /// Slow drags until a measured y (`at`) sits at `top` (nil: at 130), each by the
    /// distance still to go plus about 10 pt the scroll view keeps as touch slop.
    private func settle(top: CGFloat? = nil, _ at: () -> CGFloat?) {
        let goal = top ?? 130
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
        for _ in 0..<10 {
            guard let y = at(), !((goal - 8)...(goal + 8)).contains(y) else { return }
            let left = goal - y
            let dy: CGFloat = max(-150, min(150, left + (left < 0 ? -10 : 10)))
            from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .slow, thenHoldForDuration: 0.5)
        }
    }

    private func pause(_ seconds: TimeInterval = 1.5) {
        _ = XCTWaiter.wait(for: [expectation(description: "settle")], timeout: seconds)
    }

    /// Numbered in the order of the walk, so the folder reads as the flow.
    private func shot(_ name: String) {
        step += 1
        let file = String(format: "%@-%02d-%@", prefix, step, name)
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = file
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = ProcessInfo.processInfo.environment["SMOKE_DIR"] else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: dir).appending(path: "\(file).png"))
    }
}
