import SwiftUI

// MARK: - Today's changes (GET/POST /app/api/gym/morning, src/gym-morning.js)

/// The coach's morning edit of today's gym session, as a suggestion: nothing in
/// the plan changes until the athlete applies it (mockup approved 2026-12-19).
struct GymMorning: Decodable, Equatable {
    struct Change: Decodable, Equatable {
        /// "weight", "sets", "reps", "swap", "added", "removed", "order" or "details".
        let kind: String
        var exercise: String? = nil
        /// Weight in kg, or the number of sets.
        var from: Double? = nil
        var to: Double? = nil
        var fromReps: String? = nil
        var toReps: String? = nil
        var instead: String? = nil
        var sets: Int? = nil
        var reps: String? = nil
        var kg: Double? = nil
    }
    let date: String?
    /// "offered", "applied", "edited", "writing" or "none".
    let state: String
    var reason: String? = nil
    var changes: [Change]? = nil
    var count: Int? = nil
}

/// One line of the card: the exercise, what it was, and what changes.
struct GymMorningLine: Equatable, Identifiable {
    let title: String
    var note: String? = nil
    var value: String? = nil
    /// A heavier weight is green, a lighter one grey.
    var raised = false
    /// VoiceOver: "from 50 to 52.5 kg" instead of an arrow.
    var spoken: String? = nil
    var id: String { title + (note ?? "") + (value ?? "") }

    init(title: String, note: String? = nil, value: String? = nil, raised: Bool = false, spoken: String? = nil) {
        self.title = title; self.note = note; self.value = value; self.raised = raised; self.spoken = spoken
    }

    init(_ change: GymMorning.Change) {
        let name = change.exercise ?? "", pounds = LiftUnits.pounds(name)
        let weight: (Double?) -> String = { kg in
            guard let kg, kg > 0 else { return L10n.tr("vlastní váha") }
            return GymCoach.shown(kg, machineLb: pounds) + "\u{00A0}" + LiftWeight.unit(machineLb: pounds)
        }
        switch change.kind {
        case "weight":
            // The unit once, unless one side is the body weight: "50 → 52.5 kg".
            let from = change.from.flatMap { $0 > 0 && (change.to ?? 0) > 0 ? GymCoach.shown($0, machineLb: pounds) : nil } ?? weight(change.from)
            self.init(title: name, value: from + " → " + weight(change.to), raised: (change.to ?? 0) > (change.from ?? 0),
                      spoken: L10n.f("z %@ na %@", weight(change.from), weight(change.to)))
        case "sets":
            let from = Int(change.from ?? 0), to = Int(change.to ?? 0)
            self.init(title: name, value: "\(from) → " + L10n.plural("%lld sérií", to), spoken: L10n.f("z %@ na %@", "\(from)", L10n.plural("%lld sérií", to)))
        case "reps":
            let from = change.fromReps ?? "", to = change.toReps ?? ""
            self.init(title: name, value: L10n.f("%@ opak.", from + " → " + to), spoken: L10n.f("%@ opak.", L10n.f("z %@ na %@", from, to)))
        case "swap", "added":
            let size = [change.sets.map(String.init), change.reps].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "×")
            self.init(title: name, note: change.instead.map { L10n.f("místo %@", $0) } ?? L10n.tr("přidáno"),
                      value: [size, change.kg == nil ? nil : weight(change.kg)].compactMap { $0 }.joined(separator: ", "))
        case "removed":
            self.init(title: name, note: L10n.tr("odebráno"))
        case "order":
            self.init(title: L10n.tr("Jiné pořadí cviků"))
        default:
            self.init(title: L10n.tr("Upravené detaily sérií"))
        }
    }
}

extension APIClient {
    func gymMorning() async throws -> GymMorning {
        try await get("/app/api/gym/morning")
    }

    /// "apply", "keep" or "undo", for the day the card shows.
    func decideGymMorning(_ action: String, date: String) async throws -> GymMorning {
        try await send("/app/api/gym/morning", method: "POST", body: ["action": JSONValue.string(action), "date": .string(date)])
    }
}

/// Under today's gym row: what the coach would change, Apply changes or Keep
/// plan; then "Today's gym updated" with Undo until the workout starts. It shows
/// up once it is ready, Today never waits for it.
struct GymMorningCard: View {
    @Environment(AppModel.self) private var model
    /// One suggestion per card: it waits while the activity of the day or a lighter version is offered.
    var hidden = false
    @State private var morning: GymMorning? = GymMorningCard.sample
    @State private var saving = false
    @State private var expanded = false
    @State private var error: String?

    private static let shownLines = 3

    var body: some View {
        // A stack, not a Group: with nothing to show the task still runs.
        VStack(alignment: .leading, spacing: 0) {
            if !hidden, let morning, morning.date == AppModel.localDate(Date()) {
                switch morning.state {
                case "offered":
                    divided { offer(morning) }
                case "applied":
                    divided { applied(morning.count ?? 0) }
                case "edited":
                    divided {
                        Text("Trénink jsi mezitím upravil, takže se změny od kouče nepoužily.")
                            .font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                default:
                    EmptyView()
                }
            }
        }
        .task(id: model.todayRevision) {
            await model.afterTodayLoads()
            await load()
        }
    }

    private func divided(@ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Rectangle().fill(Palette.hairline).frame(height: 1)
            content()
        }
        .padding(.top, 12)
        .transition(.opacity)
    }

