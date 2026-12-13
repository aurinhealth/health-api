import StoreKit
import SwiftUI

// Settings → Aurin Pro in the app's own look (Pro concept 2026-11-13, Petr chose
// it over night violet; active state drawn 2026-11-16, audit 32), from the
// earlier mockups podle-paywallu/1c-nastaveni-pro-nocni and balicky-zprav/5-cesta-k-balickum:
// the mark, the plan's state (the free week as a calendar, the year paid
// monthly as a line of 12 dots), the extra coach messages and the way to buy
// more, what Aurin has for free and what Pro adds (approved mockup
// pro-bez-predplatneho/1-stranka-pro-v2, 3 Nov 2026: a list like Bevel's, the
// promo code and restore in the ⋯ menu), and Apple's sheet to manage it. The packs page lists
// the two packs and what this account bought. Pure views here; SubscriptionView
// and CoachPacksView load what they show.

/// The colours of the Pro page's own cards, in the app's look (they were night violet).
private enum ProLook {
    static let card = Palette.card
    static let line = Palette.hairline
    static let ink = Palette.ink
    static let muted = Palette.muted
    static let faint = Palette.faint
    /// The accent: gold, with the button's text on it.
    static let lavender = Palette.proGold
    static let violet = Palette.onButton
    static let mint = Palette.green
    static let amber = Palette.amber
    static let lilac = Palette.proGold
    static let bottom = Palette.onButton
}

/// Where the account is with Pro, for ProPage.
struct ProPageState: Equatable {
    var hasPro = false
    /// Everyone has AI during the pilot: the tiles are unlocked.
    var unlocked = false
    var pilot = false
    /// "Obnoví se 5. listopadu 2027", "Platí do …".
    var renewal: String?
    var freeWeek: DateInterval?
    /// "Čt 5. 11., 149 Kč": the first payment after the free week.
    var firstPayment: String?
    var payments: ProStore.Payments?
    var allowance: CoachAllowance?
    /// Packs can be bought (the App Store is set up on the server).
    var packsOnSale = false
    /// The server answered: the way to Pro can be shown.
    var loaded = false
    /// The App Store gives this Apple Account the free week on the 12-month plans.
    var trial = false
}

/// The page itself, without loading: SubscriptionView feeds it, the snapshot tests too.
struct ProPage: View {
    let state: ProPageState
    var now = Date()
    var calendar: Calendar = .current
    var error: String?
    var morePacks: () -> Void = {}
    var goPro: () -> Void = {}
    var manage: () -> Void = {}
    var redeem: () -> Void = {}
    var restore: () -> Void = {}

    var body: some View {
        // Before the server answers, the App Store's own word on this account
        // picks the page, so it never waits on a spinner (UX review 2026-12-10,
        // point 8); the server's answer then corrects it (pilot, AI access).
        if state.loaded ? !state.unlocked : !state.hasPro {
            ManageFreePage(error: error, goPro: goPro, redeem: redeem, restore: restore)
        } else {
            nightPage
        }
    }

