import SwiftUI

/// The watch's own look (Shared/Palette.swift is the iPhone's, with UIKit):
/// the dark palette's colours on black, Instrument Serif for numbers and
/// titles, Newsreader for sentences, a coloured glow at the top of each page.
@MainActor
enum W {
    static let ink = Color(hex: 0xECEAE6)
    static let secondary = Color(hex: 0xD9D6D0)
    static let muted = Color(hex: 0x9AA39F)
    static let dim = Color(hex: 0x5C6063)
    static let track = Color(hex: 0x2A2C2E)
    static let disc = Color(hex: 0x121314)
    static let tile = Color.white.opacity(0.07)

    /// The state colours (Palette.Status, Shared/StatusHex.swift), dark.
    static let green = Color(hex: StatusHex.good.dark)
    static let amber = Color(hex: StatusHex.warn.dark)
    static let indigo = Color(hex: 0xA5A1FF)
    static let pink = Color(hex: 0xF59BB0)
    static let red = Color(hex: StatusHex.bad.dark)
    /// Palette.rust (dark): a carbs limit passed.
    static let rust = Color(hex: 0xF0907A)
    /// The iPhone's dark macro and water colours (Shared/Palette.swift).
    static let carbs = Color(hex: 0xFFC274)
    static let protein = Color(hex: 0x83C7FF)
    static let fat = Color(hex: 0xB3A1FF)
    static let blue = Color(hex: 0x7CC3F0)

    /// The glow at the top of a page, one per part of the day.
    enum Glow {
        static let readiness = Color(hex: 0x163A2E)
        static let sleep = Color(hex: 0x262556)
        static let restingHR = Color(hex: 0x3D1D2A)
        static let strain = Color(hex: 0x3A2A17)
        /// Mint, Food's tint as on the iPhone (rose until 1.2).
        static let food = Color(hex: 0x1B3735)
        /// Indigo, the coach's colour as on the iPhone (watch audit D4).
        static let coach = Color(hex: 0x25233F)
    }

    /// A shape style, for containerBackground: the colour fades into black.
    static func glow(_ color: Color) -> RadialGradient {
        RadialGradient(colors: [color, .black], center: UnitPoint(x: 0.5, y: -0.05), startRadius: 0, endRadius: 150)
    }

    static func zoneColor(_ zone: String?) -> Color {
        switch zone {
        case "yellow": amber
        case "red": red
        default: green
        }
    }

    /// The zone in a word, as the first page's pill: the colour never alone.
    /// The numbers against their usual range, as the iPhone's verdict, not
    /// high, moderate or low (Petr 2026-11-26, watch review decision 5).
    static func zoneWord(_ zone: String?) -> String? {
        switch zone {
        case "green": tr("obvyklé", "usual")
        case "yellow": tr("část pod", "some below")
        case "red": tr("pod obvyklým", "below usual")
        default: nil
        }
    }

    /// Bold Text (Settings → Accessibility): the serifs don't thicken by
    /// themselves, so with it on they become the system serif, heavier
    /// (watch audit D1). Set by WatchRoot from its environment.
    nonisolated(unsafe) static var boldText = false

    /// The big numbers keep their size, so they fit the screen at any text size.
    static func serif(_ size: CGFloat) -> Font {
        boldText ? .system(size: size, weight: .semibold, design: .serif) : .custom("InstrumentSerif-Regular", size: size)
    }
    /// The coach's first sentence.
    static func serifItalic(_ size: CGFloat) -> Font {
        boldText ? .system(size: size, weight: .semibold, design: .serif).italic() : .custom("InstrumentSerif-Italic", size: size)
    }
    /// Reading text grows with the wearer's text size, never under 12 pt (Today audit 17).
    static func news(_ size: CGFloat) -> Font {
        boldText ? .system(size: max(size, 12), weight: .medium, design: .serif) : .custom("Newsreader-Regular", size: max(size, 12), relativeTo: .body)
    }
    /// Numbers in tiles, cards and small rings: the serif only for a page's
    /// main number (24 pt and up), as its thin "1" read "111" as "lll" (watch
    /// audit D1); the complications' rounded face.
    static func digits(_ size: CGFloat) -> Font { .system(size: size, weight: .semibold, design: .rounded).monospacedDigit() }

    // MARK: Language

