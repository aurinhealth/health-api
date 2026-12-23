import StoreKit
import SwiftUI

// The offer of Aurin Pro in the app's own look (the Pro concept, Petr
// 13-15 Nov 2026; night violet went with it): "Train with a coach that knows
// you" over one phone with the app's demo, the coach first, and Continue that
// skips it any time; then the same headline over what Pro brings, scrolling by
// itself, two plans, the button and what Apple asks for under it. Prices come
// from the App Store (ProStore), in the buyer's currency.

/// Night violet: what still has it (the locked plan card in TrainingPlans).
enum Night {
    static let lavender = Color(red: 0.882, green: 0.867, blue: 0.976)
    static let violet = Color(red: 0.333, green: 0.302, blue: 0.588)
    static let mint = Color(red: 0.561, green: 0.902, blue: 0.769)
    /// The sparkle of what Pro adds.
    static let lilac = Color(red: 0.647, green: 0.631, blue: 1.0)
}

/// One plan of the offer, with the App Store's prices.
struct ProOffer: Identifiable, Equatable {
    enum Kind: String { case yearMonthly, yearOnce, monthly }
    let kind: Kind
    let title: String
    let price: String
    let unit: String
    let note: String
    let trial: Bool
    /// The 12 payments together (yearly paid monthly).
    var total: String? = nil
    /// What this plan saves against paying monthly, in whole percent; nil for monthly.
    var save: Int? = nil
    /// The yearly price a month ("124 Kč"), for the yearly plan's card.
    var perMonth: String? = nil
    var id: String { kind.rawValue }
    var product: String { kind == .monthly ? ProStore.monthlyID : ProStore.yearlyID }

    /// The price before the App Store answers (no signal, still loading): no
    /// fixed Czech price for a buyer in another country, and nothing to buy yet.
    static let unpriced = "–"
    var priced: Bool { price != Self.unpriced }

    /// Yearly paid monthly (where the App Store offers it), yearly paid once, monthly.
    /// The snapshot tests, without the App Store, show the fixed Czech prices.
    @MainActor
    static func all(_ store: ProStore) -> [ProOffer] {
        let fixed = ProStore.hostsUnitTests
        return plans(yearly: store.price(ProStore.yearlyID) ?? (fixed ? L10n.tr("1 990 Kč") : unpriced),
                     monthly: store.price(ProStore.monthlyID) ?? (fixed ? L10n.tr("249 Kč") : unpriced),
                     perMonth: store.perMonth(ProStore.yearlyID), commitment: store.commitment,
                     trial: store.trialEligible)
    }

    /// The plans from the shown prices; what each saves against paying monthly
    /// comes from the numbers in them (ProStore.number, whatever the phone's locale).
    static func plans(yearly: String, monthly: String, perMonth: String?, commitment: ProStore.Commitment?,
                      trial: Bool) -> [ProOffer] {
        let amount = ProStore.number
        let month = amount(monthly)
        var plans: [ProOffer] = []
        if let c = commitment {
            plans.append(ProOffer(kind: .yearMonthly, title: L10n.tr("Ročně, placeno měsíčně"), price: c.monthly, unit: L10n.tr("/měs."),
                                  note: L10n.f("12 plateb, celkem %@", c.total), trial: trial, total: c.total,
                                  save: saving(amount(c.monthly), months: 1, against: month)))
        }
        plans.append(ProOffer(kind: .yearOnce, title: L10n.tr("Ročně, placeno najednou"), price: yearly, unit: L10n.tr("/rok"),
                              note: perMonth.map { L10n.f("%@ měsíčně", $0) } ?? "", trial: trial,
                              save: saving(amount(yearly), months: 12, against: month), perMonth: perMonth))
        plans.append(ProOffer(kind: .monthly, title: L10n.tr("Měsíčně"), price: monthly, unit: L10n.tr("/měs."),
                              note: L10n.tr("Zrušíš kterýkoli měsíc"), trial: false))
        return plans
    }

    /// What `price` for `months` saves against paying `monthly` for as many months,
    /// in whole percent rounded down, so the label never promises more than the
    /// prices give (monetization review, 4 Nov 2026): 149 against 199 is 25,
    /// 1 490 against 12 × 199 is 37 (37.6), $59.99 against 12 × $6.99 is 28.
    /// Nil when it saves nothing, a price has no number or the saving is beyond
    /// belief (over 90 %: a price read wrong, never a label).
    static func saving(_ price: Decimal?, months: Int, against monthly: Decimal?) -> Int? {
        guard let price, let monthly, monthly > 0, price > 0 else { return nil }
        let full = monthly * Decimal(months)
        var share = (full - price) / full * 100, whole = Decimal()
        NSDecimalRound(&whole, &share, 0, .down)
        let percent = NSDecimalNumber(decimal: whole).intValue
        return (1...90).contains(percent) ? percent : nil
    }

    /// The two plans on the offer: yearly paid monthly and monthly, or yearly and monthly where Apple has no monthly payments.
    @MainActor
    static func main(_ store: ProStore) -> [ProOffer] {
        let plans = all(store)
        // With Apple's monthly payments: yearly paid monthly and monthly without a
        // commitment side by side, so the cancel-any-month plan is never hidden (Petr 2026-12-07).
        return store.commitment != nil ? plans.filter { $0.kind != .yearOnce } : plans
    }

    /// What Apple asks for by the button (guideline 3.1.2): the price, the
    /// period, what is charged when, that it renews and how cancelling works.
    /// With the free week also its reminder (ProStore.remindTrialEnd), which needs notifications.
    @MainActor
    func terms(trialDays: Bool) -> String {
        guard priced else { return ProStore.shared.pricesFailed ? L10n.tr("Ceny z App Store se nenačetly. Zkontroluj připojení.") : L10n.tr("Načítám ceny z App Store…") }
        // Yearly paid once only: how Apple ends a free week that leads into the 12 payments
        // is still to be tried in its sandbox, so that plan promises nothing yet.
        let free = trialDays ? " " + L10n.tr("Zruš aspoň 24 hodin před koncem zkoušky a nic nezaplatíš.") : ""
        let reminder = trialDays ? " " + L10n.tr("Když máš zapnutá oznámení, připomeneme ti konec 3 dny předem.") : ""
        switch kind {
        case .yearMonthly:
            let start = trialDays ? L10n.tr("Dnes se nic neúčtuje. Po 7 dnech ") : ""
            return start + L10n.f("%@ měsíčně po 12 měsíců (%@). Obnovuje se každých 12 měsíců, dokud ho nezrušíš; zrušení zastaví obnovení, platby za rok běží dál.", price, total ?? "") + reminder
        case .yearOnce:
            let start = trialDays ? L10n.tr("Dnes se nic neúčtuje. Po 7 dnech ") : ""
            return start + L10n.f("%@ ročně. Obnovuje se automaticky, zrušíš kdykoli.", price) + free + reminder
        case .monthly:
            return L10n.f("%@ měsíčně. Obnovuje se automaticky, zrušíš kdykoli.", price)
        }
    }
}

