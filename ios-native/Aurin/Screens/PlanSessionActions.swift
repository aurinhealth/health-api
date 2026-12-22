import SwiftUI

// MARK: - Plan colours

/// How a session of the week stands against the plan (Training → Tréninky
/// týdne). The server sends adherence for the done ones (src/app-training.js):
/// "good" within 85–115 % of the plan, with the percent itself (compliance).
enum PlanState: CaseIterable {
    case good, off, missed, upcoming, offPlan

    init(_ session: WeekSession) {
        if session.status == "missed" {
            self = .missed
        } else if session.status != "done" {
            self = .upcoming
        } else if session.adherence == "off" {
            self = .off
        } else if session.adherence == "offplan" {
            self = .offPlan
        } else {
            self = .good
        }
    }

    /// A whole day of the training calendar, from the server's state for it
    /// (src/app-training.js dayPlanState); nil for a day without sessions.
    init?(day: CalendarDay?) {
        guard let day else { return nil }
        switch day.plan {
        case "good": self = .good
        case "off": self = .off
        case "missed": self = .missed
        case "planned": self = .upcoming
        case "offplan": self = .offPlan
        default:
            // An older server sends no state: done counts as outside the plan.
            if day.count > 0 {
                self = .offPlan
            } else if day.planned > 0 {
                self = .upcoming
            } else {
                return nil
            }
        }
    }

    var color: Color {
        switch self {
        case .good: return Palette.green
        case .off: return Palette.amberBar
        case .missed: return Palette.rust
        case .upcoming: return Palette.faint
        case .offPlan: return Palette.blue
        }
    }

    /// Czech keys, translated with L10n.tr.
    var title: String {
        switch self {
        case .good: return "Podle plánu"
        case .off: return "Odchylka od plánu"
        case .missed: return "Nesplněno"
        case .upcoming: return "Čeká"
        case .offPlan: return "Mimo plán"
        }
    }

    var detail: String {
        switch self {
        case .good: return "85–115 % plánu"
        case .off: return "méně nebo víc, než byl plán"
        case .missed: return "plán bez aktivity"
        case .upcoming: return "naplánováno dopředu"
        case .offPlan: return "aktivita navíc, třeba chůze"
        }
    }
}

/// "Splnění plánu": the percent of a planned workout that was done, coloured
/// the same both ways from the plan (src/plan-compliance.js complianceBand).
enum ComplianceScale {
    /// Lower bound, upper bound, colour, word; both ways from the plan.
    static let bands: [(ClosedRange<Int>, Color, String)] = [
        (0...49, Palette.red, "Zlomek plánu"), (50...69, Palette.rust, "Výrazně méně"), (70...84, Palette.amber, "Méně než plán"),
        (85...115, Palette.green, "Podle plánu"),
        (116...130, Palette.amber, "Víc než plán"), (131...150, Palette.rust, "Výrazně víc"), (151...Int.max, Palette.red, "Přes plán")
    ]

    static func color(_ percent: Int) -> Color {
        bands.first { $0.0.contains(max(0, percent)) }?.1 ?? Palette.red
    }

    /// "Podle plánu", "Výrazně víc"…, in the app language.
    static func word(_ percent: Int) -> String {
        L10n.tr(bands.first { $0.0.contains(max(0, percent)) }?.2 ?? "Přes plán")
    }

    /// "50–69 %", "pod 50 %", "nad 150 %".
    static func rangeText(_ range: ClosedRange<Int>) -> String {
        if range.lowerBound == 0 { return L10n.f("pod %@ %%", String(range.upperBound + 1)) }
        if range.upperBound == Int.max { return L10n.f("nad %@ %%", String(range.lowerBound - 1)) }
        return "\(range.lowerBound)–\(range.upperBound)" + Fmt.percentSign
    }
}

/// The sport in a soft-filled circle with a 2 pt ring in the state's colour;
/// a session still ahead has a dashed grey ring.
struct PlanStateIcon: View {
    let symbol: String
    let state: PlanState
    var size: CGFloat = 36
    /// A done session's percent of the plan: its colour instead of the state's.
    var percent: Int? = nil

