import XCTest
import PDFKit
@testable import Aurin

final class FormReviewTests: XCTestCase {
    private func frame(_ time: Double = 1) -> FormFrame {
        FormFrame(time: time, points: [
            .leftShoulder: CGPoint(x: 0.6, y: 0.8), .rightShoulder: CGPoint(x: 0.61, y: 0.8),
            .leftHip: CGPoint(x: 0.4, y: 0.6), .rightHip: CGPoint(x: 0.41, y: 0.6),
            .leftKnee: CGPoint(x: 0.7, y: 0.6), .leftAnkle: CGPoint(x: 0.7, y: 0.2),
            .leftElbow: CGPoint(x: 0.6, y: 0.5), .leftWrist: CGPoint(x: 0.8, y: 0.5)
        ])
    }

    func testStablePartialRangeUsesItsOwnReference() {
        let c = FormReview.compare([115, 115, 110, 115, 120])
        XCTAssertEqual(c?.similar, 5)
        XCTAssertEqual(c?.typical, 115)
    }

    func testInsufficientCoverageDoesNotImplySuccess() {
        XCTAssertNil(FormReview.compare([80, 80, 80, nil, nil]))
        XCTAssertNil(FormReview.compare([nil, 80, nil, 80, nil, 80, nil, 80, nil]))
        let c = FormReview.compare([80, nil, 80, 80, 105])
        XCTAssertEqual(c?.measured, 4)
        XCTAssertEqual(c?.similar, 3)
        XCTAssertEqual(c?.second, 4)
    }

    func testAspectAndMissingSamples() {
        var hidden = frame(1.06)
        hidden.points[.leftAnkle] = nil
        let path = FormTrace([frame(), hidden], exercise: .squat, aspect: 0.5)
        XCTAssertEqual(path.segments(at: 1).map(\.degrees), [90, 25])
        XCTAssertEqual(path.segments(at: 1.06).map(\.metric), [.trunk])
        XCTAssertTrue(path.segments(at: 1.5).isEmpty)
        XCTAssertTrue(path.segments(at: .nan).isEmpty)
    }

    func testMissingWristDoesNotEraseUpperArm() {
        var partial = frame(2)
        partial.points[.leftWrist] = nil
        for move: FormMove in [.curl, .pushdown] {
            let path = FormTrace([frame(), partial], exercise: .move(move), aspect: 1)
            XCTAssertEqual(path.segments(at: 2).map(\.metric), [.arm])
        }
    }

    func testFaceOnRaiseAndUnsupportedView() {
        var front = frame()
        front.points[.rightShoulder] = CGPoint(x: 0.3, y: 0.8)
        XCTAssertTrue(FormTrace([front], exercise: .squat, aspect: 1).measures.isEmpty)
        XCTAssertEqual(FormTrace([front], exercise: .move(.lateralRaise), aspect: 1).measures, [.arm])
        XCTAssertTrue(FormTrace([frame()], exercise: .move(.countOnly), aspect: 1).measures.isEmpty)
    }

    func testIntentAndManualCorrectionsDoNotCreateProgressClaims() throws {
        let rep = FormResultData.Rep(start: 0, peak: 1, end: 2, ok: true, value: 90)
        let data = FormResultData(exercise: .squat, video: URL(fileURLWithPath: "/sample.mov"),
                                  reps: Array(repeating: rep, count: 4), countedOnly: false)
        let review = FormReview(data: data, frames: [frame()], aspect: 1)
        XCTAssertNotNil(review.comparison)
        let note = FormNote(review, title: "Squat", varied: true, count: 4)
        XCTAssertNil(note.similar)
        let corrected = FormNote(review, title: "Squat", varied: false, count: 5)
        XCTAssertNil(corrected.metric)
        let json = String(decoding: try JSONEncoder().encode(note), as: UTF8.self)
        XCTAssertFalse(json.contains("sample.mov"))
        XCTAssertFalse(json.contains("points"))
    }

    @MainActor
    func testTextOnlyReportDoesNotRequireVideoAndPaginates() async throws {
        let rep = FormResultData.Rep(start: 0, peak: 1, end: 2, ok: true, value: 90)
        let data = FormResultData(exercise: .squat, video: URL(fileURLWithPath: "/missing.mov"),
                                  reps: Array(repeating: rep, count: 60), countedOnly: false)
        let review = FormReview(data: data, frames: [frame()], aspect: 1)
        let report = try await FormReport(review: review, title: "Squat", intentional: false, selection: [])
        let pdf = try XCTUnwrap(PDFDocument(data: report.bytes))
        XCTAssertGreaterThan(pdf.pageCount, 1)
        XCTAssertTrue(pdf.string?.contains("60.") == true)
        XCTAssertFalse(pdf.string?.contains("missing.mov") == true)
    }

    func testDeliberateChangeReplacesDefaultSuggestion() throws {
        let rep = FormResultData.Rep(start: 0, peak: 1, end: 2, ok: true, value: 90)
        let data = FormResultData(exercise: .squat, video: URL(fileURLWithPath: "/sample.mov"),
                                  reps: Array(repeating: rep, count: 4), countedOnly: false)
        let review = FormReview(data: data, frames: [frame()], aspect: 1)
        XCTAssertNotEqual(review.observation(intentional: true), review.observation(intentional: false))
        XCTAssertFalse(review.notes(intentional: true).contains(review.focus))
        XCTAssertTrue(review.notes(intentional: false).contains(review.focus))
    }
}
