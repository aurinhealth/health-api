import SwiftUI

/// The first page by 1.2 (Now and New approved by Petr 2026-12-31): the
/// iPhone's landscape over the whole display, "Readiness" with its number in
/// the serif, the usual range in a word, the hours until hard effort, and
/// Sleep, Strain and HRV as dials. The number opens what shaped it, each dial
/// its detail (the pages are in WatchRoot's navigationDestination); the alarm
/// sits at the top left, the coach's two lights at the top right. The day's
/// training has its own page one turn of the crown down.
///
/// Before today's numbers come (review 2026-11-02, point 6) it shows the last
/// day it has, greyed: "Getting today…" while the watch fetches them, "No
/// connection" only when that failed. Today without the night says "Waiting
/// for last night" with "–" for readiness, sleep and HRV (Today audit 20).
/// Always-On keeps only the number and its word, on black.
struct ReadinessHome: View {
    let s: WatchSnapshot
    /// Why `s` is not this morning's numbers; nil when it is.
    var stale: Stale? = nil
    @Environment(\.isLuminanceReduced) private var dimmed

    /// `s` is an older day's (greyed, its details closed).
    private var older: Bool { stale == .loading || stale == .failed }

    enum Page: Hashable {
        case why, sleep, restingHR, hrv, strain, alarm, coach
    }

    /// Whether a detail may open, from the dials and from a complication: an
    /// older day's would read as today's, and before last night comes HRV and
    /// resting HR would show the night before's (watch review 2026-11-25).
    static func canOpen(_ page: Page, _ s: WatchSnapshot, now: Date = WatchDemo.now) -> Bool {
        switch page {
        case .alarm, .coach: return true
        case .sleep, .strain: return s.date == WatchStore.localDate(now)
        case .why, .hrv, .restingHR: return s.date == WatchStore.localDate(now) && !s.awaitingNight
        }
    }

    enum Stale {
        /// The watch is getting today (from the iPhone or the server).
        case loading
        /// Neither the iPhone nor the server gave today.
        case failed
        /// Today came without last night (the wearable has not synced it yet).
        case night
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            heroLink
            Spacer(minLength: 2)
            if !dimmed {
                dials.disabled(older)
            }
        }
        .padding(.horizontal, W.small ? 4 : 6)
        // Clear of the alarm button above it.
        .padding(.top, 5)
        // A little into the room the system keeps free under the page.
        .padding(.bottom, W.small ? -5 : -8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .toolbar { corners }
        .watchBackground { WatchLand(sun: sun) }
    }

    /// Over the ridge on a morning in the usual range, half behind it on a
    /// worse one; none while the number is awaited.
    private var sun: (x: CGFloat, y: CGFloat, r: CGFloat)? {
        if stale == .night { return nil }
        if s.readiness == nil { return learning == nil ? nil : (172, 92, 13) }
        return s.zone == "green" ? (157, 90, 17) : (163, 104, 15)
    }