struct PaywallView: View {
    let close: () -> Void
    /// A fixed moment instead of the clock (the snapshot tests).
    var frozenTime: Double? = nil
    let store: ProStore
    /// The AI features are still off: the note says what of Pro needs them, the button
    /// only buys, and the consent is asked on its own after the purchase, where it can
    /// be turned down (GDPR art. 7, App Store 5.1.2; Petr 2026-12-23). Nil: AI is on.
    let allowAI: (() async throws -> Void)?
    /// Opened once at the end of the setup (SetupProOffer): two plans, no "See all plans".
    let setupEnd: Bool
    /// Where it was opened from (Paywall.present): the way in of the Pro concept.
    var entry: ProEntry? = nil
    @Environment(\.colorScheme) private var scheme
    @State private var demo = AppModel(demo: true)
    /// 0 the demo in the phone, 1 the offer.
    @State private var step: Int
    @State private var plan: ProOffer.Kind = .yearMonthly
    @State private var allPlans = false
    @State private var redeemCode = false
    @State private var notice: String?
    @State private var thanks: String?
    /// After a purchase with the AI features off: their consent, with "Not now".
    @State private var askingAI = false
    @State private var aiAllowed = false
    @State private var boughtTrial = false
    /// When the demo started (it waits for the way in).
    @State private var started = Date()
    /// When the way in started; nil plays none.
    @State private var entryStart: Date?
    @State private var entryDone = false
    /// ✕ during the demo: the way in plays backwards to where it came from (mockup v29, mirrored return).
    @State private var returnStart: Date?
    /// The demo's screen back at its start for the way back.
    @State private var rewound = false
    @State private var grains: ProGrains?
    @State private var continueFrame: CGRect = .zero
    @State private var phoneFrame: CGRect = .zero
    @State private var headlineFrame: CGRect = .zero
    /// The end of the demo (Pro concept): the phone shrinks into a small screen and
    /// four small screens fly each onto its Pro row and into its icon.
    @State private var closingStart: Date?
    @State private var closingPhone: CGRect = .zero
    @State private var closingTime: Double = 0
    /// Continue's drop as the offer comes (it then rises to its place).
    @State private var continueDrop: CGFloat = 0
    /// The list starts scrolling once the end of the demo is over (3.35 s).
    @State private var listDelay: Double = 0
    @State private var closingContinue: CGRect = .zero
    /// The first four Pro rows' icons, where the screens land.
    @State private var icons: [Int: CGPoint] = [:]

    init(close: @escaping () -> Void, frozenTime: Double? = nil, step: Int = 0, store: ProStore = .shared,
         allowAI: (() async throws -> Void)? = nil, setupEnd: Bool = false, entry: ProEntry? = nil) {
        self.close = close
        self.frozenTime = frozenTime
        self.store = store
        self.allowAI = allowAI
        self.setupEnd = setupEnd
        self.entry = entry
        _step = State(initialValue: step)
    }

    private var offers: [ProOffer] { ProOffer.all(store) }
    /// The chosen plan among the plans on screen: the main cards, or every plan while
    /// "See all plans" is open. A plan picked there and left (or the yearly plan set
    /// while offline) falls back to the first card, so the button never buys a plan
    /// no card shows (launch check 1.1.1).
    private var chosen: ProOffer {
        let shown = allPlans ? offers : ProOffer.main(store)
        return shown.first { $0.kind == plan } ?? shown.first ?? offers[0]
    }
    private var withTrial: Bool { chosen.trial }

