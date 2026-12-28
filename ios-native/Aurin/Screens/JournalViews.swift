import SwiftUI

// Deník, the habit journal (src/routes-journal.js): the card on Zdraví with
// the biggest effects and "Doplnit", the morning sheet "Včera" on the first
// open of the day, and the journal of a day: the week, then the day's items
// by part of the day, filled in from the data where it can, ✕ / ✓ where not.
// Item names and values come from the server in the app's language.

// MARK: - Shared pieces

enum JournalStyle {
    /// Each category's colour (the catalogue's tabs and the journal's sections).
    static func color(_ category: String?) -> Color {
        switch category {
        case "sleep": return Palette.indigo
        case "food": return Palette.amber
        case "recovery": return Palette.blue
        case "health": return Palette.rust
        case "meds": return Palette.pink
        default: return Palette.brown
        }
    }

    /// Green with better mornings, rust with worse, grey while the difference
    /// is not clear yet (audit 16.6).
    static func effectColor(_ effect: Int) -> Color {
        JournalText.isClear(effect) ? (effect < 0 ? Palette.rust : Palette.green) : Palette.muted
    }

    /// "HH:mm" of a picked time.
    static func clock(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "HH:mm"
        return f.string(from: date)
    }

    /// Follow-up values as a JSON object for the request body.
    static func json(_ values: [String: Double]) -> JSONValue {
        var out: [String: JSONValue] = [:]
        for (key, value) in values { out[key] = .number(value) }
        return .object(out)
    }

    /// Today at "HH:MM", for the time pickers.
    static func date(from clock: String?) -> Date? {
        guard let clock, clock.count == 5, let h = Int(clock.prefix(2)), let m = Int(clock.suffix(2)) else { return nil }
        return Calendar.current.date(bySettingHour: h, minute: m, second: 0, of: Date())
    }

    /// "úterý", "Tuesday": the journal day's weekday on its own.
    static func weekday(_ isoDate: String) -> String {
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(identifier: "UTC")
        parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: isoDate) else { return isoDate }
        let out = DateFormatter()
        out.locale = Fmt.locale
        out.timeZone = TimeZone(identifier: "UTC")
        out.dateFormat = "cccc"
        return out.string(from: date)
    }
}

/// An item's symbol on a soft circle of its category's colour.
struct JournalIcon: View {
    let symbol: String
    let color: Color
    var size: CGFloat = 32

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.45, weight: .medium))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background(color.opacity(0.18), in: Circle())
            .accessibilityHidden(true)
    }
}

// MARK: - Zdraví

/// On Zdraví (approved screen `journal-widget`): yesterday while it has open
/// items, else today, with the week. A widget, so it can be removed like the others.
struct JournalHealthCard: View {
    @Environment(AppModel.self) private var model
    @State private var data: JournalToday?
    @State private var day: JournalDay?
    /// The first load ended, answered or not: a failed load still shows Log today (606 retest).
    @State private var loaded = false

    var body: some View {
        Group {
            // Nothing until the first answer, so the card doesn't jump from
            // "Log today" to "Yesterday is waiting".
            if loaded, data?.enabled != false {
                RouteCard(route: .journal(data?.card?.date ?? AppModel.localDate(Date()))) { open in
                    JournalWidgetFace(open: data?.card?.open ?? 0, day: day, fill: open)
                        .onTapGesture(perform: open)
                        .accessibilityAction(.default, open)
                }
            }
        }
        .task { await load() }
    }

    /// "13 questions, about 3 minutes": about 12 seconds an answer.
    static func questions(_ count: Int) -> String {
        let minutes = max(1, Int((Double(count) * 12 / 60).rounded()))
        let time = minutes == 1 ? L10n.tr("asi minuta") : L10n.f("asi %@ min", String(minutes))
        return L10n.plural("%lld otázek", count) + ", " + time
    }

