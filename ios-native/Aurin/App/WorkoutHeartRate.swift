import Foundation
import HealthKit

/// The heart rate and calories of a typed-in workout's time window: from Apple
/// Health on this phone, else from the Google Health samples on the server.
struct WindowHeartRate: Decodable, Equatable {
    let avgHr: Int?
    let maxHr: Int?
    let kcal: Int?
}

/// The watch's own record of that window (Apple or Google Health), which the
/// typed-in workout can be paired with instead of being there twice.
struct WatchMatch: Decodable, Equatable {
    let source: String
    let id: String
    let start: String?
    let end: String?
    let minutes: Int?
    let name: String?

    var key: String { source + ":" + id }
}

/// One presentation owns one server event, even if the first response is lost.
struct ManualWorkoutDraft {
    struct Window: Equatable {
        let start: Date
        let minutes: Int
        var end: Date { start.addingTimeInterval(Double(minutes) * 60) }
    }

    let requestId = UUID()
    var reading: (window: Window, heart: WindowHeartRate?, watch: WatchMatch?)?

    func result(for window: Window) -> (heart: WindowHeartRate?, watch: WatchMatch?)? {
        guard let reading, reading.window == window else { return nil }
        return (reading.heart, reading.watch)
    }

    /// When the workout started: the picked day and clock time, never ending
    /// after now. Nothing picked, it ends now; a day alone keeps that clock time.
    static func start(day: Date?, clock: Date?, minutes: Int, now: Date, calendar: Calendar = .current) -> Date {
        let latest = now.addingTimeInterval(-Double(minutes) * 60)
        guard day != nil || clock != nil else { return latest }
        let time = calendar.dateComponents([.hour, .minute], from: clock ?? latest)
        let on = day ?? latest
        return min(calendar.date(bySettingHour: time.hour ?? 0, minute: time.minute ?? 0, second: 0, of: on) ?? on, latest)
    }
}

enum WorkoutHeartRate {
    private static let store = HKHealthStore()

    static func window(start: Date, end: Date, api: APIClient, appleHealth: Bool) async -> (heart: WindowHeartRate?, watch: WatchMatch?) {
        struct Response: Decodable { let heartRate: WindowHeartRate?; let watch: WatchMatch? }
        let f = ISO8601DateFormatter()
        let query = "start=\(f.string(from: start))&end=\(f.string(from: end))".replacingOccurrences(of: "+", with: "%2B")
        let response: Response? = try? await api.get("/app/api/workouts/manual/heart-rate?" + query)
        if appleHealth, HKHealthStore.isHealthDataAvailable(), let found = await apple(start: start, end: end) { return (found, response?.watch) }
        return (response?.heartRate, response?.watch)
    }

    private static func apple(start: Date, end: Date) async -> WindowHeartRate? {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        let heart = await statistics(.heartRate, options: [.discreteAverage, .discreteMax], start: start, end: end)
        guard let avg = heart?.averageQuantity()?.doubleValue(for: bpm) else { return nil }
        let peak = heart?.maximumQuantity()?.doubleValue(for: bpm)
        let energy = await statistics(.activeEnergyBurned, options: .cumulativeSum, start: start, end: end)?.sumQuantity()?.doubleValue(for: .kilocalorie())
        return WindowHeartRate(avgHr: Int(avg.rounded()), maxHr: peak.map { Int($0.rounded()) }, kcal: energy.flatMap { $0 > 0 ? Int($0.rounded()) : nil })
    }

    /// The steps Apple Health counted between two times; nil when it has none or may not be read.
    static func steps(start: Date, end: Date) async -> Double? {
        guard HKHealthStore.isHealthDataAvailable() else { return nil }
        let count = await statistics(.stepCount, options: .cumulativeSum, start: start, end: end)?.sumQuantity()?.doubleValue(for: .count())
        return count.flatMap { $0 > 0 ? $0 : nil }
    }

    private static func statistics(_ id: HKQuantityTypeIdentifier, options: HKStatisticsOptions, start: Date, end: Date) async -> HKStatistics? {
        await withCheckedContinuation { continuation in
            let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
            let query = HKStatisticsQuery(quantityType: HKQuantityType(id), quantitySamplePredicate: predicate, options: options) { _, result, _ in
                continuation.resume(returning: result)
            }
            store.execute(query)
        }
    }
}
