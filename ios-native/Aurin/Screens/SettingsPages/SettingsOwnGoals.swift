import SwiftUI

// Cíle → Kalorie and Pití: Auto follows the computed target; Vlastní is the
// athlete's own number; Pití can also build up day by day with what the athlete
// drinks, up to the target (Postupně, src/water-goal.js). Saved in the profile:
// kcalGoal, waterMode, waterGoal, waterStart, waterFrom.

/// "2 l", "2.25 L" or "67.6 fl oz" (Fmt.litres).
func waterText(_ ml: Double?) -> String {
    guard let ml else { return "–" }
    return Units.imperial ? Units.volumeText(ml) : Fmt.litresText(ml)
}

/// Auto / Vlastní (/ Postupně): the choice at the top of both sheets.
private struct ModeChips: View {
    @Binding var mode: String
    let options: [(String, String)]

    var body: some View {
        HStack(spacing: 8) {
            ForEach(options, id: \.0) { option in
                Button { mode = option.0 } label: {
                    Text(L10n.tr(option.1)).font(.subheadline.weight(.medium))
                        .foregroundStyle(mode == option.0 ? Palette.onButton : Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 40)
                        .background(mode == option.0 ? Palette.button : Palette.track, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(mode == option.0 ? .isSelected : [])
            }
        }
    }
}

/// − value +: the big number with round buttons on both sides.
private struct ValueStepper: View {
    let text: String
    let minus: () -> Void
    let plus: () -> Void

    var body: some View {
        HStack {
            button("minus", label: "Méně", action: minus)
            Spacer()
            Text(verbatim: text).font(Typo.number(44)).foregroundStyle(Palette.ink).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.7)
            Spacer()
            button("plus", label: "Více", action: plus)
        }
        .padding(.vertical, 10)
    }

    private func button(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(18, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 46, height: 46).background(Palette.track, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

private struct SheetHeader: View {
    let title: String
    let close: () -> Void

    var body: some View {
        HStack {
            Text(L10n.tr(title)).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
            Spacer()
            ChromeButton(systemImage: "xmark", label: "Zavřít", action: close)
        }
        .padding(.bottom, 6)
    }
}

/// Cíle → Kalorie.
struct CalorieGoalSheet: View {
    let store: SettingsStore
    /// The computed target of today.
    let auto: Double?
    @Environment(\.dismiss) private var dismiss
    @State private var mode = "auto"
    @State private var kcal: Double = 2000

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SheetHeader(title: "Kalorie") { dismiss() }
                ModeChips(mode: $mode, options: [("auto", "Auto"), ("custom", "Vlastní")])
                if mode == "custom" {
                    ValueStepper(text: Fmt.int(kcal) + " kcal",
                                 minus: { kcal = max(1000, kcal - 50) }, plus: { kcal = min(6000, kcal + 50) })
                }
                if let auto {
                    Text(L10n.f("Aurin dnes doporučuje %@ kcal", Fmt.int(auto))).font(Typo.small).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: mode == "custom" ? .center : .leading)
                }
                SaveSheetButton(saving: store.saving) {
                    if await store.saveProfile(["kcalGoal": mode == "custom" ? .number(kcal) : .null]) { dismiss() }
                }
                .padding(.top, 8)
            }
            .padding(20)
        }
        .background(Palette.background)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .onAppear {
            let own = store.profile["kcalGoal"]?.number
            mode = own != nil ? "custom" : "auto"
            kcal = own ?? ((auto ?? 2000) / 50).rounded() * 50
        }
    }
}

