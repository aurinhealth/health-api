import AVFoundation
import SwiftUI
import StoreKit

/// My form: the camera opens straight away (no setup screen). On top one sentence
/// on where the phone goes; over the picture a thin line through the joints that
/// are judged; at the bottom a card with ADJUST or ALL SET, one sentence on what
/// to fix and three checks. When all checks pass for a moment, a 3 s countdown
/// starts the recording on its own. The edge of the screen glows orange or green
/// so the state reads from 2 m. Design: canvas row 8 (Petr 2026-11-29).
struct FormCameraSheet: View {
    @Environment(\.dismiss) private var dismiss
    let exercise: FormExercise
    /// The exercise's name as the workout shows it, e.g. "Triceps pushdown".
    let title: String
    /// Under the title on the result, e.g. "Set 2, 25 kg × 10".
    let setLine: String?
    /// Sharing measurements with Aurin (FormShare.swift): nil = not answered yet.
    @Binding var share: Bool?
    /// The answer is known to be missing, so the question comes before the first recording.
    let askShare: Bool

    @Environment(AppModel.self) private var model
    @State private var asking = false
    @State private var byHand = false

    @State private var camera = FormCamera()
    @State private var cameraAllowed: Bool?
    @State private var latest: FormFrame?
    @State private var recent: [FormFrame] = []
    @State private var tilt = 0.0
    @State private var check = FormSetupCheck(level: true, joints: false, side: nil, fix: nil)
    @State private var phase: Phase = .adjusting
    @State private var setSince: Double?
    @State private var lastBody: Double?
    @State private var result: FormResultData?
    @State private var lost = false
    @State private var lens = FormCamera.Lens()
    /// Since when the body is there but the judged joints don't fit; the 0.5x lens is tried once.
    @State private var crampedSince: Double?
    @State private var widened = false

    enum Phase: Equatable { case adjusting, countdown(Int), recording(Double), analysing }

