import SwiftUI

/// "Create your own race" (approved goals): which race, its day and, for a run,
/// the goal time. From here to the plan's preview, to a plan without a race, or
/// only the race into the profile. A popular race opens with its own length.
struct RacePlanView: View {
    @Environment(AppModel.self) private var model
    @State var race: RaceDraft
    @State private var pickingDate = false
    @State private var pickingGoal = false
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: title) {
            RacePlanContent(race: $race, templates: model.trainingPlans?.templates ?? [], pickDate: { pickingDate = true }, pickGoal: { pickingGoal = true },
                            withoutRace: { model.push(.planPreview(PlanPick(templateId: race.plan))) }, saveOnly: { Task { await save() } }, busy: saving, error: error)
        }
        .pinnedButton {
            VStack(spacing: 10) {
                if race.date == nil {
                    Text(verbatim: L10n.tr("Zadej datum závodu a uvidíš plán.")).font(Typo.body).foregroundStyle(Palette.muted)
                }
                PrimaryButton(title: L10n.tr("Zobrazit plán")) { model.push(.planPreview(PlanPick(templateId: race.plan, race: race))) }
                    .disabled(race.date == nil || race.km == nil && !race.lengths.isEmpty)
            }
        }
        .task { if model.trainingPlans == nil, !model.demo { model.trainingPlans = try? await model.api.trainingPlans() } }
        .sheet(isPresented: $pickingDate) { RaceDateSheet(date: race.date, expected: race.expected, from: race.from) { race.date = $0 } }
        .sheet(isPresented: $pickingGoal) {
            GoalTimeSheet(km: race.km ?? template?.race?.km ?? 10, estimate: nil, weeks: template?.weeksCount ?? 12, initial: race.target) { race.target = $0 }
        }
    }

    private var title: String { race.name.isEmpty ? L10n.tr("Vlastní závod") : race.name }
    private var template: TrainingPlans.Template? { model.trainingPlans?.templates.first { $0.id == race.plan } }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            let name = !race.name.isEmpty ? race.name : template.map(PlanWords.name) ?? title
            try await model.saveRace(race, title: name, km: template?.race?.km ?? 0)
            await model.refreshTraining()
            model.paths[.training] = []
        } catch { self.error = error.localizedDescription }
    }
}

struct RacePlanContent: View {
    @Binding var race: RaceDraft
    let templates: [TrainingPlans.Template]
    var pickDate: () -> Void = {}
    var pickGoal: () -> Void = {}
    var withoutRace: () -> Void = {}
    var saveOnly: () -> Void = {}
    var busy = false
    var error: String? = nil

    struct Choice: Identifiable, Equatable {
        var id: String { plan + String(km) }
        let plan: String
        let km: Double
        let name: String
    }

    /// "Gran fondo, 100 km": every race of the sport in each of its lengths.
    static func choices(_ templates: [TrainingPlans.Template], sport: String) -> [Choice] {
        templates.filter { $0.sport == sport }.flatMap { template -> [Choice] in
            guard let own = template.race else { return [] }
            let name = PlanWords.name(template)
            if sport == "triathlon" { return [Choice(plan: template.id, km: own.km, name: name)] }
            return (own.options ?? [own.km]).map { km in
                let length = raceDistance(km)
                return Choice(plan: template.id, km: km, name: name.contains(length) ? name : name + ", " + length)
            }
        }
    }

