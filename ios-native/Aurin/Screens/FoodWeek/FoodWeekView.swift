import SwiftUI

/// Food → Week (food-week in design/schvalene.md): the week's energy as
/// mountains, what the days gone by mean for the rest of the week, the daily
/// averages and the water. A tap on a day opens it (WeekDaySheet).
struct FoodWeekView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var week: FoodWeek?
    @State private var failed = false
    /// A day of the week on screen; nil is the week of the day Food shows.
    @State private var date: String?
    @State private var attempt = 0
    /// Days changed in their sheet, until the server's week has them.
    @State private var live: [String: FoodSnapshot] = [:]
    /// Writes that left the phone, until the server's week has them.
    @State private var sent: [OutboxOverlay] = []
    @State private var opened: WeekDayTarget?
    @State private var logging: WeekDayTarget?
    @AppStorage(WeekDayAnswers.key) private var answers = ""

    private var today: String { model.demo ? DemoData.foodWeek.today : AppModel.localDate(Date()) }
    /// Monday of the week on screen: the shown week never carries another one's numbers.
    private var monday: String { AppModel.monday(of: date ?? min(model.demo ? today : model.selectedDate ?? today, today)) }
    private var shown: FoodWeek? {
        guard let week, week.start == monday else { return nil }
        return week.with((sent + model.writes.items.flatMap(\.overlays)).filter { live[$0.date] == nil })
    }

    var body: some View {
        ZStack {
            WeekLook.ground.ignoresSafeArea()
            LinearGradient(colors: [WeekLook.sky, WeekLook.ground], startPoint: .top, endPoint: UnitPoint(x: 0.4, y: 0.5)).ignoresSafeArea()
            page.refreshable { await load() }
        }
        .floatingBack(title: "Týden", pinTitle: true, spacedTitle: true, coach: CoachEntry(view: "food")) { dismiss() }
        .navBarVisibility(.hidden)
        .task(id: monday + "|" + today + "|" + String(attempt)) { await load() }
        // Again when a write has left the phone: the server's week has it then.
        .onChange(of: model.writes.items) { old, now in
            let waiting = Set(now.map(\.id)), gone = old.filter { !waiting.contains($0.id) }
            guard !gone.isEmpty else { return }
            sent += gone.flatMap(\.overlays)
            attempt += 1
        }
        // An answer about a day moves the targets of the days left, on Food and Today too.
        .onChange(of: answers) { if let week { model.scope.task { await model.weekLoaded(week) } } }
        // Back after midnight the week has another today.
        .onChange(of: phase) { _, now in if now == .active { attempt += 1 } }
        // Not onDisappear: a scanner or camera over the sheet hides it too, and the day must stay chosen.
        // The server's week again after either sheet: some changes there don't go through the queue of writes.
        .sheet(item: $opened, onDismiss: { model.addDay = nil; attempt += 1 }) { target in
            WeekDaySheet(date: target.date, week: shown, today: today, live: $live)
        }
        .sheet(item: $logging, onDismiss: { model.addDay = nil; attempt += 1 }) { _ in
            AddFoodSheet(meal: MealSlot.now(slots: model.food?.mealSlots))
        }
    }

    private var page: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 0) {
                BackSlot { dismiss() }
                WeekArrows(start: monday, end: AppModel.shift(monday, by: 6) ?? monday,
                           back: model.demo ? nil : { go(-7) }, forward: monday < AppModel.monday(of: today) ? { go(7) } : nil)
                FoodWeekContent(week: shown, today: today, failed: failed, live: live, retry: { attempt += 1 },
                                open: { opened = WeekDayTarget(date: $0) }, log: { log($0) })
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, PageGrid.tabBottom)
        }
    }

    private func go(_ days: Int) {
        guard let next = AppModel.shift(monday, by: days) else { return }
        failed = false
        live = [:]
        sent = []
        date = next
    }

    private func log(_ day: String) {
        // The day follows the new write from here on, not its closed sheet.
        live[day] = nil
        model.addDay = day
        logging = WeekDayTarget(date: day)
    }

    private func load() async {
        if model.demo { week = DemoData.foodWeek; return }
        let asked = monday, key = SnapshotCache.dayKey("foodweek", asked)
        // The week kept on the phone shows at once, and stays when the server does not answer.
        if shown == nil, let saved = SnapshotCache.load(FoodWeek.self, key: key) { week = saved.value }
        let had = sent.count
        do {
            let answer = try await model.api.foodWeek(date: asked, cacheKey: key)
            guard !Task.isCancelled, asked == monday else { return }
            week = answer
            failed = false
            sent.removeFirst(min(had, sent.count))
            // An open day keeps its own numbers, loaded by its sheet.
            if opened == nil { live = [:] }
            await model.weekLoaded(answer)
        } catch {
            if !Task.isCancelled, asked == monday { failed = true }
        }
    }
}

