import SwiftUI

/// Training › Levels (adaptive plans point 4, Petr 2026-12-09): the level the
/// server keeps for each workout type of a sport (src/workout-library.js
/// trainingLevels), 1 to 10, with today's change and when the type was last
/// trained. An estimate from the workouts, not a test. Gym has its own weights.
struct TrainingLevels: Decodable, Equatable {
    struct Sport: Decodable, Equatable {
        let sport: String
        let types: [Level]
    }

    struct Level: Decodable, Equatable, Identifiable {
        let system: String
        let level: Double
        /// The change from today's workouts of this type.
        let today: Double?
        /// Days since the type was last trained; nil when never.
        let lastDays: Int?
        var id: String { system }

        static let names = ["endurance": "Vytrvalost", "tempo": "Tempo", "sweet_spot": "Sweet spot", "threshold": "Práh", "vo2max": "VO2max", "anaerobic": "Anaerobní"]
        var name: String { L10n.tr(Self.names[system] ?? system) }

        /// "+0.4 today", "Last: 5 weeks ago" past three weeks, "Not trained yet", or nothing.
        var note: String? {
            if let today, abs(today) >= 0.05 {
                return L10n.f("%@ dnes", (today > 0 ? "+" : "−") + Fmt.decimal(abs(today), digits: 1))
            }
            guard let lastDays else { return L10n.tr("Zatím netrénováno") }
            return lastDays > 21 ? L10n.plural("Naposledy: před %lld týdny", lastDays / 7) : nil
        }

        var rose: Bool { (today ?? 0) >= 0.05 }
    }

    let sports: [Sport]
}

extension APIClient {
    func trainingLevels() async throws -> TrainingLevels { try await get("/app/api/workouts/levels") }
}

/// The row under the Load tiles on Training.
struct LevelsRow: View {
    var body: some View {
        RouteLink(route: .levels) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Úrovně").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                    Text("Tvoje úroveň pro každý typ tréninku").font(Typo.small).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.faint)
            }
            .padding(.horizontal, 18).padding(.vertical, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardSurface(cornerRadius: 22)
        }
    }
}

struct LevelsView: View {
    @Environment(AppModel.self) private var model
    @State private var levels: TrainingLevels?
    @State private var sport = "ride"
    @State private var error: String?

    static let sports = [("ride", "Kolo"), ("run", "Běh"), ("swim", "Plavání")]
    static let sample = TrainingLevels(sports: [
        .init(sport: "ride", types: [.init(system: "endurance", level: 5.1, today: nil, lastDays: 1), .init(system: "tempo", level: 4.8, today: nil, lastDays: 6),
                                     .init(system: "sweet_spot", level: 4.4, today: nil, lastDays: 9), .init(system: "threshold", level: 4.6, today: 0.4, lastDays: 0),
                                     .init(system: "vo2max", level: 3.9, today: nil, lastDays: 12), .init(system: "anaerobic", level: 3.2, today: nil, lastDays: 35)]),
        .init(sport: "run", types: [.init(system: "endurance", level: 4.2, today: nil, lastDays: 2), .init(system: "tempo", level: 3.6, today: nil, lastDays: 10),
                                    .init(system: "threshold", level: 3.4, today: nil, lastDays: 16), .init(system: "vo2max", level: 3.0, today: nil, lastDays: nil),
                                    .init(system: "anaerobic", level: 3.0, today: nil, lastDays: nil)]),
        .init(sport: "swim", types: [.init(system: "endurance", level: 3.0, today: nil, lastDays: nil), .init(system: "threshold", level: 3.0, today: nil, lastDays: nil),
                                     .init(system: "vo2max", level: 3.0, today: nil, lastDays: nil)])
    ])

    var body: some View {
        DetailScreen(glow: Palette.Glow.training, title: L10n.tr("Úrovně")) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Úrovně").font(Typo.heading(34, relativeTo: .largeTitle)).foregroundStyle(Palette.ink)
                    .padding(.top, 14)
                Text("Tvoje současná úroveň pro každý typ tréninku. Mění se po každé jízdě, běhu nebo plavání toho typu.")
                    .font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 6)
                HStack(spacing: 8) {
                    ForEach(Self.sports, id: \.0) { item in
                        Button { sport = item.0 } label: {
                            Text(verbatim: L10n.tr(item.1)).font(Typo.bodyStrong)
                                .foregroundStyle(sport == item.0 ? Palette.onButton : Palette.ink)
                                .padding(.horizontal, 16).frame(minHeight: 44)
                                .background(sport == item.0 ? Palette.button : Palette.track, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(sport == item.0 ? .isSelected : [])
                    }
                }
                .padding(.top, 16)
                // Loaded without this sport: an empty list, never the spinner for good.
                if let types = levels.map({ loaded in loaded.sports.first { $0.sport == sport }?.types ?? [] }) {
                    Card(padding: 0) {
                        VStack(spacing: 0) {
                            ForEach(Array(types.enumerated()), id: \.element.id) { i, level in
                                if i > 0 { Rectangle().fill(Palette.hairline).frame(height: 1).padding(.leading, 16) }
                                row(level)
                            }
                        }
                    }
                    .padding(.top, 16)
                    Text("Odhad z tvých tréninků, ne test. 10 = nejtěžší tréninky toho typu.")
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                } else if let error {
                    VStack(spacing: 16) {
                        Text(error).font(Typo.small).foregroundStyle(Palette.rust).multilineTextAlignment(.center)
                        Button("Zkusit znovu") { Task { await load() } }.font(Typo.bodyStrong)
                    }
                    .frame(maxWidth: .infinity).padding(.top, 40)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
            }
        }
        .task { await load() }
    }

    private func row(_ level: TrainingLevels.Level) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: level.name).font(Typo.body).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                if let note = level.note {
                    Text(verbatim: note).font(Typo.caption.weight(level.rose ? .semibold : .regular))
                        .foregroundStyle(level.rose ? Palette.green : Palette.muted)
                }
                (Text(verbatim: Fmt.decimal(level.level, digits: 1)).font(Typo.bodyStrong).foregroundColor(Palette.ink)
                 + Text(verbatim: " / 10").font(Typo.body).foregroundColor(Palette.muted))
                    .fixedSize()
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.track)
                    Capsule().fill(Palette.green).frame(width: geo.size.width * min(1, max(0, level.level / 10)))
                }
            }
            .frame(height: 4)
            .accessibilityHidden(true)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        guard !model.demo else { levels = Self.sample; return }
        // Try again: the spinner back in place of the error.
        if levels == nil { error = nil }
        do {
            let first = levels == nil
            let loaded = try await model.api.trainingLevels()
            levels = loaded
            error = nil
            // Opens on the first sport trained (a runner would see six rows of "Not trained yet" under Ride).
            if first, let trained = Self.sports.map({ $0.0 }).first(where: { name in
                loaded.sports.first { $0.sport == name }?.types.contains { $0.lastDays != nil } == true
            }) { sport = trained }
        } catch {
            // A server before Levels, or no connection.
            if levels == nil { self.error = L10n.tr("Úrovně se nepodařilo načíst.") }
        }
    }
}
