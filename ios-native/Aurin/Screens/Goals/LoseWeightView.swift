import SwiftUI

/// "Lose weight" (approved goals): the weight now and the target, the weekly
/// pace the body can take (at most 1 % of the weight; the server caps it too,
/// src/energy-profile.js) and an activity to go with it.
struct LoseWeightView: View {
    @Environment(AppModel.self) private var model
    @State private var profile: JSONObject?
    @State private var target = ""
    @State private var pace = 0.5
    @State private var failed = false
    @State private var saving = false
    @State private var error: String?
    @State private var choosing = false
    @State private var activity: PlanPick?

    private var weight: Double? { model.settingsToday?.weight?.latest ?? model.health?.weight?.latest }

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: L10n.tr("Zhubnout")) {
            VStack(alignment: .leading, spacing: 12) {
                Text(verbatim: L10n.tr("Zhubnout")).font(Typo.heading(36, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .accessibilityAddTraits(.isHeader).padding(.top, 18).padding(.bottom, 4)
                if profile != nil {
                    LoseWeightFields(weight: weight, target: $target, pace: $pace) { model.push(.weight) }
                    PlanRow(title: L10n.tr(activity == nil ? "Přidat aktivitu" : "Aktivita"), subtitle: activityName ?? L10n.tr("Nepovinné")) { choosing = true }
                    if let note = FocusLine.weeks(weight: weight, target: LoseWeightFields.kg(target), pace: pace) { Text(verbatim: note).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true) }
                } else if failed {
                    RetryRow(message: "Nastavení se nepodařilo načíst.") { await load() }
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
                if let error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true) }
            }
        }
        .pinnedButton {
            PrimaryButton(title: L10n.tr(activity == nil ? "Uložit cíl" : "Zobrazit plán"), busy: saving) { Task { await save() } }
                .disabled(saving || model.demo || profile == nil)
        }
        .task { if profile == nil { await load() } }
        .sheet(isPresented: $choosing) {
            AddActivitySheet(chosen: activity != nil) { pick in activity = pick; choosing = false }
        }
    }

    private var activityName: String? {
        guard let id = activity?.templateId, let template = model.trainingPlans?.templates.first(where: { $0.id == id }) else { return nil }
        return PlanWords.name(template)
    }

    private func load() async {
        guard !model.demo else { profile = [:]; return }
        do {
            let p = try await model.api.profile()
            profile = p
            failed = false
            target = (p["targetWeight"]?.number).map { Fmt.decimal(Units.weight($0), digits: 1) } ?? ""
            let saved = (p["goal"]?.string).flatMap { $0.hasPrefix("lose_") ? Double($0.dropFirst(5)) : nil } ?? 0.5
            pace = LosePace.allowed(weight).last(where: { $0 <= saved }) ?? LosePace.all[0]
        } catch { failed = true }
        if model.trainingPlans == nil { model.trainingPlans = try? await model.api.trainingPlans() }
    }

    private func save() async {
        guard profile != nil else { return }
        let height = profile?["height"]?.number
        if let problem = LosePace.problem(weight: weight, target: LoseWeightFields.kg(target), height: height) { error = problem; return }
        saving = true
        defer { saving = false }
        let weekly = LosePace.id(pace), kg: JSONValue = LoseWeightFields.kg(target).map { .number(($0 * 10).rounded() / 10) } ?? .null
        do {
            profile = try await model.editProfile { saved in
                var next = PlanGoal.lose.applied(to: saved)
                next["goal"] = .string(weekly)
                next["targetWeight"] = kg
                return next
            }
            error = nil
            await model.goalsChanged()
            if let activity { model.push(.planPreview(activity)) } else { await model.refreshTraining(); model.paths[.training] = [] }
        } catch { self.error = error.localizedDescription }
    }
}

/// The paces of losing weight and which of them a body weight allows.
enum LosePace {
    static let all = [0.25, 0.5, 0.75, 1]

    /// At most 1 % of the weight a week; the slowest one always.
    static func allowed(_ weight: Double?) -> [Double] {
        guard let weight, weight > 0 else { return Array(all.prefix(3)) }
        let list = all.filter { $0 <= weight * 0.01 + 0.0001 }
        return list.isEmpty ? [all[0]] : list
    }

    /// "lose_0.5", as the profile keeps it.
    static func id(_ pace: Double) -> String { "lose_" + (pace == 1 ? "1" : String(pace)) }

    /// The lowest target: BMI 18.5, the server's line for losing (src/energy-profile.js MIN_LOSS_BMI).
    static func lowest(height: Double?) -> Double? {
        guard let height, height > 100 else { return nil }
        return (18.5 * height / 100 * height / 100 * 10).rounded(.up) / 10
    }

    static func problem(weight: Double?, target: Double?, height: Double?) -> String? {
        guard let target, target > 0 else { return L10n.tr("Zadej cílovou váhu.") }
        if let low = lowest(height: height), target < low { return L10n.f("Pro tvoji výšku zvol aspoň %@.", Units.weightText(low, digits: 1)) }
        if let weight, target >= weight { return L10n.tr("Cílová váha musí být nižší než ta dnešní.") }
        return nil
    }
}

enum FocusLine {
    /// "At this pace, allow about 7 weeks."
    static func weeks(weight: Double?, target: Double?, pace: Double) -> String? {
        guard let weight, let target, target > 0, weight > target, pace > 0 else { return nil }
        return L10n.f("Tímhle tempem to bude asi %@.", L10n.plural("%lld týdnů", Int(((weight - target) / pace).rounded(.up))))
    }
}

