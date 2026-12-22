import SwiftUI

// One coach card on Today (Petr, 2026-11-02): the check-in, the review after a
// workout, the week check, the threshold test and the plan's proposal used to
// be five cards one under another. Now "Coach, 3 things today": the most
// important one open at the top, the others as rows. A tap opens a row in the
// card with the same texts and buttons; a thing answered goes and the next
// one moves up. A number (FTP) still changes only with Uložit.

/// What the coach asks on Today, loaded by CoachThingsCard and changed by the
/// answers in it.
@MainActor @Observable
final class CoachThings {
    var advice: CoachCheckIn.Advice?
    var revision: WeekRevision?
    var check: WeekCheck?
    var threshold: ThresholdCheck?
    /// The check-in, the review and the week check still on their way: the
    /// threshold check, the least urgent, asks after them.
    var asking = 3
    /// Shown from the phone's copy of today until the server answers: read
    /// only, its buttons wait for the fresh answer, so a thing decided
    /// elsewhere can't be applied again (Petr 2026-12-10: nothing waits).
    var stale: Set<String> = []

    /// Today's answer of a thing on the phone: "things-week-check-2026-12-10".
    nonisolated static func key(_ thing: String) -> String { SnapshotCache.dayKey("things-" + thing, AppModel.localDate(Date())) }
    nonisolated static func saved<T: Decodable>(_ type: T.Type, _ thing: String) -> T? { SnapshotCache.load(type, key: key(thing))?.value }

    /// The phone's copies at once, each marked stale until its answer comes.
    func showSaved() {
        if advice == nil, let r = Self.saved(CoachCheckIn.self, "check-in")?.advice { advice = r; stale.insert("check-in") }
        if revision == nil, let r = Self.saved(WeekRevisionResponse.self, "revision")?.revision, r.status != "applied" { revision = r; stale.insert("revision") }
        if check == nil, let r = Self.saved(WeekCheckResponse.self, "week-check")?.check, r.status != "applied" { check = r; stale.insert("week-check") }
        if threshold == nil, let r = Self.saved(ThresholdCheck.self, "threshold") {
            threshold = r
            for entry in ThresholdCheckCard.entries(r) { stale.insert("threshold." + entry.sport) }
        }
    }

    /// How long an answered thing shows its confirmation ("Upraveno i v
    /// kalendáři") before it goes and the next one moves up.
    static let settleDelay: Duration = .seconds(2.5)
}

/// A card's content as it is, or (plain) the same stack without the card, for
/// a thing inside the coach's card.
struct MaybeCard<Content: View>: View {
    var plain: Bool
    @ViewBuilder var content: Content

    var body: some View {
        if plain {
            VStack(alignment: .leading, spacing: 12) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Card { content }
        }
    }
}

struct CoachThingsCard: View {
    @Environment(AppModel.self) private var model
    /// The plan's question (a missed session, last week again), from Today's snapshot.
    let proposal: TodaySnapshot.PlanProposal?
    var openCoach: () -> Void = {}
    /// The gap above the card, only while it shows.
    var top: CGFloat = 0
    /// Inside the main Coach card on Today (Petr 2026-11-24, one coach card):
    /// no card and no header of its own, a lone thing open, several as rows.
    var plain = false
    @State private var things = CoachThings()
    /// The thing opened by a tap; nil (or a thing gone) shows the first one open.
    @State private var open: String?
    /// Plain: the lone open thing closed by a tap stays a row.
    @State private var closed = false
    @ScaledMetric(relativeTo: .caption) private var labelWidth: CGFloat = 104

    struct Item: Identifiable {
        let id: String
        /// The row's small label: "Check-in", "This week", "FTP".
        let label: String
        /// The row's one line.
        let summary: String
        let content: AnyView
    }

