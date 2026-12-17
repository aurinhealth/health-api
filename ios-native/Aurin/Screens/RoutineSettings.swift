import SwiftUI

/// Nastavení → Pauzy v posilovně: how long the rest is between the sets of an
/// exercise and between exercises (Režim tréninku counts it down). Each
/// follows the exercise unless a length is chosen.
struct GymRestSettingsView: View {
    static let options: [Int] = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300]
    /// "Podle cviku": the plan's rest for each exercise. The default between
    /// sets, so a length chosen here before stays.
    static let byExercise = -1

    /// The rest after a work set: the length chosen, else the plan's for the exercise.
    static func between(_ set: GymSet, setting: Int) -> Int {
        set.rest(setting: setting)
    }

    /// The rest before the next exercise: the length chosen, else the rest the
    /// plan gives that exercise's sets (a heavy lift longer than a curl).
    static func before(_ exercise: GymExercise?, setting: Int) -> Int {
        if setting >= 0 { return setting }
        let set = exercise?.sets.first { !$0.done && $0.work } ?? exercise?.sets.first { !$0.done }
        return set?.plannedRest ?? 120
    }

    var body: some View {
        SettingsPage(title: "Pauzy v posilovně") { GymRestGroup() }
    }

    static func label(_ seconds: Int) -> String {
        if seconds == byExercise { return L10n.tr("Podle cviku") }
        if seconds == 0 { return L10n.tr("bez pauzy") }
        if seconds < 60 { return "\(seconds) s" }
        return seconds % 60 == 0 ? "\(seconds / 60) min" : "\(seconds / 60) min \(seconds % 60) s"
    }

    /// The button's label in the grid: "1:30" where "1 min 30 s" won't fit.
    static func short(_ seconds: Int) -> String {
        seconds >= 60 && seconds % 60 != 0 ? String(format: "%d:%02d", seconds / 60, seconds % 60) : label(seconds)
    }
}

/// The two rests: a tap on a row opens all the lengths as buttons under it.
struct GymRestGroup: View {
    @AppStorage("restSets") private var restSets = GymRestSettingsView.byExercise
    @AppStorage("restExercises") private var restExercises = 120
    @State private var open: String?

    var body: some View {
        SettingsGroup(title: "Délka pauzy") {
            row("Mezi sériemi", $restSets)
            SettingsDivider()
            row("Mezi cviky", $restExercises)
        }
    }

