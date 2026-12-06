import AVFoundation
import CoreImage
import ImageIO
import UIKit
import Vision

struct FormKeyframe: Sendable {
    let label: String
    let jpegData: Data
}

struct FormCoachReview: Decodable, Sendable, Equatable {
    let seen: Bool
    let confidence: String
    let summary: String
    let setup: [String]
    let fixes: [String]
    let good: String
    let nextNote: String
    let limitation: String
}

/// Extracts 2–6 small keyframes from a set video (with optional on-device face
/// blur) and analyses imported videos from the Photos library on-device.
enum FormKeyframes {
    private static let faceContext = CIContext()

    static func selectTimestamps(reps: [FormResultData.Rep], duration: Double) -> [(label: String, time: Double)] {
        guard duration > 0.25 else { return [] }
        let maxTime = max(0, duration - 0.05)
        func clamp(_ t: Double) -> Double { min(max(0, t), maxTime) }

        if reps.isEmpty {
            let shares = [0.10, 0.30, 0.50, 0.70, 0.90]
            let labels = ["setup", "phase_1", "phase_2", "phase_3", "phase_4"]
            return zip(labels, shares).map { ($0.0, clamp($0.1 * duration)) }
        }

        var raw: [(label: String, time: Double)] = []
        raw.append(("setup", clamp(max(0.15, reps[0].start - 0.8))))

        let earlyIndex = reps.count >= 3 ? 1 : 0
        let early = reps[earlyIndex]
        raw.append(("early_start", clamp(early.start)))
        raw.append(("early_peak", clamp(early.peak)))
        raw.append(("early_end", clamp(early.end)))

        let lateIndex = reps.lastIndex(where: { $0.ok == false }) ?? (reps.count >= 3 ? reps.count - 1 : nil)
        if let lateIndex, lateIndex != earlyIndex {
            let late = reps[lateIndex]
            raw.append(("late_start", clamp(late.start)))
            raw.append(("late_peak", clamp(late.peak)))
        }

        var picked: [(label: String, time: Double)] = []
        for item in raw {
            if !picked.contains(where: { abs($0.time - item.time) < 0.15 }) {
                picked.append(item)
            }
            if picked.count == 6 { break }
        }

        if picked.count == 1 {
            let fallback = clamp(picked[0].time + min(0.8, maxTime * 0.4))
            if abs(fallback - picked[0].time) >= 0.1 {
                picked.append(("mid_set", fallback))
            } else if picked[0].time > 0.15 {
                picked.insert(("setup", 0.05), at: 0)
            }
        }
        return picked
    }

    static func extract(from url: URL, reps: [FormResultData.Rep], blurFaces: Bool = true) async -> [FormKeyframe] {
        let asset = AVURLAsset(url: url)
        guard let cmDuration = try? await asset.load(.duration) else { return [] }
        let duration = CMTimeGetSeconds(cmDuration)
        let picks = selectTimestamps(reps: reps, duration: duration)
        guard !picks.isEmpty else { return [] }

        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 640, height: 640)
        let tolerance = CMTime(seconds: 0.15, preferredTimescale: 600)
        generator.requestedTimeToleranceBefore = tolerance
        generator.requestedTimeToleranceAfter = tolerance

