import Foundation

// The cable ratio from the history and the place (WatchShared/GymCable.swift).
extension GymCable {
    /// The active place as the workout screen last loaded it, sent with each save.
    nonisolated(unsafe) static var place: String?

    /// Exercises on a cable station (the catalog's stations has "cables").
    static func on(_ stations: [String]?) -> Bool { (stations ?? []).contains("cables") }

    /// Today's planned kg on ratio `to` from the plan's kg in ratio `from`.
    /// The first time on that ratio a work set doesn't step up from last
    /// time (the plan's step-up was made on the other cable).
    static func plan(_ kg: Double, from: Double, to: Double, history: GymHistory.Exercise?, step: Double, work: Bool) -> Double {
        guard from != to else { return kg }
        let sessions = history?.sessions ?? []
        var kg = kg
        if work, !sessions.contains(where: { $0.sets.contains { $0.ratio == to } }), let last = sessions.first,
           let top = last.sets.compactMap(\.kg).max() {
            kg = min(kg, top / (last.sets.first?.ratio ?? from) * from)
        }
        let same = sessions.first { $0.sets.contains { $0.ratio == to } }?.sets.compactMap(\.kg).max()
        return convert(kg, from: from, to: to, step: step, lastOnSame: same)
    }

    /// A past session in the numbers of today's cable; a set without a
    /// ratio counts as on `units` (the history's newest known one), else today's.
    static func shown(_ session: GymHistory.Session, today: Double, units: Double?, step: Double) -> GymHistory.Session {
        let sets = session.sets.map { l in
            GymHistory.Lift(kg: l.kg.map { convert($0, from: l.ratio ?? units ?? today, to: today, step: step) },
                            reps: l.reps, target: l.target, rpe: l.rpe, top: l.top, ratio: today)
        }
        return GymHistory.Session(date: session.date, sets: sets)
    }

    /// The last session before today has no ratio while today's is known:
    /// the card asks which cable that was.
    static func asks(_ history: GymHistory.Exercise?, before date: String) -> GymHistory.Session? {
        guard let history, let last = history.sessions.first(where: { $0.date < date }),
              last.sets.allSatisfy({ $0.ratio == nil }), !notSure.contains(history.name + "|" + last.date) else { return nil }
        return last
    }

    /// Sessions answered "Not sure": not asked again (they stay without a ratio).
    static var notSure: Set<String> { Set(UserDefaults.standard.stringArray(forKey: "cableNotSure") ?? []) }

    static func answeredNotSure(_ name: String, _ date: String) {
        UserDefaults.standard.set(Array(notSure.union([name + "|" + date]).suffix(200)), forKey: "cableNotSure")
    }

    /// The ratio of an exercise at a place: its own pick, else the gym's.
    static func ratio(_ name: String, at place: GymPlace?) -> Double? {
        if let own = place?.cableOwn?[name] { return own == 0 ? nil : Double(own) }
        return place?.cableRatio.map(Double.init)
    }
}
