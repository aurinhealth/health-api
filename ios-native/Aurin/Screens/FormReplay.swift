import AVFoundation
import SwiftUI
import UIKit

private final class ReplaySurface: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var video: AVPlayerLayer { layer as! AVPlayerLayer }
}

private struct RecordedVideo: UIViewRepresentable {
    let player: AVPlayer
    func makeUIView(context: Context) -> ReplaySurface {
        let surface = ReplaySurface()
        surface.video.videoGravity = .resizeAspect
        surface.video.player = player
        return surface
    }
    func updateUIView(_ uiView: ReplaySurface, context: Context) {
        if uiView.video.player !== player { uiView.video.player = player }
    }
}

enum FormDrawing {
    static func lines(_ segments: [FormSegment], in rect: CGRect, context: CGContext) {
        func position(_ p: CGPoint) -> CGPoint {
            CGPoint(x: rect.minX + p.x * rect.width, y: rect.maxY - p.y * rect.height)
        }
        context.saveGState()
        defer { context.restoreGState() }
        context.clip(to: rect)
        context.setLineCap(.round)
        for s in segments {
            let color: UIColor = s.metric == .trunk || s.metric == .arm ? .cyan : .white
            let a = position(s.a), b = position(s.b), c = position(s.c)
            for width in [CGFloat(5), 2.5] {
                context.setStrokeColor((width == 5 ? UIColor.black.withAlphaComponent(0.65) : color).cgColor)
                context.setLineWidth(width)
                if s.metric == .trunk { context.setLineDash(phase: 0, lengths: [4, 4]) }
                context.move(to: a)
                context.addLine(to: b)
                context.strokePath()
                context.setLineDash(phase: 0, lengths: [])
                context.move(to: b)
                context.addLine(to: c)
                context.strokePath()
            }
            context.setFillColor(color.cgColor)
            context.fillEllipse(in: CGRect(x: b.x - 3, y: b.y - 3, width: 6, height: 6))
        }
    }
}

struct FormReplay: View {
    let review: FormReview
    @Binding var first: Int
    @Binding var second: Int
    @State private var comparing = false
    @State private var slow = true
    @State private var offset = 0.0
    @State private var running = false
    @State private var left: AVPlayer
    @State private var right: AVPlayer

    init(review: FormReview, first: Binding<Int>, second: Binding<Int>) {
        self.review = review
        _first = first
        _second = second
        _left = State(initialValue: AVPlayer(url: review.data.video))
        _right = State(initialValue: AVPlayer(url: review.data.video))
    }

    private var reps: [FormResultData.Rep] { review.data.reps }
    private var valid: Bool {
        reps.indices.contains(first) && reps.indices.contains(second) && (!comparing || first != second)
    }
    private var window: ClosedRange<Double> {
        guard valid else { return 0...0 }
        let a = reps[first], b = comparing ? reps[second] : a
        return min(0, max(a.start - a.peak, b.start - b.peak))...max(0, min(a.end - a.peak, b.end - b.peak))
    }

    private func seek(_ player: AVPlayer, _ time: Double) {
        player.seek(to: CMTime(seconds: max(0, time), preferredTimescale: 600),
                    toleranceBefore: .zero, toleranceAfter: .zero)
    }

    private func pause() {
        left.pause()
        right.pause()
        running = false
    }

    private func move(_ value: Double) {
        pause()
        guard valid else { return }
        offset = value
        seek(left, reps[first].peak + value)
        if comparing { seek(right, reps[second].peak + value) }
    }

    private func toggle() {
        if running { pause(); return }
        guard valid, window.upperBound > window.lowerBound else { return }
        if offset >= window.upperBound - 0.04 || abs(offset) < 0.001 { offset = window.lowerBound }
        running = true
    }