/// Cíle → Pití.
struct WaterGoalSheet: View {
    let store: SettingsStore
    let water: TodaySnapshot.Water?
    /// Today's goal as every screen shows it, the workout's extra included (617 #3).
    var goalMl: Double? = nil
    let today: String
    @Environment(\.dismiss) private var dismiss
    @State private var mode = "auto"
    @State private var custom: Double = 2000
    @State private var start: Double = 2000

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SheetHeader(title: "Pití") { dismiss() }
                ModeChips(mode: $mode, options: [("auto", "Auto"), ("build", "Postupně"), ("custom", "Vlastní")])
                switch mode {
                case "custom":
                    ValueStepper(text: waterText(custom),
                                 minus: { custom = max(500, custom - 100) }, plus: { custom = min(6000, custom + 100) })
                case "build":
                    build
                default:
                    EmptyView()
                }
                // Build-up has its own goal for today: Auto's recommendation beside it read as a third number (617 #3).
                if mode != "build", let auto = water?.autoTarget {
                    Text(L10n.f("Aurin dnes doporučuje %@", waterText(auto))).font(Typo.small).foregroundStyle(Palette.muted)
                }
                SaveSheetButton(saving: store.saving) {
                    if await store.saveProfile(changes) { dismiss() }
                }
                .padding(.top, 8)
            }
            .padding(20)
        }
        .background(Palette.background)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .onAppear(perform: fill)
    }

    /// Start, today's goal, and how the last two days and two weeks went.
    private var build: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text(L10n.tr("Začít na")).font(Typo.small).foregroundStyle(Palette.muted)
                ValueStepper(text: waterText(start),
                             minus: { start = max(1000, start - 100) }, plus: { start = min(6000, start + 100) })
            }
            if let build = water?.build, water?.mode == "build" {
                SettingsGroup(title: "Jak to šlo", footer: "Dva dny po sobě splněno: cíl jde nahoru podle toho, co vypiješ. Dva slabší dny: o 0,1 l níž. Den bez zápisu cíl nemění.") {
                    // "Today 1.6 L" with "1.0 L + 0.6 L for training" under it: the number Today and Food show.
                    let goal = max(goalMl ?? build.baseMl, build.baseMl)
                    let extra = (goal - build.baseMl).rounded()
                    SettingsRow(title: build.done ? "Hotovo" : "Dnes",
                                subtitle: build.done ? L10n.tr("Došel jsi na doporučený cíl.")
                                    : extra >= 50 ? L10n.f("%@ + %@ za trénink", waterText(build.baseMl), waterText(extra)) : nil,
                                value: waterText(goal), chevron: false)
                    ForEach(Array(build.days.enumerated()), id: \.element.date) { index, day in
                        SettingsDivider()
                        SettingsRow(title: index == 0 ? "Včera" : "Předevčírem",
                                    subtitle: day.logged ? L10n.f("%@ z %@", waterText(day.drunkMl), waterText(day.goalMl)) : L10n.tr("Nezapsáno"),
                                    value: day.logged ? Fmt.int(day.drunkMl / max(1, day.goalMl) * 100) + Fmt.percentSign : "–", chevron: false)
                    }
                    ForEach(Array((build.weeks ?? []).enumerated()), id: \.offset) { index, week in
                        SettingsDivider()
                        SettingsRow(title: index == 0 ? "Posledních 7 dní" : "7 dní předtím",
                                    subtitle: L10n.f("%@ z %@ denně, splněno %@ z %@ dní", waterText(week.drunkMl), waterText(week.goalMl), String(week.met), String(week.days)),
                                    value: Fmt.int(week.drunkMl / max(1, week.goalMl) * 100) + Fmt.percentSign, chevron: false)
                    }
                }
            } else {
                Text(L10n.tr("Dva dny po sobě splněno: cíl jde nahoru podle toho, co vypiješ. Dva slabší dny: o 0,1 l níž. Den bez zápisu cíl nemění."))
                    .font(Typo.small).foregroundStyle(Palette.muted)
            }
        }
    }

    private var changes: JSONObject {
        let p = store.profile
        var out: JSONObject = ["waterMode": .string(mode == "auto" ? "" : mode)]
        if mode == "custom" { out["waterGoal"] = .number(custom) }
        if mode == "build" {
            out["waterStart"] = .number(start)
            // A new start begins a new run from today.
            let same = p["waterMode"]?.string == "build" && p["waterStart"]?.number == start
            out["waterFrom"] = .string(same ? (p["waterFrom"]?.string ?? today) : today)
        }
        return out
    }

    private func fill() {
        let p = store.profile
        let saved = p["waterMode"]?.string ?? ""
        mode = ["custom", "build"].contains(saved) ? saved : "auto"
        let auto = water?.autoTarget ?? 2000
        custom = p["waterGoal"]?.number ?? (auto / 100).rounded() * 100
        // Build-up runs from at least 1,000 ml: an older start under it shows as used (audit F21).
        start = max(1000, p["waterStart"]?.number ?? ((auto * 0.65) / 100).rounded() * 100)
    }
}

