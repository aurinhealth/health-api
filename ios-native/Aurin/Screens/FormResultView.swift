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

    @Environment(AppModel.self) private var model
    @State private var player: AVPlayer
    @State private var slow = false
    @State private var details = false
    @State private var shown: Int?
    @State private var loopObserver: Any?
    @State private var review: FormCoachReview?
    @State private var reviewing = false
    @State private var reviewError: String?
    @State private var noteSaved = false
    @State private var noteSaving = false
    @State private var noteError: String?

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
                if !model.aiOff, !model.demo { coachReviewSection }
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
        .onDisappear {
            player.pause()
            if let loopObserver {
                player.removeTimeObserver(loopObserver)
                self.loopObserver = nil
            }
        }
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
                    let ok = data.reps[shown].ok
                    let pillBg: Color = ok == true ? FormCameraSheet.mint : ok == false ? FormCameraSheet.orange : Color.black.opacity(0.65)
                    let pillFg: Color = ok == nil ? .white : .black
                    Text(L10n.f("Opakování %d z %d", shown + 1, data.reps.count))
                        .font(.subheadline.weight(.semibold)).foregroundStyle(pillFg)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Capsule().fill(pillBg))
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
        if let loopObserver {
            player.removeTimeObserver(loopObserver)
            self.loopObserver = nil
        }
        let rep = data.reps[i]
        let start = max(0, rep.start - 0.25)
        let end = max(start + 0.2, rep.end + 0.25)
        let startTime = CMTime(seconds: start, preferredTimescale: 600)
        player.seek(to: startTime, toleranceBefore: .zero, toleranceAfter: .zero)
        player.playImmediately(atRate: slow ? 0.5 : 1)
        let interval = CMTime(seconds: 0.1, preferredTimescale: 600)
        loopObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak player] current in
            guard let player, current.seconds >= end else { return }
            player.seek(to: startTime, toleranceBefore: .zero, toleranceAfter: .zero)
            if player.timeControlStatus != .playing {
                player.playImmediately(atRate: slow ? 0.5 : 1)
            }
        }
    }

    @ViewBuilder
    private var coachReviewSection: some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    TwoLights(size: 20)
                    Text("Rozbor od kouče").font(.caption.weight(.medium)).tracking(1.2).foregroundStyle(Palette.muted)
                }
                if let review {
                    if !review.summary.isEmpty {
                        Text(verbatim: review.summary).font(Typo.coach(21)).foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !review.setup.isEmpty {
                        reviewBlock(title: "Nastavení stroje", items: review.setup, icon: "slider.horizontal.3", tint: FormCameraSheet.orange)
                    }
                    if !review.fixes.isEmpty {
                        reviewBlock(title: "Příští sérii", items: review.fixes, icon: "arrow.up.forward.circle.fill", tint: Palette.amber)
                    }
                    if !review.good.isEmpty {
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(Palette.Status.good)
                            Text(verbatim: review.good).font(Typo.body).foregroundStyle(Palette.ink)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    if !review.limitation.isEmpty {
                        Text(verbatim: review.limitation).font(Typo.caption).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !review.nextNote.isEmpty {
                        Button {
                            Task { await saveNote(review.nextNote) }
                        } label: {
                            HStack(spacing: 8) {
                                Image(systemName: noteSaved ? "checkmark.circle.fill" : "square.and.pencil")
                                Text(noteSaved ? L10n.tr("Uloženo do poznámky") : L10n.f("Uložit poznámku: „%@“", review.nextNote))
                                    .lineLimit(2)
                                Spacer()
                            }
                            .font(Typo.small.weight(.semibold))
                            .foregroundStyle(noteSaved ? Palette.Status.good : Palette.ink)
                            .padding(.horizontal, 12).padding(.vertical, 10)
                            .background(Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .disabled(noteSaving || noteSaved)
                    }
                    if let noteError {
                        Text(verbatim: noteError).font(Typo.caption).foregroundStyle(Palette.amber)
                    }
                } else if reviewing {
                    HStack(spacing: 10) {
                        ProgressView()
                        Text("Kouč prohlíží snímky…").font(Typo.body).foregroundStyle(Palette.muted)
                    }
                } else {
                    if let reviewError {
                        Text(verbatim: reviewError).font(Typo.small).foregroundStyle(Palette.amber)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Button {
                        Task { await runCoachReview() }
                    } label: {
                        Text(reviewError == nil ? L10n.tr("Rozebrat nastavení a techniku koučem") : L10n.tr("Zkusit znovu"))
                            .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity, minHeight: 46)
                            .background(Capsule().fill(Palette.button))
                    }
                    .buttonStyle(.plain)
                    Text("Pošle 2–6 snímků ke kouči (obličeje rozmažeme). Video zůstává jen v telefonu.")
                        .font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func reviewBlock(title: String, items: [String], icon: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(L10n.tr(title)).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.muted)
            ForEach(items, id: \.self) { item in
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: icon).foregroundStyle(tint).padding(.top, 2)
                    Text(verbatim: item).font(Typo.body).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func runCoachReview() async {
        guard !reviewing else { return }
        reviewing = true
        reviewError = nil
        defer { reviewing = false }

        let url = data.video
        let reps = data.reps
        let keyframes = await Task.detached(priority: .userInitiated) {
            await FormKeyframes.extract(from: url, reps: reps, blurFaces: true)
        }.value

        guard keyframes.count >= 2 else {
            reviewError = L10n.tr("Nepodařilo se vytáhnout snímky z videa.")
            return
        }
        do {
            review = try await model.api.reviewForm(
                exercise: title,
                setLine: setLine,
                view: data.viewName,
                reps: data.reps.count,
                tempo: data.tempo,
                onDeviceNote: data.onDeviceNote,
                frames: keyframes
            )
        } catch {
            reviewError = error.localizedDescription
        }
    }

    private func saveNote(_ text: String) async {
        guard !noteSaving else { return }
        noteSaving = true
        noteError = nil
        defer { noteSaving = false }
        do {
            let existing = ExerciseNotes.shared.note(title)
            let merged = existing.map { $0.contains(text) ? $0 : "\($0) · \(text)" } ?? text
            try await ExerciseNotes.shared.save(merged, for: title, api: model.api, demo: model.demo)
            noteSaved = true
        } catch {
            noteError = error.localizedDescription
        }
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
