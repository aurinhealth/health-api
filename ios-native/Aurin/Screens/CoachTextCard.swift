import StoreKit
import SwiftUI

// The coach's sentence on Today, Training and Food (GET /app/api/coach-text,
// src/screen-texts.js): a short text the AI wrote from the screen's own data
// once a day, the numbers it leaned on as chips, and "Proč?" with the data it
// used. Without AI (no consent, no subscription, the AI failed) the screen's
// rule-based text shows in the same card; without one the card is not shown.
// The chevron folds it to one line, per screen; Nastavení → Kouč na obrazovkách
// turns it off on a screen, which then does not ask for the text at all.

/// Where the coach's card shows (Nastavení → Kouč na obrazovkách). Živiny follow Jídlo.
enum CoachTextPlaces {
    static let screens = [("today", "Dnes"), ("training", "Trénink"), ("food", "Jídlo")]

    static func shownKey(_ screen: String) -> String {
        "coach-text-shown-" + (screen == "nutrients" ? "food" : screen)
    }

    /// A new key (TestFlight 604.1): the card starts open as in the concept,
    /// also for those who folded it on the old card.
    static func foldedKey(_ screen: String) -> String { "coach-text-folded2-" + screen }
}

/// Today's rule-based card (617 #17, p6, as src/screen-texts.js todayFallback):
/// one reason and one piece of advice, the day's numbers only under "Proč?"
/// and in the dials. The coach's recommendation reads "Reason. Advice." or
/// "Reason: advice": the last sentence is the advice in green, what is before
/// it (or before its colon) the reason. A one-sentence recommendation without
/// a colon gets the first fact as its reason; the fact list is not shown.
enum TodayCoachWords {
    static func split(_ summary: TodaySnapshot.Summary?) -> (text: String?, advice: String?) {
        let rec = sentences(summary?.recommendation)
        let first = sentences(summary?.text).first
        guard let last = rec.last else { return (first, nil) }
        if rec.count > 1 { return (rec.dropLast().joined(separator: " "), last) }
        guard let colon = last.range(of: ": ") else { return (first, last) }
        let advice = String(last[colon.upperBound...])
        return (String(last[..<colon.lowerBound]) + ".", advice.prefix(1).uppercased() + advice.dropFirst())
    }

    /// Sentences split after ".", "!" or "?" and a space, so "4.5 km" stays whole.
    static func sentences(_ text: String?) -> [String] {
        guard let text = text?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return [] }
        var out: [String] = [], current = ""
        var previous: Character?
        for ch in text {
            if ch.isWhitespace, let p = previous, ".!?".contains(p) {
                if !current.isEmpty { out.append(current) }
                current = ""
            } else if !(ch.isWhitespace && current.isEmpty) {
                current.append(ch)
            }
            previous = ch
        }
        if !current.isEmpty { out.append(current) }
        return out
    }
}

/// The answers of this launch, so switching tabs does not ask again.
@MainActor
enum CoachTextMemory {
    static var values: [String: (text: CoachText, at: Date, revision: Int)] = [:] {
        // Not back to unknown while a new text is being written.
        didSet { if let today { AIUse.shared.allowed = today.reason != "consent" } }
    }

    private static var today: CoachText? { values["today|" + AppModel.localDate(Date())]?.text }
}

/// Whether the AI may see the day, as Today's coach text last answered: nil
/// until it did (the coach off on Today, no signal), so nothing claims the
/// coach knows an answer the consent keeps from it.
@MainActor @Observable
final class AIUse {
    static let shared = AIUse()
    var allowed: Bool?
}

/// "Why?" on Today's coach card, the same with Aurin Pro and without it: the
/// main reason in one sentence (src/today-why.js) and at most four numbers
/// behind it, from the Today already on the screen.
struct TodayWhy: Equatable {
    let reason: String
    let rows: [CoachText.Basis]

    /// Nil without a reason: another day, no score yet or an older server.
    init?(_ today: TodaySnapshot) {
        guard let reason = today.why?.nilIfBlank else { return nil }
        self.reason = reason
        var rows: [CoachText.Basis] = []
        if let value = today.hrv?.value {
            rows.append(.init(label: "HRV", value: Self.against(value, today.hrv?.baseline, unit: "\u{00A0}ms")))
        }
        // Not twice: a short night is already in the sentence with its numbers.
        if let minutes = today.sleep?.minutes {
            let length = Fmt.duration(Int(minutes.rounded()))
            if !reason.replacingOccurrences(of: "\u{00A0}", with: " ").contains(length.replacingOccurrences(of: "\u{00A0}", with: " ")) {
                let need = today.sleep?.need.map { Fmt.duration(Int($0)) }
                rows.append(.init(label: L10n.tr("Spánek"), value: need.map { L10n.f("%@ z potřebných %@", length, $0) } ?? length))
            }
        }
        if let value = today.restingHR?.value {
            rows.append(.init(label: L10n.tr("Klidový tep"), value: Self.against(value, today.restingHR?.baseline, unit: "")))
        }
        if let planned = today.strain.planned {
            rows.append(.init(label: L10n.tr("Plánovaná námaha"), value: Fmt.decimal(planned)))
        }
        self.rows = Array(rows.prefix(4))
    }

