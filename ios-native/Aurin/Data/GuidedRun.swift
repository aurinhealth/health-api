import Foundation
import Observation

/// The warm-up or stretching as it runs: one movement after another, a
/// two-sided one on the left and then on the right (approved screen
/// training-guided). It only counts; the screen draws it and gives it a second.
@MainActor @Observable
final class GuidedRun {
    /// Seconds to turn round between the sides.
    static let turnSeconds = 5

    enum Event: Equatable { case none, tick, turn, begin, finished }

    let items: [GymStretching.Item]
    private let holds: [GymStretching.Hold]
    private(set) var index = 0
    private(set) var left: Int
    /// The left side is over, the right one starts in a moment.
    private(set) var turning = false
    private(set) var finished = false
    /// Sides and rounds held to the end; only a movement with all of them is done.
    @ObservationIgnored private var held: Set<Int> = []

    /// `skip`: movements done earlier today, so it starts at the first one left.
    init(_ routine: GymStretching, skip: Set<String> = []) {
        let all = routine.holds
        let first = all.firstIndex { !skip.contains($0.item.id) } ?? 0
        items = routine.items
        holds = all
        index = first
        left = all.indices.contains(first) ? all[first].item.seconds : 0
    }

    /// The run left when the workout was hidden, for the same movements: it goes on where it was,
    /// skipped movements stay skipped (Grok 2026-12-25: back from the bar it began with the first one).
    /// Other movements (after Edit) begin a new run.
    func resumes(_ routine: GymStretching) -> Bool { !finished && items == routine.items && holds == routine.holds }

    var hold: GymStretching.Hold? { holds.indices.contains(index) ? holds[index] : nil }
    var next: GymStretching.Hold? { holds.indices.contains(index + 1) ? holds[index + 1] : nil }
    /// The movement's place in the list, 0 the first.
    var place: Int { hold.flatMap { now in items.firstIndex { $0.id == now.item.id } } ?? 0 }
    var right: Bool { hold.map { $0.item.sides && $0.side == L10n.tr("pravá") } ?? false }
    /// The other side of the same movement comes next.
    var sideNext: Bool { hold.map { $0.item.sides && !right } ?? false }
    /// The last seconds of the left side: the screen already says to change it.
    var switching: Bool { sideNext && !turning && left > 0 && left <= Self.turnSeconds }
    /// How much of the time is over, 0–1.
    var share: Double {
        guard let seconds = hold?.item.seconds, seconds > 0 else { return 0 }
        return turning ? 0 : min(1, max(0, 1 - Double(left) / Double(seconds)))
    }

    /// One second. Returns what happened, and the movement finished by it.
    func second() -> (event: Event, done: String?) {
        // A movement without a time waits for Skip.
        guard !finished, let hold, turning || hold.item.seconds > 0 else { return (.none, nil) }
        if left > 1 { left -= 1; return (.tick, nil) }
        if turning { turning = false; left = hold.item.seconds; return (.begin, nil) }
        held.insert(index)
        let done = finishedItem(hold)
        let side = sideNext
        go(to: index + 1)
        if side, !finished { turning = true; left = Self.turnSeconds; return (.turn, done) }
        return (finished ? .finished : .begin, done)
    }

    /// Skip: the rest of this side, or the turn, left out. A movement without a time is done by it.
    func skip() -> (event: Event, done: String?) {
        guard !finished, let hold else { return (.none, nil) }
        if turning { turning = false; left = hold.item.seconds; return (.begin, nil) }
        if hold.item.seconds == 0 { held.insert(index) }
        let done = finishedItem(hold)
        go(to: index + 1)
        return (finished ? .finished : .begin, done)
    }

    func previous() { if index > 0 { go(to: turning ? index : index - 1) } }

    /// A movement picked in the list.
    func open(_ id: String) {
        if let at = holds.firstIndex(where: { $0.item.id == id }) { go(to: at) }
    }

    private func go(to at: Int) {
        turning = false
        guard at < holds.count else { finished = true; left = 0; return }
        index = max(0, at)
        left = holds[index].item.seconds
    }

    private func finishedItem(_ hold: GymStretching.Hold) -> String? {
        guard hold.closesItem else { return nil }
        let own = holds.indices.filter { holds[$0].item.id == hold.item.id }
        return own.allSatisfy(held.contains) ? hold.item.id : nil
    }
}