struct WeekDayTarget: Identifiable {
    let date: String
    var id: String { date }
}

/// "‹ Oct 5 – 11 ›"
private struct WeekArrows: View {
    let start: String
    let end: String
    let back: (() -> Void)?
    let forward: (() -> Void)?

    var body: some View {
        HStack(spacing: 6) {
            arrow("chevron.left", "Předchozí týden", back)
            Text(verbatim: FoodWeekWidget.range(FoodWeek(start: start, end: end, today: start, target: nil, base: nil, exercise: nil, eaten: 0)) ?? "")
                .font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.muted)
            arrow("chevron.right", "Další týden", forward)
        }
        .frame(maxWidth: .infinity)
    }

    private func arrow(_ icon: String, _ label: String, _ action: (() -> Void)?) -> some View {
        Button { action?() } label: {
            Image(systemName: icon).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(WeekLook.ink)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(action == nil)
        .opacity(action == nil ? 0.3 : 1)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// The page without its scroll view and loading, so tests can draw it whole.
struct FoodWeekContent: View {
    let week: FoodWeek?
    /// nil: the week's own today.
    var today: String? = nil
    var failed = false
    var live: [String: FoodSnapshot] = [:]
    var retry: () -> Void = {}
    var open: (String) -> Void = { _ in }
    var log: (String) -> Void = { _ in }
    @Environment(\.tabActions) private var actions
    @AppStorage(WeekDayAnswers.key) private var answers = ""
    /// The answer just given, with its Undo.
    @State private var answered: (day: String, counts: Bool)?
    @State private var guide: WeekGuide?

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if failed { failure }
            if let week {
                if let page = WeekPage(week, live: live, answers: answers, today: today) {
                    WeekEnergy(page: page, open: open, log: log, guide: { guide = .chart })
                    WeekBalanceCard(page: page, log: log, rules: { guide = .balance }, answer: answer)
                    if let answered, page.days.contains(where: { $0.date == answered.day }) { undoLine(answered) }
                    WeekAverages(page: page)
                    WeekWater(page: page, open: open)
                } else {
                    noTarget
                }
            } else if !failed {
                waiting
            }
        }
        .padding(.top, 8)
        // Answered again in the day's sheet, or another week: the line is done.
        .onChange(of: answers) { _, text in
            guard let given = answered else { return }
            let said = WeekDayAnswers.read(text)
            if !(given.counts ? said.complete : said.skipped).contains(given.day) { answered = nil }
        }
        .onChange(of: week?.start) { answered = nil }
        .sheet(item: $guide) { guide in
            if let week, let page = WeekPage(week, live: live, answers: answers, today: today) { WeekGuideSheet(guide: guide, page: page) }
        }
    }

    private func answer(_ day: String, _ counts: Bool) {
        withMotion(.easeOut(duration: 0.2)) {
            answers = WeekDayAnswers.setting(day, counts: counts, in: answers)
            answered = (day, counts)
        }
        AccessibilityNotification.Announcement(L10n.f(counts ? "%@ se počítá." : "%@ se nepočítá.", Fmt.weekdayTitle(day)) + " " + L10n.tr("Můžeš to vrátit.")).post()
    }

    private func undoLine(_ given: (day: String, counts: Bool)) -> some View {
        HStack(spacing: 10) {
            Text(verbatim: L10n.f(given.counts ? "%@ se počítá." : "%@ se nepočítá.", Fmt.weekdayTitle(given.day)))
                .font(.subheadline.weight(.medium)).foregroundStyle(WeekLook.ink)
            Spacer(minLength: 0)
            Button {
                withMotion(.easeOut(duration: 0.2)) {
                    answers = WeekDayAnswers.setting(given.day, counts: nil, in: answers)
                    answered = nil
                }
            } label: {
                Text("Vrátit").font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.green).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16)
        .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var failure: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Týden se teď nepodařilo načíst.").font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.ink)
                if week != nil { Text("Vidíš poslední uložený týden.").font(.subheadline).foregroundStyle(WeekLook.muted) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            WeekButton(title: "Zkusit znovu", wide: false, action: retry)
        }
        .weekCard()
    }

    private var noTarget: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Nastav si denní cíl").font(Typo.heading(28)).foregroundStyle(WeekLook.ink)
            Text("Doplň váhu a profil a uvidíš denní i týdenní cíle.").font(.body).foregroundStyle(WeekLook.muted)
            WeekButton(title: "Nastavit cíl", action: actions.settings)
        }
        .weekCard()
        .padding(.top, 60)
    }

    /// The page's shape while the first week loads.
    private var waiting: some View {
        VStack(spacing: 13) {
            ForEach([238, 190, 130], id: \.self) { height in
                RoundedRectangle(cornerRadius: 22, style: .continuous).fill(WeekLook.paper.opacity(0.6)).frame(height: CGFloat(height))
            }
        }
        .padding(.top, 40)
        .accessibilityElement()
        .accessibilityLabel("Načítám týden…")
    }
}