    /// The iPhone app's language; the watch's own until the first snapshot.
    static var english: Bool {
        if let language = WatchStore.shared.snapshot?.language { return language == "en" }
        let first = Locale.preferredLanguages.first?.lowercased() ?? ""
        return !(first.hasPrefix("cs") || first.hasPrefix("sk"))
    }

    static func tr(_ czech: String, _ english: String) -> String { self.english ? english : czech }

    /// The app's language with the watch's own region (as L10n.locale on the iPhone).
    static var locale: Locale { english ? englishLocale : czechLocale }
    private static let englishLocale = Locale(identifier: "en_" + (Locale.current.region?.identifier ?? "US"))
    private static let czechLocale = Locale(identifier: "cs_" + (Locale.current.region?.identifier == "SK" ? "SK" : "CZ"))

    /// "4 hours 45 minutes" for VoiceOver, where "4:45" reads as a time of day.
    static func spoken(seconds: Double) -> String {
        let formatter = DateComponentsFormatter()
        formatter.unitsStyle = .full
        formatter.allowedUnits = seconds >= 3600 ? [.hour, .minute] : seconds >= 60 ? [.minute, .second] : [.second]
        var calendar = Calendar.current
        calendar.locale = locale
        formatter.calendar = calendar
        return formatter.string(from: max(0, seconds)) ?? ""
    }

    // MARK: Numbers

    /// Made once per language and format: a formatter costs more than the text.
    private static var numbers: [String: NumberFormatter] = [:]
    private static var dates: [String: DateFormatter] = [:]

    static func number(_ value: Double, digits: Int = 0) -> String {
        let id = "\(english)\(digits)"
        let formatter = numbers[id] ?? {
            let formatter = NumberFormatter()
            formatter.locale = locale
            formatter.numberStyle = .decimal
            formatter.minimumFractionDigits = digits
            formatter.maximumFractionDigits = digits
            numbers[id] = formatter
            return formatter
        }()
        return formatter.string(from: NSNumber(value: value)) ?? "\(value)"
    }

    /// A date formatter in the app's language, or a fixed one with `posix`.
    static func dateFormatter(_ format: String, posix: Bool = false) -> DateFormatter {
        let id = (posix ? "posix" : "\(english)") + format
        if let formatter = dates[id] { return formatter }
        let formatter = DateFormatter()
        if posix {
            formatter.calendar = Calendar(identifier: .gregorian)
            formatter.locale = Locale(identifier: "en_US_POSIX")
        } else {
            formatter.locale = locale
        }
        formatter.dateFormat = format
        dates[id] = formatter
        return formatter
    }

    // MARK: Units

    /// Settings → Units on the iPhone, sent with Today.
    static var imperial: Bool { WatchStore.shared.snapshot?.imperial ?? false }
    private static let poundsPerKg = 2.2046226218
    private static let mlPerFluidOunce = 29.5735295625

    static var weightUnit: String { imperial ? "lb" : "kg" }
    static func weight(_ kg: Double) -> Double { imperial ? (kg * poundsPerKg).rounded() : kg }
    static func kg(_ shown: Double) -> Double { imperial ? shown / poundsPerKg : shown }
    /// The crown's step: 0.5 kg or 1 lb.
    static var weightStep: Double { imperial ? 1 : 0.5 }

    /// "1,2 l", "1.2 L" or "41 fl oz": litres as the iPhone writes them in each language.
    static func water(_ ml: Double) -> String {
        imperial ? number(ml / mlPerFluidOunce) + " fl oz" : number(ml / 1000, digits: 1) + " " + waterUnit
    }

    static var waterUnit: String { imperial ? "fl oz" : english ? "L" : "l" }

    /// The Czech word for a count: 1 série, 2 až 4 série, 0 or 5 and more sérií.
    nonisolated static func czech(_ count: Int, _ one: String, _ few: String, _ many: String) -> String {
        "\(count) " + (count == 1 ? one : (2...4).contains(count) ? few : many)
    }

    /// A glass of a drink: "200 ml" or "7 fl oz".
    static func glass(_ ml: Int) -> String {
        imperial ? number(Double(ml) / mlPerFluidOunce) + " fl oz" : "\(ml) ml"
    }

    /// A glass: 250 ml or 8 fl oz.
    static var glassMl: Int { imperial ? Int((8 * mlPerFluidOunce).rounded()) : 250 }
    static var glassText: String { imperial ? "+8 fl oz" : "+250 ml" }

