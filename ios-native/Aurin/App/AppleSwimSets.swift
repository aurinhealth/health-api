import Foundation
import HealthKit

/// A pool swim from Apple Health split into its sets (b36), read on the iPhone
/// like the route (it never goes to the server): Apple Watch marks each length
/// (a lap event) and each set between two rests (a segment event), and writes
/// the strokes of each length. Repeats of the same distance in a row are one
/// line ("4 × 100 m"), compared with the last swim of the same sets.
struct SwimSets: Equatable {
    struct Rep: Equatable {
        let start: Date
        let seconds: Double
        let metres: Double
        let lengths: Int
        /// Strokes of the whole rep; nil without stroke data.
        var strokes: Double? = nil
        var secondsPer100: Double { seconds / metres * 100 }
    }

    struct Group: Equatable {
        let reps: [Rep]
        /// The usual rest between the reps; nil for a single rep.
        let rest: Double?
        /// The same line of the last swim of these sets.
        var previous: Before? = nil

        var count: Int { reps.count }
        var metresEach: Double { reps[0].metres }
        var seconds: Double { reps.reduce(0) { $0 + $1.seconds } }
        var metres: Double { reps.reduce(0) { $0 + $1.metres } }
        var secondsPer100: Double { seconds / metres * 100 }
        /// Strokes per length, when every rep has them.
        var strokesPerLength: Double? {
            let strokes = reps.compactMap(\.strokes)
            guard strokes.count == reps.count else { return nil }
            return strokes.reduce(0, +) / Double(reps.reduce(0) { $0 + $1.lengths })
        }
        /// Seconds per 100 m against last time (negative = faster), when the
        /// difference is worth saying (2 s or more).
        var paceChange: Double? {
            guard let previous else { return nil }
            let change = secondsPer100 - previous.secondsPer100
            return abs(change) >= SwimSets.samePace ? change : nil
        }
        /// Strokes per length against last time, when 2 or more apart.
        var strokeChange: Double? {
            guard let now = strokesPerLength, let before = previous?.strokesPerLength else { return nil }
            let change = now - before
            return abs(change) >= SwimSets.sameStrokes ? change : nil
        }
        var marked: Bool { paceChange != nil || strokeChange != nil }
    }

    /// A line of the last swim, for the comparison.
    struct Before: Equatable {
        let secondsPer100: Double
        let strokesPerLength: Double?
    }

    let lapLength: Double
    var groups: [Group]
    /// The day of the last swim of the same sets; nil without one.
    var previousDate: Date? = nil

    var reps: [Rep] { groups.flatMap(\.reps) }
    var swimSeconds: Double { reps.reduce(0) { $0 + $1.seconds } }
    var metres: Double { reps.reduce(0) { $0 + $1.metres } }
    var secondsPer100: Double { swimSeconds / metres * 100 }
    /// The time between the first rep's start and the last one's end, minus swimming.
    var restSeconds: Double {
        guard let first = reps.first, let last = reps.last else { return 0 }
        return max(0, last.start.addingTimeInterval(last.seconds).timeIntervalSince(first.start) - swimSeconds)
    }
    var hasStrokes: Bool { reps.contains { $0.strokes != nil } }
    /// "300 m, 4 × 100 m, 4 × 50 m, 100 m": what must match to compare.
    var shape: [String] { groups.map { "\($0.count)x\(Int($0.metresEach.rounded()))" } }

    /// Under these a line counts as the same as last time.
    static let samePace = 2.0
    static let sameStrokes = 2.0
    /// A set is one length or more; a gap longer than this between two lengths
    /// without segment events starts a new set.
    static let restGap = 10.0
    /// Reps whose rests differ by more than this are not the same set.
    static let restTolerance = 5.0

    /// The sets from the watch's events: segments when it wrote them, else
    /// lengths split by rests. Strokes are summed per rep by time.
    static func build(segments: [DateInterval], laps: [DateInterval], lapLength: Double, strokes: [(date: Date, count: Double)] = []) -> SwimSets? {
        guard lapLength > 0, !laps.isEmpty else { return nil }
        let lengths = laps.sorted { $0.start < $1.start }
        var spans: [[DateInterval]] = []
        if !segments.isEmpty {
            for segment in segments.sorted(by: { $0.start < $1.start }) {
                let inside = lengths.filter { $0.start >= segment.start.addingTimeInterval(-1) && $0.end <= segment.end.addingTimeInterval(1) }
                if !inside.isEmpty { spans.append(inside) }
            }
        } else {
            for length in lengths {
                if let last = spans.last?.last, length.start.timeIntervalSince(last.end) <= restGap {
                    spans[spans.count - 1].append(length)
                } else {
                    spans.append([length])
                }
            }
        }
        let reps: [Rep] = spans.map { span in
            let start = span[0].start, end = span[span.count - 1].end
            let inRep = strokes.filter { $0.date >= start && $0.date < end }
            return Rep(start: start, seconds: end.timeIntervalSince(start), metres: Double(span.count) * lapLength, lengths: span.count,
                       strokes: inRep.isEmpty ? nil : inRep.reduce(0) { $0 + $1.count })
        }.filter { $0.seconds > 0 }
        guard !reps.isEmpty else { return nil }
        return SwimSets(lapLength: lapLength, groups: group(reps))
    }

