import AVKit
import SwiftUI

/// My form after the set (canvas row 6): one sentence on what happened, the video
/// with every rep as a number to jump to, the coach's fixed tip for the next set,
/// the tempo and Details with every rep. The video stays on the iPhone and is
/// deleted with Done.
struct FormResultView: View {
    let data: FormResultData
    let title: String
    let setLine: String?
    let onDone: () -> Void

    @State private var player: AVPlayer
    @State private var slow = false
    @State private var details = false
    @State private var shown: Int?

    init(data: FormResultData, title: String, setLine: String?, onDone: @escaping () -> Void) {
        self.data = data
        self.title = title
        self.setLine = setLine
        self.onDone = onDone
        _player = State(initialValue: AVPlayer(url: data.video))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Moje technika").font(Typo.heading(34)).foregroundStyle(Palette.ink)
                    Text(verbatim: title).font(Typo.body).foregroundStyle(Palette.muted)
                    if let setLine { Text(verbatim: setLine).font(Typo.body).foregroundStyle(Palette.muted) }
                }
                headline
                video
                if !data.reps.isEmpty { repGrid }
                if let cue = data.cue {
                    CoachSentenceCard(lead: data.bestRep.map { L10n.f("Opakování %d ukazuje, že to umíš.", $0) } ?? "", key: L10n.tr(cue))
                }
                if let t = data.tempo {
                    Text(L10n.f("Tempo: do krajní polohy %@ s, zpět %@ s.", seconds(t.toWork), seconds(t.back)))
                        .font(Typo.sentence(17)).foregroundStyle(Palette.ink)
                }
                Text(L10n.tr(data.checked)).font(Typo.small).foregroundStyle(Palette.muted)
                if !data.reps.isEmpty {
                    Button { details = true } label: {
                        HStack {
                            Text("Detaily: každé opakování, tempo, úhly").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Spacer()
                            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Palette.muted)
                        }
                        .padding(16).frame(minHeight: 44)
                        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
                    }
                    .buttonStyle(.plain)
                }
                Text("Odhad z 2D videa z telefonu, ne lékařská rada. Video zůstává v tvém iPhonu a smaže se tlačítkem Hotovo.")
                    .font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, PageGrid.margin).padding(.top, 24).padding(.bottom, 110)
        }
        .background(Palette.background.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) {
            Button(action: onDone) {
                Text(L10n.tr("Hotovo")).font(.headline).foregroundStyle(Palette.onButton)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(Capsule().fill(Palette.button))
            }
            .padding(.horizontal, PageGrid.margin).padding(.bottom, 8)
        }
        .sheet(isPresented: $details) { FormDetailsSheet(data: data) }
        .onDisappear { player.pause() }
    }

    private var headline: some View {
        let h = data.headline
        let text: String
        if let f = h.faults {
            text = L10n.f(h.format, f, h.total)
        } else if h.format.contains("%d") {
            text = L10n.f(h.format, h.total)
        } else {
            text = L10n.tr(h.format)
        }
        return Text(verbatim: text).font(Typo.coach(26)).foregroundStyle(Palette.ink)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private var video: some View {
        ZStack(alignment: .topLeading) {
            VideoPlayer(player: player)
                .frame(height: 420)
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            HStack {
                if let shown {
                    Text(L10n.f("Opakování %d z %d", shown + 1, data.reps.count))
                        .font(.subheadline.weight(.semibold)).foregroundStyle(Color.black)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Capsule().fill(FormCameraSheet.orange))
                }
                Spacer()
                Button {
                    slow.toggle()
                    if player.timeControlStatus == .playing { player.rate = slow ? 0.5 : 1 }
                } label: {
                    Text(verbatim: slow ? Fmt.decimal(0.5) + "×" : "1×").font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(Circle().fill(Color.black.opacity(0.55)))
                }
                .accessibilityLabel(L10n.tr(slow ? "Zpomaleně" : "Normální rychlost"))
            }
            .padding(12)
        }
    }

    private var repGrid: some View {
        VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 5), spacing: 8) {
                ForEach(data.reps.indices, id: \.self) { i in
                    let rep = data.reps[i]
                    Button { play(i) } label: {
                        Text("\(i + 1)").font(.headline)
                            .foregroundStyle(rep.ok == false ? Color.black : Palette.ink)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .fill(rep.ok == false ? FormCameraSheet.orange : Palette.card)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .strokeBorder(rep.ok == true ? Palette.Status.good : Color.clear, lineWidth: 2)
                            )
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.f("Opakování %d", i + 1))
                    .accessibilityValue(L10n.tr(rep.ok == nil ? "počítáno" : rep.ok! ? "v pořádku" : "pozor"))
                }
            }
            Text(L10n.tr(data.judged > 0 ? "Oranžová = pozor, zelený rámeček = v pořádku. Klepni na opakování a podívej se." : "Klepni na opakování a podívej se."))
                .font(Typo.small).foregroundStyle(Palette.muted)
        }
    }

    private func play(_ i: Int) {
        shown = i
        let start = max(0, data.reps[i].start - 0.3)
        player.seek(to: CMTime(seconds: start, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
        player.playImmediately(atRate: slow ? 0.5 : 1)
    }

    private func seconds(_ s: Double) -> String { Fmt.decimal(s, digits: 1) }
}

/// Every rep: when, the time to the working position and back, and the angle behind the verdict.
private struct FormDetailsSheet: View {
    @Environment(\.dismiss) private var dismiss
    let data: FormResultData

    var body: some View {
        NavigationStack {
            List {
                ForEach(data.reps.indices, id: \.self) { i in
                    let r = data.reps[i]
                    HStack {
                        Text(L10n.f("Opakování %d", i + 1)).font(Typo.bodyStrong)
                        Spacer()
                        Text(L10n.f("%@ s / %@ s", Fmt.decimal(r.peak - r.start, digits: 1), Fmt.decimal(r.end - r.peak, digits: 1)))
                            .font(Typo.tabular(.subheadline, weight: .regular)).foregroundStyle(Palette.muted)
                        if let v = r.value {
                            Text(verbatim: "\(v)°").font(Typo.tabular(.subheadline)).frame(minWidth: 44, alignment: .trailing)
                                .foregroundStyle(r.ok == false ? Palette.amber : Palette.ink)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
                Section {
                    Text("Čas do krajní polohy a zpět. Úhly jsou zaokrouhlené na 5°, odhad z 2D videa.")
                        .font(Typo.small).foregroundStyle(Palette.muted)
                }
            }
            .navigationTitle(L10n.tr("Detaily"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("Hotovo")) { dismiss() } }
            }
        }
    }
}