    var body: some View {
        let items = self.items
        // A stack, not a Group: on an empty Group the tasks never run.
        VStack(spacing: 0) {
            if !items.isEmpty && plain {
                let opened = items.first(where: { $0.id == open })?.id ?? (items.count == 1 && !closed ? items[0].id : nil)
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(items) { item in
                        if item.id == opened { expanded(item) } else { row(item) }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                // The gap under the Coach card's rows only while a thing shows.
                .padding(.top, 14)
            } else if !items.isEmpty {
                Card {
                    header(count: items.count)
                    if let opened = items.first(where: { $0.id == open }) {
                        ForEach(items) { item in
                            if item.id == opened.id { expanded(item) } else { row(item) }
                        }
                    } else {
                        items[0].content
                        ForEach(items.dropFirst()) { row($0) }
                    }
                }
                .padding(.top, top)
            }
        }
        // Each asks the server on its own, so a slow one does not hold the others,
        // once Today has come: they all read one database and would queue behind it.
        .task {
            guard !model.demo else { things.advice = DemoData.easierDay; return }
            things.showSaved()
            await model.afterTodayLoads()
            // A failed call keeps the phone's copy, still read only.
            do { things.advice = try await model.api.coachCheckIn(); things.stale.remove("check-in") }
            catch { if !things.stale.contains("check-in") { things.advice = nil } }
            things.asking -= 1
        }
        .task {
            guard !model.demo else { return }
            await model.afterTodayLoads()
            // One decided earlier showed its confirmation then; only an open one comes back.
            do {
                let revision = try await model.api.weekRevision()
                things.revision = revision?.status == "applied" ? nil : revision
                things.stale.remove("revision")
            } catch {}
            things.asking -= 1
        }
        .task {
            guard !model.demo else { return }
            await model.afterTodayLoads()
            do {
                let check = try await model.api.weekCheck()
                things.check = check?.status == "applied" ? nil : check
                things.stale.remove("week-check")
            } catch {}
            things.asking -= 1
        }
        .task {
            guard !model.demo else { return }
            await model.afterTodayLoads()
            await model.loadWeekRecalc()
        }
        .task {
            guard !model.demo else { return }
            if let kept = ThresholdCheckMemory.kept, Date().timeIntervalSince(kept.at) < 15 * 60 {
                things.threshold = kept.check
                things.stale = things.stale.filter { !$0.hasPrefix("threshold.") }
                return
            }
            await model.afterTodayLoads()
            // After the other three, but not more than 10 s after them.
            for _ in 0..<40 where things.asking > 0 {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled else { return }
            }
            guard let fresh = try? await model.api.thresholdCheck() else { return }
            things.threshold = fresh
            things.stale = things.stale.filter { !$0.hasPrefix("threshold.") }
            ThresholdCheckMemory.kept = (fresh, Date())
        }
    }

    /// In the order they matter: the body first, then the workout just done,
    /// the week's calendar, the threshold and the plan.
    private var items: [Item] {
        var out: [Item] = []
        if things.advice != nil {
            let summary = things.advice?.headline ?? things.advice?.message ?? things.advice?.reasons?.first ?? ""
            out.append(Item(id: "check-in", label: L10n.tr("Kouč se ptá"), summary: summary,
                            content: live("check-in", CoachCheckInCard(things: things, openCoach: openCoach))))
        }
        if let revision = things.revision, let summary = revision.summary {
            out.append(Item(id: "revision", label: L10n.tr("Po tréninku"), summary: summary,
                            content: live("revision", WeekRevisionCard(things: things))))
        }
        if let check = things.check, !(check.changes ?? []).isEmpty {
            out.append(Item(id: "week-check", label: L10n.tr("Tento týden"), summary: check.summary ?? L10n.tr("Kontrola týdne"),
                            content: live("week-check", WeekCheckCard(things: things))))
        }
        if let recalc = model.weekRecalc {
            out.append(Item(id: "week-recalc", label: L10n.tr("Vynechané tréninky"), summary: recalc.headline,
                            content: AnyView(WeekRecalcCard(recalc: recalc, plain: true))))
        }
        for entry in ThresholdCheckCard.entries(things.threshold) {
            let card = ThresholdCheckCard(entry: entry, things: things)
            let summary = card.summary
            // A result with no value has nothing to save (the card showed nothing for it).
            guard !summary.isEmpty else { continue }
            // By sport: an opened FTP stays open from the offer to the planned test and its result.
            out.append(Item(id: "threshold." + entry.sport, label: card.label, summary: summary, content: live("threshold." + entry.sport, card)))
        }
        if let proposal {
            out.append(Item(id: "plan", label: L10n.tr("Plán"), summary: proposal.text,
                            content: AnyView(PlanProposalCard(proposal: proposal, plain: true).id(proposal.type + proposal.text))))
        }
        return out
    }

    /// A thing from the phone's copy: shown, its buttons off until the fresh answer.
    private func live(_ id: String, _ view: some View) -> AnyView {
        AnyView(view.disabled(things.stale.contains(id)))
    }

    private func header(count: Int) -> some View {
        let title = count > 1 ? L10n.tr("Kouč") + ", " + L10n.plural("%lld věcí dnes", count) : L10n.tr("Kouč")
        // As the main Coach card's header (CoachTextCard): Two lights, sentence case, ink.
        return HStack(spacing: 8) {
            TwoLights(size: 18, live: false).accessibilityHidden(true)
            Text(verbatim: title).font(Typo.bodyStrong)
        }
        .foregroundStyle(Palette.ink)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    private func caps(_ text: String) -> Text {
        Text(verbatim: text.uppercased(with: Fmt.locale)).font(.caption.weight(.medium)).tracking(1.2)
    }

    /// A closed thing: its label and one line; a tap opens it here.
    private func row(_ item: Item) -> some View {
        Button { withMotion(.snappy) { open = item.id } } label: {
            HStack(alignment: .center, spacing: 12) {
                // Always as tall as its text: squeezed to one line, "Threshold pace" lost its end.
                caps(item.label).foregroundStyle(Palette.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(width: labelWidth, alignment: .leading)
                Text(verbatim: item.summary).font(Typo.body).foregroundStyle(Palette.ink)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Palette.faint)
            }
            .padding(.top, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text(verbatim: L10n.tr("Rozbalit")))
    }

    /// An opened thing: its label (a tap closes it) and the whole content.
    private func expanded(_ item: Item) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { withMotion(.snappy) { open = nil; closed = true } } label: {
                HStack {
                    caps(item.label).foregroundStyle(Palette.ink)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.up").font(.footnote.weight(.semibold)).foregroundStyle(Palette.muted)
                }
                .padding(.top, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(Text(verbatim: L10n.tr("Sbalit")))
            item.content
        }
        .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
    }
}
