import SwiftUI

/// The top of Today (1.2 concept): "Good morning, Petr." over the drawn
/// landscape, the weather and the athlete's status on the right.
struct TodayGreeting: View {
    @Environment(AppModel.self) private var model
    @AppStorage(AppModel.displayNameKey) private var shownName = ""
    @AppStorage(AvatarStore.nameKey) private var accountName = ""
    let weather: TodaySnapshot.Weather?
    /// In half of a wide window the picture is a card, not the page's whole width.
    var wide = false

    /// The veil's colour is the sky's own, so the words read over the hills.
    private static let sky = Color(light: 0xDFEFE7, dark: 0x162921)

    var body: some View {
        TimelineView(.everyMinute) { context in
            content(hour: model.demo ? 9 : Calendar.current.component(.hour, from: context.date))
        }
    }

    private func content(hour: Int) -> some View {
        let name = model.demo ? "Alex" : Self.firstName(shownName.nilIfBlank ?? accountName)
        return HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: -2) {
                Text(verbatim: Self.greeting(hour: hour) + (name == nil ? "." : ","))
                    .font(Typo.heading(38, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .lineLimit(2).minimumScaleFactor(0.7)
                if let name {
                    Text(verbatim: name + ".")
                        .font(Typo.sentenceItalic(38, relativeTo: .largeTitle)).foregroundStyle(Self.nameColor)
                        .lineLimit(1).minimumScaleFactor(0.6)
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            AthleteStatusRow { WeatherCapsule(weather: weather) }
                // First to get its width, so an injury's long note is cut at its own limit.
                .layoutPriority(1)
                .dynamicTypeSize(...DynamicTypeSize.denseCap)
        }
        .padding(.top, 14)
        .padding(.bottom, 34)
        .frame(minHeight: 158, alignment: .top)
        .background {
            Landscape(tone: .mint, band: 62...235)
                .overlay(LinearGradient(stops: [.init(color: Self.sky.opacity(0.62), location: 0), .init(color: Self.sky.opacity(0), location: 0.74)],
                                        startPoint: .leading, endPoint: .trailing))
                // Out of the page's own mint at the top, into its paper at the foot.
                .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.3),
                                             .init(color: .black, location: 0.76), .init(color: .clear, location: 1)],
                                     startPoint: .top, endPoint: .bottom))
                .clipShape(RoundedRectangle(cornerRadius: wide ? 22 : 0, style: .continuous))
                .padding(.horizontal, wide ? 0 : -PageGrid.margin)
        }
    }

    /// A deeper green than the tab's: it stands on the green hills.
    private static let nameColor = Color(light: 0x14543F, dark: 0x9BEBCD)

    static func greeting(hour: Int) -> String {
        switch hour {
        case 4..<12: return L10n.tr("Dobré ráno")
        case 12..<18: return L10n.tr("Dobré odpoledne")
        default: return L10n.tr("Dobrý večer")
        }
    }

    /// "Petr Novák" → "Petr"; nil without a name or with an e-mail in its place.
    static func firstName(_ name: String) -> String? {
        guard let first = name.split(whereSeparator: \.isWhitespace).first, !first.contains("@") else { return nil }
        return String(first)
    }
}

// The top of Today in the redesign (part D, concept 01-dnes a-hlavni): the
// line under the readiness, the weather capsule at the right edge of the
// readiness row, the morning question and the three dials.

extension ReadinessText {
    /// The line under the readiness number (D-DNES-2, Petr's step 3 decision 1):
    /// what the numbers say, never what to do; that stays in the coach's card.
    /// One key from the server (src/day-verdict.js NUMBERS_LINE_KEYS).
    static func numbersLine(_ key: String?, off: [String]? = nil) -> String? {
        // Green with a part off (sleep under its usual range) names it too:
        // "in your usual range or better" was false then (review 2026-11-25).
        if key == "hard" || key == "steady" || key == "easy", let named = offLine(off ?? []) { return named }
        switch key {
        // Descriptive only (improvement pass 2026-11-20): "support a hard
        // workout" read as advice and said the opposite of the coach's card
        // after a finished workout.
        case "hard": return L10n.tr("Tvoje čísla jsou v obvyklém rozmezí nebo lepší")
        case "steady": return L10n.tr("Některá tvoje čísla jsou pod obvyklým rozmezím")
        case "easy": return L10n.tr("Tvoje čísla jsou pod obvyklým rozmezím")
        case "signs": return L10n.tr("Teplota nebo dech jsou nad tvým obvyklým rozmezím")
        case "usual": return L10n.tr("Tvoje čísla jsou v obvyklém rozmezí")
        case "paused": return L10n.tr("Trénink je dnes pozastavený")
        default: return nil
        }
    }