    private func row(_ title: String, _ value: Binding<Int>) -> some View {
        let shown = open == title
        return VStack(spacing: 0) {
            Button {
                withMotion(.snappy(duration: 0.25)) { open = shown ? nil : title }
            } label: {
                HStack(spacing: 4) {
                    Text(title).font(.body).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Text(GymRestSettingsView.label(value.wrappedValue)).font(.subheadline)
                        .foregroundStyle(shown ? Palette.ink : Palette.muted)
                    Image(systemName: "chevron.up.chevron.down").scaledFont(11, weight: .semibold).foregroundStyle(Palette.faint)
                        .opacity(shown ? 0 : 1)
                }
                .padding(.leading, 16).padding(.trailing, 14).frame(minHeight: 50)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if shown {
                RestLengthGrid(value: value) { withMotion(.snappy(duration: 0.25)) { open = nil } }
                    .padding(.horizontal, 16).padding(.bottom, 14)
                    .transition(.opacity)
            }
        }
    }
}

/// "Podle cviku" and "bez pauzy" wide on top, the lengths four in a row below.
struct RestLengthGrid: View {
    @Binding var value: Int
    let done: () -> Void
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 4)

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                chip(GymRestSettingsView.byExercise)
                chip(0)
            }
            LazyVGrid(columns: columns, spacing: 8) {
                ForEach(GymRestSettingsView.options.filter { $0 > 0 }, id: \.self) { chip($0) }
            }
        }
    }

    private func chip(_ seconds: Int) -> some View {
        let on = value == seconds
        return Button {
            value = seconds
            done()
        } label: {
            Text(GymRestSettingsView.short(seconds)).font(.subheadline.weight(.medium))
                .foregroundStyle(on ? Palette.onButton : Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity).frame(height: 36)
                .tapTarget(width: 44, height: 36)
                .background(on ? Palette.ink : Palette.ink.opacity(0.08), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(GymRestSettingsView.label(seconds))
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Nastavení → Jídla dne: which meals the day has (snídaně, svačiny, oběd,
/// večeře, druhá večeře). The day's target is shared out over them.
struct MealSlotsSettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var store: SettingsStore?
    @State private var chosen: Set<String> = Set(MealSlot.usual)
    @State private var original: Set<String> = Set(MealSlot.usual)
    @State private var saved = false
    /// The meal whose time wheels are open.
    @State private var editing: String?
    /// Food's "Časy jídel" link opens it under that name.
    var title = "Jídla dne"

    var body: some View {
        // Spaced capitals also from Food, like Food's other detail pages (606 point 9).
        SettingsPage(title: title, spacedTitle: true) {
            SettingsGroup(title: "Jím obvykle") {
                ForEach(Array(MealSlot.all.enumerated()), id: \.element.id) { index, slot in
                    if index > 0 { SettingsDivider() }
                    SettingsToggle(title: slot.label, isOn: Binding(
                        get: { chosen.contains(slot.id) },
                        set: { on in
                            if on { chosen.insert(slot.id) } else if chosen.count > 1 { chosen.remove(slot.id) }
                            saved = false
                        }))
                    // Concept Jídlo, Meal times: the time is the meal's reminder; tap it and turn the wheels.
                    if chosen.contains(slot.id) {
                        SettingsDivider()
                        MealTimeRow(id: slot.id, editing: $editing)
                    }
                }
            }
            // Taps before the profile is in would be overwritten by it.
            .disabled(store == nil)
            Text("Čas je připomínka toho jídla. Klepni na něj a otoč kolečky. Když ho změníš, jídlo se posune i v Jídle. Jídlo, které vypneš, z Jídla zmizí.")
                .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
            if saved {
                Label("Uloženo. Cíle jídel se přepočítaly.", systemImage: "checkmark.circle.fill")
                    .font(Typo.small).foregroundStyle(Palette.green)
            }
            if let error = store?.errorMessage {
                Text(error).font(Typo.small).foregroundStyle(Palette.rust)
            }
        }
        .settingsSaveBar(enabled: store != nil && chosen != original, saving: store?.saving == true) { Task { await save() } }
        .task {
            guard store == nil else { return }
            // The meals Food shows straight away, not the usual five while the
            // profile loads (611 point 5: Morning snack on here, not on Food).
            if let slots = model.food?.mealSlots, !slots.isEmpty { chosen = Set(slots); original = chosen }
            let s = SettingsStore(api: model.api, demo: model.demo)
            await s.load()
            store = s
            var list: [String] = []
            if case .array(let values)? = s.profile["meals"] { list = values.compactMap(\.string) }
            let known = Set(list).intersection(MealSlot.all.map(\.id))
            chosen = known.isEmpty ? Set(model.food?.mealSlots ?? MealSlot.usual) : known
            original = chosen
        }
    }

    private func save() async {
        guard let store else { return }
        let ordered = MealSlot.all.map(\.id).filter { chosen.contains($0) }
        guard await store.saveProfile(["meals": .array(ordered.map { .string($0) })]) else { return }
        original = chosen
        saved = true
        await model.refreshFood()
    }
}

/// One meal's time (its reminder's time, Reminders.mealTimeKey): tap opens the wheels.
struct MealTimeRow: View {
    let id: String
    @Binding var editing: String?
    @AppStorage private var time: Int

    init(id: String, editing: Binding<String?>) {
        self.id = id
        _editing = editing
        _time = AppStorage(wrappedValue: MealTimes.usual(id), Reminders.mealTimeKey(id))
    }

    var body: some View {
        Button { withMotion(.snappy) { editing = editing == id ? nil : id } } label: {
            HStack {
                Text("Čas").font(.body).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: Reminders.clock(time)).font(.body.monospacedDigit())
                    .foregroundStyle(editing == id ? Palette.green : Palette.muted)
            }
            .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onChange(of: time) { _, _ in UserDefaults.standard.set(true, forKey: MealTimes.setKey(id)) }
        if editing == id {
            ReminderWheel(minutes: $time)
        }
    }
}

/// The time each meal happens: the one set in Jídla dne, else the meal's reminder default.
enum MealTimes {
    static func setKey(_ id: String) -> String { Reminders.mealTimeKey(id) + ".set" }
    static func usual(_ id: String) -> Int { Reminders.meals.first { $0.id == id }?.time ?? 12 * 60 }
    /// The time the user set for this meal, "HH:mm", or nil while it was never changed.
    static func chosen(_ id: String) -> String? {
        let d = UserDefaults.standard
        guard d.bool(forKey: setKey(id)), d.object(forKey: Reminders.mealTimeKey(id)) != nil else { return nil }
        let m = d.integer(forKey: Reminders.mealTimeKey(id))
        return String(format: "%02d:%02d", m / 60, m % 60)
    }
}

/// Nastavení → Snímač tepu: a chest strap or a band broadcasting its heart
/// rate. An Apple Watch never shows up there (it broadcasts nothing), so its
/// own group says it measures through Aurin on the watch, with the same
/// "Otevřít na hodinkách" as Nastavení → Apple Watch.
struct HeartRateSensorView: View {
    private var sensor: HeartRateSensor { HeartRateSensor.shared }
    private var live: LiveWorkout { LiveWorkout.shared }
    @State private var watchSettings = WatchBridge.settings
    @Environment(\.openURL) private var openURL

    /// Only with a paired watch and a build with the watch app: Aurin on it
    /// measures in Režim tréninku, or Nainstalovat opens the Watch app where it is added.
    @ViewBuilder private var watchGroup: some View {
        let state = WatchBridge.shared.watchState
        if WatchBridge.inBuild, state.paired {
            if state.installed {
                SettingsGroup(title: "Apple Watch", footer: L10n.tr("Režim tréninku otevře posilovnu na hodinkách. Hodinky posílají tep každých 5 sekund a do Zdraví uloží jeden trénink.")) {
                    SettingsRow(icon: SettingsIcon(systemImage: "applewatch", color: Palette.ink), title: "Apple Watch",
                                subtitle: L10n.tr("Aurin na hodinkách měří v Režimu tréninku"), chevron: false)
                    SettingsDivider()
                    SettingsToggle(title: L10n.tr("Otevřít na hodinkách"), isOn: $watchSettings.openOnWatch)
                }
            } else {
                SettingsGroup(title: "Apple Watch") {
                    Button {
                        if let url = URL(string: "itms-watchs://") { openURL(url) }
                    } label: {
                        HStack(spacing: 14) {
                            SettingsIcon(systemImage: "applewatch", color: Palette.ink)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Apple Watch").font(.body).foregroundStyle(Palette.ink)
                                Text("Nainstaluj Aurin na hodinky, ať měří tep").font(Typo.caption).foregroundStyle(Palette.muted)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            Spacer(minLength: 8)
                            Text("Nainstalovat").font(.subheadline.weight(.medium)).foregroundStyle(Palette.rust)
                        }
                        .padding(.horizontal, 18).padding(.vertical, 12).frame(minHeight: 52)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    static func icon(for source: String, sensor: Bool) -> String {
        if sensor { return "heart.fill" }
        let name = source.lowercased()
        if name.contains("airpods") || name.contains("beats") { return "airpodspro" }
        if name.contains("watch") { return "applewatch" }
        return "heart.text.square"
    }

    /// One row per source, picked with a tap: Apple Health's source (AirPods,
    /// the watch) or the paired sensor. Petr 2026-12-17: after picking the
    /// Fitbit Air there was no way back to the AirPods, and the band showed three times.
    private func sourceRow(icon: String, tint: Color, title: String, subtitle: String?, bpm: Double?,
                           selected: Bool, pick: @escaping () -> Void) -> some View {
        Button(action: pick) {
            HStack(spacing: 12) {
                SettingsIcon(systemImage: icon, color: tint)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: title).font(.body).foregroundStyle(Palette.ink).lineLimit(1)
                    if let subtitle {
                        Text(verbatim: subtitle).font(Typo.caption).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 8)
                if let bpm { Text("\(Fmt.int(bpm)) bpm").font(.subheadline).foregroundStyle(Palette.muted) }
                Image(systemName: "checkmark").font(.body.weight(.semibold)).foregroundStyle(Palette.green)
                    .opacity(selected ? 1 : 0)
            }
            .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 50)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    var body: some View {
        SettingsPage(title: "Snímač tepu") {
            let usesSensor = sensor.hasSaved && sensor.enabled
            let fromSensor = sensor.liveBpm != nil
            let liveBpm = live.running && !fromSensor ? live.heartRate : nil
            // Apple Health's source: what measures now (AirPods, the watch), else the headphones playing.
            let healthName = (live.running && !fromSensor && live.heartSource != sensor.savedName ? live.heartSource : nil)
                ?? LiveWorkout.heartHeadphones() ?? L10n.tr("AirPods nebo Apple Watch")
            SettingsGroup(title: "Měří tep", footer: L10n.tr("AirPods s měřením tepu a Apple Watch měří přes Apple Health, párovat je tu nemusíš. Hrudní pás nebo náramek se spáruje níž.")) {
                sourceRow(icon: Self.icon(for: healthName, sensor: false), tint: Palette.ink, title: healthName,
                          subtitle: live.running && live.onWatch && !usesSensor ? L10n.tr("Aurin na hodinkách") : L10n.tr("přes Apple Health"),
                          bpm: liveBpm, selected: !usesSensor) { live.useSensor(false) }
                if let name = sensor.savedName {
                    SettingsDivider()
                    sourceRow(icon: "heart.fill", tint: Palette.rust, title: name,
                              // Connected but silent: the band doesn't broadcast its beat.
                              subtitle: !sensor.enabled ? L10n.tr("snímač tepu") : sensor.liveBpm != nil ? nil as String?
                                  : sensor.connected ? L10n.tr("připojeno, zatím neposílá tep") : L10n.tr("nepřipojeno"),
                              bpm: sensor.liveBpm, selected: usesSensor) { live.useSensor(true) }
                    SettingsDivider()
                    Button { sensor.forget() } label: {
                        SettingsRow(title: "Zapomenout snímač", chevron: false, titleColor: Palette.rust)
                    }
                    .buttonStyle(.plain)
                }
            }
            watchGroup
            let nearby = sensor.found.filter { $0.id != sensor.savedID }
            SettingsGroup(title: "V okolí", footer: L10n.tr("Hrudní pás nebo náramek, který vysílá tep, například Whoop, Polar nebo Garmin.")) {
                if sensor.unavailable {
                    SettingsRow(title: "Bluetooth je vypnutý nebo nepovolený", chevron: false, titleColor: Palette.muted)
                } else if nearby.isEmpty {
                    HStack(spacing: 12) {
                        ProgressView()
                        Text("Hledám…").font(.body).foregroundStyle(Palette.muted)
                    }
                    .padding(.horizontal, 16).frame(minHeight: 50)
                } else {
                    ForEach(Array(nearby.enumerated()), id: \.element.id) { index, device in
                        if index > 0 { SettingsDivider() }
                        Button { sensor.pair(device) } label: {
                            SettingsRow(title: device.name, chevron: false)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .onAppear { sensor.startScan(); sensor.connectSaved() }
        .onChange(of: watchSettings) { _, value in WatchBridge.settings = value }
        .onDisappear {
            sensor.stopScan()
            // Outside a workout the sensor needn't stay connected.
            if !LiveWorkout.shared.running { sensor.disconnect() }
        }
    }
}