// MARK: The mountains

private struct WeekEnergy: View {
    let page: WeekPage
    let open: (String) -> Void
    let log: (String) -> Void
    let guide: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var typeSize

    private var balance: WeekBalance { page.balance }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 4) {
                Text("Energie po dnech").font(.title3.weight(.semibold)).foregroundStyle(WeekLook.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 4)
                if !typeSize.isAccessibilitySize {
                    Text(verbatim: L10n.f("Základ %@ kcal", Fmt.int(page.base))).font(.footnote).foregroundStyle(WeekLook.muted)
                }
                WeekInfoButton(label: "Jak číst graf", action: guide)
            }
            .lineLimit(1).minimumScaleFactor(0.75)
            if typeSize.isAccessibilitySize {
                rows
            } else {
                picture
                columns.padding(.top, 4)
                legend.padding(.top, 10)
            }
        }
    }

    private var legend: some View {
        let peaks = page.peaks
        return WeekLegend(sport: page.sport, eaten: peaks.contains { $0.eaten > 0 },
                          sportEaten: peaks.contains(where: \.sportEaten),
                          plain: peaks.contains { !$0.adjusted }, adjusted: peaks.contains { $0.adjusted })
    }

    private var picture: some View {
        VStack(spacing: 0) {
            if let headline = page.headline { WeekHeadline(day: headline.day, workout: headline.workout) }
            let peaks = page.peaks, today = balance.todayIndex, fresh = page.fresh, dark = scheme == .dark
            Canvas { context, size in
                context.scaleBy(x: size.width / WeekMountains.size.w, y: size.height / WeekMountains.size.h)
                WeekMountains(dark: dark).week(GoalPen(context), peaks, today: today, fresh: fresh)
            }
            .aspectRatio(WeekMountains.size.w / WeekMountains.size.h, contentMode: .fit)
            // A tap on a mountain opens its day; VoiceOver has the days under it.
            .overlay {
                HStack(spacing: 0) {
                    ForEach(balance.days, id: \.date) { day in
                        Color.clear.contentShape(Rectangle()).onTapGesture { open(day.date) }
                    }
                }
            }
            .accessibilityHidden(true)
        }
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func tap(_ day: WeekBalance.Day) {
        if day.state == .empty, !balance.closed { log(day.date) } else { open(day.date) }
    }

    private var columns: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(balance.days, id: \.date) { day in
                Button { tap(day) } label: { column(day) }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .ignore)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityLabel(Fmt.weekdayTitle(day.date) + ", " + WeekWords.spoken(day, closed: balance.closed) + training(day.date))
                    .accessibilityHint(L10n.tr(day.state == .empty && !balance.closed ? "Otevře zápis jídla" : "Otevře den"))
            }
        }
    }

    /// The violet top of a mountain in words: ", Ride +610 kcal".
    private func training(_ date: String) -> String {
        guard let day = page.days.first(where: { $0.date == date }), day.training > 0 else { return "" }
        let sports = Set((day.workouts ?? []).map(\.sport))
        return ", " + L10n.tr(sports.count == 1 ? sports.first ?? "Trénink" : "Trénink") + " +" + Fmt.int(day.training) + " kcal"
    }

    private func column(_ day: WeekBalance.Day) -> some View {
        let today = day.state == .today, ahead = day.state == .ahead, empty = day.state == .empty
        return VStack(spacing: 1) {
            Text(verbatim: Fmt.weekdayBrief(day.date)).font(.footnote.weight(.semibold)).foregroundStyle(WeekLook.ink)
            if !empty && !(today && day.eaten == 0) {
                Text(verbatim: Fmt.int(ahead ? day.goal : day.eaten))
                    .font(.subheadline.weight(ahead ? .regular : .bold).monospacedDigit())
                    .foregroundStyle(ahead ? WeekLook.muted : WeekLook.ink)
            }
            Text(verbatim: WeekWords.status(day, closed: balance.closed))
                .font(.caption.weight(ahead || (empty && balance.closed) ? .regular : .semibold))
                .foregroundStyle(day.hit ? WeekLook.green : ahead ? WeekLook.muted : WeekLook.ink)
                .lineLimit(empty || day.state == .skipped ? 2 : 1).multilineTextAlignment(.center)
        }
        .lineLimit(1).minimumScaleFactor(0.65)
        .padding(.horizontal, 2).padding(.vertical, 5)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .top)
        .background {
            if today { RoundedRectangle(cornerRadius: 15, style: .continuous).fill(WeekLook.paper).shadow(color: .black.opacity(0.08), radius: 5, y: 2) }
        }
        .contentShape(Rectangle())
    }

    /// The largest text sizes: a row for each day instead of the picture.
    private var rows: some View {
        VStack(spacing: 0) {
            ForEach(balance.days, id: \.date) { day in
                Button { tap(day) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: Fmt.weekdayTitle(day.date)).font(.body.weight(.semibold)).foregroundStyle(WeekLook.ink)
                        Text(verbatim: WeekWords.spoken(day, closed: balance.closed)).font(.body).foregroundStyle(WeekLook.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        if let work = page.days.first(where: { $0.date == day.date }), work.training > 0 {
                            Text(verbatim: "+" + Fmt.int(work.training) + " kcal, " + L10n.tr(work.workouts?.first?.sport ?? "Trénink"))
                                .font(.body).foregroundStyle(WeekLook.ride)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                Rectangle().fill(WeekLook.hairline).frame(height: 1)
            }
        }
    }
}

/// Over the picture: "Saturday" and "Ride +1,960 kcal" with how long it took.
private struct WeekHeadline: View {
    let day: FoodWeek.Day
    let workout: FoodWeek.Day.Workout

    var body: some View {
        HStack(alignment: .center) {
            Text(verbatim: Fmt.weekdayTitle(day.date)).font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.ink)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 1) {
                Text(verbatim: L10n.tr((day.workouts?.count ?? 0) > 1 ? "Trénink" : workout.sport) + " +" + Fmt.int(day.training) + " kcal")
                    .font(.subheadline.weight(.bold)).foregroundStyle(WeekLook.ride)
                if let detail { Text(verbatim: detail).font(.footnote).foregroundStyle(WeekLook.ink) }
            }
        }
        .lineLimit(1).minimumScaleFactor(0.75)
        .padding(.horizontal, 10).padding(.vertical, 4)
        .background(WeekLook.strip)
        .accessibilityElement(children: .combine)
    }

    private var detail: String? {
        let minutes = (day.workouts ?? []).reduce(0) { $0 + ($1.minutes ?? 0) }
        let length = minutes > 0 ? Fmt.duration(Int(minutes.rounded())) : nil
        let planned = workout.kind == "planned" ? L10n.tr("naplánováno") : nil
        let parts = [planned.map(Fmt.capitalized), length].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: ", ")
    }
}

