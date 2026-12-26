import SwiftUI

/// Spánek: tonight on a 24-hour dial (bedtime and wake time, both draggable),
/// how long to sleep tonight, why the need is what it is, then the own sleep
/// goal and the alarm on work days and at the weekend, each on the days chosen
/// for it (a free Friday has none). The bedtime is the wake
/// time minus the time in bed for tonight's sleep (the need: the goal plus the
/// day's strain, low HRV and debt, minus naps; or the user's own length).
struct SleepSettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var store: SettingsStore?
    var given: SettingsStore? = nil
    /// Opened from Zdraví or Dnes (AppRoute): the app's round back button and
    /// Uložit in glass, as the other pages there; from Settings the system bar.
    var route = false

    var body: some View {
        Group {
            if let store = given ?? store {
                SleepSettingsForm(store: store, route: route)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background { Palette.settingsBackground.ignoresSafeArea() }
            }
        }
        .task {
            guard given == nil, store == nil else { return }
            let s = SettingsStore(api: model.api, demo: model.demo)
            // The profile from last time at once (no waiting, 2026-12-10).
            s.showKept()
            if s.profileShown { store = s }
            await s.loadProfile()
            store = s
        }
    }
}

struct SleepSettingsForm: View {
    @Environment(AppModel.self) private var model
    let store: SettingsStore
    var route = false
    /// 0 = by age and the day (automatic); else minutes.
    @State private var goal = 0
    @State private var original: JSONObject = [:]
    @State private var saved = false
    @State private var plannerSaving = false
    @State private var info = false
    /// Vstávání or Budíky: the alarms sheet.
    @State private var alarmsOpen = false
    @AppStorage("systemAlarm") private var systemAlarm = false

    static let goals: [Int] = Array(stride(from: 360, through: 600, by: 15))

    var body: some View {
        page
            .onAppear(perform: fill)
            .task { if model.health == nil { await model.refreshHealth() } }
            .sheet(isPresented: $alarmsOpen) { AlarmsSheet(store: store) }
    }

    private var hasTonight: Bool {
        model.health.map { $0.sleep.tonight.bedtime != nil && $0.sleep.tonight.wake != nil } ?? false
    }

    /// From Today or Health: only Tonight (concept 19), the coach and "i" top
    /// right; the alarms open with a tap on Wake up, the goal stays in Settings.
    /// Without a night to plan yet (the bedtime setup card) the goal and alarms.
    @ViewBuilder private var page: some View {
        if route && hasTonight {
            DetailScreen(glow: Palette.Glow.today, title: "Dnes v noci", pinTitle: true,
                         info: ChromeAction(systemImage: "info", label: "Jak se to měří") { info = true }) {
                VStack(alignment: .leading, spacing: 16) {
                    planner
                    if let error = store.errorMessage {
                        Text(error).font(Typo.small).foregroundStyle(Palette.rust)
                    }
                }
                .padding(.top, 8)
            }
            .sheet(isPresented: $info) { TonightInfo() }
        } else {
            settingsPage
        }
    }

    @ViewBuilder private var planner: some View {
        if let tonight = model.health?.sleep.tonight, tonight.bedtime != nil, tonight.wake != nil {
            SleepPlanner(tonight: tonight, usual: model.health?.sleep.regularity?.bedtime, saving: plannerSaving,
                         weekendMorning: Self.weekendMorning(after: tonight.date, days: AlarmDays.mask(store.profile["wakeDaysWeekend"], fallback: AlarmDays.weekend)),
                         onChoose: { minutes, wake in Task { await saveTonight(minutes: minutes, wake: wake) } },
                         onEditWake: { alarmsOpen = true })
        }
    }

