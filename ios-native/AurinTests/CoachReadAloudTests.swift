import XCTest
@testable import Aurin

/// Reading an answer aloud (CoachReadAloud.swift): the language, the voice and the words.
final class CoachReadAloudTests: XCTestCase {
    func testAnswerIsReadInItsOwnLanguage() {
        let answers = [
            "cs": "Dnes si dej volno. Nohy máš po včerejším běhu ještě unavené a zítra tě čeká dlouhá jízda.",
            "en": "Take today off. Your legs are still tired from yesterday's run and a long ride waits tomorrow.",
            "de": "Mach heute Pause. Deine Beine sind vom Lauf gestern noch müde und morgen wartet eine lange Fahrt.",
            "es": "Descansa hoy. Tus piernas siguen cansadas por la carrera de ayer y mañana te espera una salida larga.",
            "fr": "Repose-toi aujourd'hui. Tes jambes sont encore fatiguées de la course d'hier et une longue sortie t'attend demain.",
        ]
        for (language, text) in answers {
            for app in ["cs", "en"] { XCTAssertEqual(CoachSpeech.language(of: text, app: app), language) }
        }
        XCTAssertEqual(CoachSpeech.language(of: "7:12", app: "de"), "de", "nothing to tell the language from: the app's")
    }

    func testBestDownloadedVoiceWins() {
        func voice(_ id: String, _ language: String, _ quality: Int) -> CoachSpeech.Voice { .init(id: id, language: language, quality: quality) }
        let voices = [voice("zuzana", "cs-CZ", 1), voice("samantha", "en-US", 1), voice("daniel", "en-GB", 1), voice("fred", "en-US", 1), voice("ava", "en-US", 3), voice("iveta", "cs-CZ", 2)]
        func pick(_ language: String, _ region: String, _ chosen: String?, _ from: [CoachSpeech.Voice]) -> String? {
            CoachSpeech.voice(language, from: from, region: region, chosen: chosen)?.id
        }
        XCTAssertEqual(pick("cs", "cs-CZ", "zuzana", voices), "iveta")
        XCTAssertEqual(pick("en", "en-GB", "daniel", voices), "ava")
        let plain = voices.filter { $0.quality == 1 }
        XCTAssertEqual(pick("en", "en-US", "samantha", plain), "samantha")
        XCTAssertEqual(pick("en", "en-GB", nil, plain), "daniel")
        XCTAssertNil(pick("fr", "fr-FR", nil, plain))
    }

    func testRegionFollowsThePhone() {
        XCTAssertEqual(CoachSpeech.region("en", preferred: ["cs-CZ", "en-GB"]), "en-GB")
        XCTAssertEqual(CoachSpeech.region("en", preferred: ["cs-CZ"]), "en-US")
        XCTAssertEqual(CoachSpeech.region("de", preferred: ["de-AT"]), "de-AT")
        XCTAssertEqual(CoachSpeech.region("cs", preferred: []), "cs-CZ")
    }

    func testUnitsAreSaidAsWords() {
        func said(_ text: String, _ language: String) -> String { CoachSpeech.spoken(text, language: language) }
        XCTAssertEqual(said("You are short of your 8 h need.", "en"), "You are short of your 8 hours need.")
        XCTAssertEqual(said("Sleep 7\u{00A0}h 12\u{00A0}min, HRV 62 ms.", "en"), "Sleep 7 hours 12 minutes, HRV 62 milliseconds.")
        XCTAssertEqual(said("Run 1 km at 5:30/km.", "en"), "Run 1 kilometer at 5 minutes 30 seconds per kilometer.")
        XCTAssertEqual(said("Hold 5:30–5:45 /km.", "en"), "Hold 5 minutes 30 seconds to 5 minutes 45 seconds per kilometer.")
        XCTAssertEqual(said("Tvoje VO2max je 52 ml/kg/min.", "cs"), "Tvoje VO2max je 52 mililitrů na kilogram za minutu.")
        XCTAssertEqual(said("Eat 1.6 g/kg and 10 000 kcal.", "en"), "Eat 1.6 grams per kilogram and 10 000 calories.")
        XCTAssertEqual(said("Spi 8 h, 2 h, 1 h a 7,5 h.", "cs"), "Spi 8 hodin, 2 hodiny, 1 hodina a 7,5 hodiny.")
        XCTAssertEqual(said("Jeď ~45 min na 180–200 W.", "cs"), "Jeď asi 45 minut na 180 až 200 wattů.")
        XCTAssertEqual(said("Běž 5×400 m tempem 4:00 min/km.", "cs"), "Běž 5 krát 400 metrů tempem 4 minuty na kilometr.")
        XCTAssertEqual(said("Fahr 90 min mit 140 bpm.", "de"), "Fahr 90 Minuten mit 140 Schläge pro Minute.")
        XCTAssertEqual(said("Bebe 500 ml.", "es"), "Bebe 500 mililitros.")
        XCTAssertEqual(said("Dors 8 h.", "fr"), "Dors 8 heures.")
        // "8 s 60 kg" is "8 with 60 kg", not seconds.
        XCTAssertEqual(said("Dřep 8 s 60 kg, pauza 90 s.", "cs"), "Dřep 8 s 60 kilogramů, pauza 90 sekund.")
        // A clock time and words that only start like a unit stay.
        XCTAssertEqual(said("At 7:30 have 2 meals and 3 gels.", "en"), "At 7:30 have 2 meals and 3 gels.")
    }

    @MainActor func testMarkdownListsAndEmojiAreNotRead() {
        let plain = CoachMarkdown.plainText("**Dnes** volno 💪\n\n- lehká jízda\n- spánek")
        XCTAssertEqual(CoachSpeech.spoken(plain, language: "cs"), "Dnes volno.\nlehká jízda.\nspánek.")
    }

    @MainActor func testSecondTapStopsAndAnotherAnswerTakesOver() {
        let reader = CoachReader(), first = UUID(), second = UUID()
        reader.toggle(first, text: "One.")
        XCTAssertEqual(reader.reading, first)
        reader.toggle(second, text: "Two.")
        XCTAssertEqual(reader.reading, second)
        reader.toggle(second, text: "Two.")
        XCTAssertNil(reader.reading)
        reader.moved(to: first)
        XCTAssertNil(reader.reading, "nothing is read, so nothing moves")
        reader.toggle(first, text: "One.")
        reader.moved(to: second)
        XCTAssertEqual(reader.reading, second)
        reader.stop()
        XCTAssertNil(reader.reading)
    }
}