    /// Seconds since the way in started (long past when there was none).
    private func entered(_ now: Date) -> Double {
        if let entryStart { return now.timeIntervalSince(entryStart) }
        // Backwards from where the way in has settled (1.5 s), a little faster (1.1 s):
        // from 1.7 nothing moved for the first half second (TF 677).
        if let returnStart { return max(0, 1.5 - now.timeIntervalSince(returnStart) * 1.4) }
        // Before the way in starts (the first frame) nothing of the offer shows yet.
        return entry != nil && !entryDone ? 0 : 99
    }
    private func closed(_ now: Date) -> Double { closingStart.map { now.timeIntervalSince($0) } ?? 99 }
    /// Something is moving that the whole page follows (the way in, the end of the demo).
    private var moving: Bool { entryStart != nil || closingStart != nil || returnStart != nil }

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60, paused: !moving || frozenTime != nil)) { context in
            page(e: frozenTime != nil ? 99 : entered(context.date), c: frozenTime != nil ? 99 : closed(context.date))
        }
        .coordinateSpace(.named("paywall"))
        .allowsHitTesting(returnStart == nil)
        .onAppear(perform: arrive)
        .environment(demo)
        // Opened from UIKit too (Paywall.present), so the app's cap is set here: the button always fits.
        .dynamicTypeSize(...DynamicTypeSize.screenCap)
        .sheet(isPresented: $allPlans) {
            AllProPlans(offers: offers, selected: $plan, buying: store.purchasing || !chosen.priced, start: { let pick = chosen; allPlans = false; buy(pick) },
                        redeem: { allPlans = false; redeemCode = true }, restore: restore)
                .presentationDetents([.large])
                .presentationBackground(Palette.sheet)
        }
        // Turned down or swiped away, Pro stays: the thanks follows either way.
        .sheet(isPresented: $askingAI, onDismiss: { thanks = thanksText }) {
            if let allowAI {
                AIConsentPage(allow: allowAI, allowed: { aiAllowed = true; askingAI = false }, notNow: { askingAI = false })
            }
        }
        // Apple's own sheet for an offer code; what it redeems comes through Transaction.updates (ProStore).
        .offerCodeRedemption(isPresented: $redeemCode) { result in
            if case .failure(let error) = result { notice = error.localizedDescription }
            Task { await store.refresh() }
        }
        .alert(L10n.tr("Aurin Pro"), isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(notice ?? "") }
        .alert(L10n.tr("Aurin Pro"), isPresented: Binding(get: { thanks != nil }, set: { if !$0 { thanks = nil } })) {
            Button("OK", role: .cancel) { close() }
        } message: { Text(thanks ?? "") }
        .task {
            await store.load()
            if store.commitment == nil, plan == .yearMonthly { plan = .yearOnce }
        }
    }

    /// The page `e` seconds into the way in and `c` seconds into the end of the demo.
    private func page(e: Double, c: Double) -> some View {
        let demoShown = step == 0
        let manage = entry?.kind == .manage
        // The mockup's way in: the offer's page from 300 ms, the bar from 600 ms,
        // the headline wiped in from 890 ms, the phone from 720 ms, Continue at
        // 760 ms (from a page, where the pill hands over) or rising at 1.2 s (Manage).
        let background = ProDemo.at(e, 0.3, 0.34, .easeOut)
        let bar = ProDemo.at(e, 0.6, 0.28, .ease)
        let wipe = ProDemo.at(e, 0.89, 0.33)
        let phone = ProDemo.at(e, 0.72, 0.2)
        let rise = manage ? ProDemo.at(e, 1.2, 0.3, .easeOut) : (e >= 0.76 ? 1 : 0)
        return ZStack {
            ScreenBackground(glow: Palette.Glow.today).opacity(background)
            VStack(spacing: 0) {
                topBar.opacity(bar)
                Text("Trénuj s koučem, který tě zná")
                    .font(Typo.heading(34, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.center)
                    // The text's own frame, not its padding: the grains form the words where they stand
                    // (TF 675 showed them 14 pt higher, the headline doubled for a moment).
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { headlineFrame = $0 }
                    .padding(.horizontal, 24).padding(.top, 14)
                    .accessibilityAddTraits(.isHeader)
                    // From the Aurin age orb no caption breaks into grains: the headline fades
                    // in whole instead of a wipe cutting its letters (TF 678).
                    .mask(alignment: .leading) {
                        GeometryReader { g in Rectangle().frame(width: g.size.width * (entry?.kind == .age ? 1 : wipe)) }
                    }
                    .opacity(entry?.kind == .age ? wipe : 1)
                if demoShown {
                    demoPhone.opacity(phone)
                } else {
                    ProFeatureList(frozen: frozenTime != nil, icons: $icons, arrival: closingStart == nil ? nil : c, delay: listDelay)
                        .frame(minHeight: 120, maxHeight: .infinity)
                    // The plans rise at 1.3 s.
                    let plans = closingStart == nil ? 1 : ProDemo.at(c, 1.3, 0.42, .slide)
                    offer.opacity(plans).offset(y: 18 * (1 - plans))
                }
                continueButton(demoShown: demoShown, c: c)
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { continueFrame = $0 }
                    .opacity(rise).offset(y: manage ? 12 * (1 - rise) : 0)
                    .padding(.horizontal, 16).padding(.bottom, demoShown ? 10 : 0)
                if !demoShown {
                    finePrint.padding(.horizontal, 16).padding(.bottom, 6)
                        .opacity(closingStart == nil ? 1 : ProDemo.at(c, 1.75, 0.3))
                }
            }
        }
        .overlay {
            if let entry, entryStart != nil || returnStart != nil, e < 1.7 {
                ProEntryOverlay(entry: entry, e: e, phone: phoneFrame, phoneRadius: phoneRadius, phoneScale: phoneScale,
                                continueFrame: continueFrame, headline: headlineFrame, grains: grains)
            }
        }
        .overlay { if closingStart != nil, c < 2.3 { closing(c) } }
    }

    // MARK: - The demo

    /// One conversation with the coach in a loop (Pro concept v29): a half
    /// marathon and its plan, food after the run by photo, then how to tell it
    /// works, with Aurin age. Continue skips it any time (D-PRO-6).
    private var demoPhone: some View {
        clock { time in
            GeometryReader { geo in
                PhoneMockup(height: max(200, geo.size.height - 24)) {
                    // On ✕ the screen plays the way in's own moments backwards, so the lights
                    // lift off the chat they settled in, not off a plan screen mid-demo (TF 680),
                    // and are there from the first frame (at 0 they waited for the way in, TF 681).
                    ProDemoScreen(time: rewound ? max(0, entered(Date()) - (entry?.demoStart ?? 0)) : time,
                                  lightsFrom: entry?.lights)
                        .id(rewound)
                        .transition(.opacity)
                }
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { phoneFrame = $0 }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(.top, 18).padding(.bottom, 14)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.tr("Ukázka aplikace"))
    }

    /// PhoneMockup's scale of the 390 × 844 screen and its outer corner.
    private var phoneScale: CGFloat { max(0.1, (phoneFrame.height - 14) / 844) }
    private var phoneRadius: CGFloat { 56 * phoneScale + 7 }

    // MARK: - The way in

    /// Starts the way in. It plays with Reduce Motion too (Petr 2026-12-07, decision B).
    private func arrive() {
        guard frozenTime == nil else { entryDone = true; return }
        guard let entry else {
            started = Date()
            return
        }
        let now = Date()
        entryStart = now
        started = now.addingTimeInterval(entry.demoStart)
        ProEntrySpots.shared.leaving = true
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.7))
            entryDone = true
            entryStart = nil
        }
        // The grains need where the headline stands: the next frame has it.
        Task { @MainActor in
            for _ in 0..<6 where headlineFrame == .zero { try? await Task.sleep(for: .milliseconds(16)) }
            guard let caption = entry.caption, headlineFrame.width > 0 else { return }
            grains = ProGrains.make(caption: caption, text: L10n.tr("Trénuj s koučem, který tě zná"), font: Typo.heading(34, relativeTo: .largeTitle),
                                    headline: headlineFrame, ink: Palette.ink, dark: scheme == .dark)
        }
    }

    // MARK: - The offer

    private var offer: some View {
        VStack(spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                ForEach(ProOffer.main(store)) { o in
                    OfferPlanCard(offer: o, selected: chosen.kind == o.kind) { plan = o.kind }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            if allowAI != nil { aiNote }
        }
        .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 10)
    }

    /// What of Pro works only with the AI features allowed, said before the purchase;
    /// what they send where is in the consent itself (AIConsentCard).
    private var aiNote: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("AI je volitelná").font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
            Text("Kouč, úpravy plánu vlastními slovy, hodnocení, jídlo z fotky, slov nebo webu a hledání vybavení posilovny fungují, jen když povolíš posílání údajů společnosti OpenAI. Zeptáme se zvlášť. Tréninkové plány, Aurin Age, vitaminy a vlastní makra fungují i bez toho.")
                .font(.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14).padding(.vertical, 10)
        .cardSurface(cornerRadius: 14)
        .accessibilityElement(children: .combine)
    }

    /// What Apple asks for by the button (3.1.2, Schedule 2 3.8(b)): the price, the
    /// renewal and how cancelling works, Terms, Privacy and Restore (D-PRO-1).
    private var finePrint: some View {
        VStack(spacing: 0) {
            // As tall as the longest plan's text, so the plans and the button stay put
            // when another plan is chosen (Petr 2026-12-07).
            ZStack(alignment: .top) {
                ForEach(ProOffer.all(store)) { o in terms(o).hidden() }
                terms(chosen)
            }
            .padding(.top, 8)
            if store.pricesFailed {
                Button { Task { await store.load() } } label: {
                    Text("Zkusit znovu").font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(minHeight: 44)
                }
                .buttonStyle(.plain)
            }
            if !setupEnd {
            Button { allPlans = true } label: {
                Text("Zobrazit všechny tarify").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            }
            HStack(spacing: 18) {
                Link(destination: L10n.legalURL("terms")) { Text("Podmínky užití").underline().frame(minHeight: 44) }
                Link(destination: L10n.legalURL("privacy")) { Text("Soukromí").underline().frame(minHeight: 44) }
                Button(action: restore) { Text("Obnovit").underline().frame(minHeight: 44) }.buttonStyle(.plain)
                Button { redeemCode = true } label: { Text("Promo kód").underline().frame(minHeight: 44) }.buttonStyle(.plain)
                    .accessibilityLabel(L10n.tr("Uplatnit promo kód"))
            }
            .font(.caption2).foregroundStyle(Palette.muted)
            .padding(.top, -8)
        }
    }

    private func terms(_ offer: ProOffer) -> some View {
        Text(verbatim: offer.terms(trialDays: offer.trial)).font(.caption2).foregroundStyle(Palette.muted)
            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity)
    }

    private var cta: String {
        // One name for the free week everywhere (UX review 2026-12-10, point 7).
        L10n.tr(withTrial ? "Začít 7denní zkoušku zdarma" : "Získej Aurin Pro")
    }

    // MARK: - Parts

    /// ✕ on the left takes you back where you came from. The promo code and
    /// restore are links at the foot, not a ⋯ menu (UX review 2026-12-10, point 10).
    private var topBar: some View {
        HStack {
            roundButton("xmark", label: L10n.tr("Zavřít"), action: leave)
            Spacer()
        }
        .padding(.horizontal, 12).padding(.top, 4)
    }

    /// ✕: from the demo the way in plays backwards into the card, pill or orb it
    /// came from (a crossfade over Settings before, TF 676), then the page goes.
    private func leave() {
        guard entry != nil, step == 0, entryStart == nil, closingStart == nil, returnStart == nil, frozenTime == nil else {
            if returnStart == nil { close() }
            return
        }
        returnStart = Date()
        withAnimation(.easeOut(duration: 0.2)) { rewound = true }
        Task { @MainActor in
            // What left the screen under it comes back as the way in reaches its start.
            // Settings' rows come back as the card lands; a pill or orb only once its
            // flying copy is home (two pills stood over each other, TF 678).
            let manage = entry?.kind == .manage
            try? await Task.sleep(for: .seconds(0.75))
            if manage { ProEntrySpots.shared.leaving = false }
            try? await Task.sleep(for: .seconds(0.35))
            close()
        }
    }

    private func roundButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                .frame(width: 36, height: 36).background(Palette.card, in: Circle())
                .frame(width: 44, height: 44).contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    /// Continue: on the demo "Continue"; at the end of the demo it rises to its
    /// place (1.34 s, 118 pt in the mockup) as its words change into the purchase.
    private func continueButton(demoShown: Bool, c: Double) -> some View {
        let ending = closingStart != nil && c < 2.3
        let up = ending ? ProDemo.at(c, 1.34, 0.48, .rise) : 1
        let leave = ending ? ProDemo.at(c, 1.43, 0.17, .easeIn) : 1
        let come = ending ? ProDemo.at(c, 1.53, 0.2, .easeOut) : 1
        return Button { if demoShown { go(1) } else { buy() } } label: {
            ZStack {
                if demoShown || ending {
                    Text("Pokračovat").font(Typo.bodyStrong).foregroundStyle(Palette.background)
                        .opacity(demoShown ? 1 : 1 - leave).offset(y: demoShown ? 0 : -16 * leave)
                }
                if !demoShown {
                    Text(verbatim: cta).font(Typo.bodyStrong).foregroundStyle(Palette.background)
                        .opacity(store.purchasing ? 0 : come).offset(y: 16 * (1 - come))
                    if store.purchasing { ProgressView().tint(Palette.background) }
                }
            }
            .frame(maxWidth: .infinity).frame(minHeight: 54).background(Palette.ink, in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!demoShown && (store.purchasing || !chosen.priced))
        // At the end of the demo Continue stays where it was until it rises, wherever the
        // offer's layout puts it meanwhile (its list settles over the first frames: TF 675
        // showed Continue dropping off the screen and coming back).
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { y in
            if closingStart != nil, closingContinue.width > 0 { continueDrop = closingContinue.minY - y }
        }
        .offset(y: continueDrop * (1 - up))
    }

    /// Continue on the demo: the phone shrinks into a small screen and the
    /// demo's four screens leave it, each onto its Pro row and into its icon,
    /// the plans rise and Continue becomes the purchase (Pro concept v29).
    private func go(_ next: Int) {
        guard step == 0, next == 1, frozenTime == nil, phoneFrame.width > 0 else {
            withAnimation(.easeInOut(duration: 0.3)) { step = next }
            return
        }
        let before = continueFrame
        continueDrop = 0
        closingPhone = phoneFrame
        closingTime = Date().timeIntervalSince(started)
        listDelay = 3.35
        closingStart = Date()
        step = next
        closingContinue = before
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2.3))
            closingStart = nil
            continueDrop = 0
        }
    }

    /// The end of the demo, `c` seconds in.
    private func closing(_ c: Double) -> some View {
        GeometryReader { geo in
            let origin = geo.frame(in: .global).origin
            let screenHeight = UIScreen.main.bounds.height
            let mini = CGSize(width: 78, height: 166)
            // In this view's space (the offer's, where the icons were measured).
            let center = CGPoint(x: geo.size.width / 2, y: screenHeight * 404 / 852 - origin.y)
            // The phone shrinks into the small screen (400 ms) and goes (220 ms).
            let p = ProDemo.at(c, 0, 0.4, .move)
            let from = closingPhone
            let w = ProDemo.mix(Double(from.width), Double(mini.width), p)
            let h = ProDemo.mix(Double(from.height), Double(mini.height), p)
            let x = ProDemo.mix(Double(from.midX - origin.x), Double(center.x), p)
            let y = ProDemo.mix(Double(from.midY - origin.y), Double(center.y), p)
            ZStack(alignment: .topLeading) {
                PhoneMockup(height: from.height) { ProDemoScreen(time: closingTime) }
                    .scaleEffect(CGSize(width: w / max(1, Double(from.width)), height: h / max(1, Double(from.height))))
                    .position(x: x, y: y)
                    .opacity(1 - ProDemo.at(c, 0.4, 0.22))
                ForEach(ProDemo.Mini.allCases, id: \.rawValue) { m in
                    if let icon = icons[m.rawValue] {
                        ProClosingMini(mini: m, c: c, from: center, to: icon)
                    }
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func buy(_ pick: ProOffer? = nil) {
        let offer = pick ?? chosen
        Task {
            do {
                switch try await store.purchase(offer.product, monthly: offer.kind == .yearMonthly) {
                case .purchased(let trial):
                    // Paid, but our server has not kept it yet (no signal, an error):
                    // the transaction comes again and unlocks Pro then (Astra check of 677).
                    if !store.entitled {
                        notice = L10n.tr("Nákup proběhl. Aurin Pro se odemkne, jakmile ho potvrdí náš server.")
                    } else {
                        boughtTrial = trial
                        if allowAI != nil { askingAI = true } else { thanks = thanksText }
                    }
                case .pending:
                    notice = L10n.tr("Nákup čeká na schválení. Až ho App Store potvrdí, Aurin Pro se odemkne sám.")
                case .cancelled:
                    break
                }
            } catch {
                notice = error.localizedDescription
            }
        }
    }

    /// After the purchase: with the AI features left off, what works and where to turn them on.
    private var thanksText: String {
        if allowAI != nil, !aiAllowed {
            return L10n.tr(boughtTrial ? "Týden zdarma začal. Kouče a další funkce s AI zapneš kdykoli v Nastavení → Soukromí a data."
                           : "Aurin Pro je aktivní. Kouče a další funkce s AI zapneš kdykoli v Nastavení → Soukromí a data.")
        }
        return L10n.tr(boughtTrial ? "Týden zdarma začal. Kouč, jídlo z fotky a hodnocení jsou odemčené." : "Aurin Pro je aktivní. Díky!")
    }

    private func restore() {
        Task { notice = await store.restore() }
    }

    /// Seconds since the step opened, frame by frame (a few times a second is enough
    /// for the phone); still in the tests.
    @ViewBuilder
    private func clock<V: View>(@ViewBuilder _ content: @escaping (Double) -> V) -> some View {
        if let frozenTime {
            content(frozenTime)
        } else {
            TimelineView(.animation(minimumInterval: 1.0 / 30)) { context in content(max(0, context.date.timeIntervalSince(started))) }
        }
    }

    // MARK: - Dates

    /// The free week ends after 7 days: the first payment is on the eighth.
    static func firstPayment(from day: Date, calendar: Calendar = .current) -> Date {
        calendar.date(byAdding: .day, value: 7, to: calendar.startOfDay(for: day)) ?? day
    }

    /// "5. 11." / "5 Nov".
    static func dayMonth(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated).locale(L10n.locale))
    }

    /// "čtvrtka" is too hard to inflect; the short weekday and date: "čt 5. 11." / "Thu 5 Nov".
    static func weekday(_ date: Date) -> String {
        date.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).locale(L10n.locale))
    }
}