    /// With Pro (or everything open in the pilot): the gold Pro card on top with the
    /// plan's state, then what everyone has ("Also in Aurin") and the App Store link.
    private var nightPage: some View {
        ScrollView {
            VStack(spacing: 12) {
                proCard
                if let week = state.freeWeek, state.hasPro {
                    FreeWeekProgress(week: week, firstPayment: state.firstPayment, now: now, calendar: calendar)
                } else if let payments = state.payments, state.hasPro {
                    PaymentDots(payments: payments, calendar: calendar)
                }
                if let allowance = state.allowance, (allowance.extra ?? 0) > 0 || allowance.near {
                    ExtraMessagesCard(allowance: allowance, onSale: state.packsOnSale, more: morePacks)
                }
                ProFreeGrid(title: "Také v Aurinu")
                if state.hasPro {
                    Button(action: manage) {
                        Text("Spravovat v App Store").font(Typo.bodyStrong).foregroundStyle(Palette.proGold)
                            .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                }
                Link(destination: L10n.legalURL("terms")) {
                    Text("Podmínky a ceny").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(minHeight: 44)
                }
                StoreLinks(redeem: redeem, restore: restore)
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 40)
        }
        .background { Palette.settingsBackground.ignoresSafeArea() }
    }

    /// "Aurin Pro" in gold with the plan's line, then what Pro has, each with its icon.
    private var proCard: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        return VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: "Aurin Pro").font(.headline).foregroundStyle(Palette.proGold)
                if let line = cardLine {
                    Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.vertical, 14)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            ForEach(ManageFreePage.pro, id: \.0) { icon, name in
                Divider().overlay(Palette.hairline)
                HStack(spacing: 12) {
                    ProIcon(name: icon, size: 38).padding(.leading, -4)
                    Text(verbatim: L10n.tr(name)).font(.callout.weight(.semibold)).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 46)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 4)
        .background(Palette.card, in: shape)
        .overlay(shape.strokeBorder(Palette.proGold, lineWidth: 1.5))
    }

    /// "Obnoví se 5. listopadu 2027" or the free week, the pilot's line, nothing while the cards below say it.
    private var cardLine: String? {
        // Not loaded (offline): no line rather than a wrong one.
        guard state.unlocked else { return nil }
        if state.hasPro {
            if state.freeWeek != nil { return L10n.tr("Týden zdarma") }
            return state.payments == nil ? state.renewal : nil
        }
        return state.pilot ? L10n.tr("Během pilotu je všechno zdarma.") : L10n.tr("Všechno je odemčené.")
    }
}

/// The free week running: its seven days from the purchase (done ones ticked,
/// today lit, the reminder's bell on day 5), how much is left and the first payment.
struct FreeWeekProgress: View {
    let week: DateInterval
    let firstPayment: String?
    var now = Date()
    var calendar: Calendar = .current

    var body: some View {
        let start = calendar.startOfDay(for: week.start)
        let days = (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
        let today = calendar.dateComponents([.day], from: start, to: calendar.startOfDay(for: now)).day ?? 0
        let left = max(0, calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: week.end)).day ?? 0)
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 0) {
                ForEach(days.indices, id: \.self) { i in
                    VStack(spacing: 6) {
                        Text(verbatim: i == today ? L10n.tr("DNES") : days[i].formatted(.dateTime.weekday(.abbreviated).locale(L10n.locale)).uppercased())
                            .scaledFont(11, weight: .semibold, cap: .denseCap)
                            .foregroundStyle(i == today ? ProLook.mint : i == 4 ? ProLook.amber : ProLook.faint)
                        ZStack {
                            Circle().fill(i == today ? ProLook.mint : Palette.track)
                            if i < today {
                                Image(systemName: "checkmark").scaledFont(12, weight: .bold, cap: .denseCap).foregroundStyle(ProLook.mint)
                            } else if i == 4 && i != today {
                                Circle().stroke(ProLook.amber, lineWidth: 1.5)
                                Image(systemName: "bell").scaledFont(13, cap: .denseCap).foregroundStyle(ProLook.amber)
                            } else {
                                Text(verbatim: "\(calendar.component(.day, from: days[i]))").font(.subheadline.weight(.medium))
                                    .foregroundStyle(i == today ? ProLook.bottom : ProLook.ink)
                            }
                        }
                        .frame(width: 34, height: 34)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(LinearGradient(colors: [ProLook.mint, ProLook.lavender, ProLook.amber], startPoint: .leading, endPoint: .trailing)).opacity(0.35)
                    Capsule().fill(ProLook.mint).frame(width: geo.size.width * min(1, Double(today + 1) / 7))
                }
            }
            .frame(height: 4).padding(.horizontal, 6)
            HStack {
                Text(verbatim: L10n.f("Zdarma ještě %@", L10n.plural("%lld dní", left))).foregroundStyle(ProLook.muted)
                Spacer()
                if let firstPayment { Text(verbatim: firstPayment).foregroundStyle(ProLook.lavender) }
            }
            .font(.caption.weight(.medium)).padding(.horizontal, 6)
        }
        .padding(16)
        .background(ProLook.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(ProLook.line))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.f("Zdarma ještě %@", L10n.plural("%lld dní", left)) + (firstPayment.map { ", " + $0 } ?? ""))
    }
}

/// The year paid monthly: "Platba 3 z 12" and a line of 12 dots, the paid ones
/// filled, this month's larger, with the first month, the next payment and the last.
struct PaymentDots: View {
    let payments: ProStore.Payments
    var calendar: Calendar = .current

