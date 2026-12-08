import SwiftUI

/// A gym session of the week moves to another day, is cancelled, or a
/// cancelled one comes back. A session that is an Intervals.icu event goes with
/// the event (the server carries the gym plan along); a plan saved only in the
/// app through POST /app/api/gym.
enum GymPlanActions {
    /// A gym session that is not done yet can still change.
    static func changeable(_ session: WeekSession) -> Bool {
        session.sport == "strength" && session.status != "done"
    }

    /// The plan and the logged sets stay saved; the session leaves the week.
    @MainActor
    static func cancel(_ model: AppModel, date: String, eventId: String?) async throws {
        if let eventId {
            try await model.api.deletePlanned(eventId: eventId)
        } else {
            try await model.api.cancelGym(date: date)
        }
    }
}

/// "Změnit trénink": from the week's list (the … of a gym row) and the gym screen.
struct GymPlanActionsSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let date: String
    var title: String? = nil
    var eventId: String? = nil
    var cancelled = false
    /// After a change went through (the gym screen loads its day again).
    var onChange: () -> Void = {}
    enum ConflictAction { case deleteOther, moveOther }

    @State private var moveDate = Date()
    @State private var working = false
    @State private var error: String?
    @State private var confirmCancel = false
    @State private var conflictAction: ConflictAction = .moveOther
    @State private var shiftOtherTo = ""

    /// The gym screen knows only the day: the event comes from the week's list.
    private var event: String? {
        eventId ?? model.training?.sessions?.first(where: { $0.date == date && GymPlanActions.changeable($0) && $0.eventId != nil })?.eventId
    }

    private var target: String { AppModel.localDate(moveDate) }
    private var today: String { AppModel.localDate(Date()) }

    private var conflictingSession: WeekSession? {
        (model.training?.sessions ?? []).first { $0.date == target && $0.date != date && $0.status != "done" }
    }

    private var freeDays: [String] {
        let sessions = model.training?.sessions ?? []
        let candidates: [String] = (0...13).map { ISODay.shift(today, $0) }
        return Array(candidates.filter { d in
            guard d != target, d != date else { return false }
            if sessions.contains(where: { $0.date == d && $0.status != "done" }) { return false }
            if let cal = model.calendar[d], cal.activities.contains(where: { $0.status != "missed" }) { return false }
            return true
        }.prefix(4))
    }

    var body: some View {
        let conflict = conflictingSession
        let free = freeDays
        let chosenShift = free.contains(shiftOtherTo) ? shiftOtherTo : (free.first ?? "")
        let activeChoice: ConflictAction = (conflict != nil && free.isEmpty) ? .deleteOther : conflictAction

        SheetFrame(title: "Změnit trénink") {
            VStack(alignment: .leading, spacing: 22) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title ?? L10n.tr("Posilovna")).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    Text(Fmt.capitalized(Fmt.relativeDay(date, today: today))).font(Typo.small).foregroundStyle(Palette.muted)
                }
                if cancelled {
                    SettingsGroup {
                        Button { Task { await run { try await model.api.uncancelGym(date: date) } } } label: {
                            SettingsRow(icon: SettingsIcon(systemImage: "arrow.uturn.backward", color: Palette.green), title: L10n.tr("Obnovit"), chevron: false)
                        }
                        .buttonStyle(.plain)
                    }
                    .disabled(working || model.demo)
                } else {
                    SettingsGroup(title: L10n.tr("Přesunout na jiný den")) {
                        DatePicker("Nový den", selection: $moveDate, in: Date()..., displayedComponents: .date)
                            .environment(\.locale, Fmt.locale)
                            .padding(.horizontal, 16).frame(minHeight: 50)
                        if let other = conflict {
                            SettingsDivider()
                            VStack(alignment: .leading, spacing: 10) {
                                HStack(alignment: .top, spacing: 8) {
                                    Image(systemName: "exclamationmark.circle")
                                        .scaledFont(15, weight: .semibold, cap: .denseCap)
                                        .foregroundStyle(Palette.amber)
                                    Text(verbatim: L10n.f("%@ už máš %@.", Fmt.capitalized(Fmt.onWeekday(target)), other.title))
                                        .font(Typo.bodyStrong).foregroundStyle(Palette.amber)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                Button { conflictAction = .deleteOther } label: {
                                    HStack(alignment: .top, spacing: 10) {
                                        Image(systemName: activeChoice == .deleteOther ? "checkmark.circle.fill" : "circle")
                                            .scaledFont(19, cap: .denseCap)
                                            .foregroundStyle(activeChoice == .deleteOther ? Palette.rust : Palette.faint)
                                        Text(verbatim: L10n.f("Smazat %@ a přesunout sem", other.title))
                                            .font(Typo.body).foregroundStyle(Palette.ink)
                                            .fixedSize(horizontal: false, vertical: true)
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
                                                        .font(Typo.body).foregroundStyle(Palette.ink)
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
                        }
                        SettingsDivider()
                        Button { Task { await move(conflict: conflict, action: activeChoice, shiftTo: chosenShift) } } label: {
                            let label = (conflict != nil && activeChoice == .deleteOther)
                                ? L10n.f("Smazat a přesunout na %@", Fmt.weekdayName(target))
                                : L10n.tr("Přesunout na tento den")
                            SettingsRow(icon: SettingsIcon(systemImage: "calendar", color: Palette.indigo), title: label, chevron: false)
                        }
                        .buttonStyle(.plain)
                        .disabled(target == date)
                    }
                    .disabled(working || model.demo)
                    SettingsGroup {
                        Button { confirmCancel = true } label: {
                            SettingsRow(icon: SettingsIcon(systemImage: "xmark", color: Palette.rust), title: L10n.tr("Zrušit trénink"), chevron: false, titleColor: Palette.rust)
                        }
                        .buttonStyle(.plain)
                    }
                    .disabled(working || model.demo)
                }
                if working { ProgressView().frame(maxWidth: .infinity) }
                if let error {
                    Text(error).font(Typo.small).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .glassSheetBackground()
        .confirmationDialog("Zrušit trénink?", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Zrušit trénink", role: .destructive) {
                Task { await run { try await GymPlanActions.cancel(model, date: date, eventId: event) } }
            }
        }
        .tint(Palette.ink)
        .onAppear {
            // The day after a session still ahead; today for a missed one.
            if let next = AppModel.shift(date, by: 1), next > today, let day = Self.noon(next) { moveDate = day }
            syncConflictDefaults()
        }
        .onChange(of: moveDate) { _, _ in
            syncConflictDefaults()
        }
    }

    private func syncConflictDefaults() {
        let free = freeDays
        shiftOtherTo = free.first ?? ""
        conflictAction = free.isEmpty ? .deleteOther : .moveOther
    }

    private static func noon(_ isoDate: String) -> Date? {
        DateFormatters.make("yyyy-MM-dd").date(from: isoDate).map { $0.addingTimeInterval(12 * 3600) }
    }

    private func move(conflict: WeekSession?, action: ConflictAction, shiftTo: String) async {
        let to = target
        guard to != date else { return }
        if let other = conflict {
            if action == .moveOther && !shiftTo.isEmpty {
                await run {
                    _ = try await PlanSessionActions.move(model, session: other, to: shiftTo, time: other.time)
                    try await performMove(to: to, overwrite: true)
                }
            } else {
                await run {
                    // A gym on that day goes with the move itself (overwrite), so only another sport is deleted after.
                    if other.eventId != nil, other.kind != "gym", other.sport != "strength" {
                        // Moved first, the other deleted after: a failed move never
                        // leaves the day without both (launch check 1.1.1).
                        try await performMove(to: to, overwrite: true)
                        try await PlanSessionActions.cancel(model, session: other)
                    } else {
                        if !(event == nil && other.kind == "gym") {
                            try await PlanSessionActions.cancel(model, session: other)
                        }
                        try await performMove(to: to, overwrite: true)
                    }
                }
            }
            return
        }
        await run { try await performMove(to: to, overwrite: false) }
    }

    private func performMove(to: String, overwrite: Bool) async throws {
        if let event {
            try await model.api.movePlanned(eventId: event, to: to, overwrite: overwrite)
        } else {
            try await model.api.moveGym(from: date, to: to, overwrite: overwrite)
        }
    }

    /// The server's refusal (409: sets logged, the day has a plan) is shown as it says it.
    private func run(_ work: () async throws -> Void) async {
        working = true
        defer { working = false }
        do {
            try await work()
            error = nil
            async let training: Void = model.refreshTraining()
            await model.refresh()
            await training
            onChange()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