// MARK: - The app's screens

/// Aurin age on the sample day: the hero orb, its 12 weeks and what shapes it.
struct ProAgeSample: View {
    var body: some View {
        if let age = DemoData.health.aurinAge {
            VStack(alignment: .center, spacing: 18) {
                AurinAgeOrbFace(age: age)
                AurinAgeTrendCard(age: age)
                AurinAgeShapes(age: age)
            }
        }
    }
}

// MARK: - What Pro brings

/// The offer's list (Petr's texts, 13 Nov 2026, and the approved icons): what
/// Pro adds, then "also included" and what Aurin has for everyone, so it shows
/// how much comes with it. It scrolls by itself in a loop (like Bevel's); a
/// finger takes over and it stays where it is left.
struct ProFeatureList: View {
    /// The snapshot test: still, from the top.
    var frozen = false
    /// The first four Pro rows' icon centres in the offer's space (the demo's screens land there).
    var icons: Binding<[Int: CGPoint]>? = nil
    /// Seconds into the end of the demo: the first four rows wait for their
    /// screens, the rest fade in (Pro concept v29); nil shows the list as it is.
    var arrival: Double? = nil
    /// Seconds before the list starts moving.
    var delay: Double = 0
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @State private var manual = false
    @State private var started = Date()
    @State private var height: CGFloat = 0
    /// Where the loop was when a finger took over, as a share of the list.
    @State private var pausedAt: CGFloat = 0
    /// Where the hand left the list (points from its top), for the loop to go on from there.
    @State private var handOffset: CGFloat = 0
    @State private var resume: Task<Void, Never>?

