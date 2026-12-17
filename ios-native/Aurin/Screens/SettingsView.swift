import SwiftUI

/// Settings (concept 10, "a list like Bevel"): who you are and your goals at
/// the top, the parts of the app as tiles, then General, Data and Help with
/// names only; each row opens its own page. Units, zones, the app icon and
/// the other small things sit one level down in Customization.
struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var store: SettingsStore?
    @State private var showSources = false

    var body: some View {
        NavigationStack {
            Group {
                if let store {
                    SettingsMenu(store: store, signOut: signOut)
                        .navigationDestination(isPresented: $showSources) { SourcesSettingsView(store: store) }
                } else {
                    ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background { Palette.settingsBackground.ignoresSafeArea() }
            .toolbar {
                // X top right, as every sheet (617 #15).
                ToolbarItem(placement: .topBarTrailing) {
                    Button { dismiss() } label: { Image(systemName: "xmark").scaledFont(14, weight: .semibold) }
                        .accessibilityLabel("Zavřít")
                }
            }
        }
        .tint(Palette.ink)
        .environment(\.settingsTitles, true)
        .task {
            if store == nil {
                let s = SettingsStore(api: model.api, demo: model.demo)
                s.showKept()
                store = s
                if model.settingsOpenSources { model.settingsOpenSources = false; showSources = true }
                await s.load()
            }
        }
    }

    private func signOut() {
        Task {
            await model.logout()
            dismiss()
        }
    }
}

struct SettingsMenu: View {
    @Environment(AppModel.self) private var model
    let store: SettingsStore
    var signOut: () -> Void = {}
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var close
    /// Pro or not, for the two places its card can sit: the last known status at
    /// once (no jump under a finger), then checked once; nil until known.
    @State private var pro: ProSettingsStatus? = ProSettingsStatus.last
    @State private var checked = false

    var body: some View {
        SettingsPage(title: "Nastavení") {
            if model.demo {
                Text("Prohlížíš ukázková data. Změny se neukládají.")
                    .font(Typo.small).foregroundStyle(Palette.muted)
            }
            if let error = store.errorMessage {
                Text(error).font(Typo.small).foregroundStyle(Palette.rust)
            }

            // Without Pro the offer leads, above the profile; with it, the Pro card follows the profile (audit 27).
            // Bought from the offer, ProStore knows at once (Settings stays open under it).
            if let pro, !pro.unlocked, !ProStore.shared.entitled { ProUpgradeCard() }
            SettingsProfileCard(store: store, signOut: signOut)
                .task {
                    guard !checked else { return }
                    if model.demo {
                        checked = true
                        if pro != ProSettingsStatus() { pro = ProSettingsStatus() }
                        return
                    }
                    // A failed or cancelled check keeps what is known and tries again next time
                    // (offline, a Pro account would otherwise meet the offer).
                    guard let status = try? await model.api.subscription() else {
                        if pro == nil { pro = ProSettingsStatus.from(nil) }
                        return
                    }
                    checked = true
                    let fresh = ProSettingsStatus.from(status)
                    if fresh != pro { pro = fresh }
                }
            if pro?.unlocked == true || ProStore.shared.entitled { ProSettingsRow(given: pro.map { ProSettingsStatus(hasPro: $0.hasPro || ProStore.shared.entitled, extra: $0.extra, unlocked: true) }) }
            SettingsGoalsCard(store: store)

            VStack(alignment: .leading, spacing: 10) {
                SettingsTitle(text: "Části aplikace")
                SettingsSectionTiles(store: store)
            }

            SettingsGroup(title: "Obecné") {
                NavigationLink { NotificationsSettingsView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "bell.fill", color: Palette.rust, disc: true), title: "Oznámení")
                }
                if WatchBridge.inBuild, WatchBridge.shared.watchState.paired {
                    SettingsDivider()
                    NavigationLink { WatchSettingsView() } label: {
                        SettingsRow(icon: SettingsIcon(systemImage: "applewatch", color: Palette.brown, disc: true), title: "Apple Watch")
                    }
                }
                SettingsDivider()
                NavigationLink { AppearanceSettingsView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "circle.lefthalf.filled", color: Palette.indigo, disc: true), title: "Vzhled")
                }
                SettingsDivider()
                NavigationLink { LanguageSettingsView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "globe", color: Palette.blue, disc: true), title: "Jazyk")
                }
                SettingsDivider()
                NavigationLink { CustomizationSettingsView(store: store) } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "slider.horizontal.3", color: Palette.green, disc: true), title: "Přizpůsobení")
                }
            }
            .buttonStyle(.plain)

            SettingsGroup(title: "Data") {
                NavigationLink { SourcesSettingsView(store: store) } label: {
                    // Something to look at in a source: the dot on the icon's disc (602 point 62).
                    SettingsRow(icon: SettingsIcon(systemImage: "link", color: Palette.green, disc: true, alert: SourcesSettingsView.needsLook(store)), title: "Zdroje dat")
                        .accessibilityValue(SourcesSettingsView.needsLook(store) ? L10n.tr("Potřebuje tvou pozornost") : "")
                }
                SettingsDivider()
                NavigationLink { CalendarSettingsView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "calendar", color: Palette.amber, disc: true), title: "Kalendář")
                }
                SettingsDivider()
                NavigationLink { PrivacySettingsView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "lock.fill", color: Palette.brown, disc: true), title: "Soukromí a data")
                }
            }
            .buttonStyle(.plain)

            SettingsGroup(title: "Pomoc") {
                NavigationLink { ReportProblemView(store: store) } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "ladybug.fill", color: Palette.rust, disc: true), title: "Nahlásit problém")
                }
                SettingsDivider()
                NavigationLink { SuggestFeatureView() } label: {
                    SettingsRow(icon: SettingsIcon(systemImage: "lightbulb.fill", color: Palette.amber, disc: true), title: "Navrhnout funkci")
                }
                SettingsDivider()
                Button(action: contact) {
                    SettingsRow(icon: SettingsIcon(systemImage: "envelope.fill", color: Palette.blue, disc: true), title: "Kontaktovat nás", chevron: false)
                        .overlay(alignment: .trailing) {
                            Image(systemName: "arrow.up.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                                .padding(.trailing, 18).accessibilityHidden(true)
                        }
                }
            }
            .buttonStyle(.plain)

            // Only the owner: users' corrections of catalogue foods to approve, and what AI costs today.
            if store.owner && !model.demo {
                SettingsGroup(title: "Správa") {
                    NavigationLink { FoodSuggestionsView(store: store) } label: {
                        SettingsRow(icon: SettingsIcon(systemImage: "tray", color: Palette.amber, disc: true), title: "Návrhy oprav potravin",
                                    badge: store.pendingFoodSuggestions)
                    }
                    SettingsDivider()
                    NavigationLink { AISpendingView(store: store) } label: {
                        SettingsRow(icon: SettingsIcon(systemImage: "chart.bar.xaxis", color: Palette.green, disc: true), title: "Útraty AI",
                                    value: store.aiSpentToday.map { L10n.f("%@ dnes", AISpendingView.usd($0)) })
                    }
                }
                .buttonStyle(.plain)
            }

            // Only the internal testers: the live server or the test server (ServerChoice.swift).
            if store.internalTester && !model.demo {
                SettingsGroup(title: "Testování") {
                    NavigationLink {
                        OptionListPage(title: "Server", selection: serverSelection,
                                       options: ServerChoice.allCases.map { ($0.rawValue, $0.title) })
                    } label: {
                        SettingsRow(icon: SettingsIcon(systemImage: "server.rack", color: Palette.muted, disc: true), title: "Server", value: ServerChoice.current.title)
                    }
                    SettingsDivider()
                    // The new user's setup again on this account, to check it without a new
                    // account (Petr 2026-12-10). It saves the same answers; the Pro offer at
                    // its end shows when this account has no Pro and the Apple ID can still
                    // have the free week (on the test server the owner has no free Pro).
                    Button {
                        UserDefaults.standard.removeObject(forKey: SetupProOffer.shownKey)
                        close()
                        Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(450))
                            model.needsSetup = true
                        }
                    } label: {
                        SettingsRow(icon: SettingsIcon(systemImage: "arrow.counterclockwise", color: Palette.muted, disc: true), title: "Projít úvod znovu")
                    }
                    // The owner only: the website's waitlist, approved into TestFlight.
                    if store.owner {
                        SettingsDivider()
                        NavigationLink { WaitlistView(store: store) } label: {
                            SettingsRow(icon: SettingsIcon(systemImage: "person.2", color: Palette.green, disc: true), title: "Zájemci", badge: store.pendingWaitlist)
                        }
                    }
                }
                .buttonStyle(.plain)
            }

            Text(verbatim: "Aurin \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") (\(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""))")
                .font(Typo.caption).foregroundStyle(Palette.faint)
                .frame(maxWidth: .infinity)
            // App Store 1.4.1 and the intended purpose (docs/intended-purpose.md, Today audit 12).
            Text(L10n.tr("Aurin není zdravotnický prostředek. Před zdravotním rozhodnutím se poraď s lékařem."))
                .font(Typo.caption).foregroundStyle(Palette.faint)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity)
            // The credit RepDB's free tier asks for: some exercise drawings are theirs.
            Link(destination: URL(string: "https://repdb.co")!) {
                Text(verbatim: "Exercise data by RepDB (repdb.co)")
                    .font(Typo.caption).foregroundStyle(Palette.faint).underline()
            }
            .frame(maxWidth: .infinity)
        }
    }

    /// Picking the other server switches the whole app to it (AppModel.switchServer).
    private var serverSelection: Binding<String> {
        Binding(get: { ServerChoice.current.rawValue }, set: { raw in
            guard let choice = ServerChoice(rawValue: raw) else { return }
            Task {
                await model.switchServer(to: choice)
                // Settings showed the other server's account.
                close()
            }
        })
    }

    /// Kontaktovat nás: a new e-mail to support in the phone's mail app, with
    /// the app and iOS version at the end; the support page without one.
    private func contact() {
        let info = Bundle.main.infoDictionary
        let version = "Aurin \(info?["CFBundleShortVersionString"] as? String ?? "") (\(info?["CFBundleVersion"] as? String ?? "")), iOS \(UIDevice.current.systemVersion)"
        var mail = URLComponents(string: "mailto:support@aurin.health")!
        mail.queryItems = [URLQueryItem(name: "subject", value: "Aurin"), URLQueryItem(name: "body", value: "\n\n\n" + version)]
        openURL(mail.url!) { opened in
            if !opened { openURL(URL(string: "https://aurin.health/support")!) }
        }
    }
}
