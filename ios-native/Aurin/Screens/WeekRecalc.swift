import SwiftUI

// Weekly recalculation after missed workouts (src/week-recalc.js):
// offered on Today -> Coach (CoachThingsCard) and Training (TrainingView),
// opening a sheet where the user picks the recalculation mode and the days.

struct WeekRecalcResponse: Decodable, Sendable {
    let recalc: WeekRecalc?
}

struct WeekRecalcApplyResponse: Decodable, Sendable {
    let count: Int?
    /// Set when only part of the week was recalculated (the server says what to do).
    let message: String?
}

struct WeekRecalc: Decodable, Equatable, Sendable {
    let weekStart: String
    let signature: String
    let missedCount: Int
    let headline: String
    let summary: String
    let chips: [String]
    let modes: Modes

    struct Modes: Decodable, Equatable, Sendable {
        let volume: ModePlan
        let rethink: ModePlan
    }

    struct ModePlan: Decodable, Equatable, Sendable {
        let days: [Day]
    }

    struct Day: Decodable, Equatable, Identifiable, Sendable {
        let id: String
        let date: String
        let sport: String
        let eventId: String?
        let from: Side
        let to: Target
        let alt: Target?
    }

    struct Side: Decodable, Equatable, Sendable {
        let title: String
        let minutes: Int
        let tss: Int

        enum CodingKeys: String, CodingKey { case title, minutes, tss }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            title = try c.decode(String.self, forKey: .title)
            minutes = (try? c.decode(Double.self, forKey: .minutes)).map { Int($0.rounded()) } ?? 0
            tss = (try? c.decode(Double.self, forKey: .tss)).map { Int($0.rounded()) } ?? 0
        }
    }

    struct Target: Decodable, Equatable, Sendable {
        let title: String
        let minutes: Int
        let tss: Int
        let sport: String
        let kind: String?
        let note: String?

        enum CodingKeys: String, CodingKey { case title, minutes, tss, sport, kind, note }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            title = try c.decode(String.self, forKey: .title)
            minutes = (try? c.decode(Double.self, forKey: .minutes)).map { Int($0.rounded()) } ?? 0
            tss = (try? c.decode(Double.self, forKey: .tss)).map { Int($0.rounded()) } ?? 0
            sport = try c.decode(String.self, forKey: .sport)
            kind = try? c.decodeIfPresent(String.self, forKey: .kind)
            note = try? c.decodeIfPresent(String.self, forKey: .note)
        }
    }
}

extension APIClient {
    func weekRecalc() async throws -> WeekRecalcResponse {
        try await get("/app/api/coach/week-recalc")
    }

    func keepWeekRecalc(weekStart: String, signature: String) async throws {
        let body: JSONObject = [
            "decision": .string("keep"),
            "weekStart": .string(weekStart),
            "signature": .string(signature)
        ]
        let _: JSONValue = try await send("/app/api/coach/week-recalc", method: "POST", body: body)
    }

    /// signature: the offer shown, so the server saves only that one (409 when the week changed since).
    func applyWeekRecalc(weekStart: String, signature: String, mode: String, dates: [String], choices: [String: String]) async throws -> WeekRecalcApplyResponse {
        let body: JSONObject = [
            "decision": .string("apply"),
            "weekStart": .string(weekStart),
            "signature": .string(signature),
            "mode": .string(mode),
            "dates": .array(dates.map { .string($0) }),
            "choices": .object(choices.mapValues { .string($0) })
        ]
        return try await send("/app/api/coach/week-recalc", method: "POST", body: body)
    }

    func undoWeekRecalc(weekStart: String) async throws {
        let body: JSONObject = [
            "decision": .string("undo"),
            "weekStart": .string(weekStart)
        ]
        let _: JSONValue = try await send("/app/api/coach/week-recalc", method: "POST", body: body)
    }
}

struct WeekRecalcCard: View {
    @Environment(AppModel.self) private var model
    let recalc: WeekRecalc
    var plain = false

