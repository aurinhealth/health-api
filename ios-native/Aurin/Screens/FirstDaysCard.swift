import SwiftUI

/// The first days after the setup (review 2026-10-28): Today is still mostly
/// empty, so a card under readiness says what to do to fill it. It shows for
/// two weeks after the setup on this phone, until all three are done.
enum FirstDays {
    static let sinceKey = "firstDays.since"
    static let mealKey = "firstDays.meal"
    static let coachKey = "firstDays.coach"
    /// The day Today first showed a Readiness after the setup (ReadinessHero).
    static let firstScoreKey = "firstDays.firstScore"
    /// Closed with its ✕ (UX review 2026-12-10, point 9): gone until the next setup.
    static let hiddenKey = "firstDays.hidden"
    /// How long the card may show: readiness needs 14 nights of its own.
    static let days = 14

    /// The setup finished (SetupFlowView): the card starts.
    static func start() {
        let defaults = UserDefaults.standard
        defaults.set(Date().timeIntervalSince1970, forKey: sinceKey)
        defaults.removeObject(forKey: mealKey)
        defaults.removeObject(forKey: coachKey)
        defaults.removeObject(forKey: firstScoreKey)
        defaults.removeObject(forKey: hiddenKey)
    }

    /// A meal logged (APIClient.logFood) or a question to the coach (APIClient.askCoach).
    static func mark(_ key: String) {
        if UserDefaults.standard.double(forKey: sinceKey) > 0 { UserDefaults.standard.set(true, forKey: key) }
    }

    /// Signed out: the next account starts from its own setup.
    static func forget() {
        for key in [sinceKey, mealKey, coachKey, firstScoreKey, hiddenKey] { UserDefaults.standard.removeObject(forKey: key) }
    }
}

/// "První dny": wear the watch tonight, log a meal, ask the coach. Each row
/// opens its place and ticks itself off; the card goes when all are done. With
/// the watch's history already in, the first row and the 14 nights note go.
struct FirstDaysCard: View {
    let today: TodaySnapshot
    var openCoach: () -> Void = {}
    @Environment(AppModel.self) private var model
    @AppStorage(FirstDays.sinceKey) private var since: Double = 0
    @AppStorage(FirstDays.mealKey) private var meal = false
    @AppStorage(FirstDays.coachKey) private var coach = false
    @AppStorage(FirstDays.hiddenKey) private var hidden = false
    /// "Dokonči nastavení" comes first (FinishSetupCard): one setup card at a time.
    @AppStorage(FinishSetup.sinceKey) private var finishing: Double = 0

    /// Readiness has a number, or it has started learning the normal (a measured night).
    private var night: Bool { today.readiness.score != nil || (today.readiness.learningDays ?? 0) > 0 }
    /// The watch's history came in (nights before today): no need to ask for
    /// tonight, nor to explain the 14 nights. Without a watch or ring (audit
    /// 14.3) the same: that row could never be done.
    private var history: Bool { (today.readiness.pastNights ?? 0) > 0 || model.noWearable }
    private var steps: [Bool] { (history ? [] : [night]) + [meal, coach] }
    private var doneCount: Int { steps.filter { $0 }.count }
    /// Nights until readiness has its own normal (14, less the ones measured).
    private var nightsLeft: Int { max(1, FirstDays.days - (today.readiness.learningDays ?? 0)) }

    /// Within two weeks of the setup and not everything done yet.
    private var showing: Bool {
        guard since > 0, !hidden, !FinishSetup.showing(finishing) else { return false }
        let age = Date().timeIntervalSince1970 - since
        return age < Double(FirstDays.days) * 86_400 && doneCount < steps.count
    }

    var body: some View {
        if showing {
            Card {
                // As "Dokonči nastavení": ink title, the count and an ✕.
                HStack(spacing: 8) {
                    HStack {
                        Text("První dny").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Spacer()
                        Text(L10n.f(history ? "%@ ze 2" : "%@ ze 3", String(doneCount))).font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)
                    Button { withMotion { hidden = true } } label: {
                        Image(systemName: "xmark").scaledFont(12, weight: .semibold).foregroundStyle(Palette.muted)
                            .tapTarget(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.tr("Skrýt kartu"))
                }
                VStack(spacing: 0) {
                    if !history {
                        RouteLink(route: .readiness) {
                            // One true line: readiness needs 14 nights of its own (no promise of tomorrow).
                            row("Nos každou noc hodinky nebo prsten", LocalizedStringKey(L10n.plural("Připravenost za %lld nocí", nightsLeft)), done: night)
                        }
                        Divider().overlay(Palette.hairline)
                    }
                    Button { model.tab = .food } label: {
                        row("Zapiš jídlo", "Vyfoť talíř nebo naskenuj kód.", done: meal)
                    }
                    .buttonStyle(PressableCardStyle())
                    Divider().overlay(Palette.hairline)
                    Button(action: openCoach) {
                        row("Zeptej se kouče", model.noWearable ? "Zná tvůj trénink a jídlo." : "Zná tvůj spánek, trénink i jídlo.", done: coach)
                    }
                    .buttonStyle(PressableCardStyle())
                }
            }
        }
    }

    private func row(_ title: LocalizedStringKey, _ note: LocalizedStringKey, done: Bool) -> some View {
        HStack(spacing: 12) {
            Image(systemName: done ? "checkmark.circle.fill" : "circle")
                .scaledFont(24, weight: .regular)
                .foregroundStyle(done ? Palette.green : Palette.faint)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(Typo.bodyStrong).foregroundStyle(done ? Palette.muted : Palette.ink)
                    .strikethrough(done, color: Palette.muted)
                Text(note).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
        }
        .padding(.vertical, 10)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityValue(done ? L10n.tr("hotovo") : "")
    }
}