    struct Row: Hashable {
        let icon: String
        let title: String
        let line: String
    }

    static let pro = [
        Row(icon: "intelligence", title: "Aurin Coach", line: "Seznam se s koučem, který zná tvoje data."),
        Row(icon: "plans", title: "Adaptivní plány tréninku", line: "Řiď se plánem postaveným kolem tvých cílů."),
        Row(icon: "nutrition", title: "Chytrý zápis jídla", line: "Zapiš jídlo z jedné fotky."),
        Row(icon: "age", title: "Aurin Age", line: "Zjisti svůj kondiční věk."),
        Row(icon: "insights", title: "Kouč u tvých čísel", line: "Odpovědi přímo u tvých čísel."),
        Row(icon: "gym", title: "Tréninky pro tvoji posilovnu", line: "Přesně pro to, co tvoje posilovna má.")
    ]
    /// Free for everyone; the food row says only what Free has (D-PRO-4).
    static let free = [
        Row(icon: "readiness", title: "Znej svoji připravenost", line: "Každé ráno víš, jak moc přidat."),
        Row(icon: "sleep", title: "Rozuměj svému spánku", line: "Odhal, co ovlivňuje tvoje noci."),
        Row(icon: "fitness", title: "Pokročilé metriky kondice", line: "Měř svůj pokrok týden po týdnu."),
        Row(icon: "health", title: "Health monitor", line: "Sleduj signály svého těla."),
        Row(icon: "workouts", title: "Tréninky s průvodcem", line: "Každý trénink krok za krokem."),
        Row(icon: "foodlog", title: "Sleduj svoji výživu", line: "Zapiš jídlo ručně nebo čárovým kódem a zkus 5 fotek jídla měsíčně zdarma."),
        Row(icon: "journal", title: "Buduj lepší návyky", line: "Zjisti, co opravdu pomáhá tvé regeneraci."),
        Row(icon: "cycle", title: "Přehled cyklu", line: "Zmapuj každou fázi a její vzorce.")
    ]