    private static func against(_ value: Double, _ usual: Double?, unit: String) -> String {
        guard let usual else { return Fmt.int(value) + unit }
        return L10n.f("%@, obvykle %@", Fmt.int(value) + unit, Fmt.int(usual) + unit)
    }
}

/// The row "Why?" of Today's coach card that opens in place: the reason, then the numbers.
struct TodayWhyRow: View {
    let why: TodayWhy
    @State var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button {
                withMotion(.easeInOut(duration: 0.2)) { open.toggle() }
            } label: {
                HStack(spacing: 6) {
                    Text("Proč?").font(Typo.bodyStrong)
                    Spacer(minLength: 8)
                    if open {
                        Text("Skrýt").font(Typo.caption.weight(.semibold))
                    } else {
                        Image(systemName: "chevron.down").scaledFont(12, weight: .semibold).accessibilityHidden(true)
                    }
                }
                .foregroundStyle(Palette.green)
                // 44 pt to tap, laid out as the row's own height.
                .frame(minHeight: 44).contentShape(Rectangle()).padding(.vertical, -11)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text("Proč?"))
            .accessibilityHint(Text(verbatim: L10n.tr(open ? "Sbalit" : "Rozbalit")))
            .accessibilityIdentifier("coach-text.why")

            if open {
                VStack(alignment: .leading, spacing: 10) {
                    Text(verbatim: why.reason).font(Typo.body).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(why.rows, id: \.self) { row in
                        Divider().overlay(Palette.hairline)
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text(verbatim: row.label).font(Typo.caption).foregroundStyle(Palette.muted)
                            Spacer(minLength: 8)
                            Text(verbatim: row.value).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink)
                                .multilineTextAlignment(.trailing)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .transition(.opacity)
            }
        }
    }
}

struct CoachTextCard: View {
    @Environment(AppModel.self) private var model
    /// "today", "training" or "food".
    let screen: String
    var fallbackText: String? = nil
    var fallbackAdvice: String? = nil
    /// Only today's screen asks for the AI text; an earlier day keeps its rule-based one.
    var live = true
    /// Today's recovery tip under the sentence (RecoveryTipRows); it shows the card on its own too,
    /// also when the coach is off on Dnes.
    var tip: AnyView? = nil
    /// Words the day needs said instead of the coach's text (a missed key workout,
    /// MissedWorkoutBlock): the sentence and the green one.
    var pinned: (String, String)? = nil
    /// Why today's advice, for everyone; nil elsewhere and from an older server.
    var why: TodayWhy? = nil
    /// "Why?" under the tip: next week's proposal comes right after the sentence.
    var whyLast = false

    @Environment(\.tabActions) private var actions
    @State private var loaded: CoachText?
    @State private var showWhy = false
    /// The free week's line: the App Store's page of the subscription.
    @State private var manageSubscription = false
    @AppStorage private var shown: Bool
    @AppStorage private var folded: Bool

    init(screen: String, fallbackText: String? = nil, fallbackAdvice: String? = nil, live: Bool = true, tip: AnyView? = nil, pinned: (String, String)? = nil, why: TodayWhy? = nil, whyLast: Bool = false) {
        self.whyLast = whyLast
        self.pinned = pinned
        self.why = why
        self.screen = screen
        self.fallbackText = fallbackText
        self.fallbackAdvice = fallbackAdvice
        self.live = live
        self.tip = tip
        self._shown = AppStorage(wrappedValue: true, CoachTextPlaces.shownKey(screen))
        self._folded = AppStorage(wrappedValue: false, CoachTextPlaces.foldedKey(screen))
    }

