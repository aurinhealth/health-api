import Foundation
import SwiftUI

/// The app's language (Settings → Jazyk). Czech is the source language: every
/// Czech text is its own key, and en.lproj/Localizable.strings holds the
/// hand-written English for it. German, French and Spanish have the same tables
/// (health-api localization/ writes them); a text they miss shows in English.
/// Server-made texts follow X-Interface-Language.
enum L10n {
    static let key = "language"

    /// One of `choices`. Kept in the App Group too, so the widgets speak the same language.
    /// Until Settings → Jazyk is chosen, the app (and the widgets) follow the phone.
    /// Every translated text asks, so the app reads it once and keeps it
    /// (setLanguage changes it). The widgets run in a process of their own,
    /// where the app's choice comes from outside: they read it each time.
    static var language: String {
        guard keepsLanguage else { return stored }
        lock.lock()
        defer { lock.unlock() }
        if let kept { return kept }
        let value = stored
        kept = value
        return value
    }

    private static var stored: String {
        let value = UserDefaults(suiteName: WidgetSnapshot.group)?.string(forKey: key)
            ?? UserDefaults.standard.string(forKey: key) ?? defaultLanguage
        return choices.contains { $0.value == value } ? value : "en"
    }

    /// The app itself, not the widget extension.
    private static let keepsLanguage = !Bundle.main.bundlePath.hasSuffix(".appex")
    private static let lock = NSLock()
    // Guarded by lock.
    nonisolated(unsafe) private static var kept: String?

    /// A legal page on aurin.health ("terms", "privacy"), in Czech while the app speaks Czech.
    static func legalURL(_ page: String) -> URL {
        URL(string: language == "cs" ? "https://aurin.health/cs/\(page)" : "https://aurin.health/\(page)")!
    }

    /// The languages of Settings → Jazyk, each in its own words.
    static let choices: [(value: String, label: String)] = [
        ("cs", "Čeština"), ("en", "English"), ("de", "Deutsch"), ("fr", "Français"), ("es", "Español")
    ]

    /// The language before anyone chose one: the phone's. Czech and Slovak phones
    /// get Czech, German, French and Spanish ones their own, every other phone English.
    static var defaultLanguage: String { defaultLanguage(for: Locale.preferredLanguages) }

    static func defaultLanguage(for preferred: [String]) -> String {
        let first = preferred.first?.lowercased() ?? ""
        let code = String(first.prefix { $0.isLetter })
        if code == "sk" { return "cs" }
        return choices.contains { $0.value == code } ? code : "en"
    }

    /// Every language but Czech: a place that knows only two languages shows its
    /// English to a German, never its Czech.
    static var isEnglish: Bool { language != "cs" }

    /// German, French and Spanish: dates are written by the locale's own pattern.
    static var usesOwnFormats: Bool { added[language] != nil }

    /// The watch app speaks Czech and English only.
    static var watchLanguage: String { language == "cs" ? "cs" : "en" }

    static var locale: Locale { locale(for: language) }
    private static func locale(for language: String) -> Locale {
        if added[language] != nil { return Locale(identifier: language + (region.map { "_" + $0 } ?? "")) }
        return language == "cs" ? czechLocale : englishLocale
    }
    // The language's texts with the phone region's formats (dates, decimal mark):
    // English in the UK writes "8 October" and in Germany "62,5". No region: the US.
    // Czech shows only on Czech and Slovak phones; elsewhere it keeps Czech formats.
    private static let region = Locale.current.region?.identifier
    private static let englishLocale = Locale(identifier: "en_" + (region ?? "US"))
    private static let czechLocale = Locale(identifier: "cs_" + (region == "SK" ? "SK" : "CZ"))

    /// Back to the phone's language (signing out): the next account brings its own choice.
    static func forget() {
        UserDefaults.standard.removeObject(forKey: key)
        UserDefaults(suiteName: WidgetSnapshot.group)?.removeObject(forKey: key)
        UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        lock.lock()
        kept = nil
        lock.unlock()
    }

    static func setLanguage(_ value: String) {
        UserDefaults.standard.set(value, forKey: key)
        UserDefaults(suiteName: WidgetSnapshot.group)?.set(value, forKey: key)
        lock.lock()
        kept = value
        lock.unlock()
        // The next launch also loads system texts (buttons, dialogs) in this language.
        UserDefaults.standard.set([value], forKey: "AppleLanguages")
    }

    private static let english: Bundle? = bundle("en")
    private static let czech: Bundle? = bundle("cs")
    private static let added: [String: Bundle] = ["de", "fr", "es"].reduce(into: [:]) { $0[$1] = bundle($1) }
    private static func bundle(_ language: String) -> Bundle? {
        Bundle.main.path(forResource: language, ofType: "lproj").flatMap(Bundle.init(path:))
            ?? Bundle(for: Marker.self).path(forResource: language, ofType: "lproj").flatMap(Bundle.init(path:))
    }
    private final class Marker {}

