import SwiftUI
import UserNotifications

/// A service not connected yet: its icon, name, what it gives Aurin and Connect.
struct IntegrationOfferCard: View {
    let id: String
    let name: String
    let detail: String
    var working = false
    let connect: () -> Void

    var body: some View {
        Button(action: connect) {
            HStack(spacing: 14) {
                IntegrationIcon(id: id, size: 50)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: name).font(.body.weight(.semibold)).foregroundStyle(Palette.ink)
                    if !detail.isEmpty {
                        Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 8)
                Text(working ? L10n.tr("připojuji…") : L10n.tr("Připojit"))
                    .font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 14).frame(height: 30)
                    .background(Palette.ink.opacity(0.07), in: Capsule())
            }
            .padding(14)
            .cardSurface(cornerRadius: 18)
            .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(working)
        .accessibilityElement(children: .combine)
    }
}

/// One connected service on the Connected card: its logo, name and how fresh
/// its data is, or what is wrong in amber (DATA-4). Data sources puts Opravit
/// and the chevron after it.
struct IntegrationCard: View {
    let provider: ConnectionsResponse.Provider
    /// When its newest data reached Aurin (Today audit 20: every source, not
    /// only Apple Health).
    var dataAt: Date? = nil
    var now = Date()

    /// Older than 12 hours: the source needs a look.
    static func stale(_ date: Date, now: Date) -> Bool { now.timeIntervalSince(date) > 12 * 3600 }

    /// What is wrong, in a few words: the access, or no new data for 12 hours.
    static func issue(_ provider: ConnectionsResponse.Provider, dataAt: Date?, now: Date) -> String? {
        if let problem = provider.problemText { return problem }
        guard let dataAt, stale(dataAt, now: now) else { return nil }
        let since = Calendar.current.isDate(dataAt, inSameDayAs: now) ? ClockText.format(dataAt)
            : DateFormatters.make(L10n.isEnglish ? "MMM d" : "d. M.", locale: Fmt.locale, template: L10n.isEnglish).string(from: dataAt)
        return L10n.f("žádná nová data od %@", since)
    }

