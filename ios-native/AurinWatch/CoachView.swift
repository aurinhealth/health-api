import SwiftUI
import AVFoundation

/// The coach by 1.2, from the button at the top right of Today (and the rest
/// of the gym): a big microphone to say the question (the keyboard and
/// scribble are in the same input) and a few questions to tap; then what the
/// coach is doing, its answer with the first sentence in the serif, and Read
/// aloud with the microphone at the bottom. The chat is the one in the app on
/// the iPhone.
struct CoachView: View {
    var view = "today"
    @ObservedObject private var coach = CoachStore.shared
    @State private var speaker = CoachSpeaker()

    private var ideas: [String] {
        view == "gym"
            ? [W.tr("Čím nahradit tenhle cvik?", "What can I swap this exercise for?"), W.tr("Mám přidat váhu?", "Should I add weight?")]
            : [W.tr("Co mám dnes trénovat?", "What should I train today?"), W.tr("Jaký byl můj spánek?", "How did I sleep?"),
               W.tr("Co mám ještě sníst?", "What should I still eat?")]
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(coach.turns) { turn in
                        TurnView(turn: turn).id(turn.id)
                    }
                    if coach.waiting {
                        WaitRow(text: coach.progress ?? W.tr("Kouč přemýšlí…", "The coach is thinking…"), since: coach.askedAt)
                            .id("waiting")
                    } else if coach.turns.isEmpty {
                        input(big: true)
                        // Who answers (App Review 5.1.2, EU AI Act art. 50), as on the iPhone.
                        Text(W.tr("Odpovídá AI, ne člověk.", "Answers come from AI, not a person."))
                            .watchFont(12)
                            .foregroundStyle(W.onLandMuted)
                            .frame(maxWidth: .infinity)
                        ForEach(ideas, id: \.self) { idea in
                            Button { coach.ask(idea, view: view) } label: {
                                Text(idea)
                                    .watchFont(14, .medium)
                                    .foregroundStyle(.white)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 10)
                                    .glassCard(radius: 18)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, coach.turns.isEmpty ? 0 : -8)
            }
            .onChange(of: coach.turns) { _, turns in
                guard let last = turns.last else { return }
                withAnimation { proxy.scrollTo(last.id, anchor: .top) }
            }
        }
        .contentMargins(.horizontal, W.small ? 3 : 6, for: .scrollContent)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let last = coach.turns.last, !coach.waiting { bottom(last) }
        }
        .ignoresSafeArea(.container, edges: .bottom)
        .containerBackground(for: .navigation) { WatchSilk.coach }
        .onDisappear { speaker.stop() }
    }

    /// Under the last answer: Read aloud (Try again after a failure) and the next question.
    private func bottom(_ turn: CoachStore.Turn) -> some View {
        HStack(spacing: 6) {
            if turn.failed {
                // Watch audit G3: the question again, without dictating it anew.
                Button { CoachStore.shared.retry(turn.id) } label: {
                    Label(W.tr("Zkusit znovu", "Try again"), systemImage: "arrow.clockwise")
                }
                .buttonStyle(.watch(.glass))
            } else if let answer = turn.answer {
                Button { speaker.read(answer) } label: {
                    Label(W.tr("Přečíst", "Read aloud"), systemImage: "speaker.wave.2")
                }
                .buttonStyle(.watch(.glass))
            }
            input(big: false)
        }
        .padding(.horizontal, W.small ? 3 : 6)
        .padding(.top, 5)
        .padding(.bottom, W.small ? 12 : 16)
        // A longer answer scrolls away under the buttons, never through them.
        .background {
            LinearGradient(stops: [.init(color: Color(hex: 0x0C1F1A).opacity(0), location: 0), .init(color: Color(hex: 0x0C1F1A), location: 0.25)],
                           startPoint: .top, endPoint: .bottom)
        }
    }

    /// The microphone: a tap opens the watch's input (dictation first, then
    /// scribble or the keyboard), and the question goes when it closes.
    private func input(big: Bool) -> some View {
        TextFieldLink(prompt: Text(W.tr("Zeptej se kouče", "Ask Coach"))) {
            VStack(spacing: 5) {
                Image(systemName: big ? "mic.fill" : "mic")
                    .font(.system(size: big ? 24 : 18, weight: .semibold))
                    .foregroundStyle(W.onMint)
                    .frame(width: big ? 60 : 46, height: big ? 60 : 44)
                    .background(Color(hex: 0xF1EFEA), in: Capsule())
                if big {
                    Text(W.tr("Zeptej se kouče", "Ask Coach")).watchFont(14, .semibold).foregroundStyle(.white)
                }
            }
            .frame(maxWidth: big ? .infinity : nil)
        } onSubmit: { text in
            let question = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !question.isEmpty else { return }
            coach.ask(question, view: view)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(big ? W.tr("Zeptej se kouče", "Ask Coach") : W.tr("Další otázka", "Ask again"))
    }
}