    private var template: TrainingPlans.Template? { templates.first { $0.id == race.plan } }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            PlanPhoto(picture: race.picture, title: race.name.isEmpty ? L10n.tr("Vlastní závod") : race.name,
                      subtitle: race.date == nil ? race.when : nil, style: .hero)
                .accessibilityAddTraits(.isHeader).padding(.top, 6).padding(.bottom, 8)
            if !race.lengths.isEmpty {
                field("Vzdálenost") {
                    Menu {
                        ForEach(race.lengths, id: \.self) { km in
                            Button { race.km = km } label: { if km == race.km { Label(raceDistance(km), systemImage: "checkmark") } else { Text(verbatim: raceDistance(km)) } }
                        }
                    } label: {
                        HStack {
                            Text(verbatim: race.km.map(raceDistance) ?? L10n.tr("Vyber vzdálenost")).font(.body).foregroundStyle(race.km == nil ? Palette.muted : Palette.ink)
                            Spacer(minLength: 8)
                            Image(systemName: "chevron.up.chevron.down").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                        }
                        .contentShape(Rectangle())
                    }
                }
            } else if let km = race.km, !race.name.isEmpty, race.sport != "triathlon" {
                field("Vzdálenost") { Text(verbatim: raceDistance(km)).font(.body).foregroundStyle(Palette.ink) }
            } else {
                field("Závod") {
                    let choices = Self.choices(templates, sport: race.sport), now = choices.first { $0.plan == race.plan && $0.km == (race.km ?? template?.race?.km) }
                    Menu {
                        ForEach(choices.filter { race.name.isEmpty || $0.plan == race.plan }) { choice in
                            Button {
                                // Another race or length: the goal time was for the old one.
                                if choice != now { race.target = nil }
                                race.plan = choice.plan
                                race.km = race.sport == "triathlon" ? nil : choice.km
                            } label: {
                                if choice == now { Label(choice.name, systemImage: "checkmark") } else { Text(verbatim: choice.name) }
                            }
                        }
                    } label: {
                        HStack {
                            Text(verbatim: now?.name ?? template.map(PlanWords.name) ?? "–").font(.body).foregroundStyle(Palette.ink)
                            Spacer(minLength: 8)
                            Image(systemName: "chevron.up.chevron.down").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                        }
                        .contentShape(Rectangle())
                    }
                }
                if let legs = template?.race?.legList { note(legs.map { Self.leg($0) }.joined(separator: ", ")) }
            }
            field("Datum závodu", action: pickDate) {
                HStack {
                    Text(verbatim: race.date.map(Fmt.dayMonthYear) ?? L10n.tr("Vybrat datum")).font(.body).foregroundStyle(race.date == nil ? Palette.muted : Palette.ink)
                    Spacer(minLength: 8)
                    Image(systemName: "calendar").scaledFont(15, weight: .medium).foregroundStyle(Palette.ink)
                }
            }
            if race.sport == "run" {
                field("Cílový čas, nepovinný", action: pickGoal) {
                    HStack {
                        Text(verbatim: race.target.map(raceTime) ?? "h:mm:ss").font(.body).foregroundStyle(race.target == nil ? Palette.muted : Palette.ink)
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                    }
                }
            }
            VStack(spacing: 0) {
                link("Začít bez závodu", withoutRace)
                link("Uložit jen závod", saveOnly).disabled(busy || race.km == nil && !race.lengths.isEmpty)
            }
            .padding(.top, 6)
            note(L10n.tr("Uložit jen závod ho přidá do kalendáře bez plánu."))
            if let error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true) }
        }
    }

    /// "750 m swim".
    static func leg(_ leg: TrainingPlans.RaceLeg) -> String {
        L10n.f(["swim": "plavání %@", "ride": "kolo %@", "run": "běh %@"][leg.sport] ?? "%@", leg.distance)
    }

    private func field<C: View>(_ title: String, action: (() -> Void)? = nil, @ViewBuilder _ content: () -> C) -> some View {
        let box = content().padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 50, alignment: .leading).cardSurface(cornerRadius: 18).contentShape(Rectangle())
        return VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: L10n.tr(title)).font(Typo.body).foregroundStyle(Palette.muted).accessibilityHidden(action != nil)
            if let action { Button(action: action) { box }.buttonStyle(.plain).accessibilityHint(L10n.tr(title)) } else { box }
        }
        .padding(.bottom, 8)
    }

    private func link(_ title: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: L10n.tr(title)).font(Typo.bodyStrong).foregroundStyle(Palette.amber).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func note(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
    }
}

/// The race's day on a month, from tomorrow; an unannounced race opens on the month it is expected in.
struct RaceDateSheet: View {
    @Environment(\.dismiss) private var dismiss
    let date: String?
    var expected: String? = nil
    /// The first day of a race on several days.
    var from: String? = nil
    let save: (String) -> Void
    @State private var picked = Date()

    private var tomorrow: Date { Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date() }

    var body: some View {
        SheetFrame(title: "Datum závodu") {
            VStack(spacing: 16) {
                DatePicker(L10n.tr("Datum závodu"), selection: $picked, in: tomorrow..., displayedComponents: .date)
                    .datePickerStyle(.graphical).labelsHidden().tint(Palette.amber)
                    .environment(\.locale, Fmt.locale)
                PrimaryButton(title: L10n.tr("Hotovo")) { save(AppModel.localDate(picked)); dismiss() }
            }
        }
        .glassSheetBackground()
        .onAppear { picked = max(tomorrow, SetupFocus.date(date ?? from ?? expected.map { $0 + "-15" } ?? "") ?? tomorrow) }
    }
}