    var body: some View {
        HStack(spacing: 14) {
            IntegrationIcon(id: provider.id, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: provider.name ?? provider.id).font(.body).foregroundStyle(Palette.ink)
                // A problem shows when the data last came, in amber; what happened is on the card above (b27 point 5).
                let issue = Self.issue(provider, dataAt: dataAt, now: now)
                // Stale only (no card above): say so here, not just an amber age.
                if let issue, provider.problemText == nil {
                    Text(verbatim: issue).font(Typo.caption).foregroundStyle(Palette.amber)
                        .fixedSize(horizontal: false, vertical: true)
                } else if let dataAt {
                    Text(verbatim: DataAgePill.age(last: dataAt, now: now))
                        .font(Typo.caption).foregroundStyle(issue == nil ? Palette.muted : Palette.amber)
                        .fixedSize(horizontal: false, vertical: true)
                } else if let issue {
                    Text(verbatim: issue).font(Typo.caption).foregroundStyle(Palette.amber)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
        }
        .contentShape(Rectangle())
    }
}

/// The services' own logos, unchanged: Apple and Google allow their marks only
/// as published (no added tile, border or recolouring). Ultrahuman's mark is
/// white, so it sits on black as in Ultrahuman's own app icon, and so does
/// Wahoo's white wordmark; WHOOP's puck has a black and a white version for
/// light and dark mode.
struct IntegrationIcon: View {
    let id: String
    var size: CGFloat = 40

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: size * 0.26, style: .continuous)
        ZStack {
            switch id {
            case "apple": logo("AppleHealthLogo")
            case "google": logo("GoogleHealthLogo").padding(size * 0.04)
            case "intervals": logo("IntervalsLogo")
            case "whoop": logo("WhoopLogo")
            case "aurin": logo("AurinLogo")
            case "wahoo":
                shape.fill(Color(light: 0x000000, dark: 0x000000))
                logo("WahooLogo").frame(width: size * 0.78)
            case "ultrahuman":
                shape.fill(Color(light: 0x000000, dark: 0x000000))
                logo("UltrahumanMark").frame(width: size * 0.56)
            default:
                shape.fill(Palette.indigo)
                Image(systemName: "watch.analog").font(.system(size: size * 0.45, weight: .semibold)).foregroundStyle(Palette.onAccent)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private func logo(_ name: String) -> some View {
        Image(name).resizable().interpolation(.high).scaledToFit()
    }
}

/// One service's page: what Aurin reads, what it sends, its permissions and
/// sync, and disconnecting, all in one place.
struct IntegrationDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let provider: ConnectionsResponse.Provider
    let store: SettingsStore
    let actions: SourceActions
    @State private var flow = ConnectFlowState()
    /// What "Synchronizovat znovu" brought, until the page is left (SyncStatus.pageLine).
    @State private var syncLine: (text: String, problem: Bool, at: Date)? = nil
    @State private var sync: SyncSettingsStore?
    @State private var savingRead = false

    /// The live state after a reconnect or a sync.
    private var current: ConnectionsResponse.Provider { store.connections.first { $0.id == provider.id } ?? provider }

    /// What Aurin reads from Google Health (src/google-scopes.js HEALTH_PERMISSIONS);
    /// writing food is under Aurin posílá.
    static let googlePermissions: [(id: String, title: String)] = [
        ("activity", "Aktivita a tréninky"), ("metrics", "Zdravotní měření"), ("sleep", "Spánek"), ("nutritionRead", "Jídlo")
    ]

    var body: some View {
        SettingsPage(title: current.name ?? current.id) {
            HStack(spacing: 14) {
                IntegrationIcon(id: current.id, size: 56)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: current.name ?? current.id).font(.title3.weight(.semibold)).foregroundStyle(Palette.ink)
                    Text(verbatim: state).font(Typo.small).foregroundStyle(current.needsAttention || appleNotHere ? Palette.rust : Palette.green)
                }
            }

            reads

            if let sync { SyncSendGroup(id: current.id, sync: sync, store: store) }
            if let sync, ["intervals", "google", "apple"].contains(current.id) { SyncForwardGroup(to: current.id, sync: sync) }

            if current.id != "apple" {
                SettingsGroup {
                    // Only the time: the state line above says what is wrong in plain words;
                    // the service's own text stays for the problem report.
                    if current.needsReconnect == true, let at = current.lastErrorAt.flatMap(SourceActions.when) {
                        SettingsRow(title: "Poslední chyba", subtitle: at, chevron: false)
                        SettingsDivider()
                    }
                    if current.id == "google" {
                        let missing = !(current.missingPermissions ?? []).isEmpty
                        Button { flow.start("google") } label: {
                            SettingsRow(title: missing ? "Povolit chybějící" : "Upravit oprávnění Googlu", chevron: false, titleColor: Palette.blue)
                        }
                        .buttonStyle(.plain)
                        .disabled(actions.working != nil || store.demo)
                        SettingsDivider()
                    } else if current.problemText != nil
                                || IntegrationCard.issue(current, dataAt: SourcesSettingsView.dataAt(current), now: Date()) != nil {
                        // Intervals.icu, Wahoo, WHOOP, Ultrahuman: the same connect screen, the history stays.
                        // A working source shows only Sync again (b27 point 6).
                        Button { flow.start(current.id) } label: {
                            SettingsRow(title: "Připojit znovu", chevron: false, titleColor: Palette.blue)
                        }
                        .buttonStyle(.plain)
                        .disabled(actions.working != nil || store.demo)
                        SettingsDivider()
                    }
                    Button {
                        Task { await syncAgain() }
                    } label: {
                        HStack {
                            Text(store.syncing ? "Synchronizuji…" : "Synchronizovat znovu").font(.body).foregroundStyle(Palette.ink)
                            Spacer()
                            if store.syncing { ProgressView() } else { Image(systemName: "arrow.triangle.2.circlepath").foregroundStyle(Palette.faint) }
                        }
                        .padding(.horizontal, 16).frame(minHeight: 50).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(store.syncing || store.demo)
                }
                if let line = syncLine {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Circle().fill(line.problem ? Palette.rust : Palette.green).frame(width: 7, height: 7)
                        Text(verbatim: line.text).font(Typo.small).foregroundStyle(line.problem ? Palette.rust : Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.horizontal, 6)
                    .accessibilityElement(children: .combine)
                }
            }

            SettingsGroup {
                Button { flow.disconnecting = current } label: {
                    SettingsRow(title: current.id == "ultrahuman" ? "Odpojit a smazat data z prstenu" : current.id == "whoop" ? "Odpojit a smazat data z WHOOPu" : current.id == "wahoo" ? "Odpojit a smazat jízdy z Wahoo" : "Odpojit", chevron: false, titleColor: Palette.rust)
                }
                .buttonStyle(.plain)
                .disabled(store.demo)
            }

            if let message = actions.message {
                Text(message).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
        // Aurin posílá shows what Google allows to write: reload it after a new consent.
        .connectFlow($flow, actions: actions, store: store, connected: { await sync?.load() }, disconnected: { dismiss() })
        .task {
            // The services Aurin also sends to (src/sync-destinations.js DESTINATIONS).
            guard sync == nil, SyncApp.order.contains(current.id) else { return }
            let s = SyncSettingsStore(api: model.api, demo: model.demo)
            sync = s
            await s.load()
        }
    }

    /// "propojeno, před 2 min", or what is wrong. After "Synchronizovat znovu"
    /// that went fine, its time (the server notes a success at most every 10 min).
    private var state: String {
        guard current.connected == true else { return L10n.tr("nepřipojeno") }
        if appleNotHere { return L10n.tr("nečte se v tomhle iPhonu") }
        if let problem = current.problemText { return problem }
        if let line = syncLine, !line.problem { return L10n.tr("propojeno") + ", " + SourceActions.when(line.at) }
        if let at = current.lastSuccessAt.flatMap(SourceActions.when) { return L10n.tr("propojeno") + ", " + at }
        return L10n.tr("propojeno")
    }

    /// Apple Health connected for the account, but this iPhone does not read it for
    /// this account (another account connected it here, or it was switched off): the
    /// header says so instead of a green "connected" over switches that are off (617 #32).
    private var appleNotHere: Bool { current.id == "apple" && current.connected == true && !AppleHealth.shared.enabled && !store.demo }

    /// "Synchronizovat znovu": the sync, then one line on what it brought from this service.
    private func syncAgain() async {
        syncLine = nil
        await store.syncNow()
        let failed = store.errorMessage
        await store.load()
        let status = store.sync ?? SyncStatus(status: nil, updatedAt: nil, results: nil, googleStatus: nil)
        let line = status.pageLine(source: current.id, name: current.name ?? current.id, failed: failed)
        withMotion { syncLine = (line.text, line.problem, Date()) }
    }

    /// When the type last came: the service's last good fetch while it sent the
    /// type this week, otherwise that nothing came (as on the type's page).
    private func typeSubtitle(_ type: HealthCategory) -> String? {
        guard store.reads(current.id, type.rawValue) == true else { return nil }
        if store.sending != nil, !store.sent(current.id, type.rawValue) { return L10n.tr("Žádná data za 7 dní") }
        return current.lastSuccessAt.flatMap(SourceActions.date).map { L10n.f("Poslední synchronizace %@", DataAgePill.age(last: $0, now: Date())) }
    }

    /// What off does, and whether today's night came from this service.
    private var readsFooter: String {
        var text = L10n.tr("Vypnuté Aurin přestane číst. Co už má, zůstane.")
        if let today = model.today, today.date == AppModel.localDate(Date()), today.sleep?.minutes != nil,
           let source = today.tonight?.source, (["apple-health": "apple", "google-wearables": "google"][source] ?? source) == current.id {
            text += " " + L10n.f("Dnešní noc (spánek, HRV) je z %@.", current.name ?? current.id)
        }
        return text
    }

    /// "Aurin čte": Google's permissions, Apple Health's switches, or what the service gives.
    @ViewBuilder
    private var reads: some View {
        if current.id == "google" {
            let missing = Set((current.missingPermissions ?? []).compactMap(\.string))
            SettingsGroup(title: "Aurin čte", footer: L10n.tr("Co Aurin čte, povoluješ na stránce Googlu.")) {
                ForEach(Array(Self.googlePermissions.enumerated()), id: \.offset) { index, permission in
                    if index > 0 { SettingsDivider() }
                    HStack {
                        Text(permission.title).font(.body).foregroundStyle(Palette.ink)
                        Spacer()
                        Image(systemName: missing.contains(permission.id) ? "xmark.circle" : "checkmark")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(missing.contains(permission.id) ? Palette.rust : Palette.green)
                            .accessibilityLabel(missing.contains(permission.id) ? L10n.tr("nepovoleno") : L10n.tr("povoleno"))
                    }
                    .padding(.horizontal, 16).frame(minHeight: 50)
                }
                if let sync, sync.destination("google")?.supports.pullActivities == true {
                    SettingsDivider()
                    SyncPullToggle(id: "google", sync: sync)
                }
            }
        } else if current.id == "apple" {
            AppleHealthSettings(store: store)
        } else {
            let metrics = current.metrics ?? []
            let pull = sync?.destination(current.id)?.supports.pullActivities == true
            // The types the server reads from this service, each with its switch (b27 point 6);
            // the same switches as on each type's page under Health data.
            let types = HealthDataSources.types.filter { $0 != .workouts && store.reads(current.id, $0.rawValue) != nil }
            if !types.isEmpty {
                SettingsGroup(title: "Aurin čte", footer: readsFooter) {
                    if let sync, pull {
                        SyncPullToggle(id: current.id, sync: sync)
                        SettingsDivider()
                    }
                    ForEach(Array(types.enumerated()), id: \.element) { index, type in
                        if index > 0 { SettingsDivider() }
                        SettingsToggle(title: type.title, subtitle: typeSubtitle(type), isOn: Binding(
                            get: { store.reads(current.id, type.rawValue) ?? false },
                            set: { on in Task { savingRead = true; await store.saveRead(current.id, type.rawValue, on: on); savingRead = false } }))
                        .disabled(savingRead)
                    }
                }
            } else if !metrics.isEmpty || pull {
                SettingsGroup(title: "Aurin čte") {
                    if let sync, pull {
                        SyncPullToggle(id: current.id, sync: sync)
                        if !metrics.isEmpty { SettingsDivider() }
                    }
                    ForEach(Array(metrics.enumerated()), id: \.offset) { index, metric in
                        if index > 0 { SettingsDivider() }
                        SettingsRow(title: metric, chevron: false)
                    }
                }
            }
        }
    }
}