    var body: some View {
        let total = max(1, payments.total), number = min(max(1, payments.number), total)
        let first = Self.firstMonth(payments, calendar: calendar)
        let last = calendar.date(byAdding: .month, value: total - 1, to: first) ?? payments.ends
        VStack(alignment: .leading, spacing: 14) {
            Text(verbatim: L10n.f("Platba %lld z %lld", number, total)).font(Typo.heading(24)).foregroundStyle(ProLook.ink)
            HStack(spacing: 0) {
                ForEach(1...total, id: \.self) { i in
                    if i > 1 {
                        Rectangle().fill(i <= number ? ProLook.lavender : Palette.track).frame(height: 2)
                    }
                    Circle().fill(i <= number ? ProLook.lavender : Palette.faint)
                        .frame(width: i == number ? 16 : 8, height: i == number ? 16 : 8)
                        .overlay { if i == number { Circle().stroke(ProLook.lavender.opacity(0.35), lineWidth: 4) } }
                }
            }
            .frame(height: 18)
            HStack {
                Text(verbatim: Self.month(first)).foregroundStyle(ProLook.muted)
                Spacer()
                if let next = payments.next {
                    Text(verbatim: L10n.f("Další platba %@", PaywallView.dayMonth(next))).foregroundStyle(ProLook.lavender)
                }
                Spacer()
                Text(verbatim: Self.month(last)).foregroundStyle(ProLook.muted)
            }
            .font(.caption.weight(.medium))
        }
        .padding(18)
        .background(ProLook.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(ProLook.line))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.f("Platba %lld z %lld", number, total) + (payments.next.map { ", " + L10n.f("Další platba %@", PaywallView.dayMonth($0)) } ?? ""))
    }

    /// The month of payment 1, counted back from the next payment, so the axis
    /// and the pointer come from the same transaction: the commitment's end can
    /// still be the last cycle's after a renewal (seen 20 Nov 2026: "Nov 2025 …
    /// Oct 2026" with payment 1 and the next one on Nov 21). Without a next
    /// payment (the last one), from the end of the 12 months.
    static func firstMonth(_ payments: ProStore.Payments, calendar: Calendar = .current) -> Date {
        let total = max(1, payments.total), number = min(max(1, payments.number), total)
        if let next = payments.next, let first = calendar.date(byAdding: .month, value: -number, to: next) { return first }
        return calendar.date(byAdding: .month, value: -total, to: payments.ends) ?? payments.ends
    }

    /// "Nov 2026" / "lis 2026".
    static func month(_ date: Date) -> String {
        date.formatted(.dateTime.month(.abbreviated).year().locale(L10n.locale))
    }
}

/// Settings → the Aurin Pro row, under its title: the 12 payments as dots
/// (this month's larger), "Měsíc 4 z 12" and the next payment.
struct ProHubTimeline: View {
    let payments: ProStore.Payments
    var calendar: Calendar = .current

    var body: some View {
        let total = max(1, payments.total), number = min(max(1, payments.number), total)
        let renews = calendar.date(byAdding: .month, value: total, to: PaymentDots.firstMonth(payments, calendar: calendar)) ?? payments.ends
        // The next payment, as Aurin Pro's page says it (606: "Renews Sep 22,
        // 2027" here beside "Next payment Nov 22" there read as two dates);
        // the 12 months' renewal only after the last payment.
        let renewal = payments.next.map { L10n.f("Další platba %@", PaywallView.dayMonth($0)) }
            ?? L10n.f("Obnoví se %@", DateFormatters.make("yMMMd", locale: L10n.locale, template: true).string(from: renews))
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 0) {
                ForEach(1...total, id: \.self) { i in
                    if i > 1 {
                        Rectangle().fill(i <= number ? Palette.proGold : Palette.hairline).frame(height: 2)
                    }
                    Circle().fill(i <= number ? Palette.proGold : Palette.faint)
                        .frame(width: i == number ? 14 : 6, height: i == number ? 14 : 6)
                        .overlay { if i == number { Circle().stroke(Palette.proGold.opacity(0.3), lineWidth: 4) } }
                }
            }
            .frame(height: 18)
            HStack {
                Text(verbatim: L10n.f("Měsíc %lld z %lld", number, total)).font(.caption.weight(.semibold)).foregroundStyle(Palette.ink)
                Spacer()
                Text(verbatim: renewal).font(.caption).foregroundStyle(Palette.muted)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.f("Měsíc %lld z %lld", number, total) + ", " + renewal)
    }
}