    /// Reps of the same distance in a row, with about the same rest, are one group.
    static func group(_ reps: [Rep]) -> [Group] {
        var out: [[Rep]] = []
        for rep in reps {
            if var current = out.last, current[0].metres == rep.metres {
                let gap = rep.start.timeIntervalSince(current[current.count - 1].start.addingTimeInterval(current[current.count - 1].seconds))
                let rests = zip(current.dropFirst(), current).map { $0.start.timeIntervalSince($1.start.addingTimeInterval($1.seconds)) }
                let usual = rests.isEmpty ? gap : rests.reduce(0, +) / Double(rests.count)
                if abs(gap - usual) <= restTolerance {
                    current.append(rep)
                    out[out.count - 1] = current
                    continue
                }
            }
            out.append([rep])
        }
        return out.map { reps in
            let rests = zip(reps.dropFirst(), reps).map { $0.start.timeIntervalSince($1.start.addingTimeInterval($1.seconds)) }
            return Group(reps: reps, rest: rests.isEmpty ? nil : rests.reduce(0, +) / Double(rests.count))
        }
    }

    /// Adds last time's lines when the shapes match.
    func compared(with previous: SwimSets, on date: Date) -> SwimSets {
        guard previous.shape == shape, previous.lapLength == lapLength else { return self }
        var out = self
        out.groups = zip(groups, previous.groups).map { now, before in
            var group = now
            // A rest that changed by more than 5 s makes another workout of the same distances.
            if let a = now.rest, let b = before.rest, abs(a - b) > Self.restTolerance { return group }
            group.previous = Before(secondsPer100: before.secondsPer100, strokesPerLength: before.strokesPerLength)
            return group
        }
        out.previousDate = date
        return out
    }
}

extension SwimSets {
    private static let store = HKHealthStore()
    static let strokeType = HKQuantityType(.swimmingStrokeCount)
    /// Asked once with the card before iOS's own sheet; iOS keeps whether it was allowed to itself.
    static let strokesAskedKey = "swimSets.strokesAsked"
    static var strokesAsked: Bool {
        get { UserDefaults.standard.bool(forKey: strokesAskedKey) }
        set { UserDefaults.standard.set(newValue, forKey: strokesAskedKey) }
    }

    /// iOS's sheet for the stroke count, after the card's Continue.
    static func askStrokes() async {
        strokesAsked = true
        try? await store.requestAuthorization(toShare: [], read: [strokeType])
    }

    /// The pool swim's sets with last time's same sets; nil for open water,
    /// a swim without lengths or one not from Apple Health.
    static func load(workout uuid: UUID) async -> SwimSets? {
        guard HKHealthStore.isHealthDataAvailable(), let workout = await Self.workout(uuid), let sets = await Self.sets(of: workout, strokes: true) else { return nil }
        // The last pool swim of the same sets in the 120 days before it.
        let from = workout.startDate.addingTimeInterval(-120 * 86400)
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForWorkouts(with: .swimming),
            HKQuery.predicateForSamples(withStart: from, end: workout.startDate, options: .strictEndDate)
        ])
        for earlier in await workouts(predicate, limit: 30) where earlier.uuid != workout.uuid {
            guard let shape = await Self.sets(of: earlier, strokes: false), shape.shape == sets.shape,
                  let full = await Self.sets(of: earlier, strokes: true) else { continue }
            return sets.compared(with: full, on: earlier.startDate)
        }
        return sets
    }

    private static func sets(of workout: HKWorkout, strokes withStrokes: Bool) async -> SwimSets? {
        let pool = (workout.metadata?[HKMetadataKeySwimmingLocationType] as? NSNumber)?.intValue == HKWorkoutSwimmingLocationType.pool.rawValue
        guard pool, let length = (workout.metadata?[HKMetadataKeyLapLength] as? HKQuantity)?.doubleValue(for: .meter()) else { return nil }
        let events = workout.workoutEvents ?? []
        let strokes = withStrokes ? await strokeSamples(workout) : []
        return build(segments: events.filter { $0.type == .segment }.map(\.dateInterval),
                     laps: events.filter { $0.type == .lap }.map(\.dateInterval),
                     lapLength: length, strokes: strokes)
    }

    private static func workout(_ uuid: UUID) async -> HKWorkout? {
        await workouts(HKQuery.predicateForObject(with: uuid), limit: 1).first
    }

    private static func workouts(_ predicate: NSPredicate, limit: Int) async -> [HKWorkout] {
        await withCheckedContinuation { continuation in
            let newest = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            let query = HKSampleQuery(sampleType: .workoutType(), predicate: predicate, limit: limit, sortDescriptors: [newest]) { _, samples, _ in
                continuation.resume(returning: (samples ?? []).compactMap { $0 as? HKWorkout })
            }
            store.execute(query)
        }
    }

    private static func strokeSamples(_ workout: HKWorkout) async -> [(date: Date, count: Double)] {
        await withCheckedContinuation { continuation in
            let predicate = HKQuery.predicateForSamples(withStart: workout.startDate, end: workout.endDate, options: [])
            let query = HKSampleQuery(sampleType: strokeType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                continuation.resume(returning: (samples ?? []).compactMap { $0 as? HKQuantitySample }.map { (date: $0.startDate, count: $0.quantity.doubleValue(for: .count())) })
            }
            store.execute(query)
        }
    }
}
