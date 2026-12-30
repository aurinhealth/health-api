import SwiftUI

// The night and the sleep debt as the widgets and pages approved on 22 December
// 2026 draw them (`app-widgets` in aurin-domov design/schvalene.md).

/// The night against its need, for the widget and the opened Sleep.
enum SleepShortfall {
    /// Minutes missing to the night's own need; 0 when it was reached, nil without the night.
    static func minutes(_ sleep: HealthSnapshot.Sleep) -> Int? {
        guard let night = sleep.night, let slept = night.minutes else { return nil }
        return max((sleep.need(on: night.date) ?? sleep.need) - Int(slept.rounded()), 0)
    }

    /// "1 h 20 min short", "Need reached".
    static func words(_ minutes: Int) -> String {
        minutes > 0 ? String(format: L10n.pick("chybí %@", "%@ short"), Fmt.duration(minutes)) : L10n.pick("Potřeba splněna", "Need reached")
    }
}

/// The night's stages as blocks on four heights, awake on top; the pale piece
/// at the end is the time short of the need.
struct NightStrip: View {
    let segments: [NightDetail.Segment]
    let start: String?
    let end: String?
    /// Minutes short of the need.
    var short = 0
    var height: CGFloat = 52

    private var length: Double { max(segments.map(\.e).max() ?? 1, 1) }

    var body: some View {
        VStack(spacing: 5) {
            GeometryReader { geo in
                let all = length + Double(short), night = geo.size.width * length / all, rest = geo.size.width - night
                ZStack(alignment: .topLeading) {
                    NightBlocks(segments: segments, length: length, block: height * 0.17).frame(width: night)
                    if short > 0, rest > 6 {
                        RoundedRectangle(cornerRadius: min(7, rest / 3), style: .continuous).fill(Palette.Sleep.color.opacity(0.14))
                            .overlay {
                                // Said in words above: only where it fits.
                                if rest >= 42 {
                                    VStack(spacing: 0) {
                                        Text(verbatim: Fmt.duration(short).replacingOccurrences(of: " min", with: short >= 60 ? "" : " min"))
                                        Text(verbatim: L10n.pick("chybí", "short"))
                                    }
                                    .scaledFont(12, weight: .semibold, cap: .large).foregroundStyle(Palette.ink)
                                    .lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 2)
                                }
                            }
                            .frame(width: rest - 3)
                            .offset(x: night + 3)
                    }
                }
            }
            .frame(height: height)
            GeometryReader { geo in
                HStack {
                    Text(verbatim: ClockText.format(optional: start) ?? "")
                    Spacer(minLength: 4)
                    Text(verbatim: ClockText.format(optional: end) ?? "")
                }
                .font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.7)
                .frame(width: max(geo.size.width * length / (length + Double(short)), geo.size.width * 0.7))
            }
            .frame(height: 16)
        }
        .accessibilityHidden(true)
    }
}

/// The blocks of the stages with thin joints between them.
struct NightBlocks: View {
    let segments: [NightDetail.Segment]
    let length: Double
    /// The height of a block.
    let block: CGFloat
    var joint: Double = 0.36

    var body: some View {
        Canvas { context, size in
            let step = (size.height - block) / 3
            let row = { (type: String) in CGFloat(StageStyle.order.firstIndex(of: type) ?? 2) }
            for (i, segment) in segments.enumerated() {
                let x = size.width * segment.s / length, width = max(size.width * (segment.e - segment.s) / length, 1.5)
                let y = row(segment.type) * step, color = StageStyle.color(segment.type)
                if i > 0 {
                    var line = Path()
                    line.move(to: CGPoint(x: x, y: row(segments[i - 1].type) * step + block / 2))
                    line.addLine(to: CGPoint(x: x, y: y + block / 2))
                    context.stroke(line, with: .color(color.opacity(joint)), lineWidth: 1.5)
                }
                context.fill(Path(roundedRect: CGRect(x: x, y: y, width: width, height: block), cornerRadius: min(width / 2, block * 0.3)), with: .color(color))
            }
        }
    }
}

/// The opened night: the four stages with their minutes and the blocks beside them.
struct NightStages: View {
    let segments: [NightDetail.Segment]
    let stages: HealthSnapshot.Stages?
    let start: String?
    let end: String?
    @ScaledMetric(relativeTo: .caption) private var step: CGFloat = 45

    private func minutes(_ type: String) -> Double? {
        guard let stages else { return nil }
        switch type {
        case "AWAKE": return stages.awake
        case "REM": return stages.rem
        case "LIGHT": return stages.light
        default: return stages.deep
        }
    }