    static let orange = Color(light: 0xF2B36B, dark: 0xF2B36B)
    static let mint = Color(light: 0x8FE3C3, dark: 0x8FE3C3)

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if cameraAllowed == true {
                FormCameraPreview(camera: camera).ignoresSafeArea()
                GeometryReader { geo in
                    FormSkeleton(frame: latest, exercise: exercise, aspect: camera.aspect, size: geo.size,
                                 color: check.joints ? Self.mint : Self.orange)
                }
                .ignoresSafeArea()
                .allowsHitTesting(false)
            } else if cameraAllowed == false {
                VStack(spacing: 12) {
                    Text("Moje technika potřebuje fotoaparát. Povol ho Aurinu v Nastavení iPhonu.")
                        .font(Typo.sentence(18)).foregroundStyle(Color.white.opacity(0.85)).multilineTextAlignment(.center)
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        Link("Otevřít Nastavení", destination: url).font(Typo.bodyStrong).foregroundStyle(.white)
                    }
                }
                .padding(32)
            }
            // Without the camera only the message and the close button: no frame, no
            // card saying the recording starts by itself (app review O14).
            if cameraAllowed != false { edge.ignoresSafeArea().allowsHitTesting(false) }
            VStack(spacing: 0) {
                top
                Spacer()
                if cameraAllowed != false { card }
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
        }
        .preferredColorScheme(.dark)
        .statusBarHidden()
        .task { await askForCamera() }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            camera.onFrame = { frame, tilt in take(frame, tilt: tilt) }
        }
        .task {
            // After the cover has finished appearing, or the sheet would be refused.
            try? await Task.sleep(for: .milliseconds(500))
            asking = askShare && share == nil
        }
        .sheet(isPresented: $asking) {
            FormShareConsentSheet { yes in
                asking = false
                let api = model.api
                // "Share" counts only once the server has it; "Not now" holds for this visit either way.
                if !yes { share = false }
                Task { if (try? await api.setFormShare(yes)) != nil { share = yes } }
            }
        }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        .fullScreenCover(item: $result) { data in
            FormResultView(data: data, title: title, setLine: setLine) {
                FormCamera.discard(data.video)
                result = nil
                dismiss()
            }
        }
    }

    // MARK: Parts

    private var top: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(spacing: 10) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                        .frame(width: 44, height: 44).background(Circle().fill(Color.black.opacity(0.55)))
                }
                .accessibilityLabel(L10n.tr("Zavřít"))
                if cameraAllowed == true, !recording, phase != .analysing {
                    Button {
                        lens = FormCamera.Lens(front: !lens.front)
                        camera.use(lens)
                    } label: {
                        Image(systemName: "camera.rotate").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                            .frame(width: 44, height: 44).background(Circle().fill(Color.black.opacity(0.55)))
                    }
                    .accessibilityLabel(L10n.tr("Přepnout kameru"))
                    if FormCamera.hasWide, !lens.front {
                        Button {
                            widened = true
                            lens.wide.toggle()
                            camera.use(lens)
                        } label: {
                            Text(verbatim: (lens.wide ? 0.5 : 1).formatted(.number.locale(L10n.locale)) + "x")
                                .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                                .frame(width: 44, height: 44).background(Circle().fill(Color.black.opacity(0.55)))
                        }
                        .accessibilityLabel(L10n.tr(lens.wide ? "Ultraširokoúhlý objektiv" : "Hlavní objektiv"))
                    }
                }
            }
            Text(L10n.tr(exercise.placement))
                .font(.system(size: 16)).foregroundStyle(.white)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.black.opacity(0.55)))
        }
    }

    private var card: some View {
        let ready = check.allSet
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(L10n.tr(label)).font(.caption.weight(.semibold)).tracking(1.6)
                        .foregroundStyle(recording ? Color.red : ready ? Self.mint : Self.orange)
                    Text(L10n.tr(sentence)).font(.system(size: 18)).foregroundStyle(.white)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                if case .countdown(let n) = phase {
                    Text("\(n)").font(.system(size: 56, weight: .semibold, design: .rounded)).foregroundStyle(Self.mint)
                        .accessibilityLabel(L10n.f("Nahrávání za %d", n))
                }
            }
            if recording {
                Button { Task { await finish() } } label: {
                    Text(L10n.tr("Hotovo")).font(.headline).foregroundStyle(Color.black)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(Capsule().fill(Color(light: 0xF4F2EE, dark: 0xF4F2EE)))
                }
            } else if phase == .analysing {
                ProgressView().tint(.white)
            } else {
                FlowChecks(items: checks)
                // Starting by hand, when a check won't turn green in this gym.
                if let now = latest?.time {
                    Button {
                        byHand = true
                        record(at: now)
                    } label: {
                        Text(L10n.tr("Spustit nahrávání")).font(.headline).foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .overlay(Capsule().stroke(Color.white.opacity(0.6), lineWidth: 1))
                    }
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 24, style: .continuous).fill(Color(light: 0x141516, dark: 0x141516).opacity(0.92)))
        .accessibilityElement(children: .contain)
    }

    private var checks: [(String, Bool)] {
        var items = [("Telefon rovně", check.level), (exercise.jointsLabel, check.joints)]
        if let side = check.side { items.append(("Pohled z boku", side)) }
        return items
    }

    private var recording: Bool { if case .recording = phase { return true } else { return false } }

    private var label: String {
        switch phase {
        case .recording: return "NAHRÁVÁM"
        case .analysing: return "POČÍTÁM"
        default: return check.allSet ? "PŘIPRAVENO" : "UPRAV"
        }
    }

    private var sentence: String {
        switch phase {
        case .recording: return "Cvič. Až sérii dokončíš, klepni na Hotovo."
        case .analysing: return "Procházím opakování."
        default: return check.fix ?? (lost ? "Video se neuložilo. Zkontroluj místo v iPhonu a natoč sérii znovu." : "Vidím tě. Nahrávání začne samo.")
        }
    }

    private var edge: some View {
        let color: Color = recording ? .red : check.allSet ? Self.mint : Self.orange
        return Rectangle().strokeBorder(color, lineWidth: 4)
            .shadow(color: color.opacity(0.8), radius: 14)
            .animation(.easeInOut(duration: 0.3), value: check.allSet)
    }

    // MARK: Flow

    private func askForCamera() async {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: cameraAllowed = true
        case .notDetermined: cameraAllowed = await AVCaptureDevice.requestAccess(for: .video)
        default: cameraAllowed = false
        }
    }

    private func take(_ frame: FormFrame, tilt: Double) {
        latest = frame
        self.tilt = tilt
        recent.append(frame)
        recent.removeAll { $0.time < frame.time - 1 }
        if !frame.points.isEmpty { lastBody = frame.time }
        // Nothing starts under the question about sharing.
        guard !asking else { return }
        switch phase {
        case .adjusting, .countdown:
            check = FormSetupCheck.of(recent, tilt: tilt, exercise: exercise, aspect: camera.aspect)
            widen(at: frame.time, body: !frame.points.isEmpty)
            countdown(at: frame.time)
        case .recording(let since):
            // Walked away from the phone: the set is over.
            if frame.time - since > 3, let seen = lastBody, frame.time - seen > 4 { Task { await finish() } }
        case .analysing:
            break
        }
    }

    /// Standing close to the phone: the body is there but the judged joints don't fit
    /// for 3 s, so the 0.5x lens takes over, once. After that the lens is the user's choice.
    private func widen(at time: Double, body: Bool) {
        guard !widened, !lens.front, !lens.wide, FormCamera.hasWide, check.level, !check.joints, body else {
            crampedSince = nil
            return
        }
        let since = crampedSince ?? time
        crampedSince = since
        if time - since >= 3 {
            widened = true
            lens.wide = true
            camera.use(lens)
        }
    }

    private func record(at time: Double) {
        phase = .recording(time)
        lastBody = time
        lost = false
        camera.startRecording()
        UIAccessibility.post(notification: .announcement, argument: L10n.tr("Nahrávám"))
    }

    /// All checks for 1 s, then 3, 2, 1; any check failing goes back to adjusting.
    private func countdown(at time: Double) {
        guard check.allSet else {
            setSince = nil
            phase = .adjusting
            return
        }
        let since = setSince ?? time
        setSince = since
        let left = 4 - Int(time - since)
        if left <= 0 {
            byHand = false
            record(at: time)
        } else if left <= 3, phase != .countdown(left) {
            phase = .countdown(left)
            UIAccessibility.post(notification: .announcement, argument: "\(left)")
        }
    }

    private func finish() async {
        guard recording else { return }
        phase = .analysing
        guard let done = await camera.finishRecording() else {
            lost = true
            setSince = nil
            phase = .adjusting
            return
        }
        let exercise = self.exercise, aspect = camera.aspect
        let data = await Task.detached(priority: .userInitiated) {
            FormResultData.make(exercise: exercise, frames: done.frames, video: done.url, aspect: aspect)
        }.value
        camera.pause()
        result = data
        if share == true, !model.demo, !done.frames.isEmpty {
            let body = FormShareBody.make(title: title, exercise: exercise, data: data, frames: done.frames, aspect: aspect, lens: lens, byHand: byHand)
            let api = model.api
            Task { try? await api.shareFormSet(body) }
        }
    }
}