/// The key under a picture; only what the picture has.
struct WeekLegend: View {
    var sport: String?
    var eaten = true
    var sportEaten = false
    var plain = true
    var adjusted = false

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 9) { items }
            HStack(spacing: 6) { items }
            // All five on one line, as approved (a closed week).
            HStack(spacing: 5) { items(gap: 3) }
            FlowLayout(spacing: 9, centered: true) { items }
        }
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }

    private var items: some View { items(gap: 4) }

    @ViewBuilder private func items(gap: CGFloat) -> some View {
        if eaten { item("Snědeno", gap) { swatch(WeekLook.eaten) } }
        if plain { item("Cíl na den", gap) { line(dashed: false) } }
        if let sport {
            item(sport, gap) { swatch(WeekLook.rideFill).overlay { RoundedRectangle(cornerRadius: 2).strokeBorder(WeekLook.ride, lineWidth: 1.5) } }
            if sportEaten { item(L10n.f("%@: snědeno", L10n.tr(sport)), gap) { swatch(WeekLook.rideEaten) } }
        }
        if adjusted { item("Upravený cíl", gap) { line(dashed: true) } }
    }

    private func item(_ title: String, _ gap: CGFloat, @ViewBuilder _ sign: () -> some View) -> some View {
        HStack(spacing: gap) {
            sign()
            Text(verbatim: L10n.tr(title)).font(.caption.weight(.medium)).foregroundStyle(WeekLook.ink).lineLimit(1).fixedSize()
        }
    }

    private func swatch(_ color: Color) -> some View { RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 13, height: 10) }

    private func line(dashed: Bool) -> some View {
        Path { path in
            path.move(to: CGPoint(x: 0, y: 5))
            path.addLine(to: CGPoint(x: 15, y: 5))
        }
        .stroke(WeekLook.ink, style: StrokeStyle(lineWidth: 1.6, dash: dashed ? [4, 3] : []))
        .frame(width: 15, height: 10)
    }
}