    private var ai: CoachText? { shown && live && (loaded?.isAI ?? false) ? loaded : nil }
    private var text: String? { shown ? pinned?.0 ?? ai?.text ?? fallbackText?.nilIfBlank : nil }
    private var advice: String? { !shown ? nil : pinned != nil ? pinned?.1.nilIfBlank : ai != nil ? ai?.advice?.nilIfBlank : fallbackAdvice?.nilIfBlank }
    /// Today audit 40, on Today only: without Aurin Pro (the paywall on) the
    /// rule-based text says where the coach's personal word is; in the last two
    /// days of a free week that nothing follows, when it ends. Nothing blurred
    /// or greyed out. A tap opens the plans (Paywall), in the free week the
    /// App Store's own subscription page (it is bought already). Not once this
    /// Apple ID has Pro, before the server heard of the purchase.
    private var proLine: String? {
        guard screen == "today", shown, live, !model.demo else { return nil }
        if loaded?.reason == "pro", !ProStore.shared.entitled, !model.proBannerShown { return L10n.tr("Osobní rada kouče je v Aurin Pro") }
        if loaded?.paywall == true, ai != nil, let end = ProStore.shared.freeWeekEnding() {
            return L10n.f("Zkušební týden končí %@. Pak je osobní rada kouče v Aurin Pro.", Fmt.dayMonth(AppModel.localDate(end)))
        }
        return nil
    }
    private var chips: [String] { shown && live && !folded && pinned == nil ? (loaded?.chips ?? []) : [] }
    /// An older server sends no reason: the numbers of the AI's text, as before.
    private var basis: [CoachText.Basis] { why == nil && shown && live && !folded && pinned == nil ? (loaded?.basis ?? []) : [] }

    var body: some View {
        // A stack, not a Group: on an empty Group the task never runs.
        VStack(spacing: 0) {
            if text != nil || advice != nil || tip != nil || proLine != nil {
                card
            }
        }
        .task(id: live && shown ? memoryKey + "|" + String(model.dataRevision) : "") { await load() }
        // What Today's card says goes to the Coach widget too (widgets concept v3).
        .onChange(of: widgetCoach, initial: true) { _, coach in
            if let coach { WidgetBridge.update(coach: coach) }
        }
    }

