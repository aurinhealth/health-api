import SwiftUI

/// Jídlo → a food of the diary: its amount (the server rescales the energy
/// and macros), its values ("Upravit hodnoty", when a catalogue had them
/// wrong), the meal of the day and the day, a copy to another day, or
/// deleting it (/app/api/food/entry, src/food-entry-management.js). Food
/// from another app (Yazio…) keeps its values: only its meal and day change,
/// in Aurin alone.
struct FoodEntryEditSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let entry: FoodSnapshot.Entry
    /// The day the entry is logged on (yyyy-MM-dd).
    let date: String
    @State private var amountText = ""
    @State private var meal = "lunch"
    @State private var day = Date()
    @State private var copyDay = Date()
    @State private var copying = false
    @State private var working = false
    @State private var confirmDelete = false
    @State private var error: String?
    /// "Upravit hodnoty" open, and what was typed there by key (kcal, protein_g…).
    @State private var editValues = false
    @State private var typed: [String: String] = [:]

    /// 150 and "g" from "150 g", the amount as the server shows it; none for
    /// another app's food, whose amount changes in that app.
    private var logged: (value: Double, unit: String)? { entry.app == nil ? Self.amount(entry.amount) : nil }
    /// Millilitres are typed in fluid ounces in imperial units.
    private var fluid: Bool { logged?.unit == "ml" && Units.imperial }
    private var shownUnit: String? { fluid ? Units.volumeUnit : logged?.unit }

    /// The typed amount in the entry's own unit; nil when it is not a number.
    private var typedAmount: Double? {
        let t = amountText.replacingOccurrences(of: ",", with: ".").replacingOccurrences(of: " ", with: "")
        guard let v = Double(t), v > 0 else { return nil }
        return fluid ? Units.ml(v) : v
    }

    /// Only a typed change counts: 250 ml shows as 8.5 fl oz, which is 251 ml
    /// back, and saving that would change the drink by itself (app audit F18).
    private var amountChanged: Bool {
        guard let logged, let typed = typedAmount, amountText != Self.text(fluid ? Units.volume(logged.value) : logged.value) else { return false }
        return abs(typed - logged.value) >= 0.05
    }

    /// The energy for the typed amount, as the server will count it.
    private var previewKcal: Double? { scaled("kcal") }

    static let valueFields: [(key: String, title: String, unit: String)] = [
        ("kcal", "Energie", "kcal"), ("protein_g", "Bílkoviny", "g"), ("carbs_g", "Sacharidy", "g"), ("fat_g", "Tuky", "g")
    ]

    private func original(_ key: String) -> Double? {
        switch key {
        case "kcal": entry.kcal
        case "protein_g": entry.protein
        case "carbs_g": entry.carbs
        default: entry.fat
        }
    }

    /// The entry's own value for the typed amount, as the server rescales it.
    private func rescaled(_ key: String) -> Double? {
        guard let value = original(key) else { return nil }
        guard let logged, logged.value > 0, let now = typedAmount else { return value }
        return value * now / logged.value
    }

    /// A value as it will be saved: the one typed for it, else the rescaled one.
    private func scaled(_ key: String) -> Double? { editedValues[key] ?? rescaled(key) }

    /// The values typed in that differ from the entry's own (for the new amount).
    private var editedValues: [String: Double] {
        typed.reduce(into: [:]) { out, item in
            guard let value = FoodAmountView.number(item.value), value >= 0 else { return }
            if let own = rescaled(item.key), abs(own - value) < 0.05 { return }
            out[item.key] = Self.rounded(value)
        }
    }

    /// A value field left empty or not a number.
    private var valuesInvalid: Bool { typed.values.contains { (FoodAmountView.number($0) ?? -1) < 0 } }

    private func valueText(_ key: String) -> Binding<String> {
        Binding(get: { typed[key] ?? scaled(key).map(Self.text) ?? "" }, set: { typed[key] = $0 })
    }

    /// As far ahead as the Food screen goes, so a meal moved or copied into
    /// the coming days can be found there again.
    private var lastDay: Date { Calendar.current.date(byAdding: .day, value: AppModel.foodDaysAhead, to: Date()) ?? Date() }
    private var changed: Bool { amountChanged || meal != entry.meal || AppModel.localDate(day) != date || !editedValues.isEmpty }

    var body: some View {
        SheetFrame(title: "Upravit jídlo", fitted: false) {
            VStack(alignment: .leading, spacing: 26) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(entry.name).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let app = entry.app { AppTag(name: app) }
                }

                SettingsGroup {
                    if let shownUnit {
                        SettingsField(title: "Množství", text: $amountText, unit: shownUnit)
                        SettingsDivider()
                    }
                    if !editValues {
                        SettingsRow(title: "Energie", value: Fmt.int(previewKcal) + " kcal", chevron: false)
                        SettingsDivider()
                    }
                    // The label left, the meal right, as the other rows (617 C23: "Dinner" sat in the middle).
                    HStack {
                        Text("Jídlo dne").font(.body).foregroundStyle(Palette.ink)
                        Spacer(minLength: 8)
                        Picker("Jídlo dne", selection: $meal) {
                            ForEach(MealSlot.all) { slot in Text(slot.label).tag(slot.id) }
                        }
                        .pickerStyle(.menu)
                        .labelsHidden()
                    }
                    .padding(.horizontal, 16).frame(minHeight: 50)
                    SettingsDivider()
                    DatePicker("Den", selection: $day, in: ...lastDay, displayedComponents: .date)
                        .environment(\.locale, Fmt.locale)
                        .padding(.horizontal, 16).frame(minHeight: 50)
                }

                // Wrong values from a catalogue are fixed here, without logging the food again.
                if entry.app == nil && entry.id >= 0 {
                    if editValues {
                        SettingsGroup(title: "Hodnoty", footer: L10n.tr("Za celé zapsané množství.")) {
                            ForEach(Array(Self.valueFields.enumerated()), id: \.element.key) { index, field in
                                if index > 0 { SettingsDivider() }
                                SettingsField(title: field.title, text: valueText(field.key), unit: field.unit)
                            }
                        }
                    } else {
                        SecondaryButton(title: "Upravit hodnoty", systemImage: "slider.horizontal.3") { editValues = true }
                            .disabled(working)
                    }
                }

                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
                // A meal still waiting for signal (negative id) can only be deleted.
                if entry.id >= 0 {
                PrimaryButton(title: working ? "Ukládám…" : "Uložit", busy: working) { Task { await save() } }
                    .disabled(working || !changed || (logged != nil && typedAmount == nil) || valuesInvalid)

                if copying {
                    SettingsGroup {
                        DatePicker("Kopírovat na den", selection: $copyDay, in: ...lastDay, displayedComponents: .date)
                            .environment(\.locale, Fmt.locale)
                            .padding(.horizontal, 16).frame(minHeight: 50)
                    }
                    PrimaryButton(title: "Kopírovat", systemImage: "doc.on.doc") { Task { await copy() } }
                        .disabled(working)
                } else {
                    SecondaryButton(title: "Kopírovat na jiný den", systemImage: "doc.on.doc") { copying = true }
                        .disabled(working)
                }
                }

                Button(role: .destructive) { confirmDelete = true } label: {
                    Text(L10n.tr(entry.app == nil ? "Smazat" : "Smazat jen v Aurinu")).font(Typo.bodyStrong).foregroundStyle(Palette.rust).frame(maxWidth: .infinity).frame(height: 46)
                }
                .disabled(working)
            }
        }
        .glassSheetBackground()
        .tint(Palette.ink)
        .confirmationDialog(L10n.f("Smazat „%@“?", entry.name), isPresented: $confirmDelete, titleVisibility: .visible) {
            Button(entry.app == nil ? "Smazat" : "Smazat jen v Aurinu", role: .destructive) { Task { await delete() } }
        }
        .onAppear {
            ScreenTrail.visit("page/Upravit jídlo")
            if let logged { amountText = Self.text(fluid ? Units.volume(logged.value) : logged.value) }
            meal = entry.meal
            day = Self.date(date) ?? Date()
            copyDay = Calendar.current.date(byAdding: .day, value: 1, to: day) ?? day
        }
    }

    // MARK: Changes

    private func run(_ work: () async throws -> Void) async {
        if model.demo { dismiss(); return }
        working = true
        error = nil
        defer { working = false }
        do {
            try await work()
            await model.refreshFood()
            await model.refresh()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func save() async {
        let newDay = AppModel.localDate(day)
        await run {
            try await model.api.updateFoodEntry(id: entry.id, amount: amountChanged ? typedAmount.map(Self.rounded) : nil,
                                                mealType: meal != entry.meal ? meal : nil, date: newDay != date ? newDay : nil, values: editedValues)
        }
    }

    private func copy() async {
        let target = AppModel.localDate(copyDay)
        await run { try await model.api.copyFoodEntry(id: entry.id, to: target) }
    }

    private func delete() async {
        if model.demo { dismiss(); return }
        working = true
        let deleted = await model.deleteFood(id: entry.id)
        working = false
        // On a refusal the sheet stays open with the reason.
        if deleted { dismiss() } else { error = model.notice }
    }

    // MARK: Helpers

    /// 150 and "g" from "150 g", 0.5 and "porce" from "0.5 porce".
    static func amount(_ text: String?) -> (value: Double, unit: String)? {
        guard let text, let space = text.firstIndex(of: " ") else { return nil }
        let number = text[..<space].replacingOccurrences(of: ",", with: ".")
        let unit = text[text.index(after: space)...].trimmingCharacters(in: .whitespaces)
        guard let value = Double(number), value > 0, !unit.isEmpty else { return nil }
        return (value, unit)
    }

    /// "150", "12,5": what the amount field starts with.
    static func text(_ value: Double) -> String {
        rounded(value).formatted(.number.precision(.fractionLength(0...1)).grouping(.never).locale(Fmt.locale))
    }

    static func rounded(_ value: Double) -> Double { (value * 10).rounded() / 10 }

    static func date(_ iso: String) -> Date? {
        DateFormatters.make("yyyy-MM-dd").date(from: iso).flatMap { Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: $0) }
    }
}