// MARK: The balance

private struct WeekBalanceCard: View {
    let page: WeekPage
    let log: (String) -> Void
    let rules: () -> Void
    let answer: (String, Bool) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    private var balance: WeekBalance { page.balance }
    private var words: WeekWords { WeekWords(page: page) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let partial = balance.partial { question(partial) }
            HStack(spacing: 4) {
                Text(verbatim: words.head).font(.subheadline.weight(.bold)).foregroundStyle(WeekLook.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                WeekInfoButton(label: "Jak počítáme týden", action: rules)
            }
            lead
            if balance.todayIndex == 0 {
                WeekButton(title: "Zapsat jídlo") { log(balance.days[0].date) }.padding(.top, 8).padding(.bottom, 4)
            } else {
                Text(verbatim: words.advice).font(.subheadline.weight(.medium)).foregroundStyle(WeekLook.ink)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 2)
                if !balance.closed { rest }
            }
        }
        .padding(.horizontal, 17).padding(.top, 5).padding(.bottom, 15)
        .background(LinearGradient(colors: [WeekLook.paper, WeekLook.sky], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 25, style: .continuous))
    }

    private var lead: some View {
        let left = balance.leftToday
        return Group {
            if balance.closed {
                Text(verbatim: balance.completeDays.isEmpty ? L10n.tr("Bez zápisu") : balance.onTrack ? L10n.tr("Jde to podle plánu")
                     : L10n.f(balance.difference > 0 ? "%@ kcal navíc" : "%@ kcal pod cílem", Fmt.int(abs(balance.difference))))
                    .font(.system(.largeTitle, weight: .bold))
            } else {
                (Text(verbatim: Fmt.int(abs(left))).font(.system(.largeTitle, weight: .bold))
                    + Text(verbatim: " " + L10n.tr(left >= 0 ? "kcal zbývá dnes" : "kcal navíc dnes")).font(.system(.title3, weight: .bold)))
            }
        }
        .foregroundStyle(WeekLook.green)
        .lineLimit(typeSize.isAccessibilitySize ? 3 : 1).minimumScaleFactor(0.7)
    }

    @ViewBuilder private var rest: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        layout { ForEach(words.tiles, id: \.date) { tile($0) } }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 10)
        ViewThatFits(in: .horizontal) {
            HStack { leftLabel; Spacer(minLength: 8); leftValue }
            VStack(alignment: .leading) { leftLabel; leftValue }
        }
        .accessibilityElement(children: .combine)
        if let note = words.note {
            Rectangle().fill(WeekLook.hairline).frame(height: 1).padding(.vertical, 7)
            Text(verbatim: note).font(.caption).foregroundStyle(WeekLook.muted).fixedSize(horizontal: false, vertical: true)
        }
    }

    private var leftLabel: some View { Text("Zbývá na týden").font(.subheadline.weight(.bold)).foregroundStyle(WeekLook.ink) }
    private var leftValue: some View {
        Text(verbatim: Fmt.int(balance.leftThisWeek) + " kcal").font(.headline.weight(.bold)).foregroundStyle(WeekLook.ink)
    }

    private func tile(_ day: WeekBalance.Day) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: day.state == .today ? L10n.tr("Dnes") : Fmt.weekdayTitle(day.date)).font(.subheadline.weight(.bold)).foregroundStyle(WeekLook.muted)
            (Text(verbatim: Fmt.int(day.goal)).font(.title3.weight(.bold)) + Text(verbatim: " kcal").font(.subheadline))
                .foregroundStyle(WeekLook.ink)
            if day.added != 0 {
                (Text(verbatim: Fmt.int(day.target)).strikethrough().font(.subheadline).foregroundColor(WeekLook.muted)
                    + Text(verbatim: "  " + Fmt.signed(day.added)).font(.callout.weight(.bold)).foregroundColor(WeekLook.green))
                    .accessibilityLabel(L10n.f("předtím %@, změna %@", Fmt.int(day.target), Fmt.signed(day.added)))
            } else if day.training, balance.changed.contains(where: { $0.added < 0 }) {
                Text("Den s tréninkem, beze změny").font(.caption).foregroundStyle(WeekLook.muted)
            }
        }
        .lineLimit(2).minimumScaleFactor(0.8)
        .padding(.horizontal, 12).padding(.vertical, 9)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    /// A day gone by with too little logged is not guessed: the user says.
    private func question(_ day: WeekBalance.Day) -> some View {
        let after = balance.difference + day.eaten - day.target
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(spacing: 8))
        return VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: L10n.f("%@: je to všechno?", Fmt.weekdayTitle(day.date))).font(.subheadline.weight(.bold)).foregroundStyle(WeekLook.ink)
            Text(verbatim: L10n.f(after < 0 ? "Zapsáno je jen %1$@ kcal. Jestli je to všechno, jsi zatím %2$@ kcal pod cílem týdne."
                                            : "Zapsáno je jen %1$@ kcal. Jestli je to všechno, jsi zatím %2$@ kcal nad cílem týdne.",
                                  Fmt.int(day.eaten), Fmt.int(abs(after))))
                .font(.footnote).foregroundStyle(WeekLook.muted).fixedSize(horizontal: false, vertical: true)
            layout {
                WeekButton(title: "Je to všechno") { answer(day.date, true) }
                Button { answer(day.date, false) } label: {
                    Text("Den nepočítat").font(.subheadline.weight(.semibold)).foregroundStyle(WeekLook.green)
                        .frame(maxWidth: .infinity, minHeight: 46).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 4)
            Rectangle().fill(WeekLook.hairline).frame(height: 1).padding(.top, 6)
        }
        .padding(.top, 9)
    }
}