    var body: some View {
        let color: Color = (state == .good || state == .off) ? percent.map(ComplianceScale.color) ?? state.color : state.color
        let dash: [CGFloat] = state == .upcoming ? [3, 3] : []
        Image(systemName: symbol)
            .font(.system(size: size * 0.42, weight: .medium))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background { Circle().fill(color.opacity(state == .upcoming ? 0.06 : 0.14)) }
            .overlay { Circle().strokeBorder(color, style: StrokeStyle(lineWidth: 2, dash: dash)) }
    }
}

/// "Tréninky týdne" with the "i" that explains the colours.
struct WeekSessionsHeader: View {
    @State private var legend = false

    var body: some View {
        HStack(spacing: 8) {
            WidgetHeader(title: L10n.tr("Tréninky týdne"), color: Palette.amberBar)
            Button { legend = true } label: {
                Image(systemName: "info.circle")
                    .scaledFont(17, weight: .regular, cap: .denseCap)
                    .foregroundStyle(Palette.muted)
                    .frame(width: 32, height: 32)
                    .tapTarget(width: 32, height: 32)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("Co znamenají barvy"))
        }
        .sheet(isPresented: $legend) { PlanColorsLegend() }
    }
}

/// "Co znamenají barvy": the five states, one line each.
struct PlanColorsLegend: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Co znamenají barvy")
                    .font(Typo.heading(28, relativeTo: .title))
                    .foregroundStyle(Palette.ink)
                    .padding(.bottom, 12)
                ForEach(Array(PlanState.allCases.enumerated()), id: \.offset) { index, state in
                    if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    HStack(spacing: 14) {
                        PlanStateIcon(symbol: state == .offPlan ? "figure.walk" : "figure.outdoor.cycle", state: state, size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: L10n.tr(state.title)).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text(verbatim: L10n.tr(state.detail)).font(Typo.caption).foregroundStyle(Palette.muted)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 10)
                    .accessibilityElement(children: .combine)
                }
                Text("Splnění plánu")
                    .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .padding(.top, 22).padding(.bottom, 4)
                ForEach(Array(ComplianceScale.bands.enumerated()), id: \.offset) { index, band in
                    if index > 0 { Rectangle().fill(Palette.hairline).frame(height: 1) }
                    HStack(spacing: 12) {
                        Circle().fill(band.1).frame(width: 10, height: 10)
                        Text(verbatim: ComplianceScale.rangeText(band.0)).font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(width: 96, alignment: .leading)
                        Text(verbatim: L10n.tr(band.2)).font(Typo.body).foregroundStyle(Palette.muted)
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 8)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
    }
}

// MARK: - Move and cancel

/// A planned session still ahead moves to another day (and time) or is
/// cancelled. An Intervals.icu event goes through /app/api/planned/move and
/// delete; a gym plan saved only in the app through POST /app/api/gym.
enum PlanSessionActions {
    /// A planned session still ahead: it can move, change or be cancelled.
    static func upcoming(_ session: WeekSession) -> Bool {
        session.status == "planned" && (session.eventId != nil || session.kind == "gym")
    }

    /// A ride, run or swim of the calendar missed on a past day: it can still
    /// move to a day ahead or be cancelled (a missed gym session has
    /// "Změnit trénink", GymPlanActionsSheet).
    static func missed(_ session: WeekSession) -> Bool {
        session.status == "missed" && session.eventId != nil && session.sport != "strength"
    }

    /// time: nil keeps the time of day (a gym plan saved in the app has none),
    /// "" leaves the day without one, "HH:MM" sets it. Returns the server's note.
    @MainActor
    static func move(_ model: AppModel, session: WeekSession, to date: String, time: String?, overwrite: Bool = false) async throws -> String? {
        if let eventId = session.eventId {
            let change: PlannedChange = try await model.api.reschedulePlanned(eventId: eventId, to: date, time: time, overwrite: overwrite)
            return change.note
        }
        return try await model.api.moveGym(from: session.date, to: date, overwrite: overwrite)
    }