/// The extra coach messages: how many are left (they never expire), the week
/// running low above them, and the way to more.
struct ExtraMessagesCard: View {
    let allowance: CoachAllowance
    let onSale: Bool
    let more: () -> Void

    var body: some View {
        let extra = allowance.extra ?? 0
        VStack(alignment: .leading, spacing: 10) {
            if allowance.near, let line = allowance.settingsLine {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Circle().fill(ProLook.amber).frame(width: 7, height: 7)
                    Text(verbatim: line.replacingOccurrences(of: "\n", with: " ")).font(.footnote).foregroundStyle(ProLook.amber)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Rectangle().fill(ProLook.line).frame(height: 1)
            }
            Text("ZPRÁVY KOUČOVI NAVÍC").scaledFont(11, weight: .semibold, cap: .denseCap).foregroundStyle(ProLook.faint)
            if extra > 0 {
                (Text(verbatim: "\(extra) ").font(Typo.number(36)).foregroundColor(ProLook.ink)
                 + Text("zbývá, nepropadnou").font(.subheadline).foregroundColor(ProLook.muted))
            } else {
                Text("Zatím žádné").font(Typo.heading(28)).foregroundStyle(ProLook.ink)
            }
            Text("Použijí se, až dojdou zprávy na tento týden.").font(.footnote).foregroundStyle(ProLook.muted)
                .fixedSize(horizontal: false, vertical: true)
            if onSale {
                Button(action: more) {
                    Text("Získat další zprávy").font(Typo.bodyStrong).foregroundStyle(ProLook.violet)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(ProLook.lavender, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 4)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ProLook.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(ProLook.lavender.opacity(0.35)))
    }
}

// MARK: - More coach messages

/// The packs page without loading: what is left, the two packs, the purchases.
struct CoachPacksPage: View {
    let left: Int
    let purchases: [CoachPacks.Purchase]
    /// "€3.99" by product id; nil while the App Store has not answered.
    let price: (String) -> String?
    @Binding var chosen: String
    var buying = false
    /// "100 messages added" after a purchase.
    var added: Int?
    var error: String?
    var buy: () -> Void = {}

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Další zprávy koučovi").font(Typo.heading(30)).foregroundStyle(ProLook.ink)
                Text(verbatim: L10n.f("Máš %lld navíc. Nepropadnou.", left)).font(.subheadline).foregroundStyle(ProLook.muted)
                    .padding(.bottom, 6)
                ForEach(ProStore.packIDs, id: \.self) { id in pack(id) }
                Button(action: buy) {
                    Group {
                        if buying { ProgressView().tint(ProLook.violet) } else {
                            Text(verbatim: L10n.f("Koupit %lld zpráv", ProStore.packs[chosen] ?? 0))
                        }
                    }
                    .font(Typo.bodyStrong).foregroundStyle(ProLook.violet)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(ProLook.lavender, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(buying || price(chosen) == nil)
                .padding(.top, 4)
                if let error { Text(error).font(Typo.small).foregroundStyle(ProLook.amber) }
                if !purchases.isEmpty {
                    Text("TVOJE NÁKUPY").scaledFont(11, weight: .semibold, cap: .denseCap).foregroundStyle(ProLook.faint)
                        .padding(.top, 14)
                    VStack(spacing: 0) {
                        ForEach(Array(purchases.enumerated()), id: \.offset) { i, purchase in
                            if i > 0 { Rectangle().fill(ProLook.line).frame(height: 1) }
                            row(purchase)
                        }
                    }
                }
                Text("Jednorázové nákupy přes Apple. Zprávy navíc čerpáš, když máš aktivní Aurin Pro. Patří tomuto účtu a nejdou převést na nový.")
                    .font(.caption).foregroundStyle(ProLook.faint)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 10)
                // Terms and Privacy by the purchase, 44 pt each (review 2026-11-25).
                HStack(spacing: 20) {
                    Link(destination: L10n.legalURL("terms")) {
                        Text("Podmínky užití").font(.caption).foregroundStyle(ProLook.muted).underline()
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }
                    Link(destination: L10n.legalURL("privacy")) {
                        Text("Soukromí").font(.caption).foregroundStyle(ProLook.muted).underline()
                            .frame(minHeight: 44).contentShape(Rectangle())
                    }
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 80)
        }
        .overlay(alignment: .bottom) {
            if let added {
                Label(L10n.f("Přidáno %lld zpráv", added), systemImage: "checkmark")
                    .font(.footnote.weight(.semibold)).foregroundStyle(ProLook.mint)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(ProLook.mint.opacity(0.16), in: Capsule())
                    .overlay(Capsule().stroke(ProLook.mint.opacity(0.4)))
                    .padding(.bottom, 24)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .background { Palette.settingsBackground.ignoresSafeArea() }
    }

    private func pack(_ id: String) -> some View {
        let selected = chosen == id, best = (ProStore.packs[id] ?? 0) >= 100
        return Button { chosen = id } label: {
            HStack(alignment: .firstTextBaseline) {
                (Text(verbatim: "\(ProStore.packs[id] ?? 0) ").font(Typo.number(30)) + Text("zpráv").font(.subheadline))
                Spacer()
                if let price = price(id) { Text(verbatim: price).font(.headline) }
            }
            .foregroundStyle(selected ? ProLook.violet : ProLook.ink)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .background(selected ? ProLook.lavender : ProLook.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(selected ? .clear : ProLook.line))
            .overlay(alignment: .topLeading) {
                if best {
                    Text("NEJVÝHODNĚJŠÍ").scaledFont(11, weight: .bold, cap: .denseCap).foregroundStyle(ProLook.bottom)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(ProLook.mint, in: Capsule())
                        .offset(x: 10, y: -9)
                }
            }
        }
        .buttonStyle(.plain)
        .padding(.top, best ? 6 : 0)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func row(_ purchase: CoachPacks.Purchase) -> some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: L10n.f("+%lld zpráv", purchase.messages)).font(.subheadline).foregroundStyle(purchase.refunded ? ProLook.faint : ProLook.ink)
                    .strikethrough(purchase.refunded)
                Text(verbatim: Self.when(purchase)).font(.caption).foregroundStyle(ProLook.faint)
            }
            Spacer()
            if let price = purchase.price, let currency = purchase.currency {
                Text(price, format: .currency(code: currency).locale(L10n.locale)).font(.subheadline).foregroundStyle(ProLook.muted)
            }
        }
        .padding(.vertical, 12)
    }