    private var settingsPage: some View {
        SettingsPage(title: L10n.tr("Spánek")) {
            // Room under the pinned back button.
            if route { Color.clear.frame(height: 46) }
            planner

            SettingsGroup(title: "Cíl spánku") {
                HStack {
                    Text("Chci spát").font(.body).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Picker("Chci spát", selection: $goal) {
                        Text("Auto").tag(0)
                        ForEach(Self.goals, id: \.self) { Text(verbatim: Fmt.duration($0)).tag($0) }
                    }
                    .pickerStyle(.menu)
                    .tint(Palette.muted)
                    .labelsHidden()
                }
                .padding(.leading, 16).padding(.trailing, 8).frame(minHeight: 50)
            }

            SettingsGroup(title: "Budík") {
                Button { alarmsOpen = true } label: {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Budíky").font(.body).foregroundStyle(Palette.ink)
                            Text(verbatim: alarmSentence).font(Typo.caption).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 10).frame(minHeight: 50)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }

            if saved {
                Label("Uloženo. Večerka se přepočítala.", systemImage: "checkmark.circle.fill")
                    .font(Typo.small).foregroundStyle(Palette.green)
            }
            if let error = store.errorMessage {
                Text(error).font(Typo.small).foregroundStyle(Palette.rust)
                if SystemAlarm.denied { OpenSettingsLink() }
            }
        }
        .modifier(SleepSaveChrome(route: route, enabled: changes != original, saving: store.saving) { Task { await save() } })
    }

    static func without(_ added: Int, in days: Int) -> Int {
        days & ~added == 0 ? days : days & ~added
    }

    /// The app's language with the phone's 12/24-hour setting: "6:00 AM" or "6:00".
    static var pickerLocale: Locale {
        var parts = Locale.Components(locale: Fmt.locale)
        parts.hourCycle = ClockText.isTwelveHour ? .oneToTwelve : .zeroToTwentyThree
        return Locale(components: parts)
    }

    private func fill() {
        goal = store.profile["sleepGoal"]?.number.map { Int($0) } ?? 0
        original = changes
    }

    private var changes: JSONObject {
        ["sleepGoal": goal == 0 ? .null : .number(Double(goal))]
    }

    private func save() async {
        guard await store.saveProfile(changes) else { return }
        fill()
        saved = true
        await model.refresh()
        await model.refreshHealth()
    }

    /// Tonight's own length (nil = the whole need) and a wake time for tomorrow
    /// only (nil = the alarm). Saved at once: Dnes plans its bedtime from it too.
    private func saveTonight(minutes: Int?, wake: Int?) async {
        guard let date = model.health?.sleep.tonight.date else { return }
        plannerSaving = true
        defer { plannerSaving = false }
        let value: JSONValue = minutes == nil && wake == nil ? .null : JSONValue.object([
            "date": .string(date),
            "minutes": minutes.map { JSONValue.number(Double($0)) } ?? JSONValue.null,
            "wake": .string(wake.map { Self.text(minutes: $0) } ?? "")
        ])
        guard await store.saveProfile(["sleepTonight": value]) else { return }
        // Tomorrow's own wake time rings on the iPhone too, with the saved alarms.
        if systemAlarm, let problem = await SystemAlarm.sync(profile: store.profile) {
            store.errorMessage = problem
        }
        await model.refreshHealth()
        await model.refresh()
    }

    /// The morning after the evening `date` ("2026-10-15") is one of the weekend alarm's days.
    static func weekendMorning(after date: String?, days: Int = AlarmDays.weekend) -> Bool {
        let f = DateFormatters.make("yyyy-MM-dd", timeZone: TimeZone(identifier: "UTC") ?? .gmt)
        guard let date, let day = f.date(from: date) else { return false }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        return AlarmDays.has(days, cal.component(.weekday, from: day.addingTimeInterval(86400)))
    }

    static func text(minutes: Int) -> String {
        let m = ((minutes % 1440) + 1440) % 1440
        return String(format: "%02d:%02d", m / 60, m % 60)
    }