    /// 432 minutes as "7:12".
    static func clock(minutes: Double) -> String {
        let m = Int(minutes.rounded())
        return "\(m / 60):" + String(format: "%02d", m % 60)
    }

    /// 432 minutes as "7 h 12 min", 45 as "45 min", 540 as "9 h": durations
    /// read so everywhere, in both languages (Petr 2026-11-23).
    nonisolated static func duration(minutes: Double) -> String {
        let m = Int(minutes.rounded())
        if m < 60 { return "\(m) min" }
        return m % 60 == 0 ? "\(m / 60) h" : "\(m / 60) h \(m % 60) min"
    }

    /// A run's pace in the user's unit: ("4:20", "/km"), or per mile in imperial.
    static func runPace(_ secondsPerKm: Double) -> (value: String, unit: String) {
        let s = Int((imperial ? secondsPerKm * 1.609344 : secondsPerKm).rounded())
        return ("\(s / 60):" + String(format: "%02d", s % 60), imperial ? "/mi" : "/km")
    }

    static func minutesChange(_ value: Double) -> String {
        let m = Int(value.rounded())
        let sign = m > 0 ? "+" : m < 0 ? "−" : ""
        let a = abs(m)
        if a >= 60 { return sign + "\(a / 60):" + String(format: "%02d", a % 60) }
        return sign + "\(a) min"
    }

    /// An axis date: "28 Sep" / "28. 9.", or the month alone over 90 days.
    static func axisDate(_ date: Date, month: Bool) -> String {
        return dateFormatter(month ? "LLL" : (english ? "d MMM" : "d. M.")).string(from: date)
    }

    static func weekday(_ date: Date) -> String {
        return dateFormatter("EEE").string(from: date)
    }

    /// "2026-10-31" as a date at noon (no day shifts across time zones).
    static func day(_ text: String) -> Date? {
        dateFormatter("yyyy-MM-dd HH", posix: true).date(from: text + " 12")
    }

    /// "sobota", "Saturday".
    static func dayName(_ text: String) -> String {
        guard let date = day(text) else { return text }
        return dateFormatter("EEEE").string(from: date)
    }

    /// "dnes", "zítra" or the day's name ("sobota"), as a workout's detail says when it is.
    static func relativeDay(_ text: String) -> String {
        let today = WatchStore.localDate(Date())
        let tomorrow = WatchStore.localDate(Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date())
        return text == today ? tr("dnes", "today") : text == tomorrow ? tr("zítra", "tomorrow") : dayName(text)
    }

    /// "pá", "Fri".
    static func dayShort(_ text: String) -> String {
        guard let date = day(text) else { return text }
        return dateFormatter("EEE").string(from: date)
    }

    /// The day's letter under its dot: "P Ú S Č P S N", "M T W T F S S".
    static func dayLetter(_ text: String) -> String {
        guard let date = day(text) else { return "" }
        let weekday = Calendar(identifier: .gregorian).component(.weekday, from: date)
        let letters = english ? ["S", "M", "T", "W", "T", "F", "S"] : ["N", "P", "Ú", "S", "Č", "P", "S"]
        return letters[(weekday - 1) % 7]
    }

    /// "07:30" as "7:30".
    static func clockText(_ time: String) -> String {
        let t = time.count > 5 ? String(time.prefix(5)) : time
        return t.hasPrefix("0") && t.count == 5 ? String(t.dropFirst()) : t
    }

    /// The sport's SF Symbol, as on the iPhone (SportIcon).
    static func sportSymbol(_ sport: String) -> String {
        switch sport {
        case "ride": "bicycle"
        case "run": "figure.run"
        case "strength", "gym": "dumbbell.fill"
        case "swim": "figure.pool.swim"
        case "walk": "figure.walk"
        case "stretch": "figure.flexibility"
        default: "figure.mixed.cardio"
        }
    }
}

extension View {
    /// Double Tap (watchOS 11): the screen's one main button (watch audit B3).
    /// Never on pages paged by the crown, where it would turn the page.
    @ViewBuilder func doubleTap() -> some View {
        if #available(watchOS 11.0, *) {
            handGestureShortcut(.primaryAction)
        } else {
            self
        }
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// The segmented ring of every Aurin watch screen: ten arcs over three
/// quarters of a circle on a dark disc, lit up to `fraction`.
struct Ring<Content: View>: View {
    let fraction: Double
    let color: Color
    var size: CGFloat = 94
    /// The normal or the target as a share of the ring: a thin line outside
    /// its segments, as under the Day complication's steps (watch audit C3).
    var goal: ClosedRange<Double>? = nil
    @ViewBuilder var content: Content