    private func column(_ player: AVPlayer, _ index: Int, _ other: Int) -> some View {
        VStack(spacing: 6) {
            Menu {
                ForEach(reps.indices, id: \.self) { i in
                    Button(L10n.f("Opakování %d", i + 1)) {
                        if i == other { let old = first; first = second; second = old }
                        else if index == first { first = i } else { second = i }
                        move(0)
                    }
                }
            } label: {
                Label(L10n.f("Opakování %d", index + 1), systemImage: "chevron.down")
                    .font(.subheadline).frame(minHeight: 44)
            }
            TimelineView(.periodic(from: .now, by: 1.0 / 24)) { _ in
                let t = player.currentTime().seconds
                let parts = review.trace.segments(at: t)
                VStack(spacing: 6) {
                    Rectangle().fill(Color.black)
                        .aspectRatio(review.trace.aspect, contentMode: .fit)
                        .overlay { RecordedVideo(player: player) }
                        .overlay {
                            Canvas { context, size in
                                context.withCGContext { FormDrawing.lines(parts, in: CGRect(origin: .zero, size: size), context: $0) }
                            }
                            .allowsHitTesting(false)
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                    ForEach(review.trace.measures, id: \.rawValue) { measure in
                        let v = parts.first { $0.metric == measure }?.degrees
                        HStack(spacing: 5) {
                            Circle().fill(measure == .trunk || measure == .arm ? Color.cyan : Color.white)
                                .frame(width: 11, height: 11).overlay(Circle().stroke(Color.gray))
                            Text(verbatim: measure.name + " " + (v.map { "≈ \($0)°" } ?? "—"))
                                .font(.subheadline.monospacedDigit())
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity)
    }

    var body: some View {
        if valid { controls }
    }

    private var controls: some View {
        VStack(spacing: 10) {
            HStack(alignment: .top, spacing: 8) {
                column(left, first, second)
                if comparing { column(right, second, first) }
            }
            if window.lowerBound < window.upperBound {
                Slider(value: Binding(get: { offset }, set: { move($0) }), in: window)
                    .accessibilityLabel(formText("Poloha v opakování", "Rep position"))
            }
            HStack {
                Button { toggle() } label: {
                    Image(systemName: running ? "pause.fill" : "play.fill").frame(width: 44, height: 44)
                }.accessibilityLabel(formText("Přehrát nebo zastavit", "Play or pause"))
                Button(slow ? "0.5×" : "1×") { pause(); slow.toggle() }.frame(minWidth: 44, minHeight: 44)
                Button(formText("Krajní poloha", "Turning point")) { move(0) }.frame(minHeight: 44)
            }
            if reps.count > 1 {
                Toggle(formText("Porovnat dvě opakování", "Compare two reps"), isOn: $comparing)
                    .onChange(of: comparing) { _, _ in move(0) }
            }
            Text(verbatim: formText("Klepnutím na číslo změníš opakování. Při porovnání se oba pohyby potkají v krajní poloze.", "Tap the number to change reps. Both clips line up at the turning point."))
                .font(Typo.small).foregroundStyle(Palette.muted)
        }
        .onAppear { move(0) }
        .onDisappear { pause() }
        .task(id: running) {
            guard running, valid else { return }
            // Wait for the decoder to leave the end of the last clip before polling.
            func position(_ player: AVPlayer, _ t: Double) async -> Bool {
                await player.seek(to: CMTime(seconds: max(0, t), preferredTimescale: 600),
                                  toleranceBefore: .zero, toleranceAfter: .zero)
            }
            let ready = await position(left, reps[first].peak + offset)
            guard !Task.isCancelled, running, valid else { return }
            guard ready else { pause(); return }
            if comparing {
                let otherReady = await position(right, reps[second].peak + offset)
                guard !Task.isCancelled, running, valid else { return }
                guard otherReady else { pause(); return }
            }
            left.playImmediately(atRate: slow ? 0.5 : 1)
            if comparing { right.playImmediately(atRate: slow ? 0.5 : 1) }
            while running && !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(40))
                guard running, valid, !Task.isCancelled else { break }
                let t = left.currentTime().seconds - reps[first].peak
                guard t.isFinite else { continue }
                if t >= window.upperBound - 0.02 || left.currentItem?.status == .failed {
                    move(window.upperBound)
                    break
                }
                offset = max(window.lowerBound, t)
                if comparing {
                    let target = reps[second].peak + offset
                    if abs(right.currentTime().seconds - target) > 0.10 {
                        _ = await position(right, target)
                    }
                }
            }
        }
    }
}