private struct TurnView: View {
    let turn: CoachStore.Turn

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 7) {
                WatchCoachLights(size: 24).padding(.top, 1)
                Text(turn.question).watchFont(14, .semibold).foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            if let answer = turn.answer {
                if turn.failed {
                    Text(answer).watchFont(15).foregroundStyle(W.lightAmber).fixedSize(horizontal: false, vertical: true)
                } else {
                    let parts = CoachAnswer.split(answer)
                    if let lead = parts.lead {
                        Text(lead).font(W.serifItalic(W.small ? 21 : 25)).foregroundStyle(W.lightMint)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !parts.rest.isEmpty {
                        Text(parts.rest).watchFont(15).foregroundStyle(W.ink).fixedSize(horizontal: false, vertical: true)
                    }
                    if turn.proposal {
                        Label(W.tr("Návrh potvrdíš v iPhonu u kouče.", "Confirm the proposal on your iPhone."), systemImage: "iphone")
                            .watchFont(13)
                            .foregroundStyle(W.onLandMuted)
                    }
                    if let seconds = turn.seconds {
                        Text(W.tr("Odpověď za \(seconds) s", "Answered in \(seconds) s"))
                            .watchFont(12)
                            .foregroundStyle(W.onLandMuted)
                    }
                }
            }
        }
    }
}

/// What the coach is doing, as on the iPhone: the dots, the step and ", 4 s"
/// from 3 s. VoiceOver reads the step only.
private struct WaitRow: View {
    let text: String
    let since: Date?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let still = reduceMotion || ProcessInfo.processInfo.isLowPowerModeEnabled
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            TimelineView(.animation(minimumInterval: 1.0 / 20, paused: still)) { context in
                let t = context.date.timeIntervalSinceReferenceDate
                HStack(spacing: 3) {
                    ForEach(0..<3, id: \.self) { i in
                        Circle().fill(W.ink).frame(width: 5, height: 5)
                            .opacity(still ? 0.55 : Self.opacity(t, i))
                    }
                }
            }
            .fixedSize()
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let seconds = since.map { Int(context.date.timeIntervalSince($0)) } ?? 0
                (Text(verbatim: text).foregroundColor(W.secondary)
                    + Text(verbatim: seconds >= 3 ? ", \(seconds) s" : "").foregroundColor(W.muted))
                    .font(W.news(14))
                    .lineLimit(3)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }

    /// Each dot brightens in turn, once a second (CoachDots in the app).
    private static func opacity(_ t: TimeInterval, _ i: Int) -> Double {
        let phase = (t - Double(i) * 0.18).truncatingRemainder(dividingBy: 1.0)
        return 0.25 + 0.75 * max(0, sin(phase * .pi))
    }
}

/// Reads an answer aloud in the app's language; a second answer stops the first.
@MainActor
final class CoachSpeaker {
    private let synthesizer = AVSpeechSynthesizer()

    func read(_ text: String) {
        synthesizer.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: W.english ? "en-US" : "cs-CZ")
        synthesizer.speak(utterance)
    }

    func stop() { synthesizer.stopSpeaking(at: .immediate) }
}