    var body: some View {
        let marked = (0..<10).filter { goal?.contains((Double($0) + 0.5) / 10) == true }
        ZStack {
            Circle().fill(W.disc)
            ForEach(0..<10, id: \.self) { i in
                Arc(start: 135 + Double(i) * 27 + 2, end: 135 + Double(i) * 27 + 25)
                    .stroke(i < Int((fraction * 10).rounded()) ? color : W.track,
                            style: StrokeStyle(lineWidth: size * 0.08, lineCap: .butt))
                    .frame(width: size * 0.8, height: size * 0.8)
            }
            if let first = marked.first, let last = marked.last {
                Arc(start: 135 + Double(first) * 27 + 2, end: 135 + Double(last) * 27 + 25)
                    .stroke(Color.white.opacity(0.6), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                    .frame(width: size * 0.97, height: size * 0.97)
            }
            VStack(spacing: 1) { content }
        }
        .frame(width: size, height: size)
    }

    private struct Arc: Shape {
        let start: Double
        let end: Double

        func path(in rect: CGRect) -> Path {
            var path = Path()
            path.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: rect.width / 2,
                        startAngle: .degrees(start), endAngle: .degrees(end), clockwise: false)
            return path
        }
    }
}

/// The big number in a ring and its small label under it.
struct RingValue: View {
    let value: String
    let label: String
    let color: Color
    var size: CGFloat = 32
    /// What VoiceOver says for the value ("7 hours 12 minutes" for "7:12").
    var said: String? = nil

    var body: some View {
        VStack(spacing: 1) {
            text
        }
    }

    @ViewBuilder private var text: some View {
        Text(value)
            .font(W.serif(size))
            .foregroundStyle(W.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .accessibilityLabel(said ?? value)
        Text(label.uppercased())
            .watchFont(12, .semibold)
            .tracking(0.5)
            .foregroundStyle(color)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

/// The three tiles at the bottom of a page, all alike (watch audit C6: the
/// first one was highlighted for no reason).
struct Tiles: View {
    struct Item {
        let label: String
        let value: String
    }

    let items: [Item]

    var body: some View {
        HStack(spacing: 5) {
            ForEach(Array(items.prefix(3).enumerated()), id: \.offset) { _, item in
                VStack(spacing: 2) {
                    Text(item.value)
                        // Numbers rounded (watch audit D1), words ("short", "high") in the system font.
                        .font(item.value.contains(where: \.isLetter) ? .system(size: 13, weight: .semibold)
                              : W.digits(item.value.count < 4 ? 17 : 14))
                        .foregroundStyle(W.ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .frame(height: 20)
                    Text(item.label)
                        .watchFont(12, .semibold)
                        .foregroundStyle(W.secondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 44)
                .background(W.tile, in: RoundedRectangle(cornerRadius: 12))
                .overlay(alignment: .top) {
                    Rectangle()
                        .fill(W.dim)
                        .frame(height: 2)
                }
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(item.label + ", " + item.value)
            }
        }
    }
}

/// The three button roles, as on the iPhone (watch audit D2): the main one
/// white with black text, a secondary one the system's grey, one that ends
/// something grey with red text. System styles only, so watchOS 26 gives
/// them its Liquid Glass; green is left for a state (done, on target).
@MainActor
extension View {
    func mainButton() -> some View {
        buttonStyle(.borderedProminent).tint(W.ink)
    }

    func endButton() -> some View {
        buttonStyle(.bordered).foregroundStyle(W.red)
    }
}

/// Text in the watch app (Today audit 17): never under 12 pt, and growing
/// with the wearer's text size (Settings → Display & Brightness → Text Size).
struct WatchFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight
    private let design: Font.Design?

    init(size: CGFloat, weight: Font.Weight, design: Font.Design?) {
        _size = ScaledMetric(wrappedValue: max(size, 12), relativeTo: .body)
        self.weight = weight
        self.design = design
    }

    func body(content: Content) -> some View {
        content.font(.system(size: max(size, 12), weight: weight, design: design))
    }
}

extension View {
    func watchFont(_ size: CGFloat, _ weight: Font.Weight = .regular, design: Font.Design? = nil) -> some View {
        modifier(WatchFont(size: size, weight: weight, design: design))
    }
}