// MARK: Averages and water

struct WeekMacro: Identifiable {
    let title: String
    let color: Color
    let eaten: Double
    let target: Double
    var id: String { title }

    static func list(_ values: [(eaten: Double, target: Double)]) -> [WeekMacro] {
        zip([("Sacharidy", WeekLook.carbs), ("Bílkoviny", WeekLook.protein), ("Tuky", WeekLook.fat)], values)
            .map { WeekMacro(title: $0.0.0, color: $0.0.1, eaten: $0.1.eaten, target: $0.1.target) }
    }
}

/// Carbs, protein and fat side by side, each with its bar.
struct WeekMacros: View {
    let macros: [WeekMacro]
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 14))
        layout {
            ForEach(macros) { macro in
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: L10n.tr(macro.title)).font(.subheadline).foregroundStyle(WeekLook.muted)
                    (Text(verbatim: Fmt.int(macro.eaten)).font(.headline.weight(.bold)).foregroundColor(WeekLook.ink)
                        + Text(verbatim: macro.target > 0 ? " / " + Fmt.int(macro.target) + " g" : " g").font(.footnote).foregroundColor(WeekLook.muted))
                    WeekBar(share: macro.target > 0 ? macro.eaten / macro.target : 0, color: macro.color)
                }
                .lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
        }
    }
}

struct WeekBar: View {
    let share: Double
    let color: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(WeekLook.track)
                Capsule().fill(color).frame(width: geo.size.width * min(max(share, 0), 1))
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

private struct WeekAverages: View {
    let page: WeekPage

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let averages = page.averages {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline) { title; Spacer(minLength: 8); count(averages.days) }
                    VStack(alignment: .leading, spacing: 2) { title; count(averages.days) }
                }
                (Text(verbatim: Fmt.int(averages.kcal)).font(.system(.largeTitle, weight: .bold)).foregroundColor(WeekLook.ink)
                    + Text(verbatim: "  / " + Fmt.int(averages.target) + " kcal").font(.callout).foregroundColor(WeekLook.muted))
                    .lineLimit(1).minimumScaleFactor(0.6)
                WeekMacros(macros: WeekMacro.list(averages.macros))
            } else {
                title
                Text(verbatim: L10n.tr(page.balance.closed ? "V tomhle týdnu není žádný celý zapsaný den." : "První denní průměr uvidíš po prvním celém zapsaném dni."))
                    .font(.subheadline).foregroundStyle(WeekLook.muted)
            }
        }
        .weekCard()
    }

    private var title: some View {
        Text("Denní průměry").font(.title3.weight(.semibold)).foregroundStyle(WeekLook.ink).accessibilityAddTraits(.isHeader)
    }

    private func count(_ days: Int) -> some View {
        Text(verbatim: L10n.plural("%lld celých dnů", days)).font(.footnote.weight(.bold)).foregroundStyle(WeekLook.ink)
    }
}

