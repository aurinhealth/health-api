import SwiftUI

/// Health › Cycle (approved screen `cycle-opened`): the days as white capsules
/// with one mark each, what was logged on the chosen one, what comes next, the
/// summary and three body values. The date under the title opens the month.
struct CyclePage: View {
    @Environment(AppModel.self) private var model
    @State private var chosen = AppModel.localDate(Date())
    @State private var showsMonth = false
    @State private var logging: CycleDay?
    /// The cycle didn't load and none is kept.
    @State private var failed = false

    var body: some View {
        OpenedPage(title: "Cyklus", line: Fmt.weekdayDayMonthShort(chosen), tint: .cycle, coach: CoachEntry(view: "health"), openLine: { showsMonth = true }) {
            if let cycle = model.cycle, let state = cycle.state {
                CycleContent(days: CycleDays(state: state, settings: cycle.settings, months: model.cycleMonths), health: model.health,
                             asks: cycle.askPeriod == true, chosen: $chosen, log: { logging = $0 })
            } else if let cycle = model.cycle {
                // Turned off, or opened by a link before it was ever on.
                if !cycle.enabled {
                    OpenedCard { CycleRows(settings: cycle.settings, length: nil) }.padding(.top, 24)
                }
            } else if failed {
                OpenedCard { RetryRow(message: L10n.pick("Cyklus se nepodařilo načíst.", "Your cycle didn’t load."), retry: load) }.padding(.top, 24)
            } else {
                ProgressView().padding(.top, 60)
            }
        }
        .navigationDestination(isPresented: $showsMonth) { CycleCalendarView() }
        .sheet(item: $logging) { day in
            CycleLogSheet(date: day.date, flow: day.flow, symptoms: day.symptoms, pill: day.pill == "pause" ? nil : day.pill)
        }
        .task { await load() }
    }

    private func load() async {
        await model.loadCycle()
        guard !Task.isCancelled else { return }
        failed = model.cycle == nil
        guard model.cycle?.enabled == true else { return }
        let first = ISODay.monthStart(AppModel.localDate(Date()))
        await model.loadCycleMonths([-1, 1].map { String(ISODay.addMonths(first, $0).prefix(7)) })
        if model.health == nil { await model.refreshHealth() }
    }
}

/// The page without its scroll view and loading, so tests can render it.
struct CycleContent: View {
    let days: CycleDays
    let health: HealthSnapshot?
    /// The morning question "Has your period started?".
    let asks: Bool
    @Binding var chosen: String
    let log: (CycleDay) -> Void

    private var state: CycleState { days.state }