    private func load() async {
        if model.demo {
            data = DemoJournal.today
            day = DemoJournal.day
            loaded = true
            return
        }
        let api = model.api
        async let fresh = try? api.journalToday()
        async let yesterday = try? api.journalDay(date: DemoJournal.yesterday)
        if let fresh = await fresh {
            data = fresh
            JournalSwitch.remember(fresh.enabled)
        }
        if let yesterday = await yesterday { day = yesterday }
        loaded = true
    }
}

// MARK: - The morning sheet

/// "Včera": on the first open of the day while yesterday has open items and
/// Ranní otázky are on. Pulled down, it waits on the Zdraví card.
struct JournalMorningPrompt: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @AppStorage("journal.sheetDay") private var shownOn = ""
    @State private var date: String?

    func body(content: Content) -> some View {
        content
            .task(id: phase) {
                guard phase == .active, !model.demo, JournalSwitch.isOn else { return }
                let today = AppModel.localDate(Date())
                guard shownOn != today, let fresh = try? await model.api.journalToday() else { return }
                JournalSwitch.remember(fresh.enabled)
                guard let card = fresh.card, card.ask != false else { return }
                shownOn = today
                date = card.date
            }
            .sheet(item: Binding(get: { date.map(JournalSheetDate.init) }, set: { date = $0?.date })) { d in
                JournalMorningSheet(date: d.date)
            }
    }
}

struct JournalSheetDate: Identifiable {
    let date: String
    var id: String { date }
}

extension View {
    func journalMorningPrompt() -> some View { modifier(JournalMorningPrompt()) }
}

struct JournalMorningSheet: View {
    @Environment(\.dismiss) private var dismiss
    let date: String

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Včera").font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .padding(.top, 24)
                JournalDayEditor(date: date, inSheet: true)
                PrimaryButton(title: L10n.tr("Hotovo")) { dismiss() }
                    .padding(.top, 24)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground(Palette.card)
    }
}

// MARK: - The journal of a day

/// Deník (approved screen `journal`): the week, the chosen day's questions,
/// what its data filled in, and the ways to What affects you, What to track
/// and the settings.
struct JournalView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    @State private var tracking = false
    @State private var reload = 0

    var body: some View {
        DetailScreen(glow: Palette.Glow.today, title: "Deník") {
            JournalTitle()
                .padding(.top, 8)
            JournalDayEditor(date: date, inSheet: false, reload: reload)
            JournalRows { tracking = true }.padding(.top, 20)
        }
        .sheet(isPresented: $tracking, onDismiss: { reload += 1 }) { JournalEditorView() }
        // Turned off in its settings: there is nothing to come back to.
        .onAppear { if !model.demo, !JournalSwitch.isOn { dismiss() } }
    }
}

struct JournalTitle: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { title; Spacer(minLength: 8); link }
            VStack(alignment: .leading, spacing: 8) { title; link }
        }
    }

    private var title: some View {
        Text("Deník").font(Typo.number(40)).kerning(-0.6).foregroundStyle(Palette.ink).fixedSize().accessibilityAddTraits(.isHeader)
    }

    private var link: some View {
        Button { model.push(.journalImpact) } label: {
            Text("Co na tebe působí").scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .padding(.horizontal, 16).frame(minHeight: 44)
                .background(Color(light: 0xFBFAF7, dark: 0x3A3E42), in: Capsule())
        }
        .buttonStyle(.plain)
        .fixedSize()
    }
}

/// What to track and Journal settings.
struct JournalRows: View {
    let track: () -> Void

    var body: some View {
        OpenedCard {
            Button(action: track) { row(L10n.tr("Co sledovat")) }.buttonStyle(.plain)
            OpenedLine().padding(.vertical, 4)
            NavigationLink { JournalSettingsView() } label: { row(L10n.pick("Nastavení deníku", "Journal settings")) }.buttonStyle(.plain)
        }
    }

