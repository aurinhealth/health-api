import SwiftUI

/// Vstávání on Dnes v noci (and Budíky in Nastavení → Spánek): tomorrow's wake
/// time with a change for tomorrow only, every alarm with its time, days and
/// own sleep goal (work days, the weekend and up to three for other days, a
/// day belongs to one alarm), ringing on the iPhone with Snooze, and the
/// bedtime it gives. Saved together with Hotovo.
struct AlarmsSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let store: SettingsStore

    @State private var alarms: [Item] = []
    /// Tomorrow's own wake time (sleepTonight.wake), nil = the alarm's.
    @State private var once: Date?
    @State private var onceChanged = false
    /// The wheel open: an alarm's id, "once" or "snooze".
    @State private var open: String?
    @State private var note: String?
    @State private var saving = false
    /// Snooze as the sheet opened: a change sets the watch's backup again too.
    @State private var snooze: [Int] = []
    /// "Budit mě v iPhonu" as the sheet opened, and whether Hotovo saved: closed
    /// with the cross, the toggles go back, so they never say what AlarmKit doesn't do (Astra check of 677).
    @State private var ringAtOpen = false
    @State private var saved = false
    @AppStorage("systemAlarm") private var systemAlarm = false
    @AppStorage(SystemAlarm.snoozeKey) private var snoozeOn = true
    @AppStorage(SystemAlarm.snoozeMinutesKey) private var snoozeMinutes = 5

    struct Item: Identifiable, Equatable {
        enum Kind { case work, weekend, other }
        let id: String
        let kind: Kind
        var on: Bool
        var time: Date
        var days: Int
        /// Minutes, 0 = Auto.
        var goal: Int
    }

    private var tonight: HealthSnapshot.Tonight? { model.health?.sleep.tonight }

    var body: some View {
        SheetFrame(title: "Vstávání", fitted: false) {
            VStack(alignment: .leading, spacing: 18) {
                tomorrowCard
                caption("Budíky")
                VStack(spacing: 10) {
                    ForEach($alarms) { $item in alarmCard($item) }
                    Text("Každý den patří jednomu budíku. Klepnutím na den ho přesuneš sem, budíku vždy zůstane aspoň jeden den.")
                        .font(Typo.small).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    if alarms.filter({ $0.kind == .other }).count < 3 {
                        Button { addAlarm() } label: {
                            Text("Přidat budík").font(.body.weight(.medium)).foregroundStyle(Palette.green)
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .background { RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.faint, style: StrokeStyle(lineWidth: 1, dash: [4, 4])) }
                        }
                        .buttonStyle(.plain)
                    }
                }
                if SystemAlarm.supported { ringing }
                bedtime
                if alarms.contains(where: { $0.kind == .other && $0.days == 0 }) {
                    Text("Vyber budíku aspoň jeden den.").font(Typo.small).foregroundStyle(Palette.rust)
                }
                PrimaryButton(title: L10n.tr("Hotovo")) { Task { await save() } }
                    .disabled(saving || alarms.contains { $0.kind == .other && $0.days == 0 })
            }
        }
        .glassSheetBackground()
        .onAppear(perform: fill)
        .onDisappear {
            guard !saved, snooze.count == 2 else { return }
            systemAlarm = ringAtOpen
            snoozeOn = snooze[0] == 1
            snoozeMinutes = snooze[1]
        }
        // A day added to one alarm leaves the others, unless it was their last.
        .onChange(of: alarms.map(\.days)) { old, new in
            guard old.count == new.count, let i = new.indices.first(where: { new[$0] != old[$0] }) else { return }
            let added = new[i] & ~old[i]
            guard added != 0 else { return }
            for j in alarms.indices where j != i {
                alarms[j].days = SleepSettingsForm.without(added, in: alarms[j].days)
            }
        }
    }

    // MARK: Tomorrow

    private var tomorrowCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            caption(L10n.f("Zítra, %@", tomorrowName))
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        if let wake = tomorrowWake {
                            Text(verbatim: ClockText.format(minutes: wake)).font(Typo.number(40)).foregroundStyle(Palette.green)
                        } else {
                            Text("Bez budíku").font(Typo.heading(28)).foregroundStyle(Palette.ink)
                        }
                        Text(verbatim: tomorrowSource).font(Typo.small).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 8)
                    Button {
                        if once != nil {
                            once = nil
                            onceChanged = true
                            open = nil
                        } else {
                            once = SleepSettingsForm.clock(SleepSettingsForm.text(minutes: tomorrowWake ?? 7 * 60))
                            onceChanged = true
                            open = "once"
                        }
                    } label: {
                        Text(once != nil ? "Zrušit" : "Změnit jen zítra").font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 16).frame(minHeight: 44)
                            .background { Capsule().fill(Palette.track) }
                    }
                    .buttonStyle(.plain)
                }
                .padding(16)
                if open == "once", once != nil {
                    DatePicker("Zítra vstávám", selection: Binding(get: { once ?? Date() }, set: { once = $0; onceChanged = true }),
                               displayedComponents: .hourAndMinute)
                        .datePickerStyle(.wheel).labelsHidden()
                        .environment(\.locale, SleepSettingsForm.pickerLocale)
                        .frame(maxWidth: .infinity)
                        .padding(.bottom, 8)
                }
            }
            .cardSurface(cornerRadius: 18)
        }
    }

    /// Tomorrow's weekday (Calendar's, 1 = Sunday).
    private var tomorrowWeekday: Int {
        let evening = tonight?.date.flatMap(WatchSnapshot.Alarm.day) ?? Date()
        let morning = Calendar.current.date(byAdding: .day, value: 1, to: evening) ?? evening
        return Calendar(identifier: .gregorian).component(.weekday, from: morning)
    }

    private var tomorrowName: String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Fmt.locale
        let names = calendar.standaloneWeekdaySymbols
        return names.indices.contains(tomorrowWeekday - 1) ? names[tomorrowWeekday - 1] : ""
    }

    /// The alarm that rings tomorrow: one for other days first, then the weekend, then work days.
    private func alarm(on weekday: Int) -> Item? {
        let ringing = alarms.filter { $0.on && AlarmDays.has($0.days, weekday) }
        return ringing.first { $0.kind == .other } ?? ringing.first { $0.kind == .weekend } ?? ringing.first
    }

    private var tomorrowWake: Int? {
        if let once { return minutes(once) }
        return alarm(on: tomorrowWeekday).map { minutes($0.time) }
    }

    private var tomorrowSource: String {
        if once != nil { return L10n.tr("Jen zítra, budíky dál beze změny") }
        guard let item = alarm(on: tomorrowWeekday) else { return L10n.tr("Žádný budík na tento den") }
        return L10n.f("Z budíku: %@", title(item))
    }

    // MARK: Alarms

    private func alarmCard(_ item: Binding<Item>) -> some View {
        let value = item.wrappedValue
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                Button {
                    withMotion(.easeOut(duration: 0.2)) { open = open == value.id ? nil : value.id }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: title(value)).font(.subheadline).foregroundStyle(Palette.muted)
                        Text(verbatim: ClockText.format(minutes: minutes(value.time))).font(Typo.number(34))
                            .foregroundStyle(value.on ? Palette.ink : Palette.faint)
                        if value.on, value.days != 0 {
                            Text(verbatim: L10n.f("Do postele %@", ClockText.format(minutes: bed(for: value)))).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("Změní čas budíku")
                if value.kind == .other {
                    Button { alarms.removeAll { $0.id == value.id } } label: {
                        Text("Smazat").font(.subheadline).foregroundStyle(Palette.rust).frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                } else {
                    Toggle("", isOn: item.on).labelsHidden().toggleStyle(AurinToggleStyle())
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            if open == value.id {
                DatePicker("Vstávám v", selection: item.time, displayedComponents: .hourAndMinute)
                    .datePickerStyle(.wheel).labelsHidden()
                    .environment(\.locale, SleepSettingsForm.pickerLocale)
                    .frame(maxWidth: .infinity)
            }
            if value.on {
                SettingsDivider()
                HStack {
                    Text("Cíl spánku").font(.body).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Picker("Cíl spánku", selection: item.goal) {
                        Text(verbatim: L10n.f("Auto, %@", Fmt.duration(tonight?.autoNeed ?? 480))).tag(0)
                        ForEach(SleepSettingsForm.goals, id: \.self) { Text(verbatim: L10n.f("aspoň %@", Fmt.duration($0))).tag($0) }
                    }
                    .pickerStyle(.menu).tint(Palette.muted).labelsHidden()
                }
                .padding(.leading, 16).padding(.trailing, 8).frame(minHeight: 50)
                ReminderWeekdayChips(days: item.days)
                    .padding(.horizontal, 16).padding(.bottom, 14)
            }
        }
        .cardSurface(cornerRadius: 18)
    }

    /// "Pracovní dny" and "Víkend" on their usual days, else the days: "Po–Čt", "Každý pátek".
    private func title(_ item: Item) -> String {
        switch item.kind {
        case .work where item.days == AlarmDays.work: return L10n.tr("Pracovní dny")
        case .weekend where item.days == AlarmDays.weekend: return L10n.tr("Víkend")
        default: return item.days == 0 ? L10n.tr("Vyber dny") : Fmt.capitalized(ReminderDays.summary(item.days))
        }
    }

    private func addAlarm() {
        let id = "other-\(UUID().uuidString)"
        alarms.append(Item(id: id, kind: .other, on: true, time: SleepSettingsForm.clock("07:00"), days: 0, goal: 0))
        open = id
    }

    // MARK: Ringing

    private var ringing: some View {
        VStack(alignment: .leading, spacing: 8) {
            caption("Zvonění")
            VStack(spacing: 0) {
                SettingsToggle(title: "Budit mě v iPhonu", isOn: $systemAlarm.animation(.easeOut(duration: 0.2)))
                if systemAlarm {
                    SettingsDivider()
                    SettingsToggle(title: "Odložit", isOn: $snoozeOn.animation(.easeOut(duration: 0.2)))
                    if snoozeOn {
                        SettingsDivider()
                        Button { withMotion(.easeOut(duration: 0.2)) { open = open == "snooze" ? nil : "snooze" } } label: {
                            HStack {
                                Text("Délka odložení").font(.body).foregroundStyle(Palette.ink)
                                Spacer(minLength: 8)
                                Text(verbatim: "\(snoozeMinutes) min").font(.body).foregroundStyle(Palette.muted).monospacedDigit()
                            }
                            .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        if open == "snooze" {
                            Picker("Délka odložení", selection: $snoozeMinutes) {
                                ForEach(Array(SystemAlarm.snoozeRange), id: \.self) { Text(verbatim: "\($0) min").tag($0) }
                            }
                            .pickerStyle(.wheel).labelsHidden().padding(.horizontal, 16)
                        }
                    }
                }
            }
            .cardSurface(cornerRadius: 18)
            Text(verbatim: note ?? ringSentence)
                .font(Typo.small).foregroundStyle(note == nil ? Palette.muted : Palette.rust)
                .fixedSize(horizontal: false, vertical: true)
            if note != nil, SystemAlarm.denied { OpenSettingsLink() }
        }
    }

    private var ringSentence: String {
        guard systemAlarm else { return L10n.tr("Nic nezazvoní. Aurin jen plánuje večerku.") }
        guard let wake = tomorrowWake else { return L10n.tr("Zítra nic nezazvoní.") }
        return L10n.f("Zítra zazvoní v %@, i v tichém režimu a soustředění.", ClockText.format(minutes: wake))
    }

    // MARK: Bedtime

    @ViewBuilder private var bedtime: some View {
        if let wake = tomorrowWake {
            let need = tomorrowNeed
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("Do postele").font(Typo.small).foregroundStyle(Palette.muted)
                    Text(verbatim: ClockText.format(minutes: SleepPlanner.wrap(wake - inBed(need))))
                        .font(Typo.number(36)).foregroundStyle(Palette.green)
                        .contentTransition(.numericText())
                }
                Text(verbatim: L10n.f("%@ spánku a asi %@ na usnutí a probuzení, podle tvých nocí.", Fmt.duration(need), Fmt.duration(inBed(need) - need)))
                    .font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// Asleep per minute in bed, from the server's plan (time to fall asleep and wake-ups).
    private var efficiency: Double {
        guard let s = tonight?.sleep, let b = tonight?.inBed, b > 0, s > 0 else { return 0.9 }
        return min(0.97, max(0.8, Double(s) / Double(b)))
    }

    /// In bed for `need` minutes asleep, at most an hour more (recovery-model.js bedtimePlan).
    private func inBed(_ need: Int) -> Int { min(need + 60, Int((Double(need) / efficiency / 5).rounded()) * 5) }

    /// Tomorrow's sleep: tonight's own length, else the server's need while the
    /// alarm's goal is unchanged, else the alarm's goal.
    private var tomorrowNeed: Int {
        if let chosen = tonight?.chosen { return chosen }
        guard let item = alarm(on: tomorrowWeekday), item.goal != savedGoal(item) else { return tonight?.need ?? 480 }
        return item.goal > 0 ? item.goal : tonight?.autoNeed ?? 480
    }

    /// An alarm's bedtime: tomorrow's from tonight's plan, else from its goal (Auto: the usual need).
    private func bed(for item: Item) -> Int {
        let need = alarm(on: tomorrowWeekday)?.id == item.id && once == nil ? tomorrowNeed
            : item.goal > 0 ? item.goal : tonight?.autoNeed ?? 480
        return SleepPlanner.wrap(minutes(item.time) - inBed(need))
    }

    // MARK: Load and save

    private func fill() {
        let p = store.profile
        let goal = { (key: String) in p[key]?.number.map { Int($0) } ?? 0 }
        let time = { (key: String) in p[key]?.string.flatMap { $0.isEmpty ? nil : $0 } }
        alarms = [
            Item(id: "work", kind: .work, on: time("wakeTime") != nil, time: SleepSettingsForm.clock(time("wakeTime") ?? "07:00"),
                 days: AlarmDays.mask(p["wakeDays"], fallback: AlarmDays.work), goal: goal("wakeGoal")),
            Item(id: "weekend", kind: .weekend, on: time("wakeTimeWeekend") != nil, time: SleepSettingsForm.clock(time("wakeTimeWeekend") ?? "08:30"),
                 days: AlarmDays.mask(p["wakeDaysWeekend"], fallback: AlarmDays.weekend), goal: goal("wakeGoalWeekend"))
        ] + OtherAlarm.list(p["wakeAlarms"]).enumerated().map { i, a in
            Item(id: "other-\(i)", kind: .other, on: true, time: SleepSettingsForm.clock(a.time), days: a.days, goal: a.goal ?? 0)
        }
        snooze = [snoozeOn ? 1 : 0, snoozeMinutes]
        ringAtOpen = systemAlarm
        once = tonight?.wakeOnce == true ? tonight?.wake.flatMap(Reminders.minutes).map { SleepSettingsForm.clock(SleepSettingsForm.text(minutes: $0)) } : nil
        onceChanged = false
    }

    private func savedGoal(_ item: Item) -> Int {
        let p = store.profile
        switch item.kind {
        case .work: return p["wakeGoal"]?.number.map { Int($0) } ?? 0
        case .weekend: return p["wakeGoalWeekend"]?.number.map { Int($0) } ?? 0
        case .other:
            let saved = OtherAlarm.list(p["wakeAlarms"])
            guard let i = Int(item.id.dropFirst("other-".count)), saved.indices.contains(i) else { return -1 }
            return saved[i].goal ?? 0
        }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let text = { (item: Item?) -> String in
            guard let item, item.on else { return "" }
            return SleepSettingsForm.text(item.time)
        }
        let goalJSON = { (item: Item?) -> JSONValue in
            guard let item, item.goal > 0 else { return JSONValue.null }
            return JSONValue.number(Double(item.goal))
        }
        let work = alarms.first { $0.kind == .work }, weekend = alarms.first { $0.kind == .weekend }
        var changes: JSONObject = [
            "wakeTime": .string(text(work)), "wakeDays": AlarmDays.json(work?.days ?? AlarmDays.work), "wakeGoal": goalJSON(work),
            "wakeTimeWeekend": .string(text(weekend)), "wakeDaysWeekend": AlarmDays.json(weekend?.days ?? AlarmDays.weekend), "wakeGoalWeekend": goalJSON(weekend),
            "wakeAlarms": OtherAlarm.json(alarms.filter { $0.kind == .other && $0.days != 0 }.map {
                OtherAlarm(time: SleepSettingsForm.text($0.time), days: $0.days, goal: $0.goal > 0 ? $0.goal : nil)
            })
        ]
        if onceChanged {
            // Tonight's plan comes with Health (its evening and the length chosen for it):
            // loaded first when it isn't yet, and without it the sheet stays open and says
            // so, instead of dropping the change and closing as saved (audit T2).
            if tonight == nil { await model.refreshHealth() }
            guard let date = tonight?.date else {
                note = L10n.tr("Změnu jen na zítřek se nepodařilo uložit. Zkus to znovu.")
                return
            }
            let chosen = tonight?.chosen
            let wake = once.map { SleepSettingsForm.text($0) } ?? ""
            let length: JSONValue = chosen.map { JSONValue.number(Double($0)) } ?? JSONValue.null
            changes["sleepTonight"] = once == nil && chosen == nil ? JSONValue.null
                : JSONValue.object(["date": .string(date), "minutes": length, "wake": .string(wake)])
        }
        guard await store.saveProfile(changes) else { note = store.errorMessage; return }
        if systemAlarm {
            if let problem = await SystemAlarm.sync(profile: store.profile) {
                note = problem
                systemAlarm = false
                return
            }
        } else {
            SystemAlarm.cancel()
        }
        if snooze != [snoozeOn ? 1 : 0, snoozeMinutes] { await SystemAlarm.reschedule() }
        saved = true
        await model.refreshHealth()
        await model.refresh()
        dismiss()
    }

    private func minutes(_ date: Date) -> Int {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }

    private func caption(_ text: String) -> some View {
        Text(verbatim: L10n.tr(text)).font(Typo.small).foregroundStyle(Palette.muted)
    }
}