    var body: some View {
        VStack(spacing: 12) {
            hero
            CycleDayCard(days: days, date: chosen, asks: asks && chosen == days.today, log: log)
            next
            summary
            if state.cycleDay != nil && !state.hormonal {
                Text(verbatim: (state.learned == false ? L10n.tr("Odhady se zpřesní po 3 zapsaných menstruacích.") + " " : "")
                     + L10n.tr("Fáze a ovulace jsou odhad z kalendáře. Není to antikoncepce."))
                    .scaledFont(13).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 4)
            }
            if let health { CycleTrends(health: health) }
            OpenedCard { CycleRows(settings: days.settings, length: state.hormonal ? nil : state.length) }
            if state.cycleDay != nil && !state.hormonal && state.phase != nil {
                HowMeasuredCard(text: L10n.pick("Další menstruaci počítám z délky tvých posledních cyklů, ovulaci 14 dní před ní. Pozitivní ovulační test ji posune na den po testu.", "I count your next period from the length of your recent cycles, and ovulation 14 days before it. A positive ovulation test moves it to the day after the test."))
            }
        }
    }

    private var hero: some View {
        let words = days.words(chosen)
        return VStack(spacing: 0) {
            VStack(spacing: 5) {
                Text(verbatim: words.big).font(Typo.number(58)).kerning(-1).lineLimit(1).minimumScaleFactor(0.5)
                Text(verbatim: words.line.isEmpty ? " " : words.line).scaledFont(17).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(Palette.ink)
            .accessibilityElement(children: .combine)
            CycleStrip(days: days, chosen: $chosen)
                .padding(.horizontal, -PageGrid.margin)
                .padding(.top, 12)
            key.padding(.top, 14)
        }
        .padding(.top, 6)
        .padding(.bottom, 10)
    }

    /// What the marks mean.
    private var key: some View {
        let pick: [(CycleDays.Mark, String)] = state.pill != nil
            ? [(.taken, L10n.tr("Vzato")), (.unlogged, L10n.pick("Nezapsáno", "Not logged")), (.flow, L10n.tr("Krvácení"))]
            : state.hormonal || state.cycleDay == nil
                ? [(.flow, L10n.tr("Krvácení")), (.none, L10n.tr("Bez záznamu"))]
                : [(.flow, L10n.pick("Zapsáno", "Logged")), (.ovulation, L10n.pick("Odhad", "Estimate")), (.none, L10n.pick("Bez záznamu", "No entry"))]
        return HStack(spacing: 18) {
            ForEach(Array(pick.enumerated()), id: \.offset) { _, item in
                HStack(spacing: 6) {
                    CycleDot(mark: item.0, size: 16)
                    Text(verbatim: item.1).scaledFont(13, cap: .denseCap).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
                }
            }
        }
        .accessibilityHidden(true)
    }

    // MARK: What comes next

    @ViewBuilder private var next: some View {
        if let ahead = days.ahead {
            OpenedCard {
                OpenedCardTitle(text: ahead.pause ? L10n.pick("Pauza", "Break") : L10n.pick("Další menstruace", "Next period"))
                Text(verbatim: nextTitle(ahead)).font(Typo.number(32)).foregroundStyle(Palette.ink)
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .padding(.top, 8)
                Text(verbatim: nextNote(ahead)).scaledFont(14).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
                weeks(ahead).padding(.top, 14)
            }
        } else if state.next?.late == true, let text = state.nextText {
            // Past the expected days: no date and no comment (D-ZDRAVI-16).
            OpenedCard {
                OpenedCardTitle(text: L10n.pick("Další menstruace", "Next period"))
                Text(verbatim: text).scaledFont(17, weight: .semibold).foregroundStyle(Palette.ink).padding(.top, 8)
            }
        }
    }

    private func nextTitle(_ ahead: CycleDays.Ahead) -> String {
        if !ahead.pause { return String(format: L10n.pick("Kolem %@", "Around %@"), ShareText.short(ahead.start)) }
        return ahead.inDays == 0 ? String(format: L10n.pick("Do %@", "Until %@"), ShareText.short(ahead.to))
            : String(format: L10n.pick("Začne %@", "Starts %@"), ShareText.short(ahead.start))
    }

    private func nextNote(_ ahead: CycleDays.Ahead) -> String {
        if !ahead.pause { return String(format: L10n.pick("Odhad začátku, %@", "Estimated start, %@"), ShareText.range(ahead.from, ahead.to)) }
        if ahead.inDays == 0 {
            return String(format: L10n.pick("Další balení začne %@", "Next pack starts %@"), ShareText.short(ISODay.shift(ahead.to, 1)))
        }
        return ahead.inDays == 1 ? L10n.pick("Zítra", "Tomorrow") : String(format: L10n.pick("Za %@ " + (ahead.inDays < 5 ? "dny" : "dní"), "In %@ days"), String(ahead.inDays))
    }

    private func weeks(_ ahead: CycleDays.Ahead) -> some View {
        let color = ahead.pause ? Palette.Cycle.violet : Palette.Cycle.rose
        let dates = CycleDays.weeks(ahead)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 8) {
            // The weekdays have their own ids: with the dates' the grid took the first week for them and left it out.
            ForEach(0..<7, id: \.self) { i in
                Text(verbatim: String(Fmt.weekdayBrief(dates[i]).prefix(1))).scaledFont(12, cap: .denseCap).foregroundStyle(Palette.muted)
            }
            ForEach(dates, id: \.self) { date in
                let on = date >= ahead.from && date <= ahead.to
                Text(verbatim: String(Int(date.suffix(2)) ?? 0)).scaledFont(15, weight: on ? .bold : .medium, cap: .denseCap)
                    .foregroundStyle(Palette.ink)
                    .frame(width: 34, height: 34)
                    .background {
                        if on {
                            Circle().fill(color.opacity(0.16)).overlay { Circle().strokeBorder(color.opacity(0.55), lineWidth: 1.5) }
                        }
                    }
            }
        }
        .accessibilityHidden(true)
    }

    // MARK: The summary

    private struct Fact: Identifiable {
        let value: String
        let name: String
        let note: String
        var id: String { name }
    }

    private var facts: [Fact] {
        var out: [Fact] = []
        if let last = days.lastPeriod {
            let name = L10n.tr(state.hormonal || state.cycleDay == nil ? "Poslední krvácení" : "Poslední menstruace")
            if let to = last.to {
                out.append(Fact(value: Self.days(CycleHealth.daysBetween(last.from, to) + 1), name: name,
                                note: last.from == to ? ShareText.short(to) : ShareText.range(last.from, to)))
            } else {
                out.append(Fact(value: ShareText.short(last.from), name: name, note: ""))
            }
        }
        let set = L10n.pick("Z nastavení", "From settings")
        if state.pill != nil {
            let pause = CycleDays.packDays - days.activePills
            out.append(Fact(value: pause == 0 ? Self.days(CycleDays.packDays) : String(days.activePills) + " + " + Self.days(pause),
                            name: pause == 0 ? L10n.pick("Balení prášků", "Pill pack") : L10n.pick("Balení a pauza", "Pill pack and break"), note: set))
        }
        if !state.hormonal, let length = state.length {
            out.append(Fact(value: Self.days(length), name: L10n.tr("Délka cyklu"),
                            note: state.learned == true ? L10n.pick("Z tvých záznamů", "From your log") : days.settings?.cycleLength != nil ? set : L10n.pick("Odhad", "Estimate")))
            if state.phase != nil, let ovulation = state.ovulation {
                out.append(Fact(value: ShareText.short(ovulation), name: L10n.pick("Ovulace, odhad", "Ovulation, estimate"), note: ""))
            }
        }
        return out
    }

    private static func days(_ count: Int) -> String { String(count) + " " + L10n.plural("dní", count) }

    @ViewBuilder private var summary: some View {
        let facts = facts
        if !facts.isEmpty {
            OpenedCard {
                OpenedCardTitle(text: L10n.pick("Souhrn cyklu", "Cycle summary")).padding(.bottom, 4)
                ForEach(Array(facts.enumerated()), id: \.element.id) { i, fact in
                    if i > 0 { OpenedLine() }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: fact.value).scaledFont(19, weight: .semibold).foregroundStyle(Palette.ink)
                        ViewThatFits(in: .horizontal) {
                            HStack { Text(verbatim: fact.name); Spacer(minLength: 8); Text(verbatim: fact.note) }
                            VStack(alignment: .leading) { Text(verbatim: fact.name); Text(verbatim: fact.note) }
                        }
                        .scaledFont(14).foregroundStyle(Palette.muted)
                    }
                    .padding(.vertical, 9)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

// MARK: - The strip of days

/// One mark of a day: logged is full, an estimate hatched, a pill not logged
/// an amber dashed ring and nothing a quiet one.
struct CycleDot: View {
    let mark: CycleDays.Mark
    var size: CGFloat = 28

    var body: some View {
        ZStack {
            switch mark {
            case .flow: ball(Palette.Cycle.rose)
            case .taken:
                ball(Palette.Cycle.violet)
                Image(systemName: "checkmark").font(.system(size: size * 0.4, weight: .bold)).foregroundStyle(Palette.Cycle.onViolet)
            case .unlogged: Circle().strokeBorder(Palette.Data.load, style: StrokeStyle(lineWidth: size > 20 ? 2 : 1.5, dash: [3.5, 2.5]))
            case .ovulation: hatched(Palette.Cycle.violet)
            case .expected: hatched(Palette.Cycle.rose)
            case .none:
                Circle().strokeBorder(Palette.Cycle.ring, style: StrokeStyle(lineWidth: size > 20 ? 1.5 : 1, dash: [3, 2.5]))
                Circle().fill(Palette.ink.opacity(0.07)).padding(size * 0.2)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private func ball(_ color: Color) -> some View {
        Circle().fill(color)
            .overlay {
                Circle().fill(RadialGradient(colors: [.white.opacity(0.36), .white.opacity(0)], center: UnitPoint(x: 0.38, y: 0.30), startRadius: 0, endRadius: size * 0.55))
            }
            .shadow(color: color.opacity(size > 20 ? 0.4 : 0), radius: 4, y: 3)
    }

    private func hatched(_ color: Color) -> some View {
        Circle().fill(color.opacity(0.24))
            .overlay { CapsuleHatch(step: size > 20 ? 7 : 5).stroke(color.opacity(0.78), lineWidth: size > 20 ? 2 : 1.5).clipShape(Circle()) }
    }
}

struct CycleStrip: View {
    let days: CycleDays
    @Binding var chosen: String
    private let step: CGFloat = 52

    /// The loaded days of last month, this one and the next, at least the two
    /// weeks around today. An older month opened in the calendar is not joined on.
    private var dates: [String] {
        let first = ISODay.monthStart(days.today), start = ISODay.addMonths(first, -1), end = ISODay.addMonths(first, 2)
        let all = days.logged.keys.filter { $0 >= start && $0 < end }
        let from = min(all.min() ?? days.today, ISODay.shift(days.today, -7)), to = max(all.max() ?? days.today, ISODay.shift(days.today, 7))
        return ISODay.range(from, to)
    }

    var body: some View {
        let dates = dates
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 0) {
                        ForEach(dates, id: \.self) { date in
                            capsule(date).frame(width: step).id(date)
                        }
                    }
                    .frame(minHeight: 150)
                    band(dates)
                }
            }
            .onAppear { proxy.scrollTo(chosen, anchor: .center) }
            // The months beside this one arrive later and move the row.
            .onChange(of: dates.first) { proxy.scrollTo(chosen, anchor: .center) }
            .onChange(of: chosen) { withMotion(.easeOut(duration: 0.28)) { proxy.scrollTo(chosen, anchor: .center) } }
        }
    }

    private func capsule(_ date: String) -> some View {
        let now = date == chosen, mark = days.mark(date)
        return Button { withMotion(.easeOut(duration: 0.28)) { chosen = date } } label: {
            VStack(spacing: 5) {
                Text(verbatim: String(Fmt.weekdayBrief(date).prefix(1))).scaledFont(12, weight: now ? .bold : .medium, cap: .denseCap)
                    .foregroundStyle(now ? Palette.ink : Palette.muted)
                Text(verbatim: String(Int(date.suffix(2)) ?? 0)).scaledFont(now ? 22 : 17, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.7)
                CycleDot(mark: mark, size: now ? 36 : 28)
                // Symptoms without bleeding.
                Circle().fill(!days.symptoms(date).isEmpty && days.flow(date) == 0 ? Palette.Cycle.violet : .clear).frame(width: 5, height: 5)
            }
            .padding(.top, now ? 13 : 11)
            .frame(width: now ? 54 : 44)
            .frame(minHeight: now ? 126 : 102, alignment: .top)
            .background(Palette.Cycle.capsule, in: Capsule())
            .shadow(color: .black.opacity(now ? 0.14 : 0.07), radius: now ? 12 : 7, y: now ? 8 : 5)
            .overlay(alignment: .top) {
                if now {
                    CycleArrow().fill(Palette.Cycle.violet).frame(width: 10, height: 7).offset(y: -12)
                } else {
                    Rectangle().fill(Palette.ink.opacity(0.18)).frame(width: 1.5, height: 5).offset(y: -13)
                }
            }
        }
        .buttonStyle(.plain)
        .zIndex(now ? 1 : 0)
        .accessibilityLabel(([Fmt.weekdayDayMonth(date), CycleDays.spoken(mark, hormonal: days.state.hormonal)] + days.symptoms(date).map(CycleText.symptom)).joined(separator: ", "))
        .accessibilityAddTraits(now ? .isSelected : [])
    }

    /// The parts of the cycle under the days; a name stays in view while its part scrolls.
    private func band(_ dates: [String]) -> some View {
        HStack(spacing: 0) {
            ForEach(CycleDays.runs(dates, days.part)) { run in
                let width = CGFloat(run.count) * step - 8
                bandShape(run.part)
                    .frame(width: width, height: 22)
                    .overlay(alignment: .leading) {
                        // One day is narrower than the word.
                        if run.count > 1, let name = partName(run.part) {
                            Text(verbatim: name).scaledFont(12, weight: .semibold, cap: .xLarge).foregroundStyle(Palette.ink)
                                .lineLimit(1).minimumScaleFactor(0.7)
                                .padding(.horizontal, 12)
                                .frame(maxWidth: width, alignment: .leading)
                                .fixedSize()
                                .visualEffect { content, geometry in
                                    let x = geometry.frame(in: .scrollView(axis: .horizontal)).minX
                                    return content.offset(x: min(max(0, 18 - x), max(0, width - geometry.size.width)))
                                }
                        }
                    }
                    .padding(.horizontal, 4)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private func bandShape(_ part: CycleDays.Part) -> some View {
        switch part {
        case .flow: Capsule().fill(Palette.Cycle.rose.opacity(0.34))
        case .ovulation, .pack: Capsule().fill(Palette.Cycle.violet.opacity(0.30))
        case .expected: Capsule().strokeBorder(Palette.Cycle.rose, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
        case .pause: Capsule().strokeBorder(Palette.Cycle.violet, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
        case .none: Capsule().fill(Palette.ink.opacity(0.06))
        }
    }

    private func partName(_ part: CycleDays.Part) -> String? {
        switch part {
        case .flow: return L10n.tr(days.state.hormonal || days.state.cycleDay == nil ? "Krvácení" : "Menstruace")
        case .ovulation: return L10n.pick("Ovulace, odhad", "Ovulation, estimate")
        case .expected: return L10n.pick("Další menstruace", "Next period")
        case .pack: return L10n.pick("Balení prášků", "Pill pack")
        case .pause: return L10n.pick("Pauza", "Break")
        case .none: return nil
        }
    }
}

private struct CycleArrow: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.minX, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
            p.closeSubpath()
        }
    }
}

// MARK: - The chosen day

/// What was logged on the chosen day, with its pill; a coming day has nothing to log yet.
private struct CycleDayCard: View {
    @Environment(AppModel.self) private var model
    let days: CycleDays
    let date: String
    let asks: Bool
    let log: (CycleDay) -> Void
    @State private var saving = false

    private var future: Bool { date > days.today }
    private var entry: CycleDay {
        var day = days.logged[date] ?? CycleDay(date: date, flow: days.flow(date), symptoms: days.symptoms(date))
        if day.pill == nil, case .number? = days.pill(date) { day.pill = days.pillTaken(date) ? "taken" : "planned" }
        return day
    }

    var body: some View {
        OpenedCard {
            OpenedCardTitle(text: date == days.today ? L10n.tr("Dnes") : Fmt.weekdayDayMonthShort(date))
            if asks {
                Text("Začala menstruace?").scaledFont(19, weight: .semibold).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 5).padding(.bottom, 12)
                CyclePeriodButtons(date: date) { log(CycleDay(date: date, flow: 2, symptoms: days.symptoms(date))) }
            } else {
                entryRow
            }
            if !future, case .number(let number)? = days.pill(date) {
                OpenedLine().padding(.vertical, 14)
                pillRow(number)
            }
        }
    }

    private var entryRow: some View {
        let flow = days.flow(date), symptoms = days.symptoms(date).map { Fmt.capitalized(CycleText.symptom($0)) }
        return HStack(alignment: .bottom, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: title(flow, symptoms: symptoms)).scaledFont(19, weight: .semibold).foregroundStyle(Palette.ink)
                if !future {
                    Text(verbatim: symptoms.isEmpty ? L10n.pick("Krvácení a potíže", "Bleeding and symptoms") : symptoms.joined(separator: ", "))
                        .scaledFont(14).foregroundStyle(Palette.muted)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .combine)
            Spacer(minLength: 0)
            if !future {
                Button { log(entry) } label: {
                    Image(systemName: "plus").scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                        .frame(width: 44, height: 44)
                        .background(Palette.ink.opacity(0.06), in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.pick("Zapsat den", "Log the day"))
            }
        }
        .padding(.top, 5)
    }

    private func title(_ flow: Int, symptoms: [String]) -> String {
        if future { return L10n.pick("Zatím není co zapsat", "Nothing to log yet") }
        switch flow {
        case 1: return L10n.pick("Slabé krvácení", "Light flow")
        case 2: return L10n.pick("Střední krvácení", "Medium flow")
        case 3...: return L10n.pick("Silné krvácení", "Heavy flow")
        default: return symptoms.isEmpty ? L10n.tr("Bez záznamu") : L10n.pick("Bez krvácení", "No bleeding")
        }
    }

    private func pillRow(_ number: Int) -> some View {
        let taken = days.pillTaken(date)
        return HStack(spacing: 13) {
            CycleDot(mark: taken ? .taken : .unlogged)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: String(format: L10n.pick("Prášek %@ z %@", "Pill %@ of %@"), String(number), String(days.activePills)))
                    .scaledFont(16, weight: .semibold).foregroundStyle(Palette.ink)
                Text(verbatim: days.words(date).line).scaledFont(14).foregroundStyle(Palette.muted)
            }
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .combine)
            Spacer(minLength: 0)
            Button { change(taken: !taken) } label: {
                Text(verbatim: taken ? L10n.pick("Vrátit", "Undo") : L10n.tr("Vzato")).scaledFont(14, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(taken ? Palette.ink : Palette.Cycle.onViolet)
                    .padding(.horizontal, 18)
                    .frame(minHeight: 44)
                    .background(taken ? Palette.ink.opacity(0.06) : Palette.Cycle.violet, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(saving)
        }
    }

    /// Now for today, without a time for an earlier day, as in the day's sheet.
    private func change(taken: Bool) {
        saving = true
        Task {
            do {
                if !taken {
                    try await model.logCycleDay(date, ["pill": .null])
                } else if date == days.today {
                    try await model.takePill(on: date)
                } else {
                    try await model.logCycleDay(date, ["pill": .bool(true)])
                }
            } catch {
                model.notice = error.localizedDescription
            }
            saving = false
        }
    }
}

// MARK: - Trends and settings

/// Wrist temperature, HRV and resting heart rate of the last 14 nights, in the
/// words of Health's own cards.
private struct CycleTrends: View {
    let health: HealthSnapshot

    private struct Trend: Identifiable {
        let dial: HealthMonitorCard.Dial
        let points: [Point]
        /// The athlete's usual, a dashed line.
        let usual: Double?
        var id: String { dial.label }
    }

    private var trends: [Trend] {
        let dials = HealthMonitorCard.dials(health)
        return [HealthValue.temperature, .hrv, .restingHR].compactMap { value in
            guard let dial = dials.first(where: { $0.id == value }) else { return nil }
            let points: [Point]
            var usual: Double? = nil
            switch value {
            case .temperature: points = health.wristTemp?.deviations ?? health.skinTemp?.series ?? []; usual = 0
            case .hrv: points = health.hrv?.series ?? []
            default: points = health.restingHR?.series ?? []
            }
            if value != .temperature, let low = dial.low, let high = dial.high { usual = (low + high) / 2 }
            return Trend(dial: dial, points: Array(points.suffix(14)), usual: usual)
        }
    }

    var body: some View {
        let trends = trends
        if !trends.isEmpty {
            Text(verbatim: L10n.pick("Trendy", "Trends")).font(Typo.heading(27, relativeTo: .title2)).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 12)
            ForEach(trends) { trend in
                RouteLink(route: trend.dial.id == .temperature ? .metric(.temperature) : trend.dial.id == .hrv ? .metric(.hrv) : .metric(.restingHR)) {
                    OpenedCard { row(trend) }
                }
            }
        }
    }

    private func row(_ trend: Trend) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 1) {
                OpenedCardTitle(text: L10n.tr(trend.dial.label))
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(verbatim: trend.dial.text).font(Typo.number(32)).foregroundStyle(Palette.ink)
                    Text(verbatim: trend.dial.unit).font(Typo.number(20)).foregroundStyle(Palette.muted)
                }
                if let state = trend.dial.state {
                    Text(verbatim: Fmt.capitalized(state.words)).scaledFont(14).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            if trend.points.count > 1 { CycleSpark(values: trend.points.map(\.value), usual: trend.usual).frame(width: 128, height: 44) }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct CycleSpark: View {
    let values: [Double]
    let usual: Double?

    var body: some View {
        Canvas { context, size in
            let all = values + (usual.map { [$0] } ?? [])
            guard let low = all.min(), let high = all.max(), values.count > 1 else { return }
            let span = max(high - low, 0.001), inset: CGFloat = 6
            let y = { (v: Double) in inset + (size.height - 2 * inset) * CGFloat((high - v) / span) }
            let x = { (i: Int) in inset + (size.width - 2 * inset) * CGFloat(i) / CGFloat(values.count - 1) }
            var line = Path()
            for (i, v) in values.enumerated() {
                let point = CGPoint(x: x(i), y: y(v))
                if i == 0 { line.move(to: point) } else { line.addLine(to: point) }
            }
            if let usual {
                var area = line
                area.addLine(to: CGPoint(x: x(values.count - 1), y: y(usual)))
                area.addLine(to: CGPoint(x: x(0), y: y(usual)))
                area.closeSubpath()
                context.fill(area, with: .color(Palette.Cycle.violet.opacity(0.16)))
                var base = Path()
                base.move(to: CGPoint(x: x(0), y: y(usual)))
                base.addLine(to: CGPoint(x: x(values.count - 1), y: y(usual)))
                context.stroke(base, with: .color(Palette.muted), style: StrokeStyle(lineWidth: 1, dash: [2, 3]))
            }
            context.stroke(line, with: .color(Palette.Cycle.violet), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            let end = CGPoint(x: x(values.count - 1), y: y(values[values.count - 1]))
            let circle = { (r: CGFloat) in Path(ellipseIn: CGRect(x: end.x - r, y: end.y - r, width: 2 * r, height: 2 * r)) }
            context.fill(circle(6), with: .color(Palette.Cycle.violet.opacity(0.22)))
            context.fill(circle(4), with: .color(Palette.Cycle.violet))
            context.stroke(circle(4), with: .color(Palette.cardLift), lineWidth: 1.5)
        }
        .accessibilityHidden(true)
    }
}

/// The pill reminder and the cycle settings.
private struct CycleRows: View {
    let settings: CycleSettings?
    let length: Int?

    var body: some View {
        VStack(spacing: 0) {
            if let settings, settings.contraception == "pill" {
                NavigationLink { PillReminderView() } label: {
                    row(L10n.tr("Připomínka prášku"), value: settings.pillReminder ? ClockText.format(settings.pillReminderTime) : nil)
                }
                .buttonStyle(.plain)
                OpenedLine().padding(.vertical, 6)
            }
            NavigationLink { CycleSettingsView() } label: {
                row(L10n.pick("Nastavení cyklu", "Cycle settings"), value: length.map { String($0) + " " + L10n.plural("dní", $0) })
            }
            .buttonStyle(.plain)
        }
    }

    private func row(_ title: String, value: String?) -> some View {
        HStack(spacing: 10) {
            Text(verbatim: title).scaledFont(16).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            if let value { Text(verbatim: value).scaledFont(14).foregroundStyle(Palette.muted) }
            RowChevron()
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}
