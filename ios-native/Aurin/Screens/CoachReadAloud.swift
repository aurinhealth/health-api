import AVFoundation
import NaturalLanguage
import SwiftUI

/// Reads one answer of the coach aloud with the iPhone's own voice (approved
/// look coach-read-aloud). Nothing leaves the phone. A tap on the same answer
/// stops it, another answer takes over.
@MainActor @Observable final class CoachReader: NSObject, AVSpeechSynthesizerDelegate {
    /// The answer being read.
    private(set) var reading: UUID?
    @ObservationIgnored private var utterance: AVSpeechUtterance?
    /// Grows with every start and stop: an answer still being prepared knows it was replaced.
    @ObservationIgnored private var turn = 0
    @ObservationIgnored private lazy var synthesizer: AVSpeechSynthesizer = {
        let made = AVSpeechSynthesizer()
        // An audio session of its own, which by Apple's documentation mixes with
        // and ducks other sound by itself. With the app's session the end of a
        // gym rest (GymSignals turns that session off) would cut the reading.
        made.usesApplicationAudioSession = false
        made.delegate = self
        return made
    }()

    override init() { super.init() }

    /// A picture of the chat while an answer is read (tests).
    init(reading: UUID) {
        self.reading = reading
        super.init()
    }

    func toggle(_ id: UUID, text: String) {
        let same = reading == id
        stop()
        guard !same else { return }
        reading = id
        let mine = turn
        let plain = CoachMarkdown.plainText(text)
        Task {
            // The list of voices can take a moment, so the icon changes first.
            let ready = await Task.detached { CoachSpeech.prepare(plain) }.value
            guard turn == mine else { return }
            // Only emoji, for one: there is nothing to say and no end would come.
            guard !ready.text.isEmpty else { reading = nil; return }
            let next = AVSpeechUtterance(string: ready.text)
            if let voice = ready.voice { next.voice = AVSpeechSynthesisVoice(identifier: voice) }
            utterance = next
            synthesizer.speak(next)
        }
    }

    /// The chat was loaded again and the answer being read has a new id.
    func moved(to id: UUID) {
        if reading != nil { reading = id }
    }

    func stop() {
        turn += 1
        reading = nil
        guard utterance != nil else { return }
        utterance = nil
        synthesizer.stopSpeaking(at: .immediate)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { ended(ObjectIdentifier(utterance)) }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { ended(ObjectIdentifier(utterance)) }

    /// An answer stopped for another one ends late: only the current one counts.
    private nonisolated func ended(_ id: ObjectIdentifier) {
        Task { @MainActor in
            guard let utterance, ObjectIdentifier(utterance) == id else { return }
            self.utterance = nil
            reading = nil
        }
    }
}

/// What the voice gets: the words without Markdown, units as words, and the
/// best voice on the phone for the language the answer is written in.
enum CoachSpeech {
    static let languages = ["cs", "en", "de", "es", "fr"]

    static func prepare(_ plain: String) -> (text: String, voice: String?) {
        let language = Self.language(of: plain, app: L10n.language)
        return (spoken(plain, language: language), installedVoice(language))
    }

    // MARK: Language

    /// The answer's own language; the app's when a short answer doesn't tell.
    static func language(of text: String, app: String) -> String {
        guard text.contains(where: \.isLetter) else { return app }
        let recognizer = NLLanguageRecognizer()
        recognizer.languageConstraints = languages.map { NLLanguage(rawValue: $0) }
        recognizer.processString(text)
        guard let best = recognizer.languageHypotheses(withMaximum: 1).first, best.value >= 0.6 else { return app }
        return best.key.rawValue
    }

    // MARK: Voice

    struct Voice {
        let id: String
        /// "en-GB".
        let language: String
        /// AVSpeechSynthesisVoiceQuality: 1 default, 2 enhanced, 3 premium.
        let quality: Int
    }

    /// The best downloaded quality wins; among equals the phone's own choice, then its region.
    static func voice(_ language: String, from voices: [Voice], region: String, chosen: String?) -> Voice? {
        func rank(_ v: Voice) -> (Int, Int, Int) { (v.quality, v.id == chosen ? 1 : 0, v.language == region ? 1 : 0) }
        return voices.filter { $0.language.hasPrefix(language + "-") }.max { rank($0) < rank($1) }
    }