/// The weight, the target and the paces; also on Settings → Goals.
struct LoseWeightFields: View {
    let weight: Double?
    @Binding var target: String
    @Binding var pace: Double
    var openWeight: (() -> Void)? = nil
    @State var explains = false
    @FocusState private var typing: Bool

    /// The typed target in kg.
    static func kg(_ text: String) -> Double? {
        Double(text.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces)).map(Units.kg)
    }

    var body: some View {
        let allowed = LosePace.allowed(weight)
        VStack(alignment: .leading, spacing: 12) {
            Button { openWeight?() } label: {
                BigValueRow(title: L10n.tr("Současná váha")) {
                    Text(verbatim: weight.map { Fmt.decimal(Units.weight($0), digits: 1) } ?? "–").font(Typo.number(34)) + Text(verbatim: "\u{202F}" + Units.weightUnit).font(Typo.number(21))
                }
            }
            .buttonStyle(.plain).disabled(openWeight == nil)
            BigValueRow(title: L10n.tr("Cílová váha"), typed: true) {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    TextField("–", text: $target).keyboardType(.decimalPad).focused($typing).multilineTextAlignment(.trailing)
                        .font(Typo.number(34)).frame(maxWidth: 120).accessibilityLabel(L10n.tr("Cílová váha"))
                    Text(verbatim: Units.weightUnit).font(Typo.number(21))
                }
            }
            .onTapGesture { typing = true }
            Text(verbatim: L10n.f("Tempo za týden v %@", Units.weightUnit)).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 4)
            HStack(spacing: 6) {
                ForEach(LosePace.all, id: \.self) { kg in
                    let locked = !allowed.contains(kg), on = pace == kg && !locked
                    Button { withMotion(.snappy) { if locked { explains.toggle() } else { pace = kg; explains = false } } } label: {
                        HStack(spacing: 5) {
                            Text(verbatim: Fmt.decimal(Units.weight(kg), digits: kg == 1 || kg == 0.5 ? (Units.imperial ? 1 : kg == 1 ? 0 : 1) : (Units.imperial ? 1 : 2))).font(Typo.number(23)).lineLimit(1).minimumScaleFactor(0.7)
                            if locked { Image(systemName: "info.circle").scaledFont(13, weight: .medium, cap: .denseCap) }
                        }
                        .foregroundStyle(on ? Palette.onButton : locked ? Palette.muted : Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(on ? Palette.button : locked ? Palette.ink.opacity(0.08) : Palette.card, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                    .accessibilityHint(locked ? L10n.tr("Proč to teď nejde") : "")
                }
            }
            .sensoryFeedback(.selection, trigger: pace)
            if explains {
                Text(verbatim: L10n.f("Tempo %@ týdně je dostupné od %@. Úbytek nad 1 %% váhy týdně tě může stát svaly i výkon.", Units.weightText(1, digits: Units.imperial ? 1 : 0), Units.weightText(100, digits: 0)))
                    .font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                    .padding(16).frame(maxWidth: .infinity, alignment: .leading).cardSurface(cornerRadius: 20)
            }
            if let line = Self.line(weight) {
                Text(verbatim: line).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// Which pace the weight allows, or that it slows down later.
    static func line(_ weight: Double?) -> String? {
        guard let weight, weight > 0 else { return nil }
        if weight >= 100 { return L10n.f("Pod %@ se tempo zpomalí nejvýš na 1 %% tvojí váhy.", Units.weightText(100, digits: 0)) }
        let top = LosePace.allowed(weight).last ?? 0.25
        return L10n.f("Při %@ zvol nejvýš %@ týdně. Kalorie spočítá Aurin.", Units.weightText(weight, digits: 1), Units.weightText(top, digits: Units.imperial ? 1 : 2))
    }
}

/// A card with its name on the left and a big serif value on the right.
struct BigValueRow<Value: View>: View {
    let title: String
    /// The value is a text field: VoiceOver has to reach it.
    var typed = false
    @ViewBuilder var value: Value

    var body: some View {
        HStack(spacing: 10) {
            Text(verbatim: title).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            value.foregroundStyle(Palette.ink)
        }
        .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 60)
        .cardSurface(cornerRadius: 20).contentShape(Rectangle())
        .accessibilityElement(children: typed ? .contain : .combine)
    }
}

/// "Add activity": fitness or the gym, then the plan.
struct AddActivitySheet: View {
    @Environment(AppModel.self) private var model
    /// One is picked already: it can go again.
    var chosen = false
    let pick: (PlanPick?) -> Void
    @State private var goal: PlanGoal?
    @State private var sport = "ride"

    var body: some View {
        SheetFrame(title: goal == nil ? "Přidat aktivitu" : goal == .strength ? "Síla" : "Kondice", fitted: goal != .fitness) {
            if let goal, let plans = model.trainingPlans {
                PlanGoalList(goal: goal, plans: plans, sport: $sport) { route in
                    if case .planPreview(var plan) = route {
                        plan.beside = true
                        pick(plan)
                    } else {
                        // It runs already: nothing to start.
                        pick(nil)
                    }
                }
            } else if goal != nil {
                PlansLoading()
            } else {
                VStack(spacing: 12) {
                    SettingsGroup {
                        row("Kondice", L10n.tr("Kolo, běh, plavání nebo multisport"), .fitness)
                        SettingsDivider()
                        row("Posilovna", L10n.tr("V posilovně nebo doma"), .strength)
                    }
                    if chosen { ActionCapsule(title: "Odebrat aktivitu") { pick(nil) } }
                }
            }
        }
        .glassSheetBackground()
    }

    private func row(_ title: String, _ line: String, _ next: PlanGoal) -> some View {
        Button { withMotion(.snappy) { goal = next } } label: { SettingsRow(title: L10n.tr(title), subtitle: line) }.buttonStyle(.plain)
    }
}