    nonisolated(unsafe) private static let iso: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()
    nonisolated(unsafe) private static let plainISO = ISO8601DateFormatter()

    /// "12. 10. 2026", ", Testovací nákup", ", Peníze vráceny".
    static func when(_ purchase: CoachPacks.Purchase) -> String {
        let date = (iso.date(from: purchase.purchasedAt) ?? plainISO.date(from: purchase.purchasedAt))
            .map { $0.formatted(.dateTime.day().month(.abbreviated).year().locale(L10n.locale)) } ?? String(purchase.purchasedAt.prefix(10))
        if purchase.refunded { return date + ", " + L10n.tr("Peníze vráceny") }
        if !purchase.counted { return date + ", " + L10n.tr("Testovací nákup") }
        return date
    }
}

/// Settings → Aurin Pro → Získat další zprávy, and the coach's "Získat další":
/// buys a pack through the App Store and shows what the server has.
struct CoachPacksView: View {
    @Environment(AppModel.self) private var model
    @State private var packs: CoachPacks?
    @State private var chosen = ProStore.packIDs.last ?? ""
    @State private var buying = false
    @State private var added: Int?
    @State private var error: String?
    private let store = ProStore.shared

    var body: some View {
        CoachPacksPage(left: packs?.left ?? 0, purchases: packs?.purchases ?? [], price: { store.price($0) },
                       chosen: $chosen, buying: buying, added: added, error: error, buy: { Task { await buy() } })
            .navigationTitle(L10n.tr("Aurin Pro"))
            .navigationBarTitleDisplayMode(.inline)
            .task { await load() }
            .onAppear { ScreenTrail.visit("page/Další zprávy koučovi") }
    }

