import SwiftUI

/// The week's workouts by day, for the This week widget and its page.
struct ThisWeek {
    struct Part: Equatable, Identifiable {
        let id: String
        let sport: String
        let type: String?
        let minutes: Int?
        let done: Bool
    }

    struct Day: Equatable, Identifiable {
        let date: String
        /// From the bottom: the done ones first, then what is still planned.
        let parts: [Part]
        var id: String { date }
    }

    let days: [Day]
    let today: String
    /// The one count of the week, the same as in Week plan.
    let done: Int
    let doneMinutes: Int
    let ahead: [WeekSession]

    /// By its type or its name, as the server counts (src/app-training.js).
    private static func isHike(_ session: WeekSession) -> Bool {
        ((session.type ?? "") + " " + session.title).range(of: "hike|túra", options: [.regularExpression, .caseInsensitive]) != nil
    }

    init(_ training: TrainingSnapshot) {
        let now = training.date, monday = ChartBuckets.monday(now), sessions = training.sessions ?? []
        // The server's count leaves out a walk that was not planned; a hike counts.
        let finished = sessions.filter { $0.status == "done" && ($0.sport != "walk" || $0.plannedId != nil || Self.isHike($0)) }
        let open = sessions.filter { $0.status == "planned" && $0.date >= now }
        today = now
        done = training.thisWeek.done
        ahead = open
        doneMinutes = finished.compactMap(\.minutes).reduce(0, +)
        days = (0..<7).map { i in
            let date = ISODay.shift(monday, i)
            let rows = finished.filter { $0.date == date } + open.filter { $0.date == date }
            return Day(date: date, parts: rows.map { Part(id: $0.id, sport: $0.sport, type: $0.type, minutes: $0.minutes, done: $0.status == "done") })
        }
    }

    var isEmpty: Bool { days.allSatisfy { $0.parts.isEmpty } }

    /// "3 h 24 min completed, 3 planned".
    var note: String {
        var parts: [String] = []
        if doneMinutes > 0 { parts.append(String(format: L10n.pick("hotovo %@", "%@ completed"), Fmt.duration(doneMinutes))) }
        if !ahead.isEmpty { parts.append(String(format: L10n.pick("v plánu %@", "%@ planned"), String(ahead.count))) }
        return parts.isEmpty ? L10n.pick("Zatím bez tréninku", "No workouts yet") : parts.joined(separator: ", ")
    }

    /// "Still planned: Gym (1 h 8 min), Ride (1 h 30 min)."; more than two only counted.
    var aheadText: String? {
        guard !ahead.isEmpty else { return nil }
        let names = ahead.map { Fmt.capitalized(L10n.tr(SportStyle.name($0.sport))) + ($0.minutes.map { " (" + Fmt.duration($0) + ")" } ?? "") }
        var text = names.joined(separator: ", ")
        if names.count > 2 {
            let minutes = ahead.compactMap(\.minutes).reduce(0, +)
            text = L10n.plural("%lld tréninků", ahead.count) + (minutes > 0 ? ", " + Fmt.duration(minutes) : "")
        }
        return String(format: L10n.pick("V plánu ještě: %@.", "Still planned: %@."), text)
    }

    /// "workouts" beside the big number.
    static func word(_ count: Int) -> String {
        L10n.plural("%lld tréninků", count).replacingOccurrences(of: String(count), with: "").trimmingCharacters(in: .whitespaces)
    }

    /// The heights of the capsules of each day, in a track of the given height:
    /// as long as the workouts, none too short to hold its icon, and a full day never past the track.
    static func heights(_ days: [Day], track: CGFloat, least: CGFloat, gap: CGFloat = 3) -> [[CGFloat]] {
        let longest = days.map { $0.parts.reduce(0) { $0 + ($1.minutes ?? 0) } }.max() ?? 0
        let scale = longest > 0 ? track * 0.92 / CGFloat(longest) : 0
        return days.map { day in
            let raw = day.parts.map { max(least, CGFloat($0.minutes ?? 0) * scale) }
            let room = track - gap * CGFloat(max(raw.count - 1, 0)), sum = raw.reduce(0, +)
            return sum > room ? raw.map { $0 * room / sum } : raw
        }
    }

    /// "Monday Run 42 min, Thursday Gym 45 min planned".
    var spoken: String {
        days.flatMap { day in
            day.parts.map { part in
                [Fmt.weekdayDayMonth(day.date), L10n.tr(SportStyle.name(part.sport)), part.minutes.map { Fmt.duration($0) }, part.done ? nil : L10n.pick("v plánu", "planned")]
                    .compactMap { $0 }.joined(separator: " ")
            }
        }.joined(separator: ", ")
    }
}

/// This week (approved screen `training-this-week`): seven days, a capsule as
/// long as the workout; full is done, hatched is planned.
struct ThisWeekWidget: View {
    let training: TrainingSnapshot
    var size: WidgetSize = .medium

    var body: some View {
        let week = ThisWeek(training)
        Card {
            WidgetHeader(title: "Tento týden", color: Palette.amberBar)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(verbatim: String(week.done)).font(Typo.number(size == .small ? 34 : 44))
                    Text(verbatim: ThisWeek.word(week.done)).font(Typo.number(size == .small ? 19 : 26))
                }
                .foregroundStyle(Palette.ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                Text(verbatim: week.note).font(size == .small ? Typo.caption : Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !week.isEmpty { WeekCapsules(week: week, small: size == .small) }
        }
    }
}

struct WeekCapsules: View {
    let week: ThisWeek
    var small = false