    /// The zone's word before the line, always relative to the athlete's own
    /// usual (MDR check 2026-11-28): "Good." / "Lower than usual." / "Low for
    /// you today."; none with signs or a pause, so nothing reads as a verdict on them.
    static func verdictWord(_ zone: String?, key: String?) -> (String, Color)? {
        guard key != "signs", key != "paused", let color = pill(zone)?.1 else { return nil }
        switch zone {
        case "green": return (L10n.tr("Dobrá."), color)
        case "yellow": return (L10n.tr("Nižší než obvykle."), color)
        case "red": return (L10n.tr("Nízká na tvé poměry."), color)
        default: return nil
        }
    }

    /// What the numbers say ("Short sleep"); another day has none (the numbers line is today's).
    private static func rest(_ key: String?, off: [String]?) -> String? {
        key == "hard" || key == "usual" ? offLine(off ?? []) ?? L10n.tr("V obvyklém rozmezí") : numbersLine(key, off: off)
    }

    /// Everything as usual: said in the card's half, no line under it.
    private static func plain(_ key: String?, off: [String]?) -> Bool {
        (key == "hard" || key == "usual") && offLine(off ?? []) == nil
    }

    /// The few words under the number on Today's card: "In your usual range",
    /// else the zone's word ("Lower than usual"); nil with signs or a pause.
    static func shortWord(_ zone: String?, key: String?, off: [String]?) -> String? {
        if plain(key, off: off), zone == "green" { return L10n.tr("V obvyklém rozmezí") }
        return verdictWord(zone, key: key).map { $0.0.hasSuffix(".") ? String($0.0.dropLast()) : $0.0 }
    }

    /// What the numbers say, on the card's own line; nil on a usual day.
    static func noteLine(_ key: String?, off: [String]?) -> String? {
        plain(key, off: off) ? nil : rest(key, off: off)
    }

    /// A green, yellow or red line names what is off (p7, Petr 2026-11-23): "Short
    /// sleep and a high resting heart rate". Nil when nothing is named.
    static func offLine(_ off: [String]) -> String? {
        let parts = off.compactMap { key -> String? in
            switch key {
            case "sleep": return L10n.tr("krátký spánek")
            case "hrv": return L10n.tr("nízká HRV")
            case "restingHR": return L10n.tr("vysoký klidový tep")
            default: return nil
            }
        }
        guard let first = parts.first else { return nil }
        let joined = parts.count == 1 ? first
            : parts.dropLast().joined(separator: ", ") + " " + L10n.tr("a") + " " + parts[parts.count - 1]
        return Fmt.capitalized(joined)
    }
}

/// The weather at the right edge of the readiness row (Petr 2026-11-13, weather
/// concept round 2): today's symbol in Apple's colours and the temperature. A
/// tap opens the forecast; without a place only a location symbol, which opens
/// the choice of it. The status stands left of it.
struct WeatherCapsule: View {
    let weather: TodaySnapshot.Weather?
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            HStack(spacing: 5) {
                if let weather {
                    Image(systemName: WeatherText.symbol(weather.now?.code ?? weather.code, night: WeatherText.isNight(weather)))
                        .symbolRenderingMode(.multicolor)
                        .scaledFont(14, weight: .semibold, cap: .denseCap)
                    Text(verbatim: WeatherText.degrees(weather.now?.temp ?? weather.max))
                        .font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
                        .monospacedDigit()
                        .fixedSize()
                } else {
                    Image(systemName: "location.fill")
                        .scaledFont(11, weight: .semibold, cap: .denseCap)
                        .foregroundStyle(Palette.secondary)
                }
            }
            .padding(.horizontal, 10)
            .frame(minHeight: 34)
            // It sits on the landscape (TodayGreeting).
            .background(Palette.card.opacity(0.86), in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .tapTarget(width: 34, height: 34)
        .accessibilityLabel(Text(verbatim: spoken))
        .accessibilityHint(Text(verbatim: L10n.tr(weather == nil ? "Vybere místo pro počasí" : "Otevře předpověď")))
        .accessibilityIdentifier("today-weather.capsule")
        .sheet(isPresented: $open) { WeatherSheet(weather: weather) }
    }