    var body: some View {
        let row = min(step, 72)
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(StageStyle.order, id: \.self) { type in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: L10n.tr(StageStyle.labels[type] ?? type)).scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                        if let minutes = minutes(type) {
                            Text(verbatim: Fmt.duration(Int(minutes.rounded()))).scaledFont(12, cap: .denseCap).foregroundStyle(Palette.muted)
                        }
                    }
                    .lineLimit(1)
                    .frame(height: row, alignment: .center)
                }
            }
            .fixedSize(horizontal: true, vertical: false)
            VStack(spacing: 6) {
                ZStack {
                    VStack(spacing: 0) {
                        ForEach(StageStyle.order, id: \.self) { _ in
                            Rectangle().fill(Palette.ink.opacity(0.12)).frame(height: 1).frame(height: row)
                        }
                    }
                    NightBlocks(segments: segments, length: max(segments.map(\.e).max() ?? 1, 1), block: 20, joint: 0.3)
                        .padding(.vertical, (row - 20) / 2)
                }
                .frame(height: row * 4)
                HStack {
                    Text(verbatim: start ?? "")
                    Spacer(minLength: 4)
                    Text(verbatim: end ?? "")
                }
                .font(Typo.caption).foregroundStyle(Palette.ink).lineLimit(1)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr("Fáze spánku během noci"))
        .accessibilityValue(StageStyle.order.compactMap { type in
            minutes(type).map { L10n.tr(StageStyle.labels[type] ?? type) + " " + Fmt.duration(Int($0.rounded())) }
        }.joined(separator: ", "))
    }
}

/// The last seven nights against their needs.
struct DebtNights {
    struct Night: Equatable, Identifiable {
        let date: String
        /// nil for a night without sleep measured.
        let slept: Int?
        let need: Int
        var short: Int? { slept.map { max(need - $0, 0) } }
        var id: String { date }
    }

    let nights: [Night]

    init(_ sleep: HealthSnapshot.Sleep, to date: String) {
        let measured = Dictionary(sleep.week.map { ($0.date, $0) }, uniquingKeysWith: { _, last in last })
        nights = (0..<7).map { i in
            let day = ISODay.shift(date, i - 6), point = measured[day]
            return Night(date: day, slept: point.map { Int($0.value.rounded()) }, need: point?.need ?? sleep.need)
        }
    }

    var longest: Int { nights.compactMap(\.short).max() ?? 0 }
    var shortCount: Int { nights.filter { ($0.short ?? 0) > 0 }.count }
    var measuredCount: Int { nights.filter { $0.slept != nil }.count }

    /// "You fell short on 6 of the last 7 nights."
    var sentence: String {
        guard shortCount > 0 else { return L10n.pick("Žádná z posledních nocí nebyla kratší než tvoje potřeba.", "None of the last nights was shorter than your need.") }
        return String(format: L10n.pick("Kratší než potřeba: %@ z posledních %@ nocí.", "You fell short on %@ of the last %@ nights."), String(shortCount), String(measuredCount))
    }
}

/// The shortfalls hanging from the line of the need; last night is full, the others pale.
struct DebtBars: View {
    let nights: DebtNights
    var height: CGFloat = 46
    var width: CGFloat = 15

    var body: some View {
        VStack(spacing: 1) {
            Rectangle().fill(Palette.Sleep.color.opacity(0.6)).frame(height: 1.5)
            HStack(alignment: .top, spacing: 0) {
                ForEach(nights.nights) { night in
                    let share = nights.longest > 0 ? CGFloat(night.short ?? 0) / CGFloat(nights.longest) : 0
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(Palette.Sleep.color.opacity(night.id == nights.nights.last?.id ? 1 : 0.35))
                        .frame(width: width, height: share > 0 ? max(share * height, 3) : 0)
                        .frame(maxWidth: .infinity)
                }
            }
            .frame(height: height, alignment: .top)
        }
        .accessibilityHidden(true)
    }
}

/// Health → Sleep debt: the seven nights under the line of the need, tonight and how it is counted.
struct SleepDebtPage: View {
    @Environment(AppModel.self) private var model

    @ViewBuilder var body: some View {
        if model.health == nil {
            LoadingScreen(message: model.healthError) { await model.refreshHealth() }
        } else {
            page
        }
    }

    private var page: some View {
        DetailScreen(glow: Palette.Glow.today, title: L10n.tr("Spánkový dluh"), coach: model.health.map { .sleep(line: nil, date: $0.date) }) {
            if let health = model.health, health.sleep.debt != nil {
                SleepDebtContent(health: health)
            } else {
                Card { LearningState(kind: .missing, text: L10n.pick("Spánkový dluh se ukáže po první změřené noci.", "Sleep debt shows after your first measured night.")) }
                    .padding(.top, 24)
            }
        }
    }
}

struct SleepDebtContent: View {
    let health: HealthSnapshot
    @State private var picked: String?
    @ScaledMetric(relativeTo: .caption) private var label: CGFloat = 20