private struct WeekWater: View {
    let page: WeekPage
    let open: (String) -> Void
    @AppStorage(DrinkFigureKind.storageKey) private var figureRaw = DrinkFigureKind.fallback.rawValue
    @AppStorage(DrinkFigureKind.animateKey) private var animate = true
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let score = page.waterDays, figure = DrinkFigureKind.from(figureRaw)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: page.balance.closed ? L10n.pick("Pití", "Water") : L10n.tr("Pití tento týden")).font(.headline)
                    Text(verbatim: score.of == 0 ? L10n.tr("Zatím žádný den") : L10n.plural(page.balance.closed ? "%lld z %lld dnů v cíli" : "%lld z %lld minulých dnů v cíli", score.met, score.of))
                        .font(.title3.weight(.bold)).lineLimit(2).minimumScaleFactor(0.8)
                }
                Spacer(minLength: 8)
                if figure != .line { Color.clear.frame(width: 72, height: 46) }
            }
            // Over the corner, so the figure is large without making the card taller.
            .overlay(alignment: .topTrailing) {
                if figure != .line {
                    // The whale's drawing keeps room over it for the spout.
                    DrinkFigure(kind: figure, fraction: score.of == 0 ? 0 : Double(score.met) / Double(score.of), size: figure == .whale ? 88 : 62,
                                animate: animate, idle: animate ? .once : .off)
                        .offset(x: figure == .whale ? 5 : 0, y: figure == .whale ? -28 : -4)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 0) { drops }
            } else {
                HStack(alignment: .top, spacing: 3) { drops }.padding(.horizontal, -7)
            }
        }
        .foregroundStyle(WeekLook.waterInk)
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(LinearGradient(colors: WeekLook.waterCard, startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private var drops: some View {
        ForEach(Array(page.balance.days.enumerated()), id: \.element.date) { i, day in
            let drop = page.drop(i), today = day.state == .today
            Button { open(day.date) } label: {
                let large = typeSize.isAccessibilitySize
                let layout = large ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 3))
                layout {
                    WeekDrop(drop: drop).frame(width: 22, height: 26)
                    Text(verbatim: large ? Fmt.weekdayTitle(day.date) : Fmt.weekdayBrief(day.date)).font(.caption.weight(.semibold))
                    if let note = note(drop, today: today) { Text(verbatim: note).font(.caption.weight(.semibold)) }
                }
                .lineLimit(1).minimumScaleFactor(0.65)
                .padding(.vertical, 5).padding(.horizontal, large ? 8 : 1)
                .frame(maxWidth: .infinity, minHeight: 60, alignment: large ? .leading : .top)
                .background {
                    if today || isShort(drop) { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(WeekLook.waterDay) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(spoken(i, drop))
        }
    }

    private func isShort(_ drop: WeekPage.Drop) -> Bool { if case .short = drop { true } else { false } }

    private func note(_ drop: WeekPage.Drop, today: Bool) -> String? {
        if today { return L10n.tr("Dnes") }
        if case .short(let ml) = drop { return "−" + Units.volumeShort(ml) }
        return nil
    }

    private func spoken(_ i: Int, _ drop: WeekPage.Drop) -> String {
        let name = Fmt.weekdayTitle(page.days[i].date)
        switch drop {
        case .ahead: return name
        case .none: return name + ", " + L10n.tr("Nezapsáno")
        default:
            guard let water = page.days[i].water else { return name }
            return name + ", " + L10n.f("%@ z %@", Units.volumeText(water.ml), Units.volumeText(water.target))
        }
    }
}

/// A drop filled as far as the day got: with a tick at the goal, dashed for a day ahead.
private struct WeekDrop: View {
    let drop: WeekPage.Drop

    var body: some View {
        let shape = DropShape()
        ZStack {
            shape.fill(WeekLook.water).mask(alignment: .bottom) {
                GeometryReader { geo in
                    Rectangle().frame(height: geo.size.height * fill).frame(maxHeight: .infinity, alignment: .bottom)
                }
            }
            shape.stroke(WeekLook.waterInk, style: StrokeStyle(lineWidth: 1.25, dash: drop == .ahead ? [3, 3] : []))
            if drop == .met {
                Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(WeekLook.onWater).offset(y: 4)
            }
        }
    }

    private var fill: Double {
        switch drop {
        case .met: 1
        case .today(let share): min(max(share, 0), 1)
        default: 0
        }
    }
}

private struct DropShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: 12, y: 2))
        path.addCurve(to: CGPoint(x: 3, y: 17), control1: CGPoint(x: 10, y: 6), control2: CGPoint(x: 3, y: 12))
        path.addArc(center: CGPoint(x: 12, y: 17), radius: 9, startAngle: .degrees(180), endAngle: .degrees(0), clockwise: true)
        path.addCurve(to: CGPoint(x: 12, y: 2), control1: CGPoint(x: 21, y: 12), control2: CGPoint(x: 14, y: 6))
        path.closeSubpath()
        return path.applying(CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 28))
    }
}

