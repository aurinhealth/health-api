import SwiftUI

/// "Where do you lift?" from Finish setting up (onboarding concept, step 9
/// Lift; Petr 1 Dec): a gym, home or both, then the gym found by name or
/// photos and the home's equipment ticked. Save stays grey until every
/// ticked place has its equipment; only Save marks the step done.
struct LiftSetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let onSaved: () -> Void

    @State private var data: GymEquipment?
    @State private var saved: [GymPlace] = []
    @State private var gymOn = true
    @State private var homeOn = false
    @State private var gym: GymPlace?
    @State private var gymDeleted = false
    /// The gym and home before their equipment opened: Back without Save puts
    /// them back (TF 675: Back from Big gym kept it and Small gym was gone).
    @State private var gymBefore: GymPlace??
    @State private var homeBefore: GymPlace?
    @State private var home = Self.emptyHome
    private static var emptyHome: GymPlace { GymPlace(id: "", kind: "home", name: L10n.tr("Doma"), stations: [], url: "", dumbbellWeights: []) }
    @State private var catalog: [GymCatalogExercise] = []
    private enum FindMode: String, Identifiable {
        case search, photos
        var id: String { rawValue }
    }

    @State private var findMode: FindMode?
    /// "Vybrat sám" in the find sheet: the gym's equipment opens once the sheet is gone.
    @State private var pickAfterSheet = false
    @State private var editingHome = false
    @State private var editingGym = false
    @State private var saving = false
    @State private var error: String?
    /// A ready gym tapped before the equipment list was in: it opens when the list arrives.
    @State private var pendingPreset: String?

    /// Velké fitko and Malé fitko, as Vybavení offers them; only once the
    /// equipment list is in (before it both would be the small gym).
    private var presetGyms: [GymPlace] {
        guard data != nil else { return [] }
        return EquipmentView.seeded([], active: "", all: (data?.stations ?? []).map(\.id), firstTime: false).places.filter { $0.kind == "gym" }
    }

    private var ready: Bool {
        (!gymOn || gym?.stations.isEmpty == false) && (!homeOn || !home.stations.isEmpty)
    }

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: "Kde posiluješ?", showsCoach: false) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Kde posiluješ?").font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink).padding(.top, 24)
                Text("Vyber jedno nebo obojí. Aurin staví tréninky jen z toho, co tam opravdu je. Změníš to kdykoli později.")
                    .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 8)

                VStack(spacing: 0) {
                    check("V posilovně", "Stroje, stojany a volné váhy",
                          systemImage: "figure.strengthtraining.traditional", tint: Palette.indigo, on: gymOn) { toggle(gym: true) }
                    Divider().overlay(Palette.hairline).padding(.leading, 60)
                    check("U sebe doma", "Jen to, co máš",
                          systemImage: "dumbbell.fill", tint: Palette.Sport.gym, on: homeOn) { toggle(gym: false) }
                }
                .cardSurface(cornerRadius: 18).padding(.top, 18)

                if gymOn {
                    SectionLabel(text: "Tvoje posilovna").padding(.top, 24).padding(.leading, 4)
                    VStack(spacing: 0) {
                        if let gym {
                            link(gym.name, L10n.tr("Zkontrolovat vybavení"),
                                 systemImage: "figure.strengthtraining.traditional", value: count(gym)) { gymBefore = .some(gym); editingGym = true }
                            Divider().overlay(Palette.hairline).padding(.leading, 60)
                            link(L10n.tr("Najít jinou posilovnu"), L10n.tr("Podle webu nebo fotek"),
                                 systemImage: "magnifyingglass", value: nil, pro: aiLocked) { pendingPreset = nil; findMode = .search }
                        } else {
                            // Without AI first, as the approved concept: a ready gym to check and adjust.
                            // Shown at once, the list loads behind (Petr 2026-12-10: no waiting, not even the first time).
                            ForEach(model.demo ? [] : Self.presetNames, id: \.self) { name in
                                let preset = presetGyms.first { $0.name == L10n.tr(name) }
                                link(L10n.tr(name), preset.map { L10n.f("%lld stanovišť, upravíš je", itemCount($0)) } ?? L10n.tr("Zkontroluješ a upravíš"),
                                     systemImage: "figure.strengthtraining.traditional", value: nil) { open(name) }
                                Divider().overlay(Palette.hairline).padding(.leading, 60)
                            }
                            // One row: the sheet it opens takes a website or photos (a second row "Take photos instead" said the same).
                            link(L10n.tr("Najdi svou posilovnu"), L10n.tr("Podle webu nebo fotek"),
                                 systemImage: "magnifyingglass", value: nil, pro: aiLocked) { pendingPreset = nil; findMode = .search }
                        }
                    }
                    .cardSurface(cornerRadius: 18).padding(.top, 8)
                    Text("Tak či tak seznam před uložením potvrdíš.").font(Typo.caption).foregroundStyle(Palette.muted)
                        .padding(.top, 8).padding(.leading, 4)
                }
                if homeOn {
                    SectionLabel(text: "U sebe doma").padding(.top, 24).padding(.leading, 4)
                    link(L10n.tr("Co máš"), L10n.tr("Zaškrtni své vybavení"), systemImage: "house",
                         value: home.stations.isEmpty ? L10n.tr("Zatím nic") : count(home)) { editingHome = true }
                        .cardSurface(cornerRadius: 18).padding(.top, 8)
                }
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust).padding(.top, 12) }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            PrimaryButton(title: L10n.tr("Uložit"), busy: saving) { Task { await save() } }
                .disabled(!ready || saving)
                .padding(.horizontal, 20).padding(.vertical, 10)
                .background { LivePinnedBackground().ignoresSafeArea(edges: .bottom) }
        }
        .task { await load() }
        .sheet(item: $findMode, onDismiss: {
            if pickAfterSheet { pickAfterSheet = false; editingGym = true }
        }) { mode in
            AddGymSheet(startWithPhotos: mode == .photos, catalog: data?.stations ?? []) { name, stations, url in
                // The saved gym keeps its own settings (favourite, cable); only what was found changes.
                var place = gym ?? GymPlace(id: "", kind: "gym", name: "", stations: [], url: "", dumbbellWeights: [])
                // "Vybrat sám": nothing found, so the gym keeps what it has and its
                // equipment opens to tick (never saved with the plates alone).
                if stations.isEmpty {
                    gymBefore = .some(gym)
                    if gym == nil {
                        place.name = L10n.tr("Posilovna")
                        place.stations = EquipmentView.withPlates([])
                        gym = place
                    }
                    pickAfterSheet = true
                    return
                }
                place.name = name?.nilIfBlank ?? L10n.tr("Posilovna")
                place.stations = EquipmentView.withPlates(stations)
                place.url = url
                gym = place
            }
        }
        .navigationDestination(isPresented: $editingGym) {
            if let gymBinding = Binding($gym) {
                GymPlaceView(place: gymBinding, stations: data?.stations ?? [], sections: data?.pickerSections ?? [],
                             catalog: $catalog, onDelete: {
                                 // Pop first: the open screen still binds to the gym, which goes once it closed.
                                 gymDeleted = true
                                 editingGym = false
                             }, onSave: {
                                 // Saved from the equipment itself: the step is done without a second Save on the page before.
                                 gymBefore = nil
                                 editingGym = false
                                 if ready { Task { await save() } }
                             })
            }
        }
        .onChange(of: editingGym) { _, open in
            guard !open else { return }
            if gymDeleted { gym = nil; gymDeleted = false } else if let before = gymBefore { gym = before }
            gymBefore = nil
        }
        .navigationDestination(isPresented: $editingHome) {
            GymPlaceView(place: $home, stations: data?.stations ?? [], sections: data?.pickerSections ?? [],
                         catalog: $catalog, onDelete: { homeBefore = nil; home.stations = []; editingHome = false },
                         onSave: { homeBefore = nil; editingHome = false; if ready { Task { await save() } } })
        }
        .onChange(of: editingHome) { _, open in
            if open { homeBefore = home } else if let before = homeBefore { home = before; homeBefore = nil }
        }
    }

    /// At least one place stays ticked.
    private func toggle(gym isGym: Bool) {
        if isGym { if !(gymOn && !homeOn) { gymOn.toggle() } } else { if !(homeOn && !gymOn) { homeOn.toggle() } }
    }

    private func count(_ place: GymPlace) -> String {
        L10n.plural("%lld věcí", itemCount(place))
    }

    /// The number the equipment screen shows for it (EquipmentView.itemCount).
    private func itemCount(_ place: GymPlace) -> Int {
        EquipmentView.itemCount(place.stations, stations: data?.stations ?? [], sections: data?.pickerSections ?? [])
    }

    private func check(_ title: String, _ subtitle: String, systemImage: String, tint: Color, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage).scaledFont(15, weight: .semibold).foregroundStyle(tint)
                    .frame(width: 36, height: 36).background(tint.opacity(0.18), in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(L10n.tr(title)).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                    Text(L10n.tr(subtitle)).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                Spacer(minLength: 8)
                Image(systemName: on ? "checkmark.circle.fill" : "circle").scaledFont(22).foregroundStyle(on ? Palette.ink : Palette.faint)
            }
            .padding(.horizontal, 14).padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }

    /// Finding a gym by its website or photos is an AI feature: without Pro the
    /// rows carry Pro's gold dot, as the coach's Pro chips do.
    private var aiLocked: Bool { model.coachLocked && !ProStore.shared.entitled }

    private func link(_ title: String, _ subtitle: String, systemImage: String, value: String?, pro: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage).scaledFont(15).foregroundStyle(Palette.amber)
                    .frame(width: 36, height: 36).background(Palette.amberSoft, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(verbatim: title).font(.body.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(1)
                        if pro { Circle().fill(Palette.gold).frame(width: 6, height: 6).accessibilityHidden(true) }
                    }
                    Text(verbatim: subtitle).font(Typo.caption).foregroundStyle(Palette.muted)
                }
                Spacer(minLength: 8)
                if let value { Text(verbatim: value).font(Typo.small).foregroundStyle(Palette.muted).lineLimit(1) }
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 14).padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// What is saved already: its gym and home are ticked and filled. The
    /// last answer on the phone shows at once, the fresh one replaces it
    /// unless a choice was made meanwhile (Petr 2026-12-10: no waiting).
    private func load() async {
        guard data == nil, !model.demo else { return }
        if let cached = SnapshotCache.load(GymEquipment.self, key: "gym-equipment")?.value { apply(cached) }
        let shown = (gym, home, gymOn, homeOn)
        do {
            let d = try await model.api.gymEquipment()
            if data == nil || (gym, home, gymOn, homeOn) == shown { apply(d) } else { data = d; saved = d.places ?? [] }
            if let pendingPreset { if presetGyms.isEmpty { self.pendingPreset = nil } else { open(pendingPreset) } }
            catalog = (try? await model.api.gymExercises()) ?? []
        } catch {
            if data == nil || pendingPreset != nil { self.error = error.localizedDescription }
            pendingPreset = nil
        }
    }

    private static let presetNames = ["Velké fitko", "Malé fitko"]

    /// A ready gym straight to its equipment, to check and save there (Petr
    /// 2026-12-10); tapped before the list is in, it opens when it arrives.
    private func open(_ name: String) {
        guard var place = presetGyms.first(where: { $0.name == L10n.tr(name) }) else { pendingPreset = name; return }
        pendingPreset = nil
        place.id = ""
        gymBefore = .some(gym)
        gym = place
        editingGym = true
    }

    private func apply(_ d: GymEquipment) {
        data = d
        saved = d.places ?? []
        let active = saved.first { $0.id == d.activePlace }
        // A place the fresh answer no longer has goes too (the copy on the phone may be older).
        gym = (active?.kind == "gym" ? active : nil) ?? saved.first(where: { $0.kind == "gym" && !$0.url.isEmpty })
        home = saved.first(where: { $0.kind == "home" && !$0.bodyweightOnly }) ?? Self.emptyHome
        homeOn = active?.kind == "home" && active?.bodyweightOnly == false
        gymOn = !homeOn || gym != nil
    }

    /// The ticked places into the saved list (new ones get the next id); the
    /// plan follows the gym, else home. No ready-made Big/Small gym after this.
    private func save() async {
        guard ready, !saving else { return }
        if model.demo { onSaved(); dismiss(); return }
        saving = true
        defer { saving = false }
        var list = saved
        func put(_ place: GymPlace) -> String {
            var place = place
            if let i = list.firstIndex(where: { $0.id == place.id && !place.id.isEmpty }) { list[i] = place; return place.id }
            var n = list.count + 1
            while list.contains(where: { $0.id == "place-\(n)" }) { n += 1 }
            place.id = "place-\(n)"
            list.append(place)
            return place.id
        }
        var active = ""
        if homeOn { active = put(home) }
        if gymOn, let gym { active = put(gym) }
        do {
            _ = try await model.api.saveGymPlaces(Array(list.suffix(EquipmentView.maxPlaces)), active: active)
            UserDefaults.standard.set(true, forKey: EquipmentView.presetsKey)
            onSaved()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