    var body: some View {
        let nights = DebtNights(health.sleep, to: health.date), debt = health.sleep.debt?.minutes ?? 0
        let chosen = nights.nights.first { $0.date == picked } ?? nights.nights[nights.nights.count - 1]
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr("Spánkový dluh")).font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            Text(verbatim: Fmt.duration(debt)).font(Typo.number(56)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.6)
                .accessibilityLabel(Fmt.hoursMinutesSpoken(Double(debt)))
            Text(verbatim: nights.sentence).scaledFont(16).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            chart(nights, chosen: chosen).padding(.top, 26)
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: Fmt.weekdayDayMonthShort(chosen.date)).foregroundStyle(Palette.ink)
                Spacer(minLength: 12)
                Text(verbatim: chosen.slept.map { L10n.f("%@ z %@", Fmt.duration($0), Fmt.duration(chosen.need)) } ?? L10n.pick("Nezměřeno", "Not measured"))
                    .fontWeight(.semibold).foregroundStyle(Palette.ink).multilineTextAlignment(.trailing)
            }
            .scaledFont(14)
            .padding(.top, 14)
            .accessibilityElement(children: .combine)
            tonight(health.sleep.tonight).padding(.top, 26)
            HowMeasuredCard(text: L10n.pick("Sčítá, o kolik byly noci za posledních 7 dní kratší než tvoje potřeba. Počítá se i zdřímnutí a delší den spánku z dluhu ubere nejvýš hodinu.", "It adds up how much shorter the nights of the last 7 days were than your need. Naps count too, and a day with more sleep takes off an hour at most."))
                .padding(.top, 12)
        }
        .padding(.top, 14)
    }

    private func chart(_ nights: DebtNights, chosen: DebtNights.Night) -> some View {
        let tall: CGFloat = 164
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 0) {
                ForEach(nights.nights) { night in
                    let on = night.id == chosen.id
                    let share = nights.longest > 0 ? CGFloat(night.short ?? 0) / CGFloat(nights.longest) : 0
                    Button { withMotion(.easeOut(duration: 0.2)) { picked = night.date } } label: {
                        VStack(spacing: 6) {
                            Text(verbatim: Fmt.weekdayBrief(night.date)).scaledFont(13, weight: on ? .bold : .regular, cap: .denseCap)
                                .foregroundStyle(on ? Palette.ink : Palette.muted).lineLimit(1)
                            Rectangle().fill(Palette.Sleep.color.opacity(0.7)).frame(height: 2)
                            if share > 0 {
                                RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Palette.Sleep.color.opacity(on ? 1 : 0.35))
                                    .frame(width: 28, height: max(share * tall, 4)).padding(.top, -6)
                            }
                            Text(verbatim: night.short.map { String($0) + " min" } ?? "–")
                                .scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
                            Spacer(minLength: 0)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: tall + 2 * min(label, 34) + 20)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Fmt.weekdayDayMonth(night.date))
                    .accessibilityValue(night.short.map { SleepShortfall.words($0) } ?? L10n.pick("Nezměřeno", "Not measured"))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            Text(verbatim: L10n.pick("Čára je tvoje potřeba spánku.", "The line is your sleep need.")).scaledFont(13).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func tonight(_ t: HealthSnapshot.Tonight) -> some View {
        Card {
            Text(verbatim: L10n.tr("Dnes v noci")).font(Typo.heading(24, relativeTo: .title3)).foregroundStyle(Palette.ink)
            RouteLink(route: .sleepSettings, part: true) {
                line(L10n.pick("Večerka a budík", "Bedtime and alarm"),
                     [t.bedtime, t.wake].compactMap { $0 }.map { ClockText.format($0) }.joined(separator: " – "), link: true)
            }
            Rectangle().fill(Palette.hairline).frame(height: 1)
            line(L10n.pick("Plánovaný spánek", "Planned sleep"), Fmt.duration(t.sleep ?? t.need), link: false)
            if let inBed = t.inBed, let sleep = t.sleep, inBed > sleep {
                Text(verbatim: String(format: L10n.pick("K tomu %@ na usnutí a noční probouzení.", "Plus %@ for falling asleep and waking during the night."), Fmt.duration(inBed - sleep)))
                    .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func line(_ title: String, _ value: String, link: Bool) -> some View {
        let name = Text(verbatim: title).foregroundStyle(Palette.ink)
        let number = Text(verbatim: value).fontWeight(link ? .regular : .semibold).foregroundStyle(link ? Palette.muted : Palette.ink)
        return HStack(spacing: 8) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { name.lineLimit(1); Spacer(minLength: 8); number.lineLimit(1) }
                VStack(alignment: .leading, spacing: 2) { name; number }.frame(maxWidth: .infinity, alignment: .leading)
            }
            .scaledFont(16)
            if link { RowChevron() }
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

extension Palette {
    enum Sleep {
        static let color = Color(light: 0x5B50E6, dark: 0x7F78F2)
    }
}

extension AppModel {
    /// The timeline of a night for the Sleep widget: once per night and length, so a longer sync loads it again.
    func loadNight(_ night: HealthSnapshot.Night) async {
        let key = Self.nightKey(night)
        guard nightDetails[key] == nil, night.stages != nil else { return }
        if demo { nightDetails[key] = DemoData.night; return }
        let account = scope
        guard let detail = try? await api.night(date: night.date), stillSignedIn(account) else { return }
        nightDetails[key] = detail
    }

    static func nightKey(_ night: HealthSnapshot.Night) -> String { night.date + "|" + Fmt.int(night.minutes) }
}