    /// "Weather, 9°, rain", or "Add weather" without a place.
    private var spoken: String {
        guard let weather else { return L10n.tr("Přidat počasí") }
        return [L10n.tr("Počasí"), WeatherText.degrees(weather.now?.temp ?? weather.max), WeatherText.description(weather.now?.code ?? weather.code)]
            .compactMap { $0 }.joined(separator: ", ")
    }
}

/// "How do you feel today?" under the readiness, for today only (concept
/// g-ranni-otazka; S3 QA-2): the answer never changes the readiness, the coach
/// keeps it for the day. After an answer one row stays: the answer, what happens
/// with it and Change, which opens the three options again. The ✕ hides the
/// question for that day. It works with the Journal off.
struct TodayMorningQuestion: View {
    @Environment(AppModel.self) private var model
    let date: String
    let feeling: String?
    /// The day the ✕ was tapped: the question stays away for that day.
    @AppStorage("today.morning-question.closed") private var closedOn = ""
    @State private var chosen: String?
    @State private var saving = false
    @State private var answers = 0
    /// Change was tapped: the options again, with the answer marked.
    @State private var changing = false

    struct Option: Identifiable {
        let id: String
        let label: String
    }

    static let options = [Option(id: "fresh", label: "Svěží"), Option(id: "normal", label: "Normál"), Option(id: "tired", label: "Unavený")]

    /// Shown while unanswered and not closed for the day.
    static func shows(feeling: String?, closedOn: String, date: String) -> Bool {
        feeling == nil && closedOn != date
    }

    /// The answer the row shows; nil without one and for Sick from the Journal.
    static func answered(_ feeling: String?) -> Option? {
        options.first { $0.id == feeling }
    }

    /// What happens with the answer. Tired is one of the rules' reasons to hold
    /// back (src/morning-advice.js), with the AI or without it; Fresh and Normal
    /// only reach the coach, so without the consent they are just saved.
    static func use(_ feeling: String, aiAllowed: Bool?) -> String {
        if feeling == "tired" { return L10n.tr("Počítá se do dnešní rady") }
        return L10n.tr(aiAllowed == true ? "Kouč o tom ví" : "Uloženo pro dnešek")
    }

    var body: some View {
        // Stays in place while empty, so an answer from elsewhere brings the row.
        VStack(spacing: 0) {
            if let answer = Self.answered(chosen ?? feeling), !changing {
                row(answer).padding(.top, 20)
            } else if changing || Self.shows(feeling: chosen ?? feeling, closedOn: closedOn, date: date) {
                card.padding(.top, 20)
            }
        }
        .onChange(of: feeling) { _, _ in if !saving { chosen = nil } }
        .sensoryFeedback(.impact(weight: .light), trigger: answers)
    }

