import Foundation

/// The pace advice of the live cardio: only after 15 s in a row on one side of
/// the zone. A pause, another zone or interval, or a lost heart rate starts it again.
struct PaceAdvice: Equatable {
    enum Side: Equatable { case under, within, over }
    static let patience: TimeInterval = 15

    private(set) var shown: Side = .within
    private var side: Side = .within
    private var since: Date?

    /// Returns whether the advice changed.
    @discardableResult
    mutating func beat(_ bpm: Double?, from low: Double, to next: Double, at now: Date) -> Bool {
        guard let bpm else { return reset() }
        let place: Side = bpm < low ? .under : bpm >= next ? .over : .within
        if place != side || since == nil { side = place; since = now }
        // Back in the zone is good news at once.
        guard place == .within || now.timeIntervalSince(since ?? now) >= Self.patience, shown != place else { return false }
        shown = place
        return true
    }

    @discardableResult
    mutating func reset() -> Bool {
        let changed = shown != .within
        self = PaceAdvice()
        return changed
    }
}

/// The intervals of a cardio with a set time: easy, steady, cool down. A short
/// one and one without a limit are steady the whole time.
struct CardioIntervals: Equatable {
    enum Kind: Equatable { case easy, steady, cool }
    static let edge = 120
    let total: Int
    /// The time before minutes were added: a short cardio does not get intervals halfway.
    var planned: Int? = nil

    var list: [(kind: Kind, seconds: Int)] {
        (planned ?? total) >= 4 * Self.edge ? [(.easy, Self.edge), (.steady, total - 2 * Self.edge), (.cool, Self.edge)] : [(.steady, total)]
    }

    static func == (a: Self, b: Self) -> Bool { a.total == b.total && a.planned == b.planned }

    /// Which interval runs with `left` seconds to the end, and how much of it is left.
    func at(left: Int) -> (index: Int, left: Int) {
        var after = total
        for (i, part) in list.enumerated() {
            after -= part.seconds
            if left > after || i == list.count - 1 { return (i, max(0, left - after)) }
        }
        return (0, left)
    }
}

/// The heart rate zone to hold in a cardio, from the zones' lower bounds (zone 1 first).
enum CardioZone {
    static func range(_ zone: Int?, lows: [Double]) -> (low: Double, next: Double)? {
        guard let zone, lows.indices.contains(zone - 1), lows.count > 1 else { return nil }
        let next = lows.indices.contains(zone) ? lows[zone] : 251
        // Zone 1 begins at nothing: its rail starts a little under its end.
        return (zone == 1 ? max(lows[0], next - 25) : lows[zone - 1], next)
    }

    /// The bounds as last loaded on the iPhone, for the watch (WatchBridge.watchGym).
    static let key = "gym.zoneLows"
}