    @ViewBuilder private var whyRow: some View {
        if let why, shown, !folded, text != nil || advice != nil {
            Divider().overlay(Palette.hairline)
            TodayWhyRow(why: why)
        }
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 12) {
            if text != nil || advice != nil {
                Button { withMotion(.snappy) { folded.toggle() } } label: {
                    // 44 pt to tap, laid out as the header's own height.
                    header(chevron: true).frame(minHeight: 44).contentShape(Rectangle()).padding(.vertical, -11)
                }
                .buttonStyle(.plain)
                // Not "Kouč": that is the button that opens the chat.
                .accessibilityLabel(Text(verbatim: L10n.tr("Rada kouče")))
                .accessibilityIdentifier("coach-text.fold")
                .accessibilityHint(Text(verbatim: L10n.tr(folded ? "Rozbalit" : "Sbalit")))

                if folded {
                    Button { withMotion(.snappy) { folded = false } } label: {
                        sentence
                            .font(Typo.coach(17))
                            .foregroundStyle(Palette.ink)
                            .lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                } else {
                    sentence
                        .font(Typo.coach(21))
                        .foregroundStyle(Palette.ink)
                        .lineSpacing(3)
                        // A safety net only: the server writes two sentences (617 #17, p6).
                        .lineLimit(screen == "today" ? 5 : nil)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
                header(chevron: false)
            }

            if !chips.isEmpty {
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(chips, id: \.self) { chip in
                            Text(verbatim: chip)
                                .font(Typo.caption.weight(.medium))
                                .foregroundStyle(Palette.secondary)
                                .padding(.horizontal, 10)
                                .frame(height: 28)
                                .background(Palette.track, in: Capsule())
                        }
                    }
                }
                .scrollIndicators(.hidden)
            }

            if !whyLast { whyRow }

            if let tip {
                Divider().overlay(Palette.hairline)
                tip
            }

            if whyLast { whyRow }

            if let line = proLine {
                Divider().overlay(Palette.hairline)
                Button { if loaded?.reason == "pro" { Paywall.present(model) } else { manageSubscription = true } } label: {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Image(systemName: "lock.fill").scaledFont(12, weight: .semibold).foregroundStyle(Palette.muted)
                        Text(verbatim: line).font(Typo.body).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
                            .accessibilityHidden(true)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("coach-text.pro")
                .manageSubscriptionsSheet(isPresented: $manageSubscription)
            }

            // "Proč?" only on Today for now: on Training and Food it read as raw data
            // (606: TSS, ISO dates, monotony, a strain target unlike Today's).
            if !basis.isEmpty, screen == "today" {
                Divider().overlay(Palette.hairline)
                Button {
                    withMotion(.easeInOut(duration: 0.2)) { showWhy.toggle() }
                } label: {
                    // No magnifier: a decoration (617 #42).
                    HStack(spacing: 6) {
                        Text("Proč?").font(Typo.body)
                        Spacer()
                        Image(systemName: showWhy ? "chevron.up" : "chevron.down").scaledFont(12, weight: .semibold)
                    }
                    .foregroundStyle(Palette.muted)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(showWhy ? .isSelected : [])

                if showWhy {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(basis, id: \.self) { row in
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(verbatim: row.label).font(Typo.caption).foregroundStyle(Palette.muted)
                                Spacer(minLength: 8)
                                Text(verbatim: row.value).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink)
                                    .multilineTextAlignment(.trailing)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                        // No note under the numbers, for the AI's text or the app's own
                        // (Petr 2026-11-04: the AI consent says it, and it only takes space).
                    }
                    .transition(.opacity)
                }
            }

            // "Ask Coach" under the coach's word (consistency point 4), the same on every tab.
            if text != nil || advice != nil {
                CoachActionRow(action: actions.coach).padding(.bottom, -10)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
        .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
    }

    /// A fresh text over one already shown fades in (show); anything else at
    /// once. Not an implicit animation on the card: that also slid the card
    /// itself when Today was laid out in the same moment, the Coach card
    /// gliding down over the dials right after the setup (TF 678 check).
    private func show(_ value: CoachText) {
        if loaded?.isAI == true, loaded?.text != value.text {
            withMotion(.easeInOut(duration: 0.25)) { loaded = value }
        } else {
            loaded = value
        }
    }

    /// The coach's symbol (Two lights) and "Kouč" in ink, no purple (redesign
    /// D, concept a-hlavni point 5), the time the AI wrote it and the chevron.
    private func header(chevron: Bool) -> some View {
        HStack(spacing: 8) {
            TwoLights(size: 18, live: false).accessibilityHidden(true)
            Text("Kouč").font(Typo.bodyStrong)
            Spacer(minLength: 8)
            if pinned == nil, let time = ai?.time {
                Text(verbatim: L10n.f("dnes %@", ClockText.format(time))).font(Typo.caption).foregroundStyle(Palette.faint)
            }
            if chevron {
                Image(systemName: "chevron.up").font(.footnote.weight(.semibold)).foregroundStyle(Palette.muted)
                    .rotationEffect(.degrees(folded ? 180 : 0))
            }
        }
        .foregroundStyle(Palette.ink)
    }

    /// The text, then the advice in green italics.
    private var sentence: Text {
        var out = Text(verbatim: text ?? "")
        if let advice {
            out = out + Text(verbatim: text == nil ? "" : " ") + Text(verbatim: advice).font(Typo.sentenceItalic(folded ? 17 : 21)).foregroundColor(Palette.green)
        }
        return out
    }

    /// Today's card for the Coach widget: the same sentence and advice; without
    /// Aurin Pro (the paywall on) the widget shows the free Today card.
    private var widgetCoach: WidgetCoach? {
        guard screen == "today", live, !model.demo, text != nil || advice != nil || loaded?.reason == "pro" else { return nil }
        return WidgetCoach(date: AppModel.localDate(Date()), text: text, advice: advice,
                           free: loaded?.reason == "pro" && !ProStore.shared.entitled)
    }

    private var memoryKey: String { screen + "|" + AppModel.localDate(Date()) }

    private func load() async {
        guard live, shown, !model.demo else { return }
        let key = memoryKey
        // After a restart: today's text from the phone at once, the fresh one
        // replaces it quietly (Petr 2026-12-10: nothing waits). Revision -1 asks again.
        if CoachTextMemory.values[key] == nil, let saved = SnapshotCache.load(CoachText.self, key: CoachText.cacheKey(screen))?.value {
            loaded = saved
            CoachTextMemory.values[key] = (saved, Date(), -1)
        }
        if screen == "today" { await model.afterTodayLoads() }
        if let kept = CoachTextMemory.values[key] {
            loaded = kept.text
            // Asked again whenever any data changed; the server writes a new
            // text when the change matters and answers from its cache otherwise.
            if kept.revision == model.dataRevision { return }
            // One write reloads Food, Health and Today one after another: ask once, after the last.
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
        }
        do {
            var value = try await model.api.coachText(screen: screen)
            show(value)
            // The AI is still writing (up to ~18 s on the server): asked again every 6 s, at most three times.
            var asked = 0
            while value.writing == true && asked < 3 {
                asked += 1
                try await Task.sleep(for: .seconds(6))
                value = try await model.api.coachText(screen: screen)
                show(value)
            }
            // A text still being written is not kept, and an older one is
            // dropped (it may no longer fit), so the next opening asks again.
            if value.writing == true {
                CoachTextMemory.values[key] = nil
            } else {
                CoachTextMemory.values[key] = (value, Date(), model.dataRevision)
            }
        } catch {
            // The rule-based text stays.
        }
    }
}