    private func row(_ title: String) -> some View {
        HStack {
            Text(verbatim: title).scaledFont(16).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            RowChevron()
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}

/// The day itself: in the journal with its week and the question, in the
/// morning sheet without them.
struct JournalDayEditor: View {
    @Environment(AppModel.self) private var model
    @State private var date: String
    let inSheet: Bool
    /// Bumped after Co sledovat closes: the day loads again.
    var reload = 0
    @State private var day: JournalDay?
    @State private var error: String?
    @State private var valueItem: JournalItem?
    /// Nemoc ticked for today or yesterday: the day is a rest day (src/morning-checkin.js),
    /// and the status Nemoc is offered, as the sick check-in did.
    @State private var offerSick = false
    /// Items the data could fill in but didn't, asked on this visit: a row
    /// stays where it is after its answer.
    @State private var asked: Set<String> = []

    /// `day`: already loaded (the pictures in the tests).
    init(date: String, inSheet: Bool, reload: Int = 0, day: JournalDay? = nil) {
        _date = State(initialValue: date)
        _day = State(initialValue: day)
        self.inSheet = inSheet
        self.reload = reload
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let day {
                if !inSheet {
                    JournalWeek(days: day.week, chosen: date) { date = $0 }.padding(.top, 14)
                }
                // Another day tapped: its answers, never the last day's under its name.
                if !model.demo && day.date != date {
                    if error == nil { ProgressView().frame(maxWidth: .infinity).padding(.top, 40) }
                } else {
                    content(JournalLists(day, asked: asked), day: day)
                }
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust).padding(.top, 12) }
            } else if let error {
                Text(error).font(Typo.sentence(19)).foregroundStyle(Palette.secondary).padding(.top, 40)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            }
        }
        .task(id: date + "|" + String(reload)) { await load() }
        .alert("Přepnout stav na Nemoc?", isPresented: $offerSick) {
            Button("Přepnout") { Task { try? await model.setAthleteStatus("sick", until: nil, note: nil) } }
            Button("Teď ne", role: .cancel) {}
        } message: {
            Text("Dnes kouč plánuje jen odpočinek. Se stavem Nemoc to platí, dokud se neuzdravíš.")
        }
        .sheet(item: $valueItem) { item in
            if item.key == "mood" {
                JournalMoodSheet(item: item, date: date) { body in await save(body) }
            } else {
                JournalValueSheet(item: item, date: date) { body in await save(body) }
            }
        }
    }

    @ViewBuilder private func content(_ lists: JournalLists, day: JournalDay) -> some View {
        if !inSheet {
            VStack(alignment: .leading, spacing: 5) {
                Text(verbatim: lists.question(day)).font(Typo.number(32)).kerning(-0.4).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                HStack(alignment: .firstTextBaseline) {
                    Text(verbatim: Fmt.capitalized(Fmt.weekdayDayMonth(day.date))).foregroundStyle(Palette.muted)
                    Spacer(minLength: 8)
                    if lists.left > 0 {
                        Text(verbatim: String(format: L10n.pick("zbývá %@", "%@ left"), String(lists.left))).fontWeight(.semibold).foregroundStyle(Palette.amber)
                    }
                }
                .scaledFont(15)
            }
            .padding(.horizontal, 2).padding(.top, 22).padding(.bottom, 14)
        }
        if day.sections.isEmpty {
            Text("Nic nesleduješ. Vyber si to v Co sledovat.")
                .font(Typo.sentence(19)).foregroundStyle(Palette.secondary)
                .padding(.top, inSheet ? 20 : 0)
        }
        VStack(spacing: 8) {
            ForEach(lists.own) { item in
                ownRow(item)
                    .background(inSheet ? Palette.ink.opacity(0.05) : Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .contextMenu { menu(item) }
            }
        }
        .padding(.top, inSheet ? 16 : 0)
        // Only the own ✓ and ✕ of the day before, onto open rows; all can be changed after.
        if !inSheet, lists.left > 0 {
            Button { Task { await copyYesterday() } } label: {
                Text(verbatim: L10n.pick("Stejně jako den předtím", "Same as the day before")).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(Palette.ink.opacity(0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
            .buttonStyle(.plain)
            .padding(.top, 12)
        }
        if !lists.data.isEmpty {
            Text(verbatim: L10n.pick("Z tvých dat", "From your data")).scaledFont(15, weight: .semibold).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
                .padding(.horizontal, 2).padding(.top, 26).padding(.bottom, 10)
            VStack(spacing: 0) {
                ForEach(Array(lists.data.enumerated()), id: \.element.id) { i, item in
                    if i > 0 { OpenedLine() }
                    dataRow(item).contextMenu { menu(item) }
                }
            }
            .background(inSheet ? Palette.ink.opacity(0.05) : Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
    }

    /// An own question: the picture, the name with its value, No and Yes; a ✓
    /// of a habit with details opens them under it.
    private func ownRow(_ item: JournalItem) -> some View {
        let chosen = item.isAnswered ? item.answer : nil
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                JournalPicture(item: item)
                name(item, value: JournalLists.value(item), strong: true)
                Spacer(minLength: 4)
                JournalPick(name: item.name, chosen: chosen) { value in pick(item, value) }
            }
            .padding(.leading, 12).padding(.trailing, 10)
            .frame(minHeight: 64)
            followUps(item)
        }
    }

    /// How long and when, after the user's own Yes.
    @ViewBuilder private func followUps(_ item: JournalItem) -> some View {
        if item.isYesNo, item.answer == 1, item.follow?.isEmpty == false, item.fromData != true {
            JournalFollowUps(item: item) { extra in Task { await saveExtra(item, extra) } }
                .padding(.leading, 64).padding(.trailing, 12).padding(.bottom, 12)
        }
    }

    /// A habit the day's data can fill in; what they haven't yet is asked here too.
    private func dataRow(_ item: JournalItem) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            dataAnswer(item)
            followUps(item)
        }
    }

    private func dataAnswer(_ item: JournalItem) -> some View {
        HStack(spacing: 12) {
            JournalPicture(item: item)
            name(item, value: item.isAnswered ? JournalLists.dataValue(item) : L10n.pick("Doplní se samo", "Fills in by itself"), strong: false)
            Spacer(minLength: 4)
            if !item.isAnswered {
                JournalPick(name: item.name, chosen: nil) { value in pick(item, value) }
            } else {
                if !item.isYesNo {
                    Button { valueItem = item } label: {
                        Text("Upravit").scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 6).frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.tr("Upravit") + ", " + item.name)
                }
                Button { turn(item) } label: { JournalDataMark(yes: item.answer == 1) }
                    .buttonStyle(.plain)
                    .accessibilityLabel(item.name + ", " + L10n.tr(item.answer == 1 ? "Ano" : "Ne") + (item.fromData == true ? ", " + L10n.tr("Vyplněno z dat") : ""))
            }
        }
        .padding(.leading, 12).padding(.trailing, 10)
        .frame(minHeight: 64)
    }

    private func name(_ item: JournalItem, value: String?, strong: Bool) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: item.name).scaledFont(16, weight: strong ? .semibold : .regular).foregroundStyle(Palette.ink)
            if let value { Text(verbatim: value).scaledFont(14).foregroundStyle(Palette.muted) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }

    /// Held: Vždy ne / Vždy ano / Nesledovat.
    @ViewBuilder private func menu(_ item: JournalItem) -> some View {
        if item.fixed != 0 {
            Button { Task { await fix(item, 0) } } label: { Label("Vždy ne", systemImage: "xmark") }
        }
        if item.fixed != 1, item.type != "time" {
            Button { Task { await fix(item, 1) } } label: { Label("Vždy ano", systemImage: "checkmark") }
        }
        if item.fixed != nil {
            Button { Task { await fix(item, nil) } } label: { Label("Ptát se zase", systemImage: "arrow.uturn.backward") }
        }
        Button(role: .destructive) { Task { await untrack(item) } } label: { Label("Nesledovat", systemImage: "eye.slash") }
    }

    /// No or Yes tapped: the chosen one again clears it, a Yes of a quantity,
    /// a time or a scale opens its sheet (where the answer can be deleted too).
    private func pick(_ item: JournalItem, _ value: Int) {
        if value == 1, !item.isYesNo { valueItem = item; return }
        let same = item.isAnswered && item.answer == value
        // "Always" keeps its answer; the other half changes it for this day.
        if same, item.fixed != nil { return }
        Task { await setAnswer(item, same ? nil : value) }
    }

    /// The data's answer turned around for this day; an own one gives way to the data again.
    private func turn(_ item: JournalItem) {
        let own = item.fromData != true && item.fixed == nil
        if own, !item.isYesNo { valueItem = item; return }
        if !own, item.answer != 1, !item.isYesNo { valueItem = item; return }
        Task { await setAnswer(item, own ? nil : (item.answer == 1 ? 0 : 1)) }
    }

    // MARK: Loading and saving

    private func load() async {
        if model.demo {
            if day == nil { day = DemoJournal.day }
            return
        }
        let asked = date
        do {
            let loaded = try await model.api.journalDay(date: asked)
            guard asked == date else { return }
            if day?.date != loaded.date { self.asked = [] }
            self.asked.formUnion(JournalLists.asks(loaded))
            day = loaded
            error = nil
            await moodFromHealth(loaded)
        } catch {
            guard asked == date else { return }
            self.error = error.localizedDescription
        }
    }

    /// A mood logged in Apple Health (Apple Watch, Mindfulness) fills in a day without one.
    private func moodFromHealth(_ loaded: JournalDay) async {
        guard let mood = loaded.sections.flatMap(\.items).first(where: { $0.key == "mood" }), !mood.isAnswered,
              let logged = await MoodHealth.logged(on: loaded.date), loaded.date == date else { return }
        let body: JSONObject = ["date": .string(loaded.date), "key": .string("mood"), "answer": .number(1),
                                "amount": .number(Double(logged.level)), "extra": .object(["labels": .number(Double(logged.labels))])]
        _ = await save(body)
    }

    private func update(_ key: String, _ change: (inout JournalItem) -> Void) {
        guard var d = day else { return }
        for s in d.sections.indices {
            for i in d.sections[s].items.indices where d.sections[s].items[i].key == key {
                change(&d.sections[s].items[i])
            }
        }
        day = d
    }

    private func setAnswer(_ item: JournalItem, _ value: Int?) async {
        update(item.key) { $0.answer = value; $0.answered = value != nil; $0.fromData = false; $0.fixed = nil }
        var body: JSONObject = ["date": .string(date), "key": .string(item.key)]
        if let value { body["answer"] = JSONValue.number(Double(value)) } else { body["answer"] = JSONValue.null }
        if value == 1, let extra = item.extra { body["extra"] = JournalStyle.json(extra) }
        if let failure = await save(body) { error = failure; return }
        if item.key == "sick", !model.demo { await sickChanged(on: value == 1) }
        if item.key == "night_shift" { await nightShiftChanged() }
    }

    /// Today and the coach follow a Nemoc of today or yesterday; a ✓ offers the status.
    private func sickChanged(on: Bool) async {
        let today = AppModel.localDate(Date())
        guard date == today || date == AppModel.shift(today, by: -1) else { return }
        if on, model.athleteStatus?.status != "sick" { offerSick = true }
        await model.refresh()
    }

    /// A night shift takes that evening's bedtime away: Today, its widget and the
    /// reminder already planned on the phone follow at once.
    private func nightShiftChanged() async {
        let today = AppModel.localDate(Date())
        guard !model.demo, date == today || date == AppModel.shift(today, by: -1) else { return }
        await model.refresh()
    }

    private func saveExtra(_ item: JournalItem, _ extra: [String: Double]) async {
        update(item.key) { $0.extra = extra }
        let body: JSONObject = ["date": .string(date), "key": .string(item.key), "answer": .number(1), "extra": JournalStyle.json(extra)]
        if let failure = await save(body) { error = failure }
    }

    private func fix(_ item: JournalItem, _ answer: Int?) async {
        if model.demo {
            update(item.key) { row in
                row.fixed = answer
                row.answer = answer ?? row.answer
                row.answered = answer != nil || row.answered == true
                row.short = answer.map { L10n.tr($0 == 1 ? "vždy ano" : "vždy ne") } ?? row.short
            }
            return
        }
        do {
            let saved = try await model.api.setJournalFixed(key: item.key, answer: answer, date: date)
            if saved.date == date { day = saved }
            error = nil
            if item.key == "night_shift" { await nightShiftChanged() }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func untrack(_ item: JournalItem) async {
        guard var d = day else { return }
        for s in d.sections.indices { d.sections[s].items.removeAll { $0.key == item.key } }
        d.sections.removeAll { $0.items.isEmpty }
        day = d
        guard !model.demo, let catalog = try? await model.api.journalCatalog() else { return }
        try? await model.api.setJournalPinned(catalog.pinned.filter { $0 != item.key })
    }

    /// Saves an answer; the day comes back with it. Nil on success, else the message.
    private func save(_ body: JSONObject) async -> String? {
        if model.demo {
            applyDemo(body)
            return nil
        }
        do {
            let saved = try await model.api.saveJournalEntry(body)
            // An answer of a day left meanwhile stays off the day shown now.
            if saved.date == date { day = saved }
            error = nil
            return nil
        } catch {
            await load()
            return error.localizedDescription
        }
    }

    private func copyYesterday() async {
        guard !model.demo else { return }
        let asked = date
        do {
            let saved = try await model.api.copyJournalYesterday(date: asked)
            if saved.date == date { day = saved }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// The sample journal changes only on the phone.
    private func applyDemo(_ body: JSONObject) {
        guard case .string(let key)? = body["key"] else { return }
        let answer: Int?
        switch body["answer"] {
        case .none: answer = 1
        case .some(.null): answer = nil
        case .some(let given): answer = Int(given.number ?? 1)
        }
        let amount = body["amount"]?.number
        let time = body["time"]?.string
        update(key) { item in
            item.answer = answer
            item.answered = answer != nil
            item.fromData = false
            item.fixed = nil
            if item.type == "amount" {
                let value: Double = answer == 1 ? (amount ?? 0) : 0
                item.amount = value
                item.time = answer == 1 ? time : nil
                var text = JournalText.amount(value)
                let unit = item.unitText(for: value)
                if !unit.isEmpty { text += " " + unit }
                item.short = answer == nil ? nil : text
            } else if item.type == "time" {
                item.time = answer == 1 ? time : nil
                item.short = answer == 0 ? L10n.tr("Ne") : nil
            } else if item.type == "scale" {
                item.amount = amount
                item.short = amount.map { JournalText.amount($0) }
            }
        }
    }
}

/// A ✓ item's follow-ups inline: a stepper (Kolik minut) or chips (Teplota).
struct JournalFollowUps: View {
    let item: JournalItem
    let save: ([String: Double]) -> Void
    @State private var values: [String: Double]

    init(item: JournalItem, save: @escaping ([String: Double]) -> Void) {
        self.item = item
        self.save = save
        var start: [String: Double] = [:]
        for f in item.follow ?? [] {
            if let v = item.extra?[f.key] ?? f.initial { start[f.key] = v }
        }
        _values = State(initialValue: start)
    }

    var body: some View {
        VStack(spacing: 10) {
            ForEach(item.follow ?? [], id: \.key) { f in
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        label(f).lineLimit(1)
                        Spacer(minLength: 8)
                        control(f)
                    }
                    // Large text: the control under its name.
                    VStack(alignment: .leading, spacing: 6) {
                        label(f)
                        control(f)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    private func label(_ f: JournalFollow) -> some View {
        Text(verbatim: f.label).font(Typo.small).foregroundStyle(Palette.muted)
    }

    @ViewBuilder private func control(_ f: JournalFollow) -> some View {
        if f.kind == "chips" { chips(f) } else { stepper(f) }
    }

    private func stepper(_ f: JournalFollow) -> some View {
        let value = values[f.key] ?? f.initial ?? 0
        return HStack(spacing: 12) {
            stepButton("minus", label: "Méně", of: f, value) { change(f, by: -(f.step ?? 1)) }
            Text(verbatim: JournalText.amount(value)).font(Typo.number(24)).foregroundStyle(Palette.ink)
                .frame(minWidth: 34)
            stepButton("plus", label: "Více", of: f, value) { change(f, by: f.step ?? 1) }
        }
    }

    private func chips(_ f: JournalFollow) -> some View {
        HStack(spacing: 6) {
            ForEach(f.options ?? [], id: \.self) { option in
                let on = values[f.key] == option
                Button {
                    values[f.key] = option
                    save(values)
                } label: {
                    // The unit only on the chosen chip, so five chips fit one row ("70…").
                    Text(verbatim: JournalText.amount(option) + (on ? f.unit.map { " " + $0 } ?? "" : ""))
                        .scaledFont(13, weight: .medium, cap: .denseCap).lineLimit(1).fixedSize()
                        .foregroundStyle(on ? Palette.onButton : Palette.ink)
                        .padding(.horizontal, 10).frame(height: 30)
                        .tapTarget(width: 44, height: 30)
                        .background(on ? Palette.button : Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private func stepButton(_ symbol: String, label: String, of f: JournalFollow, _ value: Double, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 30, height: 30).background(Palette.track, in: Circle())
                .tapTarget(width: 30, height: 30)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(f.label + ", " + L10n.tr(label))
        .accessibilityValue(JournalText.amount(value) + (f.unit.map { " " + $0 } ?? ""))
    }

    private func change(_ f: JournalFollow, by step: Double) {
        let current = values[f.key] ?? f.initial ?? 0
        let low = f.low ?? 0
        let high = f.high ?? 1000
        values[f.key] = Swift.min(high, Swift.max(low, current + step))
        save(values)
    }
}

// MARK: - Amount, time or scale

/// The sheet of a quantity (stepper, and the time of the last one for alcohol
/// and caffeine), a time (a wheel) or a scale (1–5). "Nic" / "Ne" is ✕;
/// "Smazat odpověď" makes it unanswered again.
struct JournalValueSheet: View {
    @Environment(\.dismiss) private var dismiss
    let item: JournalItem
    let date: String
    let save: (JSONObject) async -> String?
    @State private var amount: Double
    @State private var time: Date
    @State private var hasTime: Bool
    @State private var level: Int?
    @State private var busy = false
    @State private var error: String?
    @State private var detent: PresentationDetent

    init(item: JournalItem, date: String, save: @escaping (JSONObject) async -> String?) {
        self.item = item
        self.date = date
        self.save = save
        var start = item.usual ?? 1
        if let given = item.amount, given > 0 { start = given }
        _amount = State(initialValue: start)
        _time = State(initialValue: JournalStyle.date(from: item.time) ?? JournalStyle.date(from: item.late) ?? Date())
        _hasTime = State(initialValue: item.time != nil)
        let wheel = item.type == "time" || (item.withTime == true && item.time != nil)
        _detent = State(initialValue: wheel ? .large : .medium)
        _level = State(initialValue: item.type == "scale" ? item.amount.map { Int($0) } : nil)
    }

    private var step: Double { item.step ?? 1 }
    private var limit: Double { item.limit ?? 100000 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    JournalIcon(symbol: item.icon, color: JournalStyle.color(item.category), size: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: item.name).font(.headline).foregroundStyle(Palette.ink)
                        Text(verbatim: Fmt.capitalized(JournalStyle.weekday(date))).font(Typo.small).foregroundStyle(Palette.muted)
                    }
                }
                editor
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
            }
            .padding(24)
        }
        // Save stays at the bottom, so the time wheel never pushes it off the sheet.
        .sheetActions {
            VStack(spacing: 10) {
                PrimaryButton(title: L10n.tr("Uložit"), busy: busy) { submit(1) }
                    .disabled(busy || (item.type == "scale" && level == nil))
                HStack(spacing: 10) {
                    SecondaryButton(title: item.type == "amount" ? "Nic" : "Ne") { submit(0) }
                    if item.isAnswered && item.fromData != true {
                        SecondaryButton(title: "Smazat odpověď") { submit(nil) }
                    }
                }
                .disabled(busy)
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 12).padding(.bottom, 8)
        }
        .presentationDetents([.medium, .large], selection: $detent)
        .glassSheetBackground()
        // Turning on the time shows the wheel: the sheet grows to show it whole.
        .onChange(of: hasTime) { _, on in
            if on { withMotion(.snappy) { detent = .large } }
        }
    }

    @ViewBuilder private var editor: some View {
        switch item.type {
        case "amount":
            VStack(spacing: 14) {
                HStack {
                    roundButton("minus", label: "Méně") { amount = Swift.max(0, ((amount - step) * 100).rounded() / 100) }
                    Spacer()
                    VStack(spacing: 0) {
                        Text(verbatim: JournalText.amount(amount)).font(Typo.number(44)).foregroundStyle(Palette.ink)
                        Text(verbatim: item.unitText(for: amount)).font(Typo.small).foregroundStyle(Palette.muted)
                    }
                    Spacer()
                    roundButton("plus", label: "Více") { amount = Swift.min(limit, ((amount + step) * 100).rounded() / 100) }
                }
                .padding(12)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                if item.withTime == true {
                    Toggle(isOn: $hasTime) { Text("Čas posledního").font(.body).foregroundStyle(Palette.ink) }
                        .toggleStyle(AurinToggleStyle())
                    if hasTime {
                        DatePicker("", selection: $time, displayedComponents: .hourAndMinute)
                            .datePickerStyle(.wheel).labelsHidden().frame(maxWidth: .infinity)
                    }
                }
            }
        case "time":
            DatePicker("", selection: $time, displayedComponents: .hourAndMinute)
                .datePickerStyle(.wheel).labelsHidden().frame(maxWidth: .infinity)
        default:
            HStack(spacing: 8) {
                ForEach(1...5, id: \.self) { n in
                    let on = level == n
                    Button { level = n } label: {
                        Text(verbatim: String(n)).font(Typo.number(26))
                            .foregroundStyle(on ? Palette.onButton : Palette.ink)
                            .frame(maxWidth: .infinity).frame(height: 56)
                            .background(on ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
    }

    private func roundButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(20, weight: .medium, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 44, height: 44).background(Palette.track, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
        .accessibilityValue(JournalText.amount(amount) + " " + item.unitText(for: amount))
    }

    /// 1 ✓ with the value, 0 ✕, nil clears.
    private func submit(_ answer: Int?) {
        var body: JSONObject = ["date": .string(date), "key": .string(item.key)]
        if let answer {
            body["answer"] = .number(Double(answer))
        } else {
            body["answer"] = JSONValue.null
        }
        if answer == 1 {
            switch item.type {
            case "amount":
                body["amount"] = .number(amount)
                if item.withTime == true && hasTime { body["time"] = .string(JournalStyle.clock(time)) }
            case "time":
                body["time"] = .string(JournalStyle.clock(time))
            case "scale":
                if let level { body["amount"] = .number(Double(level)) }
            default:
                break
            }
        }
        busy = true
        error = nil
        let request = body
        Task {
            let failure = await save(request)
            busy = false
            if let failure { error = failure } else { dismiss() }
        }
    }
}

private extension View {
    /// The sheet's buttons at the bottom: on iOS 26 over the sheet's glass, with
    /// the system's soft edge fading the rows out under them; before it on the
    /// paper with a hairline above.
    @ViewBuilder func sheetActions<A: View>(@ViewBuilder _ actions: () -> A) -> some View {
        let actions = actions()
        #if compiler(>=6.2)
        if #available(iOS 26, *) {
            safeAreaBar(edge: .bottom, spacing: 0) { actions }
        } else {
            paperActions(actions)
        }
        #else
        paperActions(actions)
        #endif
    }

    func paperActions(_ actions: some View) -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) {
            actions
                .background(Palette.background)
                .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
        }
    }
}