        var out: [FormKeyframe] = []
        for pick in picks {
            let cmTime = CMTime(seconds: pick.time, preferredTimescale: 600)
            guard let cgImage = try? await generator.image(at: cmTime).image else { continue }
            let finalImage = blurFaces ? blurDetectedFaces(cgImage) : cgImage
            if let jpeg = UIImage(cgImage: finalImage).jpegData(compressionQuality: 0.65) {
                out.append(FormKeyframe(label: pick.label, jpegData: jpeg))
            }
        }
        return out
    }

    static func blurDetectedFaces(_ cgImage: CGImage) -> CGImage {
        let request = VNDetectFaceRectanglesRequest()
        try? VNImageRequestHandler(cgImage: cgImage, orientation: .up).perform([request])
        guard let faces = request.results, !faces.isEmpty else { return cgImage }

        let w = CGFloat(cgImage.width), h = CGFloat(cgImage.height)
        let base = CIImage(cgImage: cgImage)
        let blurred = base
            .clampedToExtent()
            .applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: max(12.0, min(w, h) * 0.045)])
            .cropped(to: base.extent)

        var composed = base
        for face in faces {
            let box = face.boundingBox
            let padW = box.width * 0.25 * w
            let padH = box.height * 0.25 * h
            let rect = CGRect(
                x: max(0, box.origin.x * w - padW),
                y: max(0, box.origin.y * h - padH),
                width: min(w, box.width * w + padW * 2),
                height: min(h, box.height * h + padH * 2)
            )
            composed = blurred.cropped(to: rect).composited(over: composed)
        }
        return faceContext.createCGImage(composed, from: base.extent) ?? cgImage
    }

    /// Reads an imported video from Photos at ~10 fps through Vision's body pose
    /// on-device, returning the exact same FormResultData as a live camera set.
    static func analyzeImportedVideo(url: URL, exercise: FormExercise) async -> FormResultData {
        let asset = AVURLAsset(url: url)
        var aspect = 9.0 / 16.0
        var orientation: CGImagePropertyOrientation = .up

        guard let track = try? await asset.loadTracks(withMediaType: .video).first else {
            return FormResultData.make(exercise: exercise, frames: [], video: url, aspect: aspect)
        }
        if let natural = try? await track.load(.naturalSize),
           let transform = try? await track.load(.preferredTransform) {
            let size = natural.applying(transform)
            let w = abs(Double(size.width)), h = abs(Double(size.height))
            if w > 0, h > 0 { aspect = w / h }
            orientation = cgOrientation(for: transform)
        }

        guard let reader = try? AVAssetReader(asset: asset) else {
            return FormResultData.make(exercise: exercise, frames: [], video: url, aspect: aspect)
        }
        let settings: [String: Any] = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
        ]
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else {
            return FormResultData.make(exercise: exercise, frames: [], video: url, aspect: aspect)
        }
        reader.add(output)
        guard reader.startReading() else {
            return FormResultData.make(exercise: exercise, frames: [], video: url, aspect: aspect)
        }

        var frames: [FormFrame] = []
        var nextSampleTime = -1.0
        let sampleStep = 0.1
        let maxFrames = 1800

        while reader.status == .reading, frames.count < maxFrames {
            guard let buffer = output.copyNextSampleBuffer() else { break }
            let pts = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(buffer))
            guard pts.isFinite else { continue }
            if nextSampleTime >= 0, pts < nextSampleTime { continue }
            nextSampleTime = pts + sampleStep

            guard let pixels = CMSampleBufferGetImageBuffer(buffer) else { continue }
            let request = VNDetectHumanBodyPoseRequest()
            try? VNImageRequestHandler(cvPixelBuffer: pixels, orientation: orientation).perform([request])
            var points: [FormJoint: CGPoint] = [:]
            if let body = request.results?.first {
                for (joint, name) in FormCamera.jointNames {
                    if let p = try? body.recognizedPoint(name), p.confidence >= FormCamera.minConfidence {
                        points[joint] = p.location
                    }
                }
            }
            frames.append(FormFrame(time: pts, points: points))
        }
        if reader.status == .reading { reader.cancelReading() }

        return FormResultData.make(exercise: exercise, frames: frames, video: url, aspect: aspect)
    }

    private static func cgOrientation(for t: CGAffineTransform) -> CGImagePropertyOrientation {
        if t.a == 0 && t.b == 1.0 && t.c == -1.0 && t.d == 0 { return .right }
        if t.a == 0 && t.b == -1.0 && t.c == 1.0 && t.d == 0 { return .left }
        if t.a == -1.0 && t.b == 0 && t.c == 0 && t.d == -1.0 { return .down }
        return .up
    }
}