    /// Points a second.
    private static let speed = 22.0

    var body: some View {
        Group {
            if manual || voiceOver || frozen {
                ScrollViewReader { proxy in
                    ScrollView { list(reports: true).padding(.vertical, 12) }
                        .scrollIndicators(.hidden)
                        // The hand starts where the loop was, not at the top.
                        .onAppear {
                            if pausedAt > 0 { proxy.scrollTo(Self.rowAt(pausedAt), anchor: .top) }
                            scheduleResume()
                        }
                        // Left alone for 2 s, the list moves on by itself from where the hand left it
                        // (not with VoiceOver or in the snapshot test).
                        .modifier(HandScroll(offset: $handOffset, touched: { resume?.cancel() }, idle: scheduleResume))
                        .onDisappear { resume?.cancel() }
                }
            } else {
                GeometryReader { _ in
                    TimelineView(.animation(minimumInterval: 1.0 / 30)) { context in
                        let shift = height > 0 ? CGFloat(max(0, context.date.timeIntervalSince(started) - delay) * Self.speed).truncatingRemainder(dividingBy: height) : 0
                        VStack(spacing: 0) {
                            list(reports: true).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
                            list(reports: false).accessibilityHidden(true)
                        }
                        .offset(y: 12 - shift)
                    }
                }
                .clipped()
                .contentShape(Rectangle())
                // A finger takes over: the same list, still, to scroll by hand.
                .gesture(DragGesture(minimumDistance: 4).onChanged { _ in takeOver() })
                .onTapGesture { takeOver() }
            }
        }
        // Fixed fades at both edges: 5 % of the list was a hard cut under the headline (TF 676).
        .mask {
            VStack(spacing: 0) {
                LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: 32)
                Color.black
                LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: 40)
            }
        }
        .accessibilityElement(children: .contain)
    }

    /// Where the hand scrolled to and when it let go: the scroll phase on iOS 18,
    /// the end of the drag on iOS 17 (the list then goes on from where it stopped).
    private struct HandScroll: ViewModifier {
        @Binding var offset: CGFloat
        let touched: () -> Void
        let idle: () -> Void

        func body(content: Content) -> some View {
            if #available(iOS 18.0, *) {
                content
                    .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y } action: { _, y in offset = max(0, y) }
                    .onScrollPhaseChange { _, phase in
                        touched()
                        if phase == .idle { idle() }
                    }
            } else {
                content.simultaneousGesture(DragGesture().onChanged { _ in touched() }.onEnded { _ in idle() })
            }
        }
    }

    private func scheduleResume() {
        resume?.cancel()
        guard manual, !voiceOver, !frozen else { return }
        resume = Task { @MainActor in
            try? await Task.sleep(for: .seconds(2))
            guard !Task.isCancelled else { return }
            // `delay` is taken off where the list stands, so it is added back here.
            started = Date().addingTimeInterval(-Double(handOffset) / Self.speed - delay)
            manual = false
        }
    }

    private func takeOver() {
        guard !manual else { return }
        if height > 0 { pausedAt = CGFloat(max(0, Date().timeIntervalSince(started) - delay) * Self.speed).truncatingRemainder(dividingBy: height) / height }
        manual = true
    }

    /// The row about `share` of the way down the list (rows are near the same height).
    static func rowAt(_ share: CGFloat) -> String {
        let rows = pro + free
        return rows[min(rows.count - 1, max(0, Int(share * CGFloat(rows.count + 1))))].title
    }

    private func list(reports: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Self.pro.indices, id: \.self) { i in row(Self.pro[i], report: reports && i < 4 ? i : nil, index: reports ? i : nil) }
            // The free rows just go on, no heading or line between (Petr 2026-12-07, as Bevel).
            ForEach(Self.free.indices, id: \.self) { i in row(Self.free[i], report: nil, index: reports ? Self.pro.count + i : nil) }
        }
        .padding(.horizontal, 24)
        // No seam: the Pro rows come round again at the same spacing (Petr 2026-12-07).
    }

    /// A row's icon and words at the end of the demo: the first four rows' icons
    /// come with their screens (from 0.34 s, 110 ms apart, 1 s each) and their
    /// words slide in as they land; the rest fade in from 1.48 s.
    private func arrived(_ index: Int?) -> (icon: Double, words: Double, slide: Double) {
        guard let arrival, let index else { return (1, 1, 0) }
        if index < 4 {
            let start = 0.34 + Double(index) * 0.11
            let words = ProDemo.at(arrival, start + 0.8, 0.3, .slide)
            return (arrival >= start + 1 ? 1 : 0, words, -12 * (1 - words))
        }
        let fade = ProDemo.at(arrival, 1.48 + Double(index) * 0.03, 0.32)
        return (fade, fade, 0)
    }

    private func row(_ row: Row, report: Int?, index: Int? = nil) -> some View {
        let shown = arrived(index)
        return HStack(spacing: 20) {
            ProIcon(name: row.icon, size: 50)
                .opacity(shown.icon)
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .named("paywall")) } action: { frame in
                    // Once, where it first stands: written every frame of the scroll it would redraw the offer.
                    if let report, let icons, icons.wrappedValue[report] == nil { icons.wrappedValue[report] = CGPoint(x: frame.midX, y: frame.midY) }
                }
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: L10n.tr(row.title)).font(.headline).foregroundStyle(Palette.ink)
                Text(verbatim: L10n.tr(row.line)).font(.subheadline).foregroundStyle(Palette.muted)
            }
            .fixedSize(horizontal: false, vertical: true)
            .opacity(shown.words).offset(x: shown.slide)
            Spacer(minLength: 0)
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
        .id(row.title)
    }
}