    @ViewBuilder private func offer(_ morning: GymMorning) -> some View {
        let lines = (morning.changes ?? []).map(GymMorningLine.init)
        let more = lines.count - Self.shownLines
        VStack(alignment: .leading, spacing: 10) {
            (Text(verbatim: L10n.tr("Dnešní změny") + ": ").fontWeight(.semibold).foregroundColor(Palette.indigo)
             + Text(verbatim: morning.reason ?? "").foregroundColor(Palette.secondary))
                .font(Typo.small)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(Array((expanded ? lines : Array(lines.prefix(Self.shownLines))).enumerated()), id: \.offset) { _, line in row(line) }
            if more > 0, !expanded {
                Button { withMotion(.snappy) { expanded = true } } label: {
                    Text(verbatim: L10n.f("+%@ další", String(more))).font(Typo.small.weight(.semibold)).foregroundStyle(Palette.secondary)
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("gym-morning.more")
            }
            errorLine
            HStack(spacing: 10) {
                SecondaryButton(title: saving ? "Ukládám…" : "Použít úpravy") { Task { await decide("apply") } }
                    .accessibilityIdentifier("gym-morning.apply")
                SecondaryButton(title: "Nechat plán") { Task { await decide("keep") } }
                    .accessibilityIdentifier("gym-morning.keep")
            }
            .disabled(saving || model.demo)
        }
    }

    private func row(_ line: GymMorningLine) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: line.title).font(Typo.small).foregroundStyle(Palette.ink)
                if let note = line.note { Text(verbatim: note).font(Typo.caption).foregroundStyle(Palette.muted) }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            if let value = line.value, !value.isEmpty {
                Text(verbatim: value).font(Typo.small.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(line.raised ? Palette.green : Palette.secondary)
                    .multilineTextAlignment(.trailing)
                    .layoutPriority(1)
                    .accessibilityLabel(Text(verbatim: line.spoken ?? value))
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func applied(_ count: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Text(verbatim: L10n.plural("Dnešní posilovna upravena, %lld změn", count)).font(Typo.small).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 6)
                Button { Task { await decide("undo") } } label: {
                    Text(verbatim: L10n.tr(saving ? "Ukládám…" : "Vrátit")).font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                        .padding(.horizontal, 14).frame(height: 36)
                        .background(Palette.ink.opacity(0.1), in: Capsule())
                        .tapTarget(width: 44, height: 36)
                }
                .buttonStyle(.plain)
                .disabled(saving || model.demo)
                .accessibilityIdentifier("gym-morning.undo")
            }
            errorLine
        }
    }

    @ViewBuilder private var errorLine: some View {
        if let error { Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust) }
    }

    private func load() async {
        let date = AppModel.localDate(Date())
        // A change of the day still waiting to be sent is newer than any suggestion.
        guard !model.demo, !saving, model.writes.waitingGym(date: date) == nil else { return }
        guard var fresh = try? await model.api.gymMorning() else { return }
        // Another request (the watch, a second screen) is writing it: asked again, at most three times.
        for _ in 0..<3 where fresh.state == "writing" {
            try? await Task.sleep(for: .seconds(6))
            guard !Task.isCancelled, let next = try? await model.api.gymMorning() else { return }
            fresh = next
        }
        guard !Task.isCancelled, !saving else { return }
        withMotion(.easeOut(duration: 0.2)) { morning = fresh }
    }

    private func decide(_ action: String) async {
        guard !model.demo, !saving, let date = morning?.date else { return }
        saving = true; error = nil
        defer { saving = false }
        do {
            let answer = try await model.api.decideGymMorning(action, date: date)
            withMotion(.easeOut(duration: 0.2)) { morning = answer; expanded = false }
            guard action != "keep" else { return }
            // The workout as it is now, for Training mode without signal and for the watch.
            if let day = try? await model.gymDay(date: date) { WatchBridge.shared.gymSaved(day, date: date) }
            await model.refreshTraining()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// The smoke test's card (-demo -gymMorning offered).
    private static var sample: GymMorning? {
        #if DEBUG
        guard let state = UserDefaults.standard.string(forKey: "gymMorning") else { return nil }
        return GymMorning(date: AppModel.localDate(Date()), state: state,
                          reason: "Low row goes up after strong rows on Friday, and the stalled shoulder press eases a step.",
                          changes: [.init(kind: "weight", exercise: "Low row", from: 50, to: 52.5),
                                    .init(kind: "weight", exercise: "Shoulder press", from: 30, to: 27.5),
                                    .init(kind: "swap", exercise: "Hack squat", instead: "Leg press", sets: 3, reps: "10", kg: 60),
                                    .init(kind: "sets", exercise: "Cable curl", from: 3, to: 2)], count: 4)
        #else
        return nil
        #endif
    }
}