    private var heroLink: some View {
        NavigationLink(value: Page.why) { hero }
            .buttonStyle(.still)
            // One element, not "78", "Readiness", "in your usual range" (watch audit G1).
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spokenTitle)
            .accessibilityValue([recoverySaid, sentence].compactMap { $0 }.joined(separator: ". "))
            .accessibilityAddTraits(.isButton)
            // An older day's details would read as today's.
            .disabled(stale != nil)
    }

    private var spokenTitle: String {
        let number: String = s.readiness.map { String($0) } ?? "–"
        let said: String = usual.map { ", " + $0.text } ?? ""
        return title + " " + number + said
    }

    @ToolbarContentBuilder private var corners: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            NavigationLink(value: Page.alarm) {
                Image(systemName: "alarm").foregroundStyle(W.ink)
            }
            .accessibilityLabel(W.tr("Budík", "Alarm"))
        }
        ToolbarItem(placement: .topBarTrailing) {
            NavigationLink(value: Page.coach) { WatchCoachLights() }
                .accessibilityLabel(W.tr("Kouč, AI", "Coach, AI"))
        }
    }

    // MARK: Readiness

    private var hero: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title)
                .watchFont(14, .semibold)
                .foregroundStyle(W.onLand)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            number(W.small ? 52 : 62)
                // The serif's line is taller than its figures: the word sits right under them.
                .frame(height: W.small ? 44 : 52)
                .padding(.leading, -1)
            under
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// Under the number: the usual range in a word and the hours until hard
    /// effort, or why there is no number.
    @ViewBuilder private var under: some View {
        if stale == .failed {
            line(W.tr("Bez spojení. Otevři Aurin v iPhonu a aktualizuj.", "No connection. Open Aurin on your iPhone to update."), W.below)
        } else if older {
            line(dayLabel, W.onLandMuted)
        } else if s.readiness == nil, let days = learning {
            let left = max(1, 14 - days)
            line(W.tr("Spi s hodinkami. Připravenost začne za \(W.czech(left, "noc", "noci", "nocí")).",
                      "Wear your watch to bed. Readiness starts in \(left) \(left == 1 ? "night" : "nights")."), W.onLand)
        } else if s.readiness == nil {
            if stale == .night { word(W.tr("Čekám na poslední noc", "Waiting for last night"), W.onLand) }
            if let yesterday = s.yesterday { line(W.tr("Včera \(yesterday)", "Yesterday \(yesterday)"), W.onLandMuted) }
        } else {
            if let usual { word(usual.text, usual.color) }
            // The hours run down while the page is open.
            if !dimmed {
                TimelineView(.periodic(from: .now, by: 300)) { _ in recovery }
            }
        }
    }

    private func word(_ text: String, _ color: Color) -> some View {
        Text(text).watchFont(14, .semibold).foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.8)
    }

    private func line(_ text: String, _ color: Color) -> some View {
        Text(text).watchFont(13, .medium).foregroundStyle(color)
            .lineLimit(3).minimumScaleFactor(0.8)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 2)
    }

    /// "≈28 h until hard effort", "≈41 h until hard effort, if green", "Not yet, after a greener morning".
    private var recoveryText: (value: String, note: String)? {
        guard let hours = s.recoveryHours(now: WatchDemo.now) else { return nil }
        guard hours > 0 else { return (W.tr("Ještě ne", "Not yet"), W.tr("po zelenějším ránu", "after a greener morning")) }
        return ("≈\(hours)\u{00A0}h", s.waitsForGreener ? W.tr("do tvrdého tréninku, při zelené", "until hard effort, if green")
                : W.tr("do tvrdého tréninku", "until hard effort"))
    }

    private var recoverySaid: String? { recoveryText.map { $0.value + " " + $0.note } }

    @ViewBuilder private var recovery: some View {
        if let text = recoveryText {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(text.value).font(W.serif(W.small ? 19 : 21)).fixedSize()
                Text(text.note).watchFont(13, .medium)
                    .lineLimit(s.waitsForGreener ? 2 : 1).minimumScaleFactor(0.8)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(W.onLand)
        }
    }

    @ViewBuilder
    private func number(_ size: CGFloat) -> some View {
        if s.readiness == nil, let days = learning {
            // A new athlete: the nights of the 14 readiness needs.
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(String(days)).font(W.serif(size * 0.9))
                Text(W.tr("ze 14 nocí", "of 14 nights")).font(W.serif(size * 0.42))
            }
            .foregroundStyle(W.num)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        } else {
            Text(s.readiness.map { String($0) } ?? "–")
                .font(W.serif(size))
                .foregroundStyle(older ? W.onLandMuted : dimmed ? W.secondary : W.num)
                .lineLimit(1)
                .fixedSize()
        }
    }

    private var learning: Int? { s.learningDays.map { min(14, max(1, $0)) } }

    /// Above the number: what the page waits for, else "Readiness".
    private var title: String {
        if stale == .loading { return W.tr("Načítám dnešek…", "Getting today…") }
        if s.readiness == nil, learning != nil, stale == nil { return W.tr("Poznávám tě", "Getting to know you") }
        return W.tr("Připravenost", "Readiness")
    }

    /// Whose numbers these are: "Yesterday", or the day's name when older.
    private var dayLabel: String {
        let yesterday = Calendar.current.date(byAdding: .day, value: -1, to: Date()).map(WatchStore.localDate)
        return s.date == yesterday ? W.tr("Včera", "Yesterday") : W.dayName(s.date).capitalized
    }

    /// What the numbers say in the iPhone's words (ReadinessText.numbersLine),
    /// for VoiceOver; only this morning's.
    private var sentence: String? {
        guard s.readiness != nil, stale == nil else { return nil }
        return WatchSnapshot.numbersText(s.numbersLine, off: s.numbersOff ?? [], english: W.english)
    }

    /// The iPhone's words (ReadinessText.pill), without the capsule.
    private var usual: (text: String, color: Color)? {
        guard s.readiness != nil else { return nil }
        switch s.zone {
        case "green": return (W.tr("v obvyklém rozmezí", "in your usual range"), W.green)
        case "yellow": return (W.tr("část pod obvyklým rozmezím", "partly below your usual range"), W.below)
        case "red": return (W.tr("pod obvyklým rozmezím", "below your usual range"), W.below)
        default: return nil
        }
    }

    // MARK: Sleep, strain, HRV

    private struct Dial {
        var page: Page
        var title: String
        var value: Double?
        var scale: ClosedRange<Double>
        var band: ClosedRange<Double>? = nil
        var dot: Color
        /// The arc filled up to the value (the night, the strain); nil: a dot (HRV).
        var fill: Color? = nil
        var number: String
        /// What VoiceOver says after the title.
        var said: String
    }

    private var dials: some View {
        let size: CGFloat = W.small ? 44 : 50
        return HStack(spacing: 0) {
            ForEach(Array([sleep, strain, hrv].enumerated()), id: \.offset) { _, dial in
                NavigationLink(value: dial.page) {
                    VStack(spacing: 0) {
                        WatchDial(value: dial.value, scale: dial.scale, band: dial.band, dot: dial.dot, number: dial.number, size: size,
                                  fill: dial.fill, light: true)
                        Text(dial.title)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(W.onLand)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            // Into the dial's open bottom.
                            .padding(.top, -6)
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(dial.title)
                    .accessibilityValue(dial.said)
                }
                .buttonStyle(.still)
                .disabled(!Self.canOpen(dial.page, s))
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        // An older day's numbers, greyed (point 6).
        .saturation(older ? 0 : 1)
        .opacity(older ? 0.6 : 1)
    }

    /// The night against its need, as TodayDials: the band from the need to an
    /// hour over it, the arc filled up to the night's length.
    private var sleep: Dial {
        let title = W.tr("Spánek", "Sleep")
        guard let minutes = s.sleep?.minutes else {
            return Dial(page: .sleep, title: title, scale: 0...480, dot: W.ink, number: "–", said: "–")
        }
        var d = Dial(page: .sleep, title: title, value: minutes, scale: 0...max(540, minutes), dot: W.ink, fill: W.sleepFill,
                     number: W.clock(minutes: minutes), said: W.spoken(seconds: minutes * 60))
        guard let need = s.sleep?.need, need > 0 else { return d }
        d.scale = 0...max(need * 1.3, minutes)
        d.band = need...(need + 60)
        d.said += ", " + W.tr("z potřebných ", "of ") + W.spoken(seconds: need * 60) + W.tr("", " needed")
        return d
    }

    /// The day's strain on 0 to 21 against today's target.
    private var strain: Dial {
        let score = s.strain.score
        let number = score.map { W.number($0, digits: 1) } ?? "–"
        var d = Dial(page: .strain, title: W.tr("Námaha", "Strain"), value: score, scale: 0...21, dot: W.ink, fill: W.strainFill,
                     number: number, said: score == nil ? "–" : number + W.tr(" z 21", " of 21"))
        guard let low = s.strain.low, let high = s.strain.high else { return d }
        d.band = low...max(low, high)
        d.said += ", " + W.tr("cíl ", "target ") + W.number(low) + W.tr(" až ", " to ") + W.number(high)
        return d
    }

    /// HRV against the usual range. Only this morning's: before the night
    /// comes the HRV is the night before's.
    private var hrv: Dial {
        let value = s.awaitingNight ? nil : s.hrv?.value
        var d = Dial(page: .hrv, title: "HRV", value: value, scale: 0...100, dot: W.ink, number: value.map { W.number($0) } ?? "–",
                     said: value.map { W.number($0) + " ms" } ?? "–")
        guard let value, let low = s.hrv?.low, let high = s.hrv?.high, high > low else { return d }
        let pad = (high - low) * 1.2
        d.scale = max(0, min(low - pad, value - 5))...max(high + pad, value + 5)
        d.band = low...high
        // Amber under the usual range, mint within or above it
        // (the complications' rule, WatchSnapshot.Metric.worse).
        d.dot = WatchSnapshot.Metric.worse(value, low: low, high: high, higherIsBetter: true) == true ? W.amber : W.lightMint
        d.said += ", " + W.tr("obvykle ", "usual ") + W.number(low) + W.tr(" až ", " to ") + W.number(high)
        return d
    }
}
