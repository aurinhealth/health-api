import SwiftUI

/// What the import brought (GET /app/api/setup/found, src/setup-found.js).
struct SetupFoundData: Decodable {
    struct HeartRange: Decodable { let low: Int; let high: Int }
    struct Readiness: Decodable { let ready: Bool; let nights: Int; let readyOn: String? }
    let days: Int
    let nights: Int
    let workouts: Int
    let sleepMinutes: Int?
    /// Monday = 0.
    let trainingDays: [Int]
    let restingHR: HeartRange?
    let readiness: Readiness
    let wearable: Bool
}

extension APIClient {
    func setupFound() async throws -> SetupFoundData {
        try await get("/app/api/setup/found")
    }
}

/// "Připoj svoje data" once the import ended (A1 part a, approved 2026-11-26):
/// what came in, in plain words, before any question. Three cases: a history
/// with readiness ready, a watch or ring with little history, no watch or ring.
struct SetupFoundView: View {
    let found: SetupFoundData
    /// "Apple Health" or the connected service the history came from.
    let source: String
    let sourceID: String
    /// Back to the sources (Upravit zdroje, Připojit další zdroj, Připojit zařízení).
    let editSources: () -> Void

    var body: some View {
        if found.wearable && found.readiness.ready { history } else { startToday }
    }

    // MARK: History

    @ViewBuilder
    private var history: some View {
        VStack(alignment: .leading, spacing: 6) {
            SectionLabel(text: "Co Aurin našel")
            heading(L10n.f("%@ a %@", L10n.plural("%lld nocí", found.nights), L10n.plural("%lld tréninků", found.workouts)))
            Text(L10n.f("Za posledních %lld dní.", found.days)).font(Typo.small).foregroundStyle(Palette.secondary)
        }
        HStack(spacing: 12) {
            IntegrationIcon(id: sourceID, size: 30)
            Text(verbatim: source).font(.headline).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            Label("připojeno", systemImage: "checkmark").font(Typo.small).foregroundStyle(Palette.green)
        }
        SettingsGroup(footer: L10n.tr("Odhady z tvé historie. S každou nocí jsou přesnější.")) {
            let rows = facts
            ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
                if i > 0 { SettingsDivider() }
                fact(row.0, row.1)
            }
        }
        link("Upravit zdroje")
        note(L10n.tr("Skóre připravenosti bude hotové, až dokončíš nastavení."))
    }

    private var facts: [(String, String)] {
        var rows: [(String, String)] = []
        if let sleep = found.sleepMinutes { rows.append((L10n.tr("Spánek"), L10n.f("Obvykle spíš %@", Fmt.duration(sleep)))) }
        if !found.trainingDays.isEmpty {
            let days = found.trainingDays.map(Self.weekday)
            let list = days.count == 2 ? L10n.f("%@ a %@", days[0], days[1]) : days[0]
            rows.append((L10n.tr("Trénink"), L10n.f("Nejčastěji trénuješ: %@", list)))
        }
        if let hr = found.restingHR { rows.append((L10n.tr("Srdce"), L10n.f("Klidový tep obvykle %lld až %lld tepů/min", hr.low, hr.high))) }
        return rows
    }

    // MARK: Little history, or no watch

    @ViewBuilder
    private var startToday: some View {
        VStack(alignment: .leading, spacing: 6) {
            heading(L10n.tr("Začínáme dnes"))
            Text(verbatim: found.wearable
                 ? L10n.f("%@ má zatím %@ z hodinek nebo prstenu, na tvoje obvyklé hodnoty je to málo.", source, L10n.plural("%lld nocí", found.readiness.nights))
                 : found.nights == 0
                    ? L10n.f("%@ nemá žádný spánek ani tep z hodinek nebo prstenu.", source)
                    // Sleep alone (an iPhone's sleep schedule): no HRV or resting heart rate (src/setup-found.js wearable).
                    : L10n.f("%@ nemá žádnou HRV ani klidový tep z hodinek nebo prstenu.", source))
                .font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
        }
        SettingsGroup {
            if found.wearable {
                fact(L10n.tr("Dnes večer"), L10n.tr("Vezmi si hodinky nebo prsten do postele"))
                SettingsDivider()
                fact(L10n.tr("Zítra ráno"), L10n.tr("Tady bude tvoje další noc spánku"))
            } else {
                fact(L10n.tr("Každé ráno"), L10n.tr("Řekni kouči, jak se cítíš: Svěží, Normál nebo Unavený"))
                SettingsDivider()
                fact(L10n.tr("Tvůj plán"), L10n.tr("Postavený z tvých tréninků a zátěže"))
            }
        }
        if found.wearable {
            note(readyOn.map { L10n.f("Skóre připravenosti přijde kolem %@. Dnes ukáže, jak daleko jsi.", $0) }
                 ?? L10n.tr("Skóre připravenosti přijde, až bude dost nocí. Dnes ukáže, jak daleko jsi."))
            link("Připojit další zdroj")
        } else {
            note(L10n.tr("Skóre připravenosti potřebuje hodinky nebo prsten. Přidat je můžeš kdykoli."))
            link("Připojit zařízení")
        }
    }

    /// "6. 12." / "Dec 6".
    private var readyOn: String? {
        guard let text = found.readiness.readyOn else { return nil }
        let parser = DateFormatter()
        parser.calendar = Calendar(identifier: .gregorian)
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: text) else { return nil }
        return date.formatted(.dateTime.month(.abbreviated).day().locale(Fmt.locale))
    }

    // MARK: Parts

    private func heading(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
    }

    private func fact(_ label: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: label).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(verbatim: text).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16).padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    private func note(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.secondary)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .cardSurface(cornerRadius: 18)
    }

    private func link(_ title: String) -> some View {
        Button(action: editSources) {
            HStack {
                Text(L10n.tr(title)).font(.body).foregroundStyle(Palette.green)
                Spacer()
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint).accessibilityHidden(true)
            }
            .padding(.horizontal, 16).frame(minHeight: 50)
            .cardSurface(cornerRadius: 18)
        }
        .buttonStyle(.plain)
    }

    /// Monday = 0, as the server counts, in the app's language ("úterý", "Tuesday").
    static func weekday(_ index: Int) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Fmt.locale
        let symbols = calendar.standaloneWeekdaySymbols
        return symbols[(index + 1) % 7]
    }
}
