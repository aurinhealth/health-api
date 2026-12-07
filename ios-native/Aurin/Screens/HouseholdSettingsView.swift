import SwiftUI
import UIKit

/// Domácnost uvnitř Nastavení → Jídla dne: propojený uživatel Aurinu i místní
/// členové domácnosti bez účtu Aurin (partner nebo děti).
struct HouseholdSectionView: View {
    @Environment(AppModel.self) private var model
    @State private var localStore = LocalHouseholdStore.shared
    @State private var hhState = HouseholdState.shared
    @State private var editingMember: LocalHouseholdMember?
    @State private var addingMember = false
    @State private var showLinkedSheet = false
    @State private var showManualJoin = false
    @State private var busyInvite = false
    @State private var copiedLink = false
    @State private var errorMessage: String?

    var body: some View {
        SettingsGroup(
            title: "Domácnost",
            footer: L10n.tr("Porce v receptech a nákupním seznamu se spočítají pro všechny, kteří dnes jedí doma. Údaje o členech bez Aurinu zůstávají jen v tomto iPhonu.")
        ) {
            // "Ty" row
            HStack(spacing: 14) {
                SettingsIcon(systemImage: "person.fill", color: Palette.green, disc: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: hhState.household?.me.name ?? L10n.tr("Ty")).font(.body).foregroundStyle(Palette.ink)
                    Text("Porce podle tvého cíle").font(Typo.caption).foregroundStyle(Palette.muted)
                }
                Spacer()
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
            .frame(minHeight: 52)

            // Linked Aurin partner(s)
            if let hh = hhState.household {
                ForEach(hh.partners) { partner in
                    SettingsDivider()
                    Button { showLinkedSheet = true } label: {
                        SettingsRow(
                            icon: SettingsIcon(systemImage: "person.2.fill", color: Palette.green, disc: true),
                            title: partner.name,
                            subtitle: L10n.tr("Propojený účet Aurinu")
                        )
                    }
                    .buttonStyle(.plain)
                }
            }

            // Local non-Aurin members
            ForEach(localStore.members) { member in
                SettingsDivider()
                HStack(spacing: 12) {
                    Button { editingMember = member } label: {
                        HStack(spacing: 14) {
                            SettingsIcon(systemImage: member.kind.isChild ? "figure.child" : "person", color: member.away ? Palette.muted : Palette.amber, disc: true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: member.name).font(.body).foregroundStyle(member.away ? Palette.muted : Palette.ink)
                                Text(verbatim: member.away ? L10n.tr("Dnes není doma") : member.kind.summary)
                                    .font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                            Spacer(minLength: 4)
                        }
                        .frame(minHeight: 52)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)

                    Button {
                        localStore.toggleAway(id: member.id)
                        SnapshotCache.clear()
                        Task { await model.refreshFood() }
                    } label: {
                        Text(member.away ? "Mimo" : "Doma")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(member.away ? Palette.muted : Palette.green)
                            .padding(.horizontal, 12)
                            .frame(minWidth: 44, minHeight: 32)
                            .background((member.away ? Palette.track : Palette.greenSoft), in: Capsule())
                            .tapTarget(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(member.away ? L10n.f("%@ je dnes mimo", member.name) : L10n.f("%@ je dnes doma", member.name))
                }
                .padding(.horizontal, 18)
                .padding(.vertical, 6)
            }

            SettingsDivider()
            Button { addingMember = true } label: {
                SettingsRow(
                    icon: SettingsIcon(systemImage: "plus.circle.fill", color: Palette.amber, disc: false),
                    title: L10n.tr("Přidat člena domácnosti")
                )
            }
            .buttonStyle(.plain)

            // Linked household controls
            if let hh = hhState.household {
                SettingsDivider()
                Button { showLinkedSheet = true } label: {
                    SettingsRow(
                        icon: SettingsIcon(systemImage: "lock.shield", color: Palette.green, disc: false),
                        title: L10n.tr("Správa propojení a soukromí"),
                        value: hh.partners.isEmpty ? nil : L10n.tr("Aktivní")
                    )
                }
                .buttonStyle(.plain)
            } else if let invite = hhState.pendingInvite {
                SettingsDivider()
                VStack(alignment: .leading, spacing: 10) {
                    Text("Čeká na přijetí pozvánky").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                    Text(verbatim: invite.url).font(Typo.caption).foregroundStyle(Palette.muted).textSelection(.enabled)
                    HStack(spacing: 8) {
                        if let url = URL(string: invite.url) {
                            ShareLink(item: url) {
                                Label("Sdílet odkaz", systemImage: "square.and.arrow.up")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Palette.onButton)
                                    .frame(maxWidth: .infinity).frame(height: 40)
                                    .background(Palette.button, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                        Button {
                            UIPasteboard.general.string = invite.url
                            copiedLink = true
                        } label: {
                            Text(copiedLink ? "Zkopírováno" : "Kopírovat")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Palette.ink)
                                .padding(.horizontal, 14).frame(height: 40)
                                .background(Palette.track, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                    Button { Task { await cancelInvite() } } label: {
                        Text("Zrušit pozvánku").font(Typo.small).foregroundStyle(Palette.rust).frame(minHeight: 36)
                    }
                    .buttonStyle(.plain)
                    .disabled(busyInvite)
                }
                .padding(.horizontal, 18)
                .padding(.vertical, 12)
            } else {
                SettingsDivider()
                Button { Task { await createInvite() } } label: {
                    SettingsRow(
                        icon: SettingsIcon(systemImage: "link.badge.plus", color: Palette.green, disc: false),
                        title: busyInvite ? L10n.tr("Vytvářím pozvánku…") : L10n.tr("Propojit s dalším uživatelem Aurinu"),
                        chevron: !busyInvite
                    )
                }
                .buttonStyle(.plain)
                .disabled(busyInvite || model.demo)
            }

            if hhState.household == nil {
                SettingsDivider()
                Button { showManualJoin = true } label: {
                    SettingsRow(
                        icon: SettingsIcon(systemImage: "keyboard", color: Palette.muted, disc: false),
                        title: L10n.tr("Připojit se pomocí odkazu nebo kódu")
                    )
                }
                .buttonStyle(.plain)
                .disabled(model.demo)
            }

            if let errorMessage {
                SettingsDivider()
                Text(verbatim: errorMessage).font(Typo.small).foregroundStyle(Palette.rust).padding(.horizontal, 18).padding(.vertical, 10)
            }
        }
        .task { await hhState.refresh(api: model.api, demo: model.demo) }
        .sheet(isPresented: $addingMember) {
            HouseholdMemberEditorView(member: nil) { saved in
                localStore.add(saved)
                SnapshotCache.clear()
                Task { await model.refreshFood() }
            }
        }
        .sheet(item: $editingMember) { member in
            HouseholdMemberEditorView(member: member, onSave: { updated in
                localStore.update(updated)
                SnapshotCache.clear()
                Task { await model.refreshFood() }
            }, onDelete: {
                localStore.remove(id: member.id)
                SnapshotCache.clear()
                Task { await model.refreshFood() }
            })
        }
        .sheet(isPresented: $showLinkedSheet) {
            LinkedPartnerSheet()
        }
        .sheet(isPresented: $showManualJoin) {
            HouseholdManualJoinSheet()
        }
    }

    private func createInvite() async {
        busyInvite = true
        errorMessage = nil
        defer { busyInvite = false }
        do {
            _ = try await model.api.createHouseholdInvite()
            await hhState.refresh(api: model.api, demo: model.demo)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func cancelInvite() async {
        busyInvite = true
        errorMessage = nil
        defer { busyInvite = false }
        do {
            try await model.api.cancelHouseholdInvite()
            await hhState.refresh(api: model.api, demo: model.demo)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

/// Add/Edit sheet for a non-Aurin household member (name, adult/child portion, per-member avoids, away toggle).
struct HouseholdMemberEditorView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    let isEditing: Bool
    let memberId: UUID
    let onSave: (LocalHouseholdMember) -> Void
    var onDelete: (() -> Void)? = nil

    @State private var name: String
    @State private var isChild: Bool
    @State private var adultPortion: LocalHouseholdMember.AdultPortion
    @State private var childBand: LocalHouseholdMember.ChildAgeBand
    @State private var avoid: [String]
    @State private var away: Bool
    @State private var query = ""
    @State private var index: RecipeIndex?

    init(member: LocalHouseholdMember?, onSave: @escaping (LocalHouseholdMember) -> Void, onDelete: (() -> Void)? = nil) {
        self.isEditing = member != nil
        self.memberId = member?.id ?? UUID()
        self.onSave = onSave
        self.onDelete = onDelete
        _name = State(initialValue: member?.name ?? "")
        switch member?.kind {
        case .child(let band):
            _isChild = State(initialValue: true)
            _adultPortion = State(initialValue: .medium)
            _childBand = State(initialValue: band)
        case .adult(let portion):
            _isChild = State(initialValue: false)
            _adultPortion = State(initialValue: portion)
            _childBand = State(initialValue: .age7to10)
        case nil:
            _isChild = State(initialValue: false)
            _adultPortion = State(initialValue: .medium)
            _childBand = State(initialValue: .age7to10)
        }
        _avoid = State(initialValue: member?.avoid ?? [])
        _away = State(initialValue: member?.away ?? false)
    }

    private var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            SettingsPage(title: isEditing ? "Člen domácnosti" : "Nový člen", trail: false) {
                SettingsGroup {
                    SettingsField(title: "Jméno", text: $name, keyboard: .default, placeholder: L10n.tr("Např. Terka nebo Tomášek"))
                    SettingsDivider()
                    SettingsToggle(title: "Dnes není doma", subtitle: L10n.tr("Porce ani jeho alergeny se dnes nezapočítají."), isOn: $away)
                }

                SettingsGroup(title: "Typ porce") {
                    Picker("", selection: $isChild) {
                        Text("Dospělý").tag(false)
                        Text("Dítě").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .padding(16)

                    if isChild {
                        ForEach(LocalHouseholdMember.ChildAgeBand.allCases, id: \.self) { band in
                            SettingsDivider()
                            Button { childBand = band } label: {
                                HStack {
                                    Text(verbatim: band.label).font(.body).foregroundStyle(Palette.ink)
                                    Spacer()
                                    if childBand == band {
                                        Image(systemName: "checkmark").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.green)
                                    }
                                }
                                .padding(.horizontal, 16).frame(minHeight: 48).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    } else {
                        ForEach(LocalHouseholdMember.AdultPortion.allCases, id: \.self) { portion in
                            SettingsDivider()
                            Button { adultPortion = portion } label: {
                                HStack {
                                    Text(verbatim: portion.label).font(.body).foregroundStyle(Palette.ink)
                                    Spacer()
                                    if adultPortion == portion {
                                        Image(systemName: "checkmark").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.green)
                                    }
                                }
                                .padding(.horizontal, 16).frame(minHeight: 48).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                SettingsGroup(title: "Nejím", footer: L10n.tr("Údaje o členech bez Aurinu zůstávají jen v tomto iPhonu.")) {
                    ForEach(Array(AvoidSettingsView.allergens.enumerated()), id: \.element) { i, key in
                        if i > 0 { SettingsDivider() }
                        SettingsToggle(title: AvoidSettingsView.capitalized(RecipeDetailView.allergen(key)), isOn: avoidBinding(key))
                    }
                }

                SettingsGroup(title: "Další, co nejí") {
                    ForEach(Array(AvoidSettingsView.groups.enumerated()), id: \.element) { i, key in
                        if i > 0 { SettingsDivider() }
                        SettingsToggle(title: AvoidSettingsView.group(key), isOn: avoidBinding(key))
                    }
                }

                if index != nil {
                    SettingsGroup(title: "Suroviny") {
                        HStack(spacing: 10) {
                            Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
                            TextField(L10n.tr("Hledat surovinu"), text: $query).autocorrectionDisabled()
                        }
                        .padding(.horizontal, 16).frame(minHeight: 50)
                        ForEach(chosenIngredients, id: \.k) { item in
                            SettingsDivider()
                            SettingsToggle(title: item.name, isOn: avoidBinding(item.k))
                        }
                        ForEach(foundIngredients, id: \.k) { item in
                            SettingsDivider()
                            SettingsToggle(title: item.name, isOn: avoidBinding(item.k))
                        }
                    }
                }

                if isEditing, let onDelete {
                    Button(role: .destructive) {
                        onDelete()
                        dismiss()
                    } label: {
                        Text("Odebrat z domácnosti")
                            .font(Typo.bodyStrong)
                            .foregroundStyle(Palette.rust)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .cardSurface(cornerRadius: 22)
                    }
                    .buttonStyle(.plain)
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zavřít") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Uložit") {
                        let fallback = isChild ? L10n.tr("Dítě") : L10n.tr("Partner")
                        let member = LocalHouseholdMember(
                            id: memberId,
                            name: trimmedName.isEmpty ? fallback : String(trimmedName.prefix(40)),
                            kind: isChild ? .child(childBand) : .adult(adultPortion),
                            avoid: avoid,
                            away: away
                        )
                        onSave(member)
                        dismiss()
                    }
                }
            }
            .task {
                guard index == nil, !model.demo else { return }
                index = try? await model.api.recipeIndex()
            }
        }
    }

    private func avoidBinding(_ key: String) -> Binding<Bool> {
        Binding(
            get: { avoid.contains(key) },
            set: { on in
                if on {
                    if !avoid.contains(key) && avoid.count < AvoidSettingsView.maximum { avoid.append(key) }
                } else {
                    avoid.removeAll { $0 == key }
                }
            }
        )
    }

    private var chosenIngredients: [RecipeIndex.Ingredient] {
        guard let index else { return [] }
        return avoid.filter { $0.contains(":") }.compactMap { k in index.ingredients.first { $0.k == k } }
    }

    private var foundIngredients: [RecipeIndex.Ingredient] {
        let words = AddFoodSheet.fold(query).split(separator: " ")
        guard let index, !words.isEmpty else { return [] }
        return index.ingredients
            .filter { item in !avoid.contains(item.k) && words.allSatisfy { AddFoodSheet.fold(item.name).contains($0) } }
            .sorted { ($0.recipes ?? 0) > ($1.recipes ?? 0) }
            .prefix(20).map { $0 }
    }
}

/// Detail & privacy management sheet for linked Aurin accounts.
struct LinkedPartnerSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var hhState = HouseholdState.shared
    @State private var myName = ""
    @State private var shareAvoid = false
    @State private var saving = false
    @State private var confirmDisconnect = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            SettingsPage(title: "Propojená domácnost", trail: false) {
                if let hh = hhState.household {
                    SettingsGroup(title: "Tvoje nastavení") {
                        SettingsField(title: "Jméno v domácnosti", text: $myName, keyboard: .default, placeholder: L10n.tr("Jméno"))
                        SettingsDivider()
                        SettingsToggle(
                            title: L10n.tr("Sdílet seznam Nejím"),
                            subtitle: L10n.tr("Když je vypnuté, Aurin tvé alergeny v receptech potichu zohlední, ale partner je neuvidí."),
                            isOn: $shareAvoid
                        )
                    }

                    SettingsGroup(title: "Partneři v domácnosti") {
                        ForEach(Array(hh.partners.enumerated()), id: \.element.id) { idx, partner in
                            if idx > 0 { SettingsDivider() }
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: partner.name).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                                if partner.shareAvoid, let list = partner.avoid, !list.isEmpty {
                                    let formatted = list.map { key in
                                        AvoidSettingsView.allergens.contains(key) ? RecipeDetailView.allergen(key)
                                            : AvoidSettingsView.groups.contains(key) ? AvoidSettingsView.group(key).lowercased() : key
                                    }.joined(separator: ", ")
                                    Text(L10n.f("Nejí: %@", formatted)).font(Typo.caption).foregroundStyle(Palette.muted)
                                } else {
                                    Text("Seznam Nejím je skrytý — recepty ho přesto respektují.").font(Typo.caption).foregroundStyle(Palette.muted)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 18)
                            .padding(.vertical, 12)
                        }
                    }

                    SettingsGroup(title: "Soukromí") {
                        Text("Aurin v domácnosti nikdy nesdílí tepovou frekvenci, spánek, váhu, kalorie ani tréninky — pouze názvy receptů, frekvenci vaření a poměr velikosti porce.")
                            .font(Typo.small).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(16)
                    }

                    if let errorMessage {
                        Text(verbatim: errorMessage).font(Typo.small).foregroundStyle(Palette.rust).padding(.horizontal, 4)
                    }

                    Button(role: .destructive) { confirmDisconnect = true } label: {
                        Text("Odpojit domácnost")
                            .font(Typo.bodyStrong)
                            .foregroundStyle(Palette.rust)
                            .frame(maxWidth: .infinity).frame(height: 48)
                            .cardSurface(cornerRadius: 22)
                    }
                    .buttonStyle(.plain)
                    .disabled(saving)
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zavřít") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Uložit") { Task { await save() } }.disabled(saving || hhState.household == nil)
                }
            }
            .alert(L10n.tr("Odpojit domácnost?"), isPresented: $confirmDisconnect) {
                Button(L10n.tr("Zrušit"), role: .cancel) {}
                Button(L10n.tr("Odpojit"), role: .destructive) { Task { await disconnect() } }
            } message: {
                Text("Sdílený jídelníček i nákupní stav domácnosti se ihned smažou pro oba účty.")
            }
            .onAppear {
                if let me = hhState.household?.me {
                    myName = me.name
                    shareAvoid = me.shareAvoid
                }
            }
        }
    }

    private func save() async {
        saving = true
        errorMessage = nil
        defer { saving = false }
        do {
            let trimmed = myName.trimmingCharacters(in: .whitespacesAndNewlines)
            let res = try await model.api.updateHouseholdMe(name: trimmed.isEmpty ? nil : trimmed, shareAvoid: shareAvoid)
            hhState.household = res.household
            SnapshotCache.clear()
            await model.refreshFood()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func disconnect() async {
        saving = true
        errorMessage = nil
        defer { saving = false }
        do {
            try await model.api.disconnectHousehold()
            hhState.household = nil
            hhState.pendingInvite = nil
            SnapshotCache.clear()
            await model.refreshFood()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

/// Deep link & Universal Link acceptance screen (/h/<token>, aurin://open/household/<token>).
struct HouseholdInviteAcceptView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let token: String

    @State private var preview: HouseholdInvitePreview?
    @State private var loading = true
    @State private var accepting = false
    @State private var shareAvoid = false
    @State private var name = ""
    @State private var errorMessage: String?

    var body: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.food)
            PageScroll {
                VStack(alignment: .leading, spacing: 18) {
                    NutrientsTopBar(title: "Domácnost", back: { dismiss() })
                    if loading {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    } else if let preview, preview.valid {
                        Text(L10n.f("%@ tě zve ke společnému vaření", preview.inviterName))
                            .font(Typo.heading(28, relativeTo: .title))
                            .foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        VStack(alignment: .leading, spacing: 10) {
                            bullet(systemImage: "fork.knife", text: L10n.tr("Stejný týdenní jídelníček a nákupní seznam"))
                            bullet(systemImage: "chart.pie", text: L10n.tr("Velikost porce a přílohy se spočítají každému podle jeho cílů"))
                            bullet(systemImage: "lock.shield", text: L10n.tr("Soukromí: tep, spánek, váha ani tréninky se nikdy nesdílí"))
                        }
                        .padding(16)
                        .cardSurface(cornerRadius: 22)

                        if preview.isSelf {
                            Text("Vlastní pozvánku nejde přijmout na stejném účtu.")
                                .font(Typo.small).foregroundStyle(Palette.rust)
                        } else if preview.alreadyInHousehold {
                            Text("Už máš propojenou domácnost. Nejdřív ji odpoj v Nastavení → Jídla dne.")
                                .font(Typo.small).foregroundStyle(Palette.rust)
                        } else {
                            SettingsGroup {
                                SettingsField(title: "Tvoje jméno", text: $name, keyboard: .default, placeholder: L10n.tr("Např. Katka"))
                                SettingsDivider()
                                SettingsToggle(title: L10n.tr("Sdílet seznam Nejím"), subtitle: L10n.tr("Volitelné — recepty tvé omezení hlídají i bez sdílení."), isOn: $shareAvoid)
                            }
                            Button { Task { await accept() } } label: {
                                Group {
                                    if accepting { ProgressView().tint(Palette.onButton) } else { Text("Připojit se ke společnému vaření") }
                                }
                                .font(Typo.bodyStrong)
                                .foregroundStyle(Palette.onButton)
                                .frame(maxWidth: .infinity).frame(height: 50)
                                .background(Palette.button, in: Capsule())
                            }
                            .buttonStyle(.plain)
                            .disabled(accepting)
                        }
                    } else {
                        Text(errorMessage ?? L10n.tr("Tahle pozvánka už neplatí.")).font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 12)
                    }
                }
                .padding(24)
                .padding(.bottom, 100)
            }
        }
        .floatingBack(title: "Domácnost", pinTitle: true) { dismiss() }
        .navBarVisibility(.hidden)
        .task { await load() }
    }

    private func bullet(systemImage: String, text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: systemImage).foregroundStyle(Palette.green).frame(width: 22)
            Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            preview = try await model.api.previewHouseholdInvite(token: token)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func accept() async {
        accepting = true
        errorMessage = nil
        defer { accepting = false }
        do {
            let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
            let res = try await model.api.acceptHouseholdInvite(token: token, name: trimmed.isEmpty ? nil : trimmed, shareAvoid: shareAvoid)
            HouseholdState.shared.household = res.household
            HouseholdState.shared.pendingInvite = nil
            SnapshotCache.clear()
            await model.refreshFood()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

/// Manual code/link entry sheet in case a partner copied an invite link as plain text.
private struct HouseholdManualJoinSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var input = ""
    @State private var resolvedToken: String?
    @State private var invalid = false

    var body: some View {
        NavigationStack {
            SettingsPage(title: "Připojit se pozvánkou", trail: false) {
                SettingsGroup(footer: L10n.tr("Vlož celý odkaz https://aurin.health/h/… nebo samotný kód pozvánky.")) {
                    SettingsField(title: "Odkaz nebo kód", text: $input, keyboard: .URL, placeholder: "https://aurin.health/h/…")
                }
                if invalid {
                    Text("Neplatný odkaz nebo kód pozvánky.").font(Typo.small).foregroundStyle(Palette.rust).padding(.horizontal, 4)
                }
                Button {
                    if let tok = extractToken(from: input) {
                        invalid = false
                        resolvedToken = tok
                    } else {
                        invalid = true
                    }
                } label: {
                    Text("Pokračovat").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zavřít") { dismiss() } }
            }
            .navigationDestination(item: $resolvedToken) { tok in
                HouseholdInviteAcceptView(token: tok)
            }
        }
    }

    private func extractToken(from raw: String) -> String? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if AppRoute.isInviteToken(trimmed) { return trimmed }
        if let url = URL(string: trimmed) {
            let last = url.pathComponents.filter { $0 != "/" }.last ?? ""
            if AppRoute.isInviteToken(last) { return last }
        }
        return nil
    }
}