    /// A session moved onto a day with another one: the two trade days. Two
    /// gym sessions trade on the server in one step (their plans can't share a
    /// day); otherwise the other one goes to this one's day first.
    @MainActor
    static func swap(_ model: AppModel, session: WeekSession, with other: WeekSession, time: String?) async throws -> String? {
        if strength(session) && strength(other) {
            return try await model.api.swapGym(from: session.date, to: other.date)
        }
        _ = try await move(model, session: other, to: session.date, time: other.time)
        do {
            return try await move(model, session: session, to: other.date, time: time)
        } catch {
            // The second half failed: the other one goes back, so the two don't share a day.
            try await finishBack(model, session: other, from: session.date)
            throw error
        }
    }

    /// The undo of a swap: each back to the day it had.
    @MainActor
    static func swapBack(_ model: AppModel, session: WeekSession, other: WeekSession) async throws {
        if strength(session) && strength(other) {
            try await model.api.swapGym(from: session.date, to: other.date)
            return
        }
        try await moveBack(model, session: session, from: other.date)
        try await finishBack(model, session: other, from: session.date)
    }

    /// The second half of a way back. When it fails too, the two may share a
    /// day; a lost answer can also hide a move that worked, so the message
    /// names no day and sends the user to look.
    @MainActor
    private static func finishBack(_ model: AppModel, session: WeekSession, from date: String) async throws {
        do { try await persist { try await moveBack(model, session: session, from: date) } } catch {
            await model.refreshTraining()
            throw APIError.message(L10n.tr("Prohození se nedokončilo. Podívej se, na kterém dni oba tréninky jsou, a případně jeden přesuň."))
        }
    }

    /// The half of a swap that must not be left undone: up to three tries, a
    /// pause between them, for a moment without signal.
    @MainActor
    static func persist(tries: Int = 3, pause: Duration = .seconds(1), _ work: @MainActor () async throws -> Void) async throws {
        for attempt in 1...max(tries, 1) {
            do { return try await work() } catch {
                if attempt >= tries { throw error }
                try? await Task.sleep(for: pause)
            }
        }
    }

    /// A gym session, planned in the app or as a strength event in Intervals.icu.
    private static func strength(_ s: WeekSession) -> Bool { s.kind == "gym" || s.sport == "strength" }

    /// Only days from today on can take a session, so a missed one can't trade.
    static func canSwap(_ session: WeekSession, today: String) -> Bool { session.date >= today }

    @MainActor
    static func cancel(_ model: AppModel, session: WeekSession) async throws {
        try await GymPlanActions.cancel(model, date: session.date, eventId: session.eventId)
    }

    /// The undo of a move: back to the day and the time it had.
    @MainActor
    static func moveBack(_ model: AppModel, session: WeekSession, from date: String) async throws {
        if let eventId = session.eventId {
            let _: PlannedChange = try await model.api.reschedulePlanned(eventId: eventId, to: session.date, time: session.time ?? "",
                                                                          back: session.status == "missed")
        } else {
            try await model.api.moveGym(from: date, to: session.date, back: session.status == "missed")
        }
    }
}

/// The result of a move or a cancel at the bottom of Training, with "Vrátit".
/// A cancel reaches the server only when the toast goes away without the
/// undo (commit); a move is done at once and its undo moves it back.
final class PlanToast: Identifiable {
    /// How long Undo stays: 6 s, longer with VoiceOver, which has to reach the
    /// button first (redesign review 13).
    static var shownFor: Duration { .seconds(UIAccessibility.isVoiceOverRunning ? 20 : 6) }

    let id = UUID()
    let title: String
    let note: String?
    let cancelled: Bool
    /// The sign in its circle, when not the move's arrow or the cancel's cross.
    let symbol: String?
    private let undoAction: () async -> Void
    private let commitAction: (() async -> Void)?
    private var settled = false

