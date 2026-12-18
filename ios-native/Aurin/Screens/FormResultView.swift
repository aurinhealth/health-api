import SwiftUI
import UniformTypeIdentifiers

struct FormResultView: View {
    let review: FormReview
    let title: String
    let setLine: String?
    let draft: String?
    let onDone: (Int?) -> Void

    @State private var first: Int
    @State private var second: Int
    @State private var count: Int
    @State private var intentional = false
    @State private var keepNote = true
    @State private var includePictures = false
    @State private var makingReport = false
    @State private var report: FormReport?
    @State private var exporting = false
    @State private var failed = false
    @State private var discard = false
    @State private var replace = false
    @State private var previous: FormNote?

    init(review: FormReview, title: String, setLine: String?, draft: String?, onDone: @escaping (Int?) -> Void) {
        self.review = review
        self.title = title
        self.setLine = setLine
        self.draft = draft
        self.onDone = onDone
        let pair = review.comparison
        _first = State(initialValue: pair?.first ?? 0)
        _second = State(initialValue: pair?.second ?? min(1, max(0, review.data.reps.count - 1)))
        _count = State(initialValue: review.data.reps.count)
    }

    private var reps: [FormResultData.Rep] { review.data.reps }
    private var matches: Bool { count == reps.count && !reps.isEmpty }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(verbatim: title).font(Typo.heading(32))
                if let setLine { Text(verbatim: setLine).foregroundStyle(Palette.muted) }
                Text(verbatim: review.coverage).font(Typo.bodyStrong)
                if !reps.isEmpty {
                    if matches, let message = review.observation(intentional: intentional) {
                        Text(verbatim: message).font(Typo.coach(24))
                    }
                    FormReplay(review: review, first: $first, second: $second)
                    if matches { feedback }
                    breakdown
                    if matches { export }
                } else {
                    Text(verbatim: L10n.tr(review.exercise.placement))
                }
                finishOptions
            }
            .font(Typo.body).foregroundStyle(Palette.ink)
            .padding(.horizontal, PageGrid.margin).padding(.vertical, 20)
        }
        .background(Palette.background.ignoresSafeArea())
        .interactiveDismissDisabled()
        .onAppear { previous = try? FormJournal.notes().first { $0.exercise == title } }
        .fileExporter(isPresented: $exporting, document: report, contentType: .pdf, defaultFilename: "Aurin-My-Form") { result in
            if case .failure = result { failed = true }
            report = nil
        }
        .alert(formText("Uložení se nezdařilo. Zkus to znovu.", "Couldn’t save. Try again."), isPresented: $failed) {
            Button("OK", role: .cancel) {}
        }
        .confirmationDialog(formText("Zahodit záznam bez uložení?", "Discard recording without saving?"), isPresented: $discard, titleVisibility: .visible) {
            Button(formText("Zahodit video", "Discard video"), role: .destructive) { onDone(nil) }
        }
        .confirmationDialog(formText("Změnit počet z \(draft ?? "") na \(count)?", "Change the count from \(draft ?? "") to \(count)?"), isPresented: $replace, titleVisibility: .visible) {
            Button(formText("Použít \(count)", "Use \(count)")) { finish(count) }
            Button(formText("Nechat původní počet", "Keep current count")) { finish(nil) }
        }
    }

    @ViewBuilder private var feedback: some View {
        if let c = review.comparison {
            if !intentional {
                Text(verbatim: formText("Podobný úhel u \(c.similar) z \(c.measured) měřitelných opakování.",
                                        "Similar angle in \(c.similar) of \(c.measured) measurable reps."))
            }
            Toggle(formText("Rozsah měním záměrně", "I varied the range on purpose"), isOn: $intentional)
            Text(verbatim: formText("Co zkusit příště", "Next set")).font(Typo.bodyStrong)
            Text(verbatim: intentional ? formText("Srovnávej jen opakování se stejným cílem.", "Compare only reps with the same goal.") : review.focus)
            if !intentional { Text(verbatim: formText("Příště si přehraj první a poslední opakování vedle sebe. Sleduj, jestli končíš ve stejné poloze.", "Next time, replay your first and last reps together. Check whether you reach the same position.")) }
        } else if review.metric != nil {
            Text(verbatim: formText("Na porovnání potřebujeme vidět alespoň čtyři opakování a nejméně polovinu série.", "Comparison needs at least four measurable reps and at least half the set."))
        } else {
            Text(verbatim: formText("U tohoto záběru úhly nehodnotíme.", "Angles aren’t available for this recording."))
        }
        if review.values.contains(nil) { Text(verbatim: L10n.tr(review.exercise.placement)).font(Typo.small) }
        if let previous {
            Text(verbatim: formText("Minule", "Last recording") + " · " + previous.summary)
            Text(verbatim: formText("Porovnávej stejnou variantu cviku ze stejného úhlu kamery.", "Compare the same variation from the same camera angle.")).font(Typo.small)
        }
        DisclosureGroup(formText("Jak číst čáry a čísla?", "How to read the lines and angles")) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(review.trace.measures, id: \.rawValue) { m in
                    Text(verbatim: m.name).font(Typo.bodyStrong)
                    Text(verbatim: m.explanation)
                }
                Text(verbatim: formText("Čáry ukazují polohu kloubů. Barva nehodnotí techniku. Úhly odhadujeme z videa po 5°. Pomlčka znamená, že kloub nebyl dobře vidět. Za podobné počítáme úhly do 10° od prostřední hodnoty série. Jde o orientační srovnání, ne o předepsaný úhel.", "Lines show joint positions. Colours don’t grade your form. Angles are estimated in 5° steps. A dash means a joint wasn’t clear. Similar angles are within 10° of the set’s median. This is a comparison, not a target."))
            }
        }
    }

    private var breakdown: some View {
        DisclosureGroup(formText("Tempo a jednotlivá opakování", "Timing and individual reps")) {
            VStack(alignment: .leading, spacing: 10) {
                Text(verbatim: formText("Tempo ukazuje, kolik sekund trvá každá část pohybu. Úhly platí pro okamžik, kdy měníš směr.", "Timing shows how long each part takes. Angles are taken where you change direction."))
                ForEach(reps.indices, id: \.self) { i in
                    Divider()
                    Text(verbatim: L10n.f("Opakování %d", i+1)).font(Typo.bodyStrong)
                    Text(verbatim: review.timing(reps[i]))
                    ForEach(review.samples[i], id: \.metric.rawValue) { sample in
                        Text(verbatim: sample.metric.name + " ≈ \(sample.degrees)°")
                    }
                }
            }
        }
    }

    private var export: some View {
        DisclosureGroup(formText("Zhodnocení v PDF", "PDF report")) {
            Toggle(formText("Přidat vybrané snímky", "Include selected frames"), isOn: $includePictures)
            Text(verbatim: formText("PDF shrne rozpoznaná opakování z videa. Uložená kopie zůstane i po smazání záznamu.", "The PDF covers the detected reps. Your exported copy remains after the recording is deleted.")).font(Typo.small)
            Button(formText("Uložit PDF", "Save PDF")) {
                makingReport = true
                let indices = includePictures ? (first == second ? [first] : [first, second]) : []
                Task {
                    defer { makingReport = false }
                    do {
                        report = try await FormReport(review: review, title: title, intentional: intentional, selection: indices)
                        exporting = true
                    } catch { failed = true }
                }
            }.disabled(makingReport || !matches).frame(minHeight: 44)
            if makingReport { ProgressView() }
        }
    }

    @ViewBuilder private var finishOptions: some View {
        if draft != nil || !reps.isEmpty {
            Stepper(formText("Opakování: \(count)", "Reps: \(count)"), value: $count, in: 0...max(999, reps.count))
            if !matches {
                Text(verbatim: formText("Počet se liší od videa. Uloží se jen opravený počet bez hodnocení.", "The count differs from the video. Only the corrected count will be saved."))
            }
            Toggle(formText("Uložit přehled v telefonu", "Save summary on this phone"), isOn: $keepNote)
        }
        Text(verbatim: formText("Po zavření se video smaže. Zápis série potvrdíš v tréninku.", "Closing deletes the video. Confirm the set in your workout.")).font(Typo.small)
        Button {
            if let draft, !draft.isEmpty, count > 0, draft != String(count) { replace = true }
            else { finish(draft == nil || count == 0 ? nil : count) }
        } label: {
            Text(verbatim: draft != nil && count > 0 ? formText("Přenést počet do série", "Use count in set") : L10n.tr("Hotovo"))
                .font(.headline).foregroundStyle(Palette.onButton).frame(maxWidth: .infinity, minHeight: 52)
                .background(Capsule().fill(Palette.button))
        }.disabled(makingReport)
        Button(formText("Zahodit bez uložení", "Discard without saving")) { discard = true }.disabled(makingReport)
    }

    private func finish(_ value: Int?) {
        if keepNote && count > 0 {
            do { try FormJournal.save(FormNote(review, title: title, varied: intentional, count: count)) }
            catch { failed = true; return }
        }
        onDone(value)
    }
}

struct FormNotesView: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    @State private var entries: [FormNote] = []
    @State private var loadFailed = false
    var body: some View {
        NavigationStack {
            List {
                if loadFailed {
                    Text(verbatim: formText("Historii nelze načíst.", "History could not be loaded."))
                } else if entries.isEmpty {
                    Text(verbatim: formText("Zatím nemáš žádný uložený rozbor tohoto cviku.", "No saved reviews for this exercise yet."))
                }
                ForEach(entries) { note in
                    VStack(alignment: .leading) {
                        Text(verbatim: note.recorded.formatted(date: .abbreviated, time: .shortened)).font(.caption)
                        Text(verbatim: note.summary)
                    }
                }
                Text(verbatim: formText("Tento telefon uchovává až 100 posledních rozborů bez videa. Při odhlášení se smažou.", "This phone keeps up to 100 recent reviews without video. Signing out clears them.")).font(.footnote)
            }
            .navigationTitle(title)
            .toolbar { Button(L10n.tr("Hotovo")) { dismiss() } }
            .onAppear {
                do { entries = try FormJournal.notes().filter { $0.exercise == title } }
                catch { loadFailed = true }
            }
        }
    }
}