    @State private var showingSheet = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        MaybeCard(plain: plain) {
            VStack(alignment: .leading, spacing: 12) {
                if !plain {
                    HStack(spacing: 6) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                            .scaledFont(12, weight: .semibold)
                        Text(verbatim: L10n.tr("Vynechané tréninky").uppercased(with: Fmt.locale))
                            .font(.caption.weight(.semibold))
                            .tracking(1.2)
                    }
                    .foregroundStyle(Palette.amber)
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)
                }

                Text(verbatim: recalc.headline)
                    .font(Typo.sentence(20, relativeTo: .title3))
                    .foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)

                if !recalc.chips.isEmpty {
                    // In a row when they fit, else one under another: the flow layout
                    // measured one row in Today's coach card and the next line drew over
                    // the wrapped chips (TF 667, staging).
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 6) { chips }
                        VStack(alignment: .leading, spacing: 6) { chips }
                    }
                }

                Text(verbatim: recalc.summary)
                    .font(Typo.small)
                    .foregroundStyle(Palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                if let error {
                    Text(verbatim: error)
                        .font(Typo.small)
                        .foregroundStyle(Palette.rust)
                        .fixedSize(horizontal: false, vertical: true)
                }

                HStack(spacing: 10) {
                    SecondaryButton(title: "Nechat") {
                        Task { await keep() }
                    }
                    PrimaryButton(title: L10n.tr("Přepočítat"), systemImage: "slider.horizontal.3", busy: busy) {
                        showingSheet = true
                    }
                }
                .disabled(busy || model.demo)
            }
        }
        .sheet(isPresented: $showingSheet) {
            WeekRecalcSheet(recalc: recalc)
        }
    }

    @ViewBuilder private var chips: some View {
        ForEach(Array(recalc.chips.enumerated()), id: \.offset) { index, chip in
            Text(verbatim: chip)
                .font(Typo.caption.weight(.medium))
                .foregroundStyle(index == 0 ? Palette.rust : Palette.secondary)
                .lineLimit(1)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(index == 0 ? Palette.rust.opacity(0.12) : Palette.track, in: Capsule())
        }
    }

    private func keep() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            try await model.api.keepWeekRecalc(weekStart: recalc.weekStart, signature: recalc.signature)
            withAnimation(.snappy) { model.weekRecalc = nil }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct WeekRecalcSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let recalc: WeekRecalc

    enum Mode: String, CaseIterable {
        case volume
        case rethink
    }

    @State private var mode: Mode = .rethink
    @State private var selectedDates: Set<String> = []
    @State private var choices: [String: String] = [:]
    @State private var busy = false
    @State private var error: String?

    private var days: [WeekRecalc.Day] {
        mode == .volume ? recalc.modes.volume.days : recalc.modes.rethink.days
    }

    private func target(for day: WeekRecalc.Day) -> WeekRecalc.Target {
        if mode == .rethink, choices[day.date] == "alt", let alt = day.alt {
            return alt
        }
        return day.to
    }

    private var totalMinutes: Int {
        days.reduce(0) { sum, day in
            sum + (selectedDates.contains(day.date) ? target(for: day).minutes : day.from.minutes)
        }
    }

    private var totalTss: Int {
        days.reduce(0) { sum, day in
            sum + (selectedDates.contains(day.date) ? target(for: day).tss : day.from.tss)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(verbatim: recalc.headline)
                            .font(Typo.sentence(26, relativeTo: .title2))
                            .foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(verbatim: recalc.summary)
                            .font(Typo.small)
                            .foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        Text(verbatim: L10n.tr("Jak přepočítat").uppercased(with: Fmt.locale))
                            .font(.caption.weight(.semibold))
                            .tracking(1.2)
                            .foregroundStyle(Palette.muted)

                        modeCard(
                            value: .volume,
                            title: L10n.tr("Upravit délku a objem"),
                            detail: L10n.tr("Stejné zaměření a partie, upraví délku a objem (např. 60 → 75 min).")
                        )

                        modeCard(
                            value: .rethink,
                            title: L10n.tr("Navrhnout jiný trénink"),
                            detail: L10n.tr("Přizpůsobí rozdělení partií na zbývající dny, případně doplní vynechanou vytrvalost.")
                        )
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text(verbatim: L10n.tr("Které dny přepočítat").uppercased(with: Fmt.locale))
                                .font(.caption.weight(.semibold))
                                .tracking(1.2)
                                .foregroundStyle(Palette.muted)
                            Spacer(minLength: 8)
                            Text(verbatim: L10n.f("%lld z %lld vybráno", selectedDates.count, days.count))
                                .font(Typo.caption.weight(.medium))
                                .foregroundStyle(Palette.secondary)
                        }

                        ForEach(days) { day in
                            dayCard(day)
                        }
                    }

                    HStack(alignment: .center) {
                        Text(verbatim: L10n.tr("Zbytek týdne po úpravě"))
                            .font(Typo.small)
                            .foregroundStyle(Palette.secondary)
                        Spacer(minLength: 8)
                        HStack(spacing: 10) {
                            Text(verbatim: Fmt.duration(totalMinutes))
                                .font(Typo.bodyStrong)
                                .foregroundStyle(Palette.ink)
                            Text(verbatim: "\(totalTss) TSS")
                                .font(Typo.caption.weight(.semibold))
                                .foregroundStyle(Palette.secondary)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(Palette.track, in: Capsule())
                        }
                    }
                    .padding(14)
                    .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .strokeBorder(Palette.hairline, lineWidth: 1)
                    }

                    if let error {
                        Text(verbatim: error)
                            .font(Typo.small)
                            .foregroundStyle(Palette.rust)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    let ctaTitle = selectedDates.isEmpty
                        ? L10n.tr("Vyber alespoň jeden den")
                        : L10n.f("Upravit vybrané dny (%lld)", selectedDates.count)
                    PrimaryButton(title: ctaTitle, systemImage: "checkmark", busy: busy) {
                        Task { await apply() }
                    }
                    .disabled(selectedDates.isEmpty || busy || model.demo)
                }
                .padding(24)
            }
            .navigationTitle(L10n.tr("Přepočítat týden"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(L10n.tr("Zavřít")) { dismiss() }
                }
            }
        }
        .tint(Palette.ink)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .onAppear {
            let hasSplitShift = recalc.modes.rethink.days.contains { $0.to.title != $0.from.title || $0.alt != nil }
            mode = hasSplitShift ? .rethink : .volume
            selectedDates = Set(recalc.modes.rethink.days.map(\.date))
        }
    }

    private func modeCard(value: Mode, title: String, detail: String) -> some View {
        let active = mode == value
        return Button {
            withAnimation(.snappy) { mode = value }
        } label: {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: active ? "checkmark.circle.fill" : "circle")
                    .scaledFont(20, cap: .denseCap)
                    .foregroundStyle(active ? Palette.amberBar : Palette.faint)
                    .padding(.top, 1)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: title)
                        .font(Typo.bodyStrong)
                        .foregroundStyle(Palette.ink)
                    Text(verbatim: detail)
                        .font(Typo.caption)
                        .foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .background(active ? Palette.amberSoft : Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(active ? Palette.amberBar : Palette.hairline, lineWidth: active ? 1.5 : 1)
            }
        }
        .buttonStyle(.plain)
    }

    private func dayCard(_ day: WeekRecalc.Day) -> some View {
        let selected = selectedDates.contains(day.date)
        let active = target(for: day)
        let dayHeader = Fmt.dayTitle(day.date, today: AppModel.localDate(Date())) + " " + Fmt.dayMonthShort(day.date)
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.snappy) {
                    if selected {
                        selectedDates.remove(day.date)
                    } else {
                        selectedDates.insert(day.date)
                    }
                }
            } label: {
                HStack(alignment: .top, spacing: 12) {
                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                        .scaledFont(20, cap: .denseCap)
                        .foregroundStyle(selected ? Palette.amberBar : Palette.faint)
                        .padding(.top, 1)

                    VStack(alignment: .leading, spacing: 6) {
                        Text(verbatim: dayHeader)
                            .font(Typo.bodyStrong)
                            .foregroundStyle(Palette.ink)

                        if selected {
                            Text(verbatim: day.from.title + " (" + Fmt.duration(day.from.minutes) + ")")
                                .font(Typo.caption)
                                .foregroundStyle(Palette.muted)
                                .strikethrough()

                            HStack(spacing: 8) {
                                Image(systemName: "arrow.right")
                                    .scaledFont(11, weight: .bold)
                                    .foregroundStyle(Palette.amber)
                                Text(verbatim: active.title)
                                    .font(Typo.bodyStrong)
                                    .foregroundStyle(Palette.ink)
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 4)
                                Text(verbatim: Fmt.duration(active.minutes))
                                    .font(Typo.caption.weight(.semibold))
                                    .foregroundStyle(Palette.amber)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Palette.amberSoft, in: Capsule())
                            }

                            if let note = active.note, !note.isEmpty {
                                Text(verbatim: note)
                                    .font(Typo.caption)
                                    .foregroundStyle(Palette.secondary)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .multilineTextAlignment(.leading)
                            }
                        } else {
                            HStack(spacing: 8) {
                                Text(verbatim: day.from.title + " (" + Fmt.duration(day.from.minutes) + ")")
                                    .font(Typo.small)
                                    .foregroundStyle(Palette.secondary)
                                Spacer(minLength: 4)
                                Text(verbatim: L10n.tr("Zůstane beze změny"))
                                    .font(Typo.caption)
                                    .foregroundStyle(Palette.muted)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .buttonStyle(.plain)

            if mode == .rethink, selected, let alt = day.alt {
                let useAlt = choices[day.date] == "alt"
                HStack(spacing: 8) {
                    altPill(title: day.to.title, active: !useAlt) {
                        choices[day.date] = "main"
                    }
                    altPill(title: alt.title, active: useAlt) {
                        choices[day.date] = "alt"
                    }
                }
                .padding(.leading, 32)
            }
        }
        .padding(14)
        .background(selected ? Palette.card : Palette.track.opacity(0.65), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(selected ? Palette.hairline : Color.clear, lineWidth: 1)
        }
    }

    private func altPill(title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title)
                .font(Typo.caption.weight(.semibold))
                .foregroundStyle(active ? Palette.onButton : Palette.ink)
                .padding(.horizontal, 11)
                .padding(.vertical, 6)
                .background(active ? Palette.button : Palette.track, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private func apply() async {
        let dates = days.map(\.date).filter { selectedDates.contains($0) }
        guard !dates.isEmpty else { return }
        busy = true
        defer { busy = false }
        error = nil
        let sentChoices = mode == .rethink ? choices : [:]
        let weekStart = recalc.weekStart
        do {
            let answer = try await model.api.applyWeekRecalc(weekStart: weekStart, signature: recalc.signature, mode: mode.rawValue, dates: dates, choices: sentChoices)
            model.weekRecalc = nil
            async let training: Void = model.refreshTraining()
            await model.refresh()
            await training
            let appModel = model
            appModel.undoToast = PlanToast(
                title: L10n.tr("Týden přepočítán"),
                // Part of the week only: the server's note says so and points to Undo.
                note: answer.message ?? L10n.tr("Upravené tréninky jsou v plánu."),
                cancelled: false,
                symbol: "arrow.triangle.2.circlepath",
                undo: {
                    try? await appModel.api.undoWeekRecalc(weekStart: weekStart)
                    async let t: Void = appModel.refreshTraining()
                    async let r: Void = appModel.loadWeekRecalc()
                    await appModel.refresh()
                    await t
                    await r
                }
            )
            dismiss()
        } catch {
            self.error = error.localizedDescription
            // The week may have changed since the offer: the card under the sheet gets the new one.
            await model.loadWeekRecalc()
        }
    }
}

