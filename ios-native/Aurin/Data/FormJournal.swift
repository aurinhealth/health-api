import Foundation

/// A small on-device log, never a copy of the video or joint coordinates.
struct FormNote: Codable, Identifiable {
    var id = UUID()
    var recorded = Date()
    let exercise: String
    let count: Int
    let metric: FormMeasure?
    let measured: Int
    let similar: Int?
    let varied: Bool
    let reference: Int?

    init(_ review: FormReview, title: String, varied: Bool, count: Int) {
        exercise = title
        self.count = count
        self.varied = varied
        let matched = count == review.data.reps.count
        metric = matched ? review.metric : nil
        measured = matched ? review.values.compactMap { $0 }.count : 0
        similar = matched && !varied ? review.comparison?.similar : nil
        reference = matched && !varied ? review.comparison?.typical : nil
    }

    var summary: String {
        var line = formText("Opakování: \(count)", "Reps: \(count)")
        if varied { line += formText(" · záměrně různý rozsah", " · varied on purpose") }
        if let metric, let similar, let reference {
            line += formText(" · \(metric.name) kolem \(reference)° u \(similar) z \(measured) měřitelných", " · \(metric.name) near \(reference)° in \(similar) of \(measured) measured reps")
        }
        return line
    }
}

@MainActor
enum FormJournal {
    private static var file: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("form-reviews-v1.json")
    }

    static func notes() throws -> [FormNote] {
        guard FileManager.default.fileExists(atPath: file.path) else { return [] }
        return try JSONDecoder().decode([FormNote].self, from: Data(contentsOf: file))
    }

    static func save(_ note: FormNote) throws {
        var rows = try notes()
        rows.insert(note, at: 0)
        try JSONEncoder().encode(Array(rows.prefix(100))).write(to: file, options: [.atomic, .completeFileProtection])
    }

    static func clear() { try? FileManager.default.removeItem(at: file) }
}