    private func load() async {
        await store.load()
        guard !model.demo else { return }
        do { packs = try await model.api.coachPacks(); error = nil } catch { self.error = error.localizedDescription }
    }

    private func buy() async {
        buying = true
        defer { buying = false }
        do {
            guard let messages = ProStore.packs[chosen], try await store.buyPack(chosen) != nil else { return }
            if !model.demo { packs = try? await model.api.coachPacks() }
            error = nil
            withMotion { added = messages }
            try? await Task.sleep(for: .seconds(3))
            withMotion { added = nil }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Manage Subscription without Pro (the Pro concept, layout Q+ Petr chose on
/// 14 Nov 2026) in the app's own look: one screen, what Aurin Free has as a
/// grid, then the gold card with what Pro adds. Only its first row, "Upgrade
/// to Aurin Pro", opens the offer (Petr: the whole card caused miss-taps).
/// The promo code and restore at its foot (StoreLinks).
struct ManageFreePage: View {
    var error: String?
    var goPro: () -> Void = {}
    var redeem: () -> Void = {}
    var restore: () -> Void = {}

    /// The icon in the asset catalog (ProIcon-…) and the name.
    static let free: [(String, String)] = [
        ("readiness", "Připravenost"), ("sleep", "Spánek"), ("fitness", "Kondice"), ("health", "Zdraví"),
        ("workouts", "Tréninky"), ("foodlog", "Jídelníček"), ("journal", "Deník"), ("cycle", "Cyklus")
    ]
    static let pro: [(String, String)] = [
        ("intelligence", "Aurin Coach"), ("plans", "Adaptivní plány tréninku"), ("nutrition", "Chytrý zápis jídla"),
        ("insights", "Kouč u tvých čísel"), ("age", "Aurin Age"), ("gym", "Tréninky pro tvoji posilovnu")
    ]

    /// Where the gold card, its words and the coach's icon stand, for the way into the offer.
    @State private var cardFrame = FrameBox()
    @State private var labelFrame = FrameBox()
    @State private var iconFrame = FrameBox()
    @State private var spots = ProEntrySpots.shared

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                ProFreeGrid(title: "Aurin Free", subtitle: "Používáš verzi zdarma.").modifier(LeavesUp(index: 0, leaving: spots.leaving))
                proCard
                Link(destination: L10n.legalURL("terms")) {
                    Text("Podmínky a ceny").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(minHeight: 44)
                }
                .modifier(LeavesUp(index: 1, leaving: spots.leaving))
                StoreLinks(redeem: redeem, restore: restore).modifier(LeavesUp(index: 2, leaving: spots.leaving))
                if let error { Text(error).font(Typo.small).foregroundStyle(Palette.rust) }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 40)
        }
        .background { Palette.settingsBackground.ignoresSafeArea() }
    }

    /// The way into the offer (Pro concept v29, from Manage Subscription): the
    /// gold card's outline becomes the phone's frame, its words break into grains
    /// and the coach's icon flies up into the phone.
    private func upgrade() {
        ProEntrySpots.shared.ask(ProEntry(kind: .manage, outline: cardFrame.rect, radius: 20, outlineColor: Palette.proGold, outlineWidth: 1.5,
                                          caption: ProCaption(text: L10n.tr("Přejít na Aurin Pro"), frame: labelFrame.rect, font: .headline,
                                                              color: Palette.proGold, alignment: .leading),
                                          icon: iconFrame.rect))
        goPro()
    }

    private var proCard: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        let leaving = spots.leaving
        return VStack(alignment: .leading, spacing: 0) {
            Button(action: upgrade) {
                HStack(spacing: 8) {
                    Image(systemName: "lock.fill").scaledFont(13, weight: .semibold).accessibilityHidden(true)
                    Text("Přejít na Aurin Pro").font(.headline)
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { labelFrame.rect = $0 }
                    Spacer()
                    Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).accessibilityHidden(true)
                }
                .foregroundStyle(Palette.proGold)
                .frame(minHeight: 52)
                .contentShape(Rectangle())
                // Its words leave as grains (from 120 ms).
                .opacity(leaving ? 0 : 1)
                .animation(leaving ? .linear(duration: 0.14).delay(0.12) : nil, value: leaving)
            }
            .buttonStyle(.plain)
            ForEach(Array(Self.pro.enumerated()), id: \.element.0) { index, item in
                let icon = item.0, name = item.1
                Divider().overlay(Palette.hairline)
                HStack(spacing: 12) {
                    ProIcon(name: icon, size: 38).padding(.leading, -4)
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { if index == 0 { iconFrame.rect = $0 } }
                        // The coach's icon flies (its copy): this one goes at once.
                        .opacity(leaving && index == 0 ? 0 : 1)
                    Text(verbatim: L10n.tr(name)).font(.callout.weight(.semibold)).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 46)
                .accessibilityElement(children: .combine)
                .accessibilityLabel(L10n.tr(name) + ", " + L10n.tr("v Aurin Pro"))
                // The rows go down, the last first (180 ms, 30 ms apart).
                .opacity(leaving ? 0 : 1).offset(y: leaving ? 10 : 0)
                .animation(leaving ? .easeIn(duration: 0.18).delay(0.06 + Double(Self.pro.count - 1 - index) * 0.03) : nil, value: leaving)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 4)
        .background(Palette.card.opacity(leaving ? 0 : 1), in: shape)
        .overlay(shape.strokeBorder(Palette.proGold, lineWidth: 1.5).opacity(leaving ? 0 : 1))
        .animation(leaving ? .linear(duration: 0.12).delay(0.1) : nil, value: leaving)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { cardFrame.rect = $0 }
    }
}