    private func row(_ answer: Option) -> some View {
        HStack(spacing: 12) {
            // Side by side, under each other when the text is large.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    words(answer)
                    Spacer(minLength: 0)
                }
                VStack(alignment: .leading, spacing: 2) { words(answer) }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 10)
            }
            Button { withMotion(.snappy) { changing = true } } label: {
                Text("Změnit").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.green)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(saving)
            .accessibilityIdentifier("today.morning-question.change")
        }
        .padding(.horizontal, 16).padding(.vertical, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("today.morning-answer")
    }

    @ViewBuilder private func words(_ answer: Option) -> some View {
        Text(L10n.tr(answer.label)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
        Text(verbatim: Self.use(answer.id, aiAllowed: AIUse.shared.allowed)).font(Typo.caption).foregroundStyle(Palette.muted)
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center) {
                Text("Jak se dnes cítíš?").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                Button { withMotion(.snappy) { if changing { changing = false } else { closedOn = date } } } label: {
                    Image(systemName: "xmark").scaledFont(12, weight: .semibold).foregroundStyle(Palette.muted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.vertical, -12).padding(.trailing, -12)
                .accessibilityLabel("Zavřít")
                .accessibilityIdentifier("today.morning-question.close")
            }
            HStack(spacing: 8) {
                ForEach(Self.options) { option in
                    let on = (chosen ?? feeling) == option.id
                    Button { Task { await choose(option.id) } } label: {
                        Text(L10n.tr(option.label))
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(on ? Palette.onButton : Palette.ink)
                            .lineLimit(1).minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity).frame(minHeight: 44)
                            .background(on ? Palette.button : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(saving)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .accessibilityIdentifier("today.morning-question")
    }

    private func choose(_ id: String) async {
        // The answer it already has: nothing to save.
        guard id != (chosen ?? feeling) else { return withMotion(.snappy) { changing = false } }
        let before = chosen
        withMotion(.snappy) { chosen = id; changing = false }
        saving = true
        answers += 1
        defer { saving = false }
        do {
            try await model.setMorningCheckin(id)
        } catch {
            chosen = before
            model.notice = error.localizedDescription
        }
    }
}

/// Sleep, Strain and HRV under the readiness as the Health dials (concept
/// a-hlavni point 4): the usual range or the target as the band, the dot is
/// today, and one short line with numbers under each. Without a watch or ring
/// the steps take HRV's place (audit 14.2).
struct TodayDials: View {
    @Environment(AppModel.self) private var model
    let today: TodaySnapshot
    @ScaledMetric(relativeTo: .body) private var dial: CGFloat = 76

    struct Cell {
        var value: Double?
        var scale: ClosedRange<Double>
        var band: ClosedRange<Double>?
        var number: String
        var unit: String?
        var note: String?
        var color: Color = Palette.muted
        var spokenValue: String? = nil
        /// What VoiceOver reads instead of the note (the gap the colour shows).
        var spokenNote: String? = nil
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                RouteLink(route: .sleep, bare: true) { cell("Spánek", sleep) }
                Divider().overlay(Palette.hairline)
                RouteLink(route: .strain, bare: true) { cell("Námaha", strain) }
                Divider().overlay(Palette.hairline)
                if model.noWearable {
                    RouteLink(route: .steps, bare: true) { cell("Kroky", steps) }
                } else {
                    RouteLink(route: .metric(.hrv), bare: true) { cell("HRV", hrv) }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            if today.unavailable?.contains("health") == true {
                Divider().overlay(Palette.hairline)
                PartUnavailableNote(text: "Data ze zdraví se teď nepodařilo načíst")
            } else if sleepFailed {
                Divider().overlay(Palette.hairline)
                PartUnavailableNote(text: "Spánek se teď nepodařilo načíst")
            }
        }
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
        .accessibilityIdentifier("today.dials")
    }

    private var sleepFailed: Bool { today.unavailable?.contains("sleep") == true && today.sleep?.minutes == nil }

    /// "6 h 54 min" (Fmt.duration); a whole hour is "7 h", as in the
    /// concept's "6 min short of 7 h".
    nonisolated static func length(_ minutes: Double?) -> String {
        guard let minutes else { return "–" }
        return Fmt.duration(Int(minutes.rounded()))
    }

    /// The night against its need: "of 7 h needed", green at the need, neutral
    /// down to 90 % of it, amber below, red under three quarters (as on the watch).
    /// 90 % is where the server names the sleep under the readiness line
    /// (day-verdict.js sleepBelowUsual) and Readiness starts to take points, so
    /// the dial and the line never disagree between 85 and 89 % (audit T3).
    var sleep: Cell {
        let minutes = sleepFailed ? nil : today.sleep?.minutes
        guard let minutes else { return Cell(value: nil, scale: 0...480, number: "–") }
        let spoken = Fmt.hoursMinutesSpoken(minutes)
        // In the dial "4 h 23" with a small "min" below, as "ms" under the HRV (Petr 2026-11-23).
        let dial = Fmt.durationParts(Int(minutes.rounded()))
        guard let need = today.sleep?.need, need > 0 else {
            return Cell(value: minutes, scale: 0...max(540, minutes), number: dial.number, unit: dial.unit, spokenValue: spoken)
        }
        let n = Double(need), gap = Int((n - minutes).rounded())
        // A line under the dial, so the whole length (Petr 2026-11-23: "of 8 h 58 min needed").
        let needText = Fmt.duration(Int(n.rounded()))
        // Under the need "of 8 h 58 min needed", read with the dial as "4 h 23 of 8 h 58 min"
        // like Strain's "1.6 of 21" (Petr 2026-11-23: a gap and a need in one line
        // read as two lengths); over it the gap stays. VoiceOver says the gap.
        let gapText = gap > 0 ? L10n.f("o %@ méně než %@", Fmt.duration(gap), needText)
            : gap < 0 ? L10n.f("o %@ víc než %@", Fmt.duration(-gap), needText)
            : L10n.f("přesně %@", needText)
        return Cell(value: minutes, scale: 0...max(n * 1.3, minutes), band: n...(n + 60), number: dial.number, unit: dial.unit,
                    note: gap > 0 ? L10n.f("z potřebných %@", needText) : gapText, color: minutes >= n ? Palette.green : minutes >= n * 0.9 ? Palette.muted : minutes >= n * 0.75 ? Palette.amber : Palette.red,
                    spokenValue: spoken, spokenNote: gapText)
    }

    /// The day's strain adding up against today's target: "target 11 to 14".
    var strain: Cell {
        let score = today.strain.score
        guard let t = today.strain.target else {
            return Cell(value: score, scale: 0...21, number: Fmt.decimal(score), unit: L10n.tr("z 21"),
                        note: today.strain.planned.map { L10n.f("plán ~%@", Fmt.decimal($0)) })
        }
        let color: Color = score.map { RangeBar.side($0, t.low, t.high) == 0 ? Palette.green : $0 > t.high ? Palette.amber : Palette.muted } ?? Palette.muted
        return Cell(value: score, scale: 0...21, band: t.low...max(t.low, t.high), number: Fmt.decimal(score), unit: L10n.tr("z 21"),
                    note: (score ?? 0) > t.high
                        // Against the shown "11", not 11.1: 13.5 is 2.5 over it (617 C11).
                        ? L10n.f("%@ nad cílem %@ až %@", Fmt.decimal(max(0, (score ?? 0) - t.high.rounded())), Fmt.int(t.low), Fmt.int(t.high))
                        : L10n.f("cíl %@ až %@", Fmt.int(t.low), Fmt.int(t.high)), color: color)
    }

    /// HRV against the usual range: "usual 60 to 74"; before the range, the change from the baseline.
    var hrv: Cell {
        guard let value = today.hrv?.value else { return Cell(value: nil, scale: 0...100, number: "–", unit: "ms") }
        if let low = today.hrv?.low, let high = today.hrv?.high, high > low {
            let pad = (high - low) * 1.2
            return Cell(value: value, scale: max(0, min(low - pad, value - 5))...max(high + pad, value + 5), band: low...high, number: Fmt.int(value), unit: "ms",
                        note: L10n.f("obvykle %@ až %@", Fmt.int(low), Fmt.int(high)), color: RangeBar.color(value, low, high, worseAbove: false))
        }
        guard let base = today.hrv?.baseline else { return Cell(value: nil, scale: 0...100, number: Fmt.int(value), unit: "ms", note: L10n.tr("Zatím bez obvyklého rozmezí")) }
        let d = (value - base).rounded()
        return Cell(value: nil, scale: 0...100, number: Fmt.int(value), unit: "ms",
                    note: (d >= 0 ? "↑ " : "↓ ") + Fmt.int(abs(d)) + " ms", color: d >= 0 ? Palette.green : Palette.rust)
    }

    /// Without a watch or ring: the day's steps against their goal.
    var steps: Cell {
        let value = today.steps.today
        guard today.steps.goal > 0 else { return Cell(value: nil, scale: 0...10000, number: Fmt.int(value)) }
        let goal = Double(today.steps.goal)
        return Cell(value: value, scale: 0...max(goal * 1.2, value ?? 0), band: goal...max(goal, goal * 1.2), number: Fmt.int(value),
                    note: L10n.f("cíl %@", Fmt.int(goal)), color: (value ?? 0) >= goal ? Palette.green : Palette.muted)
    }

    private func cell(_ title: String, _ c: Cell) -> some View {
        VStack(spacing: 6) {
            // Concept D (Petr 2026-11-20, "no colours"): the usual range or the
            // target in green, the dot in the value's state, no ink fill.
            RangeDial(value: c.value, scale: c.scale, band: c.band, bandColor: Palette.green.opacity(0.85),
                      dotColor: c.color == Palette.muted ? Palette.ink.opacity(0.45) : c.color, size: min(dial, 96), lineWidth: 6) {
                VStack(spacing: 0) {
                    // "10 000" at a large text size shrinks inside the ring (redesign review 16).
                    Text(verbatim: c.number).font(Typo.number(22)).foregroundStyle(Palette.ink)
                        .lineLimit(1).minimumScaleFactor(0.4)
                    if let unit = c.unit, c.number != "–" {
                        Text(verbatim: unit).font(Typo.tiny).foregroundStyle(Palette.muted)
                    }
                }
            }
            .accessibilityHidden(true)
            Text(L10n.tr(title)).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.8)
            Text(verbatim: c.note ?? " ").font(Typo.tiny.weight(.medium)).foregroundStyle(c.color)
                .multilineTextAlignment(.center)
                .lineLimit(2).minimumScaleFactor(0.85)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 6).padding(.vertical, 14)
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: [L10n.tr(title), c.spokenValue ?? [c.number, c.unit].compactMap { $0 }.joined(separator: " "), c.spokenNote ?? c.note].compactMap { $0 }.joined(separator: ", ")))
    }
}