/// One of the demo's screens at the end: it leaves the shrunk phone as a small
/// screen and lands on its row in one stroke (fast away, soft landing; down
/// or up first, then across), turning into the row's icon on the way.
private struct ProClosingMini: View {
    let mini: ProDemo.Mini
    let c: Double
    /// The shrunk phone's centre and the row's icon centre, in the offer's space.
    let from: CGPoint
    let to: CGPoint

    var body: some View {
        let start = 0.34 + Double(mini.rawValue) * 0.11
        let u = max(0, min(1, c - start))
        let e = 0.35 * ProEntryOverlay.smooth(u) + 0.65 * (1 - pow(1 - u, 3))
        let fx = Double(from.x), fy = Double(from.y), tx = Double(to.x), ty = Double(to.y)
        let x = tx + (fx - tx) * (1 - pow(e, 1.35))
        let y = ty + (fy - ty) * pow(1 - e, 1.6)
        let melt = ProEntryOverlay.smooth((e - 0.4) / 0.38)
        let logo = ProEntryOverlay.smooth((e - 0.36) / 0.34)
        // From the small screen's 78 pt to the row icon's 50 pt.
        let scale = 1 + (50.0 / 78 - 1) * e
        return ZStack {
            ProDemoMiniScreen(mini: mini)
                .scaleEffect(78.0 / 390)
                .frame(width: 78, height: 166)
                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .overlay { RoundedRectangle(cornerRadius: 13, style: .continuous).strokeBorder(Palette.hairline, lineWidth: 1) }
                .shadow(color: .black.opacity(0.26), radius: 13, y: 12)
                .scaleEffect(x: 1, y: 1 - 0.4 * melt)
                .opacity(1 - melt)
            ProIcon(name: ProFeatureList.pro[mini.rawValue].icon, size: 78).opacity(logo)
        }
        .scaleEffect(scale)
        .position(x: x, y: y)
        .opacity(c < start || c > start + 1.05 ? 0 : ProDemo.at(c, start, 0.06))
    }
}

// MARK: - The plans

/// A plan on the offer: the name, the price a month or a year, and the total or
/// the price a month under it; the chosen one outlined (D-PRO-3: the year paid
/// monthly says it is a year).
struct OfferPlanCard: View {
    let offer: ProOffer
    let selected: Bool
    let choose: () -> Void

    private var name: String {
        switch offer.kind {
        case .yearMonthly: return L10n.tr("Ročně, placeno měsíčně")
        case .yearOnce: return L10n.tr("Na rok")
        case .monthly: return L10n.tr("Měsíčně")
        }
    }