    init(title: String, note: String?, cancelled: Bool, symbol: String? = nil, undo: @escaping () async -> Void, commit: (() async -> Void)? = nil) {
        self.title = title
        self.note = note
        self.cancelled = cancelled
        self.symbol = symbol
        self.undoAction = undo
        self.commitAction = commit
    }

    /// The undo or the commit, whichever comes first; after that nothing.
    func settle(undo: Bool) -> (() async -> Void)? {
        guard !settled else { return nil }
        settled = true
        if undo { return undoAction }
        return commitAction
    }
}

struct PlanToastView: View {
    let toast: PlanToast
    let onUndo: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Image(systemName: toast.symbol ?? (toast.cancelled ? "xmark" : "arrow.right"))
                    .scaledFont(13, weight: .bold, cap: .denseCap)
                    .foregroundStyle(Palette.onAccent)
                    .frame(width: 30, height: 30)
                    .background(toast.cancelled ? Palette.rust : Palette.green, in: Circle())
                    .accessibilityHidden(true)
                Text(verbatim: toast.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                Spacer(minLength: 8)
                Button(action: onUndo) {
                    Label("Vrátit", systemImage: "arrow.uturn.backward")
                        .font(Typo.bodyStrong)
                        .foregroundStyle(Palette.amber)
                        .frame(minHeight: 32)
                        .tapTarget(width: 44, height: 32)
                }
                .buttonStyle(.plain)
            }
            if let note = toast.note, !note.isEmpty {
                Text(verbatim: note)
                    .font(Typo.caption)
                    .foregroundStyle(Palette.secondary)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 18)
        .shadow(color: .black.opacity(0.14), radius: 16, y: 8)
        // VoiceOver hears it and that Undo is there (redesign review 13).
        .onChange(of: toast.id, initial: true) { AccessibilityNotification.Announcement(toast.title + ". " + L10n.tr("Můžeš to vrátit.")).post() }
    }
}

