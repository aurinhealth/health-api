import SwiftUI

/// The coach's one action on Today, at the bottom of the coach's card under
/// the three numbers (Today audit 10, mockup approved 2026-11-07): the workouts
/// planned for today, the gym one with Start, and under them the activity of
/// the day when it suggests something else (CoachPickCard, Swap / Keep plan);
/// without a plan for today the activity of the day in full. The code picks
/// it from the day's plan and verdict, never the AI. Under it the plan's line
/// with its sessions left this week (competitor point 9) and Regenerace when
/// hard training must still wait. The weather is in the readiness row (part D).
struct TodayCoachAction: View {
    let today: TodaySnapshot
    /// The activity of the day is offered under the plan: the gym's changes
    /// wait, also while it is not known yet (nil).
    @State private var pickOffered: Bool?

    /// Today's workouts still ahead.
    static func planned(_ today: TodaySnapshot) -> [TodaySnapshot.PlanItem] {
        today.plan.filter { $0.kind == "workout" && !$0.done && ($0.status ?? "planned") == "planned" }
    }

    var body: some View {
        let planned = Self.planned(today)
        VStack(alignment: .leading, spacing: 0) {
            if planned.isEmpty && today.unavailable?.contains("training") == true {
                // The day's plan could not be read: not "nothing planned".
                PartUnavailableNote(text: "Trénink se teď nepodařilo načíst")
            } else if planned.isEmpty {
                CoachPickCard(inCard: true)
            } else {
                ForEach(Array(planned.enumerated()), id: \.element.id) { index, item in
                    TodayTrainingRow(item: item).padding(.top, index > 0 ? 10 : 0)
                    // The day has one gym plan: its changes go under its first row.
                    if item.sport == "strength", item.id == planned.first(where: { $0.sport == "strength" })?.id {
                        GymMorningCard(hidden: pickOffered != false || item.lighter != nil)
                    }
                }
                CoachPickCard(planned: planned, red: today.readiness.zone == "red", offered: $pickOffered)
            }

            if let plan = today.trainingPlan {
                Label(Self.planLine(plan), systemImage: "flag")
                    .font(Typo.small).foregroundStyle(Palette.secondary)
                    .lineLimit(2)
                    .padding(.top, 12)
            }

            if RecoveryTipRows.hasTip(today, selectedDate: nil) {
                Divider().overlay(Palette.hairline).padding(.top, 12)
                RecoveryTipRows(today: today)
            }
        }
    }

    /// "Half marathon, week 3/12, Build, 2 sessions left", or "paused".
    static func planLine(_ plan: TodaySnapshot.PlanLine) -> String {
        if plan.paused == true { return [plan.name, L10n.tr("pozastaveno")].joined(separator: ", ") }
        let left = plan.sessionsLeft.flatMap { $0 > 0 ? L10n.plural("zbývá %lld tréninků", $0) : nil }
        return ([plan.name, L10n.f("týden %@/%@", String(plan.week), String(plan.weeksCount))] + [plan.phaseLabel, left].compactMap { $0 }).joined(separator: ", ")
    }
}