    /// The text in the app's language; a text without a translation stays as it is.
    static func tr(_ text: String) -> String { tr(text, in: language) }

    /// Both languages written at the place, where the same Czech word means other
    /// things elsewhere ("Střední" is a size and a heart rate zone).
    static func pick(_ czech: String, _ english: String) -> String {
        language == "cs" ? czech : added(english)
    }

    /// An English text written in the code in the app's language, out of the
    /// language's Inline.strings; without one it stays English.
    static func added(_ english: String) -> String {
        added[language]?.localizedString(forKey: english, value: english, table: "Inline") ?? english
    }

    /// The text in another language than the app's: the coach's
    /// questions follow the language the athlete writes to the coach in.
    static func tr(_ text: String, in language: String) -> String {
        guard language != "cs", !text.isEmpty else { return text }
        let missing = "\u{1}"
        func lookup(_ key: String) -> String {
            if let found = added[language]?.localizedString(forKey: key, value: missing, table: nil), found != missing { return found }
            return english?.localizedString(forKey: key, value: missing, table: nil) ?? missing
        }
        let found = lookup(text)
        if found != missing { return found }
        // "Světlý" made from "světlý": the same text with a capital letter.
        if let first = text.first, first.isUppercase {
            let lower = first.lowercased() + text.dropFirst()
            let found = lookup(lower)
            if found != missing { return found.prefix(1).uppercased() + found.dropFirst() }
        }
        return text
    }

    /// "v sobotu dopoledne", "Saturday morning": a weekday and its part. In Spanish
    /// "sábado mañana" would read "Saturday tomorrow".
    static func dayPart(_ day: String, _ part: String) -> String {
        if language == "es" {
            return day + " por la " + (["ráno", "dopoledne"].contains(part) ? "mañana" : part == "odpoledne" ? "tarde" : "noche")
        }
        return day + " " + tr(part)
    }

    /// A translated format with arguments: L10n.f("%@ z %@", a, b).
    static func f(_ format: String, _ args: CVarArg...) -> String {
        String(format: tr(format), locale: locale, arguments: args)
    }

    static func f(_ format: String, in language: String, _ args: CVarArg...) -> String {
        String(format: tr(format, in: language), locale: locale(for: language), arguments: args)
    }

    /// The language a message is written in, "cs" or "en", nil when it can't be
    /// told (a number, a name). Czech letters say Czech; otherwise the common
    /// words of each language, as people write to the coach without diacritics too.
    static func written(_ text: String) -> String? {
        let t = text.lowercased()
        if t.range(of: "[ěščřžýáíéůúňťď]", options: .regularExpression) != nil { return "cs" }
        let words = t.split { !$0.isLetter }.map(String.init)
        let cs = words.filter(czechWords.contains).count, en = words.filter(englishWords.contains).count
        return cs == en ? nil : cs > en ? "cs" : "en"
    }
    private static let czechWords: Set<String> = ["jak", "mam", "co", "proc", "dnes", "zitra", "jsem", "muzu", "je", "se", "na", "mi", "ale", "uz", "bych", "nebo", "kdy", "kolik", "trenink", "vcera", "jo", "ne", "dobre", "dik", "diky"]
    private static let englishWords: Set<String> = ["the", "what", "how", "should", "i", "my", "can", "today", "is", "do", "why", "and", "it", "me", "you", "tomorrow", "yesterday", "workout", "when", "feel", "thanks", "yes", "no", "ok"]

    /// A text with a count, in the form the count asks for: L10n.plural("%lld dní", 5)
    /// is "5 dní" (1 den, 2 dny) and in English "5 days". Each language's forms live
    /// in its Plurals.stringsdict (Czech one, few and other; the others one and other),
    /// keyed by the Czech text for five. The arguments go in the key's order.
    static func plural(_ key: String, _ args: CVarArg...) -> String {
        let format = (added[language] ?? (isEnglish ? english : czech))?.localizedString(forKey: key, value: key, table: "Plurals") ?? key
        return String(format: format, locale: locale, arguments: args)
    }
}

extension StringProtocol {
    /// A word put inside a sentence, without its capital: "Voda" → "voda".
    /// German keeps it, its nouns are written with one.
    var inSentence: String { L10n.language == "de" ? String(self) : lowercased(with: L10n.locale) }
    /// A word on its own, with a capital: "volno" → "Volno".
    var sentenceStart: String { prefix(1).uppercased(with: L10n.locale) + dropFirst() }
}

extension Text {
    /// Text(title) with a String in a variable shows it in the app's language.
    /// Literals keep using LocalizedStringKey (the environment's locale).
    @_disfavoredOverload
    init(_ content: String) {
        self.init(verbatim: L10n.tr(content))
    }
}