/// "Přesunout trénink": a strip of the next seven days, the time of day and
/// a line on what the new day already holds.
struct MovePlannedSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let session: WeekSession
    let today: String
    /// After a swap went through: the session it traded days with and the
    /// server's note. Without it the sheet offers no swap.
    var onSwapped: ((WeekSession, String?) -> Void)? = nil
    /// Moved here and the day's other session to a free day: Undo returns both (Astra check of 677).
    var onShifted: ((String, String?, WeekSession, String) -> Void)? = nil
    /// After the move went through: the new day and the server's note.
    let onMoved: (String, String?) -> Void

    enum Slot: String, CaseIterable, Identifiable {
        case any, morning, afternoon, evening, exact
        var id: String { rawValue }

        var label: String {
            switch self {
            case .any: return "Kdykoli"
            case .morning: return "Ráno"
            case .afternoon: return "Odpoledne"
            case .evening: return "Večer"
            case .exact: return "Přesně"
            }
        }

        var clock: String? {
            switch self {
            case .morning: return "07:00"
            case .afternoon: return "14:00"
            case .evening: return "18:00"
            default: return nil
            }
        }
    }

    enum ConflictAction { case swap, deleteOther, moveOther }

    @State private var day = ""
    @State private var slot: Slot = .any
    @State private var exact = Date()
    @State private var working = false
    @State private var error: String?
    @State private var conflictAction: ConflictAction = .moveOther
    @State private var shiftOtherTo = ""

    /// Seven days from today, without the day the session is on now.
    private var days: [String] {
        let all: [String] = (0...7).map { ISODay.shift(today, $0) }
        return Array(all.filter { $0 != session.date }.prefix(7))
    }

    /// Only an Intervals.icu event has a time of day; a gym plan saved in the app has just the day.
    private var timed: Bool { session.eventId != nil }

    /// "" for the day without a time, else "HH:MM".
    private var time: String {
        switch slot {
        case .any: return ""
        case .exact: return Self.clock(exact)
        default: return slot.clock ?? ""
        }
    }

    private var subtitle: String {
        let parts: [String?] = [session.title, session.minutes.map { Fmt.duration($0) }]
        return parts.compactMap { $0 }.joined(separator: ", ")
    }

    private func conflictingSession(on d: String) -> WeekSession? {
        guard !d.isEmpty else { return nil }
        return (model.training?.sessions ?? []).first { $0.date == d && $0.id != session.id && $0.status != "done" }
    }

    private func freeDays(excluding target: String) -> [String] {
        let sessions = model.training?.sessions ?? []
        let candidates: [String] = (0...13).map { ISODay.shift(today, $0) }
        return Array(candidates.filter { d in
            guard d != target, d != session.date else { return false }
            if sessions.contains(where: { $0.date == d && $0.status != "done" }) { return false }
            if let cal = model.calendar[d], cal.activities.contains(where: { $0.status != "missed" }) { return false }
            return true
        }.prefix(4))
    }

    /// What the new day already holds, from the week's list.
    private var coachLine: String {
        guard !day.isEmpty else { return "" }
        let when = Fmt.capitalized(Fmt.onWeekday(day))
        let known: [String] = (model.training?.days ?? []).map { $0.date }
        guard known.contains(day) else { return L10n.f("Trénink se přesune na %@, zbytek plánu zůstane.", Fmt.weekdayName(day)) }
        if let other = conflictingSession(on: day) { return L10n.f("%@ už máš %@.", when, other.title) }
        return L10n.f("%@ máš volno.", when)
    }

    var body: some View {
        let conflict = conflictingSession(on: day)
        let free = freeDays(excluding: day)
        let chosenShift = free.contains(shiftOtherTo) ? shiftOtherTo : (free.first ?? "")
        let activeConflictChoice: ConflictAction = (conflictAction == .swap && !canSwap) || (conflictAction == .moveOther && free.isEmpty)
            ? (canSwap ? .swap : .deleteOther) : conflictAction

        VStack(alignment: .leading, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Přesunout trénink").font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    Text(verbatim: subtitle).font(Typo.small).foregroundStyle(Palette.muted).lineLimit(1).padding(.top, 2)
                    HStack(spacing: 6) {
                        ForEach(days, id: \.self) { d in
                            Button { day = d } label: { dayCell(d) }
                                .buttonStyle(.plain)
                        }
                    }
                    .padding(.top, 18)
                    if timed {
                        Text("ČAS")
                            .font(.caption.weight(.medium)).tracking(1.2)
                            .foregroundStyle(Palette.muted)
                            .padding(.top, 20)
                        Picker("Čas", selection: $slot) {
                            ForEach(Slot.allCases) { s in
                                Text(verbatim: L10n.tr(s.label)).tag(s)
                            }
                        }
                        .pickerStyle(.segmented)
                        .padding(.top, 8)
                        if slot == .exact {
                            DatePicker("Přesný čas", selection: $exact, displayedComponents: .hourAndMinute)
                                .environment(\.locale, Fmt.locale)
                                .padding(.top, 10)
                        }
                    }
                    if let other = conflict {
                        conflictCard(other: other, free: free, chosenShift: chosenShift, activeChoice: activeConflictChoice)
                            .padding(.top, 18)
                    } else {
                        Text(verbatim: coachLine)
                            .font(Typo.sentence(17, relativeTo: .body))
                            .foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 18)
                    }
                    if let error {
                        Text(verbatim: error).font(Typo.small).foregroundStyle(Palette.rust)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 10)
                    }
                }
            }
            Spacer(minLength: 16)
            Button {
                Task { await move(conflict: conflict, action: activeConflictChoice, shiftTo: chosenShift) }
            } label: {
                Text(verbatim: buttonTitle(conflict: conflict, action: activeConflictChoice))
                    .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .frame(maxWidth: .infinity).frame(height: 50)
                    .background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(working || day.isEmpty || model.demo)
        }
        .padding(24)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .onAppear {
            if day.isEmpty { day = days.first ?? today }
            exact = Calendar.current.date(bySettingHour: 18, minute: 0, second: 0, of: Date()) ?? Date()
            syncConflictDefaults()
        }
        .onChange(of: day) { _, _ in
            syncConflictDefaults()
        }
    }

    private var canSwap: Bool { onSwapped != nil && PlanSessionActions.canSwap(session, today: today) }

    private func syncConflictDefaults() {
        let free = freeDays(excluding: day)
        shiftOtherTo = free.first ?? ""
        conflictAction = canSwap ? .swap : (free.isEmpty ? .deleteOther : .moveOther)
    }

    private func buttonTitle(conflict: WeekSession?, action: ConflictAction) -> String {
        if working { return L10n.tr("Přesouvám…") }
        if conflict != nil && action == .deleteOther {
            return L10n.f("Smazat a přesunout na %@", Fmt.weekdayName(day))
        }
        if conflict != nil && action == .swap {
            return L10n.f("Prohodit s %@", Fmt.weekdayName(day))
        }
        return L10n.f("Přesunout na %@", Fmt.weekdayName(day))
    }

    @ViewBuilder
    private func conflictCard(other: WeekSession, free: [String], chosenShift: String, activeChoice: ConflictAction) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "exclamationmark.circle")
                    .scaledFont(15, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(Palette.amber)
                Text(verbatim: L10n.f("%@ už máš %@.", Fmt.capitalized(Fmt.onWeekday(day)), other.title))
                    .font(Typo.bodyStrong)
                    .foregroundStyle(Palette.amber)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if canSwap {
                Button { conflictAction = .swap } label: {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: activeChoice == .swap ? "checkmark.circle.fill" : "circle")
                            .scaledFont(19, cap: .denseCap)
                            .foregroundStyle(activeChoice == .swap ? Palette.amberBar : Palette.faint)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Prohodit tréninky")
                                .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                            Text(verbatim: L10n.f("%@ se přesune na %@.", other.title, Fmt.weekdayName(session.date)))
                                .font(Typo.caption).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(10)
                    .background(activeChoice == .swap ? Palette.amberSoft : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
            }
            Button { conflictAction = .deleteOther } label: {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: activeChoice == .deleteOther ? "checkmark.circle.fill" : "circle")
                        .scaledFont(19, cap: .denseCap)
                        .foregroundStyle(activeChoice == .deleteOther ? Palette.rust : Palette.faint)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: L10n.f("Smazat %@ a přesunout sem", other.title))
                            .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        Text("Původní trénink se zruší a nahradí ho přesunutý.")
                            .font(Typo.caption).foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                .padding(10)
                .background(activeChoice == .deleteOther ? Palette.rust.opacity(0.10) : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)

            if !free.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Button { conflictAction = .moveOther } label: {
                        HStack(alignment: .top, spacing: 10) {
                            Image(systemName: activeChoice == .moveOther ? "checkmark.circle.fill" : "circle")
                                .scaledFont(19, cap: .denseCap)
                                .foregroundStyle(activeChoice == .moveOther ? Palette.amberBar : Palette.faint)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: L10n.f("Přesunout %@ na volný den", other.title))
                                    .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                if !chosenShift.isEmpty {
                                    Text(verbatim: L10n.f("Navrhovaný volný den: %@", Fmt.weekdayName(chosenShift)))
                                        .font(Typo.caption).foregroundStyle(Palette.secondary)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                    }
                    .buttonStyle(.plain)

                    if activeChoice == .moveOther {
                        HStack(spacing: 6) {
                            ForEach(free, id: \.self) { fd in
                                let picked = fd == chosenShift
                                Button { shiftOtherTo = fd } label: {
                                    Text(verbatim: Fmt.weekdayShort(fd) + " " + ISODay.day(fd))
                                        .font(Typo.caption.weight(.semibold))
                                        .foregroundStyle(picked ? Palette.onButton : Palette.ink)
                                        .padding(.horizontal, 10).padding(.vertical, 6)
                                        .background(picked ? Palette.button : Palette.card, in: Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.leading, 28)
                    }
                }
                .padding(10)
                .background(activeChoice == .moveOther ? Palette.amberSoft : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
        .padding(14)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.amberBar, lineWidth: 1.5)
        }
    }

    private func dayCell(_ d: String) -> some View {
        let selected: Bool = d == day
        let occupied = conflictingSession(on: d) != nil
        return VStack(spacing: 2) {
            Text(verbatim: Fmt.weekdayShort(d)).font(Typo.tiny)
            Text(verbatim: ISODay.day(d)).font(Typo.number(20))
            Circle()
                .fill(occupied ? (selected ? Palette.onAccent : Palette.amberBar) : .clear)
                .frame(width: 5, height: 5)
        }
        .foregroundStyle(selected ? Palette.onAccent : Palette.ink)
        .frame(maxWidth: .infinity)
        .frame(height: 62)
        .background(selected ? Palette.amberBar : Palette.track, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Fmt.weekdayShort(d) + " " + Fmt.dayMonth(d) + (occupied ? ", " + L10n.tr("obsazeno") : ""))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func move(conflict: WeekSession?, action: ConflictAction, shiftTo: String) async {
        if let other = conflict {
            if action == .swap {
                await swapWith(other)
            } else if action == .deleteOther {
                await moveOverwriting(other)
            } else if !shiftTo.isEmpty {
                await moveAndShiftOther(other, to: shiftTo)
            } else {
                await moveOverwriting(other)
            }
            return
        }
        await performMove(overwrite: false)
    }

    private func swapWith(_ other: WeekSession) async {
        let newTime: String? = timed ? time : nil
        working = true
        defer { working = false }
        do {
            let note = try await PlanSessionActions.swap(model, session: session, with: other, time: newTime)
            error = nil
            dismiss()
            onSwapped?(other, note)
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func moveOverwriting(_ other: WeekSession) async {
        let target = day
        let newTime: String? = timed ? time : nil
        working = true
        defer { working = false }
        do {
            let note: String?
            if session.eventId == nil && other.kind == "gym" {
                note = try await PlanSessionActions.move(model, session: session, to: target, time: newTime, overwrite: true)
            } else if other.eventId != nil, other.kind != "gym", other.sport != "strength" {
                // Moved first, the other deleted after: a failed move never loses both.
                note = try await PlanSessionActions.move(model, session: session, to: target, time: newTime, overwrite: true)
                try await PlanSessionActions.cancel(model, session: other)
            } else {
                try await PlanSessionActions.cancel(model, session: other)
                do {
                    note = try await PlanSessionActions.move(model, session: session, to: target, time: newTime, overwrite: true)
                } catch {
                    // The move failed: a cancelled gym day comes back (Astra check of 677).
                    if other.eventId == nil { try? await model.api.uncancelGym(date: other.date) }
                    throw error
                }
            }
            error = nil
            dismiss()
            onMoved(target, note)
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func moveAndShiftOther(_ other: WeekSession, to freeDay: String) async {
        let target = day
        let newTime: String? = timed ? time : nil
        working = true
        defer { working = false }
        do {
            _ = try await PlanSessionActions.move(model, session: other, to: freeDay, time: other.time)
            let note: String?
            do {
                note = try await PlanSessionActions.move(model, session: session, to: target, time: newTime, overwrite: true)
            } catch {
                // This one didn't move: the other goes back to its day, never half done.
                try? await PlanSessionActions.moveBack(model, session: other, from: freeDay)
                throw error
            }
            error = nil
            dismiss()
            if let onShifted { onShifted(target, note, other, freeDay) } else { onMoved(target, note) }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func performMove(overwrite: Bool) async {
        let target = day
        let newTime: String? = timed ? time : nil
        working = true
        defer { working = false }
        do {
            let note = try await PlanSessionActions.move(model, session: session, to: target, time: newTime, overwrite: overwrite)
            error = nil
            dismiss()
            onMoved(target, note)
        } catch {
            self.error = error.localizedDescription
        }
    }

    private static func clock(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "HH:mm"
        return f.string(from: date)
    }
}
