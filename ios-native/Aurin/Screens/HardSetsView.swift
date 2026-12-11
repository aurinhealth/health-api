import SwiftUI

// Svaly → Hard sets (idea C1, kolo3/c1-svaly-dashboard.png): each muscle
// group's hard sets of the last 7 days as a bar over its own usual range of
// the 4 weeks before (src/hard-sets.js), in the order of the Muscles list.
// The advice on top says which sets bring a group below back; the counting
// rule sits in the footer. In the first 4 weeks only the bars.

struct HardSetsView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        DetailTemplate(title: "Těžké série", glow: Palette.Glow.training) {
            CoachEntry(subject: .muscles(date: model.selectedDate), view: "training")
        } content: {
            if let hard = model.training?.hardSets {
                HardSetsContent(hard: hard, order: model.muscles?.freshnessGroups.map(\.id)) { model.push($0) }
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
            }
        }
    }
}

struct HardSetsContent: View {
    let hard: TrainingSnapshot.HardSets
    /// The Muscles list's order (FreshnessGroup ids); nil keeps the server's.
    var order: [String]? = nil
    var open: (AppRoute) -> Void = { _ in }

    private var learning: Bool { hard.state == "learning" }

    /// The groups in the list's order.
    var groups: [TrainingSnapshot.HardSets.Group] {
        guard let order else { return hard.groups }
        return hard.groups.sorted { (order.firstIndex(of: $0.id) ?? .max) < (order.firstIndex(of: $1.id) ?? .max) }
    }

    /// The bars share one scale: the largest week or range edge.
    private var scale: Double { Double(max(1, hard.groups.map { max($0.week, $0.high ?? 0) }.max() ?? 1)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let top = learning ? hard.text : hard.advice {
                Text(verbatim: top).font(Typo.body).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
            }
            VStack(alignment: .leading, spacing: 0) {
                legend.padding(.vertical, 12)
                ForEach(groups) { group in
                    Rectangle().fill(Palette.hairline).frame(height: 1)
                    Button { open(Self.route(group.id)) } label: { row(group) }
                        .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 18).padding(.bottom, 6)
            .cardSurface()
            .padding(.top, 16)
            Text("Odhad ze sérií a úsilí, které jsi zapsal, zaokrouhlený na celé série. Šedé pásmo jsou tvoje vlastní poslední 4 týdny.")
                .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 12)
            Text("Každá pracovní série se počítá jednou pro hlavní sval cviku při úsilí 8 z 10, méně když byla lehčí, až jedna a půl když byla těžší, a jednou bez zapsaného úsilí. Svaly, které pomáhají, třeba ramena a paže při tlacích a přítazích, dostanou část série.")
                .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 8)
        }
    }

    private var legend: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 14) {
                HStack(spacing: 6) {
                    Capsule().fill(Palette.green).frame(width: 14, height: 4)
                    Text("Posledních 7 dní").font(Typo.caption).foregroundStyle(Palette.muted)
                }
                if !learning {
                    HStack(spacing: 6) {
                        RoundedRectangle(cornerRadius: 2).fill(Palette.ink.opacity(0.14)).frame(width: 14, height: 10)
                        Text("Tvůj obvyklý rozsah, poslední 4 týdny").font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
            }
            if !learning {
                Text("Tlaky a přítahy se částečně počítají ramenům a pažím.").font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func row(_ group: TrainingSnapshot.HardSets.Group) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: group.label).font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                if let word = Self.levelWord(group.level) {
                    Text(word).font(Typo.caption.weight(group.level == "below" ? .semibold : .regular))
                        .foregroundStyle(group.level == "below" ? Palette.ink : Palette.muted)
                }
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
            }
            HStack(alignment: .center, spacing: 12) {
                NumberText(value: Fmt.int(Double(group.week)), size: 22)
                bar(group).frame(height: 10)
            }
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Self.spoken(group))
        .accessibilityAddTraits(.isButton)
    }

    private func bar(_ group: TrainingSnapshot.HardSets.Group) -> some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.hairline).frame(height: 4)
                if let low = group.low, let high = group.high, group.level != "none" {
                    // The range includes its lower edge: a bar ending at it reads Usual.
                    RoundedRectangle(cornerRadius: 3).fill(Palette.ink.opacity(0.14))
                        .frame(width: max(6, w * Double(high - low) / scale), height: 10)
                        .offset(x: w * Double(low) / scale)
                }
                if group.week > 0 {
                    Capsule().fill(Palette.green).frame(width: max(4, w * Double(group.week) / scale), height: 4)
                }
            }
            .frame(height: geo.size.height)
        }
    }

    /// Where a row goes: the muscle itself, or the group's page when it has more.
    static func route(_ id: String) -> AppRoute {
        let members = FreshnessGroup.layout.first { $0.id == id }?.members ?? []
        return members.count == 1 ? .muscle(members[0]) : .muscleGroup(id)
    }

    static func levelWord(_ level: String?) -> String? {
        switch level {
        case "usual": return L10n.tr("Obvyklé")
        case "below": return L10n.tr("Pod obvyklým")
        case "above": return L10n.tr("Nad obvyklým")
        case "none": return L10n.tr("Žádné série za 4 týdny")
        default: return nil
        }
    }

    /// "Quads, 9 hard sets, usual 8 to 11, Usual".
    static func spoken(_ group: TrainingSnapshot.HardSets.Group) -> String {
        var parts = [group.label, L10n.f("%d těžkých sérií", group.week)]
        if let low = group.low, let high = group.high, group.level != "none" { parts.append(L10n.f("obvykle %d až %d", low, high)) }
        if let word = levelWord(group.level) { parts.append(word) }
        return parts.joined(separator: ", ")
    }
}