/// The page's other parts leave upwards one after another as the offer comes
/// in (Pro concept v29: 280 ms, 40 ms apart).
struct LeavesUp: ViewModifier {
    let index: Int
    let leaving: Bool

    func body(content: Content) -> some View {
        content
            .opacity(leaving ? 0 : 1)
            .offset(y: leaving ? -12 : 0)
            .scaleEffect(leaving ? 0.97 : 1)
            .animation(leaving ? .easeIn(duration: 0.28).delay(Double(index) * 0.04) : nil, value: leaving)
    }
}

/// What everyone has, two columns of icons: "Aurin Free" without Pro, "Also in Aurin" with it.
struct ProFreeGrid: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let title: String
    var subtitle: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: L10n.tr(title)).font(.headline).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            if let subtitle {
                Text(verbatim: L10n.tr(subtitle)).font(Typo.caption).foregroundStyle(Palette.muted).padding(.top, 2)
            }
            Divider().overlay(Palette.hairline).padding(.top, 12).padding(.bottom, 4)
            // One column at the accessibility sizes, where Czech names no longer fit two.
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .leading), count: typeSize.isAccessibilitySize ? 1 : 2), spacing: 0) {
                ForEach(ManageFreePage.free, id: \.0) { icon, name in
                    HStack(spacing: 8) {
                        ProIcon(name: icon, size: 32)
                        Text(verbatim: L10n.tr(name)).font(.subheadline.weight(.medium)).foregroundStyle(Palette.ink)
                            .lineLimit(2).minimumScaleFactor(0.85)
                    }
                    .frame(minHeight: 40)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 20)
    }
}

/// A feature's drawn glass icon from the Pro concept (ProIcon-… in the asset
/// catalog, light and dark); decoration, so VoiceOver reads only the name.
struct ProIcon: View {
    let name: String
    var size: CGFloat = 32

    var body: some View {
        Image("ProIcon-" + name).resizable().scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// The promo code and restore as plain links at the foot of the page, where
/// one finds them without a ⋯ menu (UX review 2026-12-10, point 10).
struct StoreLinks: View {
    var redeem: () -> Void
    var restore: () -> Void

    var body: some View {
        HStack(spacing: 22) {
            Button(action: redeem) { Text("Uplatnit promo kód").frame(minHeight: 44).contentShape(Rectangle()) }
            Button(action: restore) { Text("Obnovit nákup").frame(minHeight: 44).contentShape(Rectangle()) }
        }
        .font(Typo.small.weight(.semibold)).foregroundStyle(Palette.muted).buttonStyle(.plain)
    }
}