    private var track: CGFloat { small ? 56 : 128 }
    private var width: CGFloat { small ? 14 : 34 }

    var body: some View {
        let heights = ThisWeek.heights(week.days, track: track, least: small ? 14 : 28)
        HStack(spacing: small ? 2 : 6) {
            ForEach(Array(week.days.enumerated()), id: \.element.id) { i, day in
                VStack(spacing: small ? 4 : 7) {
                    ZStack(alignment: .bottom) {
                        Capsule().fill(Palette.ink.opacity(0.05))
                        VStack(spacing: 3) {
                            ForEach(Array(day.parts.enumerated().reversed()), id: \.element.id) { j, part in
                                WeekCapsule(part: part, icon: !small && heights[i][j] >= 22).frame(height: heights[i][j])
                            }
                        }
                    }
                    .frame(width: width, height: track)
                    Text(verbatim: small ? String(Fmt.weekdayBrief(day.date).prefix(1)) : Fmt.weekdayBrief(day.date))
                        .scaledFont(12, weight: day.date == week.today ? .bold : .regular, cap: .denseCap)
                        .foregroundStyle(day.date == week.today ? Palette.ink : Palette.muted)
                        .lineLimit(1).minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: week.spoken))
    }
}

private struct WeekCapsule: View {
    let part: ThisWeek.Part
    let icon: Bool

    var body: some View {
        let color = Palette.Sport.color(part.sport)
        ZStack {
            if part.done {
                Capsule().fill(color)
                    .overlay(Capsule().fill(LinearGradient(colors: [.white.opacity(0.26), .white.opacity(0)], startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.85))))
                    .shadow(color: color.opacity(0.28), radius: 5, y: 4)
            } else {
                Capsule().fill(color.opacity(0.09))
                    .overlay(CapsuleHatch().stroke(color.opacity(0.30), lineWidth: 2).clipShape(Capsule()))
            }
            if icon {
                Image(systemName: SportIcon.symbol(part.sport, type: part.type))
                    .scaledFont(15, weight: .medium, cap: .large)
                    .foregroundStyle(part.done ? Palette.card : color)
            }
        }
    }
}

/// Slanted lines 6 pt apart: planned, not done yet.
struct CapsuleHatch: Shape {
    var step: CGFloat = 8.5

    func path(in rect: CGRect) -> Path {
        var p = Path()
        var x = rect.minX - rect.height
        while x < rect.maxX {
            p.move(to: CGPoint(x: x, y: rect.maxY))
            p.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
            x += step
        }
        return p
    }
}

/// Training › This week: the same capsules, every workout of the week, the
/// week plan and the last finished week.
struct ThisWeekPage: View {
    @Environment(AppModel.self) private var model
    @State private var last: WeekSummary?
    @State private var showsLast = false

    var body: some View {
        OpenedPage(title: "Tento týden", line: model.training.map { WeekPlanText.range(ChartBuckets.monday($0.date)) } ?? "", tint: .training,
                   coach: CoachEntry(view: "training")) {
            if let training = model.training {
                ThisWeekContent(training: training, toast: Binding(get: { model.undoToast }, set: { model.undoToast = $0 }), openLast: last == nil ? nil : { showsLast = true })
            } else {
                ProgressView().padding(.top, 60)
            }
        }
        .task { if model.training == nil { await model.refreshTraining() } }
        .task {
            guard !model.demo, last == nil else { return }
            last = try? await model.api.weekSummary(start: ISODay.shift(ChartBuckets.monday(AppModel.localDate(Date())), -7))
        }
        .sheet(isPresented: $showsLast) {
            if let last { YourWeekView(summary: last) }
        }
    }
}

/// The page under its title line.
struct ThisWeekContent: View {
    let training: TrainingSnapshot
    /// Where a moved or cancelled workout is reported with its undo.
    var toast: Binding<PlanToast?> = .constant(nil)
    /// Opens the last finished week, once it is known.
    var openLast: (() -> Void)?

    var body: some View {
        let week = ThisWeek(training)
        VStack(spacing: 12) {
            OpenedCard {
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: headline(week)).font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let ahead = week.aheadText {
                        Text(verbatim: ahead).scaledFont(15).foregroundStyle(Palette.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    WeekCapsules(week: week).padding(.top, 8)
                }
            }
            if let sessions = training.sessions, !sessions.isEmpty {
                OpenedCard {
                    WeekSessionsHeader()
                    WeekSessionsList(sessions: sessions, today: training.date, toast: toast)
                }
            }
            OpenedCard {
                WeekPlanLink { row(L10n.tr("Plán týdne")) }
                if let openLast {
                    OpenedLine()
                    Button(action: openLast) { row(L10n.pick("Minulý týden", "Last week")) }.buttonStyle(.plain)
                }
            }
        }
        .padding(.top, 20)
    }

    private func headline(_ week: ThisWeek) -> String {
        L10n.plural("%lld tréninků", week.done) + (week.doneMinutes > 0 ? ", " + String(format: L10n.pick("hotovo %@", "%@ completed"), Fmt.duration(week.doneMinutes)) : "")
    }

    private func row(_ title: String) -> some View {
        HStack {
            Text(verbatim: title).scaledFont(16).foregroundStyle(Palette.ink)
            Spacer(minLength: 12)
            RowChevron()
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}
