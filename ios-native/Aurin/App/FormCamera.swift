import AVFoundation
import CoreMotion
import UIKit
import Vision

/// My form's camera: the main lens at 1x, the ultra-wide 0.5x when the phone stands
/// close, or the front camera; upright, picture only (no microphone).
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
    /// The camera in use, touched on `queue` only.
    private var lens = Lens()
    private var input: AVCaptureDeviceInput?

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

    /// Which camera films: the back one at 1x, its ultra-wide 0.5x (the whole body
    /// from about a metre), or the front one.
    struct Lens: Equatable, Sendable {
        var front = false
        var wide = false
    }

    static func device(_ lens: Lens) -> AVCaptureDevice? {
        AVCaptureDevice.default(lens.wide && !lens.front ? .builtInUltraWideCamera : .builtInWideAngleCamera,
                                for: .video, position: lens.front ? .front : .back)
    }

    /// The iPhone has an ultra-wide camera on its back.
    static let hasWide = device(Lens(wide: true)) != nil

    /// Switches the camera; not while recording.
    func use(_ next: Lens) {
        queue.async { [self] in
            guard writer == nil, next != lens else { return }
            guard configured else { lens = next; return }
            guard let device = Self.device(next), let new = try? AVCaptureDeviceInput(device: device) else { return }
            session.beginConfiguration()
            if let input { session.removeInput(input) }
            if session.canAddInput(new) {
                session.addInput(new)
                input = new
                lens = next
            } else if let input, session.canAddInput(input) {
                session.addInput(input)
            }
            orient()
            session.commitConfiguration()
            if lens == next { tune(device) }
        }
    }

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

    /// The camera and Vision rest while the result is shown; the video stays.
    func pause() {
        motion.stopDeviceMotionUpdates()
        queue.async { [self] in
            if session.isRunning { session.stopRunning() }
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
                    if let url { try? FileManager.default.removeItem(at: url) }
                    url = nil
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
                    if w.status != .completed { try? FileManager.default.removeItem(at: file) }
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
        if let w = writer, let input = writerInput {
            if startTime == nil, w.status == .unknown {
                w.startWriting()
                w.startSession(atSourceTime: time)
                startTime = time
            }
            if w.status == .writing, input.isReadyForMoreMediaData { input.append(sampleBuffer) }
        }
        frameCount += 1
        guard frameCount % 2 == 0, let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let request = VNDetectHumanBodyPoseRequest()
        try? VNImageRequestHandler(cvPixelBuffer: pixels, orientation: .up).perform([request])
        var points: [FormJoint: CGPoint] = [:]
        if let body = Self.nearest(request.results ?? []) {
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

    /// The person filmed is the biggest one in the picture: someone walking
    /// behind in a busy gym must not take over the curve.
    static func nearest(_ bodies: [VNHumanBodyPoseObservation]) -> VNHumanBodyPoseObservation? {
        func height(_ body: VNHumanBodyPoseObservation) -> CGFloat {
            let ys = ((try? body.recognizedPoints(.all)) ?? [:]).values.filter { $0.confidence >= minConfidence }.map(\.location.y)
            return (ys.max() ?? 0) - (ys.min() ?? 0)
        }
        return bodies.max { height($0) < height($1) }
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
        if Self.device(lens) == nil { lens = Lens() }
        guard let device = Self.device(lens), let input = try? AVCaptureDeviceInput(device: device) else { return false }
        session.beginConfiguration()
        session.sessionPreset = .hd1920x1080
        guard session.canAddInput(input), session.canAddOutput(output) else {
            session.commitConfiguration()
            return false
        }
        session.addInput(input)
        self.input = input
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
        // Every frame reaches the video file; a late one waits instead of being dropped.
        output.alwaysDiscardsLateVideoFrames = false
        output.setSampleBufferDelegate(self, queue: queue)
        session.addOutput(output)
        orient()
        session.commitConfiguration()
        tune(device)
        aspect = 1080.0 / 1920
        return true
    }

    /// Upright frames; the front camera mirrored, so the points sit on the mirrored preview.
    private func orient() {
        guard let connection = output.connection(with: .video) else { return }
        if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
        if connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = lens.front
        }
    }

    private func tune(_ device: AVCaptureDevice) {
        if (try? device.lockForConfiguration()) != nil {
            // The lens's whole scene: Vision needs the whole body.
            device.videoZoomFactor = 1
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            device.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 30)
            device.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 30)
            device.unlockForConfiguration()
        }
    }
}