/// The camera picture, filling the screen.
struct FormCameraPreview: UIViewRepresentable {
    let camera: FormCamera

    func makeUIView(context: Context) -> BarcodeScanner.PreviewView {
        let view = BarcodeScanner.PreviewView()
        view.previewLayer.videoGravity = .resizeAspectFill
        camera.start(on: view.previewLayer)
        return view
    }

    func updateUIView(_ view: BarcodeScanner.PreviewView, context: Context) {}

    func makeCoordinator() -> FormCamera { camera }

    static func dismantleUIView(_ view: BarcodeScanner.PreviewView, coordinator: FormCamera) {
        coordinator.stop()
    }
}

/// The thin line through the judged joints of the side Vision sees better.
struct FormSkeleton: View {
    let frame: FormFrame?
    let exercise: FormExercise
    let aspect: Double
    let size: CGSize
    let color: Color

    var body: some View {
        Canvas { context, _ in
            guard let frame else { return }
            let left = exercise.joints.compactMap { frame.points[$0.left] }
            let right = exercise.joints.compactMap { frame.points[$0.right] }
            let points = (left.count >= right.count ? left : right).map(place)
            guard points.count > 1 else {
                for p in points { context.fill(Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)), with: .color(color)) }
                return
            }
            var line = Path()
            line.addLines(points)
            context.stroke(line, with: .color(color), style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
            for p in points {
                context.fill(Path(ellipseIn: CGRect(x: p.x - 6, y: p.y - 6, width: 12, height: 12)), with: .color(color))
                context.fill(Path(ellipseIn: CGRect(x: p.x - 3, y: p.y - 3, width: 6, height: 6)), with: .color(.white))
            }
        }
        .accessibilityHidden(true)
    }

    /// Vision's 0...1 point (y up) on the screen, where the aspect-filled video shows it.
    private func place(_ p: CGPoint) -> CGPoint {
        let videoW = aspect, videoH = 1.0
        let scale = max(size.width / videoW, size.height / videoH)
        let ox = (size.width - videoW * scale) / 2, oy = (size.height - videoH * scale) / 2
        return CGPoint(x: p.x * videoW * scale + ox, y: (1 - p.y) * videoH * scale + oy)
    }
}

