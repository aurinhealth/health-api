import AVFoundation
import CoreMotion
import UIKit
import Vision

/// My form's camera: the main lens at 1x, upright, picture only (no microphone).
/// Every second frame goes through Apple Vision's body pose on the phone; while
/// recording, every frame is written to a video file in the app's temporary folder.
/// Nothing leaves the iPhone.
final class FormCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    /// Vision's points under this confidence are left out.
    static let minConfidence: Float = 0.3

    private let session = AVCaptureSession()
    private let output = AVCaptureVideoDataOutput()
    private let queue = DispatchQueue(label: "health.aurin.form-camera")
    private let motion = CMMotionManager()
    private var configured = false
    private var frameCount = 0

    // Recording, touched on `queue` only.
    private var writer: AVAssetWriter?
    private var writerInput: AVAssetWriterInput?
    private var startTime: CMTime?
    private var recorded: [FormFrame] = []
    private var url: URL?

    /// The video's width over its height (upright: under 1).
    private(set) var aspect: Double = 9.0 / 16
    /// On the main queue: the newest points (time from the start of the camera)
    /// and the phone's roll from upright in degrees.
    var onFrame: (@MainActor (FormFrame, Double) -> Void)?

    static var device: AVCaptureDevice? { AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) }

    func start(on layer: AVCaptureVideoPreviewLayer) {
        layer.session = session
        if motion.isDeviceMotionAvailable {
            motion.deviceMotionUpdateInterval = 0.1
            motion.startDeviceMotionUpdates()
        }
        queue.async { [self] in
            if !configured { configured = configure() }
            if configured && !session.isRunning { session.startRunning() }
        }
    }

    func stop() {
        motion.stopDeviceMotionUpdates()
        queue.async { [self] in
            if session.isRunning { session.stopRunning() }
            writer?.cancelWriting()
            writer = nil
            if let url { try? FileManager.default.removeItem(at: url) }
        }
    }

    func startRecording() {
        queue.async { [self] in
            guard configured, writer == nil else { return }
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("my-form-\(UUID().uuidString).mov")
            guard let w = try? AVAssetWriter(outputURL: file, fileType: .mov) else { return }
            let settings = output.recommendedVideoSettingsForAssetWriter(writingTo: .mov)
            let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
            input.expectsMediaDataInRealTime = true
            guard w.canAdd(input) else { return }
            w.add(input)
            writer = w
            writerInput = input
            url = file
            startTime = nil
            recorded = []
        }
    }

    /// The video (kept until `discard`) and the body points of the recording, time from its start.
    func finishRecording() async -> (url: URL, frames: [FormFrame])? {
        await withCheckedContinuation { continuation in
            queue.async { [self] in
                guard let w = writer, let file = url, startTime != nil else {
                    writer?.cancelWriting()
                    writer = nil
                    continuation.resume(returning: nil)
                    return
                }
                let frames = recorded
                writer = nil
                writerInput?.markAsFinished()
                w.finishWriting {
                    // The video stays out of the iPhone's backup.
                    var values = URLResourceValues()
                    values.isExcludedFromBackup = true
                    var u = file
                    try? u.setResourceValues(values)
                    continuation.resume(returning: w.status == .completed ? (url: file, frames: frames) : nil)
                }
                url = nil
            }
        }
    }

    static func discard(_ url: URL) {
        try? FileManager.default.removeItem(at: url)
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        guard let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        // The connection is asked to turn the picture upright, but frames can still arrive
        // as the sensor gives them: landscape, the picture lying on its side (Petr's
        // iPhone, 2026-12-07). Then Vision and the video file are told to turn it.
        let sideways = CVPixelBufferGetWidth(pixels) > CVPixelBufferGetHeight(pixels)
        if let w = writer, let input = writerInput {
            if startTime == nil, w.status == .unknown {
                if sideways { input.transform = CGAffineTransform(rotationAngle: .pi / 2) }
                w.startWriting()
                w.startSession(atSourceTime: time)
                startTime = time
            }
            if w.status == .writing, input.isReadyForMoreMediaData { input.append(sampleBuffer) }
        }
        frameCount += 1
        guard frameCount % 2 == 0 else { return }
        let request = VNDetectHumanBodyPoseRequest()
        // Upright phone, back camera: the sensor's top is the picture's right.
        try? VNImageRequestHandler(cvPixelBuffer: pixels, orientation: sideways ? .right : .up).perform([request])
        var points: [FormJoint: CGPoint] = [:]
        if let body = request.results?.first {
            for (joint, name) in Self.names {
                if let p = try? body.recognizedPoint(name), p.confidence >= Self.minConfidence { points[joint] = p.location }
            }
        }
        if let start = startTime {
            recorded.append(FormFrame(time: CMTimeGetSeconds(CMTimeSubtract(time, start)), points: points))
        }
        let frame = FormFrame(time: CMTimeGetSeconds(time), points: points)
        let tilt = roll()
        if let onFrame {
            Task { @MainActor in onFrame(frame, tilt) }
        }
    }

    /// How far the upright phone leans left or right, in degrees (0 = level).
    private func roll() -> Double {
        guard let g = motion.deviceMotion?.gravity else { return 0 }
        return atan2(g.x, -g.y) * 180 / .pi
    }

    private static let names: [(FormJoint, VNHumanBodyPoseObservation.JointName)] = [
        (.nose, .nose), (.leftEar, .leftEar), (.rightEar, .rightEar),
        (.leftShoulder, .leftShoulder), (.rightShoulder, .rightShoulder),
        (.leftElbow, .leftElbow), (.rightElbow, .rightElbow),
        (.leftWrist, .leftWrist), (.rightWrist, .rightWrist),
        (.leftHip, .leftHip), (.rightHip, .rightHip),
        (.leftKnee, .leftKnee), (.rightKnee, .rightKnee),
        (.leftAnkle, .leftAnkle), (.rightAnkle, .rightAnkle),
    ]

    private func configure() -> Bool {
        guard let device = Self.device, let input = try? AVCaptureDeviceInput(device: device) else { return false }
        session.beginConfiguration()
        session.sessionPreset = .hd1920x1080
        guard session.canAddInput(input), session.canAddOutput(output) else {
            session.commitConfiguration()
            return false
        }
        session.addInput(input)
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
        // Every frame reaches the video file; a late one waits instead of being dropped.
        output.alwaysDiscardsLateVideoFrames = false
        output.setSampleBufferDelegate(self, queue: queue)
        session.addOutput(output)
        if let connection = output.connection(with: .video), connection.isVideoRotationAngleSupported(90) {
            connection.videoRotationAngle = 90
        }
        session.commitConfiguration()
        if (try? device.lockForConfiguration()) != nil {
            // 1x, the whole scene: Vision needs the whole body. The 16:9 video preset cuts
            // the 4:3 sensor's sides off (looked zoomed in, Petr 2026-12-07), so 4:3 when the lens has it.
            if let format = Self.fullFrame(device) { device.activeFormat = format }
            device.videoZoomFactor = 1
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            device.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 30)
            device.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 30)
            device.unlockForConfiguration()
        }
        let d = CMVideoFormatDescriptionGetDimensions(device.activeFormat.formatDescription)
        aspect = d.width > 0 && d.height > 0 ? Double(min(d.width, d.height)) / Double(max(d.width, d.height)) : 1080.0 / 1920
        return true
    }

    /// The lens's whole 4:3 picture at 30 fps, at most 1920 wide (more only costs Vision time).
    private static func fullFrame(_ device: AVCaptureDevice) -> AVCaptureDevice.Format? {
        func size(_ f: AVCaptureDevice.Format) -> CMVideoDimensions { CMVideoFormatDescriptionGetDimensions(f.formatDescription) }
        return device.formats.filter { f in
            let d = size(f)
            return d.width * 3 == d.height * 4 && d.width >= 1280 && d.width <= 1920
                && f.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= 30 && $0.maxFrameRate >= 30 }
        }.max { size($0).width < size($1).width }
    }
}