    /// "Work days at 6:40, weekend at 8:00, Friday at 7:00.", from the saved alarms.
    private var alarmSentence: String {
        let p = store.profile
        let time = { (key: String) in p[key]?.string.flatMap { $0.isEmpty ? nil : ClockText.format($0) } }
        var parts: [String] = []
        if let work = time("wakeTime") {
            let days = AlarmDays.mask(p["wakeDays"], fallback: AlarmDays.work)
            parts.append(days == AlarmDays.work ? L10n.f("v pracovní dny v %@", work) : L10n.f("%@ v %@", ReminderDays.summary(days), work))
        }
        if let weekend = time("wakeTimeWeekend") {
            let days = AlarmDays.mask(p["wakeDaysWeekend"], fallback: AlarmDays.weekend)
            parts.append(days == AlarmDays.weekend ? L10n.f("o víkendu v %@", weekend) : L10n.f("%@ v %@", ReminderDays.summary(days), weekend))
        }
        for other in OtherAlarm.list(p["wakeAlarms"]) {
            parts.append(L10n.f("%@ v %@", ReminderDays.summary(other.days), ClockText.format(other.time)))
        }
        guard !parts.isEmpty else { return L10n.tr("Žádný budík") }
        return Fmt.capitalized(parts.joined(separator: ", ")) + "."
    }

    static func clock(_ text: String) -> Date {
        let parts = text.split(separator: ":").compactMap { Int($0) }
        let start = Calendar.current.startOfDay(for: Date())
        guard parts.count == 2 else { return start }
        return Calendar.current.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: start) ?? start
    }

    static func text(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
}

/// Health → Spánek: tonight from bedtime to the wake time and the sleep it
/// plans; opens Spánek with the dial.
struct SleepSettingsCard: View {
    let tonight: HealthSnapshot.Tonight

    var body: some View {
        Card {
            HStack {
                WidgetHeader(title: "Dnešní noc", color: Palette.indigo)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
            }
            if let bed = tonight.bedtime, let wake = tonight.wake {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(ClockText.format(bed)).font(Typo.number(38)).foregroundStyle(Palette.ink)
                    Image(systemName: "arrow.right").scaledFont(14, weight: .medium).foregroundStyle(Palette.faint)
                    Text(ClockText.format(wake)).font(Typo.number(38)).foregroundStyle(Palette.ink)
                }
                Text(L10n.f("spánek %@", SleepPlanner.short(tonight.sleep ?? tonight.need)))
                    .font(Typo.caption).foregroundStyle(Palette.muted)
            } else if tonight.nightShift == true {
                Text("Dnes bez večerky").font(Typo.heading(22)).foregroundStyle(Palette.ink)
                Text(L10n.f("spánek %@", SleepPlanner.short(tonight.sleep ?? tonight.need)))
                    .font(Typo.caption).foregroundStyle(Palette.muted)
            } else {
                Text("Nastav si budík").font(Typo.heading(22)).foregroundStyle(Palette.ink)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Otevře plán spánku")
    }
}

/// "i" on Tonight: how the night is planned.
private struct TonightInfo: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Dnes v noci").font(Typo.heading(28, relativeTo: .title)).foregroundStyle(Palette.ink)
                    Spacer()
                    ChromeButton(systemImage: "xmark", label: "Zavřít") { dismiss() }
                }
                HowMeasuredCard(text: "Potřeba spánku je tvůj cíl podle věku, nebo vlastní, k němu dnešní trénink, dospání dluhu a nízká HRV a odečtený šlofík. Večerka je čas vstávání minus doba v posteli, která tolik spánku dá. Je to odhad, ne měření.")
            }
            .padding(24)
        }
        .presentationDetents([.medium])
        .presentationBackground(Palette.sheet)
    }
}

/// Uložit: in the system bar in Settings, in glass beside the round back
/// button when the setup is opened from a card.
private struct SleepSaveChrome: ViewModifier {
    let route: Bool
    let enabled: Bool
    let saving: Bool
    let save: () -> Void
    @Environment(\.dismiss) private var dismiss

    @ViewBuilder
    func body(content: Content) -> some View {
        if route {
            content
                .floatingBack(title: "Spánek",
                              trailing: ChromeAction(systemImage: "checkmark", label: "Uložit", text: "Uložit", enabled: enabled && !saving, action: save),
                              pinTitle: true) { dismiss() }
                .navBarVisibility(.hidden)
        } else {
            content.settingsSaveBar(enabled: enabled, saving: saving, action: save)
        }
    }
}