/// The checks in rows that wrap: a green tick or an orange mark, and the name.
private struct FlowChecks: View {
    let items: [(String, Bool)]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) { ForEach(items.indices, id: \.self) { item(items[$0]) } }
            VStack(alignment: .leading, spacing: 10) { ForEach(items.indices, id: \.self) { item(items[$0]) } }
        }
    }

    private func item(_ i: (String, Bool)) -> some View {
        HStack(spacing: 8) {
            Image(systemName: i.1 ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                .foregroundStyle(i.1 ? FormCameraSheet.mint : FormCameraSheet.orange)
            Text(L10n.tr(i.0)).font(.system(size: 16)).foregroundStyle(.white)
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(L10n.tr(i.1 ? "v pořádku" : "uprav"))
    }
}

/// The way into My form from Training mode: whether Film set shows (owner and
/// internal testers until the release) and the camera over the workout.
struct FormEntry: ViewModifier {
    @Environment(AppModel.self) private var model
    @Binding var filming: String?
    @Binding var on: Bool
    @State private var share: Bool?
    @State private var shareKnown = false

    func body(content: Content) -> some View {
        content
            .fullScreenCover(item: Binding(get: { filming.map { Named(name: $0) } }, set: { filming = $0?.name })) { item in
                if let exercise = FormExercise.of(item.name) {
                    FormCameraSheet(exercise: exercise, title: item.name, setLine: nil, share: $share, askShare: shareKnown)
                }
            }
            .task {
                // 1.1.1: only in TestFlight and Xcode builds, never the App Store one (Petr 2026-12-07, E).
                // In TestFlight only the food version N.2 (build "N.2") has it, with the recipes;
                // N and N.1 stay the same app (Petr 2026-12-10).
                guard !model.demo, FormEntry.formBuild, case .verified(let app)? = try? await AppTransaction.shared,
                      app.environment != .production,
                      let access = try? await model.api.formAccess() else { return }
                on = access.on
                share = access.share
                shareKnown = true
            }
    }

    /// My form waits for a later version (Petr 2026-12-17): no TestFlight or App Store build
    /// shows it, only Xcode builds. To bring it back, return the N.2 check below again.
    static var formBuild: Bool {
        #if DEBUG
        return true
        #else
        return false // was: CFBundleVersion hasSuffix(".2")
        #endif
    }
}
