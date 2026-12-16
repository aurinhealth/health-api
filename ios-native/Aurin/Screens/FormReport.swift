import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

struct FormReport: FileDocument {
    static var readableContentTypes: [UTType] { [.pdf] }
    let bytes: Data
    init(configuration: ReadConfiguration) throws {
        guard let d = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        bytes = d
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }

    @MainActor
    init(review: FormReview, title: String, intentional: Bool, selection: [Int]) async throws {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: review.data.video))
        generator.maximumSize = CGSize(width: 720, height: 1280)
        generator.appliesPreferredTrackTransform = true
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = .zero
        var pictures: [(Int, UIImage, [FormSegment])] = []
        for i in selection.prefix(2) where review.data.reps.indices.contains(i) {
            let time = CMTime(seconds: review.data.reps[i].peak, preferredTimescale: 600)
            let (image, actual) = try await generator.image(at: time)
            pictures.append((i, UIImage(cgImage: image), review.trace.segments(at: actual.seconds)))
        }
        let bounds = CGRect(x: 0, y: 0, width: 595, height: 842)
        bytes = UIGraphicsPDFRenderer(bounds: bounds).pdfData { pdf in
            var y: CGFloat = 0
            let ink = UIColor(red: 0.08, green: 0.16, blue: 0.14, alpha: 1)
            func page() {
                pdf.beginPage()
                y = 42
                (("Aurin   /   " + L10n.tr("Moje technika") + "   ·   " + Date.now.formatted(date: .numeric, time: .omitted)) as NSString)
                    .draw(at: CGPoint(x: 34, y: 18), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 11), .foregroundColor: ink])
            }
            func line(_ value: String, _ size: CGFloat = 12) {
                let font = size > 12 ? UIFont.boldSystemFont(ofSize: size) : UIFont.systemFont(ofSize: size)
                let style: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink]
                let h = ceil((value as NSString).boundingRect(with: CGSize(width: 525, height: 800),
                        options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: style, context: nil).height) + 3
                if y + h > 805 { page() }
                (value as NSString).draw(in: CGRect(x: 34, y: y, width: 525, height: h), withAttributes: style)
                y += h + 6
            }
            page()
            line(title, 23)
            for note in review.notes(intentional: intentional) { line(note) }
            line(formText("Úhly jsou odhady z 2D videa po 5°. Podobný znamená do 10° od středu naměřených hodnot v této sérii. Pomlčka označuje chybějící údaj.", "Angles are 2D estimates rounded to 5°. Similar means within 10° of this set’s median. A dash means no reading."))
            for metric in review.trace.measures.dropFirst() { line(metric.explanation) }
            if !pictures.isEmpty {
                if y + 280 > 805 { page() }
                for (j, item) in pictures.enumerated() {
                    let rect = CGRect(x: 54 + CGFloat(j) * 258, y: y, width: 240 * review.trace.aspect, height: 240)
                    item.1.draw(in: rect)
                    FormDrawing.lines(item.2, in: rect, context: pdf.cgContext)
                    (L10n.f("Opakování %d", item.0 + 1) as NSString).draw(at: CGPoint(x: rect.minX, y: rect.maxY + 3),
                        withAttributes: [.font: UIFont.boldSystemFont(ofSize: 12), .foregroundColor: ink])
                }
                y += 272
            }
            line(formText("Jednotlivá opakování", "Rep breakdown"), 17)
            for (i, rep) in review.data.reps.enumerated() {
                let angles = review.trace.measures.map { m in
                    m.name + " " + (review.samples[i].first { $0.metric == m }?.degrees.mapAngle ?? "—")
                }
                line((["\(i + 1).", review.timing(rep)] + angles).joined(separator: "   "))
            }
        }
    }
}

private extension Int {
    var mapAngle: String { "≈\(self)°" }
}
