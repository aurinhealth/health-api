import SwiftUI

// The coach's opening as Bevel's (handoff point 1, Petr 2026-11-27): the two
// lights, the date and the day's sentence, topic cards above the field, three
// questions per topic, the Aurin Pro strip without Pro, and the answers from
// the athlete's own data (src/coach-data-answers.js): free, no AI, not counted.

/// A question under a topic. `intent`: the server answers it from data
/// without AI; without one it is a question for the coach (AI).
struct CoachTopicPrompt: Hashable {
    let text: String
    var intent: String? = nil
    var range: String? = nil
}

enum CoachTopic: String, CaseIterable, Identifiable {
    case numbers, plan, age, gym
    var id: String { rawValue }

    /// The approved icons of the Aurin Pro sections (ProIcon-…).
    var icon: String {
        switch self {
        case .numbers: return "insights"
        case .plan: return "plans"
        case .age: return "age"
        case .gym: return "gym"
        }
    }
    var title: String {
        switch self {
        case .numbers: return "Tvoje čísla"
        case .plan: return "Tréninkový plán"
        case .age: return "Aurin Age"
        case .gym: return "Trénink v posilovně"
        }
    }
    var line: String {
        switch self {
        case .numbers: return "Spánek, HRV, trénink"
        case .plan: return "Podle tvého týdne"
        case .age: return "Co ho posouvá"
        case .gym: return "Pro tvoji posilovnu"
        }
    }

    /// The 30-day sleep average needs 10 nights (src/coach-data-answers.js); the
    /// server sends the last 14, none with fewer than two.
    static func enoughNights(_ health: HealthSnapshot) -> Bool {
        (health.sleep.index?.nights.count ?? 0) >= 10
    }

    /// The questions to offer: with the week's messages used up only those answered from data.
    static func offered(_ prompts: [CoachTopicPrompt], usedUp: Bool) -> [CoachTopicPrompt] {
        usedUp ? prompts.filter { $0.intent != nil } : prompts
    }

    /// Three questions, built in the app from the day, never by the AI.
    /// `sport`: the athlete's main endurance sport this week ("ride", "run", "swim").
    /// `sleeps`, `hrv`, `trained`: there is data for the question; "Your numbers"
    /// leaves out the ones that would only answer "Not enough data yet" (audit
    /// K17), and with none left the topic is not offered.
    func prompts(sport: String, weighs: Bool, planned: Bool, sleeps: Bool = true, hrv: Bool = true, trained: Bool = true) -> [CoachTopicPrompt] {
        switch self {
        case .numbers:
            var own: [CoachTopicPrompt] = []
            if sleeps { own.append(CoachTopicPrompt(text: L10n.tr("Kolik jsem v průměru spal za posledních 30 dní?"), intent: "sleep_avg", range: "30d")) }
            if hrv { own.append(CoachTopicPrompt(text: L10n.tr("Jaké mám HRV a klidový tep za posledních 30 dní?"), intent: "hrv_rhr", range: "30d")) }
            if weighs {
                own.append(CoachTopicPrompt(text: L10n.tr("Kolik vážím?"), intent: "weight"))
            } else if trained {
                own.append(CoachTopicPrompt(text: L10n.tr("Kolik jsem tento týden trénoval?"), intent: "training_week"))
            }
            return own
        case .plan:
            let race: String
            switch sport {
            case "run": race = "Sestav mi plán na jarní půlmaraton"
            case "swim": race = "Sestav mi plán na závod na 1 500 m"
            default: race = "Sestav mi plán na jarní gran fondo"
            }
            return [CoachTopicPrompt(text: L10n.tr("Jaký je můj další trénink?"), intent: "next_workout"),
                    planned ? CoachTopicPrompt(text: L10n.tr("Kolik z plánu jsem tento týden splnil?"), intent: "plan_compliance")
                            : CoachTopicPrompt(text: L10n.tr("Kolik jsem tento týden trénoval?"), intent: "training_week"),
                    CoachTopicPrompt(text: L10n.tr(race))]
        case .age:
            return [CoachTopicPrompt(text: L10n.tr("Co nejvíc posune moje Aurin Age?")),
                    CoachTopicPrompt(text: L10n.tr("Jak zlepšit VO2max při mém tréninku?")),
                    CoachTopicPrompt(text: L10n.tr("Kolik kroků denně mi pomůže?"))]
        case .gym:
            return [CoachTopicPrompt(text: L10n.tr("Sestav mi 45minutový trénink celého těla")),
                    CoachTopicPrompt(text: L10n.tr(sport == "run" ? "Posilovna, která pomůže běhu" : sport == "swim" ? "Posilovna, která pomůže plavání" : "Posilovna, která pomůže na kole")),
                    CoachTopicPrompt(text: L10n.tr("Krátký trénink na 30 minut"))]
        }
    }
}

/// The opening without a subject: the two lights overlapping, the date and the day's sentence, centred.
struct CoachDayOpening: View {
    let headline: String?

    var body: some View {
        VStack(spacing: 10) {
            TwoLights(size: 64).padding(.bottom, 12)
            Text(verbatim: Fmt.weekdayDayMonthShort(AppModel.localDate(Date()))).font(Typo.small).foregroundStyle(Palette.muted)
            Group {
                if let headline, !headline.isEmpty {
                    Text(verbatim: headline).font(Typo.heading(30, relativeTo: .title)).foregroundStyle(Palette.ink)
                } else {
                    Text("Co potřebuješ?").font(Typo.sentenceItalic(30, relativeTo: .title)).foregroundStyle(Palette.green)
                }
            }
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 72)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("coach.opening")
    }
}