/// Cíle → Spánek from the goals card: only the goal, as Kalorie and Pití.
/// Auto follows age and the day; the alarms stay on the Spánek page.
struct SleepGoalSheet: View {
    let store: SettingsStore
    @Environment(\.dismiss) private var dismiss
    @State private var mode = "auto"
    @State private var minutes = 480

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SheetHeader(title: "Spánek") { dismiss() }
                ModeChips(mode: $mode, options: [("auto", "Auto"), ("custom", "Vlastní")])
                if mode == "custom" {
                    ValueStepper(text: Fmt.duration(minutes),
                                 minus: { minutes = max(360, minutes - 15) }, plus: { minutes = min(600, minutes + 15) })
                } else {
                    Text(L10n.tr("Podle věku a dne.")).font(Typo.small).foregroundStyle(Palette.muted)
                }
                SaveSheetButton(saving: store.saving) {
                    if await store.saveProfile(["sleepGoal": mode == "custom" ? .number(Double(minutes)) : .null]) { dismiss() }
                }
                .padding(.top, 8)
            }
            .padding(20)
        }
        .background(Palette.background)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .onAppear {
            let own = store.profile["sleepGoal"]?.number.map { Int($0.rounded()) }
            mode = own != nil ? "custom" : "auto"
            minutes = own.map { min(600, max(360, $0 / 15 * 15)) } ?? 480
        }
    }
}

/// Cíle → Cílová váha from the goals card: one number, in kilograms (0,5) or pounds (1).
struct TargetWeightSheet: View {
    let store: SettingsStore
    /// The latest weighing, where the stepper starts without a target.
    let latest: Double?
    @Environment(\.dismiss) private var dismiss
    @State private var kg: Double = 75

    private var step: Double { Units.imperial ? 1 / Units.weight(1) : 0.5 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SheetHeader(title: "Cílová váha") { dismiss() }
                ValueStepper(text: Fmt.decimal(Units.weight(kg), digits: Units.imperial ? 0 : 1) + " " + Units.weightUnit,
                             minus: { kg = max(35, kg - step) }, plus: { kg = min(250, kg + step) })
                SaveSheetButton(saving: store.saving) {
                    if await store.saveProfile(["targetWeight": .number((kg * 10).rounded() / 10)]) { dismiss() }
                }
                .padding(.top, 8)
            }
            .padding(20)
        }
        .background(Palette.background)
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
        .onAppear {
            let start = store.profile["targetWeight"]?.number ?? latest ?? 75
            kg = Units.imperial ? Units.weight(start).rounded() / Units.weight(1) : (start * 2).rounded() / 2
        }
    }
}

/// The black Uložit at the bottom of a sheet.
private struct SaveSheetButton: View {
    let saving: Bool
    let action: () async -> Void

    var body: some View {
        Button { Task { await action() } } label: {
            Text(L10n.tr("Uložit")).font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                .frame(maxWidth: .infinity).frame(height: 52)
                .background(Palette.button, in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(saving)
        .opacity(saving ? 0.5 : 1)
    }
}