    /// The region to speak a language with: the phone's when it has that language.
    static func region(_ language: String, preferred: [String]) -> String {
        for tag in preferred {
            let locale = Locale(identifier: tag)
            if locale.language.languageCode?.identifier == language, let region = locale.region?.identifier { return "\(language)-\(region)" }
        }
        return ["cs": "cs-CZ", "de": "de-DE", "es": "es-ES", "fr": "fr-FR"][language] ?? "en-US"
    }

    private static func installedVoice(_ language: String) -> String? {
        let region = Self.region(language, preferred: Locale.preferredLanguages)
        // Not the joke voices, and not a personal voice: that is a person's own.
        let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.voiceTraits.isDisjoint(with: [.isNoveltyVoice, .isPersonalVoice]) }
        return voice(language, from: voices.map { Voice(id: $0.identifier, language: $0.language, quality: $0.quality.rawValue) },
                     region: region, chosen: AVSpeechSynthesisVoice(language: region)?.identifier)?.id
    }

    // MARK: Words

    /// The text as it is said: "8 h" is "8 hours", "5:30 /km" is "5 minutes 30 seconds per kilometer".
    static func spoken(_ plain: String, language: String) -> String {
        let words = Self.words[language] ?? Self.words["en"]!
        var text = plain.split(separator: "\n").compactMap { line -> String? in
            var line = String(line).replacingOccurrences(of: "\t", with: ", ").trimmingCharacters(in: .whitespaces)
            if line.hasPrefix("• ") { line.removeFirst(2) }
            line.removeAll { $0.unicodeScalars.contains { $0.properties.isEmojiPresentation || $0.value == 0xFE0F } }
            line = line.trimmingCharacters(in: .whitespaces)
            guard let last = line.last else { return nil }
            // A row without a full stop still ends with a pause.
            return last.isLetter || last.isNumber || last == ")" ? line + "." : line
        }.joined(separator: "\n")

        text = replace(#"\s*→\s*"#, in: text) { _ in ", " }
        text = replace(#"[~≈]\s?(?=\d)"#, in: text) { _ in words.about + " " }
        text = replace(#"(?<=\d)\s?[×x]\s?(?=\d)"#, in: text) { _ in " \(words.times) " }
        text = replace(#"(?<![\d:])(\d{1,2}:\d{2})\s?[–-]\s?(\d{1,2}:\d{2}\s?(?:min)?\s?/\s?(?:km|mi|100\s?m))(?![\p{L}\p{N}])"#, in: text) { m in
            // "5:30–5:45 /km": the first is a pace too, not a clock time.
            let from = m[1].split(separator: ":").map(String.init)
            return time(from[0], from[1], language) + " \(words.to) " + m[2]
        }
        text = replace(#"(?<=\d)\s?–\s?(?=\d)"#, in: text) { _ in " \(words.to) " }
        text = replace(#"(?<![\d:])(\d{1,2}):(\d{2})\s?(?:min)?\s?/\s?(km|mi|100\s?m)(?![\p{L}\p{N}])"#, in: text) { m in
            time(m[1], m[2], language) + " " + (m[3] == "km" ? words.perKm : m[3] == "mi" ? words.perMile : words.per100m)
        }
        let names = units.keys.sorted { $0.count > $1.count }.map { NSRegularExpression.escapedPattern(for: $0) }.joined(separator: "|")
        // The number may have spaces between thousands ("10 000 m").
        return replace(#"(?<![\p{L}\p{N}:.,])(\d+(?:[ \u00A0\u202F]\d{3})*(?:[.,]\d+)?)[ \u00A0\u202F]?("# + names + #")(?![\p{L}\p{N}/²³])(?=(.?.?))"#, in: text) { m in
            // Czech "s" is also "with" ("8 s 60 kg"): seconds only at the end of a phrase, else left as written.
            if language == "cs", m[2] == "s", m[3].first?.isWhitespace == true { return m[0] }
            return m[1] + " " + form(m[2], m[1], language)
        }
    }

    /// "5", "30": 5 minutes 30 seconds.
    private static func time(_ minutes: String, _ seconds: String, _ language: String) -> String {
        let whole = minutes + " " + form("min", minutes, language)
        guard let rest = Int(seconds), rest > 0 else { return whole }
        return whole + " \(rest) " + form("s", "\(rest)", language)
    }

    /// The unit's word for a number: Czech has one, 2 to 4, five and more, and a decimal.
    static func form(_ unit: String, _ number: String, _ language: String) -> String {
        guard let forms = units[unit]?[language] ?? units[unit]?["en"] else { return unit }
        let digits = number.filter { !$0.isWhitespace }
        let decimal = digits.firstIndex { $0 == "." || $0 == "," }.map { digits.distance(from: $0, to: digits.endIndex) - 1 != 3 } ?? false
        let whole = Int(digits)
        if whole == 1 { return forms[0] }
        guard language == "cs" else { return forms[1] }
        if decimal { return forms[3] }
        if let whole, (2...4).contains(whole) { return forms[1] }
        return forms[2]
    }

    private static func replace(_ pattern: String, in text: String, with new: ([String]) -> String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return text }
        let source = text as NSString
        var out = "", from = 0
        for match in regex.matches(in: text, range: NSRange(location: 0, length: source.length)) {
            let groups = (0..<match.numberOfRanges).map { match.range(at: $0).location == NSNotFound ? "" : source.substring(with: match.range(at: $0)) }
            out += source.substring(with: NSRange(location: from, length: match.range.location - from)) + new(groups)
            from = match.range.location + match.range.length
        }
        return out + source.substring(from: from)
    }

    private struct Words {
        let about, times, to, perKm, perMile, per100m: String
    }

    // The voice's words in the answer's language, which need not be the app's, so not in Localizable.strings.
    private static let words: [String: Words] = [
        "cs": Words(about: "asi", times: "krát", to: "až", perKm: "na kilometr", perMile: "na míli", per100m: "na sto metrů"),
        "en": Words(about: "about", times: "times", to: "to", perKm: "per kilometer", perMile: "per mile", per100m: "per 100 meters"),
        "de": Words(about: "etwa", times: "mal", to: "bis", perKm: "pro Kilometer", perMile: "pro Meile", per100m: "pro 100 Meter"),
        "es": Words(about: "unos", times: "por", to: "a", perKm: "por kilómetro", perMile: "por milla", per100m: "por cada 100 metros"),
        "fr": Words(about: "environ", times: "fois", to: "à", perKm: "par kilomètre", perMile: "par mile", per100m: "pour 100 mètres"),
    ]

    /// Czech: 1, 2 to 4, 5 and more, decimal. The others: 1 and more.
    private static let units: [String: [String: [String]]] = [
        "h": ["cs": ["hodina", "hodiny", "hodin", "hodiny"], "en": ["hour", "hours"], "de": ["Stunde", "Stunden"], "es": ["hora", "horas"], "fr": ["heure", "heures"]],
        "min": ["cs": ["minuta", "minuty", "minut", "minuty"], "en": ["minute", "minutes"], "de": ["Minute", "Minuten"], "es": ["minuto", "minutos"], "fr": ["minute", "minutes"]],
        "s": ["cs": ["sekunda", "sekundy", "sekund", "sekundy"], "en": ["second", "seconds"], "de": ["Sekunde", "Sekunden"], "es": ["segundo", "segundos"], "fr": ["seconde", "secondes"]],
        "ms": ["cs": ["milisekunda", "milisekundy", "milisekund", "milisekundy"], "en": ["millisecond", "milliseconds"], "de": ["Millisekunde", "Millisekunden"], "es": ["milisegundo", "milisegundos"], "fr": ["milliseconde", "millisecondes"]],
        "km": ["cs": ["kilometr", "kilometry", "kilometrů", "kilometru"], "en": ["kilometer", "kilometers"], "de": ["Kilometer", "Kilometer"], "es": ["kilómetro", "kilómetros"], "fr": ["kilomètre", "kilomètres"]],
        "m": ["cs": ["metr", "metry", "metrů", "metru"], "en": ["meter", "meters"], "de": ["Meter", "Meter"], "es": ["metro", "metros"], "fr": ["mètre", "mètres"]],
        "cm": ["cs": ["centimetr", "centimetry", "centimetrů", "centimetru"], "en": ["centimeter", "centimeters"], "de": ["Zentimeter", "Zentimeter"], "es": ["centímetro", "centímetros"], "fr": ["centimètre", "centimètres"]],
        "mi": ["cs": ["míle", "míle", "mil", "míle"], "en": ["mile", "miles"], "de": ["Meile", "Meilen"], "es": ["milla", "millas"], "fr": ["mile", "miles"]],
        "kg": ["cs": ["kilogram", "kilogramy", "kilogramů", "kilogramu"], "en": ["kilogram", "kilograms"], "de": ["Kilogramm", "Kilogramm"], "es": ["kilo", "kilos"], "fr": ["kilo", "kilos"]],
        "lb": ["cs": ["libra", "libry", "liber", "libry"], "en": ["pound", "pounds"], "de": ["Pfund", "Pfund"], "es": ["libra", "libras"], "fr": ["livre", "livres"]],
        "g": ["cs": ["gram", "gramy", "gramů", "gramu"], "en": ["gram", "grams"], "de": ["Gramm", "Gramm"], "es": ["gramo", "gramos"], "fr": ["gramme", "grammes"]],
        "ml": ["cs": ["mililitr", "mililitry", "mililitrů", "mililitru"], "en": ["milliliter", "milliliters"], "de": ["Milliliter", "Milliliter"], "es": ["mililitro", "mililitros"], "fr": ["millilitre", "millilitres"]],
        "l": ["cs": ["litr", "litry", "litrů", "litru"], "en": ["liter", "liters"], "de": ["Liter", "Liter"], "es": ["litro", "litros"], "fr": ["litre", "litres"]],
        "kcal": ["cs": ["kilokalorie", "kilokalorie", "kilokalorií", "kilokalorie"], "en": ["calorie", "calories"], "de": ["Kilokalorie", "Kilokalorien"], "es": ["kilocaloría", "kilocalorías"], "fr": ["kilocalorie", "kilocalories"]],
        "W": ["cs": ["watt", "watty", "wattů", "wattu"], "en": ["watt", "watts"], "de": ["Watt", "Watt"], "es": ["vatio", "vatios"], "fr": ["watt", "watts"]],
        "W/kg": ["cs": ["watt na kilogram", "watty na kilogram", "wattů na kilogram", "wattu na kilogram"], "en": ["watt per kilogram", "watts per kilogram"], "de": ["Watt pro Kilogramm", "Watt pro Kilogramm"], "es": ["vatio por kilo", "vatios por kilo"], "fr": ["watt par kilo", "watts par kilo"]],
        "g/kg": ["cs": ["gram na kilogram", "gramy na kilogram", "gramů na kilogram", "gramu na kilogram"], "en": ["gram per kilogram", "grams per kilogram"], "de": ["Gramm pro Kilogramm", "Gramm pro Kilogramm"], "es": ["gramo por kilo", "gramos por kilo"], "fr": ["gramme par kilo", "grammes par kilo"]],
        "ml/kg/min": ["cs": ["mililitr na kilogram za minutu", "mililitry na kilogram za minutu", "mililitrů na kilogram za minutu", "mililitru na kilogram za minutu"], "en": ["milliliter per kilogram per minute", "milliliters per kilogram per minute"], "de": ["Milliliter pro Kilogramm pro Minute", "Milliliter pro Kilogramm pro Minute"], "es": ["mililitro por kilo por minuto", "mililitros por kilo por minuto"], "fr": ["millilitre par kilo par minute", "millilitres par kilo par minute"]],
        "g/h": ["cs": ["gram za hodinu", "gramy za hodinu", "gramů za hodinu", "gramu za hodinu"], "en": ["gram per hour", "grams per hour"], "de": ["Gramm pro Stunde", "Gramm pro Stunde"], "es": ["gramo por hora", "gramos por hora"], "fr": ["gramme par heure", "grammes par heure"]],
        "km/h": ["cs": ["kilometr za hodinu", "kilometry za hodinu", "kilometrů za hodinu", "kilometru za hodinu"], "en": ["kilometer per hour", "kilometers per hour"], "de": ["Kilometer pro Stunde", "Kilometer pro Stunde"], "es": ["kilómetro por hora", "kilómetros por hora"], "fr": ["kilomètre par heure", "kilomètres par heure"]],
        "bpm": ["cs": ["tep za minutu", "tepy za minutu", "tepů za minutu", "tepu za minutu"], "en": ["beat per minute", "beats per minute"], "de": ["Schlag pro Minute", "Schläge pro Minute"], "es": ["latido por minuto", "latidos por minuto"], "fr": ["battement par minute", "battements par minute"]],
        "rpm": ["cs": ["otáčka za minutu", "otáčky za minutu", "otáček za minutu", "otáčky za minutu"], "en": ["revolution per minute", "revolutions per minute"], "de": ["Umdrehung pro Minute", "Umdrehungen pro Minute"], "es": ["revolución por minuto", "revoluciones por minuto"], "fr": ["tour par minute", "tours par minute"]],
    ]
}