/// The topic cards in a row above the field (Bevel): icon, name, one line.
struct CoachTopicCards: View {
    var topics = CoachTopic.allCases
    var pick: (CoachTopic) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(topics) { topic in
                    Button { pick(topic) } label: {
                        HStack(spacing: 10) {
                            ProIcon(name: topic.icon, size: 38)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(LocalizedStringKey(topic.title)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                Text(LocalizedStringKey(topic.line)).font(Typo.caption).foregroundStyle(Palette.muted)
                            }
                            .lineLimit(1)
                        }
                        .padding(.leading, 10).padding(.trailing, 16).padding(.vertical, 10)
                        .frame(minHeight: 58)
                        .cardSurface(cornerRadius: 18)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("coach.topic." + topic.rawValue)
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -16)
    }
}

/// A topic's three questions: a tap sends one, the arrow puts it in the field to finish (Bevel);
/// no arrow with the messages used up, when a finished question could not be sent.
struct CoachTopicQuestions: View {
    let prompts: [CoachTopicPrompt]
    var back: () -> Void
    var send: (CoachTopicPrompt) -> Void
    var fill: ((CoachTopicPrompt) -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: back) {
                HStack(spacing: 4) {
                    Image(systemName: "chevron.left").scaledFont(12, weight: .semibold)
                    Text("Zpět")
                }
                .font(Typo.small).foregroundStyle(Palette.muted)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            ForEach(Array(prompts.enumerated()), id: \.element) { i, prompt in
                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                HStack(spacing: 8) {
                    Button { send(prompt) } label: {
                        Text(verbatim: prompt.text).font(.system(size: 15)).foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if let fill {
                        Button { fill(prompt) } label: {
                            Image(systemName: "arrow.down.left").scaledFont(13, weight: .medium).foregroundStyle(Palette.muted)
                                .frame(width: 44, height: 46).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.tr("Vložit do pole"))
                    }
                }
            }
        }
        .padding(.horizontal, 4)
    }
}

/// Above the field without Pro (Bevel's "More from Bevel Intelligence"):
/// "Plans and advice with Aurin Pro", "See", green to gold. No gold dot.
struct CoachProStrip: View {
    var open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 4) {
                Text("Plány a rady s").font(Typo.small).foregroundStyle(Palette.secondary)
                Text(verbatim: "Aurin Pro").font(Typo.sentenceItalic(16, relativeTo: .footnote)).foregroundStyle(Palette.proGold)
                Spacer(minLength: 8)
                Text("Podívat").font(Typo.small.weight(.medium)).foregroundStyle(Palette.ink)
                Image(systemName: "chevron.right").scaledFont(11, weight: .semibold).foregroundStyle(Palette.ink)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .background(LinearGradient(colors: [Palette.green.opacity(0.16), Palette.gold.opacity(0.2)], startPoint: .leading, endPoint: .trailing),
                        in: UnevenRoundedRectangle(topLeadingRadius: 18, topTrailingRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("coach.proStrip")
    }
}

/// An answer from the athlete's own data (no AI, so no AI mark): the
/// number, one sentence, where it is from, and the screen it is from.
struct CoachDataCard: View {
    let card: DataAnswer.Card
    var open: ((AppRoute) -> Void)? = nil

    /// Only where the screen shows the same thing: the metric's page opens on 30 days.
    static func route(_ card: DataAnswer.Card) -> (AppRoute, String)? {
        guard let open = card.open else { return nil }
        if open.route == "sleep" { return (.sleep, L10n.tr("Otevřít Spánek")) }
        if open.route == "weight" { return (.weight, L10n.tr("Otevřít Váhu")) }
        if let metric = open.metric.flatMap(HealthMetric.init(rawValue:)), open.period == "30d" {
            return (.metric(metric), L10n.f("Otevřít %@", L10n.tr(metric.title)))
        }
        return nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Z TVÝCH DAT").font(Typo.tiny.weight(.semibold)).tracking(0.6).foregroundStyle(Palette.muted)
            if let value = card.value {
                Text(verbatim: value).font(Typo.number(40)).foregroundStyle(Palette.ink).padding(.top, 6)
            }
            Text(verbatim: card.sentence).font(Typo.body).foregroundStyle(Palette.secondary)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 6)
            if let source = card.source {
                Text(verbatim: source).font(Typo.caption).foregroundStyle(Palette.muted).padding(.top, 8)
            }
            if let open, let target = Self.route(card) {
                Rectangle().fill(Palette.hairline).frame(height: 1).padding(.top, 12)
                Button { open(target.0) } label: {
                    HStack {
                        Text(verbatim: target.1).font(Typo.body).foregroundStyle(Palette.ink)
                        Spacer()
                        Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.muted)
                    }
                    .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, card.open == nil ? 14 : 2)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 20)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("coach.dataCard")
    }
}

/// The "why" under a data answer: a question for the coach (AI, counted), with Pro's gold dot without Pro.
struct CoachWhyChip: View {
    let text: String
    var proDot = false
    var ask: () -> Void

    var body: some View {
        Button(action: ask) {
            HStack(spacing: 6) {
                Text(verbatim: text).font(.system(size: 15)).foregroundStyle(Palette.ink)
                if proDot { Circle().fill(Palette.gold).frame(width: 6, height: 6).accessibilityHidden(true) }
            }
            .padding(.horizontal, 14).frame(minHeight: 44)
            .overlay(Capsule().strokeBorder(Palette.ink.opacity(0.18), lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}
