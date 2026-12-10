import AVFoundation
import CoreMotion
import os
import UIKit
import Vision

/// My form's camera: the main lens at 1x, upright, picture only (no microphone).
/// Every second frame goes through Apple Vision's body pose on the phone; while
/// recording, every frame is written to a video file in the app's temporary folder.
/// Nothing leaves the iPhone.
final class FormCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    /// Vision's points under this confidence are left out.
    static let minConfidence: Float = 0.3
    static let maxRecordingSeconds: Double = 180

    private let session = AVCaptureSession()
    private let output = AVCaptureVideoDataOutput()
    private let queue = DispatchQueue(label: "health.aurin.form-camera")
    private let visionQueue = DispatchQueue(label: "health.aurin.form-vision", qos: .userInitiated)
    private let visionBusy = OSAllocatedUnfairLock(initialState: false)
    private let motion = CMMotionManager()
    private var configured = false
    private var frameCount = 0
    private(set) var position: AVCaptureDevice.Position = .back
    private var currentInput: AVCaptureDeviceInput?

    // Recording, touched on `queue` only.
    private var writer: AVAssetWriter?
    private var writerInput: AVAssetWriterInput?
    private var startTime: CMTime?
    private var recorded: [FormFrame] = []
    private var url: URL?
    private var autoStopped = false

    /// The video's width over its height (upright: under 1).
    private(set) var aspect: Double = 9.0 / 16
    /// On the main queue: the newest points (time from the start of the camera)
    /// and the phone's roll from upright in degrees.
    var onFrame: (@MainActor (FormFrame, Double) -> Void)?
    var onAutoStop: (@MainActor () -> Void)?

    static func device(for position: AVCaptureDevice.Position) -> AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position)
    }

    func toggleCamera() {
        queue.async { [self] in
            guard configured, writer == nil else { return }
            let next: AVCaptureDevice.Position = position == .back ? .front : .back
            guard let dev = Self.device(for: next), let newInput = try? AVCaptureDeviceInput(device: dev) else { return }
            session.beginConfiguration()
            if let old = currentInput { session.removeInput(old) }
            if session.canAddInput(newInput) {
                session.addInput(newInput)
                currentInput = newInput
                position = next
            } else if let old = currentInput, session.canAddInput(old) {
                session.addInput(old)
            }
            if let connection = output.connection(with: .video) {
                if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
                if connection.isVideoMirroringSupported { connection.isVideoMirrored = position == .front }
            }
            session.commitConfiguration()
            configureDevice(dev)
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
            autoStopped = false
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
        var elapsed: Double?
        if let w = writer, let input = writerInput {
            if startTime == nil, w.status == .unknown {
                w.startWriting()
                w.startSession(atSourceTime: time)
                startTime = time
            }
            if w.status == .writing, input.isReadyForMoreMediaData { input.append(sampleBuffer) }
            if let start = startTime {
                let sec = CMTimeGetSeconds(CMTimeSubtract(time, start))
                elapsed = sec
                if sec >= Self.maxRecordingSeconds, !autoStopped {
                    autoStopped = true
                    if let onAutoStop {
                        Task { @MainActor in onAutoStop() }
                    }
                }
            }
        }
        frameCount += 1
        guard frameCount % 2 == 0, let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let shouldRun = visionBusy.withLock { busy -> Bool in
            if busy { return false }
            busy = true
            return true
        }
        guard shouldRun else { return }
        let tilt = roll()
        let isRecording = elapsed != nil
        let recordedSec = elapsed ?? 0
        let frameSec = CMTimeGetSeconds(time)
        // Retain pixel buffer across queues; CVPixelBuffer is thread-safe for read-only Vision use.
        nonisolated(unsafe) let buffer = pixels
        visionQueue.async { [self] in
            defer { visionBusy.withLock { $0 = false } }
            let request = VNDetectHumanBodyPoseRequest()
            try? VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up).perform([request])
            var points: [FormJoint: CGPoint] = [:]
            if let body = Self.nearest(request.results ?? []) {
                for (joint, name) in Self.jointNames {
                    if let p = try? body.recognizedPoint(name), p.confidence >= Self.minConfidence { points[joint] = p.location }
                }
            }
            if isRecording {
                queue.async { [self] in
                    if writer != nil {
                        recorded.append(FormFrame(time: recordedSec, points: points))
                    }
                }
            }
            let frame = FormFrame(time: frameSec, points: points)
            if let onFrame {
                Task { @MainActor in onFrame(frame, tilt) }
            }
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

    static let jointNames: [(FormJoint, VNHumanBodyPoseObservation.JointName)] = [
        (.nose, .nose), (.leftEar, .leftEar), (.rightEar, .rightEar),
        (.leftShoulder, .leftShoulder), (.rightShoulder, .rightShoulder),
        (.leftElbow, .leftElbow), (.rightElbow, .rightElbow),
        (.leftWrist, .leftWrist), (.rightWrist, .rightWrist),
        (.leftHip, .leftHip), (.rightHip, .rightHip),
        (.leftKnee, .leftKnee), (.rightKnee, .rightKnee),
        (.leftAnkle, .leftAnkle), (.rightAnkle, .rightAnkle),
    ]

    private func configure() -> Bool {
        guard let device = Self.device(for: position), let input = try? AVCaptureDeviceInput(device: device) else { return false }
        session.beginConfiguration()
        session.sessionPreset = .hd1920x1080
        guard session.canAddInput(input), session.canAddOutput(output) else {
            session.commitConfiguration()
            return false
        }
        session.addInput(input)
        currentInput = input
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
        // Every frame reaches the video file; a late one waits instead of being dropped.
        output.alwaysDiscardsLateVideoFrames = false
        output.setSampleBufferDelegate(self, queue: queue)
        session.addOutput(output)
        if let connection = output.connection(with: .video) {
            if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
            if connection.isVideoMirroringSupported { connection.isVideoMirrored = position == .front }
        }
        session.commitConfiguration()
        configureDevice(device)
        aspect = 1080.0 / 1920
        return true
    }

    private func configureDevice(_ device: AVCaptureDevice) {
        if (try? device.lockForConfiguration()) != nil {
            // 1x, the whole scene: Vision needs the whole body.
            device.videoZoomFactor = 1
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            device.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 30)
            device.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 30)
            device.unlockForConfiguration()
        }
    }
}