/// One planned workout on its sport's wash (approved look-today-workout): "GYM, 17:30 – 18:15",
/// its name, "45 min, 5 exercises, 18 sets", the muscles it works and Start workout for the gym
/// (Training mode). A tap elsewhere opens it as the day's timeline does.
struct TodayTrainingRow: View {
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.dynamicTypeSize) private var typeSize
    let item: TodaySnapshot.PlanItem

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            row
            // A yellow morning: how to do a hard session, under its name (wave 4, 28.2).
            if let steady = item.steady {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Image(systemName: "gauge.with.dots.needle.33percent").scaledFont(11, weight: .semibold).foregroundStyle(Palette.amber)
                    Text(verbatim: steady).font(Typo.small).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
            // Muscles not rested yet (src/day-decision.js): with Aurin Pro a tap
            // asks the coach for a lighter version; without it the session's
            // detail opens, where it can be changed (the path outside the coach).
            if let lighter = item.lighter {
                Group {
                    if !ProStore.shared.entitled, let route = item.session.flatMap(WeekSessionsList.destination) {
                        RouteButton(route: route, bare: true) { lighterLine(lighter) }.buttonStyle(.plain)
                    } else {
                        Button { askLighter = true } label: { lighterLine(lighter) }.buttonStyle(.plain)
                    }
                }
                .accessibilityIdentifier("today-training.lighter")
                .sheet(isPresented: $askLighter) {
                    CoachEntry.chat(subject: item.session.map(CoachSubject.planned), view: "today", date: nil)
                }
            }
        }
        .padding(12)
        .background(LinearGradient(colors: [SportDisc.color(sport).opacity(0.2), SportDisc.color(sport).opacity(0.04)], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.hairline, lineWidth: 1).allowsHitTesting(false))
    }

    private var sport: String { item.sport ?? "other" }

    private func lighterLine(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: "figure.cooldown").scaledFont(11, weight: .semibold).foregroundStyle(Palette.amber)
            Text(verbatim: text).font(Typo.small).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Image(systemName: "chevron.right").scaledFont(10, weight: .semibold).foregroundStyle(Palette.faint)
        }
        .frame(minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
    }

    @State private var askLighter = false

    @ViewBuilder private var row: some View {
        if let route = item.session.flatMap(WeekSessionsList.destination) {
            RouteButton(route: route, bare: true) { info }.buttonStyle(.plain)
        } else {
            info
        }
        if isGym {
            NavigationLink(value: AppRoute.trainingMode(AppModel.localDate(Date()))) {
                // Green starts a workout, as on Training (DESIGN.md).
                Text(verbatim: L10n.tr("Začít trénink")).font(Typo.bodyStrong).foregroundStyle(Palette.onAccent)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(Palette.green, in: Capsule())
            }
            .buttonStyle(.plain)
            .padding(.top, 4)
            // Start workout: it opens with 3, 2, 1 and starts (concept 08).
            .simultaneousGesture(TapGesture().onEnded { TrainingModeView.startOnOpen = AppModel.localDate(Date()) })
            .accessibilityIdentifier("today-training.start")
        }
    }

    private var isGym: Bool { item.sport == "strength" }

    private var info: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 10) {
                    Image(systemName: SportDisc.symbol(sport, type: item.session?.type)).font(.system(size: 17, weight: .medium))
                        .foregroundStyle(SportDisc.color(sport))
                        .frame(width: 36, height: 36)
                        .background(Palette.card, in: Circle())
                        .accessibilityHidden(true)
                    Text(verbatim: meta).font(.caption.weight(.semibold)).textCase(.uppercase).tracking(0.6)
                        .foregroundStyle(Palette.secondary).lineLimit(2).minimumScaleFactor(0.8)
                }
                // An eased session's title is already the easy one (the original is eased.title).
                Text(verbatim: item.title).font(Typo.heading(28, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    .lineLimit(3).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
                if let facts {
                    Text(verbatim: facts).font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            if !muscles.isEmpty, !typeSize.isAccessibilitySize {
                MuscleFigurePair(colors: muscles, spacing: 2).frame(width: 74, height: 84)
            } else if isGym, let model, model.training == nil, !typeSize.isAccessibilitySize {
                // The figure's place while Training loads, so the card doesn't grow under the thumb.
                Color.clear.frame(width: 74, height: 84).accessibilityHidden(true)
            } else if !isGym, item.session.flatMap(WeekSessionsList.destination) != nil {
                Image(systemName: "chevron.right").scaledFont(11, weight: .semibold).foregroundStyle(Palette.faint).padding(.top, 12)
            }
        }
        .contentShape(Rectangle())
    }

    /// The same workout on Training: its exercises and muscles.
    private var planned: TrainingSnapshot.Session? {
        guard isGym, let training = model?.training, let date = item.session?.date ?? model?.today?.date else { return nil }
        let sessions = (training.todaySessions ?? []) + (training.next.map { [$0] } ?? [])
        return sessions.first { $0.date == date && $0.sport == "strength" && ($0.eventId == item.session?.eventId || $0.title == item.title) }
            ?? sessions.first { $0.date == date && $0.sport == "strength" }
    }

    /// "45 min, 5 exercises, 18 sets"; other sports only their length.
    private var facts: String? {
        let session = planned
        let lines = session?.lines ?? []
        var out = [(item.session?.minutes ?? session?.minutes).map { Fmt.duration($0) }]
        if !lines.isEmpty { out += [L10n.plural("%lld cviků", lines.count), L10n.plural("%lld sérií", lines.reduce(0) { $0 + NextSession.left($1) })] }
        let text = out.compactMap { $0 }.joined(separator: ", ")
        return text.isEmpty ? nil : text
    }

    /// The muscles it works most, the first one strongest; empty when the server names none.
    private var muscles: [String: Color] { Self.muscles(planned?.muscles ?? []) }

    static func muscles(_ names: [String]) -> [String: Color] {
        var out: [String: Color] = [:]
        for (index, name) in names.enumerated() {
            guard let id = labels.first(where: { $0.value.contains(name) || L10n.tr($0.value[0]) == name })?.key else { continue }
            out[id] = index < 2 ? Palette.rust : Palette.amberBar
        }
        return out
    }

    /// The server sends names (muscleLabel in src/gym-catalog.js), the figure takes ids.
    private static let labels: [String: [String]] = [
        "chest": ["Hrudník", "Chest"], "back": ["Záda", "Back"], "shoulders": ["Ramena", "Shoulders"], "quads": ["Přední stehna", "Quads"],
        "hamstrings": ["Zadní stehna", "Hamstrings"], "glutes": ["Hýždě", "Glutes"], "biceps": ["Biceps", "Biceps"], "triceps": ["Triceps", "Triceps"],
        "core": ["Střed těla", "Core"], "adductors": ["Vnitřní stehna", "Adductors"], "abductors": ["Vnější stehna", "Abductors"],
        "rear_delts": ["Zadní ramena", "Rear shoulders"], "side_delts": ["Boční ramena", "Side shoulders"], "calves": ["Lýtka", "Calves"],
        "forearms": ["Předloktí", "Forearms"], "traps": ["Trapézy", "Traps"], "lower_back": ["Spodní záda", "Lower back"]
    ]

    /// "Gym, 17:30 – 18:15"; without an hour "Gym, today".
    private var meta: String {
        let name = NextSession.sportName(sport)
        if let hours = NextSession.hours(item.session?.time ?? item.time, minutes: item.session?.minutes) {
            return [name, hours].compactMap { $0 }.joined(separator: ", ")
        }
        return [name, L10n.tr("dnes")].compactMap { $0 }.joined(separator: ", ")
    }
}