// MARK: Small parts

/// The page's full button: dark with light text.
struct WeekButton: View {
    let title: String
    var wide = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).font(.callout.weight(.semibold)).foregroundStyle(WeekLook.paper)
                .lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.center)
                .padding(.horizontal, 16)
                .frame(maxWidth: wide ? .infinity : nil, minHeight: 46)
                .background(WeekLook.ink, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct WeekInfoButton: View {
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "info.circle").scaledFont(18, cap: .denseCap).foregroundStyle(WeekLook.muted)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.trailing, -12)
        .accessibilityLabel(L10n.tr(label))
    }
}

private extension View {
    func weekCard() -> some View {
        padding(.horizontal, 17).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(WeekLook.paper, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

// MARK: How it works

enum WeekGuide: String, Identifiable {
    case chart, balance
    var id: String { rawValue }
}

struct WeekGuideSheet: View {
    let guide: WeekGuide
    let page: WeekPage
    @State private var height: CGFloat = 340
    @State private var head: CGFloat = 72

    var body: some View {
        VStack(spacing: 0) {
            // Over the scrolled text: inside it the system blurs the head as an edge.
            WeekSheetHead(title: L10n.tr(guide == .chart ? "Energie po dnech" : "Bilance týdne"))
                .padding(.horizontal, 20).padding(.top, 16).padding(.bottom, 8)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { head = $0 }
            text
        }
        .presentationDetents([.height(head + height), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(WeekLook.ground)
    }

    private var text: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(lines, id: \.self) { Text(verbatim: $0).font(.body).foregroundStyle(WeekLook.ink).fixedSize(horizontal: false, vertical: true) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 28)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private var lines: [String] {
        let balance = page.balance
        switch guide {
        case .chart:
            return ["Hora je tak vysoká jako cíl dne. Zelená část je to, co máš snědené.",
                    "Fialový vrchol přidává trénink. Vyplní se, když sníš i jeho část.",
                    "Čára nad horou je cíl dne. Přerušovaná čára je cíl, který jsme podle týdne upravili."].map { L10n.tr($0) }
        case .balance:
            let full = balance.completeDays
            var lines: [String] = []
            if !full.isEmpty {
                lines.append(L10n.f("V celých zapsaných dnech máš %@ z %@ kcal. Prázdné a nedopsané dny nepočítáme.",
                                    Fmt.int(full.reduce(0) { $0 + $1.eaten }), Fmt.int(full.reduce(0) { $0 + $1.target })))
            }
            lines.append(L10n.f("V cíli je den do %@ kcal od cíle. Rozdíl týdne do %@ kcal cíle nemění.", Fmt.int(WeekBalance.near), Fmt.int(WeekBalance.tolerance)))
            lines.append(L10n.f("Větší rozdíl rozdělíme mezi dnešek a zbylé dny, nejvýš %@ kcal na den.", Fmt.int(WeekBalance.mostADay)))
            if let minimum = page.days.filter({ $0.training == 0 }).compactMap(\.minimum).min() {
                lines.append(L10n.f("Den s tréninkem nikdy nezkrátíme a pod tvoje minimum %@ kcal nejdeme.", Fmt.int(minimum)))
            } else {
                lines.append(L10n.tr("Den s tréninkem nikdy nezkrátíme."))
            }
            lines.append(L10n.tr("Do dalšího týdne se nic nepřenáší."))
            return lines
        }
    }
}