    private var lines: (String, String?) {
        switch offer.kind {
        case .yearMonthly: return (L10n.f("%@ měsíčně", offer.price), offer.total.map { L10n.f("%@ celkem", $0) })
        case .yearOnce: return (L10n.f("%@ ročně", offer.price), offer.perMonth.map { L10n.f("%@ měsíčně", $0) })
        case .monthly: return (L10n.f("%@ měsíčně", offer.price), offer.note)
        }
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        Button(action: choose) {
            VStack(spacing: 3) {
                Text(verbatim: name).font(.subheadline.weight(.semibold))
                Text(verbatim: lines.0).font(.headline)
                if let second = lines.1 { Text(verbatim: second).font(.caption).foregroundStyle(Palette.muted) }
            }
            .foregroundStyle(Palette.ink)
            .multilineTextAlignment(.center)
            .lineLimit(2).minimumScaleFactor(0.8)
            .padding(.horizontal, 8).padding(.vertical, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Palette.card, in: shape)
            .overlay(shape.strokeBorder(selected ? Palette.ink : Palette.hairline, lineWidth: selected ? 1.5 : 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// "View more plans", like Bevel's (variant 8c, Petr 4 Nov 2026): what Pro
/// includes on top (App Store 3.1.2(c): say what the price buys), then two plans
/// side by side over the button with what each saves against paying monthly
/// (never "Most popular", which we could not back), and where the App Store has
/// the year paid monthly, the month without commitment as a small row under them.
/// In the US and Singapore (no year paid monthly) the two cards are yearly and monthly.
struct AllProPlans: View {
    let offers: [ProOffer]
    @Binding var selected: ProOffer.Kind
    let buying: Bool
    let start: () -> Void
    let redeem: () -> Void
    let restore: () -> Void
    @Environment(\.dismiss) private var dismiss

    /// The chosen plan; the yearly one while the year paid monthly is chosen where it isn't sold (the US, before the offer resets it).
    private var chosen: ProOffer? { offers.first { $0.kind == selected } ?? offers.first { $0.kind == .yearOnce } }
    /// The two cards: the 12-month plans where the year can be paid monthly, else yearly and monthly.
    private var cards: [ProOffer] { offers.count > 2 ? offers.filter { $0.kind != .monthly } : offers }
    /// The month without commitment under the cards, when it is not one of them.
    private var extra: ProOffer? { offers.count > 2 ? offers.first { $0.kind == .monthly } : nil }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").scaledFont(14, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.ink)
                            .frame(width: 36, height: 36).background(Palette.card, in: Circle())
                            .frame(width: 44, height: 44).contentShape(Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.tr("Zavřít"))
                }
                .padding(.top, 16)
                Text("Všechny tarify").font(Typo.heading(30, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.center)
                includedList.padding(.top, 18)
                HStack(alignment: .top, spacing: 10) {
                    ForEach(cards) { o in
                        PlanCard(offer: o, selected: chosen?.kind == o.kind) { selected = o.kind }
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 30)
                if let extra {
                    monthlyRow(extra).padding(.top, 12)
                }
                Button(action: start) {
                    Text(verbatim: L10n.tr(chosen?.trial == true ? "Začít 7denní zkoušku zdarma" : "Předplatit"))
                        .font(Typo.bodyStrong).foregroundStyle(Palette.background)
                        .frame(maxWidth: .infinity).frame(minHeight: 54).background(Palette.ink, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(buying)
                .padding(.top, 18)
                HStack(spacing: 22) {
                    Button(action: redeem) { Text("Uplatnit promo kód").frame(minHeight: 44).contentShape(Rectangle()) }
                    Button(action: restore) { Text("Obnovit nákup").frame(minHeight: 44).contentShape(Rectangle()) }
                }
                .font(Typo.bodyStrong).foregroundStyle(Palette.ink).buttonStyle(.plain)
                .padding(.top, 14)
                if let chosen {
                    Text(verbatim: chosen.terms(trialDays: chosen.trial)).font(.caption2).foregroundStyle(Palette.muted)
                        .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 12)
                }
                HStack(spacing: 16) {
                    Link(destination: L10n.legalURL("terms")) { Text("Podmínky užití").underline().frame(minHeight: 44).contentShape(Rectangle()) }
                    Link(destination: L10n.legalURL("privacy")) { Text("Soukromí").underline().frame(minHeight: 44).contentShape(Rectangle()) }
                }
                .font(.caption2).foregroundStyle(Palette.muted).padding(.bottom, 6)
            }
            .padding(.horizontal, 20)
        }
        .scrollBounceBehavior(.basedOnSize)
        // Half-width cards: the price stays whole up to the size the app's screens stop at.
        .dynamicTypeSize(...DynamicTypeSize.screenCap)
    }

    /// "V PRO JE" and the offer's Pro rows, with their icons.
    private var includedList: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("V PRO JE").scaledFont(11, weight: .semibold).tracking(1.2).foregroundStyle(Palette.muted)
                .padding(.bottom, 4)
            ForEach(ProFeatureList.pro, id: \.self) { row in
                HStack(spacing: 12) {
                    ProIcon(name: row.icon, size: 34)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: L10n.tr(row.title)).font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                        Text(verbatim: L10n.tr(row.line)).font(.caption).foregroundStyle(Palette.muted)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .padding(.vertical, 6)
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// "Měsíčně, zrušíš kterýkoli měsíc  199 Kč/měs.": a small row, selectable like a card.
    private func monthlyRow(_ o: ProOffer) -> some View {
        let on = selected == o.kind
        return Button { selected = o.kind } label: {
            HStack(spacing: 8) {
                (Text(verbatim: o.title).font(.subheadline.weight(.medium))
                 + Text(verbatim: ", " + L10n.tr("zrušíš kterýkoli měsíc")).font(.subheadline).foregroundStyle(Palette.muted))
                Spacer(minLength: 4)
                (Text(verbatim: o.price).font(Typo.number(18)) + Text(verbatim: o.unit).font(.caption2))
                    .lineLimit(1).fixedSize()
            }
            .foregroundStyle(Palette.ink)
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(on ? Palette.ink : Palette.hairline, lineWidth: on ? 1.5 : 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A plan in "View more plans": "UŠETŘÍŠ 25 %" on its top edge, the name and the
/// selection mark, the price large and two short lines (12 payments and the
/// total; the yearly price a month).
struct PlanCard: View {
    let offer: ProOffer
    let selected: Bool
    let choose: () -> Void

    /// The two lines under the price.
    var lines: [String] {
        switch offer.kind {
        case .yearMonthly: return [L10n.tr("12 plateb"), offer.total.map { L10n.f("%@ celkem", $0) }].compactMap { $0 }
        case .yearOnce: return offer.perMonth.map { [L10n.f("%@/měs.", $0), L10n.tr("v přepočtu")] } ?? []
        case .monthly: return [offer.note]
        }
    }

    /// The name on the card: "Ročně, placeno měsíčně" (one name with the main offer), "Ročně", "Měsíčně".
    var name: String {
        switch offer.kind {
        case .yearMonthly: return L10n.tr("Ročně, placeno měsíčně")
        case .yearOnce: return L10n.tr("Ročně")
        case .monthly: return L10n.tr("Měsíčně")
        }
    }

    var body: some View {
        Button(action: choose) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    // Whole at any text size: the commitment is in the name ("Ročně, placeno měsíčně").
                    Text(verbatim: name).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 4)
                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                        .scaledFont(18, cap: .denseCap)
                        .foregroundStyle(selected ? Palette.ink : Palette.muted)
                }
                (Text(verbatim: offer.price).font(Typo.number(24)) + Text(verbatim: offer.unit).font(.caption))
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .padding(.top, 8)
                VStack(alignment: .leading, spacing: 1) {
                    // Wrap, never cut: the 12 months' total must show whole (App Store 3.1.2).
                    ForEach(lines, id: \.self) { Text(verbatim: $0).fixedSize(horizontal: false, vertical: true) }
                }
                .font(.caption).opacity(0.85).padding(.top, 4)
            }
            .foregroundStyle(Palette.ink)
            // Room under the SAVE pill on the card's top edge, also with large text.
            .padding(.horizontal, 12).padding(.top, 22).padding(.bottom, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(selected ? Palette.ink : Palette.hairline, lineWidth: selected ? 1.5 : 1))
            .overlay(alignment: .topLeading) {
                if let save = offer.save {
                    Text(verbatim: L10n.f("UŠETŘÍŠ %d %%", save)).scaledFont(11, weight: .bold, cap: .denseCap).foregroundStyle(Palette.background)
                        .lineLimit(1).fixedSize()
                        .padding(.horizontal, 9).padding(.vertical, 3)
                        .background(Palette.green, in: Capsule())
                        .offset(x: 12, y: -9)
                        .accessibilityLabel(L10n.f("Ušetříš %d %% proti měsíčnímu tarifu", save))
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
